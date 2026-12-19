//! Derived stems (ADR-060). With `--features research-stems`: manifest validation refuses mismatched,
//! unacknowledged or escaping manifests without touching the library; a valid manifest imports stems
//! linked to their source; stems never enter the main sequence and can be layered (never over their own
//! source). Without the feature (release builds): research-derived assets are invisible.
//! The stem audio here is a generated percussion fixture standing in for separation output: this tests
//! the import/planning contract, not separation (see a7_separation.txt for the separator itself).
mod common;
use common::fixture_tool;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, features::TrackModel, library};

struct Cleanup(PathBuf);
impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }

fn fixture(out: &Path, args: &[&str]) {
    assert!(std::process::Command::new(fixture_tool()).arg(out).args(args).stdout(std::process::Stdio::null()).status().unwrap().success());
    std::fs::remove_file(format!("{}.truth.json", out.display())).ok();
}

#[cfg(feature = "research-stems")]
fn sha(p: &Path) -> String { submotif_host::util::sha256_file(p).unwrap().0 }

#[cfg(feature = "research-stems")]
#[test]
fn stems_import_validated_and_layer_only() {
    use submotif_host::{planner, stems};
    let dir = std::env::temp_dir().join(format!("submotif-stems-{}", submotif_host::util::new_id()));
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    for (n, seed) in [("Fx - Alpha", "1"), ("Fx - Beta", "2"), ("Fx - Gamma", "3"), ("Fx - Source", "5")] {
        fixture(&music.join(format!("{n}.wav")), &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", seed]);
    }
    let sep = dir.join("separation");
    std::fs::create_dir_all(&sep).unwrap();
    fixture(&sep.join("drums.wav"), &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "11", "--style", "perc"]);
    let manifest = |src_sha: &str, research: bool, file: &str| serde_json::json!({
        "research_only": research, "authorised_audio_acknowledged": true,
        "source": {"path": "Fx - Source.wav", "sha256": src_sha},
        "model": {"name": "spleeter-4stems-onnx", "revision": "486643021f18a4d057d282fff1d11b89a30e9887"},
        "reconstruction_db": -299.7, "stems": {"drums": {"file": file}} });
    let write = |name: &str, v: serde_json::Value| { let p = sep.join(name); std::fs::write(&p, v.to_string()).unwrap(); p };
    let src_sha = sha(&music.join("Fx - Source.wav"));

    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let src_id = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap().into_iter().find(|m| m.title.contains("Source")).unwrap().id;
    let count = || library::list_tracks(&db.lock().unwrap(), "").unwrap().len();
    let n0 = count();

    // refusals leave the library unchanged
    for (why, p) in [
        ("different audio", write("m-sha.json", manifest(&"0".repeat(64), true, "drums.wav"))),
        ("not research-only", write("m-flag.json", manifest(&src_sha, false, "drums.wav"))),
        ("escapes folder", write("m-path.json", manifest(&src_sha, true, "../music/Fx - Alpha.wav"))),
    ] {
        let e = stems::import_manifest(&db.lock().unwrap(), &src_id, &p);
        assert!(e.is_err(), "{why} must be refused");
        eprintln!("refused ({why}): {}", e.unwrap_err().message);
        assert_eq!(count(), n0, "{why}: library unchanged");
    }

    // valid manifest
    let ok = write("manifest.json", manifest(&src_sha, true, "drums.wav"));
    let imp = stems::import_manifest(&db.lock().unwrap(), &src_id, &ok).unwrap();
    assert_eq!(imp.stems.len(), 1);
    let stem_id = imp.stems[0].1.clone();
    let row = library::list_tracks(&db.lock().unwrap(), "").unwrap().into_iter().find(|t| t.id == stem_id).unwrap();
    assert_eq!(row.stem_of.as_deref(), Some(src_id.as_str()));
    assert_eq!(row.stem_kind.as_deref(), Some("stem:drums"));
    assert!(row.title.ends_with("drums (stem)"), "{}", row.title);
    assert!(stems::import_manifest(&db.lock().unwrap(), &src_id, &ok).is_ok(), "re-import is idempotent");
    assert_eq!(count(), n0 + 1);
    analysis::analyze_asset(&db, &stem_id, None).unwrap();

    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    assert_eq!(models.iter().find(|m| m.id == stem_id).unwrap().stem_of.as_deref(), Some(src_id.as_str()));
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().id.clone();
    let plan = |pool: Vec<String>| {
        let brief: planner::Brief = serde_json::from_value(serde_json::json!({
            "duration_s": 480.0, "tolerance_s": 90.0, "pool": pool, "start": by("Alpha"), "end": null, "master_bpm": null, "recipes": null,
            "alternatives": 1, "seed": 3, "max_decks": 3 })).unwrap();
        planner::plan(&models, &brief).unwrap().candidates.into_iter().next().unwrap()
    };
    // pool None-equivalent including the stem: it is never a main-sequence track
    let all: Vec<String> = models.iter().map(|m| m.id.clone()).collect();
    let c = plan(all);
    assert!(c.steps.iter().all(|s| s.asset_id != stem_id), "stems never in the main sequence");
    assert!(c.layers.iter().filter(|l| l.asset_id == stem_id).all(|l| l.over_asset_id != src_id), "a stem never doubles its source");
    // source not in the set: the stem is available as a layer
    let c = plan(vec![by("Alpha"), by("Beta"), by("Gamma")]);
    eprintln!("layers: {:?}", c.layers.iter().map(|l| (&l.title, l.complement, l.risk)).collect::<Vec<_>>());
    assert!(c.layers.iter().any(|l| l.asset_id == stem_id), "the drum stem layers over another track");
    // research stems never leave the research build inside a portable project
    let d = db.lock().unwrap();
    let (pid, base) = submotif_host::project::create(&d, "Stem set", 48000).unwrap();
    let (_, empty) = submotif_host::project::head(&d, &pid).unwrap();
    let brief: planner::Brief = serde_json::from_value(serde_json::json!({"duration_s": 480.0, "tolerance_s": 90.0, "alternatives": 1, "max_decks": 3})).unwrap();
    let snap = submotif_host::project::snapshot_from_candidate(&empty, &c, &models, &brief);
    submotif_host::project::commit(&d, &pid, Some(&base), &snap, "planner", "with stem layer").unwrap();
    let e = submotif_host::project::export_portable(&d, &pid).unwrap_err();
    assert!(e.message.contains("research-only stem"), "{}", e.message);
}

