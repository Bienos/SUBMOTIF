//! Tauri shell: validated commands over `submotif_host`. The UI never receives
//! raw filesystem or shell access; long work runs off the UI thread.
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use submotif_host::analysis::{self, AnalysisEvent, AnalysisQueue, GridOp};
use submotif_host::db::Db;
use submotif_host::engine::{self, Grid, Pcm};
use submotif_host::features::TrackModel;
use submotif_host::live::{self, Live, Transport};
use submotif_host::midi::{self, Binding, Mapper, MidiEvent, MidiInputs};
use submotif_host::planner::{self, Brief, PlanResult};
use submotif_host::profile::{self, Profile};
use submotif_host::learning;
use submotif_host::project::{self, Snapshot};
use submotif_host::transitions::{self, Proposal, ProposeOptions};
use submotif_host::{library, retrieval, HostError, Result};
use tauri::{Emitter, Manager, State};

struct PlanStore { project_id: String, base_rev: String, brief: Brief, result: PlanResult }

pub struct App {
    db: Arc<Mutex<Db>>,
    data_dir: PathBuf,
    queue: AnalysisQueue,
    live: Arc<Mutex<Live>>,
    midi: Arc<Mutex<Mapper>>,
    midi_inputs: Mutex<Option<MidiInputs>>,
    midi_error: Mutex<Option<String>>,
    midi_tx: Mutex<std::sync::mpsc::Sender<(String, MidiEvent)>>,
    live_warning: Mutex<Option<String>>,
    plans: Mutex<HashMap<String, PlanStore>>,
    previews: Mutex<HashMap<String, String>>,
    render_cancel: Arc<AtomicBool>,
    rendering: Arc<std::sync::atomic::AtomicUsize>,
}

type R<T> = std::result::Result<T, HostError>;

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| HostError::new("internal", e.to_string()))?
}

fn models(db: &Mutex<Db>) -> Result<Vec<TrackModel>> { TrackModel::load_all_ready(&db.lock().unwrap()) }

fn export_path(app: &App, dest: &str, exts: &[&str]) -> Result<PathBuf> {
    submotif_host::util::checked_output_path(dest, exts, &app.data_dir)
}

// ------------------------------------------------------------------ app / library

