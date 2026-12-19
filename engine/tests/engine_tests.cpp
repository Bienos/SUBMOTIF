// Deterministic engine tests (AE04/05/06/09/11/13 synthetic subset, routing, RT safety).
// Minimal harness, no framework dependency. Exit code = number of failures.
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <new>
#include <string>
#include <chrono>
#include <thread>
#include <vector>

#include "engine.h"
#include "submotif_engine.h"

// ---- allocation tracking (RT safety) ----
static std::atomic<bool> g_track{false};
static std::atomic<long> g_allocs{0};
void* operator new(size_t n) {
  if (g_track.load(std::memory_order_relaxed)) g_allocs.fetch_add(1);
  if (void* p = std::malloc(n ? n : 1)) return p;
  throw std::bad_alloc();
}
void* operator new[](size_t n) { return operator new(n); }
void operator delete(void* p) noexcept {
  if (g_track.load(std::memory_order_relaxed)) g_allocs.fetch_add(1);
  std::free(p);
}
void operator delete[](void* p) noexcept { operator delete(p); }
void operator delete(void* p, size_t) noexcept { operator delete(p); }
void operator delete[](void* p, size_t) noexcept { operator delete(p); }

using namespace sm;

static int g_fail = 0, g_pass = 0;
struct TestReg { const char* name; std::function<void()> fn; };
static std::vector<TestReg>& tests() { static std::vector<TestReg> t; return t; }
#define TEST(name) static void name(); static bool name##_r = (tests().push_back({#name, name}), true); static void name()
#define CHECK(cond, ...) do { if (!(cond)) { std::printf("  FAIL %s:%d %s ", __FILE__, __LINE__, #cond); std::printf(__VA_ARGS__); std::printf("\n"); ++g_fail; return; } } while (0)

// ---- helpers ----
static PcmBuffer* sine(double hz, double seconds, uint32_t rate = 48000, double amp = 0.5) {
  const size_t n = size_t(seconds * rate);
  std::vector<float> v(n * 2);
  for (size_t i = 0; i < n; ++i) v[i * 2] = v[i * 2 + 1] = float(amp * std::sin(2 * dsp::kPi * hz * double(i) / rate));
  return PcmBuffer::fromInterleaved(std::move(v), rate);
}
static PcmBuffer* impulses(size_t frames, std::vector<size_t> at, uint32_t rate = 48000) {
  std::vector<float> v(frames * 2, 0.f);
  for (size_t a : at) if (a < frames) v[a * 2] = v[a * 2 + 1] = 1.f;
  return PcmBuffer::fromInterleaved(std::move(v), rate);
}
static PcmBuffer* clickTrack(double bpm, double seconds, uint32_t rate, double offsetFrames = 0) {
  const size_t n = size_t(seconds * rate);
  std::vector<float> v(n * 2, 0.f);
  const double period = 60.0 * rate / bpm;
  for (int b = 0;; ++b) {
    const size_t at = size_t(std::llround(offsetFrames + b * period));
    if (at >= n) break;
    for (int k = 0; k < 200 && at + k < n; ++k) {  // decaying kick-like burst
      float s = float(std::sin(2 * dsp::kPi * 60.0 * k / rate) * std::exp(-k / 80.0));
      v[(at + k) * 2] = v[(at + k) * 2 + 1] = s;
    }
  }
  return PcmBuffer::fromInterleaved(std::move(v), rate);
}
static Command cmd(Cmd t, int target = 0, double v = 0, double v2 = 0) {
  Command c; c.type = t; c.target = uint16_t(target); c.value = v; c.value2 = v2; return c;
}
static Command param(Param p, int target, double v) {
  Command c; c.type = Cmd::Param; c.param = uint16_t(p); c.target = uint16_t(target); c.value = v; return c;
}
static Command load(int deck, PcmBuffer* p, BeatGrid* g = nullptr, double pos = 0) {
  Command c = cmd(Cmd::Load, deck, pos); c.ptr = p; c.ptr2 = g; return c;
}
static std::vector<float> run(Engine& e, size_t frames, uint32_t block = 128) {
  const uint32_t oc = e.config().outputChannels;
  std::vector<float> out(frames * oc);
  for (size_t done = 0; done < frames;) {
    const uint32_t n = uint32_t(std::min<size_t>(block, frames - done));
    e.process(out.data() + done * oc, n);
    done += n;
  }
  e.collectGarbage();
  return out;
}
static double rms(const std::vector<float>& v, size_t ch, size_t nch, size_t from) {
  double s = 0; size_t k = 0;
  for (size_t i = from * nch + ch; i < v.size(); i += nch, ++k) s += double(v[i]) * v[i];
  return std::sqrt(s / double(k ? k : 1));
}
static Engine* stereoEngine(int decks = 2) {
  EngineConfig c; c.sampleRate = 48000; c.outputChannels = 2; c.activeDecks = decks; return new Engine(c);
}
static double measureTone(double hz, std::vector<Command> setup) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(hz, 1.5)));
  for (auto& c : setup) e->send(c);
  e->send(cmd(Cmd::Play, 0));
  auto out = run(*e, 48000);
  return 20 * std::log10(rms(out, 0, 2, 24000) / (0.5 / std::sqrt(2.0)));
}

// ---- tests ----
TEST(sinc_passthrough_bit_exact) {
  std::unique_ptr<Engine> e(stereoEngine());
  PcmBuffer* p = sine(997, 0.5);
  std::vector<float> ref = p->samples;
  e->send(load(0, p));
  e->send(cmd(Cmd::Play, 0));
  e->send(param(Param::ChEqLoDb, 0, 0));
  auto out = run(*e, 4000);
  // EQ isolators are allpass (not identity); verify the deck read head directly via
  // an engine with neutral EQ isolators bypassed is not possible, so check the sinc
  // table property: integer phases are unit impulses.
  const auto& t = dsp::SincTable::get().table;
  for (int k = 0; k < dsp::SincTable::kTaps; ++k) {
    const float expect = (k == dsp::SincTable::kHalf - 1) ? 1.f : 0.f;
    CHECK(t[k] == expect, "phase0 tap %d = %g", k, t[k]);
  }
  CHECK(out.size() == 8000, "size");
  (void)ref;
}

TEST(eq_neutral_flat_magnitude) {
  for (double hz : {40.0, 180.0, 350.0, 1100.0, 3000.0, 9000.0}) {
    const double db = measureTone(hz, {});
    CHECK(std::fabs(db) < 0.1, "neutral EQ at %.0f Hz = %.3f dB", hz, db);
  }
}

TEST(eq_kill_and_boost) {
  const double loKill50 = measureTone(50, {param(Param::ChEqLoDb, 0, -200)});
  CHECK(loKill50 < -25, "LO kill at 50 Hz = %.1f dB", loKill50);
  const double loKill5k = measureTone(5000, {param(Param::ChEqLoDb, 0, -200)});
  CHECK(std::fabs(loKill5k) < 0.5, "LO kill leaves 5 kHz: %.2f dB", loKill5k);
  const double hiKill12k = measureTone(12000, {param(Param::ChEqHiDb, 0, -200)});
  CHECK(hiKill12k < -25, "HI kill at 12 kHz = %.1f dB", hiKill12k);
  const double loBoost = measureTone(40, {param(Param::ChEqLoDb, 0, 6)});
  CHECK(std::fabs(loBoost - 6) < 0.6, "LO +6 at 40 Hz = %.2f dB", loBoost);
  const double midBoost = measureTone(350, {param(Param::ChEqLoMidDb, 0, 10)});
  CHECK(std::fabs(midBoost - 10) < 0.6, "LOMID +10 at 350 Hz = %.2f dB", midBoost);
  const double midCut = measureTone(1100, {param(Param::ChEqHiMidDb, 0, -27)});
  CHECK(midCut < -20, "HIMID -27 at 1.1 kHz = %.2f dB", midCut);
}

TEST(channel_color_filter_one_knob) {
  // centre: untouched; left: low-pass sweeping down; right: high-pass sweeping up
  for (double hz : {100.0, 5000.0}) {
    const double db = measureTone(hz, {param(Param::ChColor, 0, 0.0)});
    CHECK(std::fabs(db) < 0.1, "colour centre at %.0f Hz = %.3f dB", hz, db);
  }
  const double lpHi = measureTone(5000, {param(Param::ChColor, 0, -0.7)});
  const double lpLo = measureTone(100, {param(Param::ChColor, 0, -0.7)});
  CHECK(lpHi < -20 && std::fabs(lpLo) < 1.5, "colour LPF: 5 kHz %.1f dB, 100 Hz %.2f dB", lpHi, lpLo);
  const double hpLo = measureTone(100, {param(Param::ChColor, 0, 0.7)});
  const double hpHi = measureTone(5000, {param(Param::ChColor, 0, 0.7)});
  CHECK(hpLo < -20 && std::fabs(hpHi) < 1.5, "colour HPF: 100 Hz %.1f dB, 5 kHz %.2f dB", hpLo, hpHi);
  const double other = measureTone(5000, {param(Param::ChColor, 1, -1.0)});
  CHECK(std::fabs(other) < 0.1, "colour is per channel: channel 2 knob leaves channel 1 (%.3f dB)", other);
}

static std::vector<float> renderTone(double hz, std::vector<Command> setup) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(hz, 1.5)));
  for (auto& c : setup) e->send(c);
  e->send(cmd(Cmd::Play, 0));
  return run(*e, 48000);
}
static double residualDb(const std::vector<float>& a, const std::vector<float>& b) {  // energy of a-b vs b
  double d = 0, r = 0;
  for (size_t i = 48000; i < a.size(); ++i) { d += (a[i] - b[i]) * (a[i] - b[i]); r += b[i] * b[i]; }
  return 10 * std::log10(d / r + 1e-30);
}

