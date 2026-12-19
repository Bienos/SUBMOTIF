//! SoundCloud playlist import for the shopping list (ADR-096, ADR-119): a public playlist link is resolved through the
//! official API with the user's own app credentials (providers.rs: soundcloud `library_import`). Only the list is read
//! (title, artist, length, link); no audio is fetched. The entries become a saved playlist in `wishlist`, which matches
//! them against the library and lists what is missing. The credentials are used for the call only and never stored.
use crate::error::{HostError, Result};
use crate::wishlist::Entry;
use serde_json::Value;
use std::time::Duration;

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().tls_config(crate::util::platform_tls()).timeout_global(Some(Duration::from_secs(20)))
        .proxy(ureq::Proxy::try_from_env()).build().into()
}

fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

fn api_get(url: &str, auth: &str) -> Result<Value> {
    agent().get(url).header("Authorization", auth).call()
        .map_err(|e| HostError::unavailable(format!("request failed: {e}")))?.body_mut().read_json().map_err(|e| HostError::unavailable(format!("response unreadable: {e}")))
}

/// The playlist's title and its entries.
pub fn parse_soundcloud_playlist(v: &Value) -> (String, Vec<Entry>) {
    let entries = v["tracks"].as_array().into_iter().flatten().filter_map(|t| Some(Entry {
        title: t["title"].as_str()?.to_string(), artist: t["user"]["username"].as_str().unwrap_or("").to_string(), album: None,
        length_s: t["duration"].as_f64().map(|m| m / 1000.0), isrc: t["publisher_metadata"]["isrc"].as_str().map(String::from),
        link: t["permalink_url"].as_str().map(String::from) })).collect();
    (v["title"].as_str().unwrap_or("SoundCloud playlist").to_string(), entries)
}

pub fn soundcloud_playlist(client_id: &str, client_secret: &str, url: &str) -> Result<(String, Vec<Entry>)> {
    if !url.starts_with("https://soundcloud.com/") { return Err(HostError::invalid("paste a https://soundcloud.com/… playlist link")); }
    let basic = format!("Basic {}", crate::util::b64_encode(format!("{client_id}:{client_secret}").as_bytes()));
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

    #[test]
    fn parses_a_resolved_playlist() {
        let (name, e) = parse_soundcloud_playlist(&json!({ "title": "Warm-up", "tracks": [
            { "title": "T", "user": { "username": "dj" }, "duration": 61000, "permalink_url": "https://soundcloud.com/dj/t" },
            { "user": { "username": "no title" } }] }));
        assert_eq!(name, "Warm-up");
        assert_eq!(e.len(), 1, "an entry without a title is skipped");
        assert_eq!((e[0].artist.as_str(), e[0].title.as_str(), e[0].length_s, e[0].link.as_deref()), ("dj", "T", Some(61.0), Some("https://soundcloud.com/dj/t")));
        assert_eq!(enc("a b/c"), "a%20b%2Fc");
    }
}
