//! Safe wrappers over the C++ engine ABI.
use crate::ffi::*;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::ptr::NonNull;
use std::sync::atomic::{AtomicU64, Ordering};

pub mod cmd {
    pub const LOAD: u16 = 1;
    pub const UNLOAD: u16 = 2;
    pub const SET_GRID: u16 = 3;
    pub const PLAY: u16 = 4;
    pub const PAUSE: u16 = 5;
    pub const TOGGLE_PLAY: u16 = 6;
    pub const SEEK: u16 = 7;
    pub const SET_RATE: u16 = 8;
    pub const NUDGE: u16 = 9;
    pub const CUE_DOWN: u16 = 10;
    pub const CUE_UP: u16 = 11;
    pub const SET_CUE_POINT: u16 = 12;
    pub const LOOP_BEATS: u16 = 13;
    pub const LOOP_SET: u16 = 14;
    pub const LOOP_EXIT: u16 = 15;
    pub const RELOOP: u16 = 16;
    pub const BEAT_JUMP: u16 = 17;
    pub const SET_SYNC: u16 = 18;
    pub const SET_MASTER: u16 = 19;
    pub const PARAM: u16 = 20;
    pub const PREVIEW_LOAD: u16 = 21;
    pub const PREVIEW_PLAY: u16 = 22;
    pub const PREVIEW_STOP: u16 = 23;
    pub const PANIC: u16 = 24;
    pub const SET_KEYLOCK: u16 = 25;
    pub const SCRATCH: u16 = 26;
    pub const SET_REVERSE: u16 = 27;
    pub const SET_SLIP: u16 = 28;
    pub const SLIP_JUMP: u16 = 29;
    pub const LOOP_ARM: u16 = 30;
    pub const PREVIEW_SWAP: u16 = 31;
}

