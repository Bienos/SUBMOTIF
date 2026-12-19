//! "Keep the landing" (Set Maker research spec, packages 3-5): hold the arrival of a bass exchange fixed,
//! render two approaches to it, and report exactly which controls differ and whether the audio after the
//! change is bit-for-bit (within tolerance) the same. Variant A is the scheduled exchange; variant B only moves
//! the *outgoing* low-EQ ramp earlier and holds its final value. Nothing here commits an edit: the caller
//! applies a chosen variant through the normal project revision path.
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::schedule::{self, Control, Schedule};
use crate::transitions::{self, DbLoader, Metrics, Proposal, Recipe};

/// Maximum per-sample difference still treated as "the same audio" (about -80 dBFS).
pub const SAME_TOLERANCE: f32 = 1e-4;
/// The incoming low ramp and the filter state need a moment to settle after the outgoing ramp ends.
const SETTLE_BEATS: i64 = 2;

#[derive(Debug, Clone, Serialize)]
pub struct Variant { pub variant_id: &'static str, pub path: String, pub cache_key: String, pub gain_db: f64, pub metrics: Metrics }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ChangedControl { pub owner: String, pub control: &'static str, pub deck: u16, pub from_frame: i64, pub to_frame: i64, pub baseline_from_frame: i64, pub baseline_to_frame: i64 }

#[derive(Debug, Clone, Serialize)]
pub struct Comparison {
    pub landing_frame: i64,
    pub rate_hz: u32,
    pub advance_beats: u32,
    pub versions: [Variant; 2],
    pub changed_controls: Vec<ChangedControl>,
    /// first output frame from which the two renders stay identical to the end (within tolerance)
    pub same_from_frame: Option<i64>,
    pub same_suffix: bool,
    pub warnings: Vec<String>,
}

/// Moves every outgoing (deck 0) low-EQ event of the exchange `advance` frames earlier. Returns the changed span
/// (baseline_from, baseline_to, new_from, new_to) or an error when the move would leave the overlap.
pub fn advance_outgoing_low(s: &mut Schedule, window: (i64, i64), advance: i64) -> Result<(i64, i64, i64, i64)> {
    if advance <= 0 { return Err(HostError::invalid("advance must be positive")); }
    let idx: Vec<usize> = s.automation.iter().enumerate()
        .filter(|(_, e)| e.target == 0 && e.control == Control::EqLo && e.owner == "t").map(|(i, _)| i).collect();
    let (Some(f0), Some(f1)) = (idx.iter().map(|&i| s.automation[i].frame).min(), idx.iter().map(|&i| s.automation[i].frame).max())
        else { return Err(HostError::invalid("no outgoing low-EQ exchange found")) };
    if f0 - advance < window.0 { return Err(HostError::invalid("the earlier low exit would start before the overlap; choose fewer beats")); }
    for i in idx { s.automation[i].frame -= advance; }
    // deterministic order: stable by frame
    s.automation.sort_by_key(|e| e.frame);
    Ok((f0, f1, f0 - advance, f1 - advance))
}

/// Builds the two schedules for one bass-exchange proposal. `advance_beats` is 4 or 8.
pub fn variants(a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32, advance_beats: u32) -> Result<(Schedule, Schedule, (i64, i64), Vec<ChangedControl>, i64, i64)> {
    if p.junction.recipe != Recipe::BassSwap { return Err(HostError::invalid("only a two-deck bass exchange can be compared in this version")); }
    if !matches!(advance_beats, 4 | 8) { return Err(HostError::invalid("advance must be 4 or 8 beats")); }
    let (base, ov) = transitions::preview_schedule(a, b, p, fs, 8, 8)?;
    let beat = (ov.1 - ov.0) / (4 * p.junction.overlap_bars as i64);
    let mut earlier = base.clone();
    let (b0, b1, n0, n1) = advance_outgoing_low(&mut earlier, ov, advance_beats as i64 * beat)?;
    let changed = vec![ChangedControl { owner: "t".into(), control: "eq_lo", deck: 0, from_frame: n0, to_frame: n1, baseline_from_frame: b0, baseline_to_frame: b1 }];
    Ok((base, earlier, ov, changed, b0, beat))
}

fn render(db: &Mutex<Db>, cache_dir: &Path, a: &TrackModel, b: &TrackModel, s: &Schedule, ov: (i64, i64), bars: u32, align: Option<f64>) -> Result<(String, String, Vec<f32>, Metrics)> {
    let frames: HashMap<String, f64> = [(a.id.clone(), a.frames), (b.id.clone(), b.frames)].into();
    let issues = schedule::validate(s, &frames, 0.16, 2);
    if schedule::has_errors(&issues) { return Err(HostError::invalid(issues.iter().map(|i| i.message.clone()).collect::<Vec<_>>().join("; "))); }
    let key_doc = serde_json::json!({ "schedule": serde_json::to_value(s).unwrap(), "assets": [&a.sha256, &b.sha256],
        "grids": [&a.grid_id, &b.grid_id], "engine": crate::engine::engine_version(), "format": "wav24" });
    let key = crate::util::sha256_bytes(crate::util::canonical_json(&key_doc).as_bytes());
    std::fs::create_dir_all(cache_dir)?;
    let path = cache_dir.join(format!("{}.wav", &key[..24]));
    let mut loader = DbLoader { db, models: [(a.id.clone(), a.clone()), (b.id.clone(), b.clone())].into() };
    let mut all: Vec<f32> = Vec::with_capacity(s.total_frames as usize * 2);
    schedule::render_stream(s, &mut loader, 0, s.total_frames, 0, &mut |x: &[f32]| { all.extend_from_slice(x); Ok(()) }, &|| false)?;
    if !path.exists() {
        let mut w = schedule::WavWriter::create(&path, s.rate_hz)?;
        w.write(&all)?;
        w.finish()?;
    }
    let m = transitions::measure(&all, s.rate_hz as f64, ov.0, ov.1, (ov.1 - ov.0) as f64 / bars as f64, align);
    Ok((path.to_string_lossy().into_owned(), key, all, m))
}

