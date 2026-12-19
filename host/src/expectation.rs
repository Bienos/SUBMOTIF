//! Expectation Engine core (ADR-068, SPECIFICATIONS/EXPECTATION_ENGINE.md): a computational model of
//! musical expectation over a stream of bars. Inspired by statistical-learning models of music
//! (IDyOM-style variable-order prediction, information content and entropy). It describes the audio
//! the model has been fed; it is **not** a measurement or prediction of any listener's brain, body or
//! emotions, and claims no perceptual accuracy until validated.
//!
//! The core does not care where bars come from: live decks, a planned schedule or a rendered mix all
//! produce [`BarObs`]. Deterministic (ordered maps only, no randomness). Never used on the audio thread.
use crate::features::TrackModel;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

/// Streams in a fixed order: rhythm, timbre, density, harmony.
pub const STREAMS: [&str; 4] = ["rhythm", "timbre", "density", "harmony"];
/// Starting weights (spec §3). Documented, not calibrated.
pub const WEIGHTS: [f64; 4] = [0.4, 0.3, 0.2, 0.1];
/// Stream weights from user settings: clamped to ≥ 0 and normalised; all zero or non-finite → [`WEIGHTS`].
pub fn normalise_weights(w: [f64; 4]) -> [f64; 4] {
    let w = w.map(|x| if x.is_finite() { x.max(0.0) } else { 0.0 });
    let s: f64 = w.iter().sum();
    if s <= 1e-9 { WEIGHTS } else { w.map(|x| x / s) }
}
/// Effective alphabet sizes used for the never-heard symbol probability and for normalisation.
/// Rhythm tokens are 32-bit patterns; 1024 is the assumed number of patterns a listener could tell apart.
const ALPHABET: [f64; 4] = [1024.0, 729.0, 8.0, 25.0];
const MAX_ORDER: usize = 4;
/// Short memory ≈ 2 phrases; long memory ≈ the whole set so far (half-lives in bars).
const STM_HALF_LIFE: f64 = 32.0;
const LTM_HALF_LIFE: f64 = 1024.0;
/// Bars before the model has heard enough to be meaningful.
pub const WARM_UP_BARS: u64 = 8;

/// One bar of audio as the model hears it (analysis v2 features).
#[derive(Debug, Clone, PartialEq)]
pub struct BarObs {
    /// 16-step accent strengths (0..1) of the low (<150 Hz) and high (>3 kHz) onset envelopes
    pub low: [f32; 16],
    pub high: [f32; 16],
    /// critical-band (Bark) levels, dB
    pub bark: [f32; 24],
    pub onsets_per_beat: f64,
    /// Camelot key (number, 'A' minor / 'B' major) when known with enough confidence
    pub key: Option<(i32, char)>,
}

impl BarObs {
    /// The bar as analysed. None (unknown, never imputed) without analysis v2 data. Per-bar accents fall
    /// back to the track's groove summary when an analysis stored only the summary.
    pub fn from_track(t: &TrackModel, bar: usize) -> Option<BarObs> {
        let g = t.groove.as_ref()?;
        let bark = *t.bars.bark_db.get(bar)?;
        let f = |p: &[f64; 16]| p.map(|x| if x.is_finite() { x as f32 } else { 0.0 });
        let low = t.bars.accent_low.get(bar).copied().unwrap_or_else(|| f(&g.low_pattern));
        let high = t.bars.accent_high.get(bar).copied().unwrap_or_else(|| f(&g.high_pattern));
        let opb = t.bars.onsets_per_beat.get(bar).copied().filter(|x| x.is_finite())
            .unwrap_or(g.low_onsets_per_beat + g.high_onsets_per_beat);
        Some(BarObs { low, high, bark, onsets_per_beat: opb, key: crate::features::effective_key(t, 1.0, 0.15) })
    }

