//! Computational musical models used by transition estimates and the Set Maker (research-informed
//! heuristics: psychoacoustic masking, frequency compatibility, groove, tension/release, anticipation,
//! recurrence, familiarity, novelty, long-form development). They describe audio features and
//! arrangement structure; they are **not** medical, neural or physiological predictions and claim no
//! perceptual accuracy until validated. Every input is analysis v2 data; when it is missing the model
//! returns None (unknown — never imputed).
use crate::features::TrackModel;
use crate::transitions::{Junction, Recipe};
use serde::Serialize;

pub const BANDS: usize = 24;
/// Bark bands below ~200 Hz (kick/bass region) and below ~630 Hz (bass + low mids).
const LOW: usize = 2;
const LOWMID: usize = 6;

// ------------------------------------------------------------------ psychoacoustics

/// Simultaneous-masking threshold from a masker's critical-band levels (dB): spreading function with
/// +10 dB/Bark decay toward higher bands and 25 dB/Bark toward lower bands, offset 10 dB
/// (between tonal and noise-like maskers). Classic textbook approximation (Schroeder/Zwicker family).
pub fn masking_threshold(m: &[f64; BANDS]) -> [f64; BANDS] {
    const OFFSET: f64 = 10.0;
    let mut t = [f64::NEG_INFINITY; BANDS];
    for (z, tz) in t.iter_mut().enumerate() {
        for (k, &lk) in m.iter().enumerate() {
            let dz = z as f64 - k as f64;
            let spread = if dz >= 0.0 { 10.0 * dz } else { 25.0 * -dz };
            *tz = tz.max(lk - OFFSET - spread);
        }
    }
    t
}

fn audible_weights(x: &[f64; BANDS]) -> [f64; BANDS] {
    let peak = x.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let mut w = [0.0; BANDS];
    for z in 0..BANDS { if x[z] > peak - 60.0 { w[z] = 10f64.powf((x[z] - peak) / 10.0); } }
    w
}

/// Energy-weighted fraction (0..1) of `target` that lies under `masker`'s masking threshold.
pub fn masked_fraction(target: &[f64; BANDS], masker: &[f64; BANDS]) -> f64 {
    let thr = masking_threshold(masker);
    let w = audible_weights(target);
    let tot: f64 = w.iter().sum();
    if tot <= 0.0 { return 0.0; }
    (0..BANDS).filter(|&z| target[z] < thr[z]).map(|z| w[z]).sum::<f64>() / tot
}

/// Frequency collision (0..1): energy share where both signals are strong and within 6 dB of each other
/// in the same critical band. Bands below 200 Hz count double (shared low end is the costliest clash).
pub fn collision(a: &[f64; BANDS], b: &[f64; BANDS]) -> f64 {
    let (pa, pb) = (a.iter().cloned().fold(f64::NEG_INFINITY, f64::max), b.iter().cloned().fold(f64::NEG_INFINITY, f64::max));
    let (mut hit, mut tot) = (0.0, 0.0);
    for z in 0..BANDS {
        let wgt = if z < LOW { 2.0 } else { 1.0 };
        let e = wgt * (10f64.powf((a[z] - pa) / 10.0) + 10f64.powf((b[z] - pb) / 10.0));
        tot += e;
        if a[z] > pa - 20.0 && b[z] > pb - 20.0 && (a[z] - b[z]).abs() < 6.0 { hit += e; }
    }
    if tot > 0.0 { hit / tot } else { 0.0 }
}

/// Zwicker-style loudness proxy: sum of specific loudness (power^0.23) over critical bands.
/// Relative units for comparing bars/tracks; not calibrated sones.
pub fn loudness_proxy(l: &[f64; BANDS]) -> f64 {
    l.iter().map(|&x| 10f64.powf(x / 10.0).powf(0.23)).sum()
}

fn mean_bark(t: &TrackModel, from: i64, to: i64) -> Option<[f64; BANDS]> {
    let rows = &t.bars.bark_db;
    let (a, b) = (from.max(0) as usize, (to.max(0) as usize).min(rows.len()));
    if a >= b { return None; }
    let mut acc = [0.0; BANDS];
    for r in &rows[a..b] { for z in 0..BANDS { acc[z] += 10f64.powf(r[z] as f64 / 10.0); } }
    let n = (b - a) as f64;
    Some(acc.map(|p| 10.0 * (p / n + 1e-12).log10()))
}

