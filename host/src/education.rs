//! Guided listening lessons (roadmap A8). Each lesson builds an A/B pair of real transitions from the
//! user's own analysed library that differ in exactly one technique, plus the model measurements that
//! explain the difference. The UI renders both through the normal preview path (the host revalidates
//! every proposal), so the learner hears what the Transition lab and Set Maker actually do.
//! Measurements are computational models of the material, not judgements of taste.
use serde::Serialize;

use crate::features::TrackModel;
use crate::schedule;
use crate::transitions::{self, entry_bars, exit_bars, Junction, Proposal, Recipe};

const MAX_RATE: f64 = 0.08;
/// bound the pair search on large libraries (lessons need a good example, not the global optimum)
const MAX_TRACKS: usize = 40;

#[derive(Debug, Clone, Serialize)]
pub struct Example {
    pub label: &'static str,
    pub from_id: String,
    pub to_id: String,
    pub from_title: String,
    pub to_title: String,
    pub proposal: Proposal,
    pub listen_for: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Measure {
    pub name: &'static str,
    pub a: Option<f64>,
    pub b: Option<f64>,
    /// which direction the model treats as cleaner ("lower" | "higher"), or "neither" for a musical choice
    pub better: &'static str,
    pub explain: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct Lesson {
    pub id: &'static str,
    pub title: &'static str,
    pub idea: &'static str,
    pub examples: Vec<Example>,
    pub measures: Vec<Measure>,
    /// why the lesson cannot be built from this library (examples empty)
    pub unavailable: Option<String>,
}

fn usable(m: &TrackModel) -> bool { m.bpm.is_some() && m.grid_qualified() }

fn proposal(a: &TrackModel, b: &TrackModel, recipe: Recipe, n: u32, exit: i64, entry: i64) -> Option<Proposal> {
    let (ba, bb) = (a.bpm?, b.bpm?);
    let (ra, rb) = (1.0, ba / bb);
    let j = Junction { recipe, exit_bar: exit, entry_bar: entry, overlap_bars: n, reveal: crate::transitions::Reveal::Phrase };
    let issues = transitions::feasibility(a, b, &j, rb, MAX_RATE);
    if schedule::has_errors(&issues) { return None; }
    let estimate = transitions::estimate(a, b, &j, ra, rb, MAX_RATE);
    Some(Proposal { junction: j, rate_out: ra, rate_in: rb, estimate, issues })
}

fn example(label: &'static str, a: &TrackModel, b: &TrackModel, p: Proposal, listen_for: &str) -> Example {
    Example { label, from_id: a.id.clone(), to_id: b.id.clone(), from_title: a.title.clone(), to_title: b.title.clone(),
              proposal: p, listen_for: listen_for.to_string() }
}

/// Ordered pairs of usable tracks within tempo reach, closest tempo first.
fn pairs(models: &[TrackModel]) -> Vec<(&TrackModel, &TrackModel)> {
    let ts: Vec<&TrackModel> = models.iter().filter(|m| usable(m)).take(MAX_TRACKS).collect();
    let mut v = Vec::new();
    for a in &ts {
        for b in &ts {
            if a.id == b.id { continue; }
            let r = a.bpm.unwrap() / b.bpm.unwrap();
            if (r - 1.0).abs() <= MAX_RATE { v.push((*a, *b, (r.ln()).abs())); }
        }
    }
    v.sort_by(|x, y| x.2.partial_cmp(&y.2).unwrap().then_with(|| x.0.title.cmp(&y.0.title)).then_with(|| x.1.title.cmp(&y.1.title)));
    v.into_iter().map(|(a, b, _)| (a, b)).collect()
}

fn unavailable(id: &'static str, title: &'static str, idea: &'static str, why: &str) -> Lesson {
    Lesson { id, title, idea, examples: vec![], measures: vec![], unavailable: Some(why.to_string()) }
}

const NEED: &str = "Add and analyse at least two tracks within 8% tempo of each other, with confirmed beat grids.";

fn bass_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("bass", "One bass at a time");
    let idea = "Two kick drums and basslines sounding together blur the low end, even when the level is kept \
                steady. A bass exchange keeps one low end at a time and swaps them on the beat.";
    for (a, b) in ps {
        let (Some(&x), Some(&e)) = (exit_bars(a, 16, 16).first(), entry_bars(b, 16).first()) else { continue };
        let (Some(pa), Some(pb)) = (proposal(a, b, Recipe::Blend, 16, x, e), proposal(a, b, Recipe::BassSwap, 16, x, e)) else { continue };
        let col = |p: &Proposal| p.estimate.masking.as_ref().map(|m| m.collision);
        if !(col(&pb).unwrap_or(1.0) < col(&pa).unwrap_or(0.0)) { continue; }
        let measures = vec![
            Measure { name: "Band collision", a: col(&pa), b: col(&pb), better: "lower",
                      explain: "critical-band model of the overlap with each technique's EQ: shared frequency regions, low bands weighted double" },
        ];
        return Lesson { id, title, idea, measures, unavailable: None, examples: vec![
            example("A", a, b, pa, "Blend: the incoming low end fades in across the second half, so for several bars both basslines play together (each lowered to keep the level steady); listen for a less defined kick and bass."),
            example("B", a, b, pb, "Bass exchange: the incoming bass is held back, then swaps in one beat at the phrase; the low end stays clean."),
        ] };
    }
    unavailable(id, title, idea, NEED)
}

fn phrase_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("phrase", "Change on the phrase");
    let idea = "Electronic music is built in 8- and 16-bar phrases. A change that lands on a phrase boundary \
                sounds intended; the same change four bars off sounds like a mistake, even when the beats match.";
    let fit = |p: &Proposal| p.estimate.anticipation.as_ref().map(|r| r.phrase_fit);
    for (a, b) in ps {
        for &x in exit_bars(a, 16, 16).iter().take(3) {
            for &e in entry_bars(b, 16).iter().take(2) {
                let Some(pa) = proposal(a, b, Recipe::BassSwap, 16, x, e) else { continue };
                // the same transition moved four bars (later, or earlier near the end of the track): same
                // technique and overlap, but the changes land mid-phrase
                for d in [4i64, -4] {
                    let Some(pb) = proposal(a, b, Recipe::BassSwap, 16, x + d, e + d.max(0)) else { continue };
                    if !(fit(&pa).unwrap_or(0.0) > fit(&pb).unwrap_or(0.0) + 0.2) { continue; }
                    let when = if d > 0 { "Four bars late" } else { "Four bars early" };
                    return Lesson { id, title, idea, unavailable: None,
                        measures: vec![Measure { name: "Phrase fit", a: fit(&pa), b: fit(&pb), better: "higher",
                                                 explain: "share of the exit, swap and entry points that fall on 8/16-bar phrase boundaries" }],
                        examples: vec![
                            example("A", a, b, pa, "On the phrase: the incoming starts and the bass swaps where both tracks expect a change."),
                            example("B", a, b, pb, &format!("{when}: identical technique, but the changes land mid-phrase; listen for the swap arriving at an unexpected moment.")),
                        ] };
                }
            }
        }
    }
    unavailable(id, title, idea, if ps.is_empty() { NEED } else { "No pair in this library has room to move the same transition off the phrase (tracks too short around their exit points)." })
}

