//! Free, openly licensed music libraries (ADR-108, ADR-110): Internet Archive (audio items with a Creative
//! Commons or public-domain licence), Wikimedia Commons, Audius (Creative Commons tracks the artist released
//! for free download), Freesound (the user's API key, from the system keychain; ADR-113), Openverse (the
//! user's registered client, from the keychain), Europeana (the user's API key, from the keychain; ADR-111),
//! Funkwhale (a pod the user chooses, anonymous access; ADR-112), Dogmazic (Ampache API with the user's own
//! API key from the keychain; ADR-118), ccMixter (search only) and Jamendo (the user's client ID). Search, then download
//! one permitted file into the app's data folder and import it as an ordinary local asset, so it plays,
//! analyses and mixes through the same engine as every other track. The source, licence and attribution
//! are recorded as confirmed provenance in `external_metadata`.
//!
//! Policy: a result whose licence cannot be recognised is dropped (abstain rather than guess). Licence
//! flags are always re-derived here from the licence URL, never taken from the UI. Downloads go only to
//! the provider's own hosts over HTTPS, with a size cap. Notes describe licence conditions; they are
//! engineering summaries, not legal advice.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::util::now_utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Client identity: generic, no personal data (a contact is configured before release; see providers.rs).
pub const USER_AGENT: &str = "SUBMOTIF/0.1.0 ( development build; contact not configured )";
pub const PROVIDERS: &[&str] = &["internet_archive", "netlabels", "wikimedia_commons", "audius", "freesound", "europeana", "funkwhale", "dogmazic", "jamendo", "openverse", "ccmixter"];
/// Audius asks API clients to identify themselves with an app name (no personal data).
const AUDIUS_APP: &str = "SUBMOTIF";
/// Upper bound for one downloaded file (a long lossless track is well below this).
pub const MAX_DOWNLOAD_BYTES: u64 = 400 * 1024 * 1024;
const MAX_RESULTS: usize = 30;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Licence {
    pub url: String,
    /// short name, e.g. "CC BY-NC 3.0", "CC0", "Public Domain Mark"
    pub name: String,
    /// the credit must be given when the music (or a mix containing it) is shared
    pub attribution: bool,
    /// commercial use is allowed (false for NC)
    pub commercial: bool,
    /// adaptations (a mix, an edit) may be shared (false for ND)
    pub adaptations: bool,
    /// adaptations must be shared under the same licence (SA)
    pub share_alike: bool,
}

impl Licence {
    /// What the licence asks of the user, in plain words.
    pub fn conditions(&self) -> Vec<&'static str> {
        let mut v = Vec::new();
        if self.attribution { v.push("credit the artist when you share or perform it"); }
        if !self.commercial { v.push("non-commercial use only"); }
        if !self.adaptations { v.push("no derivatives: keep mixes or edits containing it private"); }
        if self.share_alike { v.push("share mixes containing it under the same licence"); }
        if v.is_empty() { v.push("no conditions (public domain dedication)"); }
        v
    }
}

