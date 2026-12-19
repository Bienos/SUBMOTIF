//! Playlist → shopping list (ADR-069). A playlist from a streaming service (or pasted / exported from any
//! service, SoundCloud included) is metadata only: artist, title, ISRC, a link back. It is matched against
//! the local library; what is missing becomes a list of tracks to buy or find, with store links.
//! No streamed audio is ever fetched. A different version (remix, live, dub…) is reported as such and never
//! counted as the track (same rule as ADR-055).
use std::collections::{HashMap, HashSet};

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::db::Db;
use crate::library::TrackSummary;
use crate::{HostError, Result};

const KEY: &str = "playlists";
pub const MAX_LISTS: usize = 30;
pub const MAX_ENTRIES: usize = 5000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Entry { pub artist: String, pub title: String, #[serde(default)] pub album: Option<String>, #[serde(default)] pub length_s: Option<f64>,
                   #[serde(default)] pub isrc: Option<String>, #[serde(default)] pub link: Option<String> }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Playlist { pub id: String, pub name: String, pub source: String, #[serde(default)] pub link: Option<String>, pub imported_at: String, pub entries: Vec<Entry> }

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Status { Have, OtherVersion, Missing }

#[derive(Debug, Clone, Serialize)]
pub struct Line { pub entry: Entry, pub status: Status, pub asset_id: Option<String>, pub asset_title: Option<String>, pub note: String, pub links: Vec<(String, String)> }

#[derive(Debug, Clone, Serialize)]
pub struct Report { pub id: String, pub name: String, pub source: String, pub link: Option<String>, pub have: usize, pub other_version: usize, pub missing: usize, pub lines: Vec<Line> }

#[derive(Debug, Clone, Serialize)]
pub struct Summary { pub id: String, pub name: String, pub source: String, pub entries: usize, pub imported_at: String }

// ------------------------------------------------------------------ normalisation

fn norm(s: &str) -> String {
    let s = s.to_lowercase().replace('&', " and ").replace('’', "'");
    s.chars().map(|c| if c.is_alphanumeric() { c } else if c == '\'' { '\0' } else { ' ' }).filter(|c| *c != '\0')
        .collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

const VERSION_WORDS: [&str; 16] = ["remix", "mix", "edit", "dub", "version", "rework", "vip", "bootleg", "live", "remaster", "remastered", "instrumental", "acapella", "extended", "radio", "club"];
const GENERIC: [&str; 12] = ["original", "mix", "extended", "radio", "edit", "club", "version", "remaster", "remastered", "single", "album", "main"];

/// Splits "Title (X Remix) [feat. Y]" / "Title - Radio Edit" into (base title, version key).
/// Generic length variants (original/extended/radio edit, remaster, year) map to the empty key: same track.
pub fn split_version(title: &str) -> (String, String) {
    let mut base = String::new();
    let mut groups: Vec<String> = Vec::new();
    let mut depth = 0;
    let mut cur = String::new();
    for c in title.chars() {
        match c {
            '(' | '[' => { if depth == 0 { base.push(' '); } depth += 1; if depth > 1 { cur.push(c); } }
            ')' | ']' if depth > 0 => { depth -= 1; if depth == 0 { groups.push(std::mem::take(&mut cur)); } else { cur.push(c); } }
            _ if depth > 0 => cur.push(c),
            _ => base.push(c),
        }
    }
    if let Some((b, tail)) = base.split_once(" - ") {
        let t = norm(tail);
        if t.split(' ').any(|w| VERSION_WORDS.contains(&w)) || t.starts_with("feat") { groups.push(tail.to_string()); base = b.to_string(); }
    }
    let mut key: Vec<String> = Vec::new();
    for g in groups {
        let n = norm(&g);
        if n.starts_with("feat") || n.starts_with("ft ") || n.starts_with("with ") { continue; }
        if !n.split(' ').any(|w| VERSION_WORDS.contains(&w)) { continue; }   // a subtitle, not a version
        key.extend(n.split(' ').filter(|w| !GENERIC.contains(w) && !(w.len() == 4 && w.chars().all(|c| c.is_ascii_digit()))).map(String::from));
    }
    // "feat. X" inside the base title
    let b = norm(&base);
    let b = b.split(" feat ").next().unwrap_or(&b).split(" ft ").next().unwrap_or(&b).to_string();
    (b, key.join(" "))
}

pub fn artists(s: &str) -> HashSet<String> {
    let n = format!(" {} ", norm(s));
    let mut n = n;
    for sep in [" feat ", " ft ", " featuring ", " x ", " vs ", " and ", " with "] { n = n.replace(sep, ","); }
    let raw = s.replace([';', '/'], ",");
    let mut out: HashSet<String> = n.split(',').map(|a| a.trim().to_string()).filter(|a| !a.is_empty()).collect();
    for a in raw.split(',') { let a = norm(a); if !a.is_empty() { out.insert(a); } }   // "Above & Beyond" stays one name too
    out
}

// ------------------------------------------------------------------ parsing pasted lists and exports

fn csv_fields(line: &str) -> Vec<String> {
    let (mut out, mut cur, mut q) = (Vec::new(), String::new(), false);
    let mut it = line.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '"' if q && it.peek() == Some(&'"') => { cur.push('"'); it.next(); }
            '"' => q = !q,
            ',' if !q => out.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    out.push(cur);
    out.into_iter().map(|s| s.trim().to_string()).collect()
}

fn clean(s: &str) -> String { s.chars().filter(|c| !c.is_control()).take(300).collect::<String>().trim().to_string() }

/// Parses CSV exports (Exportify / TuneMyMusic / Soundiiz style headers), M3U/M3U8 and plain
/// "Artist - Title" lines. Lines that cannot be read are skipped.
pub fn parse_text(text: &str) -> Vec<Entry> {
    let lines: Vec<&str> = text.lines().map(|l| l.trim_start_matches('\u{feff}').trim()).filter(|l| !l.is_empty()).collect();
    let mut out = Vec::new();
    if let Some(first) = lines.first() {
        let h: Vec<String> = csv_fields(first).iter().map(|x| x.to_lowercase()).collect();
        let col = |names: &[&str]| h.iter().position(|x| names.iter().any(|n| x == n || x.starts_with(&format!("{n} ("))));
        let (ti, ai) = (col(&["track name", "title", "track", "name", "song"]), col(&["artist name(s)", "artist name", "artist", "artists", "creator"]));
        if h.len() >= 2 && ti.is_some() && ai.is_some() {
            let (al, du, ir, li) = (col(&["album name", "album"]), col(&["duration (ms)", "duration_ms", "duration"]), col(&["isrc"]), col(&["track uri", "spotify uri", "url", "link"]));
            for l in &lines[1..] {
                let f = csv_fields(l);
                let get = |i: Option<usize>| i.and_then(|i| f.get(i)).map(|s| clean(s)).filter(|s| !s.is_empty());
                let (Some(t), Some(a)) = (get(ti), get(ai)) else { continue };
                let length_s = get(du).and_then(|d| d.parse::<f64>().ok()).map(|d| if d > 10_000.0 { d / 1000.0 } else { d });
                out.push(Entry { artist: a, title: t, album: get(al), length_s, isrc: get(ir).filter(|i| i.len() == 12), link: get(li).filter(|l| l.starts_with("https://")) });
            }
            return out;
        }
    }
    let mut pending_len: Option<f64> = None;
    for l in lines {
        if let Some(rest) = l.strip_prefix("#EXTINF:") {
            if let Some((d, at)) = rest.split_once(',') {
                pending_len = d.trim().parse::<f64>().ok().filter(|x| *x > 0.0);
                if let Some((a, t)) = at.split_once(" - ") { out.push(Entry { artist: clean(a), title: clean(t), album: None, length_s: pending_len.take(), isrc: None, link: None }); }
            }
            continue;
        }
        if l.starts_with('#') { continue; }
        if out.last().is_some_and(|e: &Entry| e.length_s.is_some() && pending_len.is_none()) && (l.contains('/') || l.contains('\\')) { continue; }  // m3u path line
        // plain text: "1. Artist - Title", "Artist – Title", "Title by Artist"
        let l = l.trim_start_matches(|c: char| c.is_ascii_digit() || c == '.' || c == ')' || c == ' ');
        let pair = l.split_once(" - ").or_else(|| l.split_once(" – ")).or_else(|| l.split_once(" — ")).map(|(a, t)| (a, t))
            .or_else(|| l.rsplit_once(" by ").map(|(t, a)| (a, t)));
        if let Some((a, t)) = pair { if !a.trim().is_empty() && !t.trim().is_empty() { out.push(Entry { artist: clean(a), title: clean(t), album: None, length_s: None, isrc: None, link: None }); } }
    }
    out.truncate(MAX_ENTRIES);
    out
}

// ------------------------------------------------------------------ storage

pub fn load_all(db: &Db) -> Vec<Playlist> { db.setting(KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default() }

pub fn save(db: &Db, mut pl: Playlist) -> Result<Playlist> {
    if pl.entries.is_empty() { return Err(HostError::invalid("no tracks found — use one “Artist - Title” per line, a CSV export with artist and title columns, or an M3U file")); }
    pl.name = clean(&pl.name).chars().take(120).collect();
    if pl.name.is_empty() { pl.name = "Imported playlist".into(); }
    pl.entries.truncate(MAX_ENTRIES);
    let mut all = load_all(db);
    all.retain(|p| p.id != pl.id);
    all.insert(0, pl.clone());
    all.truncate(MAX_LISTS);
    db.set_setting(KEY, &serde_json::to_value(&all)?)?;
    Ok(pl)
}

pub fn delete(db: &Db, id: &str) -> Result<()> {
    let mut all = load_all(db);
    all.retain(|p| p.id != id);
    db.set_setting(KEY, &serde_json::to_value(&all)?)
}

pub fn summaries(db: &Db) -> Vec<Summary> {
    load_all(db).into_iter().map(|p| Summary { id: p.id, name: p.name, source: p.source, entries: p.entries.len(), imported_at: p.imported_at }).collect()
}

// ------------------------------------------------------------------ matching

/// ISRCs of confirmed MusicBrainz identities, per asset (ADR-055).
fn isrc_index(db: &Db) -> Result<HashMap<String, String>> {
    let mut st = db.conn.prepare("SELECT asset_id, data_json FROM external_metadata WHERE status='confirmed'")?;
    let rows: Vec<(String, String)> = st.query_map(params![], |r| Ok((r.get(0)?, r.get(1)?)))?.flatten().collect();
    let mut m = HashMap::new();
    for (a, d) in rows {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&d) {
            for i in v["isrcs"].as_array().into_iter().flatten().filter_map(|x| x.as_str()) { m.insert(i.to_uppercase(), a.clone()); }
        }
    }
    Ok(m)
}

pub fn match_entries(entries: &[Entry], tracks: &[TrackSummary], isrc: &HashMap<String, String>) -> Vec<Line> {
    struct Lib<'a> { t: &'a TrackSummary, base: String, ver: String, artists: HashSet<String>, whole: String }
    let lib: Vec<Lib> = tracks.iter().filter(|t| t.stem_of.is_none()).map(|t| {
        let (base, ver) = split_version(&t.title);
        Lib { t, base, ver, artists: t.artist.as_deref().map(artists).unwrap_or_default(), whole: norm(&format!("{} {}", t.artist.clone().unwrap_or_default(), t.title)) }
    }).collect();
    let mut by_base: HashMap<&str, Vec<&Lib>> = HashMap::new();
    for l in &lib { by_base.entry(l.base.as_str()).or_default().push(l); }
    entries.iter().map(|e| {
        let links = crate::providers::store_links(Some(&e.artist), &split_version(&e.title).0).into_iter().map(|(n, u)| (n.to_string(), u)).collect::<Vec<_>>();
        if let Some(a) = e.isrc.as_ref().and_then(|i| isrc.get(&i.to_uppercase())) {
            let t = tracks.iter().find(|t| &t.id == a);
            return Line { entry: e.clone(), status: Status::Have, asset_id: Some(a.clone()), asset_title: t.map(|t| t.title.clone()), note: "same recording (ISRC)".into(), links: vec![] };
        }
        let (base, ver) = split_version(&e.title);
        let want = artists(&e.artist);
        let cands: Vec<&&Lib> = by_base.get(base.as_str()).map(|v| v.iter().collect()).unwrap_or_default();
        let artist_ok = |l: &Lib| if l.artists.is_empty() { want.iter().any(|a| l.whole.contains(a.as_str())) } else { !l.artists.is_disjoint(&want) || want.iter().any(|a| l.whole.contains(a.as_str())) };
        let same: Vec<&&Lib> = cands.iter().copied().filter(|l| artist_ok(l)).collect();
        if let Some(l) = same.iter().find(|l| l.ver == ver) {
            return Line { entry: e.clone(), status: Status::Have, asset_id: Some(l.t.id.clone()), asset_title: Some(l.t.title.clone()), note: "artist and title match".into(), links: vec![] };
        }
        if let Some(l) = same.first() {
            let have = if l.ver.is_empty() { "the original".to_string() } else { format!("the “{}” version", l.ver) };
            let want_v = if ver.is_empty() { "the original".to_string() } else { format!("the “{ver}” version") };
            return Line { entry: e.clone(), status: Status::OtherVersion, asset_id: Some(l.t.id.clone()), asset_title: Some(l.t.title.clone()),
                          note: format!("you have {have}; the playlist has {want_v}"), links };
        }
        Line { entry: e.clone(), status: Status::Missing, asset_id: None, asset_title: None, note: String::new(), links }
    }).collect()
}

pub fn report(db: &Db, id: &str) -> Result<Report> {
    let pl = load_all(db).into_iter().find(|p| p.id == id).ok_or_else(|| HostError::not_found("playlist"))?;
    let tracks = crate::library::list_tracks(db, "")?;
    let lines = match_entries(&pl.entries, &tracks, &isrc_index(db)?);
    let c = |s: Status| lines.iter().filter(|l| l.status == s).count();
    Ok(Report { id: pl.id, name: pl.name, source: pl.source, link: pl.link, have: c(Status::Have), other_version: c(Status::OtherVersion), missing: c(Status::Missing), lines })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn t(id: &str, artist: Option<&str>, title: &str) -> TrackSummary {
        TrackSummary { id: id.into(), title: title.into(), artist: artist.map(String::from), format: None, status: "ready".into(), error: None, duration_s: None, source_rate: None,
                       bpm: None, grid_status: None, grid_confidence: None, key: None, camelot: None, key_confidence: None, lufs: None, energy_db: None, kick_ratio: None,
                       labels: vec![], stem_of: None, stem_kind: None }
    }
    fn e(a: &str, ti: &str) -> Entry { Entry { artist: a.into(), title: ti.into(), album: None, length_s: None, isrc: None, link: None } }
    #[test]
    fn versions_are_split_and_generic_edits_ignored() {
        assert_eq!(split_version("Strobe (Radio Edit)"), ("strobe".into(), "".into()));
        assert_eq!(split_version("Strobe - Original Mix"), ("strobe".into(), "".into()));
        assert_eq!(split_version("Strobe (Michael Cassette Remix)"), ("strobe".into(), "michael cassette remix".into()));
        assert_eq!(split_version("Opus (feat. Someone) [2019 Remaster]"), ("opus".into(), "".into()));
        assert_eq!(split_version("Café Del Mar - Energy 52 Remix"), ("café del mar".into(), "energy 52 remix".into()));
        assert_eq!(split_version("Words (Part II)").1, "");
    }
    #[test]
    fn matching_reports_have_other_version_and_missing() {
        let lib = vec![t("a", Some("deadmau5"), "Strobe (Extended Mix)"), t("b", Some("Fred again.."), "Delilah (pull me out of this) (Four Tet Remix)"), t("c", None, "Bicep - Glue")];
        let entries = vec![e("deadmau5", "Strobe - Radio Edit"), e("Fred again..", "Delilah (pull me out of this)"), e("Bicep", "Glue"), e("Bicep", "Apricots")];
        let r = match_entries(&entries, &lib, &HashMap::new());
        assert_eq!(r.iter().map(|l| l.status).collect::<Vec<_>>(), vec![Status::Have, Status::OtherVersion, Status::Missing, Status::Missing]);
        assert!(r[1].note.contains("four tet remix"), "{}", r[1].note);
        assert!(r[3].links.iter().any(|(n, _)| n == "Bandcamp"));
        // library file named without " - " separator → artist None, title "Bicep Glue"? here title kept "Bicep - Glue": base differs → missing, never a false match
        let lib2 = vec![t("d", None, "Glue")];
        assert_eq!(match_entries(&[e("Bicep", "Glue")], &lib2, &HashMap::new())[0].status, Status::Missing, "title alone with no artist evidence is not a match");
        let mut isrc = HashMap::new(); isrc.insert("GBUM71029604".to_string(), "d".to_string());
        let mut x = e("Bicep", "Glue"); x.isrc = Some("gbum71029604".into());
        assert_eq!(match_entries(&[x], &lib2, &isrc)[0].status, Status::Have);
    }
    #[test]
    fn exports_and_pasted_lists_parse() {
        let csv = "\u{feff}\"Track URI\",\"Track Name\",\"Artist Name(s)\",\"Album Name\",\"Duration (ms)\",\"ISRC\"\n\"spotify:track:1\",\"Glue\",\"Bicep\",\"Bicep\",\"269000\",\"GBUM71029604\"\n\"x\",\"Hello, World\",\"A, B\",\"\",\"\",\"\"\n";
        let p = parse_text(csv);
        assert_eq!(p.len(), 2);
        assert_eq!((p[0].artist.as_str(), p[0].title.as_str(), p[0].length_s, p[0].isrc.as_deref()), ("Bicep", "Glue", Some(269.0), Some("GBUM71029604")));
        assert_eq!(p[1].title, "Hello, World");
        let m3u = "#EXTM3U\n#EXTINF:269,Bicep - Glue\n/music/glue.mp3\n#EXTINF:300,Four Tet - Baby\nC:\\m\\baby.flac\n";
        assert_eq!(parse_text(m3u).iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), vec!["Glue", "Baby"]);
        let txt = "1. Bicep - Glue\n2) Four Tet – Baby\nRomance by Disclosure\njust words\n";
        let p = parse_text(txt);
        assert_eq!(p.iter().map(|e| (e.artist.as_str(), e.title.as_str())).collect::<Vec<_>>(), vec![("Bicep", "Glue"), ("Four Tet", "Baby"), ("Disclosure", "Romance")]);
    }
}
