//! Generated takes (ADR-068): quote → explicit authorisation → one background request → validated WAV in a private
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
}

pub fn quote(brief: &MusicBrief) -> Result<Quote> {
    talk::check_brief(brief)?;
    let prompt = talk::music_prompt(brief);
    Ok(Quote {
        quote_id: new_id(), brief: brief.clone(), model: google::MUSIC_MODEL, digest: sha256_bytes(format!("{}\n{}", google::MUSIC_MODEL, prompt).as_bytes()), prompt,
        price_usd: google::MUSIC_PRICE_USD, seconds: talk::requested_seconds(brief),
        sends: "Only the text above, with your Google API key, to Google's Gemini API. No audio, track names or library data.".into(),
        expires_unix: unix_now() + QUOTE_SECONDS,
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
}

const COLS: &str = "id, request_id, model, brief_json, prompt, price_usd, status, billed, error, provider_id, plan_text, wav_info_json, asset_id, project_id, created_at, finished_at";

fn row(r: &rusqlite::Row) -> rusqlite::Result<Job> {
    let brief: MusicBrief = serde_json::from_str(&r.get::<_, String>(3)?).map_err(|e| rusqlite::Error::FromSqlConversionFailure(3, rusqlite::types::Type::Text, Box::new(e)))?;
    let wav: Option<WavInfo> = r.get::<_, Option<String>>(11)?.and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()).and_then(|v| Some(WavInfo {
        rate: v["rate"].as_u64()? as u32, channels: v["channels"].as_u64()? as u16, bits: v["bits"].as_u64()? as u16, frames: v["frames"].as_u64()?,
        seconds: v["seconds"].as_f64()?, peak_dbfs: v["peak_dbfs"].as_f64()?, clipped_samples: v["clipped_samples"].as_u64()? }));
    let bars = wav.as_ref().map(|w| (w.seconds / talk::bar_seconds(brief.bpm)).floor() as u32);
    Ok(Job { id: r.get(0)?, request_id: r.get(1)?, model: r.get(2)?, brief, prompt: r.get(4)?, price_usd: r.get(5)?, status: r.get(6)?, billed: r.get(7)?,
             error: r.get(8)?, provider_id: r.get(9)?, plan_text: r.get(10)?, wav, asset_id: r.get(12)?, project_id: r.get(13)?, created_at: r.get(14)?,
             finished_at: r.get(15)?, bars_at_brief_tempo: bars })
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
    if sha256_bytes(format!("{}\n{}", q.model, q.prompt).as_bytes()) != q.digest || talk::music_prompt(&q.brief) != q.prompt {
        return Err(HostError::invalid("quote does not match its brief"));
    }
    let spent = session_spent(db, session_start)?;
    if spent + q.price_usd > budget_usd + 1e-9 {
        return Err(HostError::new("budget", format!("This session's music budget (US${budget_usd:.2}) would be exceeded: US${spent:.2} already committed. Raise it in Settings to continue.")));
    }
    let id = new_id();
    db.conn.execute("INSERT INTO music_jobs(id, request_id, model, brief_json, prompt, digest, price_usd, status, billed, project_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,'queued','no',?8,?9)",
                    params![id, request_id, q.model, serde_json::to_string(&q.brief)?, q.prompt, q.digest, q.price_usd, project_id, now_utc()])?;
    get(db, &id)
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
    let resp = t.post("interactions", key, &google::music_request(&job.prompt), google::MUSIC_TIMEOUT);
    let v = match resp {
        Ok(v) => v,
        Err(f) => {
            let e = google::failure_message(&f);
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
        let q = quote(&brief()).unwrap();
        assert_eq!(q.price_usd, 0.10);
        assert!(q.prompt.contains("140 BPM") && q.seconds == 69.0);
        let a = authorise(&d, &q, "req-00000001", None, &start, 0.50).unwrap();
        let again = authorise(&d, &q, "req-00000001", None, &start, 0.50).unwrap();
        assert_eq!(a.id, again.id, "double click = same job");
        let other = quote(&MusicBrief { bars: 16, ..brief() }).unwrap();
        assert_eq!(authorise(&d, &other, "req-00000001", None, &start, 0.50).unwrap_err().code, "conflict");
        let mut stale = quote(&brief()).unwrap();
        stale.expires_unix = 0;
        assert_eq!(authorise(&d, &stale, "req-00000002", None, &start, 0.50).unwrap_err().code, "conflict");
        let mut forged = quote(&brief()).unwrap();
        forged.prompt.push_str(" and also something else");
        assert!(authorise(&d, &forged, "req-00000003", None, &start, 0.50).is_err());
        for i in 4..8 { authorise(&d, &quote(&brief()).unwrap(), &format!("req-0000000{i}"), None, &start, 0.50).unwrap(); }
        assert_eq!(authorise(&d, &quote(&brief()).unwrap(), "req-00000009", None, &start, 0.50).unwrap_err().code, "budget", "5 × $0.10 reached");
        drop(d);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn run_stores_validated_audio_and_never_resends() {
        let (dir, db) = setup();
        let takes = dir.join("generated");
        let start = now_utc();
        let job = authorise(&db.lock().unwrap(), &quote(&brief()).unwrap(), "req-run-0001", None, &start, 1.0).unwrap();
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
    fn failures_are_recorded_honestly() {
        let (dir, db) = setup();
        let takes = dir.join("generated");
        let start = now_utc();
        let mk = |r: &str| authorise(&db.lock().unwrap(), &quote(&brief()).unwrap(), r, None, &start, 10.0).unwrap().id;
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
