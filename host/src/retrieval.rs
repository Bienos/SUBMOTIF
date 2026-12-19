//! Exact filtered retrieval and transparent feature similarity over the local library.
//! No embeddings: a small handcrafted, z-scored feature vector with per-feature
//! contributions and explicit missingness.
use crate::features::{effective_key, key_relation, parse_camelot, KeyRelation, TrackModel};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Filter {
    pub bpm_min: Option<f64>,
    pub bpm_max: Option<f64>,
    /// Only tracks reachable from this tempo within `max_rate_change` (e.g. 0.08).
    pub target_bpm: Option<f64>,
    pub max_rate_change: Option<f64>,
    /// Camelot key, e.g. "8A": keep same/adjacent/relative after the rate change.
    pub harmonic_with: Option<String>,
    pub energy_min_db: Option<f64>,
    pub energy_max_db: Option<f64>,
    /// Structural label that must occur (intro, breakdown, ...).
    pub label: Option<String>,
    #[serde(default)]
    pub grid_qualified_only: bool,
    pub members: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Match {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub bpm: Option<f64>,
    pub rate: Option<f64>,
    pub key_relation: KeyRelation,
    pub energy_db: Option<f64>,
}

pub fn filter(tracks: &[TrackModel], f: &Filter) -> Vec<Match> {
    let target_key = f.harmonic_with.as_deref().and_then(parse_camelot);
    let mut out = Vec::new();
    for t in tracks {
        if let Some(m) = &f.members { if !m.contains(&t.id) { continue; } }
        if f.grid_qualified_only && !t.grid_qualified() { continue; }
        if f.bpm_min.is_some() || f.bpm_max.is_some() {
            let Some(b) = t.bpm else { continue };
            if f.bpm_min.is_some_and(|x| b < x) || f.bpm_max.is_some_and(|x| b > x) { continue; }
        }
        let mut rate = None;
        if let Some(tb) = f.target_bpm {
            let Some(b) = t.bpm else { continue };
            let r = tb / b;
            if (r - 1.0).abs() > f.max_rate_change.unwrap_or(0.08) + 1e-9 { continue; }
            rate = Some(r);
        }
        let rel = key_relation(target_key, effective_key(t, rate.unwrap_or(1.0), 0.15));
        if target_key.is_some() && !matches!(rel, KeyRelation::Same | KeyRelation::Adjacent | KeyRelation::Relative) { continue; }
        let e = t.mean_energy();
        if f.energy_min_db.is_some() || f.energy_max_db.is_some() {
            let Some(e) = e else { continue };
            if f.energy_min_db.is_some_and(|x| e < x) || f.energy_max_db.is_some_and(|x| e > x) { continue; }
        }
        if let Some(l) = &f.label { if !t.segments.iter().any(|s| &s.label == l) { continue; } }
        out.push(Match { id: t.id.clone(), title: t.title.clone(), artist: t.artist.clone(), bpm: t.bpm, rate, key_relation: rel, energy_db: e });
    }
    out
}

pub const SIMILARITY_FEATURES: &[&str] = &["tempo_log2_folded", "energy_db", "kick_ratio", "hat_activity", "centroid_log", "low_share", "lra_lu"];

fn feature_vec(t: &TrackModel) -> [Option<f64>; 7] {
    [
        t.bpm.map(|b| { let x = (b / 120.0).log2(); x - x.round() }),
        t.mean_energy(),
        t.mean_kick(),
        TrackModel::bar_mean(&t.bars.hat_activity, 0, t.bar_count()),
        t.centroid_hz.filter(|c| *c > 0.0).map(|c| c.ln()),
        t.low_share,
        t.lra,
    ]
}

#[derive(Debug, Clone, Serialize)]
pub struct Similar {
    pub id: String,
    pub title: String,
    pub distance: f64,
    /// Per-feature squared z-differences (missing features omitted and listed).
    pub contributions: Vec<(String, f64)>,
    pub missing: Vec<String>,
    pub key_relation: KeyRelation,
}

/// Library-relative similarity (z-scored with the library's own spread).
pub fn similar(tracks: &[TrackModel], seed_id: &str, k: usize) -> Vec<Similar> {
    let Some(seed) = tracks.iter().find(|t| t.id == seed_id) else { return vec![] };
    let vecs: Vec<_> = tracks.iter().map(feature_vec).collect();
    let n = SIMILARITY_FEATURES.len();
    let mut mean = vec![0.0; n];
    let mut sd = vec![0.0; n];
    for j in 0..n {
        let xs: Vec<f64> = vecs.iter().filter_map(|v| v[j]).filter(|x| x.is_finite()).collect();
        if xs.len() < 2 { sd[j] = f64::NAN; continue; }
        mean[j] = xs.iter().sum::<f64>() / xs.len() as f64;
        sd[j] = (xs.iter().map(|x| (x - mean[j]).powi(2)).sum::<f64>() / (xs.len() - 1) as f64).sqrt().max(1e-6);
    }
    let sv = feature_vec(seed);
    let seed_key = effective_key(seed, 1.0, 0.15);
    let mut out: Vec<Similar> = tracks.iter().zip(&vecs).filter(|(t, _)| t.id != seed_id).map(|(t, v)| {
        let mut contributions = Vec::new();
        let mut missing = Vec::new();
        for j in 0..n {
            match (sv[j], v[j]) {
                (Some(a), Some(b)) if sd[j].is_finite() => contributions.push((SIMILARITY_FEATURES[j].to_string(), ((a - b) / sd[j]).powi(2))),
                _ => missing.push(SIMILARITY_FEATURES[j].to_string()),
            }
        }
        let d = if contributions.is_empty() { f64::INFINITY } else { (contributions.iter().map(|c| c.1).sum::<f64>() / contributions.len() as f64).sqrt() };
        let rate = match (seed.bpm, t.bpm) { (Some(a), Some(b)) => a / b, _ => 1.0 };
        Similar { id: t.id.clone(), title: t.title.clone(), distance: d, contributions, missing, key_relation: key_relation(seed_key, effective_key(t, rate, 0.15)) }
    }).collect();
    out.sort_by(|a, b| a.distance.partial_cmp(&b.distance).unwrap_or(std::cmp::Ordering::Equal));
    out.truncate(k);
    out
}

// ------------------------------------------------------------------ model-based discovery modes

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode { Familiar, Complement, Fresh }

#[derive(Debug, Clone, serde::Serialize)]
pub struct Discovery { pub id: String, pub title: String, pub artist: Option<String>, pub score: f64, pub similarity: f64, pub rate: f64, pub key_relation: String, pub reasons: Vec<String> }

/// Ranks mixable tracks for a seed (tempo within `max_rate_change` at the seed's tempo, key relation not a
/// clash) by the computational models: Familiar = most similar material; Complement = groove interlock and
/// little critical-band collision; Fresh = least similar material that still mixes. Tracks without
/// analysis v2 data are skipped (no imputed compatibility).
pub fn discover_mode(tracks: &[TrackModel], seed_id: &str, mode: Mode, max_rate_change: f64, k: usize) -> Vec<Discovery> {
    use crate::models::{collision, signature, similarity};
    let Some(seed) = tracks.iter().find(|t| t.id == seed_id) else { return vec![] };
    let (Some(sb), Some(ss)) = (seed.bpm, signature(seed)) else { return vec![] };
    let prof = |t: &TrackModel| -> Option<[f64; 24]> {
        let rows: Vec<&[f32; 24]> = t.bars.bark_db.iter().zip(&t.bars.kick_on).filter(|(_, k)| **k).map(|(r, _)| r).collect();
        if rows.is_empty() { return None; }
        let mut p = [0.0; 24];
        for r in &rows { for z in 0..24 { p[z] += 10f64.powf(r[z] as f64 / 10.0); } }
        Some(p.map(|x| 10.0 * (x / rows.len() as f64 + 1e-12).log10()))
    };
    let sp = prof(seed);
    let mut out: Vec<Discovery> = tracks.iter().filter(|t| t.id != seed.id).filter_map(|t| {
        let rate = sb / t.bpm?;
        if (rate - 1.0).abs() > max_rate_change + 1e-9 { return None; }
        let rel = crate::features::key_relation(crate::features::effective_key(seed, 1.0, 0.15), crate::features::effective_key(t, rate, 0.15));
        if rel.risk().is_some_and(|r| r >= 0.9) { return None; }
        let sig = signature(t)?;
        let sim = similarity(&ss, &sig);
        let (g0, g1) = (seed.groove.as_ref()?, t.groove.as_ref()?);
        let (mut mn, mut mx) = (0.0, 0.0);
        for s in 0..16 { mn += g0.high_pattern[s].min(g1.high_pattern[s]); mx += g0.high_pattern[s].max(g1.high_pattern[s]); }
        let high_overlap = if mx > 1e-9 { mn / mx } else { 0.0 };
        let col = match (&sp, prof(t)) { (Some(a), Some(b)) => collision(a, &b), _ => 0.5 };
        let mut reasons = vec![format!("{:+.1}% tempo, key {:?}", (rate - 1.0) * 100.0, rel).to_lowercase()];
        let score = match mode {
            Mode::Familiar => { reasons.push(format!("material similarity {:.2}", sim)); sim }
            Mode::Complement => {
                reasons.push(format!("upper percussion on different steps ({:.0}% overlap)", high_overlap * 100.0));
                reasons.push(format!("frequency clash {:.0}%", col * 100.0));
                0.6 * (1.0 - high_overlap) + 0.4 * (1.0 - col)
            }
            Mode::Fresh => { reasons.push(format!("new material (similarity {:.2}) that still mixes", sim)); 1.0 - sim }
        };
        Some(Discovery { id: t.id.clone(), title: t.title.clone(), artist: t.artist.clone(), score, similarity: sim, rate, key_relation: format!("{rel:?}").to_lowercase(), reasons })
    }).collect();
    out.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());
    out.truncate(k);
    out
}