/// Recognises Creative Commons licence and public-domain URLs. Anything else (all-rights-reserved,
/// retired licences such as Sampling+, unknown text) → None, and the result is not offered.
pub fn classify_licence(url: &str) -> Option<Licence> {
    let u = url.trim().to_ascii_lowercase();
    let rest = u.strip_prefix("https://").or_else(|| u.strip_prefix("http://"))?;
    let rest = rest.strip_prefix("www.").unwrap_or(rest);
    let path = rest.strip_prefix("creativecommons.org/")?;
    let parts: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    let lic = |name: String, attribution, commercial, adaptations, share_alike| Some(Licence { url: url.trim().to_string(), name, attribution, commercial, adaptations, share_alike });
    match parts.as_slice() {
        ["publicdomain", "zero", ..] => lic("CC0".into(), false, true, true, false),
        ["publicdomain", "mark", ..] | ["licenses", "publicdomain", ..] => lic("Public Domain Mark".into(), false, true, true, false),
        ["licenses", kind, rest @ ..] => {
            let (nc, nd, sa) = match *kind {
                "by" => (false, false, false), "by-sa" => (false, false, true), "by-nd" => (false, true, false),
                "by-nc" => (true, false, false), "by-nc-sa" => (true, false, true), "by-nc-nd" | "by-nd-nc" => (true, true, false),
                _ => return None,
            };
            let ver = rest.first().filter(|v| v.chars().all(|c| c.is_ascii_digit() || c == '.')).map(|v| format!(" {v}")).unwrap_or_default();
            lic(format!("CC {}{ver}", kind.to_ascii_uppercase()), true, !nc, !nd, sa)
        }
        _ => None,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FreeTrack {
    pub provider: String,
    /// provider-scoped id (Internet Archive: "identifier/file name")
    pub external_id: String,
    pub title: String,
    pub artist: String,
    pub duration_s: Option<f64>,
    pub licence: Licence,
    /// public page for the track or release (attribution link)
    pub page_url: String,
    pub download_url: String,
    /// file extension of the download (one the library decodes)
    pub format: String,
    pub bytes: Option<u64>,
    /// listed for discovery, but the artist has not released it for free download (gated or off):
    /// the app only links to its page
    #[serde(default)]
    pub link_only: bool,
}

/// An Internet Archive item (album, EP, single); its tracks are listed with `release_tracks`.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FreeRelease { pub provider: String, pub id: String, pub title: String, pub artist: String, pub year: Option<String>, pub licence: Licence, pub page_url: String,
    /// genre/subject tags as the uploader gave them (a "techno" search can match a release that is mostly another genre)
    pub tags: Vec<String> }

#[derive(Debug, Clone, Serialize, Default)]
pub struct SearchResults { pub releases: Vec<FreeRelease>, pub tracks: Vec<FreeTrack>, pub skipped_unlicensed: usize }

// ---------------------------------------------------------------- parsing (pure, unit-tested)

fn s(v: &Value) -> Option<String> {
    match v {
        Value::String(x) => Some(x.trim().to_string()).filter(|x| !x.is_empty()),
        Value::Array(a) => a.first().and_then(s),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// "274.35", "04:34" or "1:02:03" → seconds.
pub fn parse_duration(t: &str) -> Option<f64> {
    let t = t.trim();
    if t.contains(':') {
        t.split(':').try_fold(0.0, |acc, p| p.trim().parse::<f64>().ok().map(|x| acc * 60.0 + x)).filter(|x| *x > 0.0)
    } else { t.parse::<f64>().ok().filter(|x| x.is_finite() && *x > 0.0) }
}

fn valid_ia_identifier(id: &str) -> bool {
    !id.is_empty() && id.len() <= 100 && id.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) && !id.starts_with('.')
}

pub fn parse_ia_search(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for d in v["response"]["docs"].as_array().into_iter().flatten() {
        let Some(id) = s(&d["identifier"]).filter(|i| valid_ia_identifier(i)) else { continue };
        let Some(licence) = s(&d["licenseurl"]).and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        out.releases.push(FreeRelease {
            provider: "internet_archive".into(), title: s(&d["title"]).unwrap_or_else(|| id.clone()), artist: s(&d["creator"]).unwrap_or_default(),
            year: s(&d["year"]).or_else(|| s(&d["date"]).map(|x| x.chars().take(4).collect())).filter(|y| y.len() == 4 && y.chars().all(|c| c.is_ascii_digit()) && y != "0000"), licence, page_url: format!("https://archive.org/details/{id}"),
            tags: match &d["subject"] { Value::Array(a) => a.iter().filter_map(s).collect::<Vec<String>>(), v => s(v).map(|x| x.split([';', ',']).map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect::<Vec<String>>()).unwrap_or_default() }
                .into_iter().take(8).map(|t: String| t.chars().take(40).collect()).collect(), id,
        });
    }
    out
}

/// Formats the library can decode, best first (lossless when available, then the better MP3 derivatives).
const IA_FORMATS: &[(&str, &str)] = &[("Flac", "flac"), ("24bit Flac", "flac"), ("VBR MP3", "mp3"), ("320Kbps MP3", "mp3"), ("256Kbps MP3", "mp3"),
                                      ("MP3", "mp3"), ("192Kbps MP3", "mp3"), ("160Kbps MP3", "mp3"), ("128Kbps MP3", "mp3"), ("WAVE", "wav"), ("AIFF", "aiff")];

fn enc_path(p: &str) -> String {
    p.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~/".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Tracks of one Internet Archive item: derivatives are grouped with their original and the best
/// decodable format is chosen per track. The item licence applies to every file.
pub fn parse_ia_metadata(identifier: &str, v: &Value) -> Result<Vec<FreeTrack>> {
    let md = &v["metadata"];
    if md.is_null() { return Err(HostError::not_found("Internet Archive item")); }
    let licence = s(&md["licenseurl"]).and_then(|u| classify_licence(&u))
        .ok_or_else(|| HostError::invalid("this item has no Creative Commons or public-domain licence; it is not offered"))?;
    let item_artist = s(&md["creator"]).unwrap_or_default();
    let mut groups: Vec<(String, Vec<&Value>)> = Vec::new();
    for f in v["files"].as_array().into_iter().flatten() {
        let Some(name) = s(&f["name"]) else { continue };
        let key = if f["source"].as_str() == Some("derivative") { s(&f["original"]).unwrap_or(name) } else { name };
        match groups.iter_mut().find(|(k, _)| *k == key) { Some((_, g)) => g.push(f), None => groups.push((key, vec![f])) }
    }
    let mut out = Vec::new();
    for (_, files) in groups {
        let best = IA_FORMATS.iter().find_map(|(fmt, ext)| files.iter().find(|f| f["format"].as_str() == Some(*fmt)).map(|f| (*f, *ext)));
        let Some((f, ext)) = best else { continue };
        let name = s(&f["name"]).unwrap_or_default();
        if name.contains("..") || name.contains('\\') || name.starts_with('/') { continue; }
        let bytes = s(&f["size"]).and_then(|x| x.parse::<u64>().ok());
        if bytes.is_some_and(|b| b > MAX_DOWNLOAD_BYTES) { continue; }
        // titles/lengths are often only on the original file
        let any = |k: &str| files.iter().find_map(|g| s(&g[k]));
        let stem = Path::new(&name).file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_else(|| name.clone());
        out.push(FreeTrack {
            provider: "internet_archive".into(), external_id: format!("{identifier}/{name}"),
            title: any("title").unwrap_or(stem), artist: any("artist").or_else(|| any("creator")).unwrap_or_else(|| item_artist.clone()),
            duration_s: files.iter().find_map(|g| s(&g["length"]).and_then(|x| parse_duration(&x))), licence: licence.clone(),
            page_url: format!("https://archive.org/details/{identifier}"), download_url: format!("https://archive.org/download/{identifier}/{}", enc_path(&name)),
            format: ext.to_string(), bytes, link_only: false,
        });
    }
    // album order when track numbers exist, otherwise file order
    out.sort_by_key(|t| v["files"].as_array().and_then(|fs| fs.iter().find(|f| t.external_id.ends_with(&format!("/{}", f["name"].as_str().unwrap_or("\u{0}"))))
        .and_then(|f| s(&f["track"])).and_then(|n| n.split('/').next().and_then(|x| x.trim().parse::<u32>().ok()))).unwrap_or(u32::MAX));
    out.truncate(300);
    Ok(out)
}

pub fn parse_ccmixter(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for u in v.as_array().into_iter().flatten() {
        let Some(id) = u["upload_id"].as_u64() else { continue };
        let Some(licence) = s(&u["license_url"]).and_then(|x| classify_licence(&x)) else { out.skipped_unlicensed += 1; continue };
        let file = u["files"].as_array().into_iter().flatten().filter(|f| f["file_format_info"]["media-type"].as_str() == Some("audio"))
            .filter_map(|f| { let ext = s(&f["file_format_info"]["default-ext"])?.to_ascii_lowercase(); crate::library::SUPPORTED.contains(&ext.as_str()).then_some((f, ext)) })
            .max_by_key(|(_, ext)| if ext == "flac" || ext == "wav" { 1 } else { 0 });
        let Some((f, ext)) = file else { continue };
        let Some(url) = s(&f["download_url"]) else { continue };
        out.tracks.push(FreeTrack {
            provider: "ccmixter".into(), external_id: id.to_string(), title: s(&u["upload_name"]).unwrap_or_else(|| format!("ccMixter {id}")),
            artist: s(&u["user_real_name"]).or_else(|| s(&u["user_name"])).unwrap_or_default(), duration_s: s(&f["file_format_info"]["ps"]).and_then(|x| parse_duration(&x)),
            licence, page_url: s(&u["file_page_url"]).unwrap_or_else(|| "https://ccmixter.org".into()), download_url: url, format: ext,
            bytes: f["file_rawsize"].as_u64(), link_only: false,
        });
    }
    out
}

pub fn parse_jamendo(v: &Value) -> Result<SearchResults> {
    if v["headers"]["status"].as_str() == Some("failed") {
        return Err(HostError::unavailable(format!("Jamendo: {}", s(&v["headers"]["error_message"]).unwrap_or_else(|| "request failed".into()))));
    }
    let mut out = SearchResults::default();
    for t in v["results"].as_array().into_iter().flatten() {
        let Some(id) = s(&t["id"]) else { continue };
        if t["audiodownload_allowed"].as_bool() != Some(true) { continue; } // the artist did not allow downloads
        let Some(licence) = s(&t["license_ccurl"]).and_then(|x| classify_licence(&x)) else { out.skipped_unlicensed += 1; continue };
        let Some(url) = s(&t["audiodownload"]) else { continue };
        out.tracks.push(FreeTrack {
            provider: "jamendo".into(), external_id: id.clone(), title: s(&t["name"]).unwrap_or_else(|| format!("Jamendo {id}")), artist: s(&t["artist_name"]).unwrap_or_default(),
            duration_s: t["duration"].as_f64().filter(|d| *d > 0.0), licence, page_url: s(&t["shareurl"]).unwrap_or_else(|| format!("https://www.jamendo.com/track/{id}")),
            download_url: url, format: "mp3".into(), bytes: None, link_only: false,
        });
    }
    Ok(out)
}

fn strip_html(s: &str) -> String {
    let mut out = String::new();
    let mut tag = false;
    for c in s.chars() { match c { '<' => tag = true, '>' => tag = false, _ if !tag => out.push(c), _ => {} } }
    out.replace("&amp;", "&").replace("&quot;", "\"").replace("&#039;", "'").replace("&nbsp;", " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Wikimedia Commons `generator=search` + `imageinfo` (url, mime, size, extmetadata) response.
/// Only MP3/FLAC/WAV files with a recognised licence URL; "Public domain" without a URL is left out.
pub fn parse_commons(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    let pages: Vec<&Value> = match &v["query"]["pages"] { Value::Array(a) => a.iter().collect(), Value::Object(o) => o.values().collect(), _ => vec![] };
    let mut pages = pages;
    pages.sort_by_key(|p| p["index"].as_i64().unwrap_or(i64::MAX));
    for p in pages {
        let ii = &p["imageinfo"][0];
        let format = match ii["mime"].as_str().unwrap_or("") { "audio/mpeg" | "audio/mp3" => "mp3", "audio/flac" | "audio/x-flac" => "flac", "audio/wav" | "audio/x-wav" | "audio/wave" => "wav", _ => continue };
        let em = &ii["extmetadata"];
        let Some(licence) = s(&em["LicenseUrl"]["value"]).and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let (Some(url), Some(page)) = (s(&ii["url"]), s(&ii["descriptionurl"])) else { continue };
        let bytes = ii["size"].as_u64();
        if bytes.is_some_and(|b| b > MAX_DOWNLOAD_BYTES) { continue; }
        let file_title = s(&p["title"]).unwrap_or_default();
        let fallback = file_title.trim_start_matches("File:").rsplit_once('.').map(|(a, _)| a.to_string()).unwrap_or_else(|| file_title.clone());
        let url = url.split('?').next().unwrap_or(&url).to_string();
        out.tracks.push(FreeTrack {
            provider: "wikimedia_commons".into(), external_id: file_title.clone(),
            title: s(&em["ObjectName"]["value"]).map(|t| strip_html(&t)).filter(|t| !t.is_empty()).unwrap_or(fallback),
            artist: s(&em["Artist"]["value"]).map(|a| strip_html(&a)).unwrap_or_default().chars().take(120).collect(),
            duration_s: ii["duration"].as_f64().filter(|d| *d > 0.0), licence, page_url: page, download_url: url, format: format.into(), bytes, link_only: false,
        });
    }
    out
}

/// Audius licence names ("Attribution-NonCommercial-ShareAlike CC BY-NC-SA") → a CC URL without a version
/// (Audius does not state one). "All rights reserved", empty or unknown → None.
pub fn audius_licence_url(name: &str) -> Option<String> {
    let code = name.split_whitespace().skip_while(|w| *w != "CC").nth(1)?.to_ascii_lowercase();
    matches!(code.as_str(), "by" | "by-sa" | "by-nd" | "by-nc" | "by-nc-sa" | "by-nc-nd").then(|| format!("https://creativecommons.org/licenses/{code}/"))
}

/// Audius `/v1/tracks/search`. Only Creative Commons tracks; those the artist released for free download
/// (downloadable, not gated) can be added, the others are listed with a link to their page.
pub fn parse_audius(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for t in v["data"].as_array().into_iter().flatten() {
        let Some(id) = s(&t["id"]).filter(|i| i.len() <= 32 && i.chars().all(|c| c.is_ascii_alphanumeric())) else { continue };
        let Some(licence) = s(&t["license"]).and_then(|l| audius_licence_url(&l)).and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let free = t["is_downloadable"].as_bool() == Some(true) && t["is_download_gated"].as_bool() != Some(true) && t["is_available"].as_bool() != Some(false);
        let ext = s(&t["orig_filename"]).and_then(|f| f.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase())).filter(|e| crate::library::SUPPORTED.contains(&e.as_str())).unwrap_or_else(|| "mp3".into());
        out.tracks.push(FreeTrack {
            provider: "audius".into(), external_id: id.clone(), title: s(&t["title"]).unwrap_or_else(|| format!("Audius {id}")), artist: s(&t["user"]["name"]).unwrap_or_default(),
            duration_s: t["duration"].as_f64().filter(|d| *d > 0.0), licence,
            page_url: s(&t["permalink"]).filter(|p| p.starts_with('/')).map(|p| format!("https://audius.co{p}")).unwrap_or_else(|| "https://audius.co".into()),
            download_url: format!("https://api.audius.co/v1/tracks/{id}/download?app_name={AUDIUS_APP}"), format: ext, bytes: None, link_only: !free,
        });
    }
    // the ones that can be played first
    out.tracks.sort_by_key(|t| t.link_only);
    out
}

/// Freesound licence field: the API documents names ("Attribution", "Attribution NonCommercial",
/// "Creative Commons 0"); a licence URL is also accepted. Sampling+ and anything else → None.
pub fn freesound_licence_url(l: &str) -> Option<String> {
    let l = l.trim();
    if l.starts_with("http") { return classify_licence(l).map(|x| x.url); }
    match l.to_ascii_lowercase().as_str() {
        "attribution" => Some("https://creativecommons.org/licenses/by/".into()),
        "attribution noncommercial" | "attribution non-commercial" => Some("https://creativecommons.org/licenses/by-nc/".into()),
        "creative commons 0" | "cc0" => Some("https://creativecommons.org/publicdomain/zero/1.0/".into()),
        _ => None,
    }
}

/// Freesound `/apiv2/search/`. Downloads are the HQ MP3 preview (originals need a Freesound login / OAuth2).
pub fn parse_freesound(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for r in v["results"].as_array().into_iter().flatten() {
        let Some(id) = r["id"].as_u64() else { continue };
        let Some(licence) = s(&r["license"]).and_then(|l| freesound_licence_url(&l)).and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let Some(preview) = s(&r["previews"]["preview-hq-mp3"]) else { continue };
        out.tracks.push(FreeTrack {
            provider: "freesound".into(), external_id: id.to_string(), title: s(&r["name"]).unwrap_or_else(|| format!("Freesound {id}")), artist: s(&r["username"]).unwrap_or_default(),
            duration_s: r["duration"].as_f64().filter(|d| *d > 0.0), licence, page_url: s(&r["url"]).unwrap_or_else(|| format!("https://freesound.org/s/{id}/")),
            download_url: preview, format: "mp3".into(), bytes: None, link_only: false,
        });
    }
    out
}

/// Openverse `/v1/audio/`. Openverse indexes several sources; only Wikimedia files can be added here (the
/// others have their own terms: use their own library in SUBMOTIF, or open the page).
pub fn parse_openverse(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for r in v["results"].as_array().into_iter().flatten() {
        let Some(id) = s(&r["id"]) else { continue };
        let lic_url = s(&r["license_url"]).or_else(|| s(&r["license"]).map(|l| match l.as_str() {
            "cc0" => "https://creativecommons.org/publicdomain/zero/1.0/".to_string(),
            "pdm" => "https://creativecommons.org/publicdomain/mark/1.0/".to_string(),
            l => format!("https://creativecommons.org/licenses/{l}/{}/", s(&r["license_version"]).unwrap_or_default()),
        }));
        let Some(licence) = lic_url.and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let source = s(&r["source"]).unwrap_or_default();
        let ext = s(&r["filetype"]).map(|f| f.to_ascii_lowercase()).unwrap_or_default();
        let url = s(&r["url"]).unwrap_or_default();
        let page = s(&r["foreign_landing_url"]).unwrap_or_else(|| format!("https://openverse.org/audio/{id}"));
        let playable = source == "wikimedia_audio" && crate::library::SUPPORTED.contains(&ext.as_str()) && url.starts_with("https://upload.wikimedia.org/");
        out.tracks.push(FreeTrack {
            provider: "openverse".into(), external_id: id.clone(), title: s(&r["title"]).unwrap_or_else(|| "Untitled".into()),
            artist: s(&r["creator"]).unwrap_or_default(), duration_s: r["duration"].as_f64().filter(|d| *d > 0.0).map(|ms| ms / 1000.0), licence,
            page_url: page, download_url: if playable { url } else { String::new() }, format: if playable { ext } else { "mp3".into() },
            bytes: r["filesize"].as_u64(), link_only: !playable,
        });
    }
    out.tracks.sort_by_key(|t| t.link_only);
    out
}

/// Europeana `/record/v2/search.json` (TYPE:SOUND, reusability=open). Audio is hosted by the contributing
/// archives: an item plays when `edmIsShownBy` is a file the decoder reads (.mp3/.flac/.wav); otherwise it is
/// listed with its Europeana page (many archives show recordings only in their own web player).
pub fn parse_europeana(v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for it in v["items"].as_array().into_iter().flatten() {
        let Some(id) = s(&it["id"]).filter(|i| i.len() <= 300) else { continue };
        let Some(licence) = s(&it["rights"]).and_then(|r| classify_licence(&r)) else { out.skipped_unlicensed += 1; continue };
        let page = s(&it["guid"]).map(|g| g.split('?').next().unwrap_or(&g).to_string()).unwrap_or_else(|| format!("https://www.europeana.eu/item{id}"));
        let file = s(&it["edmIsShownBy"]).unwrap_or_default();
        let path = file.split(['?', '#']).next().unwrap_or("").to_ascii_lowercase();
        let ext = path.rsplit_once('.').map(|(_, e)| e.to_string()).filter(|e| ["mp3", "flac", "wav"].contains(&e.as_str()));
        let creator = s(&it["dcCreator"]).or_else(|| s(&it["dataProvider"])).unwrap_or_default();
        out.tracks.push(FreeTrack {
            provider: "europeana".into(), external_id: id.clone(), title: s(&it["title"]).unwrap_or_else(|| "Untitled".into()),
            artist: creator.chars().take(120).collect(), duration_s: None, licence, page_url: page,
            download_url: if ext.is_some() { file.clone() } else { String::new() }, format: ext.clone().unwrap_or_else(|| "mp3".into()), bytes: None, link_only: ext.is_none(),
        });
    }
    out.tracks.sort_by_key(|t| t.link_only);
    out
}

/// Funkwhale licence codes ("cc-by-4.0", "cc-by-nc-sa-3.0", "cc-by-2.5-ar", "cc0-1.0") → licence URL. Other
/// free licences Funkwhale knows (e.g. Licence Art Libre) are not recognised here → abstain.
pub fn funkwhale_licence_url(code: &str) -> Option<String> {
    let c = code.trim().to_ascii_lowercase();
    if let Some(v) = c.strip_prefix("cc0-") { return v.chars().all(|x| x.is_ascii_digit() || x == '.').then(|| "https://creativecommons.org/publicdomain/zero/1.0/".to_string()); }
    let rest = c.strip_prefix("cc-")?;
    let parts: Vec<&str> = rest.split('-').collect();
    let vi = parts.iter().position(|p| !p.is_empty() && p.chars().all(|x| x.is_ascii_digit() || x == '.'))?;
    let kind = parts[..vi].join("-");
    let juris = parts[vi + 1..].join("-");
    if !juris.chars().all(|x| x.is_ascii_lowercase()) { return None; }
    Some(format!("https://creativecommons.org/licenses/{kind}/{}/{}", parts[vi], if juris.is_empty() { String::new() } else { format!("{juris}/") }))
}

/// A Funkwhale pod address the user typed: a public host name only.
pub fn valid_pod(h: &str) -> bool { h.len() <= 253 && public_dns(h) }

/// Funkwhale `/api/v2/tracks/` on the user's pod. Files the decoder reads (mp3/flac/wav) are fetched as they are;
/// others (Opus, Ogg, M4A) are requested transcoded to MP3 (`to=mp3`), which pods may or may not offer — the
/// file signature decides. Only tracks with a recognised open licence.
pub fn parse_funkwhale(pod: &str, v: &Value) -> SearchResults {
    let mut out = SearchResults::default();
    for t in v["results"].as_array().into_iter().flatten() {
        let Some(id) = t["id"].as_u64() else { continue };
        let Some(licence) = s(&t["license"]).and_then(|c| funkwhale_licence_url(&c)).and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let up = t["uploads"].as_array().and_then(|a| a.first());
        let Some(listen) = up.and_then(|u| s(&u["listen_url"])).or_else(|| s(&t["listen_url"])).filter(|l| l.starts_with("/api/v2/listen/") || l.starts_with("/api/v1/listen/")) else { continue };
        let ext = up.and_then(|u| s(&u["extension"])).map(|e| e.to_ascii_lowercase()).unwrap_or_default();
        let native = crate::library::SUPPORTED.contains(&ext.as_str());
        let sep = if listen.contains('?') { '&' } else { '?' };
        out.tracks.push(FreeTrack {
            provider: "funkwhale".into(), external_id: format!("{pod}/{id}"), title: s(&t["title"]).unwrap_or_else(|| format!("Track {id}")),
            artist: t["artist_credit"].as_array().map(|a| a.iter().filter_map(|c| s(&c["credit"]).or_else(|| s(&c["artist"]["name"]))).collect::<Vec<_>>().join(", ")).unwrap_or_default(),
            duration_s: up.and_then(|u| u["duration"].as_f64()).filter(|d| *d > 0.0), licence, page_url: format!("https://{pod}/library/tracks/{id}"),
            download_url: if native { format!("https://{pod}{listen}") } else { format!("https://{pod}{listen}{sep}to=mp3") },
            format: if native { ext } else { "mp3".into() }, bytes: if native { up.and_then(|u| u["size"].as_u64()) } else { None }, link_only: t["is_playable"].as_bool() == Some(false),
        });
    }
    out.tracks.sort_by_key(|t| t.link_only);
    out
}

const DOGMAZIC: &str = "https://play.dogmazic.net/server/json.server.php";

/// Ampache `licenses` answer → licence id/name → licence link (external_link).
pub fn ampache_licence_links(v: &Value) -> Vec<(String, String, String)> {
    v["license"].as_array().into_iter().flatten().filter_map(|l| Some((s(&l["id"])?, s(&l["name"]).unwrap_or_default(), s(&l["external_link"])?))).collect()
}

/// Ampache `search_songs` (Dogmazic). The song's `license` (a link, a licence name or an id) is resolved through
/// the server's licence list; anything that does not end in a recognised CC/PD link is abstained. Files the decoder
/// reads are downloaded raw; others (Ogg …) are requested as MP3 (Ampache transcoding).
pub fn parse_dogmazic(v: &Value, licences: &[(String, String, String)]) -> SearchResults {
    let mut out = SearchResults::default();
    for t in v["song"].as_array().into_iter().flatten() {
        let Some(id) = s(&t["id"]).filter(|i| i.len() <= 20 && i.chars().all(|c| c.is_ascii_digit())) else { continue };
        let raw = s(&t["license"]).unwrap_or_default();
        let url = if raw.starts_with("http") { Some(raw.clone()) } else {
            licences.iter().find(|(lid, name, _)| *lid == raw || name.eq_ignore_ascii_case(raw.trim())).map(|(_, _, link)| link.clone())
        };
        let Some(licence) = url.and_then(|u| classify_licence(&u)) else { out.skipped_unlicensed += 1; continue };
        let fmt = s(&t["format"]).map(|f| f.to_ascii_lowercase()).unwrap_or_default();
        let native = crate::library::SUPPORTED.contains(&fmt.as_str());
        let name = |r: &Value| s(&r["name"]);
        out.tracks.push(FreeTrack {
            provider: "dogmazic".into(), external_id: id.clone(), title: s(&t["title"]).or_else(|| s(&t["name"])).unwrap_or_else(|| format!("Song {id}")),
            artist: name(&t["artist"]).unwrap_or_default(), duration_s: t["time"].as_f64().filter(|d| *d > 0.0), licence,
            page_url: format!("https://play.dogmazic.net/song.php?action=show_song&song_id={id}"),
            download_url: format!("{DOGMAZIC}?action=download&type=song&filter={id}&format={}", if native { "raw" } else { "mp3" }),
            format: if native { fmt } else { "mp3".into() }, bytes: if native { t["size"].as_u64() } else { None }, link_only: false,
        });
    }
    out
}

// ---------------------------------------------------------------- network

fn host_allowed(provider: &str, host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    let under = |d: &str| h == d || h.ends_with(&format!(".{d}"));
    match provider { "internet_archive" => under("archive.org"), "ccmixter" => under("ccmixter.org"), "jamendo" => under("jamendo.com"),
        "wikimedia_commons" => under("wikimedia.org"), "audius" => under("audius.co"), "freesound" => under("freesound.org"), "europeana" => under("europeana.eu"), "dogmazic" => under("dogmazic.net"),
        // Openverse pages live at its sources; files are only fetched from Wikimedia (see parse_openverse)
        "openverse" => under("openverse.org") || under("wikimedia.org") || under("jamendo.com") || under("freesound.org") || under("ccmixter.org"),
        _ => false }
}

/// Where a download may end up after redirects. Audius serves files from content nodes run by independent
/// operators on many domains, reached only through a signed redirect from api.audius.co; Europeana's audio is
/// hosted by the contributing archives. For these two any public DNS name is accepted (no IP literals, no
/// local names). Everyone else: their own domains only.
fn final_host_allowed(provider: &str, host: &str) -> bool {
    // Funkwhale pods often redirect to their object storage (observed: S3 on wasabisys.com)
    if provider != "audius" && provider != "europeana" && provider != "funkwhale" { return host_allowed(provider, host); }
    public_dns(host)
}

fn public_dns(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h.contains('.') && !h.ends_with(".local") && !h.ends_with(".internal") && !h.ends_with(".localhost") && h != "localhost"
        && !h.starts_with('[') && h.parse::<std::net::Ipv4Addr>().is_err() && h.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
}

/// The URL must be HTTPS (plain HTTP to a provider host is upgraded) and on the provider's own domain.
pub fn checked_url(provider: &str, url: &str) -> Result<String> { checked_url_by(url, |h| host_allowed(provider, h), provider) }

fn checked_url_by(url: &str, host_ok: impl Fn(&str) -> bool, provider: &str) -> Result<String> {
    let url = url.trim();
    let rest = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")).ok_or_else(|| HostError::invalid("download URL must be HTTPS"))?;
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host.contains('@') || host.contains(':') || !host_ok(host) || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(HostError::invalid(format!("URL is not on {provider}'s own servers")));
    }
    Ok(format!("https://{rest}"))
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder().tls_config(crate::util::platform_tls()).timeout_global(Some(timeout)).user_agent(USER_AGENT).https_only(true).max_redirects(5)
        .proxy(ureq::Proxy::try_from_env()).build().into()
}

fn get_json(url: &str) -> Result<Value> { get_json_with(url, &[]) }

/// GET with an optional `Authorization` header value (credentials never go into URLs).
fn get_json_auth(url: &str, authorization: Option<&str>) -> Result<Value> {
    match authorization { Some(a) => get_json_with(url, &[("Authorization", a)]), None => get_json(url) }
}

fn get_json_with(url: &str, headers: &[(&str, &str)]) -> Result<Value> {
    let mut req = agent(Duration::from_secs(25)).get(url);
    for (k, v) in headers { req = req.header(*k, *v); }
    req.call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(429) => HostError::unavailable("the library is limiting requests from your connection; try again in a minute"),
            ureq::Error::StatusCode(401) | ureq::Error::StatusCode(403) => HostError::invalid("the library refused your key or token; check it in Settings → Online services"),
            e => HostError::unavailable(format!("request failed: {e}")),
        })?
        .body_mut().with_config().limit(8 * 1024 * 1024).read_json::<Value>()
        .map_err(|e| HostError::unavailable(format!("unreadable response: {e}")))
}

fn enc_q(q: &str) -> String {
    q.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

fn check_query(q: &str) -> Result<String> {
    let q: String = q.chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string();
    if q.is_empty() || q.chars().count() > 120 { return Err(HostError::invalid("search for 1–120 characters")); }
    Ok(q)
}

fn ia_search_url(terms: &str, netlabels: bool) -> String {
    let lucene = format!("{terms} AND mediatype:audio AND licenseurl:*creativecommons.org*{}", if netlabels { " AND collection:netlabels" } else { "" });
    format!("https://archive.org/advancedsearch.php?q={}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=licenseurl&fl[]=year&fl[]=subject&sort[]=downloads+desc&rows={MAX_RESULTS}&output=json", enc_q(&lucene))
}

/// Genres offered as one-click searches (by tag where the library has tags).
pub const GENRES: &[&str] = &["techno", "house", "minimal", "electro", "trance", "drum and bass", "dubstep", "ambient", "downtempo", "hip hop", "breakbeat", "acid"];

/// Searches one library by genre tag rather than free text: Internet Archive/Netlabels `subject:`, Jamendo `tags`,
/// Audius `genre`, Funkwhale `tag`, Freesound `tag:` filter. Others search the genre name as text.
pub fn search_genre(provider: &str, genre: &str, client_id: Option<&str>) -> Result<SearchResults> {
    let g = genre.trim().to_ascii_lowercase();
    if !GENRES.contains(&g.as_str()) { return Err(HostError::invalid("unknown genre")); }
    let tag = g.replace(' ', "");          // "drumandbass", "hiphop"
    match provider {
        "internet_archive" | "netlabels" => Ok(parse_ia_search(&get_json(&ia_search_url(&format!("subject:\"{g}\""), provider == "netlabels"))?)),
        "jamendo" => {
            let id = client_id.filter(|c| valid_client_id(c)).ok_or_else(|| HostError::invalid("Jamendo needs your client ID (Settings → Online services)"))?;
            let jtag = match g.as_str() { "drum and bass" => "drumnbass".to_string(), _ => tag.clone() };
            parse_jamendo(&get_json(&format!("https://api.jamendo.com/v3.0/tracks/?client_id={id}&format=json&limit={MAX_RESULTS}&tags={}&order=popularity_total&audiodlformat=mp32&include=licenses", enc_q(&jtag)))?)
        }
        "audius" => {
            let ag = match g.as_str() { "drum and bass" => "Drum & Bass", "hip hop" => "Hip-Hop/Rap", "techno" => "Techno", "house" => "House", "trance" => "Trance", "dubstep" => "Dubstep",
                                        "ambient" => "Ambient", "downtempo" => "Downtempo", "electro" | "minimal" | "breakbeat" | "acid" => "Electronic", _ => "Electronic" };
            Ok(parse_audius(&get_json(&format!("https://api.audius.co/v1/tracks/search?query={}&genre={}&app_name={AUDIUS_APP}&limit=50", enc_q(&g), enc_q(ag)))?))
        }
        "funkwhale" => {
            let pod = client_id.filter(|p| valid_pod(p)).ok_or_else(|| HostError::invalid("choose a Funkwhale pod (Settings → Online services)"))?;
            Ok(parse_funkwhale(pod, &get_json(&format!("https://{pod}/api/v2/tracks/?tag={}&playable=true&page_size={MAX_RESULTS}", enc_q(&tag)))?))
        }
        "freesound" => {
            let key = client_id.filter(|k| valid_token(k)).ok_or_else(|| HostError::invalid("Freesound needs your API key (Settings → Online services)"))?;
            Ok(parse_freesound(&get_json_auth(&format!("https://freesound.org/apiv2/search/?query=&filter={}&page_size={MAX_RESULTS}&fields=id,name,username,license,duration,previews,url", enc_q(&format!("tag:{tag}"))), Some(&format!("Token {key}")))?))
        }
        _ => search(provider, &g, client_id),
    }
}

/// Searches one provider (network). `client_id` is the provider credential where one is needed: Jamendo
/// client ID, Freesound API key, Openverse access token (from `openverse_token`).
pub fn search(provider: &str, query: &str, client_id: Option<&str>) -> Result<SearchResults> {
    let q = check_query(query)?;
    match provider {
        "internet_archive" | "netlabels" => {
            // free text, restricted to audio items that declare a Creative Commons / public-domain licence;
            // "netlabels" = the Internet Archive's Netlabels collection (free electronic-music labels)
            let words: String = q.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '\'' { c } else { ' ' }).collect();
            let terms = format!("({})", words.split_whitespace().collect::<Vec<_>>().join(" AND "));
            Ok(parse_ia_search(&get_json(&ia_search_url(&terms, provider == "netlabels"))?))
        }
        "ccmixter" => {
            // ccMixter's server answers 502 for sort=rank, for pages above 8 results, and for any page that
            // contains certain uploads (observed 19 Dec 2026). Small pages; a failing page is split in half
            // until the record the server cannot render is isolated and skipped. Bounded request count.
            let mut out = SearchResults::default();
            let mut queue: std::collections::VecDeque<(usize, usize)> = [(0, 8), (8, 8)].into();
            let (mut requests, mut answered, mut last_err) = (0, false, None);
            while let Some((off, n)) = queue.pop_front() {
                if requests >= 14 { break; }
                requests += 1;
                match get_json(&format!("https://ccmixter.org/api/query?f=json&search={}&search_type=all&limit={n}&offset={off}", enc_q(&q))) {
                    Ok(v) => {
                        answered = true;
                        let got = v.as_array().map(|a| a.len()).unwrap_or(0);
                        if got < n { queue.retain(|(o, _)| *o < off + got); } // end of the results
                        let r = parse_ccmixter(&v);
                        out.skipped_unlicensed += r.skipped_unlicensed;
                        for t in r.tracks { if !out.tracks.iter().any(|x| x.external_id == t.external_id) { out.tracks.push(t); } }
                    }
                    Err(e) => {
                        if n > 1 { queue.push_front((off + n / 2, n - n / 2)); queue.push_front((off, n / 2)); } // else: one unrenderable record, skipped
                        last_err = Some(e.message);
                    }
                }
            }
            if !answered { return Err(HostError::unavailable(format!("ccMixter is not answering ({}); try again later", last_err.unwrap_or_default()))); }
            Ok(out)
        }
        "wikimedia_commons" => {
            let words: String = q.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '\'' { c } else { ' ' }).collect();
            let sr = format!("{} filemime:audio/mpeg", words.split_whitespace().collect::<Vec<_>>().join(" "));
            Ok(parse_commons(&get_json(&format!("https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrnamespace=6&gsrlimit={MAX_RESULTS}&gsrsearch={}&prop=imageinfo&iiprop=url%7Cmime%7Csize%7Cextmetadata&iiextmetadatafilter=LicenseUrl%7CLicenseShortName%7CArtist%7CObjectName", enc_q(&sr)))?))
        }
        "audius" => Ok(parse_audius(&get_json(&format!("https://api.audius.co/v1/tracks/search?query={}&app_name={AUDIUS_APP}&limit=50", enc_q(&q)))?)),
        "freesound" => {
            let key = client_id.filter(|k| valid_token(k)).ok_or_else(|| HostError::invalid("Freesound needs your API key (Settings → Online services)"))?;
Ok(parse_freesound(&get_json_auth(&format!("https://freesound.org/apiv2/search/?query={}&page_size={MAX_RESULTS}&fields=id,name,username,license,duration,previews,url", enc_q(&q)), Some(&format!("Token {key}")))?))
        }
        "europeana" => {
            let key = client_id.filter(|k| valid_token(k)).ok_or_else(|| HostError::invalid("Europeana needs your API key (Settings → Online services)"))?;
            Ok(parse_europeana(&get_json_with(&format!("https://api.europeana.eu/record/v2/search.json?query={}&qf=TYPE:SOUND&reusability=open&rows={MAX_RESULTS}&profile=rich", enc_q(&q)), &[("X-Api-Key", key)])?))
        }
        "funkwhale" => {
            let pod = client_id.filter(|p| valid_pod(p)).ok_or_else(|| HostError::invalid("choose a Funkwhale pod (Settings → Online services)"))?;
            let v = get_json(&format!("https://{pod}/api/v2/tracks/?q={}&playable=true&page_size={MAX_RESULTS}", enc_q(&q)))
                .map_err(|e| if e.message.contains("refused your key") { HostError::invalid(format!("{pod} does not allow listening without an account")) } else { e })?;
            Ok(parse_funkwhale(pod, &v))
        }
        "dogmazic" => {
            let key = client_id.filter(|k| valid_token(k)).ok_or_else(|| HostError::invalid("Dogmazic needs your API key (Settings → Online services)"))?;
            let auth = format!("Bearer {key}");
            let lic = get_json_auth(&format!("{DOGMAZIC}?action=licenses&limit=200"), Some(&auth))?;
            let v = get_json_auth(&format!("{DOGMAZIC}?action=search_songs&filter={}&limit={MAX_RESULTS}", enc_q(&q)), Some(&auth))?;
            if let Some(e) = v["error"]["errorMessage"].as_str() { return Err(HostError::invalid(format!("Dogmazic: {e}"))); }
            Ok(parse_dogmazic(&v, &ampache_licence_links(&lic)))
        }
        "openverse" => {
            let tok = client_id.filter(|k| valid_token(k)).ok_or_else(|| HostError::invalid("Openverse needs your registered client (Settings → Online services)"))?;
            Ok(parse_openverse(&get_json_auth(&format!("https://api.openverse.org/v1/audio/?q={}&page_size=20", enc_q(&q)), Some(&format!("Bearer {tok}")))?))
        }
        "jamendo" => {
            let id = client_id.filter(|c| valid_client_id(c)).ok_or_else(|| HostError::invalid("Jamendo needs your client ID (Settings → Online services)"))?;
            parse_jamendo(&get_json(&format!("https://api.jamendo.com/v3.0/tracks/?client_id={id}&format=json&limit={MAX_RESULTS}&search={}&audiodlformat=mp32&include=licenses", enc_q(&q)))?)
        }
        _ => Err(HostError::invalid("unknown music library")),
    }
}