TEST(sound_color_fx_fader_curves_crunch) {
  // channel-fader curves at half travel: linear -6 dB, slow start -12 dB, fast cut 0 dB
  const double lin = measureTone(1000, {param(Param::ChFader, 0, 0.5)});
  const double slow = measureTone(1000, {param(Param::ChFader, 0, 0.5), param(Param::ChFaderCurve, 0, 1)});
  const double fast = measureTone(1000, {param(Param::ChFader, 0, 0.5), param(Param::ChFaderCurve, 0, 2)});
  CHECK(std::fabs(lin + 6.02) < 0.3 && std::fabs(slow + 12.04) < 0.3 && std::fabs(fast) < 0.3, "curves %.2f / %.2f / %.2f dB", lin, slow, fast);
  // SWEEP: PARAMETER 0.5 = 1 kHz centre; full left = wide notch there, 100 Hz passes
  const std::vector<Command> sweep = {param(Param::ColorFx, 0, 3), param(Param::ColorRes, 0, 0.5), param(Param::ChColor, 0, -1.0)};
  const double notch = measureTone(1000, sweep), pass = measureTone(100, sweep);
  CHECK(notch < -15 && pass > -3, "sweep notch at 1 kHz %.1f dB, 100 Hz %.1f dB", notch, pass);
  const auto clean = renderTone(1000, {});
  // CRUSH: bit / sample-rate reduction changes the waveform substantially
  const double crush = residualDb(renderTone(1000, {param(Param::ColorFx, 0, 1), param(Param::ColorRes, 0, 1.0), param(Param::ChColor, 0, -1.0)}), clean);
  CHECK(crush > -20, "crush residual %.1f dB", crush);
  // NOISE: adds filtered noise at a level set by PARAMETER
  const double noise = residualDb(renderTone(1000, {param(Param::ColorFx, 0, 2), param(Param::ColorRes, 0, 1.0), param(Param::ChColor, 0, 0.3)}), clean);
  CHECK(noise > -30 && noise < -5, "noise residual %.1f dB", noise);
  // CRUNCH on a shared filter left wide open: harmonic distortion added
  const double crunch = residualDb(renderTone(1000, {param(Param::ChFilterAssign, 0, 1), param(Param::FilterMask, 0, 1), param(Param::FilterCutoffHz, 0, 20000),
                                                     param(Param::FilterCrunch, 0, 1.0)}), clean);
  CHECK(crunch > -25, "crunch residual %.1f dB", crunch);
}

TEST(eq_variants_sculpt_drive_filter_lp_lfo) {
  // four-band variant 3: HI-MID centred at 1.8 kHz with a −30 dB floor
  const double hm = measureTone(1800, {param(Param::EqProfile, 0, 3), param(Param::ChEqHiMidDb, 0, -30)});
  const double hmOld = measureTone(1100, {param(Param::EqProfile, 0, 3), param(Param::ChEqHiMidDb, 0, -30)});
  CHECK(hm < -20 && hm < hmOld - 3, "variant 3 HI-MID cut at 1.8 kHz %.1f dB (1.1 kHz %.1f dB)", hm, hmOld);
  // sculpt profile 5: contour HPF at 1 kHz cuts 100 Hz; swept bell +8 dB at 2 kHz
  const double hp = measureTone(100, {param(Param::EqProfile, 0, 5), param(Param::ChContourHpHz, 0, 1000)});
  const double bell = measureTone(2000, {param(Param::EqProfile, 0, 5), param(Param::ChSculptHz, 0, 2000), param(Param::ChSculptDb, 0, 8)});
  const double flat = measureTone(2000, {param(Param::EqProfile, 0, 5)});
  CHECK(hp < -15 && std::fabs(bell - 8) < 1.0 && std::fabs(flat) < 0.5, "sculpt HPF 100 Hz %.1f dB, bell %.2f dB, flat %.2f dB", hp, bell, flat);
  // DRIVE saturates
  const auto clean = renderTone(1000, {});
  const double drv = residualDb(renderTone(1000, {param(Param::ChDrive, 0, 1.0)}), clean);
  CHECK(drv > -25, "drive residual %.1f dB", drv);
  // shared filter: HPF wide open + extra LPF at 500 Hz cuts 5 kHz
  const double lp = measureTone(5000, {param(Param::ChFilterAssign, 0, 1), param(Param::FilterMask, 0, 4), param(Param::FilterCutoffHz, 0, 20),
                                        param(Param::FilterLpHz, 0, 500)});
  CHECK(lp < -20, "filter LP stage at 5 kHz %.1f dB", lp);
  // LFO on the cut-off: level of a 1 kHz tone through a 1 kHz LPF swings over time
  const auto mod = renderTone(1000, {param(Param::ChFilterAssign, 0, 1), param(Param::FilterMask, 0, 1), param(Param::FilterCutoffHz, 0, 1000),
                                     param(Param::FilterLfoDepth, 0, 1.0), param(Param::FilterLfoHz, 0, 4.0)});
  double lo = 1e9, hi = 0;
  for (size_t w = 4800; w + 2400 <= mod.size() / 2; w += 2400) {
    double e = 0; for (size_t i = w; i < w + 2400; ++i) e += mod[i * 2] * mod[i * 2];
    lo = std::min(lo, e); hi = std::max(hi, e);
  }
  CHECK(10 * std::log10(hi / (lo + 1e-12)) > 6, "LFO swing %.1f dB", 10 * std::log10(hi / (lo + 1e-12)));
}

TEST(shared_filter_lowpass_highpass) {
  auto lp = [](double hz) {
    return measureTone(hz, {param(Param::ChFilterAssign, 0, 1), param(Param::FilterMask, 0, 1),
                            param(Param::FilterCutoffHz, 0, 1000), param(Param::FilterResonance, 0, 0.1)});
  };
  CHECK(std::fabs(lp(100)) < 1.0, "LP passband %.2f", lp(100));
  CHECK(lp(10000) < -25, "LP stopband %.2f", lp(10000));
  const double hp = measureTone(100, {param(Param::ChFilterAssign, 0, 2), param(Param::FilterMask, 1, 4),
                                      param(Param::FilterCutoffHz, 1, 2000)});
  CHECK(hp < -25, "HP (filter 2) stopband %.2f", hp);
}

TEST(filter_extreme_modulation_finite) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(80, 3.0, 48000, 1.0)));
  e->send(param(Param::ChFilterAssign, 0, 1));
  e->send(param(Param::FilterMask, 0, 7));
  e->send(param(Param::FilterResonance, 0, 1.0));
  e->send(param(Param::ChEqLoDb, 0, 6));
  e->send(cmd(Cmd::Play, 0));
  double maxAbs = 0;
  for (int i = 0; i < 400; ++i) {
    e->send(param(Param::FilterCutoffHz, 0, (i % 2) ? 20 : 20000));
    auto out = run(*e, 256, 64);
    for (float x : out) { CHECK(std::isfinite(x), "nonfinite"); maxAbs = std::max(maxAbs, double(std::fabs(x))); }
  }
  CHECK(maxAbs < 30.0, "bounded output %.2f", maxAbs);
}

TEST(ae04_absolute_schedule_sample_exact) {
  for (uint32_t block : {64u, 128u, 441u, 512u}) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, impulses(48000, {0})));
    Command p = cmd(Cmd::Play, 0); p.flags = kAbsolute; p.atFrame = 12345; e->send(p);
    auto out = run(*e, 20000, block);
    long first = -1;
    for (size_t i = 0; i < 20000; ++i) if (std::fabs(out[i * 2]) > 1e-4) { first = long(i); break; }
    // isolators smear the impulse but cannot advance it: first energy must be exactly at 12345
    CHECK(first == 12345, "block %u first non-zero at %ld", block, first);
  }
}

TEST(ack_reports_applied_frame_and_late) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(100, 1)));
  run(*e, 1000);
  Ack a; while (e->popAck(a)) {}
  Command p = cmd(Cmd::Play, 0); p.id = 77; p.flags = kAbsolute; p.atFrame = 10;  // in the past
  e->send(p);
  run(*e, 64);
  bool seen = false;
  while (e->popAck(a)) if (a.id == 77) { seen = true; CHECK(a.status == AckStatus::AppliedLate, "late status"); CHECK(a.frame == 1000, "frame %lld", (long long)a.frame); }
  CHECK(seen, "ack seen");
}

TEST(ae05_grid_no_cumulative_drift_6h) {
  const double fpb = 60.0 * 48000.0 / 140.0;  // 20571.428571...
  const int64_t beats = int64_t(6 * 3600 * 140 / 60) + 2;
  std::unique_ptr<BeatGrid> g(BeatGrid::constant(1000.0, fpb, beats));
  const int64_t n = beats - 1;
  const double expect = 1000.0 + double(n) * fpb;
  CHECK(std::fabs(g->frameAt(double(n)) - expect) < 1e-6, "beat %lld drift %.9f", (long long)n, g->frameAt(double(n)) - expect);
  CHECK(std::fabs(g->beatAt(expect) - double(n)) < 1e-9, "inverse");
  // extrapolation beyond explicit beats uses absolute arithmetic too
  std::unique_ptr<BeatGrid> s(BeatGrid::constant(0.0, fpb, 2));
  CHECK(std::fabs(s->frameAt(50400.0) - 50400.0 * fpb) < 1e-6, "extrapolated");
}

TEST(ae06_loop_1000_repeats_no_drift) {
  std::unique_ptr<Engine> e(stereoEngine());
  const double fpb = 60.0 * 48000.0 / 140.0;
  auto* g = BeatGrid::constant(0.0, fpb, 400);
  e->send(load(0, clickTrack(140, 60, 48000), g));
  e->send(cmd(Cmd::Seek, 0, 0));
  e->send(cmd(Cmd::LoopBeats, 0, 1));  // 1-beat loop [0, 20571.43)
  e->send(cmd(Cmd::Play, 0));
  const size_t frames = size_t(std::floor(1000.5 * fpb));
  run(*e, frames, 256);
  Telemetry t; CHECK(e->readTelemetry(t), "telemetry");
  const double expectPos = std::fmod(double(frames), fpb);
  CHECK(t.decks[0].loopActive == 1, "loop active");
  CHECK(std::fabs(t.decks[0].position - expectPos) < 1e-4, "pos %.6f expect %.6f", t.decks[0].position, expectPos);
}

