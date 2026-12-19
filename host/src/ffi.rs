//! Raw bindings mirroring engine/include/submotif_engine.h (ABI version 2).
#![allow(non_camel_case_types, dead_code)]
use std::os::raw::{c_char, c_int};

#[repr(C)]
pub struct sm_engine { _p: [u8; 0] }
#[repr(C)]
pub struct sm_pcm { _p: [u8; 0] }
#[repr(C)]
pub struct sm_grid { _p: [u8; 0] }
#[repr(C)]
pub struct sm_device { _p: [u8; 0] }
#[repr(C)]
pub struct sm_capture { _p: [u8; 0] }

pub const SM_FLAG_QUANTIZE: u32 = 1;
pub const SM_FLAG_ABSOLUTE: u32 = 2;

#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct sm_command {
    pub id: u64,
    pub at_frame: i64,
    pub flags: u32,
    pub type_: u16,
    pub target: u16,
    pub param: u16,
    pub value: f64,
    pub value2: f64,
    pub pcm: *mut sm_pcm,
    pub grid: *mut sm_grid,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct sm_ack { pub id: u64, pub frame: i64, pub status: i32, pub reason: i32 }

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct sm_deck_telemetry {
    pub state: i32, pub has_track: i32, pub sync: i32, pub is_master: i32,
    pub loop_active: i32, pub end_reached: i32, pub cue_preview: i32, pub grid_valid: i32,
    pub position: f64, pub track_frames: f64, pub track_rate: f64, pub rate: f64, pub bpm: f64,
    pub beat: f64, pub bar_phase: f64, pub loop_start: f64, pub loop_end: f64, pub cue_point: f64,
    pub peak_l: f32, pub peak_r: f32,
    pub keylock: i32, pub keylock_latency: i32,
    pub reverse: i32, pub slip: i32, pub slip_active: i32, pub loop_armed: i32,
    pub slip_position: f64,
}

/// Must equal the C header's SM_ABI_VERSION; checked when an engine is created.
pub const SM_ABI_VERSION: u32 = 4;
const _: () = assert!(std::mem::size_of::<sm_deck_telemetry>() == 152);

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct sm_telemetry {
    pub engine_frame: u64,
    pub sample_rate: u32, pub output_channels: u32,
    pub last_applied_command: u64,
    pub command_overflows: u64, pub late_commands: u64, pub retire_leaks: u64, pub nonfinite_samples: u64,
    pub master_deck: i32, pub output_mode: i32, pub preview_playing: i32, pub preview_swap_pending: i32,
    pub preview_position: f64, pub preview_frames: f64,
    pub master_peak_l: f32, pub master_peak_r: f32, pub cue_peak_l: f32, pub cue_peak_r: f32,
    pub submix_peak_l: f32, pub submix_peak_r: f32,
    pub decks: [sm_deck_telemetry; 4],
    pub mix_peak_l: f32, pub mix_peak_r: f32, pub cue_bus_peak_l: f32, pub cue_bus_peak_r: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct sm_engine_config { pub sample_rate: u32, pub output_channels: u32, pub active_decks: i32, pub sync_min_confidence: f64 }

#[repr(C)]
#[derive(Clone, Copy)]
pub struct sm_device_info {
    pub name: [c_char; 256],
    pub index: i32, pub is_default: i32, pub max_channels: i32, pub pad: i32,
    pub native_rate: u32,
    pub backend: [c_char; 32],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct sm_device_stats {
    pub callbacks: u64, pub over_deadline: u64,
    pub max_ms: f64, pub p99_ms: f64, pub p999_ms: f64, pub deadline_ms: f64,
    pub sample_rate: u32, pub channels: u32, pub buffer_frames: u32, pub pad: u32,
}

extern "C" {
    pub fn sm_abi_version() -> u32;
    pub fn sm_engine_version() -> *const c_char;
    pub fn sm_pcm_decode(path: *const c_char, max_seconds: f64, err: *mut c_char, err_len: usize) -> *mut sm_pcm;
    pub fn sm_pcm_from_interleaved(lr: *const f32, frames: u64, rate: u32) -> *mut sm_pcm;
    pub fn sm_pcm_info(p: *const sm_pcm, frames: *mut u64, rate: *mut u32, ch: *mut u32);
    pub fn sm_pcm_data(p: *const sm_pcm) -> *const f32;
    pub fn sm_pcm_retain(p: *mut sm_pcm);
    pub fn sm_pcm_release(p: *mut sm_pcm);
    pub fn sm_pcm_write_wav(p: *const sm_pcm, path: *const c_char, bits: c_int) -> c_int;
    pub fn sm_grid_create(beats: *const f64, bib: *const i32, n: usize, bpb: i32, conf: f64) -> *mut sm_grid;
    pub fn sm_grid_retain(g: *mut sm_grid);
    pub fn sm_grid_release(g: *mut sm_grid);
    pub fn sm_engine_create(cfg: *const sm_engine_config) -> *mut sm_engine;
    pub fn sm_engine_destroy(e: *mut sm_engine);
    pub fn sm_engine_send(e: *mut sm_engine, c: *const sm_command) -> c_int;
    pub fn sm_engine_pop_ack(e: *mut sm_engine, out: *mut sm_ack) -> c_int;
    pub fn sm_engine_telemetry(e: *mut sm_engine, out: *mut sm_telemetry) -> c_int;
    pub fn sm_engine_collect(e: *mut sm_engine);
    pub fn sm_engine_process(e: *mut sm_engine, out: *mut f32, frames: u32, tap: *mut f32);
    pub fn sm_render(cfg: *const sm_engine_config, cmds: *const sm_command, n: usize, total: u64, preroll: u64,
                     block: u32, err: *mut c_char, err_len: usize) -> *mut sm_pcm;
    pub fn sm_device_list(out: *mut sm_device_info, max: c_int, use_null: c_int) -> c_int;
    pub fn sm_device_open(index: c_int, rate: u32, channels: u32, buffer: u32, use_null: c_int,
                          opened: *mut sm_device_info, err: *mut c_char, err_len: usize) -> *mut sm_device;
    pub fn sm_device_start(d: *mut sm_device, e: *mut sm_engine) -> c_int;
    pub fn sm_device_stop(d: *mut sm_device);
    pub fn sm_device_close(d: *mut sm_device);
    pub fn sm_device_stats_get(d: *mut sm_device, out: *mut sm_device_stats);
    pub fn sm_capture_list(out: *mut sm_device_info, max: c_int, use_null: c_int) -> c_int;
    pub fn sm_capture_open(index: c_int, max_seconds: u32, use_null: c_int, opened: *mut sm_device_info, err: *mut c_char, err_len: usize) -> *mut sm_capture;
    pub fn sm_capture_start(c: *mut sm_capture) -> c_int;
    pub fn sm_capture_stop(c: *mut sm_capture);
    pub fn sm_capture_read(c: *mut sm_capture, out: *mut f32, max: usize) -> usize;
    pub fn sm_capture_rate(c: *mut sm_capture) -> u32;
    pub fn sm_capture_dropped(c: *mut sm_capture) -> u64;
    pub fn sm_capture_close(c: *mut sm_capture);
}
