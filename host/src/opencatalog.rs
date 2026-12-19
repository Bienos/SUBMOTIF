//! Open-licence catalogue import (ADR-076): Internet Archive netlabels and ccMixter. Only items under CC0, public domain,
//! CC BY or CC BY-SA are searched, shown or downloaded; every other licence (NC, ND, sampling, unknown, missing) is refused
//! here, from the item's own licence address and not from a search listing. The licence, source and creator are stored
//! on the imported asset (`asset_licences`) and travel into the cue sheet, the portable project and a credits file next
//! to a rendered WAV. Network access is default-deny (`providers::allowed`), one request per second per provider, a
//! descriptive User-Agent without personal data, `Retry-After` honoured on 429/503, redirects followed by hand and only
//! inside the provider's own hosts over https, downloads capped in size and checked against the listed size.
//!
//! Not legal advice: attribution text names what the licences ask for (credit, licence link, a note that changes were
//! made, share-alike for BY-SA); whether a given use of a mix is allowed stays with the person who publishes it.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::library::SUPPORTED;
use crate::util::now_utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const INTERNET_ARCHIVE: &str = "internet_archive";
pub const CCMIXTER: &str = "ccmixter";
/// The `providers.rs` capability that gates every request here.
pub const CAPABILITY: &str = "open_licence_download";
pub use crate::musicbrainz::USER_AGENT;

/// Largest audio file taken in one import (the library's own cap is 2 GiB).
pub const MAX_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;
const MAX_JSON_BYTES: u64 = 8 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;
const MAX_RETRIES: u32 = 3;
/// Longest `Retry-After` that is waited out; a provider asking for more is reported instead.
const MAX_RETRY_WAIT_S: u64 = 60;
pub const MAX_RESULTS: usize = 50;

// ------------------------------------------------------------------------------------------------ licences

/// A licence this build may use. `id`: cc0 | pd | cc-by | cc-by-sa.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Licence { pub id: String, pub url: String, pub label: String }

fn is_version(v: &str) -> bool {
    let mut it = v.split('.');
    let (a, b) = (it.next(), it.next());
    it.next().is_none() && a.is_some_and(|x| !x.is_empty() && x.len() <= 2 && x.bytes().all(|c| c.is_ascii_digit())) && b.is_some_and(|x| !x.is_empty() && x.len() <= 2 && x.bytes().all(|c| c.is_ascii_digit()))
}

/// Reads a Creative Commons licence address (as found in item metadata) and accepts CC0, public domain marks and
/// dedications, CC BY and CC BY-SA of any version and jurisdiction. Everything else is refused with the reason.
pub fn parse_licence(url: &str) -> std::result::Result<Licence, String> {
    let u = url.trim();
    let rest = u.strip_prefix("https://").or_else(|| u.strip_prefix("http://")).ok_or("licence is not given as a web address")?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    if host != "creativecommons.org" && host != "www.creativecommons.org" { return Err("licence address is not on creativecommons.org".into()); }
    let path = path.split(['?', '#']).next().unwrap_or("");
    let mut seg: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    while seg.last().is_some_and(|l| *l == "legalcode" || l.starts_with("deed")) { seg.pop(); }
    let canon = |s: &[&str]| format!("https://creativecommons.org/{}/", s.join("/"));
    match seg.as_slice() {
        ["publicdomain", "zero", v] if is_version(v) => Ok(Licence { id: "cc0".into(), url: canon(&seg), label: format!("CC0 {v}") }),
        ["publicdomain", "mark", v] if is_version(v) => Ok(Licence { id: "pd".into(), url: canon(&seg), label: format!("Public Domain Mark {v}") }),
        ["licenses", "publicdomain"] => Ok(Licence { id: "pd".into(), url: canon(&seg), label: "Public Domain Dedication".into() }),
        ["licenses", kind, v, rest @ ..] if is_version(v) && rest.len() <= 1 && rest.iter().all(|j| (2..=3).contains(&j.len()) && j.bytes().all(|c| c.is_ascii_alphabetic())) => {
            let tokens: Vec<&str> = kind.split('-').collect();
            let juris = rest.first().map(|j| format!(" {}", j.to_uppercase())).unwrap_or_default();
            match *kind {
                "by" => Ok(Licence { id: "cc-by".into(), url: canon(&seg), label: format!("CC BY {v}{juris}") }),
                "by-sa" => Ok(Licence { id: "cc-by-sa".into(), url: canon(&seg), label: format!("CC BY-SA {v}{juris}") }),
                _ if tokens.contains(&"nc") => Err("non-commercial licences are not used".into()),
                _ if tokens.contains(&"nd") => Err("no-derivatives licences are not used".into()),
                _ => Err("licence is not CC0, public domain, CC BY or CC BY-SA".into()),
            }
        }
        _ => Err("not a recognised Creative Commons licence address".into()),
    }
}

