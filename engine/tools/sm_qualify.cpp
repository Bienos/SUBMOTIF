// Phase 00 qualification harness: device enumeration, callback run (real or null
// backend), engine CPU per block, and Signalsmith Stretch synthetic checks (AE07 subset).
// Prints a plain-text report; numbers are measurements of THIS machine only.
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

#include "engine.h"
#include "signalsmith-stretch.h"
#include "submotif_engine.h"

using namespace sm;

static double toneFreq(const std::vector<float>& x, double fs, size_t from, size_t to) {
  // zero-crossing with linear interpolation
  double firstT = -1, lastT = -1;
  int crossings = 0;
  for (size_t i = from; i + 1 < to; ++i) {
    if (x[i] <= 0 && x[i + 1] > 0) {
      const double t = double(i) + x[i] / (x[i] - x[i + 1]);
      if (firstT < 0) firstT = t; else ++crossings;
      lastT = t;
    }
  }
  return crossings > 0 ? fs * crossings / (lastT - firstT) : 0.0;
}

static void qualifyStretch() {
  std::printf("\n[stretch] Signalsmith Stretch 1.4.0 (signalsmith-linear 0.6.4), presetDefault, stereo 48 kHz\n");
  const double fs = 48000;
  const size_t inLen = size_t(fs * 8);
  std::vector<float> l(inLen), r(inLen);
  for (size_t i = 0; i < inLen; ++i) l[i] = r[i] = float(0.5 * std::sin(2 * dsp::kPi * 440.0 * i / fs));
  for (double ratio : {0.84, 0.94, 0.97, 1.0, 1.03, 1.06, 1.16}) {
    signalsmith::stretch::SignalsmithStretch<float> st;
    st.presetDefault(2, float(fs));
    const size_t outLen = size_t(double(inLen) / ratio);
    std::vector<float> ol(outLen), orr(outLen);
    float* ins[2] = {l.data(), r.data()};
    float* outs[2] = {ol.data(), orr.data()};
    const auto t0 = std::chrono::steady_clock::now();
    st.process(ins, int(inLen), outs, int(outLen));
    const double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    const double f = toneFreq(ol, fs, outLen / 4, outLen * 3 / 4);
    const double cents = 1200 * std::log2(f / 440.0);
    bool finite = true;
    for (float x : ol) if (!std::isfinite(x)) { finite = false; break; }
    std::printf("  ratio %.2f: out %zu frames, tone %.3f Hz (%+.2f cents), finite=%s, cpu %.1fx realtime, latency in/out %d/%d\n",
                ratio, outLen, f, cents, finite ? "yes" : "NO", (double(outLen) / fs) / sec, st.inputLatency(), st.outputLatency());
  }
}

static void benchEngine() {
  std::printf("\n[engine] CPU per 128-frame block, 2 decks playing 44.1k->48k with EQ+filter (headless)\n");
  EngineConfig c; c.sampleRate = 48000; c.outputChannels = 4; c.activeDecks = 2;
  Engine e(c);
  for (int d = 0; d < 2; ++d) {
    std::vector<float> v(44100 * 60 * 2);
    for (size_t i = 0; i < v.size() / 2; ++i) v[i * 2] = v[i * 2 + 1] = float(0.3 * std::sin(i * 0.05 * (d + 1)));
    Command ld; ld.type = Cmd::Load; ld.target = uint16_t(d); ld.ptr = PcmBuffer::fromInterleaved(std::move(v), 44100);
    ld.ptr2 = BeatGrid::constant(0, 44100 * 60.0 / 128, 200);
    e.send(ld);
    Command p; p.type = Cmd::Param; p.target = uint16_t(d); p.param = uint16_t(Param::ChFilterAssign); p.value = d + 1; e.send(p);
    Command m; m.type = Cmd::Param; m.target = uint16_t(d); m.param = uint16_t(Param::FilterMask); m.value = 1; e.send(m);
    Command pl; pl.type = Cmd::Play; pl.target = uint16_t(d); pl.value = 0; e.send(pl);
    Command r; r.type = Cmd::SetRate; r.target = uint16_t(d); r.value = 1.0 + 0.03 * d; e.send(r);
  }
  std::vector<float> out(128 * 4);
  std::vector<double> ns;
  ns.reserve(20000);
  for (int i = 0; i < 20000; ++i) {
    const auto t0 = std::chrono::steady_clock::now();
    e.process(out.data(), 128);
    ns.push_back(std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t0).count());
  }
  std::sort(ns.begin(), ns.end());
  std::printf("  blocks=%zu median %.1f us, p99 %.1f us, p99.9 %.1f us, max %.1f us (deadline 2666.7 us)\n", ns.size(),
              ns[ns.size() / 2], ns[size_t(ns.size() * 0.99)], ns[size_t(ns.size() * 0.999)], ns.back());
}

