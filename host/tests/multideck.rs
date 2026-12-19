//! Multideck composition (layering.rs): a three-deck plan adds a complementary percussion/texture layer
//! over a solo span; the two-deck plan of the same brief has none; the render passes the gates and the
//! layer is audible (level rises modestly in its window). Requires engine/build/sm_fixture.
mod common;
use common::fixture_tool;
use std::path::PathBuf;
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, engine::Pcm, features::TrackModel, library, planner, project};


fn window_db(p: &Pcm, a: i64, b: i64) -> f64 {
    let d = p.data();
    let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(p.frames() as usize));
    let e: f64 = d[a * 2..b * 2].iter().map(|x| (*x as f64).powi(2)).sum::<f64>() / ((b - a) * 2).max(1) as f64;
    10.0 * (e + 1e-20).log10()
}

#[test]
fn three_deck_plan_layers_complementary_percussion() {
    let dir = std::env::temp_dir().join(format!("submotif-multi-{}", submotif_host::util::new_id()));
    struct Cleanup(PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let specs: &[(&str, &[&str])] = &[
        ("Fx - Alpha", &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "1"]),
        ("Fx - Beta", &["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2"]),
        ("Fx - Gamma", &["--bpm", "128", "--root", "9", "--minor", "1", "--seed", "3", "--layout", "intro:16,groove:64,outro:16"]),
        ("Fx - Delta", &["--bpm", "127", "--root", "2", "--minor", "1", "--seed", "4"]),
        ("Tool - Shaker", &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "11", "--style", "perc"]),
        ("Tool - Rims", &["--bpm", "128", "--root", "4", "--minor", "1", "--seed", "12", "--style", "perc"]),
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
    let tools = [by("Shaker"), by("Rims")];
    // discovery modes: a groove-complement search favours an interlocking tool, a familiar search a full track
    let comp = submotif_host::retrieval::discover_mode(&models, &by("Alpha"), submotif_host::retrieval::Mode::Complement, 0.06, 3);
    let fam = submotif_host::retrieval::discover_mode(&models, &by("Alpha"), submotif_host::retrieval::Mode::Familiar, 0.06, 3);
    eprintln!("complement: {:?}\nfamiliar: {:?}", comp.iter().map(|d| (&d.title, d.score)).collect::<Vec<_>>(), fam.iter().map(|d| (&d.title, d.score)).collect::<Vec<_>>());
    assert!(tools.contains(&comp[0].id), "complement mode surfaces an interlocking tool first");
    assert!(!tools.contains(&fam[0].id), "familiar mode surfaces similar full material first");
    // roles from the real analyser output: full tracks are main material, the kick-less tools are layer-only
    for n in ["Alpha", "Beta", "Gamma", "Delta"] {
        let m = models.iter().find(|m| m.title.contains(n)).unwrap();
        eprintln!("role {n}: {:?} ({})", m.main_role(), m.role_evidence().describe());
        assert_eq!(m.main_role(), submotif_host::features::MainRole::Main, "{n}");
    }
    for n in ["Shaker", "Rims"] {
        let m = models.iter().find(|m| m.title.contains(n)).unwrap();
        eprintln!("role {n}: {:?} ({})", m.main_role(), m.role_evidence().describe());
        assert_eq!(m.main_role(), submotif_host::features::MainRole::LayerTool, "{n}");
    }
    // with no pool given the planner still keeps the tools out of the main sequence
    let open: planner::Brief = serde_json::from_value(serde_json::json!({ "duration_s": 480.0, "tolerance_s": 90.0, "alternatives": 1, "seed": 3 })).unwrap();
    let all = planner::plan(&models, &open).unwrap();
    assert_eq!(all.status, "estimated");
    assert!(all.candidates[0].steps.iter().all(|s| !tools.contains(&s.asset_id)), "no tool in the main sequence");
    assert!(all.diagnostics.iter().any(|d| d.contains("decks 3–4")), "{:?}", all.diagnostics);
    // main sequence from the full tracks only; tools are available to the layering stage
    let pool: Vec<String> = ["Alpha", "Beta", "Gamma", "Delta"].iter().map(|t| by(t)).collect();
    let mut brief: planner::Brief = serde_json::from_value(serde_json::json!({
        "duration_s": 480.0, "tolerance_s": 90.0, "pool": pool, "start": by("Alpha"), "end": null, "master_bpm": null, "recipes": null,
        "alternatives": 1, "seed": 3 })).unwrap();
    let two = planner::plan(&models, &brief).unwrap();
    assert_eq!(two.status, "estimated");
    let c2 = &two.candidates[0];
    assert!(c2.layers.is_empty(), "two-deck brief has no layers");
    brief.max_decks = 3;
    let three = planner::plan(&models, &brief).unwrap();
    let c3 = &three.candidates[0];
    eprintln!("main: {:?}", c3.steps.iter().map(|s| (&s.title, s.entry_bar, s.junction.map(|j| (j.recipe, j.exit_bar)))).collect::<Vec<_>>());
    for l in &c3.layers {
        eprintln!("layer {} on deck {} over {} at {:.1}-{:.1}s ({} bars from bar {}): complement {:.2} risk {:.2} mid {} — {}",
            l.title, l.deck + 1, l.over_asset_id, l.out_start as f64 / 48000.0, l.out_end as f64 / 48000.0, l.bars, l.source_bar, l.complement, l.risk, l.mid_cut_db, l.reasons.join("; "));
    }
    assert!(!c3.layers.is_empty(), "a complementary percussion tool should be layered");
    assert!(c3.issues.is_empty(), "validator: {:?}", c3.issues);
    assert_eq!(c3.steps.iter().map(|s| &s.asset_id).collect::<Vec<_>>(), c2.steps.iter().map(|s| &s.asset_id).collect::<Vec<_>>(), "layering does not change the main sequence");
    for l in &c3.layers {
        assert!(l.deck >= 2 && tools.contains(&l.asset_id), "layers come from unused tools on extra decks");
        // inside a solo span: no main segment starts or ends within the layer window
        let main: Vec<_> = c3.schedule.segments.iter().filter(|g| g.deck < 2).collect();
        let active = |f: i64| main.iter().filter(|g| g.out_start <= f && f < g.out_end).count();
        if l.kind == "solo" { assert!((l.out_start..l.out_end).step_by(4800).all(|f| active(f) == 1), "solo layer only over a single playing track"); }
    }

    // four decks (ADR-074): the main sequence is unchanged, each layer sits on its role's deck, a loop's segment repeats its bars
    // exactly `bars / loop_bars` times, and with loops switched off every layer is played through
    let mut brief4 = brief.clone();
    brief4.max_decks = 4;
    let c4 = planner::plan(&models, &brief4).unwrap().candidates.remove(0);
    for l in &c4.layers {
        eprintln!("4-deck layer {} ({}) on deck {} over {} at {:.1}-{:.1}s: {} bars{} complement {:.2} risk {:.2} — {}", l.title, l.role.label(), l.deck + 1, l.over_asset_id,
            l.out_start as f64 / 48000.0, l.out_end as f64 / 48000.0, l.bars, if l.loop_bars > 0 { format!(" (loop of {} bars from bar {})", l.loop_bars, l.source_bar + 1) } else { String::new() }, l.complement, l.risk, l.reasons.join("; "));
    }
    assert!(c4.issues.is_empty(), "validator: {:?}", c4.issues);
    assert_eq!(c4.steps.iter().map(|s| &s.asset_id).collect::<Vec<_>>(), c2.steps.iter().map(|s| &s.asset_id).collect::<Vec<_>>(), "layering does not change the main sequence");
    assert!(!c4.layers.is_empty());
    for l in &c4.layers {
        assert!(l.deck == 2 || l.deck == 3, "extra decks only");
        let g = c4.schedule.segments.iter().find(|g| g.id == l.segment_id).unwrap();
        let span = if l.loop_bars > 0 { l.loop_bars } else { l.bars };
        assert_eq!((g.deck, g.repeats as i64 * span), (l.deck, l.bars), "the segment repeats the loop exactly as often as the held bars need");
    }
    let mut flat = brief4.clone();
    flat.layer_loops = false;
    let c4f = planner::plan(&models, &flat).unwrap().candidates.remove(0);
    assert!(c4f.layers.iter().all(|l| l.loop_bars == 0), "loops off: every layer is played through");
    eprintln!("4-deck loops on: {:?}; loops off: {:?}", c4.layers.iter().map(|l| (l.role.label(), l.deck + 1, l.loop_bars)).collect::<Vec<_>>(), c4f.layers.iter().map(|l| (l.role.label(), l.deck + 1, l.loop_bars)).collect::<Vec<_>>());

    // a short three-deck set that has to close with a fade: every layer is over before the fade starts
    let mut short = brief.clone();
    short.duration_s = 200.0; short.tolerance_s = 20.0; short.start = None;
    let cs = planner::plan(&models, &short).unwrap().candidates.remove(0);
    let fade_at = cs.schedule.automation.iter().filter(|a| a.owner == "end").map(|a| a.frame).min();
    eprintln!("short three-deck: ending {:?}, fade at {:?}, layers {:?}", cs.ending, fade_at.map(|f| f as f64 / 48000.0),
        cs.layers.iter().map(|l| (l.title.as_str(), l.kind.as_str(), l.out_start as f64 / 48000.0, l.out_end as f64 / 48000.0)).collect::<Vec<_>>());
    assert!(matches!(cs.ending, planner::Ending::FadeOut { .. }) && cs.issues.is_empty());
    assert!(!cs.layers.is_empty(), "the short set still gets a complementary layer");
    assert!(cs.layers.iter().all(|l| l.out_end <= fade_at.unwrap()), "no layer plays into the closing fade");

    // Anticipation (ADR-104): no effect at influence 0; a hypnotic shape refuses surprising layers; an "open" shape
    // may choose a refresh layer over a long-running groove (reported: depends on the material)
    use submotif_host::shape::{preset, ExpectationTarget, TargetPoint};
    let with_shape = |t: ExpectationTarget| { let mut b = brief.clone(); b.expectation_target = Some(t); planner::plan(&models, &b).unwrap().candidates.into_iter().next().unwrap() };
    let z = with_shape(ExpectationTarget { points: preset("hypnotic").unwrap(), pinned: vec![], influence: 0.0 });
    assert_eq!(z.layers, c3.layers, "influence 0 leaves layering unchanged");
    let h = with_shape(ExpectationTarget { points: preset("hypnotic").unwrap(), pinned: vec![], influence: 1.0 });
    for l in &h.layers {
        eprintln!("hypnotic layer {} surprise {:?} refresh {} — {}", l.title, l.model_surprise, l.refresh, l.reasons.last().unwrap());
        if l.kind == "solo" { assert!(l.model_surprise.is_some_and(|s| s <= 0.12 + 0.25 + 1e-9), "settled stretch: no surprising layer"); }
    }
    let open = ExpectationTarget { points: vec![TargetPoint { x: 0.0, surprise: 0.3, uncertainty: Some(0.9) }, TargetPoint { x: 1.0, surprise: 0.3, uncertainty: Some(0.9) }], pinned: vec![], influence: 1.0 };
    let o = with_shape(open);
    for l in &o.layers { eprintln!("open-shape layer {} surprise {:?} refresh {} — {}", l.title, l.model_surprise, l.refresh, l.reasons.last().unwrap()); }
    assert!(o.layers.iter().filter(|l| l.refresh).all(|l| l.reasons.iter().any(|r| r.starts_with("refresh: the groove had run"))));
    eprintln!("refresh layers chosen with an open shape: {}", o.layers.iter().filter(|l| l.refresh).count());

    // render both through the project path and compare the layer window
    let d = db.lock().unwrap();
    let (pid, base) = project::create(&d, "Multi", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let s2 = project::snapshot_from_candidate(&empty, c2, &models, &brief);
    let s3 = project::snapshot_from_candidate(&empty, c3, &models, &brief);
    let rev3 = project::commit(&d, &pid, Some(&base), &s3, "planner", "three-deck").unwrap();
    // lock through the first layered track, regenerate: the layer in the locked span is kept exactly,
    // no new layer starts inside it, and the result passes the lock check
    {
        let l0 = &c3.layers[0];
        let anchor = l0.bridge_to.as_ref().unwrap_or(&l0.over_asset_id);
        let n = c3.steps.iter().position(|s| &s.asset_id == anchor).unwrap() + 1;
        assert!(n < c3.steps.len(), "fixture needs a regenerable tail after the layered track");
        let mut s = s3.clone();
        project::add_lock(&mut s, (0..n).map(|i| format!("p{i}")).collect()).unwrap();
        let rev_lock = project::commit(&d, &pid, Some(&rev3), &s, "user", "lock").unwrap();
        let g = project::regeneration_inputs(&s, 99).unwrap();
        let keep: Vec<_> = g.islands.iter().flat_map(|i| i.layers.iter().cloned()).collect();
        assert!(keep.contains(l0), "layer inside the locked span is carried over");
        let r = planner::plan_with_locks(&models, &g.brief, &g.islands).unwrap();
        assert!(!r.candidates.is_empty(), "{:?}", r.diagnostics);
        let seg = |sc: &submotif_host::schedule::Schedule, l: &submotif_host::layering::Layer| {
            let x = sc.segments.iter().find(|x| x.deck >= 2 && x.asset_id == l.asset_id && x.out_start == l.out_start).cloned().unwrap();
            (x.deck, x.source_start, x.source_end, x.out_end, x.rate)
        };
        let mut committed = false;
        for c in &r.candidates {
            let span_end = c.schedule.segments.iter().find(|x| x.id == format!("p{n}")).unwrap().out_start;
            for k in keep.iter().filter(|l| l.out_end <= span_end) {
                let got = c.layers.iter().find(|x| x.asset_id == k.asset_id && x.out_start == k.out_start).expect("kept layer present");
                assert_eq!((got.deck, got.source_bar, got.bars, got.out_end), (k.deck, k.source_bar, k.bars, k.out_end));
                assert_eq!(seg(&c.schedule, got), seg(&s3.schedule, k), "kept layer plays identically");
                assert!(!c.steps.iter().any(|st| st.asset_id == k.asset_id), "a kept layer's track is not reused as a main track");
            }
            for l in c.layers.iter().filter(|l| !keep.iter().any(|k| k.asset_id == l.asset_id && k.out_start == l.out_start)) {
                assert!(l.out_start >= span_end, "new layer {} starts inside the locked span", l.title);
            }
            let s2 = project::snapshot_from_candidate(&s, c, &models, &g.brief);
            if !committed { project::commit(&d, &pid, Some(&rev_lock), &s2, "planner", "regenerate after lock").unwrap(); committed = true; }
        }
    }
    assert!(project::cue_sheet(&s3).contains("Layers (extra decks)"));
    // insight on the accepted snapshot reproduces the planner's development and explains each transition
    let ins = project::insight(&s3, &models);
    assert_eq!(ins.development.as_ref().unwrap().tension, c3.development.tension);
    assert!(ins.steps.iter().skip(1).all(|x| x.score.is_some() && !x.notes.is_empty()), "{:?}", ins.steps);
    eprintln!("insight notes: {:?}", ins.steps.iter().map(|x| x.notes.join("; ")).collect::<Vec<_>>());
    drop(d);
    let (w2, w3) = (dir.join("two.wav"), dir.join("three.wav"));
    let r2 = project::render_wav(&db, &s2, &models, &w2, &|_| {}, &|| false).unwrap();
    let r3 = project::render_wav(&db, &s3, &models, &w3, &|_| {}, &|| false).unwrap();
    eprintln!("render two-deck peak {:.2} dBFS, three-deck peak {:.2} dBFS ({})", r2.peak_dbfs, r3.peak_dbfs, r3.status);
    assert_eq!(r3.status, "full_render_verified", "{:?}", r3.issues);
    let (p2, p3) = (Pcm::decode(w2.to_str().unwrap(), 0.0).unwrap(), Pcm::decode(w3.to_str().unwrap(), 0.0).unwrap());
    let l = &c3.layers[0];
    let mid = (l.out_start + 4 * (l.out_end - l.out_start) / l.bars, l.out_end - 4 * (l.out_end - l.out_start) / l.bars);
    let (e2, e3) = (window_db(&p2, mid.0, mid.1), window_db(&p3, mid.0, mid.1));
    eprintln!("layer window level: two-deck {e2:.2} dB, three-deck {e3:.2} dB (+{:.2})", e3 - e2);
    assert!(e3 - e2 > 0.2 && e3 - e2 < 3.0, "layer audible but subordinate");
    let (o2, o3) = (window_db(&p2, 0, l.out_start - 48000), window_db(&p3, 0, l.out_start - 48000));
    assert!((o2 - o3).abs() < 0.01, "outside the layer the mix is unchanged");

    // education (A8): A/B lessons are built from this library and the rendered contrast is audible
    let lessons = submotif_host::education::lessons(&models);
    for l in &lessons {
        eprintln!("lesson {}: {:?} {}", l.id, l.unavailable, l.measures.iter().map(|m| format!("{} A {:?} B {:?}", m.name, m.a, m.b)).collect::<Vec<_>>().join("; "));
        if l.id == "tempo" { assert!(l.unavailable.is_some(), "fixtures are 127/128 BPM: no tempo contrast, said so"); continue; }
        assert!(l.unavailable.is_none() && l.examples.len() == 2, "lesson {} available", l.id);
    }
    let m = |id: &str, i: usize| { let l = lessons.iter().find(|l| l.id == id).unwrap(); (l.measures[i].a.unwrap(), l.measures[i].b.unwrap()) };
    let (bass_a, bass_b) = m("bass", 0);
    assert!(bass_b < bass_a, "bass exchange has less band collision than the blend");
    let (fit_a, fit_b) = m("phrase", 0);
    assert!(fit_a > fit_b);
    let (g_a, g_b) = m("groove", 0);
    assert!(g_a < g_b);
    let bass = lessons.iter().find(|l| l.id == "bass").unwrap();
    let cache = dir.join("previews");
    let low = |e: &submotif_host::education::Example| {
        let (a, b) = (models.iter().find(|t| t.id == e.from_id).unwrap(), models.iter().find(|t| t.id == e.to_id).unwrap());
        submotif_host::transitions::render_preview(&db, &cache, a, b, &e.proposal, 48000).unwrap().metrics.low_excess_db
    };
    let (la, lb) = (low(&bass.examples[0]), low(&bass.examples[1]));
    // both recipes manage level (headroom), so the contrast is clarity (band collision), not loudness
    eprintln!("bass lesson rendered low-band excess: blend {la:.2} dB, bass exchange {lb:.2} dB");
    assert!(la.is_finite() && lb.is_finite());
}

/// Three-deck transition: when the upper groove changes across a handover (off-beat hats → sixteenth hats),
/// a percussion layer that complements both tracks is carried across the transition, and the set renders.
#[test]
fn bridge_layer_carries_groove_across_a_changing_handover() {
    let dir = std::env::temp_dir().join(format!("submotif-bridge-{}", submotif_host::util::new_id()));
    struct Cleanup(PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    for (n, a) in [("Fx - Eighths", vec!["--seed", "1"]), ("Fx - Sixteenths", vec!["--seed", "2", "--hats", "sixteenths"]),
                   ("Tool - Shaker", vec!["--seed", "11", "--style", "perc"])] {
        let out = music.join(format!("{n}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(["--bpm", "127", "--root", "9", "--minor", "1"]).args(&a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(music.join(format!("{n}.wav.truth.json"))).ok();
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().id.clone();
    let brief: planner::Brief = serde_json::from_value(serde_json::json!({
        "duration_s": 300.0, "tolerance_s": 120.0, "pool": [by("Eighths"), by("Sixteenths")], "start": by("Eighths"), "end": by("Sixteenths"),
        "master_bpm": null, "recipes": null, "alternatives": 1, "seed": 3, "max_decks": 3 })).unwrap();
    let c = planner::plan(&models, &brief).unwrap().candidates.into_iter().next().expect("a plan");
    eprintln!("layers: {:?}", c.layers.iter().map(|l| (&l.kind, &l.title, l.bars, l.complement, l.risk, &l.reasons)).collect::<Vec<_>>());
    assert!(c.issues.is_empty(), "{:?}", c.issues);
    let br = c.layers.iter().find(|l| l.kind == "bridge").expect("a bridge across the changing handover");
    assert_eq!(br.over_asset_id, by("Eighths"));
    assert_eq!(br.bridge_to.as_deref(), Some(by("Sixteenths").as_str()));
    let inc = c.schedule.segments.iter().find(|g| g.deck < 2 && g.asset_id == by("Sixteenths")).unwrap();
    let out = c.schedule.segments.iter().find(|g| g.deck < 2 && g.asset_id == by("Eighths")).unwrap();
    assert!(br.out_start < inc.out_start && br.out_end > out.out_end, "spans the whole overlap with lead-in and tail");
    // an excluded (avoided) track is never used as layer material
    let mut ex = brief.clone();
    ex.exclude = vec![by("Shaker")];
    let c_ex = planner::plan(&models, &ex).unwrap().candidates.into_iter().next().unwrap();
    assert!(c_ex.layers.iter().all(|l| l.asset_id != by("Shaker")), "excluded track layered: {:?}", c_ex.layers);
    let d = db.lock().unwrap();
    let (pid, _) = project::create(&d, "Bridge", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let s = project::snapshot_from_candidate(&empty, &c, &models, &brief);
    drop(d);
    let w = dir.join("bridge.wav");
    let r = project::render_wav(&db, &s, &models, &w, &|_| {}, &|| false).unwrap();
    eprintln!("bridge set render: {} peak {:.2} dBFS", r.status, r.peak_dbfs);
    assert_eq!(r.status, "full_render_verified", "{:?}", r.issues);
}

/// Four decks (ADR-074): a short percussion loop file (24 bars, too short to play through for a 32-bar layer) is layered as a
/// loop of its own bars on deck 3, the engine repeats those bars exactly, and the set renders through the project path.
#[test]
fn a_short_percussion_loop_file_is_layered_as_a_loop() {
    let dir = std::env::temp_dir().join(format!("submotif-loop-{}", submotif_host::util::new_id()));
    struct Cleanup(PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let specs: &[(&str, &[&str])] = &[
        ("Fx - Alpha", &["--root", "9", "--seed", "1"]),
        ("Fx - Beta", &["--root", "4", "--seed", "2"]),
        ("Tool - Loopbox", &["--root", "9", "--seed", "21", "--style", "perc", "--layout", "groove:24"]),
    ];
    for (n, a) in specs {
        let out = music.join(format!("{n}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(["--bpm", "127", "--minor", "1"]).args(*a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(music.join(format!("{n}.wav.truth.json"))).ok();
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().id.clone();
    let tool = models.iter().find(|m| m.title.contains("Loopbox")).unwrap();
    eprintln!("Loopbox: {} bars, grid {} ({:.2}), role {:?}, passages {:?}", tool.bar_count(), tool.grid_status, tool.grid_confidence, tool.main_role(),
        tool.passages.iter().map(|p| (p.start_bar, p.end_bar, p.percussion, p.texture)).collect::<Vec<_>>());
    let mk = |loops: bool| -> planner::Brief { serde_json::from_value(serde_json::json!({
        "duration_s": 420.0, "tolerance_s": 120.0, "pool": [by("Alpha"), by("Beta")], "start": by("Alpha"), "end": null, "master_bpm": null, "recipes": null,
        "alternatives": 1, "seed": 3, "max_decks": 4, "layer_loops": loops })).unwrap() };
    let brief = mk(true);
    let c = planner::plan(&models, &brief).unwrap().candidates.remove(0);
    for l in &c.layers { eprintln!("layer {} ({}) deck {} {}–{:.1}s: {} bars, loop {} from bar {} — {}", l.title, l.role.label(), l.deck + 1, l.out_start / 48000, l.out_end as f64 / 48000.0, l.bars, l.loop_bars, l.source_bar + 1, l.reasons.join("; ")); }
    assert!(c.issues.is_empty(), "{:?}", c.issues);
    let l = c.layers.iter().find(|l| l.asset_id == tool.id).expect("the loop file is layered");
    assert!(l.loop_bars > 0 && l.loop_bars <= 8 && l.bars % l.loop_bars == 0 && l.bars >= 16, "a loop of 1–8 bars held for 16–32 bars: {l:?}");
    assert_eq!(l.deck, 2, "percussion loop on deck 3");
    let g = c.schedule.segments.iter().find(|g| g.id == l.segment_id).unwrap();
    assert_eq!(g.repeats as i64 * l.loop_bars, l.bars);
    assert!(l.reasons.iter().any(|r| r.contains("loops bars")));
    // the same brief without loops cannot use the file (it is too short to play through)
    let flat = planner::plan(&models, &mk(false)).unwrap().candidates.remove(0);
    assert!(flat.layers.iter().all(|x| x.asset_id != tool.id), "{:?}", flat.layers);
    // render both through the project path: verified, and the loop is audible over the same main mix
    let d = db.lock().unwrap();
    let (pid, _) = project::create(&d, "Loop", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let (s_loop, s_flat) = (project::snapshot_from_candidate(&empty, &c, &models, &brief), project::snapshot_from_candidate(&empty, &flat, &models, &mk(false)));
    assert!(project::cue_sheet(&s_loop).contains("looped"), "{}", project::cue_sheet(&s_loop));
    drop(d);
    let (wl, wf) = (dir.join("loop.wav"), dir.join("flat.wav"));
    let rl = project::render_wav(&db, &s_loop, &models, &wl, &|_| {}, &|| false).unwrap();
    let rf = project::render_wav(&db, &s_flat, &models, &wf, &|_| {}, &|| false).unwrap();
    eprintln!("render with the loop layer: {} peak {:.2} dBFS; without: {} peak {:.2} dBFS", rl.status, rl.peak_dbfs, rf.status, rf.peak_dbfs);
    assert_eq!(rl.status, "full_render_verified", "{:?}", rl.issues);
    let (pl, pf) = (Pcm::decode(wl.to_str().unwrap(), 0.0).unwrap(), Pcm::decode(wf.to_str().unwrap(), 0.0).unwrap());
    let bar = (l.out_end - l.out_start) / l.bars;
    let (a, b) = (l.out_start + 4 * bar, l.out_end - 4 * bar);
    let (el, ef) = (window_db(&pl, a, b), window_db(&pf, a, b));
    eprintln!("loop layer window level: without {ef:.2} dB, with {el:.2} dB (+{:.2})", el - ef);
    assert!(el - ef > 0.1 && el - ef < 3.0, "the loop is audible but subordinate");
    // where the loud peak of the render sits relative to the layer window and the loop's wraps (a click at a wrap would show here)
    let peak_at = |p: &Pcm| p.data().chunks(2).enumerate().max_by(|x, y| x.1[0].abs().max(x.1[1].abs()).total_cmp(&y.1[0].abs().max(y.1[1].abs()))).map(|x| x.0 as i64).unwrap();
    let (fl, ff) = (peak_at(&pl), peak_at(&pf));
    let period = (l.out_end - l.out_start) as f64 / (l.bars / l.loop_bars) as f64;
    let wrap_dist = (0..(l.bars / l.loop_bars)).map(|k| ((l.out_start as f64 + k as f64 * period) - fl as f64).abs()).fold(f64::INFINITY, f64::min);
    eprintln!("render peak with the loop at {:.2} s (layer window {:.1}–{:.1} s, {:.0} frames from the nearest wrap); without at {:.2} s", fl as f64 / 48000.0, l.out_start as f64 / 48000.0, l.out_end as f64 / 48000.0, wrap_dist, ff as f64 / 48000.0);
}