    /// Discrete symbols per stream.
    pub fn tokens(&self) -> [u32; 4] {
        let mut rhythm = 0u32;
        for s in 0..16 {
            if self.low[s] >= 0.5 { rhythm |= 1 << s; }
            if self.high[s] >= 0.5 { rhythm |= 1 << (16 + s); }
        }
        // timbre: six groups of four Bark bands, each below / near / above the bar's mean level (±5 dB)
        let groups: Vec<f64> = (0..6).map(|g| self.bark[g * 4..g * 4 + 4].iter().map(|&x| x as f64).sum::<f64>() / 4.0).collect();
        let mean = groups.iter().sum::<f64>() / 6.0;
        let timbre = groups.iter().rev().fold(0u32, |acc, &g| acc * 3 + if g < mean - 5.0 { 0 } else if g > mean + 5.0 { 2 } else { 1 });
        let density = [0.25, 0.75, 1.25, 1.75, 2.5, 3.5, 5.0].iter().filter(|&&th| self.onsets_per_beat >= th).count() as u32;
        let harmony = self.key.map(|(n, m)| ((n - 1).rem_euclid(12) * 2 + (m == 'B') as i32 + 1) as u32).unwrap_or(0);
        [rhythm, timbre, density, harmony]
    }
}

/// One mixer channel's contribution to the heard bar.
#[derive(Debug, Clone, Copy)]
pub struct Channel<'a> {
    pub obs: &'a BarObs,
    /// linear amplitude 0..1 (fader × crossfader × trim)
    pub gain: f64,
    /// EQ in dB for low (<~300 Hz), low-mid, high-mid and high (>~2.5 kHz); −80 = kill
    pub eq_db: [f64; 4],
}

/// Approximate heard bar from several channels: band powers add, accents take the loudest audible
/// channel per step, density is dominated by the busiest channel. An estimate, not a render.
pub fn mix(ch: &[Channel]) -> Option<BarObs> {
    let ch: Vec<&Channel> = ch.iter().filter(|c| c.gain > 0.05).collect();
    if ch.is_empty() { return None; }
    let band = |z: usize| if z < 3 { 0 } else if z < 12 { 1 } else if z < 16 { 2 } else { 3 };
    let lin = |db: f64| if db <= -79.0 { 0.0 } else { 10f64.powf(db / 20.0) };
    let mut power = [0f64; 24];
    let (mut low, mut high) = ([0f32; 16], [0f32; 16]);
    let mut dens: Vec<f64> = Vec::new();
    for c in &ch {
        for z in 0..24 {
            let a = c.gain * lin(c.eq_db[band(z)]);
            power[z] += 10f64.powf(c.obs.bark[z] as f64 / 10.0) * a * a;
        }
        let (gl, gh) = ((c.gain * lin(c.eq_db[0])) as f32, (c.gain * lin(c.eq_db[3])) as f32);
        for s in 0..16 { low[s] = low[s].max(c.obs.low[s] * gl); high[s] = high[s].max(c.obs.high[s] * gh); }
        dens.push(c.obs.onsets_per_beat * c.gain.min(1.0));
    }
    let mx = dens.iter().cloned().fold(0.0, f64::max);
    let density = mx + 0.25 * (dens.iter().sum::<f64>() - mx);
    let key = ch.iter().filter(|c| c.obs.key.is_some()).max_by(|a, b| a.gain.partial_cmp(&b.gain).unwrap()).and_then(|c| c.obs.key);
    Some(BarObs { low, high, bark: power.map(|p| (10.0 * (p + 1e-12).log10()) as f32), onsets_per_beat: density, key })
}

// ------------------------------------------------------------------ prediction (PPM with decaying memory)

#[derive(Debug, Clone, Default)]
struct Counts { sym: BTreeMap<u32, (f64, u64)> }

#[derive(Debug, Clone)]
struct Ppm { half_life: f64, ctx: HashMap<Vec<u32>, Counts> }

/// Predictive distribution: explicit probabilities for heard symbols plus mass spread uniformly over the
/// effective alphabet (never-heard symbols).
#[derive(Debug, Clone)]
struct Dist { p: BTreeMap<u32, f64>, rest: f64 }

