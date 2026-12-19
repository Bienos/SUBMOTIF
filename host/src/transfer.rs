//! Transfer practice for the Return lesson: a local log of which real transitions the learner has compared and
//! how they answered an unhinted "which take has the lows leaving earlier?" on a pair they have not heard.
//! The correct answer is known from the edit (programmed on the host), never from a model. Personal data stays in
//! the local library; nothing is sent anywhere.
use rusqlite::params;
use serde::Serialize;
use std::collections::HashSet;

use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::landing::{self, TransferCandidate};
use crate::util::{new_id, now_utc};

pub const ANSWERS: [&str; 5] = ["scheduled", "earlier_low_exit", "both", "neither", "unsure"];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Progress {
    pub exposures: i64,
    pub repeats: i64,
    pub correct: i64,
    pub unsure: i64,
    pub last_exposure_at: Option<String>,
    /// at least one pair has been compared with the numbers visible, so an unhinted repeat is possible
    pub can_repeat: bool,
}

/// `kind` is "exposure" (compared with hints) or "repeat" (blind, unheard pair). For a repeat, `answer` is the
/// variant id the learner picked as having the earlier low exit; only "earlier_low_exit" is correct.
pub fn record(db: &Db, from_id: &str, to_id: &str, advance_beats: u32, kind: &str, answer: Option<&str>) -> Result<Progress> {
    if from_id.is_empty() || to_id.is_empty() || from_id.len() > 64 || to_id.len() > 64 || from_id == to_id { return Err(HostError::invalid("track ids")); }
    if !matches!(advance_beats, 4 | 8) { return Err(HostError::invalid("advance must be 4 or 8 beats")); }
    let correct = match (kind, answer) {
        ("exposure", None) => None,
        ("repeat", Some(a)) if ANSWERS.contains(&a) => Some(i64::from(a == "earlier_low_exit")),
        _ => return Err(HostError::invalid("trial kind/answer")),
    };
    db.conn.execute("INSERT INTO transfer_trials(id, from_id, to_id, advance_beats, kind, answer, correct, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        params![new_id(), from_id, to_id, advance_beats, kind, answer, correct, now_utc()])?;
    progress(db)
}

pub fn progress(db: &Db) -> Result<Progress> {
    let n = |sql: &str| -> Result<i64> { Ok(db.conn.query_row(sql, [], |r| r.get(0))?) };
    let exposures = n("SELECT COUNT(*) FROM transfer_trials WHERE kind='exposure'")?;
    Ok(Progress {
        exposures,
        repeats: n("SELECT COUNT(*) FROM transfer_trials WHERE kind='repeat'")?,
        correct: n("SELECT COUNT(*) FROM transfer_trials WHERE kind='repeat' AND correct=1")?,
        unsure: n("SELECT COUNT(*) FROM transfer_trials WHERE kind='repeat' AND answer='unsure'")?,
        last_exposure_at: db.conn.query_row("SELECT MAX(created_at) FROM transfer_trials WHERE kind='exposure'", [], |r| r.get(0))?,
        can_repeat: exposures > 0,
    })
}

/// Delete the practice log (it is personal data the user can clear).
pub fn reset(db: &Db) -> Result<()> { db.conn.execute("DELETE FROM transfer_trials", [])?; Ok(()) }

fn seen(db: &Db) -> Result<(HashSet<(String, String)>, HashSet<String>)> {
    let mut st = db.conn.prepare("SELECT from_id, to_id FROM transfer_trials")?;
    let rows: Vec<(String, String)> = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.flatten().collect();
    let pairs = rows.iter().map(|(a, b)| if a <= b { (a.clone(), b.clone()) } else { (b.clone(), a.clone()) }).collect();
    let tracks = rows.into_iter().flat_map(|(a, b)| [a, b]).collect();
    Ok((pairs, tracks))
}

/// A pair for the unhinted repeat: never compared in either direction, and preferably built from tracks the
/// learner has not met in any earlier trial. None until there has been an exposure, or when the library has no
/// further eligible pair.
pub fn repeat_candidate(db: &Db, models: &[TrackModel]) -> Result<Option<TransferCandidate>> {
    if !progress(db)?.can_repeat { return Ok(None); }
    let (pairs, tracks) = seen(db)?;
    let unseen_pair = |a: &TrackModel, b: &TrackModel| { let k = if a.id <= b.id { (a.id.clone(), b.id.clone()) } else { (b.id.clone(), a.id.clone()) }; !pairs.contains(&k) };
    let fresh = landing::transfer_candidates_where(models, 1, &|a, b| unseen_pair(a, b) && !tracks.contains(&a.id) && !tracks.contains(&b.id));
    if let Some(c) = fresh.into_iter().next() { return Ok(Some(c)); }
    Ok(landing::transfer_candidates_where(models, 1, &|a, b| unseen_pair(a, b)).into_iter().next())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Db { Db::open(&std::env::temp_dir().join(format!("submotif-transfer-{}", new_id()))).unwrap() }

    #[test]
    fn records_and_scores_from_the_known_answer() {
        let d = db();
        assert_eq!(progress(&d).unwrap(), Progress { exposures: 0, repeats: 0, correct: 0, unsure: 0, last_exposure_at: None, can_repeat: false });
        assert!(repeat_candidate(&d, &[]).unwrap().is_none());
        let p = record(&d, "a", "b", 4, "exposure", None).unwrap();
        assert!(p.can_repeat && p.exposures == 1 && p.last_exposure_at.is_some());
        record(&d, "c", "d", 4, "repeat", Some("earlier_low_exit")).unwrap();
        record(&d, "c", "e", 8, "repeat", Some("scheduled")).unwrap();
        let p = record(&d, "e", "f", 4, "repeat", Some("unsure")).unwrap();
        assert_eq!((p.repeats, p.correct, p.unsure), (3, 1, 1));
        reset(&d).unwrap();
        assert_eq!(progress(&d).unwrap().exposures, 0);
    }

    #[test]
    fn rejects_bad_input() {
        let d = db();
        assert!(record(&d, "a", "a", 4, "exposure", None).is_err());
        assert!(record(&d, "a", "b", 3, "exposure", None).is_err());
        assert!(record(&d, "a", "b", 4, "exposure", Some("unsure")).is_err());
        assert!(record(&d, "a", "b", 4, "repeat", None).is_err());
        assert!(record(&d, "a", "b", 4, "repeat", Some("lows")).is_err());
        assert!(record(&d, "a", "b", 4, "other", None).is_err());
        assert!(record(&d, &"x".repeat(65), "b", 4, "exposure", None).is_err());
        assert_eq!(progress(&d).unwrap().exposures, 0);
    }
}
