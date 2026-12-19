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
        // Staggered (16-bar shape, averaged per half in dB): highs are exchanged by bar 6, mids by bar 16, lows in the last
        // 3 bars. 1st half: outgoing highs mostly gone (−6), mids −2, lows full; incoming highs −4, mids −8, lows killed.
        // 2nd half: outgoing highs gone, mids ≈ −9, lows ≈ −2 (fading out in the last 3 of 8 bars); incoming highs full,
        // mids ≈ −1.5, lows killed for 5 of 8 bars then fading in (≈ −4). The 32-bar shape holds its lows back longer.
        Recipe::Staggered => [((-6.0, 6.0, 4.0), (-4.0, KILL, -4.0)), ((-20.0, 18.0, 11.0), (0.0, -4.0, -1.5))],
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

// ------------------------------------------------------------------ tonal consonance on the overlap

/// Dissonance of a pitch-class pair by interval class 0..6 (unison … tritone): the conventional consonance
/// ordering (unison, fifth/fourth, thirds and sixths, seconds/sevenths, tritone, minor second). Engineering
/// weights for a ranking, not fitted to listening data.
const IC_DISSONANCE: [f64; 7] = [0.0, 1.0, 0.55, 0.25, 0.20, 0.10, 0.75];
/// An overlap side must have tonal peaks in at least this share of its frames, or key is not judged (abstain).
pub const TONAL_MIN_SHARE: f64 = 0.30;
/// The 12 transpositions of a pair must differ in excess dissonance by at least this, or the profiles are too
/// flat to tell keys apart (abstain).
pub const TONAL_MIN_RANGE: f64 = 0.02;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TonalReport {
    /// expected dissonance of outgoing×incoming pitch-class pairs beyond the two tracks' own (0 = as consonant as either alone)
    pub excess_dissonance: f64,
    /// where this alignment sits among the 12 transpositions of the same two profiles: 0 = the most consonant, 1 = the least
    pub position: f64,
    /// share of frames with tonal peaks over the overlapping bars, outgoing and incoming
    pub tonal_share: (f64, f64),
    /// the transposition of the incoming track (semitones, −5..=6) that would be the most consonant
    pub best_shift: i32,
    pub risk: f64,
}

/// Outcome of judging key on the overlapping bars.
#[derive(Debug, Clone, PartialEq)]
pub enum Tonal {
    Assessed(TonalReport),
    /// analysed, but too weakly tonal to judge: abstain (never imputed)
    Weak(String),
    /// no per-bar chroma (analysed before analyser 0.3): the caller may fall back to the whole-track label
    Unavailable,
}

/// Tonal-peak pitch-class profile of bars [from, to): bars weighted by their tonal share, normalised to sum 1,
/// and the mean tonal share over the range. None without per-bar chroma or when the range lies outside the track.
fn pc_profile(t: &TrackModel, from: i64, to: i64) -> Option<([f64; 12], f64)> {
    let (a, b) = (from.max(0) as usize, (to.max(0) as usize).min(t.bars.chroma.len()).min(t.bars.tonal_share.len()));
    if a >= b || t.bars.chroma.is_empty() { return None; }
    let mut p = [0.0; 12];
    let (mut w_sum, mut share) = (0.0, 0.0);
    for k in a..b {
        let w = t.bars.tonal_share[k].clamp(0.0, 1.0);
        share += w;
        for i in 0..12 { p[i] += w * t.bars.chroma[k][i] as f64; }
        w_sum += w;
    }
    let total: f64 = p.iter().sum();
    let cover = share / (b - a) as f64;
    if total < 1e-9 || w_sum < 1e-9 { return Some(([1.0 / 12.0; 12], cover)); }
    Some((p.map(|x| x / total), cover))
}

/// Pitch-class profile after transposing up by `semitones` (fractional: energy is split between the two nearest classes).
fn transpose(p: &[f64; 12], semitones: f64) -> [f64; 12] {
    let f = semitones.floor();
    let frac = semitones - f;
    let base = f as i64;
    let mut q = [0.0; 12];
    for i in 0..12 {
        q[(i as i64 + base).rem_euclid(12) as usize] += (1.0 - frac) * p[i];
        q[(i as i64 + base + 1).rem_euclid(12) as usize] += frac * p[i];
    }
    q
}

fn pair_dissonance(p: &[f64; 12], q: &[f64; 12]) -> f64 {
    let mut d = 0.0;
    for i in 0..12 { for j in 0..12 {
        let x = (i as i64 - j as i64).rem_euclid(12) as usize;
        d += p[i] * q[j] * IC_DISSONANCE[x.min(12 - x)];
    } }
    d
}

