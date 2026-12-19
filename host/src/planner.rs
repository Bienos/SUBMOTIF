//! Set Maker: bounded, diversified beam search over passage states.
//! A state is a sequence of (track, entry bar, junction) choices; exits are
//! chosen when the next track is attached, so several passages of the same
//! recording remain alternatives (see SET_MAKER.md pruning counterexample).
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::schedule::{self, set, Control, DeckSegment, Issue, Schedule};
use crate::transitions::{self, Estimate, Junction, Outgoing, Recipe};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Instant;

pub const PLANNER_VERSION: &str = "beam-1";

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Brief {
    pub duration_s: f64,
    #[serde(default = "d_tol")]
    pub tolerance_s: f64,
    /// Candidate pool (crate members); default = every analysed, grid-qualified track.
    pub pool: Option<Vec<String>>,
    pub start: Option<String>,
    pub end: Option<String>,
    #[serde(default)]
    pub exclude: Vec<String>,
    pub master_bpm: Option<f64>,
    #[serde(default = "d_rate")]
    pub max_rate_change: f64,
    pub recipes: Option<Vec<Recipe>>,
    /// Journey corridor: (position 0..1, low, high) on the pool-relative energy scale 0..1.
    #[serde(default)]
    pub energy_corridor: Vec<(f64, f64, f64)>,
    #[serde(default)]
    pub seed: u64,
    #[serde(default = "d_beam")]
    pub beam_width: usize,
    #[serde(default = "d_alts")]
    pub alternatives: usize,
    #[serde(default = "d_minplay")]
    pub min_play_bars: i64,
    #[serde(default = "d_budget")]
    pub time_budget_ms: u64,
    #[serde(default = "d_fs")]
    pub project_rate: u32,
    /// From the explicit taste profile: tie-break bonus only (see `profile`).
    #[serde(default)]
    pub favourites: Vec<String>,
    #[serde(default)]
    pub preferred_recipes: Vec<Recipe>,
    /// 2 = classic two-deck set; 3–4 = add percussion/texture layers on extra decks where they complement (layering.rs).
    #[serde(default = "d_decks")]
    pub max_decks: u16,
    #[serde(default = "d_layers")]
    pub max_layers: usize,
    /// Desired novelty between consecutive tracks (0 = same material … 1 = unrelated), from the journey.
    /// None = no pacing preference (monotony and abrupt jumps are still discouraged).
    #[serde(default)]
    pub novelty_target: Option<f64>,
    /// Opt-in rhythmic preference. Omit false to preserve serialized legacy briefs.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub hardgroove: bool,
    /// Optional chapters (intent + lane corridors on the output clock). Empty = the classic planner path, unchanged.
    #[serde(default)]
    pub chapters: Vec<crate::chapters::Chapter>,
}

/// Preference bonus per favourite track / preferred technique. Small on purpose: it reorders
/// near-equal candidates but cannot beat a materially better estimated transition.
pub const PREFERENCE_BONUS: f64 = 0.03;
fn d_tol() -> f64 { 60.0 }
fn d_rate() -> f64 { 0.06 }
fn d_beam() -> usize { 24 }
fn d_alts() -> usize { 3 }
fn d_minplay() -> i64 { 32 }
fn d_budget() -> u64 { 8000 }
fn d_decks() -> u16 { 2 }
fn d_layers() -> usize { 8 }
fn d_fs() -> u32 { 48000 }

/// Named journey corridors (engineering presets, not emotion science).
pub fn journey_preset(name: &str) -> Vec<(f64, f64, f64)> {
    match name {
        "warm_up" => vec![(0.0, 0.0, 0.45), (0.5, 0.2, 0.65), (1.0, 0.4, 0.85)],
        "peak_time" => vec![(0.0, 0.4, 0.8), (0.4, 0.6, 1.0), (0.8, 0.7, 1.0), (1.0, 0.5, 0.9)],
        "wave" => vec![(0.0, 0.2, 0.6), (0.33, 0.5, 1.0), (0.55, 0.1, 0.5), (0.8, 0.6, 1.0), (1.0, 0.3, 0.7)],
        "hardgroove" => vec![(0.0, 0.25, 0.65), (0.45, 0.45, 0.85), (0.62, 0.3, 0.7), (0.85, 0.55, 0.95), (1.0, 0.35, 0.75)],
        "hypnotic" => vec![(0.0, 0.3, 0.7), (0.5, 0.4, 0.8), (1.0, 0.4, 0.8)],
        _ => vec![(0.0, 0.0, 1.0), (1.0, 0.0, 1.0)],
    }
}

/// Novelty pacing per journey (models::development): hypnotic sets change material slowly, waves more.
pub fn journey_novelty(name: &str) -> Option<f64> {
    match name { "hardgroove" => Some(0.20), "hypnotic" => Some(0.12), "warm_up" => Some(0.25), "peak_time" => Some(0.3), "wave" => Some(0.45), _ => None }
}

/// ADR-110. Relative accents, not stem labels. Missing evidence is neutral.
/// Positive scores are small tie-breakers. Never impose the demonstration tempo.
fn hardgroove_fit(t: &TrackModel) -> Option<f64> {
    let g = t.groove.as_ref()?;
    let bpm = t.bpm?;
    if !t.grid_qualified() || !bpm.is_finite() || bpm <= 0.0 { return None; }
    for pat in [&g.low_pattern, &g.high_pattern] {
        if !pat.iter().all(|x| (0.0..=1.0).contains(x)) || !pat.iter().any(|&v| v > 0.0) { return None; }
    }
    let pulse = (0..16).step_by(4).map(|i| g.low_pattern[i]).sum::<f64>() / 4.0;
    let mut answers = 0.0;
    let mut roll = 0.0;
    for i in 0..16 {
        if i % 4 == 0 { continue; }
        let low = g.low_pattern[i];
        let high = g.high_pattern[i];
        // Bright accents in low-band gaps. Uniform noise should not win.
        answers += high * (1.0 - low) * (1.0 - g.high_pattern[(i + 1) % 16]);
        roll += low;
    }
    let movement = (1.0 - (roll / 12.0 - 0.30).abs() / 0.30).max(0.0);
    // Odd minus even sixteenth delays in ms, relative to a source eighth note.
    let swing = g.swing_ms.filter(|x| x.is_finite()).map_or(0.0, |ms| {
        let ratio = 0.5 + ms * bpm / 30_000.0;
        (1.0 - (ratio - 0.57).abs() / 0.05).clamp(0.0, 1.0)
    });
    let repeat = g.recurrence[3..].iter().copied().filter(|x| x.is_finite()).fold(0.0_f64, f64::max).min(1.0);
    Some(pulse * (0.35 * (answers / 4.0).min(1.0) + 0.25 * movement + 0.20 * swing + 0.20 * repeat))
}

