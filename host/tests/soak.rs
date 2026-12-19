//! Long-form soak (F14 / PERF): a ~2 h set from 64 synthetic tracks — analysis throughput, planner
//! time, full streaming render (time, peak memory, exact length, gates, gaps). Not run by default:
//!   cargo test --release --test soak -- --ignored --nocapture
//! Optional: SUBMOTIF_SOAK_MINUTES (default 120), SUBMOTIF_SOAK_TRACKS (default 64).
mod common;
use common::fixture_tool;

use std::sync::Mutex;
use std::time::Instant;
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, project};


fn peak_rss_mb() -> f64 {
    std::fs::read_to_string("/proc/self/status").ok()
        .and_then(|s| s.lines().find(|l| l.starts_with("VmHWM:")).and_then(|l| l.split_whitespace().nth(1)?.parse::<f64>().ok()))
        .map(|kb| kb / 1024.0).unwrap_or(f64::NAN)
}

#[test]
#[ignore]
fn two_hour_set_soak() {
    let minutes: f64 = std::env::var("SUBMOTIF_SOAK_MINUTES").ok().and_then(|v| v.parse().ok()).unwrap_or(120.0);
    let n_tracks: usize = std::env::var("SUBMOTIF_SOAK_TRACKS").ok().and_then(|v| v.parse().ok()).unwrap_or(64);
    let dir = std::env::temp_dir().join(format!("submotif-soak-{}", submotif_host::util::new_id()));
    struct Cleanup(std::path::PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }  // also when the test fails
    let _cleanup = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let layouts = ["intro:16,groove:32,breakdown:16,groove:24,outro:16", "intro:16,groove:48,outro:16",
                   "intro:32,groove:32,breakdown:8,groove:32,outro:16", "intro:16,groove:24,breakdown:16,groove:32,outro:16"];
    let t0 = Instant::now();
    for i in 0..n_tracks {
        let bpm = format!("{}", 124 + (i * 3) % 7);           // 124..130
        let root = format!("{}", (i * 7) % 12);                 // walks the circle of fifths
        let minor = format!("{}", (i / 3) % 2);
        let seed = format!("{}", 100 + i);
        let out = music.join(format!("Soak - Track {i:02}.wav"));
        let st = std::process::Command::new(fixture_tool()).arg(&out)
            .args(["--bpm", &bpm, "--root", &root, "--minor", &minor, "--seed", &seed, "--layout", layouts[i % layouts.len()]])
            .stdout(std::process::Stdio::null()).status().unwrap();
        assert!(st.success());
        std::fs::remove_file(music.join(format!("Soak - Track {i:02}.wav.truth.json"))).ok();
    }
    eprintln!("[soak] generated {n_tracks} fixtures in {:.1}s", t0.elapsed().as_secs_f64());

    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    assert_eq!(rep.added.len(), n_tracks);
    let db = Mutex::new(db);
    let t1 = Instant::now();
    let ids = rep.added.clone();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let workers = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2).min(4);
    std::thread::scope(|s| for _ in 0..workers { s.spawn(|| loop {
        let k = next.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        if k >= ids.len() { break; }
        analysis::analyze_asset(&db, &ids[k], None).unwrap();
    }); });
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let audio_s: f64 = models.iter().map(|m| m.frames / m.sample_rate).sum();
    eprintln!("[soak] analysed {} tracks ({:.0} min of audio) in {:.1}s with {workers} workers; qualified grids {}",
              models.len(), audio_s / 60.0, t1.elapsed().as_secs_f64(), models.iter().filter(|m| m.grid_qualified()).count());

    let brief = planner::Brief {
        duration_s: minutes * 60.0, tolerance_s: 300.0, pool: None, start: None, end: None, exclude: vec![], master_bpm: None,
        max_rate_change: 0.06, recipes: None, energy_corridor: planner::journey_preset("wave"), seed: 7, beam_width: 24,
        alternatives: 2, min_play_bars: 32, time_budget_ms: 30000, project_rate: 48000, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8, target_play_bars: None, fade_end: true, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(submotif_host::models::LEAD_OVERLAP_MAX_S), layer_loops: true, expectation_target: None, stream_weights: None, chapters: vec![],
    };
    if std::env::var("SUBMOTIF_SOAK_PROBE").is_ok() {
        for m in std::env::var("SUBMOTIF_SOAK_PROBE_MIN").ok().map(|v| v.split(',').filter_map(|x| x.parse().ok()).collect::<Vec<f64>>()).unwrap_or(vec![10.0, 20.0, 30.0, 45.0, 60.0, 90.0, 120.0]) {
            let mut b = brief.clone(); b.duration_s = m * 60.0; b.tolerance_s = (m * 60.0 * 0.05).max(60.0);
            b.target_play_bars = std::env::var("SUBMOTIF_SOAK_PACE").ok().and_then(|v| v.parse().ok());
            if let Ok(j) = std::env::var("SUBMOTIF_SOAK_JOURNEY") { b.energy_corridor = planner::journey_preset(&j); }
            // SUBMOTIF_SOAK_RIDE=<BPM per transition> probes the tempo ride (default 0: constant master tempo)
            b.tempo_ride = std::env::var("SUBMOTIF_SOAK_RIDE").ok().and_then(|v| v.parse().ok()).unwrap_or(0.0);
            let r = planner::plan(&models, &b).unwrap();
            eprintln!("[probe] {m} min: {} cands {} expanded {} {} ms tracks {:?} mean play {:?} bars ending {:?} shared {:?}", r.status, r.candidates.len(), r.expanded_states, r.elapsed_ms,
                r.candidates.first().map(|c| c.steps.len()), r.candidates.first().map(|c| c.mean_play_bars.round()), r.candidates.first().map(|c| c.ending), r.candidates.get(1).map(|c| c.shared_with_first));
            if let Some(c) = r.candidates.first() {
                eprintln!("[probe]   candidate status {} issues {:?} master {:.2} -> {:.2} BPM, {} rate steps", c.status, c.issues.iter().map(|i| i.code).collect::<Vec<_>>(), c.master_bpm, c.end_master_bpm, c.schedule.segments.iter().map(|g| g.rate_steps.len()).sum::<usize>());
                eprintln!("[probe]   steps (entry, exit, overlap, recipe): {:?}", c.steps.iter().map(|s| (s.entry_bar, s.junction.map(|j| (j.exit_bar, j.overlap_bars, j.recipe)))).collect::<Vec<_>>());
            }
        }
    }
    let t2 = Instant::now();
    let r = planner::plan(&models, &brief).unwrap();
    eprintln!("[soak] plan status {} candidates {} expanded {} in {} ms (wall {:.1}s) diag {:?}",
              r.status, r.candidates.len(), r.expanded_states, r.elapsed_ms, t2.elapsed().as_secs_f64(), r.diagnostics);
    assert!(!r.candidates.is_empty(), "planner found no {minutes}-minute set");
    let c = &r.candidates[0];
    eprintln!("[soak] candidate: {} tracks, {:.1} min, score {:.3}", c.steps.len(), c.duration_s / 60.0, c.score);
    assert!((c.duration_s - brief.duration_s).abs() <= brief.tolerance_s + 1.0);

    let d = db.lock().unwrap();
    let (pid, base) = project::create(&d, "Soak", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let snap = project::snapshot_from_candidate(&empty, c, &models, &brief);
    project::commit(&d, &pid, Some(&base), &snap, "planner", "soak").unwrap();
    drop(d);

    let wav = dir.join("soak.wav");
    let rss_before = peak_rss_mb();
    let t3 = Instant::now();
    let rr = project::render_wav(&db, &snap, &models, &wav, &|_| {}, &|| false).unwrap();
    let secs = t3.elapsed().as_secs_f64();
    let set_s = rr.frames as f64 / 48000.0;
    eprintln!("[soak] render {:.1} min in {:.1}s ({:.1}x realtime) peak {:.2} dBFS clipped {} nonfinite {} status {} issues {:?}",
              set_s / 60.0, secs, set_s / secs, rr.peak_dbfs, rr.clipped_samples, rr.nonfinite_samples, rr.status, rr.issues);
    eprintln!("[soak] peak RSS before render {rss_before:.0} MB, after {:.0} MB; WAV {:.0} MB", peak_rss_mb(),
              std::fs::metadata(&wav).unwrap().len() as f64 / 1e6);
    for p in &snap.placements { if rr.clipped_samples > 0 { eprintln!("[soak]   {:>7.1}s {:<16} {:?} rate {:.4}", p.start_s, p.title, p.junction.map(|j| (j.recipe, j.exit_bar, j.entry_bar, j.overlap_bars)), p.rate); } }
    assert_eq!(rr.frames as i64, snap.duration_frames, "exact output length (no drift in frame accounting)");
    assert_eq!(rr.nonfinite_samples, 0);
    assert_eq!(rr.clipped_samples, 0);
    assert_eq!(rr.status, "full_render_verified");

    // gap scan over the file in 0.5 s windows, streaming (never load 2 h of audio at once)
    use std::io::{Read, Seek, SeekFrom};
    let mut f = std::fs::File::open(&wav).unwrap();
    f.seek(SeekFrom::Start(44)).unwrap();
    let win = 24000 * 2 * 3;
    let mut buf = vec![0u8; win];
    let (mut k, mut worst, mut worst_at) = (0usize, f64::INFINITY, 0.0);
    let last_ok = (rr.frames as usize / 24000).saturating_sub(4);  // final track's own release tail
    while k < last_ok {
        let n = f.read(&mut buf).unwrap();
        if n < win { break; }
        let mut e = 0.0;
        for s in buf.chunks_exact(3) { let v = ((s[0] as i32) << 8 | (s[1] as i32) << 16 | (s[2] as i32) << 24) >> 8; let x = v as f64 / 8388608.0; e += x * x; }
        let db = 10.0 * (e / (win / 3) as f64 + 1e-20).log10();
        if db < worst { worst = db; worst_at = k as f64 * 0.5; }
        k += 1;
    }
    eprintln!("[soak] quietest 0.5 s window {worst:.1} dB at {:.1} min", worst_at / 60.0);
    assert!(worst > -45.0, "gap in rendered set");
    std::fs::remove_dir_all(&dir).ok();
}
