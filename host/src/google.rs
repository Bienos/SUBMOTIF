//! Google Gemini API adapter (Interactions API, `v1beta`, pinned revision), used with the user's own key (ADR-098).
//!
//! Two operations, each behind its own capability in `providers`:
//! * `understand`: one push-to-talk recording or one typed request → at most one *proposed* tool call, which
//!   `talk::from_tool_call` validates. `store: false`; nothing is kept by SUBMOTIF.
//! * `music`: one approved text brief → one Lyria 4 WAV. Paid per successful request. A response lost in transit is
//!   reported as `unknown_submission` and never retried automatically.
use crate::error::{HostError, Result};
use crate::talk::{self, Command};
use serde_json::{json, Value};
use std::time::Duration;

pub const API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta";
/// Request/response schema revision the parser below was written against.
pub const API_REVISION: &str = "2026-05-20";
pub const UNDERSTAND_MODEL: &str = "gemini-3.5-flash-lite";
pub const MUSIC_MODEL: &str = "lyria-4";
/// Google's list price per successful Lyria 4 request (checked 19 Dec 2026). Shown before every generation.
pub const MUSIC_PRICE_USD: f64 = 0.10;
pub const UNDERSTAND_TIMEOUT: Duration = Duration::from_secs(30);
/// A timeout, not a latency estimate (Google's sample uses 300 s for full songs).
pub const MUSIC_TIMEOUT: Duration = Duration::from_secs(300);
/// Largest response body accepted (5 min of 48 kHz stereo 16-bit WAV is ~58 MB, ~77 MB as base64).
pub const MAX_RESPONSE_BYTES: u64 = 96 * 1024 * 1024;

/// How a request failed, as far as this computer can know.
#[derive(Debug, Clone)]
pub enum Failure {
    /// Never reached Google (DNS, connect, TLS, request not sent). Safe to try again.
    NotSent(String),
    /// Google answered with an error status. `code` is Google's error code string when present.
    Http { status: u16, code: Option<String>, message: String },
    /// Sent, but the answer was lost (timeout while waiting, connection dropped). Google may have done the work.
    Unknown(String),
}

/// One HTTPS POST. A trait so tests use canned responses and never reach the network or spend money.
pub trait Transport: Send + Sync {
    fn post(&self, path: &str, key: &str, body: &Value, timeout: Duration) -> std::result::Result<Value, Failure>;
}

pub struct Https;

impl Transport for Https {
    fn post(&self, path: &str, key: &str, body: &Value, timeout: Duration) -> std::result::Result<Value, Failure> {
        let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(timeout)).http_status_as_error(false)
            .user_agent(concat!("SUBMOTIF/", env!("CARGO_PKG_VERSION"))).proxy(ureq::Proxy::try_from_env()).build().into();
        let url = format!("{API_BASE}/{path}");
        let res = agent.post(&url).header("x-goog-api-key", key).header("Api-Revision", API_REVISION).send_json(body);
        let mut resp = match res {
            Ok(r) => r,
            Err(e) => return Err(classify(e)),
        };
        let status = resp.status().as_u16();
        let v: Value = match resp.body_mut().with_config().limit(MAX_RESPONSE_BYTES).read_json() {
            Ok(v) => v,
            Err(e) if status < 300 => return Err(Failure::Unknown(format!("response unreadable: {e}"))),
            Err(_) => Value::Null,
        };
        if status >= 300 {
            let err = &v["error"];
            return Err(Failure::Http { status, code: err["code"].as_str().map(str::to_string).or_else(|| err["status"].as_str().map(str::to_string)),
                                       message: err["message"].as_str().unwrap_or("").chars().take(300).collect() });
        }
        Ok(v)
    }
}

fn classify(e: ureq::Error) -> Failure {
    use ureq::Timeout as T;
    match e {
        ureq::Error::HostNotFound | ureq::Error::ConnectionFailed | ureq::Error::BadUri(_) | ureq::Error::InvalidProxyUrl
        | ureq::Error::Timeout(T::Resolve | T::Connect | T::SendRequest) => Failure::NotSent(e.to_string()),
        #[allow(unreachable_patterns)]
        ureq::Error::Tls(_) => Failure::NotSent(e.to_string()),
        other => Failure::Unknown(other.to_string()),
    }
}