// ------------------------------------------------------------------------------------------------ data

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Hit {
    pub provider: String,
    pub item_id: String,
    pub title: String,
    pub creator: String,
    pub licence: Licence,
    pub page_url: String,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FileChoice {
    /// the provider's name for the file (shown, and what `import` takes)
    pub name: String,
    pub format: String,
    pub size_bytes: Option<u64>,
    /// the track's own title where the provider lists one
    pub title: Option<String>,
    #[serde(skip)]
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Item { pub hit: Hit, pub files: Vec<FileChoice> }

#[derive(Debug, Clone, Serialize)]
pub struct SearchResult { pub hits: Vec<Hit>, /// listed items skipped for their licence (NC, ND, unknown), by reason
    pub refused: Vec<(String, usize)> }

pub fn provider_name(id: &str) -> &'static str { match id { INTERNET_ARCHIVE => "Internet Archive", CCMIXTER => "ccMixter", _ => "?" } }

// ------------------------------------------------------------------------------------------------ parsing (pure)

/// Internet Archive identifiers: what `/details/` and `/download/` accept; nothing that could change a path.
pub fn valid_ia_identifier(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && s.as_bytes()[0].is_ascii_alphanumeric() && s.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}

fn text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.trim().to_string()).filter(|s| !s.is_empty()),
        Value::Array(a) => { let j = a.iter().filter_map(text).collect::<Vec<_>>().join(", "); (!j.is_empty()).then_some(j) }
        _ => None,
    }
}
fn number(v: &Value) -> Option<u64> { v.as_u64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok())) }
fn clip(s: &str, n: usize) -> String { s.chars().filter(|c| !c.is_control()).take(n).collect() }

fn add_refused(r: &mut Vec<(String, usize)>, why: String) { match r.iter_mut().find(|x| x.0 == why) { Some(x) => x.1 += 1, None => r.push((why, 1)) } }

/// `advancedsearch.php` response → hits. Items whose own licence address is not usable are counted, not listed.
pub fn parse_ia_search(v: &Value) -> SearchResult {
    let (mut hits, mut refused) = (Vec::new(), Vec::new());
    for d in v["response"]["docs"].as_array().into_iter().flatten() {
        let Some(id) = d["identifier"].as_str().filter(|s| valid_ia_identifier(s)) else { continue };
        match d["licenseurl"].as_str().ok_or_else(|| "no licence stated".to_string()).and_then(parse_licence) {
            Ok(licence) => hits.push(Hit { provider: INTERNET_ARCHIVE.into(), item_id: id.into(), title: clip(&text(&d["title"]).unwrap_or_else(|| id.into()), 200),
                creator: clip(&text(&d["creator"]).unwrap_or_else(|| "unknown".into()), 200), licence, page_url: format!("https://archive.org/details/{id}"), size_bytes: number(&d["item_size"]) }),
            Err(why) => add_refused(&mut refused, why),
        }
    }
    SearchResult { hits, refused }
}

/// A file name inside an Internet Archive item: relative, no `..`, no control characters.
fn safe_relative(name: &str) -> bool {
    !name.is_empty() && name.len() <= 300 && !name.starts_with('/') && !name.contains('\\') && !name.chars().any(|c| c.is_control())
        && name.split('/').all(|p| !p.is_empty() && p != "." && p != "..")
}

fn audio_ext(name: &str) -> Option<String> {
    let ext = name.rsplit_once('.')?.1.to_ascii_lowercase();
    SUPPORTED.contains(&ext.as_str()).then_some(ext)
}