fn with_gain(x: &[f64; BANDS], all_db: f64, low_db: f64, lowmid_db: f64) -> [f64; BANDS] {
    let mut y = *x;
    for (z, v) in y.iter_mut().enumerate() {
        *v += all_db + if z < LOW { low_db } else if z < LOWMID { lowmid_db } else { 0.0 };
    }
    y
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct MaskingReport {
    /// mean fraction of each track's audible energy masked by the other during the overlap (0..1)
    pub mutual_masking: f64,
    /// band collision during the overlap (0..1, low bands weighted double)
    pub collision: f64,
    /// share of the outgoing track's loudness (Zwicker-style proxy) still present in the second half of
    /// the overlap after the recipe's gains and EQ (0..1): how much room the incoming gets
    pub outgoing_presence: f64,
    pub risk: f64,
}

/// Masking and frequency collision for a transition, using each recipe's EQ phases (first half /
/// second half of the overlap) applied to the analysed critical-band spectra.
pub fn overlap_masking(a: &TrackModel, b: &TrackModel, j: &Junction) -> Option<MaskingReport> {
    let n = j.overlap_bars as i64;
    let h = (n / 2).max(1);
    let a1 = mean_bark(a, j.exit_bar, j.exit_bar + h)?;
    let a2 = mean_bark(a, j.exit_bar + h, j.exit_bar + n).unwrap_or(a1);
    let b1 = mean_bark(b, j.entry_bar, j.entry_bar + h)?;
    let b2 = mean_bark(b, j.entry_bar + h, j.entry_bar + n).unwrap_or(b1);
    const KILL: f64 = -80.0;
    // (outgoing all, low, lowmid), (incoming all, low, lowmid) per phase
    let phases: [((f64, f64, f64), (f64, f64, f64)); 2] = match j.recipe {
        Recipe::Blend => [((0.0, 0.0, 0.0), (-3.0, KILL, 0.0)), ((-3.0, -6.0, 0.0), (-3.0, -6.0, 0.0))],
        Recipe::BassSwap => [((0.0, 0.0, 0.0), (-3.0, KILL, 0.0)), ((-3.0, KILL, 0.0), (-3.0, 0.0, 0.0))],
        Recipe::PercussionFirst => [((0.0, 0.0, 0.0), (-3.0, KILL, -12.0)), ((-3.0, KILL, 0.0), (0.0, 0.0, -6.0))],
        Recipe::FilterOut => [((0.0, 0.0, 0.0), (-3.0, KILL, 0.0)), ((-3.0, KILL, KILL), (-3.0, 0.0, 0.0))],
        Recipe::Breakdown => [((-3.0, KILL, 0.0), (0.0, KILL, 0.0)), ((-9.0, KILL, 0.0), (0.0, 0.0, 0.0))],
    };
    let (mut mm, mut col, mut presence) = (0.0, 0.0, 1.0);
    for (k, (ga, gb)) in phases.iter().enumerate() {
        let (sa, sb) = if k == 0 { (&a1, &b1) } else { (&a2, &b2) };
        let xa = with_gain(sa, ga.0, ga.1, ga.2);
        let xb = with_gain(sb, gb.0, gb.1, gb.2);
        mm += 0.5 * (masked_fraction(&xa, &xb) + masked_fraction(&xb, &xa));
        col += collision(&xa, &xb);
        if k == 1 { presence = (loudness_proxy(&xa) / loudness_proxy(sa).max(1e-12)).clamp(0.0, 1.0); }
    }
    let (mutual_masking, collision) = (mm / 2.0, col / 2.0);
    let risk = (1.2 * collision + 0.6 * mutual_masking).min(1.0);
    Some(MaskingReport { mutual_masking, collision, outgoing_presence: presence, risk })
}

// ------------------------------------------------------------------ groove

fn mean_accents(rows: &[[f32; 16]], from: i64, to: i64) -> Option<[f64; 16]> {
    let (a, b) = (from.max(0) as usize, (to.max(0) as usize).min(rows.len()));
    if a >= b { return None; }
    let mut acc = [0.0; 16];
    for r in &rows[a..b] { for s in 0..16 { acc[s] += r[s] as f64; } }
    Some(acc.map(|x| x / (b - a) as f64))
}

fn cosine(x: &[f64], y: &[f64]) -> f64 {
    let (mut d, mut a, mut b) = (0.0, 0.0, 0.0);
    for i in 0..x.len().min(y.len()) { d += x[i] * y[i]; a += x[i] * x[i]; b += y[i] * y[i]; }
    if a > 1e-12 && b > 1e-12 { d / (a * b).sqrt() } else { 0.0 }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct GrooveReport {
    /// agreement of the low-band (kick) pulse patterns (cosine, 0..1)
    pub pulse_agreement: f64,
    /// share of high-band activity landing on the same steps (0..1; lower = interlocking)
    pub high_collision: f64,
    /// combined onsets per beat during the overlap
    pub combined_density: f64,
    pub risk: f64,
}

/// Groove compatibility over the overlap: do the pulses agree, do the upper percussion layers
/// interlock or pile up, and does combined density overload the 16th grid.
pub fn groove_fit(a: &TrackModel, b: &TrackModel, j: &Junction) -> Option<GrooveReport> {
    let n = j.overlap_bars as i64;
    let la = mean_accents(&a.bars.accent_low, j.exit_bar, j.exit_bar + n)?;
    let lb = mean_accents(&b.bars.accent_low, j.entry_bar, j.entry_bar + n)?;
    let ha = mean_accents(&a.bars.accent_high, j.exit_bar, j.exit_bar + n)?;
    let hb = mean_accents(&b.bars.accent_high, j.entry_bar, j.entry_bar + n)?;
    let pulse_agreement = cosine(&la, &lb).clamp(0.0, 1.0);
    let both_strong = la.iter().cloned().fold(0.0, f64::max) > 0.3 && lb.iter().cloned().fold(0.0, f64::max) > 0.3;
    let (mut mn, mut mx) = (0.0, 0.0);
    for s in 0..16 { mn += ha[s].min(hb[s]); mx += ha[s].max(hb[s]); }
    let high_collision = if mx > 1e-9 { mn / mx } else { 0.0 };
    let dens = |t: &TrackModel, f: i64| TrackModel::bar_mean(&t.bars.onsets_per_beat, f, f + n).unwrap_or(0.0);
    let combined_density = dens(a, j.exit_bar) + dens(b, j.entry_bar);
    let pulse_risk = if both_strong { 1.0 - pulse_agreement } else { 0.0 };
    let overload = ((combined_density - 3.0) / 2.0).clamp(0.0, 1.0);
    let risk = (0.5 * pulse_risk + 0.3 * high_collision + 0.2 * overload).clamp(0.0, 1.0);
    Some(GrooveReport { pulse_agreement, high_collision, combined_density, risk })
}

// ------------------------------------------------------------------ tension, release, anticipation

/// Track-relative tension proxy per bar (0..1): brightness (spectral centroid), event density,
/// high-vs-low balance and local novelty, raised during kick-less build-ups. A descriptive arrangement
/// model, not a measure of listener arousal.
pub fn tension_curve(t: &TrackModel) -> Option<Vec<f64>> {
    let n = t.bars.start_frame.len();
    if n == 0 || t.bars.onsets_per_beat.len() != n { return None; }
    let z = |v: &[f64]| -> Vec<f64> {
        let f: Vec<f64> = v.iter().cloned().filter(|x| x.is_finite()).collect();
        let m = f.iter().sum::<f64>() / f.len().max(1) as f64;
        let s = (f.iter().map(|x| (x - m).powi(2)).sum::<f64>() / f.len().max(1) as f64).sqrt().max(1e-9);
        v.iter().map(|x| if x.is_finite() { (x - m) / s } else { 0.0 }).collect()
    };
    let cen: Vec<f64> = t.bars.centroid_hz.iter().map(|c| (c.max(20.0)).ln()).collect();
    let tilt: Vec<f64> = (0..n).map(|i| t.bars.high_db.get(i).copied().unwrap_or(0.0) - t.bars.low_db.get(i).copied().unwrap_or(0.0)).collect();
    let (zc, zd, zt) = (z(&cen), z(&t.bars.onsets_per_beat), z(&tilt));
    let zn = if t.bars.novelty.len() == n { z(&t.bars.novelty) } else { vec![0.0; n] };
    let raw: Vec<f64> = (0..n).map(|i| {
        let build = if !t.bars.kick_on.get(i).copied().unwrap_or(true) && i >= 2 && zd[i] + zc[i] > zd[i - 2] + zc[i - 2] { 0.8 } else { 0.0 };
        0.35 * zc[i] + 0.3 * zd[i] + 0.2 * zt[i] + 0.15 * zn[i] + build
    }).collect();
    let (lo, hi) = raw.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), &x| (a.min(x), b.max(x)));
    Some(raw.iter().map(|x| if hi - lo > 1e-9 { (x - lo) / (hi - lo) } else { 0.5 }).collect())
}

