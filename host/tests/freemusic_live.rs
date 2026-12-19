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

/// Search → smallest playable result → download → import → analyse → decode.
fn search_and_play(provider: &str, query: &str) {
    let r = freemusic::search(provider, query, None).unwrap_or_else(|e| panic!("{provider} search: {} ({})", e.message, e.code));
    let playable: Vec<_> = r.tracks.iter().filter(|t| !t.link_only).collect();
    eprintln!("{provider} '{query}': {} tracks ({} playable, {} link only), {} skipped (unrecognised licence)", r.tracks.len(), playable.len(), r.tracks.len() - playable.len(), r.skipped_unlicensed);
    let t = playable.iter().filter(|t| t.duration_s.is_some_and(|d| d >= 20.0)).min_by(|a, b| a.duration_s.partial_cmp(&b.duration_s).unwrap()).expect("a playable track");
    let t = freemusic::validate(t).unwrap();
    eprintln!("downloading {} by {} ({:?} s, {}) from {}", t.title, t.artist, t.duration_s, t.licence.name, t.download_url);
    let dir = std::env::temp_dir().join(format!("submotif-{provider}-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let file = freemusic::download(&t, &dir.join("free_music")).expect("download");
    eprintln!("downloaded {} bytes as {}", std::fs::metadata(&file).unwrap().len(), file.extension().unwrap().to_string_lossy());
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert_eq!(freemusic::source(&d, &added.asset_id).unwrap().unwrap().provider, provider);
    let pcm = Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode for a deck");
    assert!(pcm.frames() > 44_100 * 10);
}

#[test]
#[ignore]
fn live_audius() { search_and_play("audius", "cc by"); }

#[test]
#[ignore]
fn live_wikimedia_commons() { search_and_play("wikimedia_commons", "techno"); }

/// Download half of Wikimedia Commons on its own (the search API rate-limits shared addresses): a real
/// search entry captured on 19 Dec 2026 → parse → download from upload.wikimedia.org → import → analyse.
#[test]
#[ignore]
fn live_wikimedia_commons_download() {
    let v: serde_json::Value = serde_json::from_str(r#"{"query":{"pages":[{"pageid":1,"index":1,"title":"File:Techno Cowboy (Antti Luode).mp3","imageinfo":[{"size":3301843,"duration":164.8849,
      "url":"https://upload.wikimedia.org/wikipedia/commons/e/e8/Techno_Cowboy_%28Antti_Luode%29.mp3","descriptionurl":"https://commons.wikimedia.org/wiki/File:Techno_Cowboy_(Antti_Luode).mp3","mime":"audio/mpeg",
      "extmetadata":{"LicenseUrl":{"value":"https://creativecommons.org/licenses/by/3.0"},"ObjectName":{"value":"Techno Cowboy (Antti Luode)"},"Artist":{"value":"Antti Luode"}}}]}]}}"#).unwrap();
    let t = freemusic::validate(&freemusic::parse_commons(&v).tracks[0]).unwrap();
    let dir = std::env::temp_dir().join(format!("submotif-wm-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let file = freemusic::download(&t, &dir.join("free_music")).expect("download from upload.wikimedia.org");
    eprintln!("downloaded {} bytes ({}, {})", std::fs::metadata(&file).unwrap().len(), t.title, t.licence.name);
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert!(Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode").frames() > 44_100 * 10);
}

/// Freesound with the user's API key. In a cloud session the key is a network secret for freesound.org and
/// the proxy replaces the placeholder; locally pass FREESOUND_API_KEY (never stored in the repo):
///   FREESOUND_API_KEY=<key|proxy-injected> cargo test --release --test freemusic_live -- --ignored --nocapture freesound
#[test]
#[ignore]
fn live_freesound() {
    let Ok(key) = std::env::var("FREESOUND_API_KEY") else { eprintln!("FREESOUND_API_KEY not set: skipped"); return };
    assert!(freemusic::search("freesound", "drum loop", None).is_err(), "no key → refused");
    let r = freemusic::search("freesound", "drum loop", Some(&key)).unwrap_or_else(|e| panic!("Freesound search: {} ({})", e.message, e.code));
    eprintln!("Freesound 'drum loop': {} sounds, {} skipped (unrecognised licence)", r.tracks.len(), r.skipped_unlicensed);
    eprintln!("licences: {:?}", r.tracks.iter().map(|t| t.licence.name.as_str()).collect::<std::collections::BTreeSet<_>>());
    let t = r.tracks.iter().filter(|t| t.duration_s.is_some_and(|d| d >= 12.0)).min_by(|a, b| a.duration_s.partial_cmp(&b.duration_s).unwrap()).expect("a loop of 12 s or more").clone();
    let t = freemusic::validate(&t).unwrap();
    eprintln!("downloading {} by {} ({:?} s, {}) from {}", t.title, t.artist, t.duration_s, t.licence.name, t.download_url);
    let dir = std::env::temp_dir().join(format!("submotif-freesound-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let file = freemusic::download(&t, &dir.join("free_music")).expect("preview download");
    eprintln!("downloaded {} bytes as {}", std::fs::metadata(&file).unwrap().len(), file.extension().unwrap().to_string_lossy());
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert_eq!(freemusic::source(&d, &added.asset_id).unwrap().unwrap().provider, "freesound");
    assert!(Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode").frames() > 44_100 * 5);
}

/// Europeana with an API key from the environment (Europeana's public demo key `api2demo` is meant for tests):
///   EUROPEANA_API_KEY=api2demo cargo test --release --test freemusic_live -- --ignored --nocapture europeana
#[test]
#[ignore]
fn live_europeana() {
    let Ok(key) = std::env::var("EUROPEANA_API_KEY") else { eprintln!("EUROPEANA_API_KEY not set: skipped"); return };
    assert!(freemusic::search("europeana", "jazz", None).is_err(), "no key → refused");
    let r = freemusic::search("europeana", "jazz", Some(&key)).unwrap_or_else(|e| panic!("Europeana search: {} ({})", e.message, e.code));
    let playable: Vec<_> = r.tracks.iter().filter(|t| !t.link_only).collect();
    eprintln!("Europeana 'jazz': {} items ({} direct files, {} page only), {} skipped (not openly licensed)", r.tracks.len(), playable.len(), r.tracks.len() - playable.len(), r.skipped_unlicensed);
    let dir = std::env::temp_dir().join(format!("submotif-europeana-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    // archives vary: take the first item whose archive answers with audio
    let (t, file) = playable.iter().take(6).find_map(|t| {
        let t = freemusic::validate(t).ok()?;
        match freemusic::download(&t, &dir.join("free_music")) { Ok(f) => Some((t, f)), Err(e) => { eprintln!("  skipped {}: {}", t.download_url, e.message); None } }
    }).expect("one archive file downloads");
    eprintln!("downloaded {} ({}, {}) {} bytes from {}", t.title, t.artist, t.licence.name, std::fs::metadata(&file).unwrap().len(), t.download_url);
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert!(Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode").frames() > 44_100 * 10);
}

/// Funkwhale on a public pod (anonymous). FUNKWHALE_POD defaults to open.audio.
///   cargo test --release --test freemusic_live -- --ignored --nocapture funkwhale
#[test]
#[ignore]
fn live_funkwhale() {
    let pod = std::env::var("FUNKWHALE_POD").unwrap_or_else(|_| "open.audio".into());
    let r = freemusic::search("funkwhale", "ambient", Some(&pod)).unwrap_or_else(|e| panic!("Funkwhale search: {} ({})", e.message, e.code));
    let mut playable: Vec<_> = r.tracks.iter().filter(|t| !t.link_only && t.duration_s.is_some_and(|d| d >= 20.0)).collect();
    eprintln!("Funkwhale {pod} 'ambient': {} tracks ({} playable ≥ 20 s), {} skipped (no recognised licence)", r.tracks.len(), playable.len(), r.skipped_unlicensed);
    eprintln!("licences: {:?}", r.tracks.iter().map(|t| t.licence.name.as_str()).collect::<std::collections::BTreeSet<_>>());
    playable.sort_by(|a, b| a.duration_s.partial_cmp(&b.duration_s).unwrap());
    let dir = std::env::temp_dir().join(format!("submotif-funkwhale-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let (t, file) = playable.iter().take(4).find_map(|t| {
        let t = freemusic::validate(t).ok()?;
        match freemusic::download(&t, &dir.join("free_music")) { Ok(f) => Some((t, f)), Err(e) => { eprintln!("  skipped {}: {}", t.title, e.message); None } }
    }).expect("one track downloads");
    eprintln!("downloaded {} ({}, {}) {} bytes as {} from {}", t.title, t.artist, t.licence.name, std::fs::metadata(&file).unwrap().len(), file.extension().unwrap().to_string_lossy(), t.download_url);
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert!(Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode").frames() > 44_100 * 10);
    // an Opus/Ogg upload requested as MP3 (the pod transcodes, or the file signature refuses it)
    let opus = r.tracks.iter().chain(freemusic::search("funkwhale", "remix", Some(&pod)).unwrap().tracks.iter())
        .find(|t| !t.link_only && t.download_url.contains("to=mp3")).cloned();
    match opus {
        Some(t) => {
            let t = freemusic::validate(&t).unwrap();
            let f = freemusic::download(&t, &dir.join("free_music")).expect("transcoded download");
            eprintln!("transcoded: {} → {} bytes as {}", t.title, std::fs::metadata(&f).unwrap().len(), f.extension().unwrap().to_string_lossy());
            assert_eq!(f.extension().unwrap(), "mp3");
        }
        None => eprintln!("no Opus/Ogg upload among the results: transcoding not exercised"),
    }
}

/// Dogmazic with the user's API key. In a cloud session the key is a network secret for play.dogmazic.net and
/// the proxy replaces the placeholder; locally pass the key itself (never stored in the repo):
///   DOGMAZIC_API_KEY=<key|proxy-injected> cargo test --release --test freemusic_live -- --ignored --nocapture dogmazic
#[test]
#[ignore]
fn live_dogmazic() {
    let Ok(key) = std::env::var("DOGMAZIC_API_KEY") else { eprintln!("DOGMAZIC_API_KEY not set: skipped"); return };
    assert!(freemusic::search("dogmazic", "electro", None).is_err(), "no key → refused");
    let r = freemusic::search("dogmazic", "electro", Some(&key)).unwrap_or_else(|e| panic!("Dogmazic search: {} ({})", e.message, e.code));
    eprintln!("Dogmazic 'electro': {} songs, {} skipped (no recognised licence)", r.tracks.len(), r.skipped_unlicensed);
    eprintln!("licences: {:?} · formats: {:?}", r.tracks.iter().map(|t| t.licence.name.as_str()).collect::<std::collections::BTreeSet<_>>(), r.tracks.iter().map(|t| t.format.as_str()).collect::<std::collections::BTreeSet<_>>());
    let mut ts: Vec<_> = r.tracks.iter().filter(|t| t.duration_s.is_some_and(|d| d >= 30.0)).collect();
    ts.sort_by(|a, b| a.duration_s.partial_cmp(&b.duration_s).unwrap());
    let t = freemusic::validate(ts.first().expect("a song of 30 s or more")).unwrap();
    let dir = std::env::temp_dir().join(format!("submotif-dogmazic-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let file = freemusic::download_auth(&t, &dir.join("free_music"), Some(&format!("Bearer {key}"))).expect("download with the key");
    eprintln!("downloaded {} by {} ({}) {} bytes as {}", t.title, t.artist, t.licence.name, std::fs::metadata(&file).unwrap().len(), file.extension().unwrap().to_string_lossy());
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let d = db.lock().unwrap();
    let s = library::track_summary(&d, &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    assert!(Pcm::decode(&library::verified_path(&d, &added.asset_id).unwrap().to_string_lossy(), 0.0).expect("decode").frames() > 44_100 * 10);
}

/// Genre browsing: techno on Netlabels (download + analyse one track), Funkwhale and Jamendo (counts).
///   [JAMENDO_CLIENT_ID=…] cargo test --release --test freemusic_live -- --ignored --nocapture techno
#[test]
#[ignore]
fn live_techno_by_genre() {
    let r = freemusic::search_genre("netlabels", "techno", None).unwrap_or_else(|e| panic!("Netlabels: {}", e.message));
    eprintln!("Netlabels techno: {} releases, {} skipped (no recognised licence)", r.releases.len(), r.skipped_unlicensed);
    for x in r.releases.iter().take(5) { eprintln!("  {} — {} ({})", x.artist, x.title, x.licence.name); }
    let dir = std::env::temp_dir().join(format!("submotif-techno-{}", submotif_host::util::new_id()));
    let db = Db::open(&dir.join("data")).unwrap();
    let (t, file) = r.releases.iter().take(6).find_map(|rel| {
        let mut ts = freemusic::release_tracks("internet_archive", &rel.id).ok()?;
        ts.retain(|t| t.duration_s.is_some_and(|d| d >= 60.0) && t.bytes.is_some_and(|b| b < 25_000_000));
        ts.sort_by_key(|t| t.bytes);
        let t = freemusic::validate(ts.first()?).ok()?;
        freemusic::download(&t, &dir.join("free_music")).ok().map(|f| (t, f))
    }).expect("one techno track downloads");
    eprintln!("downloaded {} by {} ({}) {} bytes", t.title, t.artist, t.licence.name, std::fs::metadata(&file).unwrap().len());
    let added = freemusic::import_downloaded(&db, &t, &file).expect("import");
    let db = Mutex::new(db);
    analysis::analyze_asset(&db, &added.asset_id, None).expect("analysis");
    let s = library::track_summary(&db.lock().unwrap(), &added.asset_id).unwrap();
    eprintln!("analysed: status {} · {:?} BPM · {:?} s", s.status, s.bpm, s.duration_s);
    assert_eq!(s.status, "ready");
    let fw = freemusic::search_genre("funkwhale", "techno", Some("open.audio")).expect("Funkwhale tag");
    eprintln!("Funkwhale open.audio tag techno: {} licensed tracks ({} skipped)", fw.tracks.len(), fw.skipped_unlicensed);
    if let Ok(id) = std::env::var("JAMENDO_CLIENT_ID") {
        let j = freemusic::search_genre("jamendo", "techno", Some(&id)).expect("Jamendo tag");
        eprintln!("Jamendo tag techno: {} tracks", j.tracks.len());
        assert!(!j.tracks.is_empty());
    }
}
