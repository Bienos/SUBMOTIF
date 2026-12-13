// miniaudio device driver for the live engine. The callback only calls
// Engine::process and records timing into preallocated lock-free counters.
#include <miniaudio.h>

#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <string>

#include "engine.h"
#include "submotif_engine.h"

struct sm_device {
  ma_context ctx;
  ma_device dev;
  bool ctxOk = false, devOk = false;
  std::atomic<sm::Engine*> engine{nullptr};
  static constexpr int kBins = 4000;  // 5 us bins up to 20 ms
  std::atomic<uint32_t> hist[kBins];
  std::atomic<uint64_t> callbacks{0}, over{0};
  std::atomic<uint64_t> maxNs{0};
  double deadlineNs = 0;
  uint32_t rate = 0, channels = 0, bufferFrames = 0;
};

namespace {

void dataCallback(ma_device* dev, void* out, const void*, ma_uint32 frames) {
  auto* d = static_cast<sm_device*>(dev->pUserData);
  auto* eng = d->engine.load(std::memory_order_acquire);
  float* o = static_cast<float*>(out);
  if (!eng) {
    std::memset(o, 0, sizeof(float) * frames * d->channels);
    return;
  }
  const auto t0 = std::chrono::steady_clock::now();
  eng->process(o, frames);
  const auto ns = uint64_t(std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now() - t0).count());
  d->callbacks.fetch_add(1, std::memory_order_relaxed);
  int bin = int(ns / 5000);
  if (bin >= sm_device::kBins) bin = sm_device::kBins - 1;
  d->hist[bin].fetch_add(1, std::memory_order_relaxed);
  if (ns > d->maxNs.load(std::memory_order_relaxed)) d->maxNs.store(ns, std::memory_order_relaxed);
  const double deadline = 1e9 * double(frames) / double(d->rate);
  if (double(ns) > deadline) d->over.fetch_add(1, std::memory_order_relaxed);
}

bool initContext(ma_context* ctx, int useNull) {
  if (useNull) {
    ma_backend b[] = {ma_backend_null};
    return ma_context_init(b, 1, nullptr, ctx) == MA_SUCCESS;
  }
  return ma_context_init(nullptr, 0, nullptr, ctx) == MA_SUCCESS;
}

void fillInfo(ma_context* ctx, const ma_device_info& di, int index, sm_device_info* out) {
  std::memset(out, 0, sizeof(*out));
  std::snprintf(out->name, sizeof(out->name), "%s", di.name);
  out->index = index;
  out->is_default = di.isDefault ? 1 : 0;
  uint32_t maxCh = 0, rate = 0;
  for (ma_uint32 k = 0; k < di.nativeDataFormatCount; ++k) {
    if (di.nativeDataFormats[k].channels > maxCh) maxCh = di.nativeDataFormats[k].channels;
    if (!rate) rate = di.nativeDataFormats[k].sampleRate;
  }
  out->max_channels = int32_t(maxCh);
  out->native_rate = rate;
  std::strncpy(out->backend, ma_get_backend_name(ctx->backend), sizeof(out->backend) - 1);
}

}  // namespace

