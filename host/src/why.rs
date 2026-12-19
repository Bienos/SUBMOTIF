//! "Why this moment?": typed, sourced claims about one junction of a saved set. Each claim says where it comes from
//! (programmed by the edit, a person's mark, an analysis estimate, a rendered measurement, or a listener's own
//! answer), its span, its units and what is missing. Measurements and the listener's choices are kept apart, and an
//! instrument claim (kick/clap) exists only when a person marked it. Strings are keyed; EN and PL are provided.
use serde::Serialize;

use crate::chapters::Chapter;
use crate::evidence::{self, DrumMark, Source};
use crate::features::TrackModel;
use crate::project::Snapshot;
use crate::transitions;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind { Programmed, Manual, Analysed, Rendered, Listener }

#[derive(Debug, Clone, Serialize)]
pub struct Claim {
    pub key: String,
    pub source_kind: SourceKind,
    /// outgoing-track bars [from, to) the claim is about, when it has a span
    pub span_bars: Option<(i64, i64)>,
    pub value: Option<f64>,
    pub unit: Option<String>,
    pub estimated: bool,
    pub missing: Option<String>,
    pub text_en: String,
    pub text_pl: String,
}

fn claim(key: &str, kind: SourceKind, en: String, pl: String) -> Claim {
    Claim { key: key.into(), source_kind: kind, span_bars: None, value: None, unit: None, estimated: false, missing: None, text_en: en, text_pl: pl }
}

pub const PROMPT_EN: &str = "There's less low-frequency energy here. Mark the kick if you can hear it.";
pub const PROMPT_PL: &str = "Tu jest mniej energii w niskich częstotliwościach. Zaznacz stopę, jeśli ją słyszysz.";

