// SUBMOTIF real-time core: decks, profile mixer graph, scheduler and telemetry.
// One Engine instance per render context (live device, preview, offline). The same
// code path renders live and offline; only the driver differs.
#pragma once
#include <atomic>
#include <cstdint>
#include <mutex>

#include "dsp.h"
#include "pcm.h"
#include "spsc.h"

namespace sm {

constexpr int kMaxDecks = 4;
constexpr int kControlTick = 32;  // control-rate decisions happen at absolute multiples of this frame count
constexpr int kNumFilters = 2;
constexpr int kMaxPending = 512;

enum class Cmd : uint16_t {
  Nop = 0,
  // deck transport (target = deck index)
  Load, Unload, SetGrid, Play, Pause, TogglePlay, Seek, SetRate, Nudge, CueDown, CueUp, SetCuePoint,
  LoopBeats, LoopSet, LoopExit, Reloop, BeatJump, SetSync, SetMaster,
  // mixer params (target = channel / filter index, value = physical unit)
  Param,
  // preview player (rendered audition audio)
  PreviewLoad, PreviewPlay, PreviewStop,
  // safety
  Panic,
  // deck keylock (value > 0.5 = on); appended to keep earlier numbering
  SetKeylock,
  // jog/platter scratch: value2 > 0.5 = hand on the platter, value = platter speed relative to normal
  // forward playback (negative = backwards, 0 = held); value2 <= 0.5 = released
  Scratch,
  // value > 0.5: play backwards at the current tempo (CDJ-style REVERSE)
  SetReverse,
  // value > 0.5: SLIP mode — while scratching, reversing or looping the track keeps running silently and
  // playback resumes where it would have been when the action ends
  SetSlip,
};

enum class Param : uint16_t {
  ChTrimDb = 0, ChEqLoDb, ChEqLoMidDb, ChEqHiMidDb, ChEqHiDb, ChFader, ChCue, ChFilterAssign, ChXfAssign,
  XfPos, XfCurve, FilterMask, FilterCutoffHz, FilterResonance,
  MasterDb, CueDb, CueMix, OutputMode, PreviewDb, PreviewRoute,
  EqProfile,  // global: 0 four-band isolator, 1 three-band isolator, 2 classic three-band shelving EQ
  ChColor,    // channel one-knob "colour" filter, -1..1: <0 low-pass sweeping down, >0 high-pass sweeping up, 0 off
  ColorRes,   // global colour PARAMETER 0..1 (FILTER: resonance, CRUSH: amount, NOISE: level, SWEEP: centre freq)
  ColorFx,    // global sound-colour type: 0 FILTER, 1 CRUSH, 2 NOISE, 3 SWEEP
  ChFaderCurve,  // global channel-fader curve: 0 linear, 1 slow start (steep near top), 2 fast cut
  FilterCrunch,  // per shared filter: pre-filter harmonic drive 0..1
  ChContourHpHz, ChContourLpHz, ChSculptHz, ChSculptDb,  // sculpt EQ profile (5): contour HPF/LPF, swept bell
  ChDrive,        // channel input drive 0..1 (pre-EQ saturation; 0 = clean)
  FilterLpHz,     // per shared filter: extra low-pass stage after the filter (>= 19.5 kHz = off)
  FilterLfoDepth, FilterLfoHz,  // per shared filter: LFO on the cut-off (depth 0..1 = ±0..3 octaves)
  Count
};

enum CmdFlags : uint32_t {
  kQuantize = 1u << 0,   // defer to next beat boundary
  kAbsolute = 1u << 1,   // atFrame is an absolute engine frame
};

enum class DeckState : int32_t { Empty = 0, Paused = 1, Playing = 2 };

enum class OutputMode : int32_t { Auto = 0, StereoMaster = 1, StereoCue = 2, SplitMono = 3 };

struct Command {
  uint64_t id = 0;
  int64_t atFrame = -1;  // with kAbsolute: engine frame; otherwise applied as soon as dequeued
  uint32_t seq = 0;
  uint32_t flags = 0;
  Cmd type = Cmd::Nop;
  uint16_t target = 0;
  uint16_t param = 0;
  uint16_t pad = 0;
  double value = 0, value2 = 0;
  void* ptr = nullptr;   // PcmBuffer* (Load/PreviewLoad)
  void* ptr2 = nullptr;  // BeatGrid* (Load/SetGrid)
};

enum class AckStatus : int32_t { Applied = 0, Rejected = 1, AppliedLate = 2 };
struct Ack {
  uint64_t id;
  int64_t frame;
  AckStatus status;
  int32_t reason;  // 0 none, 1 no track, 2 no grid/low confidence, 3 pending overflow, 4 invalid
};

struct DeckTelemetry {
  int32_t state, hasTrack, sync, isMaster, loopActive, endReached, cuePreview, gridValid;
  double position, trackFrames, trackRate, rate, bpm, beat, barPhase, loopStart, loopEnd, cuePoint;
  float peakL, peakR;
  int32_t keylock, keylockLatency;  // latency in output frames, compensated by look-ahead
  int32_t reverse, slip, slipActive, pad;
  double slipPosition;
};
struct Telemetry {
  uint64_t engineFrame;
  uint32_t sampleRate, outputChannels;
  uint64_t lastAppliedCommand;
  uint64_t commandOverflows, lateCommands, retireLeaks, nonFiniteSamples;
  int32_t masterDeck, outputMode, previewPlaying, pad;
  double previewPosition, previewFrames;
  float masterPeakL, masterPeakR, cuePeakL, cuePeakR;
  DeckTelemetry decks[kMaxDecks];
};

struct EngineConfig {
  uint32_t sampleRate = 48000;
  uint32_t outputChannels = 2;
  int activeDecks = 2;
  double syncMinConfidence = 0.5;
  double declickSeconds = 0.002;    // crossfade length for jumps, loop wraps and pauses
  double startRampSeconds = 0.0007; // fade-in on play start (first sample non-zero)
};

class Engine {
 public:
  explicit Engine(const EngineConfig& cfg);
  ~Engine();
  Engine(const Engine&) = delete;
  Engine& operator=(const Engine&) = delete;