fn excess_dissonance(p: &[f64; 12], q: &[f64; 12]) -> f64 { pair_dissonance(p, q) - 0.5 * (pair_dissonance(p, p) + pair_dissonance(q, q)) }

/// Key compatibility judged on the audio that actually overlaps — the outgoing track's bars [exit, exit+n) against the
/// incoming track's bars [entry, entry+n) — instead of whole-track key labels. `rate_a` / `rate_b` are the playback rates
/// (no keylock: a rate change transposes by 12·log2(rate) semitones, fractions included). Heuristic model: the expected
/// interval-class dissonance between the two pitch-class profiles beyond each track's own, ranked among the 12
/// transpositions of the pair. Abstains (Weak) when either side is weakly tonal over the overlap.
pub fn overlap_tonal(a: &TrackModel, b: &TrackModel, j: &Junction, rate_a: f64, rate_b: f64) -> Tonal {
    let n = j.overlap_bars as i64;
    tonal_over(a, (j.exit_bar, j.exit_bar + n), b, (j.entry_bar, j.entry_bar + n), rate_a, rate_b)
}

/// The same judgement for any two bar ranges that sound together (transition overlaps, layers over a base track).
pub fn tonal_over(a: &TrackModel, a_bars: (i64, i64), b: &TrackModel, b_bars: (i64, i64), rate_a: f64, rate_b: f64) -> Tonal {
    let (Some((pa, ca)), Some((pb, cb))) = (pc_profile(a, a_bars.0, a_bars.1), pc_profile(b, b_bars.0, b_bars.1)) else { return Tonal::Unavailable };
    if ca < TONAL_MIN_SHARE || cb < TONAL_MIN_SHARE {
        return Tonal::Weak(format!("only {:.0}% / {:.0}% of the overlapping frames carry pitched material (below {:.0}%)", ca * 100.0, cb * 100.0, TONAL_MIN_SHARE * 100.0));
    }
    let shift = |r: f64| if r > 0.0 { 12.0 * r.log2() } else { 0.0 };
    let (qa, qb) = (transpose(&pa, shift(rate_a)), transpose(&pb, shift(rate_b)));
    let e0 = excess_dissonance(&qa, &qb);
    let all: Vec<f64> = (0..12).map(|t| excess_dissonance(&qa, &transpose(&qb, t as f64))).collect();
    let (lo, hi) = (all.iter().cloned().fold(f64::INFINITY, f64::min), all.iter().cloned().fold(f64::NEG_INFINITY, f64::max));
    if hi - lo < TONAL_MIN_RANGE { return Tonal::Weak("the pitch content is too evenly spread to tell keys apart".into()); }
    let position = ((e0 - lo) / (hi - lo)).clamp(0.0, 1.0);
    let best = all.iter().enumerate().min_by(|x, y| x.1.partial_cmp(y.1).unwrap()).map(|x| x.0 as i32).unwrap_or(0);
    let best_shift = if best > 6 { best - 12 } else { best };
    Tonal::Assessed(TonalReport { excess_dissonance: e0, position, tonal_share: (ca, cb), best_shift, risk: position })
}

// ------------------------------------------------------------------ lead / vocal-like activity on the overlap

/// More than this many seconds of lead/vocal-like activity sounding on both tracks at once over an overlap vetoes it
/// (AutoMashUpper, Mosaikbox, DJustify: two sung or lead lines together read as a clash). A heuristic limit, not a
/// measured threshold; the brief can change or lift it.
pub const LEAD_OVERLAP_MAX_S: f64 = 2.0;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LeadReport {
    /// seconds (output time) in which a lead/vocal-like line sounds on both tracks at the same 16th of the overlap
    pub seconds_both: f64,
    /// seconds in which each track has one over the overlap
    pub seconds_a: f64,
    pub seconds_b: f64,
    pub overlap_s: f64,
}

