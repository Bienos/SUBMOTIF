//! Bounded repair (Set Maker research spec, package 1): replace a few middle tracks of a saved set while everything
//! outside the region stays as it was. The prefix is bit-identical; the suffix is identical modulo a uniform time shift
//! (verified from the rebuilt schedule). Region edges are pinned: the first new junction keeps the old exit bar and
//! overlap, and the first track after the region keeps its entry bar, so no protected audio outside the region changes
//! except by that shift. Nothing is stored here; `apply` recomputes the options on the host and commits one revision.
use serde::Serialize;
use std::collections::HashSet;

use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::planner::{self, Step};
use crate::project::{self, Placement, Snapshot};
use crate::schedule::{self, Automation, Schedule};
use crate::transitions::{self, Junction, Recipe};

pub const MAX_REGION: usize = 3;
const BEAM: usize = 6;
const PER_PAIR: usize = 4;

/// Optional steering for the replacement region. Everything outside the region stays pinned regardless.
#[derive(Debug, Clone, Default, serde::Deserialize)]
pub struct RepairSpec {
    /// tracks (asset ids) that must appear in the new region
    #[serde(default)] pub include: Vec<String>,
    /// tracks that must not be used
    #[serde(default)] pub exclude: Vec<String>,
    /// restrict the techniques used inside the region (None = the set's own allowed techniques)
    #[serde(default)] pub recipes: Option<Vec<Recipe>>,
    /// rank options by how little they change the set's length
    #[serde(default)] pub keep_length: bool,
    /// what the region should do (ADR-115): options are ranked by how well the new tracks fit it, on the chapter lanes
    #[serde(default)] pub intent: Option<crate::chapters::Intent>,
}

#[derive(Debug, Clone)]
pub struct RepairOption { pub id: String, pub snapshot: Snapshot, pub titles: Vec<String>, pub detail: String, pub mean_estimate: f64, pub duration_delta_s: f64, pub intent_fit: Option<f64> }

#[derive(Debug, Clone, Serialize)]
pub struct RepairSummary { pub id: String, pub titles: Vec<String>, /// each new track with the technique and overlap that brings it in (and the closing transition)
    pub detail: String, pub mean_estimate: f64, pub duration_delta_s: f64, pub intent_fit: Option<f64> }
impl From<&RepairOption> for RepairSummary { fn from(o: &RepairOption) -> Self { RepairSummary { id: o.id.clone(), titles: o.titles.clone(), detail: o.detail.clone(), mean_estimate: o.mean_estimate, duration_delta_s: o.duration_delta_s, intent_fit: o.intent_fit } } }

#[derive(Clone)]
struct Pick { model: usize, j: Junction, est: f64, rate_in: f64 }

fn junctions(a: &TrackModel, b: &TrackModel, ra: f64, rb: f64, recipes: &[Recipe], max_rate: f64, exits: &dyn Fn(u32) -> Vec<i64>, entries: &dyn Fn(u32) -> Vec<i64>, only_overlap: Option<u32>) -> Vec<(Junction, f64)> {
    let mut out = Vec::new();
    for &r in recipes {
        for &n in transitions::info(r).overlaps {
            if only_overlap.is_some_and(|o| o != n) { continue; }
            for x in exits(n) { for e in entries(n) {
                let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n, reveal: crate::transitions::Reveal::Phrase };
                if schedule::has_errors(&transitions::feasibility(a, b, &j, rb, max_rate)) { continue; }
                out.push((j, transitions::estimate(a, b, &j, ra, rb, max_rate).score));
            } }
        }
    }
    out.sort_by(|x, y| y.1.partial_cmp(&x.1).unwrap().then_with(|| format!("{:?}", x.0).cmp(&format!("{:?}", y.0))));
    out.truncate(PER_PAIR);
    out
}

fn outside_ids(snap: &Snapshot, from: usize, to: usize) -> HashSet<&str> {
    snap.placements.iter().enumerate().filter(|(i, _)| *i < from || *i > to).map(|(_, p)| p.asset_id.as_str()).collect()
}

