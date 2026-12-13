// File decoding via miniaudio (dr_wav/dr_flac/dr_mp3). Off the audio thread only.
#include "fsutil.h"  // first: NOMINMAX before any <windows.h>
#include <miniaudio.h>

#include "pcm.h"

namespace sm {

PcmBuffer* decodeFile(const std::string& path, std::string& err, double maxSeconds) {
  ma_decoder_config cfg = ma_decoder_config_init(ma_format_f32, 0, 0);
  ma_decoder dec;
#ifdef _WIN32
  const std::wstring wpath = widen(path);
  ma_result r = wpath.empty() ? MA_INVALID_ARGS : ma_decoder_init_file_w(wpath.c_str(), &cfg, &dec);
#else
  ma_result r = ma_decoder_init_file(path.c_str(), &cfg, &dec);
#endif
  if (r != MA_SUCCESS) {
    err = std::string("unsupported or unreadable audio file (") + ma_result_description(r) + ")";
    return nullptr;
  }
  ma_format fmt;
  ma_uint32 ch = 0, rate = 0;
  ma_decoder_get_data_format(&dec, &fmt, &ch, &rate, nullptr, 0);
  if (ch == 0 || rate < 8000 || rate > 384000) {
    ma_decoder_uninit(&dec);
    err = "invalid channel count or sample rate";
    return nullptr;
  }
  const uint64_t maxFrames = uint64_t(maxSeconds * rate);
  auto* p = new PcmBuffer();
  p->sampleRate = rate;
  p->sourceChannels = ch;
  ma_uint64 hint = 0;
  if (ma_decoder_get_length_in_pcm_frames(&dec, &hint) == MA_SUCCESS && hint > 0 && hint <= maxFrames)
    p->samples.reserve(size_t(hint) * 2);
  constexpr ma_uint64 kChunk = 16384;
  std::vector<float> tmp(size_t(kChunk) * ch);
  uint64_t total = 0;
  for (;;) {
    ma_uint64 got = 0;
    r = ma_decoder_read_pcm_frames(&dec, tmp.data(), kChunk, &got);
    for (ma_uint64 i = 0; i < got; ++i) {
      const float* f = &tmp[size_t(i) * ch];
      const float l = std::isfinite(f[0]) ? f[0] : 0.f;
      const float rr = ch >= 2 ? (std::isfinite(f[1]) ? f[1] : 0.f) : l;  // mono -> dual mono
      p->samples.push_back(l);
      p->samples.push_back(rr);
    }
    total += got;
    if (total > maxFrames) {
      ma_decoder_uninit(&dec);
      delete p;
      err = "file exceeds maximum supported duration";
      return nullptr;
    }
    if (got < kChunk || r != MA_SUCCESS) break;
  }
  ma_decoder_uninit(&dec);
  if (total == 0) {
    delete p;
    err = "file contains no audio frames";
    return nullptr;
  }
  p->frames = total;
  const auto dot = path.find_last_of('.');
  p->formatName = dot == std::string::npos ? "unknown" : path.substr(dot + 1);
  return p;
}

}  // namespace sm