/// Bars where a release happens: the kick returns after ≥ 4 kick-less bars (a "drop").
pub fn release_bars(t: &TrackModel) -> Vec<i64> {
    let k = &t.bars.kick_on;
    let mut out = Vec::new();
    for i in 4..k.len() { if k[i] && k[i - 4..i].iter().all(|x| !x) { out.push(i as i64); } }
    out
}

fn phrase_fit(t: &TrackModel, bar: i64) -> f64 {
    let start = t.segment_at(bar).map(|s| s.start_bar).unwrap_or(0);
    let d = (bar - start).rem_euclid(16);
    if d % 8 == 0 { 1.0 } else if d % 4 == 0 { 0.5 } else { 0.0 }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct AnticipationReport {
    /// exit, swap and entry points on 8/16-bar phrase boundaries (0..1)
    pub phrase_fit: f64,
    /// the handover point coincides with a build in the outgoing and a kick/pulse in the incoming
    pub build_release: bool,
    pub risk: f64,
}

/// Expectation model for a handover: changes are expected on phrase boundaries, and a rising
/// outgoing tension resolved by the incoming pulse reads as a release rather than an interruption.
pub fn anticipation(a: &TrackModel, b: &TrackModel, j: &Junction) -> Option<AnticipationReport> {
    if a.segments.is_empty() || b.segments.is_empty() { return None; }
    let swap = j.overlap_bars as i64 / 2;
    let pf = (phrase_fit(a, j.exit_bar) + phrase_fit(a, j.exit_bar + swap) + phrase_fit(b, j.entry_bar)) / 3.0;
    let t = &a.tension;
    let i = (j.exit_bar + swap) as usize;
    let rising = i >= 8 && i < t.len() && t[i - 1] - t[i - 8] > 0.15;
    let pulse_in = b.bars.kick_on.get((j.entry_bar + swap) as usize).copied().unwrap_or(false);
    let build_release = rising && pulse_in;
    // phrase placement is a soft expectation, not a failure: capped at 0.5 so it never dominates timing/clash risks
    let risk = (0.5 * (1.0 - pf) * if build_release { 0.6 } else { 1.0 }).clamp(0.0, 0.5);
    Some(AnticipationReport { phrase_fit: pf, build_release, risk })
}

// ------------------------------------------------------------------ recurrence, familiarity, novelty

/// Track signature for set-level similarity: relative groove patterns, normalised critical-band
/// profile of the kick bars, brightness and syncopation.
pub fn signature(t: &TrackModel) -> Option<Vec<f64>> {
    let g = t.groove.as_ref()?;
    let rows: Vec<usize> = (0..t.bars.bark_db.len()).filter(|&i| t.bars.kick_on.get(i).copied().unwrap_or(true)).collect();
    if rows.is_empty() { return None; }
    let mut prof = [0.0; BANDS];
    for &i in &rows { for z in 0..BANDS { prof[z] += t.bars.bark_db[i][z] as f64; } }
    let m = prof.iter().sum::<f64>() / (BANDS * rows.len()) as f64;
    let mut v: Vec<f64> = Vec::with_capacity(60);
    v.extend(g.low_pattern.iter().map(|x| if x.is_finite() { *x } else { 0.0 }));
    v.extend(g.high_pattern.iter().map(|x| if x.is_finite() { *x } else { 0.0 }));
    v.extend(prof.iter().map(|p| (p / rows.len() as f64 - m) / 12.0));
    v.push(t.centroid_hz.map(|c| (c.max(20.0) / 1500.0).ln()).unwrap_or(0.0));
    v.push(g.syncopation * 4.0);
    Some(v)
}

/// Similarity of two tracks in [0,1] (shifted cosine of signatures).
pub fn similarity(a: &[f64], b: &[f64]) -> f64 { (0.5 * (cosine(a, b) + 1.0)).clamp(0.0, 1.0) }

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct Development {
    /// per placement: 1 − max similarity to the previous three placements (0 for the first)
    pub novelty: Vec<Option<f64>>,
    /// per placement: max similarity to placements more than three back (long-range recurrence)
    pub familiarity: Vec<Option<f64>>,
    /// per placement: mean track-relative tension over the bars it plays
    pub tension: Vec<Option<f64>>,
    /// per placement: recurrence of the upper-accent pattern 1, 2 and 4 bars apart over the bars it plays (None = unknown)
    pub repeat_1: Vec<Option<f64>>,
    pub repeat_2: Vec<Option<f64>>,
    pub repeat_4: Vec<Option<f64>>,
    pub notes: Vec<String>,
}

/// Minimum number of valid bar pairs, and share of the possible pairs, before a repeat value is reported.
/// Initial engineering guards, not calibrated.
pub const REPEAT_MIN_PAIRS: usize = 4;
pub const REPEAT_MIN_SHARE: f64 = 0.75;

pub fn row_cosine(a: &[f32; 16], b: &[f32; 16]) -> Option<f64> {
    let (mut dot, mut na, mut nb) = (0f64, 0f64, 0f64);
    for i in 0..16 {
        let (x, y) = (a[i] as f64, b[i] as f64);
        if !x.is_finite() || !y.is_finite() { return None; }
        dot += x * y; na += x * x; nb += y * y;
    }
    (na > 1e-12 && nb > 1e-12).then(|| (dot / (na.sqrt() * nb.sqrt())).clamp(0.0, 1.0))
}

/// Order-sensitive recurrence of the upper (high-band) 16-step accent rows: the mean cosine of rows `lag` bars apart
/// within bars [from, to). Zero or invalid rows are skipped; needs REPEAT_MIN_PAIRS valid pairs and REPEAT_MIN_SHARE of
/// the possible pairs, else None. Unlike the averaged groove pattern this distinguishes X Y X Y from X X Y Y.
/// Different from the analyser's whole-track recurrence (which also uses lows and Bark spectra).
pub fn upper_repeat(rows: &[[f32; 16]], from: usize, to: usize, lag: usize) -> Option<f64> {
    let to = to.min(rows.len());
    if lag == 0 || to <= from + lag { return None; }
    let possible = to - from - lag;
    let vals: Vec<f64> = (from..to - lag).filter_map(|i| row_cosine(&rows[i], &rows[i + lag])).collect();
    (vals.len() >= REPEAT_MIN_PAIRS && vals.len() as f64 >= REPEAT_MIN_SHARE * possible as f64).then(|| vals.iter().sum::<f64>() / vals.len() as f64)
}

/// Per-step evidence for one aligned bar pair: sum(min)/sum(max) of the two accent rows (None when both are silent)
/// and the steps whose accent differs by more than `step_tol`.
pub fn bar_overlap(a: &[f32; 16], b: &[f32; 16], step_tol: f32) -> (Option<f64>, Vec<usize>) {
    let (mut mn, mut mx) = (0f64, 0f64);
    for i in 0..16 { mn += a[i].min(b[i]) as f64; mx += a[i].max(b[i]) as f64; }
    ((mx > 1e-12).then(|| mn / mx), (0..16).filter(|&i| (a[i] - b[i]).abs() > step_tol).collect())
}

/// Median and worst supported bar overlap across aligned bars, plus the steps that changed in the worst bar.
pub fn upper_overlap_summary(a: &[[f32; 16]], b: &[[f32; 16]]) -> Option<(f64, f64, Vec<usize>)> {
    let per: Vec<(f64, Vec<usize>)> = a.iter().zip(b).filter_map(|(x, y)| { let (o, ch) = bar_overlap(x, y, 0.25); o.map(|v| (v, ch)) }).collect();
    if per.is_empty() { return None; }
    let mut v: Vec<f64> = per.iter().map(|p| p.0).collect();
    v.sort_by(|x, y| x.partial_cmp(y).unwrap());
    let median = if v.len() % 2 == 1 { v[v.len() / 2] } else { 0.5 * (v[v.len() / 2 - 1] + v[v.len() / 2]) };
    let worst = per.iter().min_by(|x, y| x.0.partial_cmp(&y.0).unwrap()).unwrap();
    Some((median, worst.0, worst.1.clone()))
}

/// Long-form development of a sequence: novelty against the recent past, familiarity (recurrence of
/// earlier material), tension arc, monotony runs and abrupt jumps.
pub fn development(tracks: &[&TrackModel], played_bars: &[(i64, i64)]) -> Development {
    let sigs: Vec<Option<Vec<f64>>> = tracks.iter().map(|t| signature(t)).collect();
    let mut d = Development::default();
    for i in 0..tracks.len() {
        let sim_to = |r: std::ops::Range<usize>| -> Option<f64> {
            let si = sigs[i].as_ref()?;
            r.filter_map(|k| sigs[k].as_ref().map(|s| similarity(si, s))).fold(None, |m: Option<f64>, x| Some(m.map_or(x, |y| y.max(x))))
        };
        d.novelty.push(if i == 0 { Some(0.0) } else { sim_to(i.saturating_sub(3)..i).map(|s| 1.0 - s) });
        d.familiarity.push(if i > 3 { sim_to(0..i - 3) } else { None });
        let (pa, pb) = played_bars.get(i).copied().unwrap_or((0, tracks[i].bars.accent_high.len() as i64));
        let (pa, pb) = (pa.max(0) as usize, pb.max(0) as usize);
        d.repeat_1.push(upper_repeat(&tracks[i].bars.accent_high, pa, pb, 1));
        d.repeat_2.push(upper_repeat(&tracks[i].bars.accent_high, pa, pb, 2));
        d.repeat_4.push(upper_repeat(&tracks[i].bars.accent_high, pa, pb, 4));
        d.tension.push(Some(tracks[i].tension.clone()).filter(|c| !c.is_empty()).and_then(|c| {
            let (a, b) = played_bars.get(i).copied().unwrap_or((0, c.len() as i64));
            let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(c.len()));
            (a < b).then(|| c[a..b].iter().sum::<f64>() / (b - a) as f64)
        }));
    }
    let nov: Vec<f64> = d.novelty.iter().skip(1).flatten().cloned().collect();
    let mut run = 0;
    for (i, nv) in d.novelty.iter().enumerate().skip(1) {
        match nv {
            Some(x) if *x < 0.05 => { run += 1; if run == 3 { d.notes.push(format!("three near-identical tracks in a row ending at #{}", i + 1)); } }
            Some(x) if *x > 0.6 => { run = 0; d.notes.push(format!("abrupt change of material at #{}", i + 1)); }
            _ => run = 0,
        }
    }
    if !nov.is_empty() {
        let m = nov.iter().sum::<f64>() / nov.len() as f64;
        d.notes.push(format!("mean novelty {:.2} (0 = same material, 1 = unrelated)", m));
    }
    d
}

