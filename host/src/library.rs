//! Local library: folder import with exact asset identity, queries, crates.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::util::{new_id, now_utc, sha256_file};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::path::{Path, PathBuf};

pub const DECODER_POLICY: &str = "miniaudio-0.11.26/f32/native-rate/stereo";
pub const SUPPORTED: &[&str] = &["wav", "wave", "aif", "aiff", "flac", "mp3"];

#[derive(Debug, Default, Serialize, Clone)]
pub struct ImportReport {
    pub scanned: usize,
    pub added: Vec<String>,
    pub duplicates: Vec<String>,
    pub relinked: usize,
    pub unsupported: usize,
    pub errors: Vec<String>,
}

fn title_artist(path: &Path) -> (String, Option<String>) {
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    match stem.split_once(" - ") {
        Some((a, t)) if !a.trim().is_empty() && !t.trim().is_empty() => (t.trim().to_string(), Some(a.trim().to_string())),
        _ => (stem, None),
    }
}

/// Untrusted-input bounds (SECURITY.md): files considered per import and bytes per audio file.
pub const MAX_IMPORT_FILES: usize = 50_000;
pub const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024 * 1024;

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: usize) {
    if depth > 16 || out.len() >= MAX_IMPORT_FILES { return; }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() { continue; } // no symlink traversal
        if ft.is_dir() {
            if p.file_name().map(|n| n.to_string_lossy().starts_with('.')).unwrap_or(false) { continue; }
            walk(&p, out, depth + 1);
        } else if ft.is_file() {
            if out.len() >= MAX_IMPORT_FILES { return; }
            out.push(p);
        }
    }
}

/// Import a folder (or single file). Identity = SHA-256 of file bytes + decoder policy.
pub fn import_path(db: &Db, root: &Path) -> Result<ImportReport> {
    let mut files = Vec::new();
    if root.is_file() { files.push(root.to_path_buf()); } else if root.is_dir() { walk(root, &mut files, 0); } else {
        return Err(HostError::invalid("path is not a readable file or folder"));
    }
    files.sort();
    let mut rep = ImportReport::default();
    if files.len() >= MAX_IMPORT_FILES { rep.errors.push(format!("stopped after {MAX_IMPORT_FILES} files; import sub-folders separately")); }
    for f in files {
        rep.scanned += 1;
        let ext = f.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        if !SUPPORTED.contains(&ext.as_str()) { rep.unsupported += 1; continue; }
        match std::fs::metadata(&f) {
            Ok(m) if m.len() == 0 => { rep.errors.push(format!("{}: empty file", f.display())); continue; }
            Ok(m) if m.len() > MAX_FILE_BYTES => { rep.errors.push(format!("{}: larger than 2 GiB", f.display())); continue; }
            Err(e) => { rep.errors.push(format!("{}: {e}", f.display())); continue; }
            _ => {}
        }
        let (hash, bytes) = match sha256_file(&f) {
            Ok(x) => x,
            Err(e) => { rep.errors.push(format!("{}: {e}", f.display())); continue; }
        };
        let path_s = f.to_string_lossy().to_string();
        let existing: Option<String> = db.conn.query_row(
            "SELECT id FROM assets WHERE sha256=?1 AND decoder_policy=?2", params![hash, DECODER_POLICY], |r| r.get(0)).optional()?;
        let now = now_utc();
        match existing {
            Some(id) => {
                let had_path: bool = db.conn.query_row("SELECT COUNT(*) FROM asset_locations WHERE path=?1", [&path_s], |r| r.get::<_, i64>(0))? > 0;
                if had_path {
                    db.conn.execute("UPDATE asset_locations SET last_seen=?1, available=1 WHERE path=?2", params![now, path_s])?;
                } else {
                    db.conn.execute("INSERT INTO asset_locations(id, asset_id, path, last_seen, available) VALUES (?1,?2,?3,?4,1)",
                                    params![new_id(), id, path_s, now])?;
                    rep.relinked += 1;
                }
                db.conn.execute("UPDATE assets SET status='new' WHERE id=?1 AND status='missing'", [&id])?;
                rep.duplicates.push(id);
            }
            None => {
                // A path previously pointing at different bytes: the old location is no longer valid.
                db.conn.execute("DELETE FROM asset_locations WHERE path=?1", [&path_s])?;
                let id = new_id();
                let (title, artist) = title_artist(&f);
                db.conn.execute(
                    "INSERT INTO assets(id, sha256, decoder_policy, title, artist, format, file_bytes, status, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,'new',?8)",
                    params![id, hash, DECODER_POLICY, title, artist, ext, bytes as i64, now])?;
                db.conn.execute("INSERT INTO asset_locations(id, asset_id, path, last_seen, available) VALUES (?1,?2,?3,?4,1)",
                                params![new_id(), id, path_s, now])?;
                rep.added.push(id);
            }
        }
    }
    Ok(rep)
}

