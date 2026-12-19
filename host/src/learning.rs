//! Learned musical preferences (SPECIFICATIONS/PERSONALISATION.md): a regularised Bradley–Terry
//! (pairwise logistic) model over the computational features of things the user compared.
//!
//! * Evidence: explicit A/B transition comparisons, and accepted set alternatives (the accepted option is
//!   preferred over the others shown together with it). Ignored suggestions are not evidence.
//! * Evaluation: chronological hold-out (last 25 %); feature normalisation fitted on the training part
//!   only; compared with the deterministic baseline (the estimate score already shown to the user).
//! * Use: only when there are ≥ MIN_PAIRS comparisons and the hold-out accuracy beats the baseline by
//!   ≥ 5 points; then a bounded term (±LEARNED_WEIGHT) re-ranks alternatives. Explicit profile settings
//!   always apply; neutral mode disables it. No claim of predicting taste beyond the measured hold-out.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::planner::Candidate;
use crate::transitions::{Estimate, Junction, Recipe, ALL};
use crate::util::now_utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const MIN_PAIRS: usize = 12;
/// Version of the feature layout. Observations and models of another version are never mixed: legacy evidence is
/// ignored (and counted), a stale stored model is not loaded. v2 adds an explicit "unknown" bit per risk family.
pub const FEATURE_VERSION: u32 = 2;
pub const LEARNED_WEIGHT: f64 = 0.08;
const FAMILIES: &[&str] = &["timing", "bass", "tonal", "stretch", "energy_step", "structure", "masking", "groove", "anticipation"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Kind { Transition, Set }

/// Transition features (v2): risk families (unknown → 0.0), one "unknown" bit per family, technique one-hot, overlap length.
pub fn transition_features(e: &Estimate, j: &Junction) -> Vec<f64> { features_from(&e.families, j) }

/// Same features from raw risk families (as shown in the UI) and the junction.
pub fn features_from(families: &[(String, f64)], j: &Junction) -> Vec<f64> {
    let mut v: Vec<f64> = FAMILIES.iter().map(|f| families.iter().find(|x| x.0 == *f).map(|x| x.1).unwrap_or(0.0)).collect();
    v.extend(FAMILIES.iter().map(|f| if families.iter().any(|x| x.0 == *f) { 0.0 } else { 1.0 }));
    v.extend(ALL.iter().map(|r| if *r == j.recipe { 1.0 } else { 0.0 }));
    v.push(j.overlap_bars as f64 / 32.0);
    v
}

/// Recipes there were before the staggered handover (ADR-075): vectors stored by then are short of the later recipes' slots.
const LEGACY_RECIPES: usize = 5;
/// Numbers before the recipe shares in a set's feature vector.
const SET_HEAD: usize = 7;

/// Brings a stored feature vector (`head` numbers, one slot per recipe, overlap) up to the current recipe list: the
/// recipes added since were never used in what was recorded, so their slots are 0. Other lengths pass unchanged.
fn upgrade(mut v: Vec<f64>, head: usize) -> Vec<f64> {
    if v.len() == head + LEGACY_RECIPES + 1 && ALL.len() > LEGACY_RECIPES {
        let overlap = v.pop().unwrap();
        v.extend(std::iter::repeat_n(0.0, ALL.len() - LEGACY_RECIPES));
        v.push(overlap);
    }
    v
}

/// Set features: transition quality, journey fit, pacing and development, technique mix, layers.
pub fn candidate_features(c: &Candidate) -> Vec<f64> {
    let n = c.steps.len().max(1) as f64;
    let mins = (c.duration_s / 60.0).max(1.0);
    let nov: Vec<f64> = c.development.novelty.iter().skip(1).flatten().cloned().collect();
    let ten: Vec<f64> = c.development.tension.iter().flatten().cloned().collect();
    let slope = if ten.len() >= 2 { ten[ten.len() - 1] - ten[0] } else { 0.0 };
    let mut v = vec![c.transition_mean, c.worst_transition, c.journey_penalty, n / mins,
                     nov.iter().sum::<f64>() / nov.len().max(1) as f64, slope, c.layers.len() as f64 / n];
    let js: Vec<&Junction> = c.steps.iter().filter_map(|s| s.junction.as_ref()).collect();
    for r in ALL { v.push(js.iter().filter(|j| j.recipe == *r).count() as f64 / js.len().max(1) as f64); }
    v.push(js.iter().map(|j| j.overlap_bars as f64).sum::<f64>() / js.len().max(1) as f64 / 32.0);
    v
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Pair { pub a: Vec<f64>, pub b: Vec<f64>, /// 1 = A preferred, 0 = B preferred, 0.5 = equal
    pub y: f64, /// deterministic baseline scores shown at the time (for the baseline comparison)
    pub base_a: f64, pub base_b: f64 }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Model {
    pub kind: Kind,
    pub trained_at: String,
    pub pairs: usize,
    pub weights: Vec<f64>,
    pub mean: Vec<f64>,
    pub sd: Vec<f64>,
    pub holdout_pairs: usize,
    pub holdout_accuracy: Option<f64>,
    pub baseline_accuracy: Option<f64>,
    /// applied to rankings only when evidence and hold-out performance are sufficient
    pub active: bool,
    pub reason: String,
    #[serde(default = "legacy_version")]
    pub feature_version: u32,
}
fn legacy_version() -> u32 { 1 }

impl Model {
    /// Learned utility of a feature vector (≈ log-odds scale); 0 for incompatible feature lengths.
    pub fn utility(&self, x: &[f64]) -> f64 {
        if x.len() != self.weights.len() { return 0.0; }
        x.iter().enumerate().map(|(i, v)| self.weights[i] * (v - self.mean[i]) / self.sd[i]).sum()
    }
    /// Bounded adjustment added to a deterministic score when the model is active.
    pub fn adjustment(&self, x: &[f64]) -> f64 { if self.active { LEARNED_WEIGHT * self.utility(x).tanh() } else { 0.0 } }
}

fn sigmoid(z: f64) -> f64 { 1.0 / (1.0 + (-z).exp()) }

/// Decided (non-tie) hold-out comparisons required before a model may influence rankings.
pub const MIN_HOLDOUT: usize = 20;

/// Fits the model with a chronological hold-out; returns it whether or not it qualifies to be active.
pub fn fit(kind: Kind, pairs: &[Pair]) -> Model {
    let dim = pairs.first().map(|p| p.a.len()).unwrap_or(0);
    let pairs: Vec<&Pair> = pairs.iter().filter(|p| p.a.len() == dim && p.b.len() == dim && p.a.iter().chain(&p.b).all(|x| x.is_finite())).collect();
    let mut m = Model { kind, trained_at: now_utc(), pairs: pairs.len(), weights: vec![0.0; dim], mean: vec![0.0; dim], sd: vec![1.0; dim],
                        holdout_pairs: 0, holdout_accuracy: None, baseline_accuracy: None, active: false, reason: String::new(), feature_version: FEATURE_VERSION };
    if pairs.len() < MIN_PAIRS || dim == 0 { m.reason = format!("needs at least {MIN_PAIRS} comparisons (have {})", pairs.len()); return m; }
    let split = (pairs.len() * 3) / 4;
    let (train, test) = pairs.split_at(split);
    // normalisation from training data only
    for i in 0..dim {
        let xs: Vec<f64> = train.iter().flat_map(|p| [p.a[i], p.b[i]]).collect();
        let mu = xs.iter().sum::<f64>() / xs.len() as f64;
        let sd = (xs.iter().map(|x| (x - mu).powi(2)).sum::<f64>() / xs.len() as f64).sqrt();
        m.mean[i] = mu; m.sd[i] = if sd > 1e-9 { sd } else { 1.0 };
    }
    let z = |m: &Model, p: &Pair| -> Vec<f64> { (0..dim).map(|i| (p.a[i] - p.b[i]) / m.sd[i]).collect() };
    let (lambda, lr) = (0.1, 0.1);
    let mut w = vec![0.0; dim];
    for _ in 0..600 {
        let mut g = vec![0.0; dim];
        for p in train {
            let d = z(&m, p);
            let pr = sigmoid(d.iter().zip(&w).map(|(a, b)| a * b).sum());
            for i in 0..dim { g[i] += (pr - p.y) * d[i]; }
        }
        for i in 0..dim { w[i] -= lr * (g[i] / train.len() as f64 + lambda * w[i]); }
    }
    m.weights = w;
    let decided: Vec<&&Pair> = test.iter().filter(|p| p.y != 0.5).collect();
    m.holdout_pairs = decided.len();
    if decided.len() >= MIN_HOLDOUT {
        // Half credit for a tie (a model that cannot separate the pair is not right half the time by luck of ordering).
        let acc = |f: &dyn Fn(&Pair) -> f64| decided.iter().map(|p| { let d = f(p); if d.abs() < 1e-12 { 0.5 } else if (d > 0.0) == (p.y > 0.5) { 1.0 } else { 0.0 } }).sum::<f64>() / decided.len() as f64;
        // The learned side is scored exactly as deployed: baseline score plus the bounded adjustment, per side.
        let deployed = |x: &[f64], base: f64| base + LEARNED_WEIGHT * m.utility(x).tanh();
        let learned = acc(&|p: &Pair| deployed(&p.a, p.base_a) - deployed(&p.b, p.base_b));
        let baseline = acc(&|p: &Pair| p.base_a - p.base_b);
        m.holdout_accuracy = Some(learned);
        m.baseline_accuracy = Some(baseline);
        // Must beat the built-in ranking, clear a floor, and beat chance by a one-sided ~95% margin.
        let chance_margin = 1.645 * (0.25 / decided.len() as f64).sqrt();
        m.active = learned >= baseline + 0.05 && learned >= 0.6 && learned > 0.5 + chance_margin;
        m.reason = if m.active { format!("hold-out accuracy {:.0}% vs {:.0}% for the built-in ranking", learned * 100.0, baseline * 100.0) }
                   else { format!("not better than the built-in ranking on recent choices ({:.0}% vs {:.0}%)", learned * 100.0, baseline * 100.0) };
    } else {
        m.reason = format!("needs at least {MIN_HOLDOUT} decided recent comparisons to evaluate (have {})", decided.len());
    }
    m
}

// ------------------------------------------------------------------ persistence (observations → pairs)

fn key(kind: Kind) -> &'static str { match kind { Kind::Transition => "learned_transition_model", Kind::Set => "learned_set_model" } }

/// The stored model, only if it was trained on the current feature layout.
pub fn load_model(db: &Db, kind: Kind) -> Option<Model> {
    db.setting(key(kind)).and_then(|v| serde_json::from_value::<Model>(v).ok()).filter(|m| m.feature_version == FEATURE_VERSION)
}

// ------------------------------------------------------------------ shadow mode
// A stored model (active or not) is checked against each NEW decided choice before that choice joins the
// training data, using the exact deployed score. The tally never changes rankings; it is the out-of-sample
// record shown to the user next to the built-in ranking.

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Shadow { pub feature_version: u32, pub decided: u32, pub learned_credit: f64, pub baseline_credit: f64 }

fn shadow_key(kind: Kind) -> String { format!("{}_shadow", key(kind)) }

pub fn shadow(db: &Db, kind: Kind) -> Shadow {
    db.setting(&shadow_key(kind)).and_then(|v| serde_json::from_value::<Shadow>(v).ok()).filter(|s| s.feature_version == FEATURE_VERSION).unwrap_or(Shadow { feature_version: FEATURE_VERSION, ..Default::default() })
}

fn credit(d: f64, y: f64) -> f64 { if d.abs() < 1e-12 { 0.5 } else if (d > 0.0) == (y > 0.5) { 1.0 } else { 0.0 } }

/// Scores one new decided pair with the stored model without using it for ranking.
pub fn shadow_observe(db: &Db, kind: Kind, a: &[f64], b: &[f64], base_a: f64, base_b: f64, y: f64) {
    if y == 0.5 { return; }
    let Some(m) = load_model(db, kind) else { return };
    if a.len() != m.weights.len() || b.len() != m.weights.len() || a.iter().chain(b).any(|x| !x.is_finite()) { return; }
    let dep = |x: &[f64], base: f64| base + LEARNED_WEIGHT * m.utility(x).tanh();
    let mut sh = shadow(db, kind);
    sh.decided += 1;
    sh.learned_credit += credit(dep(a, base_a) - dep(b, base_b), y);
    sh.baseline_credit += credit(base_a - base_b, y);
    if let Ok(v) = serde_json::to_value(&sh) { let _ = db.set_setting(&shadow_key(kind), &v); }
}

/// One side of an A/B comparison: the junction, its model risk families and the estimate score shown.
#[derive(Debug, Clone, Deserialize)]
pub struct CompareSide { pub junction: Junction, pub families: Vec<(String, f64)>, pub score: f64 }

/// Records an explicit A/B transition comparison (`choice`: "a", "b", "equal", "neither").
pub fn record_transition_comparison(db: &Db, a: &CompareSide, b: &CompareSide, choice: &str) -> Result<()> {
    let ok = |s: &CompareSide| s.score.is_finite() && s.families.len() <= 32 && s.families.iter().all(|f| f.0.len() <= 32 && f.1.is_finite() && (0.0..=1.0).contains(&f.1));
    if !ok(a) || !ok(b) { return Err(HostError::invalid("comparison values out of range")); }
    let y = match choice { "a" => 1.0, "b" => 0.0, "equal" => 0.5, "neither" => return crate::profile::observe(db, "transition_compare", json!({"choice": "neither"}), json!({})), _ => return Err(HostError::invalid("choice")) };
    let (fa, fb) = (features_from(&a.families, &a.junction), features_from(&b.families, &b.junction));
    shadow_observe(db, Kind::Transition, &fa, &fb, a.score, b.score, y);
    crate::profile::observe(db, "transition_compare",
        json!({ "fv": FEATURE_VERSION, "a": fa, "b": fb, "base_a": a.score, "base_b": b.score }), json!({ "y": y }))
}

/// Pairs from observations, oldest first.
pub fn pairs(db: &Db, kind: Kind) -> Result<Vec<Pair>> {
    let mut st = db.conn.prepare("SELECT context_json, choice_json FROM preference_observations ORDER BY created_at, rowid")?;
    let rows: Vec<(Value, Value)> = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.flatten()
        .map(|(c, ch)| (serde_json::from_str(&c).unwrap_or(Value::Null), serde_json::from_str(&ch).unwrap_or(Value::Null))).collect();
    let fv = |v: &Value| -> Vec<f64> { v.as_array().map(|a| a.iter().map(|x| x.as_f64().unwrap_or(f64::NAN)).collect()).unwrap_or_default() };
    let mut out = Vec::new();
    match kind {
        Kind::Transition => for (c, ch) in &rows {
            if c["kind"] != "transition_compare" || ch["y"].is_null() || c["context"]["fv"].as_u64() != Some(FEATURE_VERSION as u64) { continue; }
            let x = &c["context"];
            out.push(Pair { a: upgrade(fv(&x["a"]), FAMILIES.len()), b: upgrade(fv(&x["b"]), FAMILIES.len()), y: ch["y"].as_f64().unwrap_or(0.5), base_a: x["base_a"].as_f64().unwrap_or(0.0), base_b: x["base_b"].as_f64().unwrap_or(0.0) });
        },
        Kind::Set => for (c, ch) in &rows {
            if c["kind"] != "set_accept" { continue; }
            let token = &c["context"]["token"];
            let Some((ex, _)) = rows.iter().find(|(e, _)| e["kind"] == "set_exposure" && &e["context"]["token"] == token) else { continue };
            if ex["context"]["fv"].as_u64() != Some(FEATURE_VERSION as u64) { continue; }
            let shown = ex["context"]["candidates"].as_array().cloned().unwrap_or_default();
            let chosen = ch["chosen"].as_str().unwrap_or("");
            let Some(win) = shown.iter().find(|s| s["id"] == chosen) else { continue };
            for other in shown.iter().filter(|s| s["id"] != chosen) {
                if win["features"].is_null() || other["features"].is_null() { continue; }
                out.push(Pair { a: upgrade(fv(&win["features"]), SET_HEAD), b: upgrade(fv(&other["features"]), SET_HEAD), y: 1.0,
                                base_a: win["score"].as_f64().unwrap_or(0.0), base_b: other["score"].as_f64().unwrap_or(0.0) });
            }
        },
    }
    Ok(out)
}

/// Evidence recorded under an older feature layout: kept, never mixed in, reported.
pub fn legacy_observations(db: &Db) -> Result<i64> {
    let mut st = db.conn.prepare("SELECT context_json FROM preference_observations")?;
    let n = st.query_map([], |r| r.get::<_, String>(0))?.flatten().filter_map(|c| serde_json::from_str::<Value>(&c).ok())
        .filter(|c| matches!(c["kind"].as_str(), Some("transition_compare" | "set_exposure")) && c["context"]["fv"].as_u64() != Some(FEATURE_VERSION as u64)).count();
    Ok(n as i64)
}

/// Out-of-sample check of the stored set model on an accepted alternative (never changes rankings).
pub fn shadow_set_accept(db: &Db, token: &str, chosen: &str) {
    let Ok(mut st) = db.conn.prepare("SELECT context_json FROM preference_observations ORDER BY created_at, rowid") else { return };
    let ex = st.query_map([], |r| r.get::<_, String>(0)).ok().into_iter().flatten().flatten()
        .filter_map(|c| serde_json::from_str::<Value>(&c).ok()).find(|c| c["kind"] == "set_exposure" && c["context"]["token"] == token);
    let Some(ex) = ex else { return };
    if ex["context"]["fv"].as_u64() != Some(FEATURE_VERSION as u64) { return; }
    let shown = ex["context"]["candidates"].as_array().cloned().unwrap_or_default();
    let fv = |v: &Value| -> Vec<f64> { v.as_array().map(|a| a.iter().map(|x| x.as_f64().unwrap_or(f64::NAN)).collect()).unwrap_or_default() };
    let Some(win) = shown.iter().find(|s| s["id"] == chosen) else { return };
    for other in shown.iter().filter(|s| s["id"] != chosen) {
        shadow_observe(db, Kind::Set, &fv(&win["features"]), &fv(&other["features"]), win["score"].as_f64().unwrap_or(0.0), other["score"].as_f64().unwrap_or(0.0), 1.0);
    }
}

// ------------------------------------------------------------------ separate event kinds
/// Ratings (explicit A/B comparisons) and accepts are the only evidence. Applying, undoing and skipping are
/// logged as their own events and never turned into preference pairs.
pub const EVENT_KINDS: &[&str] = &["set_undo", "set_skip", "edit_apply"];

pub fn record_event(db: &Db, kind: &str, reference: &str) -> Result<()> {
    if !EVENT_KINDS.contains(&kind) || reference.len() > 80 { return Err(HostError::invalid("event")); }
    crate::profile::observe(db, kind, json!({ "ref": reference }), Value::Null)
}

pub fn event_counts(db: &Db) -> Result<std::collections::BTreeMap<String, i64>> {
    let mut st = db.conn.prepare("SELECT context_json FROM preference_observations")?;
    let mut m = std::collections::BTreeMap::new();
    for c in st.query_map([], |r| r.get::<_, String>(0))?.flatten().filter_map(|c| serde_json::from_str::<Value>(&c).ok()) {
        if let Some(k) = c["kind"].as_str().filter(|k| EVENT_KINDS.contains(k)) { *m.entry(k.to_string()).or_insert(0) += 1; }
    }
    Ok(m)
}

/// Re-fits from all recorded evidence and stores the model.
pub fn retrain(db: &Db, kind: Kind) -> Result<Model> {
    let m = fit(kind, &pairs(db, kind)?);
    db.set_setting(key(kind), &serde_json::to_value(&m).map_err(|e| HostError::new("internal", e.to_string()))?)?;
    Ok(m)
}

pub fn recipe_index(r: Recipe) -> usize { ALL.iter().position(|x| *x == r).unwrap_or(0) }

#[cfg(test)]
mod tests {
    use super::*;

    fn noise(i: u64) -> f64 { let mut x = i.wrapping_mul(0x9E3779B97F4A7C15) ^ 0xD1B54A32D192ED03; x ^= x >> 29; (x % 1000) as f64 / 1000.0 }

    /// a user who prefers low masking risk (feature 6); baseline gaps are small (close calls), since the deployed adjustment is bounded
    fn synthetic(n: usize, consistent: bool) -> Vec<Pair> {
        (0..n).map(|i| {
            let a: Vec<f64> = (0..15).map(|k| noise((i * 31 + k) as u64)).collect();
            let b: Vec<f64> = (0..15).map(|k| noise((i * 31 + k + 900) as u64)).collect();
            let y = if consistent { if a[6] < b[6] { 1.0 } else { 0.0 } } else if noise(i as u64 * 7 + 3) > 0.5 { 1.0 } else { 0.0 };
            Pair { base_a: 0.03 * noise(i as u64 * 13), base_b: 0.03 * noise(i as u64 * 17), a, b, y }
        }).collect()
    }

    #[test]
    fn vectors_stored_before_the_staggered_recipe_gain_its_slot_and_current_ones_are_left_alone() {
        let old: Vec<f64> = (0..FAMILIES.len() + LEGACY_RECIPES + 1).map(|i| i as f64).collect();
        let now = upgrade(old.clone(), FAMILIES.len());
        assert_eq!(now.len(), FAMILIES.len() + ALL.len() + 1);
        assert_eq!(&now[..FAMILIES.len() + LEGACY_RECIPES], &old[..FAMILIES.len() + LEGACY_RECIPES], "recipe slots keep their places");
        assert_eq!(now[FAMILIES.len() + LEGACY_RECIPES], 0.0, "the new recipe was never used then");
        assert_eq!(now.last(), old.last(), "overlap stays last");
        assert_eq!(upgrade(now.clone(), FAMILIES.len()), now);
        let ev = |x: &[f64]| x.len();
        assert_eq!(ev(&upgrade(vec![0.0; SET_HEAD + LEGACY_RECIPES + 1], SET_HEAD)), SET_HEAD + ALL.len() + 1);
        assert_eq!(upgrade(vec![1.0, 2.0], FAMILIES.len()), vec![1.0, 2.0], "unrelated lengths pass unchanged");
    }

    #[test]
    fn learns_a_consistent_preference_and_beats_the_baseline() {
        let m = fit(Kind::Transition, &synthetic(160, true));
        assert!(m.active, "{}", m.reason);
        assert!(m.holdout_accuracy.unwrap() > 0.8, "{:?}", m.holdout_accuracy);
        assert!(m.weights[6] < 0.0, "prefers lower masking risk: {:?}", m.weights);
        let lo = vec![0.5; 15]; let mut hi = lo.clone(); hi[6] = 0.9;
        assert!(m.adjustment(&lo) > m.adjustment(&hi));
        assert!(m.adjustment(&lo).abs() <= LEARNED_WEIGHT);
    }

    #[test]
    fn fit_is_invariant_to_which_side_is_called_a() {
        let pairs = synthetic(120, true);
        let swapped: Vec<Pair> = pairs.iter().map(|p| Pair { a: p.b.clone(), b: p.a.clone(), y: 1.0 - p.y, base_a: p.base_b, base_b: p.base_a }).collect();
        let (m1, m2) = (fit(Kind::Transition, &pairs), fit(Kind::Transition, &swapped));
        assert_eq!(m1.active, m2.active);
        assert!(m1.weights.iter().zip(&m2.weights).all(|(a, b)| (a - b).abs() < 1e-9), "weights equal under label swap");
        assert_eq!(m1.holdout_accuracy, m2.holdout_accuracy);
    }

    fn db() -> Db { Db::open(&std::env::temp_dir().join(format!("submotif-learning-{}", crate::util::new_id()))).unwrap() }

    #[test]
    fn missing_families_are_flagged_not_imputed_and_versions_never_mix() {
        let j = Junction { recipe: ALL[0], exit_bar: 8, entry_bar: 0, overlap_bars: 8, reveal: crate::transitions::Reveal::Phrase };
        let full: Vec<(String, f64)> = FAMILIES.iter().map(|f| (f.to_string(), 0.3)).collect();
        let part: Vec<(String, f64)> = full[..FAMILIES.len() - 2].to_vec();
        let (a, b) = (features_from(&full, &j), features_from(&part, &j));
        assert_eq!(a.len(), b.len());
        assert!(a[FAMILIES.len()..2 * FAMILIES.len()].iter().all(|x| *x == 0.0));
        assert_eq!(b[FAMILIES.len() - 1], 0.0, "missing value is 0, not a made-up 0.5");
        assert_eq!(b[2 * FAMILIES.len() - 1], 1.0, "and its unknown bit is set");
        // legacy (version-less) comparisons are counted but never trained on; a stale stored model is not loaded
        let d = db();
        crate::profile::observe(&d, "transition_compare", json!({ "a": [0.1], "b": [0.2], "base_a": 0.0, "base_b": 0.0 }), json!({ "y": 1.0 })).unwrap();
        assert_eq!(legacy_observations(&d).unwrap(), 1);
        assert!(pairs(&d, Kind::Transition).unwrap().is_empty());
        let mut old = fit(Kind::Transition, &[]); old.feature_version = 1;
        d.set_setting(key(Kind::Transition), &serde_json::to_value(&old).unwrap()).unwrap();
        assert!(load_model(&d, Kind::Transition).is_none());
    }

    #[test]
    fn shadow_tallies_new_choices_without_affecting_rankings_and_events_are_not_evidence() {
        let d = db();
        let m = fit(Kind::Transition, &synthetic(160, true));
        d.set_setting(key(Kind::Transition), &serde_json::to_value(&m).unwrap()).unwrap();
        let (a, b) = (vec![0.2; 15], { let mut v = vec![0.2; 15]; v[6] = 0.9; v });
        shadow_observe(&d, Kind::Transition, &a, &b, 0.0, 0.0, 1.0);   // user prefers the low-masking side, as the model expects
        shadow_observe(&d, Kind::Transition, &a, &b, 0.0, 0.0, 0.5);   // ties are not scored
        let s = shadow(&d, Kind::Transition);
        assert_eq!((s.decided, s.learned_credit, s.baseline_credit), (1, 1.0, 0.5), "baseline cannot separate this pair: half credit");
        assert_eq!(load_model(&d, Kind::Transition).unwrap(), m, "shadow never edits the model");
        for k in EVENT_KINDS { record_event(&d, k, "r1").unwrap(); }
        assert!(record_event(&d, "transition_compare", "x").is_err(), "ratings are not events");
        assert_eq!(event_counts(&d).unwrap().values().sum::<i64>(), 3);
        assert!(pairs(&d, Kind::Transition).unwrap().is_empty() && pairs(&d, Kind::Set).unwrap().is_empty());
    }

    #[test]
    fn all_ties_and_small_holdouts_never_activate() {
        let ties: Vec<Pair> = synthetic(100, true).into_iter().map(|p| Pair { y: 0.5, ..p }).collect();
        let m = fit(Kind::Transition, &ties);
        assert!(!m.active && m.holdout_accuracy.is_none(), "{}", m.reason);
        // a 12-decided-pair hold-out is too small even when the toy rule is perfect
        let m = fit(Kind::Transition, &synthetic(64, true));
        assert!(m.holdout_pairs < MIN_HOLDOUT && !m.active, "{} {}", m.holdout_pairs, m.reason);
    }

    #[test]
    fn stays_inactive_without_evidence_or_signal() {
        assert!(!fit(Kind::Transition, &synthetic(5, true)).active, "too few");
        let random = fit(Kind::Transition, &synthetic(80, false));
        assert!(!random.active, "random choices must not activate learning: {}", random.reason);
    }
}
