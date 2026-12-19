//! Credits travel with a set that uses a track added from a free library (ADR-119): cue sheet, M3U, portable project
//! and the file next to a render. The download itself is replaced by a local fixture file (no network); the provenance
//! is recorded exactly as a real download records it. Requires engine/build/sm_fixture.
mod common;
use common::fixture_tool;
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, features::TrackModel, freemusic, library, planner, project};

#[test]
fn credits_travel_with_the_set() {
    let dir = std::env::temp_dir().join(format!("submotif-credits-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let make = |d: &std::path::Path, name: &str, a: &[&str]| {
        let out = d.join(format!("{name}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(d.join(format!("{name}.wav.truth.json"))).ok();
        out
    };
    for (n, a) in [("Fx - Alpha", ["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "1"]), ("Fx - Beta", ["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2"])] { make(&music, n, &a); }
    let downloads = dir.join("downloads");
    std::fs::create_dir_all(&downloads).unwrap();
    let file = make(&downloads, "groove", &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "21"]);
    let db = Db::open(&dir.join("data")).unwrap();
    library::import_path(&db, &music).unwrap();
    let track: freemusic::FreeTrack = serde_json::from_value(serde_json::json!({
        "provider": "internet_archive", "external_id": "open-1/groove.wav", "title": "Groove", "artist": "Maker", "duration_s": null,
        "licence": freemusic::classify_licence("https://creativecommons.org/licenses/by-sa/4.0/").unwrap(),
        "page_url": "https://archive.org/details/open-1", "download_url": "https://archive.org/download/open-1/groove.wav", "format": "wav", "bytes": null })).unwrap();
    let added = freemusic::import_downloaded(&db, &track, &file).unwrap();
    let db = Mutex::new(db);
    let all: Vec<String> = db.lock().unwrap().conn.prepare("SELECT id FROM assets").unwrap().query_map([], |r| r.get(0)).unwrap().flatten().collect();
    for id in &all { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    assert_eq!(models.len(), 3);
    let brief: planner::Brief = serde_json::from_value(serde_json::json!({ "duration_s": 200.0, "tolerance_s": 60.0, "start": added.asset_id, "alternatives": 1, "seed": 3 })).unwrap();
    let c = planner::plan(&models, &brief).unwrap().candidates.remove(0);
    let d = db.lock().unwrap();
    let (pid, base) = project::create(&d, "Open", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let snap = project::snapshot_from_candidate(&empty, &c, &models, &brief);
    project::commit(&d, &pid, Some(&base), &snap, "planner", "open").unwrap();
    let cue = project::cue_sheet_with_credits(&d, &snap).unwrap();
    for want in ["Credits (openly licensed material", "“Groove” by Maker", "https://creativecommons.org/licenses/by-sa/4.0/", "Changes were made", "share-alike"] {
        assert!(cue.contains(want), "cue sheet lacks {want:?}:\n{cue}");
    }
    assert!(project::cue_sheet(&snap).find("Credits").is_none(), "the plain cue sheet is unchanged");
    assert!(project::m3u(&d, &snap).unwrap().lines().any(|l| l.starts_with("# ") && l.contains("“Groove” by Maker")));
    let portable = project::export_portable(&d, &pid).unwrap();
    assert_eq!(serde_json::from_str::<serde_json::Value>(&portable).unwrap()["credits"][0]["creator"], "Maker");
    drop(d);
    let out = dir.join("open.wav");
    let rr = project::render_wav(&db, &snap, &models, &out, &|_| {}, &|| false).unwrap();
    assert_eq!(rr.status, "full_render_verified", "{:?}", rr.issues);
    assert!(std::fs::read_to_string(project::credits_path(&out)).unwrap().contains("“Groove” by Maker"));
    // a set without openly licensed tracks gets an unchanged cue sheet
    let plain: planner::Brief = serde_json::from_value(serde_json::json!({ "duration_s": 200.0, "tolerance_s": 60.0,
        "pool": models.iter().filter(|m| m.id != added.asset_id).map(|m| m.id.clone()).collect::<Vec<_>>(), "alternatives": 1, "seed": 3 })).unwrap();
    let pc = planner::plan(&models, &plain).unwrap().candidates.remove(0);
    let d = db.lock().unwrap();
    let psnap = project::snapshot_from_candidate(&empty, &pc, &models, &plain);
    assert_eq!(project::cue_sheet_with_credits(&d, &psnap).unwrap(), project::cue_sheet(&psnap));
    std::fs::remove_dir_all(&dir).ok();
}