fn groove_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("groove", "Interlocking grooves");
    let idea = "Percussion from two tracks can interlock (hats and shakers on different sixteenths) or collide \
                (on the same ones, getting louder and busier). Layering works best with parts that interlock.";
    let mut best: Option<(f64, &TrackModel, &TrackModel, Proposal)> = None;
    let mut worst: Option<(f64, &TrackModel, &TrackModel, Proposal)> = None;
    for (a, b) in ps {
        let (Some(&x), Some(&e)) = (exit_bars(a, 16, 16).first(), entry_bars(b, 16).first()) else { continue };
        let Some(p) = proposal(a, b, Recipe::PercussionFirst, 16, x, e) else { continue };
        let Some(hc) = p.estimate.groove.as_ref().map(|g| g.high_collision) else { continue };
        if best.as_ref().is_none_or(|v| hc < v.0) { best = Some((hc, a, b, p.clone())); }
        if worst.as_ref().is_none_or(|v| hc > v.0) { worst = Some((hc, a, b, p)); }
    }
    let (Some(lo), Some(hi)) = (best, worst) else { return unavailable(id, title, idea, NEED) };
    if hi.0 - lo.0 < 0.1 {
        return unavailable(id, title, idea, "The analysed grooves in this library are too similar to give a contrast; add percussion tools or tracks with different hat patterns.");
    }
    let g = |p: &Proposal| p.estimate.groove.as_ref().map(|g| g.high_collision);
    let d = |p: &Proposal| p.estimate.groove.as_ref().map(|g| g.combined_density);
    Lesson { id, title, idea, unavailable: None,
        measures: vec![
            Measure { name: "High-band collision", a: g(&lo.3), b: g(&hi.3), better: "lower",
                      explain: "share of upper-percussion hits landing on the same sixteenth steps" },
            Measure { name: "Combined density", a: d(&lo.3), b: d(&hi.3), better: "lower",
                      explain: "onsets per beat of both tracks together during the overlap" },
        ],
        examples: vec![
            example("A", lo.1, lo.2, lo.3, "Interlocking: the incoming percussion fills gaps between the outgoing hits."),
            example("B", hi.1, hi.2, hi.3, "Colliding: hits land on the same steps; listen for a busier, flatter top end."),
        ] }
}