fn step_of(p: &Placement) -> Step { Step { asset_id: p.asset_id.clone(), title: p.title.clone(), entry_bar: p.entry_bar, junction: p.junction, estimate: None, rate: p.rate, start_s: p.start_s, locked_id: None } }

/// Candidate replacements for placements [from..=to], best first. Errors name the reason a region cannot be repaired.
pub fn repair_options(snap: &Snapshot, models: &[TrackModel], from: usize, to: usize, max_options: usize, spec: &RepairSpec) -> Result<Vec<RepairOption>> {
    if spec.include.len() > to.saturating_sub(from) + 1 { return Err(HostError::invalid("more required tracks than places in the region")); }
    if spec.include.iter().any(|i| spec.exclude.contains(i)) { return Err(HostError::invalid("a track cannot be both required and excluded")); }
    let n = snap.placements.len();
    if !snap.layers.is_empty() || snap.schedule.segments.iter().any(|g| !g.id.starts_with('p')) { return Err(HostError::invalid("sets with extra layers cannot be repaired in this version")); }
    if from < 1 || to < from || to + 1 >= n { return Err(HostError::invalid("the region needs a fixed track before and after it")); }
    if to - from + 1 > MAX_REGION { return Err(HostError::invalid(format!("repair at most {MAX_REGION} tracks at a time"))); }
    for l in &snap.locks {
        if let Some(id) = l.placement_ids.iter().find(|id| snap.placements[from..=to + 1].iter().any(|p| &p.id == *id)) {
            return Err(HostError::conflict(format!("{id} is locked; unlock it before repairing around it")));
        }
    }
    let master = snap.master_bpm.ok_or_else(|| HostError::invalid("the set has no master tempo"))?;
    let (max_rate, min_play) = snap.brief.as_ref().map(|b| (b.max_rate_change, b.min_play_bars)).unwrap_or((0.06, 32));
    let set_recipes: Vec<Recipe> = snap.brief.as_ref().and_then(|b| b.recipes.clone()).unwrap_or_else(|| transitions::ALL.to_vec());
    let recipes: Vec<Recipe> = match &spec.recipes { Some(r) => set_recipes.into_iter().filter(|x| r.contains(x)).collect(), None => set_recipes };
    if recipes.is_empty() { return Err(HostError::invalid("none of the chosen techniques are allowed in this set")); }
    if spec.intent == Some(crate::chapters::Intent::Return) { return Err(HostError::invalid("bringing something back needs the earlier moment it should answer; use “Bring it back” on that track")); }
    for i in &spec.include { if !models.iter().any(|m| &m.id == i && m.grid_qualified()) { return Err(HostError::invalid("a required track is not available (needs a reliable beat grid)")); } if outside_ids(snap, from, to).contains(i.as_str()) { return Err(HostError::invalid("a required track already plays elsewhere in the set")); } }
    let find = |id: &str| models.iter().find(|m| m.id == id).ok_or_else(|| HostError::unavailable("a track of this set is not available"));
    let old_in = snap.placements[from].junction.ok_or_else(|| HostError::invalid("placement has no incoming transition"))?;
    let s0 = &snap.placements[to + 1];
    let prev = &snap.placements[from - 1];
    let (prev_m, s0_m) = (find(&prev.asset_id)?, find(&s0.asset_id)?);
    let outside: HashSet<&str> = snap.placements.iter().enumerate().filter(|(i, _)| *i < from || *i > to).map(|(_, p)| p.asset_id.as_str()).collect();
    let pool: Vec<usize> = (0..models.len()).filter(|&i| {
        let t = &models[i];
        t.grid_qualified() && t.stem_of.is_none() && !outside.contains(t.id.as_str()) && !spec.exclude.contains(&t.id) && t.bpm.is_some_and(|b| ((master / b) - 1.0).abs() <= max_rate + 1e-9)
    }).collect();
    let k_len = to - from + 1;

    // depth-first beam over the region
    let mut beam: Vec<Vec<Pick>> = vec![vec![]];
    for k in 0..k_len {
        let mut next: Vec<Vec<Pick>> = Vec::new();
        for state in &beam {
            let (a, ra, a_entry) = match state.last() { Some(p) => (&models[p.model], master / models[p.model].bpm.unwrap(), p.j.entry_bar), None => (prev_m, prev.rate, prev.entry_bar) };
            let used: Vec<usize> = state.iter().map(|p| p.model).collect();
            for &ci in pool.iter().filter(|c| !used.contains(c)) {
                let b = &models[ci];
                let rb = master / b.bpm.unwrap();
                let exits = |nn: u32| -> Vec<i64> { if k == 0 { vec![old_in.exit_bar] } else { transitions::exit_bars(a, a_entry + min_play, nn).into_iter().take(3).collect() } };
                let entries = |nn: u32| -> Vec<i64> { transitions::entry_bars(b, nn).into_iter().take(2).collect() };
                for (j, est) in junctions(a, b, ra, rb, &recipes, max_rate, &exits, &entries, if k == 0 { Some(old_in.overlap_bars) } else { None }) {
                    if k > 0 && j.exit_bar - a_entry < min_play { continue; }
                    let mut s = state.clone();
                    s.push(Pick { model: ci, j, est, rate_in: rb });
                    next.push(s);
                }
            }
        }
        // required tracks outrank everything so the beam cannot drop them before the region is complete
        let rank = |s: &Vec<Pick>| s.iter().map(|p| p.est).sum::<f64>() / s.len() as f64 + 10.0 * s.iter().filter(|p| spec.include.contains(&models[p.model].id)).count() as f64;
        next.sort_by(|x, y| rank(y).partial_cmp(&rank(x)).unwrap());
        next.truncate(BEAM);
        beam = next;
        if beam.is_empty() { return Err(HostError::new("infeasible", "no replacement tracks fit the pinned entry and exit of this region")); }
    }

    // close the region into the first fixed track after it (entry bar pinned)
    let mut options: Vec<RepairOption> = Vec::new();
    let mut seen = HashSet::new();
    for state in beam {
        let last = state.last().unwrap();
        let (a, ra) = (&models[last.model], master / models[last.model].bpm.unwrap());
        let exits = |nn: u32| -> Vec<i64> { transitions::exit_bars(a, last.j.entry_bar + min_play, nn).into_iter().take(3).collect() };
        let entries = |_: u32| -> Vec<i64> { vec![s0.entry_bar] };
        for (jf, est) in junctions(a, s0_m, ra, s0.rate, &recipes, max_rate, &exits, &entries, None).into_iter().take(1) {
            if jf.exit_bar - last.j.entry_bar < min_play { continue; }
            let mut steps: Vec<Step> = snap.placements[..from].iter().map(step_of).collect();
            for p in &state { let m = &models[p.model]; steps.push(Step { asset_id: m.id.clone(), title: m.title.clone(), entry_bar: p.j.entry_bar, junction: Some(p.j), estimate: None, rate: p.rate_in, start_s: 0.0, locked_id: None }); }
            steps.push(Step { junction: Some(jf), ..step_of(s0) });
            steps.extend(snap.placements[to + 2..].iter().map(step_of));
            let Ok(sched) = planner::build_schedule(models, &steps, snap.schedule.rate_hz, planner::ending_of(models, &snap.schedule)) else { continue };
            let fs = sched.rate_hz as f64;
            let mut new = snap.clone();
            new.placements = steps.iter().enumerate().map(|(i, st)| {
                let old = snap.placements.get(i).filter(|_| i < from || i > to + 1 || (i == to + 1 && false));
                let seg = sched.segments.iter().find(|g| g.id == format!("p{i}"));
                let m = find(&st.asset_id).ok();
                match old {
                    Some(p) if i < from => p.clone(),
                    _ => Placement { id: format!("p{i}"), asset_id: st.asset_id.clone(), sha256: m.map(|t| t.sha256.clone()).unwrap_or_default(), grid_id: m.and_then(|t| t.grid_id.clone()), analysis_id: m.and_then(|t| t.analysis_id.clone()),
                        entry_bar: st.entry_bar, junction: st.junction, rate: st.rate, title: st.title.clone(), start_s: seg.map_or(0.0, |g| g.out_start as f64 / fs) },
                }
            }).collect();
            new.duration_frames = sched.total_frames;
            new.schedule = sched;
            new.render_status = "estimated".into();
            if !new.generator.is_object() { new.generator = serde_json::json!({}); }
            new.generator.as_object_mut().unwrap().insert("repair".into(), serde_json::json!({ "from": from, "to": to }));
            if verify_outside(snap, &new, from, to).is_err() { continue; }
            if !spec.include.iter().all(|i| new.placements[from..=to].iter().any(|p| &p.asset_id == i)) { continue; }
            let sig: String = new.placements[from..=to + 1].iter().map(|p| format!("{}:{}:{:?}", p.asset_id, p.entry_bar, p.junction)).collect::<Vec<_>>().join("|");
            if !seen.insert(sig.clone()) { continue; }
            let mean = (state.iter().map(|p| p.est).sum::<f64>() + est) / (state.len() + 1) as f64;
            let detail = new.placements[from..=to + 1].iter().map(|p| match p.junction { Some(j) => format!("{} ({}, {} bars)", p.title, transitions::info(j.recipe).name, j.overlap_bars), None => p.title.clone() }).collect::<Vec<_>>().join(" → ");
            options.push(RepairOption { detail, id: crate::util::sha256_bytes(sig.as_bytes())[..16].to_string(), titles: new.placements[from..=to].iter().map(|p| p.title.clone()).collect(),
                mean_estimate: mean, duration_delta_s: (new.duration_frames - snap.duration_frames) as f64 / fs, intent_fit: spec.intent.and_then(|it| region_fit(it, &new, models, from, to)), snapshot: new });
        }
    }
    // with an intent, fit counts as much as transition quality; an unmeasured option ranks below a measured one
    let key = |o: &RepairOption| o.mean_estimate - if spec.keep_length { o.duration_delta_s.abs() / 60.0 } else { 0.0 }
        + if spec.intent.is_some() { o.intent_fit.unwrap_or(-0.5) } else { 0.0 };
    options.sort_by(|x, y| key(y).partial_cmp(&key(x)).unwrap().then_with(|| x.id.cmp(&y.id)));
    options.truncate(max_options.max(1));
    if options.is_empty() { return Err(HostError::new("infeasible", "no replacement kept the protected audio outside the region unchanged")); }
    Ok(options)
}

