//! Free music catalogue: the Internet Archive "netlabels" collection (ADR-068).
//! Netlabel releases are published by their artists under Creative Commons or public-domain terms for free
//! download. This client only offers items whose record carries a Creative Commons / public-domain licence
//! URL, shows that licence before download, and stores it next to the file. Downloads go to a folder inside
//! the app data directory and are then imported like any other local file. Search and download are online
//! operations: they run only after the user enables online services (provider registry, default off).
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;

use crate::{HostError, Result};

const SEARCH: &str = "https://archive.org/advancedsearch.php";
const META: &str = "https://archive.org/metadata/";
const DOWNLOAD: &str = "https://archive.org/download/";
const USER_AGENT: &str = "SUBMOTIF/0.1 (local DJ application)";
/// Per-file ceiling for downloads (untrusted input bound).
pub const MAX_DOWNLOAD_BYTES: u64 = 200 * 1024 * 1024;
/// Longer files are DJ mixes or live sets, not tracks to mix.
pub const MAX_TRACK_SECONDS: f64 = 15.0 * 60.0;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Release { pub id: String, pub title: String, pub creator: String, pub year: Option<String>, pub licence: Licence, pub downloads: u64 }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Licence { pub url: String, pub name: String, pub commercial_use: bool, pub summary: String }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CatalogTrack { pub release_id: String, pub file: String, pub title: String, pub creator: String, pub length_s: Option<f64>, pub bytes: Option<u64>, pub format: String }

#[derive(Debug, Clone, Serialize)]
pub struct ReleaseDetail { pub release: Release, pub tracks: Vec<CatalogTrack>, pub page: String }

/// Licence from the item's licence URL; anything that is not Creative Commons or public domain is refused.
pub fn licence(url: &str) -> Option<Licence> {
    let u = url.trim().trim_end_matches('/').to_ascii_lowercase();
    let u = u.trim_start_matches("https://").trim_start_matches("http://").trim_start_matches("www.");
    let parts: Vec<&str> = u.split('/').collect();
    if parts.first() != Some(&"creativecommons.org") { return None; }
    let mk = |name: String, commercial: bool, summary: &str| Some(Licence { url: url.trim().to_string(), name, commercial_use: commercial, summary: summary.to_string() });
    match parts.get(1) {
        Some(&"publicdomain") => match parts.get(2) {
            Some(&"zero") => mk("CC0".into(), true, "Public domain dedication: use for anything, no credit required."),
            _ => mk("Public domain".into(), true, "Public domain: use for anything."),
        },
        Some(&"licenses") => {
            let code = *parts.get(2)?;
            let ver = parts.get(3).copied().unwrap_or("");
            let terms: Vec<&str> = code.split('-').collect();
            if terms.is_empty() || !terms.iter().all(|t| ["by", "nc", "nd", "sa", "sampling", "sampling+"].contains(t)) { return None; }
            let nc = terms.contains(&"nc");
            let nd = terms.contains(&"nd");
            let mut s = String::from("Free to download and play with credit to the artist");
            if nc { s.push_str("; non-commercial use only (paid gigs or monetised streams need the artist's permission)"); }
            if nd { s.push_str("; publishing a mix that changes the track may count as an adaptation the licence does not allow"); }
            if terms.contains(&"sa") { s.push_str("; share adaptations under the same licence"); }
            s.push('.');
            mk(format!("CC {} {}", code.to_ascii_uppercase(), ver).trim().to_string(), !nc, &s)
        }
        _ => None,
    }
}

fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(30))).user_agent(USER_AGENT)
        .proxy(ureq::Proxy::try_from_env()).build().into()
}

fn get_json(url: &str) -> Result<Value> {
    match agent().get(url).call() {
        Ok(mut r) => r.body_mut().with_config().limit(8 * 1024 * 1024).read_json::<Value>().map_err(|e| HostError::unavailable(format!("Internet Archive response unreadable: {e}"))),
        Err(e) => Err(HostError::unavailable(format!("Internet Archive request failed: {e}"))),
    }
}

