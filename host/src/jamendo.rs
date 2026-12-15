//! Jamendo search and download (providers.rs: jamendo `search`/`download`, user's own free client ID).
//! Only tracks the artist released with downloads allowed (Creative Commons) are listed or fetched.
//! Each download is recorded in LICENSES.txt next to the files (title, artist, licence URL, source) so attribution
//! and licence terms stay with the audio. Downloads are mp3 files imported like any local file.
use crate::error::{HostError, Result};
use serde::Serialize;
use serde_json::Value;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

const API: &str = "https://api.jamendo.com/v3.0/tracks/";
const MAX_BYTES: u64 = 120 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Track {
    pub id: String, pub name: String, pub artist: String, pub album: Option<String>, pub duration_s: f64,
    pub license_url: Option<String>, pub tags: Vec<String>, pub share_url: Option<String>,
    /// download link from the API; never taken from the UI (the command re-fetches by id)
    #[serde(skip)] pub download_url: String,
}

fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

/// https URL whose host is jamendo.com or a subdomain (no credentials, port or look-alike hosts)
pub fn is_jamendo_url(u: &str) -> bool {
    let Some(rest) = u.strip_prefix("https://") else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    !host.contains(['@', ':', '\\']) && (host == "jamendo.com" || host.ends_with(".jamendo.com"))
}

pub fn parse_tracks(v: &Value) -> Result<Vec<Track>> {
    if v["headers"]["status"].as_str() == Some("failed") {
        return Err(HostError::unavailable(format!("Jamendo: {}", v["headers"]["error_message"].as_str().unwrap_or("request refused (check the Client ID)"))));
    }
    Ok(v["results"].as_array().into_iter().flatten().filter_map(|t| {
        let url = t["audiodownload"].as_str().filter(|u| is_jamendo_url(u))?;
        if t["audiodownload_allowed"].as_bool() != Some(true) { return None; }
        Some(Track {
            id: t["id"].as_str().map(String::from).or_else(|| t["id"].as_i64().map(|n| n.to_string()))?,
            name: t["name"].as_str().unwrap_or("Untitled").into(), artist: t["artist_name"].as_str().unwrap_or("Unknown artist").into(),
            album: t["album_name"].as_str().filter(|s| !s.is_empty()).map(String::from),
            duration_s: t["duration"].as_f64().or_else(|| t["duration"].as_str().and_then(|s| s.parse().ok())).unwrap_or(0.0),
            license_url: t["license_ccurl"].as_str().filter(|s| !s.is_empty()).map(String::from),
            tags: t["musicinfo"]["tags"]["genres"].as_array().into_iter().flatten().filter_map(|g| g.as_str().map(String::from)).collect(),
            share_url: t["shareurl"].as_str().filter(|u| is_jamendo_url(u)).map(String::from), download_url: url.into(),
        })
    }).collect())
}

fn agent(secs: u64) -> ureq::Agent { ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(secs))).proxy(ureq::Proxy::try_from_env()).build().into() }

fn fetch(url: &str) -> Result<Value> {
    agent(20).get(url).call().map_err(|e| HostError::unavailable(format!("Jamendo request failed: {e}")))?
        .body_mut().read_json().map_err(|e| HostError::unavailable(format!("Jamendo response unreadable: {e}")))
}

pub fn valid_client_id(s: &str) -> bool { (6..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_alphanumeric()) }

pub fn search(client_id: &str, query: &str, limit: usize) -> Result<Vec<Track>> {
    if !valid_client_id(client_id) { return Err(HostError::invalid("set your Jamendo Client ID first")); }
    let q = query.trim();
    if q.is_empty() || q.len() > 100 { return Err(HostError::invalid("type what to look for (a genre, mood or artist)")); }
    let limit = limit.clamp(1, 50);
    // over-fetch: tracks without downloads are filtered out
    let v = fetch(&format!("{API}?client_id={}&format=json&limit={}&search={}&include=musicinfo&audiodownload_allowed=true&imagesize=100", enc(client_id), (limit * 2).min(100), enc(q)))?;
    let mut t = parse_tracks(&v)?;
    t.truncate(limit);
    Ok(t)
}

pub fn by_id(client_id: &str, id: &str) -> Result<Track> {
    if !valid_client_id(client_id) { return Err(HostError::invalid("set your Jamendo Client ID first")); }
    if id.is_empty() || id.len() > 12 || !id.bytes().all(|b| b.is_ascii_digit()) { return Err(HostError::invalid("bad track id")); }
    let v = fetch(&format!("{API}?client_id={}&format=json&id={id}&include=musicinfo", enc(client_id)))?;
    parse_tracks(&v)?.into_iter().next().ok_or_else(|| HostError::invalid("that track is not available for download"))
}