impl Ppm {
    fn new(half_life: f64) -> Ppm { Ppm { half_life, ctx: HashMap::new() } }
    fn decayed(&self, v: f64, last: u64, t: u64) -> f64 { v * 0.5f64.powf((t.saturating_sub(last)) as f64 / self.half_life) }
    fn update(&mut self, hist: &[u32], s: u32, t: u64) {
        let hl = self.half_life;
        for k in 0..=MAX_ORDER.min(hist.len()) {
            let c = self.ctx.entry(hist[hist.len() - k..].to_vec()).or_default();
            let e = c.sym.entry(s).or_insert((0.0, t));
            e.0 = e.0 * 0.5f64.powf((t.saturating_sub(e.1)) as f64 / hl) + 1.0;
            e.1 = t;
        }
    }
    /// PPM method-C blending from the longest heard context down to order 0, then the uniform order −1.
    fn predict(&self, hist: &[u32], t: u64) -> Dist {
        let mut p: BTreeMap<u32, f64> = BTreeMap::new();
        let mut remaining = 1.0;
        for k in (0..=MAX_ORDER.min(hist.len())).rev() {
            let Some(c) = self.ctx.get(&hist[hist.len() - k..]) else { continue };
            let counts: Vec<(u32, f64)> = c.sym.iter().map(|(&s, &(v, l))| (s, self.decayed(v, l, t))).filter(|x| x.1 > 1e-3).collect();
            let n: f64 = counts.iter().map(|x| x.1).sum();
            if n <= 1e-9 { continue; }
            let types = counts.iter().filter(|x| x.1 >= 0.05).count().max(1) as f64;
            let esc = types / (n + types);
            for (s, v) in counts { *p.entry(s).or_insert(0.0) += remaining * (1.0 - esc) * v / n; }
            remaining *= esc;
        }
        Dist { p, rest: remaining }
    }
}

impl Dist {
    fn prob(&self, s: u32, alpha: f64) -> f64 { self.p.get(&s).copied().unwrap_or(0.0) + self.rest / alpha }
    fn entropy(&self, alpha: f64) -> f64 {
        let u = self.rest / alpha;
        let mut h = 0.0;
        for v in self.p.values() { let q = v + u; if q > 0.0 { h -= q * q.log2(); } }
        let unseen = (alpha - self.p.len() as f64).max(0.0);
        if u > 0.0 { h -= unseen * u * u.log2(); }
        h.max(0.0)
    }
    /// Short- and long-term predictions combined, weighted towards the more certain one (IDyOM-style).
    fn combine(a: &Dist, b: &Dist, alpha: f64) -> Dist {
        let (wa, wb) = (1.0 / (a.entropy(alpha) + 0.1), 1.0 / (b.entropy(alpha) + 0.1));
        let (wa, wb) = (wa / (wa + wb), wb / (wa + wb));
        let mut p = BTreeMap::new();
        for (s, v) in &a.p { *p.entry(*s).or_insert(0.0) += wa * v; }
        for (s, v) in &b.p { *p.entry(*s).or_insert(0.0) += wb * v; }
        Dist { p, rest: wa * a.rest + wb * b.rest }
    }
}

// ------------------------------------------------------------------ listener state

#[derive(Debug, Clone, Copy, Serialize, serde::Deserialize, PartialEq)]
pub struct StreamValue { pub surprise: f64, pub uncertainty: f64 }

/// Model state after one bar. All values are 0..1 model estimates.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BarState {
    /// information content of this bar given what was heard before (weighted over streams, normalised;
    /// for symbols not expected in this context it is scaled by the distance to the nearest expected one)
    pub surprise: f64,
    /// entropy of the prediction for this bar: how open the music was just before it
    pub uncertainty: f64,
    /// how long the current groove and sound have dominated: 1 − exp(−bars/48)
    pub saturation: f64,
    /// bars the current groove has run (rhythm within 4 steps, same sound balance)
    pub groove_bars: u32,
    /// rhythm, timbre, density, harmony
    pub streams: [StreamValue; 4],
    /// the stream contributing most to the surprise, or "settled"
    pub cause: &'static str,
    /// the model has heard fewer than WARM_UP_BARS bars
    pub warming_up: bool,
}

