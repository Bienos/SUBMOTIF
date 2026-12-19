//! Multideck composition: intelligent layering of a third (and fourth) deck over solo spans of a set
//! (SPECIFICATIONS/JOURNEY_ENGINE.md three-deck example, GROOVE_INTELLIGENCE.md complementarity).
//!
//! A layer is a percussion/texture/vocal passage from another track, beat-aligned on a phrase boundary of
//! the playing track, low end removed, optionally mid-cut, faded in/out over 4 bars. It is only added
//! when the computational models say it *adds* something — activity on steps the main track leaves
//! empty and energy in critical bands it leaves under-occupied — without frequency collision, density
//! overload or a key clash. Otherwise no layer (the spec: remove the layer if it adds no value).
//!
//! Deck roles (ADR-074): percussion layers prefer deck 3, texture and vocal/lead layers deck 4 (with three decks every
//! role uses deck 3). A layer is either played through (16 or 32 bars of the source passage) or a short loop of 1–8 bars
//! repeated across the held bars (an engine loop, `DeckSegment::repeats`). Texture and vocal layers are tonal material: the
//! key must be assessable on the bars that sound together and fit, otherwise they abstain.
use crate::features::{effective_key, key_relation, Passage, TrackModel};
use crate::models::{collision, Tonal, BANDS};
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
    /// what the layer is; it decides the deck it prefers (earlier snapshots read as percussion)
    #[serde(default)]
    pub role: Role,
    /// 0 = the source passage is played through for `bars`; otherwise this many bars of it are repeated across the `bars`
    /// held (a loop; earlier snapshots read as played through)
    #[serde(default)]
    pub loop_bars: i64,
    /// Anticipation (ADR-104): chosen to refresh a long-running groove (opens the music up without a big surprise)
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub refresh: bool,
    /// Anticipation (ADR-104): model surprise where the layer enters (only computed under an active shape)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_surprise: Option<f64>,
}
fn solo_kind() -> String { "solo".into() }

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    /// hats/percussion with no low-end foundation: the low-risk class (deck 3)
    #[default]
    Percussion,
    /// wide, sustained, non-percussive material (deck 4)
    Texture,
    /// a passage dominated by a lead/vocal-like line without drums (deck 4)
    Vocal,
}
impl Role {
    pub fn label(self) -> &'static str { match self { Role::Percussion => "percussion", Role::Texture => "texture", Role::Vocal => "vocal/lead" } }
    /// Extra decks in order of preference (zero-based): percussion loops on deck 3, texture/vocal on deck 4.
    fn decks(self) -> [u16; 2] { match self { Role::Percussion => [2, 3], Role::Texture | Role::Vocal => [3, 2] } }
}

/// Anticipation shape for the layering pass (ADR-104); None = layering exactly as before.
#[derive(Debug, Clone, Copy)]
pub struct LayerExpect<'a> { pub target: &'a crate::shape::ExpectationTarget, pub duration_s: f64, pub weights: Option<[f64; 4]> }

/// Groove run, base uncertainty (next 8 bars without the layer), and the model's (surprise at entry, mean uncertainty)
/// with the layer over the base — or None without analysis v2 data.
fn layer_expectation(base: &TrackModel, kb0: i64, lay: &TrackModel, sb: i64, mid_cut_db: f64, w: Option<[f64; 4]>) -> Option<(u32, f64, f64, f64)> {
    use crate::expectation::{mix, BarObs, Channel, Listener};
    let mut l = w.map(Listener::with_weights).unwrap_or_default();
    let mut run = 0;
    for i in (kb0 - 32).max(0)..kb0 { if let Some(o) = BarObs::from_track(base, i as usize) { run = l.observe(&o).groove_bars; } }
    if l.bars_heard() < crate::expectation::WARM_UP_BARS { return None; }
    let gain = 10f64.powf(LAYER_GAIN_DB / 20.0);
    let (mut alone, mut with) = (l.probe(), l.probe());
    let (mut u0, mut u1, mut s1, mut n) = (0.0, 0.0, 0.0f64, 0.0);
    for i in 0..8 {
        let bo = BarObs::from_track(base, (kb0 + i) as usize)?;
        let lo = BarObs::from_track(lay, (sb + i) as usize)?;
        let a = l.step(&mut alone, &mix(&[Channel { obs: &bo, gain: 1.0, eq_db: [0.0; 4] }])?);
        let b = l.step(&mut with, &mix(&[Channel { obs: &bo, gain: 1.0, eq_db: [0.0; 4] }, Channel { obs: &lo, gain, eq_db: [-80.0, mid_cut_db, mid_cut_db, 0.0] }])?);
        if i < 2 { s1 = s1.max(b.surprise); }
        u0 += a.uncertainty; u1 += b.uncertainty; n += 1.0;
    }
    Some((run, u0 / n, s1, u1 / n))
}

