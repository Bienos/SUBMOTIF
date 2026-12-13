//! RESEARCH BUILD ONLY (`research-stems` feature; ADR-056, ADR-060). Imports the stems written by the
//! research separation tool as derived library assets linked to their source. Nothing here runs the
//! separation: the app never spawns the tool (no shell from the UI); the user runs it on audio they own
//! or are authorised to process and the app imports its manifest. Release builds compile without this
//! module and hide research-derived assets.
use std::path::Path;

use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use serde_json::Value;

use crate::db::Db;
use crate::error::{HostError, Result};
use crate::util::{now_utc, sha256_file};

const KINDS: &[&str] = &["vocals", "drums", "bass", "other"];
const MAX_MANIFEST_BYTES: u64 = 4 << 20;

#[derive(Debug, Clone, Serialize)]
pub struct StemImport {
    pub source_asset_id: String,
    /// (kind, asset id) per stem
    pub stems: Vec<(String, String)>,
    pub generator: String,
    pub generator_revision: String,
    pub reconstruction_db: f64,
}

fn token(v: &Value, what: &str) -> Result<String> {
    let s = v.as_str().ok_or_else(|| HostError::invalid(format!("manifest: {what} missing")))?;
    if s.is_empty() || s.len() > 128 || !s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) {
        return Err(HostError::invalid(format!("manifest: {what} is not a plain identifier")));
    }
    Ok(s.to_string())
}

/// Validates `manifest_path` (written by the separation tool) against the library and imports its stems.
pub fn import_manifest(db: &Db, source_asset_id: &str, manifest_path: &Path) -> Result<StemImport> {
    let meta = std::fs::metadata(manifest_path).map_err(|_| HostError::invalid("manifest not readable"))?;
    if !meta.is_file() || meta.len() > MAX_MANIFEST_BYTES { return Err(HostError::invalid("manifest must be a JSON file under 4 MiB")); }
    let raw = std::fs::read(manifest_path)?;
    let m: Value = serde_json::from_slice(&raw).map_err(|e| HostError::invalid(format!("manifest is not JSON: {e}")))?;
    if m["research_only"] != Value::Bool(true) { return Err(HostError::invalid("manifest is not marked research_only")); }
    if m["authorised_audio_acknowledged"] != Value::Bool(true) { return Err(HostError::invalid("manifest lacks the authorised-audio acknowledgement")); }

    let (src_sha, src_title, src_artist): (String, String, Option<String>) = db.conn.query_row(
        "SELECT sha256, title, artist FROM assets WHERE id=?1", [source_asset_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?.ok_or_else(|| HostError::not_found("source track"))?;
    let is_stem: bool = db.conn.query_row("SELECT COUNT(*) FROM derived_assets WHERE asset_id=?1", [source_asset_id], |r| r.get::<_, i64>(0))? > 0;
    if is_stem { return Err(HostError::invalid("the source is itself a derived stem")); }
    if m["source"]["sha256"].as_str() != Some(src_sha.as_str()) {
        return Err(HostError::invalid("manifest was made from different audio than this track (SHA-256 mismatch)"));
    }
    let generator = token(&m["model"]["name"], "model name")?;
    let revision = token(&m["model"]["revision"], "model revision")?;
    let recon = m["reconstruction_db"].as_f64().filter(|x| x.is_finite())
        .ok_or_else(|| HostError::invalid("manifest: reconstruction check missing"))?;
    if recon > -60.0 { return Err(HostError::invalid(format!("stems do not reconstruct the source ({recon:.1} dB); refusing"))); }

    let dir = manifest_path.parent().ok_or_else(|| HostError::invalid("manifest has no folder"))?.canonicalize()?;
    let stems = m["stems"].as_object().ok_or_else(|| HostError::invalid("manifest: stems missing"))?;
    let mut files = Vec::new();
    for (kind, st) in stems {
        if !KINDS.contains(&kind.as_str()) { return Err(HostError::invalid(format!("manifest: unknown stem '{kind}'"))); }
        let name = st["file"].as_str().ok_or_else(|| HostError::invalid("manifest: stem file missing"))?;
        // a bare file name next to the manifest: no separators, no parent references
        if name.is_empty() || name.contains(['/', '\\']) || name.contains("..") || !name.to_ascii_lowercase().ends_with(".wav") {
            return Err(HostError::invalid(format!("manifest: stem file '{name}' must be a .wav next to the manifest")));
        }
        let p = dir.join(name).canonicalize().map_err(|_| HostError::invalid(format!("stem file '{name}' not found")))?;
        if p.parent() != Some(dir.as_path()) { return Err(HostError::invalid("stem file escapes the manifest folder")); }
        files.push((kind.clone(), p));
    }
    if files.is_empty() { return Err(HostError::invalid("manifest lists no stems")); }
    // check every stem before importing any, so a refused manifest leaves the library unchanged
    for (kind, p) in &files {
        let (hash, _) = sha256_file(p)?;
        let clash: Option<(String, Option<String>)> = db.conn.query_row(
            "SELECT a.id, d.source_asset_id FROM assets a LEFT JOIN derived_assets d ON d.asset_id=a.id WHERE a.sha256=?1 AND a.decoder_policy=?2",
            params![hash, crate::library::DECODER_POLICY], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        match clash {
            Some((_, None)) => return Err(HostError::invalid(format!("stem '{kind}' is identical to a track already in the library"))),
            Some((_, Some(s))) if s != source_asset_id => return Err(HostError::invalid(format!("stem '{kind}' is already linked to another track"))),
            _ => {}
        }
    }

    let manifest_json = String::from_utf8_lossy(&raw).to_string();
    let mut out = Vec::new();
    for (kind, p) in files {
        let rep = crate::library::import_path(db, &p)?;
        let id = rep.added.first().or(rep.duplicates.first()).cloned()
            .ok_or_else(|| HostError::invalid(format!("stem '{kind}' could not be imported: {}", rep.errors.join("; "))))?;
        let linked: bool = db.conn.query_row("SELECT COUNT(*) FROM derived_assets WHERE asset_id=?1", [&id], |r| r.get::<_, i64>(0))? > 0;
        if !linked {
            let tx = db.conn.unchecked_transaction()?;
            tx.execute("INSERT INTO derived_assets(asset_id, source_asset_id, kind, generator, generator_revision, research_only, manifest_json, created_at) VALUES (?1,?2,?3,?4,?5,1,?6,?7)",
                       params![id, source_asset_id, format!("stem:{kind}"), generator, revision, manifest_json, now_utc()])?;
            tx.execute("UPDATE assets SET title=?2, artist=?3 WHERE id=?1", params![id, format!("{src_title} — {kind} (stem)"), src_artist])?;
            tx.commit()?;
        }
        out.push((kind, id));
    }
    out.sort();
    Ok(StemImport { source_asset_id: source_asset_id.to_string(), stems: out, generator, generator_revision: revision, reconstruction_db: recon })
}