/// Lightweight cursor for "what if" sequences: frozen memories, extended history.
#[derive(Debug, Clone)]
pub struct Probe { hist: Vec<[u32; 4]>, anchor: Option<[u32; 4]>, run: u32, heard: u64 }

#[derive(Debug, Clone)]
pub struct Listener { stm: [Ppm; 4], ltm: [Ppm; 4], probe: Probe, t: u64, weights: [f64; 4] }

impl Default for Listener { fn default() -> Self { Self::new() } }

fn timbre_digits(mut x: u32, mut y: u32) -> u32 { let mut d = 0; for _ in 0..6 { if x % 3 != y % 3 { d += 1; } x /= 3; y /= 3; } d }

fn same_groove(a: [u32; 4], b: [u32; 4]) -> bool {
    (a[0] ^ b[0]).count_ones() <= 4 && timbre_digits(a[1], b[1]) <= 1
}

/// Distance between two symbols of a stream, 0..1 (1 = completely different): rhythm 8+ differing steps,
/// timbre 3+ differing band groups, density 3+ bins apart; keys are either the same or different.
fn symbol_distance(stream: usize, a: u32, b: u32) -> f64 {
    match stream {
        0 => ((a ^ b).count_ones() as f64 / 8.0).min(1.0),
        1 => (timbre_digits(a, b) as f64 / 3.0).min(1.0),
        2 => ((a as f64 - b as f64).abs() / 3.0).min(1.0),
        _ => if a == b { 0.0 } else { 1.0 },
    }
}

impl Listener {
    pub fn new() -> Listener {
        let p = |h| [Ppm::new(h), Ppm::new(h), Ppm::new(h), Ppm::new(h)];
        Listener { stm: p(STM_HALF_LIFE), ltm: p(LTM_HALF_LIFE), probe: Probe { hist: vec![], anchor: None, run: 0, heard: 0 }, t: 0, weights: WEIGHTS }
    }
    /// A listener with the user's stream weights (E5): non-negative, normalised to sum 1; all zero or invalid → defaults.
    pub fn with_weights(w: [f64; 4]) -> Listener { let mut l = Listener::new(); l.weights = normalise_weights(w); l }
    pub fn weights(&self) -> [f64; 4] { self.weights }
    pub fn bars_heard(&self) -> u64 { self.probe.heard }
    /// A cursor at the current state for evaluating hypothetical continuations ([`Listener::step`]).
    pub fn probe(&self) -> Probe { self.probe.clone() }

    /// Evaluates `o` after the probe's history with frozen memories and advances the probe.
    pub fn step(&self, pr: &mut Probe, o: &BarObs) -> BarState {
        let tok = o.tokens();
        let mut streams = [StreamValue { surprise: 0.0, uncertainty: 0.0 }; 4];
        for i in 0..4 {
            let h: Vec<u32> = pr.hist.iter().map(|x| x[i]).collect();
            let d = Dist::combine(&self.stm[i].predict(&h, self.t), &self.ltm[i].predict(&h, self.t), ALPHABET[i]);
            let norm = ALPHABET[i].log2();
            let mut surprise = (-d.prob(tok[i], ALPHABET[i]).log2() / norm).clamp(0.0, 1.0);
            // Similarity smoothing: a symbol never heard in this context is only as surprising as its distance to
            // the nearest likely symbol (two extra hi-hat hits are a small change, not a new world).
            if !d.p.get(&tok[i]).is_some_and(|&q| q >= 0.02) {
                if let Some(near) = d.p.iter().filter(|x| *x.1 >= 0.02).map(|(&s, _)| symbol_distance(i, s, tok[i])).reduce(f64::min) {
                    surprise *= near;
                }
            }
            streams[i] = StreamValue {
                surprise,
                uncertainty: (d.entropy(ALPHABET[i]) / norm).clamp(0.0, 1.0),
            };
        }
        let w = self.weights;
        let surprise = (0..4).map(|i| w[i] * streams[i].surprise).sum::<f64>();
        let uncertainty = (0..4).map(|i| w[i] * streams[i].uncertainty).sum::<f64>();
        match pr.anchor { Some(a) if same_groove(a, tok) => pr.run += 1, _ => { pr.anchor = Some(tok); pr.run = 1; } }
        let (ci, cv) = (0..4).map(|i| (i, w[i] * streams[i].surprise)).fold((0, -1.0), |m, x| if x.1 > m.1 { x } else { m });
        let cause = if surprise > 0.35 && cv > 0.0 { STREAMS[ci] } else { "settled" };
        let warming_up = pr.heard < WARM_UP_BARS;
        pr.hist.push(tok);
        if pr.hist.len() > MAX_ORDER { pr.hist.remove(0); }
        pr.heard += 1;
        BarState { surprise, uncertainty, saturation: 1.0 - (-(pr.run as f64) / 48.0).exp(), groove_bars: pr.run, streams, cause, warming_up }
    }