/// API keys and access tokens: one line of URL-safe characters (they go into a header).
pub fn valid_token(k: &str) -> bool { !k.is_empty() && k.len() <= 512 && k.chars().all(|c| c.is_ascii_alphanumeric() || "-_.~+/=".contains(c)) }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct OpenverseClient { pub client_id: String, pub client_secret: String }

fn post_agent() -> ureq::Agent {
    ureq::Agent::config_builder().tls_config(crate::util::platform_tls()).timeout_global(Some(Duration::from_secs(25))).user_agent(USER_AGENT).https_only(true).max_redirects(0)
        .http_status_as_error(false).proxy(ureq::Proxy::try_from_env()).build().into()
}

fn read_answer(mut r: ureq::http::Response<ureq::Body>) -> Result<(u16, Value)> {
    let code = r.status().as_u16();
    if code == 429 { return Err(HostError::unavailable("Openverse is limiting requests from your connection; try again later")); }
    let v = r.body_mut().with_config().limit(1024 * 1024).read_json::<Value>().unwrap_or(Value::Null);
    Ok((code, v))
}

/// Registers an Openverse API client (network). Name, description and e-mail go to Openverse only; it mails a
/// verification link (until verified, anonymous rate limits apply). The returned secret is shown once by
/// Openverse: the caller stores it in the system keychain.
pub fn openverse_register(name: &str, description: &str, email: &str) -> Result<OpenverseClient> {
    let (n, d, e) = (name.trim(), description.trim(), email.trim());
    if n.is_empty() || n.len() > 150 || d.is_empty() || d.len() > 2000 || e.len() > 254 || !e.contains('@') || e.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(HostError::invalid("give a unique name, a short description and your e-mail address"));
    }
    let r = post_agent().post("https://api.openverse.org/v1/auth_tokens/register/").send_json(serde_json::json!({ "name": n, "description": d, "email": e }))
        .map_err(|e| HostError::unavailable(format!("Openverse registration failed: {e}")))?;
    let (code, v) = read_answer(r)?;
    match (s(&v["client_id"]), s(&v["client_secret"])) {
        (Some(client_id), Some(client_secret)) if code < 300 && valid_token(&client_id) && valid_token(&client_secret) => Ok(OpenverseClient { client_id, client_secret }),
        _ => Err(HostError::invalid(format!("Openverse did not register the client: {}",
            v.as_object().map(|o| o.iter().map(|(k, x)| format!("{k}: {}", s(x).unwrap_or_else(|| x.to_string()))).collect::<Vec<_>>().join("; ")).unwrap_or_else(|| format!("HTTP {code}")).chars().take(300).collect::<String>()))),
    }
}

