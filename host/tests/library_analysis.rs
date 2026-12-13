//! Integration: import synthetic audio, analyse with the real worker, correct grid.
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, engine::Pcm, library};

fn click_track(path: &std::path::Path, bpm: f64, seconds: f64, rate: u32, offset: f64) {
    let n = (seconds * rate as f64) as usize;
    let mut v = vec![0f32; n * 2];
    let period = 60.0 * rate as f64 / bpm;
    let mut b = 0;
    loop {
        let at = (offset + b as f64 * period).round() as usize;
        if at >= n { break; }
        for k in 0..(rate as usize / 5) {
            if at + k >= n { break; }
            let t = k as f64 / rate as f64;
            let s = ((2.0 * std::f64::consts::PI * (50.0 + 70.0 * (-t * 30.0).exp()) * t).sin() * (-t * 9.0).exp() * 0.8) as f32;
            v[(at + k) * 2] += s;
            v[(at + k) * 2 + 1] += s;
        }
        b += 1;
    }
    Pcm::from_interleaved(&v, rate).write_wav(path.to_str().unwrap(), 24).unwrap();
}

#[test]
fn import_analyse_correct() {
    let dir = std::env::temp_dir().join(format!("submotif-test-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    click_track(&music.join("Test Artist - Clicks 126.wav"), 126.0, 60.0, 44100, 3000.0);
    std::fs::write(music.join("notes.txt"), b"not audio").unwrap();
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    assert_eq!(rep.added.len(), 1);
    assert_eq!(rep.unsupported, 1);
    // re-import is idempotent (exact identity)
    let rep2 = library::import_path(&db, &music).unwrap();
    assert_eq!(rep2.added.len(), 0);
    assert_eq!(rep2.duplicates.len(), 1);
    let id = rep.added[0].clone();
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &id, None).expect("analysis");
    let d = db.lock().unwrap();
    let t = library::track_summary(&d, &id).unwrap();
    assert_eq!(t.status, "ready");
    assert_eq!(t.artist.as_deref(), Some("Test Artist"));
    let bpm = t.bpm.unwrap();
    assert!((bpm - 126.0).abs() < 0.01, "bpm {bpm}");
    let g = analysis::head_grid(&d, &id).unwrap().unwrap();
    assert_eq!(g.status, "estimated");
    let detail = analysis::track_detail(&d, &id).unwrap();
    assert!(detail.waveform["bins"].as_f64().unwrap() > 1000.0);
    // user hot cue is protected and survives re-analysis
    let hc = analysis::set_hotcue(&d, &id, 0, 3000.0).unwrap();
    drop(d);
    let g2 = analysis::correct_grid(&db, &id, &g.id, analysis::GridOp::Shift { frames: 441.0 }).unwrap();
    assert_eq!(g2.status, "user_verified");
    assert!((g2.first_beat_frame.unwrap() - (g.first_beat_frame.unwrap() + 441.0)).abs() < 1e-3);
    // stale base revision is rejected (CAS)
    assert!(analysis::correct_grid(&db, &id, &g.id, analysis::GridOp::Double).is_err());
    let d = db.lock().unwrap();
    let cues = analysis::cues(&d, &id).unwrap();
    let kept = cues.iter().find(|c| c.id == hc.id).expect("user cue kept");
    assert_eq!(kept.frame, 3000.0);
    assert!(kept.protected);
    drop(d);
    // re-analysis keeps the user grid authoritative
    analysis::analyze_asset(&db, &id, None).unwrap();
    let d = db.lock().unwrap();
    let g3 = analysis::head_grid(&d, &id).unwrap().unwrap();
    assert_eq!(g3.status, "user_verified");
    assert!((g3.first_beat_frame.unwrap() - g2.first_beat_frame.unwrap()).abs() < 1e-3);
    drop(d);
    std::fs::remove_dir_all(&dir).ok();
}
