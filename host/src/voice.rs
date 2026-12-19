//! Spoken requests (ADR-068): turns one push-to-talk capture into a short 16 kHz mono PCM16 WAV for a
//! speech-understanding model. Runs on a host thread after release, never in an audio callback.
//! Nothing is written to disk; the samples are dropped after the request.
use crate::error::{HostError, Result};

/// Longest utterance accepted (also the capture ring length).
pub const MAX_SECONDS: u32 = 20;
pub const TARGET_RATE: u32 = 16_000;
/// Level a 30 ms frame must reach to count as voiced (dBFS RMS).
const VOICED_DBFS: f64 = -45.0;
/// Voiced time needed before anything is sent.
const MIN_VOICED_S: f64 = 0.25;

#[derive(Debug, Clone)]
pub struct Utterance { pub wav: Vec<u8>, pub seconds: f64, pub peak_dbfs: f64, pub voiced_seconds: f64, pub truncated: bool }

/// Band-limited resampling (Blackman-windowed sinc, cutoff 0.45 × the lower rate).
pub fn resample(x: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || x.is_empty() { return x.to_vec(); }
    const HALF: isize = 24;
    let ratio = from as f64 / to as f64;
    let cutoff = 0.45 * (to.min(from) as f64) / from as f64; // cycles per input sample
    let n_out = ((x.len() as f64) / ratio).floor() as usize;
    let mut out = Vec::with_capacity(n_out);
    for n in 0..n_out {
        let t = n as f64 * ratio;
        let c = t.floor() as isize;
        let (mut acc, mut norm) = (0.0f64, 0.0f64);
        for k in (c - HALF + 1)..=(c + HALF) {
            let d = t - k as f64;
            let w = {
                let u = (d / HALF as f64 + 1.0) * 0.5; // 0..1 across the window
                if !(0.0..=1.0).contains(&u) { 0.0 } else { 0.42 - 0.5 * (2.0 * std::f64::consts::PI * u).cos() + 0.08 * (4.0 * std::f64::consts::PI * u).cos() }
            };
            let s = if d.abs() < 1e-12 { 2.0 * cutoff } else { (2.0 * std::f64::consts::PI * cutoff * d).sin() / (std::f64::consts::PI * d) };
            let h = s * w;
            norm += h;
            if k >= 0 && (k as usize) < x.len() { acc += h * x[k as usize] as f64; }
        }
        out.push(if norm.abs() > 1e-12 { (acc / norm) as f32 } else { 0.0 });
    }
    out
}

/// 16-bit little-endian PCM WAV (mono).
pub fn wav_pcm16(x: &[f32], rate: u32) -> Vec<u8> {
    let data_len = (x.len() * 2) as u32;
    let mut b = Vec::with_capacity(44 + data_len as usize);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + data_len).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes()); // PCM
    b.extend_from_slice(&1u16.to_le_bytes()); // mono
    b.extend_from_slice(&rate.to_le_bytes());
    b.extend_from_slice(&(rate * 2).to_le_bytes());
    b.extend_from_slice(&2u16.to_le_bytes());
    b.extend_from_slice(&16u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data_len.to_le_bytes());
    for &s in x {
        let v = (s.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        b.extend_from_slice(&v.to_le_bytes());
    }
    b
}

fn db(x: f64) -> f64 { if x > 0.0 { 20.0 * x.log10() } else { -200.0 } }

/// Checks and converts one capture. Refuses (without sending anything) when nothing was said.
pub fn prepare(samples: &[f32], rate: u32, dropped: u64) -> Result<Utterance> {
    if rate < 8_000 || rate > 384_000 { return Err(HostError::invalid("unsupported input sample rate")); }
    if samples.iter().any(|s| !s.is_finite()) { return Err(HostError::invalid("the input device delivered invalid samples")); }
    let max = (rate * MAX_SECONDS) as usize;
    let truncated = samples.len() > max || dropped > 0;
    let x = &samples[..samples.len().min(max)];
    let frame = (rate as f64 * 0.03) as usize;
    let voiced_frames = x.chunks(frame.max(1)).filter(|c| {
        let rms = (c.iter().map(|&v| (v as f64) * (v as f64)).sum::<f64>() / c.len() as f64).sqrt();
        db(rms) > VOICED_DBFS
    }).count();
    let voiced_seconds = voiced_frames as f64 * frame as f64 / rate as f64;
    let peak = x.iter().fold(0f32, |m, v| m.max(v.abs())) as f64;
    if voiced_seconds < MIN_VOICED_S {
        return Err(HostError::new("no_speech", "I didn't hear a request. Check the input device in Settings, hold the Talk button while you speak, and try again."));
    }
    let y = resample(x, rate, TARGET_RATE);
    Ok(Utterance { seconds: y.len() as f64 / TARGET_RATE as f64, wav: wav_pcm16(&y, TARGET_RATE), peak_dbfs: db(peak), voiced_seconds, truncated })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tone(hz: f64, rate: u32, secs: f64, amp: f32) -> Vec<f32> {
        (0..(rate as f64 * secs) as usize).map(|i| amp * (2.0 * std::f64::consts::PI * hz * i as f64 / rate as f64).sin() as f32).collect()
    }
    fn rms(x: &[f32]) -> f64 { (x.iter().map(|&v| (v as f64).powi(2)).sum::<f64>() / x.len() as f64).sqrt() }

    #[test]
    fn resamples_44k1_and_48k_without_aliasing() {
        for rate in [44_100u32, 48_000] {
            let pass = resample(&tone(1000.0, rate, 1.0, 0.5), rate, TARGET_RATE);
            assert!((pass.len() as i64 - 16_000).abs() <= 1, "{rate}: {} samples", pass.len());
            let mid = &pass[1000..15_000];
            let crossings = mid.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count() as f64 / (mid.len() as f64 / 16_000.0);
            assert!((crossings - 1000.0).abs() < 2.0, "{rate}: frequency {crossings}");
            assert!((rms(mid) - 0.5 / 2f64.sqrt()).abs() < 0.01, "{rate}: passband level {}", rms(mid));
            // 11 kHz would fold to 5 kHz at 16 kHz; it must be removed
            let stop = resample(&tone(11_000.0, rate, 1.0, 0.5), rate, TARGET_RATE);
            assert!(db(rms(&stop[1000..15_000])) < -50.0, "{rate}: alias {:.1} dB", db(rms(&stop[1000..15_000])));
        }
    }

    #[test]
    fn utterance_bounds_and_wav() {
        assert_eq!(prepare(&vec![0.0; 48_000 * 2], 48_000, 0).unwrap_err().code, "no_speech", "silence is never sent");
        let u = prepare(&tone(300.0, 48_000, 25.0, 0.2), 48_000, 0).unwrap();
        assert!(u.truncated && (u.seconds - 20.0).abs() < 0.01, "{} s", u.seconds);
        assert_eq!(&u.wav[..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(u.wav[24..28].try_into().unwrap()), 16_000);
        assert_eq!(u.wav.len(), 44 + 20 * 16_000 * 2);
        assert!(prepare(&[f32::NAN; 100], 48_000, 0).is_err());
    }
}
