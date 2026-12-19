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
    pub rate: f64,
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
pub enum Curve { Linear, EqualPowerIn, EqualPowerOut, Gain, Exponential }

/// Appends a sampled ramp from v0 to v1 over [f0, f1].
pub fn ramp(out: &mut Vec<Automation>, owner: &str, target: u16, control: Control, f0: i64, f1: i64, v0: f64, v1: f64, curve: Curve) {
    let n = ((f1 - f0) / RAMP_STEP).max(1);
    for i in 0..=n {
        let x = i as f64 / n as f64;
        let frame = if i == n { f1 } else { f0 + i * RAMP_STEP };
        let v = match curve {
            Curve::Linear => v0 + (v1 - v0) * x,
            Curve::EqualPowerIn => v0 + (v1 - v0) * (x * std::f64::consts::FRAC_PI_2).sin(),
            Curve::EqualPowerOut => v1 + (v0 - v1) * (x * std::f64::consts::FRAC_PI_2).cos(),
            // v0/v1 are linear gains; emitted as dB (kill below -80 dB)
            Curve::Gain => { let g = v0 + (v1 - v0) * x; if g <= 1e-4 { -80.0 } else { 20.0 * g.log10() } }
            Curve::Exponential => v0 * (v1 / v0).powf(x),
        };
        out.push(Automation { frame, target, control, value: v, owner: owner.into() });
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
        let expect = (g.source_end - g.source_start) / g.rate * fs / g.source_rate;
        if ((g.out_end - g.out_start) as f64 - expect).abs() > 2.0 { v.push(err("clock", format!("segment {} output length {} != source/rate {:.1}", g.id, g.out_end - g.out_start, expect))); }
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
        out.push((g.out_start, Command::new(cmd::SET_RATE, g.deck, g.rate), None));
        out.push((g.out_start, Command::new(cmd::PLAY, g.deck, 0.0), None));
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
        s.segments.push(DeckSegment { id: "p0".into(), deck: 0, asset_id: "a".into(), source_start: 0.0, source_end: 48_000.0 * 30.0, source_rate: 48_000.0, out_start: 0, out_end: 48_000 * 30, rate: 1.0 });
        s.segments.push(DeckSegment { id: "p1".into(), deck: 1, asset_id: "a".into(), source_start: 0.0, source_end: 48_000.0 * 20.0, source_rate: 48_000.0, out_start: 48_000 * 40, out_end: 48_000 * 60, rate: 1.0 });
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
