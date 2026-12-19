//! Anticipation view of a set (ADR-068 E3): estimated map from the schedule, rendered map from the analysed
//! render, agreement between the two (reported, not thresholded), caching and determinism.
//! Requires engine/build/sm_fixture and the analyser.
mod common;
use common::fixture_tool;
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, project, setmap};

#[test]
fn set_map_estimated_and_rendered() {
    let dir = std::env::temp_dir().join(format!("submotif-amap-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let specs: &[(&str, &[&str])] = &[
        ("Map - Alpha", &["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "1"]),
        ("Map - Beta", &["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2", "--hats", "sixteenths"]),
        ("Map - Gamma", &["--bpm", "128", "--root", "2", "--minor", "1", "--seed", "3"]),
    ];
    for (n, a) in specs {
        let out = music.join(format!("{n}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(*a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(music.join(format!("{n}.wav.truth.json"))).ok();
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().id.clone();
    let brief: planner::Brief = serde_json::from_value(serde_json::json!({
        "duration_s": 420.0, "tolerance_s": 90.0, "pool": null, "start": by("Alpha"), "end": by("Gamma"),
        "master_bpm": null, "recipes": null, "alternatives": 1, "seed": 7 })).unwrap();
    let t_plan = std::time::Instant::now();
    let c = planner::plan(&models, &brief).unwrap().candidates.into_iter().next().expect("a plan");
    eprintln!("unshaped plan in {:?}", t_plan.elapsed());
    assert!(c.issues.is_empty(), "{:?}", c.issues);
    let snap = {
        let d = db.lock().unwrap();
        let (pid, _) = project::create(&d, "Map set", 48000).unwrap();
        let (_, base) = project::head(&d, &pid).unwrap();
        project::snapshot_from_candidate(&base, &c, &models, &brief)
    };

    // estimated map: one entry per output bar, deterministic
    let est = setmap::estimated(&snap, &models, None).expect("estimated map");
    let dur = snap.duration_frames as f64 / 48000.0;
    eprintln!("estimated: {} bars of {:.3} s over {:.1} s; handovers at {:?}", est.bars.len(), est.bar_s, dur, snap.placements.iter().skip(1).map(|p| p.start_s).collect::<Vec<_>>());
    assert!((est.bars.len() as f64 - dur / est.bar_s).abs() <= 3.0, "bars cover the set");
    assert_eq!(est.bars, setmap::estimated(&snap, &models, None).unwrap().bars, "deterministic");
    assert!(est.bars.iter().any(|b| b.tracks.len() >= 2), "overlaps list both tracks");
    // a handover to a different hi-hat pattern is heard as a change: the peak surprise around a handover exceeds
    // the typical settled bar
    let settled: Vec<f64> = {
        let mut v: Vec<f64> = est.bars.iter().filter(|b| !b.warming_up && b.tracks.len() == 1).map(|b| b.surprise).collect();
        v.sort_by(|a, b| a.partial_cmp(b).unwrap()); v
    };
    let median = settled[settled.len() / 2];
    let peak_near_handover = snap.placements.iter().skip(1).map(|p| est.bars.iter().filter(|b| (b.time_s - p.start_s).abs() < 40.0).map(|b| b.surprise).fold(0.0, f64::max)).fold(0.0, f64::max);
    eprintln!("settled median surprise {median:.3}, peak near a handover {peak_near_handover:.3}");
    assert!(peak_near_handover > median + 0.2);

    // rendered map: render, analyse on the output grid, compare with the estimate
    let cache = dir.join("cache");
    let t0 = std::time::Instant::now();
    let r = setmap::render_and_hear(&db, &snap, &models, &cache, None, &|| false).unwrap();
    eprintln!("rendered: {} bars in {:?}; agreement with the estimate r = {:?} over {} bars", r.bars.len(), t0.elapsed(), r.agreement, r.compared_bars);
    assert_eq!(r.source, "rendered");
    assert!(r.bars.len() as f64 >= 0.8 * est.bars.len() as f64, "rendered bars {} vs estimated {}", r.bars.len(), est.bars.len());
    assert!(r.agreement.is_some() && r.compared_bars >= 8);
    let (wav, json) = setmap::cache_paths(&cache, &r.key);
    assert!(wav.exists() && json.exists());
    let t1 = std::time::Instant::now();
    let again = setmap::render_and_hear(&db, &snap, &models, &cache, None, &|| false).unwrap();
    assert_eq!(again.bars, r.bars, "cached map");
    assert!(t1.elapsed().as_secs_f64() < 2.0, "served from cache");

    // E5: custom stream weights give their own map (cached separately, same rendered audio); disagreement is stored
    let w = Some([1.0, 1.0, 1.0, 0.0]);
    let rw = setmap::render_and_hear(&db, &snap, &models, &cache, w, &|| false).unwrap();
    assert_eq!(rw.stream_weights[3], 0.0);
    assert_ne!(setmap::cache_paths_w(&cache, &r.key, w).1, json, "separate cache file");
    assert!(rw.bars.iter().all(|b| b.cause != "harmony"), "key changes no longer count");
    let n1 = setmap::record_disagreement(&db.lock().unwrap(), "p", &r, r.bars[20].bar, "more").unwrap();
    let n2 = setmap::record_disagreement(&db.lock().unwrap(), "p", &r, r.bars[30].bar, "less").unwrap();
    assert_eq!((n1, n2), (1, 2));
    assert!(setmap::record_disagreement(&db.lock().unwrap(), "p", &r, r.bars[30].bar, "maybe").is_err());

    // E4: a drawn shape steers the plan within the time budget; influence 0 changes nothing
    let shaped = |infl: f64, name: &str| { let mut b = brief.clone(); b.expectation_target = Some(submotif_host::shape::ExpectationTarget { points: submotif_host::shape::preset(name).unwrap(), pinned: vec![], influence: infl }); b };
    let t2 = std::time::Instant::now();
    let rs = planner::plan(&models, &shaped(1.0, "exploratory")).unwrap();
    eprintln!("shaped plan: {} in {:?} ({} states; unshaped plan for comparison above)", rs.status, t2.elapsed(), rs.expanded_states);
    assert_eq!(rs.status, "estimated");
    let r0 = planner::plan(&models, &shaped(0.0, "exploratory")).unwrap();
    assert_eq!(serde_json::to_string(&r0.candidates[0].steps).unwrap(), serde_json::to_string(&c.steps).unwrap(), "influence 0 = no shape");

    // v2 "surprise it well": rankings for little vs a lot of wanted surprise on the analysed fixtures (reported)
    for want in [0.1, 0.8] {
        let d = submotif_host::retrieval::discover_surprise(&models, &by("Alpha"), want, None, 0.06, &[], 5);
        eprintln!("surprise it well, want {want}: {:?}", d.iter().map(|x| (&x.title, &x.reasons[1])).collect::<Vec<_>>());
        assert!(!d.is_empty() && d.windows(2).all(|w| w[0].score >= w[1].score));
    }

    // v2 reveal timing: the same transition rendered with the reveal on the phrase and after the build
    let (ma, mb) = (models.iter().find(|m| m.title.contains("Alpha")).unwrap(), models.iter().find(|m| m.title.contains("Beta")).unwrap());
    let p0 = submotif_host::transitions::propose(ma, mb, &Default::default()).into_iter()
        .find(|p| p.junction.recipe == submotif_host::transitions::Recipe::BassSwap).expect("a bass swap");
    let mut p1 = p0.clone(); p1.junction.reveal = submotif_host::transitions::Reveal::AfterBuild;
    let pc = dir.join("previews");
    let (v0, v1) = (submotif_host::transitions::render_preview(&db, &pc, ma, mb, &p0, 48000).unwrap(), submotif_host::transitions::render_preview(&db, &pc, ma, mb, &p1, 48000).unwrap());
    eprintln!("reveal phrase gates {:?} peak {:.2}; after build gates {:?} peak {:.2}", v0.metrics.gates, v0.metrics.peak_dbfs, v1.metrics.gates, v1.metrics.peak_dbfs);
    assert_ne!(v0.cache_key, v1.cache_key);
    assert_ne!(std::fs::read(&v0.path).unwrap(), std::fs::read(&v1.path).unwrap(), "the rendered audio differs");
    assert!(v1.metrics.nonfinite_samples == 0 && v1.metrics.peak_dbfs < 0.0);
    std::fs::remove_dir_all(&dir).ok();
}
