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
    /// system keychain handle, opened on first use (ADR-110)
    keychain: Mutex<Option<Arc<submotif_host::secrets::Keychain>>>,
    /// short-lived Openverse bearer token (memory only)
    openverse_token: Arc<Mutex<Option<(String, std::time::Instant)>>>,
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
        serde_json::json!({ "project_id": project_id, "token": token, "planner": result.planner, "profile_version": applied.as_ref().map(|a| a.version), "neutral": applied.as_ref().map(|a| a.neutral), "candidates": shown }),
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
        if brief.novelty_target.is_none() { brief.novelty_target = planner::journey_novelty(&j); }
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

// ------------------------------------------------------------------ free music libraries (ADR-108)

use submotif_host::freemusic::{self, FreeTrack};
const FREE_KEY: &str = "online_free_music";
const JAMENDO_KEY: &str = "jamendo_client_id";
const FUNKWHALE_KEY: &str = "funkwhale_pod";
/// SUBMOTIF's own Europeana *project* key, inserted at build time from the build environment — never stored in the
/// repo (ADR-113). Europeana's terms make keys confidential and per application: a key may only be built in once
/// Europeana has agreed to distribution; until then this is empty and each user enters their own key.
const EUROPEANA_PROJECT_KEY: Option<&str> = option_env!("SUBMOTIF_EUROPEANA_PROJECT_KEY");
fn europeana_project_key() -> Option<&'static str> { EUROPEANA_PROJECT_KEY.map(str::trim).filter(|k| freemusic::valid_token(k)) }

