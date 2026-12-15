//! Playlist import and matching against the local library (providers.rs: spotify/soundcloud `library_import`).
//! Streaming services' audio is never fetched: this reads *lists* (artist, title, length) from a pasted/CSV
//! export or from the service's official API using the user's own app credentials, then matches them to
//! tracks the user already owns. Unmatched entries are reported as a wishlist.
//! Secrets are never persisted or logged: Spotify uses PKCE (no secret; access token kept in memory only);
//! a SoundCloud client secret is held in memory for the session.
use crate::error::{HostError, Result};
use crate::library::TrackSummary;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct Wanted { pub artist: Option<String>, pub title: String, pub duration_s: Option<f64>, pub source: String, pub uri: Option<String> }

#[derive(Debug, Clone, Serialize)]
pub struct Row { pub wanted: Wanted, pub track_id: Option<String>, pub local_title: Option<String>, pub score: f64, pub note: Option<String> }

// ------------------------------------------------------------------ parsing a pasted list / CSV export

fn split_csv(line: &str, d: char) -> Vec<String> {
    let (mut out, mut cur, mut q) = (vec![], String::new(), false);
    let mut it = line.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '"' if q && it.peek() == Some(&'"') => { cur.push('"'); it.next(); }
            '"' => q = !q,
            c if c == d && !q => out.push(std::mem::take(&mut cur).trim().to_string()),
            c => cur.push(c),
        }
    }
    out.push(cur.trim().to_string());
    out
}

fn parse_duration(cell: &str, header: &str) -> Option<f64> {
    let c = cell.trim();
    if c.is_empty() { return None; }
    if c.contains(':') {
        let p: Vec<f64> = c.split(':').filter_map(|x| x.trim().parse().ok()).collect();
        return match p.as_slice() { [m, s] => Some(m * 60.0 + s), [h, m, s] => Some(h * 3600.0 + m * 60.0 + s), _ => None };
    }
    let n: f64 = c.parse().ok()?;
    Some(if header.contains("ms") || n > 10_000.0 { n / 1000.0 } else { n })
}

/// CSV with a header row (Exportify/Soundiiz-style: title/track name, artist(s), duration) or plain
/// lines "Artist - Title". Returns entries in order; blank lines are skipped.
pub fn parse_list(text: &str, source: &str) -> Vec<Wanted> {
    let text = text.trim_start_matches('\u{feff}');
    let mut lines = text.lines().map(str::trim).filter(|l| !l.is_empty());
    let Some(first) = lines.next() else { return vec![] };
    let delim = [',', '\t', ';'].into_iter().max_by_key(|d| first.matches(*d).count()).unwrap();
    let head: Vec<String> = split_csv(first, delim).iter().map(|h| h.to_lowercase()).collect();
    // names in priority order: an exact header first, then a prefix ("artist name(s)")
    let find = |names: &[&str]| names.iter().find_map(|n| head.iter().position(|h| h == n)).or_else(|| names.iter().find_map(|n| head.iter().position(|h| h.starts_with(n))));
    let (ti, ai) = (find(&["track name", "title", "track", "song", "name"]), find(&["artist name", "artist", "artists"]));
    let mut out = vec![];
    if let (Some(ti), true) = (ti, first.matches(delim).count() >= 1) {
        let di = find(&["duration", "length", "time"]);
        let ui = find(&["track uri", "uri", "url", "link"]);
        for l in lines {
            let c = split_csv(l, delim);
            let g = |i: Option<usize>| i.and_then(|i| c.get(i)).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
            let Some(title) = g(Some(ti)) else { continue };
            out.push(Wanted { artist: g(ai), title, duration_s: di.and_then(|i| c.get(i).and_then(|s| parse_duration(s, &head[i]))), source: source.into(), uri: g(ui) });
        }
    } else {
        for l in std::iter::once(first).chain(lines) {
            let (artist, title) = match l.split_once(" - ") { Some((a, t)) => (Some(a.trim().to_string()), t.trim().to_string()), None => (None, l.to_string()) };
            out.push(Wanted { artist, title, duration_s: None, source: source.into(), uri: None });
        }
    }
    out
}

// ------------------------------------------------------------------ matching

const VERSION_WORDS: [&str; 10] = ["remix", "live", "instrumental", "acoustic", "dub", "vip", "bootleg", "mashup", "cover", "rework"];

fn versions(s: &str) -> HashSet<&'static str> { let l = s.to_lowercase(); VERSION_WORDS.into_iter().filter(|w| l.contains(w)).collect() }