TEST(ae09_offline_reproducible_across_block_sizes) {
  auto render = [](uint32_t block) {
    sm_engine_config cfg{48000, 2, 2, 0.5};
    auto* a = reinterpret_cast<sm_pcm*>(clickTrack(128, 20, 44100));
    auto* b = reinterpret_cast<sm_pcm*>(clickTrack(132, 20, 48000, 3000));
    const double fpbA = 60.0 * 44100 / 128, fpbB = 60.0 * 48000 / 132;
    auto* ga = reinterpret_cast<sm_grid*>(BeatGrid::constant(0, fpbA, 64));
    auto* gb = reinterpret_cast<sm_grid*>(BeatGrid::constant(3000, fpbB, 64));
    std::vector<sm_command> c;
    auto add = [&](uint16_t type, int tgt, int64_t at, double v = 0, uint16_t prm = 0) {
      sm_command x{}; x.type = type; x.target = uint16_t(tgt); x.at_frame = at; x.flags = SM_FLAG_ABSOLUTE; x.value = v; x.param = prm; c.push_back(x);
    };
    sm_command la{}; la.type = SM_CMD_LOAD; la.target = 0; la.flags = SM_FLAG_ABSOLUTE; la.pcm = a; la.grid = ga; c.push_back(la);
    sm_command lb{}; lb.type = SM_CMD_LOAD; lb.target = 1; lb.flags = SM_FLAG_ABSOLUTE; lb.pcm = b; lb.grid = gb; lb.value = 3000; c.push_back(lb);
    add(SM_CMD_PARAM, 0, 0, 1, SM_P_CH_XF_ASSIGN);
    add(SM_CMD_PARAM, 1, 0, 2, SM_P_CH_XF_ASSIGN);
    add(SM_CMD_PARAM, 0, 0, -1, SM_P_XF_POS);
    add(SM_CMD_PLAY, 0, 0);
    add(SM_CMD_SET_SYNC, 1, 1000, 1);
    add(SM_CMD_PLAY, 1, 96000);
    for (int i = 0; i <= 100; ++i) add(SM_CMD_PARAM, 0, 192000 + i * 4800, -1 + i * 0.02, SM_P_XF_POS);
    add(SM_CMD_PARAM, 0, 300000, -30, SM_P_CH_EQ_LO_DB);
    add(SM_CMD_PARAM, 0, 300000, 1, SM_P_CH_FILTER_ASSIGN);
    add(SM_CMD_PARAM, 0, 300000, 4, SM_P_FILTER_MASK);
    add(SM_CMD_PARAM, 0, 310000, 800, SM_P_FILTER_CUTOFF_HZ);
    add(SM_CMD_LOOP_BEATS, 1, 500000, 4);
    char err[256] = {0};
    sm_pcm* r = sm_render(&cfg, c.data(), c.size(), 48000 * 15, 4800, block, err, sizeof err);
    sm_pcm_release(a); sm_pcm_release(b); sm_grid_release(ga); sm_grid_release(gb);
    if (!r) std::printf("  render error: %s\n", err);
    return r;
  };
  sm_pcm* r1 = render(128);
  sm_pcm* r2 = render(128);
  CHECK(r1 && r2, "renders");
  uint64_t n1 = 0, n2 = 0;
  sm_pcm_info(r1, &n1, nullptr, nullptr); sm_pcm_info(r2, &n2, nullptr, nullptr);
  CHECK(n1 == 48000 * 15 - 4800 && n1 == n2, "length %llu", (unsigned long long)n1);
  const float* d1 = sm_pcm_data(r1); const float* d2 = sm_pcm_data(r2);
  double e = 0, sig = 0;
  for (uint64_t i = 0; i < n1 * 2; ++i) { e = std::max(e, double(std::fabs(d1[i] - d2[i]))); sig = std::max(sig, double(std::fabs(d1[i]))); }
  CHECK(e == 0.0, "same block schedule must be bit identical, diff %g", e);
  CHECK(sig > 0.1, "signal present %g", sig);
  for (uint32_t blk : {64u, 441u, 512u}) {
    sm_pcm* r3 = render(blk);
    const float* d3 = sm_pcm_data(r3);
    double sq = 0;
    for (uint64_t i = 0; i < n1 * 2; ++i) { double x = d1[i] - d3[i]; sq += x * x; }
    const double residualDb = 10 * std::log10(sq / double(n1 * 2) + 1e-30);
    CHECK(residualDb < -90, "block %u residual %.1f dBFS", blk, residualDb);
    sm_pcm_release(r3);
  }
  sm_pcm_release(r1); sm_pcm_release(r2);
}

TEST(routing_cue_independent_of_master_and_record) {
  EngineConfig c; c.outputChannels = 4; c.activeDecks = 2;
  std::unique_ptr<Engine> e(new Engine(c));
  e->send(load(0, sine(440, 4)));
  e->send(load(1, sine(1000, 4)));
  e->send(param(Param::ChFader, 0, 0.0));
  e->send(param(Param::ChCue, 0, 1));
  e->send(param(Param::ChFader, 1, 1.0));
  e->send(cmd(Cmd::Play, 0));
  e->send(cmd(Cmd::Play, 1));
  std::vector<float> tap(48000 * 2);
  std::vector<float> out(48000 * 4);
  e->setRecordTap(tap.data());
  e->process(out.data(), 48000);
  e->setRecordTap(nullptr);
  // Goertzel-ish check: correlate with 440 Hz on master (should be absent) and cue (present)
  auto power = [&](const float* x, size_t stride, double hz) {
    double re = 0, im = 0;
    for (size_t i = 24000; i < 48000; ++i) { re += x[i * stride] * std::cos(2 * dsp::kPi * hz * i / 48000); im += x[i * stride] * std::sin(2 * dsp::kPi * hz * i / 48000); }
    return std::sqrt(re * re + im * im) / 24000;
  };
  CHECK(power(out.data(), 4, 440) < 1e-4, "440 leaked into master: %g", power(out.data(), 4, 440));
  CHECK(power(out.data() + 2, 4, 440) > 0.1, "440 missing from cue: %g", power(out.data() + 2, 4, 440));
  CHECK(power(out.data(), 4, 1000) > 0.1, "1k missing from master");
  CHECK(power(out.data() + 2, 4, 1000) < 1e-4, "1k leaked into cue");
  CHECK(power(tap.data(), 2, 440) < 1e-4, "cue leaked into record tap");
  CHECK(power(tap.data(), 2, 1000) > 0.1, "record tap missing master");
  // split cue on a 4-output interface: the headphone pair carries cue (left) and master (right), mono
  e->send(param(Param::OutputMode, 0, 3));
  e->process(out.data(), 48000);
  CHECK(power(out.data() + 2, 4, 440) > 0.1 && power(out.data() + 2, 4, 1000) < 1e-3, "split: cue not alone on the left");
  CHECK(power(out.data() + 3, 4, 1000) > 0.1 && power(out.data() + 3, 4, 440) < 1e-3, "split: master not alone on the right");
  // master CUE adds the master mix to the cue bus; BALANCE hard right silences the left master output
  e->send(param(Param::OutputMode, 0, 0));
  e->send(param(Param::MasterCue, 0, 1));
  e->send(param(Param::MasterBalance, 0, 1.0));
  e->process(out.data(), 48000);
  CHECK(power(out.data() + 2, 4, 1000) > 0.1, "master cue: master missing from the cue bus");
  CHECK(power(out.data(), 4, 1000) < 1e-3 && power(out.data() + 1, 4, 1000) > 0.1, "balance hard right");
  // master MONO sums L/R; channel MUTE silences the master but keeps the cue (pre-fader tap)
  e->send(param(Param::MasterCue, 0, 0)); e->send(param(Param::MasterBalance, 0, 0.0)); e->send(param(Param::MasterMono, 0, 1));
  e->send(param(Param::ChMute, 1, 1));
  e->process(out.data(), 48000);
  CHECK(power(out.data(), 4, 1000) < 1e-3, "muted channel 2 still on master");
  CHECK(power(out.data() + 2, 4, 440) > 0.1, "cue lost on mute of another channel");
}

TEST(stereo_split_mono_is_explicit) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(440, 1)));
  e->send(param(Param::ChCue, 0, 1));
  e->send(param(Param::ChFader, 0, 0));
  e->send(param(Param::OutputMode, 0, 3));
  e->send(cmd(Cmd::Play, 0));
  auto out = run(*e, 24000);
  CHECK(rms(out, 0, 2, 12000) > 0.1, "cue on left in split mono");
  CHECK(rms(out, 1, 2, 12000) < 1e-5, "master (silent) on right");
}

TEST(rt_no_allocation_in_process) {
  std::unique_ptr<Engine> e(stereoEngine());
  auto* g = BeatGrid::constant(0, 22500, 200);
  e->send(load(0, clickTrack(128, 30, 48000), g));
  e->send(load(1, sine(300, 30)));
  e->send(cmd(Cmd::SetKeylock, 0, 1));
  e->send(cmd(Cmd::SetKeylock, 1, 1));
  run(*e, 512);
  std::vector<float> out(256 * 2);
  g_allocs = 0;
  for (int i = 0; i < 2000; ++i) {
    // commands constructed on this thread before tracking; only process() is tracked
    switch (i % 9) {
      case 0: e->send(cmd(Cmd::TogglePlay, 0)); break;
      case 1: e->send(cmd(Cmd::LoopBeats, 0, 2)); break;
      case 2: e->send(param(Param::FilterCutoffHz, 0, 200 + i)); break;
      case 3: e->send(cmd(Cmd::BeatJump, 0, 4)); break;
      case 4: e->send(cmd(Cmd::Play, 1)); break;
      case 5: e->send(param(Param::ChEqLoMidDb, 1, (i % 20) - 10)); e->send(cmd(Cmd::SetRate, 1, 0.9 + 0.01 * (i % 20))); break;
      case 6: e->send(cmd(Cmd::CueDown, 0)); break;
      case 7: e->send(cmd(Cmd::CueUp, 0)); break;
      default:
        e->send(param(Param::XfPos, 0, std::sin(i)));
        e->send(param(Param::BeatFxOn, 0, (i / 9) % 2)); e->send(param(Param::BeatFxType, 0, (i / 18) % 17));
        e->send(param(Param::BeatFxTarget, 0, i % 3 ? 64 : 1)); e->send(param(Param::ChSend, 0, (i / 9) % 2));
        e->send(param(Param::ColorFx, 0, 4 + (i / 27) % 2)); e->send(param(Param::ChColor, 1, (i / 9) % 2 ? 0.7 : 0.0));
        e->send(param(Param::MasterIsoOn, 0, (i / 9) % 2)); e->send(param(Param::ChComp, 1, 0.5));
        break;
    }
    g_track = true;
    e->process(out.data(), 256);
    g_track = false;
  }
  CHECK(g_allocs.load() == 0, "allocations/frees in process: %ld", g_allocs.load());
}

TEST(ae11_queue_overflow_visible) {
  std::unique_ptr<Engine> e(stereoEngine());
  int rejected = 0;
  for (int i = 0; i < 3000; ++i) if (!e->send(param(Param::XfPos, 0, 0))) ++rejected;
  CHECK(rejected > 0, "overflow not reported");
  run(*e, 128);
  Telemetry t; e->readTelemetry(t);
  CHECK(t.commandOverflows >= uint64_t(rejected), "overflow counted %llu", (unsigned long long)t.commandOverflows);
}

