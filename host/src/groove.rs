//! Groove sketch (ADR-111): an original four-bar, 16-step loop (kick, bass, hats, rim) rendered locally, with seven
//! one-part variations, pins, manual step edits and kept takes. Original synthesis only (no samples, no library audio).
//! Same action ids as the guide's reference adapter (`try_groove`): roll, space, swing, darken, move_rim, hat_build,
//! kick_break. A variation changes exactly one part; a pinned part is never changed by a variation.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::util::{new_id, now_utc, sha256_bytes};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

pub const GENERATOR: &str = "submotif-groove 1";
pub const STEPS: usize = 16;
pub const BARS: usize = 4;
pub const RATE: u32 = 48_000;
pub const BPM_RANGE: (f64, f64) = (90.0, 180.0);
/// How many times the four bars repeat in an audition file (the preview player does not loop).
pub const AUDITION_REPEATS: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Lane { Kick, Bass, Hats, Rim }

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Action { Roll, Space, Swing, Darken, MoveRim, HatBuild, KickBreak }

impl Action {
    pub const ALL: [Action; 7] = [Action::Roll, Action::Space, Action::Swing, Action::Darken, Action::MoveRim, Action::HatBuild, Action::KickBreak];
    pub fn id(self) -> &'static str {
        match self { Action::Roll => "roll", Action::Space => "space", Action::Swing => "swing", Action::Darken => "darken", Action::MoveRim => "move_rim", Action::HatBuild => "hat_build", Action::KickBreak => "kick_break" }
    }
    pub fn from_id(s: &str) -> Option<Action> { Action::ALL.into_iter().find(|a| a.id() == s) }
    pub fn lane(self) -> Lane {
        match self { Action::Roll | Action::Space => Lane::Bass, Action::Swing | Action::Darken | Action::HatBuild => Lane::Hats, Action::MoveRim => Lane::Rim, Action::KickBreak => Lane::Kick }
    }
    /// English / Polish button label (the guide's wording).
    pub fn label(self) -> (&'static str, &'static str) {
        match self {
            Action::Roll => ("Make it roll", "Dodaj ruch"), Action::Space => ("More space", "Mniej basu"), Action::Swing => ("More swing", "Więcej swingu"),
            Action::Darken => ("Make it darker", "Przyciemnij"), Action::MoveRim => ("Move the rim", "Przesuń obręcz"),
            Action::HatBuild => ("Build the hats", "Dodaj hi-haty"), Action::KickBreak => ("Drop the kick", "Wyłącz stopę"),
        }
    }
    /// One question that invites the next musical decision (never a score).
    pub fn listen_for(self) -> &'static str {
        match self {
            Action::Roll => "Listen to the bass between the kicks. Does it pull you forward or crowd the beat? Try removing step 16 yourself.",
            Action::Space => "Is there room now? Fill only one empty space with a rim hit.",
            Action::Swing => "Do the high ticks feel behind the kick? If it is too late, go back and move one rim hit yourself.",
            Action::Darken => "Can you hear the rim more easily? Compare at a similar listening level.",
            Action::MoveRim => "Clap the answer you would put in the next bar.",
            Action::HatBuild => "Does the pattern feel faster at the same tempo? Which suits the start of a set?",
            Action::KickBreak => "Tap through the gap in bar 3 and listen for the return.",
        }
    }
}

/// One editable pattern. Steps are 16ths of one bar; the bar repeats four times (bar 3 may rest the kick).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Groove {
    pub bpm: f64,
    pub kick: [bool; STEPS], pub bass: [bool; STEPS], pub hats: [bool; STEPS], pub rim: [bool; STEPS],
    /// hats off the quarter notes play this many ms late (0 = straight)
    pub hat_swing_ms: f64,
    /// hat brightness, 1 = open noise, lower = softer top end
    pub hat_bright: f64,
    /// bar 3 rests the kick and bar 4 brings it back
    pub kick_break: bool,
}

