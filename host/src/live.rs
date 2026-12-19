//! Live engine + audio device ownership, the control registry shared by UI,
//! MIDI and automation, deck transport and telemetry snapshots.
use crate::engine::{cmd, param, Command, Device, DeviceInfo, Engine, EngineConfig, Grid, Pcm};
use crate::error::{HostError, Result};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
/// `FxUnit`: one of the eight beat FX units (target 0 = FX 1, 1 = FX 2, 2..7 = extra modules for multi-effect chains, ADR-092).
pub enum Scope { Channel, Filter, Global, FxUnit }

/// Number of targets a control scope accepts (channels 4, filters 2, beat FX units 8, global 1).
pub fn scope_limit(scope: Scope) -> u16 {
    match scope { Scope::Channel => 4, Scope::Filter => 2, Scope::FxUnit => 8, Scope::Global => 1 }
}

#[derive(Debug, Clone, Serialize)]
pub struct ControlDef {
    pub id: &'static str,
    pub label: &'static str,
    pub scope: Scope,
    pub min: f64,
    pub max: f64,
    pub default: f64,
    pub unit: &'static str,
    #[serde(skip)]
    pub param: u16,
}

/// Every on-screen mixer control maps to exactly one entry; unknown ids are rejected.
pub fn registry() -> Vec<ControlDef> {
    use Scope::*;
    let c = |id, label, scope, min, max, default, unit, param| ControlDef { id, label, scope, min, max, default, unit, param };
    vec![
        c("trim", "Trim", Channel, -80.0, 12.0, 0.0, "dB (-80 = off)", param::CH_TRIM_DB),
        c("eq_hi", "Hi", Channel, -80.0, 6.0, 0.0, "dB", param::CH_EQ_HI_DB),
        c("eq_himid", "Hi-mid", Channel, -27.0, 10.0, 0.0, "dB", param::CH_EQ_HIMID_DB),
        c("eq_lomid", "Lo-mid / Mid", Channel, -80.0, 10.0, 0.0, "dB", param::CH_EQ_LOMID_DB),
        c("eq_lo", "Low", Channel, -80.0, 6.0, 0.0, "dB", param::CH_EQ_LO_DB),
        c("fader", "Channel fader", Channel, 0.0, 1.0, 1.0, "", param::CH_FADER),
        c("cue", "Cue", Channel, 0.0, 1.0, 0.0, "on/off", param::CH_CUE),
        c("filter_assign", "Filter assign", Channel, 0.0, 2.0, 0.0, "filter", param::CH_FILTER_ASSIGN),
        c("xf_assign", "Crossfader assign", Channel, 0.0, 2.0, 0.0, "thru/A/B", param::CH_XF_ASSIGN),
        c("filter_mode", "Filter mode", Filter, 0.0, 7.0, 0.0, "off/LP/BP/HP", param::FILTER_MASK),
        c("filter_cutoff", "Filter cutoff", Filter, 20.0, 20000.0, 1000.0, "Hz", param::FILTER_CUTOFF_HZ),
        c("filter_res", "Filter resonance", Filter, 0.0, 1.0, 0.2, "", param::FILTER_RESONANCE),
        c("xf_pos", "Crossfader", Global, -1.0, 1.0, 0.0, "", param::XF_POS),
        c("xf_curve", "Crossfader curve", Global, 0.0, 2.0, 0.0, "", param::XF_CURVE),
        c("master_db", "Master level", Global, -60.0, 6.0, 0.0, "dB", param::MASTER_DB),
        c("cue_db", "Headphone level", Global, -60.0, 6.0, 0.0, "dB", param::CUE_DB),
        c("cue_mix", "Cue/master mix", Global, 0.0, 1.0, 0.0, "", param::CUE_MIX),
        c("output_mode", "Output mode", Global, 0.0, 3.0, 0.0, "auto/master/cue/split", param::OUTPUT_MODE),
        c("preview_db", "Preview level", Global, -60.0, 6.0, 0.0, "dB", param::PREVIEW_DB),
        c("eq_profile", "Channel EQ profile", Global, 0.0, 5.0, 0.0, "4-band iso / 3-band iso / classic 3-band / 4-band variants / sculpt", param::EQ_PROFILE),
        c("color", "Colour filter", Channel, -1.0, 1.0, 0.0, "LPF ← off → HPF", param::CH_COLOR),
        c("color_res", "Colour parameter", Global, 0.0, 1.0, 0.3, "FILTER res / CRUSH amount / NOISE level / SWEEP centre", param::COLOR_RES),
        c("color_fx", "Sound colour type", Global, 0.0, 9.0, 0.0, "filter/crush/noise/sweep/space/dub echo/wash out/pitch/wide filter/time gater", param::COLOR_FX),
        c("fader_curve", "Channel fader curve", Global, 0.0, 2.0, 0.0, "linear/slow start/fast cut", param::CH_FADER_CURVE),
        c("filter_crunch", "Filter crunch", Filter, 0.0, 1.0, 0.0, "", param::FILTER_CRUNCH),
        c("contour_hp", "Contour high-pass", Channel, 20.0, 8000.0, 20.0, "Hz", param::CH_CONTOUR_HP_HZ),
        c("contour_lp", "Contour low-pass", Channel, 200.0, 20000.0, 20000.0, "Hz", param::CH_CONTOUR_LP_HZ),
        c("sculpt_hz", "Sculpt frequency", Channel, 50.0, 8000.0, 1000.0, "Hz", param::CH_SCULPT_HZ),
        c("sculpt_db", "Sculpt cut/boost", Channel, -20.0, 8.0, 0.0, "dB", param::CH_SCULPT_DB),
        c("drive", "Input drive", Channel, 0.0, 1.0, 0.0, "", param::CH_DRIVE),
        c("filter_lp", "Filter low-pass stage", Filter, 200.0, 20000.0, 20000.0, "Hz", param::FILTER_LP_HZ),
        c("filter_lfo_depth", "Filter LFO depth", Filter, 0.0, 1.0, 0.0, "", param::FILTER_LFO_DEPTH),
        c("filter_lfo_hz", "Filter LFO rate", Filter, 0.02, 20.0, 1.0, "Hz", param::FILTER_LFO_HZ),
        // beat FX (one unit; tempo from the master deck)
        c("beat_fx_on", "Beat FX on", FxUnit, 0.0, 1.0, 0.0, "on/off", param::BEAT_FX_ON),
        c("beat_fx_type", "Beat FX type", FxUnit, 0.0, 42.0, 1.0,
          "delay/echo/ping pong/spiral/reverb/shimmer/flanger/phaser/filter/triplet filter/trans/roll/triplet roll/pitch/vinyl brake/helix/mobius/\
           time sweep echo/ducking echo/echo out/fill out/helix out/hp filter/lp filter/fader synth/back spin/time warp/enigma jet/stretch/\
           bit crush/rev roll/beat break/scratch/pumper/one-shot spin/one-shot brake/kill/fader pitch/reso gate/pitch verb/distortion/duck down/back spin (fade)", param::BEAT_FX_TYPE),
        c("beat_fx_time", "Beat FX time", FxUnit, -64.0, 64.0, 0.5, "beats (reverb: size 0..1, pitch: -1..1; MOBIUS < 0: falling; PUMPER < 0: offset; FADER SYNTH: base level -3..3)", param::BEAT_FX_TIME),
        c("beat_fx_depth", "Beat FX level/depth", FxUnit, 0.0, 1.0, 0.5, "", param::BEAT_FX_DEPTH),
        c("beat_fx_target", "Beat FX channel select", FxUnit, 0.0, 127.0, 64.0, "bits: ch1-4, CF.A, CF.B, master", param::BEAT_FX_TARGET),
        c("beat_fx_bands", "Beat FX frequency", FxUnit, 1.0, 7.0, 7.0, "bits: low/mid/high", param::BEAT_FX_BANDS),
        // send / return bus
        c("send", "Send level", Channel, 0.0, 1.0, 0.0, "", param::CH_SEND),
        c("send_type", "Send effect", Global, 0.0, 3.0, 0.0, "short delay/long delay/dub echo/reverb", param::SEND_TYPE),
        c("send_size", "Send size/feedback", Global, 0.0, 1.0, 0.5, "", param::SEND_SIZE),
        c("send_time", "Send time", Global, 0.0, 1.0, 0.5, "", param::SEND_TIME),
        c("send_tone", "Send tone", Global, -1.0, 1.0, 0.0, "LPF ← → HPF", param::SEND_TONE),
        c("send_return", "Send master mix", Global, 0.0, 1.0, 0.0, "", param::SEND_RETURN),
        // channel dynamics, cue source, master and booth processing
        c("comp", "Channel compressor", Channel, 0.0, 1.0, 0.0, "", param::CH_COMP),
        c("cue_pre_eq", "Cue before EQ", Global, 0.0, 1.0, 0.0, "on/off", param::CUE_PRE_EQ),
        c("master_iso_on", "Master isolator on", Global, 0.0, 1.0, 0.0, "on/off", param::MASTER_ISO_ON),
        c("master_iso_hi", "Master isolator high", Global, -80.0, 9.0, 0.0, "dB", param::MASTER_ISO_HI_DB),
        c("master_iso_mid", "Master isolator mid", Global, -80.0, 9.0, 0.0, "dB", param::MASTER_ISO_MID_DB),
        c("master_iso_lo", "Master isolator low", Global, -80.0, 9.0, 0.0, "dB", param::MASTER_ISO_LO_DB),
        c("master_eq_on", "Master EQ on", Global, 0.0, 1.0, 0.0, "on/off", param::MASTER_EQ_ON),
        c("master_eq_hf", "Master EQ HF", Global, -20.0, 6.0, 0.0, "dB", param::MASTER_EQ_HF_DB),
        c("master_eq_mf", "Master EQ MF", Global, -20.0, 6.0, 0.0, "dB", param::MASTER_EQ_MF_DB),
        c("master_eq_lf", "Master EQ LF", Global, -20.0, 6.0, 0.0, "dB", param::MASTER_EQ_LF_DB),
        c("master_color", "Master filter", Global, -1.0, 1.0, 0.0, "LPF ← off → HPF", param::MASTER_COLOR),
        c("booth_db", "Booth level", Global, -60.0, 6.0, 0.0, "dB (outputs 5/6)", param::BOOTH_DB),
        c("booth_eq_hi", "Booth EQ high", Global, -12.0, 10.0, 0.0, "dB", param::BOOTH_EQ_HI_DB),
        c("booth_eq_lo", "Booth EQ low", Global, -12.0, 10.0, 0.0, "dB", param::BOOTH_EQ_LO_DB),
        c("booth_mono", "Booth mono", Global, 0.0, 1.0, 0.0, "on/off", param::BOOTH_MONO),
        c("master_cue", "Master cue", Global, 0.0, 1.0, 0.0, "on/off", param::MASTER_CUE),
        c("master_balance", "Master balance", Global, -1.0, 1.0, 0.0, "L ← → R", param::MASTER_BALANCE),
        c("master_mono", "Master mono", Global, 0.0, 1.0, 0.0, "on/off", param::MASTER_MONO),
        c("master_iso_lo_hz", "Master isolator low crossover", Global, 40.0, 1000.0, 300.0, "Hz", param::MASTER_ISO_LO_HZ),
        c("master_iso_hi_hz", "Master isolator high crossover", Global, 1000.0, 12000.0, 4000.0, "Hz", param::MASTER_ISO_HI_HZ),
        c("mute", "Channel mute", Channel, 0.0, 1.0, 0.0, "on/off", param::CH_MUTE),
        c("beat_fx_cue", "Beat FX cue", FxUnit, 0.0, 1.0, 0.0, "on/off", param::BEAT_FX_CUE),
        c("beat_fx_param", "Beat FX parameter", FxUnit, -1.0, 1.0, -1.0, "0..1 (-1 = type default)", param::BEAT_FX_PARAM),
        c("submix", "Channel to submix", Channel, 0.0, 1.0, 0.0, "on/off", param::CH_SUBMIX),
        c("submix_db", "Submix level", Global, -60.0, 6.0, 0.0, "dB", param::SUBMIX_DB),
        c("submix_hi", "Submix high", Global, -80.0, 6.0, 0.0, "dB", param::SUBMIX_HI_DB),
        c("submix_mid", "Submix mid", Global, -80.0, 6.0, 0.0, "dB", param::SUBMIX_MID_DB),
        c("submix_lo", "Submix low", Global, -80.0, 6.0, 0.0, "dB", param::SUBMIX_LO_DB),
        c("submix_color", "Submix filter", Global, -1.0, 1.0, 0.0, "LPF..HPF", param::SUBMIX_COLOR),
        c("submix_res", "Submix filter resonance", Global, 0.0, 1.0, 0.2, "", param::SUBMIX_RES),
        c("submix_cue", "Submix cue", Global, 0.0, 1.0, 0.0, "on/off", param::SUBMIX_CUE),
        c("beat_fx_hpf", "Beat FX wet high-pass", FxUnit, 0.0, 1.0, 0.0, "0 off .. 1 (8 kHz)", param::BEAT_FX_HPF),
        c("beat_fx_swing", "Beat FX delay swing", FxUnit, 0.0, 1.0, 0.0, "", param::BEAT_FX_SWING),
        c("beat_fx_rate", "Beat FX speed", FxUnit, -1.0, 1.0, -1.0, "0..1 = x0.25..x4 (-1 = default)", param::BEAT_FX_RATE),
        c("beat_fx_mod_depth", "Beat FX modulation depth", FxUnit, -1.0, 1.0, -1.0, "0..1 (-1 = default)", param::BEAT_FX_MOD_DEPTH),
        c("beat_fx_mute", "Beat FX roll mute", FxUnit, -1.0, 1.0, -1.0, "0..1 (-1 = default)", param::BEAT_FX_MUTE),
        c("beat_fx_shape", "Beat FX waveform", FxUnit, -1.0, 1.0, -1.0, "saw up / triangle / saw down (-1 = default)", param::BEAT_FX_SHAPE),
        c("beat_fx_freeze", "Beat FX reverb freeze", FxUnit, 0.0, 1.0, 0.0, "on/off", param::BEAT_FX_FREEZE),
        c("beat_fx_polarity", "Beat FX flanger polarity", FxUnit, 0.0, 1.0, 0.0, "0 + / 1 -", param::BEAT_FX_POLARITY),
        c("color_fx_ch", "Channel sound colour type", Channel, -1.0, 9.0, -1.0, "-1 = global type", param::CH_COLOR_FX),
        c("booth_eq_mid", "Booth EQ mid", Global, -12.0, 10.0, 0.0, "dB", param::BOOTH_EQ_MID_DB),
        c("master_limiter", "Master peak limiter", Global, 0.0, 1.0, 0.0, "on/off", param::MASTER_LIMITER),
        c("master_att", "Master output attenuator", Global, -24.0, 0.0, 0.0, "dB", param::MASTER_ATT_DB),
        c("booth_att", "Booth output attenuator", Global, -24.0, 0.0, 0.0, "dB", param::BOOTH_ATT_DB),
        c("sync_ratio", "Sync tempo ratio", Channel, 0.5, 2.0, 1.0, "x0.5 / x1 / x2", param::DECK_SYNC_RATIO),
        c("send_cue", "Send FX cue", Global, 0.0, 1.0, 0.0, "on/off", param::SEND_CUE),
        c("beat_fx_pitch", "Beat FX pitch (TIMEWARP)", FxUnit, -12.0, 12.0, 0.0, "semitones", param::BEAT_FX_PITCH),
        c("beat_fx_pattern", "Beat FX BEAT BREAK pattern", FxUnit, 0.0, 65535.0, 4369.0, "16-step mask", param::BEAT_FX_PATTERN),
        c("beat_fx_lpf", "Beat FX wet low-pass", FxUnit, 0.0, 1.0, 0.0, "0 off .. 1 (200 Hz); DISTORTION: its LPF", param::BEAT_FX_LPF),
        c("beat_fx_fine", "Beat FX fine fluctuation", FxUnit, -1.0, 1.0, -1.0, "HP/LP FILTER fine-fluctuation cycle 0..1 (-1 = none)", param::BEAT_FX_FINE),
        c("beat_fx_scale", "Beat FX scale", FxUnit, 0.0, 11.0, 0.0, "continuous/chromatic/major/minor/minor harmonic/major pent./minor pent./japanese/chinese/hawaiian/ryukyu/4-step", param::BEAT_FX_SCALE),
        c("beat_fx_unit_bpm", "Beat FX own tempo", FxUnit, 0.0, 300.0, 0.0, "BPM of this unit (0 = shared tempo)", param::BEAT_FX_UNIT_BPM),
        c("beat_fx_tempo_deck", "Beat FX follows deck tempo", FxUnit, -1.0, 3.0, -1.0, "deck 0..3 whose tempo and phase this unit follows (-1 = shared)", param::BEAT_FX_TEMPO_DECK),
        c("beat_fx_focus", "Beat FX focus", FxUnit, 0.0, 1.0, 0.5, "RESO GATE resonator frequency 0..1 (80 Hz..5 kHz)", param::BEAT_FX_FOCUS),
        // deck features (target = deck)
        c("key_shift", "Key shift", Channel, -12.0, 12.0, 0.0, "semitones", param::DECK_KEY_SHIFT),
        c("vinyl_start", "Vinyl start time", Channel, 0.0, 6.0, 0.0, "s", param::DECK_START_S),
        c("vinyl_brake", "Vinyl brake time", Channel, 0.0, 6.0, 0.0, "s", param::DECK_BRAKE_S),
        c("beat_fx_bpm", "Beat FX tempo", Global, 0.0, 300.0, 0.0, "BPM (0 = auto from master deck)", param::BEAT_FX_BPM),
    ]
}

