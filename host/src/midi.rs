//! MIDI input: message parsing, bindings onto the shared control registry and deck transport,
//! and MIDI learn (ADR-047). Port I/O uses midir on its own thread and only forwards parsed events
//! through a channel; nothing here runs on, or blocks, the audio callback. MIDI bytes are untrusted
//! input: anything that is not a well-formed channel Note/CC message is ignored.
use crate::error::{HostError, Result};
use crate::live::{registry, ControlDef, Transport};
use serde::{Deserialize, Serialize};
use std::sync::mpsc::Sender;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind { Cc, Note }

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct MidiEvent { pub kind: Kind, pub channel: u8, pub number: u8, pub value: u8 }

/// Channel voice Note On/Off and Control Change only. Note Off and Note On with velocity 0 both
/// become a Note event with value 0. Everything else (SysEx, clock, pitch bend, running status) is ignored.
pub fn parse(bytes: &[u8]) -> Option<MidiEvent> {
    let (&status, data) = bytes.split_first()?;
    if !(0x80..0xF0).contains(&status) || data.len() < 2 || data[0] > 0x7F || data[1] > 0x7F { return None; }
    let channel = status & 0x0F;
    match status & 0xF0 {
        0x80 => Some(MidiEvent { kind: Kind::Note, channel, number: data[0], value: 0 }),
        0x90 => Some(MidiEvent { kind: Kind::Note, channel, number: data[0], value: data[1] }),
        0xB0 => Some(MidiEvent { kind: Kind::Cc, channel, number: data[0], value: data[1] }),
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Source { pub kind: SourceKind, pub channel: u8, pub number: u8 }
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind { Cc, Note }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum DeckAction {
    PlayPause,
    /// Momentary: press = cue down, release = cue up (media-player cue button).
    Cue,
    Sync,
    Keylock,
    Master,
    Loop { beats: f64 },
    LoopExit,
    BeatJump { beats: f64 },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Target {
    /// A registry control (same ids the on-screen mixer uses).
    Control { id: String, target: u16 },
    Deck { deck: u16, #[serde(flatten)] action: DeckAction },
    /// Push-to-talk (ADR-098): press starts listening, release sends the request.
    Talk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    #[default]
    Absolute,
    /// Endless encoders: two's-complement deltas (1..63 up, 65..127 down), 1/200 of the range per step.
    Relative,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Binding { pub source: Source, pub target: Target, #[serde(default)] pub mode: Mode }

/// What the dispatcher must do; toggles are resolved against live state by the caller.
#[derive(Debug, Clone, PartialEq)]
pub enum Action {
    Control { id: String, target: u16, value: f64 },
    Transport { deck: u16, t: Transport },
    TogglePlay { deck: u16 },
    ToggleSync { deck: u16 },
    ToggleKeylock { deck: u16 },
    Learned(Binding),
    /// Push-to-talk edge; handled by the app shell (the engine is not involved).
    Talk { pressed: bool },
}

const DISCRETE: &[&str] = &["cue", "filter_assign", "xf_assign", "xf_curve", "output_mode"];

/// 7-bit CC value → control value. Bipolar controls (min < default < max, e.g. EQ, trim) put the
/// default at CC 64 so a centred knob is neutral; cutoff is logarithmic; selectors are stepped.
pub fn scale_cc(def: &ControlDef, v: u8) -> f64 {
    let v = v.min(127) as f64;
    if def.id == "filter_mode" { return [0.0, 1.0, 2.0, 4.0][((v / 128.0) * 4.0) as usize]; }
    if DISCRETE.contains(&def.id) { return (def.min + (v / 127.0) * (def.max - def.min)).round(); }
    if def.id == "filter_cutoff" { return (def.min.ln() + (v / 127.0) * (def.max.ln() - def.min.ln())).exp(); }
    if def.min < def.default && def.default < def.max {
        return if v <= 64.0 { def.min + (def.default - def.min) * v / 64.0 } else { def.default + (def.max - def.default) * (v - 64.0) / 63.0 };
    }
    def.min + (v / 127.0) * (def.max - def.min)
}

#[derive(Default)]
pub struct Mapper {
    pub bindings: Vec<Binding>,
    learn: Option<(Target, Mode)>,
}

impl Mapper {
    pub fn new(bindings: Vec<Binding>) -> Mapper { Mapper { bindings, learn: None } }

    /// Validates a target against the registry / deck range before it can be bound.
    pub fn validate(t: &Target) -> Result<()> {
        match t {
            Target::Control { id, target } => {
                let reg = registry();
                let def = reg.iter().find(|c| c.id == id).ok_or_else(|| HostError::invalid(format!("unknown control '{id}'")))?;
                let lim = match def.scope { crate::live::Scope::Channel => 4, crate::live::Scope::Filter => 2, crate::live::Scope::FxUnit => 2, crate::live::Scope::Global => 1 };
                if *target >= lim { return Err(HostError::invalid("control target out of range")); }
            }
            Target::Talk => {}
            Target::Deck { deck, action } => {
                if *deck >= 4 { return Err(HostError::invalid("deck")); }
                if let DeckAction::Loop { beats } | DeckAction::BeatJump { beats } = action {
                    if !beats.is_finite() || beats.abs() > 64.0 || *beats == 0.0 { return Err(HostError::invalid("beats")); }
                }
            }
        }
        Ok(())
    }

    /// The next Note-On (velocity > 0) or CC message binds to `target`, replacing any binding
    /// that used the same source or the same target.
    pub fn arm_learn(&mut self, target: Target, mode: Mode) -> Result<()> {
        Self::validate(&target)?;
        self.learn = Some((target, mode));
        Ok(())
    }
    pub fn cancel_learn(&mut self) { self.learn = None; }
    pub fn learning(&self) -> Option<&Target> { self.learn.as_ref().map(|l| &l.0) }

    pub fn handle(&mut self, ev: &MidiEvent, current: impl Fn(&str, u16) -> Option<f64>) -> Vec<Action> {
        let kind = match ev.kind { Kind::Cc => SourceKind::Cc, Kind::Note => SourceKind::Note };
        let source = Source { kind, channel: ev.channel, number: ev.number };
        if self.learn.is_some() && (ev.kind == Kind::Cc || ev.value > 0) {
            let (target, mode) = self.learn.take().unwrap();
            self.bindings.retain(|b| b.source != source && b.target != target);
            let b = Binding { source, target, mode };
            self.bindings.push(b.clone());
            return vec![Action::Learned(b)];
        }
        let reg = registry();
        let mut out = Vec::new();
        for b in self.bindings.iter().filter(|b| b.source == source) {
            let pressed = ev.value >= 64 || (ev.kind == Kind::Note && ev.value > 0);
            match &b.target {
                Target::Control { id, target } => {
                    let Some(def) = reg.iter().find(|c| c.id == id) else { continue };
                    let cur = current(id, *target).unwrap_or(def.default);
                    let value = match (ev.kind, b.mode) {
                        (Kind::Note, _) => {
                            if ev.value == 0 { continue; }
                            if cur > def.min { def.min } else { def.max }  // button toggles on/off controls
                        }
                        (Kind::Cc, Mode::Absolute) => scale_cc(def, ev.value),
                        (Kind::Cc, Mode::Relative) => {
                            let d = if ev.value < 64 { ev.value as f64 } else { ev.value as f64 - 128.0 };
                            (cur + d * (def.max - def.min) / 200.0).clamp(def.min, def.max)
                        }
                    };
                    out.push(Action::Control { id: id.clone(), target: *target, value });
                }
                Target::Deck { deck, action } => {
                    let deck = *deck;
                    let a = match (action, pressed) {
                        (DeckAction::Cue, true) => Action::Transport { deck, t: Transport::CueDown },
                        (DeckAction::Cue, false) => Action::Transport { deck, t: Transport::CueUp },
                        (_, false) => continue,
                        (DeckAction::PlayPause, true) => Action::TogglePlay { deck },
                        (DeckAction::Sync, true) => Action::ToggleSync { deck },
                        (DeckAction::Keylock, true) => Action::ToggleKeylock { deck },
                        (DeckAction::Master, true) => Action::Transport { deck, t: Transport::Master },
                        (DeckAction::Loop { beats }, true) => Action::Transport { deck, t: Transport::Loop { beats: *beats } },
                        (DeckAction::LoopExit, true) => Action::Transport { deck, t: Transport::LoopExit },
                        (DeckAction::BeatJump { beats }, true) => Action::Transport { deck, t: Transport::BeatJump { beats: *beats } },
                    };
                    out.push(a);
                }
                Target::Talk => out.push(Action::Talk { pressed }),
            }
        }
        out
    }
}

/// Applies one action to the live engine. Toggles read the deck's current state from telemetry.
pub fn dispatch(live: &mut crate::live::Live, a: &Action) -> Result<()> {
    let deck_state = |live: &crate::live::Live, d: u16| live.telemetry().and_then(|t| t.decks.get(d as usize).cloned());
    match a {
        Action::Control { id, target, value } => live.set_control(id, *target, *value).map(|_| ()),
        Action::Transport { deck, t } => live.transport(*deck, t.clone()),
        Action::TogglePlay { deck } => {
            let playing = deck_state(live, *deck).map(|d| d.playing).unwrap_or(false);
            live.transport(*deck, if playing { Transport::Pause } else { Transport::Play { quantize: true } })
        }
        Action::ToggleSync { deck } => {
            let on = deck_state(live, *deck).map(|d| d.sync).unwrap_or(false);
            live.transport(*deck, Transport::Sync { on: !on })
        }
        Action::ToggleKeylock { deck } => {
            let on = deck_state(live, *deck).map(|d| d.keylock).unwrap_or(false);
            live.transport(*deck, Transport::Keylock { on: !on })
        }
        Action::Learned(_) | Action::Talk { .. } => Ok(()),
    }
}

/// Open input connections; dropping this closes them.
pub struct MidiInputs { conns: Vec<midir::MidiInputConnection<()>>, pub ports: Vec<String> }

/// Connects to every available MIDI input port (hot-plug: call again to rescan). Each parsed event is
/// sent with its port name. Errors (e.g. no MIDI subsystem) are returned so the UI can say why.
pub fn open_inputs(tx: Sender<(String, MidiEvent)>) -> Result<MidiInputs> {
    let probe = midir::MidiInput::new("SUBMOTIF").map_err(|e| HostError::unavailable(format!("MIDI unavailable: {e}")))?;
    let ports = probe.ports();
    let mut conns = Vec::new();
    let mut names = Vec::new();
    for p in &ports {
        let name = probe.port_name(p).unwrap_or_else(|_| "MIDI input".into());
        if name.contains("SUBMOTIF") { continue; }
        let mut input = midir::MidiInput::new("SUBMOTIF").map_err(|e| HostError::unavailable(format!("MIDI unavailable: {e}")))?;
        input.ignore(midir::Ignore::All);
        let tx = tx.clone();
        let pname = name.clone();
        match input.connect(p, "submotif-in", move |_, bytes, _| {
            if let Some(ev) = parse(bytes) { let _ = tx.send((pname.clone(), ev)); }
        }, ()) {
            Ok(c) => { conns.push(c); names.push(name); }
            Err(e) => return Err(HostError::unavailable(format!("cannot open MIDI port '{name}': {e}"))),
        }
    }
    Ok(MidiInputs { conns, ports: names })
}

impl MidiInputs {
    pub fn close(self) { for c in self.conns { c.close(); } }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn def(id: &str) -> ControlDef { registry().into_iter().find(|c| c.id == id).unwrap() }

    #[test]
    fn parse_accepts_only_channel_note_and_cc() {
        assert_eq!(parse(&[0xB2, 7, 100]), Some(MidiEvent { kind: Kind::Cc, channel: 2, number: 7, value: 100 }));
        assert_eq!(parse(&[0x90, 60, 0]).unwrap().value, 0);
        assert_eq!(parse(&[0x81, 60, 90]).unwrap(), MidiEvent { kind: Kind::Note, channel: 1, number: 60, value: 0 });
        assert!(parse(&[0xF0, 1, 2, 3, 0xF7]).is_none());   // SysEx
        assert!(parse(&[0xE0, 0, 64]).is_none());           // pitch bend
        assert!(parse(&[0xB0, 200, 1]).is_none());          // invalid data byte
        assert!(parse(&[0xB0, 1]).is_none());               // truncated
        assert!(parse(&[]).is_none());
        assert!(parse(&[0x40, 1, 2]).is_none());            // running status / no status
    }

    #[test]
    fn cc_scaling_is_neutral_at_centre_and_stepped_for_selectors() {
        let eq = def("eq_lo");
        assert_eq!(scale_cc(&eq, 64), 0.0);
        assert_eq!(scale_cc(&eq, 0), -80.0);   // full kill
        assert_eq!(scale_cc(&eq, 127), 6.0);
        let fader = def("fader");
        assert_eq!(scale_cc(&fader, 0), 0.0);
        assert_eq!(scale_cc(&fader, 127), 1.0);
        let cut = def("filter_cutoff");
        assert!((scale_cc(&cut, 0) - 20.0).abs() < 1e-9 && (scale_cc(&cut, 127) - 20000.0).abs() < 1e-6);
        let mid = scale_cc(&cut, 64);
        assert!(mid > 500.0 && mid < 800.0, "log midpoint {mid}");
        let fm = def("filter_mode");
        assert_eq!([0u8, 40, 70, 127].map(|v| scale_cc(&fm, v)), [0.0, 1.0, 2.0, 4.0]);
        let xa = def("xf_assign");
        assert_eq!([0u8, 64, 127].map(|v| scale_cc(&xa, v)), [0.0, 1.0, 2.0]);
    }

    #[test]
    fn learn_binds_next_message_and_replaces_conflicts() {
        let mut m = Mapper::default();
        assert!(m.arm_learn(Target::Control { id: "nope".into(), target: 0 }, Mode::Absolute).is_err());
        assert!(m.arm_learn(Target::Deck { deck: 7, action: DeckAction::PlayPause }, Mode::Absolute).is_err());
        m.arm_learn(Target::Control { id: "fader".into(), target: 1 }, Mode::Absolute).unwrap();
        // note-off does not complete learn; CC does
        assert!(m.handle(&parse(&[0x80, 10, 0]).unwrap(), |_, _| None).is_empty());
        assert!(m.learning().is_some());
        let a = m.handle(&parse(&[0xB0, 21, 5]).unwrap(), |_, _| None);
        assert!(matches!(&a[..], [Action::Learned(_)]));
        assert!(m.learning().is_none());
        // the bound CC now drives the fader
        assert_eq!(m.handle(&parse(&[0xB0, 21, 127]).unwrap(), |_, _| None), vec![Action::Control { id: "fader".into(), target: 1, value: 1.0 }]);
        // re-learning the same source to another target replaces it
        m.arm_learn(Target::Control { id: "eq_hi".into(), target: 1 }, Mode::Absolute).unwrap();
        m.handle(&parse(&[0xB0, 21, 1]).unwrap(), |_, _| None);
        assert_eq!(m.bindings.len(), 1);
        assert_eq!(m.handle(&parse(&[0xB0, 21, 64]).unwrap(), |_, _| None), vec![Action::Control { id: "eq_hi".into(), target: 1, value: 0.0 }]);
    }

    #[test]
    fn talk_button_is_momentary() {
        let mut m = Mapper::default();
        m.arm_learn(Target::Talk, Mode::Absolute).unwrap();
        m.handle(&parse(&[0x90, 36, 100]).unwrap(), |_, _| None);
        assert_eq!(m.handle(&parse(&[0x90, 36, 90]).unwrap(), |_, _| None), vec![Action::Talk { pressed: true }]);
        assert_eq!(m.handle(&parse(&[0x80, 36, 0]).unwrap(), |_, _| None), vec![Action::Talk { pressed: false }]);
        assert_eq!(serde_json::to_value(Target::Talk).unwrap(), serde_json::json!({ "type": "talk" }));
    }

    #[test]
    fn deck_buttons_and_relative_encoders() {
        let src = |n| Source { kind: SourceKind::Note, channel: 0, number: n };
        let mut m = Mapper::new(vec![
            Binding { source: src(1), target: Target::Deck { deck: 0, action: DeckAction::PlayPause }, mode: Mode::Absolute },
            Binding { source: src(2), target: Target::Deck { deck: 1, action: DeckAction::Cue }, mode: Mode::Absolute },
            Binding { source: src(3), target: Target::Control { id: "cue".into(), target: 0 }, mode: Mode::Absolute },
            Binding { source: Source { kind: SourceKind::Cc, channel: 0, number: 9 }, target: Target::Control { id: "trim".into(), target: 0 }, mode: Mode::Relative },
            Binding { source: Source { kind: SourceKind::Cc, channel: 0, number: 10 }, target: Target::Deck { deck: 0, action: DeckAction::BeatJump { beats: 4.0 } }, mode: Mode::Absolute },
        ]);
        let none = |_: &str, _: u16| None;
        assert_eq!(m.handle(&parse(&[0x90, 1, 100]).unwrap(), none), vec![Action::TogglePlay { deck: 0 }]);
        assert!(m.handle(&parse(&[0x80, 1, 0]).unwrap(), none).is_empty());        // release ignored
        assert_eq!(m.handle(&parse(&[0x90, 2, 100]).unwrap(), none), vec![Action::Transport { deck: 1, t: Transport::CueDown }]);
        assert_eq!(m.handle(&parse(&[0x90, 2, 0]).unwrap(), none), vec![Action::Transport { deck: 1, t: Transport::CueUp }]);
        // note on an on/off control toggles against the current value
        assert_eq!(m.handle(&parse(&[0x90, 3, 127]).unwrap(), |_, _| Some(0.0)), vec![Action::Control { id: "cue".into(), target: 0, value: 1.0 }]);
        assert_eq!(m.handle(&parse(&[0x90, 3, 127]).unwrap(), |_, _| Some(1.0)), vec![Action::Control { id: "cue".into(), target: 0, value: 0.0 }]);
        // relative encoder: +2 steps and -1 step of 92 dB / 200 (trim runs from off, -80, to +12)
        let up = m.handle(&parse(&[0xB0, 9, 2]).unwrap(), |_, _| Some(0.0));
        assert!(matches!(&up[..], [Action::Control { value, .. }] if (value - 0.92).abs() < 1e-9), "{up:?}");
        let down = m.handle(&parse(&[0xB0, 9, 127]).unwrap(), |_, _| Some(12.0));
        assert!(matches!(&down[..], [Action::Control { value, .. }] if (value - 11.54).abs() < 1e-9), "{down:?}");
        // CC button: >= 64 press
        assert_eq!(m.handle(&parse(&[0xB0, 10, 127]).unwrap(), none), vec![Action::Transport { deck: 0, t: Transport::BeatJump { beats: 4.0 } }]);
        assert!(m.handle(&parse(&[0xB0, 10, 0]).unwrap(), none).is_empty());
    }

    #[test]
    fn bindings_round_trip_json() {
        let b = Binding { source: Source { kind: SourceKind::Cc, channel: 3, number: 7 }, target: Target::Deck { deck: 2, action: DeckAction::Loop { beats: 8.0 } }, mode: Mode::Absolute };
        let j = serde_json::to_string(&b).unwrap();
        assert_eq!(serde_json::from_str::<Binding>(&j).unwrap(), b);
        assert!(j.contains("\"action\":\"loop\""), "{j}");
    }
}
