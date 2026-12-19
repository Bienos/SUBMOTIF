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
            let nc = terms.contains(&"nc") || terms.iter().any(|t| t.starts_with("sampling"));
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
    fetch_file(&format!("{DOWNLOAD}{release_id}/{path_enc}"), &dest)?;
    let note = serde_json::json!({ "source": detail.page, "file": file, "artist": t.creator, "title": t.title, "release": detail.release.title,
                                   "licence": detail.release.licence.name, "licence_url": detail.release.licence.url, "terms": detail.release.licence.summary });
    std::fs::write(dest.with_extension("licence.json"), serde_json::to_vec_pretty(&note)?)?;
    Ok((dest, detail.release.licence))
}

/// Streams a URL to `dest` (via a .part file) with the size cap; nothing is left behind on failure.
fn fetch_file(url: &str, dest: &Path) -> Result<()> {
    let mut resp = agent().get(url).call().map_err(|e| HostError::unavailable(format!("download failed: {e}")))?;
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
    std::fs::rename(&tmp, dest)?;
    Ok(())
}

// ------------------------------------------------------------------ track-level sources: ccMixter, Jamendo

/// Free sources beyond the Internet Archive. ccMixter needs no key; Jamendo needs the user's own free client id.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Source { Ccmixter, Jamendo }

/// One downloadable track with its licence, as offered by a track-level source.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FreeTrack { pub source: Source, pub id: String, pub title: String, pub artist: String, pub length_s: Option<f64>, pub bpm: Option<f64>,
                       pub licence: Licence, pub page: String, pub tags: Vec<String>, #[serde(skip)] pub url: String }

const CCM: &str = "https://ccmixter.org/api/query";
const JAMENDO: &str = "https://api.jamendo.com/v3.0/tracks/";

/// ccMixter tempo tags are 5-BPM buckets: bpm_120_125.
pub fn ccmixter_bpm_tag(bpm: f64) -> String { let lo = ((bpm / 5.0).floor() * 5.0) as i64; format!("bpm_{}_{}", lo, lo + 5) }

/// Results per page. ccMixter's server intermittently answers 502 for larger pages (single records always
/// work), so a page is fetched in chunks of [`CCM_CHUNK`] with a record-by-record fallback.
pub const CCM_PAGE: u32 = 16;
pub const CCM_CHUNK: u32 = 4;

pub fn ccmixter_url(genre: &str, bpm: Option<f64>, offset: u32, limit: u32) -> String {
    let mut tags: Vec<String> = genre.split([',', ' ']).map(|t| t.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').collect::<String>().to_ascii_lowercase()).filter(|t| !t.is_empty()).take(3).collect();
    if let Some(b) = bpm.filter(|b| (60.0..=200.0).contains(b)) { tags.push(ccmixter_bpm_tag(b)); }
    format!("{CCM}?f=json&tags={}&type=all&limit={limit}&offset={offset}&sort=rank", enc(&tags.join(",")))
}

fn ccmixter_page(genre: &str, bpm: Option<f64>, page: u32) -> Result<Vec<FreeTrack>> {
    let start = (page.clamp(1, 50) - 1) * CCM_PAGE;
    let (mut out, mut ok_any, mut last_err) = (Vec::new(), false, None);
    for c in 0..CCM_PAGE / CCM_CHUNK {
        let off = start + c * CCM_CHUNK;
        let chunk = get_json(&ccmixter_url(genre, bpm, off, CCM_CHUNK)).or_else(|_| get_json(&ccmixter_url(genre, bpm, off, CCM_CHUNK)));
        match chunk {
            Ok(v) => { ok_any = true; let n = v.as_array().map_or(0, |a| a.len()); out.extend(parse_ccmixter(&v)); if (n as u32) < CCM_CHUNK { break; } }
            Err(_) => for k in 0..CCM_CHUNK {   // skip whatever record breaks the server's page
                match get_json(&ccmixter_url(genre, bpm, off + k, 1)) { Ok(v) => { ok_any = true; out.extend(parse_ccmixter(&v)); } Err(e) => last_err = Some(e) }
            },
        }
    }
    if !ok_any { return Err(last_err.unwrap_or_else(|| HostError::unavailable("ccMixter did not answer"))); }
    Ok(out)
}

pub fn parse_ccmixter(v: &Value) -> Vec<FreeTrack> {
    v.as_array().map(|a| a.iter().filter_map(|r| {
        let id = r["upload_id"].as_u64()?.to_string();
        let licence = licence(&text(&r["license_url"]))?;
        let f = r["files"].as_array()?.iter().find(|f| f["file_format_info"]["default-ext"].as_str() == Some("mp3") || text(&f["download_url"]).ends_with(".mp3"))?;
        let url = text(&f["download_url"]);
        if !url.starts_with("https://ccmixter.org/content/") && !url.starts_with("http://ccmixter.org/content/") { return None; }
        let url = url.replacen("http://", "https://", 1);
        if text(&f["file_rawsize"]).parse::<u64>().ok().is_some_and(|b| b > MAX_DOWNLOAD_BYTES) { return None; }
        let len = length(&f["file_format_info"]["ps"]);
        if len.is_some_and(|l| l > MAX_TRACK_SECONDS) { return None; }
        let tags = text(&r["upload_extra"]["usertags"]).split(',').map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).take(8).collect();
        Some(FreeTrack { source: Source::Ccmixter, id, title: clean(&text(&r["upload_name"])), artist: clean(&text(&r["user_name"])), length_s: len,
                         bpm: r["upload_extra"]["bpm"].as_f64().filter(|b| *b > 40.0 && *b < 250.0), licence, page: text(&r["file_page_url"]), tags, url })
    }).collect()).unwrap_or_default()
}

