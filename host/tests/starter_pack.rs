//! Starter pack (ADR-095): the generated tracks import, analyse to the tempo they were written at, qualify
//! their grids, and give the Set Maker enough material for a set. Run with --release (synthesis is slow in debug).
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, starter};

#[test]
fn starter_pack_analyses_and_plans() {
    let dir = std::env::temp_dir().join(format!("submotif-starter-{}", submotif_host::util::new_id()));
    let t = std::time::Instant::now();
    let paths = starter::install(&dir.join("pack"), |_, _| {}).unwrap();
    eprintln!("generated {} tracks in {:.1} s", paths.len(), t.elapsed().as_secs_f64());
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &dir.join("pack")).unwrap();
    assert_eq!(rep.added.len(), 8, "{rep:?}");
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    assert_eq!(models.len(), 8);
    for s in starter::pack() {
        let m = models.iter().find(|m| m.title == s.title).unwrap_or_else(|| panic!("{} missing", s.title));
        let sum = library::track_summary(&db.lock().unwrap(), &m.id).unwrap();
        eprintln!("  {:<16} bpm {:>7.2} (spec {:>5.1}) key {:<4} {:<3} conf {:.2} grid {:?} {:.2} lufs {:.1}", s.title, sum.bpm.unwrap_or(0.0), s.bpm,
            sum.key.clone().unwrap_or_default(), sum.camelot.clone().unwrap_or_default(), sum.key_confidence.unwrap_or(0.0), sum.grid_status, sum.grid_confidence.unwrap_or(0.0), sum.lufs.unwrap_or(0.0));
        assert!((sum.bpm.unwrap() - s.bpm).abs() < 0.2, "{}: analysed {:?} vs written {}", s.title, sum.bpm, s.bpm);
        assert!(m.grid_qualified(), "{} grid not qualified", s.title);
    }
    let brief = planner::Brief {
        duration_s: 900.0, tolerance_s: 120.0, pool: None, start: None, end: None, exclude: vec![], master_bpm: None, max_rate_change: 0.06, recipes: None,
        energy_corridor: planner::journey_preset("warm_up"), seed: 1, beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 8000, project_rate: 48000,
        favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8,
        target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(submotif_host::models::LEAD_OVERLAP_MAX_S), layer_loops: true,
        expectation_target: None, stream_weights: None, chapters: vec![],
    };
    let r = planner::plan(&models, &brief).unwrap();
    let c = r.candidates.first().unwrap_or_else(|| panic!("no set: {:?}", r.diagnostics));
    eprintln!("set: {} tracks, {:.1} min, mean {:.2}, issues {:?}", c.steps.len(), c.duration_s / 60.0, c.transition_mean, c.issues);
    assert!(c.steps.len() >= 4 && c.issues.is_empty());
    std::fs::remove_dir_all(&dir).ok();
}
