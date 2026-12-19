//! Spotify playlist reader (ADR-069): metadata only, for the playlist → shopping-list feature.
//! Authorisation Code with PKCE on a loopback redirect (no client secret; the user registers their own free
//! Spotify app on the Personal tier and pastes its client id). Scopes: playlist-read-private and
//! playlist-read-collaborative. The access token lives in memory only and is never written to disk or logs.
//! Endpoints follow the Web API as of the December 2026 changelog (`/playlists/{id}/items`, `item` field;
//! older `tracks`/`track` names are read as a fallback). Spotify audio is never requested.
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::wishlist::Entry;
use crate::{HostError, Result};

const AUTH: &str = "https://accounts.spotify.com/authorize";
const TOKEN: &str = "https://accounts.spotify.com/api/token";
const API: &str = "https://api.spotify.com/v1";
/// The redirect the user registers in their Spotify app. PKCE allows any loopback port with this path;
/// this port is tried first so the registered URI also matches exactly.
pub const REDIRECT_PORT: u16 = 43821;
pub const REDIRECT_PATH: &str = "/callback";
pub fn registered_redirect() -> String { format!("http://127.0.0.1:{REDIRECT_PORT}{REDIRECT_PATH}") }

pub fn valid_client_id(id: &str) -> bool { id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit()) }
pub fn valid_playlist_id(id: &str) -> bool { !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_alphanumeric()) }

/// Accepts a playlist id, a spotify:playlist: URI or an open.spotify.com link.
pub fn playlist_id_from(input: &str) -> Option<String> {
    let s = input.trim();
    let id = if let Some(r) = s.strip_prefix("spotify:playlist:") { r.to_string() }
        else if let Some(i) = s.find("open.spotify.com/") { s[i..].split("/playlist/").nth(1)?.split(['?', '/', '#']).next()?.to_string() }
        else { s.to_string() };
    valid_playlist_id(&id).then_some(id)
}

fn b64url(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..(c.len() + 1) { out.push(T[(n >> (18 - 6 * i) & 63) as usize] as char); }
    }
    out
}
pub fn challenge(verifier: &str) -> String { b64url(&Sha256::digest(verifier.as_bytes())) }
fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

/// An authorisation in progress: the loopback listener waits for Spotify's redirect.
pub struct Pending { listener: TcpListener, verifier: String, state: String, redirect: String, client_id: String }

pub fn begin(client_id: &str) -> Result<(Pending, String)> {
    if !valid_client_id(client_id) { return Err(HostError::invalid("a Spotify client id is 32 letters and digits (Developer Dashboard → your app → Settings)")); }
    let listener = TcpListener::bind(("127.0.0.1", REDIRECT_PORT)).or_else(|_| TcpListener::bind(("127.0.0.1", 0)))?;
    let port = listener.local_addr()?.port();
    let redirect = format!("http://127.0.0.1:{port}{REDIRECT_PATH}");
    let verifier = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let state = uuid::Uuid::new_v4().simple().to_string();
    let url = format!("{AUTH}?client_id={}&response_type=code&redirect_uri={}&code_challenge_method=S256&code_challenge={}&state={}&scope={}",
                      enc(client_id), enc(&redirect), challenge(&verifier), state, enc("playlist-read-private playlist-read-collaborative"));
    Ok((Pending { listener, verifier, state, redirect, client_id: client_id.into() }, url))
}

fn respond(mut s: &TcpStream, ok: bool) {
    let body = format!("<!doctype html><meta charset=utf-8><title>SUBMOTIF</title><body style=\"font-family:system-ui;background:#101110;color:#e9ebe4;display:grid;place-items:center;height:90vh\"><div><h2>{}</h2><p>You can close this tab and go back to SUBMOTIF.</p></div>",
                       if ok { "Spotify is connected" } else { "Spotify sign-in did not complete" });
    let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes());
}

fn query_param(q: &str, k: &str) -> Option<String> {
    q.split('&').find_map(|kv| kv.split_once('=').filter(|(a, _)| *a == k).map(|(_, v)| v.to_string()))
}

