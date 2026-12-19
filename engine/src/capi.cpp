// C ABI adapter. No exceptions cross this boundary.
#include "fsutil.h"  // first: NOMINMAX before any <windows.h>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <memory>
#include <random>
#include <vector>

#include "engine.h"
#include "submotif_engine.h"

using namespace sm;

static_assert(sizeof(sm_telemetry) == sizeof(Telemetry), "telemetry layout mismatch");
static_assert(sizeof(sm_deck_telemetry) == sizeof(DeckTelemetry), "deck telemetry layout mismatch");
static_assert(int(SM_P_COUNT) == int(Param::Count), "param enum mismatch");
static_assert(int(SM_CMD_PANIC) == int(Cmd::Panic), "command enum mismatch");
static_assert(int(SM_CMD_SET_KEYLOCK) == int(Cmd::SetKeylock), "command enum mismatch");
static_assert(int(SM_CMD_SCRATCH) == int(Cmd::Scratch), "command enum mismatch");
static_assert(int(SM_CMD_SET_SLIP) == int(Cmd::SetSlip), "command enum mismatch");
static_assert(int(SM_CMD_SLIP_JUMP) == int(Cmd::SlipJump), "command enum mismatch");
static_assert(int(SM_CMD_LOOP_ARM) == int(Cmd::LoopArm), "command enum mismatch");
static_assert(int(SM_CMD_PREVIEW_SWAP) == int(Cmd::PreviewSwap), "command enum mismatch");

namespace {
void setErr(char* err, size_t len, const std::string& m) {
  if (err && len) { std::strncpy(err, m.c_str(), len - 1); err[len - 1] = 0; }
}
Command toCmd(const sm_command* c) {
  Command o;
  o.id = c->id;
  o.atFrame = c->at_frame;
  o.flags = c->flags;
  o.type = Cmd(c->type);
  o.target = c->target;
  o.param = c->param;
  o.value = c->value;
  o.value2 = c->value2;
  o.ptr = c->pcm;
  o.ptr2 = c->grid;
  return o;
}
EngineConfig toCfg(const sm_engine_config* c) {
  EngineConfig e;
  if (c) {
    e.sampleRate = c->sample_rate ? c->sample_rate : 48000;
    e.outputChannels = c->output_channels ? c->output_channels : 2;
    e.activeDecks = c->active_decks ? c->active_decks : 2;
    if (c->sync_min_confidence > 0) e.syncMinConfidence = c->sync_min_confidence;
  }
  return e;
}
}  // namespace