extern "C" {

int sm_device_list(sm_device_info* out, int max, int useNull) {
  ma_context ctx;
  if (!initContext(&ctx, useNull)) return -1;
  ma_device_info* infos = nullptr;
  ma_uint32 count = 0;
  if (ma_context_get_devices(&ctx, &infos, &count, nullptr, nullptr) != MA_SUCCESS) {
    ma_context_uninit(&ctx);
    return -1;
  }
  int n = 0;
  for (ma_uint32 i = 0; i < count && n < max; ++i) {
    ma_device_info full = infos[i];
    ma_context_get_device_info(&ctx, ma_device_type_playback, &infos[i].id, &full);
    fillInfo(&ctx, full, int(i), &out[n++]);
  }
  ma_context_uninit(&ctx);
  return n;
}

sm_device* sm_device_open(int index, uint32_t rate, uint32_t channels, uint32_t bufferFrames, int useNull,
                          sm_device_info* opened, char* err, size_t errLen) {
  auto fail = [&](const char* m, sm_device* d) -> sm_device* {
    if (err && errLen) { std::strncpy(err, m, errLen - 1); err[errLen - 1] = 0; }
    if (d) { if (d->ctxOk) ma_context_uninit(&d->ctx); delete d; }
    return nullptr;
  };
  auto* d = new sm_device();
  for (auto& h : d->hist) h.store(0);
  if (!initContext(&d->ctx, useNull)) return fail("audio context init failed", d);
  d->ctxOk = true;
  ma_device_info* infos = nullptr;
  ma_uint32 count = 0;
  ma_context_get_devices(&d->ctx, &infos, &count, nullptr, nullptr);
  ma_device_config cfg = ma_device_config_init(ma_device_type_playback);
  if (index >= 0) {
    if (ma_uint32(index) >= count) return fail("device index out of range", d);
    cfg.playback.pDeviceID = &infos[index].id;
  }
  cfg.playback.format = ma_format_f32;
  cfg.playback.channels = channels ? channels : 2;
  cfg.sampleRate = rate;  // 0 = device native (avoids miniaudio SRC)
  cfg.periodSizeInFrames = bufferFrames;
  cfg.performanceProfile = ma_performance_profile_low_latency;
  cfg.noPreSilencedOutputBuffer = MA_TRUE;  // engine writes every sample
  cfg.noClip = MA_TRUE;                     // overload is metered, never silently hidden
  cfg.dataCallback = dataCallback;
  cfg.pUserData = d;
  if (ma_device_init(&d->ctx, &cfg, &d->dev) != MA_SUCCESS) return fail("device open failed", d);
  d->devOk = true;
  d->rate = d->dev.sampleRate;
  d->channels = d->dev.playback.channels;
  d->bufferFrames = d->dev.playback.internalPeriodSizeInFrames;
  if (opened) {
    std::memset(opened, 0, sizeof(*opened));
    std::snprintf(opened->name, sizeof(opened->name), "%s", d->dev.playback.name);
    opened->index = index;
    opened->max_channels = int32_t(d->channels);
    opened->native_rate = d->rate;
    std::strncpy(opened->backend, ma_get_backend_name(d->ctx.backend), sizeof(opened->backend) - 1);
  }
  return d;
}

int sm_device_start(sm_device* d, sm_engine* e) {
  if (!d || !d->devOk) return -1;
  auto* eng = reinterpret_cast<sm::Engine*>(e);
  if (eng && (eng->config().sampleRate != d->rate || eng->config().outputChannels != d->channels)) return -2;
  d->engine.store(eng, std::memory_order_release);
  return ma_device_start(&d->dev) == MA_SUCCESS ? 0 : -1;
}

void sm_device_stop(sm_device* d) {
  if (!d || !d->devOk) return;
  ma_device_stop(&d->dev);
  d->engine.store(nullptr, std::memory_order_release);
}

void sm_device_close(sm_device* d) {
  if (!d) return;
  if (d->devOk) ma_device_uninit(&d->dev);
  if (d->ctxOk) ma_context_uninit(&d->ctx);
  delete d;
}

void sm_device_stats_get(sm_device* d, sm_device_stats* out) {
  std::memset(out, 0, sizeof(*out));
  if (!d) return;
  out->callbacks = d->callbacks.load();
  out->over_deadline = d->over.load();
  out->max_ms = double(d->maxNs.load()) / 1e6;
  out->sample_rate = d->rate;
  out->channels = d->channels;
  out->buffer_frames = d->bufferFrames;
  out->deadline_ms = d->rate ? 1000.0 * d->bufferFrames / d->rate : 0;
  uint64_t total = 0;
  for (auto& h : d->hist) total += h.load(std::memory_order_relaxed);
  auto pct = [&](double q) {
    const uint64_t target = uint64_t(q * double(total));
    uint64_t acc = 0;
    for (int i = 0; i < sm_device::kBins; ++i) {
      acc += d->hist[i].load(std::memory_order_relaxed);
      if (acc > target) return (i + 1) * 0.005;
    }
    return sm_device::kBins * 0.005;
  };
  if (total) { out->p99_ms = pct(0.99); out->p999_ms = pct(0.999); }
}

}  // extern "C"