pub fn valid_client_id(id: &str) -> bool { !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric()) }

pub fn jamendo_url(client_id: &str, query: &str, genre: &str, bpm: Option<f64>, page: u32) -> String {
    let words: String = query.chars().filter(|c| c.is_alphanumeric() || *c == ' ').take(80).collect();
    let genre: String = genre.chars().filter(|c| c.is_ascii_alphanumeric()).take(30).collect::<String>().to_ascii_lowercase();
    let mut u = format!("{JAMENDO}?client_id={}&format=json&limit=24&offset={}&audiodownload_allowed=true&include=licenses+musicinfo&order=popularity_total", enc(client_id), (page.clamp(1, 50) - 1) * 24);
    if !words.trim().is_empty() { u.push_str(&format!("&search={}", enc(words.trim()))); }
    if !genre.is_empty() { u.push_str(&format!("&tags={}", enc(&genre))); }
    if let Some(b) = bpm.filter(|b| (60.0..=200.0).contains(b)) { u.push_str(&format!("&speed={}", if b < 100.0 { "medium" } else if b < 130.0 { "high" } else { "veryhigh" })); }
    u
}

pub fn parse_jamendo(v: &Value) -> Result<Vec<FreeTrack>> {
    if v["headers"]["status"].as_str() == Some("failed") {
        return Err(HostError::invalid(format!("Jamendo refused the request: {}", text(&v["headers"]["error_message"]))));
    }
    Ok(v["results"].as_array().map(|a| a.iter().filter_map(|r| {
        if r["audiodownload_allowed"].as_bool() == Some(false) { return None; }
        let licence = licence(&text(&r["license_ccurl"]))?;
        let url = text(&r["audiodownload"]);
        let host_ok = url.strip_prefix("https://").and_then(|x| x.split('/').next()).is_some_and(|h| h == "jamendo.com" || h.ends_with(".jamendo.com"));
        if !host_ok { return None; }
        let len = r["duration"].as_f64();
        if len.is_some_and(|l| l > MAX_TRACK_SECONDS) { return None; }
        let tags = r["musicinfo"]["tags"]["genres"].as_array().map(|g| g.iter().filter_map(|x| x.as_str().map(String::from)).take(8).collect()).unwrap_or_default();
        Some(FreeTrack { source: Source::Jamendo, id: text(&r["id"]), title: clean(&text(&r["name"])), artist: clean(&text(&r["artist_name"])), length_s: len, bpm: None,
                         licence, page: text(&r["shareurl"]), tags, url })
    }).collect()).unwrap_or_default())
}

pub fn search_tracks(source: Source, client_id: Option<&str>, query: &str, genre: &str, bpm: Option<f64>, page: u32) -> Result<Vec<FreeTrack>> {
    match source {
        Source::Ccmixter => ccmixter_page(genre, bpm, page),
        Source::Jamendo => {
            let id = client_id.filter(|c| valid_client_id(c)).ok_or_else(|| HostError::invalid("add your free Jamendo client id first"))?;
            parse_jamendo(&get_json(&jamendo_url(id, query, genre, bpm, page))?)
        }
    }
}