/// lower-case words without bracketed text, "feat." credits and "- 2011 Remaster" style suffixes
fn clean(s: &str) -> Vec<String> {
    let (mut out, mut depth) = (String::new(), 0);
    for c in s.to_lowercase().chars() {
        match c { '(' | '[' => depth += 1, ')' | ']' => depth = (depth - 1).max(0), _ if depth == 0 => out.push(c), _ => {} }
    }
    let mut t = out.as_str();
    if let Some(i) = t.find(" - ") { if ["remaster", "mix", "edit", "version", "live"].iter().any(|w| t[i..].contains(w)) { t = &t[..i]; } }
    for k in [" feat.", " feat ", " ft.", " ft ", " featuring "] { if let Some(i) = t.find(k) { t = &t[..i]; } }
    t.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect::<String>().split_whitespace().map(String::from).collect()
}

fn jaccard(a: &[String], b: &[String]) -> f64 {
    let (x, y): (HashSet<_>, HashSet<_>) = (a.iter().collect(), b.iter().collect());
    if x.is_empty() || y.is_empty() { return 0.0; }
    x.intersection(&y).count() as f64 / x.union(&y).count() as f64
}

fn artist_words(s: &str) -> Vec<String> {
    s.to_lowercase().replace(" feat.", ",").replace(" ft.", ",").replace(" x ", ",").replace('&', ",").replace(" and ", ",").replace(';', ",")
        .split(',').flat_map(clean).collect()
}

/// score in 0..1 of how likely a local track is the wanted one (title/artist agreement, length, version)
pub fn score(w: &Wanted, local_artist: Option<&str>, local_title: &str, local_dur: Option<f64>) -> f64 {
    // files are often named "Artist - Title" with no artist tag
    let mut cands = vec![(local_artist.map(String::from), local_title.to_string())];
    if local_artist.is_none() { if let Some((a, t)) = local_title.split_once(" - ") { cands.push((Some(a.trim().into()), t.trim().into())); } }
    cands.into_iter().map(|(la, lt)| {
        let title = { let (a, b) = (clean(&w.title), clean(&lt)); if !a.is_empty() && a == b { 1.0 } else { jaccard(&a, &b) } };
        let artist = match (&w.artist, &la) { (Some(a), Some(b)) => { let (x, y) = (artist_words(a), artist_words(b)); jaccard(&x, &y).max(if x.iter().any(|t| y.contains(t)) { 0.6 } else { 0.0 }) } _ => 0.5 };
        let dur = match (w.duration_s, local_dur) { (Some(a), Some(b)) => { let d = (a - b).abs(); if d <= 3.0 { 1.0 } else if d <= 8.0 { 0.9 } else if d <= 30.0 { 0.7 } else { 0.5 } } _ => 0.95 };
        let ver = if versions(&w.title) == versions(&lt) { 1.0 } else { 0.6 };   // never silently swap a remix/live version
        title * (0.55 + 0.45 * artist) * dur * ver
    }).fold(0.0, f64::max)
}

pub const MATCH_THRESHOLD: f64 = 0.72;

pub fn match_library(tracks: &[TrackSummary], wanted: &[Wanted]) -> Vec<Row> {
    wanted.iter().map(|w| {
        let best = tracks.iter().map(|t| (t, score(w, t.artist.as_deref(), &t.title, t.duration_s))).max_by(|a, b| a.1.partial_cmp(&b.1).unwrap());
        match best {
            Some((t, s)) if s >= MATCH_THRESHOLD => Row { wanted: w.clone(), track_id: Some(t.id.clone()), local_title: Some(t.title.clone()), score: s, note: None },
            Some((t, s)) if s >= 0.5 => Row { wanted: w.clone(), track_id: None, local_title: Some(t.title.clone()), score: s, note: Some("closest local track is too different (version, artist or length) to use".into()) },
            _ => Row { wanted: w.clone(), track_id: None, local_title: None, score: 0.0, note: None },
        }
    }).collect()
}

// ------------------------------------------------------------------ small encoders

fn b64(bytes: &[u8], url: bool) -> String {
    let al: &[u8] = if url { b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_" } else { b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/" };
    let mut s = String::new();
    for ch in bytes.chunks(3) {
        let n = (ch[0] as u32) << 16 | (*ch.get(1).unwrap_or(&0) as u32) << 8 | *ch.get(2).unwrap_or(&0) as u32;
        for i in 0..4 { if i <= ch.len() { s.push(al[(n >> (18 - 6 * i) & 63) as usize] as char); } else if !url { s.push('='); } }
    }
    s
}

fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

// ------------------------------------------------------------------ Spotify (official Web API, user's own app, PKCE)

pub const SPOTIFY_REDIRECT: &str = "http://127.0.0.1:43019/callback";
pub const SPOTIFY_LISTEN: &str = "127.0.0.1:43019";

pub struct Pkce { pub verifier: String, pub challenge: String, pub state: String }

pub fn new_pkce() -> Pkce {
    let raw: Vec<u8> = [uuid::Uuid::new_v4(), uuid::Uuid::new_v4()].iter().flat_map(|u| u.as_bytes().to_vec()).collect();
    let verifier = b64(&raw, true);
    let challenge = b64(&Sha256::digest(verifier.as_bytes()), true);
    Pkce { verifier, challenge, state: uuid::Uuid::new_v4().to_string() }
}

pub fn spotify_authorize_url(client_id: &str, p: &Pkce) -> String {
    format!("https://accounts.spotify.com/authorize?response_type=code&client_id={}&redirect_uri={}&scope={}&state={}&code_challenge_method=S256&code_challenge={}",
        enc(client_id), enc(SPOTIFY_REDIRECT), enc("playlist-read-private playlist-read-collaborative user-library-read"), enc(&p.state), enc(&p.challenge))
}

/// Waits for the browser redirect on the loopback listener and returns the authorisation code.
pub fn await_callback(listener: &TcpListener, state: &str, timeout: Duration) -> Result<String> {
    listener.set_nonblocking(true).map_err(|e| HostError::unavailable(e.to_string()))?;
    let t0 = Instant::now();
    while t0.elapsed() < timeout {
        match listener.accept() {
            Ok((mut s, _)) => {
                let _ = s.set_nonblocking(false);
                let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
                let mut buf = [0u8; 4096];
                let n = s.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let q = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).and_then(|p| p.strip_prefix("/callback?")).unwrap_or("").to_string();
                let get = |k: &str| q.split('&').find_map(|kv| kv.split_once('=').filter(|(a, _)| *a == k).map(|(_, v)| v.to_string()));
                let ok = get("state").as_deref() == Some(state) && get("code").is_some();
                let body = if ok { "SUBMOTIF: connected. You can close this tab." } else { "SUBMOTIF: nothing to do here." };
                let _ = write!(s, "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                if ok { return Ok(get("code").unwrap()); }
                if let Some(e) = get("error") { return Err(HostError::invalid(format!("Spotify sign-in refused: {e}"))); }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(100)),
            Err(e) => return Err(HostError::unavailable(e.to_string())),
        }
    }
    Err(HostError::unavailable("Spotify sign-in timed out"))
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).proxy(ureq::Proxy::try_from_env()).build().into()
}

pub fn spotify_exchange(client_id: &str, code: &str, verifier: &str) -> Result<String> {
    let mut r = agent().post("https://accounts.spotify.com/api/token")
        .send_form([("grant_type", "authorization_code"), ("code", code), ("redirect_uri", SPOTIFY_REDIRECT), ("client_id", client_id), ("code_verifier", verifier)])
        .map_err(|e| HostError::unavailable(format!("Spotify token request failed: {e}")))?;
    let v: Value = r.body_mut().read_json().map_err(|e| HostError::unavailable(format!("Spotify token response unreadable: {e}")))?;
    v["access_token"].as_str().map(String::from).ok_or_else(|| HostError::unavailable("Spotify returned no access token"))
}