#[derive(Debug, Clone, Copy)]
pub struct LayerOptions {
    pub max_decks: u16, pub max_layers: usize, pub max_rate_change: f64, pub master_bpm: f64,
    /// vocal/lead veto (ADR-073): a layer whose lead/vocal-like activity sounds together with the track it sits on for more
    /// than this many seconds is not placed (None = no veto)
    pub lead_max_s: Option<f64>,
    /// offer short loops (1–8 bars repeated) besides played-through passages (ADR-074)
    pub loops: bool,
}

pub(crate) const LAYER_GAIN_DB: f64 = -6.0;
const FADE_BARS: i64 = 4;
pub(crate) const MARGIN_BARS: i64 = 8;
/// Loop lengths offered (bars). A loop of one beat is a stutter, not a layer; 8 bars is the longest a practitioner loops.
const LOOP_BARS: [i64; 4] = [1, 2, 4, 8];
/// A loop must beat the best played-through passage by this much value (complement − risk): it repeats, a passage develops.
const LOOP_PENALTY: f64 = 0.05;
/// A loop's last bar must resemble its first (cosine of the upper accent patterns): a fill at the seam would repeat every pass.
const LOOP_SEAM_MIN: f64 = 0.7;
/// A passage is vocal/lead material when at least this share of its sixteenths carry a lead-like line and it has no drums.
const VOCAL_MIN_SHARE: f64 = 0.35;
/// Texture and vocal layers are tonal: the key position on the overlapping bars (0 = best of the 12 alignments) must be at most this.
const TONAL_ROLE_MAX_RISK: f64 = 0.35;

pub(crate) fn out_frame(g: &DeckSegment, src: f64, fs: f64) -> f64 {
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

/// The same for a loop of `span` bars from `sb` repeated across the base bars `bb` (bar k of the base sounds with loop bar k mod span).
fn lead_clash_looped(base: &TrackModel, bb: (i64, i64), lay: &TrackModel, sb: i64, span: i64, rate_base: f64) -> Option<f64> {
    let (mut total, mut k) = (0.0, bb.0);
    while k < bb.1 {
        let end = (k + span).min(bb.1);
        total += lead_clash(base, (k, end), lay, (sb, sb + (end - k)), rate_base)?;
        k = end;
    }
    Some(total)
}

/// What a candidate layer adds and risks over `base_bars` of the base track.
pub(crate) struct Assessment {
    pub complement: f64, pub risk: f64, pub col: f64, pub why: Vec<String>,
    /// key position on the overlapping bars (0 = best alignment) when it could be judged; None = abstained (weak or missing pitch evidence)
    pub tonal: Option<f64>,
}

pub(crate) fn assess(base: &TrackModel, bb: (i64, i64), lay: &TrackModel, lb: (i64, i64), rate_base: f64, rate_lay: f64) -> Option<Assessment> {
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
    let (risk, tonal) = match crate::models::tonal_over(base, bb, lay, lb, rate_base, rate_lay) {
        Tonal::Assessed(t) => (0.5 * col + 0.3 * overload + 0.2 * t.risk, Some(t.risk)),
        Tonal::Weak(_) => ((0.5 * col + 0.3 * overload) / 0.8, None),
        Tonal::Unavailable => {
            let rel = key_relation(effective_key(base, rate_base, 0.15), effective_key(lay, rate_lay, 0.15));
            (0.5 * col + 0.3 * overload + 0.2 * rel.risk().unwrap_or(0.3), None)
        }
    };
    let risk = risk.clamp(0.0, 1.0);
    let mut why = vec![format!("{:.0}% of its accents fall on steps the main track leaves empty", interlock * 100.0)];
    why.push(format!("{:.0}% of it stays audible above the main track (not masked)", spectral * 100.0));
    if col > 0.2 { why.push(format!("some frequency overlap ({:.0}%)", col * 100.0)); }
    Some(Assessment { complement, risk, col, why, tonal })
}

/// Texture and vocal layers are tonal material: they need a key judged on the overlapping bars and a fitting one. Texture is
/// defined by stereo width, not pitch, so where nothing pitched can be judged it is accepted on masking and rhythm alone (as
/// before); a vocal/lead layer is pitched by definition and abstains instead.
fn tonal_ok(role: Role, a: &Assessment) -> bool {
    match (role, a.tonal) {
        (Role::Percussion, _) | (Role::Texture, None) => true,
        (_, Some(risk)) => risk <= TONAL_ROLE_MAX_RISK,
        (Role::Vocal, None) => false,
    }
}

// ------------------------------------------------------------------ source windows: what a layer can play

/// A way to play part of a source track as a layer: its role, first bar and (for a loop) the bars repeated; 0 = played through.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Window { role: Role, sb: i64, loop_bars: i64 }

/// Mean share of 16ths with a lead/vocal-like line over bars [a, b) (None without the analyser-0.4 masks).
fn lead_share(t: &TrackModel, a: i64, b: i64) -> Option<f64> {
    let m = &t.bars.lead_mask;
    if m.is_empty() || m.len() != t.bars.start_frame.len() { return None; }
    let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(m.len()));
    (a < b).then(|| m[a..b].iter().map(|x| x.count_ones() as f64).sum::<f64>() / (16 * (b - a)) as f64)
}