fn filter_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("filter", "Make space with a filter");
    let idea = "In the second half of a handover the outgoing track can be high-passed away instead of only \
                losing its bass: its mids and lows leave together, so the incoming track sounds alone sooner.";
    let pres = |p: &Proposal| p.estimate.masking.as_ref().map(|m| m.outgoing_presence);
    for (a, b) in ps {
        let (Some(&x), Some(&e)) = (exit_bars(a, 16, 16).first(), entry_bars(b, 16).first()) else { continue };
        let (Some(pa), Some(pb)) = (proposal(a, b, Recipe::BassSwap, 16, x, e), proposal(a, b, Recipe::FilterOut, 16, x, e)) else { continue };
        if !(pres(&pb).unwrap_or(1.0) < pres(&pa).unwrap_or(0.0) - 0.02) { continue; }
        return Lesson { id, title, idea, unavailable: None,
            measures: vec![
                Measure { name: "Outgoing presence", a: pres(&pa), b: pres(&pb), better: "lower",
                          explain: "share of the outgoing track's loudness (critical-band loudness model) left in the second half of the overlap" },
            ],
            examples: vec![
                example("A", a, b, pa, "Bass exchange: the outgoing keeps its mids and highs until it fades in the last quarter."),
                example("B", a, b, pb, "Filter-assisted: after the swap the outgoing is high-passed upward; listen for it thinning out and the incoming opening up."),
            ] };
    }
    unavailable(id, title, idea, if ps.is_empty() { NEED } else { "No pair in this library gives a measurable difference between the two techniques." })
}

fn tempo_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("tempo", "Tempo changes move the pitch");
    let idea = "Matching tempo by speeding a track up or down also shifts its pitch unless key lock is on. \
                A small change is inaudible; a few percent moves basslines and pads against the other track. \
                Previews here play without key lock, like a turntable.";
    let rate = |p: &Proposal| (p.rate_in - 1.0).abs();
    let mut lo: Option<(&TrackModel, &TrackModel, Proposal)> = None;
    let mut hi: Option<(&TrackModel, &TrackModel, Proposal)> = None;
    for (a, b) in ps {
        let (Some(&x), Some(&e)) = (exit_bars(a, 16, 16).first(), entry_bars(b, 16).first()) else { continue };
        let Some(p) = proposal(a, b, Recipe::BassSwap, 16, x, e) else { continue };
        if lo.as_ref().is_none_or(|v| rate(&p) < rate(&v.2)) { lo = Some((a, b, p.clone())); }
        if hi.as_ref().is_none_or(|v| rate(&p) > rate(&v.2)) { hi = Some((a, b, p)); }
    }
    let (Some(lo), Some(hi)) = (lo, hi) else { return unavailable(id, title, idea, NEED) };
    if !(rate(&lo.2) <= 0.01 && rate(&hi.2) >= 0.02) {
        return unavailable(id, title, idea, "This library has no contrast between a near-equal and a clearly different tempo (needs one pair within 1% and one 2–8% apart).");
    }
    let pct = |p: &Proposal| Some((p.rate_in - 1.0).abs() * 100.0);
    let semi = |p: &Proposal| Some(p.estimate.pitch_shift_semitones.abs());
    let dir = |p: &Proposal| if p.rate_in > 1.0 { "faster and higher" } else { "slower and lower" };
    Lesson { id, title, idea, unavailable: None,
        measures: vec![
            Measure { name: "Tempo change (%)", a: pct(&lo.2), b: pct(&hi.2), better: "lower", explain: "how much the incoming track is sped up or slowed down" },
            Measure { name: "Pitch shift (semitones)", a: semi(&lo.2), b: semi(&hi.2), better: "lower", explain: "pitch change without key lock: 12 × log2(rate)" },
        ],
        examples: vec![
            example("A", lo.0, lo.1, lo.2.clone(), &format!("Nearly the same tempo: the incoming plays {:.1}% {}; nothing to hear.", rate(&lo.2) * 100.0, dir(&lo.2))),
            example("B", hi.0, hi.1, hi.2.clone(), &format!("The incoming plays {:.1}% {} ({:.2} semitones); listen to its bassline and pads against the outgoing.", rate(&hi.2) * 100.0, dir(&hi.2), hi.2.estimate.pitch_shift_semitones.abs())),
        ] }
}

