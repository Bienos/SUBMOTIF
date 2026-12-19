//! Two-deck transition recipes: candidate generation, estimated (pre-render) risk
//! families, automation synthesis, rendered preview and measured gates.
use crate::db::Db;
use crate::engine::{Grid, Pcm};
use crate::error::{HostError, Result};
use crate::features::{effective_key, key_relation, KeyRelation, TrackModel};
use crate::schedule::{self, ramp, set, Automation, Control, Curve, DeckSegment, Issue, RateStep, Schedule};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Recipe { Blend, BassSwap, PercussionFirst, FilterOut, Breakdown, Staggered }

#[derive(Debug, Clone, Serialize)]
pub struct RecipeInfo { pub id: Recipe, pub name: &'static str, pub summary: &'static str, pub overlaps: &'static [u32] }

/// Order matters: the learning feature vectors one-hot over it, so a new recipe goes last.
pub const ALL: &[Recipe] = &[Recipe::BassSwap, Recipe::Blend, Recipe::PercussionFirst, Recipe::FilterOut, Recipe::Breakdown, Recipe::Staggered];

/// Staggered handover (ADR-075), in bars from the start of the overlap: the incoming track's highs take over in the
/// first `STAGGER_HIGH_BARS`, its mids over the first `STAGGER_MID_BARS`, and its lows in the last `STAGGER_LOW_BARS`
/// (the order and rough lengths a DJ uses when blending slowly; engineering defaults, not fitted to listening data).
pub const STAGGER_HIGH_BARS: f64 = 6.0;
pub const STAGGER_MID_BARS: f64 = 16.0;
pub const STAGGER_LOW_BARS: f64 = 3.0;

pub fn info(r: Recipe) -> RecipeInfo {
    match r {
        Recipe::Blend => RecipeInfo { id: r, name: "Extended blend", summary: "Incoming fades in with lows held back; low band crossfades gradually over the second half; outgoing fades in the last quarter.", overlaps: &[16, 32, 64] },
        Recipe::BassSwap => RecipeInfo { id: r, name: "Bass exchange", summary: "Incoming enters with low EQ killed; lows swap within one beat at the middle phrase boundary; outgoing fades in the last quarter.", overlaps: &[8, 16, 32] },
        Recipe::PercussionFirst => RecipeInfo { id: r, name: "Percussion first", summary: "Incoming enters as a thin rhythmic layer (low killed, mids cut); foundation exchanges at three quarters.", overlaps: &[16, 32] },
        Recipe::FilterOut => RecipeInfo { id: r, name: "Filter-assisted", summary: "Outgoing is assigned to shared filter 1 and high-passed upward while the incoming takes over the low end; filter neutralised and released afterwards.", overlaps: &[8, 16, 32] },
        Recipe::Breakdown => RecipeInfo { id: r, name: "Breakdown handover", summary: "Short handover where the outgoing ends a phrase into its outro/breakdown; incoming starts at its intro with lows restored after half the overlap.", overlaps: &[4, 8] },
        Recipe::Staggered => RecipeInfo { id: r, name: "Staggered handover", summary: "Bands change hands one after another: the incoming's highs in over ~6 bars, its mids over ~16, its lows over the last ~3; each band has one main contributor at a time, so the summed level stays flat.", overlaps: &[16] },
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct Junction {
    pub recipe: Recipe, pub exit_bar: i64, pub entry_bar: i64, pub overlap_bars: u32,
    /// When the incoming track's defining element (its low end; with AfterBuild also its highs) is revealed
    /// (ADR-103). Phrase = the recipe's usual point and is not written to JSON, so existing hashes are unchanged.
    #[serde(default, skip_serializing_if = "Reveal::is_phrase")]
    pub reveal: Reveal,
}

/// Reveal timing (ADR-103): earlier than the recipe's usual point, on it, or held back until after the build.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Default)]
#[serde(rename_all = "snake_case")]
pub enum Reveal { Early, #[default] Phrase, AfterBuild }
impl Reveal {
    pub fn is_phrase(&self) -> bool { *self == Reveal::Phrase }
    pub const ALL: [Reveal; 3] = [Reveal::Early, Reveal::Phrase, Reveal::AfterBuild];
}

/// Bar within the overlap where the incoming low end takes over, and whether its highs are held back until then.
pub fn reveal_point(j: &Junction) -> (f64, bool) {
    let n = j.overlap_bars as f64;
    let base = if j.recipe == Recipe::PercussionFirst { n * 0.75 } else { n * 0.5 };
    match j.reveal {
        Reveal::Early => ((base - n / 4.0).max(n / 8.0), false),
        Reveal::Phrase => (base, false),
        Reveal::AfterBuild => ((base + n / 4.0).min(n * 7.0 / 8.0), j.recipe != Recipe::PercussionFirst),
    }
}

/// Where the outgoing track sits on the output timeline (`steps`: its rate changes so far, e.g. an earlier tempo ride).
#[derive(Debug, Clone)]
pub struct Outgoing { pub deck: u16, pub source_start: f64, pub out_start: i64, pub rate: f64, pub steps: Vec<RateStep> }

impl Outgoing {
    pub fn of(g: &DeckSegment) -> Outgoing { Outgoing { deck: g.deck, source_start: g.source_start, out_start: g.out_start, rate: g.rate, steps: g.rate_steps.clone() } }
}

pub fn out_frame(o: &Outgoing, a: &TrackModel, src: f64, fs: f64) -> f64 { schedule::out_frame_of(o.source_start, o.out_start, o.rate, &o.steps, a.sample_rate, fs, src) }

/// Master tempo (BPM) at the start and end of an overlap when the set rides its tempo (ADR-071): both decks follow
/// it beat by beat — beat k of the overlap lasts 60/M_k seconds with M_k linear in k — so their beats stay locked.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Ride { pub from_bpm: f64, pub to_bpm: f64 }

impl Ride {
    /// Output frames of each beat boundary of an `n_bars` overlap (cumulative, rounded once, so the error never
    /// exceeds half a frame however many beats there are). `beats + 1` values, starting at 0.
    pub fn beat_bounds(&self, n_bars: i64, fs: f64) -> Vec<i64> {
        let beats = (4 * n_bars).max(1);
        let (mut cum, mut v) = (0.0, vec![0i64]);
        for k in 0..beats { cum += fs * 60.0 / self.at_beat(k, beats); v.push(cum.round() as i64); }
        v
    }
    /// Tempo of beat k of `beats` (linear in the beat index, evaluated at the beat's middle).
    pub fn at_beat(&self, k: i64, beats: i64) -> f64 { self.from_bpm + (self.to_bpm - self.from_bpm) * (k as f64 + 0.5) / beats as f64 }
    /// Output seconds of the first `upto` beats of an `n_bars` overlap.
    pub fn seconds(&self, n_bars: i64, upto: i64) -> f64 {
        let beats = (4 * n_bars).max(1);
        (0..upto.clamp(0, beats)).map(|k| 60.0 / self.at_beat(k, beats)).sum()
    }
}

/// Per-beat rate steps that lock deck `t` (a track playing `from_src` at output frame `t0`) to the ride's beat
/// grid: rate = source frames of that beat / output frames of that beat. `src_end` (if given) replaces the last
/// source boundary so the source span is exact.
fn lock_steps(t: &TrackModel, from_src: f64, src_end: Option<f64>, t0: i64, bounds: &[i64], fs: f64) -> Vec<RateStep> {
    let beats = bounds.len() - 1;
    let b0 = t.beat_at(from_src).round();
    (0..beats).map(|k| {
        let f0 = if k == 0 { from_src } else { t.frame_at_beat(b0 + k as f64) };
        let f1 = if k + 1 == beats { src_end.unwrap_or_else(|| t.frame_at_beat(b0 + beats as f64)) } else { t.frame_at_beat(b0 + k as f64 + 1.0) };
        RateStep { frame: bounds[0] + t0 + (bounds[k] - bounds[0]), rate: (f1 - f0) * fs / (t.sample_rate * (bounds[k + 1] - bounds[k]) as f64) }
    }).collect()
}

/// Largest distance (output frames) between the two decks' beats over a junction's overlap, from the segments'
/// exact piecewise clocks: 0 = beats land on the same frame. The independent check behind "both decks locked".
pub fn overlap_beat_error(a: &TrackModel, b: &TrackModel, j: &Junction, ga: &DeckSegment, gb: &DeckSegment, fs: f64) -> Option<f64> {
    let (xa, eb) = (a.bar_frame(j.exit_bar)?, b.bar_frame(j.entry_bar)?);
    let (ba, bb) = (a.beat_at(xa).round(), b.beat_at(eb).round());
    let worst = (0..=(4 * j.overlap_bars as i64)).map(|k| {
        let (fa, fb) = (a.frame_at_beat(ba + k as f64), b.frame_at_beat(bb + k as f64));
        (ga.out_of(fa, fs) - gb.out_of(fb, fs)).abs()
    }).fold(0.0, f64::max);
    worst.is_finite().then_some(worst)
}

#[derive(Debug, Clone, Serialize)]
pub struct Estimate {
    /// Risk families in [0,1]; absent = unknown (never imputed).
    pub families: Vec<(String, f64)>,
    pub missing: Vec<String>,
    /// whole-track Camelot relation after the rate change (shown for reference; the tonal risk uses the overlap when it can)
    pub key_relation: KeyRelation,
    /// key judged on the overlapping bars (models::overlap_tonal); None when abstained or analysed before analyser 0.3
    pub tonal: Option<crate::models::TonalReport>,
    /// what the "tonal" family is based on: "overlap", "whole_track_label" (no per-bar chroma) or "abstained" (weakly tonal)
    pub tonal_basis: &'static str,
    /// lead/vocal-like lines sounding together over the overlap (models::lead_overlap); None = analysed before analyser 0.4
    pub lead: Option<crate::models::LeadReport>,
    pub rate_in: f64,
    pub pitch_shift_semitones: f64,
    pub alignment_p95_ms: Option<f64>,
    pub low_clash: Option<f64>,
    pub energy_step_db: Option<f64>,
    /// computational models (models.rs); None = analysis v2 data unavailable
    pub masking: Option<crate::models::MaskingReport>,
    pub groove: Option<crate::models::GrooveReport>,
    pub anticipation: Option<crate::models::AnticipationReport>,
    pub score: f64,
    pub worst: f64,
    /// plain-language reading of the numbers above (strengths first, then cautions)
    pub notes: Vec<String>,
}

/// Candidate exit bars of the outgoing track (phrase-structured), best first.
pub fn exit_bars(a: &TrackModel, min_bar: i64, overlap: u32) -> Vec<i64> {
    let last = a.bar_count() - overlap as i64;
    let mut v: Vec<(i64, f64)> = a.cues.iter().filter(|c| matches!(c.role.as_str(), "exit" | "release" | "bridge")).map(|c| (c.bar, c.score)).collect();
    for s in &a.segments { if matches!(s.label.as_str(), "outro" | "breakdown") { v.push((s.start_bar, 0.6)); } }
    v.retain(|(b, _)| *b >= min_bar && *b <= last);
    v.sort_by(|x, y| y.1.partial_cmp(&x.1).unwrap().then(x.0.cmp(&y.0)));
    let mut out: Vec<i64> = Vec::new();
    for (b, _) in v { if !out.contains(&b) { out.push(b); } }
    if out.is_empty() && last >= min_bar {
        // phrase-aligned fallback, never inventing a cue: last full 16-bar phrase before the end
        let b = (last / 16) * 16;
        if b >= min_bar { out.push(b); }
    }
    out
}

/// Candidate entry bars of the incoming track, best first.
pub fn entry_bars(b: &TrackModel, overlap: u32) -> Vec<i64> {
    let last = b.bar_count() - overlap as i64;
    let mut v: Vec<(i64, f64)> = b.cues.iter().filter(|c| matches!(c.role.as_str(), "entry" | "percussion_entry")).map(|c| (c.bar, c.score)).collect();
    v.retain(|(x, _)| *x >= 0 && *x <= last);
    v.sort_by(|x, y| y.1.partial_cmp(&x.1).unwrap().then(x.0.cmp(&y.0)));
    let mut out: Vec<i64> = Vec::new();
    for (x, _) in v { if !out.contains(&x) { out.push(x); } }
    if out.is_empty() && last >= 0 { out.push(0); }
    out
}

/// Hard feasibility (before any scoring).
pub fn feasibility(a: &TrackModel, b: &TrackModel, j: &Junction, rate_in: f64, max_rate_change: f64) -> Vec<Issue> {
    let mut v = Vec::new();
    let e = |code, m: String| Issue { severity: "error", code, message: m };
    if !a.grid_qualified() { v.push(e("grid", format!("'{}' has no qualified beat grid (confirm or correct it)", a.title))); }
    if !b.grid_qualified() { v.push(e("grid", format!("'{}' has no qualified beat grid (confirm or correct it)", b.title))); }
    if !info(j.recipe).overlaps.contains(&j.overlap_bars) { v.push(e("overlap", format!("{} bars not offered for {}", j.overlap_bars, info(j.recipe).name))); }
    if !((rate_in - 1.0).abs() <= max_rate_change + 1e-9) { v.push(e("tempo", format!("tempo change {:+.1}% exceeds ±{:.0}%", (rate_in - 1.0) * 100.0, max_rate_change * 100.0))); }
    let n = j.overlap_bars as i64;
    if j.exit_bar < 0 || a.bar_frame(j.exit_bar + n).is_none_or(|f| f > a.frames) { v.push(e("exit_range", format!("'{}' has fewer than {} bars after bar {}", a.title, n, j.exit_bar + 1))); }
    if j.entry_bar < 0 || b.bar_frame(j.entry_bar).is_none_or(|f| f < 0.0) || b.bar_frame(j.entry_bar + n).is_none_or(|f| f > b.frames) {
        v.push(e("entry_range", format!("'{}' cannot supply {} bars from bar {}", b.title, n, j.entry_bar + 1)));
    }
    if j.recipe == Recipe::Breakdown {
        let lbl = a.segment_at(j.exit_bar).map(|s| s.label.as_str()).unwrap_or("");
        let near_end = a.bar_count() - j.exit_bar <= 24;
        if !(matches!(lbl, "outro" | "breakdown" | "texture") || near_end) { v.push(e("breakdown_anchor", "breakdown handover needs an outro/breakdown exit".into())); }
    }
    v
}

fn low_lin(db: f64) -> f64 { 10f64.powf(db / 10.0) }

/// Slowing a track is noticed sooner than speeding it up (discomfort at 0.852× vs 1.227×, Ishizaki et al.
/// ISMIR 2009), so a slow-down counts this much more.
pub const SLOWDOWN_WEIGHT: f64 = 1.5;
/// Tempo-change risk in [0, 1]: proportional to the change, slow-downs weighted, 1 at the brief's limit.
pub fn stretch_risk(rate_in: f64, max_rate_change: f64) -> f64 {
    let x = rate_in - 1.0;
    let s = if x < 0.0 { SLOWDOWN_WEIGHT * -x } else { x };
    (s / max_rate_change.max(1e-6)).min(1.0)
}

pub fn estimate(a: &TrackModel, b: &TrackModel, j: &Junction, rate_a: f64, rate_in: f64, max_rate_change: f64) -> Estimate {
    let n = j.overlap_bars as i64;
    let mut fam: Vec<(String, f64)> = Vec::new();
    let mut missing = Vec::new();
    // timing: predicted beat displacement from both grids over the overlap
    let align = predicted_alignment(a, b, j, rate_a, rate_in);
    match align { Some(p95) => fam.push(("timing".into(), (p95 / 10.0).min(1.0))), None => missing.push("timing".into()) }
    // bass: fraction of overlap with both lows unattenuated × low-band energy overlap proxy
    // Staggered: lows overlap only inside the last STAGGER_LOW_BARS of a linear exchange (about half present)
    let both = match j.recipe { Recipe::Blend => 0.25, Recipe::Breakdown => 0.0, Recipe::Staggered => 0.5 * STAGGER_LOW_BARS.min(n as f64) / n as f64, _ => 1.0 / (4.0 * n as f64) };
    let mut clash_sum = 0.0; let mut cn = 0.0;
    for k in 0..n {
        let (ia, ib) = ((j.exit_bar + k) as usize, (j.entry_bar + k) as usize);
        if let (Some(&la), Some(&lb)) = (a.bars.low_db.get(ia), b.bars.low_db.get(ib)) {
            if la.is_finite() && lb.is_finite() { let (x, y) = (low_lin(la), low_lin(lb)); clash_sum += 2.0 * x.min(y) / (x + y + 1e-12); cn += 1.0; }
        }
    }
    let low_clash = (cn > 0.0).then(|| clash_sum / cn);
    match low_clash { Some(c) => fam.push(("bass".into(), (c * both / 0.25).min(1.0))), None => missing.push("bass".into()) }
    // tonal: key judged on the overlapping bars (pitch-class consonance, rate change included — no keylock); abstains when
    // the overlap is weakly tonal; analyses without per-bar chroma fall back to the whole-track label
    let rel = key_relation(effective_key(a, rate_a, 0.15), effective_key(b, rate_in, 0.15));
    let (tonal, tonal_basis) = match crate::models::overlap_tonal(a, b, j, rate_a, rate_in) {
        crate::models::Tonal::Assessed(t) => { fam.push(("tonal".into(), t.risk)); (Some(t), "overlap") }
        crate::models::Tonal::Weak(_) => { missing.push("tonal".into()); (None, "abstained") }
        crate::models::Tonal::Unavailable => {
            match rel.risk() { Some(r) => fam.push(("tonal".into(), r)), None => missing.push("tonal".into()) }
            (None, "whole_track_label")
        }
    };
    // stretch: pitch/tempo change applied to the incoming
    fam.push(("stretch".into(), stretch_risk(rate_in, max_rate_change)));
    // energy continuity across the handover (risk, not a fault: journey decides intent)
    let ea = TrackModel::bar_mean(&a.bars.rms_db, j.exit_bar - 4, j.exit_bar);
    let eb = TrackModel::bar_mean(&b.bars.rms_db, j.entry_bar + n, j.entry_bar + n + 4);
    let step = match (ea, eb) { (Some(x), Some(y)) => Some(y - x), _ => None };
    match step { Some(s) => fam.push(("energy_step".into(), (s.abs() / 12.0).min(1.0))), None => missing.push("energy_step".into()) }
    // structure: exit inside outro/breakdown and entry inside intro are conventional
    let la = a.segment_at(j.exit_bar).map(|s| s.label.as_str());
    let lb = b.segment_at(j.entry_bar).map(|s| s.label.as_str());
    if let (Some(la), Some(lb)) = (la, lb) {
        let xa = match la { "outro" | "breakdown" | "texture" => 0.0, "stable_groove" | "core" => 0.5, _ => 1.0 };
        let xb = match lb { "intro" | "texture" => 0.0, "stable_groove" => 0.4, "core" => 0.6, _ => 1.0 };
        fam.push(("structure".into(), (xa + xb) / 2.0));
    } else { missing.push("structure".into()); }
    // psychoacoustic masking / frequency compatibility, groove compatibility, anticipation
    let masking = crate::models::overlap_masking(a, b, j);
    match &masking { Some(m) => fam.push(("masking".into(), m.risk)), None => missing.push("masking".into()) }
    let groove = crate::models::groove_fit(a, b, j);
    match &groove { Some(g) => fam.push(("groove".into(), g.risk)), None => missing.push("groove".into()) }
    let anticipation = crate::models::anticipation(a, b, j);
    match &anticipation { Some(x) => fam.push(("anticipation".into(), x.risk)), None => missing.push("anticipation".into()) }
    let mean = fam.iter().map(|f| f.1).sum::<f64>() / fam.len().max(1) as f64;
    // key is a soft preference: it counts in the mean but cannot be the single "worst" risk that sinks a
    // transition (no significant key effect in real sets, Kell & Tzanetakis 2013; 0 % key clashes flagged by
    // curators, Bittner et al. 2017; R44 §4)
    let worst = fam.iter().filter(|f| f.0 != "tonal").map(|f| f.1).fold(0.0, f64::max);
    let lead = crate::models::lead_overlap(a, b, j, rate_a);
    let mut e = Estimate {
        families: fam, missing, key_relation: rel, tonal, tonal_basis, lead, rate_in, pitch_shift_semitones: 12.0 * rate_in.log2(), alignment_p95_ms: align,
        low_clash, energy_step_db: step, masking, groove, anticipation, score: 1.0 - (0.8 * mean + 0.2 * worst), worst, notes: vec![],
    };
    e.notes = explain(&e);
    e
}

/// Plain-language reading of an estimate. Thresholds only translate the model values into words; they
/// add no information and make no claim about how a listener will feel.
pub fn explain(e: &Estimate) -> Vec<String> {
    let (mut good, mut warn) = (Vec::new(), Vec::new());
    if let Some(a) = &e.anticipation {
        if a.build_release { good.push("hands over as the outgoing builds, into the incoming kick".to_string()); }
        else if a.phrase_fit >= 0.99 { good.push("changes land on phrase boundaries".to_string()); }
        else if a.phrase_fit < 0.6 { warn.push(format!("some changes land mid-phrase (phrase fit {:.2})", a.phrase_fit)); }
    }
    if let Some(m) = &e.masking {
        if m.collision < 0.2 { good.push(format!("little frequency overlap (band collision {:.2})", m.collision)); }
        else if m.collision > 0.45 { warn.push(format!("frequency regions overlap during the mix (band collision {:.2})", m.collision)); }
    }
    if let Some(g) = &e.groove {
        if g.high_collision < 0.3 { good.push("percussion interlocks".to_string()); }
        else if g.high_collision > 0.7 { warn.push("percussion hits land on the same steps".to_string()); }
        if g.pulse_agreement < 0.6 { warn.push(format!("kick patterns differ (agreement {:.2})", g.pulse_agreement)); }
    }
    match (&e.tonal, e.tonal_basis) {
        (Some(t), _) if t.position <= 0.25 => good.push(format!("the pitched material stays consonant over the overlap (position {:.2} of 0–1)", t.position)),
        (Some(t), _) if t.position >= 0.6 => warn.push(if t.best_shift != 0 { format!("pitched material clashes over the overlap; the incoming track transposed {:+} semitone(s) would be most consonant (an engineering heuristic)", t.best_shift) } else { "pitched material clashes over the overlap".to_string() }),
        (Some(_), _) => {}
        (None, "whole_track_label") => match e.key_relation {
            KeyRelation::Same | KeyRelation::Adjacent | KeyRelation::Relative => good.push(format!("compatible keys by the whole-track label ({}); re-analyse to judge the overlap itself", serde_json::to_value(e.key_relation).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default())),
            KeyRelation::Distant => warn.push("distant keys by the whole-track label: avoid long melodic overlap".to_string()),
            _ => {}
        },
        _ => {}
    }
    if let Some(l) = &e.lead {
        if l.seconds_both > crate::models::LEAD_OVERLAP_MAX_S { warn.push(format!("lead/vocal-like lines sound together for {:.1} s of the overlap (limit {:.1} s)", l.seconds_both, crate::models::LEAD_OVERLAP_MAX_S)); }
        else if l.seconds_both > 0.5 { warn.push(format!("lead/vocal-like lines overlap for {:.1} s", l.seconds_both)); }
        else if l.seconds_a > 0.5 && l.seconds_b > 0.5 { good.push("the lead/vocal-like lines of the two tracks do not sound together".to_string()); }
    }
    if (e.rate_in - 1.0).abs() > 0.04 { warn.push(format!("tempo changed {:+.1}%", (e.rate_in - 1.0) * 100.0)); }
    if let Some(s) = e.energy_step_db.filter(|s| s.abs() > 3.0) { warn.push(format!("energy {} {:.1} dB", if s > 0.0 { "rises" } else { "drops" }, s.abs())); }
    if let Some(p) = e.alignment_p95_ms.filter(|p| *p > 5.0) { warn.push(format!("beat alignment drifts up to {p:.0} ms")); }
    if !e.missing.is_empty() {
        let name = |m: &str| match m { "timing" => "beat alignment (grid)", "bass" => "low end", "tonal" => "key compatibility (overlap too weakly tonal, or key uncertain)",
            "energy_step" => "energy change", "masking" | "groove" | "anticipation" => "musical models (re-analyse)", x => x }.to_string();
        let mut v: Vec<String> = e.missing.iter().map(|m| name(m)).collect();
        v.dedup();
        warn.push(format!("not assessed: {}", v.join(", ")));
    }
    good.truncate(2);
    good.extend(warn.into_iter().take(3));
    good
}

/// 95th percentile |beat displacement| (ms) predicted from both grids during the overlap.
pub fn predicted_alignment(a: &TrackModel, b: &TrackModel, j: &Junction, rate_a: f64, rate_in: f64) -> Option<f64> {
    if !a.grid_qualified() || !b.grid_qualified() { return None; }
    let fs = 48000.0;
    let o = Outgoing { deck: 0, source_start: a.bar_frame(j.exit_bar)?, out_start: 0, rate: rate_a, steps: vec![] };
    let b0 = b.bar_frame(j.entry_bar)?;
    let bb0 = b.beat_at(b0);
    let ab0 = a.beat_at(o.source_start);
    let mut d = Vec::new();
    for k in 0..(j.overlap_bars as i64 * 4) {
        let src_b = b.frame_at_beat(bb0 + k as f64);
        let t = (src_b - b0) / rate_in * fs / b.sample_rate;
        let src_a = o.source_start + t * rate_a * a.sample_rate / fs;
        let ba = a.beat_at(src_a) - ab0;
        if !ba.is_finite() { return None; }
        let frac = ba - ba.round();
        let beat_ms = a.frames_per_beat? / a.sample_rate / rate_a * 1000.0;
        // downbeat mismatch counts as a full-beat displacement
        let off_bar = ((ba.round() as i64 - k).rem_euclid(4) != 0) as i32 as f64;
        d.push((frac.abs() + off_bar) * beat_ms);
    }
    d.sort_by(|x, y| x.partial_cmp(y).unwrap());
    d.get(((d.len() as f64 * 0.95).ceil() as usize).saturating_sub(1)).copied()
}

#[derive(Debug, Clone, Serialize)]
pub struct Proposal { pub junction: Junction, pub rate_out: f64, pub rate_in: f64, pub estimate: Estimate, pub issues: Vec<Issue> }

#[derive(Debug, Clone, Deserialize)]
pub struct ProposeOptions {
    pub master_bpm: Option<f64>,
    #[serde(default = "default_rate")]
    pub max_rate_change: f64,
    pub recipes: Option<Vec<Recipe>>,
    #[serde(default = "default_limit")]
    pub limit: usize,
}
fn default_rate() -> f64 { 0.08 }
fn default_limit() -> usize { 8 }
impl Default for ProposeOptions { fn default() -> Self { ProposeOptions { master_bpm: None, max_rate_change: 0.08, recipes: None, limit: 8 } } }

/// Enumerates feasible junctions between two tracks, ranked by estimated score.
pub fn propose(a: &TrackModel, b: &TrackModel, opt: &ProposeOptions) -> Vec<Proposal> {
    let (Some(ba), Some(bb)) = (a.bpm, b.bpm) else { return vec![] };
    let master = opt.master_bpm.unwrap_or(ba);
    let (ra, rb) = (master / ba, master / bb);
    let recipes = opt.recipes.clone().unwrap_or_else(|| ALL.to_vec());
    let mut out = Vec::new();
    for r in recipes {
        for &n in info(r).overlaps {
            for x in exit_bars(a, 16, n).into_iter().take(3) {
                for e in entry_bars(b, n).into_iter().take(2) {
                    let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n, reveal: Reveal::Phrase };
                    let mut issues = feasibility(a, b, &j, rb, opt.max_rate_change);
                    if schedule::has_errors(&issues) { continue; }
                    let est = estimate(a, b, &j, ra, rb, opt.max_rate_change);
                    // shown, not hidden: the Set Maker vetoes these (Brief.lead_overlap_max_s), a manual proposal keeps them with a warning
                    if let Some(l) = est.lead.as_ref().filter(|l| l.seconds_both > crate::models::LEAD_OVERLAP_MAX_S) {
                        issues.push(Issue { severity: "warning", code: "lead_overlap", message: format!("lead/vocal-like lines sound together for {:.1} s (limit {:.1} s)", l.seconds_both, crate::models::LEAD_OVERLAP_MAX_S) });
                    }
                    out.push(Proposal { junction: j, rate_out: ra, rate_in: rb, estimate: est, issues });
                }
            }
        }
    }
    out.sort_by(|x, y| y.estimate.score.partial_cmp(&x.estimate.score).unwrap());
    // diversity: at most two proposals per recipe in the shortlist
    let mut per: HashMap<Recipe, usize> = HashMap::new();
    out.retain(|p| { let c = per.entry(p.junction.recipe).or_default(); *c += 1; *c <= 2 });
    out.truncate(opt.limit);
    out
}

/// Synthesises the incoming segment and recipe automation after an outgoing segment.
/// Returns (incoming segment without end, overlap window, outgoing source end).
/// While both channels are fully in (blend / bass swap / filter recipes) each sits lower so the summed
/// level stays close to the louder track instead of rising (and coherent kicks no longer peak). The amount
/// comes from the analysed bar levels of both tracks in the overlap: equal levels → −3 dB, one side
/// ≥ 10 dB quieter → ≈ 0 dB (no extra dip when the outgoing is already in a breakdown).
pub fn overlap_headroom(a: &TrackModel, b: &TrackModel, j: &Junction) -> f64 {
    let n = j.overlap_bars as i64;
    let ea = TrackModel::bar_mean(&a.bars.rms_db, j.exit_bar + n / 4, j.exit_bar + 3 * n / 4);
    let eb = TrackModel::bar_mean(&b.bars.rms_db, j.entry_bar + n / 4, j.entry_bar + 3 * n / 4);
    let (Some(ea), Some(eb)) = (ea, eb) else { return std::f64::consts::FRAC_1_SQRT_2 };
    let hi = ea.max(eb);
    let bump_db = 10.0 * (10f64.powf((ea - hi) / 10.0) + 10f64.powf((eb - hi) / 10.0)).log10();  // 0..3.01 dB
    10f64.powf(-bump_db / 20.0).clamp(std::f64::consts::FRAC_1_SQRT_2, 1.0)
}

/// Returns (incoming segment without end, overlap window, outgoing source end, the outgoing deck's rate steps over the
/// overlap — empty unless `ride` moves the master tempo). With a ride the incoming segment carries the steps that
/// lock it to the same beat grid and returns to its steady rate when the overlap ends.
pub fn apply(o: &Outgoing, a: &TrackModel, b: &TrackModel, j: &Junction, rate_in: f64, deck_in: u16, fs: f64, owner: &str, auto: &mut Vec<Automation>, ride: Option<Ride>) -> Result<(DeckSegment, (i64, i64), f64, Vec<RateStep>)> {
    let n = j.overlap_bars as i64;
    let xa = a.bar_frame(j.exit_bar).ok_or_else(|| HostError::invalid("exit bar"))?;
    let xa_end = a.bar_frame(j.exit_bar + n).ok_or_else(|| HostError::invalid("exit bar"))?.min(a.frames);
    let t0 = out_frame(o, a, xa, fs).round() as i64;
    let src_b = b.bar_frame(j.entry_bar).ok_or_else(|| HostError::invalid("entry bar"))?;
    let ride = ride.filter(|r| (r.to_bpm - r.from_bpm).abs() > 1e-9);
    let bounds = ride.map(|r| r.beat_bounds(n, fs));
    let t1 = match &bounds { Some(bd) => t0 + bd[bd.len() - 1], None => out_frame(o, a, xa_end, fs).round() as i64 };
    let bf = |k: f64| t0 + ((t1 - t0) as f64 * k / n as f64).round() as i64;
    let beat = ((t1 - t0) as f64 / (4 * n) as f64).round() as i64;
    let (da, db) = (o.deck, deck_in);
    let half = n as f64 / 2.0;
    let q3 = n as f64 * 0.75;
    let hr = overlap_headroom(a, b, j);
    let neutral = |auto: &mut Vec<Automation>, d: u16, f: i64| {
        for c in [Control::EqLo, Control::EqLoMid, Control::EqHiMid, Control::EqHi] { set(auto, owner, d, c, f, 0.0); }
        set(auto, owner, d, Control::FilterAssign, f, 0.0);
    };
    // incoming channel starts silent with a neutral strip
    neutral(auto, db, t0);
    set(auto, owner, db, Control::Fader, t0, 0.0);
    // reveal timing (ADR-103): r = bar where the incoming low end takes over; with AfterBuild the highs wait too
    let (r, hold_hi) = reveal_point(j);
    if hold_hi {
        set(auto, owner, db, Control::EqHi, t0, -12.0);
        ramp(auto, owner, db, Control::EqHi, bf(r), bf(r) + beat, -12.0, 0.0, Curve::Linear);
    }
    match j.recipe {
        Recipe::Blend => {
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            ramp(auto, owner, db, Control::Fader, bf(0.0), bf(half), 0.0, hr, Curve::EqualPowerIn);
            ramp(auto, owner, da, Control::Fader, bf(n as f64 / 4.0), bf(half), 1.0, hr, Curve::Linear);
            ramp(auto, owner, db, Control::EqLo, bf(r), t1, 0.0, 1.0, Curve::Gain);
            ramp(auto, owner, da, Control::EqLo, bf(r), t1, 1.0, 0.0, Curve::Gain);
            ramp(auto, owner, da, Control::Fader, bf(q3), t1, hr, 0.0, Curve::EqualPowerOut);
            ramp(auto, owner, db, Control::Fader, bf(q3), t1, hr, 1.0, Curve::Linear);
        }
        Recipe::BassSwap => {
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            ramp(auto, owner, db, Control::Fader, bf(0.0), bf(half), 0.0, hr, Curve::EqualPowerIn);
            ramp(auto, owner, da, Control::Fader, bf(n as f64 / 4.0), bf(half), 1.0, hr, Curve::Linear);
            let s = bf(r);
            ramp(auto, owner, da, Control::EqLo, s, s + beat, 1.0, 0.0, Curve::Gain);
            ramp(auto, owner, db, Control::EqLo, s, s + beat, 0.0, 1.0, Curve::Gain);
            ramp(auto, owner, da, Control::Fader, bf(q3), t1, hr, 0.0, Curve::EqualPowerOut);
            ramp(auto, owner, db, Control::Fader, bf(q3), t1, hr, 1.0, Curve::Linear);
        }
        Recipe::PercussionFirst => {
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            set(auto, owner, db, Control::EqLoMid, t0, -12.0);
            set(auto, owner, db, Control::EqHiMid, t0, -6.0);
            ramp(auto, owner, db, Control::Fader, bf(0.0), bf(n as f64 / 4.0), 0.0, 1.0, Curve::EqualPowerIn);
            let s = bf(r);
            ramp(auto, owner, da, Control::EqLo, s, s + beat, 1.0, 0.0, Curve::Gain);
            ramp(auto, owner, db, Control::EqLo, s, s + beat, 0.0, 1.0, Curve::Gain);
            ramp(auto, owner, db, Control::EqLoMid, s, t1, -12.0, 0.0, Curve::Linear);
            ramp(auto, owner, db, Control::EqHiMid, s, t1, -6.0, 0.0, Curve::Linear);
            ramp(auto, owner, da, Control::Fader, s, t1, 1.0, 0.0, Curve::EqualPowerOut);
        }
        Recipe::FilterOut => {
            // shared filter 1 (index 0): assigned to the outgoing channel only for this window
            set(auto, owner, 0, Control::FilterCutoff, t0, 20.0);
            set(auto, owner, 0, Control::FilterResonance, t0, 0.2);
            set(auto, owner, 0, Control::FilterMask, t0, 4.0);
            set(auto, owner, da, Control::FilterAssign, t0, 1.0);
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            ramp(auto, owner, db, Control::Fader, bf(0.0), bf(half), 0.0, hr, Curve::EqualPowerIn);
            ramp(auto, owner, da, Control::Fader, bf(n as f64 / 4.0), bf(half), 1.0, hr, Curve::Linear);
            ramp(auto, owner, 0, Control::FilterCutoff, bf(half), t1, 20.0, 1200.0, Curve::Exponential);
            ramp(auto, owner, db, Control::EqLo, bf(r), bf((r + n as f64 / 4.0).min(n as f64)), 0.0, 1.0, Curve::Gain);
            ramp(auto, owner, da, Control::Fader, bf(q3), t1, hr, 0.0, Curve::EqualPowerOut);
            ramp(auto, owner, db, Control::Fader, bf(q3), t1, hr, 1.0, Curve::Linear);
            // neutralise before release so the next assignment starts clean
            set(auto, owner, 0, Control::FilterMask, t1, 0.0);
            set(auto, owner, 0, Control::FilterCutoff, t1, 20.0);
            set(auto, owner, da, Control::FilterAssign, t1, 0.0);
        }
        Recipe::Staggered => {
            // Each band has one main contributor at a time (ADR-075). Mids and highs trade on equal-power curves
            // (uncorrelated material sums to a constant level), lows on a linear one (coherent kicks sum to a
            // constant amplitude). Mid cuts bottom out at the control's −27 dB floor, so a −27 dB residue of the
            // other side remains there. No headroom factor: no band has two full-level contributors.
            let nf = n as f64;
            let (hi_end, mid_end, lo_start) = (bf(STAGGER_HIGH_BARS.min(nf)), bf(STAGGER_MID_BARS.min(nf)), bf((nf - STAGGER_LOW_BARS).max(0.0)));
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            set(auto, owner, db, Control::EqLoMid, t0, -27.0);
            set(auto, owner, db, Control::EqHiMid, t0, -27.0);
            set(auto, owner, db, Control::EqHi, t0, -80.0);
            ramp(auto, owner, db, Control::Fader, t0, bf(1.0), 0.0, 1.0, Curve::EqualPowerIn);
            ramp(auto, owner, db, Control::EqHi, t0, hi_end, 0.0, 1.0, Curve::GainPowerIn);
            ramp(auto, owner, da, Control::EqHi, t0, hi_end, 1.0, 0.0, Curve::GainPowerOut);
            for c in [Control::EqLoMid, Control::EqHiMid] {
                ramp(auto, owner, db, c, t0, mid_end, 0.0, 1.0, Curve::GainPowerIn);
                ramp(auto, owner, da, c, t0, mid_end, 1.0, 0.0, Curve::GainPowerOut);
            }
            ramp(auto, owner, da, Control::EqLo, lo_start, t1, 1.0, 0.0, Curve::Gain);
            ramp(auto, owner, db, Control::EqLo, lo_start, t1, 0.0, 1.0, Curve::Gain);
            set(auto, owner, da, Control::Fader, t1, 0.0);
        }
        Recipe::Breakdown => {
            set(auto, owner, db, Control::EqLo, t0, -80.0);
            set(auto, owner, db, Control::Fader, t0, 1.0);
            let s = bf(half);
            ramp(auto, owner, da, Control::EqLo, t0, s, 1.0, 0.0, Curve::Gain);
            let s = bf(r);
            ramp(auto, owner, db, Control::EqLo, s, s + beat, 0.0, 1.0, Curve::Gain);
            ramp(auto, owner, da, Control::Fader, t0, t1, 1.0, 0.0, Curve::EqualPowerOut);
        }
    }
    let mut seg = DeckSegment { id: String::new(), deck: db, asset_id: b.id.clone(), source_start: src_b, source_end: src_b, source_rate: b.sample_rate, out_start: t0, out_end: t0, rate: rate_in, rate_steps: vec![], repeats: 1 };
    let mut a_steps = Vec::new();
    if let Some(bd) = &bounds {
        a_steps = lock_steps(a, xa, Some(xa_end), t0, bd, fs);
        seg.rate_steps = lock_steps(b, src_b, None, t0, bd, fs);
        seg.rate_steps.push(RateStep { frame: t1, rate: rate_in });
    }
    Ok((seg, (t0, t1), xa_end, a_steps))
}

/// Sets a segment's end from a source end frame (exact clock conversion).
pub fn finish_segment(seg: &mut DeckSegment, source_end: f64, fs: f64) {
    seg.source_end = source_end;
    if seg.rate_steps.is_empty() {
        let len = ((source_end - seg.source_start) / seg.rate * fs / seg.source_rate).round() as i64;
        seg.out_end = seg.out_start + len;
        // keep the validator's exact relation: adjust source end to the rounded output length
        seg.source_end = seg.source_start + len as f64 * seg.rate * seg.source_rate / fs;
    } else {
        // piecewise clock (tempo ride): same relation, integrated over the rate steps
        seg.out_end = seg.out_of(source_end, fs).round() as i64;
        seg.source_end = schedule::source_frame_of(seg.source_start, seg.out_start, seg.rate, &seg.rate_steps, seg.source_rate, fs, seg.out_end as f64);
    }
}

// ---------------------------------------------------------------- rendering & metrics

pub struct DbLoader<'a> { pub db: &'a Mutex<Db>, pub models: HashMap<String, TrackModel> }

impl schedule::Loader for DbLoader<'_> {
    fn load(&mut self, asset_id: &str) -> Result<(Pcm, Option<Grid>)> {
        let path = { let d = self.db.lock().unwrap(); crate::library::verified_path(&d, asset_id)? };
        let pcm = Pcm::decode(&path.to_string_lossy(), 0.0).map_err(|e| HostError::new("decode", e))?;
        let m = self.models.get(asset_id).ok_or_else(|| HostError::not_found("track model"))?;
        if (pcm.frames() as f64 - m.frames).abs() > 1.0 { return Err(HostError::conflict("decoded length differs from analysis; re-analyse")); }
        let grid = Grid::new(&m.beats, &m.beat_in_bar, 4, m.grid_confidence);
        Ok((pcm, grid))
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Metrics {
    pub peak_dbfs: f64,
    pub clipped_samples: u64,
    pub nonfinite_samples: u64,
    pub bar_rms_db: Vec<f64>,
    pub bar_low_db: Vec<f64>,
    pub overlap_bars: (usize, usize),
    pub max_bar_step_db: f64,
    pub loudness_change_db: f64,
    pub low_excess_db: f64,
    pub dip_db: f64,
    /// Largest deviation (dB) of the overlap's bar levels from a constant-power crossfade between the level just before
    /// and just after it (see [`flatness`]): full band, then below 220 Hz, 220–1760 Hz, above 1760 Hz. NaN when a side has
    /// no bars to compare with.
    pub flatness_db: f64,
    pub band_flatness_db: [f64; 3],
    pub stereo_correlation: f64,
    pub alignment_p95_ms: Option<f64>,
    pub gates: Vec<Issue>,
    pub status: &'static str,
}

struct Biquad { b: [f64; 3], a: [f64; 2], z: [f64; 2] }
impl Biquad {
    fn lowpass(fs: f64, f: f64) -> Biquad {
        let w = 2.0 * std::f64::consts::PI * f / fs;
        let (s, c) = w.sin_cos();
        let al = s / (2.0 * std::f64::consts::FRAC_1_SQRT_2);
        let a0 = 1.0 + al;
        Biquad { b: [(1.0 - c) / 2.0 / a0, (1.0 - c) / a0, (1.0 - c) / 2.0 / a0], a: [-2.0 * c / a0, (1.0 - al) / a0], z: [0.0; 2] }
    }
    fn run(&mut self, x: f64) -> f64 {
        let y = self.b[0] * x + self.z[0];
        self.z[0] = self.b[1] * x - self.a[0] * y + self.z[1];
        self.z[1] = self.b[2] * x - self.a[1] * y;
        y
    }
}

/// Bars on each side of an overlap that give its start and end level for [`flatness`].
const FLAT_REF_BARS: usize = 2;
/// A handover whose bar level strays this far (dB) from a constant-power crossfade gets a `flatness` warning.
pub const FLATNESS_WARN_DB: f64 = 3.0;
/// Band edges (Hz) of the per-band flatness figures.
pub const FLAT_EDGES_HZ: [f64; 2] = [220.0, 1760.0];

/// How far an overlap's per-bar powers `e[b0..b1]` stray from a crossfade that moves from the mean power of the
/// `FLAT_REF_BARS` bars before it to the mean of the bars after it in a straight line in power (what two uncorrelated
/// sources crossfaded at constant power would do; equal ends mean a constant level), in dB: the maximum of |bar − reference|.
/// NaN without bars on both sides; 0 when both sides are silent (nothing to compare).
pub fn flatness(e: &[f64], b0: usize, b1: usize) -> f64 {
    if b0 == 0 || b1 <= b0 || b1 >= e.len() { return f64::NAN; }
    let avg = |s: &[f64]| s.iter().sum::<f64>() / s.len() as f64;
    let pre = avg(&e[b0.saturating_sub(FLAT_REF_BARS)..b0]);
    let post = avg(&e[b1..(b1 + FLAT_REF_BARS).min(e.len())]);
    if pre.max(post) < 1e-9 { return 0.0; }
    let n = (b1 - b0) as f64;
    let mut worst = 0.0f64;
    for (k, x) in e[b0..b1].iter().enumerate() {
        let t = (k as f64 + 0.5) / n;
        let reference = (1.0 - t) * pre + t * post;
        worst = worst.max((10.0 * ((x + 1e-12) / (reference + 1e-12)).log10()).abs());
    }
    worst
}

/// Measures a rendered window. `bar_len` in output frames; bars are aligned to `t0` (overlap start).
pub fn measure(lr: &[f32], fs: f64, t0: i64, t1: i64, bar_len: f64, alignment_p95_ms: Option<f64>) -> Metrics {
    let n = lr.len() / 2;
    let mut peak = 0f64; let mut clipped = 0u64; let mut nonfinite = 0u64;
    let (mut sl, mut sr, mut slr) = (0.0, 0.0, 0.0);
    let mut lp = Biquad::lowpass(fs, 150.0);
    let (mut lp_lo, mut lp_mid) = (Biquad::lowpass(fs, FLAT_EDGES_HZ[0]), Biquad::lowpass(fs, FLAT_EDGES_HZ[1]));
    let first = t0 as f64 - ((t0 as f64 / bar_len).floor()) * bar_len;
    let nbars = (((n as f64 - first) / bar_len).floor() as usize).max(0);
    let mut rms = vec![0.0; nbars];
    let mut low = vec![0.0; nbars];
    let mut bands = [vec![0.0; nbars], vec![0.0; nbars], vec![0.0; nbars]];
    for i in 0..n {
        let (l, r) = (lr[2 * i] as f64, lr[2 * i + 1] as f64);
        if !l.is_finite() || !r.is_finite() { nonfinite += 1; continue; }
        let a = l.abs().max(r.abs());
        peak = peak.max(a);
        if a >= 0.999 { clipped += 1; }
        sl += l * l; sr += r * r; slr += l * r;
        let m = 0.5 * (l + r);
        let y = lp.run(m);
        let (y1, y2) = (lp_lo.run(m), lp_mid.run(m));
        let pos = i as f64 - first;
        if pos >= 0.0 {
            let k = (pos / bar_len) as usize;
            if k < nbars {
                rms[k] += m * m; low[k] += y * y;
                bands[0][k] += y1 * y1; bands[1][k] += (y2 - y1) * (y2 - y1); bands[2][k] += (m - y2) * (m - y2);
            }
        }
    }
    let to_db = |e: f64| 10.0 * (e / bar_len + 1e-12).log10();
    let b0 = (((t0 as f64 - first) / bar_len).round() as usize).min(nbars);
    let b1 = (((t1 as f64 - first) / bar_len).round() as usize).min(nbars);
    let power = |v: &[f64]| v.iter().map(|e| e / bar_len).collect::<Vec<f64>>();
    let flat = flatness(&power(&rms), b0, b1);
    let band_flat = [0, 1, 2].map(|i| flatness(&power(&bands[i]), b0, b1));
    let rms: Vec<f64> = rms.into_iter().map(to_db).collect();
    let low: Vec<f64> = low.into_iter().map(to_db).collect();
    let mean = |v: &[f64]| if v.is_empty() { f64::NAN } else { v.iter().sum::<f64>() / v.len() as f64 };
    let maxv = |v: &[f64]| v.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let minv = |v: &[f64]| v.iter().cloned().fold(f64::INFINITY, f64::min);
    let pre = &rms[..b0]; let post = &rms[b1..]; let ov = &rms[b0..b1];
    let lpre = &low[..b0]; let lpost = &low[b1..]; let lov = &low[b0..b1];
    let max_step = rms.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f64::max);
    let loud = mean(post) - mean(pre);
    let low_excess = maxv(lov) - mean(lpre).max(mean(lpost));
    let dip = minv(ov) - mean(pre).min(mean(post));
    let corr = slr / (sl * sr).sqrt().max(1e-12);
    let peak_db = 20.0 * peak.max(1e-12).log10();
    let mut gates = Vec::new();
    let g = |sev, code, m: String| Issue { severity: sev, code, message: m };
    if nonfinite > 0 { gates.push(g("error", "nonfinite", format!("{nonfinite} non-finite samples"))); }
    if clipped > 0 { gates.push(g("error", "clipping", format!("{clipped} samples at full scale (peak {peak_db:.2} dBFS); reduce trim — no limiter is applied"))); }
    if alignment_p95_ms.is_some_and(|a| a > 10.0) { gates.push(g("warning", "alignment", format!("predicted beat displacement p95 {:.1} ms", alignment_p95_ms.unwrap()))); }
    if low_excess.is_finite() && low_excess > 3.0 { gates.push(g("warning", "bass_stack", format!("low band {low_excess:.1} dB above surrounding bars during overlap"))); }
    if dip.is_finite() && dip < -6.0 { gates.push(g("warning", "gap", format!("level dips {:.1} dB during overlap", dip))); }
    if flat.is_finite() && flat > FLATNESS_WARN_DB { gates.push(g("warning", "flatness", format!("overlap level strays {flat:.1} dB from a constant-power crossfade (bands: low {:.1}, mid {:.1}, high {:.1} dB)", band_flat[0], band_flat[1], band_flat[2]))); }
    if max_step > 6.0 { gates.push(g("warning", "loudness_step", format!("bar-to-bar level step {max_step:.1} dB"))); }
    let status = if schedule::has_errors(&gates) { "failed_gate" } else if gates.is_empty() { "window_verified" } else { "review_required" };
    Metrics {
        peak_dbfs: peak_db, clipped_samples: clipped, nonfinite_samples: nonfinite, bar_rms_db: rms, bar_low_db: low, overlap_bars: (b0, b1),
        max_bar_step_db: max_step, loudness_change_db: loud, low_excess_db: low_excess, dip_db: dip, flatness_db: flat, band_flatness_db: band_flat, stereo_correlation: corr,
        alignment_p95_ms, gates, status,
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Preview {
    pub path: String,
    pub schedule: Schedule,
    pub overlap: (i64, i64),
    pub metrics: Metrics,
    pub cache_key: String,
    pub cached: bool,
}

/// Builds the two-segment preview schedule (context before, release tail after).
/// Per-track gain staging for generated sets (ADR-045 §8): bring each track to TARGET_LUFS, but never
/// let its own true peak exceed TRUE_PEAK_CEILING_DBTP, and bound the correction. Unknown loudness → 0 dB.
pub const TARGET_LUFS: f64 = -15.0;
pub const TRUE_PEAK_CEILING_DBTP: f64 = -1.5;
pub fn auto_trim_db(t: &TrackModel) -> f64 {
    let Some(l) = t.lufs.filter(|x| x.is_finite()) else { return 0.0 };
    let mut g = (TARGET_LUFS - l).clamp(-12.0, 6.0);
    if let Some(tp) = t.true_peak_dbtp.filter(|x| x.is_finite()) { g = g.min(TRUE_PEAK_CEILING_DBTP - tp); }
    (g.max(-12.0) * 10.0).round() / 10.0
}

pub fn preview_schedule(a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32, context_bars: i64, post_bars: i64) -> Result<(Schedule, (i64, i64))> {
    let fsf = fs as f64;
    let j = p.junction;
    let ctx = context_bars.min(j.exit_bar);
    let src_a0 = a.bar_frame(j.exit_bar - ctx).ok_or_else(|| HostError::invalid("exit"))?.max(0.0);
    let o = schedule::DeckSegment { id: "a".into(), deck: 0, asset_id: a.id.clone(), source_start: src_a0, source_end: src_a0, source_rate: a.sample_rate, out_start: 0, out_end: 0, rate: p.rate_out, rate_steps: vec![], repeats: 1 };
    let og = Outgoing { deck: 0, source_start: src_a0, out_start: 0, rate: p.rate_out, steps: vec![] };
    let mut auto = Vec::new();
    for d in 0..2u16 { set(&mut auto, "init", d, Control::Fader, 0, if d == 0 { 1.0 } else { 0.0 }); }
    let (mut segb, ov, a_end, _) = apply(&og, a, b, &j, p.rate_in, 1, fsf, "t", &mut auto, None)?;
    let mut sega = o;
    finish_segment(&mut sega, a_end, fsf);
    let b_end = b.bar_frame(j.entry_bar + j.overlap_bars as i64 + post_bars).unwrap_or(b.frames).min(b.frames);
    segb.id = "b".into();
    finish_segment(&mut segb, b_end, fsf);
    set(&mut auto, "gain", 0, Control::Trim, 0, auto_trim_db(a));
    set(&mut auto, "gain", 1, Control::Trim, segb.out_start, auto_trim_db(b));
    let total = sega.out_end.max(segb.out_end);
    Ok((Schedule { rate_hz: fs, total_frames: total, segments: vec![sega, segb], automation: auto }, ov))
}

pub fn render_preview(db: &Mutex<Db>, cache_dir: &std::path::Path, a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32) -> Result<Preview> {
    let (sched, ov) = preview_schedule(a, b, p, fs, 8, 8)?;
    let frames: HashMap<String, f64> = [(a.id.clone(), a.frames), (b.id.clone(), b.frames)].into();
    let issues = schedule::validate(&sched, &frames, 0.08f64.max((p.rate_in - 1.0).abs()), 2);
    if schedule::has_errors(&issues) { return Err(HostError::invalid(issues.iter().map(|i| i.message.clone()).collect::<Vec<_>>().join("; "))); }
    let key_doc = serde_json::json!({
        "schedule": serde_json::to_value(&sched).unwrap(), "assets": [&a.sha256, &b.sha256],
        "grids": [&a.grid_id, &b.grid_id], "engine": crate::engine::engine_version(), "format": "wav24",
    });
    let key = crate::util::sha256_bytes(crate::util::canonical_json(&key_doc).as_bytes());
    std::fs::create_dir_all(cache_dir)?;
    let path = cache_dir.join(format!("{}.wav", &key[..24]));
    let bar_len = (ov.1 - ov.0) as f64 / p.junction.overlap_bars as f64;
    let mut loader = DbLoader { db, models: [(a.id.clone(), a.clone()), (b.id.clone(), b.clone())].into() };
    let mut all: Vec<f32> = Vec::with_capacity(sched.total_frames as usize * 2);
    let cached = path.exists();
    // Always render to measure (cheap at ~50x realtime); reuse the file if identical inputs.
    schedule::render_stream(&sched, &mut loader, 0, sched.total_frames, 0, &mut |b: &[f32]| { all.extend_from_slice(b); Ok(()) }, &|| false)?;
    if !cached {
        let mut w = schedule::WavWriter::create(&path, fs)?;
        w.write(&all)?;
        w.finish()?;
    }
    let metrics = measure(&all, fs as f64, ov.0, ov.1, bar_len, p.estimate.alignment_p95_ms);
    Ok(Preview { path: path.to_string_lossy().into_owned(), schedule: sched, overlap: ov, metrics, cache_key: key, cached })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::synth;

    #[test]
    fn slowdown_costs_more_and_key_is_not_the_worst_risk() {
        assert!(stretch_risk(0.97, 0.06) > stretch_risk(1.03, 0.06), "slowing by 3 % costs more than speeding up by 3 %");
        assert_eq!(stretch_risk(1.0, 0.06), 0.0);
        assert_eq!(stretch_risk(0.94, 0.06), 1.0);
        // a distant key raises the mean but does not set the worst-risk term
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let a = synth("A", 64, segs, &[]);
        let mut b = synth("B", 64, segs, &[]);
        let j = Junction { recipe: Recipe::BassSwap, exit_bar: 48, entry_bar: 0, overlap_bars: 16, reveal: Reveal::Phrase };
        let same = estimate(&a, &b, &j, 1.0, 1.0, 0.06);
        b.camelot = Some("10A".into());
        let far = estimate(&a, &b, &j, 1.0, 1.0, 0.06);
        assert_eq!(far.key_relation, KeyRelation::Distant);
        assert!(far.score < same.score && far.worst < 1.0, "score {} → {}, worst {}", same.score, far.score, far.worst);
    }

    #[test]
    fn flatness_reads_a_constant_power_crossfade_as_flat_and_a_dip_or_swell_as_not() {
        // 2 bars before, 8 in the overlap, 2 after
        let at = |pre: f64, post: f64, f: &dyn Fn(f64) -> f64| {
            let mut e = vec![pre; 2];
            e.extend((0..8).map(|k| f((k as f64 + 0.5) / 8.0)));
            e.extend([post; 2]);
            flatness(&e, 2, 10)
        };
        // equal ends, constant level: flat; a −6 dB sag in the middle bars reads as 6 dB; a +3 dB swell as 3 dB
        assert!(at(1.0, 1.0, &|_| 1.0) < 1e-9);
        let sag = at(1.0, 1.0, &|t| if (0.4..0.6).contains(&t) { 0.25 } else { 1.0 });
        assert!((sag - 6.02).abs() < 0.01, "{sag}");
        let swell = at(1.0, 1.0, &|t| if (0.4..0.6).contains(&t) { 2.0 } else { 1.0 });
        assert!((swell - 3.01).abs() < 0.01, "{swell}");
        // a power-linear crossfade between unequal levels is the reference, so it reads as flat
        assert!(at(1.0, 0.25, &|t| (1.0 - t) + 0.25 * t) < 1e-9);
        // a linear-amplitude fader crossfade of two uncorrelated sources of equal level sags by 3 dB in the middle
        let faders = at(1.0, 1.0, &|t| (1.0 - t).powi(2) + t * t);
        assert!((faders - 3.01).abs() < 0.4, "{faders}");
        // no bars on a side → no figure
        assert!(flatness(&[1.0; 4], 0, 2).is_nan() && flatness(&[1.0; 4], 2, 4).is_nan());
    }

    #[test]
    fn staggered_trades_highs_then_mids_then_lows_and_stays_inside_the_control_ranges() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let (a, b) = (synth("A", 64, segs, &[]), synth("B", 64, segs, &[]));
        let fs = 48000.0;
        for n in [16u32, 32] {
            let j = Junction { recipe: Recipe::Staggered, exit_bar: 24, entry_bar: 0, overlap_bars: n, reveal: Reveal::Phrase };
            assert_eq!(feasibility(&a, &b, &j, 1.0, 0.06).is_empty(), n == 16, "only 16 bars is offered (ADR-075); the shape still scales");
            let og = Outgoing { deck: 0, source_start: a.bar_frame(24).unwrap(), out_start: 0, rate: 1.0, steps: vec![] };
            let mut auto = Vec::new();
            let (_, (t0, t1), _, _) = apply(&og, &a, &b, &j, 1.0, 1, fs, "t", &mut auto, None).unwrap();
            let bar = (t1 - t0) as f64 / n as f64;
            for x in &auto { let (lo, hi) = x.control.range(); assert!(x.value >= lo && x.value <= hi, "{:?} {} outside {lo}..{hi}", x.control, x.value); }
            // gain (linear) of one deck's control at `bars` into the overlap: the last automation at or before it
            let gain = |deck: u16, c: Control, bars: f64| {
                let f = t0 + (bars * bar).round() as i64;
                let v = auto.iter().filter(|x| x.target == deck && x.control == c && x.frame <= f).max_by_key(|x| x.frame).map(|x| x.value).unwrap_or(0.0);  // untouched = neutral
                10f64.powf(v / 20.0)
            };
            let (hi_end, mid_end, lo_start) = (STAGGER_HIGH_BARS, STAGGER_MID_BARS.min(n as f64), n as f64 - STAGGER_LOW_BARS);
            for k in 0..=(n as usize * 2) {
                let x = k as f64 / 2.0;
                let (hin, hout) = (gain(1, Control::EqHi, x), gain(0, Control::EqHi, x));
                let (min, mout) = (gain(1, Control::EqLoMid, x), gain(0, Control::EqLoMid, x));
                let (lin, lout) = (gain(1, Control::EqLo, x), gain(0, Control::EqLo, x));
                // highs and mids are on equal-power curves (squares sum to 1) until their window has ended, lows linear
                if x >= 0.5 && x <= hi_end - 0.5 { assert!((hin * hin + hout * hout - 1.0).abs() < 0.03, "{n} bars, highs at bar {x}: {hin} {hout}"); }
                if x >= 1.0 && x <= mid_end - 1.0 { assert!((min * min + mout * mout - 1.0).abs() < 0.03, "{n} bars, mids at bar {x}: {min} {mout}"); }
                if x >= lo_start + 0.5 && x <= n as f64 - 0.5 { assert!((lin + lout - 1.0).abs() < 0.03, "{n} bars, lows at bar {x}: {lin} {lout}"); }
                // the order: lows stay with the outgoing until the last bars, highs have changed hands first
                if x < lo_start - 0.1 { assert!(lin < 1e-3 && (lout - 1.0).abs() < 1e-9, "{n} bars, lows at bar {x}"); }
                if x > hi_end + 0.5 { assert!(hin > 0.99 && hout < 1e-3, "{n} bars, highs at bar {x}"); }
                if x > mid_end + 0.5 { assert!(min > 0.99 && mout < 0.05, "{n} bars, mids at bar {x}: {min} {mout}"); }
            }
            // the incoming enters with lows and highs killed and its mids at the control floor; everything is in at the end
            assert_eq!((gain(1, Control::EqLo, 0.0), gain(1, Control::EqHi, 0.0)), (1e-4, 1e-4));
            assert!((gain(1, Control::EqLoMid, 0.0) - 10f64.powf(-27.0 / 20.0)).abs() < 1e-9);
            for c in [Control::EqLo, Control::EqLoMid, Control::EqHiMid, Control::EqHi] { assert!((gain(1, c, n as f64) - 1.0).abs() < 1e-6, "{c:?} in at the end"); }
        }
    }
}