/// Reward accents in the previous pattern's gaps, with continuity in the lows.
fn hardgroove_pair(a: &TrackModel, b: &TrackModel) -> f64 {
    let (Some(x), Some(y)) = (&a.groove, &b.groove) else { return 0.0 };
    let mut answer = 0.0;
    let mut drift = 0.0;
    for i in 0..16 {
        if i % 4 != 0 { answer += y.high_pattern[i] * (1.0 - x.high_pattern[i]); }
        drift += (x.low_pattern[i] - y.low_pattern[i]).abs();
    }
    0.04 * (answer / 4.0).min(1.0) * (1.0 - drift / 16.0)
}

fn corridor_at(c: &[(f64, f64, f64)], x: f64) -> Option<(f64, f64)> {
    if c.is_empty() { return None; }
    if x <= c[0].0 { return Some((c[0].1, c[0].2)); }
    for w in c.windows(2) {
        if x <= w[1].0 {
            let t = (x - w[0].0) / (w[1].0 - w[0].0).max(1e-9);
            return Some((w[0].1 + t * (w[1].1 - w[0].1), w[0].2 + t * (w[1].2 - w[0].2)));
        }
    }
    let l = c.last().unwrap();
    Some((l.1, l.2))
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub asset_id: String,
    pub title: String,
    pub entry_bar: i64,
    /// Junction from the previous step into this one.
    pub junction: Option<Junction>,
    pub estimate: Option<Estimate>,
    pub rate: f64,
    pub start_s: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Candidate {
    pub id: String,
    pub status: &'static str,
    pub steps: Vec<Step>,
    pub duration_s: f64,
    pub master_bpm: f64,
    pub transition_mean: f64,
    pub worst_transition: f64,
    pub journey_penalty: f64,
    /// chapter lane results for this candidate (empty without chapters) and the penalty used to re-rank alternatives
    pub chapter_lanes: Vec<crate::chapters::LaneResult>,
    pub chapter_penalty: f64,
    pub score: f64,
    pub schedule: Schedule,
    pub issues: Vec<Issue>,
    /// long-form development of this sequence (novelty, familiarity, tension arc, notes)
    pub development: crate::models::Development,
    /// third/fourth-deck layers added over solo spans (empty for two-deck briefs)
    pub layers: Vec<crate::layering::Layer>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlanResult {
    pub status: &'static str,
    pub candidates: Vec<Candidate>,
    pub expanded_states: usize,
    pub elapsed_ms: u128,
    pub planner: &'static str,
    pub diagnostics: Vec<String>,
}

#[derive(Clone)]
struct St {
    /// (model index, entry bar, junction into it, estimate)
    steps: Vec<(usize, i64, Option<(Junction, Estimate)>)>,
    /// output seconds at which the last step's entry bar plays
    last_start: f64,
    used: Vec<bool>,
    tsum: f64,
    worst: f64,
    jpen: f64,
    jn: f64,
    /// explicit-preference bonus accumulated (favourites, preferred techniques)
    pref: f64,
    /// Ctx::cap of the tracks already used (for the remaining-duration bound)
    used_cap: f64,
}

struct Ctx<'a> {
    m: &'a [TrackModel],
    brief: &'a Brief,
    master: f64,
    emin: f64,
    erange: f64,
    cache: HashMap<(usize, i64, usize), Vec<(Junction, Estimate)>>,
    /// models::signature per model index (None without analysis v2)
    sigs: Vec<Option<Vec<f64>>>,
    /// admissible upper bound of output seconds each pool track can add (full length, minus an 8-bar overlap)
    cap: Vec<f64>,
    pool_cap: f64,
}

impl Ctx<'_> {
    fn rate(&self, i: usize) -> f64 { self.master / self.m[i].bpm.unwrap() }
    /// Development penalty for adding track `c` after `steps`: novelty against the last three tracks
    /// versus the journey's target, plus monotony and abrupt-jump penalties (models.rs).
    fn development_penalty(&self, steps: &[(usize, i64, Option<(Junction, Estimate)>)], c: usize) -> f64 {
        let Some(sc) = self.sigs[c].as_ref() else { return 0.0 };
        let near = steps.iter().rev().take(3).filter_map(|s| self.sigs[s.0].as_ref().map(|x| crate::models::similarity(sc, x))).fold(None, |m: Option<f64>, x| Some(m.map_or(x, |y| y.max(x))));
        let Some(sim) = near else { return 0.0 };
        let nov = 1.0 - sim;
        let mut p = 0.0;
        if let Some(t) = self.brief.novelty_target { p += 0.5 * (nov - t).abs(); }
        if nov < 0.05 { p += 0.1; }
        if nov > 0.6 { p += 0.2; }
        p
    }
    /// Output seconds between two source frames of track i.
    fn dur(&self, i: usize, a: f64, b: f64) -> f64 { (b - a) / self.rate(i) / self.m[i].sample_rate }
    fn energy01(&self, i: usize, a: i64, b: i64) -> Option<f64> {
        TrackModel::bar_mean(&self.m[i].bars.rms_db, a, b).map(|e| ((e - self.emin) / self.erange).clamp(0.0, 1.0))
    }
    fn journey(&self, i: usize, a: i64, b: i64, t0: f64, t1: f64) -> f64 {
        let Some(e) = self.energy01(i, a, b) else { return 0.0 };
        let x = ((t0 + t1) * 0.5 / self.brief.duration_s).clamp(0.0, 1.0);
        match corridor_at(&self.brief.energy_corridor, x) { Some((l, h)) => (l - e).max(0.0).max(e - h), None => 0.0 }
    }
    fn junctions(&mut self, from: usize, exit_min: i64, to: usize) -> Vec<(Junction, Estimate)> {
        let key = (from, exit_min, to);
        if let Some(v) = self.cache.get(&key) { return v.clone(); }
        let (a, b) = (&self.m[from], &self.m[to]);
        let (ra, rb) = (self.rate(from), self.rate(to));
        let recipes = self.brief.recipes.clone().unwrap_or_else(|| transitions::ALL.to_vec());
        let mut v = Vec::new();
        for r in recipes {
            for &n in transitions::info(r).overlaps {
                // offer early, middle and late exits so long plays exist as options (long sets need them)
                let xs = transitions::exit_bars(a, exit_min, n);
                let mut pick: Vec<i64> = [0, xs.len() / 2, xs.len().saturating_sub(1)].iter().filter_map(|&i| xs.get(i).copied()).collect();
                pick.dedup();
                for x in pick {
                    for e in transitions::entry_bars(b, n).into_iter().take(2) {
                        let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n };
                        if schedule::has_errors(&transitions::feasibility(a, b, &j, rb, self.brief.max_rate_change)) { continue; }
                        // a rate change also applies to the outgoing track (constant master tempo)
                        if (ra - 1.0).abs() > self.brief.max_rate_change + 1e-9 { continue; }
                        v.push((j, transitions::estimate(a, b, &j, ra, rb, self.brief.max_rate_change)));
                    }
                }
            }
        }
        v.sort_by(|x, y| y.1.score.partial_cmp(&x.1.score).unwrap());
        // keep distinct passage pairs (exit, entry): best two recipes each, at most 6
        let mut per: HashMap<(i64, i64), usize> = HashMap::new();
        v.retain(|(j, _)| { let c = per.entry((j.exit_bar, j.entry_bar)).or_default(); *c += 1; *c <= 2 });
        // keep every exit point represented (best option each), then fill with the best-scoring rest
        let mut keep: Vec<(Junction, Estimate)> = Vec::new();
        for (j, e) in &v { if !keep.iter().any(|(k, _)| k.exit_bar == j.exit_bar) { keep.push((*j, e.clone())); } }
        let cap = 6usize.max(keep.len());
        for (j, e) in &v { if keep.len() >= cap { break; } if !keep.iter().any(|(k, _)| k == j) { keep.push((*j, e.clone())); } }
        keep.sort_by(|x, y| y.1.score.partial_cmp(&x.1.score).unwrap());
        let v = keep;
        self.cache.insert(key, v.clone());
        v
    }
    fn end_of(&self, i: usize, entry: i64) -> f64 {
        let t = &self.m[i];
        self.dur(i, t.bar_frame(entry).unwrap_or(0.0), t.frames)
    }
}