/// Exchanges client credentials for a bearer token (network). Returns (token, seconds valid).
pub fn openverse_token(c: &OpenverseClient) -> Result<(String, u64)> {
    let r = post_agent().post("https://api.openverse.org/v1/auth_tokens/token/")
        .send_form([("grant_type", "client_credentials"), ("client_id", c.client_id.as_str()), ("client_secret", c.client_secret.as_str())])
        .map_err(|e| HostError::unavailable(format!("Openverse token request failed: {e}")))?;
    let (code, v) = read_answer(r)?;
    match s(&v["access_token"]) {
        Some(t) if code < 300 && valid_token(&t) => Ok((t, v["expires_in"].as_u64().unwrap_or(3600).clamp(60, 86_400))),
        _ if code == 401 || code == 400 => Err(HostError::invalid("Openverse refused the client ID/secret; check them in Settings → Online services")),
        _ => Err(HostError::unavailable(format!("Openverse token request failed (HTTP {code})"))),
    }
}

pub fn valid_client_id(c: &str) -> bool { !c.is_empty() && c.len() <= 64 && c.chars().all(|x| x.is_ascii_alphanumeric()) }

/// Lists the tracks of an Internet Archive item (network).
pub fn release_tracks(provider: &str, id: &str) -> Result<Vec<FreeTrack>> {
    if provider != "internet_archive" { return Err(HostError::invalid("only Internet Archive results are releases")); }
    if !valid_ia_identifier(id) { return Err(HostError::invalid("item identifier")); }
    parse_ia_metadata(id, &get_json(&format!("https://archive.org/metadata/{id}"))?)
}

