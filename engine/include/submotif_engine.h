/* SUBMOTIF engine C ABI. Narrow, exception-free boundary used by the Rust host.
 * Threading: sm_engine_send / pop_ack / telemetry / collect may be called from any
 * host thread. sm_engine_process is called by exactly one thread (device callback or
 * offline renderer). Nothing here may be called from inside a device callback except
 * via the engine itself. */
#ifndef SUBMOTIF_ENGINE_H
#define SUBMOTIF_ENGINE_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

#define SM_ABI_VERSION 4
#define SM_MAX_DECKS 4

typedef struct sm_engine sm_engine;
typedef struct sm_pcm sm_pcm;
typedef struct sm_grid sm_grid;
typedef struct sm_device sm_device;
typedef struct sm_capture sm_capture;

enum sm_cmd_type {
  SM_CMD_NOP = 0, SM_CMD_LOAD, SM_CMD_UNLOAD, SM_CMD_SET_GRID, SM_CMD_PLAY, SM_CMD_PAUSE, SM_CMD_TOGGLE_PLAY,
  SM_CMD_SEEK, SM_CMD_SET_RATE, SM_CMD_NUDGE, SM_CMD_CUE_DOWN, SM_CMD_CUE_UP, SM_CMD_SET_CUE_POINT,
  SM_CMD_LOOP_BEATS, SM_CMD_LOOP_SET, SM_CMD_LOOP_EXIT, SM_CMD_RELOOP, SM_CMD_BEAT_JUMP, SM_CMD_SET_SYNC,
  SM_CMD_SET_MASTER, SM_CMD_PARAM, SM_CMD_PREVIEW_LOAD, SM_CMD_PREVIEW_PLAY, SM_CMD_PREVIEW_STOP, SM_CMD_PANIC,
  SM_CMD_SET_KEYLOCK, /* value > 0.5: pitch-preserving tempo on this deck */
  SM_CMD_SCRATCH, /* value2 > 0.5: hand on platter, value = speed vs normal playback (negative = reverse); else release */
  SM_CMD_SET_REVERSE, /* value > 0.5: play backwards at the current tempo */
  SM_CMD_SET_SLIP, /* value > 0.5: slip mode (scratch/reverse/loop resume where playback would have been) */
  SM_CMD_SLIP_JUMP, /* hot cue: value = frame; value2 > 0.5 pressed, <= 0.5 released (SLIP returns to the shadow playhead) */
  SM_CMD_LOOP_ARM, /* active loop: value = start, value2 = end; engages when playback reaches it; value2 <= value disarms */
  SM_CMD_PREVIEW_SWAP /* pcm = other version; value = boundary period (source frames, 0 = now), value2 = crossfade ms */
};
enum sm_param {
  SM_P_CH_TRIM_DB = 0, SM_P_CH_EQ_LO_DB, SM_P_CH_EQ_LOMID_DB, SM_P_CH_EQ_HIMID_DB, SM_P_CH_EQ_HI_DB, SM_P_CH_FADER,
  SM_P_CH_CUE, SM_P_CH_FILTER_ASSIGN, SM_P_CH_XF_ASSIGN, SM_P_XF_POS, SM_P_XF_CURVE, SM_P_FILTER_MASK,
  SM_P_FILTER_CUTOFF_HZ, SM_P_FILTER_RESONANCE, SM_P_MASTER_DB, SM_P_CUE_DB, SM_P_CUE_MIX, SM_P_OUTPUT_MODE,
  SM_P_PREVIEW_DB, SM_P_PREVIEW_ROUTE,
  SM_P_EQ_PROFILE, /* global: 0 four-band isolator, 1 three-band isolator, 2 classic three-band shelving EQ,
                     3/4 four-band variants (other crossover/mid frequencies), 5 sculpt (contour HPF/LPF + swept bell) */
  SM_P_CH_COLOR,   /* channel one-knob colour filter -1..1 (<0 low-pass, >0 high-pass, 0 off) */
  SM_P_COLOR_RES,  /* global colour PARAMETER 0..1 (FILTER res, CRUSH amount, NOISE level, SWEEP centre) */
  SM_P_COLOR_FX,   /* global sound-colour type: 0 FILTER, 1 CRUSH, 2 NOISE, 3 SWEEP */
  SM_P_CH_FADER_CURVE, /* global channel-fader curve: 0 linear, 1 slow start, 2 fast cut */
  SM_P_FILTER_CRUNCH,  /* per shared filter: pre-filter harmonic drive 0..1 */
  SM_P_CH_CONTOUR_HP_HZ, SM_P_CH_CONTOUR_LP_HZ, SM_P_CH_SCULPT_HZ, SM_P_CH_SCULPT_DB, /* sculpt EQ profile 5 */
  SM_P_CH_DRIVE,       /* channel input drive 0..1 */
  SM_P_FILTER_LP_HZ,   /* per shared filter: extra low-pass stage (>= 19.5 kHz off) */
  SM_P_FILTER_LFO_DEPTH, SM_P_FILTER_LFO_HZ, /* per shared filter LFO on the cut-off */
  SM_P_BEAT_FX_ON, /* global beat FX on 0/1 */
  SM_P_BEAT_FX_TYPE, /* global beat FX type (fx::BeatType) */
  SM_P_BEAT_FX_TIME, /* beats (timed types), size 0..1 (reverb), -1..1 (pitch) */
  SM_P_BEAT_FX_DEPTH, /* LEVEL/DEPTH 0..1 */
  SM_P_BEAT_FX_TARGET, /* bits 0-3 channels, 4 CF.A, 5 CF.B, 6 master */
  SM_P_BEAT_FX_BANDS, /* FX FREQUENCY bits 1 low, 2 mid, 4 high */
  SM_P_CH_SEND, /* per channel send level 0..1 (post-fader) */
  SM_P_SEND_TYPE, /* 0 short delay, 1 long delay, 2 dub echo, 3 reverb */
  SM_P_SEND_SIZE, /* send SIZE/FEEDBACK 0..1 */
  SM_P_SEND_TIME, /* send TIME 0..1 */
  SM_P_SEND_TONE, /* send TONE -1 LPF .. +1 HPF */
  SM_P_SEND_RETURN, /* send return level to master 0..1 */
  SM_P_CH_COMP, /* per channel one-knob compressor 0..1 */
  SM_P_CUE_PRE_EQ, /* global cue tap before EQ 0/1 */
  SM_P_MASTER_ISO_ON, /* master isolator on 0/1 */
  SM_P_MASTER_ISO_HI_DB, /* master isolator HI dB (-80..6) */
  SM_P_MASTER_ISO_MID_DB, /* master isolator MID dB */
  SM_P_MASTER_ISO_LO_DB, /* master isolator LOW dB */
  SM_P_MASTER_EQ_ON, /* master EQ on 0/1 */
  SM_P_MASTER_EQ_HF_DB, /* master EQ HF dB (-20..6) */
  SM_P_MASTER_EQ_MF_DB, /* master EQ MF dB */
  SM_P_MASTER_EQ_LF_DB, /* master EQ LF dB */
  SM_P_MASTER_COLOR, /* master one-knob filter -1 LPF .. +1 HPF */
  SM_P_BOOTH_DB, /* booth level dB (outputs 5/6) */
  SM_P_BOOTH_EQ_HI_DB, /* booth EQ HI dB (-12..6) */
  SM_P_BOOTH_EQ_LO_DB, /* booth EQ LOW dB */
  SM_P_DECK_KEY_SHIFT, /* per deck key shift in semitones (-12..12) */
  SM_P_DECK_START_S, /* per deck vinyl start time s (0 = instant) */
  SM_P_DECK_BRAKE_S, /* per deck vinyl brake time s (0 = instant) */
  SM_P_BEAT_FX_BPM, /* beat FX tempo: 0 = AUTO (master deck), > 0 = TAP/manual BPM */
  SM_P_BOOTH_MONO, /* booth output summed to mono 0/1 */
  SM_P_MASTER_CUE, /* master channel CUE into the headphone cue bus 0/1 */
  SM_P_MASTER_BALANCE, /* master L/R balance -1..1 */
  SM_P_MASTER_MONO, /* master output summed to mono 0/1 */
  SM_P_MASTER_ISO_LO_HZ, SM_P_MASTER_ISO_HI_HZ, /* master isolator crossovers (Hz) */
  SM_P_CH_MUTE, /* per channel mute 0/1 */
  SM_P_BEAT_FX_CUE, /* beat FX output to the headphone cue 0/1 (previews the effect while off) */
  SM_P_BEAT_FX_PARAM, /* beat FX sub-parameter 0..1 (feedback / resonance / tone / duty); < 0 = default */
  SM_P_CH_SUBMIX, /* per channel: post-fader into the submix bus 0/1 */
  SM_P_SUBMIX_DB, /* submix level dB (<= -59.9 silent) */
  SM_P_SUBMIX_HI_DB, SM_P_SUBMIX_MID_DB, SM_P_SUBMIX_LO_DB, /* submix isolator (-80 kill .. +6) */
  SM_P_SUBMIX_COLOR, /* submix one-knob filter -1 LPF .. +1 HPF */
  SM_P_SUBMIX_RES, /* submix filter resonance 0..1 */
  SM_P_SUBMIX_CUE, /* submix into the headphone cue 0/1 */
  SM_P_BEAT_FX_HPF, SM_P_BEAT_FX_SWING, SM_P_BEAT_FX_RATE, SM_P_BEAT_FX_MOD_DEPTH, SM_P_BEAT_FX_MUTE, SM_P_BEAT_FX_SHAPE,
  SM_P_BEAT_FX_FREEZE, SM_P_BEAT_FX_POLARITY, /* beat FX sub-parameters (see engine.h) */
  SM_P_CH_COLOR_FX, /* per channel sound-colour type (-1 = global) */
  SM_P_BOOTH_EQ_MID_DB, SM_P_MASTER_LIMITER, SM_P_MASTER_ATT_DB, SM_P_BOOTH_ATT_DB,
  SM_P_DECK_SYNC_RATIO, /* per deck sync tempo ratio 0.5 / 1 / 2 */
  SM_P_SEND_CUE, /* send/return into the headphone cue 0/1 */
  SM_P_BEAT_FX_PITCH, /* TIMEWARP pitch shift semitones */
  SM_P_BEAT_FX_PATTERN, /* BEAT BREAK 16-step mask */
  SM_P_BEAT_FX_LPF, /* wet low-pass 0..1 (0 = off, 1 = 200 Hz); DISTORTION LPF */
  SM_P_BEAT_FX_FINE, /* HP/LP FILTER fine-fluctuation cycle 0..1 (< 0 = none) */
  SM_P_BEAT_FX_SCALE, /* FADER SYNTH / FADER PITCH scale index */
  SM_P_BEAT_FX_UNIT_BPM, /* this unit's own tempo (0 = shared) */
  SM_P_BEAT_FX_TEMPO_DECK, /* this unit follows deck N's tempo and phase (-1 = shared) */
  SM_P_BEAT_FX_FOCUS, /* RESO GATE resonator frequency 0..1 */
  SM_P_COUNT /* note: every SM_P_BEAT_FX_* parameter's target selects the effect unit (0..7) */
};
#define SM_FLAG_QUANTIZE 1u
#define SM_FLAG_ABSOLUTE 2u

