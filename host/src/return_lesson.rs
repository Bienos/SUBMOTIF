//! Controlled "Return" listening lesson (Set Maker research spec, package 5). Original, deterministic, synthetic
//! 4/4 at 140 BPM, eight bars. Version A keeps the kick running; version B removes the kick in bars 3 and 4 only.
//! Everything from bar 5 onward is bit-identical, so the listener judges the approach to the same arrival.
//! Source events are known (programmed), so the reveal never has to guess what changed.
use serde::Serialize;
use std::path::Path;

use crate::error::Result;
use crate::schedule::WavWriter;

pub const BPM: f64 = 140.0;
pub const BARS: usize = 8;
pub const RATE: u32 = 44100;
/// Bars (0-based) in which version B has no kick.
pub const REMOVED_BARS: [usize; 2] = [2, 3];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct KickEvent { pub bar: usize, pub beat: usize, pub frame: usize }

#[derive(Debug, Clone, Serialize)]
pub struct Version { pub id: &'static str, pub path: String, pub cache_key: String, pub kicks: Vec<KickEvent> }

#[derive(Debug, Clone, Serialize)]
pub struct Manifest {
    pub lesson_id: &'static str,
    pub bpm: f64,
    pub bars: usize,
    pub rate_hz: u32,
    pub frames_per_bar: usize,
    /// first output frame of the arrival, identical in both versions
    pub landing_frame: usize,
    pub versions: [Version; 2],
    pub changed: &'static str,
    pub question: &'static str,
    pub objective_question: &'static str,
    pub explanation: &'static str,
    pub limit: &'static str,
    pub transfer: &'static str,
}

fn frames_per_beat() -> usize { (RATE as f64 * 60.0 / BPM).round() as usize }

pub fn kick_events(without_bars: &[usize]) -> Vec<KickEvent> {
    let fpb = frames_per_beat();
    (0..BARS).filter(|b| !without_bars.contains(b)).flat_map(|bar| (0..4).map(move |beat| KickEvent { bar, beat, frame: (bar * 4 + beat) * fpb })).collect()
}

fn add(buf: &mut [f32], start: usize, v: f32) { if let Some(x) = buf.get_mut(start) { *x += v; } }

/// Interleaved dual-mono float PCM for one version.
pub fn render(without_bars: &[usize]) -> Vec<f32> {
    let fpb = frames_per_beat();
    let n = fpb * 4 * BARS;
    let sr = RATE as f64;
    let mut m = vec![0f32; n];
    // kick: falling sine with exponential decay
    for k in kick_events(without_bars) {
        let len = (0.30 * sr) as usize;
        let mut ph = 0.0f64;
        for i in 0..len.min(n - k.frame) {
            let t = i as f64 / sr;
            ph += 2.0 * std::f64::consts::PI * (48.0 + 90.0 * (-t * 45.0).exp()) / sr;
            add(&mut m, k.frame + i, (0.8 * ph.sin() * (-t * 14.0).exp()) as f32);
        }
    }
    // offbeat bass note (55 Hz) on each beat's second half, the same in both versions
    for beat in 0..BARS * 4 {
        let start = beat * fpb + fpb / 2;
        let len = fpb / 2;
        for i in 0..len.min(n - start) { add(&mut m, start + i, (0.22 * (2.0 * std::f64::consts::PI * 55.0 * (start + i) as f64 / sr).sin() * (1.0 - i as f64 / len as f64)) as f32); }
    }
    // clap on beats 2 and 4, closed hat on every eighth: deterministic noise
    let mut seed: u32 = 0x1234_5678;
    let mut noise = || { seed = seed.wrapping_mul(1664525).wrapping_add(1013904223); ((seed >> 8) as f32 / 8_388_608.0) - 1.0 };
    for beat in 0..BARS * 4 {
        if beat % 2 == 1 { let s = beat * fpb; for i in 0..(0.12 * sr) as usize { if s + i < n { m[s + i] += 0.25 * noise() * (-(i as f64) / sr * 30.0).exp() as f32; } } }
        for h in 0..2 { let s = beat * fpb + h * fpb / 2; for i in 0..(0.03 * sr) as usize { if s + i < n { m[s + i] += 0.07 * noise() * (-(i as f64) / sr * 120.0).exp() as f32; } } }
    }
    // sustained chord (A minor triad), one slow gate per bar so bar five is audibly "the same chord, arriving"
    for (bar, _) in (0..BARS).enumerate() {
        let s = bar * 4 * fpb;
        for i in 0..4 * fpb { if s + i < n { let t = (s + i) as f64 / sr; let g = (i as f64 / (4 * fpb) as f64).min(1.0); let env = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * g).cos();
            let v: f64 = [220.0, 261.63, 329.63].iter().map(|f| (2.0 * std::f64::consts::PI * f * t).sin()).sum::<f64>() / 3.0; m[s + i] += (0.10 * env * v) as f32; } }
    }
    // one fixed gain for both versions (never per-version), so the shared arrival is not altered
    m.iter().flat_map(|x| { let y = (x * 0.55).clamp(-1.0, 1.0); [y, y] }).collect()
}

