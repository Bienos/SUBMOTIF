#include "engine.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <vector>

#include "signalsmith-stretch.h"
#if defined(__x86_64__) || defined(_M_X64) || defined(__i386__)
#include <xmmintrin.h>
#endif

namespace sm {

// Per-deck pitch-preserving tempo (Signalsmith Stretch, MIT, vendored; ADR-044 §3, ADR-046).
// The generator reads the source at native pitch (sample-rate conversion only); the stretcher consumes
// speed x n generator frames per n output frames (time-stretch mode, qualified to <0.02 cents).
// Its latency is hidden by running the generator ahead of the audible clock d.pos, so onsets land
// where varispeed playback would put them.
struct Keylock {
  using Stretch = signalsmith::stretch::SignalsmithStretch<float>;
  static constexpr double kMaxSpeed = 4.5;
  Stretch st{20261213L};  // fixed seed: offline renders are reproducible
  int inLat = 0, outLat = 0;
  std::vector<float> primeL, primeR, inL, inR, outL, outR, tailL, tailR;
  int tailLen = 0, tailPos = 0;
  double g = 0;                      // generator head (source frames)
  double ratio = 1, tickAcc = 0;     // input frames per output frame (this tick), fractional carry
  int tickM = 0;                     // output frames rendered since the last control tick
  double gTailPos = 0;               // generator-domain crossfade for loop wraps / large re-syncs
  int gTailRem = 0, gTailTotal = 1;
  bool wasPlaying = false;
  int fadeOut = 0, fadeOutTotal = 1;
  Keylock(double fs, int declick) {
    st.presetDefault(2, float(fs), true);  // split computation: spread FFT bursts across callbacks
    inLat = st.inputLatency();
    outLat = st.outputLatency();
    const size_t primeMax = size_t(inLat + kMaxSpeed * outLat) + 8;
    primeL.assign(primeMax, 0.f); primeR.assign(primeMax, 0.f);
    const size_t inMax = size_t(kMaxSpeed * 1.05 * std::max(kControlTick, declick)) + 8;
    inL.assign(inMax, 0.f); inR.assign(inMax, 0.f);
    outL.assign(kControlTick, 0.f); outR.assign(kControlTick, 0.f);
    tailL.assign(size_t(declick), 0.f); tailR.assign(size_t(declick), 0.f);
    gTailTotal = fadeOutTotal = std::max(1, declick);
  }
  // Generator frames to consume for output frames [tickM, tickM + n) of this tick (split-independent).
  int take(int n) {
    const int m0 = tickM, m1 = tickM + n;
    tickM = m1;
    return int(std::floor(tickAcc + m1 * ratio) - std::floor(tickAcc + m0 * ratio));
  }
};

namespace {
// Flush denormals to zero while processing (decaying filter states on silent
// channels otherwise cost 10-100x CPU). Restores the caller's mode on exit.
struct DenormalGuard {
#if defined(__x86_64__) || defined(_M_X64) || defined(__i386__)
  unsigned int saved = _mm_getcsr();
  DenormalGuard() { _mm_setcsr(saved | 0x8040); }  // FTZ | DAZ
  ~DenormalGuard() { _mm_setcsr(saved); }
#elif defined(__aarch64__)
  uint64_t saved = 0;
  DenormalGuard() {
    asm volatile("mrs %0, fpcr" : "=r"(saved));
    asm volatile("msr fpcr, %0" ::"r"(saved | (uint64_t(1) << 24)));  // FZ
  }
  ~DenormalGuard() { asm volatile("msr fpcr, %0" ::"r"(saved)); }
#endif
};

constexpr double kLoHz = 180.0, kLoMidHz = 350.0, kHiMidHz = 1100.0, kHiHz = 3000.0;
constexpr double kMidQ = 0.9;
// Four-band isolator variants: LO/HI crossovers, LO-MID/HI-MID peak centres and the mid cut/boost range.
struct Band4 { double lo, lm, hm, hi, midMin, midMax; };
constexpr Band4 kBand4[3] = {
  {180.0, 350.0, 1100.0, 3000.0, -27.0, 10.0},   // profile 0
  {220.0, 320.0, 1800.0, 2400.0, -30.0, 6.0},    // profile 3
  {200.0, 400.0, 1200.0, 3000.0, -26.0, 6.0},    // profile 4
};
inline bool isFourBand(int p) { return p == 0 || p == 3 || p == 4; }
inline const Band4& band4(int p) { return kBand4[p == 3 ? 1 : p == 4 ? 2 : 0]; }
// generic three-band profiles (functional approximations, no hardware claimed)
constexpr double kIso3LoHz = 300.0, kIso3HiHz = 4000.0;
constexpr double kClassicLoHz = 100.0, kClassicMidHz = 1000.0, kClassicHiHz = 10000.0;
constexpr double kButterQ = 0.70710678118654752;
constexpr int kKindPcm = 0, kKindGrid = 1;

inline double killGain(double db) { return db <= -80.0 ? 0.0 : dsp::dbToGain(std::min(db, 6.0)); }

inline float readSinc(const PcmBuffer* pcm, double pos, int ch) {
  const auto& tab = dsp::SincTable::get().table;
  const double fl = std::floor(pos);
  const int64_t i = static_cast<int64_t>(fl);
  const double ph = (pos - fl) * dsp::SincTable::kPhases;
  const int p0 = static_cast<int>(ph);
  const float pf = static_cast<float>(ph - p0);
  const float* r0 = &tab[p0 * dsp::SincTable::kTaps];
  const float* r1 = r0 + dsp::SincTable::kTaps;
  const int64_t first = i - (dsp::SincTable::kHalf - 1);
  const int64_t n = static_cast<int64_t>(pcm->frames);
  const float* s = pcm->samples.data();
  float acc = 0.f;
  if (first >= 0 && first + dsp::SincTable::kTaps <= n) {
    const float* x = s + first * 2 + ch;
    for (int t = 0; t < dsp::SincTable::kTaps; ++t) acc += x[t * 2] * (r0[t] + pf * (r1[t] - r0[t]));
  } else {
    for (int t = 0; t < dsp::SincTable::kTaps; ++t) {
      const int64_t k = first + t;
      if (k < 0 || k >= n) continue;
      acc += s[k * 2 + ch] * (r0[t] + pf * (r1[t] - r0[t]));
    }
  }
  return acc;
}
}  // namespace

Engine::Engine(const EngineConfig& cfg)
    : cfg_(cfg), fs_(double(cfg.sampleRate)), cmds_(1024), acks_(2048), retired_(256) {
  (void)dsp::SincTable::get();  // build table off the audio thread
  cfg_.activeDecks = std::clamp(cfg_.activeDecks, 1, kMaxDecks);
  const double tickRate = fs_ / kControlTick;
  for (int c = 0; c < kMaxDecks; ++c) {
    auto& ch = ch_[c];
    ch.trim.setTimeConstant(0.005, fs_); ch.trim.reset(1.0);
    ch.fader.setTimeConstant(0.004, fs_); ch.fader.reset(1.0);
    ch.loGain.setTimeConstant(0.008, fs_); ch.loGain.reset(1.0);
    ch.hiGain.setTimeConstant(0.008, fs_); ch.hiGain.reset(1.0);
    ch.midGain.setTimeConstant(0.008, fs_); ch.midGain.reset(1.0);
    ch.shelfLo.setIdentity(); ch.shelfHi.setIdentity();
    for (auto& m : ch.midDb) { m.setTimeConstant(0.02, tickRate); m.reset(0.0); }
    ch.color.setTimeConstant(0.015, tickRate); ch.color.reset(0.0);
    ch.contourHp.setTimeConstant(0.015, tickRate); ch.contourHp.reset(std::log(20.0));
    ch.contourLp.setTimeConstant(0.015, tickRate); ch.contourLp.reset(std::log(20000.0));
    ch.sculptHz.setTimeConstant(0.015, tickRate); ch.sculptHz.reset(std::log(1000.0));
    ch.sculptDb.setTimeConstant(0.015, tickRate); ch.sculptDb.reset(0.0);
    ch.drive.setTimeConstant(0.01, tickRate); ch.drive.reset(0.0);
    for (int s = 0; s < 2; ++s) {
      ch.loLP[s].setLowpass(fs_, kLoHz, kButterQ); ch.loHP[s].setHighpass(fs_, kLoHz, kButterQ);
      ch.hiLP[s].setLowpass(fs_, kHiHz, kButterQ); ch.hiHP[s].setHighpass(fs_, kHiHz, kButterQ);
    }
    ch.mid[0].setPeaking(fs_, kLoMidHz, kMidQ, 0.0);
    ch.mid[1].setPeaking(fs_, kHiMidHz, kMidQ, 0.0);
    ch.midApplied[0] = ch.midApplied[1] = 0.0;
    params_[int(Param::ChFader)][c] = 1.0;
  }
  for (auto& f : filters_) {
    f.cutoff.setTimeConstant(0.015, tickRate); f.cutoff.reset(std::log(1000.0));
    f.res.setTimeConstant(0.015, tickRate); f.res.reset(0.2);
    f.lpCut.setTimeConstant(0.015, tickRate); f.lpCut.reset(std::log(20000.0));
  }
  colorRes_.setTimeConstant(0.015, tickRate); colorRes_.reset(0.3);
  xfPos_.setTimeConstant(0.003, fs_); xfPos_.reset(0.0);
  masterGain_.setTimeConstant(0.005, fs_); masterGain_.reset(1.0);
  cueGain_.setTimeConstant(0.005, fs_); cueGain_.reset(1.0);
  cueMix_.setTimeConstant(0.005, fs_); cueMix_.reset(0.0);
  previewGain_.setTimeConstant(0.005, fs_); previewGain_.reset(1.0);
  // effects and master/booth processing: every buffer is sized here, never in the callback
  for (int u = 0; u < kFxUnits; ++u) beatFx_[u].init(fs_, u < 2 ? 8.0 : 4.0);  // FX 1/2: 8 s; chain slots 4 s
  for (auto& ct : colorTail_) ct.init(fs_);
  sendFx_.init(fs_);
  sendReturn_.setTimeConstant(0.01, fs_); sendReturn_.reset(0.0);
  for (auto& ch : ch_) {
    ch.send.setTimeConstant(0.01, fs_); ch.send.reset(0.0);
    ch.mute.setTimeConstant(0.003, fs_); ch.mute.reset(1.0);
  }
  for (auto* g : {&misoLo_, &misoMid_, &misoHi_}) { g->setTimeConstant(0.005, fs_); g->reset(1.0); }
  for (int st = 0; st < 2; ++st) {
    misoLoLP_[st].setLowpass(fs_, kIso3LoHz, kButterQ); misoLoHP_[st].setHighpass(fs_, kIso3LoHz, kButterQ);
    misoHiLP_[st].setLowpass(fs_, kIso3HiHz, kButterQ); misoHiHP_[st].setHighpass(fs_, kIso3HiHz, kButterQ);
  }
  masterColor_.setTimeConstant(0.015, tickRate); masterColor_.reset(0.0);
  for (auto* g : {&subGain_, &subLo_, &subMid_, &subHi_, &masterAtt_, &boothAtt_}) { g->setTimeConstant(0.005, fs_); g->reset(1.0); }
  subColor_.setTimeConstant(0.015, tickRate); subColor_.reset(0.0);
  for (int st = 0; st < 2; ++st) {
    subLoLP_[st].setLowpass(fs_, kIso3LoHz, kButterQ); subLoHP_[st].setHighpass(fs_, kIso3LoHz, kButterQ);
    subHiLP_[st].setLowpass(fs_, kIso3HiHz, kButterQ); subHiHP_[st].setHighpass(fs_, kIso3HiHz, kButterQ);
  }
  boothGain_.setTimeConstant(0.005, fs_); boothGain_.reset(1.0);
  masterBal_.setTimeConstant(0.01, fs_); masterBal_.reset(0.0);
  meterDecay_ = std::pow(10.0, -1.0 / (1.5 * fs_));  // 20 dB per 1.5 s
  const int declick = std::clamp(int(cfg_.declickSeconds * fs_), 1, 4096);
  for (int i = 0; i < cfg_.activeDecks; ++i) decks_[i].kl = new Keylock(fs_, declick);
  std::memset(&tel_, 0, sizeof(tel_));
}

Engine::~Engine() {
  collectGarbage();
  Command c;
  while (cmds_.pop(c)) {
    if (c.type == Cmd::Load || c.type == Cmd::PreviewLoad || c.type == Cmd::PreviewSwap) releaseHandle(static_cast<PcmBuffer*>(c.ptr));
    if (c.type == Cmd::Load || c.type == Cmd::SetGrid) releaseHandle(static_cast<BeatGrid*>(c.ptr2));
  }
  for (int i = 0; i < pendingCount_; ++i) {
    auto& p = pending_[i];
    if (p.type == Cmd::Load || p.type == Cmd::PreviewLoad || p.type == Cmd::PreviewSwap) releaseHandle(static_cast<PcmBuffer*>(p.ptr));
    if (p.type == Cmd::Load || p.type == Cmd::SetGrid) releaseHandle(static_cast<BeatGrid*>(p.ptr2));
  }
  for (auto& d : decks_) { releaseHandle(d.pcm); releaseHandle(d.grid); delete d.kl; d.kl = nullptr; }
  releaseHandle(preview_);
  releaseHandle(previewNext_);
}

bool Engine::send(Command c) {
  std::lock_guard<std::mutex> lk(producerMutex_);
  c.seq = ++seqCounter_;
  if (!cmds_.push(c)) {
    overflowsHost_.fetch_add(1, std::memory_order_relaxed);
    return false;
  }
  return true;
}

void Engine::collectGarbage() {
  Retired r;
  while (retired_.pop(r)) {
    if (r.kind == kKindPcm) releaseHandle(static_cast<PcmBuffer*>(r.p));
    else releaseHandle(static_cast<BeatGrid*>(r.p));
  }
}

void Engine::retire(void* p, int kind) {
  if (!p) return;
  if (!retired_.push(Retired{p, kind})) ++retireLeaks_;  // never free on the audio thread
}

void Engine::ack(uint64_t id, AckStatus st, int32_t reason) {
  if (id == 0) return;
  acks_.push(Ack{id, int64_t(frame_), st, reason});
  if (st != AckStatus::Rejected) lastApplied_ = id;
}

double Engine::deckStep(const DeckRt& d) const {
  if (!d.pcm) return 0.0;
  return d.rate * d.spin * (1.0 + d.nudge + d.syncCorr) * double(d.pcm->sampleRate) / fs_;
}

int Engine::resolveMaster() const {
  auto ok = [&](int i) {
    const auto& d = decks_[i];
    return d.pcm && d.grid && d.grid->valid() && d.grid->confidence >= cfg_.syncMinConfidence;
  };
  if (masterDeck_ >= 0 && masterDeck_ < cfg_.activeDecks && ok(masterDeck_)) return masterDeck_;
  for (int i = 0; i < cfg_.activeDecks; ++i)
    if (ok(i) && decks_[i].state == DeckState::Playing && !decks_[i].sync) return i;
  for (int i = 0; i < cfg_.activeDecks; ++i)
    if (ok(i) && decks_[i].state == DeckState::Playing) return i;
  return -1;
}

double Engine::framesToNextBeat(const DeckRt& d) const {
  const double step = deckStep(d);
  if (!d.grid || step <= 0) return 0;
  const double b = d.grid->beatAt(d.pos);
  const double rb = std::round(b);
  if (std::fabs(b - rb) < 1e-7) return 0;  // exactly on boundary: apply now
  const double target = d.grid->frameAt(std::floor(b) + 1.0);
  return std::ceil((target - d.pos) / step);
}

void Engine::drainCommands() {
  Command c;
  while (cmds_.pop(c)) {
    if (!schedule(c)) {
      // pending overflow: reject visibly, release handles off-thread via retire queue
      if (c.type == Cmd::Load || c.type == Cmd::PreviewLoad || c.type == Cmd::PreviewSwap) retire(c.ptr, kKindPcm);
      if (c.type == Cmd::Load || c.type == Cmd::SetGrid) retire(c.ptr2, kKindGrid);
      ++overflows_;
      ack(c.id, AckStatus::Rejected, 3);
    }
  }
}

bool Engine::schedule(const Command& in) {
  Command c = in;
  if (c.type == Cmd::Panic) {  // safety path bypasses the pending list
    apply(c, false);
    return true;
  }
  if (c.flags & kAbsolute) {
    if (c.atFrame < int64_t(frame_)) {
      c.flags |= 0x80000000u;  // mark late; applied at once and acknowledged as late
      c.atFrame = int64_t(frame_);
    }
  } else {
    c.atFrame = int64_t(frame_);
    if ((c.flags & kQuantize) && c.target < kMaxDecks) {
      const auto& d = decks_[c.target];
      if (c.type == Cmd::Play || c.type == Cmd::TogglePlay) {
        const int m = resolveMaster();
        if (m >= 0 && m != c.target && decks_[m].state == DeckState::Playing &&
            !(c.type == Cmd::TogglePlay && d.state == DeckState::Playing))
          c.atFrame += int64_t(framesToNextBeat(decks_[m]));
      } else if (d.state == DeckState::Playing && d.grid) {
        c.atFrame += int64_t(framesToNextBeat(d));
      }
    }
  }
  if (pendingCount_ >= kMaxPending) return false;
  int i = pendingCount_;
  while (i > 0 && (pending_[i - 1].atFrame > c.atFrame ||
                   (pending_[i - 1].atFrame == c.atFrame && pending_[i - 1].seq > c.seq))) {
    pending_[i] = pending_[i - 1];
    --i;
  }
  pending_[i] = c;
  ++pendingCount_;
  return true;
}

void Engine::startTail(DeckRt& d) {
  if (!d.pcm) return;
  const int n = std::max(1, int(cfg_.declickSeconds * fs_));
  d.tail.pos = d.pos;
  d.tail.total = n;
  d.tail.remaining = n;
  d.tail.active = true;
}

void Engine::jump(DeckRt& d, double newPos) {
  if (d.state == DeckState::Playing) {
    startTail(d);
    d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.declickSeconds * fs_));
  }
  d.pos = newPos;
  d.endReached = false;
  d.klJump = true;
}