fn safe_name(t: &FreeTrack, ext: &str) -> String {
    let base: String = format!("{} - {}", t.artist, t.title).chars().map(|c| if c.is_alphanumeric() || " -_.()".contains(c) { c } else { '_' }).collect();
    let base = base.trim().trim_matches('.').chars().take(90).collect::<String>();
    let tag: String = crate::util::new_id().chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect();
    format!("{} [{tag}].{ext}", if base.is_empty() { "track" } else { &base })
}

/// Validates a track sent back from the UI: known provider, own host over HTTPS, decodable format, and a
/// licence re-derived from its URL (the UI's flags are ignored).
pub fn validate(t: &FreeTrack) -> Result<FreeTrack> {
    if !PROVIDERS.contains(&t.provider.as_str()) { return Err(HostError::invalid("unknown music library")); }
    if !crate::library::SUPPORTED.contains(&t.format.as_str()) { return Err(HostError::invalid("format not supported")); }
    if t.external_id.is_empty() || t.external_id.len() > 400 || t.title.len() > 400 || t.artist.len() > 400 || t.page_url.len() > 1000 { return Err(HostError::invalid("track fields")); }
    let licence = classify_licence(&t.licence.url).ok_or_else(|| HostError::invalid("no recognised open licence; not downloaded"))?;
    if t.link_only { return Err(HostError::invalid("the artist has not released this track for free download; open its page instead")); }
    if t.provider == "openverse" && !t.download_url.starts_with("https://upload.wikimedia.org/") { return Err(HostError::invalid("from Openverse only Wikimedia files are added; open the page for the others")); }
    if t.provider == "dogmazic" && !t.download_url.starts_with(&format!("{DOGMAZIC}?action=download&type=song&filter=")) { return Err(HostError::invalid("Dogmazic downloads go through its API")); }
    if t.provider == "audius" && !t.download_url.starts_with("https://api.audius.co/v1/tracks/") { return Err(HostError::invalid("Audius downloads go through api.audius.co")); }
    let mut v = t.clone();
    if t.provider == "funkwhale" {
        let pod = t.external_id.split('/').next().unwrap_or("");
        let want = format!("https://{pod}/api/");
        if !valid_pod(pod) || !(t.download_url.starts_with(&format!("{want}v2/listen/")) || t.download_url.starts_with(&format!("{want}v1/listen/"))) || !t.page_url.starts_with(&format!("https://{pod}/")) {
            return Err(HostError::invalid("Funkwhale downloads go through the pod's own listen address"));
        }
        let mut v = t.clone();
        v.licence = licence;
        return Ok(v);
    }
    v.download_url = if t.provider == "europeana" { checked_url_by(&t.download_url, public_dns, "the archive")? } else { checked_url(&t.provider, &t.download_url)? };
    v.page_url = checked_url(&t.provider, &t.page_url)?;
    v.licence = licence;
    Ok(v)
}

/// Downloads a validated track into `dir` (temp file, then rename). Network; no database access.
pub fn download(t: &FreeTrack, dir: &Path) -> Result<PathBuf> { download_auth(t, dir, None) }

/// As `download`, with a credential for libraries whose files need one (Dogmazic). The header goes only to the
/// library's own host and is kept across same-host HTTPS redirects only.
pub fn download_auth(t: &FreeTrack, dir: &Path, authorization: Option<&str>) -> Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    let mut req = if authorization.is_some() {
        ureq::Agent::config_builder().tls_config(crate::util::platform_tls()).timeout_global(Some(Duration::from_secs(900))).user_agent(USER_AGENT).https_only(true).max_redirects(5)
            .redirect_auth_headers(ureq::config::RedirectAuthHeaders::SameHost).proxy(ureq::Proxy::try_from_env()).build().new_agent().get(&t.download_url)
    } else { agent(Duration::from_secs(900)).get(&t.download_url) };
    if let Some(a) = authorization {
        if !checked_url(&t.provider, &t.download_url).is_ok() { return Err(HostError::invalid("credentials are only sent to the library's own server")); }
        req = req.header("Authorization", a);
    }
    let mut resp = req.call().map_err(|e| match e {
        ureq::Error::StatusCode(429) => HostError::unavailable("the library is limiting downloads from your connection; try again in a minute"),
        e => HostError::unavailable(format!("download failed: {e}")),
    })?;
    {
        use ureq::ResponseExt;
        let final_host = resp.get_uri().host().unwrap_or("").to_string();
        if !final_host_allowed(&t.provider, &final_host) { return Err(HostError::invalid(format!("download redirected off {}'s servers ({final_host})", t.provider))); }
    }
    // Content-Type is not trusted (Jamendo labels its MP3s text/html): the file's own signature decides,
    // and also names the file (Audius originals may be WAV although listed as MP3).
    use std::io::Read;
    let mut reader = resp.body_mut().with_config().limit(MAX_DOWNLOAD_BYTES).reader();
    let mut head = Vec::with_capacity(16);
    (&mut reader).take(16).read_to_end(&mut head).map_err(|e| HostError::unavailable(format!("download interrupted: {e}")))?;
    let ext = audio_format(&head).ok_or_else(|| HostError::unavailable("the library returned something other than audio (a web page or an error)"))?;
    let dest = dir.join(safe_name(t, ext));
    let tmp = dest.with_extension("part");
    let r = (|| -> Result<u64> {
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(&head)?;
        let n = std::io::copy(&mut reader, &mut f).map_err(|e| HostError::unavailable(format!("download interrupted: {e}")))?;
        f.flush()?;
        Ok(n + head.len() as u64)
    })();
    match r {
        Ok(0) => { let _ = std::fs::remove_file(&tmp); Err(HostError::unavailable("empty download")) }
        Ok(_) => { std::fs::rename(&tmp, &dest)?; Ok(dest) }
        Err(e) => { let _ = std::fs::remove_file(&tmp); Err(e) }
    }
}