pub fn same_from_bar(a: &[f32], b: &[f32]) -> Option<usize> {
    if a.len() != b.len() { return None; }
    let fpb = frames_per_beat();
    let last = (0..a.len()).rev().find(|&i| a[i].to_bits() != b[i].to_bits());
    Some(last.map_or(0, |i| (i / 2) / (4 * fpb) + 1))
}

/// Writes both versions into `dir` (content-addressed names) and returns the manifest.
pub fn build(dir: &Path) -> Result<Manifest> {
    std::fs::create_dir_all(dir)?;
    let mut out = Vec::new();
    for (id, without) in [("kick_continues", &[][..]), ("kick_removed_bars_3_4", &REMOVED_BARS[..])] {
        let pcm = render(without);
        let bytes: Vec<u8> = pcm.iter().flat_map(|x| x.to_le_bytes()).collect();
        let key = crate::util::sha256_bytes(&bytes);
        let path = dir.join(format!("return-{}.wav", &key[..24]));
        if !path.exists() { let mut w = WavWriter::create(&path, RATE)?; w.write(&pcm)?; w.finish()?; }
        out.push(Version { id, path: path.to_string_lossy().into_owned(), cache_key: key, kicks: kick_events(without) });
    }
    let [a, b]: [Version; 2] = out.try_into().unwrap();
    Ok(Manifest {
        lesson_id: "return", bpm: BPM, bars: BARS, rate_hz: RATE, frames_per_bar: frames_per_beat() * 4, landing_frame: frames_per_beat() * 16,
        versions: [a, b],
        changed: "Eight kick events are removed across bars 3 and 4 in one version. Nothing else differs.",
        question: "Which return feels stronger?",
        objective_question: "Which version removes the kick for two bars?",
        explanation: "The low end thins out two bars before the new phrase. Both versions are the same waveform from bar 5 onward, so any difference in the arrival is down to what came before it.",
        limit: "A full-track low EQ cut would also remove the bass notes. Only a track with a separate kick can drop the kick alone. There is no correct preference; keeping the continuous version is a valid answer.",
        transfer: "On your own music, try a short low-EQ cut on the outgoing deck before the entry and compare it with leaving the lows alone.",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kick_events_are_exact() {
        assert_eq!(kick_events(&[]).len(), 32);
        let b = kick_events(&REMOVED_BARS);
        assert_eq!(b.len(), 24, "eight kick events removed");
        assert!(b.iter().all(|k| !REMOVED_BARS.contains(&k.bar)));
        assert_eq!(kick_events(&[])[5].frame, 5 * frames_per_beat());
    }

    #[test]
    fn identical_from_bar_five_and_deterministic() {
        let a = render(&[]);
        let b = render(&REMOVED_BARS);
        assert_eq!(a, render(&[]));
        assert_eq!(same_from_bar(&a, &b), Some(4), "the audio is the same from bar index 4 (bar five) onward");
        let fpb4 = frames_per_beat() * 4;
        assert!(a[..2 * 2 * fpb4] == b[..2 * 2 * fpb4], "bars 1-2 identical too");
        assert!(a.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
        // the removal really changes bars 3-4
        assert!(a[2 * 2 * fpb4..4 * 2 * fpb4] != b[2 * 2 * fpb4..4 * 2 * fpb4]);
    }
}