// SLIP: a diversion (scratch, reverse, loop) starts a silent "shadow" playhead at the current position...
void Engine::beginSlip(DeckRt& d) {
  if (d.slip && !d.slipActive && d.state == DeckState::Playing) { d.slipActive = true; d.slipPos = d.pos; }
}
// ...and when the last diversion ends, playback continues from where the shadow playhead is.
void Engine::endSlip(DeckRt& d) {
  if (!d.slipActive || d.scratch || d.reverse || d.loopActive || d.slipHold) return;
  d.slipActive = false;
  if (d.state == DeckState::Playing) jump(d, std::clamp(d.slipPos, 0.0, double(d.pcm->frames)));
}

void Engine::apply(const Command& c, bool lateIn) {
  const bool late = lateIn || (c.flags & 0x80000000u);
  if (late) ++late_;
  const AckStatus okStatus = late ? AckStatus::AppliedLate : AckStatus::Applied;
  const int t = c.target;

  if (c.type == Cmd::Panic) {
    for (auto& d : decks_) {
      if (d.state == DeckState::Playing || d.scratch) { startTail(d); d.state = d.pcm ? DeckState::Paused : DeckState::Empty; }
      d.scratch = false; d.scratchTarget = d.scratchVel = 0;
    }
    previewPlaying_ = false;
    ack(c.id, okStatus, 0);
    return;
  }
  if (c.type == Cmd::Param) {
    const int p = c.param;
    if (p >= int(Param::Count)) { ack(c.id, AckStatus::Rejected, 4); return; }
    const double v = c.value;
    if (!std::isfinite(v)) { ack(c.id, AckStatus::Rejected, 4); return; }
    const Param pp = Param(p);
    const bool perChannel = p <= int(Param::ChXfAssign) || pp == Param::ChColor || pp == Param::ChDrive || pp == Param::ChSend ||
                            pp == Param::ChComp || (p >= int(Param::ChContourHpHz) && p <= int(Param::ChSculptDb)) ||
                            pp == Param::DeckKeyShift || pp == Param::DeckStartS || pp == Param::DeckBrakeS || pp == Param::ChMute;
    const bool perFilter = (p >= int(Param::FilterMask) && p <= int(Param::FilterResonance)) || pp == Param::FilterCrunch ||
                           pp == Param::FilterLpHz || pp == Param::FilterLfoDepth || pp == Param::FilterLfoHz;
    // beat FX parameters address one of the two effect units through the target
    const bool perUnit = (p >= int(Param::BeatFxOn) && p <= int(Param::BeatFxBands)) || pp == Param::BeatFxCue ||
                         pp == Param::BeatFxParam || (p >= int(Param::BeatFxHpf) && p <= int(Param::BeatFxPolarity)) ||
                         pp == Param::BeatFxPitch || pp == Param::BeatFxPattern ||
                         (p >= int(Param::BeatFxLpf) && p <= int(Param::BeatFxFocus));
    if ((perChannel && t >= kMaxDecks) || (perFilter && t >= kNumFilters) || (perUnit && t >= kFxUnits)) { ack(c.id, AckStatus::Rejected, 4); return; }
    params_[p][perChannel || perFilter || perUnit ? t : 0] = v;
    const int fu = perUnit ? t : 0;
    fx::BeatFx& bf = beatFx_[fu];
    switch (Param(p)) {
      case Param::ChTrimDb: ch_[t].trim.target = v <= -79.9 ? 0.0 : dsp::dbToGain(std::clamp(v, -120.0, 12.0)); break;  // −∞ at the stop
      case Param::ChEqLoDb: ch_[t].loGain.target = killGain(v); break;
      case Param::ChEqHiDb: ch_[t].hiGain.target = killGain(v); break;
      case Param::ChEqLoMidDb:  // four-band: LO-MID peak; three-band profiles: MID
        ch_[t].midDb[0].target = isFourBand(eqProfile_) ? std::clamp(v, band4(eqProfile_).midMin, band4(eqProfile_).midMax)
                                                        : std::clamp(v, eqProfile_ == 2 ? -26.0 : -27.0, 6.0);
        ch_[t].midGain.target = killGain(v);
        break;
      case Param::ChEqHiMidDb: ch_[t].midDb[1].target = std::clamp(v, band4(eqProfile_).midMin, band4(eqProfile_).midMax); break;
      case Param::ChContourHpHz: ch_[t].contourHp.target = std::log(std::clamp(v, 20.0, 8000.0)); break;
      case Param::ChContourLpHz: ch_[t].contourLp.target = std::log(std::clamp(v, 200.0, 20000.0)); break;
      case Param::ChSculptHz: ch_[t].sculptHz.target = std::log(std::clamp(v, 50.0, 8000.0)); break;
      case Param::ChSculptDb: ch_[t].sculptDb.target = std::clamp(v, -20.0, 8.0); break;
      case Param::ChDrive: ch_[t].drive.target = std::clamp(v, 0.0, 1.0); break;
      case Param::FilterLpHz: filters_[t].lpCut.target = std::log(std::clamp(v, 200.0, 20000.0)); break;
      case Param::FilterLfoDepth: filters_[t].lfoDepth = std::clamp(v, 0.0, 1.0); break;
      case Param::FilterLfoHz: filters_[t].lfoHz = std::clamp(v, 0.02, 20.0); break;
      case Param::ChFader: ch_[t].fader.target = std::clamp(v, 0.0, 1.0); break;
      case Param::ChCue: ch_[t].cue = v > 0.5; break;
      case Param::ChFilterAssign: ch_[t].filterAssign = std::clamp(int(v), 0, kNumFilters); break;
      case Param::ChXfAssign: ch_[t].xfAssign = std::clamp(int(v), 0, 2); break;
      case Param::XfPos: xfPos_.target = std::clamp(v, -1.0, 1.0); break;
      case Param::XfCurve: xfCurve_ = std::clamp(int(v), 0, 2); break;
      case Param::FilterMask: filters_[t].mask = int(v) & 7; break;
      case Param::FilterCutoffHz: filters_[t].cutoff.target = std::log(std::clamp(v, 20.0, 20000.0)); break;
      case Param::FilterResonance: filters_[t].res.target = std::clamp(v, 0.0, 1.0); break;
      case Param::ChColor: ch_[t].color.target = std::clamp(v, -1.0, 1.0); break;
      case Param::ColorRes: colorRes_.target = std::clamp(v, 0.0, 1.0); break;
      case Param::ColorFx: colorFx_ = std::clamp(int(v), 0, 9); break;  // 4 SPACE, 5 DUB ECHO, 6 WASH OUT, 7 PITCH, 8 WIDE FILTER, 9 TIME GATER
      case Param::ChFaderCurve: faderCurve_ = std::clamp(int(v), 0, 2); break;
      case Param::FilterCrunch: filters_[t].crunch = std::clamp(v, 0.0, 1.0); break;
      // level controls: the bottom of the range (<= -59.9 dB, shown as -inf on the faces) is silence
      case Param::MasterDb: masterGain_.target = v <= -59.9 ? 0.0 : dsp::dbToGain(std::clamp(v, -120.0, 6.0)); break;
      case Param::CueDb: cueGain_.target = v <= -59.9 ? 0.0 : dsp::dbToGain(std::clamp(v, -120.0, 6.0)); break;
      case Param::CueMix: cueMix_.target = std::clamp(v, 0.0, 1.0); break;
      case Param::OutputMode: outputMode_ = OutputMode(std::clamp(int(v), 0, 3)); break;
      case Param::PreviewDb: previewGain_.target = dsp::dbToGain(std::clamp(v, -120.0, 6.0)); break;
      case Param::PreviewRoute: previewRoute_ = v > 0.5 ? 1 : 0; break;
      case Param::EqProfile: eqProfile_ = std::clamp(int(v), 0, 5); break;
      case Param::BeatFxOn: bf.on = v > 0.5; break;
      case Param::BeatFxType: bf.type = std::clamp(int(v), 0, int(fx::kBeatTypes) - 1); break;
      case Param::BeatFxTime: bf.time = std::clamp(v, -64.0, 64.0); break;  // LFO cycles to 64 beats (negative: MOBIUS falling, PUMPER offset, FADER SYNTH level); delays clamp to their buffer
      case Param::BeatFxDepth: bf.depth = std::clamp(v, 0.0, 1.0); break;
      case Param::BeatFxTarget: beatTarget_[fu] = int(v) & 0x7F; break;
      case Param::BeatFxBands: bf.bands = std::clamp(int(v), 1, 7); break;
      case Param::ChSend: ch_[t].send.target = std::clamp(v, 0.0, 1.0); break;
      case Param::SendType: sendType_ = std::clamp(int(v), 0, 3); break;
      case Param::SendSize: sendSize_ = std::clamp(v, 0.0, 1.0); break;
      case Param::SendTime: sendTime_ = std::clamp(v, 0.0, 1.0); break;
      case Param::SendTone: sendTone_ = std::clamp(v, -1.0, 1.0); break;
      case Param::SendReturn: sendReturn_.target = std::clamp(v, 0.0, 1.0); break;
      case Param::ChComp: ch_[t].comp = std::clamp(v, 0.0, 1.0); break;
      case Param::CuePreEq: cuePreEq_ = v > 0.5; break;
      case Param::MasterIsoOn: masterIsoOn_ = v > 0.5; break;
      case Param::MasterIsoHiDb: misoHi_.target = v <= -80.0 ? 0.0 : dsp::dbToGain(std::min(v, 9.0)); break;
      case Param::MasterIsoMidDb: misoMid_.target = v <= -80.0 ? 0.0 : dsp::dbToGain(std::min(v, 9.0)); break;
      case Param::MasterIsoLoDb: misoLo_.target = v <= -80.0 ? 0.0 : dsp::dbToGain(std::min(v, 9.0)); break;
      case Param::MasterEqOn: masterEqOn_ = v > 0.5; break;
      case Param::MasterEqHfDb: meqDb_[2] = std::clamp(v, -20.0, 6.0); break;
      case Param::MasterEqMfDb: meqDb_[1] = std::clamp(v, -20.0, 6.0); break;
      case Param::MasterEqLfDb: meqDb_[0] = std::clamp(v, -20.0, 6.0); break;
      case Param::MasterColor: masterColor_.target = std::clamp(v, -1.0, 1.0); break;
      case Param::BoothDb: boothGain_.target = v <= -59.9 ? 0.0 : dsp::dbToGain(std::clamp(v, -120.0, 6.0)); break;
      case Param::BoothMono: boothMono_ = v > 0.5; break;
      case Param::MasterCue: masterCue_ = v > 0.5; break;
      case Param::MasterBalance: masterBal_.target = std::clamp(v, -1.0, 1.0); break;
      case Param::MasterMono: masterMono_ = v > 0.5; break;
      case Param::MasterIsoLoHz: misoXo_[0] = std::clamp(v, 40.0, 1000.0); break;
      case Param::MasterIsoHiHz: misoXo_[1] = std::clamp(v, 1000.0, 12000.0); break;
      case Param::ChMute: ch_[t].mute.target = v > 0.5 ? 0.0 : 1.0; break;
      case Param::BeatFxCue: fxCue_[fu] = v > 0.5; break;
      case Param::BeatFxParam: bf.param = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::ChSubmix: ch_[t].submix = v > 0.5; break;
      case Param::SubmixDb: subGain_.target = v <= -59.9 ? 0.0 : dsp::dbToGain(std::clamp(v, -120.0, 6.0)); break;
      case Param::SubmixHiDb: subHi_.target = killGain(v); break;
      case Param::SubmixMidDb: subMid_.target = killGain(v); break;
      case Param::SubmixLoDb: subLo_.target = killGain(v); break;
      case Param::SubmixColor: subColor_.target = std::clamp(v, -1.0, 1.0); break;
      case Param::SubmixRes: subRes_ = std::clamp(v, 0.0, 1.0); break;
      case Param::SubmixCue: subCue_ = v > 0.5; break;
      case Param::BeatFxHpf: bf.hpf = std::clamp(v, 0.0, 1.0); break;
      case Param::BeatFxSwing: bf.swing = std::clamp(v, 0.0, 1.0); break;
      case Param::BeatFxRate: bf.rate = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::BeatFxModDepth: bf.modDepth = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::BeatFxMute: bf.mute = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::BeatFxShape: bf.shape = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::BeatFxFreeze: bf.freeze = v > 0.5; break;
      case Param::BeatFxPolarity: bf.invert = v > 0.5; break;
      case Param::ChColorFx: ch_[t].colorFxSel = v < 0.0 ? -1 : std::clamp(int(v), 0, 9); break;
      case Param::BoothEqMidDb: boothMidDb_ = std::clamp(v, -12.0, 10.0); break;
      case Param::MasterLimiter: limiterOn_ = v > 0.5; break;
      case Param::MasterAttDb: masterAtt_.target = dsp::dbToGain(std::clamp(v, -24.0, 0.0)); break;
      case Param::BoothAttDb: boothAtt_.target = dsp::dbToGain(std::clamp(v, -24.0, 0.0)); break;
      case Param::DeckSyncRatio: decks_[t].syncRatio = v < 0.75 ? 0.5 : v > 1.5 ? 2.0 : 1.0; break;
      case Param::SendCue: sendCue_ = v > 0.5; break;
      case Param::BeatFxPitch: bf.pitchSemi = std::clamp(v, -12.0, 12.0); break;
      case Param::BeatFxPattern: bf.pattern = int(std::clamp(v, 0.0, 65535.0)); break;
      case Param::BeatFxLpf: bf.lpf = std::clamp(v, 0.0, 1.0); break;
      case Param::BeatFxFine: bf.fine = v < 0.0 ? -1.0 : std::min(v, 1.0); break;
      case Param::BeatFxScale: bf.scale = std::clamp(int(v), 0, fx::kScales - 1); break;
      case Param::BeatFxUnitBpm: fxUnitBpm_[fu] = v <= 0.0 ? 0.0 : std::clamp(v, 40.0, 300.0); break;
      case Param::BeatFxTempoDeck: fxTempoDeck_[fu] = v < 0.0 ? -1 : std::clamp(int(v), 0, kMaxDecks - 1); break;
      case Param::BeatFxFocus: bf.focus = std::clamp(v, 0.0, 1.0); break;
      case Param::BoothEqHiDb: boothEqDb_[1] = std::clamp(v, -12.0, 10.0); break;
      case Param::BoothEqLoDb: boothEqDb_[0] = std::clamp(v, -12.0, 10.0); break;
      case Param::DeckKeyShift: decks_[t].keyShift = std::clamp(std::round(v), -12.0, 12.0); break;
      case Param::DeckStartS: decks_[t].startS = std::clamp(v, 0.0, 6.0); break;
      case Param::DeckBrakeS: decks_[t].brakeS = std::clamp(v, 0.0, 6.0); break;
      case Param::BeatFxBpm: fxManualBpm_ = v <= 0.0 ? 0.0 : std::clamp(v, 40.0, 300.0); break;
      default: break;
    }
    ack(c.id, okStatus, 0);
    return;
  }
  if (c.type == Cmd::PreviewLoad) {
    if (preview_) retire(preview_, kKindPcm);
    if (previewNext_) { retire(previewNext_, kKindPcm); previewNext_ = nullptr; }
    preview_ = static_cast<PcmBuffer*>(c.ptr);
    previewPos_ = 0;
    previewPlaying_ = false;
    previewXfadePos_ = -1;
    ack(c.id, okStatus, 0);
    return;
  }
  if (c.type == Cmd::PreviewSwap) {
    auto* nb = static_cast<PcmBuffer*>(c.ptr);
    if (!nb || (preview_ && nb->sampleRate != preview_->sampleRate)) { if (nb) retire(nb, kKindPcm); ack(c.id, AckStatus::Rejected, 4); return; }
    if (previewNext_) retire(previewNext_, kKindPcm);
    previewNext_ = nullptr;
    previewXfadePos_ = -1;
    if (!preview_ || !previewPlaying_) {  // nothing audible to fade from: replace now, keep the position
      if (preview_) retire(preview_, kKindPcm);
      preview_ = nb;
      ack(c.id, okStatus, 0);
      return;
    }
    const double period = std::isfinite(c.value) && c.value > 0 ? c.value : 0.0;
    previewNext_ = nb;
    previewSwapAt_ = period > 0 ? std::ceil(previewPos_ / period) * period : previewPos_;
    const double ms = std::isfinite(c.value2) ? std::clamp(c.value2, 1.0, 500.0) : 30.0;
    previewXfadeLen_ = std::max(1, int(ms * 1e-3 * double(nb->sampleRate)));
    ack(c.id, okStatus, 0);
    return;
  }
  if (c.type == Cmd::PreviewPlay) {
    if (!preview_) { ack(c.id, AckStatus::Rejected, 1); return; }
    previewPos_ = std::max(0.0, c.value);
    previewPlaying_ = true;
    ack(c.id, okStatus, 0);
    return;
  }
  if (c.type == Cmd::PreviewStop) {
    previewPlaying_ = false;
    if (previewNext_) { retire(previewNext_, kKindPcm); previewNext_ = nullptr; }
    previewXfadePos_ = -1;
    ack(c.id, okStatus, 0);
    return;
  }

  if (t >= cfg_.activeDecks) {
    if (c.type == Cmd::Load) { retire(c.ptr, kKindPcm); retire(c.ptr2, kKindGrid); }
    if (c.type == Cmd::SetGrid) retire(c.ptr2, kKindGrid);
    ack(c.id, AckStatus::Rejected, 4);
    return;
  }
  DeckRt& d = decks_[t];
  switch (c.type) {
    case Cmd::Load: {
      if (d.state == DeckState::Playing) startTail(d);
      // previous tail reads the old buffer; drop it to avoid reading freed memory
      d.tail.active = false;
      retire(d.pcm, kKindPcm);
      retire(d.grid, kKindGrid);
      d.pcm = static_cast<PcmBuffer*>(c.ptr);
      d.grid = static_cast<BeatGrid*>(c.ptr2);
      d.state = d.pcm ? DeckState::Paused : DeckState::Empty;
      d.pos = c.value;
      d.cuePoint = c.value;
      d.loopActive = d.loopValid = false;
      d.nudge = d.syncCorr = 0;
      d.cuePreview = d.endReached = false;
      d.scratch = false; d.scratchTarget = d.scratchVel = 0;
      d.reverse = d.slipActive = false;
      d.klJump = true;
      if (d.kl) d.kl->wasPlaying = false;
      ack(c.id, okStatus, 0);
      return;
    }
    case Cmd::Unload:
      d.tail.active = false;
      retire(d.pcm, kKindPcm);
      retire(d.grid, kKindGrid);
      d.pcm = nullptr; d.grid = nullptr;
      d.state = DeckState::Empty;
      d.loopActive = d.loopValid = false;
      d.scratch = false; d.scratchTarget = d.scratchVel = 0;
      d.slipActive = d.slipHold = d.reverse = d.cuePreview = d.armed = false;
      d.endReached = false; d.pos = 0; d.cuePoint = 0;
      ack(c.id, okStatus, 0);
      return;
    case Cmd::SetGrid:
      retire(d.grid, kKindGrid);
      d.grid = static_cast<BeatGrid*>(c.ptr2);
      ack(c.id, okStatus, 0);
      return;
    case Cmd::SetKeylock: {
      const bool on = c.value > 0.5;
      if (on && !d.kl) { ack(c.id, AckStatus::Rejected, 4); return; }
      if (on != d.keylock) {
        d.keylock = on;
        d.tail.active = false;
        if (d.kl) { d.kl->wasPlaying = false; d.kl->fadeOut = 0; d.kl->tailLen = d.kl->tailPos = 0; }
        d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.declickSeconds * fs_));  // switch is a short fade-in
      }
      ack(c.id, okStatus, 0);
      return;
    }
    default: break;
  }
  if (!d.pcm) { ack(c.id, AckStatus::Rejected, 1); return; }

  switch (c.type) {
    case Cmd::Play:
    case Cmd::TogglePlay: {
      if (d.state == DeckState::Playing && d.braking) {  // pressed again while braking: the platter spins back up
        d.braking = false;
        if (d.startS <= 0.0) d.spin = 1.0;
        break;
      }
      if (d.state == DeckState::Playing) {
        if (c.type == Cmd::TogglePlay) {
          if (d.brakeS > 0.0) { d.braking = true; if (d.kl) d.kl->wasPlaying = false; d.klJump = true; }  // vinyl brake
          else { startTail(d); d.state = DeckState::Paused; }
        }
        d.cuePreview = false;  // pressing play during cue preview continues playback
        break;
      }
      if (d.endReached || d.pos >= double(d.pcm->frames)) { ack(c.id, AckStatus::Rejected, 4); return; }
      // Quantized launch with sync: align phase to master before starting (no audible jump).
      if (d.sync && d.grid) {
        const int m = resolveMaster();
        if (m >= 0 && m != t && decks_[m].state == DeckState::Playing && decks_[m].grid) {
          const double pm = decks_[m].grid->beatAt(decks_[m].pos);
          const double pd = d.grid->beatAt(d.pos);
          double diff = (pm - std::floor(pm)) - (pd - std::floor(pd));
          if (diff > 0.5) diff -= 1.0;
          if (diff <= -0.5) diff += 1.0;
          d.pos = d.grid->frameAt(pd + diff);
        }
      }
      d.state = DeckState::Playing;
      d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.startRampSeconds * fs_));
      d.braking = false;
      d.spin = d.startS > 0.0 ? 0.0 : 1.0;  // vinyl start: platter spins up from rest
      if (d.spin < 1.0) d.klJump = true;
      break;
    }
    case Cmd::Pause:
      if (d.state == DeckState::Playing && d.brakeS > 0.0 && !d.braking) {
        d.braking = true; d.klJump = true;
        if (d.kl) d.kl->wasPlaying = false;
      } else if (d.state == DeckState::Playing) { startTail(d); d.state = DeckState::Paused; d.braking = false; d.spin = 1.0; }
      d.cuePreview = false;
      d.slipActive = false;
      break;
    case Cmd::Seek:
      jump(d, std::clamp(c.value, -double(d.pcm->sampleRate) * 60.0, double(d.pcm->frames)));
      d.slipActive = false;
      break;
    case Cmd::SetReverse: {
      const bool on = c.value > 0.5;
      if (on && !d.reverse) {
        beginSlip(d);
        d.reverse = true;
        d.scratchVel = d.state == DeckState::Playing ? d.rate * (1.0 + d.nudge) : 0.0;  // turn from current speed
      } else if (!on && d.reverse) {
        d.reverse = false;
        d.scratchVel = 0.0;
        d.klJump = true;
        d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.declickSeconds * fs_));
        endSlip(d);
      }
      break;
    }
    case Cmd::SetSlip:
      d.slip = c.value > 0.5;
      if (!d.slip) d.slipActive = false;
      break;
    case Cmd::SlipJump:
      if (c.value2 > 0.5) {
        if (!std::isfinite(c.value)) { ack(c.id, AckStatus::Rejected, 4); return; }
        const double to = std::clamp(c.value, 0.0, double(d.pcm->frames));
        if (d.slip && d.state == DeckState::Playing) { beginSlip(d); d.slipHold = true; }
        else d.slipActive = false;
        d.cuePreview = false;
        d.endReached = false;
        jump(d, to);
      } else if (d.slipHold) {
        d.slipHold = false;
        endSlip(d);
      }
      break;
    case Cmd::LoopArm:
      if (std::isfinite(c.value) && std::isfinite(c.value2) && c.value2 > c.value + 16.0 && c.value >= 0.0) {
        d.armed = true; d.armStart = c.value; d.armEnd = std::min(c.value2, double(d.pcm->frames));
      } else {
        d.armed = false;
      }
      break;
    case Cmd::SetRate:
      if (!(c.value > 0.05 && c.value < 4.0)) { ack(c.id, AckStatus::Rejected, 4); return; }
      d.rate = c.value;
      break;
    case Cmd::Nudge:
      d.nudge = std::clamp(c.value, -0.1, 0.1);
      break;
    case Cmd::Scratch:
      if (c.value2 > 0.5) {
        if (!std::isfinite(c.value)) { ack(c.id, AckStatus::Rejected, 4); return; }
        if (!d.scratch) {  // touch: start from the platter's current speed (no jump)
          beginSlip(d);
          d.scratch = true;
          d.scratchVel = d.state == DeckState::Playing ? d.rate * (1.0 + d.nudge) : 0.0;
          d.cuePreview = false;
        }
        d.scratchTarget = std::clamp(c.value, -8.0, 8.0);
      } else if (d.scratch) {  // release: transport state continues from the new position
        d.scratch = false;
        d.scratchTarget = d.scratchVel = 0.0;
        d.klJump = true;
        d.endReached = false;
        d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.declickSeconds * fs_));
        endSlip(d);
      }
      break;
    case Cmd::CueDown:
      d.slipActive = false;
      if (d.state == DeckState::Playing && !d.cuePreview) {
        startTail(d);
        d.state = DeckState::Paused;
        d.pos = d.cuePoint;
        d.endReached = false;
      } else if (d.state == DeckState::Paused) {
        if (std::fabs(d.pos - d.cuePoint) < 1.0) {
          d.cuePreview = true;
          d.state = DeckState::Playing;
          d.fadeInTotal = d.fadeIn = std::max(1, int(cfg_.startRampSeconds * fs_));
        } else {
          double p = d.pos;
          if ((c.flags & kQuantize) && d.grid) p = d.grid->frameAt(std::round(d.grid->beatAt(p)));
          d.cuePoint = d.pos = p;
        }
      }
      break;
    case Cmd::CueUp:
      if (d.cuePreview) {
        d.cuePreview = false;
        startTail(d);
        d.state = DeckState::Paused;
        d.pos = d.cuePoint;
      }
      break;
    case Cmd::SetCuePoint:
      d.cuePoint = c.value;
      break;
    case Cmd::LoopBeats: {
      if (!d.grid || !d.grid->valid() || !(c.value > 0)) { ack(c.id, AckStatus::Rejected, 2); return; }
      const double b = d.grid->beatAt(d.pos);
      const double startBeat = (c.flags & kQuantize) ? std::floor(b + 1e-7) : b;
      d.loopStart = d.grid->frameAt(startBeat);
      d.loopEnd = d.grid->frameAt(startBeat + c.value);
      if (d.loopEnd > d.loopStart) beginSlip(d);
      d.loopActive = d.loopValid = d.loopEnd > d.loopStart;
      d.armed = false;   // an explicit loop supersedes a pending ACTIVE LOOP arm (else LOOP EXIT would re-engage it at once)
      if (d.loopActive && d.pos >= d.loopEnd) jump(d, d.loopStart + std::fmod(d.pos - d.loopStart, d.loopEnd - d.loopStart));
      break;
    }
    case Cmd::LoopSet:
      if (!(c.value2 > c.value)) { ack(c.id, AckStatus::Rejected, 4); return; }
      d.loopStart = c.value; d.loopEnd = c.value2;
      beginSlip(d);
      d.loopActive = d.loopValid = true;
      d.armed = false;   // see LoopBeats
      if (d.pos >= d.loopEnd || d.pos < d.loopStart) jump(d, d.loopStart);
      break;
    case Cmd::LoopExit:
      d.loopActive = false;
      endSlip(d);
      break;
    case Cmd::Reloop:
      if (!d.loopValid) { ack(c.id, AckStatus::Rejected, 4); return; }
      beginSlip(d);
      d.loopActive = true;
      d.armed = false;
      jump(d, d.loopStart);
      break;
    case Cmd::BeatJump: {
      if (!d.grid || !d.grid->valid()) { ack(c.id, AckStatus::Rejected, 2); return; }
      const double nb = d.grid->beatAt(d.pos) + c.value;
      const double np = d.grid->frameAt(nb);
      if (d.loopActive) {
        d.loopStart = d.grid->frameAt(d.grid->beatAt(d.loopStart) + c.value);
        d.loopEnd = d.grid->frameAt(d.grid->beatAt(d.loopEnd) + c.value);
      }
      jump(d, np);
      break;
    }
    case Cmd::SetSync:
      if (c.value > 0.5 && (!d.grid || !d.grid->valid() || d.grid->confidence < cfg_.syncMinConfidence)) {
        ack(c.id, AckStatus::Rejected, 2);
        return;
      }
      d.sync = c.value > 0.5;
      if (!d.sync) d.syncCorr = 0;
      break;
    case Cmd::SetMaster:
      masterDeck_ = c.value >= 0 ? t : -1;
      break;
    default:
      ack(c.id, AckStatus::Rejected, 4);
      return;
  }
  ack(c.id, okStatus, 0);
}