typedef struct sm_command {
  uint64_t id;       /* host id, echoed in acks (0 = no ack) */
  int64_t at_frame;  /* with SM_FLAG_ABSOLUTE: engine frame */
  uint32_t flags;
  uint16_t type;     /* sm_cmd_type */
  uint16_t target;   /* deck / channel / filter index */
  uint16_t param;    /* sm_param for SM_CMD_PARAM */
  double value, value2;
  sm_pcm* pcm;       /* LOAD / PREVIEW_LOAD / PREVIEW_SWAP: ownership of one reference moves to engine on accept */
  sm_grid* grid;     /* LOAD / SET_GRID: same */
} sm_command;

typedef struct sm_ack { uint64_t id; int64_t frame; int32_t status; int32_t reason; } sm_ack;

typedef struct sm_deck_telemetry {
  int32_t state, has_track, sync, is_master, loop_active, end_reached, cue_preview, grid_valid;
  double position, track_frames, track_rate, rate, bpm, beat, bar_phase, loop_start, loop_end, cue_point;
  float peak_l, peak_r;
  int32_t keylock, keylock_latency; /* keylock latency (output frames) is compensated by look-ahead */
  int32_t reverse, slip, slip_active, loop_armed;
  double slip_position;              /* where normal playback would be during a slip action */
} sm_deck_telemetry;