static void qualifyDevices(bool useNull, double seconds) {
  sm_device_info infos[32];
  const int n = sm_device_list(infos, 32, useNull ? 1 : 0);
  std::printf("\n[devices] backend=%s enumerated=%d\n", useNull ? "null (forced)" : "default", n);
  for (int i = 0; i < n; ++i)
    std::printf("  #%d %s%s backend=%s max_channels=%d native_rate=%u\n", infos[i].index, infos[i].name,
                infos[i].is_default ? " (default)" : "", infos[i].backend, infos[i].max_channels, infos[i].native_rate);
  if (n <= 0) { std::printf("  BLOCKED: no playback device\n"); return; }
  sm_device_info opened{};
  char err[256] = {0};
  for (uint32_t ch : {4u, 2u}) {
    sm_device* dev = sm_device_open(-1, 0, ch, 128, useNull ? 1 : 0, &opened, err, sizeof err);
    if (!dev) { std::printf("  open %u ch failed: %s\n", ch, err); continue; }
    sm_engine_config cfg{opened.native_rate, uint32_t(opened.max_channels), 2, 0.5};
    sm_engine* eng = sm_engine_create(&cfg);
    std::vector<float> v(size_t(opened.native_rate) * 4 * 2);
    for (size_t i = 0; i < v.size() / 2; ++i) v[i * 2] = v[i * 2 + 1] = float(0.1 * std::sin(i * 0.03));
    sm_pcm* p = sm_pcm_from_interleaved(v.data(), v.size() / 2, opened.native_rate);
    sm_command ld{}; ld.type = SM_CMD_LOAD; ld.pcm = p; sm_engine_send(eng, &ld);
    sm_command pl{}; pl.type = SM_CMD_PLAY; sm_engine_send(eng, &pl);
    const int rc = sm_device_start(dev, eng);
    std::printf("  opened '%s' %u ch @ %u Hz backend=%s start=%d\n", opened.name, cfg.output_channels, cfg.sample_rate, opened.backend, rc);
    std::this_thread::sleep_for(std::chrono::milliseconds(int(seconds * 1000)));
    sm_device_stats st{};
    sm_device_stats_get(dev, &st);
    sm_telemetry t{};
    sm_engine_telemetry(eng, &t);
    sm_device_stop(dev);
    std::printf("  callbacks=%llu period=%u frames deadline=%.3f ms max=%.3f ms p99=%.3f ms p99.9=%.3f ms over_deadline=%llu engine_frame=%llu\n",
                (unsigned long long)st.callbacks, st.buffer_frames, st.deadline_ms, st.max_ms, st.p99_ms, st.p999_ms,
                (unsigned long long)st.over_deadline, (unsigned long long)t.engine_frame);
    sm_device_close(dev);
    sm_engine_destroy(eng);
    break;
  }
}

int main(int argc, char** argv) {
  bool forceNull = false;
  double seconds = 2.0;
  for (int i = 1; i < argc; ++i) {
    if (!std::strcmp(argv[i], "--null")) forceNull = true;
    if (!std::strcmp(argv[i], "--seconds") && i + 1 < argc) seconds = std::atof(argv[++i]);
  }
  std::printf("SUBMOTIF phase 00 qualification\n%s, ABI %u\n", sm_engine_version(), sm_abi_version());
  qualifyDevices(false, seconds);
  if (forceNull) qualifyDevices(true, seconds);
  benchEngine();
  qualifyStretch();
  return 0;
}