/// Waits (up to `timeout`) for the redirect, checks `state`, exchanges the code. Returns the access token.
pub fn finish(p: Pending, timeout: Duration) -> Result<String> {
    p.listener.set_nonblocking(true)?;
    let t0 = Instant::now();
    loop {
        if t0.elapsed() > timeout { return Err(HostError::unavailable("no answer from Spotify sign-in (timed out) — try Connect again")); }
        let (stream, _) = match p.listener.accept() { Ok(x) => x, Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => { std::thread::sleep(Duration::from_millis(100)); continue; } Err(e) => return Err(e.into()) };
        stream.set_nonblocking(false)?;
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        let mut buf = [0u8; 4096];
        let n = (&stream).read(&mut buf).unwrap_or(0);
        let req = String::from_utf8_lossy(&buf[..n]).to_string();
        let target = req.lines().next().and_then(|l| l.split(' ').nth(1)).unwrap_or("").to_string();
        let Some(q) = target.strip_prefix(REDIRECT_PATH).and_then(|r| r.strip_prefix('?')) else { respond(&stream, false); continue; };  // e.g. /favicon.ico
        if query_param(q, "state").as_deref() != Some(p.state.as_str()) { respond(&stream, false); return Err(HostError::invalid("Spotify sign-in answer did not match this request")); }
        if let Some(e) = query_param(q, "error") { respond(&stream, false); return Err(HostError::invalid(format!("Spotify sign-in refused: {e}"))); }
        let code = query_param(q, "code").ok_or_else(|| HostError::invalid("Spotify sign-in returned no code"))?;
        let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).proxy(ureq::Proxy::try_from_env()).http_status_as_error(false).build().into();
        let mut r = agent.post(TOKEN).send_form([("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", p.redirect.as_str()),
                                                 ("client_id", p.client_id.as_str()), ("code_verifier", p.verifier.as_str())])
            .map_err(|e| HostError::unavailable(format!("Spotify token request failed: {e}")))?;
        let ok = r.status().is_success();
        let v: Value = r.body_mut().read_json().map_err(|e| HostError::unavailable(format!("Spotify token response unreadable: {e}")))?;
        respond(&stream, ok);
        if !ok { return Err(HostError::invalid(format!("Spotify refused the sign-in: {}", v["error_description"].as_str().or(v["error"].as_str()).unwrap_or("unknown error")))); }
        return v["access_token"].as_str().map(String::from).ok_or_else(|| HostError::unavailable("Spotify returned no access token"));
    }
}

