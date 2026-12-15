//! Multideck composition: intelligent layering of a third (and fourth) deck over solo spans of a set
//! (SPECIFICATIONS/JOURNEY_ENGINE.md three-deck example, GROOVE_INTELLIGENCE.md complementarity).
//!
//! A layer is a percussion/texture passage from another track, beat-aligned on a phrase boundary of
//! the playing track, low end removed, optionally mid-cut, faded in/out over 4 bars. It is only added
//! when the computational models say it *adds* something — activity on steps the main track leaves
//! empty and energy in critical bands it leaves under-occupied — without frequency collision, density
//! overload or a key clash. Otherwise no layer (the spec: remove the layer if it adds no value).
use crate::features::{effective_key, key_relation, TrackModel};
use crate::models::{collision, BANDS};
use crate::schedule::{ramp, set, Automation, Control, Curve, DeckSegment, Schedule};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Layer {
    pub segment_id: String,
    pub deck: u16,
    pub asset_id: String,
    /// content identity of the layer's audio (portable projects, render checks)
    #[serde(default)]
    pub sha256: String,
    pub title: String,
    /// main-sequence track the layer sits over
    pub over_asset_id: String,
    pub source_bar: i64,
    pub bars: i64,
    pub out_start: i64,
    pub out_end: i64,
    pub gain_db: f64,
    pub mid_cut_db: f64,
    /// model scores (0..1): what it adds, and what it risks
    pub complement: f64,
    pub risk: f64,
    pub reasons: Vec<String>,
    /// "solo" (over one playing track) or "bridge" (carried across a transition)
    #[serde(default = "solo_kind")]
    pub kind: String,
    /// bridge only: the incoming main track the layer carries into
    #[serde(default)]
    pub bridge_to: Option<String>,
}
fn solo_kind() -> String { "solo".into() }

#[derive(Debug, Clone, Copy)]
pub struct LayerOptions {
    pub max_decks: u16, pub max_layers: usize, pub max_rate_change: f64, pub master_bpm: f64,
    /// vocal/lead veto (ADR-073): a layer whose lead/vocal-like activity sounds together with the track it sits on for more
    /// than this many seconds is not placed (None = no veto)
    pub lead_max_s: Option<f64>,
}

const LAYER_GAIN_DB: f64 = -6.0;
const FADE_BARS: i64 = 4;
const MARGIN_BARS: i64 = 8;

fn out_frame(g: &DeckSegment, src: f64, fs: f64) -> f64 {
    // a tempo-ride segment (ADR-071) has a piecewise clock; everything else keeps the constant-rate expression
    if g.rate_steps.is_empty() { g.out_start as f64 + (src - g.source_start) * fs / g.source_rate / g.rate } else { g.out_of(src, fs) }
}

fn mean_rows<const N: usize>(rows: &[[f32; N]], a: i64, b: i64) -> Option<[f64; N]> {
    let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(rows.len()));
    if a >= b { return None; }
    let mut acc = [0.0; N];
    for r in &rows[a..b] { for i in 0..N { acc[i] += r[i] as f64; } }
    Some(acc.map(|x| x / (b - a) as f64))
}

fn mean_bark_db(t: &TrackModel, a: i64, b: i64) -> Option<[f64; BANDS]> {
    let (a0, b0) = (a.max(0) as usize, (b.max(0) as usize).min(t.bars.bark_db.len()));
    if a0 >= b0 { return None; }
    let mut acc = [0.0; BANDS];
    for r in &t.bars.bark_db[a0..b0] { for z in 0..BANDS { acc[z] += 10f64.powf(r[z] as f64 / 10.0); } }
    Some(acc.map(|p| 10.0 * (p / (b0 - a0) as f64 + 1e-12).log10()))
}

/// Lead/vocal-like seconds a layer passage would put over the track it sits on (None = not assessable); the veto's input.
fn lead_clash(base: &TrackModel, bb: (i64, i64), lay: &TrackModel, lb: (i64, i64), rate_base: f64) -> Option<f64> {
    crate::models::lead_over(base, bb, lay, lb, crate::models::bar_seconds(base, rate_base)?).map(|l| l.seconds_both)
}

