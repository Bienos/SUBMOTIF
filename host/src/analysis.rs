//! Analysis orchestration: isolated worker process, validation, revisioned storage,
//! grid corrections and user cues.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::library::{self, TrackSummary};
use crate::util::{new_id, now_utc};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

const MAX_STDOUT: usize = 96 << 20;
const ROLES: &[&str] = &["entry", "exit", "bass_exchange", "percussion_entry", "motif", "bridge", "release", "emergency", "loop_in", "loop_out", "hotcue", "user"];

/// Version string the bundled analyser reports; analyses by other versions are re-run in the background.
pub const ANALYZER_VERSION: &str = "submotif-analyze 0.3.0";

/// Ready tracks whose current analysis came from a different analyser version (e.g. before groove/Bark
/// features existed). Re-analysis keeps user-verified grids and user cues.
pub fn outdated_analyses(db: &Db) -> Result<Vec<String>> {
    let mut st = db.conn.prepare(
        "SELECT a.id FROM assets a JOIN asset_heads h ON h.asset_id=a.id JOIN analysis_revisions r ON r.id=h.current_analysis_id
         WHERE a.status='ready' AND r.analyzer <> ?1")?;
    let v = st.query_map([ANALYZER_VERSION], |r| r.get(0))?.flatten().collect();
    Ok(v)
}

pub fn analyzer_path() -> PathBuf {
    if let Ok(p) = std::env::var("SUBMOTIF_ANALYZER") { return PathBuf::from(p); }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in ["submotif-analyze", "submotif-analyze.exe"] {
                let c = dir.join(name);
                if c.exists() { return c; }
            }
        }
    }
    PathBuf::from(env!("SUBMOTIF_ANALYZER_BUILD_PATH"))
}

/// Runs the worker with a timeout and bounded output. Never holds the DB lock.
pub fn run_analyzer(file: &Path, grid: Option<(f64, f64, f64)>, timeout: Duration) -> Result<Value> {
    let mut cmd = Command::new(analyzer_path());
    cmd.arg(file).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    if let Some((first, period, down)) = grid {
        cmd.arg("--grid").arg(format!("{first:.6}")).arg(format!("{period:.6}")).arg(format!("{down:.6}"));
    }
    let mut child = cmd.spawn().map_err(|e| HostError::unavailable(format!("analysis worker failed to start: {e}")))?;
    let mut stdout = child.stdout.take().unwrap();
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 65536];
        loop {
            match stdout.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if buf.len() + n > MAX_STDOUT { return Err(()); }
                    buf.extend_from_slice(&chunk[..n]);
                }
            }
        }
        Ok(buf)
    });
    let start = Instant::now();
    loop {
        if let Some(_status) = child.try_wait()? { break; }
        if start.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err(HostError::new("timeout", "analysis worker exceeded time limit"));
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    let buf = reader.join().map_err(|_| HostError::new("worker", "reader panicked"))?
        .map_err(|_| HostError::new("worker", "analysis output exceeded size limit"))?;
    let v: Value = serde_json::from_slice(&buf).map_err(|e| HostError::new("worker", format!("invalid worker output: {e}")))?;
    Ok(v)
}

fn fnum(v: &Value) -> Option<f64> { v.as_f64().filter(|x| x.is_finite()) }

/// Validates untrusted worker output; returns (frames, rate).
/// Shorter decodes (e.g. a header promising audio that is not there) are refused, not listed as tracks.
pub const MIN_TRACK_SECONDS: f64 = 5.0;