/// Lead/vocal-like activity (analyser 0.4 per-bar 16th masks) over bar ranges that sound together; `bar_s` = output seconds
/// per bar. The recipe's fader and EQ automation is not applied: every recipe keeps both decks audible for most of its
/// overlap, so this is the conservative reading. None when either track was analysed before analyser 0.4 (not assessed).
pub fn lead_over(a: &TrackModel, a_bars: (i64, i64), b: &TrackModel, b_bars: (i64, i64), bar_s: f64) -> Option<LeadReport> {
    let n = (a_bars.1 - a_bars.0).min(b_bars.1 - b_bars.0);
    if n <= 0 || a.bars.lead_mask.is_empty() || b.bars.lead_mask.is_empty() || a.bars.lead_mask.len() != a.bars.start_frame.len() || b.bars.lead_mask.len() != b.bars.start_frame.len() { return None; }
    if a_bars.0 < 0 || b_bars.0 < 0 || (a_bars.0 + n) as usize > a.bars.lead_mask.len() || (b_bars.0 + n) as usize > b.bars.lead_mask.len() { return None; }
    let slot = bar_s / 16.0;
    let (mut both, mut sa, mut sb) = (0u32, 0u32, 0u32);
    for k in 0..n as usize {
        let (ma, mb) = (a.bars.lead_mask[a_bars.0 as usize + k], b.bars.lead_mask[b_bars.0 as usize + k]);
        both += (ma & mb).count_ones(); sa += ma.count_ones(); sb += mb.count_ones();
    }
    Some(LeadReport { seconds_both: both as f64 * slot, seconds_a: sa as f64 * slot, seconds_b: sb as f64 * slot, overlap_s: n as f64 * bar_s })
}

/// Output seconds of one bar of `t` played at `rate`.
pub fn bar_seconds(t: &TrackModel, rate: f64) -> Option<f64> {
    let s = t.frames_per_beat? * 4.0 / t.sample_rate / rate;
    (s.is_finite() && s > 0.0).then_some(s)
}

