//! MusicBrainz recording identity lookup (CC0 core data; providers.rs: opt-in). Results are stored as
//! *hypotheses* with lineage (provider, id, licence, time) and never replace the local asset identity;
//! the user confirms or rejects a match. Remixes/edits are not substituted silently. Rate limited to one
//! request per second with backoff on 503 (MusicBrainz busy/rate limiting).
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::util::{new_id, now_utc};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Client identity. MusicBrainz asks for a contact; none is configured in development builds
/// (providers.rs lists it as outstanding). No personal data is sent.
pub const USER_AGENT: &str = "SUBMOTIF/0.1.0 ( development build; contact not configured )";
const BASE: &str = "https://musicbrainz.org/ws/2/recording";
static LAST: Mutex<Option<Instant>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Match {
    pub mbid: String,
    pub title: String,
    pub artist: String,
    pub length_s: Option<f64>,
    pub isrcs: Vec<String>,
    pub releases: Vec<(String, String)>,     // (release title, date)
    pub search_score: f64,
    /// combined confidence (search score, artist/title agreement, duration agreement)
    pub confidence: f64,
    pub disambiguation: Option<String>,
}

fn norm(s: &str) -> String { s.to_lowercase().chars().filter(|c| c.is_alphanumeric() || c.is_whitespace()).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ") }

/// Parses a /ws/2/recording search response and scores candidates against what we know locally.
pub fn parse_search(v: &Value, artist: Option<&str>, title: &str, duration_s: Option<f64>) -> Vec<Match> {
    let mut out: Vec<Match> = v["recordings"].as_array().into_iter().flatten().filter_map(|r| {
        let mbid = r["id"].as_str()?.to_string();
        let rtitle = r["title"].as_str().unwrap_or("").to_string();
        let rartist = r["artist-credit"].as_array().map(|a| a.iter().map(|c| format!("{}{}", c["name"].as_str().unwrap_or(""), c["joinphrase"].as_str().unwrap_or(""))).collect::<String>()).unwrap_or_default();
        let length_s = r["length"].as_f64().map(|ms| ms / 1000.0);
        let search_score = r["score"].as_f64().unwrap_or(0.0) / 100.0;
        let title_ok = norm(&rtitle) == norm(title);
        let artist_ok = artist.map(|a| norm(&rartist).contains(&norm(a)) || norm(a).contains(&norm(&rartist))).unwrap_or(false);
        let dur = match (length_s, duration_s) { (Some(a), Some(b)) => Some((a - b).abs()), _ => None };
        let dur_factor = match dur { Some(d) if d <= 3.0 => 1.0, Some(d) if d <= 10.0 => 0.8, Some(_) => 0.4, None => 0.7 };
        let disambiguation = r["disambiguation"].as_str().filter(|s| !s.is_empty()).map(String::from);
        // a version note (remix, edit, live …) lowers confidence: never silently substitute versions
        let version_penalty = if disambiguation.is_some() || rtitle.to_lowercase().contains("remix") && !title.to_lowercase().contains("remix") { 0.8 } else { 1.0 };
        let confidence = (search_score * dur_factor * version_penalty * if title_ok { 1.0 } else { 0.7 } * if artist_ok { 1.0 } else { 0.6 }).clamp(0.0, 1.0);
        Some(Match {
            mbid, title: rtitle, artist: rartist, length_s, search_score, confidence, disambiguation,
            isrcs: r["isrcs"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default(),
            releases: r["releases"].as_array().map(|a| a.iter().take(5).map(|x| (x["title"].as_str().unwrap_or("").to_string(), x["date"].as_str().unwrap_or("").to_string())).collect()).unwrap_or_default(),
        })
    }).collect();
    out.sort_by(|a, b| b.confidence.partial_cmp(&a.confidence).unwrap());
    out.truncate(5);
    out
}

fn escape(s: &str) -> String { s.chars().map(|c| if "+-&|!(){}[]^\"~*?:\\/".contains(c) { format!("\\{c}") } else { c.to_string() }).collect() }

fn get(url: &str) -> Result<Value> {
    let agent: ureq::Agent = ureq::Agent::config_builder().tls_config(crate::util::platform_tls()).timeout_global(Some(Duration::from_secs(20))).user_agent(USER_AGENT)
        .proxy(ureq::Proxy::try_from_env()).build().into();
    for attempt in 0..4 {
        {   // one request per second across the process
            let mut last = LAST.lock().unwrap();
            if let Some(t) = *last { let wait = Duration::from_millis(1100).saturating_sub(t.elapsed()); if !wait.is_zero() { std::thread::sleep(wait); } }
            *last = Some(Instant::now());
        }
        match agent.get(url).call() {
            Ok(mut r) => return r.body_mut().read_json::<Value>().map_err(|e| HostError::unavailable(format!("MusicBrainz response unreadable: {e}"))),
            Err(ureq::Error::StatusCode(503)) if attempt < 3 => std::thread::sleep(Duration::from_secs(2u64 << attempt)),
            Err(ureq::Error::StatusCode(503)) => return Err(HostError::unavailable("MusicBrainz is busy or rate-limiting this connection; try again later")),
            Err(e) => return Err(HostError::unavailable(format!("MusicBrainz request failed: {e}"))),
        }
    }
    unreachable!()
}

/// Looks up a recording; network call only (no storage).
pub fn search(artist: Option<&str>, title: &str, duration_s: Option<f64>) -> Result<Vec<Match>> {
    if title.trim().is_empty() { return Err(HostError::invalid("title needed for a lookup")); }
    let mut q = format!("recording:\"{}\"", escape(title));
    if let Some(a) = artist.filter(|a| !a.trim().is_empty()) { q.push_str(&format!(" AND artist:\"{}\"", escape(a))); }
    let enc: String = q.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    let v = get(&format!("{BASE}?query={enc}&limit=10&fmt=json"))?;
    Ok(parse_search(&v, artist, title, duration_s))
}

/// Stores matches as hypotheses for an asset (replacing earlier unconfirmed MusicBrainz hypotheses).
pub fn store(db: &Db, asset_id: &str, matches: &[Match]) -> Result<()> {
    let tx = db.conn.unchecked_transaction()?;
    tx.execute("DELETE FROM external_metadata WHERE asset_id=?1 AND provider='musicbrainz' AND status='hypothesis'", [asset_id])?;
    for m in matches {
        tx.execute("INSERT OR IGNORE INTO external_metadata(id, asset_id, provider, external_id, status, confidence, data_json, licence, fetched_at) VALUES (?1,?2,'musicbrainz',?3,'hypothesis',?4,?5,'CC0 (MusicBrainz core data)',?6)",
                   params![new_id(), asset_id, m.mbid, m.confidence, serde_json::to_string(m).unwrap(), now_utc()])?;
    }
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct Stored { pub id: String, pub provider: String, pub external_id: String, pub status: String, pub confidence: f64, pub data: Value, pub licence: String, pub fetched_at: String }

pub fn list(db: &Db, asset_id: &str) -> Result<Vec<Stored>> {
    let mut st = db.conn.prepare("SELECT id, provider, external_id, status, confidence, data_json, licence, fetched_at FROM external_metadata WHERE asset_id=?1 ORDER BY status='confirmed' DESC, confidence DESC")?;
    let v = st.query_map([asset_id], |r| Ok(Stored { id: r.get(0)?, provider: r.get(1)?, external_id: r.get(2)?, status: r.get(3)?, confidence: r.get(4)?,
        data: serde_json::from_str(&r.get::<_, String>(5)?).unwrap_or(Value::Null), licence: r.get(6)?, fetched_at: r.get(7)? }))?;
    Ok(v.flatten().collect())
}

/// The user's decision on a hypothesis. Confirming one rejects the asset's other MusicBrainz hypotheses.
pub fn decide(db: &Db, id: &str, confirm: bool) -> Result<()> {
    let asset: String = db.conn.query_row("SELECT asset_id FROM external_metadata WHERE id=?1", [id], |r| r.get(0)).optional()?.ok_or_else(|| HostError::not_found("match"))?;
    let tx = db.conn.unchecked_transaction()?;
    if confirm {
        tx.execute("UPDATE external_metadata SET status='rejected' WHERE asset_id=?1 AND provider='musicbrainz' AND id<>?2", params![asset, id])?;
        tx.execute("UPDATE external_metadata SET status='confirmed' WHERE id=?1", [id])?;
    } else {
        tx.execute("UPDATE external_metadata SET status='rejected' WHERE id=?1", [id])?;
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_scores_and_never_prefers_a_remix() {
        let v: Value = serde_json::from_str(r#"{"recordings":[
          {"id":"r1","score":100,"title":"Strings of Life","length":432000,"artist-credit":[{"name":"Rhythim Is Rhythim","joinphrase":""}],"isrcs":["GBAAA8700001"],"releases":[{"title":"Strings of Life","date":"1987"}]},
          {"id":"r2","score":100,"title":"Strings of Life (Remix)","length":400000,"artist-credit":[{"name":"Rhythim Is Rhythim"}],"releases":[]},
          {"id":"r3","score":95,"title":"Strings of Life","length":300000,"artist-credit":[{"name":"Someone Else"}],"disambiguation":"live","releases":[]}]}"#).unwrap();
        let m = parse_search(&v, Some("Rhythim Is Rhythim"), "Strings of Life", Some(431.0));
        assert_eq!(m[0].mbid, "r1");
        assert!(m[0].confidence > 0.9 && m[0].isrcs == vec!["GBAAA8700001".to_string()]);
        assert!(m.iter().find(|x| x.mbid == "r2").unwrap().confidence < 0.6, "remix not substituted");
        assert!(m.iter().find(|x| x.mbid == "r3").unwrap().confidence < 0.5);
        assert_eq!(escape("AC/DC: (live)"), "AC\\/DC\\: \\(live\\)");
    }
}
