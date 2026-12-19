//! Output-timeline schedule shared by transition previews and full-set renders:
//! deck segments + automation, an independent validator, engine command
//! generation and a streaming offline render through the same DSP core.
use crate::engine::{cmd, param, Command, Engine, EngineConfig, Grid, Pcm};
use crate::error::{HostError, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Seek, SeekFrom, Write};
use std::path::Path;

/// Decks in offline/preview render engines (sets may use 3–4 with layering).
pub const DECKS: u16 = 4;
pub const NUM_FILTERS: u16 = 2;
/// Automation ramps are sampled at this interval (engine parameters smooth between steps).
pub const RAMP_STEP: i64 = 512;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeckSegment {
    pub id: String,
    pub deck: u16,
    pub asset_id: String,
    /// Source frames (original decoded rate), half-open.
    pub source_start: f64,
    pub source_end: f64,
    pub source_rate: f64,
    /// Output frames (project rate), half-open.
    pub out_start: i64,
    pub out_end: i64,
    /// Playback rate (source frames per output frame, relative to real time). With `rate_steps` it is the steady rate.
    pub rate: f64,
    /// Rate changes after `out_start`, sorted by frame: from `frame` the deck plays at `rate` until the next step
    /// (piecewise-constant; a tempo ride, ADR-071, sends one step per beat inside an overlap and one back to `rate`).
    /// Empty = constant `rate` and not serialised, so earlier snapshots keep their hashes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rate_steps: Vec<RateStep>,
    /// The source span is played this many times back to back: an engine loop is armed over it, so the segment lasts
    /// `repeats` × span (layer loops, ADR-074). 1 = played through; not serialised, so earlier snapshots keep their hashes.
    #[serde(default = "one_repeat", skip_serializing_if = "is_one_repeat")]
    pub repeats: u32,
}
fn one_repeat() -> u32 { 1 }
fn is_one_repeat(r: &u32) -> bool { *r == 1 }

/// Limits on looped segments (untrusted project files are validated against them).
pub const MAX_REPEATS: u32 = 256;
/// A loop span shorter than this many source frames is refused (the engine needs more than 16; a beat is ≥ 10 000).
pub const MIN_LOOP_SOURCE_FRAMES: f64 = 4096.0;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct RateStep { pub frame: i64, pub rate: f64 }

/// Limits on rate steps (untrusted project files are validated against them): a ride moves the tempo slowly.
pub const MAX_RATE_STEPS: usize = 50_000;
/// Largest relative change between consecutive steps (a beat of a 1–2 BPM ride changes the rate by ≈ 0.01 %).
pub const MAX_STEP_JUMP: f64 = 0.01;

/// Piece boundaries (output frame, rate) of a deck that starts at `out_start` with nominal `rate` and `steps`.
fn pieces(out_start: i64, rate: f64, steps: &[RateStep]) -> Vec<(f64, f64)> {
    let mut v = vec![(out_start as f64, rate)];
    for s in steps {
        if (s.frame as f64) <= v[0].0 { v[0].1 = s.rate; } else { v.push((s.frame as f64, s.rate)); }
    }
    v
}

/// Output frame at which source frame `src` plays, for a deck that plays `source_start` at `out_start` (exact
/// piecewise integration; with no steps it is the constant-rate relation used everywhere else).
pub fn out_frame_of(source_start: f64, out_start: i64, rate: f64, steps: &[RateStep], source_rate: f64, fs: f64, src: f64) -> f64 {
    if steps.is_empty() { return out_start as f64 + (src - source_start) / rate * fs / source_rate; }
    let k = source_rate / fs;
    let p = pieces(out_start, rate, steps);
    if src <= source_start { return p[0].0 + (src - source_start) / (p[0].1 * k); }
    let mut s = source_start;
    for (i, &(f0, r)) in p.iter().enumerate() {
        match p.get(i + 1) {
            Some(&(f1, _)) => { let s1 = s + (f1 - f0) * r * k; if src <= s1 { return f0 + (src - s) / (r * k); } s = s1; }
            None => return f0 + (src - s) / (r * k),
        }
    }
    unreachable!()
}