/// The lead/vocal-like overlap of a junction (outgoing bars [exit, exit+n) against incoming [entry, entry+n)).
pub fn lead_overlap(a: &TrackModel, b: &TrackModel, j: &Junction, rate_a: f64) -> Option<LeadReport> {
    let n = j.overlap_bars as i64;
    lead_over(a, (j.exit_bar, j.exit_bar + n), b, (j.entry_bar, j.entry_bar + n), bar_seconds(a, rate_a)?)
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

/// Phrase placement of a change: 16-bar boundaries are the most common DJ cue positions, then 8, then 4
/// (EDM-CUE, Arguello et al. ISMIR 2024; Kim et al. ISMIR 2020 transition peaks every 8 bars).
pub fn phrase_fit(t: &TrackModel, bar: i64) -> f64 {
    let start = t.segment_at(bar).map(|s| s.start_bar).unwrap_or(0);
    let d = (bar - start).rem_euclid(16);
    if d == 0 { 1.0 } else if d % 8 == 0 { 0.8 } else if d % 4 == 0 { 0.4 } else { 0.0 }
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

    /// 32-bar synthetic model whose every bar carries the given pitch classes (weights sum to 1) with the given tonal share.
    fn pitched(id: &str, pcs: &[(usize, f32)], share: f64) -> TrackModel {
        let mut t = crate::planner::tests::synth(id, 32, &[(0, 32, "core")], &[]);
        let mut row = [0f32; 12];
        for &(k, w) in pcs { row[k] = w; }
        t.bars.chroma = vec![row; 32];
        t.bars.tonal_share = vec![share; 32];
        t
    }
    fn core() -> Junction { Junction { recipe: Recipe::BassSwap, exit_bar: 8, entry_bar: 8, overlap_bars: 16, reveal: crate::transitions::Reveal::Phrase } }
    fn position(a: &TrackModel, b: &TrackModel, rb: f64) -> f64 { match overlap_tonal(a, b, &core(), 1.0, rb) { Tonal::Assessed(t) => t.position, o => panic!("{o:?}") } }

    #[test]
    fn tonal_consonance_ranks_alignments_of_the_same_pair() {
        let am = pitched("Am", &[(9, 0.4), (0, 0.35), (4, 0.25)], 0.9);          // A C E
        let em = pitched("Em", &[(4, 0.4), (7, 0.35), (11, 0.25)], 0.9);         // E G B
        let ebm = pitched("Ebm", &[(3, 0.4), (6, 0.35), (10, 0.25)], 0.9);       // Eb Gb Bb
        assert!(position(&am, &am, 1.0) < 1e-9, "the same material is the most consonant alignment");
        let (fifth, tritone) = (position(&am, &em, 1.0), position(&am, &ebm, 1.0));
        assert!(fifth > 0.0 && fifth < 0.5 && tritone > 0.9, "fifth {fifth:.3} tritone {tritone:.3}");
        // no keylock: playing Em 7 semitones down (rate 2^(-7/12)) turns it into Am again
        assert!(position(&am, &em, 2f64.powf(-7.0 / 12.0)) < 1e-9);
        // a transposition keeps the energy (fractions split between neighbouring classes)
        let p = transpose(&[0.5, 0.0, 0.0, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], 3.25);
        assert!((p.iter().sum::<f64>() - 1.0).abs() < 1e-12 && p[3] > 0.3 && p[4] > 0.0 && p[7] > 0.3);
    }

    #[test]
    fn tonal_consonance_abstains_instead_of_guessing() {
        let am = pitched("Am", &[(9, 0.4), (0, 0.35), (4, 0.25)], 0.9);
        // weakly pitched overlap on either side: abstain, naming why
        let faint = pitched("Faint", &[(9, 0.4), (0, 0.35), (4, 0.25)], 0.1);
        assert!(matches!(overlap_tonal(&am, &faint, &core(), 1.0, 1.0), Tonal::Weak(m) if m.contains("pitched")));
        assert!(matches!(overlap_tonal(&faint, &am, &core(), 1.0, 1.0), Tonal::Weak(_)));
        // every pitch class equally present: no key to compare
        let even = pitched("Even", &(0..12).map(|k| (k, 1.0 / 12.0)).collect::<Vec<_>>(), 0.9);
        assert!(matches!(overlap_tonal(&am, &even, &core(), 1.0, 1.0), Tonal::Weak(m) if m.contains("evenly")), "flat profile");
        // analysed before the per-bar chroma existed: the caller decides (whole-track label), nothing is invented here
        let mut old = am.clone();
        old.bars.chroma.clear(); old.bars.tonal_share.clear();
        assert_eq!(overlap_tonal(&am, &old, &core(), 1.0, 1.0), Tonal::Unavailable);
        // a range past the end of the track is not assessed
        let off = Junction { exit_bar: 40, entry_bar: 40, ..core() };
        assert_eq!(overlap_tonal(&am, &am, &off, 1.0, 1.0), Tonal::Unavailable);
    }

    fn with_lead(id: &str, masks: &[(usize, u16)]) -> TrackModel {
        let mut t = crate::planner::tests::synth(id, 32, &[(0, 32, "core")], &[]);
        t.bars.lead_mask = vec![0; 32];
        for &(b, m) in masks { t.bars.lead_mask[b] = m; }
        t
    }

    #[test]
    fn lead_overlap_counts_the_sixteenths_that_sound_together() {
        // 120 BPM: one bar = 2 s, one 16th = 0.125 s. A sings a whole bar for bars 8..12; B has 8 slots in bar 8, none in 9,
        // 4 slots in bar 10 and 8 slots (two groups of four) in bar 11
        let a = with_lead("A", &[(8, 0xFFFF), (9, 0xFFFF), (10, 0xFFFF), (11, 0xFFFF)]);
        let b = with_lead("B", &[(8, 0x00FF), (10, 0xF000), (11, 0x0F0F)]);
        let r = lead_overlap(&a, &b, &core(), 1.0).unwrap();
        assert!((r.seconds_both - 20.0 * 0.125).abs() < 1e-9, "{r:?}");
        assert!((r.seconds_a - 64.0 * 0.125).abs() < 1e-9 && (r.seconds_b - 20.0 * 0.125).abs() < 1e-9 && (r.overlap_s - 32.0).abs() < 1e-9, "{r:?}");
        // a faster playback rate shortens the same slots: bar = 2 / 1.25 s
        let fast = lead_overlap(&a, &b, &core(), 1.25).unwrap();
        assert!((fast.seconds_both - 20.0 * 0.1).abs() < 1e-9, "{fast:?}");
        // ranges are bar-for-bar: moving B's entry one bar later shifts which slots meet
        let shifted = lead_overlap(&a, &b, &Junction { entry_bar: 9, ..core() }, 1.0).unwrap();
        assert!((shifted.seconds_both - 12.0 * 0.125).abs() < 1e-9, "A8&B9=0, A9&B10=4, A10&B11=8, A11&B12=0 slots: {shifted:?}");
        // no lead on one side: nothing sounds together
        let quiet = with_lead("Q", &[]);
        assert_eq!(lead_overlap(&a, &quiet, &core(), 1.0).unwrap().seconds_both, 0.0);
        // analysed before analyser 0.4 (no masks), a mask that does not match the bars, or a range past the end: not assessed
        let old = crate::planner::tests::synth("O", 32, &[(0, 32, "core")], &[]);
        assert!(lead_overlap(&a, &old, &core(), 1.0).is_none());
        let mut bad = with_lead("B", &[]); bad.bars.lead_mask.truncate(10);
        assert!(lead_overlap(&a, &bad, &core(), 1.0).is_none());
        assert!(lead_overlap(&a, &b, &Junction { exit_bar: 24, entry_bar: 24, ..core() }, 1.0).is_none());
    }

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