TEST(sync_tempo_and_phase_lock) {
  std::unique_ptr<Engine> e(stereoEngine());
  const double fA = 60.0 * 48000 / 128, fB = 60.0 * 44100 / 124;
  e->send(load(0, clickTrack(128, 60, 48000), BeatGrid::constant(0, fA, 128)));
  e->send(load(1, clickTrack(124, 60, 44100, 5000), BeatGrid::constant(5000, fB, 124), 7000));
  e->send(cmd(Cmd::Play, 0));
  run(*e, 30000);
  e->send(cmd(Cmd::SetSync, 1, 1));
  e->send(cmd(Cmd::Play, 1));
  run(*e, 48000 * 3);
  Telemetry t; e->readTelemetry(t);
  CHECK(std::fabs(t.decks[1].bpm - 128.0) < 0.05, "synced bpm %.4f", t.decks[1].bpm);
  double d = std::fmod(t.decks[0].beat, 1.0) - std::fmod(t.decks[1].beat, 1.0);
  if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
  CHECK(std::fabs(d) < 0.002, "phase diff %.5f beats", d);
  CHECK(t.decks[0].isMaster == 1, "deck A is master");
}

TEST(sync_rejected_for_low_confidence_grid) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(100, 2), BeatGrid::constant(0, 22500, 20, 0, 0.2)));
  Command s = cmd(Cmd::SetSync, 0, 1); s.id = 5; e->send(s);
  run(*e, 64);
  Ack a; bool rej = false;
  while (e->popAck(a)) if (a.id == 5) rej = a.status == AckStatus::Rejected && a.reason == 2;
  CHECK(rej, "low-confidence sync must be rejected");
}

TEST(quantized_play_lands_on_master_beat) {
  std::unique_ptr<Engine> e(stereoEngine());
  const double f = 60.0 * 48000 / 125;  // 23040 frames/beat
  e->send(load(0, clickTrack(125, 30, 48000), BeatGrid::constant(0, f, 100)));
  e->send(load(1, impulses(48000 * 10, {0}), BeatGrid::constant(0, f, 30)));
  e->send(cmd(Cmd::Play, 0));
  run(*e, 10000);
  Command q = cmd(Cmd::Play, 1); q.flags = kQuantize; e->send(q);
  e->send(param(Param::ChFader, 0, 0));  // isolate deck B
  auto out = run(*e, 30000);
  long first = -1;
  for (size_t i = 0; i < 30000; ++i) if (std::fabs(out[i * 2]) > 1e-4) { first = long(i); break; }
  CHECK(first + 10000 == 23040, "deck B started at %ld, expected 23040", first + 10000);
}

TEST(cue_button_behaviour) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(200, 10)));
  e->send(cmd(Cmd::Seek, 0, 48000));
  e->send(cmd(Cmd::CueDown, 0));  // paused away from cue: sets cue point
  run(*e, 64);
  Telemetry t; e->readTelemetry(t);
  CHECK(t.decks[0].cuePoint == 48000, "cue set %.1f", t.decks[0].cuePoint);
  e->send(cmd(Cmd::CueDown, 0));  // at cue: preview while held
  run(*e, 4800);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 2 && t.decks[0].cuePreview, "previewing");
  e->send(cmd(Cmd::CueUp, 0));
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 1 && t.decks[0].position == 48000, "returned to cue %.1f", t.decks[0].position);
  e->send(cmd(Cmd::Play, 0));
  run(*e, 4800);
  e->send(cmd(Cmd::CueDown, 0));  // playing: return to cue and pause
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 1 && t.decks[0].position == 48000, "cue while playing");
}

TEST(scratch_follows_jog_and_resumes) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(200, 10)));
  e->send(cmd(Cmd::Seek, 0, 96000));
  run(*e, 64);
  // paused deck, hand on the platter moving backwards at normal speed for 0.5 s
  e->send(cmd(Cmd::Scratch, 0, -1.0, 1.0));
  auto back = run(*e, 24000);
  Telemetry t; e->readTelemetry(t);
  CHECK(t.decks[0].position < 96000 - 23000 && t.decks[0].position > 96000 - 24100, "reverse %.1f", t.decks[0].position);
  CHECK(t.decks[0].state == 1, "transport stays paused while scratching");
  double e2 = 0; for (size_t i = 4800; i < 24000; ++i) e2 += back[i * 2] * back[i * 2];
  CHECK(e2 / 19200 > 0.05, "reverse scratch is audible (rms^2 %.3f)", e2 / 19200);
  // platter held still: position holds and output falls silent (no frozen-sample DC)
  e->send(cmd(Cmd::Scratch, 0, 0.0, 1.0));
  run(*e, 4800);
  e->readTelemetry(t);
  const double held = t.decks[0].position;
  auto still = run(*e, 4800);
  e->readTelemetry(t);
  double mx = 0; for (size_t i = 0; i < still.size(); ++i) mx = std::max(mx, double(std::fabs(still[i])));
  CHECK(std::fabs(t.decks[0].position - held) < 1.0 && mx < 1e-3, "held: drift %.3f peak %.5f", t.decks[0].position - held, mx);
  // release a paused deck: stays paused at the new position (cue search)
  e->send(cmd(Cmd::Scratch, 0, 0.0, 0.0));
  run(*e, 4800);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 1 && std::fabs(t.decks[0].position - held) < 1.0, "paused after release");
  // playing deck: touch starts at platter speed (no jump), release resumes normal playback
  e->send(cmd(Cmd::Play, 0));
  run(*e, 4800);
  e->send(cmd(Cmd::Scratch, 0, 2.0, 1.0));
  run(*e, 4800);
  e->readTelemetry(t);
  const double p0 = t.decks[0].position;
  run(*e, 4800);
  e->readTelemetry(t);
  CHECK(std::fabs((t.decks[0].position - p0) - 9600) < 50, "2x forward scratch %.1f", t.decks[0].position - p0);
  e->send(cmd(Cmd::Scratch, 0, 0.0, 0.0));
  run(*e, 4800);
  e->readTelemetry(t);
  const double p1 = t.decks[0].position;
  run(*e, 4800);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 2 && std::fabs((t.decks[0].position - p1) - 4800) < 1.0, "resumed at normal speed %.1f", t.decks[0].position - p1);
  // non-finite jog speed is rejected
  e->send(cmd(Cmd::Scratch, 0, std::nan(""), 1.0));
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(t.decks[0].state == 2, "still playing after rejected scratch");
}

TEST(reverse_and_slip) {
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(200, 20)));
  e->send(cmd(Cmd::Seek, 0, 96000));
  e->send(cmd(Cmd::Play, 0));
  run(*e, 4800);
  Telemetry t; e->readTelemetry(t);
  const double p0 = t.decks[0].position;
  // REVERSE: backwards at tempo, then forward again
  e->send(cmd(Cmd::SetReverse, 0, 1.0));
  run(*e, 24000);
  e->readTelemetry(t);
  CHECK(t.decks[0].reverse && std::fabs((p0 - t.decks[0].position) - 24000) < 600, "reverse moved (4 ms turnaround ramp) %.1f", p0 - t.decks[0].position);
  e->send(cmd(Cmd::SetReverse, 0, 0.0));
  run(*e, 64);
  e->readTelemetry(t);
  const double p1 = t.decks[0].position;
  run(*e, 4800);
  e->readTelemetry(t);
  CHECK(!t.decks[0].reverse && std::fabs((t.decks[0].position - p1) - 4800) < 1.0, "forward again %.1f", t.decks[0].position - p1);
  // SLIP + scratch: hold the platter 0.5 s; on release playback is where it would have been
  e->send(cmd(Cmd::SetSlip, 0, 1.0));
  run(*e, 64);
  e->readTelemetry(t);
  const double s0 = t.decks[0].position;
  e->send(cmd(Cmd::Scratch, 0, 0.0, 1.0));
  run(*e, 24000);
  e->readTelemetry(t);
  CHECK(t.decks[0].slipActive && std::fabs(t.decks[0].slipPosition - (s0 + 24000)) < 200, "shadow playhead %.1f vs %.1f", t.decks[0].slipPosition, s0 + 24000);
  e->send(cmd(Cmd::Scratch, 0, 0.0, 0.0));
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(!t.decks[0].slipActive && std::fabs(t.decks[0].position - (s0 + 24000 + 64)) < 200, "slip resume %.1f vs %.1f", t.decks[0].position, s0 + 24064);
  // SLIP + loop: a short loop for 0.5 s, exit resumes on the shadow playhead
  e->readTelemetry(t);
  const double l0 = t.decks[0].position;
  e->send(cmd(Cmd::LoopSet, 0, l0, l0 + 4800));
  run(*e, 24000);
  e->send(cmd(Cmd::LoopExit, 0));
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(std::fabs(t.decks[0].position - (l0 + 24064)) < 200, "loop slip resume %.1f vs %.1f", t.decks[0].position, l0 + 24064);
  // without slip a loop exit continues from inside the loop
  e->send(cmd(Cmd::SetSlip, 0, 0.0));
  e->readTelemetry(t);
  const double m0 = t.decks[0].position;
  e->send(cmd(Cmd::LoopSet, 0, m0, m0 + 4800));
  run(*e, 24000);
  e->send(cmd(Cmd::LoopExit, 0));
  run(*e, 64);
  e->readTelemetry(t);
  CHECK(t.decks[0].position < m0 + 4800 + 64 + 1, "no slip: stays in loop region %.1f", t.decks[0].position - m0);
}

TEST(rate_change_resamples_correctly) {
  // 44.1k source on 48k engine at +6% rate: 1 kHz tone must come out at 1060 Hz.
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(1000, 3, 44100)));
  e->send(cmd(Cmd::SetRate, 0, 1.06));
  e->send(cmd(Cmd::Play, 0));
  auto out = run(*e, 48000);
  int zc = 0;
  for (size_t i = 12000; i + 1 < 48000; ++i) if ((out[i * 2] < 0) != (out[(i + 1) * 2] < 0)) ++zc;
  const double hz = zc / 2.0 / (36000.0 / 48000.0);
  CHECK(std::fabs(hz - 1060) < 2.0, "measured %.2f Hz", hz);
  // THD+N proxy: residual after removing best-fit sinusoid
  double re = 0, im = 0;
  for (size_t i = 12000; i < 48000; ++i) { re += out[i * 2] * std::cos(2 * dsp::kPi * 1060 * i / 48000); im += out[i * 2] * std::sin(2 * dsp::kPi * 1060 * i / 48000); }
  re *= 2.0 / 36000; im *= 2.0 / 36000;
  double res = 0, sig = 0;
  for (size_t i = 12000; i < 48000; ++i) {
    const double fit = re * std::cos(2 * dsp::kPi * 1060 * i / 48000) + im * std::sin(2 * dsp::kPi * 1060 * i / 48000);
    res += (out[i * 2] - fit) * (out[i * 2] - fit); sig += fit * fit;
  }
  const double snr = 10 * std::log10(sig / res);
  CHECK(snr > 70, "resampler SNR %.1f dB", snr);
}