/// What a candidate layer adds and risks over `base_bars` of the base track.
fn assess(base: &TrackModel, bb: (i64, i64), lay: &TrackModel, lb: (i64, i64), rate_base: f64, rate_lay: f64) -> Option<(f64, f64, f64, Vec<String>)> {
    let bh = mean_rows(&base.bars.accent_high, bb.0, bb.1)?;
    let lh = mean_rows(&lay.bars.accent_high, lb.0, lb.1)?;
    let bs = mean_bark_db(base, bb.0, bb.1)?;
    let ls0 = mean_bark_db(lay, lb.0, lb.1)?;
    // processed layer: low end removed, layer gain
    let mut ls = ls0;
    for (z, v) in ls.iter_mut().enumerate() { *v += LAYER_GAIN_DB + if z < 2 { -80.0 } else { 0.0 }; }
    // time complement: layer accent mass on steps where the base is quiet
    let lm: f64 = lh.iter().sum();
    let interlock = if lm > 1e-9 { (0..16).filter(|&s| bh[s] < 0.3).map(|s| lh[s]).sum::<f64>() / lm } else { 0.0 };
    // spectral complement: share of the processed layer that stays audible above the base (not masked)
    let spectral = 1.0 - crate::models::masked_fraction(&ls, &bs);
    let complement = 0.6 * interlock + 0.4 * spectral;
    // risks: collision after processing, density overload, key clash (tonal layers)
    let col = collision(&bs, &ls);
    let dens = TrackModel::bar_mean(&base.bars.onsets_per_beat, bb.0, bb.1).unwrap_or(0.0) + TrackModel::bar_mean(&lay.bars.onsets_per_beat, lb.0, lb.1).unwrap_or(0.0);
    let overload = ((dens - 3.5) / 1.5).clamp(0.0, 1.0);
    // key on the bars that sound together (models::tonal_over); weakly tonal material abstains — the other terms are
    // re-weighted, nothing is imputed; analyses without per-bar chroma keep the whole-track label (unknown = 0.3)
    let risk = match crate::models::tonal_over(base, bb, lay, lb, rate_base, rate_lay) {
        crate::models::Tonal::Assessed(t) => 0.5 * col + 0.3 * overload + 0.2 * t.risk,
        crate::models::Tonal::Weak(_) => (0.5 * col + 0.3 * overload) / 0.8,
        crate::models::Tonal::Unavailable => {
            let rel = key_relation(effective_key(base, rate_base, 0.15), effective_key(lay, rate_lay, 0.15));
            0.5 * col + 0.3 * overload + 0.2 * rel.risk().unwrap_or(0.3)
        }
    }.clamp(0.0, 1.0);
    let mut why = vec![format!("{:.0}% of its accents fall on steps the main track leaves empty", interlock * 100.0)];
    why.push(format!("{:.0}% of it stays audible above the main track (not masked)", spectral * 100.0));
    if col > 0.2 { why.push(format!("some frequency overlap ({:.0}%)", col * 100.0)); }
    Some((complement, risk, col, why))
}

