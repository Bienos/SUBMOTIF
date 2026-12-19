//! Explicit taste profile and preference observations (SPECIFICATIONS/PERSONALISATION.md, first slice).
//!
//! Only what the user states is applied, deterministically: favourite tracks and preferred techniques
//! break ties in planner ranking (small, bounded bonus — never above estimated transition quality);
//! tracks/techniques marked "avoid" are excluded because the user said so; play length sets the minimum
//! bars per track. Project intent wins: anchors (start/end) are never excluded. Neutral mode applies
//! nothing. Observations (exposures and choices) are recorded for later evaluation only — no model is
//! trained and no taste prediction is claimed. Ignored suggestions are not recorded as negatives.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::planner::Brief;
use crate::transitions::{self, Recipe};
use crate::util::{new_id, now_utc};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const KEY: &str = "taste_profile";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlayLength { #[default] Short, Medium, Long }
impl PlayLength {
    pub fn min_bars(self) -> i64 { match self { PlayLength::Short => 32, PlayLength::Medium => 48, PlayLength::Long => 64 } }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Leaning { Prefer, #[default] Neutral, Avoid }

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Profile {
    /// Increments on every save; recorded with each plan so results stay traceable.
    #[serde(default)] pub version: u32,
    #[serde(default)] pub updated_at: String,
    /// Neutral mode: the profile is kept but not applied.
    #[serde(default)] pub neutral: bool,
    #[serde(default)] pub favourites: Vec<String>,
    #[serde(default)] pub avoid: Vec<String>,
    #[serde(default)] pub recipes: Vec<(Recipe, Leaning)>,
    #[serde(default)] pub play_length: PlayLength,
}

pub fn load(db: &Db) -> Profile {
    db.setting(KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default()
}

/// Saves a new version (CAS on `base_version` so two windows cannot silently overwrite each other).
pub fn save(db: &Db, base_version: u32, mut p: Profile) -> Result<Profile> {
    let cur = load(db);
    if cur.version != base_version { return Err(HostError::conflict("profile changed elsewhere; reload")); }
    if p.favourites.len() > 20_000 || p.avoid.len() > 20_000 || p.recipes.len() > 16 { return Err(HostError::invalid("profile too large")); }
    p.favourites.sort(); p.favourites.dedup();
    p.avoid.sort(); p.avoid.dedup();
    p.favourites.retain(|f| !p.avoid.contains(f));  // a track cannot be both; "avoid" is the later, explicit choice
    p.recipes.sort_by_key(|r| transitions::ALL.iter().position(|x| *x == r.0));
    p.recipes.dedup_by_key(|r| r.0);
    p.version = cur.version + 1;
    p.updated_at = now_utc();
    db.set_setting(KEY, &serde_json::to_value(&p).map_err(|e| HostError::new("internal", e.to_string()))?)?;
    Ok(p)
}

/// What the profile changed in a brief (shown to the user next to the plan).
#[derive(Debug, Clone, Serialize, Default)]
pub struct Applied { pub version: u32, pub neutral: bool, pub excluded: usize, pub favourites: usize, pub avoided_recipes: Vec<Recipe>, pub preferred_recipes: Vec<Recipe>, pub min_play_bars: i64, pub notes: Vec<String> }

pub fn apply(p: &Profile, brief: &mut Brief) -> Applied {
    let mut a = Applied { version: p.version, neutral: p.neutral, min_play_bars: brief.min_play_bars, ..Default::default() };
    if p.neutral { return a; }
    let anchors = [brief.start.clone(), brief.end.clone()];
    for id in &p.avoid {
        if anchors.iter().flatten().any(|x| x == id) { a.notes.push("an avoided track is an anchor of this brief and stays".into()); continue; }
        if !brief.exclude.contains(id) { brief.exclude.push(id.clone()); a.excluded += 1; }
    }
    brief.favourites = p.favourites.clone();
    a.favourites = p.favourites.len();
    a.avoided_recipes = p.recipes.iter().filter(|r| r.1 == Leaning::Avoid).map(|r| r.0).collect();
    a.preferred_recipes = p.recipes.iter().filter(|r| r.1 == Leaning::Prefer).map(|r| r.0).collect();
    if !a.avoided_recipes.is_empty() {
        let base = brief.recipes.clone().unwrap_or_else(|| transitions::ALL.to_vec());
        let kept: Vec<Recipe> = base.into_iter().filter(|r| !a.avoided_recipes.contains(r)).collect();
        if kept.is_empty() { a.notes.push("every allowed technique is marked avoid; ignoring technique preferences for this plan".into()); }
        else { brief.recipes = Some(kept); }
    }
    brief.preferred_recipes = a.preferred_recipes.clone();
    brief.min_play_bars = brief.min_play_bars.max(p.play_length.min_bars());
    a.min_play_bars = brief.min_play_bars;
    a
}

// ------------------------------------------------------------------ observations

/// kind: "set_exposure" (candidates shown), "set_accept", "transition_audition", "transition_render".
pub fn observe(db: &Db, kind: &str, context: Value, choice: Value) -> Result<()> {
    const KINDS: &[&str] = &["set_exposure", "set_accept", "transition_audition", "transition_render", "transition_compare", "anticipation_disagree", "set_undo", "set_skip", "edit_apply"];
    if !KINDS.contains(&kind) { return Err(HostError::invalid("observation kind")); }
    let ctx = json!({ "kind": kind, "context": context });
    db.conn.execute("INSERT INTO preference_observations(id, context_json, choice_json, created_at) VALUES (?1,?2,?3,?4)",
                    params![new_id(), ctx.to_string(), choice.to_string(), now_utc()])?;
    Ok(())
}

pub fn observation_count(db: &Db) -> Result<i64> {
    Ok(db.conn.query_row("SELECT COUNT(*) FROM preference_observations", [], |r| r.get(0))?)
}

/// Everything personal in one document (profile + observations), for the user to keep or inspect.
pub fn export(db: &Db) -> Result<String> {
    let mut st = db.conn.prepare("SELECT context_json, choice_json, created_at FROM preference_observations ORDER BY created_at, rowid")?;
    let obs: Vec<Value> = st.query_map([], |r| {
        let c: String = r.get(0)?; let ch: String = r.get(1)?; let t: String = r.get(2)?;
        Ok(json!({ "context": serde_json::from_str::<Value>(&c).unwrap_or(Value::Null), "choice": serde_json::from_str::<Value>(&ch).unwrap_or(Value::Null), "at": t }))
    })?.flatten().collect();
    serde_json::to_string_pretty(&json!({ "format": "submotif-taste", "schema": 1, "exported_at": now_utc(), "profile": load(db), "observations": obs }))
        .map_err(|e| HostError::new("internal", e.to_string()))
}

/// Deletes the profile and every observation (explicit user action).
pub fn reset(db: &Db) -> Result<()> {
    let tx = db.conn.unchecked_transaction()?;
    tx.execute("DELETE FROM preference_observations", [])?;
    tx.execute("DELETE FROM settings WHERE key IN (?1, 'learned_transition_model', 'learned_set_model')", [KEY])?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn brief() -> Brief {
        serde_json::from_value(json!({ "duration_s": 600.0, "pool": null, "start": "S", "end": null, "master_bpm": null, "recipes": null })).unwrap()
    }

    #[test]
    fn apply_is_explicit_and_bounded() {
        let mut p = Profile { favourites: vec!["F".into()], avoid: vec!["X".into(), "S".into()],
            recipes: vec![(Recipe::FilterOut, Leaning::Avoid), (Recipe::BassSwap, Leaning::Prefer)], play_length: PlayLength::Long, ..Default::default() };
        let mut b = brief();
        let a = apply(&p, &mut b);
        assert_eq!(b.exclude, vec!["X".to_string()], "anchor S is never excluded");
        assert_eq!(a.notes.len(), 1);
        assert!(!b.recipes.as_ref().unwrap().contains(&Recipe::FilterOut));
        assert_eq!(b.preferred_recipes, vec![Recipe::BassSwap]);
        assert_eq!(b.favourites, vec!["F".to_string()]);
        assert_eq!(b.min_play_bars, 64);
        // neutral applies nothing
        p.neutral = true;
        let mut b2 = brief();
        apply(&p, &mut b2);
        assert!(b2.exclude.is_empty() && b2.recipes.is_none() && b2.favourites.is_empty() && b2.min_play_bars == 32);
        // avoiding everything falls back instead of producing an impossible brief
        let all = Profile { recipes: transitions::ALL.iter().map(|r| (*r, Leaning::Avoid)).collect(), ..Default::default() };
        let mut b3 = brief();
        let a3 = apply(&all, &mut b3);
        assert!(b3.recipes.is_none() && !a3.notes.is_empty());
    }

    #[test]
    fn save_versions_dedups_and_resets() {
        let dir = std::env::temp_dir().join(format!("submotif-profile-{}", new_id()));
        let db = Db::open(&dir).unwrap();
        assert_eq!(load(&db), Profile::default());
        let p = save(&db, 0, Profile { favourites: vec!["a".into(), "a".into(), "b".into()], avoid: vec!["b".into()], ..Default::default() }).unwrap();
        assert_eq!((p.version, p.favourites.clone()), (1, vec!["a".to_string()]), "avoid wins over favourite");
        assert!(save(&db, 0, Profile::default()).is_err(), "stale base version is refused");
        observe(&db, "set_accept", json!({ "candidates": ["c0", "c1"] }), json!({ "chosen": "c1" })).unwrap();
        assert!(observe(&db, "liked_it", json!({}), json!({})).is_err());
        assert_eq!(observation_count(&db).unwrap(), 1);
        let ex: Value = serde_json::from_str(&export(&db).unwrap()).unwrap();
        assert_eq!(ex["profile"]["version"], 1);
        assert_eq!(ex["observations"][0]["choice"]["chosen"], "c1");
        reset(&db).unwrap();
        assert_eq!(observation_count(&db).unwrap(), 0);
        assert_eq!(load(&db), Profile::default());
        std::fs::remove_dir_all(&dir).ok();
    }
}
