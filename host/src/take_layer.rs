//! A generated take (or any analysed library track) placed by the DJ as a layer over one track of the set
//! (ADR-100). Unlike automatic layering, the DJ chose it: the models' scores become explained warnings, not a
//! veto. Hard limits still refuse: tempo reach, a free deck, room in the solo span, a usable span in the take.
//! Compare renders the same window without and with the layer; Keep commits one revision (CAS, undoable).
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::landing::Variant;
use crate::layering::{self, Layer};
use crate::music::{self, Span, SpanResult};
use crate::project::{self, Snapshot};
use crate::schedule::{self, DeckSegment, Schedule};
use crate::transitions::{self, DbLoader};
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
pub struct TakePlan { pub layer: Layer, pub span: Span, pub rate: f64, pub warnings: Vec<String>, #[serde(skip)] pub snapshot: Snapshot }

/// Deterministic placement (the same inputs give the same layer, so Keep can recompute what was auditioned).
pub fn plan(snap: &Snapshot, models: &[TrackModel], placement_id: &str, take_id: &str) -> Result<TakePlan> {
    let fs = snap.schedule.rate_hz as f64;
    let find = |id: &str| models.iter().find(|m| m.id == id);
    let pi = snap.placements.iter().position(|p| p.id == placement_id).ok_or_else(|| HostError::not_found("placement"))?;
    let p = &snap.placements[pi];
    if snap.locks.iter().any(|l| l.placement_ids.contains(&p.id)) { return Err(HostError::conflict(format!("'{}' is locked; unlock it to add a layer over it", p.title))); }
    if snap.placements.iter().any(|x| x.asset_id == take_id) { return Err(HostError::invalid("This track is already in the set as a main track.")); }
    // a take may come back later in the set ("bring it back near the end"), but not twice over the same track
    if snap.layers.iter().any(|l| l.asset_id == take_id && l.over_asset_id == p.asset_id) {
        return Err(HostError::invalid(format!("The take already plays over '{}'.", p.title)));
    }
    let main: Vec<&DeckSegment> = snap.schedule.segments.iter().filter(|s| s.deck < 2).collect();
    let gi = main.iter().position(|s| s.id == placement_id).ok_or_else(|| HostError::not_found("placement segment"))?;
    let g = main[gi];
    let base = find(&g.asset_id).ok_or_else(|| HostError::unavailable(format!("'{}' is not available", p.title)))?;
    let take = find(take_id).ok_or_else(|| HostError::invalid("The take is not analysed yet; wait for analysis to finish."))?;
    let span = match music::usable_span(take) { SpanResult::Found { span } => span, SpanResult::Abstain { reason } => return Err(HostError::invalid(reason)) };
    let master = snap.master_bpm.ok_or_else(|| HostError::invalid("The set has no master tempo."))?;
    let take_bpm = take.bpm.ok_or_else(|| HostError::invalid("The take has no tempo."))?;
    let rate = master / take_bpm;
    let max_rate = snap.brief.as_ref().map(|b| b.max_rate_change).unwrap_or(0.08);
    if (rate - 1.0).abs() > max_rate + 1e-9 {
        return Err(HostError::invalid(format!("The take is {take_bpm:.1} BPM; playing it at {master:.1} BPM needs {:+.1}% speed, beyond the set's limit of ±{:.0}%.", (rate - 1.0) * 100.0, max_rate * 100.0)));
    }
    // solo span of the base track: after the previous main segment ends, before the next starts
    let solo_start = main.iter().filter(|o| o.out_start < g.out_start).map(|o| o.out_end).max().unwrap_or(g.out_start).max(g.out_start);
    let solo_end = main.get(gi + 1).map(|n| n.out_start).unwrap_or(g.out_end).min(g.out_end);
    let bar_out = |k: i64| base.bar_frame(k).map(|f| layering::out_frame(g, f, fs));
    let first_bar = (0..base.bar_count()).find(|&k| bar_out(k).is_some_and(|f| f >= solo_start as f64))
        .ok_or_else(|| HostError::invalid("No solo part over this track."))?;
    let sec = base.segment_at(first_bar).map(|s| s.start_bar).unwrap_or(0);
    let mut kb0 = first_bar + layering::MARGIN_BARS;
    kb0 += (8 - (kb0 - sec).rem_euclid(8)) % 8;
    let fits = |len: i64| bar_out(kb0 + len + layering::MARGIN_BARS / 2).is_some_and(|f| f <= solo_end as f64);
    let len = [span.bars as i64, 16, 8].into_iter().filter(|&b| b <= span.bars as i64).find(|&b| fits(b))
        .ok_or_else(|| HostError::invalid(format!("'{}' plays alone for too short a time for even 8 bars of the take; choose a longer track.", p.title)))?;
    let (src0, src1) = (take.bar_frame(span.start_bar).unwrap(), take.bar_frame(span.start_bar + len).unwrap());
    let out_start = bar_out(kb0).unwrap().round() as i64;
    let out_end = out_start + ((src1 - src0) * fs / take.sample_rate / rate).round() as i64;
    let busy = |d: u16| snap.schedule.segments.iter().any(|s| s.deck == d && s.out_start < out_end && out_start < s.out_end);
    let deck = (2u16..4).find(|&d| !busy(d)).ok_or_else(|| HostError::conflict("Decks 3 and 4 are both busy there."))?;
    let mut warnings = Vec::new();
    let (complement, risk, col, mut reasons) = match layering::assess(base, (kb0, kb0 + len), take, (span.start_bar, span.start_bar + len), g.rate, rate) {
        Some(a) => (a.complement, a.risk, a.col, a.why),
        None => { warnings.push("The models could not score this pair (older analysis); listen carefully.".into()); (0.0, 0.0, 0.0, vec![]) }
    };
    if risk > 0.45 { warnings.push(format!("The models expect a clash (risk {:.0}%): frequency overlap, density or key.", risk * 100.0)); }
    if complement < 0.35 && risk > 0.0 { warnings.push(format!("The models expect it to add little (complement {:.0}%).", complement * 100.0)); }
    if (rate - 1.0).abs() > 0.005 { warnings.push(format!("Plays at {:+.2}% speed, so its pitch moves too (layers use varispeed).", (rate - 1.0) * 100.0)); }
    if len < span.bars as i64 { warnings.push(format!("Only {len} of the take's {} usable bars fit in the solo part.", span.bars)); }
    reasons.insert(0, format!("your choice: {len} bars of the take from {:.1} s", span.start_s));
    let mut layer = Layer {
        segment_id: format!("take{}", snap.layers.len()), deck, asset_id: take.id.clone(), sha256: take.sha256.clone(), title: take.title.clone(),
        over_asset_id: base.id.clone(), source_bar: span.start_bar, bars: len, out_start, out_end, gain_db: layering::LAYER_GAIN_DB,
        mid_cut_db: if col > 0.25 { -6.0 } else { 0.0 }, complement, risk, reasons, kind: "take".into(), bridge_to: None,
        role: layering::Role::default(), loop_bars: 0, refresh: false, model_surprise: None,
    };
    while snap.schedule.segments.iter().any(|s| s.id == layer.segment_id) { layer.segment_id.push('b'); }
    let mut out = snap.clone();
    out.schedule.segments.push(DeckSegment { id: layer.segment_id.clone(), deck, asset_id: take.id.clone(), source_start: src0, source_end: src1,
        source_rate: take.sample_rate, out_start, out_end, rate, rate_steps: vec![], repeats: 1 });
    // appended, not re-sorted: lock hashes cover each placement's automation in list order (the renderer sorts)
    layering::apply_automation(&mut out.schedule.automation, &layer, take, fs);
    out.schedule.total_frames = out.schedule.total_frames.max(out_end);
    out.layers.push(layer.clone());
    out.layers.sort_by_key(|l| l.out_start);
    crate::landing::validate_snapshot(&out, models)?;
    Ok(TakePlan { layer, span, rate, warnings, snapshot: out })
}

#[derive(Debug, Clone, Serialize)]
pub struct TakeComparison { pub plan: TakePlan, pub window_start_frame: i64, pub rate_hz: u32, pub versions: [Variant; 2] }

/// Renders the same window of the set without and with the layer. Never commits.
pub fn compare(db: &Mutex<Db>, cache_dir: &Path, snap: &Snapshot, models: &[TrackModel], placement_id: &str, take_id: &str) -> Result<TakeComparison> {
    let plan = plan(snap, models, placement_id, take_id)?;
    let fs = snap.schedule.rate_hz;
    let bar = ((plan.layer.out_end - plan.layer.out_start) as f64 / plan.layer.bars as f64).round() as i64;
    let w0 = (plan.layer.out_start - 4 * bar).max(0);
    let w1 = (plan.layer.out_end + 4 * bar).min(plan.snapshot.schedule.total_frames);
    let (a, _) = render_window(db, cache_dir, models, "without_take", &snap.schedule, (w0, w1), 8 * bar, (plan.layer.out_start, plan.layer.out_end), bar)?;
    let (b, _) = render_window(db, cache_dir, models, "with_take", &plan.snapshot.schedule, (w0, w1), 8 * bar, (plan.layer.out_start, plan.layer.out_end), bar)?;
    let versions = [a, b];
    Ok(TakeComparison { plan, window_start_frame: w0, rate_hz: fs, versions })
}

/// Renders `window` of a schedule to a cached WAV (cue audition) and measures `measure` (set frames). Returns the
/// variant and the rendered stereo samples.
pub(crate) fn render_window(db: &Mutex<Db>, cache_dir: &Path, models: &[TrackModel], id: &'static str, s: &Schedule, window: (i64, i64), preroll: i64,
                            measure: (i64, i64), bar: i64) -> Result<(Variant, Vec<f32>)> {
    let fs = s.rate_hz;
    let used: Vec<&TrackModel> = models.iter().filter(|m| s.segments.iter().any(|g| g.asset_id == m.id)).collect();
    let key_doc = serde_json::json!({ "schedule": serde_json::to_value(s).unwrap(), "window": [window.0, window.1], "assets": used.iter().map(|m| &m.sha256).collect::<Vec<_>>(),
                                      "engine": crate::engine::engine_version(), "format": "wav24", "kind": id });
    let key = crate::util::sha256_bytes(crate::util::canonical_json(&key_doc).as_bytes());
    std::fs::create_dir_all(cache_dir)?;
    let path = cache_dir.join(format!("{}.wav", &key[..24]));
    let mut loader = DbLoader { db, models: used.iter().map(|m| (m.id.clone(), (*m).clone())).collect() };
    let mut all: Vec<f32> = Vec::new();
    schedule::render_stream(s, &mut loader, window.0, window.1, preroll, &mut |x: &[f32]| { all.extend_from_slice(x); Ok(()) }, &|| false)?;
    if !path.exists() { let mut w = schedule::WavWriter::create(&path, fs)?; w.write(&all)?; w.finish()?; }
    let metrics = transitions::measure(&all, fs as f64, measure.0 - window.0, measure.1 - window.0, bar as f64, None);
    Ok((Variant { variant_id: id, path: path.to_string_lossy().into_owned(), cache_key: key, gain_db: 0.0, metrics }, all))
}

/// "Near the end": the latest track (not the opening) that has room for the take, or why none has.
pub fn near_end(snap: &Snapshot, models: &[TrackModel], take_id: &str) -> Result<String> {
    let mut last_err = HostError::invalid("The set has no track after the opening.");
    for p in snap.placements.iter().skip(1).rev() {
        match plan(snap, models, &p.id, take_id) { Ok(_) => return Ok(p.id.clone()), Err(e) => last_err = e }
    }
    Err(last_err)
}

/// Commits the layer as one revision (CAS against `base_rev`); the normal project Undo removes it.
pub fn keep(db: &Db, models: &[TrackModel], project_id: &str, base_rev: &str, placement_id: &str, take_id: &str) -> Result<String> {
    let (head, snap) = project::head(db, project_id)?;
    if head != base_rev { return Err(HostError::conflict("The set changed since this comparison was made; compare again.")); }
    let p = plan(&snap, models, placement_id, take_id)?;
    project::commit(db, project_id, Some(base_rev), &p.snapshot, "user", &format!("take layer {} over {placement_id}", p.layer.asset_id))
}