namespace {
inline void genRead(const PcmBuffer* pcm, const Keylock& k, float& l, float& r) {
  const double len = double(pcm->frames);
  l = r = 0.f;
  if (k.g >= 0.0 && k.g < len) { l = readSinc(pcm, k.g, 0); r = readSinc(pcm, k.g, 1); }
  if (k.gTailRem > 0) {
    const float w = float(k.gTailRem) / float(k.gTailTotal);
    float tl = 0.f, tr = 0.f;
    if (k.gTailPos >= 0.0 && k.gTailPos < len) { tl = readSinc(pcm, k.gTailPos, 0); tr = readSinc(pcm, k.gTailPos, 1); }
    l = l * (1.f - w) + tl * w;
    r = r * (1.f - w) + tr * w;
  }
}
inline double foldLoop(double p, bool loop, double a, double b) {
  if (!loop || !(b > a) || p < b) return p;
  return a + std::fmod(p - a, b - a);
}
}  // namespace

// Control-rate (absolute tick grid, so offline renders are block-size independent): keep the keylock
// generator ahead of the audible clock d.pos by exactly the stretcher latency. Corrections change only
// the time ratio, never pitch.
template <class Deck>
static void keylockTrack(Keylock& k, const Deck& d, double step, double fs) {
  const double srcRate = double(d.pcm->sampleRate);
  const double step0 = srcRate / fs;
  const double speed = std::min(step / step0, Keylock::kMaxSpeed);
  const bool loop = d.loopActive && d.loopEnd > d.loopStart;
  const double target = foldLoop(d.pos + k.inLat * step0 + k.outLat * step, loop, d.loopStart, d.loopEnd);
  double diff = target - k.g;
  if (loop) diff = std::remainder(diff, d.loopEnd - d.loopStart);
  double corr = 0;
  if (std::fabs(diff) > 0.05 * srcRate) {  // discontinuity (loop exit etc.): crossfade in generator domain
    k.gTailPos = k.g; k.gTailRem = k.gTailTotal;
    k.g = target;
  } else {
    corr = std::clamp(diff / (0.25 * fs * std::max(step, 1e-6)), -0.02, 0.02);
  }
  const double x = k.tickAcc + k.tickM * k.ratio;
  k.tickAcc = x - std::floor(x);
  k.tickM = 0;
  k.ratio = speed * (1.0 + corr);
}

