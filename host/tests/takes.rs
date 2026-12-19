//! Generated takes after import (ADR-100), on real analyser output: usable span inside a kick-less percussion
//! "take", the take placed by the DJ as a layer over one track of an accepted set (compare → keep → undo).
//! The "take" is a synthetic sm_fixture percussion tool standing in for a Lyria result. Requires engine/build.
mod common;
use common::fixture_tool;
use std::path::Path;
use std::sync::Mutex;
use submotif_host::music::{self, SpanResult};
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, project, take_layer};

fn make(dir: &Path, name: &str, args: &[&str]) {
    let out = dir.join(format!("{name}.wav"));
    let st = std::process::Command::new(fixture_tool()).arg(&out).args(args).stdout(std::process::Stdio::null()).status().unwrap();
    assert!(st.success());
    std::fs::remove_file(dir.join(format!("{name}.wav.truth.json"))).ok();
}

#[test]
fn take_span_and_layer_keep_undo() {
    let dir = std::env::temp_dir().join(format!("submotif-takes-{}", submotif_host::util::new_id()));
    let music_dir = dir.join("music");
    std::fs::create_dir_all(&music_dir).unwrap();
    for (n, a) in [("Fixture - Alpha", ["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "1"]),
                   ("Fixture - Beta", ["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2"]),
                   ("Fixture - Gamma", ["--bpm", "128", "--root", "2", "--minor", "1", "--seed", "3"])] { make(&music_dir, n, &a); }
    // the "take": kick-less percussion with a silent first bar, like a sparse generated tool
    make(&music_dir, "SUBMOTIF Lyria - 128 BPM dry metallic percussion", &["--bpm", "128", "--style", "perc", "--seed", "9", "--layout", "intro:4,groove:40,outro:4"]);
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music_dir).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let take = models.iter().find(|m| m.title.contains("dry metallic")).unwrap().clone();
    eprintln!("take: {:?} BPM, grid {} conf {:.2}, {} bars", take.bpm, take.grid_status, take.grid_confidence, take.bar_count());

    // usable span on real analyser output
    let span = match music::usable_span(&take) {
        SpanResult::Found { span } => span,
        SpanResult::Abstain { reason } => panic!("abstained: {reason}"),
    };
    eprintln!("span: bars {}..{} ({} bars, run {}), {:.2}-{:.2} s, {:.2} BPM, max dev {:.3}%", span.start_bar, span.start_bar + span.bars as i64, span.bars, span.run_bars,
              span.start_s, span.end_s, span.bpm, span.max_bar_deviation_pct);
    assert_eq!(span.bars, 32);
    assert!((span.bpm - 128.0).abs() < 0.5, "{}", span.bpm);
    // marking the span stores one saved loop on the take (idempotent)
    let c1 = analysis::add_memory_cue(&db.lock().unwrap(), &take.id, span.start_frame, Some(span.end_frame)).unwrap();
    let c2 = analysis::add_memory_cue(&db.lock().unwrap(), &take.id, span.start_frame, Some(span.end_frame)).unwrap();
    assert_eq!(c1.id, c2.id);

    // a two-track-at-a-time set from the three fixture tracks (the take is excluded)
    let pool: Vec<String> = models.iter().filter(|m| m.id != take.id).map(|m| m.id.clone()).collect();
    let brief = planner::Brief {
        duration_s: 420.0, tolerance_s: 90.0, pool: Some(pool), start: None, end: None, exclude: vec![take.id.clone()],
        master_bpm: None, max_rate_change: 0.06, recipes: None, energy_corridor: vec![], seed: 3,
        beam_width: 16, alternatives: 1, min_play_bars: 32, time_budget_ms: 6000, project_rate: 48000, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 0, chapters: vec![],
        target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(submotif_host::models::LEAD_OVERLAP_MAX_S), layer_loops: true, expectation_target: None, stream_weights: None,
    };
    let r = planner::plan(&models, &brief).unwrap();
    let c = r.candidates.first().expect("a set");
    let d = db.lock().unwrap();
    let (pid, rev0) = project::create(&d, "Take set", 48000).unwrap();
    let (_, base) = project::head(&d, &pid).unwrap();
    let rev1 = project::commit(&d, &pid, Some(&rev0), &project::snapshot_from_candidate(&base, c, &models, &brief), "user", "accept").unwrap();
    let (_, snap) = project::head(&d, &pid).unwrap();
    drop(d);

    // the first placement that leaves room for the take
    let mut chosen = None;
    for p in &snap.placements {
        match take_layer::plan(&snap, &models, &p.id, &take.id) {
            Ok(tp) => { chosen = Some((p.id.clone(), tp)); break; }
            Err(e) => eprintln!("over '{}': {}", p.title, e.message),
        }
    }
    let (placement, tp) = chosen.expect("some track has room for the take");
    // every eligible position renders (windows deep into the set replay earlier automation)
    for p in &snap.placements {
        if take_layer::plan(&snap, &models, &p.id, &take.id).is_err() { continue; }
        let c = take_layer::compare(&db, &dir.join("renders"), &snap, &models, &p.id, &take.id);
        eprintln!("compare over '{}': {}", p.title, c.as_ref().map(|_| "ok".to_string()).unwrap_or_else(|e| e.message.clone()));
        c.unwrap();
    }
    eprintln!("layer on deck {} over {placement}: {} bars at {:.4}×, warnings {:?}, reasons {:?}", tp.layer.deck + 1, tp.layer.bars, tp.rate, tp.warnings, tp.layer.reasons);
    assert!(tp.layer.deck >= 2 && tp.layer.kind == "take");

    // compare renders both versions; they differ inside the layer window only
    let cmp = take_layer::compare(&db, &dir.join("renders"), &snap, &models, &placement, &take.id).unwrap();
    let (a, b) = (&cmp.versions[0].metrics, &cmp.versions[1].metrics);
    eprintln!("without: peak {:.2} dBFS; with: peak {:.2} dBFS, clipped {}", a.peak_dbfs, b.peak_dbfs, b.clipped_samples);
    assert_eq!(b.nonfinite_samples, 0);
    let wa = std::fs::read(&cmp.versions[0].path).unwrap();
    let wb = std::fs::read(&cmp.versions[1].path).unwrap();
    assert_eq!(wa.len(), wb.len());
    assert_ne!(wa, wb, "the layer is audible");
    assert_eq!(project::head(&db.lock().unwrap(), &pid).unwrap().0, rev1, "compare commits nothing");

    // keep: one revision with the layer (other tracks locked: their protected material is untouched); stale base
    // refused; refusing it again (already in the set); undo removes it
    let d = db.lock().unwrap();
    let others: Vec<String> = snap.placements.iter().filter(|p| p.id != placement).map(|p| p.id.clone()).collect();
    let mut locked = snap.clone();
    project::add_lock(&mut locked, others).unwrap();
    let rev1 = project::commit(&d, &pid, Some(&rev1), &locked, "user", "lock").unwrap();
    let rev2 = take_layer::keep(&d, &models, &pid, &rev1, &placement, &take.id).unwrap();
    assert_eq!(take_layer::keep(&d, &models, &pid, &rev1, &placement, &take.id).unwrap_err().code, "conflict");
    let (_, s2) = project::head(&d, &pid).unwrap();
    assert!(s2.layers.iter().any(|l| l.asset_id == take.id && l.kind == "take"));
    assert!(take_layer::plan(&s2, &models, &placement, &take.id).is_err(), "not twice over the same track");
    // "bring it back near the end": the latest other track with room (locked tracks excluded here, so none or a reason)
    match take_layer::near_end(&s2, &models, &take.id) { Ok(p) => eprintln!("near the end: {p}"), Err(e) => eprintln!("near the end: {}", e.message) }
    let rev3 = project::undo(&d, &pid, &rev2).unwrap();
    let (_, s3) = project::head(&d, &pid).unwrap();
    assert!(s3.layers.iter().all(|l| l.asset_id != take.id), "undo removes the layer ({rev3})");
    drop(d);

    // local tone: darker on the unlocked track's solo part — compare measures less high end, Keep/replace/Undo
    let (rev_t, snap_t) = project::head(&db.lock().unwrap(), &pid).unwrap();
    let tc = submotif_host::tone::compare(&db, &dir.join("renders"), &snap_t, &models, &placement, submotif_host::tone::DARKER_DB).unwrap();
    eprintln!("tone darker over {placement}: {:.1}-{:.1} s, measured high change {:.2} dB", tc.plan.from_frame as f64 / 48000.0, tc.plan.to_frame as f64 / 48000.0, tc.measured_high_change_db);
    assert!(tc.measured_high_change_db < -1.5, "darker must measurably reduce the high end");
    let bright = submotif_host::tone::compare(&db, &dir.join("renders"), &snap_t, &models, &placement, submotif_host::tone::BRIGHTER_DB).unwrap();
    assert!(bright.measured_high_change_db > 0.5, "{}", bright.measured_high_change_db);
    let d = db.lock().unwrap();
    let locked_other = snap_t.locks.iter().flat_map(|l| l.placement_ids.clone()).next().unwrap();
    assert_eq!(submotif_host::tone::plan(&snap_t, &locked_other, -6.0).unwrap_err().code, "conflict", "locked tracks refused");
    let r1 = submotif_host::tone::keep(&d, &pid, &rev_t, &placement, -6.0).unwrap();
    let (_, s1) = project::head(&d, &pid).unwrap();
    let again = submotif_host::tone::plan(&s1, &placement, 3.0).unwrap();
    assert!(again.replaces_earlier, "a second tone change replaces the first instead of stacking");
    let r2 = project::undo(&d, &pid, &r1).unwrap();
    assert_eq!(r2, rev_t);
    drop(d);
    std::fs::remove_dir_all(&dir).ok();
}