pub mod param {
    pub const CH_TRIM_DB: u16 = 0;
    pub const CH_EQ_LO_DB: u16 = 1;
    pub const CH_EQ_LOMID_DB: u16 = 2;
    pub const CH_EQ_HIMID_DB: u16 = 3;
    pub const CH_EQ_HI_DB: u16 = 4;
    pub const CH_FADER: u16 = 5;
    pub const CH_CUE: u16 = 6;
    pub const CH_FILTER_ASSIGN: u16 = 7;
    pub const CH_XF_ASSIGN: u16 = 8;
    pub const XF_POS: u16 = 9;
    pub const XF_CURVE: u16 = 10;
    pub const FILTER_MASK: u16 = 11;
    pub const FILTER_CUTOFF_HZ: u16 = 12;
    pub const FILTER_RESONANCE: u16 = 13;
    pub const MASTER_DB: u16 = 14;
    pub const CUE_DB: u16 = 15;
    pub const CUE_MIX: u16 = 16;
    pub const OUTPUT_MODE: u16 = 17;
    pub const PREVIEW_DB: u16 = 18;
    pub const PREVIEW_ROUTE: u16 = 19;
    pub const EQ_PROFILE: u16 = 20;
    pub const CH_COLOR: u16 = 21;
    pub const COLOR_RES: u16 = 22;
    pub const COLOR_FX: u16 = 23;
    pub const CH_FADER_CURVE: u16 = 24;
    pub const FILTER_CRUNCH: u16 = 25;
    pub const CH_CONTOUR_HP_HZ: u16 = 26;
    pub const CH_CONTOUR_LP_HZ: u16 = 27;
    pub const CH_SCULPT_HZ: u16 = 28;
    pub const CH_SCULPT_DB: u16 = 29;
    pub const CH_DRIVE: u16 = 30;
    pub const FILTER_LP_HZ: u16 = 31;
    pub const FILTER_LFO_DEPTH: u16 = 32;
    pub const FILTER_LFO_HZ: u16 = 33;
    pub const BEAT_FX_ON: u16 = 34;
    pub const BEAT_FX_TYPE: u16 = 35;
    pub const BEAT_FX_TIME: u16 = 36;
    pub const BEAT_FX_DEPTH: u16 = 37;
    pub const BEAT_FX_TARGET: u16 = 38;
    pub const BEAT_FX_BANDS: u16 = 39;
    pub const CH_SEND: u16 = 40;
    pub const SEND_TYPE: u16 = 41;
    pub const SEND_SIZE: u16 = 42;
    pub const SEND_TIME: u16 = 43;
    pub const SEND_TONE: u16 = 44;
    pub const SEND_RETURN: u16 = 45;
    pub const CH_COMP: u16 = 46;
    pub const CUE_PRE_EQ: u16 = 47;
    pub const MASTER_ISO_ON: u16 = 48;
    pub const MASTER_ISO_HI_DB: u16 = 49;
    pub const MASTER_ISO_MID_DB: u16 = 50;
    pub const MASTER_ISO_LO_DB: u16 = 51;
    pub const MASTER_EQ_ON: u16 = 52;
    pub const MASTER_EQ_HF_DB: u16 = 53;
    pub const MASTER_EQ_MF_DB: u16 = 54;
    pub const MASTER_EQ_LF_DB: u16 = 55;
    pub const MASTER_COLOR: u16 = 56;
    pub const BOOTH_DB: u16 = 57;
    pub const BOOTH_EQ_HI_DB: u16 = 58;
    pub const BOOTH_EQ_LO_DB: u16 = 59;
    pub const DECK_KEY_SHIFT: u16 = 60;
    pub const DECK_START_S: u16 = 61;
    pub const DECK_BRAKE_S: u16 = 62;
    pub const BEAT_FX_BPM: u16 = 63;
    pub const BOOTH_MONO: u16 = 64;
    pub const MASTER_CUE: u16 = 65;
    pub const MASTER_BALANCE: u16 = 66;
    pub const MASTER_MONO: u16 = 67;
    pub const MASTER_ISO_LO_HZ: u16 = 68;
    pub const MASTER_ISO_HI_HZ: u16 = 69;
    pub const CH_MUTE: u16 = 70;
    pub const BEAT_FX_CUE: u16 = 71;
    pub const BEAT_FX_PARAM: u16 = 72;
    pub const CH_SUBMIX: u16 = 73;
    pub const SUBMIX_DB: u16 = 74;
    pub const SUBMIX_HI_DB: u16 = 75;
    pub const SUBMIX_MID_DB: u16 = 76;
    pub const SUBMIX_LO_DB: u16 = 77;
    pub const SUBMIX_COLOR: u16 = 78;
    pub const SUBMIX_RES: u16 = 79;
    pub const SUBMIX_CUE: u16 = 80;
    pub const BEAT_FX_HPF: u16 = 81;
    pub const BEAT_FX_SWING: u16 = 82;
    pub const BEAT_FX_RATE: u16 = 83;
    pub const BEAT_FX_MOD_DEPTH: u16 = 84;
    pub const BEAT_FX_MUTE: u16 = 85;
    pub const BEAT_FX_SHAPE: u16 = 86;
    pub const BEAT_FX_FREEZE: u16 = 87;
    pub const BEAT_FX_POLARITY: u16 = 88;
    pub const CH_COLOR_FX: u16 = 89;
    pub const BOOTH_EQ_MID_DB: u16 = 90;
    pub const MASTER_LIMITER: u16 = 91;
    pub const MASTER_ATT_DB: u16 = 92;
    pub const BOOTH_ATT_DB: u16 = 93;
    pub const DECK_SYNC_RATIO: u16 = 94;
    pub const SEND_CUE: u16 = 95;
    pub const BEAT_FX_PITCH: u16 = 96;
    pub const BEAT_FX_PATTERN: u16 = 97;
    // ADR-092
    pub const BEAT_FX_LPF: u16 = 98;
    pub const BEAT_FX_FINE: u16 = 99;
    pub const BEAT_FX_SCALE: u16 = 100;
    pub const BEAT_FX_UNIT_BPM: u16 = 101;
    pub const BEAT_FX_TEMPO_DECK: u16 = 102;
    pub const BEAT_FX_FOCUS: u16 = 103;
}

fn err_string(buf: &[c_char]) -> String {
    unsafe { CStr::from_ptr(buf.as_ptr()) }.to_string_lossy().into_owned()
}