// Reconfigures channel EQ structure for a generic profile (control rate, no allocation). Filter states
// are cleared so the new topology starts clean (a profile switch is a deliberate, non-live action).
void Engine::configureProfile(int p) {
  for (int c = 0; c < kMaxDecks; ++c) {
    auto& ch = ch_[c];
    const double fl = p == 1 ? kIso3LoHz : isFourBand(p) ? band4(p).lo : kLoHz, fh = p == 1 ? kIso3HiHz : isFourBand(p) ? band4(p).hi : kHiHz;
    for (int s2 = 0; s2 < 2; ++s2) {
      ch.loLP[s2].setLowpass(fs_, fl, kButterQ); ch.loHP[s2].setHighpass(fs_, fl, kButterQ);
      ch.hiLP[s2].setLowpass(fs_, fh, kButterQ); ch.hiHP[s2].setHighpass(fs_, fh, kButterQ);
      ch.loLP[s2].reset(); ch.loHP[s2].reset(); ch.hiLP[s2].reset(); ch.hiHP[s2].reset();
    }
    ch.mid[0].reset(); ch.mid[1].reset(); ch.shelfLo.reset(); ch.shelfHi.reset();
    ch.midApplied[0] = ch.midApplied[1] = 1e9;
    ch.shelfApplied[0] = ch.shelfApplied[1] = 1e9;
    for (double& a : ch.sculptApplied) a = 1e9;
    if (!isFourBand(p)) ch.mid[1].setIdentity();
  }
  eqProfileApplied_ = p;
}