fn q(s: &St) -> f64 {
    let n = (s.steps.len() - 1).max(1) as f64;
    let tm = if s.steps.len() > 1 { s.tsum / n } else { 0.5 };
    tm - 0.15 * s.worst - (if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 }) + s.pref / s.steps.len() as f64
}

/// Deterministic tie-break from the seed.
fn jitter(seed: u64, i: usize) -> f64 {
    let mut x = seed ^ (i as u64).wrapping_mul(0x9E3779B97F4A7C15);
    x ^= x >> 33; x = x.wrapping_mul(0xff51afd7ed558ccd); x ^= x >> 33;
    (x % 1000) as f64 * 1e-9
}

pub fn plan(models: &[TrackModel], brief: &Brief) -> Result<PlanResult> {
    plan_with_prefix(models, brief, &[])
}

/// `prefix`: locked leading steps (asset id, entry bar, junction into it) kept verbatim.
pub fn plan_with_prefix(models: &[TrackModel], brief: &Brief, prefix: &[(String, i64, Option<Junction>)]) -> Result<PlanResult> {
    let t_start = Instant::now();
    let mut diag = Vec::new();
    if !(brief.duration_s >= 60.0 && brief.duration_s <= 6.0 * 3600.0) { return Err(HostError::invalid("duration must be 1 min to 6 h")); }
    if !(0.0..=0.16).contains(&brief.max_rate_change) { return Err(HostError::invalid("max rate change must be 0..16%")); }
    crate::chapters::validate(&brief.chapters, ((brief.duration_s + brief.tolerance_s) * brief.project_rate as f64) as i64)?;
    let pool: Vec<usize> = (0..models.len()).filter(|&i| {
        let t = &models[i];
        let in_pool = brief.pool.as_ref().is_none_or(|p| p.contains(&t.id)) || brief.start.as_deref() == Some(&t.id) || brief.end.as_deref() == Some(&t.id)
            || prefix.iter().any(|p| p.0 == t.id);
        // stems are layer material, never main-sequence tracks
        in_pool && !brief.exclude.contains(&t.id) && t.grid_qualified() && t.stem_of.is_none()
    }).collect();
    let unq: Vec<&str> = models.iter().filter(|t| !t.grid_qualified() && brief.pool.as_ref().is_none_or(|p| p.contains(&t.id))).map(|t| t.title.as_str()).collect();
    if !unq.is_empty() { diag.push(format!("{} track(s) skipped without a qualified grid: {}", unq.len(), unq.join(", "))); }
    let idx = |id: &str| models.iter().position(|t| t.id == id);
    let start = match (prefix.first(), &brief.start) {
        (Some(p), _) => Some(idx(&p.0).ok_or_else(|| HostError::not_found("locked track"))?),
        (None, Some(s)) => Some(idx(s).ok_or_else(|| HostError::not_found("start track"))?),
        _ => None,
    };
    let end = brief.end.as_deref().map(|s| idx(s).ok_or_else(|| HostError::not_found("end track"))).transpose()?;
    for a in [start, end].into_iter().flatten() {
        if !models[a].grid_qualified() { return Err(HostError::invalid(format!("anchor '{}' needs a qualified grid", models[a].title))); }
    }
    let master = brief.master_bpm.or_else(|| start.and_then(|s| models[s].bpm)).unwrap_or_else(|| {
        let mut b: Vec<f64> = pool.iter().filter_map(|&i| models[i].bpm).collect();
        b.sort_by(|x, y| x.partial_cmp(y).unwrap());
        b.get(b.len() / 2).copied().unwrap_or(124.0)
    });
    // tempo-reachable pool
    let pool: Vec<usize> = pool.into_iter().filter(|&i| ((master / models[i].bpm.unwrap()) - 1.0).abs() <= brief.max_rate_change + 1e-9).collect();
    if pool.is_empty() { return Ok(PlanResult { status: "infeasible_proven", candidates: vec![], expanded_states: 0, elapsed_ms: 0, planner: PLANNER_VERSION, diagnostics: vec![format!("no tracks within ±{:.0}% of {master:.1} BPM", brief.max_rate_change * 100.0)] }); }
    let es: Vec<f64> = pool.iter().filter_map(|&i| models[i].mean_energy()).collect();
    let emin = es.iter().cloned().fold(f64::INFINITY, f64::min);
    let emax = es.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let mut groove = vec![None; models.len()];
    if brief.hardgroove {
        for &i in &pool { groove[i] = hardgroove_fit(&models[i]); }
        let count = groove.iter().flatten().count();
        diag.push(format!("Hardgroove · {count}/{} eligible tracks have usable rhythm patterns. Tracks without measurements get no groove bonus.", pool.len()));
    }
    let sigs = models.iter().map(crate::models::signature).collect();
    let mut cx = Ctx { m: models, brief, master, emin, erange: (emax - emin).max(1.0), cache: HashMap::new(), sigs, cap: vec![0.0; models.len()], pool_cap: 0.0 };
    for &i in &pool {
        let full = cx.dur(i, 0.0, models[i].frames);
        let ov = cx.dur(i, 0.0, models[i].bar_frames() * 8.0);
        cx.cap[i] = (full - ov).max(0.0);
    }
    cx.pool_cap = pool.iter().map(|&i| cx.cap[i]).sum();
    let lo = brief.duration_s - brief.tolerance_s;
    let hi = brief.duration_s + brief.tolerance_s;

    // initial states
    let mut beam: Vec<St> = Vec::new();
    let seeds: Vec<usize> = match start { Some(s) => vec![s], None => pool.clone() };
    for s in seeds {
        if !pool.contains(&s) { return Err(HostError::invalid(format!("'{}' is outside the tempo range", models[s].title))); }
        if Some(s) == end && start.is_none() { continue; }
        let mut used = vec![false; models.len()];
        used[s] = true;
        let entry = prefix.first().map(|p| p.1).unwrap_or_else(|| transitions::entry_bars(&models[s], 16).first().copied().unwrap_or(0));
        let fav0 = if brief.favourites.contains(&models[s].id) { PREFERENCE_BONUS } else { 0.0 };
        let mut st = St { steps: vec![(s, entry, None)], last_start: 0.0, used, tsum: 0.0, worst: 0.0, jpen: 0.0, jn: 0.0, pref: fav0 + 0.08 * groove[s].unwrap_or_default(), used_cap: cx.cap[s] };
        // replay locked prefix transitions exactly
        let mut ok = true;
        for p in prefix.iter().skip(1) {
            let Some(to) = idx(&p.0) else { ok = false; break };
            let Some(j) = p.2 else { ok = false; break };
            let (from, from_entry, _) = *st.steps.last().unwrap();
            let a = &models[from];
            let est = transitions::estimate(a, &models[to], &j, cx.rate(from), cx.rate(to), brief.max_rate_change);
            let t_exit = st.last_start + cx.dur(from, a.bar_frame(from_entry).unwrap_or(0.0), a.bar_frame(j.exit_bar).unwrap_or(0.0));
            st.tsum += est.score; st.worst = st.worst.max(est.worst);
            st.used[to] = true;
            st.steps.push((to, j.entry_bar, Some((j, est))));
            st.last_start = t_exit;
        }
        if !ok { return Err(HostError::invalid("locked prefix incomplete")); }
        beam.push(st);
    }
    let mut complete: Vec<St> = Vec::new();
    let mut expanded = 0usize;
    let mut timed_out = false;
    while !beam.is_empty() {
        let mut next: Vec<St> = Vec::new();
        for s in &beam {
            if t_start.elapsed().as_millis() as u64 > brief.time_budget_ms { timed_out = true; break; }
            let (l, le, ref jin) = *s.steps.last().unwrap();
            let lt = &models[l];
            let in_n = jin.as_ref().map(|j| j.0.overlap_bars as i64).unwrap_or(0);
            // close here: last track plays to its end
            let total = s.last_start + cx.end_of(l, le);
            if total >= lo && total <= hi && (end.is_none() || end == Some(l)) && s.steps.len() > 1 {
                let mut c = s.clone();
                let jp = cx.journey(l, le, lt.bar_count(), s.last_start, total);
                c.jpen += jp; c.jn += 1.0;
                complete.push(c);
            }
            if end == Some(l) { continue; }
            let exit_min = le + brief.min_play_bars.max(in_n + 4);
            for &c in &pool {
                if s.used[c] { continue; }
                let is_end = end == Some(c);
                for (j, est) in cx.junctions(l, exit_min, c) {
                    expanded += 1;
                    let t_exit = s.last_start + cx.dur(l, lt.bar_frame(le).unwrap_or(0.0), lt.bar_frame(j.exit_bar).unwrap_or(0.0));
                    // the incoming must still be able to finish within the window
                    let min_after = if is_end { cx.end_of(c, j.entry_bar) } else { cx.dur(c, 0.0, models[c].bar_frames() * (brief.min_play_bars as f64 + 8.0)) };
                    if t_exit + min_after > hi { continue; }
                    if is_end && t_exit + cx.end_of(c, j.entry_bar) < lo { continue; }
                    // admissible remaining-duration bound: even playing every unused track in full could not reach `lo`
                    if end.is_none() && t_exit + cx.end_of(c, j.entry_bar) + (cx.pool_cap - s.used_cap - cx.cap[c]).max(0.0) < lo { continue; }
                    let mut n = s.clone();
                    n.used[c] = true;
                    n.used_cap += cx.cap[c];
                    n.tsum += est.score;
                    if let Some(fit) = groove[c] {
                        n.pref += 0.08 * fit;
                        if groove[l].is_some() { n.pref += hardgroove_pair(lt, &models[c]); }
                    }
                    n.worst = n.worst.max(est.worst);
                    if brief.favourites.contains(&models[c].id) { n.pref += PREFERENCE_BONUS; }
                    if brief.preferred_recipes.contains(&j.recipe) { n.pref += PREFERENCE_BONUS; }
                    n.jpen += cx.journey(l, le, j.exit_bar + j.overlap_bars as i64, s.last_start, t_exit) + cx.development_penalty(&s.steps, c);
                    n.jn += 1.0;
                    n.steps.push((c, j.entry_bar, Some((j, est))));
                    n.last_start = t_exit;
                    next.push(n);
                }
            }
        }
        if timed_out { diag.push("time budget reached; returning best complete plans found".into()); break; }
        // rank, then diversify: at most two states per (last track, entry bar)
        next.sort_by(|a, b| {
            let (qa, qb) = (q(a) + jitter(brief.seed, a.steps.last().unwrap().0), q(b) + jitter(brief.seed, b.steps.last().unwrap().0));
            qb.partial_cmp(&qa).unwrap()
        });
        // diversity: at most two states per (last track, entry bar, elapsed time) — time must be part of
        // the key, otherwise alternative exit points (different set lengths) collapse into one
        let mut per: HashMap<(usize, i64, i64), usize> = HashMap::new();
        next.retain(|s| { let k = (s.steps.last().unwrap().0, s.steps.last().unwrap().1, s.last_start.round() as i64); let c = per.entry(k).or_default(); *c += 1; *c <= 2 });
        // keep the best states by quality, but reserve a third of the beam for the states furthest
        // along in time: long sets need long-play routes even when shorter plays score slightly better
        let w = brief.beam_width.max(1);
        if next.len() > w {
            let keep_q = (w * 2).div_ceil(3).max(1);
            let mut rest = next.split_off(keep_q);
            rest.sort_by(|a, b| b.last_start.partial_cmp(&a.last_start).unwrap());
            rest.truncate(w - keep_q);
            next.extend(rest);
        }
        beam = next;
    }
    complete.sort_by(|a, b| q(b).partial_cmp(&q(a)).unwrap());
    let mut order_hint: Vec<usize> = Vec::new();
    // With chapters, build the best few complete sequences, re-rank them by score minus the chapter penalty and keep the
    // usual distinctness rule. This re-ranks the beam's alternatives; it does not change the search itself.
    let mut pre: HashMap<usize, Candidate> = HashMap::new();
    if !brief.chapters.is_empty() {
        complete.truncate(12);
        for (i, c) in complete.iter().enumerate() { if let Ok(cd) = build_candidate(&cx, c, i, brief) { pre.insert(i, cd); } }
        let mut idx: Vec<usize> = (0..complete.len()).collect();
        idx.sort_by(|&a, &b| {
            let key = |i: usize| q(&complete[i]) - pre.get(&i).map_or(f64::INFINITY, |c| c.chapter_penalty);
            key(b).partial_cmp(&key(a)).unwrap_or(std::cmp::Ordering::Equal)
        });
        let mut reordered = Vec::new();
        let mut taken: Vec<Option<St>> = complete.into_iter().map(Some).collect();
        for i in idx { if let Some(c) = taken[i].take() { reordered.push((i, c)); } }
        order_hint = reordered.iter().map(|(i, _)| *i).collect();
        complete = reordered.into_iter().map(|(_, c)| c).collect();
    }
    // alternatives must differ in at least a third of their tracks
    let mut chosen: Vec<St> = Vec::new();
    let mut chosen_src: Vec<usize> = Vec::new();
    for (pos, c) in complete.into_iter().enumerate() {
        let set_c: Vec<usize> = c.steps.iter().map(|s| s.0).collect();
        let distinct = chosen.iter().all(|o| {
            let so: Vec<usize> = o.steps.iter().map(|s| s.0).collect();
            let inter = set_c.iter().filter(|x| so.contains(x)).count() as f64;
            let uni = (set_c.len() + so.len()) as f64 - inter;
            1.0 - inter / uni >= 0.33 || so != set_c
        });
        if distinct { chosen.push(c); chosen_src.push(order_hint.get(pos).copied().unwrap_or(usize::MAX)); }
        if chosen.len() >= brief.alternatives.max(1) { break; }
    }
    let mut candidates = Vec::new();
    for (k, s) in chosen.iter().enumerate() {
        // reuse the candidate built for re-ranking (ids renumbered), otherwise build it now
        let mut cd = match pre.remove(&chosen_src[k]) { Some(c) => c, None => build_candidate(&cx, s, k, brief)? };
        cd.id = format!("cand-{k}");
        candidates.push(cd);
    }
    let status = if !candidates.is_empty() { "estimated" } else { "no_solution_within_budget" };
    if candidates.is_empty() { diag.push("no sequence met duration/anchor/tempo constraints; widen tolerance, tempo range or pool".into()); }
    Ok(PlanResult { status, candidates, expanded_states: expanded, elapsed_ms: t_start.elapsed().as_millis(), planner: PLANNER_VERSION, diagnostics: diag })
}

