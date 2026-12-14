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

fn placement_hash(p: &Placement, sched: &Schedule) -> String {
    // closure: the placement, its incoming junction and the automation it owns
    let idx = p.id.trim_start_matches('p');
    let owned: Vec<&schedule::Automation> = sched.automation.iter().filter(|a| a.owner == format!("t{idx}")).collect();
    sha256_bytes(canonical_json(&json!({ "placement": p, "automation": owned })).as_bytes())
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
        for l in &prev.locks {
            if !snap.locks.iter().any(|x| x.id == l.id) && reason != "unlock" { return Err(HostError::conflict("a lock was removed without an explicit unlock")); }
            let now = lock_hash(snap, &l.placement_ids);
            if now.as_deref() != Some(l.protected_hash.as_str()) && reason != "unlock" {
                return Err(HostError::conflict(format!("locked material changed (lock {}); unlock explicitly first", l.id)));
            }
        }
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

/// Undo: new head = parent of `base` (still CAS-checked; history is never deleted).
pub fn undo(db: &Db, project_id: &str, base: &str) -> Result<String> {
    let parent: Option<String> = db.conn.query_row("SELECT parent_id FROM project_revisions WHERE id=?1 AND project_id=?2", params![base, project_id], |r| r.get(0)).optional()?.flatten();
    let parent = parent.ok_or_else(|| HostError::invalid("nothing to undo"))?;
    let n = db.conn.execute("UPDATE projects SET head_revision_id=?1 WHERE id=?2 AND head_revision_id=?3", params![parent, project_id, base])?;
    if n != 1 { return Err(HostError::conflict("project changed since this view was loaded")); }
    Ok(parent)
}

fn lock_hash(s: &Snapshot, ids: &[String]) -> Option<String> {
    let mut parts = Vec::new();
    for id in ids { parts.push(placement_hash(s.placements.iter().find(|p| &p.id == id)?, &s.schedule)); }
    Some(sha256_bytes(parts.join(",").as_bytes()))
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
    Snapshot {
        schema_version: SCHEMA_VERSION, project_id: base.project_id.clone(), name: base.name.clone(), project_rate_hz: c.schedule.rate_hz,
        master_bpm: Some(c.master_bpm), brief: Some(brief.clone()), placements, locks: base.locks.clone(), schedule: c.schedule.clone(),
        duration_frames: c.schedule.total_frames,
        generator: json!({ "planner": crate::planner::PLANNER_VERSION, "seed": brief.seed, "score": c.score, "transition_mean": c.transition_mean, "worst_transition": c.worst_transition, "journey_penalty": c.journey_penalty }),
        layers: c.layers.clone(),
        render_status: "estimated".into(),
    }
}

pub fn add_lock(s: &mut Snapshot, placement_ids: Vec<String>) -> Result<String> {
    let h = lock_hash(s, &placement_ids).ok_or_else(|| HostError::invalid("unknown placement"))?;
    let id = new_id();
    s.locks.push(Lock { id: id.clone(), placement_ids, protected_hash: h });
    Ok(id)
}

/// Locked placements must form a leading prefix to regenerate the remainder.
pub fn locked_prefix(s: &Snapshot) -> Vec<(String, i64, Option<crate::transitions::Junction>)> {
    let locked: Vec<&String> = s.locks.iter().flat_map(|l| l.placement_ids.iter()).collect();
    let mut out = Vec::new();
    for p in &s.placements {
        if !locked.contains(&&p.id) { break; }
        out.push((p.asset_id.clone(), p.entry_bar, p.junction));
    }
    out
}

pub type Prefix = Vec<(String, i64, Option<crate::transitions::Junction>)>;

/// What "regenerate after locks" keeps: the brief (seed replaced, master tempo pinned), the locked
/// leading placements, and the accepted layers that lie inside the locked span.
pub struct Regeneration { pub brief: Brief, pub prefix: Prefix, pub keep_layers: Vec<crate::layering::Layer> }

/// Brief and locked prefix for "regenerate after locks".
/// The master tempo is pinned to the accepted set's: without it the planner would derive the tempo
/// from the first locked track, re-rate every locked placement, and the lock check would refuse the
/// result. Locks outside the leading run are refused here, before planning, rather than being
/// silently replaced and rejected on accept.
pub fn regeneration_inputs(s: &Snapshot, seed: u64) -> Result<Regeneration> {
    let mut brief = s.brief.clone().ok_or_else(|| HostError::invalid("generate a set first"))?;
    brief.seed = seed;
    if brief.master_bpm.is_none() { brief.master_bpm = s.master_bpm; }
    let prefix = locked_prefix(s);
    if prefix.is_empty() { return Err(HostError::invalid("lock the opening tracks to keep, then regenerate the rest")); }
    let stray: Vec<&str> = s.placements.iter().skip(prefix.len())
        .filter(|p| s.locks.iter().any(|l| l.placement_ids.contains(&p.id))).map(|p| p.title.as_str()).collect();
    if !stray.is_empty() {
        return Err(HostError::invalid(format!(
            "regeneration keeps an unbroken run of locked tracks from the opening; lock every track before {}, or unlock it",
            stray.join(", "))));
    }
    let span_end = s.schedule.segments.iter().find(|g| g.id == format!("p{}", prefix.len())).map(|g| g.out_start).unwrap_or(s.schedule.total_frames);
    let keep_layers = s.layers.iter().filter(|l| l.out_end <= span_end).cloned().collect();
    Ok(Regeneration { brief, prefix, keep_layers })
}

// ---------------------------------------------------------------- export

fn ts(seconds: f64) -> String {
    let s = seconds.max(0.0);
    format!("{:02}:{:02}:{:02}", (s / 3600.0) as u64, ((s / 60.0) as u64) % 60, (s as u64) % 60)
}

/// Cue sheet: order, timestamps, recipes. Carries references, not exact automation.
pub fn cue_sheet(s: &Snapshot) -> String {
    let mut o = format!("SUBMOTIF set: {}\nTempo: {} BPM (constant master tempo)\nDuration: {}\n\n", s.name,
        s.master_bpm.map(|b| format!("{b:.2}")).unwrap_or("-".into()), ts(s.duration_frames as f64 / s.project_rate_hz.max(1) as f64));
    for (i, p) in s.placements.iter().enumerate() {
        let how = p.junction.map(|j| format!("{:?} over {} bars (exit bar {}, entry bar {})", j.recipe, j.overlap_bars, j.exit_bar + 1, j.entry_bar + 1)).unwrap_or_else(|| "start".into());
        o.push_str(&format!("{:>2}. {}  {}  [{:+.1}%]  {}\n", i + 1, ts(p.start_s), p.title, (p.rate - 1.0) * 100.0, how));
    }
    if !s.layers.is_empty() {
        o.push_str("\nLayers (extra decks):\n");
        for l in &s.layers {
            let fs = s.project_rate_hz.max(1) as f64;
            let bridge = if l.kind == "bridge" { ", bridge across the transition" } else { "" };
            o.push_str(&format!("    {}–{}  {} on deck {} ({} bars from bar {}, {:+.0} dB, low cut{}{bridge})\n", ts(l.out_start as f64 / fs), ts(l.out_end as f64 / fs),
                l.title, l.deck + 1, l.bars, l.source_bar + 1, l.gain_db, if l.mid_cut_db < 0.0 { ", mid cut" } else { "" }));
        }
    }
    o.push_str("\nTimestamps mark where each track enters; mix automation is stored in the project, not in this sheet.\n");
    o
}

pub fn m3u(db: &Db, s: &Snapshot) -> Result<String> {
    let mut o = String::from("#EXTM3U\n");
    for p in &s.placements {
        let path = crate::library::verified_path(db, &p.asset_id)?;
        o.push_str(&format!("#EXTINF:-1,{}\n{}\n", p.title.replace('\n', " "), path.to_string_lossy()));
    }
    Ok(o)
}

#[derive(Debug, Clone, Serialize)]
pub struct RenderReport { pub path: String, pub frames: u64, pub peak_dbfs: f64, pub clipped_samples: u64, pub nonfinite_samples: u64, pub status: &'static str, pub issues: Vec<schedule::Issue> }

/// Full offline render of a snapshot to 24-bit WAV through the shared engine core.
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
    let doc = Portable { format: PORTABLE_FORMAT.into(), schema: PORTABLE_SCHEMA, exported_at: now_utc(), engine: crate::engine::engine_version(), snapshot: snap, assets };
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

    /// A set generated without an opening track or master tempo plays at the pool's median tempo.
    /// Regenerating after locks must keep that tempo, or every locked track changes rate and the
    /// lock check refuses the result.
    #[test]
    fn regenerate_keeps_locked_material() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.8), (48, "exit", 0.9)];
        let m: Vec<TrackModel> = [118.0, 119.0, 121.0, 122.0, 123.0, 124.0].iter().enumerate()
            .map(|(i, &bpm)| { let mut t = synth(&format!("T{i}"), 64, segs, cues); t.bpm = Some(bpm); t }).collect();
        let brief = Brief { duration_s: 480.0, tolerance_s: 60.0, pool: None, start: None, end: None, exclude: vec![], master_bpm: None,
            max_rate_change: 0.06, recipes: None, energy_corridor: vec![], seed: 3, beam_width: 16, alternatives: 3, min_play_bars: 32,
            time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, max_decks: 2, max_layers: 8 };
        let r = planner::plan(&m, &brief).unwrap();
        let c = &r.candidates[0];
        let first_bpm = m.iter().find(|t| t.id == c.steps[0].asset_id).unwrap().bpm.unwrap();
        assert!((c.master_bpm - first_bpm).abs() > 0.5, "fixture must open on a track away from the median tempo");
        let mut s1 = snapshot_from_candidate(&base(), c, &m, &brief);
        add_lock(&mut s1, vec!["p0".into(), "p1".into()]).unwrap();
        let g = regeneration_inputs(&s1, 9).unwrap();
        let (b2, prefix) = (g.brief, g.prefix);
        let r2 = planner::plan_with_prefix(&m, &b2, &prefix, &g.keep_layers).unwrap();
        assert!(!r2.candidates.is_empty(), "{:?}", r2.diagnostics);
        for cand in &r2.candidates {
            assert_eq!(cand.master_bpm, c.master_bpm);
            let s2 = snapshot_from_candidate(&s1, cand, &m, &b2);
            let l = &s1.locks[0];
            assert_eq!(lock_hash(&s2, &l.placement_ids).as_deref(), Some(l.protected_hash.as_str()), "locked opening changed in {}", cand.id);
        }
    }

    #[test]
    fn locks_after_a_gap_are_refused_before_planning() {
        let mut s = base();
        for i in 0..3 {
            s.placements.push(Placement { id: format!("p{i}"), asset_id: format!("T{i}"), sha256: String::new(), grid_id: None, analysis_id: None,
                entry_bar: 0, junction: None, rate: 1.0, title: format!("T{i}"), start_s: 0.0 });
        }
        s.brief = Some(serde_json::from_value(json!({ "duration_s": 600.0 })).unwrap());
        add_lock(&mut s, vec!["p0".into(), "p2".into()]).unwrap();
        let e = regeneration_inputs(&s, 1).err().unwrap();
        assert!(e.message.contains("T2"), "{}", e.message);
    }
}
