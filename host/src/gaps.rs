//! Crate gaps: what the user's own pool is missing for a brief or a planned set (R44 §5).
//!
//! Two kinds, both described from analysed data only (unknown keys or energies are left out, never guessed):
//! * **pool** — the pool cannot fill the requested length at the requested pace, or cannot give clearly
//!   different alternatives: roughly how many more tempo-reachable tracks would be needed.
//! * **bridge** — a weak planned transition: the track that would sit well *between* its two tracks
//!   (tempo window, Camelot keys compatible with both, what it must do musically).
//!
//! A gap is a search description, not a recommendation of any particular recording. The app uses it to filter
//! the user's own library (`retrieval::Filter`) and to open store searches the user runs; a licensed catalogue
//! adapter could consume the same description once a provider permits metadata search (providers.rs).
use crate::features::{effective_key, key_relation, KeyRelation, MainRole, TrackModel};
use crate::planner::{Brief, Candidate, PlanResult};
use serde::Serialize;

/// Transitions scoring below this (estimate score, 0..1) get a bridge gap.
pub const WEAK_TRANSITION: f64 = 0.8;
/// A risk family at or above this is named as the reason.
const FAMILY_FLAG: f64 = 0.5;
/// A single family this high also makes a gap (e.g. a distant key, which no longer dominates the score itself).
const STRONG_RISK: f64 = 0.75;
/// Within ±2.9 % a rate change shifts pitch by under half a semitone, so the listed keys stay valid.
pub const KEY_SAFE_RATE: f64 = 0.029;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Gap {
    /// "pool" or "bridge"
    pub kind: &'static str,
    /// bridge: index of the incoming step of the weak transition (the gap sits before it)
    pub before_step: Option<usize>,
    /// pool: approximate number of extra tempo-reachable tracks
    pub tracks_needed: Option<usize>,
    /// original tempo range a track needs (key list valid inside it)
    pub bpm_min: f64,
    pub bpm_max: f64,
    /// Camelot keys (as recorded, at original tempo) compatible with both neighbours; empty = no key constraint known
    pub keys: Vec<String>,
    /// what the missing track should do, in plain words
    pub wants: Vec<String>,
    pub reason: String,
    /// analysed library tracks outside this set that already fit (id, title), e.g. left out of the crate
    pub library_fits: Vec<(String, String)>,
}

/// Library tracks not in `used` whose original tempo and recorded key fit a gap (at most five).
fn library_fits(models: &[TrackModel], used: &[&str], lo: f64, hi: f64, keys: &[String]) -> Vec<(String, String)> {
    models.iter().filter(|t| {
        t.grid_qualified() && t.stem_of.is_none() && t.main_role() != MainRole::LayerTool && !used.contains(&t.id.as_str()) && t.bpm.is_some_and(|b| b >= lo - 1e-9 && b <= hi + 1e-9)
            && (keys.is_empty() || (t.key_confidence.unwrap_or(0.0) >= 0.15 && t.camelot.as_ref().is_some_and(|k| keys.iter().any(|x| x.eq_ignore_ascii_case(k.trim())))))
    }).take(5).map(|t| (t.id.clone(), t.title.clone())).collect()
}

fn camelot_name(k: (i32, char)) -> String { format!("{}{}", k.0, k.1) }

fn all_keys() -> impl Iterator<Item = (i32, char)> { (1..=12).flat_map(|n| [(n, 'A'), (n, 'B')]) }

fn compatible(r: KeyRelation) -> bool { matches!(r, KeyRelation::Same | KeyRelation::Adjacent | KeyRelation::Relative) }

/// Usable output seconds per placement at a pace (or the pool's typical play when no pace is set).
fn seconds_per_track(brief: &Brief, master: f64) -> f64 {
    let bars = brief.target_play_bars.unwrap_or(brief.min_play_bars.max(32) + 32) as f64;
    bars * 4.0 * 60.0 / master
}

