//! Generated takes (ADR-098): quote → explicit authorisation → one background request → validated WAV in a private
//! inbox → optional import into the library. Generated audio never reaches a deck, the master or a project by itself.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::google::{self, Failure, Transport};
use crate::talk::{self, MusicBrief};
use crate::util::{new_id, now_utc, sha256_bytes};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// A quote is valid for ten minutes.
pub const QUOTE_SECONDS: u64 = 600;
/// Default spending limit per app session (the user can change it in Settings).
pub const DEFAULT_SESSION_BUDGET_USD: f64 = 0.50;

fn unix_now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

#[derive(Debug, Clone, Serialize)]
pub struct Quote {
    pub quote_id: String,
    pub brief: MusicBrief,
    pub model: &'static str,
    /// Exactly the text that will be sent.
    pub prompt: String,
    pub price_usd: f64,
    pub seconds: f64,
    pub digest: String,
    /// What leaves this computer.
    pub sends: String,
    pub expires_unix: u64,
    /// Google keeps the result (store=true) so it can be edited later.
    pub editable: bool,
    /// Edits only: the take being edited (its stored interaction id is sent, never its audio).
    pub parent_id: Option<String>,
    pub instruction: Option<String>,
}

fn digest(model: &str, prompt: &str, editable: bool, parent: Option<&str>) -> String {
    sha256_bytes(format!("{model}\n{prompt}\n{editable}\n{}", parent.unwrap_or("")).as_bytes())
}

const SENDS_NEW: &str = "Only the text above, with your Google API key, to Google's Gemini API. No audio, track names or library data.";

pub fn quote(brief: &MusicBrief, editable: bool) -> Result<Quote> {
    talk::check_brief(brief)?;
    let prompt = talk::music_prompt(brief);
    Ok(Quote {
        quote_id: new_id(), brief: brief.clone(), model: google::MUSIC_MODEL, digest: digest(google::MUSIC_MODEL, &prompt, editable, None), prompt,
        price_usd: google::MUSIC_PRICE_USD, seconds: talk::requested_seconds(brief),
        sends: if editable { format!("{SENDS_NEW} Google keeps the take for up to {} days so you can edit it.", google::STORED_DAYS) } else { SENDS_NEW.into() },
        expires_unix: unix_now() + QUOTE_SECONDS, editable, parent_id: None, instruction: None,
    })
}

/// Longest edit instruction accepted.
pub const MAX_INSTRUCTION: usize = 300;