    /// Hears one bar: returns the state for it, then learns from it.
    pub fn observe(&mut self, o: &BarObs) -> BarState {
        let mut pr = self.probe.clone();
        let st = self.step(&mut pr, o);
        let tok = o.tokens();
        for i in 0..4 {
            let h: Vec<u32> = self.probe.hist.iter().map(|x| x[i]).collect();
            self.stm[i].update(&h, tok[i], self.t);
            self.ltm[i].update(&h, tok[i], self.t);
        }
        self.probe = pr;
        self.t += 1;
        st
    }

    /// States for a hypothetical continuation, without learning from it.
    pub fn peek_seq(&self, seq: &[BarObs]) -> Vec<BarState> {
        let mut pr = self.probe();
        seq.iter().map(|o| self.step(&mut pr, o)).collect()
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn bar(hats: &[usize], tilt: f32, opb: f64) -> BarObs {
        let mut low = [0f32; 16]; for s in [0, 4, 8, 12] { low[s] = 1.0; }
        let mut high = [0f32; 16]; for &s in hats { high[s] = 1.0; }
        let mut bark = [40f32; 24]; for (z, b) in bark.iter_mut().enumerate() { *b += tilt * (z as f32 - 12.0); }
        BarObs { low, high, bark, onsets_per_beat: opb, key: Some((8, 'A')) }
    }

    #[test]
    fn surprise_peaks_at_a_change_then_settles_and_saturation_rises() {
        let a = bar(&[2, 6, 10, 14], 0.0, 1.5);
        let b = bar(&[1, 3, 5, 7, 9, 11, 13, 15], 1.5, 2.5);
        let mut l = Listener::new();
        let mut s: Vec<BarState> = (0..32).map(|_| l.observe(&a)).collect();
        s.extend((0..16).map(|_| l.observe(&b)));
        assert!(s[0].warming_up && !s[31].warming_up);
        assert!(s[31].surprise < 0.1, "a repeated bar is expected: {}", s[31].surprise);
        assert!(s[32].surprise > 0.5 && s[32].surprise > s[31].surprise + 0.4, "change: {} after {}", s[32].surprise, s[31].surprise);
        assert_eq!(s[32].cause, "rhythm");
        assert!(s[40].surprise < s[32].surprise - 0.3, "the new pattern becomes expected: {}", s[40].surprise);
        assert!(s[31].saturation > s[8].saturation && s[31].groove_bars == 32);
        assert_eq!(s[32].groove_bars, 1, "a new groove restarts the run");
    }

    #[test]
    fn random_patterns_leave_more_uncertainty_than_a_loop() {
        let loop_bar = bar(&[2, 6, 10, 14], 0.0, 1.5);
        let mut x: u64 = 12345;
        let mut rnd = || { x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (x >> 33) as usize };
        let random: Vec<BarObs> = (0..48).map(|_| {
            let hats: Vec<usize> = (0..16).filter(|_| rnd() % 2 == 0).collect();
            bar(&hats, (rnd() % 3) as f32 - 1.0, 0.5 + (rnd() % 4) as f64)
        }).collect();
        let (mut lf, mut lr) = (Listener::new(), Listener::new());
        let uf: Vec<f64> = (0..48).map(|_| lf.observe(&loop_bar).uncertainty).collect();
        let ur: Vec<f64> = random.iter().map(|o| lr.observe(o).uncertainty).collect();
        let mean = |v: &[f64]| v[32..].iter().sum::<f64>() / 16.0;
        assert!(mean(&ur) > mean(&uf) + 0.2, "random {} vs loop {}", mean(&ur), mean(&uf));
    }

    #[test]
    fn deterministic_and_peeking_does_not_learn() {
        let seq: Vec<BarObs> = (0..40).map(|i| bar(if i % 16 < 12 { &[2, 6, 10, 14] } else { &[1, 5, 9, 13] }, (i % 3) as f32, 1.5)).collect();
        let (mut a, mut b) = (Listener::new(), Listener::new());
        let sa: Vec<BarState> = seq.iter().map(|o| a.observe(o)).collect();
        let _ = b.peek_seq(&seq);
        let sb: Vec<BarState> = seq.iter().map(|o| b.observe(o)).collect();
        assert_eq!(sa, sb);
        let p1 = a.peek_seq(&seq[..8]);
        assert_eq!(p1, a.peek_seq(&seq[..8]));
    }

    #[test]
    fn mix_follows_gains_and_eq() {
        let a = bar(&[2, 6, 10, 14], 0.0, 1.5);
        let b = bar(&[1, 3, 5, 7, 9, 11, 13, 15], 0.0, 2.5);
        let only_a = mix(&[Channel { obs: &a, gain: 1.0, eq_db: [0.0; 4] }, Channel { obs: &b, gain: 0.0, eq_db: [0.0; 4] }]).unwrap();
        assert_eq!(only_a.tokens(), a.tokens());
        let both = mix(&[Channel { obs: &a, gain: 1.0, eq_db: [0.0; 4] }, Channel { obs: &b, gain: 1.0, eq_db: [0.0; 4] }]).unwrap();
        assert_eq!(both.tokens()[0] >> 16, (a.tokens()[0] | b.tokens()[0]) >> 16, "hats union");
        let hi_killed = mix(&[Channel { obs: &a, gain: 1.0, eq_db: [0.0; 4] }, Channel { obs: &b, gain: 1.0, eq_db: [0.0, 0.0, 0.0, -80.0] }]).unwrap();
        assert_eq!(hi_killed.tokens()[0] >> 16, a.tokens()[0] >> 16, "a killed high band hides its hats");
        assert!(mix(&[Channel { obs: &a, gain: 0.0, eq_db: [0.0; 4] }]).is_none());
    }

    #[test]
    fn stream_weights_change_what_counts_as_surprise() {
        let a = bar(&[2, 6, 10, 14], 0.0, 1.5);
        let mut key_change = a.clone(); key_change.key = Some((3, 'A'));
        let mut d = Listener::new();
        let mut no_key = Listener::with_weights([1.0, 1.0, 1.0, 0.0]);
        for _ in 0..32 { d.observe(&a); no_key.observe(&a); }
        let (sd, sn) = (d.peek_seq(&[key_change.clone()])[0].surprise, no_key.peek_seq(&[key_change])[0].surprise);
        assert!(sd > 0.05 && sn < 1e-6, "default {sd}, harmony off {sn}");
        assert_eq!(normalise_weights([0.0; 4]), WEIGHTS);
        assert_eq!(normalise_weights([2.0, 0.0, f64::NAN, 2.0]), [0.5, 0.0, 0.0, 0.5]);
    }

    #[test]
    fn a_small_variation_surprises_less_than_a_new_groove() {
        let a = bar(&[2, 6, 10, 14], 0.0, 1.5);
        let small = bar(&[2, 6, 10, 14, 15], 0.0, 1.5);
        let big = bar(&[1, 3, 5, 7, 9, 11, 13, 15], 1.5, 3.0);
        let mut l = Listener::new();
        for _ in 0..32 { l.observe(&a); }
        let (s, b) = (l.peek_seq(&[small])[0].surprise, l.peek_seq(&[big])[0].surprise);
        assert!(s < 0.2 && b > 0.5 && b > 3.0 * s, "small {s} big {b}");
    }
}
