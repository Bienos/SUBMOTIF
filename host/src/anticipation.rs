//! Anticipation in the Booth (ADR-099 E2): the Expectation Engine fed live from the decks.
//! - Lanes: the model's surprise and saturation for each deck's coming bars.
//! - Best moment: a suggested entry bar for each cued deck among the next three phrase boundaries.
//! - Next track: the crate ranked for the current moment and the chosen intent.
//! Advisory only: nothing here moves a control, starts a deck or touches the master. Runs on a host
//! thread from telemetry and analysis data, never in the audio callback. All values are model
//! estimates (see expectation.rs), not measurements of a listener.
use crate::expectation::{mix, BarObs, BarState, Channel, Listener, Probe};
use crate::features::{effective_key, key_relation, TrackModel};
use crate::models::{anticipation, groove_fit, overlap_masking, phrase_fit, signature, similarity};
use crate::transitions::{Junction, Recipe};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// What the DJ wants next: keep it rolling, a clear lift on the phrase, or a reset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Intent { #[default] Keep, Lift, Reset }

impl Intent {
    /// Target model surprise for the entry (0..1).
    pub fn target(self) -> f64 { match self { Intent::Keep => 0.15, Intent::Lift => 0.5, Intent::Reset => 0.8 } }
}

/// One deck as the mixer currently plays it.
#[derive(Debug, Clone)]
pub struct DeckInput<'a> {
    pub deck: u16,
    pub model: Option<&'a TrackModel>,
    pub playing: bool,
    /// source frames
    pub position_frames: f64,
    pub cue_frames: f64,
    /// linear 0..1 (fader × crossfader × trim)
    pub gain: f64,
    /// low, low-mid, high-mid, high (dB, −80 = kill)
    pub eq_db: [f64; 4],
    pub rate: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LanePoint {
    pub bar: i64,
    /// source frame where the bar starts
    pub frame: f64,
    pub surprise: f64,
    pub saturation: f64,
    /// starts an 8-bar phrase
    pub phrase: bool,
    /// already heard (false = model prediction)
    pub past: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DeckLane { pub deck: u16, pub points: Vec<LanePoint> }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Moment {
    /// bar of the playing track where the cued track would enter
    pub exit_bar: i64,
    pub exit_frame: f64,
    /// bar of the cued track at its cue
    pub entry_bar: i64,
    pub entry_frame: f64,
    pub bars_until: i64,
    /// beats from now until the entry (the countdown)
    pub beats_until: f64,
    pub surprise: f64,
    pub risk: f64,
    pub score: f64,
    pub on_phrase: bool,
    pub build_release: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct EntryAdvice {
    pub deck: u16,
    pub outgoing_deck: u16,
    pub moments: Vec<Moment>,
    /// index into `moments`; None when no moment is good enough (said, never guessed)
    pub suggestion: Option<usize>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct NextTrack {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub score: f64,
    pub surprise: f64,
    pub risk: f64,
    pub entry_bar: i64,
    pub entry_frame: f64,
    pub bars_until: i64,
    pub rate: f64,
    pub key_relation: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct NowState {
    pub deck: u16,
    pub surprise: f64,
    pub uncertainty: f64,
    pub saturation: f64,
    pub groove_bars: u32,
    pub cause: &'static str,
    pub warming_up: bool,
    pub bars_to_phrase: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BoothAnticipation {
    pub intent: Intent,
    pub now: Option<NowState>,
    pub lanes: Vec<DeckLane>,
    pub entry: Vec<EntryAdvice>,
    pub next: Vec<NextTrack>,
    /// library tracks without analysis v2 (listed, never ranked)
    pub not_analysed: usize,
    /// mixable tracks left out because no entry in the next three phrases clears the clash-risk/score bar
    pub too_risky: usize,
    pub note: Option<String>,
}

fn bar_at(t: &TrackModel, frame: f64) -> Option<usize> {
    let k = t.bars.start_frame.partition_point(|&f| f <= frame);
    (k > 0 && k <= t.bars.start_frame.len()).then(|| k - 1)
}
fn next_phrases(t: &TrackModel, after: usize, n: usize) -> Vec<usize> {
    (after + 1..t.bars.start_frame.len()).filter(|&b| phrase_fit(t, b as i64) >= 1.0).take(n).collect()
}

struct OnAir<'a> { d: &'a DeckInput<'a>, t: &'a TrackModel, bar: usize }

fn on_air<'a>(decks: &'a [DeckInput<'a>]) -> Vec<OnAir<'a>> {
    decks.iter().filter(|d| d.playing && d.gain > 0.05).filter_map(|d| {
        let t = d.model?;
        Some(OnAir { d, t, bar: bar_at(t, d.position_frames)? })
    }).collect()
}
fn dominant<'a, 'b>(v: &'b [OnAir<'a>]) -> Option<&'b OnAir<'a>> {
    v.iter().fold(None, |m: Option<&OnAir>, x| match m { Some(y) if y.d.gain >= x.d.gain => Some(y), _ => Some(x) })
}

/// The bar heard `off` bars from now if the current mix carries on unchanged.
fn mix_ahead(air: &[OnAir], off: i64, exclude: Option<u16>) -> Option<BarObs> {
    let obs: Vec<(BarObs, &DeckInput)> = air.iter().filter(|a| Some(a.d.deck) != exclude).filter_map(|a| {
        let b = a.bar as i64 + off;
        (b >= 0).then(|| BarObs::from_track(a.t, b as usize)).flatten().map(|o| (o, a.d))
    }).collect();
    mix(&obs.iter().map(|(o, d)| Channel { obs: o, gain: d.gain, eq_db: d.eq_db }).collect::<Vec<_>>())
}

/// Live model of the mix heard in the Booth.
#[derive(Debug, Clone, Default)]
pub struct LiveAnticipation {
    listener: Listener,
    last: Option<(u16, String, usize)>,
    history: BTreeMap<u16, Vec<(i64, f64, BarState)>>,
    played: BTreeSet<String>,
    pub intent: Intent,
}

const HISTORY_BARS: usize = 64;
const LANE_PAST: usize = 16;
const LANE_AHEAD: i64 = 16;
const OVERLAP: usize = 16;
const MAX_RATE_CHANGE: f64 = 0.06;
/// An entry is suggested (and a track ranked) only above this score and below this clash risk.
const MIN_SCORE: f64 = 0.25;
const MAX_RISK: f64 = 0.7;

impl LiveAnticipation {
    pub fn new() -> Self { Self::default() }
    pub fn reset(&mut self) { let intent = self.intent; *self = Self::default(); self.intent = intent; }
    pub fn played(&self) -> &BTreeSet<String> { &self.played }

    /// Hears every bar the leading deck has started since the last call (at most 8 catch-up bars).
    /// Returns the states heard. Call at any rate; nothing happens within a bar.
    pub fn update(&mut self, decks: &[DeckInput]) -> Vec<BarState> {
        let air = on_air(decks);
        let Some(dom) = dominant(&air) else { return vec![] };
        let id = dom.t.id.clone();
        let offs: Vec<i64> = match &self.last {
            Some((d, i, lb)) if *d == dom.d.deck && *i == id && dom.bar > *lb => ((dom.bar.saturating_sub(8)).max(lb + 1)..=dom.bar).map(|b| b as i64 - dom.bar as i64).collect(),
            Some((d, i, lb)) if *d == dom.d.deck && *i == id && dom.bar == *lb => vec![],
            _ => vec![0],
        };
        let mut out = Vec::new();
        for off in offs {
            let Some(o) = mix_ahead(&air, off, None) else { continue };
            let st = self.listener.observe(&o);
            for a in &air {
                let b = a.bar as i64 + off;
                if b < 0 { continue; }
                let h = self.history.entry(a.d.deck).or_default();
                h.push((b, a.t.bars.start_frame.get(b as usize).copied().unwrap_or(0.0), st.clone()));
                if h.len() > HISTORY_BARS { h.remove(0); }
            }
            out.push(st);
        }
        for a in &air { if a.d.gain > 0.3 { self.played.insert(a.t.id.clone()); } }
        self.last = Some((dom.d.deck, id, dom.bar));
        out
    }

    fn moment(&self, air: &[OnAir], dom: &OnAir, prefix: &Probe, exit: usize, c: &TrackModel, entry: usize, target: f64) -> Option<(Moment, Vec<(i64, f64, BarState)>)> {
        let mut pr = prefix.clone();
        let lead = exit as i64 - dom.bar as i64;
        let mut states = Vec::new();
        for i in 0..OVERLAP {
            let cb = entry + i;
            let Some(co) = BarObs::from_track(c, cb) else { break };
            let ab = exit + i;
            let ao = BarObs::from_track(dom.t, ab);
            let others: Vec<(BarObs, &DeckInput)> = air.iter().filter(|a| a.d.deck != dom.d.deck).filter_map(|a| BarObs::from_track(a.t, (a.bar as i64 + lead + i as i64) as usize).map(|o| (o, a.d))).collect();
            let first = i < OVERLAP / 2;
            let mut ch: Vec<Channel> = others.iter().map(|(o, d)| Channel { obs: o, gain: d.gain, eq_db: d.eq_db }).collect();
            if let Some(ao) = &ao {
                let mut eq = dom.d.eq_db; if !first { eq[0] = -80.0; }
                ch.push(Channel { obs: ao, gain: dom.d.gain, eq_db: eq });
            }
            ch.push(Channel { obs: &co, gain: dom.d.gain * if first { 0.8 } else { 1.0 }, eq_db: [if first { -80.0 } else { 0.0 }, 0.0, 0.0, 0.0] });
            let Some(m) = mix(&ch) else { break };
            states.push((cb as i64, c.bars.start_frame[cb], self.listener.step(&mut pr, &m)));
        }
        if states.len() < 2 { return None; }
        let surprise = [0usize, 1, OVERLAP / 2].iter().filter_map(|&i| states.get(i)).map(|s| s.2.surprise).fold(0.0, f64::max);
        let j = Junction { recipe: Recipe::BassSwap, exit_bar: exit as i64, entry_bar: entry as i64, overlap_bars: OVERLAP as u32, reveal: crate::transitions::Reveal::Phrase };
        // rhythm clashes can block on their own; frequency masking mostly decides the technique (ADR-051: percussion-first
        // or filter when full-range overlaps collide), so it counts at half weight, like the key relation below
        let risks: Vec<f64> = [groove_fit(dom.t, c, &j).map(|g| g.risk), overlap_masking(dom.t, c, &j).map(|m| 0.5 * m.risk)].into_iter().flatten().collect();
        let mut risk = if risks.is_empty() { 0.5 } else { risks.iter().cloned().fold(0.0, f64::max) };
        let rate = dom.t.bpm.zip(c.bpm).map(|(a, b)| a * dom.d.rate / b).unwrap_or(1.0);
        if let Some(kr) = key_relation(effective_key(dom.t, dom.d.rate, 0.15), effective_key(c, rate, 0.15)).risk() { risk = risk.max(0.5 * kr); }
        let an = anticipation(dom.t, c, &j);
        let (pf, br) = an.map(|a| (a.phrase_fit, a.build_release)).unwrap_or((0.0, false));
        let score = 1.0 - (surprise - target).abs() - 0.5 * risk + 0.1 * pf + if br { 0.1 } else { 0.0 };
        let fpb = dom.t.frames_per_beat.unwrap_or(1.0).max(1.0);
        let exit_frame = dom.t.bars.start_frame[exit];
        Some((Moment {
            exit_bar: exit as i64, exit_frame, entry_bar: entry as i64, entry_frame: c.bars.start_frame[entry],
            bars_until: lead, beats_until: ((exit_frame - dom.d.position_frames) / fpb).max(0.0),
            surprise, risk, score, on_phrase: phrase_fit(dom.t, exit as i64) >= 1.0, build_release: br,
        }, states))
    }

    /// Everything the Booth shows, for the current deck state and library.
    pub fn snapshot(&self, decks: &[DeckInput], library: &[TrackModel], k: usize) -> BoothAnticipation {
        let target = self.intent.target();
        let air = on_air(decks);
        let mut out = BoothAnticipation { intent: self.intent, now: None, lanes: vec![], entry: vec![], next: vec![], not_analysed: 0, too_risky: 0, note: None };
        let Some(dom) = dominant(&air) else {
            out.note = Some("Play a deck to start Anticipation.".into());
            return out;
        };
        let bars_to_phrase = next_phrases(dom.t, dom.bar, 1).first().map(|&b| b as i64 - dom.bar as i64);
        if let Some((_, _, s)) = self.history.get(&dom.d.deck).and_then(|h| h.last()) {
            out.now = Some(NowState { deck: dom.d.deck, surprise: s.surprise, uncertainty: s.uncertainty, saturation: s.saturation, groove_bars: s.groove_bars, cause: s.cause, warming_up: s.warming_up, bars_to_phrase });
        }
        if dom.t.groove.is_none() { out.note = Some("The playing track has no analysis v2 data: re-analyse it to use Anticipation.".into()); }
        // lanes for decks on air: heard bars, then the model's view of the coming bars if the mix carries on
        let ahead: Vec<Option<BarObs>> = (1..=LANE_AHEAD).map(|off| mix_ahead(&air, off, None)).collect();
        let mut pr = self.listener.probe();
        let ahead_states: Vec<Option<BarState>> = ahead.iter().map(|o| o.as_ref().map(|o| self.listener.step(&mut pr, o))).collect();
        for a in &air {
            let mut points: Vec<LanePoint> = self.history.get(&a.d.deck).map(|h| h.iter().rev().take(LANE_PAST).rev().map(|(b, f, s)| LanePoint {
                bar: *b, frame: *f, surprise: s.surprise, saturation: s.saturation, phrase: phrase_fit(a.t, *b) >= 1.0, past: true }).collect()).unwrap_or_default();
            for (i, s) in ahead_states.iter().enumerate() {
                let b = a.bar as i64 + 1 + i as i64;
                if let (Some(s), Some(&f)) = (s, a.t.bars.start_frame.get(b as usize)) {
                    points.push(LanePoint { bar: b, frame: f, surprise: s.surprise, saturation: s.saturation, phrase: phrase_fit(a.t, b) >= 1.0, past: false });
                }
            }
            out.lanes.push(DeckLane { deck: a.d.deck, points });
        }
        if dom.t.groove.is_none() { return out; }
        let heard = self.listener.bars_heard();
        if heard < crate::expectation::WARM_UP_BARS {
            out.note = Some(format!("Warming up: the model has heard {heard} of {} bars. Suggestions start after that.", crate::expectation::WARM_UP_BARS));
            for d in decks.iter().filter(|d| !d.playing && d.model.is_some() && d.deck != dom.d.deck) {
                out.entry.push(EntryAdvice { deck: d.deck, outgoing_deck: dom.d.deck, moments: vec![], suggestion: None, reason: "Warming up: no suggestion yet.".into() });
            }
            return out;
        }
        // shared prefixes: the current mix carrying on until each of the next three phrase boundaries
        let exits = next_phrases(dom.t, dom.bar, 3);
        let prefixes: Vec<(usize, Probe)> = exits.iter().map(|&e| {
            let mut p = self.listener.probe();
            for off in 1..(e as i64 - dom.bar as i64) { if let Some(o) = mix_ahead(&air, off, None) { self.listener.step(&mut p, &o); } }
            (e, p)
        }).collect();
        let evaluate = |c: &TrackModel, entry: usize| -> Vec<(Moment, Vec<(i64, f64, BarState)>)> {
            prefixes.iter().filter_map(|(e, p)| self.moment(&air, dom, p, *e, c, entry, target)).collect()
        };
        // best moment for each cued deck
        for d in decks.iter().filter(|d| !d.playing && d.deck != dom.d.deck) {
            let Some(c) = d.model else { continue };
            let mut adv = EntryAdvice { deck: d.deck, outgoing_deck: dom.d.deck, moments: vec![], suggestion: None, reason: String::new() };
            let Some(entry) = bar_at(c, d.cue_frames + 1.0).or(Some(0)).filter(|_| c.groove.is_some() && !c.bars.bark_db.is_empty()) else {
                adv.reason = "Not analysed for Anticipation (analysis v2 needed): no suggestion.".into();
                out.entry.push(adv);
                continue;
            };
            let ms = evaluate(c, entry);
            let best = ms.iter().enumerate().max_by(|a, b| a.1 .0.score.partial_cmp(&b.1 .0.score).unwrap().then(b.0.cmp(&a.0)));
            match best {
                Some((i, (m, st))) if m.score >= MIN_SCORE && m.risk < MAX_RISK => {
                    adv.suggestion = Some(i);
                    adv.reason = format!("On the phrase in {} bars: model surprise {:.2} (target {:.2}), clash risk {:.2}{}.", m.bars_until, m.surprise, target, m.risk,
                        if m.build_release { ", the outgoing build resolves into it" } else { "" });
                    out.lanes.push(DeckLane { deck: d.deck, points: st.iter().map(|(b, f, s)| LanePoint { bar: *b, frame: *f, surprise: s.surprise, saturation: s.saturation, phrase: phrase_fit(c, *b) >= 1.0, past: false }).collect() });
                }
                Some(_) => adv.reason = "No good entry in the next three phrases (clash risk high or far from the target). Move the cue or pick another track.".into(),
                None => adv.reason = "Not enough bars left in either track to judge an entry.".into(),
            }
            adv.moments = ms.into_iter().map(|x| x.0).collect();
            out.entry.push(adv);
        }
        // next track for right now
        let loaded: BTreeSet<&str> = decks.iter().filter_map(|d| d.model.map(|m| m.id.as_str())).collect();
        let abpm = dom.t.bpm.map(|b| b * dom.d.rate);
        let asig = signature(dom.t);
        let mut ranked: Vec<NextTrack> = Vec::new();
        for t in library.iter().filter(|t| !loaded.contains(t.id.as_str()) && !self.played.contains(&t.id) && t.stem_of.is_none()) {
            if t.groove.is_none() || t.bars.bark_db.is_empty() { out.not_analysed += 1; continue; }
            let (Some(ab), Some(tb)) = (abpm, t.bpm) else { continue };
            let rate = ab / tb;
            if (rate - 1.0).abs() > MAX_RATE_CHANGE + 1e-9 { continue; }
            let rel = key_relation(effective_key(dom.t, dom.d.rate, 0.15), effective_key(t, rate, 0.15));
            if rel.risk().is_some_and(|r| r >= 0.9) { continue; }
            let entry = t.cues.iter().filter(|c| c.role == "entry").map(|c| c.bar).min().unwrap_or(0).max(0) as usize;
            let Some(m) = evaluate(t, entry).into_iter().map(|x| x.0).max_by(|a, b| a.score.partial_cmp(&b.score).unwrap().then(b.exit_bar.cmp(&a.exit_bar))) else { continue };
            // the same bar as an entry suggestion: never offer a track the Booth would refuse to time
            if m.score < MIN_SCORE || m.risk >= MAX_RISK { out.too_risky += 1; continue; }
            let sim = asig.as_ref().zip(signature(t)).map(|(a, b)| similarity(a, &b));
            let mut why = vec![match sim { Some(s) if s > 0.9 => "similar groove", Some(s) if s > 0.7 => "related groove", Some(_) => "new material", None => "groove unknown" }.to_string()];
            if let (Some(a), Some(b)) = (dom.t.centroid_hz, t.centroid_hz) {
                if b > a * 1.15 { why.push("brighter top end".into()) } else if b < a / 1.15 { why.push("darker".into()) }
            }
            why.push(format!("lands on the phrase in {} bars", m.bars_until));
            ranked.push(NextTrack { id: t.id.clone(), title: t.title.clone(), artist: t.artist.clone(), score: m.score, surprise: m.surprise, risk: m.risk,
                entry_bar: m.entry_bar, entry_frame: m.entry_frame, bars_until: m.bars_until, rate, key_relation: format!("{rel:?}").to_lowercase(), reason: why.join(", ") });
        }
        ranked.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap().then(a.id.cmp(&b.id)));
        ranked.truncate(k);
        out.next = ranked;
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::{synth, with_groove};

    fn track(id: &str, hats: &[usize], tilt: f32) -> TrackModel {
        let mut t = with_groove(synth(id, 64, &[(0, 64, "core")], &[(0, "entry", 0.9)]), hats);
        for r in t.bars.bark_db.iter_mut() { for (z, b) in r.iter_mut().enumerate() { *b += tilt * (z as f32 - 12.0); } }
        t
    }
    fn deck<'a>(n: u16, t: &'a TrackModel, playing: bool, bar: usize, cue_bar: usize) -> DeckInput<'a> {
        DeckInput { deck: n, model: Some(t), playing, position_frames: t.bars.start_frame[bar] + 10.0, cue_frames: t.bars.start_frame[cue_bar], gain: 1.0, eq_db: [0.0; 4], rate: 1.0 }
    }
    fn played(a: &TrackModel, bars: usize) -> LiveAnticipation {
        let mut live = LiveAnticipation::new();
        for b in 0..bars { live.update(&[deck(0, a, true, b, 0)]); }
        live
    }

    #[test]
    fn live_stream_matches_the_estimated_stream() {
        let a = track("A", &[2, 6, 10, 14], 0.0);
        let mut live = LiveAnticipation::new();
        let mut est = Listener::new();
        for b in 0..24 {
            // several polls within a bar change nothing
            let mut got = live.update(&[deck(0, &a, true, b, 0)]);
            assert!(live.update(&[deck(0, &a, true, b, 0)]).is_empty());
            let o = BarObs::from_track(&a, b).unwrap();
            assert_eq!(got.pop().unwrap(), est.observe(&mix(&[Channel { obs: &o, gain: 1.0, eq_db: [0.0; 4] }]).unwrap()));
        }
        // a jump of three bars catches up bar by bar
        assert_eq!(live.update(&[deck(0, &a, true, 26, 0)]).len(), 3);
    }

    #[test]
    fn suggested_entry_is_on_the_phrase_and_follows_the_cue() {
        let a = track("A", &[2, 6, 10, 14], 0.0);
        let b = track("B", &[2, 6, 10, 14], 1.5);
        let live = played(&a, 21);
        let s = live.snapshot(&[deck(0, &a, true, 20, 0), deck(1, &b, false, 0, 0)], &[], 5);
        let adv = &s.entry[0];
        let m = &adv.moments[adv.suggestion.unwrap_or_else(|| panic!("a suggestion: {} {:?}", adv.reason, adv.moments))];
        assert_eq!(m.exit_bar % 8, 0, "phrase boundary");
        assert!(m.exit_bar > 20 && adv.moments.len() == 3);
        assert!((m.beats_until - (m.exit_bar - 20) as f64 * 4.0).abs() < 0.01, "countdown {}", m.beats_until);
        assert_eq!(m.entry_bar, 0);
        let early = played(&a, 3).snapshot(&[deck(0, &a, true, 2, 0), deck(1, &b, false, 0, 0)], &[b.clone()], 5);
        assert!(early.entry[0].suggestion.is_none() && early.entry[0].reason.contains("Warming up") && early.next.is_empty(), "no guesses while warming up");
        let moved = live.snapshot(&[deck(0, &a, true, 20, 0), deck(1, &b, false, 0, 16)], &[], 5);
        assert_eq!(moved.entry[0].moments[0].entry_bar, 16, "the entry follows the cue");
        assert!(s.now.is_some() && s.lanes.iter().any(|l| l.deck == 1 && !l.points.is_empty()));
    }

    #[test]
    fn intent_orders_the_next_track() {
        let a = track("A", &[2, 6, 10, 14], 0.0);
        let same = track("SAME", &[2, 6, 10, 14], 0.8);
        let diff = track("DIFF", &[0, 2, 3, 6, 7, 10, 11, 14, 15], 1.5);
        let lib = vec![a.clone(), same.clone(), diff.clone()];
        let mut live = played(&a, 33);
        let order = |live: &LiveAnticipation| live.snapshot(&[deck(0, &a, true, 32, 0)], &lib, 5).next.iter().map(|n| n.id.clone()).collect::<Vec<_>>();
        live.intent = Intent::Keep;
        assert_eq!(order(&live), vec!["SAME", "DIFF"], "keep it rolling prefers the same groove");
        live.intent = Intent::Lift;
        assert_eq!(order(&live), vec!["DIFF", "SAME"], "lift prefers the contrasting track");
    }

    #[test]
    fn missing_analysis_gives_no_suggestion() {
        let a = track("A", &[2, 6, 10, 14], 0.0);
        let mut bare = synth("BARE", 64, &[(0, 64, "core")], &[]);
        bare.groove = None;
        let live = played(&a, 21);
        let mut bare2 = bare.clone(); bare2.id = "BARE2".into();
        let s = live.snapshot(&[deck(0, &a, true, 20, 0), deck(1, &bare, false, 0, 0)], &[bare2], 5);
        assert!(s.entry[0].suggestion.is_none() && s.entry[0].reason.contains("Not analysed"));
        assert!(s.next.is_empty() && s.not_analysed == 1);
        assert!(LiveAnticipation::new().snapshot(&[], &[], 5).note.is_some());
    }
}