#[cfg(test)]
mod tests {
    use super::*;

    fn flat(level: f64) -> [f64; BANDS] { [level; BANDS] }

    fn row(steps: &[usize]) -> [f32; 16] { let mut r = [0f32; 16]; for &s in steps { r[s] = 1.0; } r }

    #[test]
    fn upper_repeat_distinguishes_order_that_the_average_hides() {
        let (x, y) = (row(&[2, 6, 11, 14]), row(&[3, 7, 10, 15]));
        let xyxy: Vec<[f32; 16]> = (0..8).map(|i| if i % 2 == 0 { x } else { y }).collect();
        let xxyy: Vec<[f32; 16]> = (0..8).map(|i| if (i / 2) % 2 == 0 { x } else { y }).collect();
        // same bars used the same number of times: the averaged pattern is identical
        let avg = |r: &[[f32; 16]]| (0..16).map(|s| r.iter().map(|b| b[s]).sum::<f32>()).collect::<Vec<_>>();
        assert_eq!(avg(&xyxy), avg(&xxyy));
        // golden values from this fixture
        assert_eq!(upper_repeat(&xyxy, 0, 8, 2), Some(1.0));
        assert_eq!(upper_repeat(&xyxy, 0, 8, 1), Some(0.0));
        assert!((upper_repeat(&xxyy, 0, 8, 2).unwrap() - 0.0).abs() < 1e-9, "X X Y Y: bars two apart always differ");
        assert!((upper_repeat(&xxyy, 0, 8, 1).unwrap() - 4.0 / 7.0).abs() < 1e-9);
        assert!(upper_repeat(&xxyy, 0, 8, 4) == Some(1.0) && upper_repeat(&xyxy, 0, 8, 4) == Some(1.0));
    }