/// The role a passage can play as a layer, if any: drum-less lead-dominated material is vocal/lead, otherwise the larger of the
/// analyser's percussion and texture scores when it reaches 0.5.
fn passage_role(t: &TrackModel, p: &Passage) -> Option<Role> {
    if p.percussion < 0.5 && lead_share(t, p.start_bar, p.end_bar).is_some_and(|s| s >= VOCAL_MIN_SHARE) { return Some(Role::Vocal); }
    let (pc, tx) = (p.percussion, p.texture);
    if !(pc.max(tx) >= 0.5) { return None; }
    Some(if pc.is_finite() && (!tx.is_finite() || pc >= tx) { Role::Percussion } else { Role::Texture })
}

/// Played-through windows: the passage starts (+ `offsets` bars), as before.
fn through_windows(lay: &TrackModel, len: i64, offsets: &[i64]) -> Vec<Window> {
    let mut v: Vec<(i64, Role)> = lay.passages.iter().filter_map(|p| passage_role(lay, p).map(|r| (p, r)))
        .flat_map(|(p, r)| offsets.iter().map(move |&o| (p.start_bar + o, r))).collect();
    v.sort_by_key(|x| x.0);
    v.dedup_by_key(|x| x.0);
    v.into_iter().filter(|&(b, _)| b >= 0 && b + len <= lay.bar_count()).take(6).map(|(sb, role)| Window { role, sb, loop_bars: 0 }).collect()
}

/// Loop windows: 1/2/4/8 bars from the first bars of each percussion/texture passage, aligned to their own length, whose last bar
/// resembles the first (no fill at the seam). Vocal/lead material is not looped (a sung phrase repeated mechanically reads as a glitch).
fn loop_windows(lay: &TrackModel) -> Vec<Window> {
    let mut v: Vec<Window> = Vec::new();
    for p in &lay.passages {
        let Some(role) = passage_role(lay, p) else { continue };
        if role == Role::Vocal { continue; }
        for &l in &LOOP_BARS {
            for off in [0i64, 4, 8, 12] {
                let sb = p.start_bar + off;
                if off % l != 0 || sb < 0 || sb + l > p.end_bar || sb + l > lay.bar_count() { continue; }
                if l >= 2 {
                    let rows = &lay.bars.accent_high;
                    let (Some(first), Some(last)) = (rows.get(sb as usize), rows.get((sb + l - 1) as usize)) else { continue };
                    let (f, g) = (first.map(f64::from), last.map(f64::from));
                    if cosine16(&f, &g) < LOOP_SEAM_MIN { continue; }
                }
                v.push(Window { role, sb, loop_bars: l });
            }
        }
    }
    // longest loop first: of equally good loops the one with the most variety wins the tie
    v.sort_by_key(|w| (std::cmp::Reverse(w.loop_bars), w.sb));
    v.dedup_by_key(|w| (w.loop_bars, w.sb));
    // a handful per loop length keeps the search small
    let mut seen = [0usize; 9];
    v.retain(|w| { let n = &mut seen[w.loop_bars as usize]; *n += 1; *n <= 4 });
    v
}

