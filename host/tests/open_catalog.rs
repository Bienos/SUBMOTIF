//! Open-licence catalogue import (ADR-076) against a local stand-in server: search, per-item licence check, redirects,
//! size check, 429 handling, default-deny, licence lineage on the asset, credits in the cue sheet, M3U, portable project
//! and the file next to a render. The real Internet Archive and ccMixter are NOT contacted here (see the ignored live
//! test in tests/open_catalog_live.rs). Requires engine/build/sm_fixture.
mod common;
use common::fixture_tool;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use submotif_host::opencatalog::{self as oc, Client};
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner, project};

type Log = Arc<Mutex<Vec<(String, Instant)>>>;

fn respond(s: &mut TcpStream, status: &str, headers: &[(&str, String)], body: &[u8]) {
    let mut h = format!("HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n", body.len());
    for (k, v) in headers { h.push_str(&format!("{k}: {v}\r\n")); }
    h.push_str("\r\n");
    let _ = s.write_all(h.as_bytes());
    let _ = s.write_all(body);
    let _ = s.shutdown(std::net::Shutdown::Write);
}

/// One stand-in server for both providers. Routes are listed in the test below.
fn serve(wav: Vec<u8>) -> (u16, Log) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let log: Log = Arc::new(Mutex::new(Vec::new()));
    let log2 = log.clone();
    std::thread::spawn(move || {
        let mut searches = 0;
        for st in l.incoming() {
            let Ok(mut s) = st else { continue };
            s.set_read_timeout(Some(Duration::from_secs(5))).ok();
            let mut buf = Vec::new();
            let mut chunk = [0u8; 2048];
            while !buf.windows(4).any(|w| w == b"\r\n\r\n") { match s.read(&mut chunk) { Ok(0) | Err(_) => break, Ok(n) => buf.extend_from_slice(&chunk[..n]) } }
            let head = String::from_utf8_lossy(&buf).to_string();
            let ua_ok = head.lines().any(|l| l.to_ascii_lowercase().starts_with("user-agent: submotif/"));
            let path = head.split_whitespace().nth(1).unwrap_or("").to_string();
            log2.lock().unwrap().push((format!("{}{}", if ua_ok { "" } else { "NO-UA " }, path), Instant::now()));
            let json = |v: serde_json::Value| v.to_string().into_bytes();
            let len = wav.len();
            if path.starts_with("/advancedsearch.php") {
                if path.contains("busy") { respond(&mut s, "429 Too Many Requests", &[("Retry-After", "120".into())], b""); continue }
                searches += 1;
                if searches == 1 { respond(&mut s, "429 Too Many Requests", &[("Retry-After", "1".into())], b""); continue }
                respond(&mut s, "200 OK", &[("Content-Type", "application/json".into())], &json(serde_json::json!({"response": {"docs": [
                    {"identifier": "open-1", "title": "Groove", "creator": "Maker", "licenseurl": "http://creativecommons.org/licenses/by/4.0/", "item_size": len},
                    {"identifier": "nc-1", "title": "Not for you", "creator": "Other", "licenseurl": "http://creativecommons.org/licenses/by-nc/4.0/"},
                    {"identifier": "pd-1", "title": "Old", "creator": "Someone", "licenseurl": "http://creativecommons.org/publicdomain/mark/1.0/"}]}})));
            } else if path == "/metadata/open-1" {
                respond(&mut s, "200 OK", &[], &json(serde_json::json!({"metadata": {"identifier": "open-1", "title": "Groove", "creator": "Maker", "licenseurl": "http://creativecommons.org/licenses/by-sa/4.0/"},
                    "files": [{"name": "Groove.wav", "source": "original", "format": "WAVE", "size": len.to_string()},
                              {"name": "short.wav", "source": "original", "format": "WAVE", "size": (len + 1).to_string()},
                              {"name": "redir.wav", "source": "original", "format": "WAVE", "size": len.to_string()},
                              {"name": "evil.wav", "source": "original", "format": "WAVE", "size": len.to_string()}]})));
            } else if path == "/metadata/nc-1" {
                respond(&mut s, "200 OK", &[], &json(serde_json::json!({"metadata": {"identifier": "nc-1", "title": "x", "licenseurl": "http://creativecommons.org/licenses/by-nc/4.0/"}, "files": [{"name": "a.wav", "size": "1"}]})));
            } else if path == "/download/open-1/Groove.wav" || path == "/download/open-1/short.wav" {
                respond(&mut s, "200 OK", &[], &wav);
            } else if path == "/download/open-1/redir.wav" {
                respond(&mut s, "302 Found", &[("Location", "/download/open-1/Groove.wav".into())], b"");
            } else if path == "/download/open-1/evil.wav" {
                respond(&mut s, "302 Found", &[("Location", format!("http://localhost:{port}/download/open-1/Groove.wav"))], b"");
            } else if path.starts_with("/api/query") {
                respond(&mut s, "200 OK", &[], &json(serde_json::json!([
                    {"upload_id": 101, "upload_name": "Mixed", "user_name": "maker", "user_real_name": "Mak Er", "license_url": "http://creativecommons.org/licenses/by/3.0/", "file_page_url": "http://ccmixter.org/files/maker/101",
                     "files": [{"file_name": "Mixed.wav", "download_url": format!("http://127.0.0.1:{port}/download/open-1/Groove.wav"), "file_rawsize": len}]},
                    {"upload_id": 102, "upload_name": "NC", "user_name": "x", "license_url": "http://creativecommons.org/licenses/by-nc/3.0/", "files": []}])));
            } else { respond(&mut s, "404 Not Found", &[], b"no"); }
        }
    });
    (port, log)
}