typedef struct sm_telemetry {
  uint64_t engine_frame;
  uint32_t sample_rate, output_channels;
  uint64_t last_applied_command;
  uint64_t command_overflows, late_commands, retire_leaks, nonfinite_samples;
  int32_t master_deck, output_mode, preview_playing, preview_swap_pending; /* was pad */
  double preview_position, preview_frames;
  float master_peak_l, master_peak_r, cue_peak_l, cue_peak_r;
  float submix_peak_l, submix_peak_r;
  sm_deck_telemetry decks[SM_MAX_DECKS];
  /* ABI 4: pre-master mix-bus peak (after the master isolator/EQ/filter, before master level, attenuator, balance, limiter, mono)
     and the cue-bus peak (before the CUE/MIX blend and the headphone level) */
  float mix_peak_l, mix_peak_r, cue_bus_peak_l, cue_bus_peak_r;
} sm_telemetry;

typedef struct sm_engine_config {
  uint32_t sample_rate, output_channels;
  int32_t active_decks;
  double sync_min_confidence;
} sm_engine_config;

typedef struct sm_device_info {
  char name[256];
  int32_t index, is_default, max_channels, pad;
  uint32_t native_rate;
  char backend[32];
} sm_device_info;

typedef struct sm_device_stats {
  uint64_t callbacks, over_deadline;
  double max_ms, p99_ms, p999_ms, deadline_ms;
  uint32_t sample_rate, channels, buffer_frames, pad;
} sm_device_stats;

