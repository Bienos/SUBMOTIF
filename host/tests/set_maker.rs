//! End-to-end: synthetic fixtures -> analysis -> transition proposals ->
//! rendered preview with gates -> Set Maker plan -> independent validation ->
//! project revision (CAS, locks, regenerate) -> full WAV render.
mod common;
use common::fixture_tool;
use std::path::Path;
use std::sync::Mutex;
use submotif_host::landing::Mode;
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, project, retrieval, transitions};


fn make(dir: &Path, name: &str, args: &[&str]) {
    let out = dir.join(format!("{name}.wav"));
    let st = std::process::Command::new(fixture_tool()).arg(&out).args(args).stdout(std::process::Stdio::null()).status().unwrap();
    assert!(st.success());
    std::fs::remove_file(dir.join(format!("{name}.wav.truth.json"))).ok();
}

#[test]
fn set_maker_end_to_end() {
    let dir = std::env::temp_dir().join(format!("submotif-set-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let specs: &[(&str, &[&str])] = &[
        ("Fixture - Alpha", &["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "1"]),
        ("Fixture - Beta", &["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2"]),
        ("Fixture - Gamma", &["--bpm", "128", "--root", "2", "--minor", "1", "--seed", "3"]),
        ("Fixture - Delta", &["--bpm", "128", "--root", "7", "--minor", "1", "--seed", "4", "--layout", "intro:16,groove:48,outro:16"]),
        ("Fixture - Epsilon", &["--bpm", "129", "--root", "0", "--minor", "0", "--seed", "5"]),
        ("Fixture - Far", &["--bpm", "150", "--root", "5", "--minor", "1", "--seed", "6"]),
    ];
    for (n, a) in specs { make(&music, n, a); }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    assert_eq!(rep.added.len(), 6);
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    assert_eq!(models.len(), 6);
    assert!(models.iter().all(|m| m.grid_qualified()), "all fixture grids qualify");
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().clone();

    // retrieval: tempo-reachable from 128 within 6% excludes the 150 BPM track
    let f = retrieval::Filter { target_bpm: Some(128.0), max_rate_change: Some(0.06), ..Default::default() };
    let hits = retrieval::filter(&models, &f);
    assert_eq!(hits.len(), 5);
    assert!(!hits.iter().any(|h| h.title.contains("Far")));
    let sim = retrieval::similar(&models, &by("Alpha").id, 3);
    assert_eq!(sim.len(), 3);
    assert!(sim.iter().all(|s| s.distance.is_finite()));

    // transition lab: proposals, independent feasibility, rendered preview with gates
    let (a, b) = (by("Alpha"), by("Beta"));
    let props = transitions::propose(&a, &b, &transitions::ProposeOptions::default());
    assert!(!props.is_empty());
    assert!(props.iter().all(|p| p.issues.is_empty()));
    for p in props.iter().take(8) {
        eprintln!("  {:?} {}+{} ov{} score {:.3} {}", p.junction.recipe, p.junction.exit_bar, p.junction.entry_bar, p.junction.overlap_bars, p.estimate.score,
            p.estimate.families.iter().map(|(k, v)| format!("{k}={v:.2}")).collect::<Vec<_>>().join(" "));
    }
    // analysis v2 models are present for every proposal
    assert!(props.iter().all(|p| p.estimate.masking.is_some() && p.estimate.groove.is_some() && p.estimate.anticipation.is_some()));
    // full-groove-on-full-groove overlap: keeping both low ends (blend) must read as more masking than a bass swap
    let core = |r| transitions::Junction { recipe: r, exit_bar: 24, entry_bar: 16, overlap_bars: 16 };
    let m = |r| submotif_host::models::overlap_masking(&a, &b, &core(r)).unwrap();
    for r in [transitions::Recipe::Blend, transitions::Recipe::BassSwap, transitions::Recipe::PercussionFirst, transitions::Recipe::FilterOut, transitions::Recipe::Breakdown] {
        let x = m(r); eprintln!("  core/core {:?}: masking {:.3} collision {:.3} risk {:.3}", r, x.mutual_masking, x.collision, x.risk);
    }
    assert!(m(transitions::Recipe::Blend).collision > m(transitions::Recipe::BassSwap).collision);
    let far = transitions::propose(&a, &by("Far"), &transitions::ProposeOptions::default());
    assert!(far.is_empty(), "19% tempo change must be rejected");
    let p = props.iter().find(|p| p.junction.recipe == transitions::Recipe::BassSwap).unwrap_or(&props[0]);
    let cache = dir.join("renders");
    let pv = transitions::render_preview(&db, &cache, &a, &b, p, 48000).unwrap();
    eprintln!("preview {:?} est {:.3} metrics peak {:.2} dBFS step {:.2} low_excess {:.2} dip {:.2} align {:?} gates {:?}",
        p.junction, p.estimate.score, pv.metrics.peak_dbfs, pv.metrics.max_bar_step_db, pv.metrics.low_excess_db, pv.metrics.dip_db, pv.metrics.alignment_p95_ms, pv.metrics.gates);
    assert!(Path::new(&pv.path).exists());
    assert_eq!(pv.metrics.nonfinite_samples, 0);
    assert!(pv.metrics.alignment_p95_ms.unwrap() < 2.0, "same-grid alignment");
    assert!(pv.metrics.peak_dbfs < 0.0);
    // identical inputs hit the cache with identical measurements
    let pv2 = transitions::render_preview(&db, &cache, &a, &b, p, 48000).unwrap();
    assert!(pv2.cached);
    assert_eq!(pv2.cache_key, pv.cache_key);
    assert_eq!(pv2.metrics.peak_dbfs, pv.metrics.peak_dbfs);

    // Return-lesson transfer: eligible real transitions are found, deterministic, one per outgoing track
    let tc = submotif_host::landing::transfer_candidates(&models, 3);
    assert!(!tc.is_empty(), "fixtures contain tempo-compatible tracks");
    assert!(tc.iter().all(|c| c.proposal.junction.recipe == transitions::Recipe::BassSwap && !c.advance_beats.is_empty() && !c.limits.is_empty()));
    assert_eq!(tc.iter().map(|c| &c.from_id).collect::<std::collections::HashSet<_>>().len(), tc.len());
    assert_eq!(tc.iter().map(|c| if c.from_id <= c.to_id { (&c.from_id, &c.to_id) } else { (&c.to_id, &c.from_id) }).collect::<std::collections::HashSet<_>>().len(), tc.len(), "no pair in both directions");
    assert_eq!(submotif_host::landing::transfer_candidates(&models, 3).iter().map(|c| (&c.from_id, &c.to_id, c.proposal.junction)).collect::<Vec<_>>(), tc.iter().map(|c| (&c.from_id, &c.to_id, c.proposal.junction)).collect::<Vec<_>>());
    eprintln!("transfer candidates: {:?}", tc.iter().map(|c| (&c.from_title, &c.to_title, &c.advance_beats)).collect::<Vec<_>>());

    // unheard-pair repeat: gated on an exposure, never repeats a heard pair or (preferably) heard tracks
    {
        let d = db.lock().unwrap();
        assert!(submotif_host::transfer::repeat_candidate(&d, &models).unwrap().is_none(), "no repeat before an exposure");
        submotif_host::transfer::record(&d, &tc[0].from_id, &tc[0].to_id, 4, "exposure", None).unwrap();
        let r = submotif_host::transfer::repeat_candidate(&d, &models).unwrap().expect("a fresh pair exists among six fixtures");
        let heard = [&tc[0].from_id, &tc[0].to_id];
        assert!(!heard.contains(&&r.from_id) && !heard.contains(&&r.to_id), "prefers tracks not met before");
        eprintln!("repeat candidate: {} -> {}", r.from_title, r.to_title);
        submotif_host::transfer::reset(&d).unwrap();
    }

    // Keep the landing: two approaches to the same bass-exchange arrival
    if let Some(bs) = props.iter().find(|p| p.junction.recipe == transitions::Recipe::BassSwap) {
        let c = submotif_host::landing::compare(&db, &cache, &a, &b, bs, 48000, 4, Mode::Context).unwrap();
        eprintln!("landing {} same_from {:?} same_suffix {} warnings {:?}", c.landing_frame, c.same_from_frame, c.same_suffix, c.warnings);
        assert_ne!(c.versions[0].cache_key, c.versions[1].cache_key);
        assert_eq!(c.changed_controls.len(), 1);
        assert!(c.changed_controls[0].from_frame < c.changed_controls[0].baseline_from_frame);
        assert!(c.same_from_frame.unwrap_or(i64::MAX) > 0, "the approaches must actually differ");
        assert!(c.versions.iter().all(|v| v.metrics.nonfinite_samples == 0 && Path::new(&v.path).exists()));
        let again = submotif_host::landing::compare(&db, &cache, &a, &b, bs, 48000, 4, Mode::Context).unwrap();
        assert_eq!(again.versions[1].cache_key, c.versions[1].cache_key, "repeatable");
        assert!(submotif_host::landing::compare(&db, &cache, &a, &b, bs, 48000, 3, Mode::Context).is_err());

        // Keep path on a saved two-track set built from this exact bass exchange
        let j = bs.junction;
        let steps = vec![
            planner::Step { asset_id: a.id.clone(), title: a.title.clone(), entry_bar: 0, junction: None, estimate: None, rate: bs.rate_out, start_s: 0.0 },
            planner::Step { asset_id: b.id.clone(), title: b.title.clone(), entry_bar: j.entry_bar, junction: Some(j), estimate: Some(bs.estimate.clone()), rate: bs.rate_in, start_s: 0.0 },
        ];
        let sched = planner::build_schedule(&models, &steps, 48000).unwrap();
        let d = db.lock().unwrap();
        let (kpid, krev0) = project::create(&d, "Keep set", 48000).unwrap();
        let (_, kbase) = project::head(&d, &kpid).unwrap();
        let mut ks = kbase.clone();
        ks.placements = steps.iter().enumerate().map(|(i, st)| project::Placement { id: format!("p{i}"), asset_id: st.asset_id.clone(), sha256: models.iter().find(|m| m.id == st.asset_id).unwrap().sha256.clone(),
            grid_id: None, analysis_id: None, entry_bar: st.entry_bar, junction: st.junction, rate: st.rate, title: st.title.clone(), start_s: st.start_s }).collect();
        ks.duration_frames = sched.total_frames; ks.schedule = sched.clone(); ks.master_bpm = a.bpm; ks.render_status = "estimated".into();
        let krev1 = project::commit(&d, &kpid, Some(&krev0), &ks, "user", "accept").unwrap();
        drop(d);
        let cmp = submotif_host::landing::compare_saved(&db, &cache, &ks, &models, "p1", 4, Mode::Context).unwrap();
        eprintln!("saved-set landing {} same_from {:?} same_suffix {} warnings {:?}", cmp.landing_frame, cmp.same_from_frame, cmp.same_suffix, cmp.warnings);
        assert!(cmp.same_from_frame.unwrap() > cmp.window_start_frame, "the approaches must differ in the window");
        assert!(cmp.versions.iter().all(|v| v.metrics.nonfinite_samples == 0));
        assert!(cmp.same_suffix, "{:?}", cmp.warnings);
        let lm = submotif_host::landing::compare_saved(&db, &cache, &ks, &models, "p1", 4, Mode::LevelMatched).unwrap();
        eprintln!("level matched gains {:?} {:?} warnings {:?}", lm.versions[0].gain_db, lm.versions[1].gain_db, lm.warnings);
        assert!(lm.versions[1].gain_db.abs() <= 6.0 + 1e-9 && lm.versions.iter().all(|v| v.gain_db <= 0.0 + 6.0));
        assert_eq!(cmp.versions[0].gain_db, 0.0);
        {
            let d = db.lock().unwrap();
            // stale base is rejected
            assert!(submotif_host::landing::keep(&d, &models, &kpid, &krev0, "p1", 4).is_err());
            assert!(submotif_host::landing::keep(&d, &models, &kpid, &krev1, "p0", 4).is_err(), "the opening has no incoming exchange");
            assert!(submotif_host::landing::keep(&d, &models, &kpid, &krev1, "p1", 3).is_err());
            let krev2 = submotif_host::landing::keep(&d, &models, &kpid, &krev1, "p1", 4).unwrap();
            let (_, after) = project::head(&d, &kpid).unwrap();
            let moved: Vec<_> = after.schedule.automation.iter().zip(ks.schedule.automation.iter()).filter(|(x, y)| x != y).collect();
            assert!(!moved.is_empty() && moved.iter().all(|(x, y)| x.owner == "t1" && x.control == y.control && x.frame < y.frame), "only the outgoing low-EQ events of t1 moved, earlier");
            assert_eq!(after.schedule.segments, ks.schedule.segments);
            assert_eq!(after.placements.len(), ks.placements.len());
            // a second Keep on the same transition is refused rather than shifting the exit again
            assert!(submotif_host::landing::keep(&d, &models, &kpid, &krev2, "p1", 4).is_err());
            assert!(submotif_host::landing::edit_saved(&project::head(&d, &kpid).unwrap().1, "p1", 8).is_err());
            // undo restores exactly the previous schedule
            assert_eq!(project::undo(&d, &kpid, &krev2).unwrap(), krev1);
            let (_, back) = project::head(&d, &kpid).unwrap();
            assert_eq!(project::snapshot_hash(&back), project::snapshot_hash(&ks));
            // a locked neighbour blocks the edit
            let (rid, mut lk) = project::head(&d, &kpid).unwrap();
            project::add_lock(&mut lk, vec!["p0".into()]).unwrap();
            let rid = project::commit(&d, &kpid, Some(&rid), &lk, "user", "lock").unwrap();
            assert!(submotif_host::landing::keep(&d, &models, &kpid, &rid, "p1", 4).is_err());
        }
    }

    // Set Maker: ~9 minutes, start/end anchors, beam vs greedy
    let brief = planner::Brief {
        duration_s: 540.0, tolerance_s: 45.0, pool: None, start: Some(a.id.clone()), end: Some(by("Epsilon").id.clone()), exclude: vec![],
        master_bpm: None, max_rate_change: 0.06, recipes: None, energy_corridor: planner::journey_preset("warm_up"), seed: 42,
        beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 8000, project_rate: 48000, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, chapters: vec![],
    };
    let t = std::time::Instant::now();
    let r = planner::plan(&models, &brief).unwrap();
    eprintln!("plan status {} candidates {} expanded {} in {} ms (wall {:?}) diag {:?}", r.status, r.candidates.len(), r.expanded_states, r.elapsed_ms, t.elapsed(), r.diagnostics);
    assert_eq!(r.status, "estimated");
    let c = &r.candidates[0];
    for c in &r.candidates {
        eprintln!("  {} score {:.3} dur {:.1}s tracks {:?}", c.id, c.score, c.duration_s, c.steps.iter().map(|s| (s.title.as_str(), s.entry_bar, s.junction.map(|j| (j.recipe, j.exit_bar, j.overlap_bars)))).collect::<Vec<_>>());
    }
    assert!(c.issues.is_empty(), "{:?}", c.issues);
    assert!((c.duration_s - 540.0).abs() <= 45.0);
    assert_eq!(c.steps.first().unwrap().asset_id, a.id);
    assert_eq!(c.steps.last().unwrap().asset_id, by("Epsilon").id);
    assert!(!c.steps.iter().any(|s| s.title.contains("Far")));

    // project: accept via CAS, stale base rejected, lock + regenerate keeps hashes
    let d = db.lock().unwrap();
    let (pid, rev0) = project::create(&d, "Test set", 48000).unwrap();
    let (_, base) = project::head(&d, &pid).unwrap();
    let snap = project::snapshot_from_candidate(&base, c, &models, &brief);
    let rev1 = project::commit(&d, &pid, Some(&rev0), &snap, "user", "accept plan").unwrap();
    assert!(project::commit(&d, &pid, Some(&rev0), &snap, "user", "stale").is_err(), "stale base must conflict");
    let (_, mut s1) = project::head(&d, &pid).unwrap();
    project::add_lock(&mut s1, vec!["p0".into(), "p1".into()]).unwrap();
    let rev2 = project::commit(&d, &pid, Some(&rev1), &s1, "user", "lock opening").unwrap();
    let prefix = project::locked_prefix(&s1);
    assert_eq!(prefix.len(), 2);
    let mut b2 = brief.clone();
    b2.seed = 7;
    let r2 = planner::plan_with_prefix(&models, &b2, &prefix).unwrap();
    assert_eq!(r2.status, "estimated");
    let mut regen = None;
    for cand in &r2.candidates {
        let mut s2 = project::snapshot_from_candidate(&s1, cand, &models, &b2);
        s2.locks = s1.locks.clone();
        match project::commit(&d, &pid, Some(&rev2), &s2, "planner", "regenerate after lock") { Ok(r) => { regen = Some(r); break; } Err(e) => eprintln!("regen rejected: {} {:?}", e.message, cand.steps.iter().map(|s| (s.title.as_str(), s.entry_bar, s.junction)).collect::<Vec<_>>()) }
    }
    let rev3 = regen.expect("a regenerated tail preserving locked hashes");
    // a change inside the locked region is refused
    let (_, mut bad) = project::head(&d, &pid).unwrap();
    bad.placements[1].entry_bar += 8;
    assert!(project::commit(&d, &pid, Some(&rev3), &bad, "user", "edit locked").is_err());
    // undo moves the head back (history retained)
    assert_eq!(project::undo(&d, &pid, &rev3).unwrap(), rev2);
    assert_eq!(project::revisions(&d, &pid).unwrap().len(), 4);
    let sheet = project::cue_sheet(&s1);
    assert!(sheet.contains("Alpha"));
    let m3u = project::m3u(&d, &s1).unwrap();
    assert!(m3u.starts_with("#EXTM3U"));
    drop(d);

    // full offline render of the accepted plan (same engine core)
    let wav = dir.join("set.wav");
    let t = std::time::Instant::now();
    let rr = project::render_wav(&db, &s1, &models, &wav, &|_| {}, &|| false).unwrap();
    eprintln!("render {} frames in {:?}: peak {:.2} dBFS clipped {} status {}", rr.frames, t.elapsed(), rr.peak_dbfs, rr.clipped_samples, rr.status);
    // Gain staging (ADR-045 §8): every segment gets a trim, and the summed set keeps >= 1 dB headroom on these fixtures.
    assert!(rr.peak_dbfs < -1.0, "set peak {:.2} dBFS", rr.peak_dbfs);
    assert_eq!(rr.frames as i64, s1.duration_frames);
    assert_eq!(rr.nonfinite_samples, 0);
    let pcm = submotif_host::engine::Pcm::decode(wav.to_str().unwrap(), 0.0).unwrap();
    assert_eq!(pcm.frames() as i64, s1.duration_frames);
    // no silent gap longer than one beat anywhere in the set
    // the final track's own release tail (last 2 s) may decay to silence
    let data = &pcm.data()[..(pcm.frames() as usize - 96000) * 2];
    let win = 24000;
    let mut worst = f64::INFINITY;
    for (k, w) in data.chunks(win * 2).enumerate() { let e = w.iter().map(|x| (*x as f64).powi(2)).sum::<f64>() / w.len() as f64; let db = 10.0 * (e + 1e-20).log10(); if db < -45.0 { eprintln!("quiet window at {:.1}s: {db:.1} dB (len {})", k as f64 * 0.5, w.len() / 2); } worst = worst.min(db); }
    eprintln!("quietest 0.5 s window {worst:.1} dB");
    assert!(worst > -45.0, "unexpected gap in rendered set");

    // portable project: lock the opening, export, import into another library, render identically
    let (pid_rev, mut locked) = { let d = db.lock().unwrap(); project::head(&d, &pid).unwrap() };
    let first_two: Vec<String> = locked.placements.iter().take(2).map(|p| p.id.clone()).collect();
    project::add_lock(&mut locked, first_two).unwrap();
    { let d = db.lock().unwrap(); project::commit(&d, &pid, Some(&pid_rev), &locked, "user", "lock").unwrap(); }
    let text = project::export_portable(&db.lock().unwrap(), &pid).unwrap();
    assert!(text.contains("\"format\": \"submotif-project\"") && !text.contains("RIFF"));
    // a library without these tracks refuses and imports nothing
    let empty = Db::open(&dir.join("data-empty")).unwrap();
    let e = project::import_portable(&empty, &text).unwrap_err();
    assert_eq!(e.code, "missing_tracks", "{}", e.message);
    assert!(project::list(&empty).unwrap().is_empty());
    assert!(project::import_portable(&empty, "{\"format\":\"other\"}").is_err());
    // a second library with the same audio imports, remaps ids and keeps the lock (re-hashed, reported)
    let db2 = Db::open(&dir.join("data2")).unwrap();
    let rep2 = library::import_path(&db2, &music).unwrap();
    let db2 = Mutex::new(db2);
    for id in &rep2.added { analysis::analyze_asset(&db2, id, None).unwrap(); }
    let imp = project::import_portable(&db2.lock().unwrap(), &text).unwrap();
    eprintln!("portable import: {imp:?}");
    assert_eq!(imp.tracks, locked.placements.len());
    let (_, s2) = project::head(&db2.lock().unwrap(), &imp.project_id).unwrap();
    assert_eq!(s2.locks.len(), locked.locks.len());
    assert!(imp.locks_rehashed >= 1 && imp.locks_rehashed == s2.locks.len(), "asset ids differ between libraries, so every lock is re-hashed and reported");
    assert!(s2.placements.iter().all(|p| rep2.added.contains(&p.asset_id)));
    let models2 = TrackModel::load_all_ready(&db2.lock().unwrap()).unwrap();
    let wav2 = dir.join("set-imported.wav");
    let rr2 = project::render_wav(&db2, &s2, &models2, &wav2, &|_| {}, &|| false).unwrap();
    assert_eq!(rr2.status, "full_render_verified");
    let h1 = submotif_host::util::sha256_bytes(&std::fs::read(&wav).unwrap());
    let h2 = submotif_host::util::sha256_bytes(&std::fs::read(&wav2).unwrap());
    assert_eq!(h1, h2, "imported project renders bit-identical audio");
    std::fs::remove_dir_all(&dir).ok();
}