void Engine::controlTick() {
  // ACTIVE LOOP: an armed loop engages as soon as forward playback reaches its start
  for (int i = 0; i < cfg_.activeDecks; ++i) {
    DeckRt& d = decks_[i];
    if (!d.armed || !d.pcm || d.state != DeckState::Playing || d.reverse || d.scratch || d.loopActive) continue;
    if (d.pos >= d.armStart && d.pos < d.armEnd) {
      d.loopStart = d.armStart; d.loopEnd = d.armEnd;
      d.loopActive = d.loopValid = true;
      d.armed = false;
    }
  }
  // Sync: tempo match then bounded phase correction toward master.
  const int m = resolveMaster();
  for (int i = 0; i < cfg_.activeDecks; ++i) {
    DeckRt& d = decks_[i];
    if (!d.sync || !d.pcm || !d.grid || i == m || m < 0) { d.syncCorr = 0; continue; }
    const DeckRt& M = decks_[m];
    if (M.state != DeckState::Playing) { d.syncCorr = 0; continue; }
    const double stepM = deckStep(M);
    const double beatsPerFrame = stepM / M.grid->beatLengthAt(M.pos);
    const double baseStep = beatsPerFrame * d.grid->beatLengthAt(d.pos);
    d.rate = d.syncRatio * baseStep * fs_ / double(d.pcm->sampleRate) / (1.0 + d.nudge);
    if (d.state == DeckState::Playing && d.nudge == 0.0) {
      const double pm = M.grid->beatAt(M.pos) * d.syncRatio, pd = d.grid->beatAt(d.pos);
      double diff = (pm - std::floor(pm)) - (pd - std::floor(pd));
      if (diff > 0.5) diff -= 1.0;
      if (diff <= -0.5) diff += 1.0;
      const double T = 0.15 * fs_;
      d.syncCorr = std::clamp(diff / (beatsPerFrame * d.syncRatio * T), -0.03, 0.03);
      if (std::fabs(diff) < 1e-5) d.syncCorr = 0;
    } else {
      d.syncCorr = 0;
    }
  }
  // Per-tick coefficient updates (only when a target moved).
  if (eqProfile_ != eqProfileApplied_) configureProfile(eqProfile_);
  for (int c = 0; c < cfg_.activeDecks; ++c) {
    auto& ch = ch_[c];
    ch.drive.tick();
    if (isFourBand(eqProfileApplied_)) {
      const Band4& bd = band4(eqProfileApplied_);
      for (int b = 0; b < 2; ++b) {
        const double db = ch.midDb[b].tick();
        if (db != ch.midApplied[b]) {
          ch.mid[b].setPeaking(fs_, b == 0 ? bd.lm : bd.hm, kMidQ, db);
          ch.midApplied[b] = db;
        }
      }
    } else if (eqProfileApplied_ == 5) {
      // sculpt: low-Q contour HPF and LPF (cut only) and a wide swept bell (−20…+8 dB)
      const double hp = ch.contourHp.tick(), lp = ch.contourLp.tick(), fz = ch.sculptHz.tick(), db = ch.sculptDb.tick();
      if (hp != ch.sculptApplied[0]) { ch.loHP[0].setHighpass(fs_, std::exp(hp), 0.55); ch.sculptApplied[0] = hp; }
      if (lp != ch.sculptApplied[1]) { ch.hiLP[0].setLowpass(fs_, std::exp(lp), 0.55); ch.sculptApplied[1] = lp; }
      if (fz != ch.sculptApplied[2] || db != ch.sculptApplied[3]) { ch.mid[0].setPeaking(fs_, std::exp(fz), 0.6, db); ch.sculptApplied[2] = fz; ch.sculptApplied[3] = db; }
    } else if (eqProfileApplied_ == 2) {
      // classic shelving EQ: LO/HI controls drive shelves (−26..+6 dB), LO-MID drives the 1 kHz peak
      const double lo = std::clamp(20.0 * std::log10(std::max(ch.loGain.target, 1e-6)), -26.0, 6.0);
      const double hi = std::clamp(20.0 * std::log10(std::max(ch.hiGain.target, 1e-6)), -26.0, 6.0);
      const double md = ch.midDb[0].tick();
      if (lo != ch.shelfApplied[0]) { ch.shelfLo.setLowShelf(fs_, kClassicLoHz, 1.0, lo); ch.shelfApplied[0] = lo; }
      if (hi != ch.shelfApplied[1]) { ch.shelfHi.setHighShelf(fs_, kClassicHiHz, 1.0, hi); ch.shelfApplied[1] = hi; }
      if (md != ch.midApplied[0]) { ch.mid[0].setPeaking(fs_, kClassicMidHz, 0.7, md); ch.midApplied[0] = md; }
    }
  }
  // sound colour: one bipolar COLOR knob per channel + global PARAMETER and type (control rate; coefficients only
  // change when a knob moves). FILTER: LPF left / HPF right. CRUSH: bit/sample-rate reduction, right adds HPF.
  // NOISE: filtered white noise mixed in (left lowers LPF cutoff, right raises HPF cutoff). SWEEP: notch widening
  // to the left, band-pass narrowing to the right, centre frequency from PARAMETER.
  {
    const double cres = colorRes_.tick();
    for (int c = 0; c < kMaxDecks; ++c) {
      auto& ch = ch_[c];
      const double v = ch.color.tick();
      const int cfx = colorFxOf(c);
      if (v == ch.colorApplied && cres == ch.colorResApplied && cfx == ch.colorFxApplied) continue;
      const double a = std::fabs(v);
      const int prevMode = ch.colorMode;
      ch.colorOn = a >= 0.03;
      ch.colorMode = 0;
      if (ch.colorOn) {
        const double lpCut = 20000.0 * std::pow(80.0 / 20000.0, a), hpCut = 20.0 * std::pow(10000.0 / 20.0, a);
        switch (cfx) {
          case 1: {  // CRUSH
            const double amt = a * (0.35 + 0.65 * cres);
            const double bits = 16.0 - 13.0 * amt;
            ch.crushStep = std::pow(2.0, 1.0 - bits);
            ch.crushHold = 1 + int(amt * 15.0);
            if (v > 0) { ch.colorMode = 4; ch.colorSvf.set(fs_, hpCut, 0.707); }
            break;
          }
          case 2:  // NOISE
            ch.noiseLevel = 0.3 * cres * std::min(1.0, a * 1.5);
            ch.colorMode = v < 0 ? 1 : 4;
            ch.colorSvf.set(fs_, v < 0 ? 20000.0 * std::pow(200.0 / 20000.0, a) : hpCut, 0.9);
            break;
          case 3: {  // SWEEP
            const double fc = 100.0 * std::pow(100.0, cres);
            ch.colorWet = std::min(1.0, a * 4.0);
            ch.colorMode = v < 0 ? 5 : 2;
            ch.colorSvf.set(fs_, fc, v < 0 ? 4.0 - 3.6 * a : 0.7 + 8.0 * a);
            break;
          }
          case 9:  // TIME GATER: a gate plus the low-/high-pass flavour of the direction (the gate is in the per-sample path)
            ch.colorMode = v < 0 ? 1 : 4;
            ch.colorSvf.set(fs_, ch.colorMode == 1 ? lpCut : hpCut, 0.707);
            break;
          default: {  // FILTER
            ch.colorMode = v < 0 ? 1 : 4;
            ch.colorSvf.set(fs_, ch.colorMode == 1 ? lpCut : hpCut, 0.6 + cres * cres * 5.4);
            break;
          }
        }
      }
      if (ch.colorMode != prevMode || cfx != ch.colorFxApplied) ch.colorSvf.reset();
      ch.colorApplied = v;
      ch.colorResApplied = cres;
      ch.colorFxApplied = cfx;
    }
  }
  for (int f = 0; f < kNumFilters; ++f) {
    auto& fr = filters_[f];
    double lcut = fr.cutoff.tick();
    if (fr.lfoDepth > 0.0) {  // LFO: ±3 octaves at full depth, sine, phase advanced per control tick
      fr.lfoPhase += 2.0 * dsp::kPi * fr.lfoHz * double(kControlTick) / fs_;
      if (fr.lfoPhase > 2.0 * dsp::kPi) fr.lfoPhase -= 2.0 * dsp::kPi;
      lcut = std::clamp(lcut + fr.lfoDepth * std::log(8.0) * std::sin(fr.lfoPhase), std::log(20.0), std::log(20000.0));
    }
    const double cut = std::exp(lcut);
    const double lpl = fr.lpCut.tick();
    if (lpl != fr.appliedLp) {
      fr.lpOn = std::exp(lpl) < 19500.0;
      for (int c = 0; c < kMaxDecks; ++c) ch_[c].svfLp[f].set(fs_, std::exp(lpl), 0.707);
      fr.appliedLp = lpl;
    }
    const double res = fr.res.tick();
    if (cut != fr.appliedCut || res != fr.appliedRes) {
      const double q = 0.5 + res * res * 9.5;  // 0.5 .. 10
      for (int c = 0; c < kMaxDecks; ++c) ch_[c].svf[f].set(fs_, cut, q);
      fr.appliedCut = cut;
      fr.appliedRes = res;
    }
  }
  // vinyl start / brake: platter speed ramps (the varispeed path renders them, so pitch follows speed)
  for (int i = 0; i < cfg_.activeDecks; ++i) {
    DeckRt& d = decks_[i];
    if (d.state != DeckState::Playing) { d.braking = false; d.spin = 1.0; continue; }
    if (d.braking) {
      d.spin -= double(kControlTick) / (std::max(0.05, d.brakeS) * fs_);
      if (d.spin <= 0.0) { d.spin = 1.0; d.braking = false; d.state = DeckState::Paused; d.klJump = true; }
    } else if (d.spin < 1.0) {
      d.spin = std::min(1.0, d.spin + double(kControlTick) / (std::max(0.05, d.startS) * fs_));
      if (d.spin >= 1.0) d.klJump = true;  // hand over to the keylock path from the current position
    }
  }
  // beat FX tempo and phase follow the master deck (free-running at the last tempo otherwise)
  {
    const int mm = fxManualBpm_ > 0.0 ? -1 : resolveMaster();
    double inc = 0, ph = -1;
    if (fxManualBpm_ > 0.0) { fxBpm_ = fxManualBpm_; inc = fxBpm_ / (60.0 * fs_); }
    else if (mm >= 0 && decks_[mm].grid && decks_[mm].pcm && decks_[mm].state == DeckState::Playing) {
      const DeckRt& M = decks_[mm];
      const double bl = M.grid->beatLengthAt(M.pos), sp = deckStep(M);
      if (bl > 0 && sp > 0) {
        fxBpm_ = 60.0 * fs_ * sp / bl;
        ph = M.grid->beatAt(M.pos);
        inc = sp / bl;
      }
    } else {
      inc = fxBpm_ / (60.0 * fs_);
    }
    if (inc <= 0) inc = fxBpm_ / (60.0 * fs_);
    gateInc_ = inc;
    if (ph >= 0) gatePhase_ = ph;
    for (int u = 0; u < kFxUnits; ++u) {
      fx::BeatFx& b = beatFx_[u];
      double ubpm = fxBpm_, uinc = inc, uph = ph;
      const int td = fxTempoDeck_[u];
      if (fxUnitBpm_[u] > 0.0) {  // this module has its own tapped / manual tempo: its phase free-runs
        ubpm = fxUnitBpm_[u]; uinc = ubpm / (60.0 * fs_); uph = -1;
      } else if (td >= 0 && td < cfg_.activeDecks) {  // this module follows one deck (SEVENTY: tempo per deck)
        const DeckRt& D = decks_[td];
        if (D.grid && D.pcm && D.state == DeckState::Playing) {
          const double bl = D.grid->beatLengthAt(D.pos), sp = deckStep(D);
          if (bl > 0 && sp > 0) { ubpm = 60.0 * fs_ * sp / bl; uinc = sp / bl; uph = D.grid->beatAt(D.pos); }
          else { ubpm = b.bpm; uinc = b.beatInc; uph = -1; }
        } else { ubpm = b.bpm; uinc = b.beatInc; uph = -1; }  // deck stopped: the module keeps its last tempo
      }
      b.beatInc = uinc > 0 ? uinc : ubpm / (60.0 * fs_);
      if (uph >= 0) b.beatPhase = uph;
      b.bpm = ubpm;
    }
  }
  {  // master one-knob filter, master EQ and booth EQ coefficients (only when a control moved)
    const double mc = masterColor_.tick();
    if (mc != masterColorApplied_) {
      const double a = std::fabs(mc);
      const int mode = a < 0.03 ? 0 : mc < 0 ? 1 : 4;
      if (mode) masterSvf_.set(fs_, mode == 1 ? 20000.0 * std::pow(80.0 / 20000.0, a) : 20.0 * std::pow(10000.0 / 20.0, a), 0.9);
      if (mode != masterColorMode_) masterSvf_.reset();
      masterColorMode_ = mode;
      masterColorApplied_ = mc;
    }
    const double sc = subColor_.tick();
    if (sc != subColorApplied_ || subRes_ != subResApplied_) {  // submix one-knob filter
      const double a = std::fabs(sc);
      const int mode = a < 0.03 ? 0 : sc < 0 ? 1 : 4;
      if (mode) subSvf_.set(fs_, mode == 1 ? 20000.0 * std::pow(80.0 / 20000.0, a) : 20.0 * std::pow(10000.0 / 20.0, a), 0.6 + subRes_ * subRes_ * 5.4);
      if (mode != subColorMode_) subSvf_.reset();
      subColorMode_ = mode;
      subColorApplied_ = sc;
      subResApplied_ = subRes_;
    }
    for (int x = 0; x < 2; ++x) if (misoXo_[x] != misoXoApplied_[x]) {  // master isolator crossovers
      for (int st = 0; st < 2; ++st) {
        if (x == 0) { misoLoLP_[st].setLowpass(fs_, misoXo_[0], kButterQ); misoLoHP_[st].setHighpass(fs_, misoXo_[0], kButterQ); }
        else { misoHiLP_[st].setLowpass(fs_, misoXo_[1], kButterQ); misoHiHP_[st].setHighpass(fs_, misoXo_[1], kButterQ); }
      }
      misoXoApplied_[x] = misoXo_[x];
    }
    if (meqDb_[0] != meqApplied_[0]) { meqLf_.setLowShelf(fs_, 100.0, 1.0, meqDb_[0]); meqApplied_[0] = meqDb_[0]; }
    if (meqDb_[1] != meqApplied_[1]) { meqMf_.setPeaking(fs_, 1000.0, 0.7, meqDb_[1]); meqApplied_[1] = meqDb_[1]; }
    if (meqDb_[2] != meqApplied_[2]) { meqHf_.setHighShelf(fs_, 8000.0, 1.0, meqDb_[2]); meqApplied_[2] = meqDb_[2]; }
    if (boothEqDb_[0] != boothApplied_[0]) { boothLo_.setLowShelf(fs_, 100.0, 1.0, boothEqDb_[0]); boothApplied_[0] = boothEqDb_[0]; }
    if (boothMidDb_ != boothMidApplied_) { boothMid_.setPeaking(fs_, 1000.0, 0.7, boothMidDb_); boothMidApplied_ = boothMidDb_; }
    if (boothEqDb_[1] != boothApplied_[1]) { boothHi_.setHighShelf(fs_, 8000.0, 1.0, boothEqDb_[1]); boothApplied_[1] = boothEqDb_[1]; }
  }
  for (int i = 0; i < cfg_.activeDecks; ++i) {
    DeckRt& d = decks_[i];
    if (d.kl && d.keyShift != d.keyShiftApplied) { d.kl->st.setTransposeSemitones(float(d.keyShift)); d.keyShiftApplied = d.keyShift; }
  }
  for (int i = 0; i < cfg_.activeDecks; ++i) {
    DeckRt& d = decks_[i];
    if ((d.keylock || d.keyShift != 0.0) && d.kl && d.pcm && d.state == DeckState::Playing && d.kl->wasPlaying && !d.klJump && d.spin >= 1.0)
      keylockTrack(*d.kl, d, deckStep(d), fs_);
  }
}