fn build_candidate(cx: &Ctx, s: &St, k: usize, brief: &Brief) -> Result<Candidate> {
    let fs = brief.project_rate as f64;
    let m = cx.m;
    let steps: Vec<Step> = {
        let mut out = Vec::new();
        let mut t = 0.0;
        for (i, (ti, e, j)) in s.steps.iter().enumerate() {
            if i > 0 {
                let (pi, pe, _) = s.steps[i - 1];
                let jj = j.as_ref().unwrap().0;
                t += cx.dur(pi, m[pi].bar_frame(pe).unwrap_or(0.0), m[pi].bar_frame(jj.exit_bar).unwrap_or(0.0));
            }
            out.push(Step { asset_id: m[*ti].id.clone(), title: m[*ti].title.clone(), entry_bar: *e, junction: j.as_ref().map(|x| x.0), estimate: j.as_ref().map(|x| x.1.clone()), rate: cx.rate(*ti), start_s: t });
        }
        out
    };
    let mut sched = build_schedule(m, &steps, fs as u32)?;
    let decks = brief.max_decks.clamp(2, 4);
    let used: Vec<String> = steps.iter().map(|s| s.asset_id.clone()).collect();
    // excluded tracks (explicit avoid, user exclusions) are never layer material either
    let blocked: Vec<String> = used.iter().chain(brief.exclude.iter()).cloned().collect();
    let layers = crate::layering::add_layers(m, &mut sched, &blocked, crate::layering::LayerOptions {
        max_decks: decks, max_layers: brief.max_layers, max_rate_change: brief.max_rate_change, master_bpm: cx.master });
    let frames: HashMap<String, f64> = m.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let issues = schedule::validate(&sched, &frames, brief.max_rate_change, decks as usize);
    let n = (steps.len() - 1).max(1) as f64;
    let jp = if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 };
    let tracks: Vec<&TrackModel> = s.steps.iter().map(|x| &m[x.0]).collect();
    let played: Vec<(i64, i64)> = s.steps.iter().enumerate().map(|(i, x)| {
        let exit = s.steps.get(i + 1).and_then(|n| n.2.as_ref()).map(|j| j.0.exit_bar + j.0.overlap_bars as i64).unwrap_or(m[x.0].bar_count());
        (x.1, exit)
    }).collect();
    let development = crate::models::development(&tracks, &played);
    let (lanes, cpen) = if brief.chapters.is_empty() { (vec![], 0.0) } else {
        let pl: Vec<(String, &TrackModel)> = s.steps.iter().enumerate().map(|(i, x)| (format!("p{i}"), &m[x.0])).collect();
        let r = crate::chapters::evaluate(&brief.chapters, &sched, &pl);
        let p = crate::chapters::penalty(&r);
        (r, p)
    };
    Ok(Candidate {
        id: format!("cand-{k}"), status: if schedule::has_errors(&issues) { "failed" } else { "estimated" },
        duration_s: sched.total_frames as f64 / fs, master_bpm: cx.master,
        transition_mean: s.tsum / n, worst_transition: s.worst, journey_penalty: jp, chapter_lanes: lanes, chapter_penalty: cpen, score: q(s), schedule: sched, issues, steps, development, layers,
    })
}