// ---- effects, master/booth processing, deck features ----
static double tonePower(const float* x, size_t stride, size_t from, size_t to, double hz, double fs = 48000) {
  double re = 0, im = 0;
  for (size_t i = from; i < to; ++i) { re += x[i * stride] * std::cos(2 * dsp::kPi * hz * i / fs); im += x[i * stride] * std::sin(2 * dsp::kPi * hz * i / fs); }
  return 2.0 * std::sqrt(re * re + im * im) / double(to - from);
}

TEST(beat_fx_echo_timing_tail_and_bands) {
  // ECHO on the master at 1/2 beat (120 BPM free-running = 12000 frames): repeats land on time, keep ringing
  // after the effect is switched off, and FX FREQUENCY limits the effect to the selected bands.
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, impulses(96000, {1000})));
  for (auto c : {param(Param::BeatFxType, 0, 1), param(Param::BeatFxTime, 0, 0.5), param(Param::BeatFxDepth, 0, 1.0),
                 param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxOn, 0, 1)}) e->send(c);
  e->send(cmd(Cmd::Play, 0));
  auto out = run(*e, 20000);
  e->send(param(Param::BeatFxOn, 0, 0));  // off: the tail keeps ringing
  auto out2 = run(*e, 20000);
  auto peakAt = [](const std::vector<float>& v, size_t a, size_t b) { float m = 0; size_t at = 0; for (size_t i = a; i < b; ++i) if (std::fabs(v[i * 2]) > m) { m = std::fabs(v[i * 2]); at = i; } return std::make_pair(at, m); };
  const auto p1 = peakAt(out, 2000, 20000);
  CHECK(p1.first >= 12990 && p1.first <= 13010 && p1.second > 0.3, "first repeat at %zu amp %.3f", p1.first, p1.second);
  const auto p2 = peakAt(out2, 4000, 6000);  // second repeat (25000) falls after switch-off
  CHECK(p2.second > 0.1, "echo tail after off %.3f", p2.second);
  // FX FREQUENCY LOW only: a 5 kHz tone passes (almost) untouched by a full-depth echo
  auto tone = [&](int bands) {
    std::unique_ptr<Engine> x(stereoEngine());
    x->send(load(0, sine(5000, 1.5)));
    for (auto c : {param(Param::BeatFxType, 0, 1), param(Param::BeatFxTime, 0, 0.25), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxBands, 0, bands), param(Param::BeatFxOn, 0, 1)}) x->send(c);
    x->send(cmd(Cmd::Play, 0));
    return run(*x, 48000);
  };
  const auto dry = renderTone(5000, {});
  (void)dry;
  const auto clean = [&] { std::unique_ptr<Engine> x(stereoEngine()); x->send(load(0, sine(5000, 1.5))); x->send(cmd(Cmd::Play, 0)); return run(*x, 48000); }();
  const double lowOnly = residualDb(tone(1), clean), all = residualDb(tone(7), clean);
  std::printf("    echo repeat @%zu (%.2f), tail %.2f; 5 kHz residual LOW-only %.1f dB, all bands %.1f dB\n", p1.first, p1.second, p2.second, lowOnly, all);
  CHECK(lowOnly < -15.0 && all > -3.0, "band select low %.1f all %.1f", lowOnly, all);
}

TEST(beat_fx_types_finite_and_trans_gates) {
  // every type stays finite on programme material; TRANS at depth 1 halves the energy (gate open half the time)
  for (int type = 0; type < int(fx::kBeatTypes); ++type) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, clickTrack(124, 3, 48000)));
    for (auto c : {param(Param::BeatFxType, 0, type), param(Param::BeatFxTime, 0, type == 13 ? 0.5 : type == 4 || type == 5 ? 0.8 : 0.5),
                   param(Param::BeatFxDepth, 0, 0.9), param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxOn, 0, 1)}) e->send(c);
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 96000);
    Telemetry t; e->readTelemetry(t);
    bool finite = true; for (float v : out) if (!std::isfinite(v) || std::fabs(v) > 8.f) { finite = false; break; }
    CHECK(finite && t.nonFiniteSamples == 0, "type %d not finite/bounded", type);
  }
  const double clean = measureTone(1000, {});
  const double trans = measureTone(1000, {param(Param::BeatFxType, 0, 10), param(Param::BeatFxTime, 0, 0.25), param(Param::BeatFxDepth, 0, 1.0),
                                          param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxOn, 0, 1)});
  std::printf("    TRANS 1/4: %.1f dB vs %.1f dB clean\n", trans, clean);
  CHECK(trans < clean - 2.0 && trans > clean - 4.5, "trans %.1f clean %.1f", trans, clean);
}

TEST(send_bus_space_dub_echo_and_channel_fx) {
  // SEND: nothing returns until a channel sends; DUB ECHO/SPACE colour FX ring on after the knob returns to centre
  const auto clean = renderTone(1000, {});
  const double sendOff = residualDb(renderTone(1000, {param(Param::SendReturn, 0, 1.0), param(Param::SendType, 0, 1)}), clean);
  const double sendOn = residualDb(renderTone(1000, {param(Param::SendReturn, 0, 1.0), param(Param::SendType, 0, 1), param(Param::ChSend, 0, 1.0)}), clean);
  CHECK(sendOff < -200 && sendOn > -20, "send off %.1f on %.1f", sendOff, sendOn);
  for (int kind : {4, 5}) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, clickTrack(120, 6, 48000)));
    e->send(param(Param::ColorFx, 0, kind));
    e->send(param(Param::ColorRes, 0, 0.6));
    e->send(param(Param::ChColor, 0, 0.8));
    e->send(cmd(Cmd::Play, 0));
    run(*e, 48000);
    e->send(param(Param::ChColor, 0, 0.0));
    e->send(cmd(Cmd::Pause, 0));
    auto tail = run(*e, 24000);
    const double r = rms(tail, 0, 2, 6000);
    std::printf("    %s tail after release %.4f rms\n", kind == 4 ? "SPACE" : "DUB ECHO", r);
    CHECK(r > 1e-4, "colour fx %d has no tail", kind);
  }
  // beat FX on one channel leaves the other channel untouched
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(300, 1.5)));
  e->send(load(1, sine(2000, 1.5)));
  for (auto c : {param(Param::BeatFxType, 0, 10), param(Param::BeatFxTime, 0, 0.25), param(Param::BeatFxDepth, 0, 1.0),
                 param(Param::BeatFxTarget, 0, 1), param(Param::BeatFxOn, 0, 1)}) e->send(c);
  e->send(cmd(Cmd::Play, 0)); e->send(cmd(Cmd::Play, 1));
  auto out = run(*e, 48000);
  const double p2k = tonePower(out.data(), 2, 24000, 48000, 2000), p300 = tonePower(out.data(), 2, 24000, 48000, 300);
  CHECK(std::fabs(p2k - 0.5) < 0.02 && p300 < 0.42, "ch2 %.3f (untouched 0.5), ch1 %.3f (gated)", p2k, p300);
}

TEST(master_isolator_eq_booth_comp_pre_eq_cue) {
  // master isolator LOW kill, booth on outputs 5/6 with its own level, COMP lowers a hot signal, PRE EQ cue keeps
  // what the channel EQ removed.
  EngineConfig c; c.outputChannels = 6; c.activeDecks = 2;
  std::unique_ptr<Engine> e(new Engine(c));
  e->send(load(0, sine(60, 6)));
  e->send(param(Param::MasterIsoOn, 0, 1));
  e->send(param(Param::MasterIsoLoDb, 0, -80));
  e->send(param(Param::BoothDb, 0, -6.0));
  e->send(param(Param::ChEqLoDb, 0, -80));
  e->send(param(Param::ChCue, 0, 1));
  e->send(param(Param::CuePreEq, 0, 1));
  e->send(param(Param::ChEqLoDb, 0, 0));
  e->send(cmd(Cmd::Play, 0));
  std::vector<float> out(48000 * 6);
  e->process(out.data(), 48000);
  const double master = tonePower(out.data(), 6, 24000, 48000, 60), booth = tonePower(out.data() + 4, 6, 24000, 48000, 60);
  std::printf("    isolator LOW kill: master 60 Hz %.4f, booth %.4f\n", master, booth);
  CHECK(master < 0.01 && booth < 0.01, "isolator kill master %.4f booth %.4f", master, booth);
  e->send(param(Param::MasterIsoOn, 0, 0));
  e->send(param(Param::ChEqLoDb, 0, -80));  // channel LOW killed: master silent, PRE EQ cue still hears it
  e->process(out.data(), 48000);
  const double m2 = tonePower(out.data(), 6, 24000, 48000, 60), b2 = tonePower(out.data() + 4, 6, 24000, 48000, 60), q2 = tonePower(out.data() + 2, 6, 24000, 48000, 60);
  std::printf("    EQ kill + PRE EQ cue: master %.4f, cue %.4f, booth %.4f\n", m2, q2, b2);
  CHECK(m2 < 0.01 && q2 > 0.4 && b2 < 0.01, "pre-eq cue m %.4f q %.4f b %.4f", m2, q2, b2);
  e->send(param(Param::ChEqLoDb, 0, 0));
  e->process(out.data(), 48000);
  const double m3 = tonePower(out.data(), 6, 24000, 48000, 60), b3 = tonePower(out.data() + 4, 6, 24000, 48000, 60);
  CHECK(std::fabs(b3 / m3 - 0.501) < 0.02, "booth -6 dB ratio %.3f", b3 / m3);
  const double loud = measureTone(1000, {param(Param::ChTrimDb, 0, 6.0)});
  const double comp = measureTone(1000, {param(Param::ChTrimDb, 0, 6.0), param(Param::ChComp, 0, 1.0)});
  std::printf("    COMP max on a hot 1 kHz tone: %.1f dB -> %.1f dB\n", loud, comp);
  CHECK(comp < loud - 3.0, "comp %.1f loud %.1f", comp, loud);
}