uint32_t sm_abi_version(void);
const char* sm_engine_version(void);

/* Decoded source audio (off audio thread). */
sm_pcm* sm_pcm_decode(const char* path, double max_seconds, char* err, size_t err_len);
sm_pcm* sm_pcm_from_interleaved(const float* lr, uint64_t frames, uint32_t sample_rate);
void sm_pcm_info(const sm_pcm* p, uint64_t* frames, uint32_t* sample_rate, uint32_t* source_channels);
const float* sm_pcm_data(const sm_pcm* p); /* interleaved stereo float32 */
void sm_pcm_retain(sm_pcm* p);
void sm_pcm_release(sm_pcm* p);
/* bits: 16, 24 (TPDF dither for 16 only) or 32 (float). Returns 0 on success. */
int sm_pcm_write_wav(const sm_pcm* p, const char* path, int bits);

sm_grid* sm_grid_create(const double* beats, const int32_t* beat_in_bar, size_t n, int32_t beats_per_bar,
                        double confidence);
void sm_grid_retain(sm_grid* g);
void sm_grid_release(sm_grid* g);

sm_engine* sm_engine_create(const sm_engine_config* cfg);
void sm_engine_destroy(sm_engine* e);
int sm_engine_send(sm_engine* e, const sm_command* c); /* 1 accepted, 0 queue full */
int sm_engine_pop_ack(sm_engine* e, sm_ack* out);
int sm_engine_telemetry(sm_engine* e, sm_telemetry* out);
void sm_engine_collect(sm_engine* e);
void sm_engine_process(sm_engine* e, float* out, uint32_t frames, float* record_tap_lr);

/* Offline render with a separate engine instance and the same DSP core. Commands must
 * carry SM_FLAG_ABSOLUTE frames (pre-roll included). Returns a new stereo PCM handle of
 * total_frames - preroll_frames frames, or NULL with err. */
sm_pcm* sm_render(const sm_engine_config* cfg, const sm_command* cmds, size_t n_cmds, uint64_t total_frames,
                  uint64_t preroll_frames, uint32_t block_frames, char* err, size_t err_len);

/* Audio devices via miniaudio. use_null_backend=1 selects the silent null backend. */
int sm_device_list(sm_device_info* out, int max, int use_null_backend);
sm_device* sm_device_open(int index, uint32_t sample_rate, uint32_t channels, uint32_t buffer_frames,
                          int use_null_backend, sm_device_info* opened, char* err, size_t err_len);
int sm_device_start(sm_device* d, sm_engine* e);
void sm_device_stop(sm_device* d);
void sm_device_close(sm_device* d);
void sm_device_stats_get(sm_device* d, sm_device_stats* out);

/* Microphone capture for Talk (ADR-098): a separate input device, mono float at the device's native rate.
 * The callback only fills a preallocated ring of max_seconds; read/stop/close are host-thread calls. */
int sm_capture_list(sm_device_info* out, int max, int use_null_backend);
sm_capture* sm_capture_open(int index, uint32_t max_seconds, int use_null_backend, sm_device_info* opened, char* err, size_t err_len);
int sm_capture_start(sm_capture* c);
void sm_capture_stop(sm_capture* c);
size_t sm_capture_read(sm_capture* c, float* out, size_t max);
uint32_t sm_capture_rate(sm_capture* c);
uint64_t sm_capture_dropped(sm_capture* c);
uint64_t sm_capture_captured(sm_capture* c);
void sm_capture_close(sm_capture* c);

#ifdef __cplusplus
}
#endif
#endif