pub fn percent_encode(s: &str, keep_slash: bool) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) || (keep_slash && b == b'/') { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// `/metadata/<id>` response → item with its audio files. Refuses the item when its licence is not usable.
pub fn parse_ia_item(id: &str, v: &Value, base: &str) -> std::result::Result<Item, String> {
    let m = &v["metadata"];
    let licence = m["licenseurl"].as_str().ok_or("this item states no licence")?;
    let licence = parse_licence(licence)?;
    let files = v["files"].as_array().into_iter().flatten().filter_map(|f| {
        let name = f["name"].as_str()?;
        if f["source"].as_str() == Some("metadata") || !safe_relative(name) || audio_ext(name).is_none() { return None; }
        let size = number(&f["size"]);
        if size.is_some_and(|s| s > MAX_DOWNLOAD_BYTES) { return None; }
        Some(FileChoice { name: name.into(), format: clip(f["format"].as_str().unwrap_or(""), 40), size_bytes: size, title: text(&f["title"]).map(|t| clip(&t, 200)),
            download_url: format!("{base}/download/{id}/{}", percent_encode(name, true)) })
    }).collect();
    Ok(Item { hit: Hit { provider: INTERNET_ARCHIVE.into(), item_id: id.into(), title: clip(&text(&m["title"]).unwrap_or_else(|| id.into()), 200),
        creator: clip(&text(&m["creator"]).unwrap_or_else(|| "unknown".into()), 200), licence, page_url: format!("https://archive.org/details/{id}"), size_bytes: number(&v["item_size"]) }, files })
}

/// ccMixter `api/query?f=json` response (an array of uploads) → items with their audio files. Items with a licence that
/// is not usable are counted in `refused`.
pub fn parse_ccmixter(v: &Value) -> (Vec<Item>, Vec<(String, usize)>) {
    let (mut items, mut refused) = (Vec::new(), Vec::new());
    let arr = v.as_array().cloned().or_else(|| v["uploads"].as_array().cloned()).unwrap_or_default();
    for u in &arr {
        let Some(id) = number(&u["upload_id"]).map(|n| n.to_string()) else { continue };
        let licence = match u["license_url"].as_str().ok_or_else(|| "no licence stated".to_string()).and_then(parse_licence) {
            Ok(l) => l,
            Err(why) => { add_refused(&mut refused, why); continue }
        };
        let files: Vec<FileChoice> = u["files"].as_array().into_iter().flatten().filter_map(|f| {
            let url = f["download_url"].as_str()?;
            let name = f["file_name"].as_str().map(String::from).or_else(|| url.rsplit('/').next().map(String::from))?;
            audio_ext(&name)?;
            if name.contains('/') || name.chars().any(|c| c.is_control()) { return None; }
            let size = number(&f["file_rawsize"]);
            if size.is_some_and(|s| s > MAX_DOWNLOAD_BYTES) { return None; }
            Some(FileChoice { name: name.clone(), format: audio_ext(&name).unwrap_or_default(), size_bytes: size, title: None, download_url: url.into() })
        }).collect();
        let page = u["file_page_url"].as_str().filter(|p| p.starts_with("https://ccmixter.org/") || p.starts_with("http://ccmixter.org/")).map(String::from)
            .unwrap_or_else(|| format!("https://ccmixter.org/files/{}", percent_encode(u["user_name"].as_str().unwrap_or(""), false)));
        items.push(Item { hit: Hit { provider: CCMIXTER.into(), item_id: id, title: clip(&text(&u["upload_name"]).unwrap_or_else(|| "untitled".into()), 200),
            creator: clip(&text(&u["user_real_name"]).or_else(|| text(&u["user_name"])).unwrap_or_else(|| "unknown".into()), 200), licence, page_url: page,
            size_bytes: files.iter().filter_map(|f| f.size_bytes).max() }, files });
    }
    (items, refused)
}

/// Words of a search box as query terms: letters, digits and a few joiners only, at most 8 words, 40 characters each.
pub fn query_terms(q: &str) -> Vec<String> {
    q.split(|c: char| !(c.is_alphanumeric() || c == '\'' || c == '_')).filter(|w| !w.is_empty()).take(8).map(|w| w.chars().take(40).collect()).collect()
}

/// A readable, filesystem-safe file name stem.
pub fn safe_name(s: &str, max: usize) -> String {
    let mut o = String::new();
    for c in s.chars() {
        let ok = c.is_alphanumeric() || " -_.()".contains(c);
        let c = if ok { c } else { '_' };
        if c == ' ' && o.ends_with(' ') { continue }
        o.push(c);
        if o.chars().count() >= max { break }
    }
    let t = o.trim_matches(|c: char| c == '.' || c == ' ' || c == '_').to_string();
    if t.is_empty() { "untitled".into() } else { t }
}

// ------------------------------------------------------------------------------------------------ network

static LAST: Mutex<Option<HashMap<String, Instant>>> = Mutex::new(None);

#[derive(Debug, Clone)]
enum Reach { Internet, /// tests only: the server on this loopback port, no proxy
    Loopback(u16) }

pub struct Client {
    ia_base: String,
    cc_base: String,
    reach: Reach,
    min_interval: Duration,
    max_retry_wait: Duration,
}

impl Default for Client {
    fn default() -> Self { Client { ia_base: "https://archive.org".into(), cc_base: "https://ccmixter.org".into(), reach: Reach::Internet, min_interval: Duration::from_millis(1100), max_retry_wait: Duration::from_secs(MAX_RETRY_WAIT_S) } }
}

impl Client {
    /// For tests: both providers served by one loopback server; nothing else is reachable.
    pub fn loopback(port: u16) -> Client {
        let b = format!("http://127.0.0.1:{port}");
        Client { ia_base: b.clone(), cc_base: b, reach: Reach::Loopback(port), min_interval: Duration::ZERO, max_retry_wait: Duration::from_secs(3) }
    }


    /// Only the provider's own hosts, https (loopback in tests).
    fn host_ok(&self, provider: &str, url: &str) -> bool {
        match &self.reach {
            Reach::Loopback(p) => url.starts_with(&format!("http://127.0.0.1:{p}/")),
            Reach::Internet => {
                let Some(rest) = url.strip_prefix("https://") else { return false };
                let host = rest.split(['/', '?', '#']).next().unwrap_or("");
                if host.contains('@') || host.contains(':') { return false }
                let root = if provider == CCMIXTER { "ccmixter.org" } else { "archive.org" };
                host == root || host.strip_suffix(root).is_some_and(|p| p.ends_with('.') && p.len() > 1)
            }
        }
    }

    fn agent(&self, secs: u64) -> ureq::Agent {
        let b = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(secs))).user_agent(USER_AGENT)
            .http_status_as_error(false).max_redirects(0).max_redirects_will_error(false);
        let b = if matches!(self.reach, Reach::Internet) { b.proxy(ureq::Proxy::try_from_env()) } else { b.proxy(None) };
        b.build().into()
    }

    fn pace(&self, provider: &str) {
        let mut g = LAST.lock().unwrap();
        let map = g.get_or_insert_with(HashMap::new);
        if let Some(t) = map.get(provider) { let wait = self.min_interval.saturating_sub(t.elapsed()); if !wait.is_zero() { std::thread::sleep(wait); } }
        map.insert(provider.to_string(), Instant::now());
    }

    /// GET with the provider's hosts enforced on every hop, one request per second, `Retry-After` honoured on 429/503.
    fn get(&self, provider: &str, url: &str, secs: u64) -> Result<ureq::http::Response<ureq::Body>> {
        let name = provider_name(provider);
        let agent = self.agent(secs);
        let mut url = url.to_string();
        let mut retries = 0;
        for _ in 0..=MAX_REDIRECTS {
            if !self.host_ok(provider, &url) { return Err(HostError::invalid(format!("{name}: address outside {name}'s own hosts refused"))); }
            self.pace(provider);
            let resp = agent.get(&url).call().map_err(|e| HostError::unavailable(format!("{name} request failed: {e}")))?;
            let status = resp.status().as_u16();
            match status {
                200..=299 => return Ok(resp),
                429 | 503 => {
                    let wait = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.trim().parse::<u64>().ok()).unwrap_or(2u64 << retries).max(1);
                    if retries >= MAX_RETRIES || Duration::from_secs(wait) > self.max_retry_wait {
                        return Err(HostError::unavailable(format!("{name} is rate-limiting this connection (HTTP {status}, asks to wait {wait} s); try again later")));
                    }
                    std::thread::sleep(Duration::from_secs(wait));
                    retries += 1;
                }
                301 | 302 | 303 | 307 | 308 => {
                    let loc = resp.headers().get("location").and_then(|v| v.to_str().ok()).ok_or_else(|| HostError::unavailable(format!("{name}: redirect without a target")))?;
                    url = if loc.starts_with("https://") || loc.starts_with("http://") { loc.to_string() }
                          else if loc.starts_with('/') { let o = url.splitn(4, '/').take(3).collect::<Vec<_>>().join("/"); format!("{o}{loc}") }
                          else { return Err(HostError::unavailable(format!("{name}: unsupported redirect"))) };
                }
                s => return Err(HostError::unavailable(format!("{name} answered HTTP {s}"))),
            }
        }
        Err(HostError::unavailable(format!("{name}: too many redirects")))
    }

    fn json(&self, provider: &str, url: &str) -> Result<Value> {
        let mut r = self.get(provider, url, 30)?;
        let body = r.body_mut().with_config().limit(MAX_JSON_BYTES).read_to_string().map_err(|e| HostError::unavailable(format!("{} response unreadable: {e}", provider_name(provider))))?;
        serde_json::from_str(&body).map_err(|e| HostError::unavailable(format!("{} response is not JSON: {e}", provider_name(provider))))
    }

    /// Searches one provider; only items under a usable licence come back.
    pub fn search(&self, provider: &str, query: &str, limit: usize) -> Result<SearchResult> {
        let limit = limit.clamp(1, MAX_RESULTS);
        let terms = query_terms(query);
        match provider {
            INTERNET_ARCHIVE => {
                let mut q = String::from("collection:netlabels AND mediatype:audio AND (licenseurl:*licenses\\/by\\/* OR licenseurl:*licenses\\/by-sa\\/* OR licenseurl:*publicdomain*)");
                if !terms.is_empty() { q.push_str(&format!(" AND ({})", terms.join(" AND "))); }
                let url = format!("{}/advancedsearch.php?q={}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=licenseurl&fl%5B%5D=item_size&rows={limit}&sort%5B%5D=downloads+desc&output=json",
                    self.ia_base, percent_encode(&q, false));
                Ok(parse_ia_search(&self.json(provider, &url)?))
            }
            CCMIXTER => {
                // the service's own filter is not relied on: every record's licence address is read here
                let url = format!("{}/api/query?f=json&limit={}&search={}&search_type=all&sort=rank&ord=desc", self.cc_base, limit * 3, percent_encode(&terms.join(" "), false));
                let (items, refused) = parse_ccmixter(&self.json(provider, &url)?);
                Ok(SearchResult { hits: items.into_iter().filter(|i| !i.files.is_empty()).take(limit).map(|i| i.hit).collect(), refused })
            }
            _ => Err(HostError::invalid("unknown catalogue")),
        }
    }

    /// One item with its audio files; refused when the item's own licence is not usable.
    pub fn item(&self, provider: &str, item_id: &str) -> Result<Item> {
        match provider {
            INTERNET_ARCHIVE => {
                if !valid_ia_identifier(item_id) { return Err(HostError::invalid("not an Internet Archive identifier")); }
                let v = self.json(provider, &format!("{}/metadata/{item_id}", self.ia_base))?;
                parse_ia_item(item_id, &v, &self.ia_base).map_err(|e| HostError::invalid(format!("'{item_id}': {e}")))
            }
            CCMIXTER => {
                if item_id.is_empty() || item_id.len() > 12 || !item_id.bytes().all(|c| c.is_ascii_digit()) { return Err(HostError::invalid("not a ccMixter upload number")); }
                let v = self.json(provider, &format!("{}/api/query?f=json&ids={item_id}", self.cc_base))?;
                let (items, refused) = parse_ccmixter(&v);
                items.into_iter().find(|i| i.hit.item_id == item_id)
                    .ok_or_else(|| HostError::invalid(match refused.first() { Some((why, _)) => format!("upload {item_id}: {why}"), None => format!("upload {item_id} not found") }))
            }
            _ => Err(HostError::invalid("unknown catalogue")),
        }
    }

    /// Downloads one audio file to `dir` (created), size-capped and checked against the listed size. Returns the path.
    pub fn download(&self, provider: &str, file: &FileChoice, dir: &Path, stem: &str) -> Result<PathBuf> {
        let ext = audio_ext(&file.name).ok_or_else(|| HostError::invalid("not a supported audio file"))?;
        std::fs::create_dir_all(dir)?;
        let dest = dir.join(format!("{}.{ext}", safe_name(stem, 120)));
        let part = dest.with_extension(format!("{ext}.part"));
        let mut resp = self.get(provider, &file.download_url, 900)?;
        let declared = resp.headers().get("content-length").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok());
        if declared.is_some_and(|n| n > MAX_DOWNLOAD_BYTES) { return Err(HostError::invalid("file is larger than the import limit")); }
        let result = (|| -> Result<u64> {
            let mut out = std::fs::File::create(&part)?;
            let mut rd = resp.body_mut().as_reader().take(MAX_DOWNLOAD_BYTES + 1);
            let mut buf = vec![0u8; 64 * 1024];
            let mut n = 0u64;
            loop {
                let k = rd.read(&mut buf).map_err(|e| HostError::unavailable(format!("download interrupted: {e}")))?;
                if k == 0 { break }
                out.write_all(&buf[..k])?;
                n += k as u64;
            }
            out.flush()?;
            if n > MAX_DOWNLOAD_BYTES { return Err(HostError::invalid("file is larger than the import limit")); }
            if n == 0 { return Err(HostError::unavailable("empty download")); }
            if let Some(want) = file.size_bytes.or(declared) { if want != n { return Err(HostError::unavailable(format!("download is {n} bytes, expected {want}"))); } }
            Ok(n)
        })();
        match result {
            Ok(_) => { std::fs::rename(&part, &dest)?; Ok(dest) }
            Err(e) => { let _ = std::fs::remove_file(&part); Err(e) }
        }
    }
}