/// Adds layers on decks 3..max_decks over solo spans of `sched` (built by the planner). `used` are ids
/// never used as layers: the main-sequence tracks and anything the brief excludes. Returns the layers added.
/// `fixed`: layers kept verbatim (inside a locked span), placed first on their own decks.
/// `protected`: output spans of locked runs; no new layer may overlap them.
pub fn add_layers(models: &[TrackModel], sched: &mut Schedule, used: &[String], fixed: &[Layer], protected: &[(i64, i64)], o: LayerOptions, expect: Option<LayerExpect>) -> Vec<Layer> {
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
    for l in fixed { place(models, sched, &mut out, &mut busy, &mut taken, l.clone(), o, fs, protected, true); }
    // bridges first: continuity matters most where the foundation changes hands
    // (a bridge spans a handover, where the master ramps: not offered while the tempo rides)
    for b in bridges(models, &main, &taken, o, fs).into_iter().filter(|b| b.out_end <= fade_at) {
        if out.len() >= o.max_layers { break; }
        if taken.contains(&b.asset_id) { continue; }
        place(models, sched, &mut out, &mut busy, &mut taken, b, o, fs, protected, false);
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
        let mut first_kb = first_bar + MARGIN_BARS;
        first_kb += (8 - (first_kb - seg_start_bar).rem_euclid(8)) % 8;
        let rate_base = g.rate;
        let o = if ride { LayerOptions { master_bpm: g.rate * base.bpm.unwrap_or(o.master_bpm), ..o } } else { o };
        // candidate sources: unused, tempo-reachable, analysed; played-through passages (and, if allowed, short loops) from the
        // percussion/texture/vocal passages of each source; a loop must beat the best passage by LOOP_PENALTY
        let mut best: Option<(f64, Layer)> = None;
        // with an Anticipation shape, later starts in the span are considered too (a refresh is for a groove that has run)
        let kbs: Vec<i64> = if expect.is_some() { vec![first_kb, first_kb + 16, first_kb + 32] } else { vec![first_kb] };
        for kb0 in kbs {
        let fits = |len: i64| bar_out(kb0 + len + MARGIN_BARS / 2).is_some_and(|f| f <= solo_end as f64);
        let len = if fits(32) { 32 } else if fits(16) { 16 } else { continue };
        for lay in models {
            if taken.contains(&lay.id) || !lay.grid_qualified() || lay.groove.is_none() { continue; }
            if lay.stem_of.as_ref() == Some(&base.id) { continue; }
            let Some(bpm) = lay.bpm else { continue };
            let rate = o.master_bpm / bpm;
            if (rate - 1.0).abs() > o.max_rate_change + 1e-9 { continue; }
            let mut windows = through_windows(lay, len, &[0, 8, 16]);
            if o.loops { windows.extend(loop_windows(lay)); }
            for w in windows {
                let span = if w.loop_bars > 0 { w.loop_bars } else { len };
                if len % span != 0 { continue; }
                let (bb, lb) = ((kb0, kb0 + len), (w.sb, w.sb + span));
                let Some(a) = assess(base, bb, lay, lb, rate_base, rate) else { continue };
                if a.complement < 0.35 || a.risk > 0.45 || !tonal_ok(w.role, &a) { continue; }
                let clash = lead_clash_looped(base, bb, lay, w.sb, span, rate_base);
                if let (Some(max), Some(s)) = (o.lead_max_s, clash) { if s > max + 1e-9 { continue; } }
                let mut value = a.complement - a.risk - if w.loop_bars > 0 { LOOP_PENALTY } else { 0.0 };
                let (Some(src0), Some(src1), Some(o0)) = (lay.bar_frame(w.sb), lay.bar_frame(w.sb + span), bar_out(kb0)) else { continue };
                let out_start = o0.round() as i64;
                let out_end = out_start + ((len / span) as f64 * (src1 - src0) * fs / lay.sample_rate / rate).round() as i64;
                let mid_cut_db = if a.col > 0.25 { -6.0 } else { 0.0 };
                let mut reasons = a.why.clone();
                if w.loop_bars > 0 { reasons.push(format!("loops bars {}–{} of its own groove {} times to hold {} bars", w.sb + 1, w.sb + span, len / span, len)); }
                if w.role == Role::Vocal { reasons.push(format!("vocal/lead line over a main track with {:.1} s of its own at the same time; key position {:.0}% (0 = best alignment)", clash.unwrap_or(0.0), a.tonal.unwrap_or(0.0) * 100.0)); }
                // Anticipation shape (ADR-104): settled stretches refuse layers that surprise; long-running grooves
                // prefer a layer that opens the music up (more uncertainty) without a big surprise
                let (mut refresh, mut model_surprise) = (false, None);
                if let Some(e) = expect {
                    let x = (out_start as f64 / fs / e.duration_s.max(1.0)).clamp(0.0, 1.0);
                    if let (Some((ts, tu)), Some((run, u0, s1, u1))) = (e.target.at(x), layer_expectation(base, kb0, lay, w.sb, mid_cut_db, e.weights)) {
                        if ts < 0.2 && s1 > ts + 0.25 { continue; }
                        let infl = e.target.influence;
                        refresh = run >= 32 && tu.is_some_and(|t| t > u0 + 0.05) && s1 <= ts + 0.3 && u1 >= u0 + 0.03;
                        value += infl * (if refresh { 0.3 * (u1 - u0).clamp(0.0, 1.0) / 0.2 } else { 0.0 } - 0.5 * (s1 - ts).abs());
                        model_surprise = Some(s1);
                        if refresh { reasons.push(format!("refresh: the groove had run {run} bars; model uncertainty {:.0}% → {:.0}% with a small surprise ({:.0}%)", u0 * 100.0, u1 * 100.0, s1 * 100.0)); }
                        else { reasons.push(format!("model surprise at entry {:.0}% (shape wants {:.0}%)", s1 * 100.0, ts * 100.0)); }
                    }
                }
                if best.as_ref().is_some_and(|b| b.0 >= value) { continue; }
                best = Some((value, Layer {
                    segment_id: String::new(), deck: 0, asset_id: lay.id.clone(), sha256: lay.sha256.clone(), title: lay.title.clone(), over_asset_id: base.id.clone(),
                    source_bar: w.sb, bars: len, out_start, out_end, gain_db: LAYER_GAIN_DB, mid_cut_db, complement: a.complement, risk: a.risk, reasons,
                    kind: solo_kind(), bridge_to: None, role: w.role, loop_bars: w.loop_bars, refresh, model_surprise,
                }));
            }
        }
        }
        let Some((_, l)) = best else { continue };
        place(models, sched, &mut out, &mut busy, &mut taken, l, o, fs, protected, false);
    }
    // a solo layer added after a bridge may have been appended out of time order
    out.sort_by_key(|l| l.out_start);
    sched.automation.sort_by_key(|a| a.frame);
    out
}