/// Item identifiers are restricted to the archive's own identifier alphabet.
pub fn valid_id(id: &str) -> bool { !id.is_empty() && id.len() <= 100 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)) }

/// Search query for electronic club music: the user's words plus a genre filter, netlabels only.
pub fn search_url(query: &str, genre: &str, page: u32) -> String {
    let words: String = query.chars().filter(|c| c.is_alphanumeric() || *c == ' ' || *c == '-').take(80).collect();
    let genre: String = genre.chars().filter(|c| c.is_ascii_alphanumeric() || *c == ' ').take(30).collect();
    let mut q = String::from("collection:netlabels AND mediatype:audio AND licenseurl:*creativecommons*");
    if !words.trim().is_empty() { q.push_str(&format!(" AND ({})", words.trim())); }
    if !genre.trim().is_empty() { q.push_str(&format!(" AND subject:({})", genre.trim())); }
    let fl = ["identifier", "title", "creator", "licenseurl", "year", "downloads"].iter().map(|f| format!("&fl%5B%5D={f}")).collect::<String>();
    format!("{SEARCH}?q={}{fl}&sort%5B%5D=downloads+desc&rows=24&page={}&output=json", enc(&q), page.clamp(1, 50))
}

fn text(v: &Value) -> String {
    match v { Value::String(s) => s.clone(), Value::Array(a) => a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(", "), Value::Number(n) => n.to_string(), _ => String::new() }
}

pub fn parse_search(v: &Value) -> Vec<Release> {
    v["response"]["docs"].as_array().map(|docs| docs.iter().filter_map(|d| {
        let id = d["identifier"].as_str()?.to_string();
        if !valid_id(&id) { return None; }
        let licence = licence(&text(&d["licenseurl"]))?;
        Some(Release { id, title: clean(&text(&d["title"])), creator: clean(&text(&d["creator"])), year: Some(text(&d["year"])).filter(|y| !y.is_empty()),
                       licence, downloads: d["downloads"].as_u64().unwrap_or(0) })
    }).collect()).unwrap_or_default()
}

fn clean(s: &str) -> String { s.chars().filter(|c| !c.is_control()).take(200).collect::<String>().trim().to_string() }

fn length(v: &Value) -> Option<f64> {
    let s = text(v);
    if s.contains(':') { return s.split(':').try_fold(0.0, |acc, p| p.trim().parse::<f64>().ok().map(|x| acc * 60.0 + x)); }
    s.trim().parse().ok()
}

/// Picks one playable file per track: originals in a format the decoder supports (FLAC/WAV/AIFF over MP3).
pub fn parse_item(id: &str, v: &Value) -> Result<ReleaseDetail> {
    let m = &v["metadata"];
    let licence = licence(&text(&m["licenseurl"])).ok_or_else(|| HostError::invalid("this item has no Creative Commons or public-domain licence; it is not offered"))?;
    let release = Release { id: id.into(), title: clean(&text(&m["title"])), creator: clean(&text(&m["creator"])), year: Some(text(&m["year"])).filter(|y| !y.is_empty()), licence, downloads: 0 };
    let rank = |fmt: &str| match fmt { "Flac" | "24bit Flac" => Some(0), "WAVE" => Some(1), "AIFF" => Some(2), "VBR MP3" | "320Kbps MP3" | "256Kbps MP3" | "MP3" | "128Kbps MP3" | "64Kbps MP3" => Some(3), _ => None };
    let files = v["files"].as_array().cloned().unwrap_or_default();
    let mut best: std::collections::BTreeMap<String, (i32, CatalogTrack)> = Default::default();
    for f in &files {
        let name = text(&f["name"]);
        let fmt = text(&f["format"]);
        let Some(r) = rank(&fmt) else { continue };
        let ext = Path::new(&name).extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
        if !["flac", "wav", "aif", "aiff", "mp3"].contains(&ext.as_str()) || name.contains("..") || name.starts_with('/') { continue; }
        let len = length(&f["length"]);
        if len.is_some_and(|l| l > MAX_TRACK_SECONDS) { continue; }
        let bytes = text(&f["size"]).parse::<u64>().ok();
        if bytes.is_some_and(|b| b > MAX_DOWNLOAD_BYTES) { continue; }
        // derivatives share the original's stem: group by stem so each track appears once
        let stem = Path::new(&name).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let original = text(&f["source"]) == "original";
        let score = r * 2 + if original { 0 } else { 1 };
        let title = Some(clean(&text(&f["title"]))).filter(|t| !t.is_empty()).unwrap_or_else(|| stem.replace('_', " "));
        let creator = Some(clean(&text(&f["creator"]))).filter(|t| !t.is_empty()).or_else(|| Some(clean(&text(&f["artist"]))).filter(|t| !t.is_empty())).unwrap_or_else(|| release.creator.clone());
        let t = CatalogTrack { release_id: id.into(), file: name.clone(), title, creator, length_s: len, bytes, format: fmt };
        if best.get(&stem).is_none_or(|(s, _)| score < *s) { best.insert(stem, (score, t)); }
    }
    let mut tracks: Vec<CatalogTrack> = best.into_values().map(|x| x.1).collect();
    tracks.sort_by(|a, b| a.file.cmp(&b.file));
    Ok(ReleaseDetail { release, tracks, page: format!("https://archive.org/details/{id}") })
}

