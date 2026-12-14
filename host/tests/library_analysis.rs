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
    let hc = analysis::set_hotcue(&d, &id, 0, 3000.0, None).unwrap();
    // MEMORY stores a slot-less user cue once per position
    let m1 = analysis::add_memory_cue(&d, &id, 9000.0, None).unwrap();
    let m2 = analysis::add_memory_cue(&d, &id, 9010.0, None).unwrap();
    assert_eq!(m1.id, m2.id, "same position stores one memory cue");
    assert_eq!(m1.role, "memory");
    assert!(m1.hotcue_slot.is_none());
    assert!(analysis::add_memory_cue(&d, &id, -1.0, None).is_err());
    // saved loops keep their length; a loop at a cue's position is a separate memory entry
    let ml = analysis::add_memory_cue(&d, &id, 9000.0, Some(21000.0)).unwrap();
    assert_ne!(ml.id, m1.id);
    let hl = analysis::set_hotcue(&d, &id, 1, 4000.0, Some(16000.0)).unwrap();
    assert!(analysis::set_hotcue(&d, &id, 2, 4000.0, Some(4001.0)).is_err(), "loop end must follow the cue");
    let stored = analysis::cues(&d, &id).unwrap();
    assert_eq!(stored.iter().find(|c| c.id == hl.id).unwrap().loop_end_frame, Some(16000.0));
    assert_eq!(stored.iter().find(|c| c.id == ml.id).unwrap().loop_end_frame, Some(21000.0));
    assert_eq!(stored.iter().find(|c| c.id == m1.id).unwrap().loop_end_frame, None);
    // ACTIVE LOOP flag: only on saved loops, stored with the cue
    analysis::set_cue_active(&d, &ml.id, true).unwrap();
    assert!(analysis::set_cue_active(&d, &m1.id, true).is_err(), "a plain cue cannot be an active loop");
    assert!(analysis::cues(&d, &id).unwrap().iter().find(|c| c.id == ml.id).unwrap().active);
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
    // analysis v2: the bundled analyser version matches the host constant, so nothing is outdated
    { let d = db.lock().unwrap();
      assert!(analysis::outdated_analyses(&d).unwrap().is_empty(), "fresh analyses are current");
      d.conn.execute("UPDATE analysis_revisions SET analyzer='submotif-analyze 0.1.0'", []).unwrap();
      assert_eq!(analysis::outdated_analyses(&d).unwrap().len(), 1, "old analyses are found for re-analysis");
      let m = submotif_host::features::TrackModel::load_all_ready(&d).unwrap();
      let gr = m[0].groove.as_ref().expect("groove parsed");
      assert!(gr.recurrence.iter().cloned().fold(0.0, f64::max) > 0.8 && m[0].bars.bark_db.len() == m[0].bars.start_frame.len());
    }
    analysis::analyze_asset(&db, &id, None).unwrap();
    assert!(analysis::outdated_analyses(&db.lock().unwrap()).unwrap().is_empty(), "re-analysis brings it current");
    // DB03: verified backup, then a destructive change, then restore (with an automatic safety copy)
    let mut d = db.into_inner().unwrap();
    let bak = dir.join("backup.sqlite");
    let info = d.backup_to(&bak).unwrap();
    assert!(info.assets >= 1 && info.schema_version >= 1, "{info:?}");
    let crates_before = library::list_crates(&d).unwrap().len();
    library::create_crate(&d, "added after backup").unwrap();
    submotif_host::project::create(&d, "after backup", 48000).unwrap();
    assert_eq!(library::list_crates(&d).unwrap().len(), crates_before + 1);
    let rep = d.restore_from(&bak).unwrap();
    eprintln!("restore: {rep:?}");
    assert_eq!(library::list_crates(&d).unwrap().len(), crates_before, "state returns to the backup");
    assert_eq!(rep.projects, info.projects);
    assert_eq!(rep.missing_waveforms, 0);
    assert!(std::path::Path::new(&rep.safety_backup).exists());
    // the safety copy holds the pre-restore state, so the restore itself can be undone
    let rep2 = d.restore_from(std::path::Path::new(&rep.safety_backup)).unwrap();
    assert_eq!(library::list_crates(&d).unwrap().len(), crates_before + 1);
    assert_eq!(rep2.projects, info.projects + 1);
    // refusals: not a database, a newer schema, the live file itself
    let junk = dir.join("junk.sqlite");
    std::fs::write(&junk, b"definitely not sqlite").unwrap();
    assert!(d.restore_from(&junk).is_err());
    let newer = dir.join("newer.sqlite");
    d.backup_to(&newer).unwrap();
    { let c = rusqlite::Connection::open(&newer).unwrap(); c.execute("INSERT INTO schema_migrations(version, applied_at, migration_hash) VALUES (999, 'x', 'x')", []).unwrap(); }
    assert_eq!(d.restore_from(&newer).unwrap_err().code, "unsupported");
    assert!(d.restore_from(&dir.join("data").join("library.sqlite")).is_err());
    assert_eq!(library::list_crates(&d).unwrap().len(), crates_before + 1, "refused restores change nothing");
    // missing waveform blobs degrade to "no waveform", the track stays usable
    std::fs::remove_dir_all(dir.join("data").join("blobs")).unwrap();
    std::fs::create_dir_all(dir.join("data").join("blobs")).unwrap();
    let rep3 = d.restore_from(&bak).unwrap();
    assert!(rep3.missing_waveforms >= 1);
    let id = library::list_tracks(&d, "").unwrap()[0].id.clone();
    let td = analysis::track_detail(&d, &id).unwrap();
    assert!(td.waveform.is_null() && td.grid.is_some());
    std::fs::remove_dir_all(&dir).ok();
}