void Engine::renderDeck(DeckRt& d, uint32_t n) {
  float* buf = d.buf;
  std::memset(buf, 0, sizeof(float) * 2 * n);
  if (!d.pcm) return;
  if (d.slipActive && d.state == DeckState::Playing)
    d.slipPos = std::min(d.slipPos + deckStep(d) * double(n), double(d.pcm->frames));
  // like a real player: keylock is bypassed while scratching or playing in reverse
  if (d.scratch || (d.reverse && d.state == DeckState::Playing)) { renderDeckScratch(d, n); return; }
  if ((d.keylock || d.keyShift != 0.0) && d.kl && d.spin >= 1.0) { renderDeckKeylock(d, n); return; }
  const double step = deckStep(d);
  const double len = double(d.pcm->frames);
  for (uint32_t i = 0; i < n; ++i) {
    float l = 0.f, r = 0.f;
    if (d.state == DeckState::Playing) {
      float g = 1.f;
      if (d.fadeIn > 0) { g = float(d.fadeInTotal - d.fadeIn + 1) / float(d.fadeInTotal); --d.fadeIn; }
      if (d.pos >= 0.0 && d.pos < len) {
        l = readSinc(d.pcm, d.pos, 0) * g;
        r = readSinc(d.pcm, d.pos, 1) * g;
      }
      d.pos += step;
      if (d.loopActive && d.pos >= d.loopEnd && d.loopEnd > d.loopStart) {
        // Half-open [start,end): wrap by exact loop length; crossfade continuation (no time shift).
        const double wrapped = d.pos - (d.loopEnd - d.loopStart);
        startTail(d);
        d.fadeInTotal = d.fadeIn = d.tail.total;
        d.pos = wrapped;
      } else if (d.pos >= len) {
        d.pos = len;
        d.state = DeckState::Paused;
        d.endReached = true;
        d.cuePreview = false;
      }
    }
    if (d.tail.active) {
      const float g = float(d.tail.remaining) / float(d.tail.total);
      if (d.tail.pos >= 0.0 && d.tail.pos < len) {
        l += readSinc(d.pcm, d.tail.pos, 0) * g;
        r += readSinc(d.pcm, d.tail.pos, 1) * g;
      }
      d.tail.pos += step;
      if (--d.tail.remaining <= 0) d.tail.active = false;
    }
    buf[i * 2] = l;
    buf[i * 2 + 1] = r;
  }
}

// Platter under the hand: the read head follows the jog speed (one-pole smoothed, ~4 ms, so hand motion
// never steps the pitch), forwards or backwards, clamped to the track. Gain eases to zero as the platter
// stops so a held platter is silent rather than a frozen sample (DC). No allocation, no locks.
void Engine::renderDeckScratch(DeckRt& d, uint32_t n) {
  float* buf = d.buf;
  const double base = double(d.pcm->sampleRate) / fs_;
  const double len = double(d.pcm->frames);
  const double a = 1.0 / (0.004 * fs_ + 1.0);
  // reverse (no hand on the platter): backwards at the deck's current tempo
  const double target = d.scratch ? d.scratchTarget : -d.rate * (1.0 + d.nudge + d.syncCorr);
  for (uint32_t i = 0; i < n; ++i) {
    d.scratchVel += a * (target - d.scratchVel);
    const float g = float(std::min(1.0, std::fabs(d.scratchVel) / 0.05));
    float l = 0.f, r = 0.f;
    if (d.pos >= 0.0 && d.pos < len) { l = readSinc(d.pcm, d.pos, 0) * g; r = readSinc(d.pcm, d.pos, 1) * g; }
    if (d.tail.active) {
      const float tg = float(d.tail.remaining) / float(d.tail.total);
      if (d.tail.pos >= 0.0 && d.tail.pos < len) { l += readSinc(d.pcm, d.tail.pos, 0) * tg; r += readSinc(d.pcm, d.tail.pos, 1) * tg; }
      d.tail.pos += base;
      if (--d.tail.remaining <= 0) d.tail.active = false;
    }
    d.pos = std::clamp(d.pos + d.scratchVel * base, 0.0, len);
    buf[i * 2] = l;
    buf[i * 2 + 1] = r;
  }
  if (!d.scratch && d.pos <= 0.0) { d.state = DeckState::Paused; d.slipActive = false; }  // reversed into the start
}

// Prime the stretcher so its next output sample is the source at d.pos (latency fully pre-rolled).
void Engine::primeKeylock(DeckRt& d, double step) {
  Keylock& k = *d.kl;
  const double step0 = double(d.pcm->sampleRate) / fs_;
  const double speed = std::min(step / step0, Keylock::kMaxSpeed);
  const bool loop = d.loopActive && d.loopEnd > d.loopStart;
  const int nPrime = std::min(int(k.primeL.size()), int(std::lround(k.inLat + speed * k.outLat)));
  const double len = double(d.pcm->frames);
  double p = d.pos;
  for (int i = 0; i < nPrime; ++i) {
    const bool in = p >= 0.0 && p < len;
    k.primeL[size_t(i)] = in ? readSinc(d.pcm, p, 0) : 0.f;
    k.primeR[size_t(i)] = in ? readSinc(d.pcm, p, 1) : 0.f;
    p = foldLoop(p + step0, loop, d.loopStart, d.loopEnd);
  }
  k.st.reset();
  float* ins[2] = {k.primeL.data(), k.primeR.data()};
  k.st.outputSeek(ins, nPrime);
  k.g = p;
  k.ratio = speed;
  k.tickAcc = 0;
  k.tickM = 0;
  k.gTailRem = 0;
}

void Engine::renderDeckKeylock(DeckRt& d, uint32_t n) {
  Keylock& k = *d.kl;
  float* buf = d.buf;
  const bool playing = d.state == DeckState::Playing;
  const double step = deckStep(d);
  const double step0 = double(d.pcm->sampleRate) / fs_;
  const double len = double(d.pcm->frames);
  const bool loop = d.loopActive && d.loopEnd > d.loopStart;
  d.tail.active = false;  // varispeed tail voice is not used on this path

  // Generator: native-pitch source frames, folded into an active loop with a short crossfade.
  auto gen = [&](int count) {
    for (int i = 0; i < count; ++i) {
      genRead(d.pcm, k, k.inL[size_t(i)], k.inR[size_t(i)]);
      k.g += step0;
      if (k.gTailRem > 0) { k.gTailPos += step0; --k.gTailRem; }
      if (loop && k.g >= d.loopEnd) { k.gTailPos = k.g; k.gTailRem = k.gTailTotal; k.g -= d.loopEnd - d.loopStart; }
    }
  };

  if (playing && (!k.wasPlaying || d.klJump)) {
    if (k.wasPlaying) {
      // Jump while playing: keep the old trajectory's next few ms as a crossfade tail.
      const int nt = int(k.tailL.size());
      const int nin = std::min(int(k.inL.size()), int(std::lround(nt * k.ratio)));
      gen(nin);
      float* ins[2] = {k.inL.data(), k.inR.data()};
      float* outs[2] = {k.tailL.data(), k.tailR.data()};
      k.st.process(ins, nin, outs, nt);
      k.tailLen = nt;
      k.tailPos = 0;
    }
    primeKeylock(d, step);
    k.fadeOut = 0;
  }
  d.klJump = false;
  if (!playing && k.wasPlaying) k.fadeOut = k.fadeOutTotal;  // pause / end: drain with a short fade
  k.wasPlaying = playing;
  if (!playing && k.fadeOut <= 0) return;

  const int nin = std::min(int(k.inL.size()), k.take(int(n)));
  gen(nin);
  if (playing) {
    for (uint32_t i = 0; i < n; ++i) {
      d.pos += step;
      if (loop && d.pos >= d.loopEnd) {
        d.pos -= d.loopEnd - d.loopStart;
      } else if (d.pos >= len) {
        d.pos = len;
        d.state = DeckState::Paused;
        d.endReached = true;
        d.cuePreview = false;
        break;
      }
    }
  }
  float* ins[2] = {k.inL.data(), k.inR.data()};
  float* outs[2] = {k.outL.data(), k.outR.data()};
  k.st.process(ins, nin, outs, int(n));
  for (uint32_t i = 0; i < n; ++i) {
    float l = k.outL[i], r = k.outR[i];
    if (d.fadeIn > 0) {
      const float g = float(d.fadeInTotal - d.fadeIn + 1) / float(d.fadeInTotal);
      l *= g; r *= g; --d.fadeIn;
    }
    if (k.tailPos < k.tailLen) {
      const float w = 1.f - float(k.tailPos) / float(k.tailLen);
      l = l * (1.f - w) + k.tailL[size_t(k.tailPos)] * w;
      r = r * (1.f - w) + k.tailR[size_t(k.tailPos)] * w;
      ++k.tailPos;
    }
    if (!playing) {
      const float g = float(k.fadeOut) / float(k.fadeOutTotal);
      l *= g; r *= g;
      if (k.fadeOut > 0) --k.fadeOut;
    }
    buf[i * 2] = l;
    buf[i * 2 + 1] = r;
  }
}