/// A paid edit of an editable take: the instruction plus the take's stored interaction id. The result is a new
/// version (new job); the original stays as it is, locally and at Google.
pub fn quote_edit(db: &Db, parent_id: &str, instruction: &str) -> Result<Quote> {
    let p = get(db, parent_id)?;
    if p.status != "succeeded" || !p.editable || p.provider_id.is_none() { return Err(HostError::invalid("Only takes made as editable can be edited.")); }
    if let Some(u) = &p.editable_until { if u.as_str() < now_utc().as_str() { return Err(HostError::conflict("Google no longer keeps this take (55 days passed); it can't be edited. Your local copy is unaffected.")); } }
    let instruction = talk::clean_style(instruction);
    if instruction.is_empty() || instruction.chars().count() > MAX_INSTRUCTION { return Err(HostError::invalid("Describe the edit in one sentence (at most 300 characters).")); }
    let prompt = format!("{instruction} Keep everything else identical, the same tempo ({:.0} BPM) and the same length unless the instruction says otherwise.", p.brief.bpm);
    Ok(Quote {
        quote_id: new_id(), brief: p.brief.clone(), model: google::MUSIC_MODEL, digest: digest(google::MUSIC_MODEL, &prompt, true, Some(parent_id)), prompt,
        price_usd: google::MUSIC_PRICE_USD, seconds: p.wav.as_ref().map(|w| w.seconds).unwrap_or(0.0),
        sends: format!("Only the text above and the stored take's id, with your API key. Google keeps the edited version for up to {} days too; the original is not changed.", google::STORED_DAYS),
        expires_unix: unix_now() + QUOTE_SECONDS, editable: true, parent_id: Some(parent_id.into()), instruction: Some(instruction),
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct WavInfo { pub rate: u32, pub channels: u16, pub bits: u16, pub frames: u64, pub seconds: f64, pub peak_dbfs: f64, pub clipped_samples: u64 }

#[derive(Debug, Clone, Serialize)]
pub struct Job {
    pub id: String, pub request_id: String, pub model: String, pub brief: MusicBrief, pub prompt: String, pub price_usd: f64,
    pub status: String, pub billed: String, pub error: Option<String>, pub provider_id: Option<String>, pub plan_text: Option<String>,
    pub wav: Option<WavInfo>, pub asset_id: Option<String>, pub project_id: Option<String>, pub created_at: String, pub finished_at: Option<String>,
    /// Usable bars at the requested tempo (whole 4/4 bars in the returned audio).
    pub bars_at_brief_tempo: Option<u32>,
    pub editable: bool, pub parent_id: Option<String>, pub instruction: Option<String>,
    /// Editable takes: when Google's stored copy lapses (55 days after creation).
    pub editable_until: Option<String>,
}

const COLS: &str = "id, request_id, model, brief_json, prompt, price_usd, status, billed, error, provider_id, plan_text, wav_info_json, asset_id, project_id, created_at, finished_at, editable, parent_id, instruction";

fn add_days(ts: &str, days: i64) -> Option<String> {
    // timestamps are "YYYY-MM-DDTHH:MM:SSZ" (util::now_utc); civil-date arithmetic without a date dependency
    let (y, m, d) = (ts.get(0..4)?.parse::<i64>().ok()?, ts.get(5..7)?.parse::<i64>().ok()?, ts.get(8..10)?.parse::<i64>().ok()?);
    let days_from_civil = |y: i64, m: i64, d: i64| { let y = if m <= 2 { y - 1 } else { y }; let era = y.div_euclid(400); let yoe = y - era * 400;
        let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1; let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy; era * 146097 + doe - 719468 };
    let z = days_from_civil(y, m, d) + days + 719468;
    let era = z.div_euclid(146097); let doe = z - era * 146097; let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); let mp = (5 * doy + 2) / 153; let dd = doy - (153 * mp + 2) / 5 + 1; let mm = if mp < 10 { mp + 3 } else { mp - 9 };
    let yy = yoe + era * 400 + if mm <= 2 { 1 } else { 0 };
    Some(format!("{yy:04}-{mm:02}-{dd:02}{}", ts.get(10..).unwrap_or("")))
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Job> {
    let brief: MusicBrief = serde_json::from_str(&r.get::<_, String>(3)?).map_err(|e| rusqlite::Error::FromSqlConversionFailure(3, rusqlite::types::Type::Text, Box::new(e)))?;
    let wav: Option<WavInfo> = r.get::<_, Option<String>>(11)?.and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()).and_then(|v| Some(WavInfo {
        rate: v["rate"].as_u64()? as u32, channels: v["channels"].as_u64()? as u16, bits: v["bits"].as_u64()? as u16, frames: v["frames"].as_u64()?,
        seconds: v["seconds"].as_f64()?, peak_dbfs: v["peak_dbfs"].as_f64()?, clipped_samples: v["clipped_samples"].as_u64()? }));
    let bars = wav.as_ref().map(|w| (w.seconds / talk::bar_seconds(brief.bpm)).floor() as u32);
    Ok(Job { id: r.get(0)?, request_id: r.get(1)?, model: r.get(2)?, brief, prompt: r.get(4)?, price_usd: r.get(5)?, status: r.get(6)?, billed: r.get(7)?,
             error: r.get(8)?, provider_id: r.get(9)?, plan_text: r.get(10)?, wav, asset_id: r.get(12)?, project_id: r.get(13)?, created_at: r.get(14)?,
             finished_at: r.get(15)?, bars_at_brief_tempo: bars, editable: r.get::<_, i64>(16)? == 1, parent_id: r.get(17)?, instruction: r.get(18)?,
             editable_until: if r.get::<_, i64>(16)? == 1 { add_days(&r.get::<_, String>(14)?, google::STORED_DAYS) } else { None } })
}

pub fn get(db: &Db, id: &str) -> Result<Job> {
    db.conn.query_row(&format!("SELECT {COLS} FROM music_jobs WHERE id=?1"), [id], row).optional()?.ok_or_else(|| HostError::not_found("take"))
}

pub fn list(db: &Db, limit: usize) -> Result<Vec<Job>> {
    let mut st = db.conn.prepare(&format!("SELECT {COLS} FROM music_jobs WHERE status <> 'discarded' ORDER BY created_at DESC LIMIT ?1"))?;
    let v = st.query_map([limit.min(500) as i64], row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

/// Money committed since `since`: requests waiting, running, done, or with an unknown outcome.
pub fn session_spent(db: &Db, since: &str) -> Result<f64> {
    Ok(db.conn.query_row("SELECT COALESCE(SUM(price_usd),0) FROM music_jobs WHERE created_at >= ?1 AND billed <> 'no' OR (created_at >= ?1 AND status IN ('queued','running'))",
                         [since], |r| r.get(0))?)
}

fn check_request_id(id: &str) -> Result<()> {
    if id.len() < 8 || id.len() > 64 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return Err(HostError::invalid("request id")); }
    Ok(())
}

/// Turns a still-valid quote into one queued job. The same `request_id` returns the same job (double clicks,
/// retried IPC); reusing it for a different brief is a conflict. Refuses past the session budget.
pub fn authorise(db: &Db, q: &Quote, request_id: &str, project_id: Option<&str>, session_start: &str, budget_usd: f64) -> Result<Job> {
    check_request_id(request_id)?;
    let existing: Option<(String, String)> = db.conn.query_row("SELECT id, prompt FROM music_jobs WHERE request_id=?1", [request_id], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
    if let Some((id, prompt)) = existing {
        if prompt != q.prompt { return Err(HostError::conflict("This approval was already used for a different request.")); }
        return get(db, &id);
    }
    if unix_now() > q.expires_unix { return Err(HostError::conflict("The price quote expired. Ask again to get a fresh one.")); }
    let prompt_ok = match (&q.parent_id, &q.instruction) {
        (None, None) => talk::music_prompt(&q.brief) == q.prompt,
        (Some(_), Some(i)) => q.prompt.starts_with(i.as_str()),
        _ => false,
    };
    if digest(q.model, &q.prompt, q.editable, q.parent_id.as_deref()) != q.digest || !prompt_ok {
        return Err(HostError::invalid("quote does not match its brief"));
    }
    // Check and reserve in one write-locked transaction: two windows (or processes) sharing this library cannot both
    // fit under a limit that holds one. The queued row is the reservation (ADR-109).
    db.conn.execute_batch("BEGIN IMMEDIATE")?;
    let r = (|| -> Result<String> {
        if let Some(id) = db.conn.query_row("SELECT id FROM music_jobs WHERE request_id=?1", [request_id], |r| r.get::<_, String>(0)).optional()? { return Ok(id); }
        let spent = session_spent(db, session_start)?;
        if spent + q.price_usd > budget_usd + 1e-9 {
            return Err(HostError::new("budget", format!("This session's music budget (US${budget_usd:.2}) would be exceeded: US${spent:.2} already committed. Raise it in Settings to continue.")));
        }
        let cap = daily_cap(db);
        let today = day_committed(db, &now_utc())?;
        if today + q.price_usd > cap + 1e-9 {
            return Err(HostError::new("budget", format!("Today's music limit (US${cap:.2}) would be exceeded: US${today:.2} already committed today (UTC). Raise it in Settings to continue.")));
        }
        let id = new_id();
        db.conn.execute("INSERT INTO music_jobs(id, request_id, model, brief_json, prompt, digest, price_usd, status, billed, project_id, created_at, editable, parent_id, instruction) VALUES (?1,?2,?3,?4,?5,?6,?7,'queued','no',?8,?9,?10,?11,?12)",
                        params![id, request_id, q.model, serde_json::to_string(&q.brief)?, q.prompt, q.digest, q.price_usd, project_id, now_utc(), q.editable as i64, q.parent_id, q.instruction])?;
        Ok(id)
    })();
    match r {
        Ok(id) => { db.conn.execute_batch("COMMIT")?; get(db, &id) }
        Err(e) => { let _ = db.conn.execute_batch("ROLLBACK"); Err(e) }
    }
}

/// Settings key and default of the per-day limit (UTC day), enforced in addition to the per-session budget.
pub const DAILY_CAP_KEY: &str = "music_daily_cap_usd";
pub const DEFAULT_DAILY_CAP_USD: f64 = 2.00;
pub fn daily_cap(db: &Db) -> f64 { db.setting(DAILY_CAP_KEY).and_then(|v| v.as_f64()).unwrap_or(DEFAULT_DAILY_CAP_USD) }

/// Money committed on the UTC day of `now`: requests waiting, running, done, or with an unknown outcome.
pub fn day_committed(db: &Db, now: &str) -> Result<f64> {
    let day = format!("{}T00:00:00Z", &now[..10.min(now.len())]);
    session_spent(db, &day)
}

fn finish(db: &Mutex<Db>, id: &str, status: &str, billed: &str, error: Option<&str>) -> Result<()> {
    db.lock().unwrap().conn.execute("UPDATE music_jobs SET status=?2, billed=?3, error=?4, finished_at=?5 WHERE id=?1", params![id, status, billed, error, now_utc()])?;
    Ok(())
}

pub fn take_path(dir: &Path, id: &str) -> PathBuf { dir.join(format!("{id}.wav")) }

/// Sends one queued job exactly once and stores the validated result. Never retries. The database lock is not held
/// during the request.
pub fn run(db: &Mutex<Db>, t: &dyn Transport, key: &str, id: &str, dir: &Path) -> Result<Job> {
    let job = {
        let d = db.lock().unwrap();
        let n = d.conn.execute("UPDATE music_jobs SET status='running', billed='unknown' WHERE id=?1 AND status='queued'", [id])?;
        if n == 0 { return Err(HostError::conflict("This take was already sent or cancelled.")); }
        get(&d, id)?
    };
    let previous = match &job.parent_id { Some(p) => Some(get(&db.lock().unwrap(), p)?.provider_id.ok_or_else(|| HostError::invalid("parent take has no stored id"))?), None => None };
    let resp = t.post("interactions", key, &google::music_request(&job.prompt, job.editable, previous.as_deref()), google::MUSIC_TIMEOUT);
    let v = match resp {
        Ok(v) => v,
        Err(f) => {
            let mut e = google::failure_message(&f);
            if job.parent_id.is_some() && matches!(&f, Failure::Http { status: 404, .. } | Failure::Http { status: 400, .. }) && e.code != "blocked" {
                e.message = format!("{} The stored take may have expired or been deleted at Google; the local copy is unaffected.", e.message);
            }
            let (status, billed) = match &f {
                Failure::NotSent(_) => ("failed", "no"),
                Failure::Http { .. } if e.code == "blocked" => ("blocked", "no"),
                Failure::Http { .. } => ("failed", "no"),
                Failure::Unknown(_) => ("unknown_submission", "unknown"),
            };
            finish(db, id, status, billed, Some(&e.message))?;
            return get(&db.lock().unwrap(), id);
        }
    };
    let stored = google::parse_music(&v).and_then(|r| {
        let info = validate_wav(&r.wav)?;
        std::fs::create_dir_all(dir)?;
        let path = take_path(dir, id);
        let tmp = dir.join(format!("{id}.part"));
        std::fs::write(&tmp, &r.wav)?;
        std::fs::rename(&tmp, &path)?;
        Ok((r, info))
    });
    let d = db.lock().unwrap();
    match stored {
        Ok((r, info)) => {
            d.conn.execute("UPDATE music_jobs SET status='succeeded', billed='yes', provider_id=?2, plan_text=?3, wav_sha256=?4, wav_info_json=?5, finished_at=?6 WHERE id=?1",
                           params![id, r.provider_id, r.plan, sha256_bytes(&r.wav), serde_json::to_string(&info)?, now_utc()])?;
        }
        Err(e) => {
            // Google answered; a blocked result is not billed, anything else that returned may have been
            let (status, billed) = if e.code == "blocked" { ("blocked", "no") } else { ("failed", "unknown") };
            d.conn.execute("UPDATE music_jobs SET status=?2, billed=?3, error=?4, provider_id=?5, finished_at=?6 WHERE id=?1",
                           params![id, status, billed, e.message, v["id"].as_str(), now_utc()])?;
        }
    }
    get(&d, id)
}

/// After a crash or quit: a job that was sending may have run; a queued one was never sent.
pub fn recover(db: &Db) -> Result<usize> {
    let a = db.conn.execute("UPDATE music_jobs SET status='unknown_submission', billed='unknown', error='SUBMOTIF closed while this request was being sent; it may have run and been billed. Check your Google usage.', finished_at=?1 WHERE status='running'", [now_utc()])?;
    let b = db.conn.execute("UPDATE music_jobs SET status='failed', billed='no', error='SUBMOTIF closed before this request was sent.', finished_at=?1 WHERE status='queued'", [now_utc()])?;
    Ok(a + b)
}

/// Removes a take from the inbox and deletes its private file. An imported copy in the library is not touched.
pub fn discard(db: &Db, dir: &Path, id: &str) -> Result<()> {
    let j = get(db, id)?;
    if matches!(j.status.as_str(), "queued" | "running") { return Err(HostError::conflict("This take is still being made.")); }
    let _ = std::fs::remove_file(take_path(dir, id));
    db.conn.execute("UPDATE music_jobs SET status='discarded' WHERE id=?1", [id])?;
    Ok(())
}

/// Path of a finished take whose bytes still match what was validated.
pub fn verified_take(db: &Db, dir: &Path, id: &str) -> Result<PathBuf> {
    let j = get(db, id)?;
    if j.status != "succeeded" { return Err(HostError::invalid("This take has no audio.")); }
    let want: Option<String> = db.conn.query_row("SELECT wav_sha256 FROM music_jobs WHERE id=?1", [id], |r| r.get(0))?;
    let path = take_path(dir, id);
    let bytes = std::fs::read(&path).map_err(|_| HostError::not_found("take audio"))?;
    if Some(sha256_bytes(&bytes)) != want { return Err(HostError::new("integrity", "The take's file changed on disk; it was not used.")); }
    Ok(path)
}

fn library_file_name(j: &Job) -> String {
    let style: String = j.brief.style.chars().filter(|c| c.is_alphanumeric() || *c == ' ').collect::<String>().split_whitespace().take(6).collect::<Vec<_>>().join(" ");
    format!("SUBMOTIF Lyria - {:.0} BPM {} {}.wav", j.brief.bpm, style, &j.id[..8])
}

/// "Save to crate": copies the validated take into `library_dir` and imports exactly that file (a duplicate
/// resolves to the existing asset). Returns the asset id. Nothing is placed on a deck or in a project.
pub fn import_take(db: &Db, takes_dir: &Path, library_dir: &Path, id: &str) -> Result<(String, bool)> {
    let j = get(db, id)?;
    if let Some(a) = &j.asset_id { return Ok((a.clone(), false)); }
    let src = verified_take(db, takes_dir, id)?;
    std::fs::create_dir_all(library_dir)?;
    let dest = library_dir.join(library_file_name(&j));
    if !dest.exists() { std::fs::copy(&src, &dest)?; }
    let rep = crate::library::import_path(db, &dest)?;
    let (asset, added) = match (rep.added.first(), rep.duplicates.first()) {
        (Some(a), _) => (a.clone(), true),
        (None, Some(a)) => (a.clone(), false),
        _ => return Err(HostError::new("import", rep.errors.first().cloned().unwrap_or_else(|| "the take could not be imported".into()))),
    };
    db.conn.execute("UPDATE assets SET rights_purpose='generated_lyria4' WHERE id=?1 AND rights_purpose='personal_preparation'", [&asset])?;
    db.conn.execute("UPDATE music_jobs SET asset_id=?2 WHERE id=?1", params![id, asset])?;
    Ok((asset, added))
}

// ------------------------------------------------------------------ WAV validation

fn u16le(b: &[u8], i: usize) -> Option<u16> { b.get(i..i + 2).map(|x| u16::from_le_bytes([x[0], x[1]])) }
fn u32le(b: &[u8], i: usize) -> Option<u32> { b.get(i..i + 4).map(|x| u32::from_le_bytes([x[0], x[1], x[2], x[3]])) }

/// Checks a returned WAV before anything can play it: PCM 16/24-bit stereo at 44.1/48 kHz, 20 s to 6 min,
/// audible, bounded size. Measures peak and full-scale samples.
pub fn validate_wav(b: &[u8]) -> Result<WavInfo> {
    let bad = |m: &str| HostError::new("bad_audio", format!("The returned audio was rejected: {m}. Nothing was imported."));
    if b.len() < 44 || &b[..4] != b"RIFF" || &b[8..12] != b"WAVE" { return Err(bad("not a WAV file")); }
    let (mut i, mut fmt, mut data) = (12usize, None, None);
    while i + 8 <= b.len() {
        let id = &b[i..i + 4];
        let len = u32le(b, i + 4).unwrap() as usize;
        let body = i + 8;
        let end = body.checked_add(len).ok_or_else(|| bad("corrupt chunk"))?;
        if id == b"fmt " && len >= 16 && end <= b.len() { fmt = Some(body); }
        if id == b"data" { data = Some((body, len.min(b.len() - body))); break; }
        i = end + (len & 1);
    }
    let f = fmt.ok_or_else(|| bad("missing format"))?;
    let (tag, channels, rate, bits) = (u16le(b, f).unwrap(), u16le(b, f + 2).unwrap(), u32le(b, f + 4).unwrap(), u16le(b, f + 14).unwrap());
    let pcm = tag == 1 || (tag == 0xFFFE && u16le(b, f + 24) == Some(1));
    if !pcm { return Err(bad("not linear PCM")); }
    if channels != 2 { return Err(bad("not stereo")); }
    if rate != 48_000 && rate != 44_100 { return Err(bad("unexpected sample rate")); }
    if bits != 16 && bits != 24 { return Err(bad("unexpected bit depth")); }
    let (d0, dlen) = data.ok_or_else(|| bad("no audio data"))?;
    let bps = bits as usize / 8;
    let frames = (dlen / (bps * 2)) as u64;
    let seconds = frames as f64 / rate as f64;
    if !(20.0..=360.0).contains(&seconds) { return Err(bad(&format!("unexpected length {seconds:.1} s"))); }
    let (mut peak, mut clipped) = (0f64, 0u64);
    let full = if bits == 16 { 32767.0 } else { 8_388_607.0 };
    for s in b[d0..d0 + frames as usize * bps * 2].chunks_exact(bps) {
        let v = if bits == 16 { i16::from_le_bytes([s[0], s[1]]) as f64 } else { (((s[2] as i32) << 24 | (s[1] as i32) << 16 | (s[0] as i32) << 8) >> 8) as f64 };
        let a = v.abs() / full;
        if a > peak { peak = a; }
        if a >= 0.9999 { clipped += 1; }
    }
    let peak_dbfs = if peak > 0.0 { 20.0 * peak.log10() } else { -200.0 };
    if peak_dbfs < -60.0 { return Err(bad("the audio is silent")); }
    Ok(WavInfo { rate, channels, bits, frames, seconds, peak_dbfs, clipped_samples: clipped })
}

#[cfg(test)]
pub(crate) mod tests_support {
    use super::*;
    use serde_json::json;
    pub fn stereo_wav(seconds: f64, rate: u32, amp: f64) -> Vec<u8> { super::tests::stereo_wav(seconds, rate, amp) }
    pub fn answer(wav: &[u8]) -> serde_json::Value {
        json!({ "id": "int_7", "status": "completed", "steps": [{ "type": "model_output", "content": [{ "type": "audio", "mime_type": "audio/wav", "data": crate::util::b64_encode(wav) }] }] })
    }
    pub fn setup() -> (PathBuf, Mutex<Db>) {
        let dir = std::env::temp_dir().join(format!("sm-music-{}", new_id()));
        let db = Db::open(&dir).unwrap();
        (dir, Mutex::new(db))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::google::tests::Fake;
    use crate::talk::{Kind, Part};
    use serde_json::json;

    pub fn stereo_wav(seconds: f64, rate: u32, amp: f64) -> Vec<u8> {
        let n = (seconds * rate as f64) as usize;
        let mut pcm = Vec::with_capacity(n * 4);
        for i in 0..n {
            let v = (amp * 32767.0 * (2.0 * std::f64::consts::PI * 220.0 * i as f64 / rate as f64).sin()) as i16;
            pcm.extend_from_slice(&v.to_le_bytes());
            pcm.extend_from_slice(&v.to_le_bytes());
        }
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF"); b.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes()); b.extend_from_slice(b"WAVEfmt ");
        b.extend_from_slice(&16u32.to_le_bytes()); b.extend_from_slice(&1u16.to_le_bytes()); b.extend_from_slice(&2u16.to_le_bytes());
        b.extend_from_slice(&rate.to_le_bytes()); b.extend_from_slice(&(rate * 4).to_le_bytes()); b.extend_from_slice(&4u16.to_le_bytes()); b.extend_from_slice(&16u16.to_le_bytes());
        b.extend_from_slice(b"data"); b.extend_from_slice(&(pcm.len() as u32).to_le_bytes()); b.extend_from_slice(&pcm);
        b
    }
    fn answer(wav: &[u8]) -> serde_json::Value {
        json!({ "id": "int_7", "status": "completed", "steps": [{ "type": "model_output", "content": [{ "type": "audio", "mime_type": "audio/wav", "data": crate::util::b64_encode(wav) }] }] })
    }
    fn brief() -> MusicBrief { MusicBrief { kind: Kind::Instrumental, bpm: 140.0, bars: 32, style: "dry metallic percussion".into(), exclude: vec![Part::Kick, Part::Bass] } }
    fn setup() -> (PathBuf, Mutex<Db>) {
        let dir = std::env::temp_dir().join(format!("sm-music-{}", new_id()));
        let db = Db::open(&dir).unwrap();
        (dir, Mutex::new(db))
    }

    #[test]
    fn wav_validation() {
        let ok = validate_wav(&stereo_wav(69.0, 48_000, 0.5)).unwrap();
        assert_eq!((ok.rate, ok.channels, ok.frames), (48_000, 2, 69 * 48_000));
        assert!((ok.peak_dbfs + 6.02).abs() < 0.1);
        assert!(validate_wav(&stereo_wav(5.0, 48_000, 0.5)).is_err(), "too short");
        assert!(validate_wav(&stereo_wav(30.0, 48_000, 0.0)).is_err(), "silent");
        assert!(validate_wav(&stereo_wav(30.0, 22_050, 0.5)).is_err(), "rate");
        assert!(validate_wav(b"RIFF\0\0\0\0WAVEjunk").is_err());
    }

    #[test]
    fn one_approval_one_job_within_budget() {
        let (dir, db) = setup();
        let d = db.lock().unwrap();
        let start = now_utc();
        let q = quote(&brief(), false).unwrap();
        assert_eq!(q.price_usd, 0.10);
        assert!(q.prompt.contains("140 BPM") && q.seconds == 69.0);
        let a = authorise(&d, &q, "req-00000001", None, &start, 0.50).unwrap();
        let again = authorise(&d, &q, "req-00000001", None, &start, 0.50).unwrap();
        assert_eq!(a.id, again.id, "double click = same job");
        let other = quote(&MusicBrief { bars: 16, ..brief() }, false).unwrap();
        assert_eq!(authorise(&d, &other, "req-00000001", None, &start, 0.50).unwrap_err().code, "conflict");
        let mut stale = quote(&brief(), false).unwrap();
        stale.expires_unix = 0;
        assert_eq!(authorise(&d, &stale, "req-00000002", None, &start, 0.50).unwrap_err().code, "conflict");
        let mut forged = quote(&brief(), false).unwrap();
        forged.prompt.push_str(" and also something else");
        assert!(authorise(&d, &forged, "req-00000003", None, &start, 0.50).is_err());
        for i in 4..8 { authorise(&d, &quote(&brief(), false).unwrap(), &format!("req-0000000{i}"), None, &start, 0.50).unwrap(); }
        assert_eq!(authorise(&d, &quote(&brief(), false).unwrap(), "req-00000009", None, &start, 0.50).unwrap_err().code, "budget", "5 × $0.10 reached");
        drop(d);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn daily_cap_and_two_windows_cannot_both_fit() {
        let (dir, db) = setup();
        let start = now_utc();
        db.lock().unwrap().set_setting(DAILY_CAP_KEY, &json!(0.10)).unwrap();
        // two independent connections to the same library (like two app windows), one approval each, at once
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let handles: Vec<_> = (0..2).map(|i| {
            let (dir, start, barrier) = (dir.clone(), start.clone(), barrier.clone());
            std::thread::spawn(move || {
                let d = Db::open(&dir).unwrap();
                let q = quote(&brief(), false).unwrap();
                barrier.wait();
                authorise(&d, &q, &format!("req-race-{i:04}"), None, &start, 10.0).map(|j| j.id)
            })
        }).collect();
        let res: Vec<_> = handles.into_iter().map(|h| h.join().unwrap()).collect();
        assert_eq!(res.iter().filter(|r| r.is_ok()).count(), 1, "{res:?}");
        assert!(res.iter().any(|r| matches!(r, Err(e) if e.code == "budget" && e.message.contains("Today's"))));
        assert_eq!(day_committed(&db.lock().unwrap(), &now_utc()).unwrap(), 0.10);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn run_stores_validated_audio_and_never_resends() {
        let (dir, db) = setup();
        let takes = dir.join("generated");
        let start = now_utc();
        let job = authorise(&db.lock().unwrap(), &quote(&brief(), false).unwrap(), "req-run-0001", None, &start, 1.0).unwrap();
        let f = Fake::new(vec![Ok(answer(&stereo_wav(69.0, 48_000, 0.5)))]);
        let done = run(&db, &f, "k", &job.id, &takes).unwrap();
        assert_eq!((done.status.as_str(), done.billed.as_str(), done.provider_id.as_deref()), ("succeeded", "yes", Some("int_7")));
        assert_eq!(done.bars_at_brief_tempo, Some(40), "69 s at 140 BPM");
        assert_eq!(f.sent.lock().unwrap()[0].1["model"], "lyria-4");
        assert_eq!(run(&db, &f, "k", &job.id, &takes).unwrap_err().code, "conflict", "a job is sent at most once");
        assert_eq!(f.sent.lock().unwrap().len(), 1);
        // import exactly that file; a second import resolves to the same asset
        let lib = dir.join("library");
        let (asset, added) = import_take(&db.lock().unwrap(), &takes, &lib, &job.id).unwrap();
        assert!(added);
        assert_eq!(import_take(&db.lock().unwrap(), &takes, &lib, &job.id).unwrap().0, asset);
        let rights: String = db.lock().unwrap().conn.query_row("SELECT rights_purpose FROM assets WHERE id=?1", [&asset], |r| r.get(0)).unwrap();
        assert_eq!(rights, "generated_lyria4");
        // a changed file is refused
        std::fs::write(take_path(&takes, &job.id), stereo_wav(69.0, 48_000, 0.25)).unwrap();
        assert_eq!(verified_take(&db.lock().unwrap(), &takes, &job.id).unwrap_err().code, "integrity");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn editable_takes_and_versioned_edits() {
        let (dir, db) = setup();
        let takes = dir.join("generated");
        let start = now_utc();
        assert_eq!(add_days("2026-12-19T10:00:00Z", 55).as_deref(), Some("2027-02-12T10:00:00Z"));
        assert_eq!(add_days("2024-02-28T00:00:00Z", 1).as_deref(), Some("2024-02-29T00:00:00Z"));
        // a private take cannot be edited
        let private = authorise(&db.lock().unwrap(), &quote(&brief(), false).unwrap(), "req-priv-0001", None, &start, 1.0).unwrap();
        run(&db, &Fake::new(vec![Ok(answer(&stereo_wav(69.0, 48_000, 0.5)))]), "k", &private.id, &takes).unwrap();
        assert!(quote_edit(&db.lock().unwrap(), &private.id, "remove the ride").is_err());
        // an editable take is stored at Google and can be edited into a new version
        let q = quote(&brief(), true).unwrap();
        assert!(q.sends.contains("55 days"));
        let job = authorise(&db.lock().unwrap(), &q, "req-edit-0001", None, &start, 1.0).unwrap();
        let f = Fake::new(vec![Ok(answer(&stereo_wav(69.0, 48_000, 0.5)))]);
        let parent = run(&db, &f, "k", &job.id, &takes).unwrap();
        assert_eq!(f.sent.lock().unwrap()[0].1["store"], true);
        assert!(parent.editable && parent.editable_until.is_some());
        let eq = quote_edit(&db.lock().unwrap(), &parent.id, "Between 0:14 and 0:27, replace the ride with a closed hi-hat.").unwrap();
        assert!(eq.prompt.starts_with("Between 0:14") && eq.prompt.contains("140 BPM"));
        let mut forged = eq.clone();
        forged.parent_id = Some(private.id.clone());
        assert!(authorise(&db.lock().unwrap(), &forged, "req-edit-0002", None, &start, 1.0).is_err(), "digest binds the parent");
        let ej = authorise(&db.lock().unwrap(), &eq, "req-edit-0003", None, &start, 1.0).unwrap();
        let f2 = Fake::new(vec![Ok(answer(&stereo_wav(69.0, 48_000, 0.4)))]);
        let v2 = run(&db, &f2, "k", &ej.id, &takes).unwrap();
        let sent = f2.sent.lock().unwrap()[0].1.clone();
        assert_eq!((sent["previous_interaction_id"].as_str(), sent["store"].as_bool()), (Some("int_7"), Some(true)), "refers to the stored parent, sends no audio");
        assert!(sent.to_string().len() < 2000);
        assert_eq!((v2.status.as_str(), v2.parent_id.as_deref()), ("succeeded", Some(parent.id.as_str())));
        assert!(take_path(&takes, &parent.id).exists(), "the original version stays");
        // an expired stored parent fails honestly, not billed
        let q3 = quote_edit(&db.lock().unwrap(), &parent.id, "add a shaker").unwrap();
        let ej3 = authorise(&db.lock().unwrap(), &q3, "req-edit-0004", None, &start, 1.0).unwrap();
        let gone = run(&db, &Fake::new(vec![Err(Failure::Http { status: 404, code: Some("NOT_FOUND".into()), message: "interaction not found".into() })]), "k", &ej3.id, &takes).unwrap();
        assert_eq!((gone.status.as_str(), gone.billed.as_str()), ("failed", "no"));
        assert!(gone.error.unwrap().contains("expired"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn failures_are_recorded_honestly() {
        let (dir, db) = setup();
        let takes = dir.join("generated");
        let start = now_utc();
        let mk = |r: &str| authorise(&db.lock().unwrap(), &quote(&brief(), false).unwrap(), r, None, &start, 10.0).unwrap().id;
        let cases = [
            (Err(Failure::NotSent("dns".into())), "failed", "no"),
            (Err(Failure::Http { status: 400, code: Some("prohibited_content".into()), message: String::new() }), "blocked", "no"),
            (Err(Failure::Unknown("timed out".into())), "unknown_submission", "unknown"),
            (Ok(answer(&stereo_wav(30.0, 48_000, 0.0))), "failed", "unknown"),
        ];
        for (i, (ans, status, billed)) in cases.into_iter().enumerate() {
            let id = mk(&format!("req-fail-{i:04}"));
            let j = run(&db, &Fake::new(vec![ans]), "k", &id, &takes).unwrap();
            assert_eq!((j.status.as_str(), j.billed.as_str()), (status, billed), "case {i}");
            assert!(!take_path(&takes, &id).exists(), "nothing playable is kept");
        }
        // a crash mid-request is never assumed free
        let id = mk("req-crash-0001");
        db.lock().unwrap().conn.execute("UPDATE music_jobs SET status='running' WHERE id=?1", [&id]).unwrap();
        let queued = mk("req-crash-0002");
        assert_eq!(recover(&db.lock().unwrap()).unwrap(), 2);
        assert_eq!(get(&db.lock().unwrap(), &id).unwrap().status, "unknown_submission");
        assert_eq!(get(&db.lock().unwrap(), &queued).unwrap().billed, "no");
        let _ = std::fs::remove_dir_all(dir);
    }
}

// ------------------------------------------------------------------ usable span inside a take

/// The longest stretch of a take that can be mixed as-is: whole bars on a steady analysed grid, all audible.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Span {
    /// Index of the first bar in the analysis (0-based) and how many bars (32, 16 or 8).
    pub start_bar: i64, pub bars: u32,
    pub start_frame: f64, pub end_frame: f64, pub start_s: f64, pub end_s: f64,
    /// Measured tempo over the span and the largest single-bar deviation from it (percent).
    pub bpm: f64, pub max_bar_deviation_pct: f64,
    /// Bars in the longest steady, audible run (the span is taken from it).
    pub run_bars: u32,
    pub starts_on_section: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "result", rename_all = "snake_case")]
pub enum SpanResult { Found { span: Span }, Abstain { reason: String } }

/// Bar lengths may wander this much from the run's median before a bar counts as off-grid.
pub const SPAN_TEMPO_TOL: f64 = 0.02;
/// A bar is "audible" when its RMS is within this many dB of the take's median bar level.
pub const SPAN_LEVEL_RANGE_DB: f64 = 20.0;

/// Pure finder over analysed bars. `bar_starts` are downbeat frames; `segment_starts` are section starts (bars).
pub fn find_span(bar_starts: &[f64], rms_db: &[f64], total_frames: f64, rate: f64, grid_confidence: f64, grid_verified: bool, segment_starts: &[i64]) -> SpanResult {
    let abstain = |r: &str| SpanResult::Abstain { reason: r.into() };
    if !grid_verified && grid_confidence < 0.5 {
        return abstain("The beat grid is uncertain (common for sparse percussion without a kick). Check or tap the grid in Library, then look again.");
    }
    let n = bar_starts.len();
    if n < 8 || rms_db.len() < n || rate <= 0.0 { return abstain("Fewer than 8 analysed bars."); }
    let len = |i: usize| if i + 1 < n { bar_starts[i + 1] - bar_starts[i] } else { total_frames - bar_starts[i] };
    let mut lens: Vec<f64> = (0..n).map(len).collect();
    let mut sorted = lens.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let median = sorted[n / 2];
    let mut lv: Vec<f64> = rms_db[..n].iter().copied().filter(|x| x.is_finite()).collect();
    lv.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let level_floor = lv.get(lv.len() / 2).copied().unwrap_or(-200.0) - SPAN_LEVEL_RANGE_DB;
    // the last bar is only usable when the file holds all of it
    if let Some(l) = lens.last_mut() { if *l < median * (1.0 - SPAN_TEMPO_TOL) { *l = f64::NAN; } }
    let good: Vec<bool> = (0..n).map(|i| lens[i].is_finite() && (lens[i] / median - 1.0).abs() <= SPAN_TEMPO_TOL && rms_db[i].is_finite() && rms_db[i] >= level_floor.max(-60.0)).collect();
    let (mut best, mut i) = ((0usize, 0usize), 0usize);
    while i < n {
        if !good[i] { i += 1; continue; }
        let s = i;
        while i < n && good[i] { i += 1; }
        if i - s > best.1 - best.0 { best = (s, i); }
    }
    let run = (best.1 - best.0) as u32;
    let Some(&bars) = [32u32, 16, 8].iter().find(|b| **b <= run) else {
        return abstain(&format!("No 8 consecutive steady, audible bars (longest run {run})."));
    };
    // prefer a section start inside the run where the span still fits; else the run's start
    let fits = |b: usize| b >= best.0 && b + bars as usize <= best.1;
    let sec = segment_starts.iter().filter_map(|&b| usize::try_from(b).ok()).filter(|&b| fits(b)).min();
    let s = sec.unwrap_or(best.0);
    let e = s + bars as usize;
    let span_lens = &lens[s..e];
    let mean = span_lens.iter().sum::<f64>() / bars as f64;
    let dev = span_lens.iter().map(|l| (l / mean - 1.0).abs() * 100.0).fold(0.0, f64::max);
    let end_frame = bar_starts[s] + span_lens.iter().sum::<f64>();
    SpanResult::Found { span: Span {
        start_bar: s as i64, bars, start_frame: bar_starts[s], end_frame, start_s: bar_starts[s] / rate, end_s: end_frame / rate,
        bpm: 60.0 * rate / (mean / 4.0), max_bar_deviation_pct: dev, run_bars: run, starts_on_section: sec.is_some(),
    } }
}

pub fn usable_span(m: &crate::features::TrackModel) -> SpanResult {
    if m.bars.start_frame.is_empty() { return SpanResult::Abstain { reason: "The take has not been analysed yet.".into() }; }
    let sections: Vec<i64> = m.segments.iter().map(|s| s.start_bar).collect();
    find_span(&m.bars.start_frame, &m.bars.rms_db, m.frames, m.sample_rate, m.grid_confidence, m.grid_status == "user_verified", &sections)
}

#[cfg(test)]
mod span_tests {
    use super::*;
    const FS: f64 = 48_000.0;
    fn grid(bpm: f64, n: usize) -> Vec<f64> { (0..n).map(|i| i as f64 * 4.0 * 60.0 / bpm * FS).collect() }

    #[test]
    fn finds_longest_steady_audible_run() {
        let starts = grid(140.0, 40);
        let total = 40.0 * 4.0 * 60.0 / 140.0 * FS;
        let mut rms = vec![-14.0; 40];
        for r in &mut rms[..3] { *r = -70.0; }           // silent intro
        let SpanResult::Found { span } = find_span(&starts, &rms, total, FS, 0.9, false, &[]) else { panic!() };
        assert_eq!((span.start_bar, span.bars, span.run_bars), (3, 32, 37));
        assert!((span.bpm - 140.0).abs() < 1e-6 && span.max_bar_deviation_pct < 1e-9);
        assert!((span.end_s - span.start_s - 32.0 * 4.0 * 60.0 / 140.0).abs() < 1e-6);
        // a section start inside the run is preferred when the span still fits
        let SpanResult::Found { span } = find_span(&starts, &rms, total, FS, 0.9, false, &[0, 4, 20]).clone() else { panic!() };
        assert_eq!((span.start_bar, span.starts_on_section), (4, true));
    }

    #[test]
    fn drift_breaks_runs_and_uncertain_grids_abstain() {
        let mut starts = grid(140.0, 40);
        for s in &mut starts[20..] { *s += 0.1 * 4.0 * 60.0 / 140.0 * FS; } // bar 19 is 10% long
        let total = *starts.last().unwrap() + 4.0 * 60.0 / 140.0 * FS;
        let SpanResult::Found { span } = find_span(&starts, &vec![-14.0; 40], total, FS, 0.9, false, &[]) else { panic!() };
        assert_eq!((span.start_bar, span.bars, span.run_bars), (20, 16, 20), "two runs of 19 and 20 bars: 16 from the longer");
        assert!(matches!(find_span(&starts, &vec![-14.0; 40], total, FS, 0.3, false, &[]), SpanResult::Abstain { .. }));
        assert!(matches!(find_span(&starts, &vec![-14.0; 40], total, FS, 0.3, true, &[]), SpanResult::Found { .. }), "a verified grid is trusted");
        // a truncated last bar is not counted
        let starts = grid(140.0, 9);
        let total = starts[8] + 1000.0;
        assert!(matches!(find_span(&starts, &vec![-14.0; 9], total, FS, 0.9, false, &[]), SpanResult::Found { span } if span.bars == 8 && span.start_bar == 0));
        assert!(matches!(find_span(&grid(140.0, 6), &vec![-14.0; 6], 1e7, FS, 0.9, false, &[]), SpanResult::Abstain { .. }));
    }
}

// ------------------------------------------------------------------ reuse before buying

/// An existing take that already fits a new brief (shown before paying for another one).
#[derive(Debug, Clone, Serialize)]
pub struct Similar { pub job: Job, pub score: f64, pub reasons: Vec<String> }

const STOP_WORDS: &[&str] = &["the", "and", "with", "for", "make", "give", "bars", "bar", "bpm", "takt", "taktów", "taktow", "bez", "and", "no", "kick", "bass",
    "vocals", "track", "tool", "about", "some", "zrób", "zrob", "daj", "wygeneruj", "stwórz", "stworz", "create", "generate", "please", "proszę", "prosze", "new"];

fn style_words(s: &str) -> std::collections::BTreeSet<String> {
    s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| w.chars().count() >= 3 && !w.chars().all(|c| c.is_ascii_digit()) && !STOP_WORDS.contains(w))
        .map(str::to_string).collect()
}

/// Finished takes of the same kind within 3% tempo that leave out at least what the new brief leaves out and share
/// style words. Best first, at most `limit`.
pub fn similar_takes(db: &Db, brief: &MusicBrief, limit: usize) -> Result<Vec<Similar>> {
    let want = style_words(&brief.style);
    let mut out: Vec<Similar> = list(db, 500)?.into_iter().filter(|j| j.status == "succeeded" && j.brief.kind == brief.kind).filter_map(|j| {
        let tempo = (j.brief.bpm / brief.bpm - 1.0).abs();
        if tempo > 0.03 || !brief.exclude.iter().all(|p| j.brief.exclude.contains(p)) { return None; }
        let have = style_words(&j.brief.style);
        let shared: Vec<&String> = want.intersection(&have).collect();
        let jacc = if want.is_empty() && have.is_empty() { 1.0 } else { shared.len() as f64 / want.union(&have).count().max(1) as f64 };
        if jacc < 0.2 { return None; }
        let long_enough = j.bars_at_brief_tempo.map_or(false, |b| b >= brief.bars);
        let mut reasons = vec![format!("{:.0} BPM ({:+.1}%)", j.brief.bpm, (j.brief.bpm / brief.bpm - 1.0) * 100.0)];
        if !shared.is_empty() { reasons.push(format!("same words: {}", shared.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))); }
        if !brief.exclude.is_empty() { reasons.push("leaves out the same parts".into()); }
        reasons.push(if long_enough { format!("long enough for {} bars", brief.bars) } else { "shorter than asked".into() });
        if j.asset_id.is_some() { reasons.push("already in your library".into()); }
        let score = 0.5 * jacc + 0.3 * (1.0 - tempo / 0.03) + if long_enough { 0.2 } else { 0.0 };
        Some(Similar { job: j, score, reasons })
    }).collect();
    out.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());
    out.truncate(limit);
    Ok(out)
}

#[cfg(test)]
mod similar_tests {
    use super::tests_support::*;
    use super::*;
    use crate::talk::{Kind, Part};

    #[test]
    fn finds_existing_takes_before_buying_again() {
        let (dir, db) = setup();
        let start = now_utc();
        let b = |bpm: f64, style: &str, ex: Vec<Part>| MusicBrief { kind: Kind::Instrumental, bpm, bars: 32, style: style.into(), exclude: ex };
        for (i, br) in [b(140.0, "hypnotic dry metallic percussion", vec![Part::Kick, Part::Bass]), b(139.0, "metallic percussion rolling", vec![Part::Kick]),
                        b(124.0, "dry metallic percussion", vec![Part::Kick, Part::Bass]), b(140.0, "warm deep pads", vec![Part::Kick, Part::Bass])].into_iter().enumerate() {
            let j = authorise(&db.lock().unwrap(), &quote(&br, false).unwrap(), &format!("req-sim-{i:04}"), None, &start, 10.0).unwrap();
            run(&db, &crate::google::tests::Fake::new(vec![Ok(answer(&stereo_wav(69.0, 48_000, 0.5)))]), "k", &j.id, &dir.join("generated")).unwrap();
        }
        let d = db.lock().unwrap();
        let s = similar_takes(&d, &b(141.0, "Make me dry metallic percussion, no kick, no bass", vec![Part::Kick, Part::Bass]), 3).unwrap();
        assert_eq!(s.len(), 1, "{:?}", s.iter().map(|x| &x.job.brief.style).collect::<Vec<_>>());
        assert_eq!(s[0].job.brief.style, "hypnotic dry metallic percussion");
        assert!(s[0].reasons.iter().any(|r| r.contains("long enough")));
        // excluding only the kick, the take that still has a bass is fine too
        assert_eq!(similar_takes(&d, &b(140.0, "metallic percussion", vec![Part::Kick]), 3).unwrap().len(), 2);
        drop(d);
        let _ = std::fs::remove_dir_all(dir);
    }
}