/// Source frame playing at output frame `f` (inverse of `out_frame_of`).
pub fn source_frame_of(source_start: f64, out_start: i64, rate: f64, steps: &[RateStep], source_rate: f64, fs: f64, f: f64) -> f64 {
    let k = source_rate / fs;
    let p = pieces(out_start, rate, steps);
    if f <= p[0].0 { return source_start + (f - p[0].0) * p[0].1 * k; }
    let mut s = source_start;
    for (i, &(f0, r)) in p.iter().enumerate() {
        let end = p.get(i + 1).map_or(f64::INFINITY, |n| n.0);
        s += (f.min(end) - f0) * r * k;
        if f <= end { break; }
    }
    s
}

impl DeckSegment {
    /// Effective rate at an output frame.
    pub fn rate_at(&self, frame: i64) -> f64 { self.rate_steps.iter().rev().find(|s| s.frame <= frame).map_or(self.rate, |s| s.rate) }
    /// Output frame at which source frame `src` plays.
    pub fn out_of(&self, src: f64, fs: f64) -> f64 { out_frame_of(self.source_start, self.out_start, self.rate, &self.rate_steps, self.source_rate, fs, src) }
    /// Source frames consumed over [out_start, out_end).
    pub fn source_consumed(&self, fs: f64) -> f64 { source_frame_of(self.source_start, self.out_start, self.rate, &self.rate_steps, self.source_rate, fs, self.out_end as f64) - self.source_start }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Control { Fader, EqLo, EqLoMid, EqHiMid, EqHi, Trim, FilterAssign, FilterMask, FilterCutoff, FilterResonance }

impl Control {
    pub fn param(self) -> u16 {
        match self {
            Control::Fader => param::CH_FADER, Control::EqLo => param::CH_EQ_LO_DB, Control::EqLoMid => param::CH_EQ_LOMID_DB,
            Control::EqHiMid => param::CH_EQ_HIMID_DB, Control::EqHi => param::CH_EQ_HI_DB, Control::Trim => param::CH_TRIM_DB,
            Control::FilterAssign => param::CH_FILTER_ASSIGN, Control::FilterMask => param::FILTER_MASK,
            Control::FilterCutoff => param::FILTER_CUTOFF_HZ, Control::FilterResonance => param::FILTER_RESONANCE,
        }
    }
    pub fn per_filter(self) -> bool { matches!(self, Control::FilterMask | Control::FilterCutoff | Control::FilterResonance) }
    pub fn range(self) -> (f64, f64) {
        match self {
            Control::Fader => (0.0, 1.0), Control::EqLo | Control::EqHi => (-80.0, 6.0), Control::EqLoMid | Control::EqHiMid => (-27.0, 10.0),
            Control::Trim => (-120.0, 12.0), Control::FilterAssign => (0.0, NUM_FILTERS as f64), Control::FilterMask => (0.0, 7.0),
            Control::FilterCutoff => (20.0, 20000.0), Control::FilterResonance => (0.0, 1.0),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Automation {
    pub frame: i64,
    /// Channel index (or filter index for per-filter controls).
    pub target: u16,
    pub control: Control,
    pub value: f64,
    /// Owner (transition id) for inspection and lock closure.
    pub owner: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Schedule {
    pub rate_hz: u32,
    pub total_frames: i64,
    pub segments: Vec<DeckSegment>,
    pub automation: Vec<Automation>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Curve {
    Linear, EqualPowerIn, EqualPowerOut, Gain, Exponential,
    /// v0/v1 are linear gains that follow a quarter sine up (resp. quarter cosine down) — equal power for uncorrelated
    /// material — emitted as dB (kill below −80 dB): a band's gain in a per-band handover
    GainPowerIn, GainPowerOut,
}

fn gain_db(g: f64) -> f64 { if g <= 1e-4 { -80.0 } else { 20.0 * g.log10() } }

/// Appends a sampled ramp from v0 to v1 over [f0, f1].
///
/// Values are held inside the control's own range (a mid band cannot be cut below −27 dB, so a "kill" ramp ends at its floor).
pub fn ramp(out: &mut Vec<Automation>, owner: &str, target: u16, control: Control, f0: i64, f1: i64, v0: f64, v1: f64, curve: Curve) {
    let (lo, hi) = control.range();
    let n = ((f1 - f0) / RAMP_STEP).max(1);
    for i in 0..=n {
        let x = i as f64 / n as f64;
        let frame = if i == n { f1 } else { f0 + i * RAMP_STEP };
        let v = match curve {
            Curve::Linear => v0 + (v1 - v0) * x,
            Curve::EqualPowerIn => v0 + (v1 - v0) * (x * std::f64::consts::FRAC_PI_2).sin(),
            Curve::EqualPowerOut => v1 + (v0 - v1) * (x * std::f64::consts::FRAC_PI_2).cos(),
            // v0/v1 are linear gains; emitted as dB (kill below -80 dB)
            Curve::Gain => gain_db(v0 + (v1 - v0) * x),
            Curve::GainPowerIn => gain_db(v0 + (v1 - v0) * (x * std::f64::consts::FRAC_PI_2).sin()),
            Curve::GainPowerOut => gain_db(v1 + (v0 - v1) * (x * std::f64::consts::FRAC_PI_2).cos()),
            Curve::Exponential => v0 * (v1 / v0).powf(x),
        };
        out.push(Automation { frame, target, control, value: v.clamp(lo, hi), owner: owner.into() });
    }
}
pub fn set(out: &mut Vec<Automation>, owner: &str, target: u16, control: Control, frame: i64, value: f64) {
    out.push(Automation { frame, target, control, value, owner: owner.into() });
}

#[derive(Debug, Clone, Serialize)]
pub struct Issue { pub severity: &'static str, pub code: &'static str, pub message: String }
fn err(code: &'static str, message: String) -> Issue { Issue { severity: "error", code, message } }

/// Independent validator: does not trust the planner's arithmetic.
pub fn validate(s: &Schedule, asset_frames: &HashMap<String, f64>, max_rate_change: f64, deck_limit: usize) -> Vec<Issue> {
    let mut v = Vec::new();
    if s.rate_hz < 8000 || s.rate_hz > 192000 { v.push(err("rate", format!("unsupported project rate {}", s.rate_hz))); }
    let fs = s.rate_hz as f64;
    for g in &s.segments {
        let Some(&frames) = asset_frames.get(&g.asset_id) else { v.push(err("asset", format!("segment {} references unavailable asset", g.id))); continue };
        if g.deck >= DECKS { v.push(err("deck", format!("segment {} on unsupported deck {}", g.id, g.deck))); }
        if !(g.source_start >= -1.0 && g.source_end <= frames + 1.0 && g.source_end > g.source_start) {
            v.push(err("source_range", format!("segment {} source [{:.0},{:.0}) outside asset (0..{:.0})", g.id, g.source_start, g.source_end, frames)));
        }
        if !(g.rate.is_finite() && (g.rate - 1.0).abs() <= max_rate_change + 1e-9) { v.push(err("rate_limit", format!("segment {} rate {:.4} exceeds ±{:.1}%", g.id, g.rate, max_rate_change * 100.0))); }
        let mut steps_ok = true;
        if g.rate_steps.len() > MAX_RATE_STEPS { v.push(err("rate_steps", format!("segment {} has {} rate steps (limit {MAX_RATE_STEPS})", g.id, g.rate_steps.len()))); steps_ok = false; }
        else {
            let mut prev: Option<f64> = None;
            let mut last_frame = i64::MIN;
            for st in &g.rate_steps {
                let ok = st.rate.is_finite() && (st.rate - 1.0).abs() <= max_rate_change + 1e-9 && st.frame >= g.out_start && st.frame < g.out_end
                    && st.frame > last_frame && prev.is_none_or(|p| (st.rate / p - 1.0).abs() <= MAX_STEP_JUMP);
                if !ok { v.push(err("rate_steps", format!("segment {} has an invalid rate step at frame {} (rate {:.5}): steps must rise in time, stay inside the segment and the rate limit, and change by under {:.0}% each", g.id, st.frame, st.rate, MAX_STEP_JUMP * 100.0))); steps_ok = false; break; }
                prev = Some(st.rate); last_frame = st.frame;
            }
        }
        if g.repeats == 0 || g.repeats > MAX_REPEATS {
            v.push(err("repeats", format!("segment {} repeats its source {} times (allowed 1..={MAX_REPEATS})", g.id, g.repeats)));
        } else if g.repeats > 1 {
            if !g.rate_steps.is_empty() { v.push(err("repeats", format!("segment {} loops its source and also rides the tempo; a loop keeps one constant rate", g.id))); steps_ok = false; }
            if g.source_end - g.source_start < MIN_LOOP_SOURCE_FRAMES { v.push(err("repeats", format!("segment {} loops a span of only {:.0} source frames (minimum {MIN_LOOP_SOURCE_FRAMES:.0})", g.id, g.source_end - g.source_start))); }
        }
        if steps_ok && g.repeats >= 1 && g.repeats <= MAX_REPEATS {
            // exact clock: the source span must equal what the (piecewise) rate consumes over the output length
            let expect = if g.rate_steps.is_empty() { (g.source_end - g.source_start) * g.repeats as f64 / g.rate * fs / g.source_rate }
                else { (g.out_end - g.out_start) as f64 + (g.source_end - g.source_start - g.source_consumed(fs)) * fs / (g.source_rate * g.rate) };
            if ((g.out_end - g.out_start) as f64 - expect).abs() > 2.0 { v.push(err("clock", format!("segment {} output length {} != source/rate {:.1}", g.id, g.out_end - g.out_start, expect))); }
        }
        if g.out_start < 0 || g.out_end > s.total_frames { v.push(err("bounds", format!("segment {} outside timeline", g.id))); }
    }
    let mut segs: Vec<&DeckSegment> = s.segments.iter().collect();
    segs.sort_by_key(|g| g.out_start);
    for d in 0..DECKS {
        let on: Vec<_> = segs.iter().filter(|g| g.deck == d).collect();
        for w in on.windows(2) {
            if w[1].out_start < w[0].out_end { v.push(err("deck_overlap", format!("segments {} and {} overlap on deck {}", w[0].id, w[1].id, d + 1))); }
        }
    }
    // concurrent deck count
    let mut edges: Vec<(i64, i32)> = segs.iter().flat_map(|g| [(g.out_start, 1), (g.out_end, -1)]).collect();
    edges.sort();
    let mut c = 0;
    for (_, e) in edges { c += e; if c as usize > deck_limit { v.push(err("deck_limit", format!("more than {deck_limit} decks active"))); break; } }
    for a in &s.automation {
        let (lo, hi) = a.control.range();
        if !a.value.is_finite() || a.value < lo - 1e-9 || a.value > hi + 1e-9 { v.push(err("control_value", format!("{:?} value {} out of range", a.control, a.value))); break; }
        if a.frame < 0 || a.frame > s.total_frames { v.push(err("control_time", format!("{:?} at frame {} outside timeline", a.control, a.frame))); break; }
        let lim = if a.control.per_filter() { NUM_FILTERS } else { DECKS };
        if a.target >= lim { v.push(err("control_target", format!("{:?} target {} unavailable", a.control, a.target))); break; }
    }
    // shared filter: never assigned to two channels at once
    let mut assigns: Vec<&Automation> = s.automation.iter().filter(|a| a.control == Control::FilterAssign).collect();
    assigns.sort_by_key(|a| a.frame);
    let mut owner = [None::<u16>; NUM_FILTERS as usize];
    let mut ch_filter = [0usize; DECKS as usize];
    for a in assigns {
        let ch = a.target as usize;
        if ch >= DECKS as usize { continue; }
        if ch_filter[ch] > 0 { owner[ch_filter[ch] - 1] = None; }
        let f = a.value.round() as usize;
        if f > 0 && f <= NUM_FILTERS as usize {
            if owner[f - 1].is_some_and(|o| o as usize != ch) { v.push(err("filter_conflict", format!("filter {f} assigned to two channels at frame {}", a.frame))); }
            owner[f - 1] = Some(ch as u16);
        }
        ch_filter[ch] = f;
    }
    v
}

pub fn has_errors(issues: &[Issue]) -> bool { issues.iter().any(|i| i.severity == "error") }

/// Converts a schedule to engine commands. Loading supplies decoded PCM and grid lazily.
pub fn commands(s: &Schedule) -> Vec<(i64, Command, Option<String>)> {
    let mut out: Vec<(i64, Command, Option<String>)> = Vec::new();
    for g in &s.segments {
        // Load at segment start (deck idle by validation), then rate and play at the same frame.
        out.push((g.out_start, Command::new(cmd::LOAD, g.deck, g.source_start), Some(g.asset_id.clone())));
        out.push((g.out_start, Command::new(cmd::SET_RATE, g.deck, g.rate_at(g.out_start)), None));
        out.push((g.out_start, Command::new(cmd::PLAY, g.deck, 0.0), None));
        // a looped layer: arm the engine loop over the source span; it engages as soon as playback is inside it, so every repeat
        // is the same bars and the segment ends at the planned frame
        if g.repeats > 1 { let mut c = Command::new(cmd::LOOP_ARM, g.deck, g.source_start); c.value2 = g.source_end; out.push((g.out_start, c, None)); }
        // tempo ride: one sample-exact rate change per step (the engine applies commands at their frame)
        for st in g.rate_steps.iter().filter(|st| st.frame > g.out_start) { out.push((st.frame, Command::new(cmd::SET_RATE, g.deck, st.rate), None)); }
        out.push((g.out_end, Command::new(cmd::PAUSE, g.deck, 0.0), None));
    }
    for a in &s.automation {
        out.push((a.frame, Command::param(a.control.param(), a.target, a.value), None));
    }
    // Stable: loads/plays precede automation at equal frames only where pushed first; params
    // at a segment start must apply after load, so order by (frame, kind priority).
    out.sort_by_key(|(f, c, _)| (*f, if c.kind == cmd::PAUSE { 0 } else if c.kind == cmd::PARAM { 2 } else { 1 }));
    out
}

pub trait Loader { fn load(&mut self, asset_id: &str) -> Result<(Pcm, Option<Grid>)>; }

/// Streams an offline render (stereo f32) through a fresh engine instance.
/// `preroll` frames are rendered and discarded to establish DSP state.
pub fn render_stream(s: &Schedule, loader: &mut dyn Loader, start: i64, end: i64, preroll: i64, sink: &mut dyn FnMut(&[f32]) -> Result<()>, cancel: &dyn Fn() -> bool) -> Result<()> {
    let engine = Engine::new(EngineConfig { sample_rate: s.rate_hz, output_channels: 2, active_decks: DECKS as i32 });
    let cmds = commands(s);
    let t0 = (start - preroll).max(0);
    // Reconstruct state at t0: replay all commands before t0 in order (fast: no audio).
    // Segments active at t0 are loaded at their real start; rendering from t0 forward would
    // skip their load, so render begins at the earliest segment start that overlaps t0.
    let begin = s.segments.iter().filter(|g| g.out_start <= t0 && g.out_end > t0).map(|g| g.out_start).min().unwrap_or(t0).min(t0);
    let mut idx = 0;
    // Non-audio state (params) issued before `begin` is applied immediately at `begin`.
    let block: i64 = 512;
    let mut buf = vec![0f32; block as usize * 2];
    let mut done = begin;
    let mut cache: HashMap<String, (Pcm, Option<Grid>)> = HashMap::new();
    let mut last_use: HashMap<&str, usize> = HashMap::new();
    for (i, c) in cmds.iter().enumerate() { if let Some(a) = &c.2 { last_use.insert(a.as_str(), i); } }
    // State before `begin` is replayed in one block; parameter commands only set values, so the last one per
    // (target, parameter) reproduces the state exactly and keeps the replay within the engine's bounded queue
    // (a window deep into a long set has thousands of earlier automation steps).
    let mut last_param: HashMap<(u16, u16), usize> = HashMap::new();
    for (i, (f, c, _)) in cmds.iter().enumerate() { if *f < begin && c.kind == cmd::PARAM { last_param.insert((c.target, c.param), i); } }
    let replay: std::collections::HashSet<usize> = last_param.into_values().collect();
    let mut sent: HashMap<u64, (u16, u16, i64)> = HashMap::new();
    let mut loaded = [false; DECKS as usize];
    while done < end {
        if cancel() { return Err(HostError::new("cancelled", "render cancelled")); }
        let nb = block.min(end - done);
        while idx < cmds.len() && cmds[idx].0 < done + nb {
            let (f, c, asset) = &cmds[idx];
            if *f < begin && c.kind != cmd::PARAM && c.kind != cmd::SET_SYNC { idx += 1; continue; }
            if *f < begin && c.kind == cmd::PARAM && !replay.contains(&idx) { idx += 1; continue; }
            // a segment that started before `begin` (its load skipped) ends before the audible window: its pause
            // would address an empty deck, so it is skipped too
            if c.kind == cmd::PAUSE && !loaded.get(c.target as usize).copied().unwrap_or(false) { idx += 1; continue; }
            if let Some(l) = loaded.get_mut(c.target as usize) {
                if c.kind == cmd::LOAD { *l = true; } else if c.kind == cmd::PAUSE { *l = false; }
            }
            let mut c = c.clone();
            c = c.at((*f).max(done) - begin);
            if let Some(a) = asset {
                if !cache.contains_key(a) { let v = loader.load(a)?; cache.insert(a.clone(), v); }
                let (p, g) = &cache[a];
                c.pcm = Some(p.clone());
                c.grid = g.clone();
            }
            let (kind, target) = (c.kind, c.target);
            let id = engine.send(c).map_err(|e| HostError::new("render", e))?;
            sent.insert(id, (kind, target, *f));
            idx += 1;
        }
        engine.process(&mut buf[..nb as usize * 2]);
        for a in engine.acks() {
            if a.status == 1 {
                let (k, t, f) = sent.get(&a.id).copied().unwrap_or((0, 0, -1));
                return Err(HostError::new("render", format!("engine rejected command kind {k} on deck/target {t} scheduled at frame {f} (reason {})", a.reason)));
            }
        }
        // Drop decoded audio no longer needed by any later segment.
        cache.retain(|k, _| last_use.get(k.as_str()).is_some_and(|&l| l >= idx));
        let from = (start - done).clamp(0, nb);
        if from < nb { sink(&buf[from as usize * 2..nb as usize * 2])?; }
        done += nb;
        engine.collect();
    }
    Ok(())
}

/// Incremental 24-bit WAV writer (temp file + atomic rename).
pub struct WavWriter { f: std::io::BufWriter<std::fs::File>, tmp: std::path::PathBuf, dest: std::path::PathBuf, frames: u64, rate: u32 }
impl WavWriter {
    pub fn create(dest: &Path, rate: u32) -> Result<WavWriter> {
        let tmp = dest.with_extension("wav.part");
        let mut f = std::io::BufWriter::new(std::fs::File::create(&tmp)?);
        f.write_all(&[0u8; 44])?;
        Ok(WavWriter { f, tmp, dest: dest.to_path_buf(), frames: 0, rate })
    }
    pub fn write(&mut self, lr: &[f32]) -> Result<()> {
        let mut b = Vec::with_capacity(lr.len() * 3);
        for &x in lr {
            let v = (x.clamp(-1.0, 1.0) as f64 * 8388607.0).round() as i32;
            b.extend_from_slice(&v.to_le_bytes()[..3]);
        }
        self.f.write_all(&b)?;
        self.frames += lr.len() as u64 / 2;
        Ok(())
    }
    pub fn finish(mut self) -> Result<u64> {
        let data = self.frames * 6;
        if data > u32::MAX as u64 - 36 { return Err(HostError::invalid("render exceeds WAV size limit")); }
        let mut h = Vec::with_capacity(44);
        h.extend_from_slice(b"RIFF"); h.extend_from_slice(&((36 + data) as u32).to_le_bytes()); h.extend_from_slice(b"WAVEfmt ");
        h.extend_from_slice(&16u32.to_le_bytes()); h.extend_from_slice(&1u16.to_le_bytes()); h.extend_from_slice(&2u16.to_le_bytes());
        h.extend_from_slice(&self.rate.to_le_bytes()); h.extend_from_slice(&(self.rate * 6).to_le_bytes());
        h.extend_from_slice(&6u16.to_le_bytes()); h.extend_from_slice(&24u16.to_le_bytes()); h.extend_from_slice(b"data");
        h.extend_from_slice(&(data as u32).to_le_bytes());
        self.f.seek(SeekFrom::Start(0))?;
        self.f.write_all(&h)?;
        self.f.flush()?;
        drop(self.f);
        std::fs::rename(&self.tmp, &self.dest)?;
        Ok(self.frames)
    }
}

#[cfg(test)]
mod ride_tests {
    use super::*;

    fn seg(steps: Vec<RateStep>) -> Schedule {
        let (fs, sr) = (48000.0, 44100.0);
        let mut g = DeckSegment { id: "p0".into(), deck: 0, asset_id: "a".into(), source_start: 1000.0, source_end: 0.0, source_rate: sr, out_start: 0, out_end: 0, rate: 1.02, rate_steps: steps, repeats: 1 };
        // 10 s of output; the source span is whatever the piecewise rate consumes
        g.out_end = 480_000;
        g.source_end = g.source_start + g.source_consumed(fs);
        Schedule { rate_hz: 48000, total_frames: g.out_end, segments: vec![g], automation: vec![] }
    }
    fn frames() -> HashMap<String, f64> { HashMap::from([("a".to_string(), 1.0e7)]) }

    #[test]
    fn stepped_segments_keep_an_exact_clock() {
        let steps: Vec<RateStep> = (0..20).map(|k| RateStep { frame: 100_000 + k * 12_000, rate: 1.02 + 0.0001 * (k + 1) as f64 }).collect();
        let s = seg(steps);
        assert!(!has_errors(&validate(&s, &frames(), 0.06, 2)), "{:?}", validate(&s, &frames(), 0.06, 2));
        // the inverse mapping agrees with the forward one everywhere
        let g = &s.segments[0];
        for src in [1000.0, 50_000.0, 123_456.0, g.source_end] {
            let f = g.out_of(src, 48000.0);
            let back = source_frame_of(g.source_start, g.out_start, g.rate, &g.rate_steps, g.source_rate, 48000.0, f);
            assert!((back - src).abs() < 1e-6, "{src} -> {f} -> {back}");
        }
        // a source span that the rates do not consume is a clock error
        let mut bad = s.clone();
        bad.segments[0].source_end += 500.0;
        assert!(validate(&bad, &frames(), 0.06, 2).iter().any(|i| i.code == "clock"));
        // the commands carry one sample-exact rate change per step, the first rate at the segment start
        let cmds = commands(&s);
        assert_eq!(cmds.iter().filter(|c| c.1.kind == cmd::SET_RATE).count(), 1 + 20);
    }

    #[test]
    fn rate_steps_from_untrusted_projects_are_bounded() {
        let ok = RateStep { frame: 1000, rate: 1.02 };
        for (name, steps) in [
            ("out of order", vec![RateStep { frame: 2000, rate: 1.02 }, RateStep { frame: 1000, rate: 1.02 }]),
            ("outside the segment", vec![RateStep { frame: 480_000, rate: 1.02 }]),
            ("negative frame", vec![RateStep { frame: -5, rate: 1.02 }]),
            ("not finite", vec![RateStep { frame: 1000, rate: f64::NAN }]),
            ("over the rate limit", vec![RateStep { frame: 1000, rate: 1.2 }]),
            ("a jump", vec![ok, RateStep { frame: 2000, rate: 1.04 }]),
            ("too many", (0..(MAX_RATE_STEPS as i64 + 1)).map(|k| RateStep { frame: k, rate: 1.02 }).collect()),
        ] {
            let mut s = seg(vec![]);
            s.segments[0].rate_steps = steps;
            assert!(validate(&s, &frames(), 0.06, 2).iter().any(|i| i.code == "rate_steps"), "{name} must be refused");
        }
    }
}

#[cfg(test)]
mod loop_tests {
    use super::*;

    fn frames() -> HashMap<String, f64> { HashMap::from([("a".to_string(), 1.0e7)]) }
    /// A two-bar (120 BPM at 44.1 kHz) source span played `repeats` times on deck 3 at +2 %.
    fn looped(repeats: u32) -> Schedule {
        let (fs, sr, rate, span) = (48000.0, 44100.0, 1.02, 2.0 * 4.0 * 22050.0);
        let out_len = (span * repeats as f64 / rate * fs / sr).round() as i64;
        let g = DeckSegment { id: "l0".into(), deck: 2, asset_id: "a".into(), source_start: 10_000.0, source_end: 10_000.0 + span, source_rate: sr, out_start: 5000, out_end: 5000 + out_len, rate, rate_steps: vec![], repeats };
        Schedule { rate_hz: 48000, total_frames: g.out_end, segments: vec![g], automation: vec![] }
    }

    #[test]
    fn a_looped_segment_keeps_an_exact_clock_and_arms_the_engine_loop() {
        let s = looped(8);
        assert!(!has_errors(&validate(&s, &frames(), 0.06, 3)), "{:?}", validate(&s, &frames(), 0.06, 3));
        // the loop is armed over exactly the source span, at the segment start and after load / rate / play
        let cmds = commands(&s);
        let order: Vec<u16> = cmds.iter().filter(|c| c.0 == 5000).map(|c| c.1.kind).collect();
        assert_eq!(order, vec![cmd::LOAD, cmd::SET_RATE, cmd::PLAY, cmd::LOOP_ARM]);
        let arm = cmds.iter().find(|c| c.1.kind == cmd::LOOP_ARM).unwrap();
        assert_eq!((arm.1.value, arm.1.value2), (10_000.0, 10_000.0 + 2.0 * 4.0 * 22050.0));
        // a through-played segment has no arm command, and its JSON is the one earlier snapshots hold
        let plain = looped(1);
        assert!(commands(&plain).iter().all(|c| c.1.kind != cmd::LOOP_ARM));
        assert!(!serde_json::to_string(&plain.segments[0]).unwrap().contains("repeats"));
        let old: DeckSegment = serde_json::from_str(&serde_json::to_string(&plain.segments[0]).unwrap()).unwrap();
        assert_eq!(old.repeats, 1);
        // the output length must be repeats × span / rate: a wrong count is a clock error
        let mut bad = s.clone();
        bad.segments[0].repeats = 7;
        assert!(validate(&bad, &frames(), 0.06, 3).iter().any(|i| i.code == "clock"));
    }

    #[test]
    fn loop_counts_from_untrusted_projects_are_bounded() {
        for (name, edit) in [
            ("zero repeats", Box::new(|g: &mut DeckSegment| g.repeats = 0) as Box<dyn Fn(&mut DeckSegment)>),
            ("too many repeats", Box::new(|g: &mut DeckSegment| g.repeats = MAX_REPEATS + 1)),
            ("a loop that also rides the tempo", Box::new(|g: &mut DeckSegment| g.rate_steps = vec![RateStep { frame: 6000, rate: 1.02 }])),
            ("a loop of a few frames", Box::new(|g: &mut DeckSegment| g.source_end = g.source_start + 100.0)),
        ] {
            let mut s = looped(8);
            edit(&mut s.segments[0]);
            assert!(validate(&s, &frames(), 0.06, 3).iter().any(|i| i.code == "repeats"), "{name} must be refused");
        }
    }
}

#[cfg(test)]
mod replay_tests {
    use super::*;
    struct Tone;
    impl Loader for Tone {
        fn load(&mut self, _: &str) -> Result<(Pcm, Option<Grid>)> {
            let n = 48_000 * 60;
            let lr: Vec<f32> = (0..n).flat_map(|i| { let v = 0.25 * (i as f32 * 0.05).sin(); [v, v] }).collect();
            Ok((Pcm::from_interleaved(&lr, 48_000), None))
        }
    }
    fn render(final_fader: f64) -> Vec<f32> {
        let mut s = Schedule { rate_hz: 48_000, total_frames: 48_000 * 60, ..Default::default() };
        // track A plays 0-30 s with a long automation history; track B starts at 40 s on deck 2 and is heard in the window
        s.segments.push(DeckSegment { id: "p0".into(), deck: 0, asset_id: "a".into(), source_start: 0.0, source_end: 48_000.0 * 30.0, source_rate: 48_000.0, out_start: 0, out_end: 48_000 * 30, rate: 1.0, rate_steps: vec![], repeats: 1 });
        s.segments.push(DeckSegment { id: "p1".into(), deck: 1, asset_id: "a".into(), source_start: 0.0, source_end: 48_000.0 * 20.0, source_rate: 48_000.0, out_start: 48_000 * 40, out_end: 48_000 * 60, rate: 1.0, rate_steps: vec![], repeats: 1 });
        // a deck-1 track started before B and ends after B starts but before the window (its pause lies after `begin`)
        s.segments[0].out_end = 48_000 * 50;
        s.segments[0].source_end = 48_000.0 * 50.0;
        // 3000 fader steps on both decks before B starts (more than the engine queue holds), deck 2 ending at `final_fader`
        for k in 0..3000 {
            set(&mut s.automation, "p0", 0, Control::Fader, k * 400, (k % 2) as f64);
            set(&mut s.automation, "p1", 1, Control::Fader, k * 400 + 200, if k == 2999 { final_fader } else { (k % 2) as f64 });
        }
        let mut out = Vec::new();
        render_stream(&s, &mut Tone, 48_000 * 55, 48_000 * 56, 0, &mut |x: &[f32]| { out.extend_from_slice(x); Ok(()) }, &|| false).unwrap();
        out
    }
    #[test]
    fn late_window_replays_only_the_last_value_per_control() {
        let peak = |x: &[f32]| x.iter().fold(0f32, |m, v| m.max(v.abs()));
        let open = render(1.0);
        let shut = render(0.0);
        assert_eq!(open.len(), 2 * 48_000);
        assert!(peak(&open) > 0.1 && peak(&shut) < 1e-6, "open {} shut {}", peak(&open), peak(&shut));
    }
}