void Engine::renderSub(float* out, uint32_t offset, uint32_t n) {
  const int nd = cfg_.activeDecks;
  for (int i = 0; i < nd; ++i) renderDeck(decks_[i], n);
  const uint32_t oc = cfg_.outputChannels;
  float cmax[kMaxDecks][2] = {};
  float mmax[2] = {0, 0}, qmax[2] = {0, 0}, smax[2] = {0, 0}, xmax[2] = {0, 0}, bmax[2] = {0, 0};
  // beat FX insert point per unit: 4 master, 2 CF.A bus, 3 CF.B bus, 1 assigned channels (post-fader), 0 none
  int fxBus[kFxUnits];
  for (int u = 0; u < kFxUnits; ++u) {
    const int bt = beatTarget_[u];
    fxBus[u] = (bt & 0x40) ? 4 : (bt & 0x10) ? 2 : (bt & 0x20) ? 3 : (bt & 0x0F) ? 1 : 0;
  }
  auto unitTakes = [&](int u, int c, int xa) {
    return (fxBus[u] == 1 && ((beatTarget_[u] >> c) & 1)) || (fxBus[u] == 2 && xa == 1) || (fxBus[u] == 3 && xa == 2);
  };
  // Routing (per block, the assignments only change between blocks): a channel enters the first unit that takes it and
  // then runs through every later unit that takes it too (a chain: FX 1 > FX 2 > ...). A unit's summed output goes to the
  // first later unit that shares one of its channels, otherwise into the mix.
  int chUnit[kMaxDecks], faderCtl[kMaxDecks], chainNext[kFxUnits];
  for (int c = 0; c < kMaxDecks; ++c) {
    chUnit[c] = -1; faderCtl[c] = -1;
    if (c >= nd) continue;
    for (int u = 0; u < kFxUnits; ++u)
      if (unitTakes(u, c, ch_[c].xfAssign)) {
        if (chUnit[c] < 0) chUnit[c] = u;
        if (faderCtl[c] < 0 && beatFx_[u].on && beatFx_[u].usesFader()) faderCtl[c] = u;  // FADER PITCH / SYNTH: the fader is the control
      }
  }
  for (int u = 0; u < kFxUnits; ++u) {
    chainNext[u] = -1;
    if (fxBus[u] < 1 || fxBus[u] > 3) continue;
    for (int v = u + 1; v < kFxUnits && chainNext[u] < 0; ++v) {
      if (fxBus[v] < 1 || fxBus[v] > 3) continue;
      for (int c = 0; c < nd; ++c)
        if (unitTakes(u, c, ch_[c].xfAssign) && unitTakes(v, c, ch_[c].xfAssign)) { chainNext[u] = v; break; }
    }
  }
  const double compAtk = 1.0 - std::exp(-1.0 / (0.005 * fs_)), compRel = 1.0 - std::exp(-1.0 / (0.12 * fs_));
  const double beatFrames = 60.0 * fs_ / std::max(40.0, fxBpm_);

  for (uint32_t f = 0; f < n; ++f) {
    double mL = 0, mR = 0, cL = 0, cR = 0, sndL = 0, sndR = 0, sbL = 0, sbR = 0;
    double fL[kFxUnits] = {}, fR[kFxUnits] = {};
    gatePhase_ += gateInc_;
    const double xp = xfPos_.tick();
    const double tt = (xp + 1.0) * 0.5;
    double gA, gB;
    switch (xfCurve_) {
      case 1: gA = tt <= 0.96 ? 1.0 : (1.0 - tt) / 0.04; gB = tt >= 0.04 ? 1.0 : tt / 0.04; break;  // sharp
      case 2: gA = std::min(1.0, 2.0 * (1.0 - tt)); gB = std::min(1.0, 2.0 * tt); break;            // full-centre
      default: gA = std::cos(tt * dsp::kPi * 0.5); gB = std::sin(tt * dsp::kPi * 0.5); break;       // constant power
    }
    for (int c = 0; c < nd; ++c) {
      auto& ch = ch_[c];
      const DeckRt& d = decks_[c];
      const double trim = ch.trim.tick(), fader = ch.fader.tick();
      const double lo = ch.loGain.tick(), hi = ch.hiGain.tick(), md = ch.midGain.tick();
      const double drv = ch.drive.value;
      const double snd = ch.send.tick(), mu = ch.mute.tick();
      if (!d.pcm) continue;
      const int cfx = colorFxOf(c);
      double s[2] = {d.buf[f * 2], d.buf[f * 2 + 1]}, pre[2] = {0, 0};
      // one-knob compressor (stereo-linked feed-forward): threshold falls and ratio rises with the knob
      double cg = 1.0;
      if (ch.comp > 0.001) {
        const double lvl = std::max(std::fabs(s[0]), std::fabs(s[1])) * trim;
        ch.compEnv += (lvl - ch.compEnv) * (lvl > ch.compEnv ? compAtk : compRel);
        const double thr = dsp::dbToGain(-6.0 - 24.0 * ch.comp), ratio = 1.0 + 7.0 * ch.comp;
        if (ch.compEnv > thr) cg = std::pow(ch.compEnv / thr, 1.0 / ratio - 1.0);
        cg *= dsp::dbToGain(6.0 * ch.comp);  // make-up gain
      }
      double gateG = 1.0;
      if (ch.colorOn && cfx == 9) {  // TIME GATER: PARAMETER picks the rate (1, 1/2, 1/4, 1/8 beat), the knob widens the closed part
        const double cellB = std::pow(0.5, std::min(3.0, std::floor(colorRes_.value * 4.0)));
        const double cp = gatePhase_ / cellB - std::floor(gatePhase_ / cellB);
        const double openFrac = 1.0 - 0.85 * std::min(1.0, std::fabs(ch.color.value) * 1.3);
        ch.gateEnv += ((cp < openFrac ? 1.0 : 0.0) - ch.gateEnv) * 0.02;
        gateG = ch.gateEnv;
      } else {
        ch.gateEnv = 1.0;
      }
      for (int k = 0; k < 2; ++k) {
        double x = s[k] * trim;
        if (drv > 0.001) { const double dg = 1.0 + 15.0 * drv; x = std::tanh(dg * x) / std::tanh(dg); }  // input DRIVE
        x *= cg;
        pre[k] = x;  // PRE EQ cue tap
        if (eqProfileApplied_ == 5) {
          x = ch.mid[0].process(k, ch.hiLP[0].process(k, ch.loHP[0].process(k, x)));
        } else if (isFourBand(eqProfileApplied_)) {
          // four-band: LO isolator (LR4 180 Hz), LO-MID/HI-MID peaks, HI isolator (LR4 3 kHz)
          const double l1 = ch.loLP[1].process(k, ch.loLP[0].process(k, x));
          const double h1 = ch.loHP[1].process(k, ch.loHP[0].process(k, x));
          x = lo * l1 + h1;
          x = ch.mid[0].process(k, x);
          x = ch.mid[1].process(k, x);
          const double l2 = ch.hiLP[1].process(k, ch.hiLP[0].process(k, x));
          const double h2 = ch.hiHP[1].process(k, ch.hiHP[0].process(k, x));
          x = l2 + hi * h2;
        } else if (eqProfileApplied_ == 1) {
          // three-band isolator: LR4 splits at 300 Hz and 4 kHz, each band full kill to +6 dB
          const double l1 = ch.loLP[1].process(k, ch.loLP[0].process(k, x));
          const double h1 = ch.loHP[1].process(k, ch.loHP[0].process(k, x));
          const double m = ch.hiLP[1].process(k, ch.hiLP[0].process(k, h1));
          const double h2 = ch.hiHP[1].process(k, ch.hiHP[0].process(k, h1));
          x = lo * l1 + md * m + hi * h2;
        } else {
          // classic three-band shelving EQ (no full kill)
          x = ch.shelfHi.process(k, ch.mid[0].process(k, ch.shelfLo.process(k, x)));
        }
        if (ch.filterAssign > 0) {
          const int fi = ch.filterAssign - 1;
          if (filters_[fi].mask) {
            if (filters_[fi].crunch > 0.0) {  // CRUNCH: harmonic drive before the filter
              const double dr = 1.0 + 9.0 * filters_[fi].crunch;
              x = std::tanh(dr * x) / std::sqrt(dr);
            }
            x = ch.svf[fi].process(k, x, filters_[fi].mask);
            if (filters_[fi].lpOn) x = ch.svfLp[fi].process(k, x, 1);
          }
        }
        if (ch.colorOn) {
          switch (cfx) {
            case 1:  // CRUSH: sample-and-hold + quantisation, optional HPF
              if (ch.crushPhase == 0) ch.crushHeld[k] = std::round(x / ch.crushStep) * ch.crushStep;
              x = ch.crushHeld[k];
              if (ch.colorMode) x = ch.colorSvf.process(k, x, ch.colorMode);
              break;
            case 2: {  // NOISE: xorshift white noise, filtered, mixed in
              ch.noiseState ^= ch.noiseState << 13; ch.noiseState ^= ch.noiseState >> 17; ch.noiseState ^= ch.noiseState << 5;
              const double nz = (double(ch.noiseState) / 4294967295.0) * 2.0 - 1.0;
              x += ch.noiseLevel * ch.colorSvf.process(k, nz, ch.colorMode);
              break;
            }
            case 3: { const double y = ch.colorSvf.process(k, x, ch.colorMode); x += ch.colorWet * (y - x); break; }
            case 9: x = ch.colorSvf.process(k, x, ch.colorMode) * gateG; break;  // TIME GATER: filter flavour + gate
            case 4: case 5: case 6: case 7: break;  // SPACE / DUB ECHO / WASH OUT / PITCH: after this loop
            default: x = ch.colorSvf.process(k, x, ch.colorMode); break;
          }
        }
        s[k] = x;
      }
      if (ch.colorOn && cfx == 1 && ++ch.crushPhase >= ch.crushHold) ch.crushPhase = 0;
      if (cfx == 8 && ch.colorOn) {  // WIDE FILTER: the filter plus a stereo widening that grows with the knob
        const double mid = 0.5 * (s[0] + s[1]), side = 0.5 * (s[0] - s[1]) * (1.0 + 1.5 * std::fabs(ch.color.value));
        s[0] = mid + side; s[1] = mid - side;
      }
      if (cfx == 7) {  // PITCH: the channel transposed while the knob is off centre
        const double cv = ch.color.value;
        double wl = 0, wr = 0;
        colorTail_[c].process(7, s[0], s[1], ch.colorOn ? std::fabs(cv) : 0.0, cv < 0 ? -1 : 1, colorRes_.value, beatFrames, wl, wr);
        if (ch.colorOn) { s[0] = wl; s[1] = wr; }
      } else if (cfx >= 4 && cfx <= 6 && (ch.colorOn || colorTail_[c].ringing())) {  // SPACE / DUB ECHO / WASH OUT ring out
        const double cv = ch.color.value, amt = ch.colorOn ? std::fabs(cv) : 0.0;
        double wl = 0, wr = 0;
        colorTail_[c].process(cfx, s[0], s[1], amt, cv < 0 ? -1 : 1, colorRes_.value, beatFrames, wl, wr);
        if (cfx == 6) {  // WASH OUT: the dry track fades out as the echo wash takes over
          const double duck = 1.0 - std::clamp((amt - 0.15) / 0.75, 0.0, 1.0);
          s[0] *= duck; s[1] *= duck;
        }
        s[0] += wl; s[1] += wr;
      }
      cmax[c][0] = std::max(cmax[c][0], float(std::fabs(s[0])));
      cmax[c][1] = std::max(cmax[c][1], float(std::fabs(s[1])));
      if (ch.cue) { cL += cuePreEq_ ? pre[0] : s[0]; cR += cuePreEq_ ? pre[1] : s[1]; }  // pre-fader cue (post or pre EQ)
      // channel-fader curve: linear, slow start (steep near the top) or fast cut (full level after ~1/6 travel)
      double g = faderCurve_ == 1 ? fader * fader : faderCurve_ == 2 ? std::min(1.0, fader * 6.0) : fader;
      if (faderCtl[c] >= 0) { g = 1.0; beatFx_[faderCtl[c]].faderPos = fader; }  // FADER PITCH / SYNTH: fader controls pitch, not level
      g *= mu;  // channel mute (ramped, post cue tap)
      const double pL = s[0] * g, pR = s[1] * g;  // post-fader
      if (snd > 1e-4) { sndL += pL * snd; sndR += pR * snd; }
      const double xg = ch.xfAssign == 1 ? gA : ch.xfAssign == 2 ? gB : 1.0;
      if (ch.submix) { sbL += pL * xg; sbR += pR * xg; continue; }  // submix bus (processed below, then into the mix)
      const int u = chUnit[c];
      if (u < 0) { mL += pL * xg; mR += pR * xg; }
      else {
        const double gi = fxBus[u] == 1 ? xg : 1.0;  // a crossfader-side bus gets its side's gain after the effect
        fL[u] += pL * gi; fR[u] += pR * gi;
      }
    }
    {  // submix: three-band isolator, one-knob filter, level; returns into the main mix (and the cue)
      const double slo = subLo_.tick(), smd = subMid_.tick(), shi = subHi_.tick(), sg = subGain_.tick();
      if (sbL != 0.0 || sbR != 0.0 || subColorMode_) {
        double sb[2] = {sbL, sbR};
        for (int k = 0; k < 2; ++k) {
          double x = sb[k];
          const double l1 = subLoLP_[1].process(k, subLoLP_[0].process(k, x));
          const double h1 = subLoHP_[1].process(k, subLoHP_[0].process(k, x));
          const double md = subHiLP_[1].process(k, subHiLP_[0].process(k, h1));
          const double h2 = subHiHP_[1].process(k, subHiHP_[0].process(k, h1));
          x = slo * l1 + smd * md + shi * h2;
          if (subColorMode_) x = subSvf_.process(k, x, subColorMode_);
          sb[k] = x;
        }
        if (subCue_) { cL += sb[0]; cR += sb[1]; }
        smax[0] = std::max(smax[0], float(std::fabs(sb[0] * sg)));
        smax[1] = std::max(smax[1], float(std::fabs(sb[1] * sg)));
        mL += sb[0] * sg; mR += sb[1] * sg;
      }
    }
    // beat FX CUE: the effect output goes to the headphones; with the effect off it is previewed there only
    for (int u = 0; u < kFxUnits; ++u) {
      beatFx_[u].preview = fxCue_[u] && fxBus[u] != 0;
      if (fxBus[u] < 1 || fxBus[u] > 3) continue;  // assigned channels / a crossfader side (before that side's gain)
      fx::BeatFx& B = beatFx_[u];
      const double dl = fL[u], dr = fR[u];
      if (B.active()) B.process(fL[u], fR[u]); else B.feed(fL[u], fR[u]);
      if (fxCue_[u]) { cL += fL[u]; cR += fR[u]; }
      if (fxCue_[u] && !B.on) { fL[u] = dl; fR[u] = dr; }  // preview only: the main mix stays dry
      const double gb = fxBus[u] == 2 ? gA : fxBus[u] == 3 ? gB : 1.0;
      if (chainNext[u] >= 0) {  // into the next unit that shares a channel; a crossfader side's gain is applied once, at the end
        const int v = chainNext[u];
        const double hop = fxBus[v] == 1 ? gb : 1.0;
        fL[v] += fL[u] * hop; fR[v] += fR[u] * hop;
      } else { mL += fL[u] * gb; mR += fR[u] * gb; }
    }
    const double pg = previewGain_.tick();
    if (previewPlaying_ && preview_) {
      const double pstep = double(preview_->sampleRate) / fs_;
      double pl = 0, pr = 0;
      if (previewPos_ < double(preview_->frames)) {
        pl = readSinc(preview_, previewPos_, 0) * pg;
        pr = readSinc(preview_, previewPos_, 1) * pg;
        if (previewNext_) {  // A/B swap: equal-power crossfade at the same position from the boundary on
          if (previewXfadePos_ < 0 && previewPos_ >= previewSwapAt_) previewXfadePos_ = 0;
          if (previewXfadePos_ >= 0) {
            const double x = double(previewXfadePos_) / double(previewXfadeLen_) * 1.5707963267948966;
            const bool inNext = previewPos_ < double(previewNext_->frames);
            const double nl = inNext ? readSinc(previewNext_, previewPos_, 0) * pg : 0.0;
            const double nr = inNext ? readSinc(previewNext_, previewPos_, 1) * pg : 0.0;
            pl = pl * std::cos(x) + nl * std::sin(x);
            pr = pr * std::cos(x) + nr * std::sin(x);
            if (++previewXfadePos_ >= previewXfadeLen_) {
              retire(preview_, kKindPcm);
              preview_ = previewNext_;
              previewNext_ = nullptr;
              previewXfadePos_ = -1;
            }
          }
        }
        previewPos_ += pstep;
      } else {
        previewPlaying_ = false;
      }
      if (previewRoute_ == 1) { mL += pl; mR += pr; } else { cL += pl; cR += pr; }
    }
    for (int u = 0; u < kFxUnits; ++u) {  // master inserts in unit order
      if (fxBus[u] != 4) continue;
      fx::BeatFx& B = beatFx_[u];
      const double dl = mL, dr = mR;
      if (B.active()) B.process(mL, mR); else B.feed(mL, mR);
      if (fxCue_[u]) { cL += mL; cR += mR; }
      if (fxCue_[u] && !B.on) { mL = dl; mR = dr; }
    }
    {  // send / return bus (keeps ringing after the sends close)
      const double ret = sendReturn_.tick();
      if (sendTail_ > 0 || sndL != 0.0 || sndR != 0.0) {
        double rl = 0, rr = 0;
        sendFx_.process(sendType_, sndL, sndR, sendSize_, sendTime_, sendTone_, rl, rr);
        mL += rl * ret; mR += rr * ret;
        if (sendCue_) { cL += rl * ret; cR += rr * ret; }
        if (sndL != 0.0 || sndR != 0.0) sendTail_ = int(fs_ * 8.0); else --sendTail_;
      }
    }
    {  // master isolator, master EQ, master one-knob filter
      const double ilo = misoLo_.tick(), imd = misoMid_.tick(), ihi = misoHi_.tick();
      double mm[2] = {mL, mR};
      for (int k = 0; k < 2; ++k) {
        double x = mm[k];
        if (masterIsoOn_) {
          const double l1 = misoLoLP_[1].process(k, misoLoLP_[0].process(k, x));
          const double h1 = misoLoHP_[1].process(k, misoLoHP_[0].process(k, x));
          const double md = misoHiLP_[1].process(k, misoHiLP_[0].process(k, h1));
          const double h2 = misoHiHP_[1].process(k, misoHiHP_[0].process(k, h1));
          x = ilo * l1 + imd * md + ihi * h2;
        }
        if (masterEqOn_) x = meqHf_.process(k, meqMf_.process(k, meqLf_.process(k, x)));
        if (masterColorMode_) x = masterSvf_.process(k, x, masterColorMode_);
        mm[k] = x;
      }
      mL = mm[0]; mR = mm[1];
    }
    if (recordTap_) {
      recordTap_[(offset + f) * 2] = float(mL);
      recordTap_[(offset + f) * 2 + 1] = float(mR);
    }
    if (masterCue_) { cL += mL; cR += mR; }  // master channel CUE (pre master level)
    xmax[0] = std::max(xmax[0], float(std::fabs(mL))); xmax[1] = std::max(xmax[1], float(std::fabs(mR)));  // pre-master mix bus
    bmax[0] = std::max(bmax[0], float(std::fabs(cL))); bmax[1] = std::max(bmax[1], float(std::fabs(cR)));  // cue bus
    const double mg = masterGain_.tick() * masterAtt_.tick(), bal = masterBal_.tick();
    double oL = mL * mg * std::min(1.0, 1.0 - bal), oR = mR * mg * std::min(1.0, 1.0 + bal);
    if (limiterOn_) {  // peak limiter at -0.5 dBFS: instant attack, ~150 ms release
      const double pk = std::max(std::fabs(oL), std::fabs(oR)), ceil = 0.944;
      const double need = pk > ceil ? ceil / pk : 1.0;
      limEnv_ = need < limEnv_ ? need : limEnv_ + (1.0 - limEnv_) * (1.0 / (0.15 * fs_));
      oL *= limEnv_; oR *= limEnv_;
    }
    if (masterMono_) { const double mo = 0.5 * (oL + oR); oL = oR = mo; }
    const double bg = boothGain_.tick() * boothAtt_.tick();  // booth: own level and EQ, fed before the master level
    double bL = mL * bg, bR = mR * bg;
    if (boothMono_) { const double mo = 0.5 * (bL + bR); bL = bR = mo; }
    if (oc >= 6 && (boothEqDb_[0] != 0.0 || boothEqDb_[1] != 0.0 || boothMidDb_ != 0.0)) {
      bL = boothHi_.process(0, boothMid_.process(0, boothLo_.process(0, bL)));
      bR = boothHi_.process(1, boothMid_.process(1, boothLo_.process(1, bR)));
    }
    const double mix = cueMix_.tick(), cg = cueGain_.tick();
    const double hL = (cL * (1.0 - mix) + oL * mix) * cg;
    const double hR = (cR * (1.0 - mix) + oR * mix) * cg;
    mmax[0] = std::max(mmax[0], float(std::fabs(oL)));
    mmax[1] = std::max(mmax[1], float(std::fabs(oR)));
    qmax[0] = std::max(qmax[0], float(std::fabs(hL)));
    qmax[1] = std::max(qmax[1], float(std::fabs(hR)));

    float* o = out + size_t(offset + f) * oc;
    float v[4] = {float(oL), float(oR), float(hL), float(hR)};
    for (float& x : v) if (!std::isfinite(x)) { x = 0.f; ++nonFinite_; }
    if (oc >= 4) {
      const bool cueOnly = outputMode_ == OutputMode::StereoCue;
      o[0] = cueOnly ? 0.f : v[0];
      o[1] = cueOnly ? 0.f : v[1];
      if (outputMode_ == OutputMode::SplitMono) {  // split cue on the headphone pair: cue left, master right (mono)
        o[2] = 0.5f * (v[2] + v[3]);
        o[3] = 0.5f * (v[0] + v[1]);
      } else {
        o[2] = v[2];
        o[3] = v[3];
      }
      for (uint32_t k = 4; k < oc; ++k) o[k] = 0.f;
      if (oc >= 6) {
        o[4] = std::isfinite(bL) ? float(bL) : 0.f;
        o[5] = std::isfinite(bR) ? float(bR) : 0.f;
      }
    } else if (oc >= 2) {
      switch (outputMode_) {
        case OutputMode::StereoCue: o[0] = v[2]; o[1] = v[3]; break;
        case OutputMode::SplitMono: o[0] = 0.5f * (v[2] + v[3]); o[1] = 0.5f * (v[0] + v[1]); break;
        default: o[0] = v[0]; o[1] = v[1]; break;
      }
    } else {
      o[0] = 0.5f * (v[0] + v[1]);
    }
  }
  for (int c = 0; c < nd; ++c) {
    decks_[c].mL.update(cmax[c][0], meterDecay_, n);
    decks_[c].mR.update(cmax[c][1], meterDecay_, n);
  }
  mMasterL_.update(mmax[0], meterDecay_, n);
  mMasterR_.update(mmax[1], meterDecay_, n);
  mCueL_.update(qmax[0], meterDecay_, n);
  mSubL_.update(smax[0], meterDecay_, n);
  mSubR_.update(smax[1], meterDecay_, n);
  mCueR_.update(qmax[1], meterDecay_, n);
  mMixL_.update(xmax[0], meterDecay_, n);
  mMixR_.update(xmax[1], meterDecay_, n);
  mCueBusL_.update(bmax[0], meterDecay_, n);
  mCueBusR_.update(bmax[1], meterDecay_, n);
}