/// Claims for the transition into placement `idx` (>= 1). `marks_of` returns the person's marks for an asset id.
pub fn explain(snap: &Snapshot, models: &[TrackModel], marks_of: &dyn Fn(&TrackModel) -> Vec<DrumMark>, chapters: &[Chapter], idx: usize) -> Vec<Claim> {
    let mut out = Vec::new();
    let (Some(prev), Some(cur)) = (snap.placements.get(idx.wrapping_sub(1)), snap.placements.get(idx)) else { return out };
    let Some(j) = cur.junction else { return out };
    let (a, b) = (models.iter().find(|m| m.id == prev.asset_id), models.iter().find(|m| m.id == cur.asset_id));
    let r = transitions::info(j.recipe).name;
    let n = j.overlap_bars;
    let mut c = claim("why.junction", SourceKind::Programmed,
        format!("{r}: the outgoing track leaves at bar {} and the incoming one enters at bar {}, overlapping {n} bars.", j.exit_bar + 1, j.entry_bar + 1),
        format!("{r}: poprzedni utwór schodzi w takcie {}, następny wchodzi w takcie {}, nakładka {n} t.", j.exit_bar + 1, j.entry_bar + 1));
    c.span_bars = Some((j.exit_bar, j.exit_bar + n as i64)); c.value = Some(n as f64); c.unit = Some("bars".into());
    out.push(c);
    let pct = (cur.rate - 1.0) * 100.0;
    let mut c = claim("why.tempo", SourceKind::Programmed, format!("The incoming track is played {pct:+.1}% of its original speed to match the set tempo."), format!("Następny utwór gra z tempem {pct:+.1}% względem oryginału, by pasować do tempa seta."));
    c.value = Some(pct); c.unit = Some("percent".into());
    out.push(c);
    if let (Some(a), Some(b)) = (a, b) {
        let max_rate = snap.brief.as_ref().map(|x| x.max_rate_change).unwrap_or(0.06);
        let e = transitions::estimate(a, b, &j, prev.rate, cur.rate, max_rate);
        if let Some(m) = &e.masking {
            let mut c = claim("why.masking", SourceKind::Analysed,
                format!("Estimated frequency collision during the overlap: {:.0}% (a heuristic model of overlapping bands, not a listening result).", m.collision * 100.0),
                format!("Szacowana kolizja pasm w nakładce: {:.0}% (model heurystyczny nakładających się pasm, nie wynik odsłuchu).", m.collision * 100.0));
            c.span_bars = Some((j.exit_bar, j.exit_bar + n as i64)); c.value = Some(m.collision); c.unit = Some("fraction".into()); c.estimated = true;
            out.push(c);
        } else {
            let mut c = claim("why.masking", SourceKind::Analysed, "No masking estimate: the analysis data it needs is missing.".into(), "Brak szacunku maskowania: brakuje potrzebnych danych analizy.".into());
            c.missing = Some("analysis_v2".into()); out.push(c);
        }
        // instrument claims only from a person's marks; otherwise an honest prompt
        let ev = evidence::passage(a, &marks_of(a), j.exit_bar, j.exit_bar + n as i64);
        match (ev.source, ev.confirmed_identity.as_deref()) {
            (Source::Manual, Some("kick")) => out.push({ let mut c = claim("why.kick", SourceKind::Manual, "You marked a kick in the outgoing track here.".into(), "Zaznaczono stopę w odchodzącym utworze w tym miejscu.".into()); c.span_bars = Some((j.exit_bar, j.exit_bar + n as i64)); c }),
            (Source::Manual, Some(other)) if other != "kick" => out.push({ let mut c = claim("why.marked", SourceKind::Manual, format!("You marked this passage as {}.", other.replace('_', " ")), format!("Ten fragment zaznaczono jako: {}.", other.replace('_', " "))); c.span_bars = Some((j.exit_bar, j.exit_bar + n as i64)); c }),
            _ => if ev.low_activity.is_some_and(|x| x < 0.5) || ev.pulse_flag_share.is_some_and(|x| x < 0.5) {
                let mut c = claim("why.mark_kick_prompt", SourceKind::Analysed, PROMPT_EN.into(), PROMPT_PL.into());
                c.estimated = true; c.missing = Some("manual_mark".into()); c.span_bars = Some((j.exit_bar, j.exit_bar + n as i64)); out.push(c);
            },
        }
    }
    // intention comes from the user's chapter at the junction's output time
    if let Some(seg) = snap.schedule.segments.iter().find(|s| s.id == cur.id) {
        if let Some(ch) = chapters.iter().find(|ch| ch.from_frame <= seg.out_start && seg.out_start < ch.until_frame) {
            let i = format!("{:?}", ch.intent).to_lowercase();
            out.push(claim("why.chapter", SourceKind::Programmed, format!("Your chapter \"{}\" asks for: {i}.", ch.id), format!("Twój rozdział \"{}\" ma intencję: {i}.", ch.id)));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::synth;

    #[test]
    fn instrument_claims_need_a_mark_and_sources_stay_typed() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let ms: Vec<TrackModel> = ["A", "B", "C"].iter().map(|n| { let mut t = synth(n, 64, segs, cues); t.bars.kick_on = vec![false; 64]; t.bars.low_db = (0..64).map(|i| if i % 2 == 0 { 30.0 } else { 44.0 }).collect(); t }).collect();
        let brief = crate::planner::Brief { duration_s: 300.0, tolerance_s: 60.0, pool: None, start: Some("A".into()), end: None, exclude: vec![], master_bpm: None, max_rate_change: 0.06,
            recipes: None, energy_corridor: vec![], seed: 1, beam_width: 4, alternatives: 1, min_play_bars: 32, time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, chapters: vec![], target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(crate::models::LEAD_OVERLAP_MAX_S), layer_loops: true, expectation_target: None, stream_weights: None };
        let r = crate::planner::plan(&ms, &brief).unwrap();
        let base = crate::project::Snapshot { schema_version: crate::project::SCHEMA_VERSION, project_id: "p".into(), name: "t".into(), project_rate_hz: 44100, master_bpm: None, brief: None, placements: vec![], locks: vec![],
            schedule: Default::default(), duration_frames: 0, generator: serde_json::json!(null), render_status: "empty".into(), layers: vec![] };
        let snap = crate::project::snapshot_from_candidate(&base, &r.candidates[0], &ms, &brief);
        let none = |_: &TrackModel| Vec::<DrumMark>::new();
        let c = explain(&snap, &ms, &none, &[], 1);
        assert!(c.iter().any(|x| x.key == "why.junction" && x.source_kind == SourceKind::Programmed));
        assert!(c.iter().all(|x| x.key != "why.kick"), "no kick claim without a mark");
        assert!(c.iter().all(|x| !x.text_en.is_empty() && !x.text_pl.is_empty()));
        // a person's mark on the outgoing exit window yields a manual claim, kept separate from analysed ones
        let j = snap.placements[1].junction.unwrap();
        let out_m = ms.iter().find(|m| m.id == snap.placements[0].asset_id).unwrap();
        let mark = DrumMark { id: "m".into(), asset_sha256: out_m.sha256.clone(), grid_id: out_m.grid_id.clone().unwrap(), start_frame: out_m.bars.start_frame[j.exit_bar as usize] as i64, end_frame: out_m.bars.start_frame[(j.exit_bar as usize + 1).min(63)] as i64 + 10, label: "kick".into() };
        let with = |_: &TrackModel| vec![mark.clone()];
        let c = explain(&snap, &ms, &with, &[], 1);
        let k = c.iter().find(|x| x.key == "why.kick").expect("kick claim with a mark");
        assert_eq!(k.source_kind, SourceKind::Manual);
        assert!(c.iter().filter(|x| x.source_kind == SourceKind::Analysed).all(|x| x.key != "why.kick"));
    }
}