fn validate(v: &Value) -> Result<(f64, f64)> {
    if v["schema"].as_i64() != Some(1) { return Err(HostError::new("worker", "unsupported analysis schema")); }
    if v["status"].as_str() != Some("ok") {
        return Err(HostError::new("decode", v["error"].as_str().unwrap_or("analysis failed").to_string()));
    }
    let frames = fnum(&v["decode"]["frames"]).filter(|f| *f > 0.0).ok_or_else(|| HostError::new("worker", "bad frame count"))?;
    let rate = fnum(&v["decode"]["sample_rate"]).filter(|r| (8000.0..=384000.0).contains(r)).ok_or_else(|| HostError::new("worker", "bad sample rate"))?;
    if frames / rate < MIN_TRACK_SECONDS {
        return Err(HostError::new("too_short", format!("only {:.2} s of audio; at least {MIN_TRACK_SECONDS:.0} s are needed", frames / rate)));
    }
    let g = &v["grid"];
    if matches!(g["status"].as_str(), Some("estimated") | Some("user_verified")) {
        let beats = g["beats"].as_array().ok_or_else(|| HostError::new("worker", "grid beats missing"))?;
        let bib = g["beat_in_bar"].as_array().ok_or_else(|| HostError::new("worker", "beat_in_bar missing"))?;
        if beats.len() < 2 || beats.len() != bib.len() { return Err(HostError::new("worker", "grid length mismatch")); }
        let mut prev = f64::NEG_INFINITY;
        for b in beats {
            let x = fnum(b).ok_or_else(|| HostError::new("worker", "non-finite beat"))?;
            if x <= prev || x < -1.0 || x > frames + rate * 2.0 { return Err(HostError::new("worker", "beats not monotonic/in range")); }
            prev = x;
        }
        for i in bib { if !matches!(i.as_i64(), Some(0..=3)) { return Err(HostError::new("worker", "bad bar position")); } }
        let c = fnum(&g["confidence"]).unwrap_or(-1.0);
        if !(0.0..=1.0).contains(&c) { return Err(HostError::new("worker", "bad grid confidence")); }
    }
    for c in v["cues"].as_array().into_iter().flatten() {
        let f = fnum(&c["frame"]).ok_or_else(|| HostError::new("worker", "bad cue"))?;
        if f < 0.0 || f > frames { return Err(HostError::new("worker", "cue out of range")); }
        if !ROLES.contains(&c["role"].as_str().unwrap_or("")) { return Err(HostError::new("worker", "unknown cue role")); }
    }
    for p in v["passages"].as_array().into_iter().flatten() {
        let (a, b) = (fnum(&p["start_frame"]).unwrap_or(-1.0), fnum(&p["end_frame"]).unwrap_or(-1.0));
        if !(a >= 0.0 && a < b && b <= frames + 1.0) { return Err(HostError::new("worker", "bad passage range")); }
    }
    Ok((frames, rate))
}