/// First frame from which interleaved stereo buffers `x` and `y` agree (within tolerance) until the end.
pub fn same_from(x: &[f32], y: &[f32]) -> Option<i64> {
    let n = x.len().min(y.len());
    if x.len() != y.len() { return None; }
    let mut last_diff: Option<usize> = None;
    for i in (0..n).rev() { if !((x[i] - y[i]).abs() <= SAME_TOLERANCE) { last_diff = Some(i); break; } }
    Some(match last_diff { Some(i) => (i / 2) as i64 + 1, None => 0 })
}

/// Renders both approaches with the identical incoming cue, pre-roll and gain (no loudness matching, so the shared
/// arrival is not altered) and reports what changed.
pub fn compare(db: &Mutex<Db>, cache_dir: &Path, a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32, advance_beats: u32) -> Result<Comparison> {
    let (sa, sb, ov, changed, landing, beat) = variants(a, b, p, fs, advance_beats)?;
    let n = p.junction.overlap_bars;
    let (pa, ka, xa, ma) = render(db, cache_dir, a, b, &sa, ov, n, p.estimate.alignment_p95_ms)?;
    let (pb, kb, xb, mb) = render(db, cache_dir, a, b, &sb, ov, n, p.estimate.alignment_p95_ms)?;
    let sf = same_from(&xa, &xb);
    let same_suffix = sf.map_or(false, |f| f <= landing + (1 + SETTLE_BEATS) * beat);
    let mut warnings = Vec::new();
    if !same_suffix {
        warnings.push(match sf {
            Some(f) => format!("Same incoming cue, different approach: the renders keep differing until frame {f} ({:.1} s after the landing).", (f - landing) as f64 / fs as f64),
            None => "The renders have different lengths; identity of the arrival could not be checked.".into(),
        });
    }
    Ok(Comparison {
        landing_frame: landing, rate_hz: fs, advance_beats,
        versions: [
            Variant { variant_id: "scheduled", path: pa, cache_key: ka, gain_db: 0.0, metrics: ma },
            Variant { variant_id: "earlier_low_exit", path: pb, cache_key: kb, gain_db: 0.0, metrics: mb },
        ],
        changed_controls: changed, same_from_frame: sf, same_suffix, warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schedule::{set, Automation};

    fn sched() -> Schedule {
        let mut auto: Vec<Automation> = Vec::new();
        for f in [1000, 1100, 1200] { set(&mut auto, "t", 0, Control::EqLo, f, 0.0); }
        set(&mut auto, "t", 1, Control::EqLo, 1000, -80.0);
        set(&mut auto, "t", 0, Control::Fader, 1500, 0.5);
        Schedule { rate_hz: 48000, total_frames: 4000, segments: vec![], automation: auto }
    }

    #[test]
    fn only_outgoing_low_moves() {
        let mut s = sched();
        let before = s.automation.clone();
        let r = advance_outgoing_low(&mut s, (0, 3000), 400).unwrap();
        assert_eq!(r, (1000, 1200, 600, 800));
        let moved = |e: &Automation| e.target == 0 && e.control == Control::EqLo;
        assert!(s.automation.iter().filter(|e| moved(e)).all(|e| (600..=800).contains(&e.frame)));
        // incoming ramp and unrelated controls untouched
        for e in before.iter().filter(|e| !moved(e)) { assert!(s.automation.contains(e)); }
        assert_eq!(s.automation.len(), before.len());
        assert!(s.automation.windows(2).all(|w| w[0].frame <= w[1].frame));
    }

    #[test]
    fn rejects_moves_outside_the_overlap() {
        assert!(advance_outgoing_low(&mut sched(), (900, 3000), 400).is_err());
        assert!(advance_outgoing_low(&mut sched(), (0, 3000), 0).is_err());
        let mut none = sched();
        none.automation.retain(|e| e.control != Control::EqLo);
        assert!(advance_outgoing_low(&mut none, (0, 3000), 10).is_err());
    }

    #[test]
    fn suffix_identity_scan() {
        let x = vec![0.0f32; 20];
        let mut y = x.clone();
        assert_eq!(same_from(&x, &y), Some(0));
        y[6] = 0.5; // frame 3 differs
        assert_eq!(same_from(&x, &y), Some(4));
        y[19] = 0.5;
        assert_eq!(same_from(&x, &y), Some(10));
        assert_eq!(same_from(&x, &y[..18]), None);
        let mut z = x.clone(); z[2] = f32::NAN;
        assert_eq!(same_from(&x, &z), Some(2), "nonfinite counts as different");
    }
}