/// Immutable decoded audio (stereo f32 interleaved, source rate). Refcounted handle.
pub struct Pcm(NonNull<sm_pcm>);
unsafe impl Send for Pcm {}
unsafe impl Sync for Pcm {}
impl Clone for Pcm {
    fn clone(&self) -> Self {
        unsafe { sm_pcm_retain(self.0.as_ptr()) };
        Pcm(self.0)
    }
}
impl Drop for Pcm {
    fn drop(&mut self) {
        unsafe { sm_pcm_release(self.0.as_ptr()) }
    }
}
impl Pcm {
    pub fn decode(path: &str, max_seconds: f64) -> Result<Pcm, String> {
        let c = CString::new(path).map_err(|_| "invalid path".to_string())?;
        let mut err = [0 as c_char; 256];
        let p = unsafe { sm_pcm_decode(c.as_ptr(), max_seconds, err.as_mut_ptr(), err.len()) };
        NonNull::new(p).map(Pcm).ok_or_else(|| err_string(&err))
    }
    pub fn from_interleaved(lr: &[f32], rate: u32) -> Pcm {
        let p = unsafe { sm_pcm_from_interleaved(lr.as_ptr(), (lr.len() / 2) as u64, rate) };
        Pcm(NonNull::new(p).expect("pcm alloc"))
    }
    fn info(&self) -> (u64, u32, u32) {
        let (mut f, mut r, mut c) = (0u64, 0u32, 0u32);
        unsafe { sm_pcm_info(self.0.as_ptr(), &mut f, &mut r, &mut c) };
        (f, r, c)
    }
    pub fn frames(&self) -> u64 { self.info().0 }
    pub fn sample_rate(&self) -> u32 { self.info().1 }
    pub fn source_channels(&self) -> u32 { self.info().2 }
    pub fn data(&self) -> &[f32] {
        let n = self.frames() as usize * 2;
        unsafe { std::slice::from_raw_parts(sm_pcm_data(self.0.as_ptr()), n) }
    }
    pub fn write_wav(&self, path: &str, bits: i32) -> Result<(), String> {
        let c = CString::new(path).map_err(|_| "invalid path".to_string())?;
        match unsafe { sm_pcm_write_wav(self.0.as_ptr(), c.as_ptr(), bits) } {
            0 => Ok(()),
            e => Err(format!("WAV write failed ({e})")),
        }
    }
    fn into_raw(self) -> *mut sm_pcm {
        let p = self.0.as_ptr();
        std::mem::forget(self);
        p
    }
}

/// Immutable beat grid (source frames) with bar positions and confidence.
pub struct Grid(NonNull<sm_grid>);
unsafe impl Send for Grid {}
unsafe impl Sync for Grid {}
impl Clone for Grid {
    fn clone(&self) -> Self {
        unsafe { sm_grid_retain(self.0.as_ptr()) };
        Grid(self.0)
    }
}
impl Drop for Grid {
    fn drop(&mut self) {
        unsafe { sm_grid_release(self.0.as_ptr()) }
    }
}
impl Grid {
    pub fn new(beats: &[f64], beat_in_bar: &[i32], beats_per_bar: i32, confidence: f64) -> Option<Grid> {
        let bib = if beat_in_bar.len() == beats.len() { beat_in_bar.as_ptr() } else { std::ptr::null() };
        let p = unsafe { sm_grid_create(beats.as_ptr(), bib, beats.len(), beats_per_bar, confidence) };
        NonNull::new(p).map(Grid)
    }
    fn into_raw(self) -> *mut sm_grid {
        let p = self.0.as_ptr();
        std::mem::forget(self);
        p
    }
}

#[derive(Clone, Default)]
pub struct Command {
    pub kind: u16,
    pub target: u16,
    pub param: u16,
    pub value: f64,
    pub value2: f64,
    pub at_frame: Option<i64>,
    pub quantize: bool,
    pub pcm: Option<Pcm>,
    pub grid: Option<Grid>,
}