#[cfg(not(feature = "research-stems"))]
#[test]
fn release_build_hides_research_stems() {
    let dir = std::env::temp_dir().join(format!("submotif-stems-rel-{}", submotif_host::util::new_id()));
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    fixture(&music.join("Fx - Source.wav"), &["--bpm", "127", "--layout", "intro:8,groove:16,outro:8"]);
    fixture(&music.join("Fx - Stem.wav"), &["--bpm", "127", "--layout", "intro:8,groove:16,outro:8", "--style", "perc"]);
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let d = db.lock().unwrap();
    let id_of = |t: &str| library::list_tracks(&d, t).unwrap()[0].id.clone();
    let (src, stem) = (id_of("Source"), id_of("Stem"));
    // a library written by a research build
    d.conn.execute("INSERT INTO derived_assets(asset_id, source_asset_id, kind, generator, generator_revision, research_only, manifest_json, created_at) VALUES (?1,?2,'stem:drums','test','r',1,'{}','now')",
                   [&stem, &src]).unwrap();
    assert!(!submotif_host::RESEARCH_STEMS);
    assert!(library::list_tracks(&d, "").unwrap().iter().all(|t| t.id != stem), "hidden from the library");
    assert!(TrackModel::load_all_ready(&d).unwrap().iter().all(|m| m.id != stem), "hidden from planning");
    assert_eq!(library::list_tracks(&d, "").unwrap().len(), 1);
}

/// Real separation output (opt-in): SUBMOTIF_STEM_DIR holds `source.wav` and `stems/manifest.json` written by
/// the research separation tool. Checks the real stems import, decode and analyse.
#[cfg(feature = "research-stems")]
#[test]
#[ignore]
fn real_separation_output_imports_and_analyses() {
    let Ok(sd) = std::env::var("SUBMOTIF_STEM_DIR") else { eprintln!("SUBMOTIF_STEM_DIR not set"); return };
    let sd = PathBuf::from(sd);
    let dir = std::env::temp_dir().join(format!("submotif-stems-real-{}", submotif_host::util::new_id()));
    let _c = Cleanup(dir.clone());
    let db = Db::open(&dir.join("data")).unwrap();
    let src = library::import_path(&db, &sd.join("source.wav")).unwrap().added[0].clone();
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &src, None).unwrap();
    let imp = submotif_host::stems::import_manifest(&db.lock().unwrap(), &src, &sd.join("stems/manifest.json")).unwrap();
    for (kind, id) in &imp.stems {
        let r = analysis::analyze_asset(&db, id, None);
        let t = library::track_summary(&db.lock().unwrap(), id).unwrap();
        eprintln!("{kind}: analysis {:?} status {} bpm {:?} grid {:?} {:?}", r.as_ref().err().map(|e| &e.message), t.status, t.bpm, t.grid_status, t.grid_confidence);
    }
    let d = db.lock().unwrap();
    let drums = imp.stems.iter().find(|s| s.0 == "drums").unwrap();
    let t = library::track_summary(&d, &drums.1).unwrap();
    assert_eq!(t.status, "ready");
    assert!((t.bpm.unwrap() - 128.0).abs() < 0.5, "drum stem keeps the source tempo");
}