/// User-facing message; never contains the key.
pub fn failure_message(f: &Failure) -> HostError {
    match f {
        Failure::NotSent(m) => HostError { code: "unavailable", message: format!("Couldn't reach Google ({m}). Nothing was sent; check the connection and try again."), retryable: true },
        Failure::Http { status: 400, code: Some(c), .. } if BLOCK_CODES.contains(&c.as_str()) =>
            HostError::new("blocked", format!("Google declined this request ({c}). Blocked requests are not billed; rephrase the description and try again.")),
        Failure::Http { status: 401 | 403, .. } => HostError::new("auth", "Google rejected the API key, or the key has no access to this model. Check the key and the project's billing in Google AI Studio."),
        Failure::Http { status: 429, .. } => HostError { code: "rate_limited", message: "Google's quota for this key is used up for now. Try again later or raise the quota.".into(), retryable: true },
        Failure::Http { status, message, .. } => HostError::unavailable(format!("Google returned an error ({status}): {message}")),
        Failure::Unknown(m) => HostError::new("unknown_submission", format!("The answer from Google was lost ({m}). The request may still have run and been billed; check your Google usage before trying again.")),
    }
}

/// Lyria's documented block codes (not billed).
pub const BLOCK_CODES: [&str; 5] = ["prohibited_content", "recitation", "safety", "blocklist", "content_blocked"];

// ------------------------------------------------------------------ understanding

/// What the model may know about the screen: tempo and whether a transition is selected. No titles,
/// file names, library history or audio from the decks.
#[derive(Debug, Clone, Copy)]
pub struct ScreenContext { pub project_bpm: Option<f64>, pub transition_selected: bool, pub sketch_open: bool }

fn instructions(ctx: &ScreenContext) -> String {
    let bpm = ctx.project_bpm.map(|b| format!("{b:.1} BPM")).unwrap_or_else(|| "unknown".into());
    format!("You turn one request from a DJ into exactly one function call. The request may be in English or Polish. \
Context: the set's tempo is {bpm}; a transition is {}selected. \
Use preview_low_exit only when the DJ wants the outgoing track's bass or low end to leave earlier on the selected transition; pass the DJ's own number and unit and never convert bars to beats. \
Use draft_music only when the DJ clearly asks for new music to be made; never for changing the existing mix, and never when they say not to generate. \
When the request is ambiguous (for example 'make it darker': change this mix, or make new music?) or missing a detail, call ask_dj with one short question in the DJ's language. \
Use stop when the DJ says stop, cancel or keep the original. \
The four-bar groove sketch is {}open{}. \
Always set transcript to exactly what the DJ said, in their language.", if ctx.transition_selected { "" } else { "not " },
        if ctx.sketch_open { "" } else { "not " }, if ctx.sketch_open { ": requests to change the groove use try_groove" } else { ": never use try_groove" })
}

pub fn understand_request(ctx: &ScreenContext, audio_wav: Option<&[u8]>, text: Option<&str>) -> Value {
    let mut input = vec![json!({ "type": "text", "text": instructions(ctx) })];
    if let Some(w) = audio_wav { input.push(json!({ "type": "audio", "data": crate::util::b64_encode(w), "mime_type": "audio/wav" })); }
    if let Some(t) = text { input.push(json!({ "type": "text", "text": format!("The DJ typed: {}", talk::clean_style(t)) })); }
    let tools: Vec<Value> = talk::tool_declarations().as_array().unwrap().iter().map(|d| {
        let mut t = d.clone();
        t["type"] = json!("function");
        t
    }).collect();
    json!({ "model": UNDERSTAND_MODEL, "store": false, "input": input, "tools": tools, "generation_config": { "tool_choice": "any", "temperature": 0 } })
}

/// Exactly one function call, validated. Returns the command and what the model heard.
pub fn parse_understanding(v: &Value, project_bpm: Option<f64>) -> Result<(Command, String)> {
    if v["status"].as_str() == Some("failed") { return Err(HostError::unavailable("Google couldn't process the request.")); }
    let calls: Vec<&Value> = v["steps"].as_array().map(|s| s.iter().filter(|x| x["type"] == "function_call").collect()).unwrap_or_default();
    match calls.as_slice() {
        [] => Ok((Command::Clarify { question: "I couldn't turn that into a request I can do. Try again, or type it.".into() }, String::new())),
        [one] => {
            let name = one["name"].as_str().ok_or_else(|| HostError::invalid("tool call without a name"))?;
            let mut args = one["arguments"].clone();
            let heard = args.as_object_mut().and_then(|o| o.remove("transcript")).and_then(|t| t.as_str().map(talk::clean_style)).unwrap_or_default();
            Ok((talk::from_tool_call(name, &args, project_bpm)?, heard))
        }
        _ => Err(HostError::invalid("One request at a time, please: the answer contained several commands and none was used.")),
    }
}