/// Re-reads the track from its source by id (never trusts a URL from the UI), downloads it and writes the licence note.
pub fn download_track(dir: &Path, source: Source, client_id: Option<&str>, id: &str) -> Result<(PathBuf, FreeTrack)> {
    if id.is_empty() || id.len() > 20 || !id.bytes().all(|b| b.is_ascii_digit()) { return Err(HostError::invalid("track id")); }
    let found = match source {
        // ccMixter's file server refuses downloads from applications (HTTP 403, checked 19 Dec 2026): the user
        // downloads on the track page with the site's own button and imports the file. Never worked around.
        Source::Ccmixter => return Err(HostError::invalid("ccMixter only allows downloads from its website — use “Download on ccMixter”, then import the file")),
        Source::Jamendo => {
            let c = client_id.filter(|c| valid_client_id(c)).ok_or_else(|| HostError::invalid("add your free Jamendo client id first"))?;
            parse_jamendo(&get_json(&format!("{JAMENDO}?client_id={}&format=json&id={id}&include=licenses+musicinfo", enc(c)))?)?
        }
    };
    let t = found.into_iter().find(|t| t.id == id).ok_or_else(|| HostError::invalid("that track is not available for free download"))?;
    std::fs::create_dir_all(dir)?;
    let ct = CatalogTrack { release_id: String::new(), file: format!("{id}.mp3"), title: t.title.clone(), creator: t.artist.clone(), length_s: t.length_s, bytes: None, format: "MP3".into() };
    let dest = dir.join(local_name(&ct));
    if !dest.exists() {
        fetch_file(&t.url, &dest)?;
        let note = serde_json::json!({ "source": t.page, "provider": format!("{:?}", t.source), "artist": t.artist, "title": t.title,
                                       "licence": t.licence.name, "licence_url": t.licence.url, "terms": t.licence.summary });
        std::fs::write(dest.with_extension("licence.json"), serde_json::to_vec_pretty(&note)?)?;
    }
    Ok((dest, t))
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
    #[test]
    fn ccmixter_and_jamendo_parsers_keep_only_licensed_tracks_from_their_own_hosts() {
        assert_eq!(ccmixter_bpm_tag(123.4), "bpm_120_125");
        assert!(ccmixter_url("deep house", Some(124.0), 16, 4).contains("tags=deep%2Chouse%2Cbpm_120_125&type=all&limit=4&offset=16"));
        let c = json!([
            {"upload_id": 1, "upload_name": "Groove", "user_name": "ann", "license_url": "http://creativecommons.org/licenses/by/3.0/", "file_page_url": "https://ccmixter.org/files/ann/1",
             "upload_extra": {"bpm": 124, "usertags": "house,electronic"}, "files": [{"download_url": "https://ccmixter.org/content/ann/ann_-_Groove.mp3", "file_rawsize": 5000000, "file_format_info": {"default-ext": "mp3", "ps": "4:10"}}]},
            {"upload_id": 2, "upload_name": "Elsewhere", "user_name": "bob", "license_url": "http://creativecommons.org/licenses/by/3.0/",
             "upload_extra": {}, "files": [{"download_url": "https://evil.example/x.mp3", "file_format_info": {"default-ext": "mp3"}}]},
            {"upload_id": 3, "upload_name": "No licence", "user_name": "cy", "license_url": "", "upload_extra": {}, "files": [{"download_url": "https://ccmixter.org/content/c/x.mp3", "file_format_info": {"default-ext": "mp3"}}]}]);
        let r = parse_ccmixter(&c);
        assert_eq!(r.len(), 1);
        assert_eq!((r[0].bpm, r[0].length_s, r[0].tags.len()), (Some(124.0), Some(250.0), 2));
        let j = json!({"headers": {"status": "success"}, "results": [
            {"id": "77", "name": "Sunrise", "artist_name": "Dee", "duration": 301, "audiodownload_allowed": true, "audiodownload": "https://prod-1.storage.jamendo.com/download/track/77/mp32/",
             "license_ccurl": "http://creativecommons.org/licenses/by-nc-sa/3.0/", "shareurl": "https://www.jamendo.com/track/77", "musicinfo": {"tags": {"genres": ["house"]}}},
            {"id": "78", "name": "Locked", "artist_name": "E", "audiodownload_allowed": false, "audiodownload": "https://prod-1.storage.jamendo.com/x", "license_ccurl": "http://creativecommons.org/licenses/by/3.0/"},
            {"id": "79", "name": "Spoof", "artist_name": "F", "audiodownload_allowed": true, "audiodownload": "https://jamendo.com.evil.example/x", "license_ccurl": "http://creativecommons.org/licenses/by/3.0/"}]});
        let r = parse_jamendo(&j).unwrap();
        assert_eq!(r.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(), vec!["77"]);
        assert!(!r[0].licence.commercial_use);
        assert!(parse_jamendo(&json!({"headers": {"status": "failed", "error_message": "bad client"}})).is_err());
        assert!(!licence("http://creativecommons.org/licenses/sampling+/1.0/").unwrap().commercial_use);
    }
}