/// Pool-level gaps for a plan result (call with the brief the plan used).
pub fn pool_gaps(models: &[TrackModel], brief: &Brief, result: &PlanResult) -> Vec<Gap> {
    let master = result.candidates.first().map(|c| c.master_bpm).or(brief.master_bpm).unwrap_or_else(|| {
        let mut b: Vec<f64> = models.iter().filter(|t| t.grid_qualified() && t.stem_of.is_none()).filter_map(|t| t.bpm).collect();
        b.sort_by(|x, y| x.partial_cmp(y).unwrap());
        b.get(b.len() / 2).copied().unwrap_or(124.0)
    });
    let (lo, hi) = (master / (1.0 + brief.max_rate_change), master / (1.0 - brief.max_rate_change));
    let reachable = models.iter().filter(|t| {
        t.grid_qualified() && t.stem_of.is_none() && !brief.exclude.contains(&t.id) && (brief.tools_in_main || t.main_role() != MainRole::LayerTool)
            && brief.pool.as_ref().is_none_or(|p| p.contains(&t.id)) && t.bpm.is_some_and(|b| b >= lo - 1e-9 && b <= hi + 1e-9)
    }).count();
    let per = seconds_per_track(brief, master);
    let needed = (brief.duration_s / per).ceil() as usize;
    let mut out = Vec::new();
    let pace = brief.target_play_bars.map(|b| format!("about {b} bars per track")).unwrap_or_else(|| "this length".into());
    if result.candidates.is_empty() && needed > reachable {
        out.push(Gap { kind: "pool", before_step: None, tracks_needed: Some(needed - reachable), bpm_min: lo, bpm_max: hi, keys: vec![], wants: vec![], library_fits: vec![],
            reason: format!("{reachable} track(s) reach {master:.1} BPM within ±{:.0}%; {:.0} min at {pace} needs about {needed}", brief.max_rate_change * 100.0, brief.duration_s / 60.0) });
    } else if result.diagnostics.iter().any(|d| d.contains("clearly different")) {
        // distinct options need roughly one fresh third per extra option
        let used = result.candidates.first().map(|c| c.steps.len()).unwrap_or(needed);
        let want = used + (brief.alternatives.saturating_sub(1)) * used.div_ceil(3);
        if want > reachable {
            out.push(Gap { kind: "pool", before_step: None, tracks_needed: Some(want - reachable), bpm_min: lo, bpm_max: hi, keys: vec![], wants: vec![], library_fits: vec![],
                reason: format!("clearly different options need about {want} tempo-reachable tracks; the pool has {reachable}") });
        }
    }
    out
}