fn steps(on: &[usize]) -> [bool; STEPS] { let mut s = [false; STEPS]; for &i in on { s[i - 1] = true; } s }
fn one_based(s: &[bool; STEPS]) -> Vec<usize> { (0..STEPS).filter(|&i| s[i]).map(|i| i + 1).collect() }

pub fn starter(bpm: f64) -> Result<Groove> {
    check_bpm(bpm)?;
    Ok(Groove { bpm, kick: steps(&[1, 5, 9, 13]), bass: steps(&[3, 7, 11, 15]), hats: steps(&[3, 7, 11, 15]), rim: steps(&[5, 13]),
                hat_swing_ms: 0.0, hat_bright: 1.0, kick_break: false })
}

fn check_bpm(bpm: f64) -> Result<()> {
    if !(bpm.is_finite() && bpm >= BPM_RANGE.0 && bpm <= BPM_RANGE.1) { return Err(HostError::invalid("The sketch runs from 90 to 180 BPM.")); }
    Ok(())
}

impl Groove {
    pub fn lane(&self, l: Lane) -> &[bool; STEPS] { match l { Lane::Kick => &self.kick, Lane::Bass => &self.bass, Lane::Hats => &self.hats, Lane::Rim => &self.rim } }
    fn lane_mut(&mut self, l: Lane) -> &mut [bool; STEPS] { match l { Lane::Kick => &mut self.kick, Lane::Bass => &mut self.bass, Lane::Hats => &mut self.hats, Lane::Rim => &mut self.rim } }
    /// Everything that sounds in `l` (steps and its sound settings), to prove a change touched only its own part.
    fn lane_state(&self, l: Lane) -> String {
        match l {
            Lane::Kick => format!("{:?}{}", self.kick, self.kick_break),
            Lane::Bass => format!("{:?}", self.bass),
            Lane::Hats => format!("{:?}{}{}", self.hats, self.hat_swing_ms, self.hat_bright),
            Lane::Rim => format!("{:?}", self.rim),
        }
    }
}

/// What changed, in plain words with one-based step numbers (the "Changed" line; never a claim about the listener).
pub fn describe_change(a: &Groove, b: &Groove) -> String {
    let mut out = Vec::new();
    for (l, name) in [(Lane::Kick, "Kick"), (Lane::Bass, "Bass"), (Lane::Hats, "Hats"), (Lane::Rim, "Rim")] {
        if a.lane(l) != b.lane(l) { out.push(format!("{name} on steps {}", one_based(b.lane(l)).iter().map(|s| s.to_string()).collect::<Vec<_>>().join(", "))); }
    }
    if a.hat_swing_ms != b.hat_swing_ms { out.push(format!("Off-beat hats {:.0} ms later", b.hat_swing_ms - a.hat_swing_ms)); }
    if a.hat_bright != b.hat_bright { out.push(format!("Hats {}", if b.hat_bright < a.hat_bright { "softer at the top" } else { "brighter" })); }
    if a.kick_break != b.kick_break { out.push(if b.kick_break { "Kick rests in bar 3 and returns in bar 4".into() } else { "Kick plays all four bars".into() }); }
    if out.is_empty() { "No change".into() } else { out.join("; ") }
}

/// Applies one variation. A pinned part is never changed; a variation that would change nothing is refused.
pub fn apply(g: &Groove, a: Action, pins: &[Lane]) -> Result<Groove> {
    let lane = a.lane();
    if pins.contains(&lane) {
        return Err(HostError::new("pinned", format!("The {} is pinned. Unpin it or try another part.", match lane { Lane::Kick => "kick", Lane::Bass => "bass", Lane::Hats => "hats", Lane::Rim => "rim" })));
    }
    let mut b = g.clone();
    match a {
        Action::Roll => b.bass = steps(&[3, 4, 7, 10, 11, 15, 16]),
        Action::Space => b.bass = steps(&[3, 11]),
        Action::Swing => b.hat_swing_ms = (g.hat_swing_ms + 23.0).min(46.0),
        Action::Darken => b.hat_bright = (g.hat_bright * 0.45).max(0.15),
        Action::MoveRim => b.rim = steps(&[2, 8, 12]),
        Action::HatBuild => b.hats = steps(&[2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16]),
        Action::KickBreak => b.kick_break = true,
    }
    if b == *g { return Err(HostError::new("no_change", "That change is already in this version. Try another one.")); }
    for other in [Lane::Kick, Lane::Bass, Lane::Hats, Lane::Rim] {
        if other != lane { debug_assert_eq!(g.lane_state(other), b.lane_state(other)); }
    }
    Ok(b)
}