/// Format from the magic bytes of the formats the library decodes: ID3-tagged or bare MPEG audio, FLAC,
/// WAV, AIFF. None for anything else (web pages, JSON errors, Ogg …).
pub fn audio_format(h: &[u8]) -> Option<&'static str> {
    if h.starts_with(b"ID3") || (h.len() >= 2 && h[0] == 0xFF && h[1] & 0xE0 == 0xE0) { return Some("mp3"); }
    if h.starts_with(b"fLaC") { return Some("flac"); }
    if h.len() >= 12 && &h[..4] == b"RIFF" && &h[8..12] == b"WAVE" { return Some("wav"); }
    if h.len() >= 12 && &h[..4] == b"FORM" && (&h[8..12] == b"AIFF" || &h[8..12] == b"AIFC") { return Some("aiff"); }
    None
}
pub fn looks_like_audio(h: &[u8]) -> bool { audio_format(h).is_some() }

#[derive(Debug, Clone, Serialize)]
pub struct Added { pub asset_id: String, pub title: String, pub already_in_library: bool }

/// Imports a downloaded file as a local asset, sets title/artist from the provider and records the
/// source and licence as confirmed provenance.
pub fn import_downloaded(db: &Db, t: &FreeTrack, file: &Path) -> Result<Added> {
    let mut t = t.clone(); // record the format actually downloaded
    if let Some(e) = file.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()) { t.format = e; }
    let t = &t;
    let rep = crate::library::import_path(db, file)?;
    let (asset_id, already) = match (rep.added.first(), rep.duplicates.first()) {
        (Some(id), _) => (id.clone(), false),
        (None, Some(id)) => { // same bytes already in the library: keep the existing file, drop this copy
            db.conn.execute("DELETE FROM asset_locations WHERE path=?1", [file.to_string_lossy().to_string()])?;
            let _ = std::fs::remove_file(file);
            (id.clone(), true)
        }
        _ => return Err(HostError::unavailable(rep.errors.first().cloned().unwrap_or_else(|| "the downloaded file could not be imported".into()))),
    };
    let tx = db.conn.unchecked_transaction()?;
    if !already { tx.execute("UPDATE assets SET title=?1, artist=?2 WHERE id=?3", params![t.title, Some(&t.artist).filter(|a| !a.is_empty()), asset_id])?; }
    tx.execute("INSERT OR REPLACE INTO external_metadata(id, asset_id, provider, external_id, status, confidence, data_json, licence, fetched_at) VALUES (?1,?2,?3,?4,'confirmed',1.0,?5,?6,?7)",
               params![crate::util::new_id(), asset_id, t.provider, t.external_id, serde_json::to_string(t).unwrap(), format!("{} ({})", t.licence.name, t.licence.url), now_utc()])?;
    tx.commit()?;
    Ok(Added { asset_id, title: t.title.clone(), already_in_library: already })
}

/// Where a library track came from, if it was added from a free music library.
pub fn source(db: &Db, asset_id: &str) -> Result<Option<FreeTrack>> {
    let q = format!("SELECT data_json FROM external_metadata WHERE asset_id=?1 AND status='confirmed' AND provider IN ({}) ORDER BY fetched_at DESC LIMIT 1",
                    PROVIDERS.iter().map(|p| format!("'{p}'")).collect::<Vec<_>>().join(","));
    let j: Option<String> = db.conn.query_row(&q, [asset_id], |r| r.get(0)).optional()?;
    Ok(j.and_then(|j| serde_json::from_str(&j).ok()))
}

pub fn provider_name(p: &str) -> &'static str {
    match p { "internet_archive" => "Internet Archive", "netlabels" => "Netlabels (Internet Archive)", "wikimedia_commons" => "Wikimedia Commons", "audius" => "Audius", "freesound" => "Freesound",
              "openverse" => "Openverse", "europeana" => "Europeana", "funkwhale" => "Funkwhale", "dogmazic" => "Dogmazic", "ccmixter" => "ccMixter", "jamendo" => "Jamendo", _ => "?" }
}

/// One credit for openly licensed material in a set (cue sheet, M3U, portable project, the file next to a render).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Credit {
    pub title: String, pub creator: String, pub provider: String, pub licence_id: String, pub licence_label: String, pub licence_url: String, pub page_url: String,
    /// what the licence asks for, in plain words (attribution, non-commercial, share-alike …)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub conditions: Vec<String>,
}

/// Credits for the given assets (a set's tracks and layers), one per source, in the order given. Reads the provenance
/// recorded when a track was added from a free library, and the `asset_licences` rows that the 0.x open-licence
/// importer wrote (ADR-119), so libraries from either beta keep their credits.
pub fn credits_for(db: &Db, asset_ids: &[&str]) -> Result<Vec<Credit>> {
    let mut out: Vec<Credit> = Vec::new();
    let mut push = |c: Credit| if !out.contains(&c) { out.push(c) };
    for id in asset_ids {
        if let Some(t) = source(db, id)? {
            let licence_id = t.licence.url.trim_end_matches('/').rsplit('/').nth(1).map(|k| format!("cc-{k}")).unwrap_or_default();
            push(Credit { title: t.title.clone(), creator: if t.artist.is_empty() { "unknown artist".into() } else { t.artist.clone() }, provider: provider_name(&t.provider).into(),
                licence_id, licence_label: t.licence.name.clone(), licence_url: t.licence.url.clone(), page_url: t.page_url.clone(),
                conditions: t.licence.conditions().iter().map(|c| c.to_string()).collect() });
        }
        let mut st = db.conn.prepare("SELECT title, creator, provider, licence, licence_label, licence_url, page_url FROM asset_licences WHERE asset_id=?1 ORDER BY retrieved_at")?;
        let rows: Vec<Credit> = st.query_map([id], |r| Ok(Credit { title: r.get(0)?, creator: r.get(1)?, provider: provider_name(&r.get::<_, String>(2)?).into(), licence_id: r.get(3)?,
            licence_label: r.get(4)?, licence_url: r.get(5)?, page_url: r.get(6)?, conditions: vec![] }))?.flatten().collect();
        for c in rows { push(c); }
    }
    Ok(out)
}

/// The credits block for the given assets (empty if none came from a free library).
pub fn credits(db: &Db, asset_ids: &[&str]) -> Result<String> { Ok(credits_text(&credits_for(db, asset_ids)?)) }