    #[test]
    fn upper_repeat_guards() {
        let x = row(&[2, 6]);
        let few = vec![x; 5];
        assert_eq!(upper_repeat(&few, 0, 5, 2), None, "only three pairs");
        let silent = vec![[0f32; 16]; 10];
        assert_eq!(upper_repeat(&silent, 0, 10, 1), None, "silent rows are skipped, not read as repetition");
        let mut half = vec![x; 10];
        for i in 0..5 { half[i] = [0f32; 16]; }
        assert_eq!(upper_repeat(&half, 0, 10, 1), None, "fewer than 75% of the possible pairs");
        assert_eq!(upper_repeat(&vec![x; 10], 0, 10, 0), None);
        let mut bad = vec![x; 10]; bad[3][0] = f32::NAN;
        assert!(upper_repeat(&bad, 0, 10, 1).is_some(), "an invalid row is skipped, the rest still counts");
    }

    #[test]
    fn bar_overlap_names_the_changed_steps() {
        let (a, b) = (row(&[0, 4, 8, 12]), row(&[0, 5, 9, 13]));
        let (o, ch) = bar_overlap(&a, &b, 0.25);
        assert!((o.unwrap() - 1.0 / 7.0).abs() < 1e-9);
        assert_eq!(ch, vec![4, 5, 8, 9, 12, 13]);
        assert_eq!(bar_overlap(&[0f32; 16], &[0f32; 16], 0.25).0, None, "both silent is unknown");
        let (med, worst, steps) = upper_overlap_summary(&[a, a, b], &[a, b, b]).unwrap();
        assert!((med - 1.0).abs() < 1e-9 && (worst - 1.0 / 7.0).abs() < 1e-9 && steps.len() == 6);
    }