impl Command {
    pub fn new(kind: u16, target: u16, value: f64) -> Self {
        Command { kind, target, value, ..Default::default() }
    }
    pub fn param(param: u16, target: u16, value: f64) -> Self {
        Command { kind: cmd::PARAM, param, target, value, ..Default::default() }
    }
    pub fn at(mut self, frame: i64) -> Self {
        self.at_frame = Some(frame);
        self
    }
    pub fn quantized(mut self, q: bool) -> Self {
        self.quantize = q;
        self
    }
    /// Raw command; handles are borrowed (not retained) here.
    fn raw(&self, id: u64) -> sm_command {
        let mut flags = 0;
        if self.quantize { flags |= SM_FLAG_QUANTIZE; }
        if self.at_frame.is_some() { flags |= SM_FLAG_ABSOLUTE; }
        sm_command {
            id,
            at_frame: self.at_frame.unwrap_or(-1),
            flags,
            type_: self.kind,
            target: self.target,
            param: self.param,
            value: self.value,
            value2: self.value2,
            pcm: self.pcm.as_ref().map(|p| p.0.as_ptr()).unwrap_or(std::ptr::null_mut()),
            grid: self.grid.as_ref().map(|g| g.0.as_ptr()).unwrap_or(std::ptr::null_mut()),
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct EngineConfig {
    pub sample_rate: u32,
    pub output_channels: u32,
    pub active_decks: i32,
}
impl EngineConfig {
    fn raw(&self) -> sm_engine_config {
        sm_engine_config { sample_rate: self.sample_rate, output_channels: self.output_channels, active_decks: self.active_decks, sync_min_confidence: 0.5 }
    }
}

pub struct Engine {
    raw: NonNull<sm_engine>,
    next_id: AtomicU64,
    pub config: EngineConfig,
}
unsafe impl Send for Engine {}
unsafe impl Sync for Engine {}
impl Drop for Engine {
    fn drop(&mut self) {
        unsafe { sm_engine_destroy(self.raw.as_ptr()) }
    }
}

impl Engine {
    pub fn new(config: EngineConfig) -> Engine {
        assert_eq!(unsafe { sm_abi_version() }, SM_ABI_VERSION, "engine library ABI mismatch");
        let p = unsafe { sm_engine_create(&config.raw()) };
        Engine { raw: NonNull::new(p).expect("engine alloc"), next_id: AtomicU64::new(1), config }
    }
    /// Sends a command; returns its id, or Err if the bounded queue is full (visible rejection).
    pub fn send(&self, c: Command) -> Result<u64, String> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let raw = c.raw(id);
        // Engine takes one reference of each handle on acceptance.
        let pcm = c.pcm.clone().map(|p| p.into_raw());
        let grid = c.grid.clone().map(|g| g.into_raw());
        if unsafe { sm_engine_send(self.raw.as_ptr(), &raw) } == 1 {
            Ok(id)
        } else {
            if let Some(p) = pcm { unsafe { sm_pcm_release(p) } }
            if let Some(g) = grid { unsafe { sm_grid_release(g) } }
            Err("engine command queue full".into())
        }
    }
    pub fn acks(&self) -> Vec<sm_ack> {
        let mut v = Vec::new();
        let mut a = sm_ack::default();
        while unsafe { sm_engine_pop_ack(self.raw.as_ptr(), &mut a) } == 1 {
            v.push(a);
        }
        v
    }
    pub fn telemetry(&self) -> Option<sm_telemetry> {
        let mut t = sm_telemetry::default();
        (unsafe { sm_engine_telemetry(self.raw.as_ptr(), &mut t) } == 1).then_some(t)
    }
    pub fn collect(&self) {
        unsafe { sm_engine_collect(self.raw.as_ptr()) }
    }
    /// Headless processing (tests / offline). Never call while a device drives this engine.
    pub fn process(&self, out: &mut [f32]) {
        let frames = out.len() as u32 / self.config.output_channels;
        unsafe { sm_engine_process(self.raw.as_ptr(), out.as_mut_ptr(), frames, std::ptr::null_mut()) }
    }
    pub(crate) fn raw(&self) -> *mut sm_engine { self.raw.as_ptr() }
}

/// Offline render through a separate engine instance (same DSP core).
pub fn render(config: EngineConfig, cmds: &[Command], total_frames: u64, preroll: u64, block: u32) -> Result<Pcm, String> {
    for c in cmds {
        if c.at_frame.is_none() { return Err("render commands need absolute frames".into()); }
    }
    let raws: Vec<sm_command> = cmds.iter().enumerate().map(|(i, c)| c.raw(i as u64 + 1)).collect();
    let mut err = [0 as c_char; 256];
    let p = unsafe { sm_render(&config.raw(), raws.as_ptr(), raws.len(), total_frames, preroll, block, err.as_mut_ptr(), err.len()) };
    NonNull::new(p).map(Pcm).ok_or_else(|| err_string(&err))
}

pub fn engine_version() -> String {
    unsafe { CStr::from_ptr(sm_engine_version()) }.to_string_lossy().into_owned()
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct DeviceInfo {
    pub index: i32,
    pub name: String,
    pub is_default: bool,
    pub max_channels: i32,
    pub native_rate: u32,
    pub backend: String,
}

fn info_from(i: &sm_device_info) -> DeviceInfo {
    DeviceInfo {
        index: i.index,
        name: err_string(&i.name),
        is_default: i.is_default != 0,
        max_channels: i.max_channels,
        native_rate: i.native_rate,
        backend: err_string(&i.backend),
    }
}

pub fn list_devices(null_backend: bool) -> Vec<DeviceInfo> {
    let mut buf: Vec<sm_device_info> = vec![unsafe { std::mem::zeroed() }; 64];
    let n = unsafe { sm_device_list(buf.as_mut_ptr(), 64, null_backend as i32) };
    if n <= 0 { return vec![]; }
    buf[..n as usize].iter().map(info_from).collect()
}

pub struct Device {
    raw: NonNull<sm_device>,
    pub info: DeviceInfo,
}
unsafe impl Send for Device {}
unsafe impl Sync for Device {}
impl Device {
    pub fn open(index: i32, channels: u32, buffer_frames: u32, null_backend: bool) -> Result<Device, String> {
        let mut opened: sm_device_info = unsafe { std::mem::zeroed() };
        let mut err = [0 as c_char; 256];
        let p = unsafe { sm_device_open(index, 0, channels, buffer_frames, null_backend as i32, &mut opened, err.as_mut_ptr(), err.len()) };
        NonNull::new(p).map(|raw| Device { raw, info: info_from(&opened) }).ok_or_else(|| err_string(&err))
    }
    pub fn start(&self, e: &Engine) -> Result<(), String> {
        match unsafe { sm_device_start(self.raw.as_ptr(), e.raw()) } {
            0 => Ok(()),
            -2 => Err("engine format does not match device".into()),
            _ => Err("device start failed".into()),
        }
    }
    pub fn stop(&self) {
        unsafe { sm_device_stop(self.raw.as_ptr()) }
    }
    pub fn stats(&self) -> sm_device_stats {
        let mut s = sm_device_stats::default();
        unsafe { sm_device_stats_get(self.raw.as_ptr(), &mut s) };
        s
    }
}
impl Drop for Device {
    fn drop(&mut self) {
        unsafe { sm_device_close(self.raw.as_ptr()) }
    }
}

// ------------------------------------------------------------------ microphone capture (ADR-098)

/// Input devices (microphones / interface inputs). Loopback or master is never substituted for a microphone.
pub fn list_inputs(null_backend: bool) -> Vec<DeviceInfo> {
    let mut buf: Vec<sm_device_info> = vec![unsafe { std::mem::zeroed() }; 64];
    let n = unsafe { sm_capture_list(buf.as_mut_ptr(), 64, null_backend as i32) };
    if n <= 0 { return vec![]; }
    buf[..n as usize].iter().map(info_from).collect()
}

/// One open input device. Opened on the Talk press and closed on release, so the microphone is held only while talking.
pub struct Capture { raw: NonNull<sm_capture>, pub info: DeviceInfo }
unsafe impl Send for Capture {}
impl Capture {
    pub fn open(index: i32, max_seconds: u32, null_backend: bool) -> Result<Capture, String> {
        let mut opened: sm_device_info = unsafe { std::mem::zeroed() };
        let mut err = [0 as c_char; 256];
        let p = unsafe { sm_capture_open(index, max_seconds, null_backend as i32, &mut opened, err.as_mut_ptr(), err.len()) };
        NonNull::new(p).map(|raw| Capture { raw, info: info_from(&opened) }).ok_or_else(|| err_string(&err))
    }
    pub fn start(&self) -> Result<(), String> {
        if unsafe { sm_capture_start(self.raw.as_ptr()) } == 0 { Ok(()) } else { Err("input device start failed".into()) }
    }
    /// Stops the device and returns everything captured (mono, `rate()` Hz) plus the number of dropped samples.
    pub fn finish(&self) -> (Vec<f32>, u64) {
        unsafe { sm_capture_stop(self.raw.as_ptr()) };
        let mut out = vec![0f32; self.rate() as usize * 64];
        let n = unsafe { sm_capture_read(self.raw.as_ptr(), out.as_mut_ptr(), out.len()) };
        out.truncate(n);
        (out, unsafe { sm_capture_dropped(self.raw.as_ptr()) })
    }
    pub fn rate(&self) -> u32 { unsafe { sm_capture_rate(self.raw.as_ptr()) } }
}
impl Drop for Capture { fn drop(&mut self) { unsafe { sm_capture_close(self.raw.as_ptr()) } } }