void Engine::process(float* out, uint32_t frames) {
  DenormalGuard ftz;
  drainCommands();
  uint32_t done = 0;
  while (done < frames) {
    while (pendingCount_ > 0 && pending_[0].atFrame <= int64_t(frame_)) {
      const Command c = pending_[0];
      --pendingCount_;
      std::memmove(&pending_[0], &pending_[1], sizeof(Command) * size_t(pendingCount_));
      apply(c, false);
    }
    if (frame_ % kControlTick == 0) controlTick();
    const uint64_t nextTick = (frame_ / kControlTick + 1) * kControlTick;
    uint64_t n = std::min<uint64_t>(frames - done, nextTick - frame_);
    if (pendingCount_ > 0) n = std::min<uint64_t>(n, uint64_t(pending_[0].atFrame) - frame_);
    renderSub(out, done, uint32_t(n));
    done += uint32_t(n);
    frame_ += n;
  }
  publishTelemetry();
}

void Engine::publishTelemetry() {
  const uint32_t s = telSeq_.load(std::memory_order_relaxed);
  telSeq_.store(s + 1, std::memory_order_release);
  std::atomic_thread_fence(std::memory_order_release);
  Telemetry& t = tel_;
  t.engineFrame = frame_;
  t.sampleRate = cfg_.sampleRate;
  t.outputChannels = cfg_.outputChannels;
  t.lastAppliedCommand = lastApplied_;
  t.commandOverflows = overflows_ + overflowsHost_.load(std::memory_order_relaxed);
  t.lateCommands = late_;
  t.retireLeaks = retireLeaks_;
  t.nonFiniteSamples = nonFinite_;
  const int m = resolveMaster();
  t.masterDeck = m;
  t.outputMode = int32_t(outputMode_);
  t.previewPlaying = previewPlaying_ ? 1 : 0;
  t.previewSwapPending = previewNext_ ? 1 : 0;
  t.previewPosition = previewPos_;
  t.previewFrames = preview_ ? double(preview_->frames) : 0.0;
  t.masterPeakL = mMasterL_.peak; t.masterPeakR = mMasterR_.peak;
  t.cuePeakL = mCueL_.peak; t.cuePeakR = mCueR_.peak;
  t.submixPeakL = mSubL_.peak; t.submixPeakR = mSubR_.peak;
  t.mixPeakL = mMixL_.peak; t.mixPeakR = mMixR_.peak; t.cueBusPeakL = mCueBusL_.peak; t.cueBusPeakR = mCueBusR_.peak;
  for (int i = 0; i < kMaxDecks; ++i) {
    const DeckRt& d = decks_[i];
    DeckTelemetry& o = t.decks[i];
    o.state = int32_t(d.state);
    o.hasTrack = d.pcm ? 1 : 0;
    o.sync = d.sync;
    o.isMaster = (i == m);
    o.loopActive = d.loopActive;
    o.endReached = d.endReached;
    o.cuePreview = d.cuePreview;
    o.gridValid = d.grid && d.grid->valid() && d.grid->confidence >= cfg_.syncMinConfidence;
    o.position = d.pos;
    o.trackFrames = d.pcm ? double(d.pcm->frames) : 0;
    o.trackRate = d.pcm ? double(d.pcm->sampleRate) : 0;
    o.rate = d.rate * (1.0 + d.nudge + d.syncCorr);
    o.bpm = (d.pcm && d.grid && d.grid->valid())
                ? 60.0 * double(d.pcm->sampleRate) / d.grid->beatLengthAt(d.pos) * o.rate : 0.0;
    o.beat = (d.grid && d.grid->valid()) ? d.grid->beatAt(d.pos) : 0.0;
    o.barPhase = (d.grid && d.grid->valid()) ? d.grid->barPhase(o.beat) : 0.0;
    o.loopStart = d.loopStart;
    o.loopEnd = d.loopEnd;
    o.cuePoint = d.cuePoint;
    o.peakL = d.mL.peak;
    o.peakR = d.mR.peak;
    o.keylock = d.keylock ? 1 : 0;
    o.keylockLatency = d.kl ? d.kl->inLat + d.kl->outLat : 0;
    o.reverse = d.reverse; o.slip = d.slip; o.slipActive = d.slipActive; o.loopArmed = d.armed;
    o.slipPosition = d.slipActive ? d.slipPos : d.pos;
  }
  std::atomic_thread_fence(std::memory_order_release);
  telSeq_.store(s + 2, std::memory_order_release);
}

bool Engine::readTelemetry(Telemetry& out) const {
  for (int attempt = 0; attempt < 64; ++attempt) {
    const uint32_t a = telSeq_.load(std::memory_order_acquire);
    if (a & 1u) continue;
    std::memcpy(&out, &tel_, sizeof(Telemetry));
    std::atomic_thread_fence(std::memory_order_acquire);
    if (telSeq_.load(std::memory_order_acquire) == a) return true;
  }
  return false;
}

}  // namespace sm