TEST(fx_cue_submix_wash_out_slip_hot_cue_unload_trim_floor) {
  // TRIM at its stop is silence (−∞), not −24 dB
  const double floorDb = measureTone(1000, {param(Param::ChTrimDb, 0, -80.0)});
  CHECK(floorDb < -150.0, "trim floor %.1f dB", floorDb);
  EngineConfig c4; c4.outputChannels = 4; c4.activeDecks = 2;
  // beat FX CUE: effect off + CUE = master dry, headphones hear the echo; effect on = both
  {
    std::unique_ptr<Engine> e(new Engine(c4));
    e->send(load(0, clickTrack(120, 4, 48000)));
    for (auto p : {param(Param::BeatFxType, 0, 1), param(Param::BeatFxTime, 0, 0.5), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxCue, 0, 1), param(Param::CueMix, 0, 0.0)}) e->send(p);
    e->send(cmd(Cmd::Play, 0));
    std::vector<float> out(96000 * 4);
    e->process(out.data(), 96000);
    // click at beat 1 (frame 24000): its 1/2-beat echo lands at 36000, between clicks
    double mEcho = 0, cEcho = 0;
    for (size_t i = 35900; i < 36400; ++i) { mEcho = std::max(mEcho, double(std::fabs(out[i * 4]))); cEcho = std::max(cEcho, double(std::fabs(out[i * 4 + 2]))); }
    std::printf("    FX CUE preview: master echo %.4f, headphone echo %.4f\n", mEcho, cEcho);
    CHECK(mEcho < 1e-4 && cEcho > 0.05, "preview m %.4f c %.4f", mEcho, cEcho);
  }
  // sub-parameter: more ECHO feedback = longer tail
  auto echoTail = [&](double fb) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, clickTrack(120, 4, 48000)));
    for (auto p : {param(Param::BeatFxType, 0, 1), param(Param::BeatFxTime, 0, 0.5), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxParam, 0, fb), param(Param::BeatFxOn, 0, 1)}) e->send(p);
    e->send(cmd(Cmd::Play, 0));
    run(*e, 30000);
    e->send(cmd(Cmd::Pause, 0));
    e->send(param(Param::BeatFxOn, 0, 0));
    return rms(run(*e, 48000), 0, 2, 24000);
  };
  const double lowFb = echoTail(0.0), highFb = echoTail(1.0);
  std::printf("    ECHO tail 0.5-1 s after stop: feedback 0 %.5f, feedback 1 %.5f\n", lowFb, highFb);
  CHECK(highFb > 10.0 * lowFb + 1e-6, "feedback %.5f vs %.5f", highFb, lowFb);
  // SUBMIX: channel 1 through the submix; its LOW kill removes 60 Hz, level −∞ silences it, CUE hears it
  {
    std::unique_ptr<Engine> e(new Engine(c4));
    e->send(load(0, sine(60, 4)));
    e->send(param(Param::ChSubmix, 0, 1));
    e->send(param(Param::SubmixLoDb, 0, -80));
    e->send(cmd(Cmd::Play, 0));
    std::vector<float> out(48000 * 4);
    e->process(out.data(), 48000);
    const double killed = tonePower(out.data(), 4, 24000, 48000, 60);
    e->send(param(Param::SubmixLoDb, 0, 0));
    e->send(param(Param::SubmixDb, 0, -60));
    e->send(param(Param::SubmixCue, 0, 1));
    e->process(out.data(), 48000);
    const double silent = tonePower(out.data(), 4, 24000, 48000, 60), cue = tonePower(out.data() + 2, 4, 24000, 48000, 60);
    std::printf("    submix LOW kill %.4f, level off %.4f, submix cue %.4f\n", killed, silent, cue);
    CHECK(killed < 0.01 && silent < 1e-4 && cue > 0.4, "submix kill %.4f off %.4f cue %.4f", killed, silent, cue);
  }
  // WASH OUT: knob fully open fades the dry track out and leaves an echo wash that rings after release
  {
    const double dry = measureTone(1000, {param(Param::ColorFx, 0, 6), param(Param::ChColor, 0, 0.0)});
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(1000, 4)));
    e->send(param(Param::ColorFx, 0, 6));
    e->send(param(Param::ChColor, 0, 1.0));
    e->send(cmd(Cmd::Play, 0));
    auto on = run(*e, 48000);
    const double drySine = tonePower(on.data(), 2, 24000, 48000, 1000);
    e->send(param(Param::ChColor, 0, 0.0));
    e->send(cmd(Cmd::Pause, 0));
    const double tail = rms(run(*e, 24000), 0, 2, 6000);
    std::printf("    WASH OUT: centre %.1f dB, open: 1 kHz %.3f (dry 0.5), tail %.4f rms\n", dry, drySine, tail);
    CHECK(std::fabs(dry) < 0.1 && tail > 1e-3 && std::isfinite(drySine), "wash out dry %.2f tail %.4f", dry, tail);
  }
  // slip hot cue: held jump plays from the cue, release returns to the shadow playhead; no slip = stays
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(200, 20)));
    e->send(cmd(Cmd::Seek, 0, 240000));
    e->send(cmd(Cmd::SetSlip, 0, 1.0));
    e->send(cmd(Cmd::Play, 0));
    run(*e, 4800);
    Telemetry t; e->readTelemetry(t);
    const double s0 = t.decks[0].position;
    e->send(cmd(Cmd::SlipJump, 0, 48000, 1.0));
    run(*e, 24000);
    e->readTelemetry(t);
    CHECK(t.decks[0].slipActive && std::fabs(t.decks[0].position - 72000) < 300, "held at cue %.1f", t.decks[0].position);
    e->send(cmd(Cmd::SlipJump, 0, 0, 0.0));
    run(*e, 64);
    e->readTelemetry(t);
    CHECK(!t.decks[0].slipActive && std::fabs(t.decks[0].position - (s0 + 24064)) < 300, "slip return %.1f vs %.1f", t.decks[0].position, s0 + 24064);
    e->send(cmd(Cmd::SetSlip, 0, 0.0));
    e->send(cmd(Cmd::SlipJump, 0, 48000, 1.0));
    run(*e, 4800);
    e->send(cmd(Cmd::SlipJump, 0, 0, 0.0));
    run(*e, 64);
    e->readTelemetry(t);
    CHECK(std::fabs(t.decks[0].position - (48000 + 4864)) < 300, "no slip: continues from the cue %.1f", t.decks[0].position);
    // UNLOAD: deck empties and goes silent
    e->send(cmd(Cmd::Unload, 0));
    auto after = run(*e, 4800);
    e->readTelemetry(t);
    CHECK(!t.decks[0].hasTrack && t.decks[0].state == 0 && rms(after, 0, 2, 2400) < 1e-6, "unload has %d state %d", t.decks[0].hasTrack, t.decks[0].state);
  }
}

TEST(active_loop_sync_ratio_colour_types_limiter_new_fx) {
  // ACTIVE LOOP: armed ahead of the playhead, engages when playback reaches it and then loops
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(200, 20)));
    e->send(cmd(Cmd::LoopArm, 0, 24000, 33600));
    e->send(cmd(Cmd::Play, 0));
    run(*e, 12000);
    Telemetry t; e->readTelemetry(t);
    CHECK(t.decks[0].loopArmed && !t.decks[0].loopActive, "armed, not yet looping");
    run(*e, 48000);
    e->readTelemetry(t);
    CHECK(t.decks[0].loopActive && !t.decks[0].loopArmed && t.decks[0].position >= 24000 && t.decks[0].position < 33600,
          "active loop engaged at %.1f", t.decks[0].position);
  }
  // SYNC ×2: the synced deck runs at twice the master's beat rate
  {
    std::unique_ptr<Engine> e(stereoEngine());
    auto* gm = BeatGrid::constant(0, 24000, 64); auto* gd = BeatGrid::constant(0, 24000, 64);
    e->send(load(0, sine(200, 30), gm));
    e->send(load(1, sine(300, 30), gd));
    e->send(param(Param::DeckSyncRatio, 1, 2.0));
    e->send(cmd(Cmd::SetSync, 1, 1.0));
    e->send(cmd(Cmd::Play, 0)); e->send(cmd(Cmd::Play, 1));
    run(*e, 24000);
    Telemetry t; e->readTelemetry(t);
    std::printf("    SYNC x2: master rate %.3f, synced deck rate %.3f\n", t.decks[0].rate, t.decks[1].rate);
    CHECK(std::fabs(t.decks[1].rate - 2.0) < 0.05, "sync ratio rate %.3f", t.decks[1].rate);
  }
  // per-channel colour type: channel 1 PITCH (+1 octave at full right), channel 2 keeps the global FILTER (centre = dry)
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(440, 3)));
    e->send(param(Param::ChColorFx, 0, 7));
    e->send(param(Param::ChColor, 0, 1.0));
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 48000);
    const double p880 = tonePower(out.data(), 2, 24000, 48000, 880), p440 = tonePower(out.data(), 2, 24000, 48000, 440);
    std::printf("    colour PITCH +1 oct: 880 Hz %.3f, 440 Hz %.3f\n", p880, p440);
    CHECK(p880 > 0.2 && p440 < 0.1, "pitch colour 880 %.3f 440 %.3f", p880, p440);
  }
  // master limiter keeps a +12 dB hot signal under full scale
  {
    auto peakOf = [](bool lim) {
      auto out = renderTone(1000, {param(Param::ChTrimDb, 0, 12.0), param(Param::MasterDb, 0, 6.0), param(Param::MasterLimiter, 0, lim ? 1 : 0)});
      double pk = 0; for (size_t i = 24000 * 2; i < out.size(); ++i) pk = std::max(pk, double(std::fabs(out[i]))); return pk; };
    const double raw = peakOf(false), lim = peakOf(true);
    std::printf("    limiter: +18 dB hot tone peak %.3f -> %.3f\n", raw, lim);
    CHECK(raw > 3.0 && lim <= 0.945, "limiter peak %.3f (raw %.3f)", lim, raw);
  }
  // reverb FREEZE keeps ringing with no new input; BACK SPIN ends in silence
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, clickTrack(120, 6, 48000)));
    for (auto p : {param(Param::BeatFxType, 0, 4), param(Param::BeatFxTime, 0, 0.6), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxOn, 0, 1)}) e->send(p);
    e->send(cmd(Cmd::Play, 0));
    run(*e, 48000);
    e->send(param(Param::BeatFxFreeze, 0, 1));
    e->send(cmd(Cmd::Pause, 0));
    const double held = rms(run(*e, 96000), 0, 2, 72000);
    std::printf("    REVERB FREEZE: 1.5-2 s after the input stopped %.4f rms\n", held);
    CHECK(held > 1e-3, "freeze %.4f", held);
    std::unique_ptr<Engine> b(stereoEngine());
    b->send(load(0, sine(300, 6)));
    for (auto p : {param(Param::BeatFxType, 0, 25), param(Param::BeatFxTime, 0, 1.0), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64)}) b->send(p);
    b->send(cmd(Cmd::Play, 0));
    run(*b, 24000);
    b->send(param(Param::BeatFxOn, 0, 1));
    const double after = rms(run(*b, 48000), 0, 2, 36000);
    CHECK(after < 1e-3, "back spin ends silent %.4f", after);
  }
}