fn api_get(url: &str, auth: &str) -> Result<Value> {
    agent().get(url).header("Authorization", auth).call()
        .map_err(|e| HostError::unavailable(format!("request failed: {e}")))?.body_mut().read_json().map_err(|e| HostError::unavailable(format!("response unreadable: {e}")))
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PlaylistInfo { pub id: String, pub name: String, pub tracks: i64 }

pub fn parse_spotify_playlists(v: &Value) -> (Vec<PlaylistInfo>, Option<String>) {
    let items = v["items"].as_array().into_iter().flatten().filter_map(|p| Some(PlaylistInfo {
        id: p["id"].as_str()?.into(), name: p["name"].as_str().unwrap_or("(unnamed)").into(),
        tracks: p["tracks"]["total"].as_i64().or_else(|| p["items"]["total"].as_i64()).unwrap_or(0) })).collect();
    (items, v["next"].as_str().map(String::from))
}

pub fn parse_spotify_tracks(v: &Value) -> (Vec<Wanted>, Option<String>) {
    let items = v["items"].as_array().into_iter().flatten().filter_map(|it| {
        let t = if it["item"].is_object() { &it["item"] } else { &it["track"] };
        if t["type"].as_str().is_some_and(|k| k != "track") { return None; }   // podcasts etc.
        let title = t["name"].as_str()?.to_string();
        let artist = t["artists"].as_array().map(|a| a.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join(", ")).filter(|s| !s.is_empty());
        Some(Wanted { artist, title, duration_s: t["duration_ms"].as_f64().map(|m| m / 1000.0), source: "spotify".into(), uri: t["uri"].as_str().map(String::from) })
    }).collect();
    (items, v["next"].as_str().map(String::from))
}

pub fn spotify_playlists(token: &str) -> Result<Vec<PlaylistInfo>> {
    let auth = format!("Bearer {token}");
    let (mut out, mut url) = (vec![], Some("https://api.spotify.com/v1/me/playlists?limit=50".to_string()));
    while let Some(u) = url.take() { let (mut p, n) = parse_spotify_playlists(&api_get(&u, &auth)?); out.append(&mut p); url = n; if out.len() > 2000 { break; } }
    Ok(out)
}

/// `id` = playlist id, or "liked" for the user's saved tracks.
pub fn spotify_tracks(token: &str, id: &str) -> Result<Vec<Wanted>> {
    let auth = format!("Bearer {token}");
    let first = if id == "liked" { "https://api.spotify.com/v1/me/tracks?limit=50".to_string() } else { format!("https://api.spotify.com/v1/playlists/{}/items?limit=100", enc(id)) };
    let first_try = api_get(&first, &auth);
    // Spotify renamed the playlist endpoint (tracks → items); fall back for apps still on the old one
    let v = match first_try { Err(_) if id != "liked" => api_get(&format!("https://api.spotify.com/v1/playlists/{}/tracks?limit=100", enc(id)), &auth)?, r => r? };
    let (mut out, mut next) = parse_spotify_tracks(&v);
    while let Some(u) = next.take() { let (mut p, n) = parse_spotify_tracks(&api_get(&u, &auth)?); out.append(&mut p); next = n; if out.len() > 10_000 { break; } }
    Ok(out)
}

// ------------------------------------------------------------------ SoundCloud (official API, user's own app; public playlist URL)

pub fn parse_soundcloud_playlist(v: &Value) -> Vec<Wanted> {
    v["tracks"].as_array().into_iter().flatten().filter_map(|t| Some(Wanted {
        title: t["title"].as_str()?.to_string(), artist: t["user"]["username"].as_str().map(String::from),
        duration_s: t["duration"].as_f64().map(|m| m / 1000.0), source: "soundcloud".into(), uri: t["permalink_url"].as_str().map(String::from) })).collect()
}

pub fn soundcloud_playlist(client_id: &str, client_secret: &str, url: &str) -> Result<Vec<Wanted>> {
    if !url.starts_with("https://soundcloud.com/") { return Err(HostError::invalid("paste a https://soundcloud.com/… playlist link")); }
    let basic = format!("Basic {}", b64(format!("{client_id}:{client_secret}").as_bytes(), false));
    let mut r = agent().post("https://secure.soundcloud.com/oauth/token").header("Authorization", &basic)
        .send_form([("grant_type", "client_credentials")]).map_err(|e| HostError::unavailable(format!("SoundCloud token request failed: {e}")))?;
    let tok: Value = r.body_mut().read_json().map_err(|e| HostError::unavailable(format!("SoundCloud token response unreadable: {e}")))?;
    let token = tok["access_token"].as_str().ok_or_else(|| HostError::unavailable("SoundCloud returned no access token"))?;
    let v = api_get(&format!("https://api.soundcloud.com/resolve?url={}", enc(url)), &format!("OAuth {token}"))?;
    Ok(parse_soundcloud_playlist(&v))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn local(id: &str, artist: Option<&str>, title: &str, dur: f64) -> TrackSummary {
        TrackSummary { id: id.into(), title: title.into(), artist: artist.map(String::from), format: None, status: "ready".into(), error: None, duration_s: Some(dur),
            source_rate: None, bpm: None, grid_status: None, grid_confidence: None, key: None, camelot: None, key_confidence: None, lufs: None, energy_db: None,
            kick_ratio: None, labels: vec![], stem_of: None, stem_kind: None }
    }

    #[test]
    fn parses_exportify_csv_and_plain_lines() {
        let csv = "\u{feff}\"Track URI\",\"Track Name\",\"Album Name\",\"Artist Name(s)\",\"Duration (ms)\"\n\"spotify:track:1\",\"Strobe, Pt. 1\",\"For Lack of a Better Name\",\"deadmau5\",637000\n\"spotify:track:2\",\"Opus\",\"x\",\"Eric Prydz;Someone\",543000\n";
        let w = parse_list(csv, "spotify");
        assert_eq!(w.len(), 2);
        assert_eq!(w[0].title, "Strobe, Pt. 1");
        assert_eq!(w[0].artist.as_deref(), Some("deadmau5"));
        assert_eq!(w[0].duration_s, Some(637.0));
        assert_eq!(w[1].uri.as_deref(), Some("spotify:track:2"));
        let p = parse_list("Bicep - Glue\nJust A Title\n\n", "text");
        assert_eq!((p[0].artist.as_deref(), p[0].title.as_str(), p.len()), (Some("Bicep"), "Glue", 2));
    }

    #[test]
    fn matching_handles_tags_and_refuses_other_versions() {
        let tracks = vec![local("a", None, "Bicep - Glue", 270.0), local("b", Some("deadmau5"), "Strobe", 637.0),
                          local("c", Some("Eric Prydz"), "Opus (Club Remix)", 543.0), local("d", Some("Other"), "Unrelated", 200.0)];
        let wanted = vec![
            Wanted { artist: Some("Bicep".into()), title: "Glue".into(), duration_s: Some(268.0), ..Default::default() },
            Wanted { artist: Some("deadmau5".into()), title: "Strobe - 2009 Remaster".into(), duration_s: Some(640.0), ..Default::default() },
            Wanted { artist: Some("Eric Prydz".into()), title: "Opus".into(), duration_s: Some(543.0), ..Default::default() },
            Wanted { artist: Some("Nobody".into()), title: "Not In Library".into(), duration_s: None, ..Default::default() },
        ];
        let r = match_library(&tracks, &wanted);
        assert_eq!(r[0].track_id.as_deref(), Some("a"), "Artist - Title filename");
        assert_eq!(r[1].track_id.as_deref(), Some("b"), "remaster suffix ignored");
        assert_eq!(r[2].track_id, None, "a remix must not stand in for the original");
        assert!(r[2].note.is_some());
        assert_eq!(r[3].track_id, None);
    }

    #[test]
    fn parses_api_payloads() {
        let (t, next) = parse_spotify_tracks(&json!({ "next": "https://x", "items": [
            { "item": { "type": "track", "name": "A", "artists": [{ "name": "X" }, { "name": "Y" }], "duration_ms": 1000, "uri": "u" } },
            { "track": { "type": "episode", "name": "pod" } }, { "track": null }, { "track": { "name": "B", "artists": [], "duration_ms": 2000 } }] }));
        assert_eq!(t.len(), 2);
        assert_eq!((t[0].artist.as_deref(), t[0].duration_s), (Some("X, Y"), Some(1.0)));
        assert_eq!(next.as_deref(), Some("https://x"));
        let (p, _) = parse_spotify_playlists(&json!({ "items": [{ "id": "p1", "name": "Mix", "tracks": { "total": 7 } }] }));
        assert_eq!(p, vec![PlaylistInfo { id: "p1".into(), name: "Mix".into(), tracks: 7 }]);
        let s = parse_soundcloud_playlist(&json!({ "tracks": [{ "title": "T", "user": { "username": "dj" }, "duration": 61000, "permalink_url": "https://soundcloud.com/dj/t" }] }));
        assert_eq!((s[0].artist.as_deref(), s[0].duration_s), (Some("dj"), Some(61.0)));
    }

    #[test]
    fn pkce_matches_rfc7636_and_url_is_well_formed() {
        // RFC 7636 appendix B example
        assert_eq!(b64(&Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), true), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(b64(b"id:secret", false), "aWQ6c2VjcmV0");
        let p = new_pkce();
        assert_eq!(p.verifier.len(), 43);
        let u = spotify_authorize_url("cid", &p);
        assert!(u.contains("code_challenge_method=S256") && u.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A43019%2Fcallback"));
    }

    #[test]
    fn loopback_callback_checks_state() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let h = std::thread::spawn(move || {
            for q in ["/callback?code=bad&state=wrong", "/callback?code=abc123&state=S1"] {
                let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(s, "GET {q} HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
                let mut o = String::new(); let _ = s.read_to_string(&mut o);
            }
        });
        assert_eq!(await_callback(&l, "S1", Duration::from_secs(5)).unwrap(), "abc123");
        h.join().unwrap();
    }
}