/// Intent fit of the replaced tracks, from the first replaced track's start to the last one's end on the output.
fn region_fit(intent: crate::chapters::Intent, snap: &Snapshot, models: &[TrackModel], from: usize, to: usize) -> Option<f64> {
    let seg = |i: usize| snap.schedule.segments.iter().find(|g| g.id == format!("p{i}"));
    let (a, b) = (seg(from)?.out_start, seg(to)?.out_end);
    let pl: Vec<(String, &TrackModel)> = snap.placements.iter().filter_map(|p| models.iter().find(|m| m.id == p.asset_id).map(|m| (p.id.clone(), m))).collect();
    crate::chapters::intent_fit(intent, &snap.schedule, &pl, a, b)
}

fn shifted(e: &Automation, d: i64) -> Automation { Automation { frame: e.frame + d, ..e.clone() } }
fn owned<'a>(s: &'a Schedule, pred: &dyn Fn(&Automation) -> bool) -> Vec<&'a Automation> { s.automation.iter().filter(|e| pred(e)).collect() }

/// Proves the protected audio outside the region is unchanged: prefix identical, suffix identical modulo one shift.
pub fn verify_outside(old: &Snapshot, new: &Snapshot, from: usize, to: usize) -> Result<()> {
    let conflict = |m: String| HostError::conflict(m);
    let seg = |s: &Snapshot, i: usize| s.schedule.segments.iter().find(|g| g.id == format!("p{i}")).cloned();
    let first_changed = seg(new, from).ok_or_else(|| conflict("missing segment".into()))?.out_start;
    for i in 0..from {
        let (a, b) = (seg(old, i), seg(new, i));
        if a != b { return Err(conflict(format!("p{i} changed outside the repair region"))); }
    }
    let s0 = to + 1;
    let (o0, n0) = (seg(old, s0).ok_or_else(|| conflict("missing segment".into()))?, seg(new, s0).ok_or_else(|| conflict("missing segment".into()))?);
    let d = n0.out_start - o0.out_start;
    let same_mod = |a: &schedule::DeckSegment, b: &schedule::DeckSegment| { let mut x = a.clone(); x.out_start += d; x.out_end += d; &x == b };
    if !same_mod(&o0, &n0) { return Err(conflict(format!("p{s0} changed beyond a time shift"))); }
    for i in s0 + 1..old.placements.len() {
        match (seg(old, i), seg(new, i)) { (Some(a), Some(b)) if same_mod(&a, &b) => {}, _ => return Err(conflict(format!("p{i} changed beyond a time shift"))) }
    }
    // automation: prefix owners (and trims/inits before the first changed frame) identical; suffix owners shifted
    let pre = |e: &Automation| e.owner == "init" || (e.owner == "gain" && e.frame < first_changed) || e.owner.strip_prefix('t').and_then(|k| k.parse::<usize>().ok()).is_some_and(|k| k < from);
    if owned(&old.schedule, &pre) != owned(&new.schedule, &pre) { return Err(conflict("automation before the region changed".into())); }
    let suf = |e: &Automation| e.owner.strip_prefix('t').and_then(|k| k.parse::<usize>().ok()).is_some_and(|k| k > s0);
    let (a, b) = (owned(&old.schedule, &suf), owned(&new.schedule, &suf));
    if a.len() != b.len() || a.iter().zip(&b).any(|(x, y)| shifted(x, d) != **y) { return Err(conflict("automation after the region changed beyond a time shift".into())); }
    let old_trim_after: Vec<Automation> = old.schedule.automation.iter().filter(|e| e.owner == "gain" && e.frame >= n0.out_start - d && seg(old, s0).is_some_and(|_| e.frame >= o0.out_start)).map(|e| shifted(e, d)).collect();
    let new_trim_after: Vec<Automation> = new.schedule.automation.iter().filter(|e| e.owner == "gain" && e.frame >= n0.out_start).cloned().collect();
    if old_trim_after != new_trim_after { return Err(conflict("trim automation after the region changed beyond a time shift".into())); }
    Ok(())
}