/// Generic channel-EQ profiles (functional approximations; no manufacturer behaviour claimed).
#[derive(Debug, Clone, Serialize)]
pub struct EqBand { pub control: &'static str, pub label: &'static str, pub min: f64, pub max: f64, pub kill: bool, pub hz: f64 }
#[derive(Debug, Clone, Serialize)]
pub struct EqProfile { pub id: u8, pub name: &'static str, pub summary: &'static str, pub bands: Vec<EqBand> }

pub fn eq_profiles() -> Vec<EqProfile> {
    let b = |control, label, min, max, kill, hz| EqBand { control, label, min, max, kill, hz };
    vec![
        EqProfile { id: 0, name: "Four-band isolator", summary: "LO/HI full-kill isolators (180 Hz, 3 kHz), LO-MID/HI-MID peaks −27…+10 dB",
            bands: vec![b("eq_hi", "Hi", -80.0, 6.0, true, 3000.0), b("eq_himid", "Hi-mid", -27.0, 10.0, false, 1100.0), b("eq_lomid", "Lo-mid", -27.0, 10.0, false, 350.0), b("eq_lo", "Low", -80.0, 6.0, true, 180.0)] },
        EqProfile { id: 1, name: "Three-band isolator", summary: "LOW/MID/HIGH full-kill isolator split at 300 Hz and 4 kHz",
            bands: vec![b("eq_hi", "High", -80.0, 6.0, true, 4000.0), b("eq_lomid", "Mid", -80.0, 6.0, true, 1100.0), b("eq_lo", "Low", -80.0, 6.0, true, 300.0)] },
        EqProfile { id: 3, name: "Four-band isolator (wide mids)", summary: "LO/HI kill shelves turning at 220 Hz / 2.4 kHz, mids 320 Hz / 1.8 kHz −30…+6 dB",
            bands: vec![b("eq_hi", "Hi", -80.0, 6.0, true, 2400.0), b("eq_himid", "Hi-mid", -30.0, 6.0, false, 1800.0), b("eq_lomid", "Lo-mid", -30.0, 6.0, false, 320.0), b("eq_lo", "Low", -80.0, 6.0, true, 220.0)] },
        EqProfile { id: 4, name: "Four-band isolator (club)", summary: "LO/HI kill (200 Hz / 3 kHz), mids 400 Hz / 1.2 kHz −26…+6 dB",
            bands: vec![b("eq_hi", "Hi", -80.0, 6.0, true, 3000.0), b("eq_himid", "Hi-mid", -26.0, 6.0, false, 1200.0), b("eq_lomid", "Low-mid", -26.0, 6.0, false, 400.0), b("eq_lo", "Low", -80.0, 6.0, true, 200.0)] },
        EqProfile { id: 5, name: "Contour + sculpt", summary: "low-Q contour high-/low-pass (cut only) and a wide swept bell −20…+8 dB",
            bands: vec![] },
        EqProfile { id: 2, name: "Classic three-band EQ", summary: "low shelf 100 Hz, mid peak 1 kHz, high shelf 10 kHz, −26…+6 dB (no full kill)",
            bands: vec![b("eq_hi", "High", -26.0, 6.0, false, 10000.0), b("eq_lomid", "Mid", -26.0, 6.0, false, 1000.0), b("eq_lo", "Low", -26.0, 6.0, false, 100.0)] },
    ]
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Transport {
    Play { quantize: bool },
    Pause,
    CueDown,
    CueUp,
    SetCue { frame: f64 },
    Seek { frame: f64 },
    Rate { rate: f64 },
    Nudge { amount: f64 },
    Sync { on: bool },
    Master,
    Loop { beats: f64 },
    LoopExit,
    Reloop,
    BeatJump { beats: f64 },
    Keylock { on: bool },
    /// Jog/platter: `touch` = hand on the platter; `speed` = platter speed relative to normal playback
    /// (negative = backwards, 0 = held). Releasing (`touch: false`) continues the transport state.
    Scratch { touch: bool, speed: f64 },
    /// Play backwards at the current tempo.
    Reverse { on: bool },
    /// Slip mode: scratch / reverse / loop resume where playback would have been.
    Slip { on: bool },
    /// Manual loop in source frames (loop in / out, halve / double).
    LoopSet { start: f64, end: f64 },
    /// Hot cue press/release: `hold` = pressed. With SLIP on while playing the track keeps running silently
    /// and release returns to where it would have been; without SLIP the press is a plain jump.
    SlipJump { frame: f64, hold: bool },
    /// ACTIVE LOOP: arm a saved loop; it engages when playback reaches `start` (end <= start disarms).
    LoopArm { start: f64, end: f64 },
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct DeckView {
    pub asset_id: Option<String>,
    pub title: Option<String>,
    pub playing: bool,
    pub has_track: bool,
    pub sync: bool,
    pub is_master: bool,
    pub loop_active: bool,
    pub end_reached: bool,
    pub grid_valid: bool,
    pub position_s: f64,
    pub duration_s: f64,
    pub position_frames: f64,
    pub rate: f64,
    pub keylock: bool,
    pub keylock_latency_ms: f64,
    pub reverse: bool,
    pub slip: bool,
    pub slip_active: bool,
    pub slip_position_s: f64,
    pub loop_armed: bool,
    pub bpm: f64,
    pub beat: f64,
    pub cue_s: f64,
    pub loop_start_s: f64,
    pub loop_end_s: f64,
    pub peak: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct TelemetryView {
    pub frame: u64,
    pub sample_rate: u32,
    pub output_channels: u32,
    pub output_mode: i32,
    pub master_peak: [f32; 2],
    pub cue_peak: [f32; 2],
    pub submix_peak: [f32; 2],
    /// ABI 4: pre-master mix-bus peak (before master level/attenuator/balance/limiter/mono) and cue-bus peak (before CUE/MIX and phones level).
    pub mix_peak: [f32; 2],
    pub cue_bus_peak: [f32; 2],
    pub preview_playing: bool,
    /// an A/B swap is waiting for its boundary or fading
    pub preview_swap_pending: bool,
    pub preview_position_s: f64,
    pub preview_duration_s: f64,
    pub command_overflows: u64,
    pub late_commands: u64,
    pub nonfinite_samples: u64,
    pub decks: Vec<DeckView>,
    pub device: Option<DeviceInfo>,
    pub device_is_null: bool,
    pub over_deadline: u64,
    pub callbacks: u64,
    /// Current registry values ("id:target" → value) so every surface (UI, MIDI) shows the same state.
    pub controls: std::collections::BTreeMap<String, f64>,
}

pub struct Live {
    pub engine: Arc<Engine>,
    device: Option<Device>,
    null_device: bool,
    decks: Vec<(Option<String>, Option<String>)>,
    values: std::collections::HashMap<(String, u16), f64>,
    preview: Option<(f64, f64)>,
}

impl Live {
    /// Opens the requested (or default) device; falls back to the silent null backend
    /// so the app stays usable without hardware (reported explicitly in telemetry).
    pub fn start(device_index: i32, channels: u32, buffer: u32) -> (Live, Option<String>) {
        let mut warn = None;
        let (dev, null) = match Device::open(device_index, channels, buffer, false) {
            Ok(d) => (Some(d), false),
            Err(e) => {
                warn = Some(format!("audio device unavailable ({e}); using silent null output"));
                (Device::open(-1, channels, buffer, true).ok(), true)
            }
        };
        let (rate, ch) = dev.as_ref().map(|d| (d.info.native_rate.max(8000), channels)).unwrap_or((48000, channels));
        let engine = Arc::new(Engine::new(EngineConfig { sample_rate: rate, output_channels: ch, active_decks: 4 }));
        if let Some(d) = &dev {
            if let Err(e) = d.start(&engine) { warn = Some(format!("device start failed: {e}")); }
        }
        (Live { engine, device: dev, null_device: null, decks: vec![(None, None); 4], values: Default::default(), preview: None }, warn)
    }

    pub fn stop(&mut self) { if let Some(d) = &self.device { d.stop(); } self.device = None; }

    pub fn set_control(&mut self, id: &str, target: u16, value: f64) -> Result<f64> {
        let reg = registry();
        let def = reg.iter().find(|c| c.id == id).ok_or_else(|| HostError::invalid(format!("unknown control '{id}'")))?;
        if !value.is_finite() { return Err(HostError::invalid("non-finite control value")); }
        let lim = scope_limit(def.scope);
        if target >= lim { return Err(HostError::invalid("control target out of range")); }
        if id == "eq_profile" && self.engine.telemetry().is_some_and(|t| t.decks.iter().any(|d| d.state == 2)) {
            return Err(HostError::conflict("pause all decks before changing the EQ profile"));
        }
        let v = value.clamp(def.min, def.max);
        self.engine.send(Command::param(def.param, target, v)).map_err(HostError::unavailable)?;
        self.values.insert((id.to_string(), target), v);
        Ok(v)
    }

    pub fn control_value(&self, id: &str, target: u16) -> Option<f64> { self.values.get(&(id.to_string(), target)).copied() }

    pub fn control_values(&self) -> Vec<(String, u16, f64)> {
        self.values.iter().map(|((k, t), v)| (k.clone(), *t, *v)).collect()
    }

    pub fn load(&mut self, deck: u16, pcm: Pcm, grid: Option<Grid>, asset_id: &str, title: &str, cue_frame: f64) -> Result<()> {
        if deck >= 4 { return Err(HostError::invalid("deck")); }
        if let Some(t) = self.engine.telemetry() {
            if t.decks[deck as usize].state == 2 { return Err(HostError::conflict("deck is playing; pause it before loading")); }
        }
        let mut c = Command::new(cmd::LOAD, deck, cue_frame.max(0.0));
        c.pcm = Some(pcm);
        c.grid = grid;
        self.engine.send(c).map_err(HostError::unavailable)?;
        self.decks[deck as usize] = (Some(asset_id.to_string()), Some(title.to_string()));
        Ok(())
    }

    /// Ejects a deck (refused while it plays, like a player's EJECT).
    pub fn unload(&mut self, deck: u16) -> Result<()> {
        if deck >= 4 { return Err(HostError::invalid("deck")); }
        if let Some(t) = self.engine.telemetry() {
            if t.decks[deck as usize].state == 2 { return Err(HostError::conflict("deck is playing; pause it before ejecting")); }
        }
        self.engine.send(Command::new(cmd::UNLOAD, deck, 0.0)).map_err(HostError::unavailable)?;
        self.decks[deck as usize] = (None, None);
        Ok(())
    }

    pub fn transport(&self, deck: u16, t: Transport) -> Result<()> {
        if deck >= 4 { return Err(HostError::invalid("deck")); }
        let fin = |x: f64| if x.is_finite() { Ok(x) } else { Err(HostError::invalid("non-finite value")) };
        let c = match t {
            Transport::Play { quantize } => Command::new(cmd::PLAY, deck, 0.0).quantized(quantize),
            Transport::Pause => Command::new(cmd::PAUSE, deck, 0.0),
            Transport::CueDown => Command::new(cmd::CUE_DOWN, deck, 0.0),
            Transport::CueUp => Command::new(cmd::CUE_UP, deck, 0.0),
            Transport::SetCue { frame } => Command::new(cmd::SET_CUE_POINT, deck, fin(frame)?),
            Transport::Seek { frame } => Command::new(cmd::SEEK, deck, fin(frame)?),
            Transport::Rate { rate } => Command::new(cmd::SET_RATE, deck, fin(rate)?.clamp(0.25, 4.0)),  // 78 rpm at +50 %, ±100 % ranges
            Transport::Nudge { amount } => Command::new(cmd::NUDGE, deck, fin(amount)?.clamp(-0.1, 0.1)),
            Transport::Sync { on } => Command::new(cmd::SET_SYNC, deck, on as i32 as f64),
            Transport::Master => Command::new(cmd::SET_MASTER, deck, 1.0),
            Transport::Loop { beats } => Command::new(cmd::LOOP_BEATS, deck, fin(beats)?.clamp(1.0 / 32.0, 64.0)).quantized(true),
            Transport::LoopExit => Command::new(cmd::LOOP_EXIT, deck, 0.0),
            Transport::Reloop => Command::new(cmd::RELOOP, deck, 0.0),
            Transport::BeatJump { beats } => Command::new(cmd::BEAT_JUMP, deck, fin(beats)?.clamp(-64.0, 64.0)).quantized(true),
            Transport::Keylock { on } => Command::new(cmd::SET_KEYLOCK, deck, on as i32 as f64),
            Transport::Reverse { on } => Command::new(cmd::SET_REVERSE, deck, on as i32 as f64),
            Transport::Slip { on } => Command::new(cmd::SET_SLIP, deck, on as i32 as f64),
            Transport::LoopSet { start, end } => {
                let (a, b) = (fin(start)?, fin(end)?);
                if a < 0.0 || b <= a + 16.0 { return Err(HostError::invalid("loop end must follow loop start")); }
                let mut c = Command::new(cmd::LOOP_SET, deck, a);
                c.value2 = b;
                c
            }
            Transport::Scratch { touch, speed } => {
                let mut c = Command::new(cmd::SCRATCH, deck, fin(speed)?.clamp(-8.0, 8.0));
                c.value2 = touch as i32 as f64;
                c
            }
            Transport::LoopArm { start, end } => {
                let mut c = Command::new(cmd::LOOP_ARM, deck, fin(start)?.max(0.0));
                c.value2 = fin(end)?;
                c
            }
            Transport::SlipJump { frame, hold } => {
                let mut c = Command::new(cmd::SLIP_JUMP, deck, fin(frame)?.max(0.0));
                c.value2 = hold as i32 as f64;
                c
            }
        };
        self.engine.send(c).map_err(HostError::unavailable)?;
        Ok(())
    }

    /// Rejection reasons from the engine since the last call (shown to the user).
    pub fn rejections(&self) -> Vec<String> {
        self.engine.acks().into_iter().filter(|a| a.status == 1).map(|a| match a.reason {
            1 => "no track loaded".to_string(),
            2 => "needs a qualified beat grid".to_string(),
            3 => "command queue full".to_string(),
            _ => "invalid command".to_string(),
        }).collect()
    }

    /// Loads a rendered preview; routed to cue by default, never master implicitly.
    pub fn preview_load(&mut self, pcm: Pcm, to_master: bool) -> Result<()> {
        let frames = pcm.frames() as f64;
        let rate = pcm.sample_rate() as f64;
        let mut c = Command::new(cmd::PREVIEW_LOAD, 0, 0.0);
        c.pcm = Some(pcm);
        self.engine.send(c).map_err(HostError::unavailable)?;
        self.engine.send(Command::param(param::PREVIEW_ROUTE, 0, to_master as i32 as f64)).map_err(HostError::unavailable)?;
        self.preview = Some((frames, rate));
        Ok(())
    }
    pub fn preview_play(&self, from_s: f64) -> Result<()> {
        let rate = self.preview.map(|p| p.1).ok_or_else(|| HostError::invalid("no preview loaded"))?;
        self.engine.send(Command::new(cmd::PREVIEW_PLAY, 0, (from_s.max(0.0)) * rate)).map_err(HostError::unavailable)?;
        Ok(())
    }
    /// A/B (ADR-115): the other version crossfades in at the next multiple of `period_s` (e.g. one bar), at the same
    /// position, over `xfade_ms`. When nothing is playing it replaces the preview and keeps the position.
    pub fn preview_swap(&mut self, pcm: Pcm, period_s: f64, xfade_ms: f64) -> Result<()> {
        let (frames, rate) = (pcm.frames() as f64, pcm.sample_rate() as f64);
        if self.preview.is_some_and(|p| (p.1 - rate).abs() > 0.5) { return Err(HostError::invalid("the two versions differ in sample rate")); }
        let mut c = Command::new(cmd::PREVIEW_SWAP, 0, (period_s.max(0.0)) * rate);
        c.value2 = xfade_ms;
        c.pcm = Some(pcm);
        self.engine.send(c).map_err(HostError::unavailable)?;
        self.preview = Some((frames, rate));
        Ok(())
    }
    pub fn preview_stop(&self) -> Result<()> { self.engine.send(Command::new(cmd::PREVIEW_STOP, 0, 0.0)).map_err(HostError::unavailable)?; Ok(()) }
    pub fn panic(&self) -> Result<()> { self.engine.send(Command::new(cmd::PANIC, 0, 0.0)).map_err(HostError::unavailable)?; Ok(()) }

    pub fn telemetry(&self) -> Option<TelemetryView> {
        self.engine.collect();
        let t = self.engine.telemetry()?;
        let stats = self.device.as_ref().map(|d| d.stats());
        let decks = (0..4).map(|i| {
            let d = &t.decks[i];
            let sr = if d.track_rate > 0.0 { d.track_rate } else { 1.0 };
            DeckView {
                asset_id: self.decks[i].0.clone(), title: self.decks[i].1.clone(),
                playing: d.state == 2, has_track: d.has_track != 0, sync: d.sync != 0, is_master: d.is_master != 0,
                loop_active: d.loop_active != 0, end_reached: d.end_reached != 0, grid_valid: d.grid_valid != 0,
                position_s: d.position / sr, duration_s: d.track_frames / sr, position_frames: d.position, rate: d.rate, keylock: d.keylock != 0, keylock_latency_ms: d.keylock_latency as f64 * 1000.0 / t.sample_rate.max(1) as f64,
                reverse: d.reverse != 0, slip: d.slip != 0, slip_active: d.slip_active != 0, slip_position_s: d.slip_position / sr, loop_armed: d.loop_armed != 0, bpm: d.bpm, beat: d.beat,
                cue_s: d.cue_point / sr, loop_start_s: d.loop_start / sr, loop_end_s: d.loop_end / sr, peak: d.peak_l.max(d.peak_r),
            }
        }).collect();
        let pr = self.preview.map(|p| p.1).unwrap_or(1.0);
        Some(TelemetryView {
            frame: t.engine_frame, sample_rate: t.sample_rate, output_channels: t.output_channels, output_mode: t.output_mode,
            master_peak: [t.master_peak_l, t.master_peak_r], cue_peak: [t.cue_peak_l, t.cue_peak_r], submix_peak: [t.submix_peak_l, t.submix_peak_r],
            mix_peak: [t.mix_peak_l, t.mix_peak_r], cue_bus_peak: [t.cue_bus_peak_l, t.cue_bus_peak_r],
            preview_playing: t.preview_playing != 0, preview_swap_pending: t.preview_swap_pending != 0, preview_position_s: t.preview_position / pr, preview_duration_s: t.preview_frames / pr,
            command_overflows: t.command_overflows, late_commands: t.late_commands, nonfinite_samples: t.nonfinite_samples,
            decks, device: self.device.as_ref().map(|d| d.info.clone()), device_is_null: self.null_device,
            over_deadline: stats.map(|s| s.over_deadline).unwrap_or(0), callbacks: stats.map(|s| s.callbacks).unwrap_or(0),
            controls: self.values.iter().map(|((k, t), v)| (format!("{k}:{t}"), *v)).collect(),
        })
    }
}

impl Drop for Live { fn drop(&mut self) { self.stop(); } }
