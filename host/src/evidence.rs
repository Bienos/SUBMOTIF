//! Passage evidence for drum content. The analyser's `kick_on` is a relative low-frequency activity heuristic, not
//! instrument recognition: it is never turned into "there is a kick". Instrument identity exists only where a person
//! marked it (manual) or where the content was programmed by this app (lessons/edits). Marks are scoped to one asset
//! hash + grid revision + source frames, so a re-grid or a different file never inherits them.
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::util::{new_id, now_utc};

pub const LABELS: [&str; 5] = ["kick", "no_kick", "clap", "hat", "bass_only"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DrumMark { pub id: String, pub asset_sha256: String, pub grid_id: String, pub start_frame: i64, pub end_frame: i64, pub label: String }

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Source { Analysed, Manual, Programmed }

#[derive(Debug, Clone, Serialize)]
pub struct PassageEvidence {
    pub source: Source,
    /// share of bars in the passage whose low band is above the track's own median (relative activity, 0..1)
    pub low_activity: Option<f64>,
    /// share of bars where the analyser's low-frequency pulse flag is on (heuristic; not a kick label)
    pub pulse_flag_share: Option<f64>,
    /// instrument identity, only from a person's marks; None otherwise
    pub confirmed_identity: Option<String>,
    /// overlapping marks disagree (e.g. kick and no_kick)
    pub conflict: bool,
}

pub fn add_mark(db: &Db, m: &TrackModel, start_frame: i64, end_frame: i64, label: &str) -> Result<DrumMark> {
    if !LABELS.contains(&label) { return Err(HostError::invalid("mark label")); }
    let grid = m.grid_id.clone().ok_or_else(|| HostError::invalid("track has no beat grid to anchor a mark to"))?;
    if start_frame < 0 || end_frame <= start_frame || end_frame as f64 > m.frames + 1.0 { return Err(HostError::invalid("mark range")); }
    let mark = DrumMark { id: new_id(), asset_sha256: m.sha256.clone(), grid_id: grid, start_frame, end_frame, label: label.into() };
    db.conn.execute("INSERT INTO drum_marks(id, asset_sha256, grid_id, start_frame, end_frame, label, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        params![mark.id, mark.asset_sha256, mark.grid_id, mark.start_frame, mark.end_frame, mark.label, now_utc()])?;
    Ok(mark)
}

pub fn delete_mark(db: &Db, id: &str) -> Result<()> { db.conn.execute("DELETE FROM drum_marks WHERE id=?1", [id])?; Ok(()) }

/// Marks that apply to this exact file and grid revision.
pub fn marks_for(db: &Db, m: &TrackModel) -> Result<Vec<DrumMark>> {
    let Some(grid) = &m.grid_id else { return Ok(vec![]) };
    let mut st = db.conn.prepare("SELECT id, asset_sha256, grid_id, start_frame, end_frame, label FROM drum_marks WHERE asset_sha256=?1 AND grid_id=?2 ORDER BY start_frame")?;
    let v = st.query_map(params![m.sha256, grid], |r| Ok(DrumMark { id: r.get(0)?, asset_sha256: r.get(1)?, grid_id: r.get(2)?, start_frame: r.get(3)?, end_frame: r.get(4)?, label: r.get(5)? }))?.flatten().collect();
    Ok(v)
}

#[derive(Debug, Clone, Serialize)]
pub struct MarkView { pub id: String, pub label: String, pub from_bar: i64, /// exclusive
    pub to_bar: i64, pub start_frame: i64, pub end_frame: i64 }

/// 0-based bar containing a source frame (None before the first bar). `tol` lets a whole-frame mark start match a
/// fractional bar start (marks store whole frames).
fn bar_of(m: &TrackModel, frame: f64, tol: f64) -> Option<i64> { let n = m.bars.start_frame.partition_point(|s| *s <= frame + tol); (n > 0).then(|| n as i64 - 1) }

/// Marks for review, expressed in bars of the current grid.
pub fn mark_views(db: &Db, m: &TrackModel) -> Result<Vec<MarkView>> {
    Ok(marks_for(db, m)?.into_iter().map(|k| {
        let a = bar_of(m, k.start_frame as f64, 1.0).unwrap_or(0);
        let b = bar_of(m, (k.end_frame - 1) as f64, 0.0).unwrap_or(a) + 1;
        MarkView { id: k.id, label: k.label, from_bar: a, to_bar: b, start_frame: k.start_frame, end_frame: k.end_frame }
    }).collect())
}

/// Deletes one mark, but only if it belongs to this exact file (ids from another track are refused).
pub fn delete_mark_for(db: &Db, m: &TrackModel, id: &str) -> Result<()> {
    if !marks_for(db, m)?.iter().any(|k| k.id == id) { return Err(HostError::not_found("mark")); }
    delete_mark(db, id)
}

/// Evidence for bars [from_bar, to_bar) of a track.
pub fn passage(m: &TrackModel, marks: &[DrumMark], from_bar: i64, to_bar: i64) -> PassageEvidence {
    let n = m.bars.start_frame.len() as i64;
    let (a, b) = (from_bar.clamp(0, n) as usize, to_bar.clamp(0, n) as usize);
    let fpb = m.frames_per_beat.unwrap_or(0.0);
    let frame = |i: usize| -> f64 { m.bars.start_frame.get(i).copied().unwrap_or_else(|| m.bars.start_frame.last().copied().unwrap_or(0.0) + 4.0 * fpb) };
    let (f0, f1) = (frame(a), frame(b));
    let hit: Vec<&DrumMark> = marks.iter().filter(|k| (k.start_frame as f64) < f1 && (k.end_frame as f64) > f0).collect();
    let conflict = hit.iter().any(|x| hit.iter().any(|y| (x.label == "kick") != (y.label == "kick") && ((x.label == "kick" && y.label == "no_kick") || (x.label == "no_kick" && y.label == "kick") || (x.label == "kick" && y.label == "bass_only") || (x.label == "bass_only" && y.label == "kick"))));
    let (low_activity, flag) = if b > a {
        let mut s = m.bars.low_db.clone(); s.sort_by(|x, y| x.partial_cmp(y).unwrap());
        let med = s.get(s.len() / 2).copied();
        let la = med.map(|md| (a..b).filter(|&i| m.bars.low_db.get(i).is_some_and(|v| *v > md)).count() as f64 / (b - a) as f64);
        let fl = (b - a > 0 && m.bars.kick_on.len() >= b).then(|| (a..b).filter(|&i| m.bars.kick_on[i]).count() as f64 / (b - a) as f64);
        (la, fl)
    } else { (None, None) };
    let identity = if hit.is_empty() || conflict { None } else { Some(hit[hit.len() - 1].label.clone()) };
    PassageEvidence { source: if identity.is_some() || conflict { Source::Manual } else { Source::Analysed }, low_activity, pulse_flag_share: flag, confirmed_identity: identity, conflict }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::synth;

    #[test]
    fn marks_over_fractional_bar_starts_read_back_in_the_same_bars() {
        let db = Db::open(&std::env::temp_dir().join(format!("submotif-evidence-{}", new_id()))).unwrap();
        let mut t = synth("A", 32, &[(0, 32, "core")], &[]);
        for s in t.bars.start_frame.iter_mut() { *s += 0.6; }
        // what the app does: whole-frame truncation of a fractional bar start
        add_mark(&db, &t, t.bars.start_frame[3] as i64, t.bars.start_frame[8] as i64, "kick").unwrap();
        let v = mark_views(&db, &t).unwrap();
        assert_eq!((v[0].from_bar, v[0].to_bar), (3, 8));
    }

    #[test]
    fn identity_only_from_a_person_and_scoped_to_asset_and_grid() {
        let db = Db::open(&std::env::temp_dir().join(format!("submotif-evidence-{}", new_id()))).unwrap();
        let t = synth("A", 32, &[(0, 32, "core")], &[]);
        // bass-only / clap-only style content: the analyser's pulse flag is on, yet no identity is claimed
        let ev = passage(&t, &[], 4, 8);
        assert_eq!(ev.source, Source::Analysed);
        assert!(ev.confirmed_identity.is_none() && ev.pulse_flag_share == Some(1.0), "heuristic flag is not an identity");
        let (f0, f1) = (t.bars.start_frame[4] as i64, t.bars.start_frame[8] as i64);
        add_mark(&db, &t, f0, f1, "bass_only").unwrap();
        let marks = marks_for(&db, &t).unwrap();
        let ev = passage(&t, &marks, 4, 8);
        assert_eq!((ev.source, ev.confirmed_identity.as_deref()), (Source::Manual, Some("bass_only")));
        assert!(passage(&t, &marks, 12, 16).confirmed_identity.is_none(), "marks stay on the marked span");
        let mut other_grid = t.clone(); other_grid.grid_id = Some("g-new".into());
        assert!(marks_for(&db, &other_grid).unwrap().is_empty(), "a new grid revision does not inherit marks");
        let mut other_file = t.clone(); other_file.sha256 = "other".into();
        assert!(marks_for(&db, &other_file).unwrap().is_empty());
        add_mark(&db, &t, f0, f1, "kick").unwrap();
        assert!(passage(&t, &marks_for(&db, &t).unwrap(), 4, 8).conflict, "contradicting marks are reported, not resolved");
        let v = mark_views(&db, &t).unwrap();
        assert_eq!((v[0].from_bar, v[0].to_bar), (4, 8), "marks are shown in bars of the current grid");
        let mut other = t.clone(); other.sha256 = "x".into();
        assert!(delete_mark_for(&db, &other, &v[0].id).is_err(), "cannot delete another file's mark");
        delete_mark_for(&db, &t, &v[1].id).unwrap();
        assert_eq!(marks_for(&db, &t).unwrap().len(), 1);
        add_mark(&db, &t, f0, f1, "kick").unwrap();
        assert!(add_mark(&db, &t, 5, 5, "kick").is_err() && add_mark(&db, &t, 0, 10, "snare").is_err());
    }
}