/// Builds the output schedule for an ordered list of steps (alternating decks).
pub use crate::transitions::{auto_trim_db, TARGET_LUFS, TRUE_PEAK_CEILING_DBTP};

pub fn build_schedule(m: &[TrackModel], steps: &[Step], fs: u32) -> Result<Schedule> {
    let fsf = fs as f64;
    let find = |id: &str| m.iter().find(|t| t.id == id).ok_or_else(|| HostError::not_found("track"));
    let mut auto = Vec::new();
    set(&mut auto, "init", 0, Control::Fader, 0, 1.0);
    set(&mut auto, "init", 1, Control::Fader, 0, 0.0);
    let first = find(&steps[0].asset_id)?;
    let src0 = first.bar_frame(steps[0].entry_bar).unwrap_or(0.0).max(0.0);
    let mut cur = DeckSegment { id: "p0".into(), deck: 0, asset_id: first.id.clone(), source_start: src0, source_end: src0, source_rate: first.sample_rate, out_start: 0, out_end: 0, rate: steps[0].rate };
    let mut segs = Vec::new();
    for (i, st) in steps.iter().enumerate().skip(1) {
        let a = find(&steps[i - 1].asset_id)?;
        let b = find(&st.asset_id)?;
        let j = st.junction.ok_or_else(|| HostError::invalid("missing junction"))?;
        let o = Outgoing { deck: cur.deck, source_start: cur.source_start, out_start: cur.out_start, rate: cur.rate };
        let (mut nb, _ov, a_end) = transitions::apply(&o, a, b, &j, st.rate, 1 - cur.deck, fsf, &format!("t{i}"), &mut auto)?;
        transitions::finish_segment(&mut cur, a_end, fsf);
        segs.push(cur);
        nb.id = format!("p{i}");
        cur = nb;
    }
    let last = find(&cur.asset_id)?;
    transitions::finish_segment(&mut cur, last.frames, fsf);
    segs.push(cur);
    for sg in &segs {
        let t = find(&sg.asset_id)?;
        set(&mut auto, "gain", sg.deck, Control::Trim, sg.out_start, auto_trim_db(t));
    }
    let total = segs.iter().map(|s| s.out_end).max().unwrap_or(0);
    Ok(Schedule { rate_hz: fs, total_frames: total, segments: segs, automation: auto })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::features::{Bars, CuePoint, Segment};

    /// Constant-tempo synthetic model (120 BPM at 44.1 kHz: one bar = 2 s).
    pub(crate) fn synth(id: &str, nbars: i64, segs: &[(i64, i64, &str)], cues: &[(i64, &str, f64)]) -> TrackModel {
        let sr = 44100.0;
        let fpb = 22050.0;
        let off = 1000.0;
        let beats: Vec<f64> = (0..=nbars * 4).map(|k| off + k as f64 * fpb).collect();
        let bib: Vec<i32> = (0..=nbars * 4).map(|k| (k % 4) as i32).collect();
        let n = nbars as usize;
        let bars = Bars {
            start_frame: (0..n).map(|k| off + k as f64 * 4.0 * fpb).collect(),
            rms_db: vec![45.0; n], low_db: vec![44.0; n], lowmid_db: vec![25.0; n], mid_db: vec![10.0; n], high_db: vec![15.0; n],
            hat_activity: vec![0.2; n], kick_on: vec![true; n], centroid_hz: vec![1500.0; n], ..Default::default()
        };
        TrackModel {
            id: id.into(), stem_of: None, sha256: format!("sha-{id}"), title: id.into(), artist: None, sample_rate: sr, frames: off + nbars as f64 * 4.0 * fpb + 1000.0,
            grid_id: Some(format!("g-{id}")), analysis_id: None, grid_status: "estimated".into(), grid_confidence: 0.9, bpm: Some(120.0),
            frames_per_beat: Some(fpb), beats, beat_in_bar: bib, key: Some("Am".into()), camelot: Some("8A".into()), key_confidence: Some(0.5),
            lufs: Some(-9.0), true_peak_dbtp: Some(-0.5), lra: Some(3.0), centroid_hz: Some(1500.0), low_share: Some(0.8), stereo_correlation: Some(0.9), bars, groove: None, tension: vec![],
            segments: segs.iter().map(|s| Segment { start_bar: s.0, end_bar: s.1, label: s.2.into(), energy_db: 45.0, kick_ratio: 1.0 }).collect(),
            cues: cues.iter().map(|c| CuePoint { bar: c.0, frame: off + c.0 as f64 * 4.0 * fpb, role: c.1.into(), score: c.2 }).collect(),
            passages: vec![],
        }
    }

    fn counterexample() -> (Vec<TrackModel>, Brief) {
        let a = synth("A", 64, &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")], &[(0, "entry", 0.9), (48, "exit", 0.9)]);
        let b = synth("B", 128, &[(0, 16, "intro"), (16, 64, "core"), (64, 112, "stable_groove"), (112, 128, "outro")],
                      &[(0, "entry", 0.9), (64, "percussion_entry", 0.8), (112, "exit", 0.9)]);
        let z = synth("Z", 54, &[(0, 16, "intro"), (16, 54, "core")], &[(0, "entry", 0.9)]);
        let brief = Brief {
            duration_s: 300.0, tolerance_s: 10.0, pool: None, start: Some("A".into()), end: Some("Z".into()), exclude: vec![], master_bpm: None,
            max_rate_change: 0.06, recipes: Some(vec![Recipe::BassSwap, Recipe::Blend]), energy_corridor: vec![], seed: 7, beam_width: 1,
            alternatives: 3, min_play_bars: 32, time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, chapters: vec![],
        };
        (vec![a, b, z], brief)
    }

    /// synth() plus an analysis-v2 groove signature (kick on quarters; hats on `hats` steps)
    pub(crate) fn with_groove(mut t: TrackModel, hats: &[usize]) -> TrackModel {
        let n = t.bars.start_frame.len();
        let mut low = [0.0; 16]; for s in [0, 4, 8, 12] { low[s] = 1.0; }
        let mut high = [0.0; 16]; for &s in hats { high[s] = 1.0; }
        t.groove = Some(crate::features::Groove { low_pattern: low, high_pattern: high, recurrence: [0.9; 5], ..Default::default() });
        t.bars.bark_db = vec![[40.0; 24]; n];
        t
    }

    #[test]
    fn chapters_rerank_alternatives_without_breaking_the_classic_path() {
        use crate::chapters::{Chapter, Goal, Intent};
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let mut ms = Vec::new();
        for (k, name) in ["A", "B", "C", "D", "E"].iter().enumerate() {
            let mut t = synth(name, 64, segs, cues);
            t.bars.low_db = (0..64).map(|i| 40.0 + ((i + k * 7) % 16) as f64).collect();
            ms.push(t);
        }
        let mut brief = counterexample().1;
        brief.end = None; brief.start = None; brief.duration_s = 230.0; brief.tolerance_s = 40.0; brief.beam_width = 8; brief.alternatives = 3; brief.recipes = None;
        let classic = plan(&ms, &brief).unwrap();
        assert!(classic.candidates.iter().all(|c| c.chapter_lanes.is_empty() && c.chapter_penalty == 0.0), "no chapters: classic path unchanged");
        brief.chapters = vec![Chapter { id: "c1".into(), from_frame: 0, until_frame: 44100 * 100, intent: Intent::Hold,
            goals: [("low_pulse".to_string(), Goal { min: 0.4, max: 0.6, weight: 1.0 })].into(), reference_placement_id: None, fixed_landing_frame: None }];
        let r = plan(&ms, &brief).unwrap();
        assert!(!r.candidates.is_empty());
        assert!(r.candidates.iter().all(|c| !c.chapter_lanes.is_empty() && c.chapter_penalty.is_finite()));
        let key = |c: &Candidate| c.score - c.chapter_penalty;
        assert!(r.candidates.windows(2).all(|w| key(&w[0]) >= key(&w[1]) - 1e-12), "ordered by score minus chapter penalty");
        assert_eq!(r.candidates.iter().map(|c| c.id.clone()).collect::<Vec<_>>(), (0..r.candidates.len()).map(|k| format!("cand-{k}")).collect::<Vec<_>>());
    }

    #[test]
    fn hardgroove_uses_evidence_without_forcing_tempo_or_changing_legacy_plans() {
        let (mut m, mut b) = counterexample();
        b.beam_width = 8;
        let old = serde_json::to_string(&b).unwrap();
        assert!(!old.contains("hardgroove"));
        assert!(!serde_json::from_str::<Brief>(&old).unwrap().hardgroove);
        let classic = plan(&m, &b).unwrap();
        b.hardgroove = true;
        let neutral = plan(&m, &b).unwrap();
        assert_eq!(classic.candidates[0].score, neutral.candidates[0].score);
        for t in &mut m { *t = with_groove(t.clone(), &[2, 6, 10, 14]); }
        let mut reply = with_groove(m[0].clone(), &[1, 5, 9, 13]);
        assert!(hardgroove_pair(&m[0], &reply) > hardgroove_pair(&m[0], &m[0]));
        let base = hardgroove_fit(&reply).unwrap();
        reply.groove.as_mut().unwrap().swing_ms = Some(0.07 * 30000.0 / reply.bpm.unwrap());
        assert!(hardgroove_fit(&reply).unwrap() > base);
        reply.groove.as_mut().unwrap().high_pattern[0] = f64::NAN;
        assert!(hardgroove_fit(&reply).is_none());
        let ranked = plan(&m, &b).unwrap();
        assert!(ranked.diagnostics.iter().any(|s| s.starts_with("Hardgroove")));
        b.hardgroove = false;
        let plain = plan(&m, &b).unwrap();
        assert!(ranked.candidates[0].score > plain.candidates[0].score);
        assert_eq!(ranked.candidates[0].master_bpm, plain.candidates[0].master_bpm);
    }

    #[test]
    fn hardgroove_prefers_a_swung_candidate_on_a_tie_and_respects_exclusions() {
        let segs = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let mut m = ["A", "STRAIGHT", "SWUNG"].map(|name| with_groove(synth(name, 64, segs, cues), &[1, 5, 9, 13]));
        m[2].groove.as_mut().unwrap().swing_ms = Some(0.06 * 30000.0 / m[2].bpm.unwrap());
        let mut b = counterexample().1;
        b.end = None;
        b.duration_s = 230.0;
        b.tolerance_s = 30.0;
        b.beam_width = 8;
        b.hardgroove = true;
        b.energy_corridor = journey_preset("hardgroove");
        b.novelty_target = journey_novelty("hardgroove");
        let pick = |b: &Brief| plan(&m, b).unwrap().candidates[0].steps[1].asset_id.clone();
        assert_eq!(pick(&b), "SWUNG");
        b.exclude = vec!["SWUNG".into()];
        assert_eq!(pick(&b), "STRAIGHT");
    }

    #[test]
    fn novelty_pacing_steers_material_choice() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m = vec![with_groove(synth("A", 64, segs, cues), &[2, 6, 10, 14]), with_groove(synth("SAME", 64, segs, cues), &[2, 6, 10, 14]),
                     with_groove(synth("DIFF", 64, segs, cues), &[1, 3, 5, 7, 9, 11, 13, 15])];
        let mut brief = counterexample().1;
        brief.end = None; brief.duration_s = 230.0; brief.tolerance_s = 30.0; brief.beam_width = 8; brief.alternatives = 1;
        let pick = |b: &Brief| { let r = plan(&m, b).unwrap(); (r.candidates[0].steps[1].asset_id.clone(), r.candidates[0].development.clone()) };
        brief.novelty_target = Some(0.0);
        let (calm, dev) = pick(&brief);
        assert_eq!(calm, "SAME", "a hypnotic target keeps the material");
        assert_eq!(dev.novelty.len(), 2);
        brief.novelty_target = Some(0.5);
        assert_eq!(pick(&brief).0, "DIFF", "a higher target changes the material");
    }

    #[test]
    fn tight_duration_needs_long_plays() {
        // six 64-bar tracks (128 s): short plays (exit 32) give ~450 s, long plays (exit 48) ~600 s
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.95), (48, "exit", 0.6)];
        let m: Vec<TrackModel> = (0..6).map(|i| synth(&format!("T{i}"), 64, segs, cues)).collect();
        let mut brief = counterexample().1;
        brief.start = Some("T0".into()); brief.end = None; brief.beam_width = 24; brief.alternatives = 1;
        brief.duration_s = 590.0; brief.tolerance_s = 15.0;
        let r = plan(&m, &brief).unwrap();
        eprintln!("tight: {} {:?}", r.status, r.candidates.first().map(|c| (c.duration_s, c.steps.iter().map(|s| s.junction.map(|j| j.exit_bar)).collect::<Vec<_>>())));
        assert_eq!(r.status, "estimated", "long-play routes must survive the beam");
    }

    #[test]
    fn favourite_breaks_a_tie_only() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m = vec![synth("A", 64, segs, cues), synth("B1", 64, segs, cues), synth("B2", 64, segs, cues)];
        let mut brief = counterexample().1;
        brief.end = None; brief.duration_s = 230.0; brief.tolerance_s = 30.0; brief.beam_width = 8; brief.alternatives = 1;
        let first = |b: &Brief| plan(&m, b).unwrap().candidates[0].steps[1].asset_id.clone();
        let plain = first(&brief);
        let other = if plain == "B1" { "B2" } else { "B1" };
        brief.favourites = vec![other.to_string()];
        assert_eq!(first(&brief), other, "an exact tie goes to the favourite");
        brief.favourites = vec![plain.clone()];
        assert_eq!(first(&brief), plain);
    }

    #[test]
    fn greedy_dead_end_beam_recovers() {
        let (m, mut brief) = counterexample();
        let greedy = plan(&m, &brief).unwrap();
        assert!(greedy.candidates.is_empty(), "greedy should dead-end: {:?}", greedy.candidates.iter().map(|c| c.duration_s).collect::<Vec<_>>());
        brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        assert_eq!(r.status, "estimated");
        let c = &r.candidates[0];
        let ids: Vec<&str> = c.steps.iter().map(|s| s.asset_id.as_str()).collect();
        assert_eq!(ids, ["A", "B", "Z"]);
        assert_eq!(c.steps[1].entry_bar, 64, "must keep the later passage of B");
        assert!((c.duration_s - 300.0).abs() <= 10.0, "duration {}", c.duration_s);
        assert!(c.issues.is_empty(), "{:?}", c.issues);
        // determinism: same inputs and seed give the identical schedule
        let r2 = plan(&m, &brief).unwrap();
        assert_eq!(r2.candidates[0].schedule, c.schedule);
    }

    #[test]
    fn validator_rejects_overlap_and_rate() {
        let (m, mut brief) = counterexample();
        brief.beam_width = 8;
        let c = plan(&m, &brief).unwrap().candidates.remove(0);
        let frames: HashMap<String, f64> = m.iter().map(|t| (t.id.clone(), t.frames)).collect();
        let mut s = c.schedule.clone();
        s.segments[2].deck = s.segments[1].deck; // same-deck overlap during transition
        assert!(schedule::validate(&s, &frames, 0.06, 2).iter().any(|i| i.code == "deck_overlap"));
        let mut s = c.schedule.clone();
        s.segments[1].rate = 1.2;
        let codes: Vec<&str> = schedule::validate(&s, &frames, 0.06, 2).iter().map(|i| i.code).collect();
        assert!(codes.contains(&"rate_limit") && codes.contains(&"clock"), "{codes:?}");
        let mut s = c.schedule.clone();
        s.segments[0].source_end = m[0].frames * 2.0;
        assert!(schedule::validate(&s, &frames, 0.06, 2).iter().any(|i| i.code == "source_range"));
    }

    #[test]
    fn auto_trim_targets_loudness_under_peak_ceiling() {
        let mut t = synth("x", 16, &[(0, 16, "core")], &[]);
        t.lufs = Some(-20.0); t.true_peak_dbtp = Some(-10.0);
        assert_eq!(auto_trim_db(&t), 5.0);            // loudness-bound
        t.lufs = Some(-20.0); t.true_peak_dbtp = Some(-4.0);
        assert_eq!(auto_trim_db(&t), 2.5);            // true-peak ceiling -1.5 dBTP wins
        t.lufs = Some(-6.0); t.true_peak_dbtp = Some(0.5);
        assert_eq!(auto_trim_db(&t), -9.0);
        t.lufs = None;
        assert_eq!(auto_trim_db(&t), 0.0);            // unknown loudness: no correction
    }

    #[test]
    fn infeasible_tempo_reported() {
        let (mut m, mut brief) = counterexample();
        m[1].bpm = Some(140.0);
        brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        assert!(r.candidates.is_empty());
    }
}