/// Adds layers on decks 3..max_decks over solo spans of `sched` (built by the planner). `used` are ids
/// never used as layers: the main-sequence tracks and anything the brief excludes. Returns the layers added.
pub fn add_layers(models: &[TrackModel], sched: &mut Schedule, used: &[String], o: LayerOptions) -> Vec<Layer> {
    if o.max_decks <= 2 { return vec![]; }
    let fs = sched.rate_hz as f64;
    let main: Vec<DeckSegment> = sched.segments.iter().filter(|s| s.deck < 2).cloned().collect();
    let find = |id: &str| models.iter().find(|m| m.id == id);
    // with a tempo ride the master differs per track: a solo layer follows the steady master of the track it sits on
    let ride = main.iter().any(|s| !s.rate_steps.is_empty());
    let mut out: Vec<Layer> = Vec::new();
    let mut taken: Vec<String> = used.to_vec();
    let mut busy: [Vec<(i64, i64)>; 4] = Default::default();
    // a fade-out ending (planner Ending::FadeOut, automation owner "end") takes the whole mix out:
    // no layer may still be sounding once it starts
    let fade_at = sched.automation.iter().filter(|a| a.owner == "end").map(|a| a.frame).min().unwrap_or(i64::MAX);
    // bridges first: continuity matters most where the foundation changes hands
    // (a bridge spans a handover, where the master ramps: not offered while the tempo rides)
    for b in bridges(models, &main, &taken, o, fs).into_iter().filter(|b| b.out_end <= fade_at) {
        if out.len() >= o.max_layers { break; }
        if taken.contains(&b.asset_id) { continue; }
        place(models, sched, &mut out, &mut busy, &mut taken, b, o, fs);
    }
    for (gi, g) in main.iter().enumerate() {
        if out.len() >= o.max_layers { break; }
        let Some(base) = find(&g.asset_id) else { continue };
        if base.groove.is_none() || base.bars.accent_high.is_empty() { continue; }
        // solo span of this segment: after the previous segment ends, before the next one starts
        let solo_start = main.iter().filter(|o2| o2.out_start < g.out_start).map(|o2| o2.out_end).max().unwrap_or(g.out_start).max(g.out_start);
        let solo_end = main.get(gi + 1).map(|n| n.out_start).unwrap_or(g.out_end).min(g.out_end).min(fade_at);
        // base bars inside the solo span, first phrase start after a margin
        let bar_out = |k: i64| base.bar_frame(k).map(|f| out_frame(g, f, fs));
        let first_bar = (0..base.bar_count()).find(|&k| bar_out(k).is_some_and(|f| f >= solo_start as f64)).unwrap_or(i64::MAX);
        let seg_start_bar = base.segment_at(first_bar).map(|s| s.start_bar).unwrap_or(0);
        let mut kb0 = first_bar + MARGIN_BARS;
        kb0 += (8 - (kb0 - seg_start_bar).rem_euclid(8)) % 8;
        let fits = |len: i64| bar_out(kb0 + len + MARGIN_BARS / 2).is_some_and(|f| f <= solo_end as f64);
        let len = if fits(32) { 32 } else if fits(16) { 16 } else { continue };
        let rate_base = g.rate;
        let o = if ride { LayerOptions { master_bpm: g.rate * base.bpm.unwrap_or(o.master_bpm), ..o } } else { o };
        // candidate sources: unused, tempo-reachable, analysed; starts at passage boundaries with percussion/texture roles
        let mut best: Option<(f64, Layer)> = None;
        for lay in models {
            if taken.contains(&lay.id) || !lay.grid_qualified() || lay.groove.is_none() { continue; }
            if lay.stem_of.as_ref() == Some(&base.id) { continue; }
            let Some(bpm) = lay.bpm else { continue };
            let rate = o.master_bpm / bpm;
            if (rate - 1.0).abs() > o.max_rate_change + 1e-9 { continue; }
            let mut starts: Vec<i64> = lay.passages.iter().filter(|p| p.percussion.max(p.texture) >= 0.5).flat_map(|p| [p.start_bar, p.start_bar + 8, p.start_bar + 16]).collect();
            starts.sort(); starts.dedup();
            for sb in starts.into_iter().filter(|&b| b >= 0 && b + len <= lay.bar_count()).take(6) {
                let Some((complement, risk, col, reasons)) = assess(base, (kb0, kb0 + len), lay, (sb, sb + len), rate_base, rate) else { continue };
                if complement < 0.35 || risk > 0.45 { continue; }
                if let (Some(max), Some(s)) = (o.lead_max_s, lead_clash(base, (kb0, kb0 + len), lay, (sb, sb + len), rate_base)) { if s > max + 1e-9 { continue; } }
                let value = complement - risk;
                if best.as_ref().is_some_and(|b| b.0 >= value) { continue; }
                let (Some(src0), Some(src1), Some(o0)) = (lay.bar_frame(sb), lay.bar_frame(sb + len), bar_out(kb0)) else { continue };
                let out_start = o0.round() as i64;
                let out_end = out_start + ((src1 - src0) * fs / lay.sample_rate / rate).round() as i64;
                let mid_cut_db = if col > 0.25 { -6.0 } else { 0.0 };
                best = Some((value, Layer {
                    segment_id: String::new(), deck: 0, asset_id: lay.id.clone(), sha256: lay.sha256.clone(), title: lay.title.clone(), over_asset_id: base.id.clone(),
                    source_bar: sb, bars: len, out_start, out_end, gain_db: LAYER_GAIN_DB, mid_cut_db, complement, risk, reasons,
                    kind: solo_kind(), bridge_to: None,
                }));
            }
        }
        let Some((_, l)) = best else { continue };
        place(models, sched, &mut out, &mut busy, &mut taken, l, o, fs);
    }
    // a solo layer added after a bridge may have been appended out of time order
    out.sort_by_key(|l| l.out_start);
    sched.automation.sort_by_key(|a| a.frame);
    out
}