/// The credits block for a cue sheet, an M3U or the file next to a render. Empty without credits.
pub fn credits_text(credits: &[Credit]) -> String {
    if credits.is_empty() { return String::new(); }
    let mut o = String::from("Credits (openly licensed material in this set):\n");
    for c in credits {
        o.push_str(&format!("  “{}” by {} — {} <{}> — via {}, {}\n", c.title, c.creator, c.licence_label, c.licence_url, c.provider, c.page_url));
        if !c.conditions.is_empty() { o.push_str(&format!("    {}\n", c.conditions.join("; "))); }
    }
    o.push_str("  Changes were made: tracks were tempo-matched, equalised, layered and mixed.\n");
    if credits.iter().any(|c| c.licence_url.contains("/by-sa/") || c.licence_url.contains("/by-nc-sa/")) {
        o.push_str("  Contains share-alike material: a mix that adapts it is to be shared under the same licence (or a compatible one) — check the licence text.\n");
    }
    if credits.iter().any(|c| c.licence_url.contains("-nc")) {
        o.push_str("  Contains non-commercial material: the mix may not be used commercially.\n");
    }
    o.push_str("  These notes name what the licences ask for; they are not legal advice.\n");
    o
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn licences_are_classified_or_refused() {
        let l = classify_licence("http://creativecommons.org/licenses/by-nc-nd/2.5/hu/").unwrap();
        assert_eq!(l.name, "CC BY-NC-ND 2.5");
        assert!(l.attribution && !l.commercial && !l.adaptations && !l.share_alike);
        let l = classify_licence("https://creativecommons.org/licenses/by-sa/4.0/").unwrap();
        assert!(l.commercial && l.adaptations && l.share_alike);
        assert_eq!(classify_licence("http://creativecommons.org/publicdomain/zero/1.0/").unwrap().name, "CC0");
        assert!(classify_licence("http://creativecommons.org/licenses/sampling+/1.0/").is_none(), "retired licence: abstain");
        assert!(classify_licence("https://example.com/licenses/by/4.0/").is_none());
        assert!(classify_licence("All rights reserved").is_none());
        assert_eq!(parse_duration("04:34"), Some(274.0));
        assert_eq!(parse_duration("274.35"), Some(274.35));
    }

    #[test]
    fn internet_archive_search_and_item_tracks() {
        let v: Value = serde_json::from_str(r#"{"response":{"docs":[
          {"identifier":"MD_Gloss","licenseurl":"http://creativecommons.org/licenses/by-nc-nd/2.5/","title":"Gloss","creator":"M.D.","year":2007,"subject":"Trip Hop; Electronica; Techno"},
          {"identifier":"no_licence","title":"Unlicensed"},
          {"identifier":"../evil","licenseurl":"http://creativecommons.org/licenses/by/3.0/"}]}}"#).unwrap();
        let r = parse_ia_search(&v);
        assert_eq!(r.releases.len(), 1);
        assert_eq!(r.skipped_unlicensed, 1);
        assert_eq!(r.releases[0].year.as_deref(), Some("2007"));
        assert_eq!(r.releases[0].tags, vec!["Trip Hop", "Electronica", "Techno"], "genre tags shown with the release");
        // real file list shape: Ogg original (not decodable) with MP3 derivatives; FLAC preferred when present
        let m: Value = serde_json::from_str(r#"{"metadata":{"identifier":"MD_Gloss","creator":"M.D.","licenseurl":"http://creativecommons.org/licenses/by-nc-nd/2.5/"},"files":[
          {"name":"MD_Gloss_64kb_mp3.zip","format":"64Kbps MP3 ZIP","source":"derivative"},
          {"name":"gloss.mp3","format":"VBR MP3","source":"derivative","original":"gloss.ogg","length":"04:34","title":"Gloss","size":"6778880"},
          {"name":"gloss.ogg","format":"Ogg Vorbis","source":"original","length":"274.26","title":"Gloss","creator":"M.D.","track":"2"},
          {"name":"gloss_64kb.mp3","format":"64Kbps MP3","source":"derivative","original":"gloss.ogg"},
          {"name":"intro track.flac","format":"Flac","source":"original","title":"Intro","track":"1","size":"30000000"},
          {"name":"intro track.mp3","format":"VBR MP3","source":"derivative","original":"intro track.flac"}]}"#).unwrap();
        let t = parse_ia_metadata("MD_Gloss", &m).unwrap();
        assert_eq!(t.len(), 2);
        assert_eq!((t[0].title.as_str(), t[0].format.as_str()), ("Intro", "flac"), "track order and lossless first");
        assert_eq!(t[0].download_url, "https://archive.org/download/MD_Gloss/intro%20track.flac");
        assert_eq!((t[1].format.as_str(), t[1].duration_s, t[1].artist.as_str()), ("mp3", Some(274.0), "M.D."));
        let no_lic: Value = serde_json::from_str(r#"{"metadata":{"identifier":"x"},"files":[]}"#).unwrap();
        assert!(parse_ia_metadata("x", &no_lic).is_err());
    }

    #[test]
    fn ccmixter_and_jamendo_results() {
        let v: Value = serde_json::from_str(r#"[{"upload_id":16474,"upload_name":"CCmixter.org","user_name":"Mixro","user_real_name":"Nitropox","license_url":"http://creativecommons.org/licenses/by-nc/3.0/",
          "file_page_url":"https://ccmixter.org/files/Mixro/16474","files":[{"download_url":"https://ccmixter.org/content/Mixro/Mixro_-_CCmixter.org.mp3","file_rawsize":7923550,
          "file_format_info":{"media-type":"audio","default-ext":"mp3","ps":"4:31"}},{"download_url":"https://ccmixter.org/content/Mixro/stems.zip","file_format_info":{"media-type":"archive","default-ext":"zip"}}]},
          {"upload_id":2,"license_url":"http://creativecommons.org/licenses/sampling+/1.0/","files":[]}]"#).unwrap();
        let r = parse_ccmixter(&v);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (1, 1));
        assert_eq!((r.tracks[0].duration_s, r.tracks[0].format.as_str()), (Some(271.0), "mp3"));
        let j: Value = serde_json::from_str(r#"{"headers":{"status":"success"},"results":[
          {"id":"123","name":"Night Drive","artist_name":"A","duration":301,"audiodownload":"https://prod-1.storage.jamendo.com/download/track/123/mp32/","audiodownload_allowed":true,"license_ccurl":"http://creativecommons.org/licenses/by-sa/3.0/","shareurl":"https://www.jamendo.com/track/123"},
          {"id":"124","audiodownload_allowed":false,"license_ccurl":"http://creativecommons.org/licenses/by/3.0/","audiodownload":"https://x.jamendo.com/a"}]}"#).unwrap();
        let r = parse_jamendo(&j).unwrap();
        assert_eq!(r.tracks.len(), 1, "downloads not allowed by the artist are not offered");
        let e: Value = serde_json::from_str(r#"{"headers":{"status":"failed","error_message":"Invalid Client Id"},"results":[]}"#).unwrap();
        assert!(looks_like_audio(b"ID3\x04\x00") && looks_like_audio(&[0xFF, 0xFB, 0x90]) && looks_like_audio(b"fLaC\0\0\0\x22") && looks_like_audio(b"RIFF\0\0\0\0WAVEfmt "));
        assert!(!looks_like_audio(b"<!DOCTYPE html>") && !looks_like_audio(b"{\"error\":1}") && !looks_like_audio(b""), "pages and errors refused whatever the content-type");
        assert!(parse_jamendo(&e).unwrap_err().message.contains("Invalid Client Id"));
    }

    #[test]
    fn duplicate_download_reuses_the_asset_and_records_provenance() {
        let dir = std::env::temp_dir().join(format!("submotif-free-unit-{}", crate::util::new_id()));
        let db = Db::open(&dir.join("data")).unwrap();
        let t = FreeTrack { provider: "internet_archive".into(), external_id: "item/a.mp3".into(), title: "Real Title".into(), artist: "Artist".into(), duration_s: None,
            licence: classify_licence("https://creativecommons.org/licenses/by/4.0/").unwrap(), page_url: "https://archive.org/details/item".into(),
            download_url: "https://archive.org/download/item/a.mp3".into(), format: "mp3".into(), bytes: None, link_only: false };
        let (a, b) = (dir.join("a [x].mp3"), dir.join("b [y].mp3"));
        std::fs::write(&a, b"same bytes").unwrap();
        std::fs::write(&b, b"same bytes").unwrap();
        let first = import_downloaded(&db, &t, &a).unwrap();
        let second = import_downloaded(&db, &t, &b).unwrap();
        assert!(!first.already_in_library && second.already_in_library && first.asset_id == second.asset_id);
        assert!(a.exists() && !b.exists(), "the duplicate copy is removed, the original kept");
        let locs: i64 = db.conn.query_row("SELECT COUNT(*) FROM asset_locations WHERE asset_id=?1", [&first.asset_id], |r| r.get(0)).unwrap();
        assert_eq!(locs, 1, "no dangling location for the removed copy");
        let title: String = db.conn.query_row("SELECT title FROM assets WHERE id=?1", [&first.asset_id], |r| r.get(0)).unwrap();
        assert_eq!(title, "Real Title");
        assert_eq!(source(&db, &first.asset_id).unwrap().unwrap().licence.name, "CC BY 4.0");
        assert!(credits_text(&credits_for(&db, &[first.asset_id.as_str(), first.asset_id.as_str()]).unwrap()).matches("Real Title").count() == 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn wikimedia_commons_and_audius_results() {
        // shape of a real Commons generator=search + imageinfo response (formatversion=2)
        let v: Value = serde_json::from_str(r#"{"query":{"pages":[
          {"pageid":2,"index":2,"title":"File:Techno Cowboy (Antti Luode).mp3","imageinfo":[{"size":3301843,"duration":164.8849,"url":"https://upload.wikimedia.org/wikipedia/commons/e/e8/Techno_Cowboy_%28Antti_Luode%29.mp3?utm_source=x","descriptionurl":"https://commons.wikimedia.org/wiki/File:Techno_Cowboy_(Antti_Luode).mp3","mime":"audio/mpeg",
            "extmetadata":{"LicenseUrl":{"value":"https://creativecommons.org/licenses/by/3.0"},"Artist":{"value":"<a rel=\"nofollow\" href=\"https://x\">Antti Luode</a>"},"ObjectName":{"value":"Techno Cowboy (Antti Luode)"}}}]},
          {"pageid":1,"index":1,"title":"File:Pd.mp3","imageinfo":[{"size":10,"url":"https://upload.wikimedia.org/a.mp3","descriptionurl":"https://commons.wikimedia.org/wiki/File:Pd.mp3","mime":"audio/mpeg","extmetadata":{"LicenseShortName":{"value":"Public domain"}}}]},
          {"pageid":3,"index":3,"title":"File:Song.ogg","imageinfo":[{"url":"https://upload.wikimedia.org/s.ogg","descriptionurl":"https://commons.wikimedia.org/wiki/File:Song.ogg","mime":"application/ogg","extmetadata":{"LicenseUrl":{"value":"https://creativecommons.org/licenses/by/3.0"}}}]}]}}"#).unwrap();
        let r = parse_commons(&v);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (1, 1), "Ogg not offered, public domain without a licence URL abstained");
        let t = &r.tracks[0];
        assert_eq!((t.artist.as_str(), t.licence.name.as_str(), t.duration_s.map(|d| d.round())), ("Antti Luode", "CC BY 3.0", Some(165.0)));
        assert!(!t.download_url.contains('?') && validate(t).is_ok());

        assert_eq!(audius_licence_url("Attribution-NonCommercial-ShareAlike CC BY-NC-SA").as_deref(), Some("https://creativecommons.org/licenses/by-nc-sa/"));
        assert!(audius_licence_url("All rights reserved").is_none());
        let a: Value = serde_json::from_str(r#"{"data":[
          {"id":"4zxjE","title":"Gated","user":{"name":"X"},"license":"Attribution-NonCommercial-ShareAlike CC BY-NC-SA","is_downloadable":true,"is_download_gated":true,"duration":274,"permalink":"/x/gated"},
          {"id":"R0zAg","title":"Extinction","user":{"name":"Trackistador"},"license":"Attribution-ShareAlike CC BY-SA","is_downloadable":true,"is_download_gated":false,"duration":232,"permalink":"/t/extinction","orig_filename":"Extinction.wav"},
          {"id":"Q1","title":"Reserved","license":"All rights reserved","is_downloadable":true,"is_download_gated":false}]}"#).unwrap();
        let r = parse_audius(&a);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (2, 1));
        assert_eq!((r.tracks[0].external_id.as_str(), r.tracks[0].link_only, r.tracks[0].format.as_str()), ("R0zAg", false, "wav"), "free downloads first");
        assert!(r.tracks[1].link_only && validate(&r.tracks[1]).is_err(), "gated downloads are never fetched");
        assert_eq!(validate(&r.tracks[0]).unwrap().licence.name, "CC BY-SA");
        // Audius content nodes: public DNS names only; others stay on their own domains
        assert!(final_host_allowed("audius", "audius-content-4.figment.io") && final_host_allowed("audius", "val011.open-audio-validator.com"));
        for bad in ["127.0.0.1", "localhost", "router.local", "[::1]", "10.0.0.8", "x.internal"] { assert!(!final_host_allowed("audius", bad), "{bad}"); }
        assert!(!final_host_allowed("internet_archive", "audius-content-4.figment.io"));
        assert_eq!((audio_format(b"RIFF\0\0\0\0WAVE"), audio_format(b"OggS\0\x02")), (Some("wav"), None));
    }

    #[test]
    fn freesound_and_openverse_results() {
        // documented /apiv2/search/ shape (licence names per the API docs)
        let v: Value = serde_json::from_str(r#"{"count":3,"next":null,"results":[
          {"id":1234,"name":"Kick 909","username":"drummer","license":"Creative Commons 0","duration":0.6,"url":"https://freesound.org/people/drummer/sounds/1234/","previews":{"preview-hq-mp3":"https://cdn.freesound.org/previews/1/1234_5-hq.mp3"}},
          {"id":5,"name":"Loop","username":"u","license":"Attribution NonCommercial","duration":8.0,"url":"https://freesound.org/people/u/sounds/5/","previews":{"preview-hq-mp3":"https://cdn.freesound.org/previews/0/5_1-hq.mp3"}},
          {"id":6,"name":"Old","license":"Sampling+","previews":{"preview-hq-mp3":"https://cdn.freesound.org/x.mp3"}}]}"#).unwrap();
        let r = parse_freesound(&v);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (2, 1));
        assert_eq!((r.tracks[0].licence.name.as_str(), r.tracks[1].licence.name.as_str()), ("CC0", "CC BY-NC"));
        assert!(validate(&r.tracks[0]).is_ok());
        assert_eq!(freesound_licence_url("http://creativecommons.org/licenses/by/4.0/").as_deref(), Some("http://creativecommons.org/licenses/by/4.0/"));
        // documented /v1/audio/ shape: only Wikimedia files are playable; other sources link out
        let o: Value = serde_json::from_str(r#"{"result_count":3,"page_count":1,"results":[
          {"id":"a1","title":"Jam","creator":"X","license":"by-nc","license_version":"3.0","license_url":"https://creativecommons.org/licenses/by-nc/3.0/","source":"jamendo","filetype":"mp32","url":"https://prod-1.storage.jamendo.com/?trackid=1","foreign_landing_url":"https://www.jamendo.com/track/1","duration":180000},
          {"id":"w1","title":"Wiki","creator":"Y","license":"by","license_version":"3.0","license_url":null,"source":"wikimedia_audio","filetype":"mp3","url":"https://upload.wikimedia.org/wikipedia/commons/a/ab/x.mp3","foreign_landing_url":"https://commons.wikimedia.org/w/index.php?curid=9","duration":61000,"filesize":900000},
          {"id":"n1","title":"No","license":"unknown","source":"jamendo"}]}"#).unwrap();
        let r = parse_openverse(&o);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (2, 1));
        assert_eq!((r.tracks[0].external_id.as_str(), r.tracks[0].link_only, r.tracks[0].duration_s), ("w1", false, Some(61.0)), "playable first, ms → s");
        assert_eq!(r.tracks[0].licence.name, "CC BY 3.0", "licence built from name + version when no URL");
        assert!(validate(&r.tracks[0]).is_ok() && r.tracks[1].link_only && validate(&r.tracks[1]).is_err());
        let mut forged = r.tracks[0].clone();
        forged.download_url = "https://prod-1.storage.jamendo.com/?trackid=1".into();
        assert!(validate(&forged).is_err(), "Openverse downloads only from Wikimedia");
        assert!(valid_token("abcDEF123_-.") && !valid_token("a b") && !valid_token("x\nAuthorization: y") && !valid_token(""));
    }

    #[test]
    fn europeana_results() {
        // shape of a real search.json response (profile=rich), 19 Dec 2026
        let v: Value = serde_json::from_str(r#"{"totalResults":3,"items":[
          {"id":"/937/Culturalia_1","title":["Temă de jazz"],"rights":["http://creativecommons.org/licenses/by-sa/4.0/"],"dataProvider":["Romanian Radio Broadcasting Company"],
           "edmIsShownBy":["https://resource.culturalia.ro/public/2020/Mai/AUR_ZW%20865%20I_07.mp3"],"guid":"https://www.europeana.eu/item/937/Culturalia_1?utm_source=api&utm_campaign=KEY"},
          {"id":"/9200/bnf_1","title":["Chanson"],"rights":["http://creativecommons.org/publicdomain/mark/1.0/"],"edmIsShownBy":["http://gallica.bnf.fr/ark:/12148/bpt6k127183s/f1.audio"],"guid":"https://www.europeana.eu/item/9200/bnf_1"},
          {"id":"/1/x","title":["Reserved"],"rights":["http://rightsstatements.org/vocab/InC/1.0/"],"edmIsShownBy":["https://a.example/x.mp3"]}]}"#).unwrap();
        let r = parse_europeana(&v);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (2, 1), "in-copyright rights statements abstained");
        let t = &r.tracks[0];
        assert_eq!((t.link_only, t.licence.name.as_str(), t.artist.as_str()), (false, "CC BY-SA 4.0", "Romanian Radio Broadcasting Company"));
        assert!(!t.page_url.contains("utm_") && !t.page_url.contains("KEY"), "tracking/key query stripped from the page link");
        assert!(validate(t).is_ok(), "archive host accepted for Europeana");
        assert!(r.tracks[1].link_only && validate(&r.tracks[1]).is_err(), "viewer pages are not downloaded");
        let mut bad = t.clone();
        for u in ["https://10.0.0.5/x.mp3", "https://localhost/x.mp3", "https://nas.local/x.mp3"] { bad.download_url = u.into(); assert!(validate(&bad).is_err(), "{u}"); }
    }

    #[test]
    fn funkwhale_results() {
        assert_eq!(funkwhale_licence_url("cc-by-nc-sa-4.0").as_deref(), Some("https://creativecommons.org/licenses/by-nc-sa/4.0/"));
        assert_eq!(funkwhale_licence_url("cc-by-2.5-ar").as_deref(), Some("https://creativecommons.org/licenses/by/2.5/ar/"));
        assert_eq!(funkwhale_licence_url("cc0-1.0").as_deref(), Some("https://creativecommons.org/publicdomain/zero/1.0/"));
        assert!(funkwhale_licence_url("LAL-1.3").is_none() && funkwhale_licence_url("").is_none());
        assert_eq!(classify_licence(&funkwhale_licence_url("cc-by-2.5-ar").unwrap()).unwrap().name, "CC BY 2.5");
        // shape of a real /api/v2/tracks/ answer (open.audio, music.humanoids.be, 19 Dec 2026)
        let v: Value = serde_json::from_str(r#"{"count":3,"results":[
          {"id":7,"title":"Holy Sword","license":"cc-by-3.0","is_playable":true,"artist_credit":[{"credit":"Some Band","artist":{"name":"Some Band"}}],
           "listen_url":"/api/v2/listen/fddcc308/","uploads":[{"uuid":"u1","listen_url":"/api/v2/listen/fddcc308/?upload=8280","extension":"opus","duration":160,"size":2630391}]},
          {"id":8,"title":"Plain","license":"cc0-1.0","is_playable":true,"listen_url":"/api/v2/listen/aa/","uploads":[{"listen_url":"/api/v2/listen/aa/?upload=1","extension":"mp3","duration":200,"size":5000000}]},
          {"id":9,"title":"No licence","license":null,"listen_url":"/api/v2/listen/bb/","uploads":[{"extension":"mp3"}]}]}"#).unwrap();
        let r = parse_funkwhale("open.audio", &v);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (2, 1));
        assert_eq!(r.tracks[0].download_url, "https://open.audio/api/v2/listen/fddcc308/?upload=8280&to=mp3", "Opus requested as MP3");
        assert_eq!((r.tracks[0].artist.as_str(), r.tracks[0].format.as_str()), ("Some Band", "mp3"));
        assert_eq!(r.tracks[1].download_url, "https://open.audio/api/v2/listen/aa/?upload=1");
        assert!(validate(&r.tracks[0]).is_ok());
        let mut bad = r.tracks[1].clone();
        bad.download_url = "https://evil.example/api/v2/listen/aa/".into();
        assert!(validate(&bad).is_err(), "only the pod's own listen address");
        assert!(valid_pod("open.audio") && !valid_pod("127.0.0.1") && !valid_pod("pod.local") && !valid_pod("a b"));
    }

    #[test]
    fn dogmazic_results() {
        // Ampache 8 API shapes per ampache.org/api (licenses → LicenseObject, search_songs → SongObject)
        let lic: Value = serde_json::from_str(r#"{"total_count":2,"license":[
          {"id":"1","name":"CC BY-SA","description":"","external_link":"https://creativecommons.org/licenses/by-sa/3.0/"},
          {"id":"7","name":"Licence Art Libre","description":"","external_link":"https://artlibre.org/licence/lal"}]}"#).unwrap();
        let links = ampache_licence_links(&lic);
        let v: Value = serde_json::from_str(r#"{"song":[
          {"id":"101","title":"Libre","artist":{"id":"3","name":"Band"},"time":215,"format":"mp3","size":5000000,"license":"CC BY-SA"},
          {"id":"102","title":"Ogg one","artist":{"name":"B"},"time":180,"format":"ogg","license":"1"},
          {"id":"103","title":"LAL","artist":{"name":"C"},"format":"mp3","license":"Licence Art Libre"},
          {"id":"104","title":"URL","artist":{"name":"D"},"format":"flac","license":"https://creativecommons.org/licenses/by-nc/4.0/"},
          {"id":"105","title":"None","format":"mp3","license":null}]}"#).unwrap();
        let r = parse_dogmazic(&v, &links);
        assert_eq!((r.tracks.len(), r.skipped_unlicensed), (3, 2), "Art Libre and no licence abstained");
        assert_eq!((r.tracks[0].licence.name.as_str(), r.tracks[0].artist.as_str()), ("CC BY-SA 3.0", "Band"));
        assert!(r.tracks[0].download_url.ends_with("filter=101&format=raw") && r.tracks[1].download_url.ends_with("filter=102&format=mp3"), "Ogg requested as MP3");
        assert_eq!((r.tracks[2].format.as_str(), r.tracks[2].licence.name.as_str()), ("flac", "CC BY-NC 4.0"));
        assert!(validate(&r.tracks[0]).is_ok());
        let mut bad = r.tracks[0].clone();
        bad.download_url = "https://play.dogmazic.net/elsewhere?x=1".into();
        assert!(validate(&bad).is_err());
    }

    #[test]
    fn genre_queries() {
        assert!(ia_search_url("subject:\"techno\"", true).contains("collection%3Anetlabels"));
        assert!(!ia_search_url("(x)", false).contains("netlabels"));
        assert!(search_genre("netlabels", "polka", None).is_err(), "only listed genres");
        assert!(GENRES.contains(&"techno"));
    }

    #[test]
    fn ui_supplied_tracks_are_revalidated() {
        let mut t = FreeTrack { provider: "ccmixter".into(), external_id: "1".into(), title: "T".into(), artist: "A".into(), duration_s: None,
            licence: Licence { url: "http://creativecommons.org/licenses/by-nd/4.0/".into(), name: "CC BY".into(), attribution: false, commercial: true, adaptations: true, share_alike: false },
            page_url: "https://ccmixter.org/files/a/1".into(), download_url: "http://ccmixter.org/content/a/x.mp3".into(), format: "mp3".into(), bytes: None, link_only: false };
        let v = validate(&t).unwrap();
        assert!(v.download_url.starts_with("https://"), "upgraded to HTTPS");
        assert!(!v.licence.adaptations && v.licence.name == "CC BY-ND 4.0", "licence flags re-derived, UI flags ignored");
        for bad in ["https://evil.example/x.mp3", "https://ccmixter.org.evil.example/x.mp3", "https://user@ccmixter.org/x.mp3", "file:///etc/passwd", "https://ccmixter.org:8443/x.mp3"] {
            t.download_url = bad.into();
            assert!(validate(&t).is_err(), "{bad}");
        }
        t.download_url = "https://ccmixter.org/content/a/x.mp3".into();
        t.licence.url = "All rights reserved".into();
        assert!(validate(&t).is_err());
    }
}
