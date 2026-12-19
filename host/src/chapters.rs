//! Set chapters (Set Maker research spec, package 1): the DJ states what a stretch of the set should do (hold, build,
//! make space, bring something back) and bounds the lanes that describe it. Lanes are computational, track-relative
//! summaries (0..1) of the analysed audio, evaluated on the output clock so a short clip and a long clip occupy
//! proportional time. Missing data stays missing: it is shown as such, never scored as a perfect match.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::models::row_cosine as upper_repeat_row;
use crate::schedule::Schedule;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Intent { Hold, Build, Space, Return }

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct Goal { pub min: f64, pub max: f64, pub weight: f64 }

pub const LANES: [&str; 4] = ["low_pulse", "upper_density", "brightness", "repeat_2"];
/// Penalty used for the unobserved share of a lane: unknown never beats a measured match.
pub const UNKNOWN_PENALTY: f64 = 0.3;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Chapter {
    /// stable id, independent of placement ordinals
    pub id: String,
    /// output frames, half-open [from, until)
    pub from_frame: i64,
    pub until_frame: i64,
    pub intent: Intent,
    #[serde(default)]
    pub goals: BTreeMap<String, Goal>,
    /// for intent=return: a placement id whose material the return should answer (never the same recording unless asked)
    #[serde(default)]
    pub reference_placement_id: Option<String>,
    #[serde(default)]
    pub fixed_landing_frame: Option<i64>,
}

/// Finite, ordered, non-overlapping half-open spans inside the project; known lanes; positive weights; bounds in [0,1].
pub fn validate(chapters: &[Chapter], total_frames: i64) -> Result<()> {
    let mut seen = std::collections::HashSet::new();
    let mut prev_end = 0;
    for c in chapters {
        let bad = |m: &str| HostError::invalid(format!("chapter '{}': {m}", c.id));
        if c.id.is_empty() || c.id.len() > 64 || !seen.insert(c.id.clone()) { return Err(HostError::invalid("chapter ids must be unique, 1–64 characters")); }
        if c.from_frame < 0 || c.until_frame <= c.from_frame { return Err(bad("the span must be non-empty and start at or after zero")); }
        if total_frames > 0 && c.until_frame > total_frames { return Err(bad("the span ends after the set")); }
        if c.from_frame < prev_end { return Err(bad("chapters must be ordered and must not overlap")); }
        prev_end = c.until_frame;
        for (name, g) in &c.goals {
            if !LANES.contains(&name.as_str()) { return Err(bad(&format!("unknown lane '{name}'"))); }
            if !(g.min.is_finite() && g.max.is_finite() && g.weight.is_finite()) || g.min < 0.0 || g.max > 1.0 || g.min > g.max { return Err(bad(&format!("lane '{name}' needs 0 ≤ min ≤ max ≤ 1"))); }
            if g.weight <= 0.0 { return Err(bad(&format!("lane '{name}' needs a positive weight"))); }
        }
        if let Some(f) = c.fixed_landing_frame { if f < c.from_frame || f >= c.until_frame { return Err(bad("the fixed landing must lie inside the chapter")); } }
    }
    Ok(())
}