    #[test]
    fn masking_threshold_spreads_more_upward() {
        let mut m = flat(-100.0);
        m[10] = 60.0;
        let t = masking_threshold(&m);
        assert!((t[10] - 50.0).abs() < 1e-9);
        assert!(t[11] > t[9], "upward spread is shallower than downward");
        assert!(t[12] - t[11] < 0.0 && t[8] < t[9]);
    }

    #[test]
    fn identical_spectra_collide_disjoint_do_not() {
        let mut lowish = flat(-40.0);
        for z in 0..6 { lowish[z] = 60.0; }
        let mut highish = flat(-40.0);
        for z in 16..24 { highish[z] = 50.0; }
        assert!(collision(&lowish, &lowish) > 0.9);
        assert!(collision(&lowish, &highish) < 0.05);
        assert!(masked_fraction(&lowish, &lowish) < 0.05, "an equal signal does not fully mask its twin");
        let mut quiet = lowish; for v in quiet.iter_mut() { *v -= 30.0; }
        assert!(masked_fraction(&quiet, &lowish) > 0.9, "a 30 dB quieter copy is masked");
        assert!(loudness_proxy(&lowish) > loudness_proxy(&quiet));
    }

    #[test]
    fn development_tracks_novelty_and_recurrence() {
        use crate::planner::tests::{synth, with_groove};
        let segs: &[(i64, i64, &str)] = &[(0, 32, "core")];
        let a = with_groove(synth("A", 32, segs, &[]), &[2, 6, 10, 14]);
        let b = with_groove(synth("B", 32, segs, &[]), &[2, 6, 10, 14]);
        let c = with_groove(synth("C", 32, segs, &[]), &[1, 3, 5, 7, 9, 11, 13, 15]);
        let d = development(&[&a, &b, &c, &c, &c, &a], &[(0, 32); 6]);
        assert!(d.novelty[1].unwrap() < 0.01, "same material");
        assert!(d.novelty[2].unwrap() > 0.15, "different hats -> novelty {:?}", d.novelty[2]);
        assert!(d.familiarity[5].unwrap() > 0.99, "the opening material returns at the end");
        assert!(d.notes.iter().any(|n| n.contains("mean novelty")));
    }
}