/// Recomputes the options on the host from the current head and commits the one the user chose (by option id).
pub fn apply(db: &Db, models: &[TrackModel], project_id: &str, base_rev: &str, from: usize, to: usize, option_id: &str, spec: &RepairSpec) -> Result<String> {
    let (head, snap) = project::head(db, project_id)?;
    if head != base_rev { return Err(HostError::conflict("project changed since these options were made; ask again")); }
    let opts = repair_options(&snap, models, from, to, 12, spec)?;
    let o = opts.into_iter().find(|o| o.id == option_id).ok_or_else(|| HostError::conflict("that option is no longer available; ask again"))?;
    let frames: std::collections::HashMap<String, f64> = models.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let max_rate = o.snapshot.brief.as_ref().map(|b| b.max_rate_change).unwrap_or(0.08);
    let issues = schedule::validate(&o.snapshot.schedule, &frames, max_rate, 2);
    if schedule::has_errors(&issues) { return Err(HostError::invalid(format!("schedule invalid: {}", issues[0].message))); }
    project::commit(db, project_id, Some(base_rev), &o.snapshot, "user", &format!("repair tracks {}-{}", from + 1, to + 1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::planner::tests::synth;

    fn set() -> (Vec<TrackModel>, Snapshot) {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let ms: Vec<TrackModel> = ["A", "B", "C", "D", "E", "F", "G"].iter().map(|n| synth(n, 64, segs, cues)).collect();
        let brief = planner::Brief { duration_s: 520.0, tolerance_s: 60.0, pool: None, start: Some("A".into()), end: None, exclude: vec![], master_bpm: None,
            max_rate_change: 0.06, recipes: None, energy_corridor: vec![], seed: 7, beam_width: 8, alternatives: 1, min_play_bars: 32, time_budget_ms: 5000,
            project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, chapters: vec![], target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(crate::models::LEAD_OVERLAP_MAX_S), layer_loops: true, expectation_target: None, stream_weights: None };
        let r = planner::plan(&ms, &brief).unwrap();
        let base = Snapshot { schema_version: project::SCHEMA_VERSION, project_id: "p".into(), name: "t".into(), project_rate_hz: 44100, master_bpm: None, brief: None,
            placements: vec![], locks: vec![], schedule: Schedule { rate_hz: 44100, ..Default::default() }, duration_frames: 0, generator: serde_json::json!(null), render_status: "empty".into(), layers: vec![] };
        let snap = project::snapshot_from_candidate(&base, &r.candidates[0], &ms, &brief);
        (ms, snap)
    }

    #[test]
    fn repair_changes_only_the_region_and_refuses_unsafe_ranges() {
        let (ms, snap) = set();
        let n = snap.placements.len();
        assert!(n >= 4, "fixture set has {n} placements");
        let (from, to) = (1, 1);
        let opts = repair_options(&snap, &ms, from, to, 5, &RepairSpec::default()).unwrap();
        assert!(!opts.is_empty());
        for o in &opts {
            assert_ne!(o.snapshot.placements[from].asset_id, snap.placements[from].asset_id, "region track is replaced");
            assert!(o.snapshot.placements.iter().enumerate().all(|(i, p)| (i >= from && i <= to + 0) || i == to + 1 || p.asset_id == snap.placements[i].asset_id));
            verify_outside(&snap, &o.snapshot, from, to).unwrap();
        }
        assert!(repair_options(&snap, &ms, 0, 0, 3, &RepairSpec::default()).is_err(), "the opening track is not repairable");
        assert!(repair_options(&snap, &ms, n - 1, n - 1, 3, &RepairSpec::default()).is_err(), "needs a fixed track after");
        assert!(repair_options(&snap, &ms, 1, 1 + MAX_REGION, 3, &RepairSpec::default()).is_err() , "region too large");
        let mut locked = snap.clone();
        locked.locks.push(project::Lock { id: "l".into(), placement_ids: vec![snap.placements[from].id.clone()], protected_hash: String::new() });
        assert!(repair_options(&locked, &ms, from, to, 3, &RepairSpec::default()).is_err(), "locks block repair");
    }

    #[test]
    fn steering_includes_excludes_and_restricts_techniques() {
        let (ms, snap) = set();
        let (from, to) = (1, 2.min(snap.placements.len() - 2));
        let outside: Vec<&str> = snap.placements.iter().enumerate().filter(|(i, _)| *i < from || *i > to).map(|(_, p)| p.asset_id.as_str()).collect();
        let free: Vec<&TrackModel> = ms.iter().filter(|m| !outside.contains(&m.id.as_str())).collect();
        let want = free[free.len() - 1].id.clone();
        let spec = RepairSpec { include: vec![want.clone()], ..Default::default() };
        let opts = repair_options(&snap, &ms, from, to, 5, &spec).unwrap();
        assert!(opts.iter().all(|o| o.snapshot.placements[from..=to].iter().any(|p| p.asset_id == want)), "required track is used");
        let spec = RepairSpec { exclude: vec![want.clone()], ..Default::default() };
        assert!(repair_options(&snap, &ms, from, to, 5, &spec).unwrap().iter().all(|o| o.snapshot.placements.iter().all(|p| p.asset_id != want)));
        let bad = RepairSpec { include: vec![want.clone()], exclude: vec![want], ..Default::default() };
        assert!(repair_options(&snap, &ms, from, to, 5, &bad).is_err());
        let only = RepairSpec { recipes: Some(vec![Recipe::Blend]), ..Default::default() };
        if let Ok(o) = repair_options(&snap, &ms, from, to, 5, &only) {
            assert!(o.iter().all(|o| o.snapshot.placements[from..=to].iter().all(|p| p.junction.is_some_and(|j| j.recipe == Recipe::Blend))), "inside the region only the chosen technique");
        }
        let too_many = RepairSpec { include: (0..=to - from + 1).map(|i| format!("x{i}")).collect(), ..Default::default() };
        assert!(repair_options(&snap, &ms, from, to, 5, &too_many).is_err());
    }
}