/// A manual step edit (the user's own decision; allowed on pinned parts, since pins guard against suggestions).
pub fn toggle(g: &Groove, lane: Lane, step: usize) -> Result<Groove> {
    if !(1..=STEPS).contains(&step) { return Err(HostError::invalid("step must be 1–16")); }
    let mut b = g.clone();
    b.lane_mut(lane)[step - 1] ^= true;
    Ok(b)
}

/// A groove coming from the UI is untrusted: tempo and sound settings must be in range.
pub fn validate(g: &Groove) -> Result<()> {
    check_bpm(g.bpm)?;
    if !(g.hat_swing_ms.is_finite() && (0.0..=46.0).contains(&g.hat_swing_ms)) { return Err(HostError::invalid("hat timing out of range")); }
    if !(g.hat_bright.is_finite() && (0.15..=1.0).contains(&g.hat_bright)) { return Err(HostError::invalid("hat brightness out of range")); }
    Ok(())
}

pub fn with_tempo(g: &Groove, bpm: f64) -> Result<Groove> { check_bpm(bpm)?; Ok(Groove { bpm, ..g.clone() }) }

// ------------------------------------------------------------------ tap my rhythm (ADR-115)

/// One tap as heard: the 16th it lands nearest, and how early (−) or late (+) it was, in ms.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TapHit { pub bar: u32, pub step: usize, pub offset_ms: f64 }

#[derive(Debug, Clone, Serialize)]
pub struct Tapped { pub hits: Vec<TapHit>, pub steps: [bool; STEPS], pub mean_abs_offset_ms: f64, pub groove: Groove, pub change: String }

/// Maximum taps accepted for two bars (a 16th every time is 32).
pub const MAX_TAPS: usize = 64;

/// Turns taps (seconds from the start of the first captured bar) into one bar of 16 steps for `lane`: every step hit in
/// either bar is on. The raw placement is kept so the person sees what they played before choosing the tidied B.
pub fn quantise_taps(base: &Groove, lane: Lane, taps_s: &[f64], bars: u32) -> Result<Tapped> {
    validate(base)?;
    if taps_s.is_empty() { return Err(HostError::invalid("No taps were captured. Tap along while the loop plays.")); }
    if taps_s.len() > MAX_TAPS || !(1..=4).contains(&bars) { return Err(HostError::invalid("too many taps")); }
    let step_s = 60.0 / base.bpm / 4.0;
    let span = step_s * (STEPS as f64) * bars as f64;
    let mut hits = Vec::new();
    let mut steps = [false; STEPS];
    for &t in taps_s {
        if !t.is_finite() || t < -step_s / 2.0 || t >= span - step_s / 2.0 { continue; }
        let k = (t / step_s).round().max(0.0) as usize;
        let (bar, step) = ((k / STEPS) as u32, k % STEPS);
        steps[step] = true;
        hits.push(TapHit { bar: bar + 1, step: step + 1, offset_ms: ((t - k as f64 * step_s) * 1000.0 * 10.0).round() / 10.0 });
    }
    if hits.is_empty() { return Err(HostError::invalid("No taps fell inside the two bars.")); }
    let mean = hits.iter().map(|h| h.offset_ms.abs()).sum::<f64>() / hits.len() as f64;
    let mut g = base.clone();
    *g.lane_mut(lane) = steps;
    let change = describe_change(base, &g);
    Ok(Tapped { hits, steps, mean_abs_offset_ms: (mean * 10.0).round() / 10.0, groove: g, change })
}

// ------------------------------------------------------------------ synthesis