/// Puts a chosen layer on the first free extra deck (if any) and writes its segment and automation.
fn place(models: &[TrackModel], sched: &mut Schedule, out: &mut Vec<Layer>, busy: &mut [Vec<(i64, i64)>; 4], taken: &mut Vec<String>, mut l: Layer, o: LayerOptions, fs: f64) {
    let free = |d: u16| busy[d as usize].iter().all(|&(a, b)| l.out_end <= a || l.out_start >= b);
    let Some(deck) = (2..o.max_decks.min(4)).find(|&d| free(d)) else { return };
    let Some(lay) = models.iter().find(|m| m.id == l.asset_id) else { return };
    // a stem never doubles its own source, and only one stem per source track per set
    if let Some(src) = &lay.stem_of {
        let same_source = out.iter().any(|x| models.iter().any(|m| m.id == x.asset_id && m.stem_of.as_ref() == Some(src)));
        if *src == l.over_asset_id || l.bridge_to.as_ref() == Some(src) || same_source { return; }
    }
    l.deck = deck;
    l.segment_id = format!("l{}", out.len());
    let (Some(src0), Some(src1)) = (lay.bar_frame(l.source_bar), lay.bar_frame(l.source_bar + l.bars)) else { return };
    sched.segments.push(DeckSegment {
        id: l.segment_id.clone(), deck, asset_id: lay.id.clone(), source_start: src0, source_end: src1, source_rate: lay.sample_rate,
        out_start: l.out_start, out_end: l.out_end, rate: o.master_bpm / lay.bpm.unwrap(), rate_steps: vec![],
    });
    apply_automation(&mut sched.automation, &l, lay, fs);
    busy[deck as usize].push((l.out_start, l.out_end));
    sched.total_frames = sched.total_frames.max(l.out_end);
    taken.push(l.asset_id.clone());
    out.push(l);
}

