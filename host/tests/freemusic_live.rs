//! Opt-in, network: search the real free libraries, download one openly licensed track, import it, analyse
//! it with the real worker and decode it for a deck. Run with:
//!   cargo test --release --test freemusic_live -- --ignored --nocapture
use std::sync::Mutex;
use submotif_host::{analysis, db::Db, engine::Pcm, freemusic, library};

#[test]
#[ignore]
fn live_search_download_import_play() {
    let dir = std::env::temp_dir().join(format!("submotif-free-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();

    let cc = freemusic::search("ccmixter", "piano", None).expect("ccMixter search");
    eprintln!("ccMixter: {} tracks, {} skipped (unrecognised licence)", cc.tracks.len(), cc.skipped_unlicensed);
    assert!(!cc.tracks.is_empty());

    let ia = freemusic::search("internet_archive", "techno", None).expect("Internet Archive search");
    eprintln!("Internet Archive: {} releases, {} skipped", ia.releases.len(), ia.skipped_unlicensed);
    let rel = ia.releases.first().expect("a licensed release");
    let tracks = freemusic::release_tracks("internet_archive", &rel.id).expect("item tracks");
    eprintln!("{} — {} tracks, licence {}", rel.title, tracks.len(), rel.licence.name);

    // the smallest MP3 offered, to keep the download short
    let t = cc.tracks.iter().chain(tracks.iter()).filter(|t| t.format == "mp3" && t.bytes.is_some_and(|b| b < 15_000_000))
        .min_by_key(|t| t.bytes).expect("a small MP3").clone();
    let t = freemusic::validate(&t).unwrap();
    eprintln!("downloading {} by {} ({:?} bytes, {}) from {}", t.title, t.artist, t.bytes, t.licence.name, t.download_url);
    let file = freemusic::download(&t, &dir.join("free_music")).expect("download");
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    assert!(!added.already_in_library);
    let src = freemusic::source(&db, &added.asset_id).unwrap().expect("provenance");
    assert_eq!(src.licence.name, t.licence.name);
    let credits = freemusic::credits(&db, &[added.asset_id.as_str()]).unwrap();
    eprintln!("{credits}");
    assert!(credits.contains(&t.title));

    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert_eq!(s.title, t.title);
    let pcm = Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode for a deck");
    assert!(pcm.frames() > 44_100 * 10);
}

/// Jamendo with the user's own client ID, passed only through the environment (never stored in the repo):
///   JAMENDO_CLIENT_ID=<id> cargo test --release --test freemusic_live -- --ignored --nocapture jamendo
#[test]
#[ignore]
fn live_jamendo_search_download_import_play() {
    let Ok(id) = std::env::var("JAMENDO_CLIENT_ID") else { eprintln!("JAMENDO_CLIENT_ID not set: skipped"); return };
    assert!(freemusic::search("jamendo", "techno", None).is_err(), "no client ID → refused");
    let r = freemusic::search("jamendo", "techno", Some(&id)).expect("Jamendo search");
    eprintln!("Jamendo: {} tracks, {} skipped (unrecognised licence)", r.tracks.len(), r.skipped_unlicensed);
    let t = r.tracks.iter().min_by(|a, b| a.duration_s.partial_cmp(&b.duration_s).unwrap()).expect("a downloadable track").clone();
    let t = freemusic::validate(&t).unwrap();
    eprintln!("downloading {} by {} ({:?} s, {}) from {}", t.title, t.artist, t.duration_s, t.licence.name, t.download_url);
    let dir = std::env::temp_dir().join(format!("submotif-jamendo-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let file = freemusic::download(&t, &dir.join("free_music")).expect("download (redirects stay on jamendo.com)");
    eprintln!("downloaded {} bytes", std::fs::metadata(&file).unwrap().len());
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert_eq!(freemusic::source(&d, &added.asset_id).unwrap().unwrap().provider, "jamendo");
    let pcm = Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode for a deck");
    assert!(pcm.frames() > 44_100 * 10);
}