fn get(token: &str, url: &str) -> Result<Value> {
    if !url.starts_with(API) { return Err(HostError::invalid("unexpected Spotify URL")); }
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).proxy(ureq::Proxy::try_from_env()).http_status_as_error(false).build().into();
    let mut r = agent.get(url).header("Authorization", &format!("Bearer {token}")).call().map_err(|e| HostError::unavailable(format!("Spotify request failed: {e}")))?;
    match r.status().as_u16() {
        200 => r.body_mut().with_config().limit(16 * 1024 * 1024).read_json().map_err(|e| HostError::unavailable(format!("Spotify response unreadable: {e}"))),
        401 => Err(HostError::invalid("Spotify sign-in expired — press Connect again")),
        403 => Err(HostError::invalid("Spotify refused access. On the Personal tier only the app owner and users added under User Management can sign in.")),
        404 => Err(HostError::not_found("Spotify playlist (private, or not visible to this account)")),
        429 => Err(HostError::unavailable("Spotify rate limit reached — wait a minute and try again")),
        s => Err(HostError::unavailable(format!("Spotify answered HTTP {s}"))),
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct PlaylistInfo { pub id: String, pub name: String, pub owner: String, pub total: Option<u64>, pub link: Option<String> }

pub fn parse_playlists(v: &Value) -> Vec<PlaylistInfo> {
    v["items"].as_array().map(|a| a.iter().filter_map(|p| {
        let id = p["id"].as_str().filter(|i| valid_playlist_id(i))?.to_string();
        Some(PlaylistInfo { id, name: p["name"].as_str().unwrap_or("").to_string(), owner: p["owner"]["display_name"].as_str().unwrap_or("").to_string(),
                            total: p["items"]["total"].as_u64().or(p["tracks"]["total"].as_u64()), link: p["external_urls"]["spotify"].as_str().map(String::from) })
    }).collect()).unwrap_or_default()
}

pub fn playlists(token: &str) -> Result<Vec<PlaylistInfo>> {
    let mut out = Vec::new();
    let mut url = format!("{API}/me/playlists?limit=50");
    for _ in 0..10 {
        let v = get(token, &url)?;
        out.extend(parse_playlists(&v));
        match v["next"].as_str() { Some(n) if n.starts_with(API) => url = n.to_string(), _ => break }
    }
    Ok(out)
}

pub fn parse_items(v: &Value) -> Vec<Entry> {
    v["items"].as_array().map(|a| a.iter().filter_map(|it| {
        let t = if it["item"].is_object() { &it["item"] } else { &it["track"] };
        if t["type"].as_str().is_some_and(|ty| ty != "track") { return None; }   // podcast episodes
        let title = t["name"].as_str().filter(|s| !s.is_empty())?.to_string();
        let artist = t["artists"].as_array().map(|a| a.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join(", ")).filter(|s| !s.is_empty())?;
        Some(Entry { artist, title, album: t["album"]["name"].as_str().map(String::from), length_s: t["duration_ms"].as_f64().map(|d| d / 1000.0),
                     isrc: t["external_ids"]["isrc"].as_str().map(String::from), link: t["external_urls"]["spotify"].as_str().map(String::from) })
    }).collect()).unwrap_or_default()
}

/// Name, link and tracks of one playlist.
pub fn playlist(token: &str, id: &str) -> Result<(String, Option<String>, Vec<Entry>)> {
    if !valid_playlist_id(id) { return Err(HostError::invalid("playlist id")); }
    let meta = get(token, &format!("{API}/playlists/{id}?fields=name,external_urls"))?;
    let mut entries = Vec::new();
    let mut url = format!("{API}/playlists/{id}/items?limit=100");
    for _ in 0..50 {
        let v = get(token, &url)?;
        entries.extend(parse_items(&v));
        match v["next"].as_str() { Some(n) if n.starts_with(API) => url = n.to_string(), _ => break }
    }
    Ok((meta["name"].as_str().unwrap_or("Spotify playlist").to_string(), meta["external_urls"]["spotify"].as_str().map(String::from), entries))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn pkce_ids_and_items() {
        // RFC 7636 appendix B
        assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(playlist_id_from("https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd?si=abc").as_deref(), Some("37i9dQZF1DX0XUsuxWHRQd"));
        assert_eq!(playlist_id_from("spotify:playlist:abc123").as_deref(), Some("abc123"));
        assert!(playlist_id_from("../../me").is_none() && !valid_client_id("xyz"));
        let v = json!({"items": [
            {"is_local": false, "item": {"type": "track", "name": "Glue", "artists": [{"name": "Bicep"}], "album": {"name": "Bicep"}, "duration_ms": 269000,
                                          "external_ids": {"isrc": "GBUM71029604"}, "external_urls": {"spotify": "https://open.spotify.com/track/x"}}},
            {"track": {"type": "track", "name": "Old field", "artists": [{"name": "A"}, {"name": "B"}]}},
            {"item": {"type": "episode", "name": "Podcast", "artists": []}}]});
        let e = parse_items(&v);
        assert_eq!(e.len(), 2);
        assert_eq!((e[0].isrc.as_deref(), e[0].length_s, e[1].artist.as_str()), (Some("GBUM71029604"), Some(269.0), "A, B"));
        let p = parse_playlists(&json!({"items": [{"id": "pl1", "name": "Warm", "owner": {"display_name": "me"}, "items": {"total": 12}}]}));
        assert_eq!(p[0].total, Some(12));
    }
    #[test]
    fn loopback_redirect_is_checked_for_state() {
        let (p, url) = begin("0123456789abcdef0123456789abcdef").unwrap();
        assert!(url.contains("code_challenge_method=S256") && url.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A"));
        let port = p.listener.local_addr().unwrap().port();
        let h = std::thread::spawn(move || finish(p, Duration::from_secs(5)));
        std::thread::sleep(Duration::from_millis(100));
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(b"GET /callback?code=abc&state=forged HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        let mut resp = String::new(); let _ = s.read_to_string(&mut resp);
        assert!(resp.contains("did not complete"));
        assert!(h.join().unwrap().unwrap_err().message.contains("did not match"));
    }
}
