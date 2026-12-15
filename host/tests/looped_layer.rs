//! A looped layer segment (`DeckSegment::repeats`, ADR-074) through the real engine core: the armed loop repeats exactly the
//! source bars on the sample clock and the segment ends at the planned frame. Reference: the same bars pre-tiled and played
//! straight through the same engine must give the same samples everywhere except in the short declick window at each wrap.
use std::collections::HashMap;
use std::f64::consts::PI;
use submotif_host::engine::{Grid, Pcm};
use submotif_host::error::Result;
use submotif_host::schedule::{self, DeckSegment, Loader, Schedule};

const SR: u32 = 44100;
/// one bar at 120 BPM
const BAR: usize = 88200;

/// 8 bars, every bar different: a tone of its own, a decaying click on each beat and a little noise.
fn source(bars: usize) -> Vec<f32> {
    let mut v = Vec::with_capacity(bars * BAR * 2);
    let mut rng = 12345u32;
    for i in 0..bars * BAR {
        let (bar, t) = (i / BAR, i as f64 / SR as f64);
        let f = 180.0 * (1.0 + 0.37 * bar as f64);
        let b = (i % (BAR / 4)) as f64 / SR as f64;
        rng = rng.wrapping_mul(1664525).wrapping_add(1013904223);
        let noise = ((rng >> 9) as f64 / (1u32 << 23) as f64 - 1.0) * 0.02;
        let x = 0.25 * (2.0 * PI * f * t).sin() + 0.2 * (-b * 40.0).exp() * (2.0 * PI * 900.0 * b).sin() + noise;
        v.push(x as f32);
        v.push((x * 0.9) as f32);
    }
    v
}

struct Src(Vec<f32>);
impl Loader for Src {
    fn load(&mut self, _id: &str) -> Result<(Pcm, Option<Grid>)> { Ok((Pcm::from_interleaved(&self.0, SR), None)) }
}

fn render(s: &Schedule, audio: Vec<f32>) -> Vec<f32> {
    let mut out = Vec::new();
    schedule::render_stream(s, &mut Src(audio), 0, s.total_frames, 0, &mut |b| { out.extend_from_slice(b); Ok(()) }, &|| false).unwrap();
    out
}

fn segment(source_start: f64, source_end: f64, repeats: u32, rate: f64, fs: f64) -> DeckSegment {
    let out_start = 5000; // not on a render-block edge
    let out_len = ((source_end - source_start) * repeats as f64 / rate * fs / SR as f64).round() as i64;
    DeckSegment { id: "l0".into(), deck: 2, asset_id: "a".into(), source_start, source_end, source_rate: SR as f64, out_start, out_end: out_start + out_len, rate, rate_steps: vec![], repeats }
}

#[test]
fn a_looped_segment_equals_the_tiled_bars_except_in_the_declick_window_at_each_wrap() {
    let all = source(8);
    let repeats = 4u32;
    for (rate, fs) in [(1.0, 44100.0), (1.02, 48000.0)] {
        // loop = source bars 1..3 (two bars), held for `repeats` passes
        let (a, b) = ((BAR) as f64, (3 * BAR) as f64);
        let looped = segment(a, b, repeats, rate, fs);
        // reference: bars 1..3 tiled `repeats` times, played straight (same rate, same engine, same output frames)
        let one = &all[BAR * 2..3 * BAR * 2];
        let tiled: Vec<f32> = (0..repeats).flat_map(|_| one.iter().copied()).collect();
        let reference = segment(0.0, (2 * BAR * repeats as usize) as f64, 1, rate, fs);
        assert_eq!(looped.out_end, reference.out_end, "same planned length");
        let sched = |g: &DeckSegment| Schedule { rate_hz: fs as u32, total_frames: g.out_end + 2000, segments: vec![g.clone()], automation: vec![] };
        let (sl, sr) = (sched(&looped), sched(&reference));
        let frames: HashMap<String, f64> = HashMap::from([("a".to_string(), (8 * BAR) as f64)]);
        let issues = schedule::validate(&sl, &frames, 0.06, 4);
        assert!(!schedule::has_errors(&issues), "{issues:?}");
        let (ol, or) = (render(&sl, all.clone()), render(&sr, tiled));
        assert_eq!(ol.len(), or.len());
        // wraps in output frames
        let period = (b - a) / rate * fs / SR as f64;
        let wraps: Vec<f64> = (1..repeats).map(|k| looped.out_start as f64 + k as f64 * period).collect();
        // the wrap is a ~2 ms crossfade; the channel filters then ring on the step between bars (decayed below 1e-4 within 1000 frames)
        let near = |f: usize| wraps.iter().any(|w| (f as f64) >= w - 64.0 && (f as f64) < w + 1000.0);
        let (mut worst_out, mut worst_in, mut energy) = (0f32, 0f32, 0f64);
        // up to the planned end (the last frames differ only because the reference's interpolation kernel runs off the end of its own audio)
        for f in 0..looped.out_end as usize - 64 {
            let d = (ol[f * 2] - or[f * 2]).abs().max((ol[f * 2 + 1] - or[f * 2 + 1]).abs());
            if near(f) { worst_in = worst_in.max(d); } else { worst_out = worst_out.max(d); }
            energy += (or[f * 2] as f64).powi(2);
        }
        let rms = (energy / (looped.out_end - 64) as f64).sqrt();
        eprintln!("rate {rate} at {fs} Hz: period {period:.3} frames, wraps {:?}; max |loop − tiled| outside the wrap windows {worst_out:.2e}, inside {worst_in:.2e} (signal rms {rms:.3})", wraps.iter().map(|w| w.round() as i64).collect::<Vec<_>>());
        assert!(rms > 0.05, "the reference carries audio");
        assert!(worst_out < 1e-4, "the loop repeats exactly the tiled bars away from the wraps: {worst_out}");
        assert!(worst_in < 0.5, "the wrap only differs inside the declick window and stays small: {worst_in}");
        // the segment ends where planned: silence after out_end (deck paused), and no audio before out_start
        let silent = |from: usize, to: usize| ol[from * 2..to * 2].iter().all(|x| x.abs() < 1e-3);
        assert!(silent(0, looped.out_start as usize - 1) && silent(looped.out_end as usize + 600, ol.len() / 2), "nothing outside the segment");
        assert!(!silent(looped.out_end as usize - 5000, looped.out_end as usize - 100), "audio right up to the end");
    }
}