/// Puts a chosen layer on the first free extra deck (if any) and writes its segment and automation.
/// `keep`: a layer carried over from a locked span keeps its deck and may lie inside `protected`.
#[allow(clippy::too_many_arguments)]
fn place(models: &[TrackModel], sched: &mut Schedule, out: &mut Vec<Layer>, busy: &mut [Vec<(i64, i64)>; 4], taken: &mut Vec<String>, mut l: Layer, o: LayerOptions, fs: f64, protected: &[(i64, i64)], keep: bool) {
    if !keep && protected.iter().any(|&(a, b)| l.out_start < b && l.out_end > a) { return; }
    let free = |d: u16| busy[d as usize].iter().all(|&(a, b)| l.out_end <= a || l.out_start >= b);
    // a kept (locked) layer stays on its deck; otherwise the role's own deck first (percussion deck 3, texture/vocal
    // deck 4), the other extra deck if that one is busy
    let deck = if keep { Some(l.deck).filter(|&d| (2..o.max_decks.min(4)).contains(&d) && free(d)) } else { l.role.decks().into_iter().filter(|&d| d < o.max_decks.min(4)).find(|&d| free(d)) };
    let Some(deck) = deck else { return };
    let Some(lay) = models.iter().find(|m| m.id == l.asset_id) else { return };
    // a stem never doubles its own source, and only one stem per source track per set
    if let Some(src) = &lay.stem_of {
        let same_source = out.iter().any(|x| models.iter().any(|m| m.id == x.asset_id && m.stem_of.as_ref() == Some(src)));
        if *src == l.over_asset_id || l.bridge_to.as_ref() == Some(src) || same_source { return; }
    }
    l.deck = deck;
    l.segment_id = format!("l{}", out.len());
    // a loop plays its few bars `repeats` times; a played-through layer plays all `bars` once
    let span = if l.loop_bars > 0 { l.loop_bars } else { l.bars };
    let (Some(src0), Some(src1)) = (lay.bar_frame(l.source_bar), lay.bar_frame(l.source_bar + span)) else { return };
    sched.segments.push(DeckSegment {
        id: l.segment_id.clone(), deck, asset_id: lay.id.clone(), source_start: src0, source_end: src1, source_rate: lay.sample_rate,
        out_start: l.out_start, out_end: l.out_end, rate: o.master_bpm / lay.bpm.unwrap(), rate_steps: vec![], repeats: (l.bars / span).max(1) as u32,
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
            for w in through_windows(lay, len, &[0, 8]) {
                let sb = w.sb;
                let Some(x) = assess(a, (ka0 - BRIDGE_PAD_BARS, ka0 + n), lay, (sb, sb + BRIDGE_PAD_BARS + n), g.rate, rate) else { continue };
                let Some(y) = assess(b, (kb0, kb0 + n + BRIDGE_PAD_BARS), lay, (sb + BRIDGE_PAD_BARS, sb + len), h.rate, rate) else { continue };
                let (complement, risk) = (x.complement.min(y.complement), x.risk.max(y.risk));
                if complement < 0.35 || risk > 0.45 || !tonal_ok(w.role, &x) || !tonal_ok(w.role, &y) { continue; }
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
                    format!("complements both: {:.0}% with '{}', {:.0}% with '{}'", x.complement * 100.0, a.title, y.complement * 100.0, b.title),
                ];
                best = Some((value, Layer {
                    segment_id: String::new(), deck: 0, asset_id: lay.id.clone(), sha256: lay.sha256.clone(), title: lay.title.clone(), over_asset_id: a.id.clone(),
                    source_bar: sb, bars: len, out_start, out_end, gain_db: LAYER_GAIN_DB, mid_cut_db: if x.col.max(y.col) > 0.25 { -6.0 } else { 0.0 },
                    complement, risk, reasons, kind: "bridge".into(), bridge_to: Some(b.id.clone()), role: w.role, loop_bars: 0, refresh: false, model_surprise: None,
                }));
            }
        }
        if let Some((_, l)) = best { out.push(l); }
    }
    out
}