/// Per-bar lane value in 0..1, normalised within the track (relative, not absolute). None where the analysis has no data.
pub fn bar_lane(t: &TrackModel, lane: &str) -> Vec<Option<f64>> {
    let n = t.bars.start_frame.len();
    let norm = |v: Vec<Option<f64>>| -> Vec<Option<f64>> {
        let ok: Vec<f64> = v.iter().flatten().copied().collect();
        let (lo, hi) = (ok.iter().cloned().fold(f64::INFINITY, f64::min), ok.iter().cloned().fold(f64::NEG_INFINITY, f64::max));
        if ok.len() < 2 || !(hi - lo > 1e-9) { return vec![None; v.len()]; }
        v.into_iter().map(|x| x.map(|y| (y - lo) / (hi - lo))).collect()
    };
    match lane {
        "low_pulse" => norm((0..n).map(|i| t.bars.low_db.get(i).copied().filter(|x| x.is_finite())).collect()),
        "brightness" => norm((0..n).map(|i| t.bars.centroid_hz.get(i).copied().filter(|x| x.is_finite() && *x > 0.0).map(f64::ln)).collect()),
        "upper_density" => (0..n).map(|i| t.bars.accent_high.get(i).map(|r| r.iter().map(|x| *x as f64).sum::<f64>() / 16.0).filter(|x| x.is_finite())).collect(),
        "repeat_2" => (0..n).map(|i| match (t.bars.accent_high.get(i), t.bars.accent_high.get(i + 2)) { (Some(a), Some(b)) => upper_repeat_row(a, b), _ => None }).collect(),
        _ => vec![None; n],
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LaneResult {
    pub chapter_id: String,
    pub lane: String,
    pub target_min: f64,
    pub target_max: f64,
    pub weight: f64,
    /// duration-weighted mean over the observed time; None when nothing was observed
    pub achieved: Option<f64>,
    /// duration-weighted mean distance outside the target corridor over the observed time
    pub distance: Option<f64>,
    /// share (0..1) of the chapter that had data
    pub coverage: f64,
}

/// (lane value, output frames) samples of one placement inside the output span [from, until).
fn samples(t: &TrackModel, lane: &str, sg: &crate::schedule::DeckSegment, fs: f64, from: i64, until: i64) -> Vec<(f64, f64)> {
    let speed = sg.rate * sg.source_rate / fs; // source frames per output frame
    if !(speed > 0.0) { return vec![]; }
    let mut out = Vec::new();
    for (i, v) in bar_lane(t, lane).into_iter().enumerate() {
        let Some(x) = v else { continue };
        let (Some(b0), Some(b1)) = (t.bar_frame(i as i64), t.bar_frame(i as i64 + 1)) else { continue };
        let (s0, s1) = (b0.max(sg.source_start), b1.min(sg.source_end));
        if s1 <= s0 { continue; }
        let to_out = |s: f64| sg.out_start as f64 + (s - sg.source_start) / speed;
        let (a, b) = (to_out(s0).max(from as f64), to_out(s1).min(until as f64));
        if b > a { out.push((x, b - a)); }
    }
    out
}

/// Evaluates every chapter lane on the output clock. `placements` maps placement segment ids ("p0", …) to tracks.
/// Where two decks overlap, both contribute in proportion to their time (an approximation, disclosed to the user).
/// Target-vs-achieved for a saved snapshot, using its own brief's chapters (relative, approximate measures).
pub fn evaluate_snapshot(snap: &crate::project::Snapshot, models: &[TrackModel]) -> Vec<LaneResult> {
    let Some(b) = &snap.brief else { return vec![] };
    let pl: Vec<(String, &TrackModel)> = snap.placements.iter().filter_map(|p| models.iter().find(|m| m.id == p.asset_id).map(|m| (p.id.clone(), m))).collect();
    evaluate(&b.chapters, &snap.schedule, &pl)
}

pub fn evaluate(chapters: &[Chapter], sched: &Schedule, placements: &[(String, &TrackModel)]) -> Vec<LaneResult> {
    let fs = sched.rate_hz as f64;
    let mut out = Vec::new();
    for c in chapters {
        let chap_len = (c.until_frame - c.from_frame).max(1) as f64;
        for (lane, g) in &c.goals {
            let mut all: Vec<(f64, f64)> = Vec::new();
            for (sid, t) in placements {
                if let Some(sg) = sched.segments.iter().find(|s| &s.id == sid) { all.extend(samples(t, lane, sg, fs, c.from_frame, c.until_frame)); }
            }
            let w: f64 = all.iter().map(|s| s.1).sum();
            let mean = |f: &dyn Fn(f64) -> f64| all.iter().map(|s| f(s.0) * s.1).sum::<f64>() / w;
            out.push(LaneResult {
                chapter_id: c.id.clone(), lane: lane.clone(), target_min: g.min, target_max: g.max, weight: g.weight,
                achieved: (w > 0.0).then(|| mean(&|x| x)),
                distance: (w > 0.0).then(|| mean(&|x| (g.min - x).max(0.0).max(x - g.max))),
                coverage: (w / chap_len).min(1.0),
            });
        }
    }
    out
}

/// Weighted mean penalty over all lanes: observed time counts its distance, unobserved time counts UNKNOWN_PENALTY,
/// so a chapter with no data can never look like a perfect match. 0 when there are no lanes.
pub fn penalty(results: &[LaneResult]) -> f64 {
    let tw: f64 = results.iter().map(|r| r.weight).sum();
    if tw <= 0.0 { return 0.0; }
    results.iter().map(|r| r.weight * (r.coverage * r.distance.unwrap_or(0.0) + (1.0 - r.coverage) * UNKNOWN_PENALTY)).sum::<f64>() / tw
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::synth;
    use crate::schedule::DeckSegment;

    fn goal(min: f64, max: f64) -> Goal { Goal { min, max, weight: 1.0 } }
    fn chapter(id: &str, a: i64, b: i64, lane: &str, g: Goal) -> Chapter {
        Chapter { id: id.into(), from_frame: a, until_frame: b, intent: Intent::Hold, goals: [(lane.to_string(), g)].into(), reference_placement_id: None, fixed_landing_frame: None }
    }

    #[test]
    fn validation_rejects_bad_chapters() {
        let ok = chapter("a", 0, 100, "low_pulse", goal(0.2, 0.8));
        assert!(validate(&[ok.clone()], 1000).is_ok());
        assert!(validate(&[ok.clone(), ok.clone()], 1000).is_err(), "duplicate id");
        assert!(validate(&[chapter("a", 0, 100, "low_pulse", goal(0.2, 0.8)), chapter("b", 50, 200, "low_pulse", goal(0.2, 0.8))], 1000).is_err(), "overlap");
        assert!(validate(&[chapter("a", 100, 100, "low_pulse", goal(0.2, 0.8))], 1000).is_err(), "empty span");
        assert!(validate(&[chapter("a", 0, 2000, "low_pulse", goal(0.2, 0.8))], 1000).is_err(), "past the set");
        assert!(validate(&[chapter("a", 0, 100, "vocals", goal(0.2, 0.8))], 1000).is_err(), "unknown lane");
        assert!(validate(&[chapter("a", 0, 100, "low_pulse", goal(0.8, 0.2))], 1000).is_err());
        assert!(validate(&[chapter("a", 0, 100, "low_pulse", Goal { min: 0.0, max: 1.0, weight: 0.0 })], 1000).is_err());
        assert!(validate(&[chapter("a", 0, 100, "low_pulse", Goal { min: 0.0, max: f64::NAN, weight: 1.0 })], 1000).is_err());
        let mut c = ok; c.fixed_landing_frame = Some(100);
        assert!(validate(&[c], 1000).is_err(), "landing outside the half-open span");
    }

    /// two 8-bar clips at one rate, one second per bar-section so the output clock is easy to reason about
    fn fixture() -> (Schedule, Vec<TrackModel>) {
        let mut a = synth("A", 8, &[(0, 8, "core")], &[]);
        let mut b = synth("B", 8, &[(0, 8, "core")], &[]);
        // lane values: A rises 0..1 across its bars, B is constant (no spread -> unknown after normalisation)
        a.bars.low_db = (0..8).map(|i| 40.0 + i as f64).collect();
        b.bars.low_db = vec![44.0; 8];
        let fs = 44100u32;
        let len = |t: &TrackModel| ((t.bar_frame(8).unwrap() - t.bar_frame(0).unwrap())) as i64;
        let (la, lb) = (len(&a), len(&b));
        let seg = |id: &str, t: &TrackModel, o0: i64, l: i64| DeckSegment { id: id.into(), deck: 0, asset_id: t.id.clone(), source_start: t.bar_frame(0).unwrap(), source_end: t.bar_frame(8).unwrap(),
            source_rate: t.sample_rate, out_start: o0, out_end: o0 + l, rate: 1.0, rate_steps: vec![], repeats: 1 };
        let sched = Schedule { rate_hz: fs, total_frames: la + lb, segments: vec![seg("p0", &a, 0, la), seg("p1", &b, la, lb)], automation: vec![] };
        (sched, vec![a, b])
    }

    #[test]
    fn lanes_are_evaluated_on_the_output_clock() {
        let (sched, ms) = fixture();
        let pl: Vec<(String, &TrackModel)> = vec![("p0".into(), &ms[0]), ("p1".into(), &ms[1])];
        let half = sched.segments[0].out_end;
        // first chapter covers the first half of A (bars 0-3, low values 0..3/7)
        let c1 = chapter("early", 0, half / 2, "low_pulse", goal(0.0, 0.2));
        let r = evaluate(&[c1], &sched, &pl);
        assert_eq!(r.len(), 1);
        let ach = r[0].achieved.unwrap();
        assert!(ach > 0.1 && ach < 0.25, "mean of bars 0-3 normalised 0, 1/7, 2/7, 3/7 ≈ {ach}");
        assert!((r[0].coverage - 1.0).abs() < 1e-6);
        // B has no spread, so a chapter lying in B has no data: unknown, full penalty share, not a perfect match
        let c2 = chapter("late", half, sched.total_frames, "low_pulse", goal(0.0, 1.0));
        let r2 = evaluate(&[c2], &sched, &pl);
        assert_eq!(r2[0].achieved, None);
        assert_eq!(r2[0].coverage, 0.0);
        assert!((penalty(&r2) - UNKNOWN_PENALTY).abs() < 1e-12);
        // a satisfied corridor has zero distance and zero penalty
        let ok = evaluate(&[chapter("all", 0, half, "low_pulse", goal(0.0, 1.0))], &sched, &pl);
        assert_eq!(ok[0].distance, Some(0.0));
        assert_eq!(penalty(&ok), 0.0);
    }

    #[test]
    fn short_and_long_clips_take_proportional_time() {
        let (mut sched, ms) = fixture();
        // halve B's output length by playing it at double rate; chapter weights follow output time
        sched.segments[1].rate = 2.0;
        sched.segments[1].out_end = sched.segments[1].out_start + (sched.segments[1].out_end - sched.segments[1].out_start) / 2;
        let a_len = sched.segments[0].out_end;
        let b_len = sched.segments[1].out_end - sched.segments[1].out_start;
        assert!((b_len as f64 - a_len as f64 / 2.0).abs() < 2.0);
        let pl: Vec<(String, &TrackModel)> = vec![("p0".into(), &ms[0]), ("p1".into(), &ms[1])];
        let r = evaluate(&[chapter("a", 0, a_len, "low_pulse", goal(0.0, 1.0))], &sched, &pl);
        assert!((r[0].coverage - 1.0).abs() < 1e-6);
    }

    #[test]
    fn penalty_is_a_weighted_mean() {
        let r = |w: f64, d: f64, cov: f64| LaneResult { chapter_id: "c".into(), lane: "low_pulse".into(), target_min: 0.0, target_max: 1.0, weight: w, achieved: Some(0.5), distance: Some(d), coverage: cov };
        assert_eq!(penalty(&[]), 0.0);
        let p = penalty(&[r(1.0, 0.4, 1.0), r(3.0, 0.0, 1.0)]);
        assert!((p - 0.1).abs() < 1e-12);
    }
    #[test]
    fn intent_fit_scores_build_space_and_hold_and_abstains_without_data() {
        let (sched, mut ms) = fixture();
        let la = sched.segments[0].out_end;
        // A: hats get denser bar by bar (a build); B: no upper-band data at all
        ms[0].bars.accent_high = (0..8).map(|i| std::array::from_fn(|k| if k < 2 * i { 1.0 } else { 0.0 })).collect();
        ms[1].bars.accent_high = vec![[f32::NAN; 16]; 8];
        let pl: Vec<(String, &TrackModel)> = vec![("p0".into(), &ms[0]), ("p1".into(), &ms[1])];
        let build = intent_fit(Intent::Build, &sched, &pl, 0, la).unwrap();
        let hold = intent_fit(Intent::Hold, &sched, &pl, 0, la).unwrap();
        assert!(build > 0.7, "rising density is a build: {build}");
        assert!(hold < build, "and less of a hold: {hold}");
        assert!(intent_fit(Intent::Space, &sched, &pl, 0, la).is_some());
        assert_eq!(intent_fit(Intent::Build, &sched, &pl, la, sched.total_frames), None, "no analysed data is not a match");
        assert_eq!(intent_fit(Intent::Return, &sched, &pl, 0, la), None);
    }
}

// ------------------------------------------------------------------ intent fit for repairs (ADR-115)

/// Duration-weighted mean of one lane over [from, until) of the output, with the share of time that had data.
fn lane_mean(lane: &str, sched: &Schedule, placements: &[(String, &TrackModel)], from: i64, until: i64) -> Option<(f64, f64)> {
    let fs = sched.rate_hz as f64;
    let mut all = Vec::new();
    for (sid, t) in placements { if let Some(sg) = sched.segments.iter().find(|s| &s.id == sid) { all.extend(samples(t, lane, sg, fs, from, until)); } }
    let w: f64 = all.iter().map(|s| s.1).sum();
    (w > 0.0).then(|| (all.iter().map(|s| s.0 * s.1).sum::<f64>() / w, (w / (until - from).max(1) as f64).min(1.0)))
}

/// How well a stretch of the output does what a chapter intent asks, 0..1, from the same relative lanes as chapters.
/// build: upper density and brightness rise from the first half to the second; space: low pulse and upper density
/// are low; hold: low pulse and upper density stay where they were. `return` needs a reference and is not scored here.
/// None when less than half of the stretch has analysed data (missing data never counts as a match).
pub fn intent_fit(intent: Intent, sched: &Schedule, placements: &[(String, &TrackModel)], from: i64, until: i64) -> Option<f64> {
    if until <= from { return None; }
    let mid = from + (until - from) / 2;
    let halves = |lane: &str| -> Option<(f64, f64)> {
        let (a, ca) = lane_mean(lane, sched, placements, from, mid)?;
        let (b, cb) = lane_mean(lane, sched, placements, mid, until)?;
        (ca >= 0.5 && cb >= 0.5).then_some((a, b))
    };
    let clamp = |x: f64| x.clamp(0.0, 1.0);
    match intent {
        Intent::Build => {
            let r: Vec<f64> = ["upper_density", "brightness"].iter().filter_map(|l| halves(l)).map(|(a, b)| b - a).collect();
            (!r.is_empty()).then(|| clamp(0.5 + r.iter().sum::<f64>() / r.len() as f64))
        }
        Intent::Space => {
            let v: Vec<f64> = ["low_pulse", "upper_density"].iter().filter_map(|l| lane_mean(l, sched, placements, from, until).filter(|x| x.1 >= 0.5)).map(|x| x.0).collect();
            (!v.is_empty()).then(|| clamp(1.0 - v.iter().sum::<f64>() / v.len() as f64))
        }
        Intent::Hold => {
            let d: Vec<f64> = ["low_pulse", "upper_density"].iter().filter_map(|l| halves(l)).map(|(a, b)| (b - a).abs()).collect();
            (!d.is_empty()).then(|| clamp(1.0 - d.iter().sum::<f64>() / d.len() as f64))
        }
        Intent::Return => None,
    }
}