pub fn safe_name(artist: &str, title: &str, id: &str) -> String {
    let clean = |s: &str| s.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' { c } else { ' ' }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
    let mut n = format!("{} - {} [{id}]", clean(artist), clean(title));
    while n.len() > 140 { n.remove(n.char_indices().nth(60).map(|(i, _)| i).unwrap_or(0)); }
    format!("{n}.mp3")
}

/// Downloads one track into `dir` (created if needed) and appends its licence to LICENSES.txt. Returns the file path.
pub fn download(t: &Track, dir: &Path) -> Result<PathBuf> {
    if !is_jamendo_url(&t.download_url) { return Err(HostError::invalid("refusing a non-Jamendo download link")); }
    std::fs::create_dir_all(dir)?;
    let path = dir.join(safe_name(&t.artist, &t.name, &t.id));
    if path.exists() { return Ok(path); }
    let tmp = path.with_extension("part");
    let mut resp = agent(300).get(&t.download_url).call().map_err(|e| HostError::unavailable(format!("download failed: {e}")))?;
    let mut rd = resp.body_mut().with_config().limit(MAX_BYTES).reader();
    let mut head = [0u8; 4];
    let mut f = std::fs::File::create(&tmp)?;
    let n = std::io::Read::read(&mut rd, &mut head)?;
    if n < 4 || head[0] == b'<' { let _ = std::fs::remove_file(&tmp); return Err(HostError::unavailable("Jamendo did not return audio for this track")); }
    f.write_all(&head[..n])?;
    let bytes = n as u64 + std::io::copy(&mut rd, &mut f)?;
    drop(f);
    if bytes < 50_000 { let _ = std::fs::remove_file(&tmp); return Err(HostError::unavailable("download was too small to be a track")); }
    std::fs::rename(&tmp, &path)?;
    let mut log = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("LICENSES.txt"))?;
    writeln!(log, "{} - {} | licence: {} | source: {}", t.artist, t.name, t.license_url.as_deref().unwrap_or("see Jamendo page"), t.share_url.as_deref().unwrap_or("https://www.jamendo.com"))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn host_check_rejects_lookalikes() {
        assert!(is_jamendo_url("https://prod-1.storage.jamendo.com/download/track/1/mp32/") && is_jamendo_url("https://jamendo.com/x"));
        for bad in ["http://jamendo.com/x", "https://jamendo.com.evil.io/x", "https://evil.io/?u=jamendo.com", "https://jamendo.com@evil.io/x", "https://evil-jamendo.com/x", "https://jamendo.com:444/x"] {
            assert!(!is_jamendo_url(bad), "{bad}");
        }
    }

    #[test]
    fn parses_results_keeping_only_downloadable() {
        let v = json!({ "headers": { "status": "success" }, "results": [
            { "id": "123", "name": "Night Drive", "artist_name": "Someone", "duration": 301, "license_ccurl": "https://creativecommons.org/licenses/by/3.0/",
              "audiodownload_allowed": true, "audiodownload": "https://prod-1.storage.jamendo.com/download/track/123/mp32/", "shareurl": "https://www.jamendo.com/track/123",
              "musicinfo": { "tags": { "genres": ["house", "electronic"] } } },
            { "id": "124", "name": "No Download", "artist_name": "X", "duration": 100, "audiodownload_allowed": false, "audiodownload": "https://prod-1.storage.jamendo.com/download/track/124/mp32/" },
            { "id": "125", "name": "Bad Host", "artist_name": "X", "duration": 100, "audiodownload_allowed": true, "audiodownload": "https://evil.io/a.mp3" }] });
        let t = parse_tracks(&v).unwrap();
        assert_eq!(t.len(), 1);
        assert_eq!((t[0].id.as_str(), t[0].duration_s, t[0].tags.len()), ("123", 301.0, 2));
        let failed = json!({ "headers": { "status": "failed", "error_message": "Invalid client_id" }, "results": [] });
        assert!(parse_tracks(&failed).unwrap_err().to_string().contains("Invalid client_id"));
    }

    #[test]
    fn file_names_are_safe_and_ids_validated() {
        let n = safe_name("A/B: ../C", "Ti\\tle?*", "9");
        assert!(!n.contains(['/', '\\', ':', '*', '?']) && n.ends_with("[9].mp3"), "{n}");
        assert!(by_id("abcdef12", "1; DROP").is_err() && by_id("short", "1").is_err());
        assert!(safe_name(&"x".repeat(400), "t", "1").len() < 200);
    }
}