  // ---- host side (any non-audio thread; serialised by an internal producer mutex) ----
  // Returns false if the command queue is full (command NOT accepted; ownership of
  // ptr handles stays with caller). Handles in accepted commands are owned by engine.
  bool send(Command c);
  bool popAck(Ack& out) { return acks_.pop(out); }
  bool readTelemetry(Telemetry& out) const;
  // Release retired handles. Call periodically from a host thread.
  void collectGarbage();
  const EngineConfig& config() const { return cfg_; }

  // ---- audio side (exactly one thread at a time) ----
  // Renders `frames` frames into interleaved `out` with config().outputChannels channels.
  void process(float* out, uint32_t frames);
  // Optional separate record tap (master pre master-volume, excludes cue), stereo interleaved.
  void setRecordTap(float* tapLR) { recordTap_ = tapLR; }

  uint64_t frame() const { return frame_; }

 private:
  struct Voice {  // one read head
    double pos = 0;
    int remaining = 0;  // frames left in ramp
    int total = 1;
    bool active = false;
  };
  struct DeckRt {
    struct Keylock* kl = nullptr;  // owned; allocated at construction (never in the callback)
    bool keylock = false, klJump = false;
    PcmBuffer* pcm = nullptr;
    BeatGrid* grid = nullptr;
    DeckState state = DeckState::Empty;
    double pos = 0;          // main read head (source frames)
    double rate = 1.0;       // user/sync tempo ratio
    double nudge = 0.0;      // temporary relative offset (user)
    double syncCorr = 0.0;   // phase correction
    bool sync = false, cuePreview = false, endReached = false;
    bool scratch = false;          // hand on the platter: read head follows scratchVel (smoothed)
    double scratchTarget = 0.0, scratchVel = 0.0;
    bool reverse = false, slip = false, slipActive = false;
    double slipPos = 0.0;          // where normal playback would be while a slip action runs
    double cuePoint = 0;
    bool loopActive = false, loopValid = false;
    double loopStart = 0, loopEnd = 0;
    Voice tail;              // fading-out previous trajectory
    int fadeIn = 0, fadeInTotal = 1;
    bool fadingOut = false;  // main head fading to silence then pausing
    float buf[kControlTick * 2];
    dsp::PeakMeter mL, mR;
  };
  struct ChannelRt {
    // LO/HI: Linkwitz-Riley 4th-order isolator splits (flat-magnitude when neutral,
    // full kill at -inf); LO-MID/HI-MID: peaking biquads. Functional approximation.
    dsp::Smoother trim, fader, loGain, hiGain, midDb[2], midGain;
    dsp::Biquad loLP[2], loHP[2], hiLP[2], hiHP[2], mid[2], shelfLo, shelfHi;
    double midApplied[2] = {1e9, 1e9}, shelfApplied[2] = {1e9, 1e9};
    bool cue = false;
    int filterAssign = 0, xfAssign = 0;
    dsp::Svf svf[kNumFilters];
    dsp::Smoother color;
    dsp::Smoother contourHp, contourLp, sculptHz, sculptDb, drive;  // sculpt profile (log Hz for frequencies)
    double sculptApplied[4] = {1e9, 1e9, 1e9, 1e9};
    dsp::Svf svfLp[kNumFilters];
    dsp::Svf colorSvf;
    int colorMode = 0;       // FILTER: 0 off, 1 LP, 4 HP; SWEEP: 5 notch, 2 band-pass; CRUSH/NOISE: post filter
    double colorApplied = 1e9, colorResApplied = -1;
    int colorFxApplied = -1;
    bool colorOn = false;
    double colorWet = 0.0, crushStep = 0.0, noiseLevel = 0.0;
    int crushHold = 1, crushPhase = 0;
    double crushHeld[2] = {0, 0};
    uint32_t noiseState = 0x9E3779B9u;
  };
  dsp::Smoother colorRes_;
  int colorFx_ = 0, faderCurve_ = 0;
  struct FilterRt {
    int mask = 0;
    double crunch = 0.0;
    dsp::Smoother lpCut;            // log Hz
    double appliedLp = -1;
    bool lpOn = false;
    double lfoDepth = 0.0, lfoHz = 1.0, lfoPhase = 0.0;
    dsp::Smoother cutoff, res;
    double appliedCut = -1, appliedRes = -1;
  };

