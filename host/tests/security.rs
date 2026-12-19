//! SEC01 / SEC02 (VALIDATION/TEST_PLAN.md): hostile files and invalid values are rejected in a bounded
//! way — no panic, no path escape, no hang — and the library stays usable afterwards.
mod common;
use common::fixture_tool;
use std::io::Write;

use std::sync::Mutex;
use submotif_host::{analysis, db::Db, engine::Pcm, library, live::{Live, Transport}, midi, project};


/// Deterministic pseudo-random bytes (no extra dependency).
fn noise(n: usize, seed: u64) -> Vec<u8> {
    let mut x = seed | 1;
    (0..n).map(|_| { x ^= x << 13; x ^= x >> 7; x ^= x << 17; (x >> 24) as u8 }).collect()
}

#[test]
fn sec01_hostile_files_are_rejected_cleanly() {
    let dir = std::env::temp_dir().join(format!("submotif-sec-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    let outside = dir.join("outside");
    std::fs::create_dir_all(music.join(".hidden")).unwrap();
    std::fs::create_dir_all(&outside).unwrap();
    // one good file (so we can prove the library stays usable)
    let good = music.join("Good - Track.wav");
    assert!(std::process::Command::new(fixture_tool()).arg(&good).args(["--layout", "intro:8,groove:16,outro:8"]).stdout(std::process::Stdio::null()).status().unwrap().success());
    std::fs::remove_file(music.join("Good - Track.wav.truth.json")).ok();
    let good_bytes = std::fs::read(&good).unwrap();
    // garbage with audio extensions
    std::fs::write(music.join("noise.wav"), noise(200_000, 1)).unwrap();
    std::fs::write(music.join("noise.mp3"), noise(50_000, 2)).unwrap();
    std::fs::write(music.join("noise.flac"), noise(10_000, 3)).unwrap();
    std::fs::write(music.join("empty.aiff"), b"").unwrap();
    // truncated real WAV (header promises far more data than exists)
    std::fs::write(music.join("truncated.wav"), &good_bytes[..good_bytes.len() / 5]).unwrap();
    // RIFF header lying about a 4 GB data chunk
    let mut lie = good_bytes[..44].to_vec();
    lie[40..44].copy_from_slice(&u32::MAX.to_le_bytes());
    lie.extend_from_slice(&noise(4096, 4));
    std::fs::write(music.join("lying-header.wav"), lie).unwrap();
    // valid header, zero frames
    let mut zero = good_bytes[..44].to_vec();
    zero[40..44].copy_from_slice(&0u32.to_le_bytes());
    std::fs::write(music.join("zero-frames.wav"), zero).unwrap();
    // things import must not follow or read
    std::fs::write(outside.join("secret.wav"), &good_bytes).unwrap();
    #[cfg(unix)] {
        std::os::unix::fs::symlink(outside.join("secret.wav"), music.join("link-out.wav")).unwrap();
        std::os::unix::fs::symlink(&music, music.join("loop")).unwrap();
    }
    std::fs::write(music.join(".hidden").join("hidden.wav"), &good_bytes).unwrap();
    std::fs::write(music.join("notes.txt"), b"not audio").unwrap();
    let long_name = format!("{}.wav", "ä".repeat(80));
    std::fs::File::create(music.join(&long_name)).unwrap().write_all(&noise(1000, 5)).unwrap();

    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    eprintln!("import: scanned {} added {} unsupported {} errors {:?}", rep.scanned, rep.added.len(), rep.unsupported, rep.errors);
    assert_eq!(rep.unsupported, 1, "notes.txt only");
    assert!(rep.errors.iter().any(|e| e.contains("empty file")));
    let paths: Vec<String> = db.conn.prepare("SELECT path FROM asset_locations").unwrap()
        .query_map([], |r| r.get(0)).unwrap().flatten().collect();
    assert!(paths.iter().all(|p| p.starts_with(music.to_str().unwrap())), "nothing outside the chosen folder");
    assert!(!paths.iter().any(|p| p.contains("link-out") || p.contains(".hidden") || p.contains("/loop/")), "no symlinks or hidden folders: {paths:?}");

    let db = Mutex::new(db);
    let t = std::time::Instant::now();
    let mut failed = 0;
    for id in &rep.added {
        match analysis::analyze_asset(&db, id, None) { Ok(()) => {}, Err(e) => { failed += 1; assert!(!e.message.is_empty()); } }
    }
    eprintln!("analysis of {} hostile/valid files: {} failed cleanly in {:?}", rep.added.len(), failed, t.elapsed());
    assert!(t.elapsed().as_secs() < 120, "bounded time");
    let d = db.lock().unwrap();
    let tracks = library::list_tracks(&d, "").unwrap();
    for tr in &tracks { eprintln!("  {:<40} {:<8} {}", tr.title, tr.status, tr.error.clone().unwrap_or_default()); }
    let ok: Vec<_> = tracks.iter().filter(|t| t.status == "ready").collect();
    assert!(ok.iter().any(|t| t.title == "Track"), "the good file still analyses");
    for t in tracks.iter().filter(|t| t.title.contains("noise") || t.title == "lying-header" || t.title == "zero-frames") {
        assert_eq!(t.status, "failed", "{} must fail cleanly, not be accepted", t.title);
        assert!(t.error.as_deref().is_some_and(|e| !e.is_empty()));
    }
    drop(d);

    // decoder length cap (a long file cannot exhaust memory): 10 s cap on a ~1 min fixture
    let e = Pcm::decode(good.to_str().unwrap(), 10.0).err().expect("length cap must refuse");
    eprintln!("decode cap: {e}");
    // the analyser itself refuses a missing/unreadable path without hanging
    let r = analysis::run_analyzer(&music.join("does-not-exist.wav"), None, std::time::Duration::from_secs(20));
    assert!(r.as_ref().map(|v| v["status"] != "ok").unwrap_or(true), "missing file must not produce an analysis: {r:?}");
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn sec01_mutated_project_files_never_panic() {
    let dir = std::env::temp_dir().join(format!("submotif-sec-p-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir).unwrap();
    let base = r#"{"format":"submotif-project","schema":1,"exported_at":"x","engine":"x","assets":[],
      "snapshot":{"schema_version":1,"project_id":"p","name":"n","project_rate_hz":48000,"master_bpm":null,"brief":null,
      "placements":[{"id":"p0","asset_id":"a","sha256":"0000000000000000000000000000000000000000000000000000000000000000","grid_id":null,
      "analysis_id":null,"entry_bar":0,"junction":null,"rate":1.0,"title":"t","start_s":0.0}],"locks":[],
      "schedule":{"rate_hz":48000,"total_frames":10,"segments":[],"automation":[]},"duration_frames":10,"generator":null,"render_status":"x"}}"#;
    let bytes = base.as_bytes();
    let mut rejected = 0;
    for i in 0..3000u64 {
        let mut m = bytes.to_vec();
        let r = noise(8, i + 7);
        for k in 0..(1 + (r[0] % 4) as usize) {
            let pos = (u32::from_le_bytes([r[1], r[2], r[3], r[4]]) as usize + k * 31) % m.len();
            match r[5] % 3 { 0 => m[pos] = r[6], 1 => { m.remove(pos); } _ => m.insert(pos, b"{[\"0-9e:,}]"[r[7] as usize % 11]) }
        }
        let text = String::from_utf8_lossy(&m);
        if project::import_portable(&db, &text).is_err() { rejected += 1; }
    }
    eprintln!("3000 mutated project files: {rejected} rejected, none panicked");
    assert!(project::list(&db).unwrap().is_empty(), "no partial imports");
    assert!(project::import_portable(&db, &"x".repeat(17 * 1024 * 1024)).is_err(), "size cap");
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn sec02_invalid_values_from_ui_or_midi_are_denied() {
    // random MIDI bytes never panic and never produce an event from non-channel messages
    for i in 0..20_000u64 {
        let b = noise(1 + (i % 5) as usize, i + 99);
        if let Some(ev) = midi::parse(&b) { assert!(ev.channel < 16 && ev.number < 128 && ev.value < 128); }
    }
    let (mut live, _) = Live::start(-1, 2, 256);
    assert!(live.set_control("eq_lo", 0, f64::INFINITY).is_err());
    assert!(live.set_control("fader", 4, 1.0).is_err());
    assert!(live.set_control("../../etc", 0, 1.0).is_err());
    assert!(live.transport(9, Transport::Pause).is_err());
    assert!(live.transport(0, Transport::Rate { rate: f64::NAN }).is_err());
    assert!(live.transport(0, Transport::Seek { frame: f64::NEG_INFINITY }).is_err());
    assert!(live.transport(0, Transport::Loop { beats: f64::NAN }).is_err());
    // the engine is still healthy afterwards
    assert!(live.telemetry().is_some());
    live.stop();
}

#[test]
fn sec05_newer_library_is_refused_and_upgrades_keep_a_copy() {
    let dir = std::env::temp_dir().join(format!("submotif-sec-m-{}", submotif_host::util::new_id()));
    { let db = Db::open(&dir).unwrap(); db.conn.execute("INSERT INTO schema_migrations(version, applied_at, migration_hash) VALUES (99, 'x', 'x')", []).unwrap(); }
    let e = Db::open(&dir).err().expect("older app must refuse a newer library");
    assert_eq!(e.code, "unsupported");
    // an older library (schema 1) is copied before migrations 2-10 are applied
    let dir2 = std::env::temp_dir().join(format!("submotif-sec-m2-{}", submotif_host::util::new_id()));
    { let db = Db::open(&dir2).unwrap();
      db.conn.execute_batch("DROP TABLE asset_licences; DROP TABLE groove_takes; DROP TABLE music_jobs; DROP TABLE transfer_trials; DROP TABLE drum_marks; DROP TABLE derived_assets; DROP TABLE external_metadata; ALTER TABLE cues DROP COLUMN active; ALTER TABLE cues DROP COLUMN loop_end_frame; DELETE FROM schema_migrations WHERE version >= 2;").unwrap(); }
    let db2 = Db::open(&dir2).unwrap();
    let copies: Vec<_> = std::fs::read_dir(dir2.join("backups")).unwrap().flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
    assert!(copies.iter().any(|n| n.starts_with("pre-migrate-v1-")), "{copies:?}");
    assert!(db2.conn.query_row("SELECT COUNT(*) FROM external_metadata", [], |r| r.get::<_, i64>(0)).is_ok());
    assert!(db2.conn.query_row("SELECT COUNT(*) FROM derived_assets", [], |r| r.get::<_, i64>(0)).is_ok(), "migration 3 applied");
    assert!(db2.conn.query_row("SELECT COUNT(loop_end_frame) FROM cues", [], |r| r.get::<_, i64>(0)).is_ok(), "migration 4 applied");
    for t in ["asset_licences", "transfer_trials", "drum_marks", "music_jobs", "groove_takes"] {
        assert!(db2.conn.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).is_ok(), "{t} created by the migrations");
    }
    // a Talk-line beta library at schema 7 (music_jobs before its columns, no licences or drum marks) converges too
    let dir3 = std::env::temp_dir().join(format!("submotif-sec-m3-{}", submotif_host::util::new_id()));
    { let db = Db::open(&dir3).unwrap();
      db.conn.execute_batch("DROP TABLE asset_licences; DROP TABLE drum_marks; ALTER TABLE music_jobs DROP COLUMN instruction; ALTER TABLE music_jobs DROP COLUMN editable; DELETE FROM schema_migrations WHERE version >= 8;").unwrap(); }
    let db3 = Db::open(&dir3).unwrap();
    for t in ["asset_licences", "drum_marks"] { assert!(db3.conn.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).is_ok(), "{t}"); }
    assert!(db3.conn.prepare("SELECT editable, parent_id, instruction FROM music_jobs").is_ok(), "music_jobs columns restored");
    std::fs::remove_dir_all(&dir3).ok();
    std::fs::remove_dir_all(&dir2).ok();
    std::fs::remove_dir_all(&dir).ok();
}