extern "C" {

uint32_t sm_abi_version(void) { return SM_ABI_VERSION; }
const char* sm_engine_version(void) { return "submotif-engine 0.1.0 (dsp rev 1)"; }

sm_pcm* sm_pcm_decode(const char* path, double maxSeconds, char* err, size_t errLen) {
  try {
    std::string e;
    PcmBuffer* p = decodeFile(path ? path : "", e, maxSeconds > 0 ? maxSeconds : 1800.0);
    if (!p) setErr(err, errLen, e);
    return reinterpret_cast<sm_pcm*>(p);
  } catch (...) {
    setErr(err, errLen, "decode failed (out of memory?)");
    return nullptr;
  }
}

sm_pcm* sm_pcm_from_interleaved(const float* lr, uint64_t frames, uint32_t rate) {
  try {
    std::vector<float> v(lr, lr + frames * 2);
    return reinterpret_cast<sm_pcm*>(PcmBuffer::fromInterleaved(std::move(v), rate));
  } catch (...) { return nullptr; }
}

void sm_pcm_info(const sm_pcm* p, uint64_t* frames, uint32_t* rate, uint32_t* ch) {
  auto* b = reinterpret_cast<const PcmBuffer*>(p);
  if (frames) *frames = b ? b->frames : 0;
  if (rate) *rate = b ? b->sampleRate : 0;
  if (ch) *ch = b ? b->sourceChannels : 0;
}
const float* sm_pcm_data(const sm_pcm* p) {
  auto* b = reinterpret_cast<const PcmBuffer*>(p);
  return b ? b->samples.data() : nullptr;
}
void sm_pcm_retain(sm_pcm* p) { if (p) reinterpret_cast<PcmBuffer*>(p)->retain(); }
void sm_pcm_release(sm_pcm* p) { releaseHandle(reinterpret_cast<PcmBuffer*>(p)); }

int sm_pcm_write_wav(const sm_pcm* p, const char* path, int bits) {
  auto* b = reinterpret_cast<const PcmBuffer*>(p);
  if (!b || !path || (bits != 16 && bits != 24 && bits != 32)) return -1;
  // Write to a temp file then rename: never leave a partial export behind.
  const std::string tmp = std::string(path) + ".part";
  FILE* f = openUtf8(tmp, "wb");
  if (!f) return -2;
  const uint32_t ch = 2, bps = uint32_t(bits) / 8;
  const uint64_t dataBytes = b->frames * ch * bps;
  if (dataBytes > 0xFFFFFFF0ull - 64) { std::fclose(f); removeFile(tmp); return -3; }
  auto w32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
  auto w16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
  std::fwrite("RIFF", 1, 4, f); w32(uint32_t(36 + dataBytes)); std::fwrite("WAVEfmt ", 1, 8, f);
  w32(16); w16(bits == 32 ? 3 : 1); w16(uint16_t(ch)); w32(b->sampleRate); w32(b->sampleRate * ch * bps);
  w16(uint16_t(ch * bps)); w16(uint16_t(bits));
  std::fwrite("data", 1, 4, f); w32(uint32_t(dataBytes));
  std::mt19937 rng(12345);  // deterministic TPDF dither for 16-bit
  std::uniform_real_distribution<float> uni(-0.5f, 0.5f);
  std::vector<uint8_t> chunk;
  chunk.reserve(65536 * bps);
  const size_t n = size_t(b->frames * ch);
  for (size_t i = 0; i < n; ++i) {
    float x = b->samples[i];
    if (!std::isfinite(x)) x = 0;
    if (bits == 32) {
      uint8_t bytes[4]; std::memcpy(bytes, &x, 4); chunk.insert(chunk.end(), bytes, bytes + 4);
    } else if (bits == 24) {
      double v = std::clamp(double(x), -1.0, 1.0) * 8388607.0;
      int32_t s = int32_t(std::lrint(v));
      chunk.push_back(uint8_t(s & 0xFF)); chunk.push_back(uint8_t((s >> 8) & 0xFF)); chunk.push_back(uint8_t((s >> 16) & 0xFF));
    } else {
      double v = std::clamp(double(x) * 32767.0 + uni(rng) + uni(rng), -32768.0, 32767.0);
      int16_t s = int16_t(std::lrint(v));
      chunk.push_back(uint8_t(s & 0xFF)); chunk.push_back(uint8_t((s >> 8) & 0xFF));
    }
    if (chunk.size() >= 65536 * bps) { std::fwrite(chunk.data(), 1, chunk.size(), f); chunk.clear(); }
  }
  std::fwrite(chunk.data(), 1, chunk.size(), f);
  const bool ok = std::fflush(f) == 0;
  std::fclose(f);
  if (!ok || !replaceFile(tmp, path)) { removeFile(tmp); return -4; }
  return 0;
}

sm_grid* sm_grid_create(const double* beats, const int32_t* bib, size_t n, int32_t bpb, double conf) {
  if (!beats || n < 2) return nullptr;
  for (size_t i = 1; i < n; ++i) if (!(beats[i] > beats[i - 1]) || !std::isfinite(beats[i])) return nullptr;
  try {
    auto* g = new BeatGrid();
    g->beats.assign(beats, beats + n);
    g->beatInBar.resize(n);
    g->beatsPerBar = bpb > 0 ? bpb : 4;
    for (size_t i = 0; i < n; ++i) g->beatInBar[i] = bib ? bib[i] : int32_t(i % size_t(g->beatsPerBar));
    g->confidence = std::clamp(conf, 0.0, 1.0);
    return reinterpret_cast<sm_grid*>(g);
  } catch (...) { return nullptr; }
}
void sm_grid_retain(sm_grid* g) { if (g) reinterpret_cast<BeatGrid*>(g)->retain(); }
void sm_grid_release(sm_grid* g) { releaseHandle(reinterpret_cast<BeatGrid*>(g)); }

sm_engine* sm_engine_create(const sm_engine_config* cfg) {
  try { return reinterpret_cast<sm_engine*>(new Engine(toCfg(cfg))); } catch (...) { return nullptr; }
}
void sm_engine_destroy(sm_engine* e) { delete reinterpret_cast<Engine*>(e); }
int sm_engine_send(sm_engine* e, const sm_command* c) {
  if (!e || !c) return 0;
  return reinterpret_cast<Engine*>(e)->send(toCmd(c)) ? 1 : 0;
}
int sm_engine_pop_ack(sm_engine* e, sm_ack* out) {
  Ack a;
  if (!e || !reinterpret_cast<Engine*>(e)->popAck(a)) return 0;
  out->id = a.id; out->frame = a.frame; out->status = int32_t(a.status); out->reason = a.reason;
  return 1;
}
int sm_engine_telemetry(sm_engine* e, sm_telemetry* out) {
  if (!e) return 0;
  return reinterpret_cast<Engine*>(e)->readTelemetry(*reinterpret_cast<Telemetry*>(out)) ? 1 : 0;
}
void sm_engine_collect(sm_engine* e) { if (e) reinterpret_cast<Engine*>(e)->collectGarbage(); }
void sm_engine_process(sm_engine* e, float* out, uint32_t frames, float* tap) {
  auto* eng = reinterpret_cast<Engine*>(e);
  eng->setRecordTap(tap);
  eng->process(out, frames);
}

sm_pcm* sm_render(const sm_engine_config* cfg, const sm_command* cmds, size_t n, uint64_t total,
                  uint64_t preroll, uint32_t block, char* err, size_t errLen) {
  try {
    EngineConfig ec = toCfg(cfg);
    ec.outputChannels = 2;
    if (preroll > total) { setErr(err, errLen, "pre-roll exceeds total length"); return nullptr; }
    if (total > uint64_t(ec.sampleRate) * 3600 * 8) { setErr(err, errLen, "render too long"); return nullptr; }
    if (block == 0 || block > 8192) block = 512;
    std::vector<Command> list;
    list.reserve(n);
    for (size_t i = 0; i < n; ++i) {
      Command c = toCmd(&cmds[i]);
      if (!(c.flags & kAbsolute) || c.atFrame < 0) { setErr(err, errLen, "render commands need absolute frames"); return nullptr; }
      list.push_back(c);
    }
    std::stable_sort(list.begin(), list.end(), [](const Command& a, const Command& b) { return a.atFrame < b.atFrame; });
    // Engine owns one reference per accepted handle; caller keeps its own.
    auto engine = std::make_unique<Engine>(ec);
    std::vector<float> out(size_t(total - preroll) * 2);
    std::vector<float> buf(size_t(block) * 2);
    size_t next = 0;
    uint64_t done = 0;
    while (done < total) {
      const uint32_t nb = uint32_t(std::min<uint64_t>(block, total - done));
      while (next < list.size() && uint64_t(list[next].atFrame) < done + nb) {
        Command c = list[next];
        if (c.ptr && (c.type == Cmd::Load || c.type == Cmd::PreviewLoad || c.type == Cmd::PreviewSwap)) static_cast<PcmBuffer*>(c.ptr)->retain();
        if (c.ptr2 && (c.type == Cmd::Load || c.type == Cmd::SetGrid)) static_cast<BeatGrid*>(c.ptr2)->retain();
        if (!engine->send(c)) {
          if (c.ptr && (c.type == Cmd::Load || c.type == Cmd::PreviewLoad || c.type == Cmd::PreviewSwap)) releaseHandle(static_cast<PcmBuffer*>(c.ptr));
          if (c.ptr2 && (c.type == Cmd::Load || c.type == Cmd::SetGrid)) releaseHandle(static_cast<BeatGrid*>(c.ptr2));
          setErr(err, errLen, "render command queue overflow");
          return nullptr;
        }
        ++next;
      }
      engine->process(buf.data(), nb);
      Ack a;
      while (engine->popAck(a)) {
        if (a.status == AckStatus::Rejected) {
          setErr(err, errLen, "render command rejected (id " + std::to_string(a.id) + ", reason " + std::to_string(a.reason) + ")");
          return nullptr;
        }
      }
      for (uint32_t i = 0; i < nb; ++i) {
        const uint64_t f = done + i;
        if (f >= preroll) {
          out[size_t(f - preroll) * 2] = buf[i * 2];
          out[size_t(f - preroll) * 2 + 1] = buf[i * 2 + 1];
        }
      }
      done += nb;
      engine->collectGarbage();
    }
    return reinterpret_cast<sm_pcm*>(PcmBuffer::fromInterleaved(std::move(out), ec.sampleRate));
  } catch (...) {
    setErr(err, errLen, "render failed (out of memory?)");
    return nullptr;
  }
}

}  // extern "C"