#[derive(Serialize)]
struct AppInfo { research_stems: bool, engine: String, sqlite: String, data_dir: String, analyzer_found: bool, analyzer_path: String, planner: &'static str, audio_warning: Option<String>, controls: Vec<live::ControlDef>, recipes: Vec<transitions::RecipeInfo>, eq_profiles: Vec<live::EqProfile> }

#[tauri::command]
fn app_info(app: State<'_, App>) -> AppInfo {
    AppInfo {
        research_stems: submotif_host::RESEARCH_STEMS, engine: engine::engine_version(), sqlite: app.db.lock().unwrap().sqlite_version(), data_dir: app.data_dir.to_string_lossy().into(),
        analyzer_found: analysis::analyzer_path().exists(), analyzer_path: analysis::analyzer_path().to_string_lossy().into(), planner: planner::PLANNER_VERSION, audio_warning: app.live_warning.lock().unwrap().clone(),
        controls: live::registry(), recipes: transitions::ALL.iter().map(|r| transitions::info(*r)).collect(), eq_profiles: live::eq_profiles(),
    }
}

#[tauri::command(rename_all = "snake_case")]
async fn import_folder(app: State<'_, App>, path: String) -> R<library::ImportReport> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() || !p.is_dir() { return Err(HostError::invalid("choose a folder with the dialog")); }
    let db = app.db.clone();
    let rep = blocking(move || library::import_path(&db.lock().unwrap(), &p)).await?;
    for id in &rep.added { app.queue.enqueue(id); }
    Ok(rep)
}

#[tauri::command(rename_all = "snake_case")]
fn list_tracks(app: State<'_, App>, search: String) -> R<Vec<library::TrackSummary>> {
    if search.len() > 200 { return Err(HostError::invalid("search too long")); }
    library::list_tracks(&app.db.lock().unwrap(), &search)
}

#[tauri::command(rename_all = "snake_case")]
async fn track_detail(app: State<'_, App>, id: String) -> R<analysis::TrackDetail> {
    let db = app.db.clone();
    blocking(move || analysis::track_detail(&db.lock().unwrap(), &id)).await
}

#[tauri::command(rename_all = "snake_case")]
fn reanalyze(app: State<'_, App>, id: String) -> R<()> { app.queue.enqueue(&id); Ok(()) }

#[tauri::command(rename_all = "snake_case")]
async fn correct_grid(app: State<'_, App>, id: String, base_grid_id: String, op: GridOp) -> R<analysis::GridInfo> {
    let db = app.db.clone();
    blocking(move || analysis::correct_grid(&db, &id, &base_grid_id, op)).await
}

#[tauri::command(rename_all = "snake_case")]
fn set_hotcue(app: State<'_, App>, id: String, slot: i64, frame: f64, loop_end: Option<f64>) -> R<analysis::CueInfo> { analysis::set_hotcue(&app.db.lock().unwrap(), &id, slot, frame, loop_end) }

#[tauri::command(rename_all = "snake_case")]
fn delete_cue(app: State<'_, App>, cue_id: String) -> R<()> { analysis::delete_user_cue(&app.db.lock().unwrap(), &cue_id) }

#[tauri::command(rename_all = "snake_case")]
fn add_memory_cue(app: State<'_, App>, id: String, frame: f64, loop_end: Option<f64>) -> R<analysis::CueInfo> { analysis::add_memory_cue(&app.db.lock().unwrap(), &id, frame, loop_end) }

#[tauri::command]
fn list_crates(app: State<'_, App>) -> R<Vec<library::Crate>> { library::list_crates(&app.db.lock().unwrap()) }

#[tauri::command(rename_all = "snake_case")]
fn create_crate(app: State<'_, App>, name: String) -> R<String> {
    if name.trim().is_empty() || name.len() > 100 { return Err(HostError::invalid("crate name")); }
    library::create_crate(&app.db.lock().unwrap(), name.trim())
}

#[tauri::command(rename_all = "snake_case")]
fn set_crate_members(app: State<'_, App>, crate_id: String, asset_ids: Vec<String>) -> R<()> {
    if asset_ids.len() > 20000 { return Err(HostError::invalid("too many tracks")); }
    library::set_crate_members(&app.db.lock().unwrap(), &crate_id, &asset_ids)
}

// ------------------------------------------------------------------ discover / transitions

#[tauri::command(rename_all = "snake_case")]
async fn discover(app: State<'_, App>, filter: retrieval::Filter) -> R<Vec<retrieval::Match>> {
    let db = app.db.clone();
    blocking(move || Ok(retrieval::filter(&models(&db)?, &filter))).await
}

#[tauri::command(rename_all = "snake_case")]
async fn similar(app: State<'_, App>, id: String, k: usize) -> R<Vec<retrieval::Similar>> {
    let db = app.db.clone();
    blocking(move || Ok(retrieval::similar(&models(&db)?, &id, k.min(100)))).await
}

#[tauri::command(rename_all = "snake_case")]
async fn propose_transitions(app: State<'_, App>, from_id: String, to_id: String, options: Option<ProposeOptions>) -> R<Vec<Proposal>> {
    let db = app.db.clone();
    blocking(move || {
        let d = db.lock().unwrap();
        let (a, b) = (TrackModel::load(&d, &from_id)?, TrackModel::load(&d, &to_id)?);
        let opt = options.unwrap_or_default();
        if !(0.0..=0.16).contains(&opt.max_rate_change) { return Err(HostError::invalid("tempo range")); }
        let mut v = transitions::propose(&a, &b, &opt);
        if v.is_empty() {
            // explain instead of inventing compatibility
            let j = transitions::Junction { recipe: transitions::Recipe::Blend, exit_bar: 16, entry_bar: 0, overlap_bars: 16 };
            let rate = match (a.bpm, b.bpm) { (Some(x), Some(y)) => opt.master_bpm.unwrap_or(x) / y, _ => 1.0 };
            let issues = transitions::feasibility(&a, &b, &j, rate, opt.max_rate_change);
            if !issues.is_empty() { return Err(HostError::new("infeasible", issues.iter().map(|i| i.message.clone()).collect::<Vec<_>>().join("; "))); }
        }
        // learned preferences (bounded, only when the model beat the built-in ranking on recent choices)
        if let Some(m) = learning::load_model(&d, learning::Kind::Transition).filter(|m| m.active && !profile::load(&d).neutral) {
            v.sort_by(|x, y| {
                let fx = x.estimate.score + m.adjustment(&learning::transition_features(&x.estimate, &x.junction));
                let fy = y.estimate.score + m.adjustment(&learning::transition_features(&y.estimate, &y.junction));
                fy.partial_cmp(&fx).unwrap_or(std::cmp::Ordering::Equal)
            });
        }
        v.truncate(12);
        Ok(v)
    }).await
}

#[tauri::command(rename_all = "snake_case")]
async fn render_transition(app: State<'_, App>, from_id: String, to_id: String, proposal: serde_json::Value) -> R<transitions::Preview> {
    let db = app.db.clone();
    let dir = app.data_dir.join("renders");
    let pv = blocking(move || {
        let (a, b) = { let d = db.lock().unwrap(); (TrackModel::load(&d, &from_id)?, TrackModel::load(&d, &to_id)?) };
        let j: transitions::Junction = serde_json::from_value(proposal["junction"].clone())?;
        let ra = proposal["rate_out"].as_f64().ok_or_else(|| HostError::invalid("rate_out"))?;
        let rb = proposal["rate_in"].as_f64().ok_or_else(|| HostError::invalid("rate_in"))?;
        // recompute feasibility and estimate on the host: never trust the UI copy
        let issues = transitions::feasibility(&a, &b, &j, rb, 0.16);
        if submotif_host::schedule::has_errors(&issues) { return Err(HostError::invalid(issues[0].message.clone())); }
        let est = transitions::estimate(&a, &b, &j, ra, rb, 0.16);
        let p = Proposal { junction: j, rate_out: ra, rate_in: rb, estimate: est, issues };
        transitions::render_preview(&db, &dir, &a, &b, &p, 48000)
    }).await?;
    app.previews.lock().unwrap().insert(pv.cache_key.clone(), pv.path.clone());
    Ok(pv)
}

#[tauri::command(rename_all = "snake_case")]
async fn audition(app: State<'_, App>, cache_key: String, to_master: bool, from_s: f64) -> R<()> {
    let path = app.previews.lock().unwrap().get(&cache_key).cloned().ok_or_else(|| HostError::not_found("preview"))?;
    let pcm = blocking(move || Pcm::decode(&path, 0.0).map_err(|e| HostError::new("decode", e))).await?;
    let mut l = app.live.lock().unwrap();
    l.preview_load(pcm, to_master)?;
    l.preview_play(from_s)
}

/// "Keep the landing": renders two approaches to the same bass-exchange arrival. Never commits anything.
#[tauri::command(rename_all = "snake_case")]
async fn compare_landing(app: State<'_, App>, from_id: String, to_id: String, proposal: serde_json::Value, advance_beats: u32, mode: Option<submotif_host::landing::Mode>) -> R<submotif_host::landing::Comparison> {
    let db = app.db.clone();
    let dir = app.data_dir.join("renders");
    let c = blocking(move || {
        let (a, b) = { let d = db.lock().unwrap(); (TrackModel::load(&d, &from_id)?, TrackModel::load(&d, &to_id)?) };
        let j: transitions::Junction = serde_json::from_value(proposal["junction"].clone())?;
        let ra = proposal["rate_out"].as_f64().ok_or_else(|| HostError::invalid("rate_out"))?;
        let rb = proposal["rate_in"].as_f64().ok_or_else(|| HostError::invalid("rate_in"))?;
        let issues = transitions::feasibility(&a, &b, &j, rb, 0.16);
        if submotif_host::schedule::has_errors(&issues) { return Err(HostError::invalid(issues[0].message.clone())); }
        let est = transitions::estimate(&a, &b, &j, ra, rb, 0.16);
        let p = Proposal { junction: j, rate_out: ra, rate_in: rb, estimate: est, issues };
        submotif_host::landing::compare(&db, &dir, &a, &b, &p, 48000, advance_beats, mode.unwrap_or_default())
    }).await?;
    let mut pv = app.previews.lock().unwrap();
    for v in &c.versions { pv.insert(v.cache_key.clone(), v.path.clone()); }
    Ok(c)
}

#[derive(serde::Serialize)]
struct SetLanding { base_rev: String, comparison: submotif_host::landing::Comparison }

/// "Keep the landing" against the saved set: renders a window of the head revision and of the edited schedule.
#[tauri::command(rename_all = "snake_case")]
async fn compare_landing_in_set(app: State<'_, App>, project_id: String, placement_id: String, advance_beats: u32, mode: Option<submotif_host::landing::Mode>) -> R<SetLanding> {
    let db = app.db.clone();
    let dir = app.data_dir.join("renders");
    let out = blocking(move || {
        let (rev, snap) = project::head(&db.lock().unwrap(), &project_id)?;
        let ms = models(&db)?;
        let comparison = submotif_host::landing::compare_saved(&db, &dir, &snap, &ms, &placement_id, advance_beats, mode.unwrap_or_default())?;
        Ok(SetLanding { base_rev: rev, comparison })
    }).await?;
    let mut pv = app.previews.lock().unwrap();
    for v in &out.comparison.versions { pv.insert(v.cache_key.clone(), v.path.clone()); }
    Ok(out)
}

/// Commits the edited approach as one new revision (CAS against `base_rev`; undo is the normal project undo).
#[tauri::command(rename_all = "snake_case")]
async fn keep_landing(app: State<'_, App>, project_id: String, base_rev: String, placement_id: String, advance_beats: u32) -> R<String> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        submotif_host::landing::keep(&db.lock().unwrap(), &ms, &project_id, &base_rev, &placement_id, advance_beats)
    }).await
}

/// Alternatives for replacing placements from..=to (0-based) of the saved head; nothing is changed.
#[tauri::command(rename_all = "snake_case")]
async fn repair_options(app: State<'_, App>, project_id: String, from: usize, to: usize, spec: Option<submotif_host::repair::RepairSpec>) -> R<(String, Vec<submotif_host::repair::RepairSummary>)> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let (head, snap) = submotif_host::project::head(&db.lock().unwrap(), &project_id)?;
        let o = submotif_host::repair::repair_options(&snap, &ms, from, to, 6, &spec.unwrap_or_default())?;
        Ok((head, o.iter().map(Into::into).collect()))
    }).await
}

/// Applies one listed alternative as a new revision (options are recomputed on the host; CAS against `base_rev`).
#[tauri::command(rename_all = "snake_case")]
async fn apply_repair(app: State<'_, App>, project_id: String, base_rev: String, from: usize, to: usize, option_id: String, spec: Option<submotif_host::repair::RepairSpec>) -> R<String> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let d = db.lock().unwrap();
        let r = submotif_host::repair::apply(&d, &ms, &project_id, &base_rev, from, to, &option_id, &spec.unwrap_or_default())?;
        let _ = learning::record_event(&d, "edit_apply", &option_id);
        Ok(r)
    }).await
}