#[derive(Serialize)]
struct FreeLibrary { id: &'static str, name: &'static str, ready: bool, needs: Option<&'static str>, downloads: bool }
#[derive(Serialize)]
struct FreeMusicView { enabled: bool, jamendo_client_id_set: bool, funkwhale_pod: Option<String>, europeana_builtin_key: bool, libraries: Vec<FreeLibrary> }

/// The provider credential a search/download needs, resolved without network access.
enum Cred { None, Value(String), Openverse(freemusic::OpenverseClient) }

fn keychain(app: &App) -> Result<Arc<submotif_host::secrets::Keychain>> {
    let mut k = app.keychain.lock().unwrap();
    if let Some(k) = k.as_ref() { return Ok(k.clone()); }
    let opened = Arc::new(submotif_host::secrets::Keychain::system()?);
    *k = Some(opened.clone());
    Ok(opened)
}

/// Whether the user has supplied what `provider` needs (Jamendo ID in settings; secrets in the keychain).
fn credential(app: &App, d: &Db, provider: &str) -> Result<Cred> {
    Ok(match provider {
        "jamendo" => d.setting(JAMENDO_KEY).and_then(|v| v.as_str().map(String::from)).filter(|c| freemusic::valid_client_id(c)).map(Cred::Value).unwrap_or(Cred::None),
        "freesound" => keychain(app)?.get("freesound_api_key")?.map(Cred::Value).unwrap_or(Cred::None),
        "dogmazic" => keychain(app)?.get("dogmazic_api_key")?.map(Cred::Value).unwrap_or(Cred::None),
        "europeana" => match keychain(app).and_then(|k| k.get("europeana_api_key")) {
            Ok(Some(k)) => Cred::Value(k),
            // the user's own key wins; otherwise the built-in project key, if this build has one
            other => match europeana_project_key() { Some(k) => Cred::Value(k.to_string()), None => { other?; Cred::None } },
        },
        "funkwhale" => d.setting(FUNKWHALE_KEY).and_then(|v| v.as_str().map(String::from)).filter(|p| freemusic::valid_pod(p)).map(Cred::Value).unwrap_or(Cred::None),
        "openverse" => {
            let k = keychain(app)?;
            match (k.get("openverse_client_id")?, k.get("openverse_client_secret")?) {
                (Some(client_id), Some(client_secret)) => Cred::Openverse(freemusic::OpenverseClient { client_id, client_secret }),
                _ => Cred::None,
            }
        }
        _ => Cred::None,
    })
}

fn free_grant(app: &App, d: &Db, provider: &str, capability: &str) -> Result<Cred> {
    let enabled = d.setting(FREE_KEY).and_then(|v| v.as_bool()).unwrap_or(false);
    if !freemusic::PROVIDERS.contains(&provider) { return Err(HostError::invalid("unknown music library")); }
    if !enabled { return Err(HostError::invalid("free music libraries are off (turn them on in Discover or Settings → Online services)")); }
    let needs_credential = submotif_host::providers::registry().iter().find(|p| p.id == provider)
        .and_then(|p| p.capabilities.iter().find(|c| c.id == capability)).is_some_and(|c| c.status == submotif_host::providers::Status::NeedsUserCredential);
    let cred = if needs_credential { credential(app, d, provider)? } else { Cred::None };
    if !submotif_host::providers::allowed_with_credential(provider, capability, enabled, !matches!(cred, Cred::None)) {
        return Err(HostError::invalid(if needs_credential { format!("{} needs your {} (Settings → Online services)", freemusic::provider_name(provider), needs_what(provider)) }
            else { format!("{} does not allow the app to {}; open the track page instead", freemusic::provider_name(provider), capability.replace('_', " ")) }));
    }
    Ok(cred)
}

fn needs_what(p: &str) -> &'static str { match p { "jamendo" => "Jamendo client ID", "freesound" => "Freesound API key", "europeana" => "Europeana API key", "funkwhale" => "Funkwhale pod", "dogmazic" => "Dogmazic API key", "openverse" => "Openverse client", _ => "key" } }

/// The value to send: Jamendo ID / Freesound key as is; Openverse exchanges its client for a cached token.
fn resolve(cred: Cred, cache: &Mutex<Option<(String, std::time::Instant)>>) -> Result<Option<String>> {
    Ok(match cred {
        Cred::None => None,
        Cred::Value(v) => Some(v),
        Cred::Openverse(c) => {
            if let Some((t, until)) = cache.lock().unwrap().clone() { if std::time::Instant::now() < until { return Ok(Some(t)); } }
            let (t, secs) = freemusic::openverse_token(&c)?;
            *cache.lock().unwrap() = Some((t.clone(), std::time::Instant::now() + std::time::Duration::from_secs(secs.saturating_sub(60))));
            Some(t)
        }
    })
}

fn free_view(app: &App, d: &Db) -> FreeMusicView {
    let enabled = d.setting(FREE_KEY).and_then(|v| v.as_bool()).unwrap_or(false);
    let jamendo = d.setting(JAMENDO_KEY).and_then(|v| v.as_str().map(String::from)).is_some_and(|c| freemusic::valid_client_id(&c));
    let funkwhale_pod = d.setting(FUNKWHALE_KEY).and_then(|v| v.as_str().map(String::from)).filter(|p| freemusic::valid_pod(p));
    FreeMusicView { enabled, jamendo_client_id_set: jamendo, funkwhale_pod, europeana_builtin_key: europeana_project_key().is_some(), libraries: freemusic::PROVIDERS.iter().map(|p| {
        let needs_cred = submotif_host::providers::allowed_with_credential(p, "catalogue_search", true, true) && !submotif_host::providers::allowed(p, "catalogue_search", true);
        let has = !needs_cred || matches!(credential(app, d, p), Ok(Cred::Value(_)) | Ok(Cred::Openverse(_)));
        FreeLibrary { id: p, name: freemusic::provider_name(p), ready: enabled && has,
            needs: if !enabled { Some("turn on free music libraries") } else if !has { Some(match *p { "jamendo" => "your Jamendo client ID", "freesound" => "your Freesound API key", "europeana" => "your Europeana API key", "funkwhale" => "a Funkwhale pod", "dogmazic" => "your Dogmazic API key", _ => "your Openverse client" }) } else { None },
            downloads: submotif_host::providers::allowed_with_credential(p, "download", true, true) }
    }).collect() }
}

#[tauri::command]
fn free_music_status(app: State<'_, App>) -> FreeMusicView { let d = app.db.lock().unwrap(); free_view(&app, &d) }

/// `jamendo_client_id`: None keeps the stored ID, "" removes it. The client ID is a public application
/// identifier (no client secret is requested or stored).
#[tauri::command(rename_all = "snake_case")]
fn set_free_music(app: State<'_, App>, enabled: bool, jamendo_client_id: Option<String>) -> R<FreeMusicView> {
    let d = app.db.lock().unwrap();
    if let Some(c) = jamendo_client_id.map(|c| c.trim().to_string()) {
        if c.is_empty() { d.set_setting(JAMENDO_KEY, &serde_json::Value::Null)?; }
        else if freemusic::valid_client_id(&c) { d.set_setting(JAMENDO_KEY, &serde_json::json!(c))?; }
        else { return Err(HostError::invalid("a Jamendo client ID is letters and digits only")); }
    }
    d.set_setting(FREE_KEY, &serde_json::json!(enabled))?;
    Ok(free_view(&app, &d))
}

/// The Funkwhale pod to use (a public host name such as open.audio); "" removes it.
#[tauri::command(rename_all = "snake_case")]
fn set_funkwhale_pod(app: State<'_, App>, pod: String) -> R<FreeMusicView> {
    let p = pod.trim().trim_start_matches("https://").trim_end_matches('/').to_ascii_lowercase();
    let d = app.db.lock().unwrap();
    if p.is_empty() { d.set_setting(FUNKWHALE_KEY, &serde_json::Value::Null)?; }
    else if freemusic::valid_pod(&p) { d.set_setting(FUNKWHALE_KEY, &serde_json::json!(p))?; }
    else { return Err(HostError::invalid("enter the pod's address, e.g. open.audio")); }
    Ok(free_view(&app, &d))
}

#[tauri::command(rename_all = "snake_case")]
async fn free_search(app: State<'_, App>, provider: String, query: String) -> R<freemusic::SearchResults> {
    let cred = { let d = app.db.lock().unwrap(); free_grant(&app, &d, &provider, "catalogue_search")? };
    let cache = app.openverse_token.clone();
    blocking(move || { let c = resolve(cred, &cache)?; freemusic::search(&provider, &query, c.as_deref()) }).await
}

/// One-click genre search (by tag where the library has tags).
#[tauri::command(rename_all = "snake_case")]
async fn free_search_genre(app: State<'_, App>, provider: String, genre: String) -> R<freemusic::SearchResults> {
    let cred = { let d = app.db.lock().unwrap(); free_grant(&app, &d, &provider, "catalogue_search")? };
    let cache = app.openverse_token.clone();
    blocking(move || { let c = resolve(cred, &cache)?; freemusic::search_genre(&provider, &genre, c.as_deref()) }).await
}

#[tauri::command(rename_all = "snake_case")]
async fn free_release_tracks(app: State<'_, App>, provider: String, id: String) -> R<Vec<FreeTrack>> {
    // releases come from the Internet Archive (also when found through the Netlabels library)
    { let d = app.db.lock().unwrap(); free_grant(&app, &d, &provider, "catalogue_search")?; }
    blocking(move || freemusic::release_tracks(&provider, &id)).await
}

/// Downloads one openly licensed track into the app's data folder, imports it and queues its analysis.
#[tauri::command(rename_all = "snake_case")]
async fn free_add(app: State<'_, App>, track: FreeTrack) -> R<freemusic::Added> {
    let t = freemusic::validate(&track)?;
    let mut auth: Option<String> = None;
    {
        let d = app.db.lock().unwrap();
        if let Cred::Value(v) = free_grant(&app, &d, &t.provider, "download")? {
            // Funkwhale: only from the pod the user chose
            if t.provider == "funkwhale" && t.external_id.split('/').next() != Some(v.as_str()) { return Err(HostError::invalid("this track is from a different Funkwhale pod than the one in Settings")); }
            // Dogmazic files need the user's key (sent only to Dogmazic's own server)
            if t.provider == "dogmazic" { auth = Some(format!("Bearer {v}")); }
        }
    }
    let dir = app.data_dir.join("free_music").join(&t.provider);
    let db = app.db.clone();
    let added = blocking(move || {
        let file = freemusic::download_auth(&t, &dir, auth.as_deref())?;
        let d = db.lock().unwrap();
        freemusic::import_downloaded(&d, &t, &file)
    }).await?;
    app.queue.enqueue(&added.asset_id);
    Ok(added)
}

// ------------------------------------------------------------------ secrets in the system keychain (ADR-110)

#[derive(Serialize)]
struct SecretItem { name: &'static str, label: &'static str, set: bool }
#[derive(Serialize)]
struct SecretsView { available: bool, error: Option<String>, items: Vec<SecretItem> }

fn secrets_view(app: &App) -> SecretsView {
    match keychain(app) {
        Ok(k) => {
            let mut error = None;
            let items = submotif_host::secrets::NAMES.iter().map(|(n, l)| SecretItem { name: n, label: l,
                set: k.is_set(n).unwrap_or_else(|e| { error = Some(e.message); false }) }).collect();
            SecretsView { available: true, error, items }
        }
        Err(e) => SecretsView { available: false, error: Some(e.message), items: submotif_host::secrets::NAMES.iter().map(|(n, l)| SecretItem { name: n, label: l, set: false }).collect() },
    }
}

/// Which secrets are stored — never their values.
#[tauri::command]
async fn secrets_status(app: State<'_, App>) -> R<SecretsView> { Ok(secrets_view(&app)) }

/// Stores or replaces a secret in the system keychain. The value is not returned, logged or kept elsewhere.
#[tauri::command(rename_all = "snake_case")]
async fn set_secret(app: State<'_, App>, name: String, value: String) -> R<SecretsView> {
    keychain(&app)?.set(&name, &value)?;
    if name.starts_with("openverse_") { *app.openverse_token.lock().unwrap() = None; }
    Ok(secrets_view(&app))
}

#[tauri::command(rename_all = "snake_case")]
async fn delete_secret(app: State<'_, App>, name: String) -> R<SecretsView> {
    keychain(&app)?.delete(&name)?;
    if name.starts_with("openverse_") { *app.openverse_token.lock().unwrap() = None; }
    Ok(secrets_view(&app))
}

/// Registers an Openverse client and stores its ID and secret in the keychain. The e-mail goes to Openverse
/// only (it sends a verification link); SUBMOTIF does not keep it.
#[tauri::command(rename_all = "snake_case")]
async fn openverse_register(app: State<'_, App>, name: String, description: String, email: String) -> R<SecretsView> {
    let k = keychain(&app)?; // fail before registering if the secret could not be kept
    let c = blocking(move || freemusic::openverse_register(&name, &description, &email)).await?;
    k.set("openverse_client_id", &c.client_id)?;
    k.set("openverse_client_secret", &c.client_secret)?;
    *app.openverse_token.lock().unwrap() = None;
    Ok(secrets_view(&app))
}

#[tauri::command(rename_all = "snake_case")]
fn free_source(app: State<'_, App>, id: String) -> R<Option<FreeTrack>> { freemusic::source(&app.db.lock().unwrap(), &id) }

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
struct ProfileView { profile: Profile, observations: i64, learned_transition: Option<learning::Model>, learned_set: Option<learning::Model> }

fn profile_view(d: &Db) -> R<ProfileView> {
    Ok(ProfileView { profile: profile::load(d), observations: profile::observation_count(d)?,
                     learned_transition: learning::load_model(d, learning::Kind::Transition), learned_set: learning::load_model(d, learning::Kind::Set) })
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
fn undo(app: State<'_, App>, project_id: String, base_rev: String) -> R<String> { project::undo(&app.db.lock().unwrap(), &project_id, &base_rev) }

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
        "cue_sheet" => {
            let ids: Vec<&str> = snap.placements.iter().map(|p| p.asset_id.as_str()).chain(snap.layers.iter().map(|l| l.asset_id.as_str())).collect();
            (project::cue_sheet(&snap) + &freemusic::credits(&d, &ids)?, &["txt"])
        }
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
                keychain: Mutex::new(None), openverse_token: Arc::new(Mutex::new(None)),
            });
            rescan_midi(&tapp.state::<App>());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info, import_folder, list_tracks, track_detail, reanalyze, correct_grid, set_hotcue, delete_cue, add_memory_cue, unload_deck, set_cue_active, list_crates, create_crate,
            set_crate_members, discover, similar, propose_transitions, render_transition, audition, audition_stop, list_projects, create_project,
            get_project, generate_set, regenerate_after_locks, accept_candidate, lock_placements, unlock_all, undo, render_set, cancel_render,
            export_text, backup, telemetry, set_control, transport, load_deck, list_devices, select_device, panic_stop,
            import_project, restore_backup, providers, set_online, identify_track, external_metadata, decide_match, store_links, free_music_status, set_free_music, free_search, free_release_tracks, free_add, free_source, free_search_genre, set_funkwhale_pod, secrets_status, set_secret, delete_secret, openverse_register, discover_mode, lessons, set_insight, import_stems, get_profile, save_profile, compare_transitions, taste_export, taste_reset, midi_status, midi_rescan, midi_learn, midi_cancel_learn, midi_delete_binding
        ])
        .run(tauri::generate_context!())
        .expect("error while running SUBMOTIF");
}