/// Stores a validated analysis as new immutable revisions and moves the asset head.
pub fn ingest(db: &Db, asset_id: &str, mut v: Value, grid_parent: Option<&str>) -> Result<()> {
    let (frames, rate) = validate(&v)?;
    let now = now_utc();
    let waveform = v.as_object_mut().and_then(|o| o.remove("waveform")).unwrap_or(Value::Null);
    let wf_blob = if waveform.is_object() { Some(db.put_blob(waveform.to_string().as_bytes())?) } else { None };
    let tx = db.conn.unchecked_transaction()?;
    let g = v["grid"].clone();
    let grid_id = if matches!(g["status"].as_str(), Some("estimated") | Some("user_verified")) {
        let id = new_id();
        tx.execute(
            "INSERT INTO grid_revisions(id, asset_id, parent_id, status, method, bpm, frames_per_beat, first_beat_frame, bar_phase, confidence, beats_json, beat_in_bar_json, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
            params![id, asset_id, grid_parent, g["status"].as_str(), g["method"].as_str().unwrap_or(""),
                    fnum(&g["bpm"]), fnum(&g["frames_per_beat"]), fnum(&g["first_beat_frame"]), g["bar_phase"].as_i64(),
                    fnum(&g["confidence"]).unwrap_or(0.0), g["beats"].to_string(), g["beat_in_bar"].to_string(), now])?;
        Some(id)
    } else {
        let id = new_id();
        tx.execute("INSERT INTO grid_revisions(id, asset_id, parent_id, status, method, confidence, beats_json, beat_in_bar_json, created_at) VALUES (?1,?2,?3,'unknown',?4,0,'[]','[]',?5)",
                   params![id, asset_id, grid_parent, g["missing_reason"].as_str().unwrap_or("no grid"), now])?;
        Some(id)
    };
    // summary: everything except bulky arrays stored elsewhere
    let mut summary = v.clone();
    if let Some(gr) = summary.get_mut("grid").and_then(|x| x.as_object_mut()) { gr.remove("beats"); gr.remove("beat_in_bar"); }
    let analysis_id = new_id();
    tx.execute("INSERT INTO analysis_revisions(id, asset_id, grid_id, analyzer, config, summary_json, waveform_blob, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
               params![analysis_id, asset_id, grid_id, v["analyzer"].as_str().unwrap_or("?"), v["config"].as_str().unwrap_or("?"), summary.to_string(), wf_blob, now])?;
    for c in v["cues"].as_array().into_iter().flatten() {
        tx.execute("INSERT INTO cues(id, asset_id, analysis_id, grid_id, source_frame, role, label, score, origin, protected, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'algorithm',0,?9)",
                   params![new_id(), asset_id, analysis_id, grid_id, fnum(&c["frame"]), c["role"].as_str(), c["reason"].as_str(), fnum(&c["score"]), now])?;
    }
    for p in v["passages"].as_array().into_iter().flatten() {
        tx.execute("INSERT INTO passages(id, analysis_id, asset_id, grid_id, start_frame, end_frame, start_bar, end_bar, manifest_json) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                   params![new_id(), analysis_id, asset_id, grid_id, fnum(&p["start_frame"]), fnum(&p["end_frame"]),
                           p["start_bar"].as_i64(), p["end_bar"].as_i64(), p.to_string()])?;
    }
    tx.execute("INSERT INTO asset_heads(asset_id, current_grid_id, current_analysis_id) VALUES (?1,?2,?3)
                ON CONFLICT(asset_id) DO UPDATE SET current_grid_id=excluded.current_grid_id, current_analysis_id=excluded.current_analysis_id",
               params![asset_id, grid_id, analysis_id])?;
    tx.execute("UPDATE assets SET status='ready', error=NULL, decoded_frames=?2, source_rate=?3, channels=?4 WHERE id=?1",
               params![asset_id, frames as i64, rate as i64, v["decode"]["source_channels"].as_i64()])?;
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct GridInfo {
    pub id: String,
    pub status: String,
    pub bpm: Option<f64>,
    pub frames_per_beat: Option<f64>,
    pub first_beat_frame: Option<f64>,
    pub bar_phase: Option<i64>,
    pub confidence: f64,
    pub beats: Vec<f64>,
    pub beat_in_bar: Vec<i32>,
}

pub fn head_grid(db: &Db, asset_id: &str) -> Result<Option<GridInfo>> {
    Ok(db.conn.query_row(
        "SELECT g.id, g.status, g.bpm, g.frames_per_beat, g.first_beat_frame, g.bar_phase, g.confidence, g.beats_json, g.beat_in_bar_json
         FROM asset_heads h JOIN grid_revisions g ON g.id=h.current_grid_id WHERE h.asset_id=?1",
        [asset_id],
        |r| {
            let beats: String = r.get(7)?;
            let bib: String = r.get(8)?;
            Ok(GridInfo {
                id: r.get(0)?, status: r.get(1)?, bpm: r.get(2)?, frames_per_beat: r.get(3)?, first_beat_frame: r.get(4)?,
                bar_phase: r.get(5)?, confidence: r.get(6)?,
                beats: serde_json::from_str(&beats).unwrap_or_default(), beat_in_bar: serde_json::from_str(&bib).unwrap_or_default(),
            })
        }).optional()?)
}