pub fn understand(t: &dyn Transport, key: &str, ctx: &ScreenContext, audio_wav: Option<&[u8]>, text: Option<&str>) -> Result<(Command, String)> {
    let body = understand_request(ctx, audio_wav, text);
    let v = t.post("interactions", key, &body, UNDERSTAND_TIMEOUT).map_err(|f| failure_message(&f))?;
    parse_understanding(&v, ctx.project_bpm)
}

// ------------------------------------------------------------------ music

/// One Lyria request. `store` keeps the interaction at Google (needed to edit it later); `previous` is the stored
/// interaction an edit refers to.
pub fn music_request(prompt: &str, store: bool, previous: Option<&str>) -> Value {
    let mut v = json!({ "model": MUSIC_MODEL, "store": store, "input": prompt, "response_format": { "type": "audio", "mime_type": "audio/wav" } });
    if let Some(p) = previous { v["previous_interaction_id"] = json!(p); }
    v
}

/// Google keeps stored interactions this long on the paid tier.
pub const STORED_DAYS: i64 = 55;

#[derive(Debug, Clone)]
pub struct MusicResult { pub provider_id: Option<String>, pub wav: Vec<u8>, pub plan: String }

/// Exactly one WAV audio block from a completed interaction. Text blocks (song plan) are kept as untrusted notes.
pub fn parse_music(v: &Value) -> Result<MusicResult> {
    if let Some(s) = v["status"].as_str() {
        if s != "completed" {
            let code = v["errors"][0]["code"].as_str().unwrap_or(s);
            return Err(if BLOCK_CODES.contains(&code) { HostError::new("blocked", format!("Google declined this request ({code}). Blocked requests are not billed.")) }
                       else { HostError::unavailable(format!("The music request ended as '{}'.", code.chars().take(40).collect::<String>())) });
        }
    }
    let mut audio = Vec::new();
    let mut plan = String::new();
    for step in v["steps"].as_array().into_iter().flatten().filter(|s| s["type"] == "model_output") {
        for c in step["content"].as_array().into_iter().flatten() {
            match c["type"].as_str() {
                Some("audio") => audio.push(c),
                Some("text") => { if plan.len() < 4000 { plan.push_str(&c["text"].as_str().unwrap_or("").chars().take(4000 - plan.len()).collect::<String>()); } }
                _ => {}
            }
        }
    }
    let [a] = audio.as_slice() else {
        return Err(HostError::new("bad_response", format!("Expected one audio result, got {}. Nothing was imported.", audio.len())));
    };
    if a["mime_type"].as_str().map(|m| m.split(';').next().unwrap_or("").trim()) != Some("audio/wav") {
        return Err(HostError::new("bad_response", "The result was not the requested WAV audio. Nothing was imported."));
    }
    let data = a["data"].as_str().ok_or_else(|| HostError::new("bad_response", "audio block without data"))?;
    let wav = crate::util::b64_decode(data, MAX_RESPONSE_BYTES as usize)?;
    Ok(MusicResult { provider_id: v["id"].as_str().map(|s| s.chars().take(200).collect()), wav, plan })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::sync::Mutex;

    /// Canned transport: records requests, returns queued answers.
    pub struct Fake { pub sent: Mutex<Vec<(String, Value)>>, pub answers: Mutex<Vec<std::result::Result<Value, Failure>>> }
    impl Fake {
        pub fn new(answers: Vec<std::result::Result<Value, Failure>>) -> Fake { Fake { sent: Mutex::new(vec![]), answers: Mutex::new(answers) } }
    }
    impl Transport for Fake {
        fn post(&self, path: &str, _key: &str, body: &Value, _t: Duration) -> std::result::Result<Value, Failure> {
            self.sent.lock().unwrap().push((path.into(), body.clone()));
            self.answers.lock().unwrap().remove(0)
        }
    }
    fn call(name: &str, args: Value) -> Value { json!({ "id": "int_1", "status": "requires_action", "steps": [{ "type": "thought", "signature": "x" }, { "type": "function_call", "id": "fc_1", "name": name, "arguments": args }] }) }

    #[test]
    fn understanding_request_and_answer() {
        let ctx = ScreenContext { project_bpm: Some(140.0), transition_selected: true, sketch_open: false };
        let f = Fake::new(vec![Ok(call("preview_low_exit", json!({ "amount": 2, "unit": "bars", "transcript": "Zdejmij dół dwa takty wcześniej" })))]);
        let (c, heard) = understand(&f, "k", &ctx, Some(b"RIFF...."), None).unwrap();
        assert_eq!(c, Command::PreviewLowExit { advance_beats: 8 });
        assert_eq!(heard, "Zdejmij dół dwa takty wcześniej");
        let (path, body) = f.sent.lock().unwrap()[0].clone();
        assert_eq!(path, "interactions");
        assert_eq!((body["model"].as_str(), body["store"].as_bool()), (Some(UNDERSTAND_MODEL), Some(false)));
        assert_eq!(body["input"][1]["type"], "audio");
        assert_eq!(body["input"][1]["mime_type"], "audio/wav");
        assert!(body["tools"].as_array().unwrap().iter().all(|t| t["type"] == "function"));
        let text = body.to_string();
        assert!(text.contains("140.0 BPM") && !text.contains("title"), "only tempo and selection are shared");
    }

    #[test]
    fn understanding_rejects_unsafe_answers() {
        let bpm = Some(140.0);
        assert!(parse_understanding(&call("keep_landing", json!({})), bpm).is_err(), "never a commit");
        let two = json!({ "steps": [{ "type": "function_call", "name": "stop", "arguments": {} }, { "type": "function_call", "name": "stop", "arguments": {} }] });
        assert!(parse_understanding(&two, bpm).is_err(), "one command per turn");
        assert!(matches!(parse_understanding(&json!({ "status": "completed", "steps": [{ "type": "model_output", "content": [{ "type": "text", "text": "hi" }] }] }), bpm).unwrap().0, Command::Clarify { .. }));
        assert!(parse_understanding(&call("draft_music", json!({ "style": "x", "bpm": 140, "commit": true })), bpm).is_err(), "unexpected keys");
        let (c, _) = parse_understanding(&call("draft_music", json!({ "style": "dry metallic percussion", "bars": 32, "exclude": ["kick"], "transcript": "…" })), bpm).unwrap();
        assert!(matches!(c, Command::DraftMusic { brief } if brief.bpm == 140.0), "project tempo fills a missing bpm");
    }

    fn wav_answer(n_audio: usize, mime: &str) -> Value {
        let mut content = vec![json!({ "type": "text", "text": "[Intro] sparse percussion" })];
        for _ in 0..n_audio { content.push(json!({ "type": "audio", "mime_type": mime, "data": crate::util::b64_encode(b"RIFFxxxxWAVE") })); }
        json!({ "id": "int_9", "status": "completed", "steps": [{ "type": "user_input" }, { "type": "model_output", "content": content }] })
    }

    #[test]
    fn music_request_and_parse() {
        let body = music_request("Create an original instrumental DJ tool", false, None);
        assert_eq!((body["model"].as_str(), body["store"].as_bool()), (Some("lyria-4"), Some(false)));
        assert!(body.get("previous_interaction_id").is_none());
        let edit = music_request("Between 0:14 and 0:27, replace the ride with a closed hi-hat.", true, Some("int_9"));
        assert_eq!((edit["store"].as_bool(), edit["previous_interaction_id"].as_str()), (Some(true), Some("int_9")));
        assert_eq!(body["response_format"]["mime_type"], "audio/wav");
        let r = parse_music(&wav_answer(1, "audio/wav")).unwrap();
        assert_eq!((&r.wav[..4], r.provider_id.as_deref()), (&b"RIFF"[..], Some("int_9")));
        assert!(r.plan.contains("Intro"));
        assert_eq!(parse_music(&wav_answer(0, "audio/wav")).unwrap_err().code, "bad_response");
        assert_eq!(parse_music(&wav_answer(2, "audio/wav")).unwrap_err().code, "bad_response");
        assert_eq!(parse_music(&wav_answer(1, "audio/mpeg")).unwrap_err().code, "bad_response");
        assert_eq!(parse_music(&json!({ "status": "failed", "errors": [{ "code": "prohibited_content" }] })).unwrap_err().code, "blocked");
    }

    #[test]
    fn failures_are_honest() {
        assert_eq!(failure_message(&Failure::Unknown("timeout".into())).code, "unknown_submission");
        assert!(failure_message(&Failure::NotSent("dns".into())).retryable);
        assert_eq!(failure_message(&Failure::Http { status: 400, code: Some("recitation".into()), message: String::new() }).code, "blocked");
        assert_eq!(failure_message(&Failure::Http { status: 403, code: None, message: String::new() }).code, "auth");
    }
}
