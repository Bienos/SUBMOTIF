// Microphone capture for Talk (ADR-098). A separate miniaudio *capture* device: it never touches the
// playback engine, master or cue. The callback only copies mono float samples into a preallocated
// lock-free ring (no allocation, locks, I/O or logging); the host drains the ring on its own thread.
#include <miniaudio.h>

#include <atomic>
#include <cstdio>
#include <cstring>

#include "spsc.h"
#include "submotif_engine.h"

struct sm_capture {
  ma_context ctx;
  ma_device dev;
  bool ctxOk = false, devOk = false;
  sm::SpscRing<float>* ring = nullptr;
  std::atomic<bool> armed{false};
  std::atomic<uint64_t> dropped{0}, captured{0};
  uint32_t rate = 0;
};

namespace {

void captureCallback(ma_device* dev, void*, const void* in, ma_uint32 frames) {
  auto* c = static_cast<sm_capture*>(dev->pUserData);
  if (!in || !c->armed.load(std::memory_order_acquire)) return;
  const float* x = static_cast<const float*>(in);
  uint64_t lost = 0;
  for (ma_uint32 i = 0; i < frames; ++i)
    if (!c->ring->push(x[i])) ++lost;
  c->captured.fetch_add(frames - lost, std::memory_order_relaxed);
  if (lost) c->dropped.fetch_add(lost, std::memory_order_relaxed);
}

bool initCtx(ma_context* ctx, int useNull) {
  if (useNull) {
    ma_backend b[] = {ma_backend_null};
    return ma_context_init(b, 1, nullptr, ctx) == MA_SUCCESS;
  }
  return ma_context_init(nullptr, 0, nullptr, ctx) == MA_SUCCESS;
}

void setErr(char* err, size_t len, const char* m) {
  if (err && len) { std::strncpy(err, m, len - 1); err[len - 1] = 0; }
}

}  // namespace

extern "C" {

int sm_capture_list(sm_device_info* out, int max, int useNull) {
  ma_context ctx;
  if (!initCtx(&ctx, useNull)) return -1;
  ma_device_info* infos = nullptr;
  ma_uint32 count = 0;
  if (ma_context_get_devices(&ctx, nullptr, nullptr, &infos, &count) != MA_SUCCESS) {
    ma_context_uninit(&ctx);
    return -1;
  }
  int n = 0;
  for (ma_uint32 i = 0; i < count && n < max; ++i) {
    ma_device_info full = infos[i];
    ma_context_get_device_info(&ctx, ma_device_type_capture, &infos[i].id, &full);
    sm_device_info* o = &out[n++];
    std::memset(o, 0, sizeof(*o));
    std::snprintf(o->name, sizeof(o->name), "%s", full.name);
    o->index = int32_t(i);
    o->is_default = full.isDefault ? 1 : 0;
    uint32_t maxCh = 0, rate = 0;
    for (ma_uint32 k = 0; k < full.nativeDataFormatCount; ++k) {
      if (full.nativeDataFormats[k].channels > maxCh) maxCh = full.nativeDataFormats[k].channels;
      if (!rate) rate = full.nativeDataFormats[k].sampleRate;
    }
    o->max_channels = int32_t(maxCh);
    o->native_rate = rate;
    std::strncpy(o->backend, ma_get_backend_name(ctx.backend), sizeof(o->backend) - 1);
  }
  ma_context_uninit(&ctx);
  return n;
}

sm_capture* sm_capture_open(int index, uint32_t maxSeconds, int useNull, sm_device_info* opened, char* err, size_t errLen) {
  if (maxSeconds == 0 || maxSeconds > 60) { setErr(err, errLen, "capture length must be 1-60 s"); return nullptr; }
  auto* c = new sm_capture();
  auto fail = [&](const char* m) -> sm_capture* {
    setErr(err, errLen, m);
    if (c->devOk) ma_device_uninit(&c->dev);
    if (c->ctxOk) ma_context_uninit(&c->ctx);
    delete c->ring;
    delete c;
    return nullptr;
  };
  if (!initCtx(&c->ctx, useNull)) return fail("audio context init failed");
  c->ctxOk = true;
  ma_device_info* infos = nullptr;
  ma_uint32 count = 0;
  ma_context_get_devices(&c->ctx, nullptr, nullptr, &infos, &count);
  ma_device_config cfg = ma_device_config_init(ma_device_type_capture);
  if (index >= 0) {
    if (ma_uint32(index) >= count) return fail("input device index out of range");
    cfg.capture.pDeviceID = &infos[index].id;
  }
  cfg.capture.format = ma_format_f32;
  cfg.capture.channels = 1;  // miniaudio downmixes; speech needs one channel
  cfg.sampleRate = 0;        // device native; the host resamples off the audio thread
  cfg.dataCallback = captureCallback;
  cfg.pUserData = c;
  if (ma_device_init(&c->ctx, &cfg, &c->dev) != MA_SUCCESS) return fail("input device open failed (no microphone, or permission denied)");
  c->devOk = true;
  c->rate = c->dev.sampleRate;
  c->ring = new sm::SpscRing<float>(size_t(c->rate) * maxSeconds);  // allocated here, never in the callback
  if (opened) {
    std::memset(opened, 0, sizeof(*opened));
    std::snprintf(opened->name, sizeof(opened->name), "%s", c->dev.capture.name);
    opened->index = index;
    opened->max_channels = 1;
    opened->native_rate = c->rate;
    std::strncpy(opened->backend, ma_get_backend_name(c->ctx.backend), sizeof(opened->backend) - 1);
  }
  return c;
}

int sm_capture_start(sm_capture* c) {
  if (!c || !c->devOk) return -1;
  float drop;
  while (c->ring->pop(drop)) {}
  c->dropped.store(0);
  c->captured.store(0);
  c->armed.store(true, std::memory_order_release);
  return ma_device_start(&c->dev) == MA_SUCCESS ? 0 : -1;
}

void sm_capture_stop(sm_capture* c) {
  if (!c || !c->devOk) return;
  c->armed.store(false, std::memory_order_release);
  ma_device_stop(&c->dev);
}

size_t sm_capture_read(sm_capture* c, float* out, size_t max) {
  if (!c || !c->ring) return 0;
  size_t n = 0;
  while (n < max && c->ring->pop(out[n])) ++n;
  return n;
}

uint32_t sm_capture_rate(sm_capture* c) { return c ? c->rate : 0; }
uint64_t sm_capture_dropped(sm_capture* c) { return c ? c->dropped.load() : 0; }
uint64_t sm_capture_captured(sm_capture* c) { return c ? c->captured.load() : 0; }

void sm_capture_close(sm_capture* c) {
  if (!c) return;
  if (c->devOk) { c->armed.store(false); ma_device_uninit(&c->dev); }
  if (c->ctxOk) ma_context_uninit(&c->ctx);
  delete c->ring;
  delete c;
}

}  // extern "C"