// ------------------------------------------------------------------ "surprise it well" (ADR-105)

/// Ranks mixable tracks by how close the expectation model's surprise at the handover comes to `target` (0..1):
/// the model hears the seed's 32 bars before `exit_bar` (default: its exit cue, else 32 bars before its end), then
/// each candidate entering at its entry cue with a 16-bar bass swap. Same tempo and key gates as the other modes;
/// tracks without analysis v2 data are skipped. Model estimates, not listener predictions.
pub fn discover_surprise(tracks: &[TrackModel], seed_id: &str, target: f64, exit_bar: Option<i64>, max_rate_change: f64, exclude: &[String], k: usize) -> Vec<Discovery> {
    use crate::transitions::{Junction, Recipe, Reveal};
    let Some(seed) = tracks.iter().find(|t| t.id == seed_id) else { return vec![] };
    let Some(sb) = seed.bpm else { return vec![] };
    let target = if target.is_finite() { target.clamp(0.0, 1.0) } else { 0.5 };
    let exit = exit_bar.unwrap_or_else(|| seed.cues.iter().filter(|c| c.role == "exit").map(|c| c.bar).max().unwrap_or(seed.bar_count() - 32)).max(0);
    let Some(mem) = crate::setmap::outgoing_memory(seed, exit, None) else { return vec![] };
    let sig = crate::models::signature(seed);
    let mut out: Vec<Discovery> = tracks.iter().filter(|t| t.id != seed.id && !exclude.contains(&t.id) && t.stem_of.is_none()).filter_map(|t| {
        let rate = sb / t.bpm?;
        if (rate - 1.0).abs() > max_rate_change + 1e-9 { return None; }
        let rel = crate::features::key_relation(crate::features::effective_key(seed, 1.0, 0.15), crate::features::effective_key(t, rate, 0.15));
        if rel.risk().is_some_and(|r| r >= 0.9) { return None; }
        let entry = t.cues.iter().filter(|c| c.role == "entry").map(|c| c.bar).min().unwrap_or(0).max(0);
        let j = Junction { recipe: Recipe::BassSwap, exit_bar: exit, entry_bar: entry, overlap_bars: 16, reveal: Reveal::Phrase };
        let h = crate::setmap::handover(&mem, seed, t, &j)?;
        let similarity = sig.as_ref().zip(crate::models::signature(t)).map(|(a, b)| crate::models::similarity(a, &b)).unwrap_or(f64::NAN);
        let reasons = vec![
            format!("{:+.1}% tempo, key {:?}", (rate - 1.0) * 100.0, rel).to_lowercase(),
            format!("model surprise at the handover {:.0}% (wanted {:.0}%){}", h.surprise * 100.0, target * 100.0, if h.cause != "settled" { format!(", change in {}", if h.cause == "harmony" { "key" } else { h.cause }) } else { String::new() }),
        ];
        Some(Discovery { id: t.id.clone(), title: t.title.clone(), artist: t.artist.clone(), score: 1.0 - (h.surprise - target).abs(), similarity, rate, key_relation: format!("{rel:?}").to_lowercase(), reasons })
    }).collect();
    out.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap().then(a.id.cmp(&b.id)));
    out.truncate(k);
    out
}

#[cfg(test)]
mod surprise_tests {
    use super::*;
    use crate::planner::tests::{synth, with_groove};

    #[test]
    fn surprise_it_well_follows_the_wanted_surprise() {
        let segs: &[(i64, i64, &str)] = &[(0, 64, "core")];
        let m = vec![with_groove(synth("A", 64, segs, &[]), &[2, 6, 10, 14]), with_groove(synth("SAME", 64, segs, &[]), &[2, 6, 10, 14]),
                     with_groove(synth("DIFF", 64, segs, &[]), &[1, 3, 5, 7, 9, 11, 13, 15])];
        let ids = |t: f64| discover_surprise(&m, "A", t, None, 0.06, &[], 5).into_iter().map(|d| d.id).collect::<Vec<_>>();
        assert_eq!(ids(0.05), vec!["SAME", "DIFF"], "little surprise wanted: the same groove first");
        assert_eq!(ids(0.8), vec!["DIFF", "SAME"], "a big surprise wanted: the new groove first");
        assert!(discover_surprise(&m, "A", 0.5, None, 0.06, &["DIFF".into()], 5).iter().all(|d| d.id != "DIFF"), "exclusions respected");
    }
}