  void drainCommands();
  bool schedule(const Command& c);
  void apply(const Command& c, bool late);
  void ack(uint64_t id, AckStatus st, int32_t reason);
  void controlTick();
  void renderSub(float* out, uint32_t offset, uint32_t n);
  void renderDeck(DeckRt& d, uint32_t n);
  void renderDeckKeylock(DeckRt& d, uint32_t n);
  void renderDeckScratch(DeckRt& d, uint32_t n);
  void beginSlip(DeckRt& d);
  void endSlip(DeckRt& d);
  void primeKeylock(DeckRt& d, double step);
  void jump(DeckRt& d, double newPos);
  void startTail(DeckRt& d);
  void retire(void* p, int kind);
  int resolveMaster() const;
  double deckStep(const DeckRt& d) const;
  double framesToNextBeat(const DeckRt& d) const;
  void publishTelemetry();
  void configureProfile(int p);

  EngineConfig cfg_;
  double fs_;
  uint64_t frame_ = 0;
  float* recordTap_ = nullptr;

  SpscRing<Command> cmds_;
  SpscRing<Ack> acks_;
  struct Retired { void* p; int32_t kind; };
  SpscRing<Retired> retired_;
  std::mutex producerMutex_;  // host-side producers only; never taken by the callback
  uint32_t seqCounter_ = 0;

  Command pending_[kMaxPending];
  int pendingCount_ = 0;

  DeckRt decks_[kMaxDecks];
  ChannelRt ch_[kMaxDecks];
  FilterRt filters_[kNumFilters];
  double params_[int(Param::Count)][kMaxDecks] = {};
  int masterDeck_ = -1;
  int xfCurve_ = 0;
  int eqProfile_ = 0, eqProfileApplied_ = 0;
  dsp::Smoother xfPos_, masterGain_, cueGain_, cueMix_, previewGain_;
  OutputMode outputMode_ = OutputMode::Auto;
  int previewRoute_ = 0;

  PcmBuffer* preview_ = nullptr;
  double previewPos_ = 0;
  bool previewPlaying_ = false;

  dsp::PeakMeter mMasterL_, mMasterR_, mCueL_, mCueR_;
  double meterDecay_;

  uint64_t lastApplied_ = 0, overflows_ = 0, late_ = 0, retireLeaks_ = 0, nonFinite_ = 0;
  std::atomic<uint32_t> overflowsHost_{0};

  mutable std::atomic<uint32_t> telSeq_{0};
  Telemetry tel_{};
};

}  // namespace sm