struct Noise(u32);
impl Noise { fn next(&mut self) -> f32 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 17; self.0 ^= self.0 << 5; (self.0 as f32 / u32::MAX as f32) * 2.0 - 1.0 } }

fn add(out: &mut [f32], at: usize, voice: &[f32]) {
    for (i, v) in voice.iter().enumerate() { let k = at + i; if k < out.len() { out[k] += v; } }
}

fn kick() -> Vec<f32> {
    let n = (0.32 * RATE as f64) as usize;
    let mut ph = 0.0f64;
    (0..n).map(|i| {
        let t = i as f64 / RATE as f64;
        let f = 45.0 + 75.0 * (-t / 0.035).exp();
        ph += 2.0 * std::f64::consts::PI * f / RATE as f64;
        (0.9 * ph.sin() * (-t / 0.11).exp()) as f32
    }).collect()
}

fn bass(bpm: f64) -> Vec<f32> {
    let n = (60.0 / bpm / 4.0 * 1.6 * RATE as f64) as usize; // a little longer than a 16th
    (0..n).map(|i| {
        let t = i as f64 / RATE as f64;
        let env = (1.0 - (-t / 0.004).exp()) * (-t / 0.09).exp();
        let w = 2.0 * std::f64::consts::PI * 55.0 * t;
        (0.45 * env * (w.sin() + 0.35 * (2.0 * w).sin() + 0.12 * (3.0 * w).sin())) as f32
    }).collect()
}

fn hat(bright: f64, seed: u32) -> Vec<f32> {
    let n = (0.05 * RATE as f64) as usize;
    let mut noise = Noise(seed | 1);
    // one-pole high-pass (removes body) then a one-pole low-pass whose cutoff follows brightness
    let lp_hz = 2500.0 + 13_500.0 * bright.clamp(0.0, 1.0);
    let a_lp = (1.0 - (-2.0 * std::f64::consts::PI * lp_hz / RATE as f64).exp()) as f32;
    let a_hp = (-2.0 * std::f64::consts::PI * 6000.0 / RATE as f64).exp() as f32;
    let (mut hp_x, mut hp_y, mut lp) = (0.0f32, 0.0f32, 0.0f32);
    (0..n).map(|i| {
        let x = noise.next();
        hp_y = a_hp * (hp_y + x - hp_x); hp_x = x;
        lp += a_lp * (hp_y - lp);
        let t = i as f64 / RATE as f64;
        0.32 * lp * (-t / 0.018).exp() as f32
    }).collect()
}

fn rim(seed: u32) -> Vec<f32> {
    let n = (0.035 * RATE as f64) as usize;
    let mut noise = Noise(seed | 1);
    (0..n).map(|i| {
        let t = i as f64 / RATE as f64;
        let tone = (2.0 * std::f64::consts::PI * 1750.0 * t).sin() + 0.5 * (2.0 * std::f64::consts::PI * 820.0 * t).sin();
        (0.3 * (tone * (-t / 0.012).exp()) + 0.08 * noise.next() as f64 * (-t / 0.004).exp()) as f32
    }).collect()
}

/// Renders `repeats` passes of the four bars (stereo, interleaved, 48 kHz). Deterministic for a given groove.
pub fn render(g: &Groove, repeats: usize) -> Vec<f32> {
    let step = 60.0 / g.bpm / 4.0 * RATE as f64;
    let loop_frames = (step * (STEPS * BARS) as f64).round() as usize;
    let mut mono = vec![0f32; loop_frames * repeats.max(1) + RATE as usize / 2];
    let (k, b) = (kick(), bass(g.bpm));
    for r in 0..repeats.max(1) {
        for bar in 0..BARS {
            for s in 0..STEPS {
                let at = ((r * BARS * STEPS + bar * STEPS + s) as f64 * step).round() as usize;
                let seed = (r * 977 + bar * 131 + s * 17 + 1) as u32;
                if g.kick[s] && !(g.kick_break && bar == 2) { add(&mut mono, at, &k); }
                if g.bass[s] { add(&mut mono, at, &b); }
                if g.hats[s] {
                    let late = if s % 4 != 0 { (g.hat_swing_ms / 1000.0 * RATE as f64).round() as usize } else { 0 };
                    add(&mut mono, at + late, &hat(g.hat_bright, seed));
                }
                if g.rim[s] { add(&mut mono, at, &rim(seed ^ 0x5bd1)); }
            }
        }
    }
    mono.truncate(loop_frames * repeats.max(1));
    // fixed gain with a soft ceiling; the same for every version, so A/B compares the change, not a level move
    mono.iter().flat_map(|&x| { let y = (0.8 * x).tanh(); [y, y] }).collect()
}