// ------------------------------------------------------------------------------------------------ lineage on the asset

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Lineage {
    pub asset_id: String, pub provider: String, pub item_id: String, pub page_url: String, pub download_url: String,
    pub title: String, pub creator: String, pub licence: Licence, pub retrieved_at: String,
}

pub fn record(db: &Db, l: &Lineage) -> Result<()> {
    db.conn.execute("INSERT OR REPLACE INTO asset_licences(asset_id, provider, item_id, page_url, download_url, title, creator, licence, licence_url, licence_label, retrieved_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
        params![l.asset_id, l.provider, l.item_id, l.page_url, l.download_url, l.title, l.creator, l.licence.id, l.licence.url, l.licence.label, l.retrieved_at])?;
    Ok(())
}

pub fn lineage_of(db: &Db, asset_id: &str) -> Result<Vec<Lineage>> {
    let mut st = db.conn.prepare("SELECT asset_id, provider, item_id, page_url, download_url, title, creator, licence, licence_url, licence_label, retrieved_at FROM asset_licences WHERE asset_id=?1 ORDER BY retrieved_at")?;
    let rows = st.query_map([asset_id], |r| Ok(Lineage { asset_id: r.get(0)?, provider: r.get(1)?, item_id: r.get(2)?, page_url: r.get(3)?, download_url: r.get(4)?, title: r.get(5)?, creator: r.get(6)?,
        licence: Licence { id: r.get(7)?, url: r.get(8)?, label: r.get(9)? }, retrieved_at: r.get(10)? }))?;
    Ok(rows.flatten().collect())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Credit { pub title: String, pub creator: String, pub provider: String, pub licence_id: String, pub licence_label: String, pub licence_url: String, pub page_url: String }

/// Credits for a set of assets (the tracks and layers of a project), one per source item, in the order given.
pub fn credits_for(db: &Db, asset_ids: &[&str]) -> Result<Vec<Credit>> {
    let mut out: Vec<Credit> = Vec::new();
    for id in asset_ids {
        for l in lineage_of(db, id)? {
            let c = Credit { title: l.title, creator: l.creator, provider: provider_name(&l.provider).into(), licence_id: l.licence.id, licence_label: l.licence.label, licence_url: l.licence.url, page_url: l.page_url };
            if !out.contains(&c) { out.push(c); }
        }
    }
    Ok(out)
}

/// The credits block for a cue sheet, an M3U or the file next to a render. Empty without credits.
pub fn credits_text(credits: &[Credit]) -> String {
    if credits.is_empty() { return String::new(); }
    let mut o = String::from("Credits (openly licensed material in this set):\n");
    for c in credits { o.push_str(&format!("  “{}” by {} — {} <{}> — via {}, {}\n", c.title, c.creator, c.licence_label, c.licence_url, c.provider, c.page_url)); }
    o.push_str("  Changes were made: tracks were tempo-matched, equalised, layered and mixed.\n");
    if credits.iter().any(|c| c.licence_id == "cc-by-sa") {
        o.push_str("  Contains CC BY-SA material: a mix that adapts it is to be shared under CC BY-SA (or a compatible licence) — check the licence text.\n");
    }
    o.push_str("  These notes name what the licences ask for; they are not legal advice.\n");
    o
}

// ------------------------------------------------------------------------------------------------ import

#[derive(Debug, Clone, Serialize)]
pub struct Imported { pub asset_id: String, pub path: String, pub licence: Licence, pub title: String, pub creator: String, /// the same bytes were already in the library
    pub duplicate: bool }

/// A downloaded file waiting to be stored: everything the network side learned, nothing database-bound.
#[derive(Debug, Clone)]
pub struct Fetched { pub provider: String, pub path: PathBuf, pub item: Item, pub file: FileChoice, pub title: String }

/// Network half of an import: fetches the item again (licence read from the item itself) and downloads one of its audio
/// files under `<root>/open_catalog/<provider>/<item>/`. Takes no database, so a caller that shares one connection
/// behind a lock need not hold it for the length of a download. `online` is the user's online-services switch; without
/// it nothing is requested.
pub fn fetch(client: &Client, root: &Path, online: bool, provider: &str, item_id: &str, file_name: &str) -> Result<Fetched> {
    if !crate::providers::allowed(provider, CAPABILITY, online) { return Err(HostError::invalid("online services are off (Settings → Online services)")); }
    let item = client.item(provider, item_id)?;
    let file = item.files.iter().find(|f| f.name == file_name).cloned().ok_or_else(|| HostError::invalid("that file is not an audio file of this item"))?;
    let track = file.title.clone().unwrap_or_else(|| Path::new(&file.name).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default());
    let title = if track.is_empty() || track == item.hit.title { item.hit.title.clone() } else if item.files.len() > 1 { format!("{} — {track}", item.hit.title) } else { item.hit.title.clone() };
    let dir = root.join("open_catalog").join(provider).join(safe_name(&item.hit.item_id, 80));
    let path = client.download(provider, &file, &dir, &format!("{} - {}", item.hit.creator, title))?;
    Ok(Fetched { provider: provider.into(), path, item, file, title })
}

/// Database half: imports the downloaded file through the normal import path and stores the lineage on the asset.
pub fn store(db: &Db, f: Fetched) -> Result<Imported> {
    let rep = crate::library::import_path(db, &f.path)?;
    let (asset_id, duplicate) = match (rep.added.first(), rep.duplicates.first()) {
        (Some(id), _) => (id.clone(), false),
        (None, Some(id)) => (id.clone(), true),
        _ => return Err(HostError::unavailable(format!("the downloaded file could not be imported ({})", rep.errors.first().cloned().unwrap_or_else(|| "unsupported".into())))),
    };
    let hit = &f.item.hit;
    if !duplicate { db.conn.execute("UPDATE assets SET title=?1, artist=?2 WHERE id=?3", params![f.title, hit.creator, asset_id])?; }
    record(db, &Lineage { asset_id: asset_id.clone(), provider: f.provider.clone(), item_id: hit.item_id.clone(), page_url: hit.page_url.clone(), download_url: f.file.download_url.clone(),
        title: f.title.clone(), creator: hit.creator.clone(), licence: hit.licence.clone(), retrieved_at: now_utc() })?;
    Ok(Imported { asset_id, path: f.path.to_string_lossy().into_owned(), licence: hit.licence.clone(), title: f.title, creator: hit.creator.clone(), duplicate })
}

/// `fetch` then `store`, for callers that own the database outright (tests, tools).
pub fn import(db: &Db, client: &Client, online: bool, provider: &str, item_id: &str, file_name: &str) -> Result<Imported> {
    store(db, fetch(client, &db.root, online, provider, item_id, file_name)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_cc0_public_domain_by_and_by_sa_pass_and_the_reason_is_named() {
        for (u, id, label) in [
            ("https://creativecommons.org/licenses/by/4.0/", "cc-by", "CC BY 4.0"),
            ("http://creativecommons.org/licenses/by/3.0/", "cc-by", "CC BY 3.0"),
            ("http://creativecommons.org/licenses/by-sa/2.0/fr/", "cc-by-sa", "CC BY-SA 2.0 FR"),
            ("https://creativecommons.org/licenses/by-sa/4.0/legalcode", "cc-by-sa", "CC BY-SA 4.0"),
            ("http://creativecommons.org/publicdomain/zero/1.0/", "cc0", "CC0 1.0"),
            ("https://creativecommons.org/publicdomain/mark/1.0/deed.en", "pd", "Public Domain Mark 1.0"),
            ("http://creativecommons.org/licenses/publicdomain/", "pd", "Public Domain Dedication"),
        ] { let l = parse_licence(u).unwrap_or_else(|e| panic!("{u}: {e}")); assert_eq!((l.id.as_str(), l.label.as_str()), (id, label), "{u}"); assert!(l.url.starts_with("https://creativecommons.org/")); }
        for (u, why) in [
            ("http://creativecommons.org/licenses/by-nc/4.0/", "non-commercial"), ("http://creativecommons.org/licenses/by-nc-sa/3.0/de/", "non-commercial"),
            ("http://creativecommons.org/licenses/by-nd/4.0/", "no-derivatives"), ("http://creativecommons.org/licenses/by-nc-nd/3.0/", "non-commercial"),
            ("http://creativecommons.org/licenses/sampling+/1.0/", "not CC0"), ("https://creativecommons.org.evil.example/licenses/by/4.0/", "creativecommons.org"),
            ("https://example.com/licenses/by/4.0/", "creativecommons.org"), ("ftp://creativecommons.org/licenses/by/4.0/", "web address"),
            ("https://creativecommons.org/licenses/by/", "recognised"), ("https://creativecommons.org/licenses/by/4.0.1/", "recognised"), ("All rights reserved", "web address"), ("", "web address"),
        ] { let e = parse_licence(u).unwrap_err(); assert!(e.contains(why), "{u}: {e}"); }
    }

    #[test]
    fn search_listings_drop_unusable_licences_and_unsafe_identifiers_and_count_why() {
        let v = json!({"response": {"docs": [
            {"identifier": "ok-1", "title": "Ambient One", "creator": ["A", "B"], "licenseurl": "http://creativecommons.org/licenses/by/4.0/", "item_size": 1234},
            {"identifier": "nc-1", "title": "NC", "creator": "C", "licenseurl": "http://creativecommons.org/licenses/by-nc-sa/4.0/"},
            {"identifier": "nolic", "title": "None", "creator": "D"},
            {"identifier": "../etc", "title": "Bad id", "licenseurl": "http://creativecommons.org/licenses/by/4.0/"},
            {"identifier": "pd-1", "title": "PD", "licenseurl": "http://creativecommons.org/publicdomain/mark/1.0/"}]}});
        let r = parse_ia_search(&v);
        assert_eq!(r.hits.iter().map(|h| h.item_id.as_str()).collect::<Vec<_>>(), ["ok-1", "pd-1"]);
        assert_eq!(r.hits[0].creator, "A, B");
        assert_eq!(r.hits[1].creator, "unknown");
        assert!(r.refused.contains(&("non-commercial licences are not used".to_string(), 1)) && r.refused.contains(&("no licence stated".to_string(), 1)), "{:?}", r.refused);
    }

    #[test]
    fn an_item_lists_only_audio_files_the_importer_reads_and_refuses_an_unusable_licence() {
        let v = json!({"metadata": {"identifier": "ok-1", "title": "Album", "creator": "Maker", "licenseurl": "https://creativecommons.org/licenses/by-sa/3.0/"}, "item_size": "9",
            "files": [
              {"name": "01 One.flac", "source": "derivative", "format": "Flac", "size": "1000", "title": "One"},
              {"name": "01 One.mp3", "source": "derivative", "format": "VBR MP3", "size": "100"},
              {"name": "cover.jpg", "source": "original", "format": "JPEG", "size": "10"},
              {"name": "ok-1_meta.xml", "source": "metadata", "format": "Metadata"},
              {"name": "../escape.mp3", "source": "original", "format": "VBR MP3", "size": "5"},
              {"name": "sub dir/02 Two.wav", "source": "original", "format": "WAVE", "size": "50"},
              {"name": "huge.flac", "source": "original", "format": "Flac", "size": "9999999999"},
              {"name": "track.ogg", "source": "original", "format": "Ogg Vorbis", "size": "5"}]});
        let it = parse_ia_item("ok-1", &v, "https://archive.org").unwrap();
        assert_eq!(it.files.iter().map(|f| f.name.as_str()).collect::<Vec<_>>(), ["01 One.flac", "01 One.mp3", "sub dir/02 Two.wav"]);
        assert_eq!(it.files[2].download_url, "https://archive.org/download/ok-1/sub%20dir/02%20Two.wav");
        assert_eq!(it.hit.licence.id, "cc-by-sa");
        let mut nc = v.clone(); nc["metadata"]["licenseurl"] = json!("http://creativecommons.org/licenses/by-nc/4.0/");
        assert!(parse_ia_item("ok-1", &nc, "https://archive.org").unwrap_err().contains("non-commercial"));
        let mut none = v.clone(); none["metadata"].as_object_mut().unwrap().remove("licenseurl");
        assert!(parse_ia_item("ok-1", &none, "https://archive.org").unwrap_err().contains("no licence"));
    }

    #[test]
    fn ccmixter_records_are_read_tolerantly_and_filtered_by_their_own_licence() {
        let v = json!([
            {"upload_id": 101, "upload_name": "Groove", "user_name": "maker", "user_real_name": "Mak Er", "license_url": "http://creativecommons.org/licenses/by/3.0/", "file_page_url": "http://ccmixter.org/files/maker/101",
             "files": [{"file_name": "maker_-_Groove.mp3", "download_url": "http://ccmixter.org/content/maker/maker_-_Groove.mp3", "file_rawsize": "4000"}, {"file_name": "stems.zip", "download_url": "http://ccmixter.org/content/maker/stems.zip"}]},
            {"upload_id": 102, "upload_name": "NC", "user_name": "x", "license_url": "http://creativecommons.org/licenses/by-nc/3.0/", "files": []},
            {"upload_id": 103, "upload_name": "Sampling", "user_name": "y", "license_url": "http://creativecommons.org/licenses/sampling+/1.0/", "files": []},
            {"upload_name": "no id"}]);
        let (items, refused) = parse_ccmixter(&v);
        assert_eq!(items.len(), 1);
        assert_eq!((items[0].hit.item_id.as_str(), items[0].hit.creator.as_str()), ("101", "Mak Er"));
        assert_eq!(items[0].files.len(), 1, "only the audio file");
        assert_eq!(refused.iter().map(|r| r.1).sum::<usize>(), 2);
        assert_eq!(parse_ccmixter(&json!({"unexpected": true})).0.len(), 0, "an unknown shape yields nothing, not a guess");
    }

    #[test]
    fn search_words_and_file_names_cannot_carry_query_syntax_or_paths() {
        assert_eq!(query_terms("dark ambient: (drone) OR \"x\" ../../etc *"), ["dark", "ambient", "drone", "OR", "x", "etc"]);
        assert!(query_terms("a b c d e f g h i j k").len() == 8);
        assert_eq!(safe_name("../../etc/passwd", 80), "etc_passwd");
        assert_eq!(safe_name("A/B: C?*|", 80), "A_B_ C");
        assert_eq!(safe_name("   ", 80), "untitled");
        assert!(!safe_relative("../x.mp3") && !safe_relative("/abs.mp3") && !safe_relative("a//b.mp3") && !safe_relative("a\\b.mp3") && safe_relative("a b/c.mp3"));
        assert!(valid_ia_identifier("netlabel_2020-01.x") && !valid_ia_identifier("a/b") && !valid_ia_identifier("-lead") && !valid_ia_identifier(""));
    }

    #[test]
    fn credits_name_the_licence_the_source_and_the_changes_and_flag_share_alike() {
        let c = |lic: &str, label: &str| Credit { title: "T".into(), creator: "M".into(), provider: "Internet Archive".into(), licence_id: lic.into(), licence_label: label.into(), licence_url: "https://creativecommons.org/licenses/by/4.0/".into(), page_url: "https://archive.org/details/x".into() };
        assert_eq!(credits_text(&[]), "");
        let t = credits_text(&[c("cc-by", "CC BY 4.0")]);
        assert!(t.contains("“T” by M — CC BY 4.0 <https://creativecommons.org/licenses/by/4.0/>") && t.contains("archive.org/details/x") && t.contains("Changes were made") && !t.contains("BY-SA"));
        assert!(credits_text(&[c("cc-by", "CC BY 4.0"), c("cc-by-sa", "CC BY-SA 4.0")]).contains("share") );
    }
}
