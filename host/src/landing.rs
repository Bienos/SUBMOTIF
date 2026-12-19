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

/// Techniques whose handover is driven by an outgoing low-EQ ramp that can start earlier.
pub const EDITABLE: [Recipe; 4] = [Recipe::BassSwap, Recipe::Blend, Recipe::PercussionFirst, Recipe::Breakdown];

/// Maximum per-sample difference still treated as "the same audio" (about -80 dBFS).
pub const SAME_TOLERANCE: f32 = 1e-4;
/// The incoming low ramp and the filter state need a moment to settle after the outgoing ramp ends.
const SETTLE_BEATS: i64 = 2;

/// "context": both takes at one common gain (the shared arrival stays bit-identical).
/// "level_matched": take B is gained to the RMS of take A for a fair preference listen; the arrival then differs by
/// that gain, which is disclosed. Never committed to the schedule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Mode { #[default] Context, LevelMatched }

/// RMS in dBFS of interleaved samples (nonfinite ignored). None when silent or too sparse to match.
pub fn rms_db(x: &[f32]) -> Option<f64> {
    let (mut e, mut n) = (0f64, 0usize);
    for &v in x { if v.is_finite() { e += (v as f64) * (v as f64); n += 1; } }
    if n == 0 { return None; }
    let db = 10.0 * (e / n as f64 + 1e-20).log10();
    (db > -60.0).then_some(db)
}

fn peak(x: &[f32]) -> f64 { x.iter().filter(|v| v.is_finite()).fold(0f32, |a, v| a.max(v.abs())) as f64 }

/// Gains (dB) for takes A and B. Matching raises or lowers B toward A (at most ±6 dB) and lowers both together if
/// either would exceed -1 dBFS. Returns the gains plus a disclosure when matching could not be applied.
pub fn match_gains(xa: &[f32], xb: &[f32], mode: Mode) -> (f64, f64, Option<String>) {
    if mode == Mode::Context { return (0.0, 0.0, None); }
    let (Some(ra), Some(rb)) = (rms_db(xa), rms_db(xb)) else { return (0.0, 0.0, Some("Level matching was skipped because one take is too quiet to measure: the takes are unmatched.".into())) };
    let want = (ra - rb).clamp(-6.0, 6.0);
    let top = |p: f64, g: f64| 20.0 * (p.max(1e-9)).log10() + g;
    let over = top(peak(xa), 0.0).max(top(peak(xb), want)) - (-1.0);
    let cut = if over > 0.0 { -over } else { 0.0 };
    let note = format!("Level-matched by RMS: take B {:+.1} dB relative to the scheduled take{}. The shared arrival now differs by that gain. This is RMS, not a BS.1770 loudness measurement.", want, if cut < 0.0 { format!(", both lowered {:.1} dB for headroom", -cut) } else { String::new() });
    (cut, want + cut, Some(note))
}

/// Writes (or reuses) a gained copy of a render. Gain 0 returns the original file.
fn gained(cache_dir: &Path, path: &str, key: &str, x: &[f32], rate: u32, gain_db: f64) -> Result<(String, String)> {
    if gain_db.abs() < 1e-9 { return Ok((path.to_string(), key.to_string())); }
    let k = crate::util::sha256_bytes(format!("{key}|gain|{gain_db:.3}").as_bytes());
    let p = cache_dir.join(format!("{}.wav", &k[..24]));
    if !p.exists() {
        let g = 10f32.powf(gain_db as f32 / 20.0);
        let y: Vec<f32> = x.iter().map(|v| v * g).collect();
        let mut w = schedule::WavWriter::create(&p, rate)?;
        w.write(&y)?;
        w.finish()?;
    }
    Ok((p.to_string_lossy().into_owned(), k))
}

