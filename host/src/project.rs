//! Immutable project revisions with compare-and-swap head updates, locks with
//! protected hashes, and exports (M3U, cue sheet, rendered WAV).
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::planner::{Brief, Candidate, Step};
use crate::schedule::{self, Schedule};
use crate::util::{canonical_json, new_id, now_utc, sha256_bytes};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;

pub const SCHEMA_VERSION: i64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Placement {
    pub id: String,
    pub asset_id: String,
    pub sha256: String,
    pub grid_id: Option<String>,
    pub analysis_id: Option<String>,
    pub entry_bar: i64,
    pub junction: Option<crate::transitions::Junction>,
    pub rate: f64,
    pub title: String,
    pub start_s: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Lock { pub id: String, pub placement_ids: Vec<String>, pub protected_hash: String }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub schema_version: i64,
    pub project_id: String,
    pub name: String,
    pub project_rate_hz: u32,
    pub master_bpm: Option<f64>,
    pub brief: Option<Brief>,
    pub placements: Vec<Placement>,
    pub locks: Vec<Lock>,
    pub schedule: Schedule,
    pub duration_frames: i64,
    pub generator: Value,
    /// third/fourth-deck layers (their audio lives in `schedule`); empty for two-deck sets
    #[serde(default)]
    pub layers: Vec<crate::layering::Layer>,
    /// Render verification state of this exact snapshot (diagnostic, not protected).
    pub render_status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Revision { pub id: String, pub parent_id: Option<String>, pub hash: String, pub author: String, pub reason: String, pub created_at: String }

pub fn snapshot_hash(s: &Snapshot) -> String {
    let mut v = serde_json::to_value(s).unwrap();
    v.as_object_mut().unwrap().remove("render_status");
    sha256_bytes(canonical_json(&v).as_bytes())
}


pub fn create(db: &Db, name: &str, rate: u32) -> Result<(String, String)> {
    let name = name.trim();
    if name.is_empty() || name.len() > 200 { return Err(HostError::invalid("project name")); }
    let id = new_id();
    let snap = Snapshot {
        schema_version: SCHEMA_VERSION, project_id: id.clone(), name: name.into(), project_rate_hz: rate, master_bpm: None, brief: None,
        placements: vec![], locks: vec![], schedule: Schedule { rate_hz: rate, ..Default::default() }, duration_frames: 0,
        generator: json!(null), render_status: "empty".into(), layers: vec![],
    };
    let tx = db.conn.unchecked_transaction()?;
    tx.execute("INSERT INTO projects(id, name, head_revision_id, created_at) VALUES (?1,?2,NULL,?3)", params![id, name, now_utc()])?;
    tx.commit()?;
    let rev = commit(db, &id, None, &snap, "user", "create")?;
    Ok((id, rev))
}

/// Writes a new immutable revision and moves the head only if it still equals `base`.
pub fn commit(db: &Db, project_id: &str, base: Option<&str>, snap: &Snapshot, author: &str, reason: &str) -> Result<String> {
    if snap.project_id != project_id { return Err(HostError::invalid("snapshot belongs to another project")); }
    let tx = db.conn.unchecked_transaction()?;
    let head: Option<Option<String>> = tx.query_row("SELECT head_revision_id FROM projects WHERE id=?1", [project_id], |r| r.get(0)).optional()?;
    let head = head.ok_or_else(|| HostError::not_found("project"))?;
    if head.as_deref() != base { return Err(HostError::conflict("project changed since this view was loaded; reload and retry")); }
    // locks: protected hashes must be unchanged relative to the base revision
    if let Some(b) = base {
        let prev: String = tx.query_row("SELECT snapshot_json FROM project_revisions WHERE id=?1", [b], |r| r.get(0))?;
        let prev: Snapshot = serde_json::from_str(&prev).map_err(|e| HostError::new("corrupt", e.to_string()))?;
        verify_locks(&prev, snap, reason)?;
    }
    let id = new_id();
    let json = serde_json::to_string(snap).unwrap();
    tx.execute("INSERT INTO project_revisions(id, project_id, parent_id, snapshot_json, snapshot_hash, schema_version, author, reason, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
               params![id, project_id, base, json, snapshot_hash(snap), SCHEMA_VERSION, author, reason, now_utc()])?;
    let n = tx.execute("UPDATE projects SET head_revision_id=?1, name=?2 WHERE id=?3 AND head_revision_id IS ?4", params![id, snap.name, project_id, base])?;
    if n != 1 { return Err(HostError::conflict("project head moved concurrently")); }
    tx.commit()?;
    Ok(id)
}

pub fn head(db: &Db, project_id: &str) -> Result<(String, Snapshot)> {
    let (rid, json): (String, String) = db.conn.query_row(
        "SELECT r.id, r.snapshot_json FROM projects p JOIN project_revisions r ON r.id=p.head_revision_id WHERE p.id=?1",
        [project_id], |r| Ok((r.get(0)?, r.get(1)?))).optional()?.ok_or_else(|| HostError::not_found("project"))?;
    let snap: Snapshot = serde_json::from_str(&json).map_err(|e| HostError::new("corrupt", e.to_string()))?;
    if snap.schema_version > SCHEMA_VERSION { return Err(HostError::new("unsupported", "project saved by a newer version (read-only)")); }
    Ok((rid, snap))
}

pub fn revisions(db: &Db, project_id: &str) -> Result<Vec<Revision>> {
    let mut st = db.conn.prepare("SELECT id, parent_id, snapshot_hash, author, reason, created_at FROM project_revisions WHERE project_id=?1 ORDER BY created_at DESC, rowid DESC")?;
    let v = st.query_map([project_id], |r| Ok(Revision { id: r.get(0)?, parent_id: r.get(1)?, hash: r.get(2)?, author: r.get(3)?, reason: r.get(4)?, created_at: r.get(5)? }))?;
    Ok(v.flatten().collect())
}

#[derive(Debug, Clone, Serialize)]
pub struct ProjectInfo { pub id: String, pub name: String, pub head_revision_id: Option<String>, pub created_at: String }
pub fn list(db: &Db) -> Result<Vec<ProjectInfo>> {
    let mut st = db.conn.prepare("SELECT id, name, head_revision_id, created_at FROM projects ORDER BY created_at DESC")?;
    let v = st.query_map([], |r| Ok(ProjectInfo { id: r.get(0)?, name: r.get(1)?, head_revision_id: r.get(2)?, created_at: r.get(3)? }))?;
    Ok(v.flatten().collect())
}

/// Records a render result on the revision it rendered. `render_status` is diagnostic and excluded from
/// `snapshot_hash`, so the revision's protected content and hash are unchanged.
pub fn mark_rendered(db: &Db, project_id: &str, revision_id: &str, status: &str) -> Result<()> {
    let json: String = db.conn.query_row("SELECT snapshot_json FROM project_revisions WHERE id=?1 AND project_id=?2", params![revision_id, project_id], |r| r.get(0))
        .optional()?.ok_or_else(|| HostError::not_found("revision"))?;
    let mut snap: Snapshot = serde_json::from_str(&json).map_err(|e| HostError::new("corrupt", e.to_string()))?;
    snap.render_status = status.into();
    db.conn.execute("UPDATE project_revisions SET snapshot_json=?1 WHERE id=?2", params![serde_json::to_string(&snap).unwrap(), revision_id])?;
    Ok(())
}

/// Undo: new head = parent of `base` (still CAS-checked; history is never deleted).
pub fn undo(db: &Db, project_id: &str, base: &str) -> Result<String> {
    let parent: Option<String> = db.conn.query_row("SELECT parent_id FROM project_revisions WHERE id=?1 AND project_id=?2", params![base, project_id], |r| r.get(0)).optional()?.flatten();
    let parent = parent.ok_or_else(|| HostError::invalid("nothing to undo"))?;
    let n = db.conn.execute("UPDATE projects SET head_revision_id=?1 WHERE id=?2 AND head_revision_id=?3", params![parent, project_id, base])?;
    if n != 1 { return Err(HostError::conflict("project changed since this view was loaded")); }
    Ok(parent)
}

/// Protected content of a lock, independent of where its tracks sit in the set.
/// Locked placements form runs of consecutive tracks. Per track: identity, passage (entry bar and
/// source start), tempo; between locked neighbours also the junction, segment timing and the
/// transition automation. Times are relative to the run's first segment and main decks relative to
/// its deck, so a run that moves (the tracks before it changed) or swaps decks keeps its hash. The
/// transitions into and out of a run, and the exit of its last track, are not protected: they belong
/// to the regenerated tracks around it.
fn lock_hash(s: &Snapshot, ids: &[String]) -> Option<String> {
    let mut ix: Vec<usize> = ids.iter().map(|id| s.placements.iter().position(|p| &p.id == id)).collect::<Option<_>>()?;
    ix.sort_unstable();
    ix.dedup();
    let seg = |i: usize| s.schedule.segments.iter().find(|g| g.id == s.placements[i].id);
    let mut parts = Vec::new();
    let mut r = 0;
    while r < ix.len() {
        let mut e = r;
        while e + 1 < ix.len() && ix[e + 1] == ix[e] + 1 { e += 1; }
        let g0 = seg(ix[r])?;
        let (origin, deck0) = (g0.out_start, g0.deck);
        let rel = |d: u16| if d < 2 { (d + 2 - deck0 % 2) % 2 } else { d };
        for (k, &i) in ix[r..=e].iter().enumerate() {
            let (p, g) = (&s.placements[i], seg(i)?);
            let mut v = json!({ "asset_id": p.asset_id, "sha256": p.sha256, "grid_id": p.grid_id, "analysis_id": p.analysis_id, "title": p.title,
                "entry_bar": p.entry_bar, "rate": p.rate, "source_start": g.source_start, "deck": rel(g.deck) });
            if k > 0 {
                let owner = format!("t{}", p.id.trim_start_matches('p'));
                let auto: Vec<Value> = s.schedule.automation.iter().filter(|a| a.owner == owner).map(|a| json!({
                    "frame": a.frame - origin, "target": if a.control.per_filter() { a.target } else { rel(a.target) }, "control": a.control, "value": a.value })).collect();
                v["junction"] = json!(p.junction);
                v["out_start"] = json!(g.out_start - origin);
                v["automation"] = json!(auto);
            }
            if i < ix[e] { v["out_end"] = json!(g.out_end - origin); v["source_end"] = json!(g.source_end); }
            parts.push(v);
        }
        r = e + 1;
    }
    Some(sha256_bytes(canonical_json(&json!(parts)).as_bytes()))
}

/// Every lock of `prev` must still exist in `snap` (same id, same number of tracks — its placement ids
/// may be renumbered) and protect identical content; only an explicit unlock may remove locks.
fn verify_locks(prev: &Snapshot, snap: &Snapshot, reason: &str) -> Result<()> {
    if reason == "unlock" { return Ok(()); }
    for l in &prev.locks {
        let x = snap.locks.iter().find(|x| x.id == l.id).ok_or_else(|| HostError::conflict("a lock was removed without an explicit unlock"))?;
        let (before, after) = (lock_hash(prev, &l.placement_ids), lock_hash(snap, &x.placement_ids));
        if x.placement_ids.len() != l.placement_ids.len() || before.is_none() || before != after {
            return Err(HostError::conflict(format!("locked material changed (lock {}); unlock explicitly first", l.id)));
        }
    }
    Ok(())
}

/// Snapshot from an accepted planner candidate (never applied implicitly).
pub fn snapshot_from_candidate(base: &Snapshot, c: &Candidate, models: &[TrackModel], brief: &Brief) -> Snapshot {
    let placements = c.steps.iter().enumerate().map(|(i, s): (usize, &Step)| {
        let m = models.iter().find(|t| t.id == s.asset_id);
        Placement {
            id: format!("p{i}"), asset_id: s.asset_id.clone(), sha256: m.map(|t| t.sha256.clone()).unwrap_or_default(),
            grid_id: m.and_then(|t| t.grid_id.clone()), analysis_id: m.and_then(|t| t.analysis_id.clone()),
            entry_bar: s.entry_bar, junction: s.junction, rate: s.rate, title: s.title.clone(), start_s: s.start_s,
        }
    }).collect();
    // locks follow their tracks: a regenerated step that reproduces a locked placement takes its lock
    let renamed: HashMap<&str, String> = c.steps.iter().enumerate().filter_map(|(i, s)| s.locked_id.as_deref().map(|o| (o, format!("p{i}")))).collect();
    let locks = base.locks.iter().map(|l| Lock { id: l.id.clone(), protected_hash: l.protected_hash.clone(),
        placement_ids: l.placement_ids.iter().map(|p| renamed.get(p.as_str()).cloned().unwrap_or_else(|| p.clone())).collect() }).collect();
    let mut snap = Snapshot {
        schema_version: SCHEMA_VERSION, project_id: base.project_id.clone(), name: base.name.clone(), project_rate_hz: c.schedule.rate_hz,
        master_bpm: Some(c.master_bpm), brief: Some(brief.clone()), placements, locks, schedule: c.schedule.clone(),
        duration_frames: c.schedule.total_frames,
        generator: json!({ "planner": crate::planner::PLANNER_VERSION, "seed": brief.seed, "score": c.score, "transition_mean": c.transition_mean, "worst_transition": c.worst_transition, "journey_penalty": c.journey_penalty }),
        layers: c.layers.clone(),
        render_status: "estimated".into(),
    };
    for i in 0..snap.locks.len() {
        if let Some(h) = lock_hash(&snap, &snap.locks[i].placement_ids) { snap.locks[i].protected_hash = h; }
    }
    snap
}

pub fn add_lock(s: &mut Snapshot, placement_ids: Vec<String>) -> Result<String> {
    let h = lock_hash(s, &placement_ids).ok_or_else(|| HostError::invalid("unknown placement"))?;
    let id = new_id();
    s.locks.push(Lock { id: id.clone(), placement_ids, protected_hash: h });
    Ok(id)
}

/// What "regenerate after locks" keeps: the brief (seed replaced, master tempo pinned) and the locked
/// runs, each with the accepted layers inside its protected span.
pub struct Regeneration { pub brief: Brief, pub islands: Vec<crate::planner::Island> }

/// Brief and locked runs for "regenerate after locks". Locks may be anywhere in the set: consecutive
/// locked tracks form a run that is kept exactly; everything between runs is regenerated.
/// The master tempo is pinned to the accepted set's: without it the planner would derive the tempo
/// from the first locked track, re-rate every locked placement, and the lock check would refuse the result.
pub fn regeneration_inputs(s: &Snapshot, seed: u64) -> Result<Regeneration> {
    let mut brief = s.brief.clone().ok_or_else(|| HostError::invalid("generate a set first"))?;
    brief.seed = seed;
    if brief.master_bpm.is_none() { brief.master_bpm = s.master_bpm; }
    let ps = &s.placements;
    let locked: Vec<bool> = ps.iter().map(|p| s.locks.iter().any(|l| l.placement_ids.contains(&p.id))).collect();
    if !locked.contains(&true) { return Err(HostError::invalid("lock the tracks to keep, then regenerate the rest")); }
    if !locked.contains(&false) { return Err(HostError::invalid("every track is locked: unlock the tracks to replace")); }
    let seg = |i: usize| s.schedule.segments.iter().find(|g| g.id == ps[i].id);
    let mut islands = Vec::new();
    let mut i = 0;
    while i < ps.len() {
        if !locked[i] { i += 1; continue; }
        let f = i;
        while i + 1 < ps.len() && locked[i + 1] { i += 1; }
        let e = i;
        i += 1;
        let first = seg(f).ok_or_else(|| HostError::invalid("locked track has no schedule segment"))?;
        // protected span in the accepted set: after the transition into the run, before the one out of it
        let a = if f == 0 { 0 } else { seg(f - 1).map(|g| g.out_end).unwrap_or(first.out_start) };
        let b = if e + 1 < ps.len() { seg(e + 1).map(|g| g.out_start).unwrap_or(s.schedule.total_frames) } else { s.schedule.total_frames };
        islands.push(crate::planner::Island {
            steps: ps[f..=e].iter().map(|p| crate::planner::LockedStep { placement_id: p.id.clone(), asset_id: p.asset_id.clone(), entry_bar: p.entry_bar, junction: p.junction }).collect(),
            at_start: f == 0, at_end: e + 1 == ps.len(), orig_start_s: ps[f].start_s, orig_out_start: first.out_start,
            layers: s.layers.iter().filter(|l| l.out_start >= a && l.out_end <= b).cloned().collect(),
        });
    }
    Ok(Regeneration { brief, islands })
}

// ---------------------------------------------------------------- export

fn ts(seconds: f64) -> String {
    let s = seconds.max(0.0);
    format!("{:02}:{:02}:{:02}", (s / 3600.0) as u64, ((s / 60.0) as u64) % 60, (s as u64) % 60)
}

/// Cue sheet: order, timestamps, recipes. Carries references, not exact automation.
pub fn cue_sheet(s: &Snapshot) -> String {
    let ride = s.brief.as_ref().map(|b| b.tempo_ride).unwrap_or(0.0);
    let tempo = match s.master_bpm {
        None => "-".to_string(),
        Some(b) if ride != 0.0 => format!("{b:.2} → {:.2} BPM (tempo ride {ride:+.2} BPM per transition, moving inside each overlap)", b + ride * s.placements.len().saturating_sub(1) as f64),
        Some(b) => format!("{b:.2} BPM (constant master tempo)"),
    };
    let mut o = format!("SUBMOTIF set: {}\nTempo: {tempo}\nDuration: {}\n\n", s.name, ts(s.duration_frames as f64 / s.project_rate_hz.max(1) as f64));
    for (i, p) in s.placements.iter().enumerate() {
        let how = p.junction.map(|j| format!("{:?} over {} bars (exit bar {}, entry bar {})", j.recipe, j.overlap_bars, j.exit_bar + 1, j.entry_bar + 1)).unwrap_or_else(|| "start".into());
        o.push_str(&format!("{:>2}. {}  {}  [{:+.1}%]  {}\n", i + 1, ts(p.start_s), p.title, (p.rate - 1.0) * 100.0, how));
    }
    // fade-out ending (planner Ending::FadeOut): automation owned by "end"
    if let Some(f0) = s.schedule.automation.iter().filter(|a| a.owner == "end").map(|a| a.frame).min() {
        o.push_str(&format!("    {}  fade out to the end of the set\n", ts(f0 as f64 / s.project_rate_hz.max(1) as f64)));
    }
    if !s.layers.is_empty() {
        o.push_str("\nLayers (extra decks):\n");
        for l in &s.layers {
            let fs = s.project_rate_hz.max(1) as f64;
            let bridge = if l.kind == "bridge" { ", bridge across the transition" } else { "" };
            // a loop repeats a few bars of the source across the held bars (ADR-074)
            let what = if l.loop_bars > 0 { format!("bars {}–{} looped {}× for {} bars", l.source_bar + 1, l.source_bar + l.loop_bars, l.bars / l.loop_bars, l.bars) }
                else { format!("{} bars from bar {}", l.bars, l.source_bar + 1) };
            o.push_str(&format!("    {}–{}  {} ({}) on deck {} ({what}, {:+.0} dB, low cut{}{bridge})\n", ts(l.out_start as f64 / fs), ts(l.out_end as f64 / fs),
                l.title, l.role.label(), l.deck + 1, l.gain_db, if l.mid_cut_db < 0.0 { ", mid cut" } else { "" }));
        }
    }
    o.push_str("\nTimestamps mark where each track enters; mix automation is stored in the project, not in this sheet.\n");
    o
}

/// Credits of the openly licensed material (ADR-076) in a set: its tracks and layers, one entry per source item.
pub fn credits(db: &Db, s: &Snapshot) -> Result<Vec<crate::opencatalog::Credit>> {
    let ids: Vec<&str> = s.placements.iter().map(|p| p.asset_id.as_str()).chain(s.layers.iter().map(|l| l.asset_id.as_str())).collect();
    crate::opencatalog::credits_for(db, &ids)
}

/// The cue sheet followed by the credits block when the set uses openly licensed tracks.
pub fn cue_sheet_with_credits(db: &Db, s: &Snapshot) -> Result<String> {
    let mut o = cue_sheet(s);
    let c = crate::opencatalog::credits_text(&credits(db, s)?);
    if !c.is_empty() { o.push('\n'); o.push_str(&c); }
    Ok(o)
}

pub fn m3u(db: &Db, s: &Snapshot) -> Result<String> {
    let mut o = String::from("#EXTM3U\n");
    for p in &s.placements {
        let path = crate::library::verified_path(db, &p.asset_id)?;
        o.push_str(&format!("#EXTINF:-1,{}\n{}\n", p.title.replace('\n', " "), path.to_string_lossy()));
    }
    // players ignore unknown # lines; the credits stay with the list
    for line in crate::opencatalog::credits_text(&credits(db, s)?).lines() { o.push_str(&format!("# {}\n", line.trim_start())); }
    Ok(o)
}

#[derive(Debug, Clone, Serialize)]
pub struct RenderReport { pub path: String, pub frames: u64, pub peak_dbfs: f64, pub clipped_samples: u64, pub nonfinite_samples: u64, pub status: &'static str, pub issues: Vec<schedule::Issue> }

/// Full offline render of a snapshot to 24-bit WAV through the shared engine core.
/// `set.wav` → `set.credits.txt`
pub fn credits_path(dest: &std::path::Path) -> std::path::PathBuf { dest.with_extension("credits.txt") }

pub fn render_wav(db: &Mutex<Db>, s: &Snapshot, models: &[TrackModel], dest: &std::path::Path, progress: &dyn Fn(f64), cancel: &dyn Fn() -> bool) -> Result<RenderReport> {
    let frames: HashMap<String, f64> = models.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let idents = s.placements.iter().map(|p| (&p.asset_id, &p.sha256, &p.title)).chain(s.layers.iter().map(|l| (&l.asset_id, &l.sha256, &l.title)));
    for (id, sha, title) in idents {
        let m = models.iter().find(|t| &t.id == id).ok_or_else(|| HostError::unavailable(format!("'{title}' is not available")))?;
        if !sha.is_empty() && &m.sha256 != sha { return Err(HostError::conflict(format!("'{title}' changed since planning"))); }
    }
    let max_rate = s.brief.as_ref().map(|b| b.max_rate_change).unwrap_or(0.08);
    let decks = s.schedule.segments.iter().map(|g| g.deck as usize + 1).max().unwrap_or(2).clamp(2, 4);
    let issues = schedule::validate(&s.schedule, &frames, max_rate, decks);
    if schedule::has_errors(&issues) { return Err(HostError::invalid(format!("schedule invalid: {}", issues[0].message))); }
    let mut loader = crate::transitions::DbLoader { db, models: models.iter().map(|t| (t.id.clone(), t.clone())).collect() };
    // RIFF/WAV caps data at 4 GiB (≈ 6 h 12 min at 48 kHz 24-bit stereo): refuse before rendering, not after.
    if (s.duration_frames.max(0) as u64) * 6 > u32::MAX as u64 - 36 {
        return Err(HostError::invalid("set is longer than a single WAV file allows (about 6 h at 48 kHz/24-bit); split the export"));
    }
    let mut w = schedule::WavWriter::create(dest, s.project_rate_hz)?;
    let (mut peak, mut clipped, mut nonfinite, mut done) = (0f32, 0u64, 0u64, 0u64);
    let mut first_clip: Option<u64> = None;
    let total = s.schedule.total_frames.max(1) as f64;
    schedule::render_stream(&s.schedule, &mut loader, 0, s.schedule.total_frames, 0, &mut |b: &[f32]| {
        for (k, &x) in b.iter().enumerate() {
            if !x.is_finite() { nonfinite += 1; } else {
                peak = peak.max(x.abs());
                if x.abs() >= 0.999 { clipped += 1; first_clip.get_or_insert(done + k as u64 / 2); }
            }
        }
        done += b.len() as u64 / 2;
        if done % (48000 * 10) < 512 { progress(done as f64 / total); }
        w.write(b)
    }, cancel)?;
    let n = w.finish()?;
    let mut gates = issues;
    if nonfinite > 0 { gates.push(schedule::Issue { severity: "error", code: "nonfinite", message: format!("{nonfinite} non-finite samples") }); }
    if let (true, Some(f)) = (clipped > 0, first_clip) {
        let t = f as f64 / s.project_rate_hz.max(1) as f64;
        // name the transition (if any) that was sounding at the first clipped sample
        let at = s.placements.iter().rev().find(|p| p.start_s <= t).map(|p| format!(" near “{}”", p.title)).unwrap_or_default();
        gates.push(schedule::Issue { severity: "error", code: "clipping",
            message: format!("{clipped} samples at full scale, first at {}{at}; lower channel trims — no limiter is applied", crate::util::fmt_mmss(t)) });
    }
    let status = if schedule::has_errors(&gates) { "failed_gate" } else { "full_render_verified" };
    // openly licensed material: the credits go next to the WAV (a WAV carries no readable credits itself)
    let credit_text = { let d = db.lock().unwrap(); crate::opencatalog::credits_text(&credits(&d, s)?) };
    if !credit_text.is_empty() { std::fs::write(credits_path(dest), credit_text)?; }
    Ok(RenderReport { path: dest.to_string_lossy().into_owned(), frames: n, peak_dbfs: 20.0 * (peak.max(1e-9) as f64).log10(), clipped_samples: clipped, nonfinite_samples: nonfinite, status, issues: gates })
}

// ------------------------------------------------------------------ portable projects

/// A project file that travels between libraries: the head snapshot plus the identity (sha256) of
/// every track it uses. It never contains audio. Importing remaps tracks by content hash.
pub const PORTABLE_FORMAT: &str = "submotif-project";
pub const PORTABLE_SCHEMA: u32 = 1;
const PORTABLE_MAX_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortableAsset { pub sha256: String, pub title: String, pub artist: Option<String> }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Portable {
    /// credits of openly licensed tracks (ADR-076); absent in projects without any
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub credits: Vec<crate::opencatalog::Credit>,
    pub format: String,
    pub schema: u32,
    pub exported_at: String,
    pub engine: String,
    pub snapshot: Snapshot,
    pub assets: Vec<PortableAsset>,
}

pub fn export_portable(db: &Db, project_id: &str) -> Result<String> {
    let (_, snap) = head(db, project_id)?;
    let mut assets: Vec<PortableAsset> = Vec::new();
    let idents: Vec<(String, String, String)> = snap.placements.iter().map(|p| (p.asset_id.clone(), p.sha256.clone(), p.title.clone()))
        .chain(snap.layers.iter().map(|l| (l.asset_id.clone(), l.sha256.clone(), l.title.clone()))).collect();
    for (id, sha, title) in idents {
        let research: bool = db.conn.query_row("SELECT COUNT(*) FROM derived_assets WHERE asset_id=?1 AND research_only=1", [&id], |r| r.get::<_, i64>(0))? > 0;
        if research { return Err(HostError::invalid(format!("'{title}' is a research-only stem; remove that layer before exporting a portable project"))); }
        if assets.iter().any(|a| a.sha256 == sha) { continue; }
        let artist: Option<String> = db.conn.query_row("SELECT artist FROM assets WHERE id=?1", [&id], |r| r.get(0)).optional()?.flatten();
        assets.push(PortableAsset { sha256: sha, title, artist });
    }
    let credits = credits(db, &snap)?;
    let doc = Portable { credits, format: PORTABLE_FORMAT.into(), schema: PORTABLE_SCHEMA, exported_at: now_utc(), engine: crate::engine::engine_version(), snapshot: snap, assets };
    serde_json::to_string_pretty(&doc).map_err(|e| HostError::new("internal", e.to_string()))
}

#[derive(Debug, Clone, Serialize)]
pub struct PortableImport { pub project_id: String, pub revision_id: String, pub name: String, pub tracks: usize, pub locks_rehashed: usize }

/// Imports a portable project as a NEW project. Refuses (importing nothing) if any track is missing
/// from this library, listing the missing titles. Locks are kept; their protected hashes are
/// recomputed because library-local ids change — reported in the result, never silent.
pub fn import_portable(db: &Db, text: &str) -> Result<PortableImport> {
    if text.len() > PORTABLE_MAX_BYTES { return Err(HostError::invalid("project file is too large")); }
    let doc: Portable = serde_json::from_str(text).map_err(|e| HostError::invalid(format!("not a SUBMOTIF project file ({e})")))?;
    if doc.format != PORTABLE_FORMAT { return Err(HostError::invalid("not a SUBMOTIF project file")); }
    if doc.schema > PORTABLE_SCHEMA || doc.snapshot.schema_version > SCHEMA_VERSION {
        return Err(HostError::new("unsupported", "project file was written by a newer version"));
    }
    let mut snap = doc.snapshot;
    if snap.placements.len() > 1000 || snap.schedule.automation.len() > 2_000_000 { return Err(HostError::invalid("project file is implausibly large")); }
    let name = snap.name.trim().to_string();
    if name.is_empty() || name.len() > 200 { return Err(HostError::invalid("project name")); }
    // remap content hashes -> local asset ids (ready assets only)
    let mut map: HashMap<String, String> = HashMap::new();
    let mut missing = Vec::new();
    let wanted: Vec<(String, String)> = snap.placements.iter().map(|p| (p.sha256.clone(), p.title.clone()))
        .chain(snap.layers.iter().map(|l| (l.sha256.clone(), l.title.clone()))).collect();
    for (sha, title) in &wanted {
        if map.contains_key(sha) { continue; }
        if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) { return Err(HostError::invalid("bad track identity in project file")); }
        let id: Option<String> = db.conn.query_row("SELECT id FROM assets WHERE sha256=?1 AND status='ready' ORDER BY created_at LIMIT 1", [sha], |r| r.get(0)).optional()?;
        match id { Some(id) => { map.insert(sha.clone(), id); } None => missing.push(title.clone()) }
    }
    if !missing.is_empty() {
        missing.dedup();
        return Err(HostError::new("missing_tracks", format!("nothing imported: {} track(s) are not in this library (import the same audio files first): {}", missing.len(), missing.join(", "))));
    }
    let old_ids: HashMap<String, String> = snap.placements.iter().map(|p| (p.asset_id.clone(), map[&p.sha256].clone()))
        .chain(snap.layers.iter().map(|l| (l.asset_id.clone(), map[&l.sha256].clone()))).collect();
    for l in &mut snap.layers {
        l.over_asset_id = old_ids.get(&l.over_asset_id).cloned().unwrap_or_default();
        l.asset_id = map[&l.sha256].clone();
    }
    for p in &mut snap.placements {
        p.asset_id = map[&p.sha256].clone();
        p.grid_id = None;       // planned on the exporter's grid; source frames are exact because the audio hash matches
        p.analysis_id = None;
    }
    for sg in &mut snap.schedule.segments {
        sg.asset_id = old_ids.get(&sg.asset_id).cloned().ok_or_else(|| HostError::invalid("schedule references a track that is not placed"))?;
    }
    let mut rehashed = 0;
    for i in 0..snap.locks.len() {
        let ids = snap.locks[i].placement_ids.clone();
        let h = lock_hash(&snap, &ids).ok_or_else(|| HostError::invalid("lock references a missing placement"))?;
        if h != snap.locks[i].protected_hash { rehashed += 1; }
        snap.locks[i].protected_hash = h;
    }
    let (project_id, base) = create(db, &name, snap.project_rate_hz)?;
    snap.project_id = project_id.clone();
    snap.render_status = "imported_unverified".into();
    let tracks = snap.placements.len();
    let revision_id = commit(db, &project_id, Some(&base), &snap, "user", "import portable project")?;
    Ok(PortableImport { project_id, revision_id, name, tracks, locks_rehashed: rehashed })
}

// ------------------------------------------------------------------ insight (read-only explanation)

#[derive(Debug, Clone, Serialize)]
pub struct StepInsight { pub placement_id: String, pub score: Option<f64>, pub notes: Vec<String> }

#[derive(Debug, Clone, Serialize)]
pub struct Insight {
    /// None when a placed track is no longer analysed in the library (never estimated from nothing)
    pub development: Option<crate::models::Development>,
    pub steps: Vec<StepInsight>,
}

/// Explains an accepted snapshot with the same models the planner used: per-transition notes and the
/// set's development (tension / novelty / familiarity). Read-only; does not touch the revision.
pub fn insight(s: &Snapshot, models: &[TrackModel]) -> Insight {
    let by: HashMap<&str, &TrackModel> = models.iter().map(|m| (m.id.as_str(), m)).collect();
    let max_rate = s.brief.as_ref().map(|b| b.max_rate_change).unwrap_or(0.08);
    let ps = &s.placements;
    let steps = ps.iter().enumerate().map(|(i, p)| {
        let est = || -> Option<crate::transitions::Estimate> {
            let prev = ps.get(i.checked_sub(1)?)?;
            let (a, b, j) = (by.get(prev.asset_id.as_str())?, by.get(p.asset_id.as_str())?, p.junction.as_ref()?);
            Some(crate::transitions::estimate(a, b, j, prev.rate, p.rate, max_rate))
        };
        let est = est();
        StepInsight { placement_id: p.id.clone(), score: est.as_ref().map(|e| e.score), notes: est.map(|e| e.notes).unwrap_or_default() }
    }).collect();
    let tracks: Option<Vec<&TrackModel>> = ps.iter().map(|p| by.get(p.asset_id.as_str()).copied()).collect();
    let development = tracks.map(|t| {
        let played: Vec<(i64, i64)> = ps.iter().enumerate().map(|(i, p)| {
            let exit = ps.get(i + 1).and_then(|n| n.junction.as_ref()).map(|j| j.exit_bar + j.overlap_bars as i64).unwrap_or(t[i].bar_count());
            (p.entry_bar, exit)
        }).collect();
        crate::models::development(&t, &played)
    });
    Insight { development, steps }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::{self, tests::synth};

    fn base() -> Snapshot {
        Snapshot { schema_version: SCHEMA_VERSION, project_id: "p".into(), name: "t".into(), project_rate_hz: 44100, master_bpm: None, brief: None,
            placements: vec![], locks: vec![], schedule: Schedule { rate_hz: 44100, ..Default::default() }, duration_frames: 0,
            generator: json!(null), render_status: "empty".into(), layers: vec![] }
    }

    fn library(bpms: &[f64]) -> Vec<TrackModel> {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.8), (48, "exit", 0.9)];
        bpms.iter().enumerate().map(|(i, &bpm)| { let mut t = synth(&format!("T{i}"), 64, segs, cues); t.bpm = Some(bpm); t }).collect()
    }

    fn brief(duration_s: f64) -> Brief {
        Brief { duration_s, tolerance_s: 60.0, pool: None, start: None, end: None, exclude: vec![], master_bpm: None,
            max_rate_change: 0.06, recipes: None, energy_corridor: vec![], seed: 3, beam_width: 16, alternatives: 3, min_play_bars: 32,
            time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, expectation_target: None, stream_weights: None,
            target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(crate::models::LEAD_OVERLAP_MAX_S), layer_loops: true, chapters: vec![] }
    }

    fn regenerate(m: &[TrackModel], s1: &Snapshot, seed: u64) -> Vec<Snapshot> {
        let g = regeneration_inputs(s1, seed).unwrap();
        let r = planner::plan_with_locks(m, &g.brief, &g.islands).unwrap();
        assert!(!r.candidates.is_empty(), "{:?}", r.diagnostics);
        r.candidates.iter().map(|c| snapshot_from_candidate(s1, c, m, &g.brief)).collect()
    }

    /// A set generated without an opening track or master tempo plays at the pool's median tempo.
    /// Regenerating after locks must keep that tempo, or every locked track changes rate and the
    /// lock check refuses the result.
    #[test]
    fn regenerate_keeps_locked_material() {
        let m = library(&[118.0, 119.0, 121.0, 122.0, 123.0, 124.0]);
        let b = brief(480.0);
        let r = planner::plan(&m, &b).unwrap();
        let c = &r.candidates[0];
        let first_bpm = m.iter().find(|t| t.id == c.steps[0].asset_id).unwrap().bpm.unwrap();
        assert!((c.master_bpm - first_bpm).abs() > 0.5, "fixture must open on a track away from the median tempo");
        let mut s1 = snapshot_from_candidate(&base(), c, &m, &b);
        add_lock(&mut s1, vec!["p0".into(), "p1".into()]).unwrap();
        for s2 in regenerate(&m, &s1, 9) {
            assert_eq!(s2.master_bpm, s1.master_bpm);
            verify_locks(&s1, &s2, "regenerate").unwrap();
        }
    }

    /// Locks in the middle of the set: the locked run keeps its tracks, passages and the transition
    /// between them, its lock follows it to new placement numbers, and the tracks around it change.
    #[test]
    fn middle_lock_is_kept_while_the_rest_changes() {
        let m = library(&[124.0; 9]);
        let b = brief(720.0);
        let r = planner::plan(&m, &b).unwrap();
        let mut s1 = snapshot_from_candidate(&base(), &r.candidates[0], &m, &b);
        let n = s1.placements.len();
        assert!(n >= 5, "fixture needs room around a middle run, got {n} tracks");
        add_lock(&mut s1, vec!["p2".into(), "p3".into()]).unwrap();
        let kept: Vec<(String, i64)> = s1.placements[2..4].iter().map(|p| (p.asset_id.clone(), p.entry_bar)).collect();
        let inner = s1.placements[3].junction;
        let mut others_changed = false;
        for seed in [11, 12] {
            for s2 in regenerate(&m, &s1, seed) {
                verify_locks(&s1, &s2, "regenerate").unwrap();
                let ids = &s2.locks[0].placement_ids;
                let pos: Vec<usize> = ids.iter().map(|id| s2.placements.iter().position(|p| &p.id == id).unwrap()).collect();
                assert_eq!(pos[1], pos[0] + 1, "locked run stays consecutive");
                assert!(pos[0] > 0 && pos[1] + 1 < s2.placements.len(), "the run stays in the middle");
                assert_eq!(pos.iter().map(|&i| (s2.placements[i].asset_id.clone(), s2.placements[i].entry_bar)).collect::<Vec<_>>(), kept);
                assert_eq!(s2.placements[pos[1]].junction, inner, "transition between locked neighbours kept");
                let order = |s: &Snapshot| s.placements.iter().map(|p| p.asset_id.clone()).collect::<Vec<_>>();
                others_changed |= order(&s2) != order(&s1);
                eprintln!("run at {:?} start {:.1}s (was {:.1}s): {:?}", pos, s2.placements[pos[0]].start_s, s1.placements[2].start_s, order(&s2));
            }
        }
        assert!(others_changed, "regeneration replaces the unlocked tracks");
        // the lock check still sees through renumbering: changing locked content is refused
        let mut bad = regenerate(&m, &s1, 11).remove(0);
        let i = bad.placements.iter().position(|p| p.id == bad.locks[0].placement_ids[1]).unwrap();
        bad.placements[i].entry_bar += 8;
        assert!(verify_locks(&s1, &bad, "edit").is_err());
        let mut moved = regenerate(&m, &s1, 11).remove(0);
        moved.locks[0].placement_ids = vec!["p0".into(), "p1".into()];
        assert!(verify_locks(&s1, &moved, "edit").is_err(), "a lock cannot be re-pointed at other tracks");
    }

    /// The run moves: the tracks before it are avoided and replaced by tracks of other lengths, so it
    /// starts at another time, possibly under another placement number and on the other deck. Its
    /// internal transition is shifted, not recomputed, and the lock check accepts it.
    #[test]
    fn middle_lock_moves_with_the_tracks_before_it() {
        let segs = |n: i64| vec![(0, 16, "intro"), (16, n - 16, "core"), (n - 16, n, "outro")];
        let m: Vec<TrackModel> = [64, 64, 64, 64, 96, 80, 96, 80, 112, 48].iter().enumerate().map(|(i, &n)| {
            let sg = segs(n);
            let sg: Vec<(i64, i64, &str)> = sg.iter().map(|x| (x.0, x.1, x.2)).collect();
            synth(&format!("T{i}"), n, &sg, &[(0, "entry", 0.9), (32, "exit", 0.8), (n - 16, "exit", 0.9)])
        }).collect();
        let mut b = brief(420.0);
        b.pool = Some((0..4).map(|i| format!("T{i}")).collect());
        let r = planner::plan(&m, &b).unwrap();
        let mut s1 = snapshot_from_candidate(&base(), &r.candidates[0], &m, &b);
        assert!(s1.placements.len() >= 4, "{:?}", s1.placements.iter().map(|p| &p.title).collect::<Vec<_>>());
        add_lock(&mut s1, vec!["p2".into(), "p3".into()]).unwrap();
        // now: the whole library, but not the two opening tracks
        let mut br = s1.brief.clone().unwrap();
        br.pool = None;
        br.exclude = vec![s1.placements[0].asset_id.clone(), s1.placements[1].asset_id.clone()];
        s1.brief = Some(br);
        let rel_auto = |s: &Snapshot, i: usize| {
            let o = s.schedule.segments.iter().find(|g| g.id == s.placements[i - 1].id).unwrap().out_start;
            let owner = format!("t{i}");
            s.schedule.automation.iter().filter(|a| a.owner == owner).map(|a| (a.frame - o, a.control, a.value)).collect::<Vec<_>>()
        };
        let (mut moved, mut renumbered) = (false, false);
        for seed in [21, 22, 23] {
            for s2 in regenerate(&m, &s1, seed) {
                verify_locks(&s1, &s2, "regenerate").unwrap();
                let i = s2.placements.iter().position(|p| p.id == s2.locks[0].placement_ids[0]).unwrap();
                assert!(!br_excluded(&s1, &s2, i), "avoided tracks are not used");
                assert_eq!(rel_auto(&s2, i + 1), rel_auto(&s1, 3), "internal transition shifted, not recomputed");
                moved |= (s2.placements[i].start_s - s1.placements[2].start_s).abs() > 1.0;
                renumbered |= i != 2;
            }
        }
        eprintln!("moved {moved}, renumbered {renumbered}");
        assert!(moved, "the locked run should start at another time in some alternative");
    }

    fn br_excluded(s1: &Snapshot, s2: &Snapshot, _i: usize) -> bool {
        let ex = &s1.brief.as_ref().unwrap().exclude;
        s2.placements.iter().any(|p| ex.contains(&p.asset_id))
    }

    #[test]
    fn regeneration_needs_something_locked_and_something_free() {
        let m = library(&[124.0; 6]);
        let b = brief(480.0);
        let mut s = snapshot_from_candidate(&base(), &planner::plan(&m, &b).unwrap().candidates[0], &m, &b);
        assert!(regeneration_inputs(&s, 1).is_err());
        let all: Vec<String> = s.placements.iter().map(|p| p.id.clone()).collect();
        add_lock(&mut s, all).unwrap();
        assert!(regeneration_inputs(&s, 1).err().unwrap().message.contains("every track is locked"));
    }
}
