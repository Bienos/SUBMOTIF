//! Talk: spoken or typed requests become *proposed* commands (ADR-098).
//!
//! Nothing here changes a project or spends money. A request is parsed (locally, or by a cloud model whose
//! tool call is validated by `from_tool_call`), bound to the project revision and transition that were on
//! screen when the DJ started talking, and returned as a [`Understood`] card. The UI then runs the existing
//! comparison (`landing::compare_saved`) or shows a priced draft; committing stays the user's Keep action.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::project::{self, Snapshot};
use serde::{Deserialize, Serialize};

/// Longest request text accepted (typed or transcribed).
pub const MAX_TEXT: usize = 600;
/// Longest style description forwarded to a music model.
pub const MAX_STYLE: usize = 300;
pub const BPM_RANGE: (f64, f64) = (60.0, 200.0);
pub const ALLOWED_BARS: [u32; 4] = [8, 16, 32, 64];
/// Bars of search margin requested on top of the usable span (the model's timing is only a hint).
pub const MARGIN_BARS: u32 = 8;
/// Lyria 4 returns roughly 45 s to 5 min.
pub const MODEL_SECONDS: (f64, f64) = (45.0, 300.0);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Part { Kick, Bass, Vocals, Snare, Hats, Pads, Melody }

impl Part {
    pub const ALL: [Part; 7] = [Part::Kick, Part::Bass, Part::Vocals, Part::Snare, Part::Hats, Part::Pads, Part::Melody];
    pub fn id(self) -> &'static str {
        match self { Part::Kick => "kick", Part::Bass => "bass", Part::Vocals => "vocals", Part::Snare => "snare", Part::Hats => "hats", Part::Pads => "pads", Part::Melody => "melody" }
    }
    fn from_id(s: &str) -> Option<Part> { Part::ALL.into_iter().find(|p| p.id() == s) }
    /// English and Polish word stems a DJ might use for the part.
    fn from_word(w: &str) -> Option<Part> {
        Self::from_stem(w).or_else(|| w.strip_suffix('s').and_then(Self::from_stem))
    }
    fn from_stem(w: &str) -> Option<Part> {
        Some(match w {
            "kick" | "kickdrum" | "stopa" | "stopy" | "stopę" | "stope" | "stopą" => Part::Kick,
            "bas" | "bass" | "basu" | "basy" | "basów" | "basow" | "bassline" | "sub" | "low" | "lows" => Part::Bass,
            "vocal" | "voice" | "wokal" | "wokalu" | "wokali" | "głos" | "glos" | "głosu" | "glosu" | "singing" | "śpiew" | "spiew" | "śpiewu" | "spiewu" => Part::Vocals,
            "snare" | "clap" | "werbel" | "werbla" | "werbli" | "klaskanie" => Part::Snare,
            "hat" | "hihat" | "hi" | "ride" | "hatów" | "hatow" | "talerz" | "talerzy" => Part::Hats,
            "pad" | "pady" | "padów" | "padow" | "chord" | "akord" | "akordów" | "akordow" => Part::Pads,
            "melody" | "melodia" | "melodii" | "lead" | "synth" | "syntezator" => Part::Melody,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    /// An instrumental DJ tool (the default).
    #[default]
    Instrumental,
    /// A song with vocals. Not a DJ tool; offered because the model can sing (the mic recording is never sent as music).
    Song,
}

/// What a new take should be. Units are explicit: bars of 4/4 and beats per minute.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MusicBrief {
    pub kind: Kind,
    pub bpm: f64,
    pub bars: u32,
    pub style: String,
    pub exclude: Vec<Part>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Command {
    /// Compare the selected bass exchange with the outgoing lows leaving `advance_beats` earlier (4 or 8). Local, free.
    PreviewLowExit { advance_beats: u32 },
    /// Draft a new take. Spending needs a separate quote and an explicit authorisation.
    DraftMusic { brief: MusicBrief },
    /// Ask the DJ for the missing detail.
    Clarify { question: String },
    /// Audition a saved generated take as a layer over the selected track (with vs without). Keep is a separate press.
    /// `take_asset_id` is filled by the host (the most recent saved take) when the request names none.
    PreviewTakeLayer { take_asset_id: Option<String>, #[serde(default)] near_end: bool, #[serde(default)] placement_id: Option<String> },
    /// Open a lesson that explains what was just compared (local).
    ShowLesson { lesson: String },
    /// Draft a paid edit of an editable take (a new version; the original stays). `take_id` (a music job) is filled
    /// by the host with the most recent editable take when the request names none.
    EditTake { instruction: String, take_id: Option<String> },
    /// Compare the selected track's solo part with a high-shelf change: −6 dB darker or +3 dB brighter. Local, free.
    PreviewTone { delta_db: f64 },
    /// Ask the DJ to pick one of a few local, free actions (buttons); anything else they can say or type.
    Choose { question: String, options: Vec<Command> },
    /// One reversible change to the open groove sketch (local, free; never a paid request).
    TryGroove { change: crate::groove::Action, #[serde(default)] replace: bool },
    /// Find replacements for the selected track ranked by how well they build, make space or hold (ADR-115).
    /// Local, free; options are listed and nothing changes until one is applied. `placement_id` is filled by the host.
    RepairIntent { intent: crate::chapters::Intent, #[serde(default)] placement_id: Option<String> },
    /// Stop the audition and drop the draft. Never changes the project.
    Stop,
}

/// The screen state pinned when the DJ pressed Talk (or submitted text).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Pin {
    pub project_id: String,
    pub revision_id: String,
    pub placement_id: Option<String>,
    pub turn: u64,
    /// The groove sketch is open (ADR-111): its pinned parts, so a request for a pinned part becomes a question.
    #[serde(default)]
    pub sketch: Option<SketchCtx>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SketchCtx { pub pins: Vec<crate::groove::Lane> }

#[derive(Debug, Clone, Serialize)]
pub struct Understood {
    pub turn: u64,
    pub pin: Pin,
    pub command: Command,
    /// Plain sentence: what the app understood and what will happen next.
    pub summary: String,
    /// "typed" (local grammar), "spoken_local" or the cloud model id that proposed the tool call.
    pub source: String,
    /// The text the decision was based on (typed, or the model's transcript when it returns one).
    pub heard: String,
}

// ------------------------------------------------------------------ tokenising and numbers

fn tokens(text: &str) -> Vec<String> {
    text.to_lowercase().split(|c: char| !(c.is_alphanumeric())).filter(|t| !t.is_empty()).map(str::to_string).collect()
}

fn unit_word(w: &str) -> Option<u32> {
    match w {
        "one" | "a" | "an" | "single" | "jeden" | "jedna" | "jednego" => Some(1),
        "two" | "dwa" | "dwie" | "dwóch" | "dwoch" | "couple" => Some(2),
        "three" | "trzy" | "trzech" => Some(3),
        "four" | "cztery" | "czterech" => Some(4),
        "five" | "pięć" | "piec" => Some(5),
        "six" | "sześć" | "szesc" => Some(6),
        "seven" | "siedem" => Some(7),
        "eight" | "osiem" | "ośmiu" | "osmiu" => Some(8),
        "nine" | "dziewięć" | "dziewiec" => Some(9),
        _ => None,
    }
}

fn teen_or_tens(w: &str) -> Option<(u32, bool)> {
    // (value, can_take_unit)
    match w {
        "ten" | "dziesięć" | "dziesiec" => Some((10, false)),
        "twelve" | "dwanaście" | "dwanascie" => Some((12, false)),
        "sixteen" | "szesnaście" | "szesnascie" => Some((16, false)),
        "twenty" | "dwadzieścia" | "dwadziescia" => Some((20, true)),
        "thirty" | "trzydzieści" | "trzydziesci" => Some((30, true)),
        "forty" | "czterdzieści" | "czterdziesci" => Some((40, true)),
        "sixty" | "sześćdziesiąt" | "szescdziesiat" => Some((60, true)),
        _ => None,
    }
}

/// Number starting at token `i`: digits or English/Polish words up to 69. Returns (value, tokens used).
fn number_at(t: &[String], i: usize) -> Option<(f64, usize)> {
    let w = t.get(i)?;
    if let Ok(n) = w.parse::<f64>() { return Some((n, 1)); }
    if let Some((v, compound)) = teen_or_tens(w) {
        if compound { if let Some(u) = t.get(i + 1).and_then(|x| unit_word(x)) { return Some(((v + u) as f64, 2)); } }
        return Some((v as f64, 1));
    }
    unit_word(w).map(|u| (u as f64, 1))
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Unit { Beat, Bar }
fn unit(w: &str) -> Option<Unit> {
    match w {
        "beat" | "beats" | "bit" | "bity" | "bitów" | "bitow" | "uderzenie" | "uderzenia" | "uderzeń" | "uderzen" | "miara" | "miary" => Some(Unit::Beat),
        "bar" | "bars" | "takt" | "takty" | "taktów" | "taktow" | "taktu" | "measure" | "measures" => Some(Unit::Bar),
        _ => None,
    }
}

/// Every "<number> <unit>" (or a bare unit, meaning one) in the text.
fn quantities(t: &[String]) -> Vec<(f64, Unit)> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < t.len() {
        if let Some((n, used)) = number_at(t, i) {
            if let Some(u) = t.get(i + used).and_then(|w| unit(w)) { out.push((n, u)); i += used + 1; continue; }
        }
        if let Some(u) = unit(&t[i]) {
            // "a bar earlier" / "o takt wcześniej" — a bare unit counts as one
            let prev_is_number = i > 0 && number_at(t, i - 1).is_some();
            if !prev_is_number { out.push((1.0, u)); }
        }
        i += 1;
    }
    out
}

fn has_any(t: &[String], words: &[&str]) -> bool { t.iter().any(|w| words.contains(&w.as_str())) }
fn has_prefix(t: &[String], prefixes: &[&str]) -> bool { t.iter().any(|w| prefixes.iter().any(|p| w.starts_with(p))) }

/// Beats per 4/4 bar. The project's sets are 4/4 (planner grid); other meters are rejected upstream.
pub const BEATS_PER_BAR: u32 = 4;

/// Converts an amount with an explicit unit to beats and checks it is one of the comparisons the app can render.
pub fn advance_beats(amount: f64, unit_is_bars: bool) -> std::result::Result<u32, String> {
    if !(amount.is_finite() && amount > 0.0 && amount.fract() == 0.0) { return Err("Say a whole number of beats or bars.".into()); }
    let beats = if unit_is_bars { amount * BEATS_PER_BAR as f64 } else { amount };
    match beats as u32 {
        4 | 8 => Ok(beats as u32),
        b => Err(format!("I can compare the lows leaving 1 bar (4 beats) or 2 bars (8 beats) earlier; you asked for {b} beat{}.", if b == 1 { "" } else { "s" })),
    }
}

// ------------------------------------------------------------------ local grammar (English and Polish)

const STOP: &[&str] = &["stop", "cancel", "abort", "anuluj", "przestań", "przestan", "zatrzymaj", "stój", "stoj", "nevermind"];
const EARLIER: &[&str] = &["earlier", "sooner", "before", "wcześniej", "wczesniej", "szybciej"];
const LOW: &[&str] = &["bass", "bas", "basy", "basu", "basów", "basow", "low", "lows", "dół", "dol", "doły", "doly", "dołu", "dolu", "sub", "lowend"];
const MAKE: &[&str] = &["make", "give", "generate", "create", "compose", "write", "zrób", "zrob", "wygeneruj", "stwórz", "stworz", "daj", "skomponuj", "napisz"];
const MUSIC_NOUN: &[&str] = &["track", "loop", "tool", "groove", "beat", "song", "instrumental", "percussion", "drums", "numer", "utwór", "utwor", "pętla", "petla", "pętlę", "petle", "piosenka", "piosenkę", "piosenke", "perkusja", "perkusję", "perkusje", "bit", "rytm", "techno", "house", "hardgroove"];
const TONE: &[&str] = &["darker", "brighter", "warmer", "harder", "softer", "ciemniej", "ciemniejszy", "jaśniej", "jasniej", "mocniej", "łagodniej", "lagodniej", "cieplej"];
const WITHOUT: &[&str] = &["no", "without", "minus", "bez", "nie"];

/// Parses a typed (or locally transcribed) request. `project_bpm` fills a missing tempo for new takes.
pub fn parse_local(text: &str, project_bpm: Option<f64>) -> Command { parse_local_in(text, project_bpm, false) }

/// As `parse_local`; with the groove sketch open, its phrases ("make it roll", "dodaj ruch", "too busy", "darker") mean
/// sketch changes first.
pub fn parse_local_in(text: &str, project_bpm: Option<f64>, sketch: bool) -> Command {
    if sketch {
        let t = tokens(text);
        // "No, the hats" / "Nie, hi-haty": a correction goes back to A before trying the new change
        let correction = matches!(t.first().map(|w| w.as_str()), Some("no" | "nie" | "not" | "actually" | "właściwie" | "wlasciwie"));
        if !has_any(&t, STOP) { if let Some(a) = crate::groove::parse_phrase(text) { return Command::TryGroove { change: a, replace: correction }; } }
    }
    parse_set(text, project_bpm)
}

fn parse_set(text: &str, project_bpm: Option<f64>) -> Command {
    let t = tokens(text);
    if t.is_empty() { return Command::Clarify { question: "I didn't catch anything. Say what the mix or a new take should do.".into() }; }
    let lowered = t.join(" ");
    if has_any(&t, STOP) || lowered.contains("keep the original") || lowered.contains("zostaw oryginał") || lowered.contains("zostaw oryginal") {
        return Command::Stop;
    }
    let low = has_any(&t, LOW);
    let earlier = has_any(&t, EARLIER);
    let make = has_any(&t, MAKE);
    let q = quantities(&t);

    if low && earlier && !make {
        return match q.first() {
            None => Command::Clarify { question: "How much earlier should the outgoing lows leave: 1 bar (4 beats) or 2 bars (8 beats)?".into() },
            Some(&(n, u)) => match advance_beats(n, u == Unit::Bar) {
                Ok(b) => Command::PreviewLowExit { advance_beats: b },
                Err(e) => Command::Clarify { question: e },
            },
        };
    }

    // tone: a local marker ("in the mix", "w miksie", "this track") means the existing mix, even after "make"
    let darker = has_any(&t, &["darker", "warmer", "ciemniej", "ciemniejszy", "ciemniejsze", "cieplej"]) || lowered.contains("less high") || lowered.contains("cut the high") || lowered.contains("mniej góry") || lowered.contains("mniej gory");
    let brighter = has_any(&t, &["brighter", "jaśniej", "jasniej", "jaśniejszy", "jasniejszy"]) || lowered.contains("more high") || lowered.contains("więcej góry") || lowered.contains("wiecej gory");
    let tone_cmd = (darker != brighter).then(|| Command::PreviewTone { delta_db: if darker { crate::tone::DARKER_DB } else { crate::tone::BRIGHTER_DB } });
    let local = has_any(&t, &["locally", "lokalnie", "eq", "mix", "miksie", "miks"]) || lowered.contains("this track") || lowered.contains("ten numer") || lowered.contains("ten utwór") || lowered.contains("ten utwor");
    if let (Some(c), true) = (&tone_cmd, local) { return c.clone(); }

    // chapter intent for the selected stretch (ADR-115); "make a track that builds" stays a music request
    let musical_req = make && (has_any(&t, MUSIC_NOUN) || has_prefix(&t, &["piosenk", "perkusj", "instrumental"]));
    if !musical_req {
        let has = |ps: &[&str]| ps.iter().any(|p| lowered.contains(p));
        let intent = if has(&["let it build", "should build", "make it build", "more tension", "build up", "build here", "keep building", "więcej napięcia", "wiecej napiecia", "niech narasta", "niech się buduje", "niech sie buduje", "budowanie"]) { Some(crate::chapters::Intent::Build) }
            else if has(&["more space", "give it space", "make space", "let it breathe", "zrób miejsce", "zrob miejsce", "więcej przestrzeni", "wiecej przestrzeni", "niech oddycha", "daj oddech"]) { Some(crate::chapters::Intent::Space) }
            else if has(&["hold it", "keep it steady", "hold the energy", "hold here", "stay steady", "utrzymaj", "trzymaj energię", "trzymaj energie", "trzymaj poziom"]) { Some(crate::chapters::Intent::Hold) }
            else { None };
        if let Some(intent) = intent { return Command::RepairIntent { intent, placement_id: None }; }
    }

    let layer_word = has_prefix(&t, &["layer", "warstw", "nałóż", "naloz", "nałoż"]);
    let under = has_any(&t, &["under", "beneath", "pod", "underneath"]);
    let take_word = has_prefix(&t, &["take", "generat", "wygenerowan", "nagrani"]) || has_any(&t, &["it", "this", "to", "go", "ją", "ja"]);
    // "give/daj" also means "put": only clear creation verbs turn a layering request into new music
    let create = make && !t.iter().all(|w| !MAKE.contains(&w.as_str()) || ["give", "daj"].contains(&w.as_str()));
    let back = has_any(&t, &["back", "again", "powtórz", "powtorz", "wróć", "wroc", "ponownie", "jeszcze"]);
    let end = has_prefix(&t, &["end", "ending", "outro", "koń", "kon", "finał", "final"]);
    if !create && back && end && (take_word || has_prefix(&t, &["pattern", "wzór", "wzor", "motyw", "rytm"])) {
        return Command::PreviewTakeLayer { take_asset_id: None, near_end: true, placement_id: None };
    }
    if !create && (layer_word || (under && take_word)) {
        return Command::PreviewTakeLayer { take_asset_id: None, near_end: false, placement_id: None };
    }
    if lowered.contains("what that means") || lowered.contains("what does that mean") || lowered.contains("co to znaczy") || lowered.contains("wytłumacz") || lowered.contains("wytlumacz") || lowered.contains("explain") {
        return Command::ShowLesson { lesson: "return".into() };
    }
    // edits of a generated take: an edit verb plus a time window ("0:32") or an explicit mention of the take
    let edit_verb = has_prefix(&t, &["replace", "swap", "remove", "add", "extend", "prepend", "change", "mute", "zamie", "usu", "dodaj", "przedłuż", "przedluz", "wydłuż", "wydluz", "zmie", "wycisz"]);
    let names_take = has_prefix(&t, &["take", "nagrani", "wygenerowan"]) || has_timestamp(text);
    if !create && edit_verb && names_take {
        return Command::EditTake { instruction: clean_style(text), take_id: None };
    }

    let numbers: Vec<(usize, f64)> = (0..t.len()).filter_map(|i| number_at(&t, i).map(|(n, _)| (i, n))).collect();
    let bpm_explicit = numbers.iter().find(|(i, _)| t.get(i + 1).is_some_and(|w| w == "bpm") || (*i > 0 && t[i - 1] == "bpm"))
        .or_else(|| numbers.iter().find(|(i, n)| *n >= BPM_RANGE.0 && *n <= BPM_RANGE.1 && !t.get(i + 1).is_some_and(|w| unit(w).is_some())))
        .map(|&(_, n)| n);
    let bars = q.iter().find(|(_, u)| *u == Unit::Bar).map(|&(n, _)| n);
    let musical = has_any(&t, MUSIC_NOUN) || has_prefix(&t, &["piosenk", "perkusj", "instrumental"]);

    if make && (musical || bars.is_some() || bpm_explicit.is_some()) {
        let mut exclude = Vec::new();
        let mut i = 0;
        while i < t.len() {
            if WITHOUT.contains(&t[i].as_str()) {
                let mut j = i + 1;
                while j < t.len() {
                    if let Some(p) = Part::from_word(&t[j]) { if !exclude.contains(&p) { exclude.push(p); } j += 1; continue; }
                    if ["and", "or", "i", "ani", "lub", "albo", "the", "any"].contains(&t[j].as_str()) { j += 1; continue; }
                    break;
                }
                i = j;
            } else { i += 1; }
        }
        let wants_voice = has_prefix(&t, &["vocal", "sing", "wokal", "śpiew", "spiew", "lyric", "tekst"]) || has_prefix(&t, &["piosenk"]) || t.iter().any(|w| w == "song" || w == "songs");
        let kind = if wants_voice && !exclude.contains(&Part::Vocals) { Kind::Song } else { Kind::Instrumental };
        let bpm = match bpm_explicit.or(project_bpm) {
            Some(b) => b,
            None => return Command::Clarify { question: "What tempo should the new take be, in BPM?".into() },
        };
        let bars = bars.unwrap_or(32.0);
        let brief = MusicBrief { kind, bpm, bars: bars as u32, style: clean_style(text), exclude };
        return match check_brief(&brief) { Ok(()) => Command::DraftMusic { brief }, Err(e) => Command::Clarify { question: e.message } };
    }

    if let Some(tone) = &tone_cmd {
        return Command::Choose { question: "Change this mix (the selected track's solo part, nothing generated), or make a new take with that character? For a new take, describe it with bars and tempo. The current version stays either way.".into(), options: vec![tone.clone()] };
    }
    if has_any(&t, TONE) {
        return Command::Clarify { question: "Should I change this mix locally, or draft a new take with that character? The current version stays either way.".into() };
    }
    if low {
        return Command::Clarify { question: "Do you want the outgoing lows to leave earlier? Say “1 bar earlier” or “2 bars earlier”.".into() };
    }
    Command::Clarify { question: UNRECOGNISED.into() }
}

const UNRECOGNISED: &str = "I can compare an earlier bass exit on the selected transition, or draft a new take (say the bars, BPM and style). What should happen?";

/// True when the local grammar found no request at all (a cloud model may then be asked, if the user allows it).
pub fn is_unrecognised(c: &Command) -> bool { matches!(c, Command::Clarify { question } if question == UNRECOGNISED) }

fn has_timestamp(text: &str) -> bool {
    let b = text.as_bytes();
    (1..b.len().saturating_sub(2)).any(|i| b[i] == b':' && b[i - 1].is_ascii_digit() && b[i + 1].is_ascii_digit() && b[i + 2].is_ascii_digit())
}

/// Keeps the DJ's description readable for a music model: one line, no control characters, bounded.
pub fn clean_style(text: &str) -> String {
    let one_line: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let collapsed = one_line.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(MAX_STYLE).collect()
}

pub fn check_brief(b: &MusicBrief) -> Result<()> {
    if !(b.bpm.is_finite() && b.bpm >= BPM_RANGE.0 && b.bpm <= BPM_RANGE.1) {
        return Err(HostError::invalid(format!("Tempo must be between {} and {} BPM.", BPM_RANGE.0, BPM_RANGE.1)));
    }
    if !ALLOWED_BARS.contains(&b.bars) { return Err(HostError::invalid("A new take can be 8, 16, 32 or 64 bars long.")); }
    if b.style.trim().is_empty() { return Err(HostError::invalid("Describe the style of the new take.")); }
    if b.style.chars().count() > MAX_STYLE || b.style.chars().any(char::is_control) { return Err(HostError::invalid("style description too long or malformed")); }
    if b.kind == Kind::Song && b.exclude.contains(&Part::Vocals) { return Err(HostError::invalid("A song with vocals cannot exclude vocals.")); }
    let secs = requested_seconds(b);
    if secs > MODEL_SECONDS.1 { return Err(HostError::invalid(format!("{} bars at {:.0} BPM needs about {:.0} s with margin; the music model returns at most about 5 minutes.", b.bars, b.bpm, secs))); }
    Ok(())
}

/// Seconds of one bar of 4/4.
pub fn bar_seconds(bpm: f64) -> f64 { 60.0 / bpm * BEATS_PER_BAR as f64 }
/// Seconds to ask the model for: usable bars plus a search margin, at least the model's minimum.
pub fn requested_seconds(b: &MusicBrief) -> f64 { ((b.bars + MARGIN_BARS) as f64 * bar_seconds(b.bpm)).max(MODEL_SECONDS.0).round() }

/// The exact text sent to the music model. Structured fields come first; the DJ's words are quoted as a description.
pub fn music_prompt(b: &MusicBrief) -> String {
    let secs = requested_seconds(b);
    let mut ex: Vec<&str> = b.exclude.iter().map(|p| match p { Part::Hats => "hi-hats", Part::Kick => "kick drum", x => x.id() }).collect();
    let head = match b.kind {
        Kind::Instrumental => { if !ex.contains(&"vocals") { ex.push("vocals"); } format!("Create an original instrumental DJ tool, about {secs:.0} seconds at {:.0} BPM in 4/4.", b.bpm) }
        Kind::Song => format!("Create an original song with vocals, about {secs:.0} seconds at {:.0} BPM in 4/4.", b.bpm),
    };
    let without = if ex.is_empty() { String::new() } else { format!(" No {}.", join_or(&ex)) };
    format!("{head} Style: \"{}\".{without} Keep {} consecutive usable bars with a steady tempo and clear phrase boundaries every 8 bars.", b.style.replace('"', "'"), b.bars)
}

fn join_or(v: &[&str]) -> String {
    match v.len() { 0 => String::new(), 1 => v[0].into(), _ => format!("{} or {}", v[..v.len() - 1].join(", "), v[v.len() - 1]) }
}

// ------------------------------------------------------------------ cloud tool calls

/// Tool names a cloud language model may propose. Anything else is rejected.
pub const TOOLS: [&str; 10] = ["preview_low_exit", "draft_music", "ask_dj", "stop", "preview_take_layer", "edit_take", "preview_tone", "show_lesson", "try_groove", "repair_section"];

fn only_keys(args: &serde_json::Value, allowed: &[&str]) -> Result<serde_json::Map<String, serde_json::Value>> {
    let o = match args { serde_json::Value::Null => serde_json::Map::new(), serde_json::Value::Object(o) => o.clone(), _ => return Err(HostError::invalid("tool arguments must be an object")) };
    if let Some(k) = o.keys().find(|k| !allowed.contains(&k.as_str())) { return Err(HostError::invalid(format!("unexpected argument '{k}'"))); }
    Ok(o)
}

/// Strictly validates one proposed tool call. Units are converted here, never by the model.
pub fn from_tool_call(name: &str, args: &serde_json::Value, project_bpm: Option<f64>) -> Result<Command> {
    match name {
        "preview_low_exit" => {
            let o = only_keys(args, &["amount", "unit"])?;
            let amount = o.get("amount").and_then(|v| v.as_f64()).ok_or_else(|| HostError::invalid("amount must be a number"))?;
            let is_bars = match o.get("unit").and_then(|v| v.as_str()) { Some("bars") => true, Some("beats") => false, _ => return Err(HostError::invalid("unit must be 'beats' or 'bars'")) };
            Ok(match advance_beats(amount, is_bars) { Ok(b) => Command::PreviewLowExit { advance_beats: b }, Err(q) => Command::Clarify { question: q } })
        }
        "draft_music" => {
            let o = only_keys(args, &["kind", "bpm", "bars", "style", "exclude"])?;
            let kind = match o.get("kind").and_then(|v| v.as_str()).unwrap_or("instrumental") { "instrumental" => Kind::Instrumental, "song" => Kind::Song, _ => return Err(HostError::invalid("kind must be 'instrumental' or 'song'")) };
            let bpm = match o.get("bpm") { Some(v) => v.as_f64().ok_or_else(|| HostError::invalid("bpm must be a number"))?, None => match project_bpm { Some(b) => b, None => return Ok(Command::Clarify { question: "What tempo should the new take be, in BPM?".into() }) } };
            let bars = match o.get("bars") { Some(v) => v.as_u64().filter(|b| *b <= 1024).ok_or_else(|| HostError::invalid("bars must be a whole number"))? as u32, None => 32 };
            let style = o.get("style").and_then(|v| v.as_str()).ok_or_else(|| HostError::invalid("style must be text"))?;
            let mut exclude = Vec::new();
            for v in o.get("exclude").and_then(|v| v.as_array()).cloned().unwrap_or_default() {
                let p = v.as_str().and_then(Part::from_id).ok_or_else(|| HostError::invalid("exclude lists unknown parts"))?;
                if !exclude.contains(&p) { exclude.push(p); }
            }
            let brief = MusicBrief { kind, bpm, bars, style: clean_style(style), exclude };
            check_brief(&brief)?;
            Ok(Command::DraftMusic { brief })
        }
        "ask_dj" => {
            let o = only_keys(args, &["question"])?;
            let q = o.get("question").and_then(|v| v.as_str()).map(clean_style).filter(|q| !q.is_empty()).ok_or_else(|| HostError::invalid("question must be text"))?;
            Ok(Command::Clarify { question: q })
        }
        "stop" => { only_keys(args, &[])?; Ok(Command::Stop) }
        "try_groove" => {
            let o = only_keys(args, &["action"])?;
            let a = o.get("action").and_then(|v| v.as_str()).and_then(crate::groove::Action::from_id).ok_or_else(|| HostError::invalid("unknown groove action"))?;
            Ok(Command::TryGroove { change: a, replace: false })
        }
        "repair_section" => {
            let o = only_keys(args, &["intent"])?;
            let intent = match o.get("intent").and_then(|v| v.as_str()) {
                Some("build") => crate::chapters::Intent::Build, Some("space") => crate::chapters::Intent::Space, Some("hold") => crate::chapters::Intent::Hold,
                _ => return Err(HostError::invalid("intent must be 'build', 'space' or 'hold'")),
            };
            Ok(Command::RepairIntent { intent, placement_id: None })
        }
        "preview_tone" => {
            let o = only_keys(args, &["direction"])?;
            match o.get("direction").and_then(|v| v.as_str()) {
                Some("darker") => Ok(Command::PreviewTone { delta_db: crate::tone::DARKER_DB }),
                Some("brighter") => Ok(Command::PreviewTone { delta_db: crate::tone::BRIGHTER_DB }),
                _ => Err(HostError::invalid("direction must be 'darker' or 'brighter'")),
            }
        }
        "preview_take_layer" => {
            let o = only_keys(args, &["near_end"])?;
            Ok(Command::PreviewTakeLayer { take_asset_id: None, near_end: o.get("near_end").and_then(|v| v.as_bool()).unwrap_or(false), placement_id: None })
        }
        "show_lesson" => { only_keys(args, &[])?; Ok(Command::ShowLesson { lesson: "return".into() }) }
        "edit_take" => {
            let o = only_keys(args, &["instruction"])?;
            let i = o.get("instruction").and_then(|v| v.as_str()).map(clean_style).filter(|q| !q.is_empty()).ok_or_else(|| HostError::invalid("instruction must be text"))?;
            Ok(Command::EditTake { instruction: i, take_id: None })
        }
        _ => Err(HostError::invalid(format!("unsupported operation '{}'", name.chars().take(40).collect::<String>()))),
    }
}

/// JSON-schema function declarations matching `from_tool_call` (used by cloud adapters).
pub fn tool_declarations() -> serde_json::Value {
    let parts: Vec<&str> = Part::ALL.iter().map(|p| p.id()).collect();
    let mut d = serde_json::json!([
        { "name": "preview_low_exit", "description": "On the selected transition, compare the outgoing track's low end leaving earlier than scheduled. Use the DJ's own number and unit; do not convert bars to beats.",
          "parameters": { "type": "object", "properties": {
              "amount": { "type": "number", "description": "How much earlier, as said by the DJ" },
              "unit": { "type": "string", "enum": ["beats", "bars"] } }, "required": ["amount", "unit"] } },
        { "name": "draft_music", "description": "Draft a NEW piece of music to be generated after the DJ approves the price. Only when the DJ clearly asks for new music.",
          "parameters": { "type": "object", "properties": {
              "kind": { "type": "string", "enum": ["instrumental", "song"], "description": "song only when the DJ asks for vocals or singing" },
              "bpm": { "type": "number" }, "bars": { "type": "integer", "enum": ALLOWED_BARS },
              "style": { "type": "string", "description": "The DJ's description of the sound, in their words, max 300 characters" },
              "exclude": { "type": "array", "items": { "type": "string", "enum": parts } } }, "required": ["style"] } },
        { "name": "ask_dj", "description": "Ask one short question when the request is ambiguous (for example 'make it darker': change this mix or generate a new take?).",
          "parameters": { "type": "object", "properties": { "question": { "type": "string" } }, "required": ["question"] } },
        { "name": "stop", "description": "The DJ says stop, cancel or keep the original.", "parameters": { "type": "object", "properties": {} } },
        { "name": "preview_take_layer", "description": "Audition the generated take the DJ already has (the one in the set, else the latest saved) as an extra layer over the selected track, or near the end of the set when the DJ says to bring it back at the end. Not for making new music.",
          "parameters": { "type": "object", "properties": { "near_end": { "type": "boolean" } } } },
        { "name": "show_lesson", "description": "The DJ asks what the last comparison means or wants it explained.", "parameters": { "type": "object", "properties": {} } },
        { "name": "try_groove", "description": "Only while the four-bar groove sketch is open: one reversible change to it. roll = bass pickups, space = fewer bass notes (also for 'too busy'), swing = hats later, darken = softer hats, move_rim, hat_build = more hats, kick_break = kick rests in bar 3. Never a new song.",
          "parameters": { "type": "object", "properties": { "action": { "type": "string", "enum": ["roll", "space", "swing", "darken", "move_rim", "hat_build", "kick_break"] } }, "required": ["action"] } },
        { "name": "edit_take", "description": "Change part of the DJ's latest generated take (replace, remove or add one instrument in a time window, extend or prepend a section). Only for an existing take, never for the set's mix.",
          "parameters": { "type": "object", "properties": { "instruction": { "type": "string", "description": "The edit in the DJ's words, with any times as M:SS, max 300 characters" } }, "required": ["instruction"] } },
        { "name": "preview_tone", "description": "Change the selected track in the existing mix: darker (less high end) or brighter. Only when the DJ clearly means this mix; if unclear whether they want new music, use ask_dj.",
          "parameters": { "type": "object", "properties": { "direction": { "type": "string", "enum": ["darker", "brighter"] } }, "required": ["direction"] } },
        { "name": "repair_section", "description": "Find other tracks from the DJ's library for the selected place in the set, ranked by whether that stretch builds, makes space or holds steady. Only for the existing set, never for new music.",
          "parameters": { "type": "object", "properties": { "intent": { "type": "string", "enum": ["build", "space", "hold"] } }, "required": ["intent"] } }
    ]);
    // every call also carries what the model heard; the host removes it before validating the arguments
    for t in d.as_array_mut().unwrap() {
        t["parameters"]["properties"]["transcript"] = serde_json::json!({ "type": "string", "description": "Exactly what the DJ said, in their language" });
        let req = t["parameters"]["required"].as_array().cloned().unwrap_or_default();
        t["parameters"]["required"] = serde_json::Value::Array([req, vec![serde_json::json!("transcript")]].concat());
    }
    d
}

// ------------------------------------------------------------------ binding to the screen

/// Head snapshot if the pinned revision is still current, and the pinned placement still exists.
pub fn check_pin(db: &Db, pin: &Pin) -> Result<Snapshot> {
    let (rev, snap) = project::head(db, &pin.project_id)?;
    if rev != pin.revision_id { return Err(HostError::conflict("The set changed while you were talking; this request was dropped. Say it again.")); }
    if let Some(p) = &pin.placement_id {
        if !snap.placements.iter().any(|x| &x.id == p) { return Err(HostError::conflict("The selected transition is no longer in the set; this request was dropped.")); }
    }
    Ok(snap)
}

/// Binds a command to the pinned screen state; transition commands are checked against the real set.
pub fn resolve(db: &Db, pin: Pin, command: Command, source: &str, heard: &str) -> Result<Understood> {
    let snap = check_pin(db, &pin)?;
    let command = match command {
        Command::PreviewLowExit { advance_beats } => match &pin.placement_id {
            None => Command::Clarify { question: "Select a transition in the set first, then ask again.".into() },
            Some(pid) => match crate::landing::edit_saved(&snap, pid, advance_beats) {
                Ok(_) => Command::PreviewLowExit { advance_beats },
                Err(e) => Command::Clarify { question: format!("That comparison isn't possible on this transition: {}", e.message) },
            },
        },
        Command::PreviewTakeLayer { take_asset_id, near_end, .. } => {
            // "that pattern": the take already in the set, else the latest saved one
            let take = take_asset_id.or_else(|| snap.layers.iter().rev().find(|l| l.kind == "take").map(|l| l.asset_id.clone())).or_else(|| latest_saved_take(db));
            match (near_end, &pin.placement_id, take) {
                (_, _, None) => Command::Clarify { question: "There is no saved take yet. Generate one and press Save to crate, then ask again.".into() },
                (true, _, Some(id)) => {
                    let models = crate::features::TrackModel::load_all_ready(db).unwrap_or_default();
                    match crate::take_layer::near_end(&snap, &models, &id) {
                        Ok(p) => Command::PreviewTakeLayer { take_asset_id: Some(id), near_end: true, placement_id: Some(p) },
                        Err(e) => Command::Clarify { question: format!("The take doesn't fit near the end: {}", e.message) },
                    }
                }
                (false, None, _) => Command::Clarify { question: "Select the track the take should play over, then ask again.".into() },
                (false, Some(p), Some(id)) => Command::PreviewTakeLayer { take_asset_id: Some(id), near_end: false, placement_id: Some(p.clone()) },
            }
        }
        Command::PreviewTone { delta_db } => tone_or_reason(&snap, &pin, delta_db),
        Command::RepairIntent { intent, .. } => match pin.placement_id.as_ref().and_then(|p| snap.placements.iter().position(|x| &x.id == p).map(|i| (p, i))) {
            None => Command::Clarify { question: "Select the track in the set whose stretch should change, then ask again.".into() },
            Some((_, i)) if i == 0 || i + 1 >= snap.placements.len() => Command::Clarify { question: "The first and last tracks can't be replaced here: the replacement needs a fixed track before and after it. Select one in between.".into() },
            Some((_, i)) if snap.locks.iter().any(|l| l.placement_ids.iter().any(|id| snap.placements[i..=i + 1].iter().any(|p| &p.id == id))) => Command::Clarify { question: "That track or the one after it is locked. Unlock it first, then ask again.".into() },
            Some((p, _)) => Command::RepairIntent { intent, placement_id: Some(p.clone()) },
        },
        Command::TryGroove { change: action, replace } => match &pin.sketch {
            None => Command::Clarify { question: format!("“{}” changes the groove sketch. Open the sketch first, then ask again.", action.label().0) },
            Some(s) if s.pins.contains(&action.lane()) => Command::Clarify { question: "That part is pinned. Unpin it, or try another part?".into() },
            Some(_) => Command::TryGroove { change: action, replace },
        },
        Command::Choose { question, options } => {
            let ok: Vec<Command> = options.into_iter().map(|o| match o { Command::PreviewTone { delta_db } => tone_or_reason(&snap, &pin, delta_db), x => x })
                .filter(|o| matches!(o, Command::PreviewTone { .. })).collect();
            if ok.is_empty() { Command::Clarify { question: format!("{question} (Changing this mix isn't possible here: select an unlocked track with a solo part.)") } } else { Command::Choose { question, options: ok } }
        }
        Command::EditTake { instruction, take_id } => match take_id.or_else(|| latest_editable_take(db)) {
            None => Command::Clarify { question: "There is no editable take. When you generate one, tick “Keep editable” first.".into() },
            Some(id) => Command::EditTake { instruction, take_id: Some(id) },
        },
        c => c,
    };
    let summary = describe(&command);
    Ok(Understood { turn: pin.turn, pin, command, summary, source: source.into(), heard: heard.chars().take(MAX_TEXT).collect() })
}

fn tone_or_reason(snap: &Snapshot, pin: &Pin, delta_db: f64) -> Command {
    match &pin.placement_id {
        None => Command::Clarify { question: "Select the track to change, then ask again.".into() },
        Some(pid) => match crate::tone::plan(snap, pid, delta_db) {
            Ok(_) => Command::PreviewTone { delta_db },
            Err(e) => Command::Clarify { question: format!("That change isn't possible on this track: {}", e.message) },
        },
    }
}

/// A choice the user clicked: only local, free commands from a Choose card may come back from the UI.
pub fn check_choice(c: &Command) -> Result<()> {
    match c {
        Command::PreviewTone { delta_db } => crate::tone::check_delta(*delta_db),
        Command::PreviewLowExit { advance_beats } if matches!(advance_beats, 4 | 8) => Ok(()),
        Command::Stop | Command::ShowLesson { .. } => Ok(()),
        _ => Err(HostError::invalid("only a local comparison can be chosen here")),
    }
}

/// Most recent generated take that was saved to the library and has finished analysis.
pub fn latest_saved_take(db: &Db) -> Option<String> {
    db.conn.query_row("SELECT j.asset_id FROM music_jobs j JOIN assets a ON a.id = j.asset_id WHERE a.status='ready' ORDER BY j.created_at DESC LIMIT 1", [], |r| r.get(0)).ok()
}

/// Most recent editable take that Google should still keep.
pub fn latest_editable_take(db: &Db) -> Option<String> {
    let cutoff = crate::util::now_utc();
    db.conn.query_row("SELECT id, created_at FROM music_jobs WHERE status='succeeded' AND editable=1 AND provider_id IS NOT NULL ORDER BY created_at DESC LIMIT 1", [], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .ok().filter(|(id, _)| crate::music::get(db, id).ok().and_then(|j| j.editable_until).is_some_and(|u| u > cutoff)).map(|(id, _)| id)
}

pub fn describe(c: &Command) -> String {
    match c {
        Command::PreviewTone { delta_db } => format!("Compare the selected track's solo part with {} high end ({:+.0} dB high shelf, ramped over a bar). Handovers keep their EQ; nothing is saved until you press Keep.",
            if *delta_db < 0.0 { "less" } else { "more" }, delta_db),
        Command::Choose { question, .. } => question.clone(),
        Command::TryGroove { change: action, .. } => format!("Trying “{}” as version B. Only the {} changes; pinned parts stay put. Compare, then keep B or go back to A.",
            action.label().0, match action.lane() { crate::groove::Lane::Kick => "kick", crate::groove::Lane::Bass => "bass", crate::groove::Lane::Hats => "hats", crate::groove::Lane::Rim => "rim" }),
        Command::EditTake { instruction, .. } => format!("Edit your latest editable take: “{instruction}”. A new version is made only after you approve the price; the original stays."),
        Command::PreviewTakeLayer { near_end: true, .. } => "Compare the end of the set with and without your take layered over the latest track that has room. Nothing is saved until you press Keep.".into(),
        Command::PreviewTakeLayer { .. } => "Compare this part of the set with and without your take layered over the selected track. Nothing is saved until you press Keep.".into(),
        Command::ShowLesson { .. } => "Opening the Return lesson: the same idea on short original examples, where only the low exit changes.".into(),
        Command::PreviewLowExit { advance_beats } => format!("Compare the selected transition with the outgoing lows leaving {} bar{} ({advance_beats} beats) earlier. Same incoming cue; nothing is saved until you press Keep.", advance_beats / 4, if *advance_beats == 4 { "" } else { "s" }),
        Command::DraftMusic { brief } => {
            let what = match brief.kind { Kind::Instrumental => "instrumental", Kind::Song => "song with vocals" };
            let ex = if brief.exclude.is_empty() { String::new() } else { format!(", without {}", join_or(&brief.exclude.iter().map(|p| p.id()).collect::<Vec<_>>())) };
            format!("Draft a new {} bar {what} at {:.0} BPM{ex}. Nothing is generated or charged until you approve the price.", brief.bars, brief.bpm)
        }
        Command::RepairIntent { intent, .. } => format!("Find other tracks for the selected place that {}. Options are ranked on the set's chapter lanes (relative, approximate) and transition quality; nothing changes until you apply one.",
            match intent { crate::chapters::Intent::Build => "build (denser, brighter towards the end)", crate::chapters::Intent::Space => "make space (less low pulse and upper density)", crate::chapters::Intent::Hold => "hold steady", crate::chapters::Intent::Return => "bring something back" }),
        Command::Clarify { question } => question.clone(),
        Command::Stop => "Stop: the audition stops and the draft is dropped. The set is unchanged.".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn low(text: &str) -> Command { parse_local(text, None) }

    #[test]
    fn low_exit_english_and_polish() {
        for (t, b) in [("Same entry, take the bass out one bar earlier.", 4), ("bass out 2 bars earlier", 8), ("lows leave 8 beats earlier", 8),
                       ("Zostaw wejście drugiego numeru. Zdejmij dół z pierwszego dwa takty wcześniej.", 8), ("zdejmij basy o takt wcześniej", 4),
                       ("wyjmij bas cztery bity wcześniej", 4), ("take the low end out a bar earlier", 4)] {
            assert_eq!(low(t), Command::PreviewLowExit { advance_beats: b }, "{t}");
        }
    }

    #[test]
    fn chapter_intent_words_ask_for_a_ranked_repair_not_new_music() {
        use crate::chapters::Intent::*;
        for (t, i) in [("let it build here", Build), ("niech narasta", Build), ("give it more space", Space), ("zrób miejsce", Space), ("hold the energy here", Hold), ("utrzymaj poziom", Hold)] {
            assert_eq!(low(t), Command::RepairIntent { intent: i, placement_id: None }, "{t}");
        }
        assert!(matches!(low("make a track that builds at 128 bpm"), Command::DraftMusic { .. }));
    }

    #[test]
    fn two_beats_is_not_two_bars() {
        match low("bass out two beats earlier") { Command::Clarify { question } => assert!(question.contains("2 beats"), "{question}"), c => panic!("{c:?}") }
        match low("bass out three bars earlier") { Command::Clarify { question } => assert!(question.contains("12 beats")), c => panic!("{c:?}") }
        assert!(matches!(low("take the bass out earlier"), Command::Clarify { .. }));
    }

    #[test]
    fn drafts_with_units_and_exclusions() {
        let c = low("Make me 32 bars of hypnotic techno at 140 BPM. Dry metallic percussion, no bass, no kick.");
        let Command::DraftMusic { brief } = c else { panic!("{c:?}") };
        assert_eq!((brief.bars, brief.bpm, brief.kind), (32, 140.0, Kind::Instrumental));
        assert_eq!(brief.exclude, vec![Part::Bass, Part::Kick]);
        let Command::DraftMusic { brief } = low("Wygeneruj 16 taktów hardgroove 138 bpm bez stopy i basu") else { panic!() };
        assert_eq!((brief.bars, brief.bpm), (16, 138.0));
        assert_eq!(brief.exclude, vec![Part::Kick, Part::Bass]);
        // 114 vs 140 must not be confused with bars
        let Command::DraftMusic { brief } = low("give me 16 bars of rolling percussion at 114") else { panic!() };
        assert_eq!((brief.bars, brief.bpm), (16, 114.0));
        // tempo from the project when not said; clarify when unknown
        assert!(matches!(parse_local("make a dark rolling groove", Some(132.0)), Command::DraftMusic { brief } if brief.bpm == 132.0 && brief.bars == 32));
        assert!(matches!(low("make a dark rolling groove"), Command::Clarify { .. }));
    }

    #[test]
    fn song_kind_stop_and_ambiguity() {
        assert!(matches!(low("make me a song with female vocals about the night at 124 bpm"), Command::DraftMusic { brief } if brief.kind == Kind::Song));
        assert!(matches!(low("stwórz piosenkę z wokalem 120 bpm"), Command::DraftMusic { brief } if brief.kind == Kind::Song));
        assert!(matches!(low("make a track with no vocals at 128 bpm"), Command::DraftMusic { brief } if brief.kind == Kind::Instrumental));
        assert_eq!(low("Stop. Actually, keep the original."), Command::Stop);
        assert_eq!(low("anuluj"), Command::Stop);
        assert!(matches!(low("Make it darker."), Command::Choose { options, .. } if options == vec![Command::PreviewTone { delta_db: -6.0 }]));
        assert_eq!(low("make this track darker in the mix"), Command::PreviewTone { delta_db: -6.0 });
        assert_eq!(low("trochę jaśniej w miksie"), Command::PreviewTone { delta_db: 3.0 });
        assert!(matches!(low("make a darker rolling groove at 132 bpm"), Command::DraftMusic { .. }), "new music with a tempo is a draft");
        assert!(check_choice(&Command::PreviewTone { delta_db: -6.0 }).is_ok() && check_choice(&Command::DraftMusic { brief: MusicBrief { kind: Kind::Instrumental, bpm: 120.0, bars: 32, style: "x".into(), exclude: vec![] } }).is_err());
        assert!(matches!(low("do not generate anything"), Command::Clarify { .. }));
        for t in ["put the take under this track", "layer it over the next one", "nałóż wygenerowany numer pod ten", "daj to pod drugi numer"] {
            assert_eq!(low(t), Command::PreviewTakeLayer { take_asset_id: None, near_end: false, placement_id: None }, "{t}");
        }
        assert!(matches!(low("make a percussion layer at 140 bpm"), Command::DraftMusic { .. }), "making new music is not placing a take");
        for t in ["I like that pattern. Bring it back near the end.", "powtórz ten motyw pod koniec"] {
            assert!(matches!(low(t), Command::PreviewTakeLayer { near_end: true, .. }), "{t}");
        }
        assert_eq!(low("Show me what that means"), Command::ShowLesson { lesson: "return".into() });
        use crate::groove::Action as G;
        assert_eq!(parse_local_in("Dodaj ruch", None, true), Command::TryGroove { change: G::Roll, replace: false });
        assert_eq!(parse_local_in("too busy", None, true), Command::TryGroove { change: G::Space, replace: false });
        assert_eq!(parse_local_in("No, the hats", None, true), Command::TryGroove { change: G::HatBuild, replace: true }, "a correction restarts from A");
        assert_eq!(parse_local_in("make it darker", None, true), Command::TryGroove { change: G::Darken, replace: false }, "in the sketch, darker means the hats");
        assert!(matches!(parse_local_in("make it darker", None, false), Command::Choose { .. }), "in the set it stays the local/new choice");
        assert_eq!(parse_local_in("stop", None, true), Command::Stop);
        assert_eq!(from_tool_call("try_groove", &serde_json::json!({"action": "kick_break"}), None).unwrap(), Command::TryGroove { change: G::KickBreak, replace: false });
        assert!(from_tool_call("try_groove", &serde_json::json!({"action": "explode"}), None).is_err());
        for t in ["At 0:32 replace the ride with a closed hat until 0:48", "remove the shaker from the take", "zamień talerz na hi-hat od 0:32 do 0:48"] {
            assert!(matches!(low(t), Command::EditTake { ref instruction, take_id: None } if instruction == t), "{t}");
        }
        assert_eq!(low("take the bass out one bar earlier"), Command::PreviewLowExit { advance_beats: 4 }, "not an edit");
    }

    #[test]
    fn brief_limits_and_prompt() {
        let b = MusicBrief { kind: Kind::Instrumental, bpm: 140.0, bars: 32, style: "dry \"metallic\" percussion".into(), exclude: vec![Part::Kick, Part::Bass] };
        assert_eq!(requested_seconds(&b), 69.0); // 40 bars at 140 BPM = 68.57 s
        let p = music_prompt(&b);
        assert!(p.contains("about 69 seconds at 140 BPM in 4/4") && p.contains("No kick drum, bass or vocals.") && p.contains("'metallic'"), "{p}");
        assert!(check_brief(&MusicBrief { bars: 64, bpm: 60.0, ..b.clone() }).is_ok(), "72 bars at 60 BPM = 288 s fits");
        assert!(check_brief(&MusicBrief { bpm: 250.0, ..b.clone() }).is_err());
        assert!(check_brief(&MusicBrief { bars: 12, ..b.clone() }).is_err());
        assert!(check_brief(&MusicBrief { bpm: f64::NAN, ..b.clone() }).is_err());
        assert_eq!(requested_seconds(&MusicBrief { bars: 8, bpm: 174.0, ..b }), 45.0, "model minimum");
    }

    #[test]
    fn tool_calls_are_strict() {
        use serde_json::json;
        assert_eq!(from_tool_call("preview_low_exit", &json!({"amount": 2, "unit": "bars"}), None).unwrap(), Command::PreviewLowExit { advance_beats: 8 });
        assert!(matches!(from_tool_call("preview_low_exit", &json!({"amount": 2, "unit": "beats"}), None).unwrap(), Command::Clarify { .. }));
        assert!(from_tool_call("preview_low_exit", &json!({"amount": 1, "unit": "bars", "commit": true}), None).is_err(), "unexpected key");
        assert!(from_tool_call("preview_low_exit", &json!({"amount": 1, "unit": "seconds"}), None).is_err());
        assert!(from_tool_call("keep_landing", &json!({}), None).is_err(), "only proposals, never commits");
        assert!(from_tool_call("draft_music", &json!({"style": "x", "bpm": 140, "bars": 32, "exclude": ["kick", "cowbell"]}), None).is_err());
        let c = from_tool_call("draft_music", &json!({"style": "rolling\nhardgroove", "bpm": 140, "exclude": ["kick", "kick"]}), None).unwrap();
        assert!(matches!(c, Command::DraftMusic { brief } if brief.style == "rolling hardgroove" && brief.bars == 32 && brief.exclude == vec![Part::Kick]));
        assert!(matches!(from_tool_call("draft_music", &json!({"style": "x"}), None).unwrap(), Command::Clarify { .. }), "no tempo known");
        assert_eq!(from_tool_call("stop", &serde_json::Value::Null, None).unwrap(), Command::Stop);
        assert_eq!(tool_declarations().as_array().unwrap().len(), TOOLS.len());
    }

    #[test]
    fn pin_must_match_head() {
        let dir = std::env::temp_dir().join(format!("sm-talk-{}", crate::util::new_id()));
        let db = Db::open(&dir).unwrap();
        let (pid, rev) = project::create(&db, "t", 48000).unwrap();
        let pin = Pin { project_id: pid.clone(), revision_id: rev.clone(), placement_id: None, turn: 1, sketch: None };
        let u = resolve(&db, pin.clone(), Command::PreviewLowExit { advance_beats: 4 }, "typed", "x").unwrap();
        assert!(matches!(u.command, Command::Clarify { .. }), "no transition selected");
        assert_eq!(resolve(&db, Pin { revision_id: "old".into(), ..pin.clone() }, Command::Stop, "typed", "").unwrap_err().code, "conflict");
        assert!(matches!(resolve(&db, pin.clone(), Command::TryGroove { change: crate::groove::Action::Roll, replace: false }, "typed", "").unwrap().command, Command::Clarify { .. }), "sketch closed");
        let sk = Pin { sketch: Some(SketchCtx { pins: vec![crate::groove::Lane::Kick] }), ..pin.clone() };
        assert!(matches!(resolve(&db, sk.clone(), Command::TryGroove { change: crate::groove::Action::KickBreak, replace: false }, "typed", "").unwrap().command, Command::Clarify { question } if question.contains("pinned")));
        assert!(matches!(resolve(&db, sk, Command::TryGroove { change: crate::groove::Action::Roll, replace: false }, "typed", "").unwrap().command, Command::TryGroove { .. }));
        assert!(matches!(resolve(&db, pin.clone(), Command::PreviewTakeLayer { take_asset_id: None, near_end: false, placement_id: None }, "typed", "").unwrap().command, Command::Clarify { .. }), "no selection, no take");
        assert_eq!(resolve(&db, Pin { placement_id: Some("gone".into()), ..pin }, Command::Stop, "typed", "").unwrap_err().code, "conflict");
        let _ = std::fs::remove_dir_all(dir);
    }
}