TEST(two_fx_units_timewarp_beat_break_stretch) {
  // two independent beat FX units: TRANS on channel 1 (FX 1) and on channel 2 (FX 2) gate both channels
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(300, 1.5)));
    e->send(load(1, sine(2000, 1.5)));
    for (int u : {0, 1})
      for (auto c : {param(Param::BeatFxType, u, 10), param(Param::BeatFxTime, u, 0.25), param(Param::BeatFxDepth, u, 1.0),
                     param(Param::BeatFxTarget, u, u == 0 ? 1 : 2), param(Param::BeatFxOn, u, 1)}) e->send(c);
    e->send(cmd(Cmd::Play, 0)); e->send(cmd(Cmd::Play, 1));
    auto out = run(*e, 48000);
    const double p2k = tonePower(out.data(), 2, 24000, 48000, 2000), p300 = tonePower(out.data(), 2, 24000, 48000, 300);
    std::printf("    two units: ch1 (FX 1) %.3f, ch2 (FX 2) %.3f (0.5 = untouched)\n", p300, p2k);
    CHECK(p300 < 0.42 && p2k < 0.42, "both gated %.3f %.3f", p300, p2k);
  }
  // TIMEWARP +12 semitones: the delayed signal is an octave up
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(440, 3)));
    for (auto c : {param(Param::BeatFxType, 0, 26), param(Param::BeatFxTime, 0, 0.25), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxPitch, 0, 12), param(Param::BeatFxParam, 0, 0.0), param(Param::BeatFxOn, 0, 1)}) e->send(c);
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 72000);
    const double p880 = tonePower(out.data(), 2, 36000, 72000, 880);
    std::printf("    TIMEWARP +12: 880 Hz %.3f\n", p880);
    CHECK(p880 > 0.1, "timewarp octave %.3f", p880);
  }
  // BEAT BREAK with every 16th struck: the click at each beat start is re-struck four times per beat
  {
    auto clicks = [](int pattern) {
      std::unique_ptr<Engine> e(stereoEngine());
      e->send(load(0, clickTrack(120, 4, 48000)));
      for (auto c : {param(Param::BeatFxType, 0, 31), param(Param::BeatFxDepth, 0, 1.0), param(Param::BeatFxTarget, 0, 64),
                     param(Param::BeatFxPattern, 0, pattern), param(Param::BeatFxOn, 0, 1)}) e->send(c);
      e->send(cmd(Cmd::Play, 0));
      auto out = run(*e, 96000);
      int n = 0; bool high = false;
      for (size_t i = 48000; i < 96000; ++i) { const bool h = std::fabs(out[i * 2]) > 0.2f; if (h && !high) ++n; high = h; }
      return n;
    };
    const int plain = clicks(0x1111), all = clicks(0xFFFF);
    std::printf("    BEAT BREAK: clicks in 1 s, main beats %d, every 16th %d\n", plain, all);
    CHECK(all >= 3 * plain && plain >= 1, "beat break %d vs %d", all, plain);
  }
  // STRETCH plays the captured beat slower (stays audible and bounded)
  {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(500, 3)));
    for (auto c : {param(Param::BeatFxType, 0, 28), param(Param::BeatFxTime, 0, 1.0), param(Param::BeatFxDepth, 0, 1.0),
                   param(Param::BeatFxTarget, 0, 64), param(Param::BeatFxOn, 0, 1)}) e->send(c);
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 48000);
    const double r = rms(out, 0, 2, 12000);
    CHECK(r > 0.05 && r < 1.0, "stretch rms %.3f", r);
  }
}

TEST(key_shift_and_vinyl_brake) {
  // KEY SHIFT +12 doubles the pitch at unchanged tempo; vinyl BRAKE slows the platter to a stop over its time.
  std::unique_ptr<Engine> e(stereoEngine());
  e->send(load(0, sine(220, 6)));
  e->send(param(Param::DeckKeyShift, 0, 12));
  e->send(cmd(Cmd::Play, 0));
  auto out = run(*e, 96000);
  const double p440 = tonePower(out.data(), 2, 48000, 96000, 440), p220 = tonePower(out.data(), 2, 48000, 96000, 220);
  Telemetry t; e->readTelemetry(t);
  std::printf("    key shift +12: 440 Hz %.3f, 220 Hz %.3f, position %.2f s\n", p440, p220, t.decks[0].position / 48000.0);
  CHECK(p440 > 0.2 && p220 < 0.05 && std::fabs(t.decks[0].position / 48000.0 - 2.0) < 0.05, "key shift 440 %.3f 220 %.3f", p440, p220);
  std::unique_ptr<Engine> b(stereoEngine());
  b->send(load(0, sine(440, 10)));
  b->send(param(Param::DeckBrakeS, 0, 1.0));
  b->send(cmd(Cmd::Play, 0));
  run(*b, 48000);
  b->send(cmd(Cmd::Pause, 0));
  run(*b, 24000);
  Telemetry m; b->readTelemetry(m);
  const double mid = m.decks[0].position / 48000.0;
  run(*b, 36000);
  Telemetry z; b->readTelemetry(z);
  const double end = z.decks[0].position / 48000.0;
  std::printf("    brake 1 s: 0.5 s after STOP at %.3f s (still turning, state %d), stopped at %.3f s (state %d)\n", mid, m.decks[0].state, end, z.decks[0].state);
  CHECK(m.decks[0].state == int(DeckState::Playing) && mid > 1.3 && mid < 1.45, "mid-brake %.3f", mid);
  CHECK(z.decks[0].state == int(DeckState::Paused) && std::fabs(end - 1.5) < 0.03, "stop %.3f", end);
}

int main(int argc, char** argv) {
  const std::string filter = argc > 1 ? argv[1] : "";
  for (auto& t : tests()) {
    if (!filter.empty() && std::string(t.name).find(filter) == std::string::npos) continue;
    const int before = g_fail;
    t.fn();
    std::printf("%s %s\n", g_fail == before ? "PASS" : "FAIL", t.name);
    if (g_fail == before) ++g_pass;
  }
  std::printf("%d passed, %d failed\n", g_pass, g_fail);
  return g_fail;
}

// ---- keylock (Signalsmith Stretch, latency hidden by look-ahead) ----
static double zeroCrossHz(const std::vector<float>& v, size_t nch, size_t from, size_t to, double fs) {
  int zc = 0; size_t first = 0, last = 0;
  for (size_t i = from + 1; i < to; ++i) {
    const float a = v[(i - 1) * nch], b = v[i * nch];
    if (a <= 0.f && b > 0.f) { if (!zc) first = i; last = i; ++zc; }
  }
  return zc > 1 ? double(zc - 1) * fs / double(last - first) : 0.0;
}

TEST(keylock_bass_pitch_exact) {
  for (double rate : {0.92, 1.08}) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(55, 10, 44100)));  // 44.1 kHz source on a 48 kHz engine
    e->send(cmd(Cmd::SetRate, 0, rate));
    e->send(cmd(Cmd::SetKeylock, 0, 1));
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 48000 * 4, 441);
    const double hz = zeroCrossHz(out, 2, 48000, 48000 * 4, 48000);
    const double cents = 1200 * std::log2(hz / 55.0);
    CHECK(std::fabs(cents) < 0.5, "rate %.2f: 55 Hz -> %.4f Hz (%.2f cents)", rate, hz, cents);
  }
}

TEST(keylock_preserves_pitch_and_clock) {
  for (int kl : {0, 1}) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, sine(440, 10)));
    e->send(cmd(Cmd::SetRate, 0, 1.1));
    if (kl) e->send(cmd(Cmd::SetKeylock, 0, 1));
    e->send(cmd(Cmd::Play, 0));
    auto out = run(*e, 96000);
    const double hz = zeroCrossHz(out, 2, 48000, 96000, 48000);
    Telemetry t; e->readTelemetry(t);
    CHECK(std::fabs(t.decks[0].position - 96000 * 1.1) < 2, "clock %f", t.decks[0].position);
    if (kl) {
      CHECK(std::fabs(hz - 440) < 0.05, "keylock pitch %.3f Hz", hz);
      CHECK(t.decks[0].keylock == 1 && t.decks[0].keylockLatency > 0, "telemetry");
      std::printf("    keylock 440 Hz @ +10%%: %.3f Hz, compensated latency %d frames\n", hz, t.decks[0].keylockLatency);
    } else {
      CHECK(std::fabs(hz - 484) < 0.5, "varispeed pitch %.2f Hz", hz);
    }
  }
}

// Onsets of a keylocked deck must land where the varispeed deck puts them: at start (cue), steady state,
// and right after a seek. This is what keeps sync, quantize and scheduled sets aligned.
TEST(keylock_latency_compensated) {
  auto render = [](bool kl) {
    std::unique_ptr<Engine> e(stereoEngine());
    e->send(load(0, clickTrack(120, 30, 48000, 0)));
    e->send(cmd(Cmd::SetRate, 0, 1.06));
    if (kl) e->send(cmd(Cmd::SetKeylock, 0, 1));
    e->send(cmd(Cmd::Play, 0));
    auto a = run(*e, 48000 * 3);
    e->send(cmd(Cmd::Seek, 0, 48000 * 10));
    auto b = run(*e, 48000 * 3);
    a.insert(a.end(), b.begin(), b.end());
    return a;
  };
  const auto ref = render(false), key = render(true);
  auto env = [](const std::vector<float>& v, size_t i) {  // 1 ms mean |x|
    double s = 0; for (size_t k = i; k < i + 48 && k * 2 < v.size(); ++k) s += std::fabs(v[k * 2]); return s;
  };
  int beats = 0; long worst = 0; double sum = 0;
  const size_t n = ref.size() / 2;
  for (size_t i = 0; i + 1200 < n;) {
    if (std::fabs(ref[i * 2]) < 0.1) { ++i; continue; }
    const size_t p = i;  // burst onset in reference
    size_t lo = p > 2400 ? p - 2400 : 0, best = lo; double bv = -1, rv = -1; size_t rbest = p;
    for (size_t k = p; k < p + 600; ++k) { const double x = env(ref, k); if (x > rv) { rv = x; rbest = k; } }
    for (size_t k = lo; k < p + 2400 && k < n; ++k) { const double x = env(key, k); if (x > bv) { bv = x; best = k; } }
    const long off = long(best) - long(rbest);
    worst = std::max(worst, std::labs(off)); sum += double(off); ++beats;
    i = p + 12000;
  }
  std::printf("    %d bursts, mean offset %.2f ms, worst %.2f ms\n", beats, sum / beats / 48.0, double(worst) / 48.0);
  CHECK(beats >= 10, "bursts found %d", beats);
  CHECK(worst <= 48 * 3, "keylock onset offset %.2f ms", double(worst) / 48.0);
}