/// First available location whose bytes still match the asset hash.
pub fn verified_path(db: &Db, asset_id: &str) -> Result<PathBuf> {
    let (hash, size): (String, i64) = db.conn.query_row("SELECT sha256, file_bytes FROM assets WHERE id=?1", [asset_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?.ok_or_else(|| HostError::not_found("asset"))?;
    let mut stmt = db.conn.prepare("SELECT path FROM asset_locations WHERE asset_id=?1 ORDER BY last_seen DESC")?;
    let paths: Vec<String> = stmt.query_map([asset_id], |r| r.get(0))?.flatten().collect();
    for p in paths {
        let pb = PathBuf::from(&p);
        let Ok(meta) = std::fs::metadata(&pb) else {
            db.conn.execute("UPDATE asset_locations SET available=0 WHERE path=?1", [&p])?;
            continue;
        };
        if meta.len() as i64 != size { continue; }
        if let Ok((h, _)) = sha256_file(&pb) {
            if h == hash { return Ok(pb); }
        }
        db.conn.execute("UPDATE asset_locations SET available=0 WHERE path=?1", [&p])?;
    }
    db.conn.execute("UPDATE assets SET status='missing' WHERE id=?1", [asset_id])?;
    Err(HostError::unavailable("audio file missing or changed; relink by re-importing its folder"))
}

#[derive(Debug, Serialize, Clone)]
pub struct TrackSummary {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub format: Option<String>,
    pub status: String,
    pub error: Option<String>,
    pub duration_s: Option<f64>,
    pub source_rate: Option<i64>,
    pub bpm: Option<f64>,
    pub grid_status: Option<String>,
    pub grid_confidence: Option<f64>,
    pub key: Option<String>,
    pub camelot: Option<String>,
    pub key_confidence: Option<f64>,
    pub lufs: Option<f64>,
    pub energy_db: Option<f64>,
    pub kick_ratio: Option<f64>,
    pub labels: Vec<String>,
    /// derived stem: source asset id and kind (e.g. "stem:drums"); research builds only
    pub stem_of: Option<String>,
    pub stem_kind: Option<String>,
}

pub fn list_tracks(db: &Db, search: &str) -> Result<Vec<TrackSummary>> {
    let mut stmt = db.conn.prepare(
        "SELECT a.id, a.title, a.artist, a.format, a.status, a.error, a.decoded_frames, a.source_rate,
                g.bpm, g.status, g.confidence, r.summary_json, d.source_asset_id, d.kind
         FROM assets a LEFT JOIN asset_heads h ON h.asset_id=a.id
         LEFT JOIN grid_revisions g ON g.id=h.current_grid_id
         LEFT JOIN analysis_revisions r ON r.id=h.current_analysis_id
         LEFT JOIN derived_assets d ON d.asset_id=a.id
         WHERE (?1 = '' OR a.title LIKE '%' || ?1 || '%' OR a.artist LIKE '%' || ?1 || '%')
           AND (?2 = 1 OR d.research_only IS NULL OR d.research_only = 0)
         ORDER BY COALESCE(a.artist,''), a.title LIMIT 5000")?;
    let rows = stmt.query_map(rusqlite::params![search, crate::RESEARCH_STEMS as i64], |r| {
        let frames: Option<i64> = r.get(6)?;
        let rate: Option<i64> = r.get(7)?;
        let summary: Option<String> = r.get(11)?;
        Ok((TrackSummary {
            id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, format: r.get(3)?, status: r.get(4)?, error: r.get(5)?,
            duration_s: match (frames, rate) { (Some(f), Some(sr)) if sr > 0 => Some(f as f64 / sr as f64), _ => None },
            source_rate: rate, bpm: r.get(8)?, grid_status: r.get(9)?, grid_confidence: r.get(10)?,
            key: None, camelot: None, key_confidence: None, lufs: None, energy_db: None, kick_ratio: None, labels: vec![],
            stem_of: r.get(12)?, stem_kind: r.get(13)?,
        }, summary))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (mut t, summary) = row?;
        if let Some(s) = summary.and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()) {
            fill_summary(&mut t, &s);
        }
        out.push(t);
    }
    Ok(out)
}

pub(crate) fn fill_summary(t: &mut TrackSummary, s: &serde_json::Value) {
    t.key = s["key"]["name"].as_str().map(String::from);
    t.camelot = s["key"]["camelot"].as_str().map(String::from);
    t.key_confidence = s["key"]["confidence"].as_f64();
    t.lufs = s["loudness"]["integrated_lufs"].as_f64();
    if let Some(segs) = s["structure"]["segments"].as_array() {
        let mut e = 0.0; let mut k = 0.0; let mut n = 0.0;
        for sg in segs {
            let bars = sg["end_bar"].as_f64().unwrap_or(0.0) - sg["start_bar"].as_f64().unwrap_or(0.0);
            if let Some(lbl) = sg["label"].as_str() { if !t.labels.iter().any(|l| l == lbl) { t.labels.push(lbl.to_string()); } }
            e += sg["energy_db"].as_f64().unwrap_or(-60.0) * bars;
            k += sg["kick_ratio"].as_f64().unwrap_or(0.0) * bars;
            n += bars;
        }
        if n > 0.0 { t.energy_db = Some(e / n); t.kick_ratio = Some(k / n); }
    }
}

pub fn track_summary(db: &Db, id: &str) -> Result<TrackSummary> {
    let title: String = db.conn.query_row("SELECT title FROM assets WHERE id=?1", [id], |r| r.get(0)).optional()?
        .ok_or_else(|| HostError::not_found("track"))?;
    list_tracks(db, &title)?.into_iter().find(|t| t.id == id).ok_or_else(|| HostError::not_found("track"))
}

pub fn create_crate(db: &Db, name: &str) -> Result<String> {
    let name = name.trim();
    if name.is_empty() || name.len() > 200 { return Err(HostError::invalid("crate name")); }
    let id = new_id();
    db.conn.execute("INSERT INTO crates(id, name, created_at) VALUES (?1,?2,?3)", params![id, name, now_utc()])?;
    Ok(id)
}

pub fn set_crate_members(db: &Db, crate_id: &str, asset_ids: &[String]) -> Result<()> {
    let tx = db.conn.unchecked_transaction()?;
    tx.execute("DELETE FROM crate_members WHERE crate_id=?1", [crate_id])?;
    for (i, a) in asset_ids.iter().enumerate() {
        tx.execute("INSERT INTO crate_members(crate_id, asset_id, order_key) VALUES (?1,?2,?3)", params![crate_id, a, i as i64])?;
    }
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Serialize, Clone)]
pub struct Crate { pub id: String, pub name: String, pub members: Vec<String> }

pub fn list_crates(db: &Db) -> Result<Vec<Crate>> {
    let mut stmt = db.conn.prepare("SELECT id, name FROM crates ORDER BY created_at")?;
    let crates: Vec<(String, String)> = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.flatten().collect();
    let mut out = Vec::new();
    for (id, name) in crates {
        let mut m = db.conn.prepare("SELECT asset_id FROM crate_members WHERE crate_id=?1 ORDER BY order_key")?;
        let members = m.query_map([&id], |r| r.get(0))?.flatten().collect();
        out.push(Crate { id, name, members });
    }
    Ok(out)
}