/// Bridge gaps for one planned option: weak transitions and the track that would sit between their tracks.
pub fn bridge_gaps(models: &[TrackModel], c: &Candidate) -> Vec<Gap> {
    let by = |id: &str| models.iter().find(|t| t.id == id);
    let mut out = Vec::new();
    for (i, st) in c.steps.iter().enumerate().skip(1) {
        let Some(est) = st.estimate.as_ref() else { continue };
        if est.score >= WEAK_TRANSITION && !est.families.iter().any(|f| f.1 >= STRONG_RISK) { continue; }
        let prev = &c.steps[i - 1];
        let (Some(a), Some(b)) = (by(&prev.asset_id), by(&st.asset_id)) else { continue };
        // as heard at master tempo, then expressed for a track played within the key-safe rate window
        let (ka, kb) = (effective_key(a, prev.rate, 0.15), effective_key(b, st.rate, 0.15));
        let keys: Vec<String> = match (ka, kb) {
            (Some(x), Some(y)) => all_keys().filter(|&k| compatible(key_relation(Some(k), Some(x))) && compatible(key_relation(Some(k), Some(y)))).map(camelot_name).collect(),
            (Some(x), None) | (None, Some(x)) => all_keys().filter(|&k| compatible(key_relation(Some(k), Some(x)))).map(camelot_name).collect(),
            _ => vec![],
        };
        let fam = |n: &str| est.families.iter().find(|f| f.0 == n).map(|f| f.1).unwrap_or(0.0);
        let mut wants = Vec::new();
        if fam("tonal") >= FAMILY_FLAG && !keys.is_empty() { wants.push(format!("a key that suits both sides ({})", keys.join(", "))); }
        if fam("bass") >= FAMILY_FLAG || fam("masking") >= FAMILY_FLAG { wants.push("a sparse low end in its intro, so the bass can change hands cleanly".into()); }
        if fam("groove") >= FAMILY_FLAG { wants.push("upper percussion that sits between the two grooves".into()); }
        if fam("structure") >= FAMILY_FLAG { wants.push("a long beat-led intro and outro (16 bars or more)".into()); }
        if let Some(step) = est.energy_step_db.filter(|s| s.abs() >= 4.0) {
            wants.push(format!("energy between the two (they are {:.0} dB apart)", step.abs()));
        }
        if fam("stretch") >= FAMILY_FLAG { wants.push("a tempo between the two tracks' original tempos".into()); }
        if wants.is_empty() { wants.push("a track that mixes well with both (no single cause stands out)".into()); }
        // a tempo ride moves the master along the set: a bridge track sits at the master of the junction it fills
        let master = c.master_bpm + (c.end_master_bpm - c.master_bpm) * (i as f64 - 0.5) / (c.steps.len() - 1).max(1) as f64;
        let (lo, hi) = (master / (1.0 + KEY_SAFE_RATE), master / (1.0 - KEY_SAFE_RATE));
        let used: Vec<&str> = c.steps.iter().map(|s| s.asset_id.as_str()).chain(c.layers.iter().map(|l| l.asset_id.as_str())).collect();
        out.push(Gap {
            kind: "bridge", before_step: Some(i), tracks_needed: None, bpm_min: lo, bpm_max: hi,
            library_fits: library_fits(models, &used, lo, hi, &keys), keys,
            wants, reason: format!("'{}' → '{}' estimates {:.2}", a.title, b.title, est.score),
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::{plan, tests::synth};

    fn brief(json: serde_json::Value) -> Brief { serde_json::from_value(json).unwrap() }

    #[test]
    fn pool_gap_counts_missing_tracks_and_bridge_gap_names_keys() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m: Vec<TrackModel> = (0..3).map(|i| synth(&format!("T{i}"), 64, segs, cues)).collect();
        // 30 minutes from three 128-s tracks at 120 BPM: impossible; ~64 bars per track = 128 s → 15 tracks
        let b = brief(serde_json::json!({ "duration_s": 1800.0, "tolerance_s": 60.0, "pool": null, "start": null, "end": null, "master_bpm": null, "recipes": null, "target_play_bars": 64 }));
        let r = plan(&m, &b).unwrap();
        assert!(r.candidates.is_empty());
        let g = pool_gaps(&m, &b, &r);
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].tracks_needed, Some(15 - 3), "{:?}", g[0]);
        assert!((g[0].bpm_min - 120.0 / 1.06).abs() < 1e-9 && (g[0].bpm_max - 120.0 / 0.94).abs() < 1e-9);

        // a distant-key handover (8A → 10A) gets a bridge gap with keys compatible with both
        let mut m2 = m.clone();
        m2[1].camelot = Some("10A".into());
        let b2 = brief(serde_json::json!({ "duration_s": 230.0, "tolerance_s": 30.0, "pool": ["T0", "T1"], "start": "T0", "end": "T1", "master_bpm": null, "recipes": ["bass_swap"], "alternatives": 1 }));
        let r2 = plan(&m2, &b2).unwrap();
        let c = &r2.candidates[0];
        let gaps = bridge_gaps(&m2, c);
        let tonal = c.steps[1].estimate.as_ref().unwrap().families.iter().find(|f| f.0 == "tonal").unwrap().1;
        assert_eq!(tonal, 1.0, "8A → 10A is distant");
        assert_eq!(gaps.len(), 1, "{:?}", c.steps.iter().map(|s| s.estimate.as_ref().map(|e| e.score)).collect::<Vec<_>>());
        assert_eq!(gaps[0].before_step, Some(1));
        assert_eq!(gaps[0].keys, vec!["9A".to_string()], "9A neighbours both 8A and 10A");
        assert!(gaps[0].wants.iter().any(|w| w.contains("9A")));
        assert!(gaps[0].library_fits.is_empty(), "T2 is 8A, which does not suit 10A");
        let mut m4 = m2.clone();
        m4[2].camelot = Some("9A".into());
        let c4 = plan(&m4, &b2).unwrap().candidates.remove(0);
        assert_eq!(bridge_gaps(&m4, &c4)[0].library_fits, vec![("T2".to_string(), "T2".to_string())], "a 9A track outside the crate fits the gap");
        // a strong transition has no gap
        let b3 = brief(serde_json::json!({ "duration_s": 230.0, "tolerance_s": 30.0, "pool": null, "start": "T0", "end": "T2", "master_bpm": null, "recipes": ["bass_swap"], "alternatives": 1 }));
        let c3 = plan(&m, &b3).unwrap().candidates.remove(0);
        assert!(bridge_gaps(&m, &c3).is_empty(), "{:?}", c3.steps.iter().map(|s| s.estimate.as_ref().map(|e| e.score)).collect::<Vec<_>>());
    }
}