/// Target-vs-achieved for the chapters of a saved set (computational, relative, approximate).
#[tauri::command(rename_all = "snake_case")]
async fn evaluate_chapters(app: State<'_, App>, project_id: String) -> R<Vec<submotif_host::chapters::LaneResult>> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let (_, snap) = submotif_host::project::head(&db.lock().unwrap(), &project_id)?;
        Ok(submotif_host::chapters::evaluate_snapshot(&snap, &ms))
    }).await
}

/// Typed, sourced claims about the transition into placement `idx`.
#[tauri::command(rename_all = "snake_case")]
async fn why_this_moment(app: State<'_, App>, project_id: String, idx: usize) -> R<Vec<submotif_host::why::Claim>> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let g = db.lock().unwrap();
        let (_, snap) = submotif_host::project::head(&g, &project_id)?;
        let chapters = snap.brief.as_ref().map(|b| b.chapters.clone()).unwrap_or_default();
        Ok(submotif_host::why::explain(&snap, &ms, &|t| submotif_host::evidence::marks_for(&g, t).unwrap_or_default(), &chapters, idx))
    }).await
}

/// A person's mark of what they hear in a source span (bars of the track's own grid are converted to frames by the UI).
#[tauri::command(rename_all = "snake_case")]
async fn add_drum_mark(app: State<'_, App>, asset_id: String, start_frame: i64, end_frame: i64, label: String) -> R<submotif_host::evidence::DrumMark> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let m = ms.iter().find(|t| t.id == asset_id).ok_or_else(|| submotif_host::error::HostError::invalid("unknown track"))?;
        submotif_host::evidence::add_mark(&db.lock().unwrap(), m, start_frame, end_frame, &label)
    }).await
}

/// Same, addressed in bars of the track's own grid (the host converts to source frames).
#[tauri::command(rename_all = "snake_case")]
async fn add_drum_mark_bars(app: State<'_, App>, asset_id: String, from_bar: usize, to_bar: usize, label: String) -> R<submotif_host::evidence::DrumMark> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let m = ms.iter().find(|t| t.id == asset_id).ok_or_else(|| submotif_host::error::HostError::invalid("unknown track"))?;
        let st = &m.bars.start_frame;
        if from_bar >= to_bar || to_bar > st.len() { return Err(submotif_host::error::HostError::invalid("bar range")); }
        let end = if to_bar < st.len() { st[to_bar] } else { st[to_bar - 1] + 4.0 * m.frames_per_beat.unwrap_or(0.0) };
        submotif_host::evidence::add_mark(&db.lock().unwrap(), m, st[from_bar] as i64, end as i64, &label)
    }).await
}

/// A track's marks in bars of its current grid, for review.
#[tauri::command(rename_all = "snake_case")]
async fn list_drum_marks(app: State<'_, App>, asset_id: String) -> R<Vec<submotif_host::evidence::MarkView>> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let m = ms.iter().find(|t| t.id == asset_id).ok_or_else(|| HostError::invalid("unknown track"))?;
        submotif_host::evidence::mark_views(&db.lock().unwrap(), m)
    }).await
}

#[tauri::command(rename_all = "snake_case")]
async fn delete_drum_mark(app: State<'_, App>, asset_id: String, id: String) -> R<()> {
    let db = app.db.clone();
    blocking(move || {
        let ms = models(&db)?;
        let m = ms.iter().find(|t| t.id == asset_id).ok_or_else(|| HostError::invalid("unknown track"))?;
        submotif_host::evidence::delete_mark_for(&db.lock().unwrap(), m, &id)
    }).await
}

/// Real transitions in the library where the Return lesson's idea can be tried.
#[tauri::command]
async fn transfer_candidates(app: State<'_, App>) -> R<Vec<submotif_host::landing::TransferCandidate>> {
    let db = app.db.clone();
    blocking(move || Ok(submotif_host::landing::transfer_candidates(&models(&db)?, 3))).await
}

