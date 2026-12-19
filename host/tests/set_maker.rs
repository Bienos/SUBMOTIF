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
    let core = |r| transitions::Junction { recipe: r, exit_bar: 24, entry_bar: 16, overlap_bars: 16, reveal: transitions::Reveal::Phrase };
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
            planner::Step { asset_id: a.id.clone(), title: a.title.clone(), entry_bar: 0, junction: None, estimate: None, rate: bs.rate_out, start_s: 0.0, locked_id: None },
            planner::Step { asset_id: b.id.clone(), title: b.title.clone(), entry_bar: j.entry_bar, junction: Some(j), estimate: Some(bs.estimate.clone()), rate: bs.rate_in, start_s: 0.0, locked_id: None },
        ];
        let sched = planner::build_schedule(&models, &steps, 48000, planner::Ending::PlayOut).unwrap();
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
        beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 8000, project_rate: 48000, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(submotif_host::models::LEAD_OVERLAP_MAX_S), layer_loops: true, expectation_target: None, stream_weights: None, chapters: vec![],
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
    let mut g = project::regeneration_inputs(&s1, 7).unwrap();
    assert_eq!(g.islands.len(), 1);
    assert!(g.islands[0].at_start && g.islands[0].steps.len() == 2);
    let r2 = planner::plan_with_locks(&models, &g.brief, &g.islands).unwrap();
    assert_eq!(r2.status, "estimated");
    let mut regen = None;
    for cand in &r2.candidates {
        let s2 = project::snapshot_from_candidate(&s1, cand, &models, &g.brief);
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
    // a lock in the middle (not the opening): regenerate around it and commit through the lock check
    let (rev_m, mut sm) = project::head(&d, &pid).unwrap();
    assert!(sm.placements.len() >= 3);
    let mid = sm.placements.len() / 2;
    let mid_id = sm.placements[mid].id.clone();
    let (mid_asset, mid_entry) = (sm.placements[mid].asset_id.clone(), sm.placements[mid].entry_bar);
    sm.locks.clear();
    project::add_lock(&mut sm, vec![mid_id]).unwrap();
    let rev_m2 = project::commit(&d, &pid, Some(&rev_m), &sm, "user", "unlock").unwrap();
    g = project::regeneration_inputs(&sm, 5).unwrap();
    assert!(!g.islands[0].at_start, "middle lock is not an opening run");
    let rm = planner::plan_with_locks(&models, &g.brief, &g.islands).unwrap();
    eprintln!("middle-lock regenerate: {} candidates {:?}", rm.candidates.len(), rm.diagnostics);
    let c = rm.candidates.first().expect("a set around the middle lock");
    let sm2 = project::snapshot_from_candidate(&sm, c, &models, &g.brief);
    let kept = sm2.placements.iter().find(|p| p.id == sm2.locks[0].placement_ids[0]).unwrap();
    assert_eq!((&kept.asset_id, kept.entry_bar), (&mid_asset, mid_entry));
    assert!(c.issues.is_empty(), "{:?}", c.issues);
    project::commit(&d, &pid, Some(&rev_m2), &sm2, "planner", "regenerate around middle lock").unwrap();
    project::undo(&d, &pid, &project::head(&d, &pid).unwrap().0).unwrap();
    project::undo(&d, &pid, &rev_m2).unwrap();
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
    {
        // the rendered revision records its result without changing its hash
        let d = db.lock().unwrap();
        let (rev_r, before) = project::head(&d, &pid).unwrap();
        project::mark_rendered(&d, &pid, &rev_r, &rr.status).unwrap();
        let (_, after) = project::head(&d, &pid).unwrap();
        assert_eq!(after.render_status, rr.status);
        assert_eq!(project::snapshot_hash(&after), project::snapshot_hash(&before));
    }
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

    // short quick mix (2.5 min, ~40 bars per track): fixture tracks play ~3 min each, so the set can only
    // fit by closing with a fade on a phrase boundary of the last track; it must render cleanly and end silent
    let mut qb = brief.clone();
    qb.start = None; qb.end = None; qb.energy_corridor = vec![]; qb.duration_s = 150.0; qb.tolerance_s = 15.0;
    qb.target_play_bars = Some(40); qb.alternatives = 2;
    let rq = planner::plan(&models, &qb).unwrap();
    assert_eq!(rq.status, "estimated", "{:?}", rq.diagnostics);
    let cq = &rq.candidates[0];
    eprintln!("quick mix: {} tracks {:.1}s ending {:?} mean play {:.1} bars", cq.steps.len(), cq.duration_s, cq.ending, cq.mean_play_bars);
    assert!(cq.issues.is_empty(), "{:?}", cq.issues);
    assert!((cq.duration_s - 150.0).abs() <= 15.0);
    let planner::Ending::FadeOut { bars, .. } = cq.ending else { panic!("expected a fade ending: {:?}", cq.ending) };
    let qsnap = { let d = db.lock().unwrap(); let (qp, _) = project::create(&d, "Quick", 48000).unwrap(); let (_, base) = project::head(&d, &qp).unwrap();
                  project::snapshot_from_candidate(&base, cq, &models, &qb) };
    let qwav = dir.join("quick.wav");
    let rq = project::render_wav(&db, &qsnap, &models, &qwav, &|_| {}, &|| false).unwrap();
    assert_eq!(rq.status, "full_render_verified", "{:?}", rq.issues);
    assert_eq!(rq.frames as i64, qsnap.duration_frames);
    let qpcm = submotif_host::engine::Pcm::decode(qwav.to_str().unwrap(), 0.0).unwrap();
    let rms_db = |a: usize, b: usize| { let w = &qpcm.data()[a * 2..b * 2]; 10.0 * (w.iter().map(|x| (*x as f64).powi(2)).sum::<f64>() / w.len() as f64 + 1e-20).log10() };
    let n = qpcm.frames() as usize;
    let fade_len = (bars as f64 * 4.0 * 60.0 / cq.master_bpm * 48000.0) as usize;
    let before = rms_db(n - fade_len - 48000, n - fade_len);
    let tail = rms_db(n - 2400, n);
    eprintln!("quick mix fade: {before:.1} dB before the fade, {tail:.1} dB in the last 50 ms");
    assert!(before > -30.0 && tail < before - 30.0, "the set ends with an audible fade to silence");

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

    // ---- tempo ride (ADR-071): the master moves +1 BPM per transition, inside each overlap, both decks locked ----
    let mut rb = brief.clone();
    rb.tempo_ride = 1.0; rb.alternatives = 1; rb.seed = 42;
    let rr_plan = planner::plan(&models, &rb).unwrap();
    assert_eq!(rr_plan.status, "estimated", "{:?}", rr_plan.diagnostics);
    let rc = &rr_plan.candidates[0];
    assert!(rc.issues.is_empty(), "{:?}", rc.issues);
    let n = rc.steps.len();
    eprintln!("ride plan: {n} tracks, {:.1}s, master {:.1} -> {:.1} BPM, tracks {:?}", rc.duration_s, rc.master_bpm, rc.end_master_bpm, rc.steps.iter().map(|s| s.title.as_str()).collect::<Vec<_>>());
    assert!((rc.end_master_bpm - rc.master_bpm - (n - 1) as f64).abs() < 1e-9);
    assert!(rc.schedule.segments.iter().filter(|g| g.deck < 2).all(|g| !g.rate_steps.is_empty()), "every main segment rides");
    assert!((rc.duration_s - 540.0).abs() <= 45.0);
    let rsnap = { let d = db.lock().unwrap(); let (rp, _) = project::create(&d, "Ride", 48000).unwrap(); let (_, base) = project::head(&d, &rp).unwrap();
                  project::snapshot_from_candidate(&base, rc, &models, &rb) };
    let sheet = project::cue_sheet(&rsnap);
    assert!(sheet.contains("tempo ride") && sheet.contains(&format!("{:.2}", rc.end_master_bpm)), "{sheet}");
    let rwav = dir.join("ride.wav");
    let rrr = project::render_wav(&db, &rsnap, &models, &rwav, &|_| {}, &|| false).unwrap();
    eprintln!("ride render {} frames: peak {:.2} dBFS clipped {} status {}", rrr.frames, rrr.peak_dbfs, rrr.clipped_samples, rrr.status);
    assert_eq!(rrr.status, "full_render_verified", "{:?}", rrr.issues);
    assert_eq!(rrr.frames as i64, rsnap.duration_frames, "exact length");
    assert_eq!(rrr.nonfinite_samples, 0);
    // rendered beat alignment: render each deck of an overlap on its own (through the same engine and the same
    // rate commands) and compare where their kicks fall — the lag of the kick-band envelopes' cross-correlation
    let mut measured = 0;
    for i in 1..n {
        let j = rc.steps[i].junction.unwrap();
        let (ga, gb) = (&rc.schedule.segments[i - 1], &rc.schedule.segments[i]);
        // the overlap: from the incoming deck's start to where the outgoing segment ends
        let (t0, t1) = (gb.out_start, ga.out_end);
        let lag = solo_kick_lag(&db, &models, &rc.schedule, ga, gb, t0, t1);
        eprintln!("  transition {i} ({:?}, {} bars, {} frames): rendered kick lag {:?}", j.recipe, j.overlap_bars, t1 - t0, lag);
        if let Some((ms, corr)) = lag { assert!(ms.abs() < 1.0, "decks' kicks {ms:.3} ms apart (correlation {corr:.2}) in transition {i}"); measured += 1; }
    }
    assert!(measured >= 1, "no overlap had kick content to measure");
    // the same measurement on the constant-tempo plan, as a control for what the method reads on aligned decks
    for i in 1..c.steps.len() {
        let (ga, gb) = (&c.schedule.segments[i - 1], &c.schedule.segments[i]);
        eprintln!("  control (constant tempo) transition {i}: rendered kick lag {:?}", solo_kick_lag(&db, &models, &c.schedule, ga, gb, gb.out_start, ga.out_end));
    }
    std::fs::remove_dir_all(&dir).ok();
}