/// All lessons for the current library. Pure function of the analysed models.
// ------------------------------------------------------------------ expectation lessons (ADR-107)

const EXPECT_NOTE: &str = "Model estimates of musical expectation (Anticipation), not listener measurements.";

/// Same transition, the incoming track's low end (and highs) revealed on the phrase vs held back until after the build.
fn reveal_lesson(ps: &[(&TrackModel, &TrackModel)]) -> Lesson {
    let (id, title) = ("reveal", "When to reveal the next track");
    let idea = "The moment the incoming track's bass (and, held back longer, its hi-hats) becomes audible is a choice. \
                Revealed on the phrase, the change arrives where it is expected; held back until after the build, the \
                listener waits longer and the payoff lands later. Neither is right: it is how you shape anticipation.";
    for (a, b) in ps {
        let (Some(&x), Some(&e)) = (exit_bars(a, 16, 16).first(), entry_bars(b, 16).first()) else { continue };
        let Some(pa) = proposal(a, b, Recipe::BassSwap, 16, x, e) else { continue };
        let Some(curves) = crate::setmap::reveal_curves(a, b, &pa.junction) else { continue };
        let get = |r: transitions::Reveal| curves.iter().find(|c| c.reveal == r);
        let (Some(cp), Some(cb)) = (get(transitions::Reveal::Phrase), get(transitions::Reveal::AfterBuild)) else { continue };
        if cb.peak_bar <= cp.peak_bar + 2 { continue; }
        let mut pb = pa.clone();
        pb.junction.reveal = transitions::Reveal::AfterBuild;
        let peak = |c: &crate::setmap::RevealCurve| c.surprise.get(c.peak_bar).copied();
        return Lesson { id, title, idea, unavailable: None,
            measures: vec![
                Measure { name: "Model surprise peaks at overlap bar", a: Some(cp.peak_bar as f64 + 1.0), b: Some(cb.peak_bar as f64 + 1.0), better: "neither", explain: EXPECT_NOTE },
                Measure { name: "Peak model surprise", a: peak(cp), b: peak(cb), better: "neither", explain: "information content of the bar given what was heard before, 0..1" },
            ],
            examples: vec![
                example("A", a, b, pa, "On the phrase: the new bass swaps in halfway through the overlap, where a change is expected."),
                example("B", a, b, pb, "After the build: the new bass and hi-hats wait until three quarters through, so the change lands later and bigger."),
            ] };
    }
    unavailable(id, title, idea, "Needs two tempo-compatible tracks with analysis v2 data whose hi-hats or low end differ.")
}