#[derive(Debug, Clone, Serialize)]
pub struct Variant { pub variant_id: &'static str, pub path: String, pub cache_key: String, pub gain_db: f64, pub metrics: Metrics }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ChangedControl { pub owner: String, pub control: &'static str, pub deck: u16, pub from_frame: i64, pub to_frame: i64, pub baseline_from_frame: i64, pub baseline_to_frame: i64 }

#[derive(Debug, Clone, Serialize)]
pub struct Comparison {
    pub landing_frame: i64,
    pub rate_hz: u32,
    pub advance_beats: u32,
    pub mode: Mode,
    /// first output frame of the rendered window (the saved-set comparison renders a window, not the whole set)
    pub window_start_frame: i64,
    pub versions: [Variant; 2],
    pub changed_controls: Vec<ChangedControl>,
    /// first output frame from which the two renders stay identical to the end (within tolerance)
    pub same_from_frame: Option<i64>,
    pub same_suffix: bool,
    pub warnings: Vec<String>,
}

/// Moves every outgoing (deck 0) low-EQ event of the exchange `advance` frames earlier. Returns the changed span
/// (baseline_from, baseline_to, new_from, new_to) or an error when the move would leave the overlap.
pub fn advance_outgoing_low(s: &mut Schedule, owner: &str, deck: u16, window: (i64, i64), advance: i64) -> Result<(i64, i64, i64, i64)> {
    if advance <= 0 { return Err(HostError::invalid("advance must be positive")); }
    let idx: Vec<usize> = s.automation.iter().enumerate()
        .filter(|(_, e)| e.target == deck && e.control == Control::EqLo && e.owner == owner).map(|(i, _)| i).collect();
    let (Some(f0), Some(f1)) = (idx.iter().map(|&i| s.automation[i].frame).min(), idx.iter().map(|&i| s.automation[i].frame).max())
        else { return Err(HostError::invalid("no outgoing low-EQ exchange found")) };
    if f0 - advance < window.0 { return Err(HostError::invalid("the earlier low exit would start before the overlap; choose fewer beats")); }
    // Shifted in place: relative order inside every owner's event list is unchanged, so no other owner's
    // protected hash can move.
    for i in idx { s.automation[i].frame -= advance; }
    Ok((f0, f1, f0 - advance, f1 - advance))
}