/// Renders deck `ga` and deck `gb` of `sched` each on its own over [t0, t1) and returns the lag (ms) and the
/// normalised correlation of their kick-band envelopes (None when either has no kick energy to follow).
fn solo_kick_lag(db: &Mutex<Db>, models: &[TrackModel], sched: &submotif_host::schedule::Schedule, ga: &submotif_host::schedule::DeckSegment, gb: &submotif_host::schedule::DeckSegment, t0: i64, t1: i64) -> Option<(f64, f64)> {
    use submotif_host::schedule::{self, Control, Schedule};
    let solo = |g: &schedule::DeckSegment| -> Vec<f32> {
        let mut auto = Vec::new();
        schedule::set(&mut auto, "init", g.deck, Control::Fader, 0, 1.0);
        let s = Schedule { rate_hz: sched.rate_hz, total_frames: sched.total_frames, segments: vec![g.clone()], automation: auto };
        let mut loader = transitions::DbLoader { db, models: models.iter().map(|t| (t.id.clone(), t.clone())).collect() };
        let mut mono = Vec::new();
        schedule::render_stream(&s, &mut loader, t0, t1, 0, &mut |b: &[f32]| { for f in b.chunks(2) { mono.push(0.5 * (f[0] + f[1])); } Ok(()) }, &|| false).unwrap();
        mono
    };
    // kick band: two one-pole low-passes at ~120 Hz, rectified, decimated to 2 kHz (0.5 ms per point)
    let env = |x: &[f32]| -> Vec<f64> {
        let a = 1.0 - (-2.0 * std::f64::consts::PI * 120.0 / sched.rate_hz as f64).exp();
        let (mut l1, mut l2) = (0.0, 0.0);
        let d = (sched.rate_hz / 2000) as usize;
        let mut out = Vec::new();
        for (k, &v) in x.iter().enumerate() { l1 += a * (v as f64 - l1); l2 += a * (l1 - l2); if k % d == 0 { out.push(l2.abs()); } }
        let m = out.iter().sum::<f64>() / out.len().max(1) as f64;
        out.iter().map(|v| v - m).collect()
    };
    let (ea, eb) = (env(&solo(ga)), env(&solo(gb)));
    let n = ea.len().min(eb.len());
    let (na, nb) = (ea[..n].iter().map(|v| v * v).sum::<f64>().sqrt(), eb[..n].iter().map(|v| v * v).sum::<f64>().sqrt());
    if na < 1e-6 || nb < 1e-6 { return None; }
    let corr = |lag: i64| -> f64 { (0..n as i64).filter(|&k| k + lag >= 0 && k + lag < n as i64).map(|k| ea[k as usize] * eb[(k + lag) as usize]).sum::<f64>() / (na * nb) };
    let best = (-40..=40).max_by(|&p, &q| corr(p).partial_cmp(&corr(q)).unwrap()).unwrap();
    // parabolic refinement around the peak
    let (y0, y1, y2) = (corr(best - 1), corr(best), corr(best + 1));
    let off = if (y0 - 2.0 * y1 + y2).abs() > 1e-12 { 0.5 * (y0 - y2) / (y0 - 2.0 * y1 + y2) } else { 0.0 };
    let c = y1;
    if c < 0.3 { return None; }
    Some(((best as f64 + off) * 0.5, c))
}