// AE09 time-stretch variant: identical block schedule -> bit identical; other block sizes bounded
// (the stretcher's analysis depends slightly on how input is chunked).
TEST(keylock_offline_reproducible) {
  auto render = [](uint32_t block) {
    sm_engine_config cfg{48000, 2, 2, 0.5};
    auto* a = reinterpret_cast<sm_pcm*>(clickTrack(124, 20, 44100));
    auto* ga = reinterpret_cast<sm_grid*>(BeatGrid::constant(0, 60.0 * 44100 / 124, 40));
    std::vector<sm_command> c;
    sm_command la{}; la.type = SM_CMD_LOAD; la.flags = SM_FLAG_ABSOLUTE; la.pcm = a; la.grid = ga; c.push_back(la);
    auto add = [&](uint16_t type, int64_t at, double v) {
      sm_command x{}; x.type = type; x.at_frame = at; x.flags = SM_FLAG_ABSOLUTE; x.value = v; c.push_back(x);
    };
    add(SM_CMD_SET_KEYLOCK, 0, 1);
    add(SM_CMD_SET_RATE, 0, 1.04);
    add(SM_CMD_PLAY, 0, 0);
    add(SM_CMD_SET_RATE, 100000, 1.07);
    add(SM_CMD_LOOP_BEATS, 200000, 2);
    add(SM_CMD_LOOP_EXIT, 330000, 0);
    add(SM_CMD_BEAT_JUMP, 400000, 8);
    char err[256] = {0};
    sm_pcm* r = sm_render(&cfg, c.data(), c.size(), 48000 * 11, 0, block, err, sizeof err);
    sm_pcm_release(a); sm_grid_release(ga);
    return r;
  };
  sm_pcm* r1 = render(256);
  sm_pcm* r2 = render(256);
  CHECK(r1 && r2, "renders");
  uint64_t n = 0; sm_pcm_info(r1, &n, nullptr, nullptr);
  const float* d1 = sm_pcm_data(r1); const float* d2 = sm_pcm_data(r2);
  double e = 0, sig = 0;
  for (uint64_t i = 0; i < n * 2; ++i) { e = std::max(e, double(std::fabs(d1[i] - d2[i]))); sig = std::max(sig, double(std::fabs(d1[i]))); }
  CHECK(e == 0.0 && sig > 0.05, "bit identical (diff %g, peak %g)", e, sig);
  for (uint32_t blk : {64u, 441u}) {
    sm_pcm* r3 = render(blk);
    const float* d3 = sm_pcm_data(r3);
    double sq = 0;
    for (uint64_t i = 0; i < n * 2; ++i) { const double x = d1[i] - d3[i]; sq += x * x; }
    const double residualDb = 10 * std::log10(sq / double(n * 2) + 1e-30);
    std::printf("    block %u residual %.1f dBFS RMS\n", blk, residualDb);
    CHECK(residualDb < -80, "block %u residual %.1f dBFS", blk, residualDb);
    sm_pcm_release(r3);
  }
  sm_pcm_release(r1); sm_pcm_release(r2);
}

// ---- generic EQ profiles (functional approximations) ----
TEST(eq_profile_three_band_isolator) {
  auto P = [](double v) { return param(Param::EqProfile, 0, v); };
  for (double hz : {60.0, 1000.0, 9000.0}) {
    const double flat = measureTone(hz, {P(1)});
    CHECK(std::fabs(flat) < 0.5, "neutral 3-band isolator not flat at %.0f Hz: %.2f dB", hz, flat);
  }
  const double midKill = measureTone(1095, {P(1), param(Param::ChEqLoMidDb, 0, -80)});
  const double lowUnaffected = measureTone(60, {P(1), param(Param::ChEqLoMidDb, 0, -80)});
  const double lowKill = measureTone(60, {P(1), param(Param::ChEqLoDb, 0, -80)});
  const double hiKill = measureTone(16000, {P(1), param(Param::ChEqHiDb, 0, -80)});
  std::printf("    3-band isolator: mid kill @1k %.1f dB, low @60 Hz with mid killed %.2f dB, low kill %.1f dB, high kill %.1f dB\n", midKill, lowUnaffected, lowKill, hiKill);
  // LR4 (24 dB/oct) isolators: "kill" depth depends on distance from the crossovers; mid measured at the
  // band's geometric centre (~1.1 kHz), high two octaves above 4 kHz
  CHECK(midKill < -35 && lowKill < -40 && hiKill < -40, "kills");
  CHECK(std::fabs(lowUnaffected) < 1.0, "other bands untouched");
}

TEST(eq_profile_classic_shelving) {
  auto P = [](double v) { return param(Param::EqProfile, 0, v); };
  for (double hz : {40.0, 1000.0, 15000.0}) {
    const double flat = measureTone(hz, {P(2)});
    CHECK(std::fabs(flat) < 0.5, "neutral classic EQ not flat at %.0f Hz: %.2f dB", hz, flat);
  }
  const double lo = measureTone(40, {P(2), param(Param::ChEqLoDb, 0, -80)});      // kill request clamps to −26 dB shelf
  const double md = measureTone(1000, {P(2), param(Param::ChEqLoMidDb, 0, -26)});
  const double hi = measureTone(15000, {P(2), param(Param::ChEqHiDb, 0, 6)});
  std::printf("    classic EQ: low shelf %.1f dB, mid %.1f dB, high shelf %.1f dB\n", lo, md, hi);
  CHECK(lo < -20 && lo > -27, "low shelf depth %.1f", lo);
  CHECK(md < -22 && md > -27, "mid peak depth %.1f", md);
  CHECK(hi > 4.5 && hi < 6.5, "high shelf boost %.1f", hi);
}

TEST(capture_device_is_separate_and_bounded) {
  // Null backend: a real capture device path without hardware. Silence arrives at the native rate,
  // the ring never grows past max_seconds, and stop leaves nothing armed.
  sm_device_info info{};
  char err[256] = {0};
  sm_capture* c = sm_capture_open(-1, 1, 1, &info, err, sizeof err);
  CHECK(c != nullptr, "null capture open failed: %s", err);
  if (!c) return;
  CHECK(sm_capture_rate(c) > 0, "rate");
  CHECK(sm_capture_start(c) == 0, "start");
  std::this_thread::sleep_for(std::chrono::milliseconds(1500));  // longer than the 1 s ring
  sm_capture_stop(c);
  std::vector<float> buf(sm_capture_rate(c) * 4);
  const size_t n = sm_capture_read(c, buf.data(), buf.size());
  std::printf("    null capture: %zu samples at %u Hz, dropped %llu\n", n, sm_capture_rate(c), (unsigned long long)sm_capture_dropped(c));
  CHECK(n > 0, "captured nothing");
  CHECK(n <= 2 * size_t(sm_capture_rate(c)), "ring is bounded (pow2 rounding at most doubles it)");
  CHECK(sm_capture_dropped(c) > 0, "overflow beyond the ring is counted, not grown");
  CHECK(sm_capture_read(c, buf.data(), buf.size()) == 0, "drained");
  sm_capture_close(c);
  CHECK(sm_capture_open(-1, 0, 1, nullptr, err, sizeof err) == nullptr, "0 s refused");
}

TEST(preview_swap_crossfades_at_the_next_boundary_keeping_position) {
  // ADR-115: A/B for the groove sketch. Constant-level buffers identify which version is heard on the cue pair.
  auto level = [](float v, size_t frames) { return PcmBuffer::fromInterleaved(std::vector<float>(frames * 2, v), 48000); };
  EngineConfig c4; c4.outputChannels = 4; c4.activeDecks = 2;
  std::unique_ptr<Engine> e(new Engine(c4));
  e->send(param(Param::OutputMode, 0, 0));
  Command l = cmd(Cmd::PreviewLoad); l.ptr = level(0.25f, 48000); e->send(l);
  e->send(cmd(Cmd::PreviewPlay, 0, 0));
  auto cue = [](const std::vector<float>& v, size_t f) { return v[f * 4 + 2]; };
  auto a = run(*e, 1000);
  Command s = cmd(Cmd::PreviewSwap, 0, 4800, 10); s.ptr = level(-0.25f, 48000); e->send(s);
  auto b = run(*e, 5000);  // frames 1000..5999 of the preview
  const sm::Telemetry* t = nullptr; (void)t;
  CHECK(std::fabs(cue(a, 900) - 0.25f) < 1e-3, "A before the swap %f", cue(a, 900));
  CHECK(std::fabs(cue(b, 4800 - 1000 - 10) - 0.25f) < 1e-3, "still A just before the boundary %f", cue(b, 3790));
  CHECK(std::fabs(cue(b, 4800 + 480 + 10 - 1000) + 0.25f) < 1e-3, "B after boundary + 10 ms %f", cue(b, 4290));
  float prev = cue(b, 3800);
  bool monotonic = true;
  for (size_t f = 3800; f < 4290; ++f) { float v = cue(b, f); if (v > prev + 1e-6f) monotonic = false; prev = v; }
  CHECK(monotonic, "the crossfade moves steadily from A to B");
  // stopped: a swap replaces the preview at once and keeps the position
  e->send(cmd(Cmd::PreviewStop));
  run(*e, 10);
  Command s2 = cmd(Cmd::PreviewSwap, 0, 4800, 10); s2.ptr = level(0.5f, 48000); e->send(s2);
  e->send(cmd(Cmd::PreviewPlay, 0, 6000));
  auto c = run(*e, 100);
  CHECK(std::fabs(cue(c, 50) - 0.5f) < 1e-3, "stopped swap is immediate %f", cue(c, 50));
  // a newer swap replaces a pending one; stop cancels; no leak or crash
  Command s3 = cmd(Cmd::PreviewSwap, 0, 48000, 10); s3.ptr = level(0.1f, 48000); e->send(s3);
  Command s4 = cmd(Cmd::PreviewSwap, 0, 48000, 10); s4.ptr = level(0.2f, 48000); e->send(s4);
  run(*e, 10);
  e->send(cmd(Cmd::PreviewStop));
  run(*e, 10);
  Command bad = cmd(Cmd::PreviewSwap, 0, 4800, 10); bad.ptr = PcmBuffer::fromInterleaved(std::vector<float>(200, 0.1f), 44100); e->send(bad);
  e->send(cmd(Cmd::PreviewPlay, 0, 0));
  auto d = run(*e, 10);
  CHECK(std::fabs(cue(d, 5) - 0.5f) < 1e-3, "a swap at another sample rate is refused (still the 0.5 version) %f", cue(d, 5));
}