pub fn loop_seconds(g: &Groove) -> f64 { 60.0 / g.bpm * 4.0 * BARS as f64 }

// ------------------------------------------------------------------ kept takes

#[derive(Debug, Clone, Serialize)]
pub struct Take {
    pub id: String, pub project_id: Option<String>, pub parent_id: Option<String>, pub name: String, pub groove: Groove,
    pub pins: Vec<Lane>, pub change: String, pub generator: String, pub audio_sha256: String, pub created_at: String,
}

fn parse<T: serde::de::DeserializeOwned>(i: usize, s: String) -> rusqlite::Result<T> {
    serde_json::from_str(&s).map_err(|e| rusqlite::Error::FromSqlConversionFailure(i, rusqlite::types::Type::Text, Box::new(e)))
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Take> {
    Ok(Take { id: r.get(0)?, project_id: r.get(1)?, parent_id: r.get(2)?, name: r.get(3)?, groove: parse(4, r.get(4)?)?, pins: parse(5, r.get(5)?)?,
              change: r.get(6)?, generator: r.get(7)?, audio_sha256: r.get(8)?, created_at: r.get(9)? })
}
const COLS: &str = "id, project_id, parent_id, name, groove_json, pins_json, change, generator, audio_sha256, created_at";

/// Keeps a version: the editable pattern, pins, parent, generator version and the digest of its rendered audio.
pub fn keep(db: &Db, project_id: Option<&str>, parent_id: Option<&str>, g: &Groove, pins: &[Lane], name: &str, change: &str) -> Result<Take> {
    validate(g)?;
    if let Some(p) = parent_id { get(db, p)?; }
    let name: String = crate::talk::clean_style(name).chars().take(80).collect();
    let digest = sha256_bytes(&render(g, 1).iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>());
    let id = new_id();
    db.conn.execute(&format!("INSERT INTO groove_takes({COLS}) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)"),
                    params![id, project_id, parent_id, name, serde_json::to_string(g)?, serde_json::to_string(pins)?, change, GENERATOR, digest, now_utc()])?;
    get(db, &id)
}

pub fn get(db: &Db, id: &str) -> Result<Take> {
    db.conn.query_row(&format!("SELECT {COLS} FROM groove_takes WHERE id=?1"), [id], row).optional()?.ok_or_else(|| HostError::not_found("sketch take"))
}

/// Takes of a project (or the project-less sketch), newest first.
pub fn list(db: &Db, project_id: Option<&str>) -> Result<Vec<Take>> {
    let mut st = db.conn.prepare(&format!("SELECT {COLS} FROM groove_takes WHERE project_id IS ?1 ORDER BY created_at DESC, rowid DESC LIMIT 200"))?;
    let v = st.query_map([project_id], row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

/// Take name from the actual change, e.g. "Bass roll · 140".
pub fn name_for(a: Option<Action>, bpm: f64) -> String {
    let what = match a {
        Some(Action::Roll) => "Bass roll", Some(Action::Space) => "Sparse bass", Some(Action::Swing) => "Hats later", Some(Action::Darken) => "Darker hats",
        Some(Action::MoveRim) => "Rim moved", Some(Action::HatBuild) => "Busy hats", Some(Action::KickBreak) => "Kick break", None => "My edit",
    };
    format!("{what} · {bpm:.0}")
}

/// Typed or spoken phrases (EN/PL) for the seven variations.
pub fn parse_phrase(text: &str) -> Option<Action> {
    let t = text.to_lowercase();
    let has = |ws: &[&str]| ws.iter().any(|w| t.contains(w));
    if has(&["roll", "movement", "ruch", "rusz", "bounce"]) { return Some(Action::Roll); }
    if has(&["space", "less bass", "fewer bass", "mniej basu", "miejsc", "too busy", "za gęsto", "za gesto"]) { return Some(Action::Space); }
    if has(&["swing", "shuffle", "swingu", "bujaj"]) { return Some(Action::Swing); }
    if has(&["darker", "darken", "softer hat", "przyciemnij", "ciemniej"]) { return Some(Action::Darken); }
    if has(&["rim", "obręcz", "obrecz", "rimshot"]) { return Some(Action::MoveRim); }
    if has(&["hats", "hi-hat", "hihat", "hi hat", "haty", "hi-haty", "talerz"]) { return Some(Action::HatBuild); }
    if has(&["drop the kick", "kick break", "no kick", "wyłącz stopę", "wylacz stope", "bez stopy", "przerwa"]) { return Some(Action::KickBreak); }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn variations_change_one_part_and_respect_pins() {
        let g = starter(140.0).unwrap();
        for a in Action::ALL {
            let b = apply(&g, a, &[]).unwrap();
            assert_ne!(b, g, "{a:?} changes the sound");
            for other in [Lane::Kick, Lane::Bass, Lane::Hats, Lane::Rim] {
                if other != a.lane() { assert_eq!(g.lane_state(other), b.lane_state(other), "{a:?} must leave {other:?} alone"); }
            }
            assert_eq!(apply(&g, a, &[a.lane()]).unwrap_err().code, "pinned");
        }
        assert_eq!(one_based(&apply(&g, Action::Roll, &[]).unwrap().bass), vec![3, 4, 7, 10, 11, 15, 16]);
        assert_eq!(one_based(&apply(&g, Action::Space, &[]).unwrap().bass), vec![3, 11]);
        assert_eq!(one_based(&apply(&g, Action::MoveRim, &[]).unwrap().rim), vec![2, 8, 12]);
        let rolled = apply(&g, Action::Roll, &[]).unwrap();
        assert_eq!(apply(&rolled, Action::Roll, &[]).unwrap_err().code, "no_change");
        assert_eq!(describe_change(&g, &rolled), "Bass on steps 3, 4, 7, 10, 11, 15, 16");
        assert!(describe_change(&g, &apply(&g, Action::Swing, &[]).unwrap()).contains("23 ms later"));
        assert_eq!(name_for(Some(Action::MoveRim), 140.0), "Rim moved · 140");
        assert!(starter(200.0).is_err() && with_tempo(&g, 89.0).is_err());
        assert_eq!(one_based(&toggle(&g, Lane::Rim, 9).unwrap().rim), vec![5, 9, 13]);
    }

    #[test]
    fn every_change_is_audible_at_every_offered_tempo() {
        let rms = |x: &[f32]| (x.iter().map(|v| (*v as f64).powi(2)).sum::<f64>() / x.len() as f64).sqrt();
        for bpm in [90.0, 110.0, 124.0, 140.0, 160.0, 180.0] {
            let g = starter(bpm).unwrap();
            let a = render(&g, 1);
            let frames = (loop_seconds(&g) * RATE as f64).round() as usize;
            assert_eq!(a.len(), frames * 2, "{bpm}: exact four-bar length");
            assert!(a.iter().all(|v| v.is_finite() && v.abs() <= 1.0));
            for act in Action::ALL {
                let b = render(&apply(&g, act, &[]).unwrap(), 1);
                let diff: Vec<f32> = a.iter().zip(&b).map(|(x, y)| x - y).collect();
                assert!(rms(&diff) > 1e-3, "{bpm} BPM {act:?}: change not audible ({})", rms(&diff));
            }
            assert_eq!(render(&g, 1), a, "deterministic");
        }
        // the kick break silences bar 3's kick region only
        let g = starter(140.0).unwrap();
        let b = render(&apply(&g, Action::KickBreak, &[]).unwrap(), 1);
        let bar = (loop_seconds(&g) / 4.0 * RATE as f64) as usize;
        let low = |x: &[f32], from: usize| rms(&x[2 * from..2 * (from + bar / 8)]);
        let a = render(&g, 1);
        assert!(low(&b, 2 * bar) < 0.5 * low(&a, 2 * bar) && (low(&b, 3 * bar) - low(&a, 3 * bar)).abs() < 1e-4);
    }

    #[test]
    fn taps_quantise_to_sixteenths_and_keep_the_raw_timing() {
        let g = starter(120.0).unwrap();          // a 16th = 125 ms
        let s = 0.125;
        // bar 1: steps 1, 4 (12 ms late), 9; bar 2: step 4 again (20 ms early) and step 12
        let taps = [0.0, 3.0 * s + 0.012, 8.0 * s, 16.0 * s + 3.0 * s - 0.020, 16.0 * s + 11.0 * s];
        let r = quantise_taps(&g, Lane::Rim, &taps, 2).unwrap();
        assert_eq!(one_based(&r.steps), vec![1, 4, 9, 12]);
        assert_eq!(r.hits[1], TapHit { bar: 1, step: 4, offset_ms: 12.0 });
        assert_eq!(r.hits[3], TapHit { bar: 2, step: 4, offset_ms: -20.0 });
        assert!((r.mean_abs_offset_ms - 6.4).abs() < 0.01, "{}", r.mean_abs_offset_ms);
        assert_eq!(r.groove.kick, g.kick, "only the tapped part changes");
        assert_eq!(r.change, "Rim on steps 1, 4, 9, 12");
        // a tap just before bar 1 (within half a 16th) counts as step 1; taps outside the two bars are ignored
        assert_eq!(one_based(&quantise_taps(&g, Lane::Rim, &[-0.05, 9.0], 2).unwrap().steps), vec![1]);
        assert!(quantise_taps(&g, Lane::Rim, &[], 2).is_err());
        assert!(quantise_taps(&g, Lane::Rim, &[10.0], 2).is_err());
        assert!(quantise_taps(&g, Lane::Rim, &vec![0.0; 65], 2).is_err());
    }

    #[test]
    fn phrases_in_english_and_polish() {
        for (t, a) in [("Make it roll", Action::Roll), ("Dodaj ruch", Action::Roll), ("more space", Action::Space), ("Mniej basu", Action::Space), ("too busy", Action::Space),
                       ("Więcej swingu", Action::Swing), ("przyciemnij", Action::Darken), ("Przesuń obręcz", Action::MoveRim), ("build the hats", Action::HatBuild),
                       ("Dodaj hi-haty", Action::HatBuild), ("drop the kick", Action::KickBreak), ("Wyłącz stopę", Action::KickBreak)] {
            assert_eq!(parse_phrase(t), Some(a), "{t}");
        }
        assert_eq!(parse_phrase("make a song"), None);
    }

    #[test]
    fn takes_keep_pattern_parent_and_digest() {
        let dir = std::env::temp_dir().join(format!("sm-groove-{}", new_id()));
        let db = Db::open(&dir).unwrap();
        let g = starter(140.0).unwrap();
        let a = keep(&db, None, None, &g, &[Lane::Kick], "Starter · 140", "starting groove").unwrap();
        let b = keep(&db, None, Some(&a.id), &apply(&g, Action::Roll, &[Lane::Kick]).unwrap(), &[Lane::Kick], &name_for(Some(Action::Roll), 140.0), "Bass on steps …").unwrap();
        assert_eq!(b.parent_id.as_deref(), Some(a.id.as_str()));
        assert_eq!(b.pins, vec![Lane::Kick]);
        assert_ne!(a.audio_sha256, b.audio_sha256);
        assert_eq!(list(&db, None).unwrap().iter().map(|t| t.id.clone()).collect::<Vec<_>>(), vec![b.id.clone(), a.id.clone()]);
        assert!(list(&db, Some("other")).unwrap().is_empty());
        assert!(keep(&db, None, Some("missing"), &g, &[], "x", "x").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