/// Builds the two schedules for one bass-exchange proposal. `advance_beats` is 4 or 8.
pub fn variants(a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32, advance_beats: u32) -> Result<(Schedule, Schedule, (i64, i64), Vec<ChangedControl>, i64, i64)> {
    if !EDITABLE.contains(&p.junction.recipe) { return Err(HostError::invalid("this technique moves a shared filter, not the outgoing low EQ, so the earlier low exit does not apply")); }
    if !matches!(advance_beats, 4 | 8) { return Err(HostError::invalid("advance must be 4 or 8 beats")); }
    let (base, ov) = transitions::preview_schedule(a, b, p, fs, 8, 8)?;
    let beat = (ov.1 - ov.0) / (4 * p.junction.overlap_bars as i64);
    let mut earlier = base.clone();
    let (b0, b1, n0, n1) = advance_outgoing_low(&mut earlier, "t", 0, ov, advance_beats as i64 * beat)?;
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
pub fn compare(db: &Mutex<Db>, cache_dir: &Path, a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32, advance_beats: u32, mode: Mode) -> Result<Comparison> {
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
    let (ga, gb, note) = match_gains(&xa, &xb, mode);
    warnings.extend(note);
    let (pa, ka) = gained(cache_dir, &pa, &ka, &xa, fs, ga)?;
    let (pb, kb) = gained(cache_dir, &pb, &kb, &xb, fs, gb)?;
    Ok(Comparison {
        landing_frame: landing, rate_hz: fs, advance_beats, mode, window_start_frame: 0,
        versions: [
            Variant { variant_id: "scheduled", path: pa, cache_key: ka, gain_db: ga, metrics: ma },
            Variant { variant_id: "earlier_low_exit", path: pb, cache_key: kb, gain_db: gb, metrics: mb },
        ],
        changed_controls: changed, same_from_frame: sf, same_suffix, warnings,
    })
}

// ------------------------------------------------------------------ saved sets

use crate::project::{self, Snapshot};

/// The edit applied to a saved snapshot, rebuilt on the host from (placement, beats) only.
#[derive(Debug, Clone)]
pub struct SavedEdit { pub snapshot: Snapshot, pub changed: Vec<ChangedControl>, pub landing_frame: i64, pub overlap: (i64, i64), pub bars: u32, pub beat: i64 }

/// Applies "outgoing low EQ leaves `advance_beats` earlier" to the bass exchange that brings placement
/// `placement_id` in. Pure: nothing is stored. Refuses anything it cannot describe exactly.
pub fn edit_saved(snap: &Snapshot, placement_id: &str, advance_beats: u32) -> Result<SavedEdit> {
    if !matches!(advance_beats, 4 | 8) { return Err(HostError::invalid("advance must be 4 or 8 beats")); }
    let k = snap.placements.iter().position(|p| p.id == placement_id).ok_or_else(|| HostError::not_found("placement"))?;
    if k == 0 { return Err(HostError::invalid("the opening track has no incoming transition")); }
    let j = snap.placements[k].junction.ok_or_else(|| HostError::invalid("placement has no incoming transition"))?;
    if !EDITABLE.contains(&j.recipe) { return Err(HostError::invalid("this technique moves a shared filter, not the outgoing low EQ, so the earlier low exit does not apply")); }
    if snap.generator.get("landing_edits").and_then(|m| m.get(placement_id)).is_some() {
        return Err(HostError::conflict("this transition already has an earlier low exit applied; undo it before choosing a different one"));
    }
    let prev = &snap.placements[k - 1];
    for l in &snap.locks {
        if l.placement_ids.iter().any(|id| id == placement_id || *id == prev.id) {
            return Err(HostError::conflict("this transition touches a locked track; unlock it explicitly before changing the transition"));
        }
    }
    let seg = |id: &str| snap.schedule.segments.iter().find(|g| g.id == id).ok_or_else(|| HostError::invalid(format!("schedule has no segment {id}")));
    let (outg, inc) = (seg(&prev.id)?, seg(placement_id)?);
    if snap.schedule.segments.iter().any(|g| g.id != prev.id && g.id != placement_id && g.deck == outg.deck && g.out_start < inc.out_start && g.out_end > inc.out_start) {
        return Err(HostError::invalid("another layer shares the outgoing deck during this exchange"));
    }
    let ov = (inc.out_start, outg.out_end);
    let n = j.overlap_bars as i64;
    if ov.1 <= ov.0 || n == 0 { return Err(HostError::invalid("transition window is empty")); }
    let beat = (ov.1 - ov.0) / (4 * n);
    let mut out = snap.clone();
    let (b0, b1, n0, n1) = advance_outgoing_low(&mut out.schedule, &format!("t{k}"), outg.deck, ov, advance_beats as i64 * beat)?;
    out.render_status = "estimated".into();
    if !out.generator.is_object() { out.generator = serde_json::json!({}); }
    out.generator.as_object_mut().unwrap().entry("landing_edits").or_insert_with(|| serde_json::json!({})).as_object_mut().unwrap().insert(placement_id.into(), advance_beats.into());
    let changed = vec![ChangedControl { owner: format!("t{k}"), control: "eq_lo", deck: outg.deck, from_frame: n0, to_frame: n1, baseline_from_frame: b0, baseline_to_frame: b1 }];
    Ok(SavedEdit { snapshot: out, changed, landing_frame: b0, overlap: ov, bars: j.overlap_bars, beat })
}

pub(crate) fn validate_snapshot(s: &Snapshot, models: &[TrackModel]) -> Result<()> {
    let frames: HashMap<String, f64> = models.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let max_rate = s.brief.as_ref().map(|b| b.max_rate_change).unwrap_or(0.08);
    let decks = s.schedule.segments.iter().map(|g| g.deck as usize + 1).max().unwrap_or(2).clamp(2, 4);
    let issues = schedule::validate(&s.schedule, &frames, max_rate, decks);
    if schedule::has_errors(&issues) { return Err(HostError::invalid(format!("schedule invalid: {}", issues[0].message))); }
    Ok(())
}

/// Renders the saved set and the edited set over the same window around the landing (with pre-roll so EQ and
/// delay history match a full render) and reports what differs. Never stores anything.
pub fn compare_saved(db: &Mutex<Db>, cache_dir: &Path, snap: &Snapshot, models: &[TrackModel], placement_id: &str, advance_beats: u32, mode: Mode) -> Result<Comparison> {
    let edit = edit_saved(snap, placement_id, advance_beats)?;
    validate_snapshot(&edit.snapshot, models)?;
    let fs = snap.schedule.rate_hz;
    let bar = edit.beat * 4;
    let w0 = (edit.overlap.0 - 8 * bar).max(0);
    let w1 = (edit.overlap.1 + 8 * bar).min(snap.schedule.total_frames);
    let preroll = 8 * bar;
    let used: Vec<&TrackModel> = models.iter().filter(|m| snap.schedule.segments.iter().any(|g| g.asset_id == m.id)).collect();
    let one = |sched: &Schedule| -> Result<(String, String, Vec<f32>, Metrics)> {
        let key_doc = serde_json::json!({ "schedule": serde_json::to_value(sched).unwrap(), "window": [w0, w1], "preroll": preroll,
            "assets": used.iter().map(|m| &m.sha256).collect::<Vec<_>>(), "engine": crate::engine::engine_version(), "format": "wav24" });
        let key = crate::util::sha256_bytes(crate::util::canonical_json(&key_doc).as_bytes());
        std::fs::create_dir_all(cache_dir)?;
        let path = cache_dir.join(format!("{}.wav", &key[..24]));
        let mut loader = DbLoader { db, models: used.iter().map(|m| (m.id.clone(), (*m).clone())).collect() };
        let mut all: Vec<f32> = Vec::new();
        schedule::render_stream(sched, &mut loader, w0, w1, preroll, &mut |x: &[f32]| { all.extend_from_slice(x); Ok(()) }, &|| false)?;
        if !path.exists() { let mut w = schedule::WavWriter::create(&path, fs)?; w.write(&all)?; w.finish()?; }
        let m = transitions::measure(&all, fs as f64, edit.overlap.0 - w0, edit.overlap.1 - w0, bar as f64, None);
        Ok((path.to_string_lossy().into_owned(), key, all, m))
    };
    let (pa, ka, xa, ma) = one(&snap.schedule)?;
    let (pb, kb, xb, mb) = one(&edit.snapshot.schedule)?;
    let sf = same_from(&xa, &xb).map(|f| f + w0);
    let same_suffix = sf.map_or(false, |f| f <= edit.landing_frame + (1 + SETTLE_BEATS) * edit.beat);
    let mut warnings = Vec::new();
    if !same_suffix {
        warnings.push(match sf {
            Some(f) => format!("Same incoming cue, different approach: the renders keep differing until frame {f} ({:.1} s after the landing).", (f - edit.landing_frame) as f64 / fs as f64),
            None => "The renders have different lengths; identity of the arrival could not be checked.".into(),
        });
    }
    let (ga, gb, note) = match_gains(&xa, &xb, mode);
    warnings.extend(note);
    let (pa, ka) = gained(cache_dir, &pa, &ka, &xa, fs, ga)?;
    let (pb, kb) = gained(cache_dir, &pb, &kb, &xb, fs, gb)?;
    Ok(Comparison {
        landing_frame: edit.landing_frame, rate_hz: fs, advance_beats, mode, window_start_frame: w0,
        versions: [
            Variant { variant_id: "scheduled", path: pa, cache_key: ka, gain_db: ga, metrics: ma },
            Variant { variant_id: "earlier_low_exit", path: pb, cache_key: kb, gain_db: gb, metrics: mb },
        ],
        changed_controls: edit.changed, same_from_frame: sf, same_suffix, warnings,
    })
}

/// Keep the edited approach: recompute the edit on the host from the *current* head, validate, and commit one
/// new revision through the normal compare-and-swap (so stale views and lock changes are rejected). Undo is the
/// ordinary project undo. Returns the new revision id.
pub fn keep(db: &Db, models: &[TrackModel], project_id: &str, base_rev: &str, placement_id: &str, advance_beats: u32) -> Result<String> {
    let (head, snap) = project::head(db, project_id)?;
    if head != base_rev { return Err(HostError::conflict("project changed since this comparison was made; compare again")); }
    for p in snap.placements.iter() {
        let m = models.iter().find(|t| t.id == p.asset_id).ok_or_else(|| HostError::unavailable(format!("'{}' is not available", p.title)))?;
        if !p.sha256.is_empty() && m.sha256 != p.sha256 { return Err(HostError::conflict(format!("'{}' changed since planning", p.title))); }
    }
    let edit = edit_saved(&snap, placement_id, advance_beats)?;
    validate_snapshot(&edit.snapshot, models)?;
    project::commit(db, project_id, Some(base_rev), &edit.snapshot, "user", &format!("keep_landing {placement_id} low exit {advance_beats} beats earlier"))
}

// ------------------------------------------------------------------ transfer to the user's own music

#[derive(Debug, Clone, Serialize)]
pub struct TransferCandidate {
    pub from_id: String, pub to_id: String, pub from_title: String, pub to_title: String,
    pub proposal: Proposal,
    /// advance sizes (beats) that fit inside this exchange
    pub advance_beats: Vec<u32>,
    pub mixer_action: String,
    pub limits: Vec<String>,
}

const TRANSFER_MAX_TRACKS: usize = 24;
const TRANSFER_MAX_PAIRS: usize = 60;

/// Finds up to `limit` real transitions in the library where the Return lesson's idea can be tried: a two-deck bass
/// exchange whose outgoing low-EQ move can start 4 (or 8) beats earlier without leaving the overlap. Closest tempo
/// first; each outgoing track appears once and a pair never appears in both directions. Empty when the library has no such pair.
pub fn transfer_candidates(models: &[TrackModel], limit: usize) -> Vec<TransferCandidate> { transfer_candidates_where(models, limit, &|_, _| true) }

/// As `transfer_candidates`, keeping only pairs for which `allow(outgoing, incoming)` holds.
pub fn transfer_candidates_where(models: &[TrackModel], limit: usize, allow: &dyn Fn(&TrackModel, &TrackModel) -> bool) -> Vec<TransferCandidate> {
    let ts: Vec<&TrackModel> = models.iter().filter(|m| m.bpm.is_some() && m.grid_qualified()).take(TRANSFER_MAX_TRACKS).collect();
    let mut pairs: Vec<(&TrackModel, &TrackModel, f64)> = Vec::new();
    for a in &ts { for b in &ts {
        if a.id == b.id { continue; }
        let r = a.bpm.unwrap() / b.bpm.unwrap();
        if (r - 1.0).abs() <= 0.06 && allow(a, b) { pairs.push((a, b, r.ln().abs())); }
    } }
    pairs.sort_by(|x, y| x.2.partial_cmp(&y.2).unwrap().then_with(|| x.0.title.cmp(&y.0.title)).then_with(|| x.1.title.cmp(&y.1.title)));
    let opt = transitions::ProposeOptions { max_rate_change: 0.06, recipes: Some(vec![Recipe::BassSwap]), limit: 6, ..Default::default() };
    let mut out: Vec<TransferCandidate> = Vec::new();
    for (a, b, _) in pairs.into_iter().take(TRANSFER_MAX_PAIRS) {
        if out.len() >= limit { break; }
        // one entry per outgoing track, one per incoming track, and never the same two tracks in both directions
        if out.iter().any(|c| c.from_id == a.id || c.to_id == b.id || (c.from_id == b.id && c.to_id == a.id)) { continue; }
        for p in transitions::propose(a, b, &opt) {
            let fits: Vec<u32> = [4u32, 8].into_iter().filter(|&k| variants(a, b, &p, 48000, k).is_ok()).collect();
            if fits.is_empty() { continue; }
            out.push(TransferCandidate {
                from_id: a.id.clone(), to_id: b.id.clone(), from_title: a.title.clone(), to_title: b.title.clone(), proposal: p, advance_beats: fits,
                mixer_action: "While both tracks play, bring the outgoing deck's low EQ down a bar or two before the incoming bass arrives, and leave the incoming deck's low EQ closed until the swap.".into(),
                limits: vec![
                    "On a stereo file the low EQ removes the whole low end of the outgoing track (kick and bass together), not the kick alone.".into(),
                    "The two tracks differ in more than the kick, so what you hear is a property of this pair, not a controlled test.".into(),
                ],
            });
            break;
        }
    }
    out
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
        let r = advance_outgoing_low(&mut s, "t", 0, (0, 3000), 400).unwrap();
        assert_eq!(r, (1000, 1200, 600, 800));
        let moved = |e: &Automation| e.target == 0 && e.control == Control::EqLo;
        assert!(s.automation.iter().filter(|e| moved(e)).all(|e| (600..=800).contains(&e.frame)));
        // incoming ramp and unrelated controls untouched
        for e in before.iter().filter(|e| !moved(e)) { assert!(s.automation.contains(e)); }
        assert_eq!(s.automation.len(), before.len());
    }

    #[test]
    fn level_matching_is_bounded_and_disclosed() {
        let loud = vec![0.5f32; 2000];
        let quiet = vec![0.25f32; 2000];
        assert_eq!(match_gains(&loud, &quiet, Mode::Context), (0.0, 0.0, None));
        let (ga, gb, note) = match_gains(&loud, &quiet, Mode::LevelMatched);
        assert!((gb - ga - 6.0).abs() < 0.1 && note.unwrap().contains("RMS"));
        // headroom: matched B would exceed -1 dBFS, so both come down together
        let hot = vec![0.95f32; 2000];
        let (ga, gb, _) = match_gains(&hot, &vec![0.5f32; 2000], Mode::LevelMatched);
        assert!(ga < 0.0 && 20.0 * (0.95f64).log10() + ga <= -1.0 + 1e-6 && 20.0 * (0.5f64).log10() + gb <= -1.0 + 1e-6);
        // too quiet to measure: unmatched and said so
        let (a, b, n) = match_gains(&loud, &vec![0.0f32; 2000], Mode::LevelMatched);
        assert_eq!((a, b), (0.0, 0.0));
        assert!(n.unwrap().contains("unmatched"));
        // bounded
        let (_, gb, _) = match_gains(&vec![0.8f32; 100], &vec![0.01f32; 100], Mode::LevelMatched);
        assert!(gb <= 6.0 + 1e-9);
    }

    #[test]
    fn no_candidates_without_tracks() {
        assert!(transfer_candidates(&[], 3).is_empty());
    }

    #[test]
    fn rejects_moves_outside_the_overlap() {
        assert!(advance_outgoing_low(&mut sched(), "t", 0, (900, 3000), 400).is_err());
        assert!(advance_outgoing_low(&mut sched(), "t", 0, (0, 3000), 0).is_err());
        let mut none = sched();
        none.automation.retain(|e| e.control != Control::EqLo);
        assert!(advance_outgoing_low(&mut none, "t", 0, (0, 3000), 10).is_err());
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