pub(crate) fn apply_automation(auto: &mut Vec<Automation>, l: &Layer, lay: &TrackModel, fs: f64) {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::Passage;
    use crate::planner::tests::{synth, with_groove};
    use crate::schedule::{has_errors, validate};
    use std::collections::HashMap;

    const BASE_STEPS: &[usize] = &[0, 4, 8, 12];
    const OFF_STEPS: &[usize] = &[2, 6, 10, 14];
    fn pat(steps: &[usize]) -> [f32; 16] { let mut r = [0.0; 16]; for &s in steps { r[s] = 1.0; } r }
    fn triad(root: usize) -> [f32; 12] { let mut c = [0.0; 12]; for i in [0, 4, 7] { c[(root + i) % 12] = 1.0 / 3.0; } c }

    /// 120 BPM track (one bar = 2 s) with an upper-accent pattern per bar, a flat spectrum, a triad chroma and passages
    /// `(start, end, percussion, texture)`.
    fn track(id: &str, n: i64, db: f32, accents: impl Fn(usize) -> [f32; 16], chroma: [f32; 12], share: f64, passages: &[(i64, i64, f64, f64)]) -> TrackModel {
        let mut t = with_groove(synth(id, n, &[(0, n, "core")], &[]), BASE_STEPS);
        let nb = n as usize;
        t.bars.accent_high = (0..nb).map(accents).collect();
        t.bars.bark_db = vec![[db; 24]; nb];
        t.bars.chroma = vec![chroma; nb];
        t.bars.tonal_share = vec![share; nb];
        t.bars.lead_mask = vec![0; nb];
        t.passages = passages.iter().map(|&(a, b, pc, tx)| Passage { start_bar: a, end_bar: b, energy_db: 40.0, start_energy_db: 40.0, end_energy_db: 40.0, kick_ratio: 0.0, foundation: 0.0, percussion: pc, texture: tx }).collect();
        t
    }
    fn base() -> TrackModel { track("BASE", 96, 40.0, |_| pat(BASE_STEPS), triad(0), 0.8, &[]) }
    fn main_schedule(b: &TrackModel) -> Schedule {
        let (s0, s1) = (b.bar_frame(0).unwrap(), b.bar_frame(b.bar_count()).unwrap());
        let g = DeckSegment { id: "p0".into(), deck: 0, asset_id: b.id.clone(), source_start: s0, source_end: s1, source_rate: b.sample_rate, out_start: 0, out_end: (s1 - s0).round() as i64, rate: 1.0, rate_steps: vec![], repeats: 1 };
        Schedule { rate_hz: 44100, total_frames: g.out_end, segments: vec![g], automation: vec![] }
    }
    fn opts(decks: u16, loops: bool) -> LayerOptions { LayerOptions { max_decks: decks, max_layers: 4, max_rate_change: 0.06, master_bpm: 120.0, lead_max_s: Some(2.0), loops } }
    fn run(layer_src: TrackModel, decks: u16, loops: bool) -> (Vec<Layer>, Schedule, Vec<TrackModel>) {
        let b = base();
        let mut sched = main_schedule(&b);
        let models = vec![b.clone(), layer_src];
        let layers = add_layers(&models, &mut sched, &[b.id.clone()], &[], &[], opts(decks, loops), None);
        (layers, sched, models)
    }
    fn valid(sched: &Schedule, models: &[TrackModel]) -> bool {
        let frames: HashMap<String, f64> = models.iter().map(|m| (m.id.clone(), m.frames)).collect();
        !has_errors(&validate(sched, &frames, 0.06, 4))
    }

    fn placed_deck(role: Role, window: (i64, i64), max_decks: u16, busy: &mut [Vec<(i64, i64)>; 4], out: &mut Vec<Layer>, sched: &mut Schedule, models: &[TrackModel]) -> Option<u16> {
        let l = Layer { segment_id: String::new(), deck: 0, asset_id: "SRC".into(), sha256: String::new(), title: "SRC".into(), over_asset_id: "BASE".into(), source_bar: 0, bars: 16,
            out_start: window.0, out_end: window.1, gain_db: LAYER_GAIN_DB, mid_cut_db: 0.0, complement: 0.5, risk: 0.1, reasons: vec![], kind: "solo".into(), bridge_to: None, role, loop_bars: 0, refresh: false, model_surprise: None };
        let before = out.len();
        place(models, sched, out, busy, &mut vec![], l, opts(max_decks, true), 44100.0, &[], false);
        (out.len() > before).then(|| out.last().unwrap().deck)
    }

    #[test]
    fn roles_choose_their_deck_and_fall_back_to_the_other_extra_deck() {
        let models = vec![base(), track("SRC", 64, 20.0, |_| pat(OFF_STEPS), triad(0), 0.8, &[(0, 64, 0.8, 0.1)])];
        let fresh = || (Default::default(), Vec::new(), main_schedule(&models[0]));
        // four decks: percussion on deck 3 (index 2), texture and vocal/lead on deck 4 (index 3)
        let (mut busy, mut out, mut sched): ([Vec<(i64, i64)>; 4], Vec<Layer>, Schedule) = fresh();
        assert_eq!(placed_deck(Role::Percussion, (0, 1000), 4, &mut busy, &mut out, &mut sched, &models), Some(2));
        assert_eq!(placed_deck(Role::Texture, (2000, 3000), 4, &mut busy, &mut out, &mut sched, &models), Some(3));
        assert_eq!(placed_deck(Role::Vocal, (4000, 5000), 4, &mut busy, &mut out, &mut sched, &models), Some(3));
        // with three decks there is one extra deck: every role uses it
        let (mut busy, mut out, mut sched) = fresh();
        assert_eq!(placed_deck(Role::Texture, (0, 1000), 3, &mut busy, &mut out, &mut sched, &models), Some(2));
        // a role whose deck is busy takes the other extra deck; with both busy the layer is not placed
        let (mut busy, mut out, mut sched) = fresh();
        assert_eq!(placed_deck(Role::Percussion, (0, 1000), 4, &mut busy, &mut out, &mut sched, &models), Some(2));
        assert_eq!(placed_deck(Role::Percussion, (500, 1500), 4, &mut busy, &mut out, &mut sched, &models), Some(3));
        assert_eq!(placed_deck(Role::Percussion, (600, 900), 4, &mut busy, &mut out, &mut sched, &models), None);
        let (mut busy, mut out, mut sched) = fresh();
        assert_eq!(placed_deck(Role::Vocal, (0, 1000), 4, &mut busy, &mut out, &mut sched, &models), Some(3));
        assert_eq!(placed_deck(Role::Texture, (500, 1500), 4, &mut busy, &mut out, &mut sched, &models), Some(2));
    }

    #[test]
    fn a_short_loop_is_offered_where_no_passage_fits_and_a_fill_at_the_seam_shortens_it() {
        // bars 0–2 interlock with the base, bar 3 is a fill, the rest of the passage collides with it: no 16/32-bar passage
        // complements the base, but a loop of the first bars does. The 4-bar loop ends on the fill and is refused; 2 bars is used.
        let accents = |b: usize| if b < 3 { pat(OFF_STEPS) } else if b == 3 { pat(&[1, 3, 5]) } else { pat(BASE_STEPS) };
        let src = || track("LOOPY", 64, 20.0, accents, triad(0), 0.8, &[(0, 64, 0.8, 0.1)]);
        let (none, ..) = run(src(), 4, false);
        assert!(none.is_empty(), "played through, nothing complements: {none:?}");
        let (layers, sched, models) = run(src(), 4, true);
        assert_eq!(layers.len(), 1, "{layers:?}");
        let l = &layers[0];
        assert_eq!((l.role, l.loop_bars, l.source_bar, l.deck), (Role::Percussion, 2, 0, 2), "{l:?}");
        // the segment plays the two source bars `repeats` times and the output length is exactly that
        let g = sched.segments.iter().find(|g| g.id == l.segment_id).unwrap();
        assert_eq!(g.repeats as i64 * l.loop_bars, l.bars);
        let src_bar = models[1].bar_frame(2).unwrap() - models[1].bar_frame(0).unwrap();
        assert_eq!(g.source_end - g.source_start, src_bar);
        assert_eq!(l.out_end - l.out_start, (g.repeats as f64 * src_bar).round() as i64);
        assert!(valid(&sched, &models));
        assert!(l.reasons.iter().any(|r| r.contains("loops bars 1–2")), "{:?}", l.reasons);
        // a passage that works played through is played through (a loop must beat it by LOOP_PENALTY)
        let good = track("GOOD", 64, 20.0, |_| pat(OFF_STEPS), triad(0), 0.8, &[(0, 64, 0.8, 0.1)]);
        let (layers, sched, models) = run(good, 4, true);
        assert_eq!((layers.len(), layers[0].loop_bars), (1, 0), "{layers:?}");
        assert_eq!(sched.segments.iter().find(|g| g.id == layers[0].segment_id).unwrap().repeats, 1);
        assert!(valid(&sched, &models));
    }

    #[test]
    fn vocal_layers_need_a_fitting_key_and_texture_layers_only_where_it_can_be_judged() {
        let vocal = |chroma: [f32; 12], share: f64| { let mut t = track("VOC", 64, 20.0, |_| pat(OFF_STEPS), chroma, share, &[(0, 64, 0.1, 0.1)]); t.bars.lead_mask = vec![0x0FFF; 64]; t };
        let texture = |chroma: [f32; 12], share: f64| track("TEX", 64, 20.0, |_| pat(OFF_STEPS), chroma, share, &[(0, 64, 0.1, 0.8)]);
        // fitting key: a vocal/lead layer sits on deck 4 and is not looped
        let (l, sched, models) = run(vocal(triad(0), 0.8), 4, true);
        assert_eq!(l.len(), 1, "{l:?}");
        assert_eq!((l[0].role, l[0].deck, l[0].loop_bars), (Role::Vocal, 3, 0));
        assert!(l[0].reasons.iter().any(|r| r.contains("vocal/lead")), "{:?}", l[0].reasons);
        assert!(valid(&sched, &models));
        // a semitone away is the harshest alignment: refused for both tonal roles
        assert!(run(vocal(triad(1), 0.8), 4, true).0.is_empty(), "clashing key");
        assert!(run(texture(triad(1), 0.8), 4, true).0.is_empty(), "clashing key");
        // too little pitched material to judge: the vocal layer abstains, the texture (defined by width, not pitch) does not
        assert!(run(vocal(triad(0), 0.1), 4, true).0.is_empty(), "key not assessable");
        let (t, _, _) = run(texture(triad(0), 0.1), 4, true);
        assert_eq!((t.len(), t[0].role, t[0].deck), (1, Role::Texture, 3), "{t:?}");
        // percussion is not held to the key at all
        let perc = track("PERC", 64, 20.0, |_| pat(OFF_STEPS), triad(1), 0.8, &[(0, 64, 0.8, 0.1)]);
        assert_eq!(run(perc, 4, true).0.len(), 1);
    }
}