pub fn search(query: &str, genre: &str, page: u32) -> Result<Vec<Release>> { Ok(parse_search(&get_json(&search_url(query, genre, page))?)) }

pub fn release(id: &str) -> Result<ReleaseDetail> {
    if !valid_id(id) { return Err(HostError::invalid("release id")); }
    parse_item(id, &get_json(&format!("{META}{id}"))?)
}

/// Local file name "Artist - Title.ext" (the library reads artist and title from it), filesystem-safe.
pub fn local_name(t: &CatalogTrack) -> String {
    let safe = |s: &str| s.chars().map(|c| if c.is_alphanumeric() || " ()&',.!+_".contains(c) { c } else if c == '-' { '‐' } else { ' ' }).collect::<String>()
        .split_whitespace().collect::<Vec<_>>().join(" ").chars().take(90).collect::<String>();
    let ext = Path::new(&t.file).extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_else(|| "mp3".into());
    let (a, mut ti) = (safe(&t.creator), safe(&t.title));
    // file titles often repeat the track number and the artist ("01 ‐ Artist ‐ Title"): keep the title
    let digits = ti.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits > 0 && digits <= 3 { ti = ti[digits..].trim_start_matches(|c: char| c == ' ' || c == '‐' || c == '.' || c == '_').to_string(); }
    if !a.is_empty() && ti.to_lowercase().starts_with(&a.to_lowercase()) {
        if let Some(rest) = ti.get(a.len()..) { ti = rest.trim_start_matches(|c: char| c == ' ' || c == '‐').to_string(); }
    }
    let ti = ti.trim_end_matches(|c: char| c == ' ' || c == '‐').to_string();
    let a = if a.is_empty() { "Unknown artist".into() } else { a };
    let ti = if ti.is_empty() { "Untitled".into() } else { ti };
    format!("{a} - {ti}.{ext}")
}

