//! Anticipation view of a set (ADR-099 E3): the Expectation Engine run over a planned set, bar by bar.
//! - **Estimated:** the heard bar is approximated from the schedule (each deck's analysed bar, mixed with its
//!   fader, trim and EQ automation). Fast; used before a render exists.
//! - **Rendered:** the set is rendered with the same DSP core, the analyser runs on that audio (on the known
//!   output grid), and the model hears what was actually rendered. The rendered map wins when both exist.
//!
//! Values are model estimates of musical expectation, not measurements of listeners.
use crate::analysis::{run_analyzer, GridInfo};
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::expectation::{mix, BarObs, Channel, Listener, StreamValue};
use crate::features::TrackModel;
use crate::models::release_bars;
use crate::project::{render_wav, snapshot_hash, Snapshot};
use crate::schedule::Control;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Bump when the model or the map changes meaning; cached maps of other versions are recomputed.
pub const MODEL_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MapBar {
    /// output bar index from the set's first downbeat
    pub bar: i64,
    pub time_s: f64,
    pub surprise: f64,
    pub uncertainty: f64,
    pub saturation: f64,
    pub groove_bars: u32,
    pub cause: String,
    /// rhythm, timbre, density, harmony
    pub streams: [StreamValue; 4],
    pub warming_up: bool,
    /// tension of the loudest track at this bar (models::tension_curve), when known
    pub tension: Option<f64>,
    /// the loudest track's kick returns after a break here
    pub release: bool,
    /// tracks audible in this bar (loudest first)
    pub tracks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExpectationMap {
    /// "estimated" or "rendered"
    pub source: String,
    /// snapshot hash of the revision the map describes
    pub key: String,
    pub model_version: u32,
    pub bar_s: f64,
    pub bars: Vec<MapBar>,
    /// correlation of rendered and estimated surprise over matching bars after warm-up (rendered maps only)
    pub agreement: Option<f64>,
    /// bars compared for `agreement`
    pub compared_bars: usize,
    /// rhythm, timbre, density, harmony weights the map was computed with (normalised)
    #[serde(default = "default_weights")]
    pub stream_weights: [f64; 4],
    pub notes: Vec<String>,
}

fn default_weights() -> [f64; 4] { crate::expectation::WEIGHTS }

/// The set's output bar grid (constant master tempo): first downbeat and bar length in output frames.
#[derive(Debug, Clone, Copy)]
pub struct OutputGrid { pub first: f64, pub bar: f64, pub fs: f64 }

impl OutputGrid {
    pub fn bar_s(&self) -> f64 { self.bar / self.fs }
}

pub fn output_grid(s: &Snapshot, models: &[TrackModel]) -> Option<OutputGrid> {
    let seg = s.schedule.segments.iter().min_by_key(|g| g.out_start)?;
    let t = models.iter().find(|m| m.id == seg.asset_id)?;
    let fs = s.schedule.rate_hz.max(1) as f64;
    let fpb = t.frames_per_beat.filter(|f| *f > 0.0)?;
    let k = fs / t.sample_rate.max(1.0) / seg.rate.max(1e-6);
    let down = *t.bars.start_frame.iter().find(|&&f| f >= seg.source_start - 1.0)?;
    Some(OutputGrid { first: seg.out_start as f64 + (down - seg.source_start) * k, bar: 4.0 * fpb * k, fs })
}

/// One output bar as the schedule plays it.
#[derive(Debug, Clone)]
struct SchedBar { bar: i64, time_s: f64, obs: Option<BarObs>, tension: Option<f64>, release: bool, tracks: Vec<String>, key: Option<(i32, char)> }

fn schedule_bars(s: &Snapshot, models: &[TrackModel], g: &OutputGrid) -> Vec<SchedBar> {
    let by_id: HashMap<&str, &TrackModel> = models.iter().map(|m| (m.id.as_str(), m)).collect();
    // automation per (channel, control), in frame order
    let mut auto: HashMap<(u16, Control), Vec<(i64, f64)>> = HashMap::new();
    for a in &s.schedule.automation { auto.entry((a.target, a.control)).or_default().push((a.frame, a.value)); }
    for v in auto.values_mut() { v.sort_by_key(|x| x.0); }
    let at = |ch: u16, c: Control, f: i64, def: f64| -> f64 {
        auto.get(&(ch, c)).and_then(|v| { let i = v.partition_point(|x| x.0 <= f); (i > 0).then(|| v[i - 1].1) }).unwrap_or(def)
    };
    let lin = |db: f64| if db <= -79.0 { 0.0 } else { 10f64.powf(db / 20.0) };
    let releases: HashMap<&str, BTreeSet<i64>> = models.iter().map(|m| (m.id.as_str(), release_bars(m).into_iter().collect())).collect();
    let total = s.schedule.total_frames as f64;
    let n = ((total - g.first) / g.bar).floor().max(0.0) as i64;
    (0..n).map(|k| {
        let f0 = g.first + k as f64 * g.bar;
        let mid = (f0 + 0.5 * g.bar) as i64;
        let mut ch: Vec<(BarObs, f64, [f64; 4], &TrackModel, usize)> = Vec::new();
        for seg in s.schedule.segments.iter().filter(|x| (x.out_start as f64) <= f0 + 1.0 && (x.out_end as f64) > mid as f64) {
            let Some(t) = by_id.get(seg.asset_id.as_str()) else { continue };
            let src = seg.source_start + (f0 + 1.0 - seg.out_start as f64) * seg.rate * t.sample_rate / g.fs;
            let i = t.bars.start_frame.partition_point(|&x| x <= src + 0.25 * t.bar_frames());
            if i == 0 { continue; }
            let d = seg.deck;
            let gain = at(d, Control::Fader, mid, 1.0) * lin(at(d, Control::Trim, mid, 0.0));
            let eq = [at(d, Control::EqLo, mid, 0.0), at(d, Control::EqLoMid, mid, 0.0), at(d, Control::EqHiMid, mid, 0.0), at(d, Control::EqHi, mid, 0.0)];
            if let Some(o) = BarObs::from_track(t, i - 1) { ch.push((o, gain, eq, t, i - 1)); }
        }
        ch.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
        let obs = mix(&ch.iter().map(|c| Channel { obs: &c.0, gain: c.1, eq_db: c.2 }).collect::<Vec<_>>());
        let lead = ch.iter().find(|c| c.1 > 0.05);
        SchedBar {
            bar: k, time_s: f0 / g.fs, obs,
            tension: lead.and_then(|c| c.3.tension.get(c.4).copied()),
            release: lead.is_some_and(|c| releases.get(c.3.id.as_str()).is_some_and(|r| r.contains(&(c.4 as i64)))),
            tracks: ch.iter().filter(|c| c.1 > 0.05).map(|c| c.3.title.clone()).collect(),
            key: lead.and_then(|c| c.0.key),
        }
    }).collect()
}

fn hear(l: &mut Listener, b: &SchedBar, o: &BarObs) -> MapBar {
    let st = l.observe(o);
    MapBar {
        bar: b.bar, time_s: b.time_s, surprise: st.surprise, uncertainty: st.uncertainty, saturation: st.saturation, groove_bars: st.groove_bars,
        cause: st.cause.into(), streams: st.streams, warming_up: st.warming_up, tension: b.tension, release: b.release, tracks: b.tracks.clone(),
    }
}

/// The map estimated from the schedule. None when the set has no usable grid or no analysed track.
pub fn estimated(s: &Snapshot, models: &[TrackModel], weights: Option<[f64; 4]>) -> Option<ExpectationMap> {
    let g = output_grid(s, models)?;
    let mut l = weights.map(Listener::with_weights).unwrap_or_default();
    let bars: Vec<MapBar> = schedule_bars(s, models, &g).iter().filter_map(|b| b.obs.as_ref().map(|o| hear(&mut l, b, o))).collect();
    if bars.is_empty() { return None; }
    let mut notes = vec!["Estimated from the schedule: each track's analysed bars mixed with the planned fader, trim and EQ moves (filters and effects not modelled).".to_string()];
    if s.master_bpm.is_none() { notes.push("No fixed master tempo: bars follow the opening track's grid.".into()); }
    Some(ExpectationMap { source: "estimated".into(), key: snapshot_hash(s), model_version: MODEL_VERSION, bar_s: g.bar_s(), bars, agreement: None, compared_bars: 0, stream_weights: l.weights(), notes })
}

/// The map heard from the analysed rendered mix (`mix`, analysed on the set's output grid).
pub fn rendered_from(s: &Snapshot, models: &[TrackModel], mixm: &TrackModel, weights: Option<[f64; 4]>) -> Option<ExpectationMap> {
    let g = output_grid(s, models)?;
    let sched = schedule_bars(s, models, &g);
    let mut l = weights.map(Listener::with_weights).unwrap_or_default();
    let mut bars = Vec::new();
    for (i, &f) in mixm.bars.start_frame.iter().enumerate() {
        let t = f / mixm.sample_rate.max(1.0);
        let k = ((t * g.fs - g.first) / g.bar).round() as i64;
        let Some(sb) = sched.get(k.max(0) as usize).filter(|b| b.bar == k) else { continue };
        let Some(mut o) = BarObs::from_track(mixm, i) else { continue };
        o.key = sb.key; // per-bar key from the schedule: the mix analysis has one key for the whole set
        bars.push(hear(&mut l, sb, &o));
    }
    if bars.is_empty() { return None; }
    let est = estimated(s, models, weights);
    let pairs: Vec<(f64, f64)> = est.as_ref().map(|e| {
        let by: HashMap<i64, &MapBar> = e.bars.iter().map(|b| (b.bar, b)).collect();
        bars.iter().filter(|b| !b.warming_up).filter_map(|b| by.get(&b.bar).filter(|x| !x.warming_up).map(|x| (b.surprise, x.surprise))).collect()
    }).unwrap_or_default();
    Some(ExpectationMap {
        source: "rendered".into(), key: snapshot_hash(s), model_version: MODEL_VERSION, bar_s: g.bar_s(), agreement: pearson(&pairs), compared_bars: pairs.len(), stream_weights: l.weights(), bars,
        notes: vec!["Heard from the rendered mix (same DSP core as playback), analysed on the set's bar grid.".into()],
    })
}

fn pearson(p: &[(f64, f64)]) -> Option<f64> {
    if p.len() < 8 { return None; }
    let n = p.len() as f64;
    let (ma, mb) = (p.iter().map(|x| x.0).sum::<f64>() / n, p.iter().map(|x| x.1).sum::<f64>() / n);
    let (mut sab, mut saa, mut sbb) = (0.0, 0.0, 0.0);
    for (a, b) in p { sab += (a - ma) * (b - mb); saa += (a - ma).powi(2); sbb += (b - mb).powi(2); }
    (saa > 1e-12 && sbb > 1e-12).then(|| sab / (saa * sbb).sqrt())
}

/// Where the rendered mix and its map for a snapshot are cached.
pub fn cache_paths(dir: &Path, key: &str) -> (PathBuf, PathBuf) { cache_paths_w(dir, key, None) }
/// As [`cache_paths`]; maps computed with custom stream weights get their own file.
pub fn cache_paths_w(dir: &Path, key: &str, weights: Option<[f64; 4]>) -> (PathBuf, PathBuf) {
    let w = weights.map(crate::expectation::normalise_weights).filter(|w| *w != crate::expectation::WEIGHTS)
        .map(|w| format!("-w{}", w.iter().map(|x| format!("{:03}", (x * 1000.0).round() as i64)).collect::<Vec<_>>().join("")))
        .unwrap_or_default();
    (dir.join(format!("anticipation-mix-{key}.wav")), dir.join(format!("anticipation-map-{key}-m{MODEL_VERSION}{w}.json")))
}

fn grid_from(v: &serde_json::Value) -> Option<GridInfo> {
    let f = |k: &str| v[k].as_f64();
    Some(GridInfo {
        id: "mix".into(), status: v["status"].as_str()?.into(), bpm: f("bpm"), frames_per_beat: f("frames_per_beat"), first_beat_frame: f("first_beat_frame"),
        bar_phase: v["bar_phase"].as_i64(), confidence: f("confidence").unwrap_or(0.0),
        beats: v["beats"].as_array()?.iter().filter_map(|x| x.as_f64()).collect(),
        beat_in_bar: v["beat_in_bar"].as_array()?.iter().filter_map(|x| x.as_i64().map(|i| i as i32)).collect(),
    })
}

/// Renders the set (if not cached), analyses the audio on the set's grid and returns the rendered map.
/// Only the latest rendered mix is kept on disk (maps are small and kept per revision).
pub fn render_and_hear(db: &Mutex<Db>, s: &Snapshot, models: &[TrackModel], dir: &Path, weights: Option<[f64; 4]>, cancel: &dyn Fn() -> bool) -> Result<ExpectationMap> {
    let g = output_grid(s, models).ok_or_else(|| HostError::invalid("the set has no usable bar grid"))?;
    let key = snapshot_hash(s);
    let (wav, json) = cache_paths_w(dir, &key, weights);
    if let Ok(m) = std::fs::read(&json).map_err(|_| ()).and_then(|b| serde_json::from_slice::<ExpectationMap>(&b).map_err(|_| ())) {
        if m.model_version == MODEL_VERSION && wav.exists() { return Ok(m); }
    }
    std::fs::create_dir_all(dir)?;
    if !wav.exists() {
        for e in std::fs::read_dir(dir)?.flatten() {
            let n = e.file_name().to_string_lossy().into_owned();
            if n.starts_with("anticipation-mix-") && n.ends_with(".wav") { let _ = std::fs::remove_file(e.path()); }
        }
        render_wav(db, s, models, &wav, &|_| {}, cancel)?;
    }
    let secs = (s.duration_frames as f64 / g.fs).max(60.0);
    let v = run_analyzer(&wav, Some((g.first, g.bar / 4.0, g.first)), std::time::Duration::from_secs_f64(120.0 + secs))?;
    let grid = grid_from(&v["grid"]);
    let mixm = TrackModel::from_summary("mix", &key, &s.name, None, &v, grid.as_ref());
    let m = rendered_from(s, models, &mixm, weights).ok_or_else(|| HostError::new("analysis", "the rendered mix has no analysis v2 bars"))?;
    let tmp = json.with_extension("part");
    std::fs::write(&tmp, serde_json::to_vec(&m).map_err(|e| HostError::new("internal", e.to_string()))?)?;
    std::fs::rename(&tmp, &json)?;
    Ok(m)
}

// ------------------------------------------------------------------ handovers for the planner (E4)

/// Bars of the outgoing track the planner's model hears before a handover (a short memory: the planner cannot
/// afford a full-set listener per beam state).
pub const HANDOVER_MEMORY_BARS: i64 = 32;

/// The model after hearing the outgoing track's last bars before `exit_bar`. None without analysis v2 data.
pub fn outgoing_memory(a: &TrackModel, exit_bar: i64, weights: Option<[f64; 4]>) -> Option<Listener> {
    let mut l = weights.map(Listener::with_weights).unwrap_or_default();
    for i in (exit_bar - HANDOVER_MEMORY_BARS).max(0)..exit_bar.max(0) {
        if let Some(o) = BarObs::from_track(a, i as usize) { l.observe(&o); }
    }
    (l.bars_heard() >= crate::expectation::WARM_UP_BARS).then_some(l)
}

/// Model (surprise, uncertainty) of a handover heard after `memory`: the incoming track enters with its low end
/// cut for the first half of the overlap, then the low ends swap (the same approximation the Booth uses).
/// Surprise = the largest of the entry, the bar after it and the swap; uncertainty = at the entry; cause = the
/// stream behind that largest surprise.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
pub struct Handover { pub surprise: f64, pub uncertainty: f64, pub cause: &'static str }

/// Model states over a transition's overlap heard after `memory`, following its reveal timing: the incoming low
/// end (and with AfterBuild its highs, −12 dB) waits until the reveal bar, then the low ends swap.
pub fn overlap_states(memory: &Listener, a: &TrackModel, b: &TrackModel, j: &crate::transitions::Junction) -> Vec<crate::expectation::BarState> {
    let n = (j.overlap_bars as i64).clamp(2, 32);
    let (r, hold_hi) = crate::transitions::reveal_point(j);
    let mut pr = memory.probe();
    let mut st = Vec::new();
    for i in 0..n {
        let Some(bo) = BarObs::from_track(b, (j.entry_bar + i).max(0) as usize) else { break };
        let ao = BarObs::from_track(a, (j.exit_bar + i).max(0) as usize);
        let before = (i as f64) < r;
        let mut ch = vec![Channel { obs: &bo, gain: if (i as f64) < n as f64 / 2.0 { 0.8 } else { 1.0 }, eq_db: [if before { -80.0 } else { 0.0 }, 0.0, 0.0, if before && hold_hi { -12.0 } else { 0.0 }] }];
        if let Some(ao) = &ao { ch.push(Channel { obs: ao, gain: 1.0, eq_db: [if before { 0.0 } else { -80.0 }, 0.0, 0.0, 0.0] }); }
        let Some(m) = mix(&ch) else { break };
        st.push(memory.step(&mut pr, &m));
    }
    st
}

/// Model estimate of a handover: surprise = the largest of the entry, the bar after it, and the reveal bar and the
/// one after; uncertainty = at the entry; cause = the stream behind that largest surprise.
pub fn handover(memory: &Listener, a: &TrackModel, b: &TrackModel, j: &crate::transitions::Junction) -> Option<Handover> {
    let st = overlap_states(memory, a, b, j);
    if st.len() < 2 { return None; }
    let r = crate::transitions::reveal_point(j).0.round() as usize;
    let top = [0, 1, r, r + 1].iter().filter_map(|&i| st.get(i)).fold(&st[0], |m, x| if x.surprise > m.surprise { x } else { m });
    Some(Handover { surprise: top.surprise, uncertainty: st[0].uncertainty, cause: top.cause })
}

// ------------------------------------------------------------------ disagree feedback (E5)

/// "This moment felt more/less surprising than shown": stored locally with the model's value, for later
/// calibration. Not used for learning yet; exported and deleted with the taste data. Returns how many are stored.
pub fn record_disagreement(db: &Db, project_id: &str, map: &ExpectationMap, bar: i64, felt: &str) -> Result<i64> {
    if felt != "more" && felt != "less" { return Err(HostError::invalid("felt must be 'more' or 'less'")); }
    let b = map.bars.iter().find(|b| b.bar == bar).ok_or_else(|| HostError::not_found("bar"))?;
    crate::profile::observe(db, "anticipation_disagree", serde_json::json!({
        "project_id": project_id, "revision_key": map.key, "source": map.source, "model_version": map.model_version,
        "stream_weights": map.stream_weights, "bar": b.bar, "time_s": b.time_s, "surprise": b.surprise, "cause": b.cause, "tracks": b.tracks }),
        serde_json::json!({ "felt": felt }))?;
    Ok(db.conn.query_row("SELECT COUNT(*) FROM preference_observations WHERE json_extract(context_json, '$.kind') = 'anticipation_disagree'", [], |r| r.get(0))?)
}

/// Model surprise across a transition's overlap for each reveal timing (Transition lab A/B, ADR-103).
#[derive(Debug, Clone, Serialize)]
pub struct RevealCurve { pub reveal: crate::transitions::Reveal, pub reveal_bar: f64, pub surprise: Vec<f64>, pub peak_bar: usize }

pub fn reveal_curves(a: &TrackModel, b: &TrackModel, j: &crate::transitions::Junction) -> Option<Vec<RevealCurve>> {
    let mem = outgoing_memory(a, j.exit_bar, None)?;
    Some(crate::transitions::Reveal::ALL.iter().map(|&r| {
        let jr = crate::transitions::Junction { reveal: r, ..*j };
        let st = overlap_states(&mem, a, b, &jr);
        let peak_bar = st.iter().enumerate().fold((0, -1.0), |m, (i, x)| if x.surprise > m.1 { (i, x.surprise) } else { m }).0;
        RevealCurve { reveal: r, reveal_bar: crate::transitions::reveal_point(&jr).0, surprise: st.iter().map(|x| x.surprise).collect(), peak_bar }
    }).collect())
}

// ------------------------------------------------------------------ one track on its own (ADR-106)

/// A moment where a track pays off expectation: a local peak of model surprise after warm-up.
#[derive(Debug, Clone, Serialize)]
pub struct TrackReveal { pub bar: i64, pub frame: f64, pub surprise: f64, pub cause: &'static str, pub release: bool }

/// The expectation model over one track (no set context): how it builds and where it pays off, with
/// cue advice that keeps its biggest reveal intact. Model estimates, not listener measurements.
#[derive(Debug, Clone, Serialize)]
pub struct TrackMap {
    /// per bar: (surprise, uncertainty, saturation)
    pub surprise: Vec<f64>, pub uncertainty: Vec<f64>, pub saturation: Vec<f64>,
    pub bar_frames: Vec<f64>,
    /// up to three biggest reveals, in time order
    pub reveals: Vec<TrackReveal>,
    pub advice: Vec<String>,
}

pub fn track_map(t: &TrackModel, weights: Option<[f64; 4]>) -> Option<TrackMap> {
    let mut l = weights.map(Listener::with_weights).unwrap_or_default();
    let n = t.bars.start_frame.len();
    let st: Vec<crate::expectation::BarState> = (0..n).map_while(|i| BarObs::from_track(t, i).map(|o| l.observe(&o))).collect();
    if st.len() < 16 { return None; }
    let rel: BTreeSet<i64> = release_bars(t).into_iter().collect();
    let s: Vec<f64> = st.iter().map(|x| x.surprise).collect();
    let mut peaks: Vec<usize> = (1..st.len()).filter(|&i| !st[i].warming_up && s[i] > 0.3 && s[i] >= s[i - 1] && s.get(i + 1).is_none_or(|&x| s[i] >= x)).collect();
    peaks.sort_by(|&a, &b| s[b].partial_cmp(&s[a]).unwrap().then(a.cmp(&b)));
    let mut keep: Vec<usize> = Vec::new();
    for p in peaks { if keep.iter().all(|&k| (k as i64 - p as i64).abs() >= 16) { keep.push(p); } if keep.len() == 3 { break; } }
    let biggest = keep.first().copied();
    keep.sort();
    let reveals: Vec<TrackReveal> = keep.iter().map(|&i| TrackReveal { bar: i as i64, frame: t.bars.start_frame[i], surprise: s[i], cause: st[i].cause, release: rel.contains(&(i as i64)) }).collect();
    let mut advice = Vec::new();
    if let Some(b) = biggest {
        let b = b as i64;
        advice.push(format!("Biggest reveal at bar {} ({}{}).", b + 1, if st[b as usize].cause == "settled" { "a change".into() } else { format!("change in {}", if st[b as usize].cause == "harmony" { "key" } else { st[b as usize].cause }) }, if rel.contains(&b) { ", the kick returns" } else { "" }));
        let entries: Vec<i64> = t.cues.iter().filter(|c| c.role == "entry" && c.bar <= b - 16).map(|c| c.bar).collect();
        match entries.iter().max() {
            Some(e) => advice.push(format!("Entering at bar {} keeps it intact (16+ bars before it).", e + 1)),
            None if b >= 16 => advice.push(format!("Enter by bar {} to keep it intact.", (b - 16).max(0) + 1)),
            None => advice.push("It comes early: entering at the start is the only way to keep it.".into()),
        }
        let exits: Vec<i64> = t.cues.iter().filter(|c| c.role == "exit" && c.bar >= b + 8).map(|c| c.bar).collect();
        if let Some(x) = exits.iter().min() { advice.push(format!("Leave from bar {} or later to let it land.", x + 1)); }
    } else {
        advice.push("No strong reveal: the track keeps its expectations steady (useful for hypnotic stretches).".into());
    }
    Some(TrackMap { surprise: s, uncertainty: st.iter().map(|x| x.uncertainty).collect(), saturation: st.iter().map(|x| x.saturation).collect(),
        bar_frames: t.bars.start_frame[..st.len()].to_vec(), reveals, advice })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::{synth, with_groove};
    use crate::transitions::{Junction, Recipe, Reveal};

    #[test]
    fn track_map_finds_the_reveal_and_advises_an_entry_before_it() {
        let segs: &[(i64, i64, &str)] = &[(0, 64, "core")];
        let mut t = with_groove(synth("T", 64, segs, &[(8, "entry", 0.9), (40, "entry", 0.8), (48, "exit", 0.9)]), &[2, 6, 10, 14]);
        let pat = |hats: &[usize]| { let mut h = [0f32; 16]; for &x in hats { h[x] = 1.0; } h };
        let mut low = [0f32; 16]; for s in [0, 4, 8, 12] { low[s] = 1.0; }
        t.bars.accent_low = vec![low; 64];
        t.bars.accent_high = (0..64).map(|i| if i < 32 { pat(&[2, 6, 10, 14]) } else { pat(&[1, 3, 5, 7, 9, 11, 13, 15]) }).collect();
        let m = track_map(&t, None).unwrap();
        assert_eq!(m.reveals.first().map(|r| r.bar), Some(32), "{:?}", m.reveals);
        assert!(m.advice[1].contains("bar 9"), "entry cue 8 is 16+ bars before the reveal: {:?}", m.advice);
        assert!(m.advice.iter().any(|a| a.contains("bar 49")), "exit cue after it: {:?}", m.advice);
    }

    #[test]
    fn reveal_timing_moves_the_predicted_surprise_peak() {
        let segs: &[(i64, i64, &str)] = &[(0, 64, "core")];
        let a = with_groove(synth("A", 64, segs, &[]), &[2, 6, 10, 14]);
        let b = with_groove(synth("B", 64, segs, &[]), &[1, 3, 5, 7, 9, 11, 13, 15]);
        let mem = outgoing_memory(&a, 32, None).unwrap();
        let peak = |r: Reveal| {
            let j = Junction { recipe: Recipe::BassSwap, exit_bar: 32, entry_bar: 0, overlap_bars: 16, reveal: r };
            let st = overlap_states(&mem, &a, &b, &j);
            st.iter().enumerate().fold((0, -1.0), |m, (i, x)| if x.surprise > m.1 { (i, x.surprise) } else { m }).0
        };
        let (pp, pa) = (peak(Reveal::Phrase), peak(Reveal::AfterBuild));
        assert!(pp <= 1, "on the phrase the new hats are heard at the entry: peak at bar {pp}");
        assert_eq!(pa, 12, "after the build the hats are held back until the reveal bar");
        let j = Junction { recipe: Recipe::BassSwap, exit_bar: 32, entry_bar: 0, overlap_bars: 16, reveal: Reveal::Phrase };
        assert!(!serde_json::to_string(&j).unwrap().contains("reveal"), "the default is not written (existing hashes unchanged)");
        let je: Junction = serde_json::from_str(r#"{"recipe":"bass_swap","exit_bar":1,"entry_bar":0,"overlap_bars":16,"reveal":"early"}"#).unwrap();
        assert_eq!((je.reveal, crate::transitions::reveal_point(&je).0), (Reveal::Early, 4.0));
    }
}