fn cosine16(a: &[f64; 16], b: &[f64; 16]) -> f64 {
    let (mut d, mut x, mut y) = (0.0, 0.0, 0.0);
    for i in 0..16 { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
    if x > 1e-12 && y > 1e-12 { d / (x * y).sqrt() } else { 1.0 }
}

const BRIDGE_PAD_BARS: i64 = 8;

/// Bridge candidates: for each handover whose two tracks have different upper-percussion patterns, the
/// best layer that complements *both* sides, from 8 bars before the overlap to 8 bars after it. The model
/// reading: a pattern that carries through while the foundation changes hands gives continuity.
fn bridges(models: &[TrackModel], main: &[DeckSegment], taken: &[String], o: LayerOptions, fs: f64) -> Vec<Layer> {
    let find = |id: &str| models.iter().find(|m| m.id == id);
    let mut out = Vec::new();
    for w in main.windows(2) {
        let (g, h) = (&w[0], &w[1]);
        let (Some(a), Some(b)) = (find(&g.asset_id), find(&h.asset_id)) else { continue };
        if a.groove.is_none() || b.groove.is_none() || g.out_end <= h.out_start || !h.rate_steps.is_empty() { continue; }
        let a_out = |k: i64| a.bar_frame(k).map(|f| out_frame(g, f, fs));
        let b_out = |k: i64| b.bar_frame(k).map(|f| out_frame(h, f, fs));
        // overlap in each track's bars
        let Some(ka0) = (0..a.bar_count()).find(|&k| a_out(k).is_some_and(|f| f >= h.out_start as f64 - 1.0)) else { continue };
        let Some(kb0) = (0..b.bar_count()).find(|&k| b_out(k).is_some_and(|f| f >= h.out_start as f64 - 1.0)) else { continue };
        let n = (ka0..a.bar_count()).take_while(|&k| a_out(k).is_some_and(|f| f < g.out_end as f64 - 1.0)).count() as i64;
        let len = BRIDGE_PAD_BARS + n + BRIDGE_PAD_BARS;
        if n < 4 || len > 64 || ka0 - BRIDGE_PAD_BARS < 0 { continue; }
        // the bridge must start while the outgoing plays alone and end inside the incoming's segment
        let (Some(start), Some(end_b)) = (a_out(ka0 - BRIDGE_PAD_BARS), b_out(kb0 + n + BRIDGE_PAD_BARS)) else { continue };
        if start < g.out_start as f64 || end_b > h.out_end as f64 { continue; }
        // only where the upper groove changes across the handover
        let (Some(pa), Some(pb)) = (mean_rows(&a.bars.accent_high, ka0 - BRIDGE_PAD_BARS, ka0), mean_rows(&b.bars.accent_high, kb0 + n, kb0 + n + BRIDGE_PAD_BARS)) else { continue };
        let change = cosine16(&pa, &pb);
        if change >= 0.7 { continue; }
        let mut best: Option<(f64, Layer)> = None;
        for lay in models {
            if taken.contains(&lay.id) || lay.id == a.id || lay.id == b.id || !lay.grid_qualified() || lay.groove.is_none() { continue; }
            let Some(bpm) = lay.bpm else { continue };
            let rate = o.master_bpm / bpm;
            if (rate - 1.0).abs() > o.max_rate_change + 1e-9 { continue; }
            let mut starts: Vec<i64> = lay.passages.iter().filter(|p| p.percussion.max(p.texture) >= 0.5).flat_map(|p| [p.start_bar, p.start_bar + 8]).collect();
            starts.sort(); starts.dedup();
            for sb in starts.into_iter().filter(|&x| x >= 0 && x + len <= lay.bar_count()).take(6) {
                let Some((ca, ra, cola, _)) = assess(a, (ka0 - BRIDGE_PAD_BARS, ka0 + n), lay, (sb, sb + BRIDGE_PAD_BARS + n), g.rate, rate) else { continue };
                let Some((cb, rb, colb, _)) = assess(b, (kb0, kb0 + n + BRIDGE_PAD_BARS), lay, (sb + BRIDGE_PAD_BARS, sb + len), h.rate, rate) else { continue };
                let (complement, risk) = (ca.min(cb), ra.max(rb));
                if complement < 0.35 || risk > 0.45 { continue; }
                if let Some(max) = o.lead_max_s {
                    let clash = lead_clash(a, (ka0 - BRIDGE_PAD_BARS, ka0 + n), lay, (sb, sb + BRIDGE_PAD_BARS + n), g.rate).unwrap_or(0.0)
                        .max(lead_clash(b, (kb0, kb0 + n + BRIDGE_PAD_BARS), lay, (sb + BRIDGE_PAD_BARS, sb + len), h.rate).unwrap_or(0.0));
                    if clash > max + 1e-9 { continue; }
                }
                let value = complement - risk;
                if best.as_ref().is_some_and(|x| x.0 >= value) { continue; }
                let (Some(s0), Some(s1)) = (lay.bar_frame(sb), lay.bar_frame(sb + len)) else { continue };
                let out_start = start.round() as i64;
                let out_end = out_start + ((s1 - s0) * fs / lay.sample_rate / rate).round() as i64;
                let reasons = vec![
                    format!("carries the upper groove across the handover (patterns of the two tracks agree only {:.0}%)", change.max(0.0) * 100.0),
                    format!("complements both: {:.0}% with '{}', {:.0}% with '{}'", ca * 100.0, a.title, cb * 100.0, b.title),
                ];
                best = Some((value, Layer {
                    segment_id: String::new(), deck: 0, asset_id: lay.id.clone(), sha256: lay.sha256.clone(), title: lay.title.clone(), over_asset_id: a.id.clone(),
                    source_bar: sb, bars: len, out_start, out_end, gain_db: LAYER_GAIN_DB, mid_cut_db: if cola.max(colb) > 0.25 { -6.0 } else { 0.0 },
                    complement, risk, reasons, kind: "bridge".into(), bridge_to: Some(b.id.clone()),
                }));
            }
        }
        if let Some((_, l)) = best { out.push(l); }
    }
    out
}

fn apply_automation(auto: &mut Vec<Automation>, l: &Layer, lay: &TrackModel, fs: f64) {
    let owner = l.segment_id.as_str();
    let d = l.deck;
    let bar = (l.out_end - l.out_start) as f64 / l.bars as f64;
    let at = |k: i64| l.out_start + (k as f64 * bar).round() as i64;
    let _ = fs;
    set(auto, owner, d, Control::Trim, l.out_start, crate::transitions::auto_trim_db(lay));
    for c in [Control::EqHi, Control::EqHiMid] { set(auto, owner, d, c, l.out_start, 0.0); }
    set(auto, owner, d, Control::EqLoMid, l.out_start, l.mid_cut_db);
    set(auto, owner, d, Control::EqLo, l.out_start, -80.0);
    set(auto, owner, d, Control::FilterAssign, l.out_start, 0.0);
    let g = 10f64.powf(l.gain_db / 20.0);
    ramp(auto, owner, d, Control::Fader, l.out_start, at(FADE_BARS), 0.0, g, Curve::EqualPowerIn);
    ramp(auto, owner, d, Control::Fader, at(l.bars - FADE_BARS), l.out_end, g, 0.0, Curve::EqualPowerOut);
}