/// Analyse one asset end-to-end. The DB mutex is held only for short reads/writes.
pub fn analyze_asset(db: &Mutex<Db>, asset_id: &str, grid_override: Option<((f64, f64, f64), String)>) -> Result<()> {
    let (path, hash, job_id, grid_override) = {
        let d = db.lock().unwrap();
        let path = library::verified_path(&d, asset_id)?;
        let hash: String = d.conn.query_row("SELECT sha256 FROM assets WHERE id=?1", [asset_id], |r| r.get(0))?;
        // Re-analysis keeps a user-verified grid authoritative.
        let go = match grid_override {
            Some(g) => Some(g),
            None => head_grid(&d, asset_id)?.filter(|g| g.status == "user_verified").and_then(|g| {
                let down = g.beats.iter().zip(&g.beat_in_bar).find(|(_, i)| **i == 0).map(|(b, _)| *b)?;
                Some(((g.first_beat_frame?, g.frames_per_beat?, down), g.id))
            }),
        };
        let job_id = new_id();
        let now = now_utc();
        d.conn.execute("INSERT INTO jobs(id, kind, idempotency_key, target_id, state, attempt, created_at, updated_at) VALUES (?1,'analyze',?2,?3,'running',1,?4,?4)",
                       params![job_id, format!("{hash}:analysis-config-1"), asset_id, now])?;
        d.conn.execute("UPDATE assets SET status='analyzing' WHERE id=?1", [asset_id])?;
        (path, hash, job_id, go)
    };
    let result = run_analyzer(&path, grid_override.as_ref().map(|g| g.0), Duration::from_secs(600));
    let d = db.lock().unwrap();
    let still: Option<String> = d.conn.query_row("SELECT sha256 FROM assets WHERE id=?1", [asset_id], |r| r.get(0)).optional()?;
    if still.as_deref() != Some(hash.as_str()) {
        d.conn.execute("UPDATE jobs SET state='stale', updated_at=?2 WHERE id=?1", params![job_id, now_utc()])?;
        return Err(HostError::conflict("asset changed during analysis; result discarded"));
    }
    let outcome = result.and_then(|v| ingest(&d, asset_id, v, grid_override.as_ref().map(|g| g.1.as_str())));
    match &outcome {
        Ok(()) => { d.conn.execute("UPDATE jobs SET state='ready', updated_at=?2 WHERE id=?1", params![job_id, now_utc()])?; }
        Err(e) => {
            d.conn.execute("UPDATE jobs SET state='failed', error=?2, updated_at=?3 WHERE id=?1", params![job_id, e.message, now_utc()])?;
            d.conn.execute("UPDATE assets SET status='failed', error=?2 WHERE id=?1", params![asset_id, e.message])?;
        }
    }
    outcome
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AnalysisEvent {
    Started { asset_id: String },
    Finished { asset_id: String },
    Failed { asset_id: String, message: String },
}

/// Bounded background analysis queue (separate worker processes, N parallel).
pub struct AnalysisQueue {
    tx: Mutex<mpsc::Sender<String>>,
    pending: Arc<Mutex<std::collections::HashSet<String>>>,
}

impl AnalysisQueue {
    pub fn start(db: Arc<Mutex<Db>>, workers: usize, on_event: Arc<dyn Fn(AnalysisEvent) + Send + Sync>) -> AnalysisQueue {
        let (tx, rx) = mpsc::channel::<String>();
        let rx = Arc::new(Mutex::new(rx));
        let pending = Arc::new(Mutex::new(std::collections::HashSet::new()));
        for _ in 0..workers.max(1) {
            let rx = rx.clone();
            let db = db.clone();
            let ev = on_event.clone();
            let pending = pending.clone();
            std::thread::Builder::new().name("analysis".into()).spawn(move || loop {
                let id = match rx.lock().unwrap().recv() { Ok(id) => id, Err(_) => break };
                ev(AnalysisEvent::Started { asset_id: id.clone() });
                match analyze_asset(&db, &id, None) {
                    Ok(()) => ev(AnalysisEvent::Finished { asset_id: id.clone() }),
                    Err(e) => ev(AnalysisEvent::Failed { asset_id: id.clone(), message: e.message }),
                }
                pending.lock().unwrap().remove(&id);
            }).expect("spawn analysis worker");
        }
        AnalysisQueue { tx: Mutex::new(tx), pending }
    }
    /// Idempotent enqueue: an asset already queued/running is not queued twice.
    pub fn enqueue(&self, asset_id: &str) {
        if self.pending.lock().unwrap().insert(asset_id.to_string()) {
            let _ = self.tx.lock().unwrap().send(asset_id.to_string());
        }
    }
    pub fn pending(&self) -> usize { self.pending.lock().unwrap().len() }
}

// ---------------------------------------------------------------- grid correction

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum GridOp {
    Shift { frames: f64 },
    SetBpm { bpm: f64 },
    Double,
    Halve,
    SetDownbeat { frame: f64 },
    Confirm,
}

/// Creates a new user-verified grid revision (CAS on base grid) and re-derives
/// beat-dependent analysis with it. User cues keep their source frames.
pub fn correct_grid(db: &Mutex<Db>, asset_id: &str, base_grid_id: &str, op: GridOp) -> Result<GridInfo> {
    let (first, period, down) = {
        let d = db.lock().unwrap();
        let g = head_grid(&d, asset_id)?.ok_or_else(|| HostError::not_found("grid"))?;
        if g.id != base_grid_id { return Err(HostError::conflict("grid changed since it was displayed; reload")); }
        let rate: f64 = d.conn.query_row("SELECT source_rate FROM assets WHERE id=?1", [asset_id], |r| r.get::<_, i64>(0))? as f64;
        let mut first = g.first_beat_frame.unwrap_or(0.0);
        let mut period = g.frames_per_beat.unwrap_or(rate * 0.5);
        let mut down = g.beats.iter().zip(&g.beat_in_bar).find(|(_, i)| **i == 0).map(|(b, _)| *b).unwrap_or(first);
        match op {
            GridOp::Shift { frames } => {
                if !frames.is_finite() || frames.abs() > rate * 2.0 { return Err(HostError::invalid("shift out of range")); }
                first += frames; down += frames;
            }
            GridOp::SetBpm { bpm } => {
                if !(40.0..=250.0).contains(&bpm) { return Err(HostError::invalid("bpm out of range")); }
                // keep the downbeat anchored, re-space beats around it
                period = 60.0 * rate / bpm;
                first = down - ((down - 0.0) / period).floor() * period;
            }
            GridOp::Double => { period /= 2.0; }
            GridOp::Halve => { period *= 2.0; }
            GridOp::SetDownbeat { frame } => {
                if !frame.is_finite() || frame < 0.0 { return Err(HostError::invalid("bad frame")); }
                // snap to nearest existing beat
                let k = ((frame - first) / period).round();
                down = first + k * period;
            }
            GridOp::Confirm => {}
        }
        if !(1000.0..200000.0).contains(&period) { return Err(HostError::invalid("tempo out of supported range")); }
        let first = first - (first / period).floor() * period;
        (first, period, down)
    };
    analyze_asset(db, asset_id, Some(((first, period, down), base_grid_id.to_string())))?;
    let d = db.lock().unwrap();
    head_grid(&d, asset_id)?.ok_or_else(|| HostError::not_found("grid"))
}

// ---------------------------------------------------------------- cues and detail

#[derive(Debug, Clone, Serialize)]
pub struct CueInfo {
    pub id: String,
    pub frame: f64,
    pub role: String,
    pub label: Option<String>,
    pub score: Option<f64>,
    pub origin: String,
    pub protected: bool,
    pub hotcue_slot: Option<i64>,
    /// Saved loop: loop out point in source frames (the cue is the loop in point).
    pub loop_end_frame: Option<f64>,
    /// ACTIVE LOOP (rekordbox / Engine DJ): a saved loop that engages by itself when playback reaches it.
    pub active: bool,
}

fn check_loop(frame: f64, loop_end: Option<f64>, frames: Option<i64>) -> Result<()> {
    if let Some(e) = loop_end {
        if !e.is_finite() || e <= frame + 16.0 { return Err(HostError::invalid("loop end must follow the cue")); }
        if let Some(f) = frames { if e > f as f64 { return Err(HostError::invalid("loop end beyond the end of the track")); } }
    }
    Ok(())
}

pub fn cues(db: &Db, asset_id: &str) -> Result<Vec<CueInfo>> {
    let mut stmt = db.conn.prepare(
        "SELECT c.id, c.source_frame, c.role, c.label, c.score, c.origin, c.protected, c.hotcue_slot, c.loop_end_frame, c.active FROM cues c
         LEFT JOIN asset_heads h ON h.asset_id=c.asset_id
         WHERE c.asset_id=?1 AND (c.origin='user' OR c.analysis_id=h.current_analysis_id) ORDER BY c.source_frame")?;
    let rows = stmt.query_map([asset_id], |r| Ok(CueInfo {
        id: r.get(0)?, frame: r.get(1)?, role: r.get(2)?, label: r.get(3)?, score: r.get(4)?, origin: r.get(5)?,
        protected: r.get::<_, i64>(6)? == 1, hotcue_slot: r.get(7)?, loop_end_frame: r.get(8)?, active: r.get::<_, i64>(9)? == 1,
    }))?;
    Ok(rows.flatten().collect())
}

/// Hot cue in `slot`; with `loop_end` it is a saved loop (calling it starts the loop).
pub fn set_hotcue(db: &Db, asset_id: &str, slot: i64, frame: f64, loop_end: Option<f64>) -> Result<CueInfo> {
    if !(0..8).contains(&slot) || !frame.is_finite() || frame < 0.0 { return Err(HostError::invalid("hot cue")); }
    let frames: Option<i64> = db.conn.query_row("SELECT decoded_frames FROM assets WHERE id=?1", [asset_id], |r| r.get(0))?;
    if let Some(f) = frames { if frame > f as f64 { return Err(HostError::invalid("hot cue beyond end")); } }
    check_loop(frame, loop_end, frames)?;
    let grid_id: Option<String> = db.conn.query_row("SELECT current_grid_id FROM asset_heads WHERE asset_id=?1", [asset_id], |r| r.get(0)).optional()?.flatten();
    let tx = db.conn.unchecked_transaction()?;
    tx.execute("DELETE FROM cues WHERE asset_id=?1 AND origin='user' AND hotcue_slot=?2", params![asset_id, slot])?;
    let id = new_id();
    let label = format!("{} {}", if loop_end.is_some() { "Hot loop" } else { "Hot cue" }, slot + 1);
    tx.execute("INSERT INTO cues(id, asset_id, analysis_id, grid_id, source_frame, role, label, origin, protected, hotcue_slot, created_at, loop_end_frame) VALUES (?1,?2,NULL,?3,?4,'hotcue',?5,'user',1,?6,?7,?8)",
               params![id, asset_id, grid_id, frame, label, slot, now_utc(), loop_end])?;
    tx.commit()?;
    Ok(CueInfo { id, frame, role: "hotcue".into(), label: Some(label), score: None, origin: "user".into(), protected: true, hotcue_slot: Some(slot), loop_end_frame: loop_end, active: false })
}

/// Memory cue (CDJ MEMORY): a user cue point without a hot-cue slot. Storing one at an existing memory cue's
/// position (within 1 ms) returns that cue instead of duplicating it.
/// With `loop_end` it is a memory loop; a cue and a loop at the same position are kept apart.
pub fn add_memory_cue(db: &Db, asset_id: &str, frame: f64, loop_end: Option<f64>) -> Result<CueInfo> {
    if !frame.is_finite() || frame < 0.0 { return Err(HostError::invalid("memory cue")); }
    let row: Option<(Option<i64>, Option<i64>)> = db.conn.query_row("SELECT decoded_frames, source_rate FROM assets WHERE id=?1", [asset_id], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
    let Some((frames, rate)) = row else { return Err(HostError::invalid("unknown track")) };
    if let Some(f) = frames { if frame > f as f64 { return Err(HostError::invalid("memory cue beyond end")); } }
    check_loop(frame, loop_end, frames)?;
    let tol = rate.unwrap_or(48000) as f64 / 1000.0;
    let existing: Option<String> = db.conn.query_row(
        "SELECT id FROM cues WHERE asset_id=?1 AND origin='user' AND role='memory' AND ABS(source_frame-?2) <= ?3
           AND ((loop_end_frame IS NULL AND ?4 IS NULL) OR ABS(loop_end_frame-?4) <= ?3)",
        params![asset_id, frame, tol, loop_end], |r| r.get(0)).optional()?;
    let label = Some(if loop_end.is_some() { "Memory loop" } else { "Memory" }.to_string());
    if let Some(id) = existing {
        return Ok(CueInfo { id, frame, role: "memory".into(), label, score: None, origin: "user".into(), protected: true, hotcue_slot: None, loop_end_frame: loop_end, active: false });
    }
    let grid_id: Option<String> = db.conn.query_row("SELECT current_grid_id FROM asset_heads WHERE asset_id=?1", [asset_id], |r| r.get(0)).optional()?.flatten();
    let id = new_id();
    db.conn.execute("INSERT INTO cues(id, asset_id, analysis_id, grid_id, source_frame, role, label, origin, protected, hotcue_slot, created_at, loop_end_frame) VALUES (?1,?2,NULL,?3,?4,'memory',?5,'user',1,NULL,?6,?7)",
                    params![id, asset_id, grid_id, frame, label, now_utc(), loop_end])?;
    Ok(CueInfo { id, frame, role: "memory".into(), label, score: None, origin: "user".into(), protected: true, hotcue_slot: None, loop_end_frame: loop_end, active: false })
}

/// Flags a saved loop (user cue with a loop end) as an ACTIVE LOOP, or clears the flag.
pub fn set_cue_active(db: &Db, cue_id: &str, on: bool) -> Result<()> {
    let n = db.conn.execute("UPDATE cues SET active=?2 WHERE id=?1 AND origin='user' AND loop_end_frame IS NOT NULL", params![cue_id, on as i64])?;
    if n == 0 { return Err(HostError::invalid("only saved loops can be active loops")); }
    Ok(())
}

pub fn delete_user_cue(db: &Db, cue_id: &str) -> Result<()> {
    let n = db.conn.execute("DELETE FROM cues WHERE id=?1 AND origin='user'", [cue_id])?;
    if n == 0 { return Err(HostError::invalid("only user cues can be deleted")); }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct TrackDetail {
    pub summary: TrackSummary,
    pub sample_rate: Option<f64>,
    pub frames: Option<f64>,
    pub grid: Option<GridInfo>,
    pub cues: Vec<CueInfo>,
    pub analysis: Value,
    pub waveform: Value,
}

pub fn track_detail(db: &Db, asset_id: &str) -> Result<TrackDetail> {
    let summary = library::track_summary(db, asset_id)?;
    let (analysis, wf): (Value, Option<String>) = db.conn.query_row(
        "SELECT r.summary_json, r.waveform_blob FROM asset_heads h JOIN analysis_revisions r ON r.id=h.current_analysis_id WHERE h.asset_id=?1",
        [asset_id], |r| Ok((serde_json::from_str(&r.get::<_, String>(0)?).unwrap_or(Value::Null), r.get(1)?))).optional()?.unwrap_or((Value::Null, None));
    // A missing/corrupt waveform blob (e.g. a database restored on another machine) degrades to
    // "no waveform" — the track stays usable and re-analysis regenerates it.
    let waveform = wf.and_then(|h| db.get_blob(&h).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
    Ok(TrackDetail {
        sample_rate: analysis["decode"]["sample_rate"].as_f64(),
        frames: analysis["decode"]["frames"].as_f64(),
        grid: head_grid(db, asset_id)?,
        cues: cues(db, asset_id)?,
        summary, analysis, waveform,
    })
}