/// Downloads one track of a release into `dir` (re-checks the release licence and the file listing first)
/// and writes a licence note next to it. Returns the local path.
pub fn download(dir: &Path, release_id: &str, file: &str) -> Result<(PathBuf, Licence)> {
    let detail = release(release_id)?;
    let t = detail.tracks.iter().find(|t| t.file == file).ok_or_else(|| HostError::invalid("that file is not a playable track of this release"))?;
    std::fs::create_dir_all(dir)?;
    let dest = dir.join(local_name(t));
    if dest.exists() { return Ok((dest, detail.release.licence)); }
    let path_enc: String = file.split('/').map(enc).collect::<Vec<_>>().join("/");
    let url = format!("{DOWNLOAD}{release_id}/{path_enc}");
    let mut resp = agent().get(&url).call().map_err(|e| HostError::unavailable(format!("download failed: {e}")))?;
    let tmp = dest.with_extension("part");
    let mut out = std::fs::File::create(&tmp)?;
    let mut reader = resp.body_mut().with_config().limit(MAX_DOWNLOAD_BYTES + 1).reader();
    let mut total = 0u64;
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = match reader.read(&mut buf) { Ok(n) => n, Err(e) => { drop(out); std::fs::remove_file(&tmp).ok(); return Err(HostError::unavailable(format!("download interrupted: {e}"))); } };
        if n == 0 { break; }
        total += n as u64;
        if total > MAX_DOWNLOAD_BYTES { drop(out); std::fs::remove_file(&tmp).ok(); return Err(HostError::invalid("file larger than the download limit")); }
        std::io::Write::write_all(&mut out, &buf[..n])?;
    }
    drop(out);
    if total == 0 { std::fs::remove_file(&tmp).ok(); return Err(HostError::unavailable("empty download")); }
    std::fs::rename(&tmp, &dest)?;
    let note = serde_json::json!({ "source": detail.page, "file": file, "artist": t.creator, "title": t.title, "release": detail.release.title,
                                   "licence": detail.release.licence.name, "licence_url": detail.release.licence.url, "terms": detail.release.licence.summary });
    std::fs::write(dest.with_extension("licence.json"), serde_json::to_vec_pretty(&note)?)?;
    Ok((dest, detail.release.licence))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn licences_are_parsed_and_others_refused() {
        let l = licence("http://creativecommons.org/licenses/by-nc-sa/4.0/").unwrap();
        assert_eq!(l.name, "CC BY-NC-SA 4.0");
        assert!(!l.commercial_use && l.summary.contains("non-commercial"));
        assert!(licence("https://creativecommons.org/licenses/by/3.0").unwrap().commercial_use);
        assert_eq!(licence("http://creativecommons.org/publicdomain/zero/1.0/").unwrap().name, "CC0");
        assert!(licence("").is_none() && licence("http://example.com/licenses/by/4.0/").is_none() && licence("http://creativecommons.org/licenses/evil/1.0/").is_none());
    }
    #[test]
    fn search_skips_unlicensed_and_item_picks_one_file_per_track() {
        let s = json!({"response": {"docs": [
            {"identifier": "NS050", "title": "Another Day", "creator": "No-Source", "licenseurl": "http://creativecommons.org/licenses/by-nc-sa/4.0/", "downloads": 5},
            {"identifier": "ird059", "title": "No licence"}, {"identifier": "../etc", "licenseurl": "http://creativecommons.org/licenses/by/4.0/"}]}});
        let r = parse_search(&s);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].id, "NS050");
        let item = json!({"metadata": {"title": "EP", "creator": "Artist", "licenseurl": "http://creativecommons.org/licenses/by/4.0/"}, "files": [
            {"name": "01_track.flac", "format": "Flac", "source": "original", "length": "05:10", "size": "30000000", "title": "Track One"},
            {"name": "01_track.mp3", "format": "VBR MP3", "source": "derivative", "length": "310.2", "size": "7000000"},
            {"name": "02_mix.mp3", "format": "VBR MP3", "source": "original", "length": "3600", "size": "90000000"},
            {"name": "cover.jpg", "format": "JPEG", "source": "original"},
            {"name": "../x.mp3", "format": "VBR MP3", "source": "original", "length": "100"}]});
        let d = parse_item("ep1", &item).unwrap();
        assert_eq!(d.tracks.len(), 1, "{:?}", d.tracks);
        assert_eq!(d.tracks[0].file, "01_track.flac");
        assert_eq!(d.tracks[0].length_s, Some(310.0));
        assert_eq!(local_name(&d.tracks[0]), "Artist - Track One.flac");
        assert!(parse_item("x", &json!({"metadata": {"title": "t"}, "files": []})).is_err());
        let t = CatalogTrack { title: "01 - MonoChromatic - Immobility-".into(), creator: "MonoChromatic".into(), file: "a/01.mp3".into(), ..d.tracks[0].clone() };
        assert_eq!(local_name(&t), "MonoChromatic - Immobility.mp3");
    }
}