/// Same outgoing track and technique into a next track the model hears as settling vs one it hears as a surprise.
fn settle_lesson(models: &[TrackModel]) -> Lesson {
    let (id, title) = ("settle", "Settle or surprise");
    let idea = "Hypnotic sets keep expectations steady; exploratory ones keep surprising. The same handover technique \
                into two different next tracks shows the difference: one continues what the listener expects, the other \
                breaks it.";
    let ts: Vec<&TrackModel> = models.iter().filter(|m| usable(m)).take(MAX_TRACKS).collect();
    for a in &ts {
        let Some(&x) = exit_bars(a, 16, 16).first() else { continue };
        let Some(mem) = crate::setmap::outgoing_memory(a, x, None) else { continue };
        let mut scored: Vec<(f64, &TrackModel, Proposal)> = ts.iter().filter(|b| b.id != a.id).filter_map(|b| {
            let r = a.bpm? / b.bpm?;
            if (r - 1.0).abs() > MAX_RATE { return None; }
            let e = *entry_bars(b, 16).first()?;
            let p = proposal(a, b, Recipe::BassSwap, 16, x, e)?;
            let h = crate::setmap::handover(&mem, a, b, &p.junction)?;
            Some((h.surprise, *b, p))
        }).collect();
        if scored.len() < 2 { continue; }
        scored.sort_by(|p, q| p.0.partial_cmp(&q.0).unwrap().then_with(|| p.1.title.cmp(&q.1.title)));
        let (lo, hi) = (scored.first().unwrap(), scored.last().unwrap());
        if hi.0 - lo.0 < 0.2 { continue; }
        return Lesson { id, title, idea, unavailable: None,
            measures: vec![Measure { name: "Model surprise at the handover", a: Some(lo.0), b: Some(hi.0), better: "neither", explain: EXPECT_NOTE }],
            examples: vec![
                example("A", a, lo.1, lo.2.clone(), "Settles: the next track continues what the ear expects; the set keeps its flow."),
                example("B", a, hi.1, hi.2.clone(), "Surprises: the next track breaks the pattern; the set turns a corner."),
            ] };
    }
    unavailable(id, title, idea, "Needs three tempo-compatible tracks with analysis v2 data, two of them clearly different from the first.")
}

pub fn lessons(models: &[TrackModel]) -> Vec<Lesson> {
    let ps = pairs(models);
    vec![bass_lesson(&ps), phrase_lesson(&ps), filter_lesson(&ps), groove_lesson(&ps), tempo_lesson(&ps), reveal_lesson(&ps), settle_lesson(models)]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::{synth, with_groove};

    #[test]
    fn expectation_lessons_contrast_reveal_and_surprise() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.9)];
        let mk = |id: &str, hats: &[usize]| with_groove(synth(id, 64, segs, cues), hats);
        let m = vec![mk("A", &[2, 6, 10, 14]), mk("SAME", &[2, 6, 10, 14]), mk("DIFF", &[1, 3, 5, 7, 9, 11, 13, 15])];
        let ls = lessons(&m);
        let r = ls.iter().find(|l| l.id == "reveal").unwrap();
        assert!(r.unavailable.is_none(), "{:?}", r.unavailable);
        assert!(r.measures[0].b.unwrap() > r.measures[0].a.unwrap() + 2.0, "after the build peaks later: {:?}", r.measures[0]);
        assert_eq!(r.examples[1].proposal.junction.reveal, transitions::Reveal::AfterBuild);
        let st = ls.iter().find(|l| l.id == "settle").unwrap();
        assert!(st.unavailable.is_none(), "{:?}", st.unavailable);
        assert_eq!((st.examples[0].to_id.as_str(), st.examples[1].to_id.as_str()), ("SAME", "DIFF"));
        assert!(st.measures[0].b.unwrap() > st.measures[0].a.unwrap() + 0.2);
    }

    #[test]
    fn tempo_and_filter_lessons_contrast_one_technique() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.9)];
        let mk = |id: &str, bpm: f64| { let mut t = with_groove(synth(id, 64, segs, cues), &[2, 6, 10, 14]); t.bpm = Some(bpm); t };
        let m = vec![mk("A", 120.0), mk("B", 120.5), mk("C", 125.0)];
        let ls = lessons(&m);
        let t = ls.iter().find(|l| l.id == "tempo").unwrap();
        assert!(t.unavailable.is_none(), "{:?}", t.unavailable);
        assert!(t.measures[0].a.unwrap() <= 1.0 && t.measures[0].b.unwrap() >= 2.0);
        assert!(t.measures[1].b.unwrap() > 0.5, "4% is about 0.7 semitones");
        let f = ls.iter().find(|l| l.id == "filter").unwrap();
        assert!(f.unavailable.is_none(), "{:?}", f.unavailable);
        assert_eq!(f.examples[0].proposal.junction.exit_bar, f.examples[1].proposal.junction.exit_bar, "same placement, different technique");
        // one pair only, equal tempo: the tempo lesson explains why it is unavailable instead of inventing a contrast
        let flat = lessons(&m[..2]);
        assert!(flat.iter().find(|l| l.id == "tempo").unwrap().unavailable.is_some());
    }
}