#[test]
fn open_licence_import_end_to_end() {
    let dir = std::env::temp_dir().join(format!("submotif-open-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let make = |dir: &std::path::Path, name: &str, a: &[&str]| {
        let out = dir.join(format!("{name}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(dir.join(format!("{name}.wav.truth.json"))).ok();
        out
    };
    for (n, a) in [("Fx - Alpha", ["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "1"]), ("Fx - Beta", ["--bpm", "127", "--root", "4", "--minor", "1", "--seed", "2"])] { make(&music, n, &a); }
    let served = make(&dir, "served", &["--bpm", "127", "--root", "9", "--minor", "1", "--seed", "21"]);
    let wav = std::fs::read(&served).unwrap();
    let (port, log) = serve(wav.clone());
    let client = Client::loopback(port);
    let db = Db::open(&dir.join("data")).unwrap();

    // default deny: nothing is requested while online services are off
    let e = oc::import(&db, &client, false, oc::INTERNET_ARCHIVE, "open-1", "Groove.wav").unwrap_err();
    assert!(e.message.contains("online services are off") && log.lock().unwrap().is_empty(), "{}: {} requests", e.message, log.lock().unwrap().len());
    assert!(!submotif_host::providers::allowed("internet_archive", "open_licence_download", false));

    // search: the first answer is 429 with Retry-After 1; it is waited out, then only usable licences are listed
    let t = Instant::now();
    let r = client.search(oc::INTERNET_ARCHIVE, "dark ambient", 10).unwrap();
    assert!(t.elapsed() >= Duration::from_millis(900), "Retry-After honoured ({:?})", t.elapsed());
    assert_eq!(r.hits.iter().map(|h| h.item_id.as_str()).collect::<Vec<_>>(), ["open-1", "pd-1"]);
    assert_eq!(r.refused.iter().map(|x| x.1).sum::<usize>(), 1, "{:?}", r.refused);
    {
        let l = log.lock().unwrap();
        let s: Vec<_> = l.iter().filter(|(p, _)| p.contains("advancedsearch")).collect();
        assert_eq!(s.len(), 2);
        assert!(l.iter().all(|(p, _)| !p.starts_with("NO-UA")), "every request names the app: {:?}", l.iter().map(|x| &x.0).collect::<Vec<_>>());
        assert!(s[0].0.contains("collection%3Anetlabels") && s[0].0.contains("dark+AND+ambient") || s[0].0.contains("dark%20AND%20ambient"), "{}", s[0].0);
    }
    // a provider that asks for a long wait is reported, not slept on
    let t = Instant::now();
    let e = client.search(oc::INTERNET_ARCHIVE, "busy", 5).unwrap_err();
    assert!(t.elapsed() < Duration::from_secs(2) && e.message.contains("rate-limiting") && e.message.contains("120"), "{} ({:?})", e.message, t.elapsed());

    // the item's own licence decides, not the listing
    let e = client.item(oc::INTERNET_ARCHIVE, "nc-1").unwrap_err();
    assert!(e.message.contains("non-commercial"), "{}", e.message);
    assert!(client.item(oc::INTERNET_ARCHIVE, "../x").is_err());
    let item = client.item(oc::INTERNET_ARCHIVE, "open-1").unwrap();
    assert_eq!((item.hit.licence.id.as_str(), item.files.len()), ("cc-by-sa", 4));

    // downloads: a wrong size, a redirect outside the provider's hosts, and a redirect inside them
    let stage = dir.join("stage");
    for bad in ["short.wav", "evil.wav"] {
        let f = item.files.iter().find(|f| f.name == bad).unwrap();
        let e = client.download(oc::INTERNET_ARCHIVE, f, &stage, bad).unwrap_err();
        eprintln!("{bad}: {}", e.message);
        assert!(e.message.contains("expected") || e.message.contains("outside"), "{}", e.message);
    }
    assert!(std::fs::read_dir(&stage).map(|d| d.count() == 0).unwrap_or(true), "no partial or refused file is left behind");
    let ok = client.download(oc::INTERNET_ARCHIVE, item.files.iter().find(|f| f.name == "redir.wav").unwrap(), &stage, "via redirect").unwrap();
    assert_eq!(std::fs::read(&ok).unwrap(), wav);

    // import: analysed like any file; licence lineage, title and creator stored on the asset
    let imp = oc::import(&db, &client, true, oc::INTERNET_ARCHIVE, "open-1", "Groove.wav").unwrap();
    assert!(!imp.duplicate && imp.licence.label == "CC BY-SA 4.0");
    let path = std::path::PathBuf::from(&imp.path);
    assert!(path.starts_with(dir.join("data").join("open_catalog")), "{}", imp.path);
    let (title, artist): (String, Option<String>) = db.conn.query_row("SELECT title, artist FROM assets WHERE id=?1", [&imp.asset_id], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    assert_eq!((title.as_str(), artist.as_deref()), ("Groove", Some("Maker")));
    let lin = oc::lineage_of(&db, &imp.asset_id).unwrap();
    assert_eq!(lin.len(), 1);
    assert_eq!((lin[0].provider.as_str(), lin[0].item_id.as_str(), lin[0].licence.id.as_str()), ("internet_archive", "open-1", "cc-by-sa"));
    assert!(lin[0].page_url.ends_with("/details/open-1") || lin[0].page_url == "https://archive.org/details/open-1");
    // the same bytes again are recognised, not duplicated
    let again = oc::import(&db, &client, true, oc::INTERNET_ARCHIVE, "open-1", "Groove.wav").unwrap();
    assert!(again.duplicate && again.asset_id == imp.asset_id && oc::lineage_of(&db, &imp.asset_id).unwrap().len() == 1);

    // ccMixter shape through the same client
    let cc = client.search(oc::CCMIXTER, "groove", 5).unwrap();
    assert_eq!(cc.hits.iter().map(|h| (h.item_id.as_str(), h.licence.id.as_str())).collect::<Vec<_>>(), [("101", "cc-by")]);
    assert_eq!(cc.refused.iter().map(|x| x.1).sum::<usize>(), 1);
    let cci = client.item(oc::CCMIXTER, "101").unwrap();
    assert_eq!(cci.files.len(), 1);
    let ccp = client.download(oc::CCMIXTER, &cci.files[0], &stage, "cc mixed").unwrap();
    assert_eq!(std::fs::read(&ccp).unwrap(), wav);
    assert!(client.item(oc::CCMIXTER, "102").is_err(), "an NC upload is refused");

    // credits travel with the set: cue sheet, M3U, portable project and the file next to a render
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in rep.added.iter().chain([&imp.asset_id]) { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    assert_eq!(models.len(), 3);
    let brief: planner::Brief = serde_json::from_value(serde_json::json!({ "duration_s": 200.0, "tolerance_s": 60.0, "start": imp.asset_id, "alternatives": 1, "seed": 3 })).unwrap();
    let plan = planner::plan(&models, &brief).unwrap();
    let c = &plan.candidates[0];
    assert!(c.steps.iter().any(|s| s.asset_id == imp.asset_id));
    let d = db.lock().unwrap();
    let (pid, base) = project::create(&d, "Open", 48000).unwrap();
    let (_, empty) = project::head(&d, &pid).unwrap();
    let snap = project::snapshot_from_candidate(&empty, c, &models, &brief);
    project::commit(&d, &pid, Some(&base), &snap, "planner", "open").unwrap();
    let cue = project::cue_sheet_with_credits(&d, &snap).unwrap();
    eprintln!("{}", cue.lines().skip_while(|l| !l.starts_with("Credits")).collect::<Vec<_>>().join("\n"));
    for want in ["Credits (openly licensed material", "“Groove” by Maker", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/", "Changes were made", "share"] { assert!(cue.contains(want), "cue sheet lacks {want:?}"); }
    assert!(project::m3u(&d, &snap).unwrap().lines().any(|l| l.starts_with("# ") && l.contains("“Groove” by Maker")));
    let portable = project::export_portable(&d, &pid).unwrap();
    assert!(serde_json::from_str::<serde_json::Value>(&portable).unwrap()["credits"][0]["creator"] == "Maker");
    assert!(project::cue_sheet(&snap).find("Credits").is_none(), "the plain cue sheet is unchanged");
    drop(d);
    let out = dir.join("open.wav");
    let rr = project::render_wav(&db, &snap, &models, &out, &|_| {}, &|| false).unwrap();
    assert_eq!(rr.status, "full_render_verified", "{:?}", rr.issues);
    let credits = std::fs::read_to_string(project::credits_path(&out)).unwrap();
    assert!(credits.contains("“Groove” by Maker") && credits.contains("CC BY-SA 4.0"));
    // a set without openly licensed tracks gets no credits file and an unchanged cue sheet
    let plain_brief: planner::Brief = serde_json::from_value(serde_json::json!({ "duration_s": 200.0, "tolerance_s": 60.0, "pool": models.iter().filter(|m| m.id != imp.asset_id).map(|m| m.id.clone()).collect::<Vec<_>>(), "alternatives": 1, "seed": 3 })).unwrap();
    let pc = &planner::plan(&models, &plain_brief).unwrap().candidates[0];
    let d = db.lock().unwrap();
    let psnap = project::snapshot_from_candidate(&empty, pc, &models, &plain_brief);
    assert_eq!(project::cue_sheet_with_credits(&d, &psnap).unwrap(), project::cue_sheet(&psnap));
    std::fs::remove_dir_all(&dir).ok();
}