/// Local practice log for the transfer step (never leaves the library).
#[tauri::command(rename_all = "snake_case")]
fn record_transfer_trial(app: State<'_, App>, from_id: String, to_id: String, advance_beats: u32, kind: String, answer: Option<String>) -> R<submotif_host::transfer::Progress> {
    submotif_host::transfer::record(&app.db.lock().unwrap(), &from_id, &to_id, advance_beats, &kind, answer.as_deref())
}

#[tauri::command]
fn transfer_progress(app: State<'_, App>) -> R<submotif_host::transfer::Progress> { submotif_host::transfer::progress(&app.db.lock().unwrap()) }

#[tauri::command]
fn transfer_reset(app: State<'_, App>) -> R<()> { submotif_host::transfer::reset(&app.db.lock().unwrap()) }

/// A pair not heard before, for the unhinted repeat (None until a pair has been compared first).
#[tauri::command]
async fn repeat_candidate(app: State<'_, App>) -> R<Option<submotif_host::landing::TransferCandidate>> {
    let db = app.db.clone();
    blocking(move || { let ms = models(&db)?; submotif_host::transfer::repeat_candidate(&db.lock().unwrap(), &ms) }).await
}

/// The five controlled listening lessons: original synthetic audio, needs no library.
#[tauri::command]
async fn controlled_lessons(app: State<'_, App>) -> R<Vec<submotif_host::controlled_lessons::Manifest>> {
    let dir = app.data_dir.join("lessons");
    let ms = blocking(move || submotif_host::controlled_lessons::build_all(&dir)).await?;
    let mut pv = app.previews.lock().unwrap();
    for m in &ms { for v in &m.versions { pv.insert(v.cache_key.clone(), v.path.clone()); } }
    Ok(ms)
}

#[tauri::command]
fn audition_stop(app: State<'_, App>) -> R<()> { app.live.lock().unwrap().preview_stop() }

// ------------------------------------------------------------------ projects / set maker

#[tauri::command]
fn list_projects(app: State<'_, App>) -> R<Vec<project::ProjectInfo>> { project::list(&app.db.lock().unwrap()) }

#[tauri::command(rename_all = "snake_case")]
fn create_project(app: State<'_, App>, name: String) -> R<String> { Ok(project::create(&app.db.lock().unwrap(), &name, 48000)?.0) }

#[derive(Serialize)]
struct ProjectView { revision_id: String, snapshot: Snapshot, revisions: Vec<project::Revision> }

#[tauri::command(rename_all = "snake_case")]
fn get_project(app: State<'_, App>, project_id: String) -> R<ProjectView> {
    let d = app.db.lock().unwrap();
    let (revision_id, snapshot) = project::head(&d, &project_id)?;
    Ok(ProjectView { revision_id, snapshot, revisions: project::revisions(&d, &project_id)? })
}

#[tauri::command(rename_all = "snake_case")]
async fn set_insight(app: State<'_, App>, project_id: String) -> R<project::Insight> {
    let db = app.db.clone();
    blocking(move || {
        let (_, snap) = project::head(&db.lock().unwrap(), &project_id)?;
        Ok(project::insight(&snap, &models(&db)?))
    }).await
}

#[derive(Serialize)]
struct PlanView { token: String, result: PlanResult, profile: Option<profile::Applied> }

fn store_plan(app: &App, project_id: String, base_rev: String, brief: Brief, result: PlanResult, applied: Option<profile::Applied>) -> PlanView {
    let token = submotif_host::util::new_id();
    // exposure record: which alternatives were shown, in which order, under which planner/profile
    let shown: Vec<serde_json::Value> = result.candidates.iter().map(|c| serde_json::json!({ "id": c.id, "score": c.score,
        "features": learning::candidate_features(c), "tracks": c.steps.iter().map(|s| s.asset_id.clone()).collect::<Vec<_>>() })).collect();
    let _ = profile::observe(&app.db.lock().unwrap(), "set_exposure",
        serde_json::json!({ "fv": learning::FEATURE_VERSION, "project_id": project_id, "token": token, "planner": result.planner, "profile_version": applied.as_ref().map(|a| a.version), "neutral": applied.as_ref().map(|a| a.neutral), "candidates": shown }),
        serde_json::Value::Null);
    let mut plans = app.plans.lock().unwrap();
    if plans.len() > 16 { plans.clear(); }
    plans.insert(token.clone(), PlanStore { project_id, base_rev, brief, result: result.clone() });
    PlanView { token, result, profile: applied }
}

#[tauri::command(rename_all = "snake_case")]
async fn generate_set(app: State<'_, App>, project_id: String, base_rev: String, brief: Brief, journey: Option<String>) -> R<PlanView> {
    let db = app.db.clone();
    let mut brief = brief;
    if let Some(j) = journey {
        brief.energy_corridor = planner::journey_preset(&j);
        if brief.novelty_target.is_none() || brief.hardgroove || j == "hardgroove" {
            brief.novelty_target = planner::journey_novelty(&j);
        }
        brief.hardgroove = j == "hardgroove";
    }
    brief.beam_width = brief.beam_width.clamp(1, 128);
    brief.alternatives = brief.alternatives.clamp(1, 5);
    brief.time_budget_ms = brief.time_budget_ms.min(30000);
    let applied = { let d = db.lock().unwrap(); profile::apply(&profile::load(&d), &mut brief) };
    let b2 = brief.clone();
    let mut result = blocking(move || planner::plan(&models(&db)?, &b2)).await?;
    if let Some(m) = learning::load_model(&app.db.lock().unwrap(), learning::Kind::Set).filter(|m| m.active && !applied.neutral) {
        result.candidates.sort_by(|x, y| (y.score + m.adjustment(&learning::candidate_features(y))).partial_cmp(&(x.score + m.adjustment(&learning::candidate_features(x)))).unwrap_or(std::cmp::Ordering::Equal));
    }
    Ok(store_plan(&app, project_id, base_rev, brief, result, Some(applied)))
}

#[tauri::command(rename_all = "snake_case")]
async fn regenerate_after_locks(app: State<'_, App>, project_id: String, base_rev: String, seed: u64) -> R<PlanView> {
    let db = app.db.clone();
    let (rev, snap) = project::head(&db.lock().unwrap(), &project_id)?;
    if rev != base_rev { return Err(HostError::conflict("project changed; reload")); }
    let mut brief = snap.brief.clone().ok_or_else(|| HostError::invalid("generate a set first"))?;
    brief.seed = seed;
    let prefix = project::locked_prefix(&snap);
    if prefix.is_empty() { return Err(HostError::invalid("lock the opening tracks to keep, then regenerate the rest")); }
    let b2 = brief.clone();
    let result = blocking(move || planner::plan_with_prefix(&models(&db)?, &b2, &prefix)).await?;
    Ok(store_plan(&app, project_id, base_rev, brief, result, None))
}

#[tauri::command(rename_all = "snake_case")]
fn accept_candidate(app: State<'_, App>, token: String, candidate_id: String) -> R<String> {
    let plans = app.plans.lock().unwrap();
    let p = plans.get(&token).ok_or_else(|| HostError::not_found("plan (regenerate)"))?;
    let c = p.result.candidates.iter().find(|c| c.id == candidate_id).ok_or_else(|| HostError::not_found("candidate"))?;
    if !c.issues.is_empty() { return Err(HostError::invalid("candidate failed validation")); }
    let d = app.db.lock().unwrap();
    let (_, base) = project::head(&d, &p.project_id)?;
    let ms = TrackModel::load_all_ready(&d)?;
    let snap = project::snapshot_from_candidate(&base, c, &ms, &p.brief);
    let rev = project::commit(&d, &p.project_id, Some(&p.base_rev), &snap, "user", "accept generated set")?;
    let order: Vec<&str> = p.result.candidates.iter().map(|c| c.id.as_str()).collect();
    let _ = profile::observe(&d, "set_accept", serde_json::json!({ "project_id": p.project_id, "token": token, "shown": order }), serde_json::json!({ "chosen": candidate_id, "revision": rev }));
    learning::shadow_set_accept(&d, &token, &candidate_id);
    let _ = learning::retrain(&d, learning::Kind::Set);
    Ok(rev)
}

// ------------------------------------------------------------------ discovery and catalogue (ADR-055)

const ONLINE_KEY: &str = "online_metadata";
fn online(d: &Db) -> bool { d.setting(ONLINE_KEY).and_then(|v| v.as_bool()).unwrap_or(false) }

#[derive(Serialize)]
struct ProvidersView { online: bool, providers: Vec<submotif_host::providers::Provider> }

#[tauri::command]
fn providers(app: State<'_, App>) -> ProvidersView { ProvidersView { online: online(&app.db.lock().unwrap()), providers: submotif_host::providers::registry() } }

#[tauri::command(rename_all = "snake_case")]
fn set_online(app: State<'_, App>, enabled: bool) -> R<ProvidersView> {
    let d = app.db.lock().unwrap();
    d.set_setting(ONLINE_KEY, &serde_json::json!(enabled))?;
    Ok(ProvidersView { online: enabled, providers: submotif_host::providers::registry() })
}

#[tauri::command(rename_all = "snake_case")]
async fn identify_track(app: State<'_, App>, id: String) -> R<Vec<submotif_host::musicbrainz::Stored>> {
    let db = app.db.clone();
    let (artist, title, dur) = {
        let d = db.lock().unwrap();
        if !submotif_host::providers::allowed("musicbrainz", "metadata_lookup", online(&d)) {
            return Err(HostError::invalid("online metadata lookups are off (Settings → Online services)"));
        }
        let t = library::track_summary(&d, &id)?;
        (t.artist, t.title, t.duration_s)
    };
    blocking(move || {
        let m = submotif_host::musicbrainz::search(artist.as_deref(), &title, dur)?;
        let d = db.lock().unwrap();
        submotif_host::musicbrainz::store(&d, &id, &m)?;
        submotif_host::musicbrainz::list(&d, &id)
    }).await
}

#[tauri::command(rename_all = "snake_case")]
fn external_metadata(app: State<'_, App>, id: String) -> R<Vec<submotif_host::musicbrainz::Stored>> { submotif_host::musicbrainz::list(&app.db.lock().unwrap(), &id) }

#[tauri::command(rename_all = "snake_case")]
fn decide_match(app: State<'_, App>, match_id: String, confirm: bool) -> R<()> { submotif_host::musicbrainz::decide(&app.db.lock().unwrap(), &match_id, confirm) }

#[tauri::command(rename_all = "snake_case")]
fn store_links(app: State<'_, App>, id: String) -> R<Vec<(String, String)>> {
    let t = library::track_summary(&app.db.lock().unwrap(), &id)?;
    Ok(submotif_host::providers::store_links(t.artist.as_deref(), &t.title).into_iter().map(|(n, u)| (n.to_string(), u)).collect())
}

#[tauri::command(rename_all = "snake_case")]
async fn discover_mode(app: State<'_, App>, seed_id: String, mode: retrieval::Mode, max_rate_change: f64) -> R<Vec<retrieval::Discovery>> {
    if !(0.0..=0.16).contains(&max_rate_change) { return Err(HostError::invalid("tempo range")); }
    let db = app.db.clone();
    blocking(move || Ok(retrieval::discover_mode(&models(&db)?, &seed_id, mode, max_rate_change, 12))).await
}

/// Research build only: import stems written by the separation tool for a track (validated by the host).
/// In release builds the command exists but refuses, and the stems module is not compiled in.
#[tauri::command(rename_all = "snake_case")]
async fn import_stems(app: State<'_, App>, id: String, manifest_path: String) -> R<serde_json::Value> {
    #[cfg(feature = "research-stems")]
    {
        let db = app.db.clone();
        let imp = blocking(move || submotif_host::stems::import_manifest(&db.lock().unwrap(), &id, std::path::Path::new(&manifest_path))).await?;
        for (_, sid) in &imp.stems { app.queue.enqueue(sid); }
        Ok(serde_json::to_value(imp)?)
    }
    #[cfg(not(feature = "research-stems"))]
    {
        let _ = (app, id, manifest_path);
        Err(HostError::new("unavailable", "stems are a research-build feature and are not available in this build"))
    }
}

#[tauri::command]
async fn lessons(app: State<'_, App>) -> R<Vec<submotif_host::education::Lesson>> {
    let db = app.db.clone();
    blocking(move || Ok(submotif_host::education::lessons(&models(&db)?))).await
}

// ------------------------------------------------------------------ taste profile (explicit only)

#[derive(Serialize)]
struct ProfileView { profile: Profile, observations: i64, learned_transition: Option<learning::Model>, learned_set: Option<learning::Model>,
    shadow_transition: learning::Shadow, shadow_set: learning::Shadow, events: std::collections::BTreeMap<String, i64>, legacy_observations: i64 }

fn profile_view(d: &Db) -> R<ProfileView> {
    Ok(ProfileView { profile: profile::load(d), observations: profile::observation_count(d)?,
                     learned_transition: learning::load_model(d, learning::Kind::Transition), learned_set: learning::load_model(d, learning::Kind::Set),
                     shadow_transition: learning::shadow(d, learning::Kind::Transition), shadow_set: learning::shadow(d, learning::Kind::Set),
                     events: learning::event_counts(d)?, legacy_observations: learning::legacy_observations(d)? })
}

#[tauri::command]
fn get_profile(app: State<'_, App>) -> R<ProfileView> {
    profile_view(&app.db.lock().unwrap())
}

#[tauri::command(rename_all = "snake_case")]
fn save_profile(app: State<'_, App>, base_version: u32, profile: Profile) -> R<ProfileView> {
    let d = app.db.lock().unwrap();
    profile::save(&d, base_version, profile)?;
    profile_view(&d)
}

/// Explicit A/B comparison of two rendered transitions ("a", "b", "equal", "neither"); retrains.
#[tauri::command(rename_all = "snake_case")]
fn compare_transitions(app: State<'_, App>, a: learning::CompareSide, b: learning::CompareSide, choice: String) -> R<ProfileView> {
    let d = app.db.lock().unwrap();
    learning::record_transition_comparison(&d, &a, &b, &choice)?;
    learning::retrain(&d, learning::Kind::Transition)?;
    profile_view(&d)
}

#[tauri::command(rename_all = "snake_case")]
fn taste_export(app: State<'_, App>, dest: String) -> R<()> {
    let p = export_path(&app, &dest, &["json"])?;
    let text = profile::export(&app.db.lock().unwrap())?;
    let tmp = p.with_extension("part");
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, &p)?;
    Ok(())
}

#[tauri::command]
fn taste_reset(app: State<'_, App>) -> R<()> { profile::reset(&app.db.lock().unwrap()) }

#[tauri::command(rename_all = "snake_case")]
fn lock_placements(app: State<'_, App>, project_id: String, base_rev: String, placement_ids: Vec<String>) -> R<String> {
    let d = app.db.lock().unwrap();
    let (rev, mut snap) = project::head(&d, &project_id)?;
    if rev != base_rev { return Err(HostError::conflict("project changed; reload")); }
    project::add_lock(&mut snap, placement_ids)?;
    project::commit(&d, &project_id, Some(&base_rev), &snap, "user", "lock")
}

#[tauri::command(rename_all = "snake_case")]
fn unlock_all(app: State<'_, App>, project_id: String, base_rev: String) -> R<String> {
    let d = app.db.lock().unwrap();
    let (_, mut snap) = project::head(&d, &project_id)?;
    snap.locks.clear();
    project::commit(&d, &project_id, Some(&base_rev), &snap, "user", "unlock")
}

#[tauri::command(rename_all = "snake_case")]
fn undo(app: State<'_, App>, project_id: String, base_rev: String) -> R<String> {
    let d = app.db.lock().unwrap();
    let r = project::undo(&d, &project_id, &base_rev)?;
    let _ = learning::record_event(&d, "set_undo", &base_rev);
    Ok(r)
}

/// The user discarded a proposal without accepting it (a skip is an event, never preference evidence).
#[tauri::command(rename_all = "snake_case")]
fn record_skip(app: State<'_, App>, token: String) -> R<()> { learning::record_event(&app.db.lock().unwrap(), "set_skip", &token) }

#[tauri::command(rename_all = "snake_case")]
async fn render_set(window: tauri::Window, app: State<'_, App>, project_id: String, dest: String) -> R<project::RenderReport> {
    let dest = export_path(&app, &dest, &["wav"])?;
    let db = app.db.clone();
    let (_, snap) = project::head(&db.lock().unwrap(), &project_id)?;
    if snap.placements.is_empty() { return Err(HostError::invalid("project has no set yet")); }
    app.render_cancel.store(false, Ordering::SeqCst);
    let cancel = app.render_cancel.clone();
    let win = window.clone();
    let rendering = app.rendering.clone();
    rendering.fetch_add(1, Ordering::SeqCst);
    let r = blocking(move || {
        let ms = models(&db)?;
        project::render_wav(&db, &snap, &ms, &dest, &|p| { let _ = win.emit("render-progress", p); }, &|| cancel.load(Ordering::Relaxed))
    }).await;
    app.rendering.fetch_sub(1, Ordering::SeqCst);
    r
}

#[tauri::command]
fn cancel_render(app: State<'_, App>) { app.render_cancel.store(true, Ordering::SeqCst); }

#[tauri::command(rename_all = "snake_case")]
fn export_text(app: State<'_, App>, project_id: String, kind: String, dest: String) -> R<()> {
    let d = app.db.lock().unwrap();
    let (_, snap) = project::head(&d, &project_id)?;
    let (text, exts): (String, &[&str]) = match kind.as_str() {
        "cue_sheet" => (project::cue_sheet(&snap), &["txt"]),
        "m3u" => (project::m3u(&d, &snap)?, &["m3u", "m3u8"]),
        "project" => (project::export_portable(&d, &project_id)?, &["submotif"]),
        _ => return Err(HostError::invalid("export kind")),
    };
    let p = export_path(&app, &dest, exts)?;
    let tmp = p.with_extension("part");
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, &p)?;
    Ok(())
}

/// Imports a portable project chosen with the open dialog (validated path, size cap, no audio inside).
#[tauri::command(rename_all = "snake_case")]
fn import_project(app: State<'_, App>, path: String) -> R<project::PortableImport> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).unwrap_or_default();
    if !p.is_absolute() || !p.is_file() || ext != "submotif" { return Err(HostError::invalid("choose a .submotif project file with the dialog")); }
    if std::fs::metadata(&p)?.len() > 16 * 1024 * 1024 { return Err(HostError::invalid("project file is too large")); }
    let text = std::fs::read_to_string(&p).map_err(|_| HostError::invalid("project file is not readable text"))?;
    project::import_portable(&app.db.lock().unwrap(), &text)
}

#[tauri::command(rename_all = "snake_case")]
fn backup(app: State<'_, App>, dest: String) -> R<submotif_host::db::BackupInfo> {
    let p = export_path(&app, &dest, &["sqlite"])?;
    app.db.lock().unwrap().backup_to(&p)
}

/// Replaces the library with a verified backup (the UI asks for explicit confirmation first).
/// Refused while anything is using the library; the current library is saved automatically first.
#[tauri::command(rename_all = "snake_case")]
async fn restore_backup(app: State<'_, App>, path: String) -> R<submotif_host::db::RestoreReport> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).unwrap_or_default();
    if !p.is_absolute() || !p.is_file() || ext != "sqlite" { return Err(HostError::invalid("choose a .sqlite backup with the dialog")); }
    if app.queue.pending() > 0 { return Err(HostError::conflict("wait for track analysis to finish before restoring")); }
    if app.rendering.load(Ordering::SeqCst) > 0 { return Err(HostError::conflict("wait for the render to finish before restoring")); }
    if app.live.lock().unwrap().telemetry().is_some_and(|t| t.decks.iter().any(|d| d.playing)) {
        return Err(HostError::conflict("stop all decks before restoring"));
    }
    let db = app.db.clone();
    let report = blocking(move || db.lock().unwrap().restore_from(&p)).await?;
    // settings (e.g. MIDI mappings) come from the restored library
    let saved: Vec<Binding> = app.db.lock().unwrap().setting(MIDI_KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
    *app.midi.lock().unwrap() = Mapper::new(saved.into_iter().filter(|b| Mapper::validate(&b.target).is_ok()).collect());
    app.plans.lock().unwrap().clear();
    app.previews.lock().unwrap().clear();
    Ok(report)
}

// ------------------------------------------------------------------ booth / audio

#[derive(Serialize)]
struct Telemetry { #[serde(flatten)] view: Option<live::TelemetryView>, rejections: Vec<String>, analysis_pending: usize }

#[tauri::command]
fn telemetry(app: State<'_, App>) -> Telemetry {
    let l = app.live.lock().unwrap();
    Telemetry { view: l.telemetry(), rejections: l.rejections(), analysis_pending: app.queue.pending() }
}

#[tauri::command(rename_all = "snake_case")]
fn set_control(app: State<'_, App>, id: String, target: u16, value: f64) -> R<f64> { app.live.lock().unwrap().set_control(&id, target, value) }

#[tauri::command(rename_all = "snake_case")]
fn transport(app: State<'_, App>, deck: u16, command: Transport) -> R<()> { app.live.lock().unwrap().transport(deck, command) }
#[tauri::command(rename_all = "snake_case")]
fn set_cue_active(app: State<'_, App>, cue_id: String, on: bool) -> R<()> { analysis::set_cue_active(&app.db.lock().unwrap(), &cue_id, on) }
#[tauri::command]
fn unload_deck(app: State<'_, App>, deck: u16) -> R<()> { app.live.lock().unwrap().unload(deck) }

#[tauri::command(rename_all = "snake_case")]
async fn load_deck(app: State<'_, App>, deck: u16, id: String) -> R<()> {
    let db = app.db.clone();
    let (pcm, grid, title, cue) = blocking(move || {
        let (path, m) = { let d = db.lock().unwrap(); (library::verified_path(&d, &id)?, TrackModel::load(&d, &id)?) };
        let pcm = Pcm::decode(&path.to_string_lossy(), 0.0).map_err(|e| HostError::new("decode", e))?;
        let grid: Option<Grid> = if m.beats.len() >= 2 { Grid::new(&m.beats, &m.beat_in_bar, 4, m.grid_confidence) } else { None };
        let cue = m.cues.iter().filter(|c| c.role == "entry").map(|c| c.frame).fold(f64::NAN, f64::min);
        Ok((pcm, grid, (m.id.clone(), m.title.clone()), if cue.is_finite() { cue } else { m.beats.first().copied().unwrap_or(0.0) }))
    }).await?;
    app.live.lock().unwrap().load(deck, pcm, grid, &title.0, &title.1, cue)
}

#[tauri::command]
fn list_devices() -> Vec<engine::DeviceInfo> { engine::list_devices(false) }

#[tauri::command(rename_all = "snake_case")]
fn select_device(app: State<'_, App>, index: i32, channels: u32) -> R<Option<String>> {
    if ![2, 4].contains(&channels) { return Err(HostError::invalid("channels must be 2 or 4")); }
    let mut l = app.live.lock().unwrap();
    if l.telemetry().is_some_and(|t| t.decks.iter().any(|d| d.playing)) { return Err(HostError::conflict("stop all decks before changing the audio device")); }
    l.stop();
    let (nl, warn) = Live::start(index, channels, 256);
    *l = nl;
    *app.live_warning.lock().unwrap() = warn.clone();
    Ok(warn)
}

#[tauri::command]
fn panic_stop(app: State<'_, App>) -> R<()> { app.live.lock().unwrap().panic() }

// ------------------------------------------------------------------ MIDI (ADR-047)

const MIDI_KEY: &str = "midi_bindings";

#[derive(Serialize)]
struct MidiStatus { available: bool, error: Option<String>, ports: Vec<String>, bindings: Vec<Binding>, learning: Option<midi::Target> }

fn midi_status_of(app: &App) -> MidiStatus {
    // Each lock is taken and released on its own (guards in one struct expression would live
    // until the end of the statement and self-deadlock).
    let error = app.midi_error.lock().unwrap().clone();
    let ports = app.midi_inputs.lock().unwrap().as_ref().map(|i| i.ports.clone()).unwrap_or_default();
    let (bindings, learning) = { let m = app.midi.lock().unwrap(); (m.bindings.clone(), m.learning().cloned()) };
    MidiStatus { available: error.is_none(), error, ports, bindings, learning }
}

fn save_bindings(db: &Mutex<Db>, b: &[Binding]) -> Result<()> {
    db.lock().unwrap().set_setting(MIDI_KEY, &serde_json::to_value(b).map_err(|e| HostError::new("internal", e.to_string()))?)
}

fn rescan_midi(app: &App) {
    if let Some(old) = app.midi_inputs.lock().unwrap().take() { old.close(); }
    let tx = app.midi_tx.lock().unwrap().clone();
    match midi::open_inputs(tx) {
        Ok(i) => { *app.midi_inputs.lock().unwrap() = Some(i); *app.midi_error.lock().unwrap() = None; }
        Err(e) => { *app.midi_error.lock().unwrap() = Some(e.message); }
    }
}

#[tauri::command]
fn midi_status(app: State<'_, App>) -> MidiStatus { midi_status_of(&app) }

#[tauri::command]
fn midi_rescan(app: State<'_, App>) -> MidiStatus { rescan_midi(&app); midi_status_of(&app) }

#[tauri::command(rename_all = "snake_case")]
fn midi_learn(app: State<'_, App>, target: midi::Target, relative: bool) -> R<MidiStatus> {
    app.midi.lock().unwrap().arm_learn(target, if relative { midi::Mode::Relative } else { midi::Mode::Absolute })?;
    Ok(midi_status_of(&app))
}

#[tauri::command]
fn midi_cancel_learn(app: State<'_, App>) -> MidiStatus { app.midi.lock().unwrap().cancel_learn(); midi_status_of(&app) }

#[tauri::command(rename_all = "snake_case")]
fn midi_delete_binding(app: State<'_, App>, index: usize) -> R<MidiStatus> {
    {
        let mut m = app.midi.lock().unwrap();
        if index >= m.bindings.len() { return Err(HostError::invalid("no such binding")); }
        m.bindings.remove(index);
        save_bindings(&app.db, &m.bindings)?;
    }
    Ok(midi_status_of(&app))
}

#[derive(Serialize, Clone)]
struct MidiActivity { port: String, event: MidiEvent, applied: usize, error: Option<String> }

/// MIDI events arrive on midir's thread; this thread maps and applies them (never the audio thread).
fn spawn_midi_dispatcher(rx: std::sync::mpsc::Receiver<(String, MidiEvent)>, live: Arc<Mutex<Live>>, mapper: Arc<Mutex<Mapper>>,
                         db: Arc<Mutex<Db>>, handle: tauri::AppHandle) {
    std::thread::Builder::new().name("midi-dispatch".into()).spawn(move || {
        let mut last_emit = std::time::Instant::now() - std::time::Duration::from_secs(1);
        while let Ok((port, ev)) = rx.recv() {
            let actions = {
                let mut m = mapper.lock().unwrap();
                let l = live.lock().unwrap();
                m.handle(&ev, |id, t| l.control_value(id, t))
            };
            let mut error = None;
            for a in &actions {
                if let midi::Action::Learned(_) = a {
                    let b = mapper.lock().unwrap().bindings.clone();
                    if let Err(e) = save_bindings(&db, &b) { error = Some(e.message); }
                    let _ = handle.emit("midi-learned", ());
                } else if let Err(e) = midi::dispatch(&mut live.lock().unwrap(), a) {
                    error = Some(e.message);
                }
            }
            // activity indicator: at most ~15 updates per second
            if error.is_some() || last_emit.elapsed() > std::time::Duration::from_millis(66) {
                last_emit = std::time::Instant::now();
                let _ = handle.emit("midi-activity", MidiActivity { port, event: ev, applied: actions.len(), error });
            }
        }
    }).expect("midi dispatcher thread");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|tapp| {
            let data_dir = tapp.path().app_data_dir().map_err(|e| e.to_string())?;
            let db = Db::open(&data_dir).map_err(|e| e.to_string())?;
            // resume interrupted / pending analysis
            let pending: Vec<String> = db.conn.prepare("SELECT id FROM assets WHERE status IN ('imported','analyzing')")
                .and_then(|mut s| s.query_map([], |r| r.get(0)).map(|r| r.flatten().collect())).unwrap_or_default();
            // tracks analysed by an older analyser get the new features in the background
            let mut pending = pending;
            pending.extend(analysis::outdated_analyses(&db).unwrap_or_default());
            let db = Arc::new(Mutex::new(db));
            let handle = tapp.handle().clone();
            let workers = std::thread::available_parallelism().map(|n| (n.get() / 2).clamp(1, 4)).unwrap_or(1);
            let queue = AnalysisQueue::start(db.clone(), workers, Arc::new(move |e: AnalysisEvent| { let _ = handle.emit("analysis", e); }));
            for id in pending { queue.enqueue(&id); }
            let (live, warn) = Live::start(-1, 2, 256);
            let live = Arc::new(Mutex::new(live));
            let saved: Vec<Binding> = db.lock().unwrap().setting(MIDI_KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
            let saved: Vec<Binding> = saved.into_iter().filter(|b| Mapper::validate(&b.target).is_ok()).collect();
            let mapper = Arc::new(Mutex::new(Mapper::new(saved)));
            let (tx, rx) = std::sync::mpsc::channel();
            spawn_midi_dispatcher(rx, live.clone(), mapper.clone(), db.clone(), tapp.handle().clone());
            tapp.manage(App {
                db, data_dir, queue, live, midi: mapper, midi_inputs: Mutex::new(None), midi_error: Mutex::new(None), midi_tx: Mutex::new(tx),
                live_warning: Mutex::new(warn), plans: Mutex::new(HashMap::new()),
                previews: Mutex::new(HashMap::new()), render_cancel: Arc::new(AtomicBool::new(false)), rendering: Arc::new(std::sync::atomic::AtomicUsize::new(0)),
            });
            rescan_midi(&tapp.state::<App>());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info, import_folder, list_tracks, track_detail, reanalyze, correct_grid, set_hotcue, delete_cue, add_memory_cue, unload_deck, set_cue_active, list_crates, create_crate,
            set_crate_members, discover, similar, propose_transitions, render_transition, audition, audition_stop, list_projects, create_project,
            get_project, generate_set, regenerate_after_locks, accept_candidate, lock_placements, unlock_all, undo, render_set, cancel_render,
            export_text, backup, telemetry, set_control, transport, load_deck, list_devices, select_device, panic_stop,
            import_project, restore_backup, providers, set_online, identify_track, external_metadata, decide_match, store_links, discover_mode, lessons, compare_landing, compare_landing_in_set, keep_landing, record_skip, repair_options, apply_repair, evaluate_chapters, why_this_moment, add_drum_mark, add_drum_mark_bars, list_drum_marks, delete_drum_mark, transfer_candidates, record_transfer_trial, transfer_progress, transfer_reset, repeat_candidate, controlled_lessons, set_insight, import_stems, get_profile, save_profile, compare_transitions, taste_export, taste_reset, midi_status, midi_rescan, midi_learn, midi_cancel_learn, midi_delete_binding
        ])
        .run(tauri::generate_context!())
        .expect("error while running SUBMOTIF");
}
