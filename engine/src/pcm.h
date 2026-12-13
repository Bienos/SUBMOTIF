// Immutable decoded source audio and beat grid handles. Both are created off the
// audio thread, shared by intrusive atomic refcount, and never released on the
// audio thread (the engine retires them through a queue the host drains).
#pragma once
#include <atomic>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace sm {

struct RefCounted {
  std::atomic<int32_t> refs{1};
  void retain() { refs.fetch_add(1, std::memory_order_relaxed); }
  // Returns true if this was the last reference (caller deletes).
  bool releaseRef() { return refs.fetch_sub(1, std::memory_order_acq_rel) == 1; }
};

// Stereo interleaved float32 PCM at the source's native sample rate.
// Coordinates are original decoded source frames: frame 0 is the first frame the
// decoder emits. Analysis and playback use the same decoder so cue/grid frames agree.
struct PcmBuffer : RefCounted {
  std::vector<float> samples;  // interleaved L,R
  uint64_t frames = 0;
  uint32_t sampleRate = 0;
  uint32_t sourceChannels = 0;  // channels in the file before mapping to stereo
  std::string formatName;

  static PcmBuffer* fromInterleaved(std::vector<float>&& lr, uint32_t rate) {
    auto* p = new PcmBuffer();
    p->frames = lr.size() / 2;
    p->samples = std::move(lr);
    p->sampleRate = rate;
    p->sourceChannels = 2;
    p->formatName = "memory";
    return p;
  }
};

// Decode a file (WAV/AIFF/FLAC/MP3 via miniaudio). Off the audio thread only.
// Returns nullptr and fills err on failure. maxSeconds bounds memory use.
PcmBuffer* decodeFile(const std::string& path, std::string& err, double maxSeconds = 1800.0);

// Monotonic beat timestamps in source frames, with bar position per beat.
// Outside the explicit beats the edge interval is extrapolated linearly.
struct BeatGrid : RefCounted {
  std::vector<double> beats;        // strictly increasing, >= 2 entries
  std::vector<int32_t> beatInBar;   // 0 = downbeat, same length as beats
  double confidence = 0.0;          // 0..1; < syncMinConfidence disables auto sync
  int32_t beatsPerBar = 4;

  static BeatGrid* constant(double firstBeatFrame, double framesPerBeat, int64_t count,
                            int32_t firstBeatInBar = 0, double confidence = 1.0) {
    auto* g = new BeatGrid();
    if (count < 2) count = 2;
    g->beats.resize(static_cast<size_t>(count));
    g->beatInBar.resize(static_cast<size_t>(count));
    for (int64_t i = 0; i < count; ++i) {
      g->beats[i] = firstBeatFrame + static_cast<double>(i) * framesPerBeat;  // absolute, no accumulation
      g->beatInBar[i] = static_cast<int32_t>((firstBeatInBar + i) % 4);
    }
    g->confidence = confidence;
    return g;
  }

  bool valid() const { return beats.size() >= 2; }

  // Fractional beat index at a source frame (binary search, no allocation).
  double beatAt(double frame) const {
    const size_t n = beats.size();
    if (frame <= beats[0]) return (frame - beats[0]) / (beats[1] - beats[0]);
    if (frame >= beats[n - 1]) return double(n - 1) + (frame - beats[n - 1]) / (beats[n - 1] - beats[n - 2]);
    size_t lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      size_t mid = (lo + hi) / 2;
      if (beats[mid] <= frame) lo = mid; else hi = mid;
    }
    return double(lo) + (frame - beats[lo]) / (beats[lo + 1] - beats[lo]);
  }
  // Source frame for a fractional beat index.
  double frameAt(double beat) const {
    const size_t n = beats.size();
    if (beat <= 0.0) return beats[0] + beat * (beats[1] - beats[0]);
    if (beat >= double(n - 1)) return beats[n - 1] + (beat - double(n - 1)) * (beats[n - 1] - beats[n - 2]);
    size_t i = static_cast<size_t>(beat);
    double f = beat - double(i);
    return beats[i] + f * (beats[i + 1] - beats[i]);
  }
  // Local beat length (source frames) around a frame.
  double beatLengthAt(double frame) const {
    double b = beatAt(frame);
    long i = static_cast<long>(b < 0 ? 0 : b);
    const long n = static_cast<long>(beats.size());
    if (i >= n - 1) i = n - 2;
    return beats[i + 1] - beats[i];
  }
  // Bar phase in beats (0..beatsPerBar) at a fractional beat index.
  double barPhase(double beat) const {
    long i = static_cast<long>(beat < 0 ? 0 : beat);
    const long n = static_cast<long>(beats.size());
    if (i > n - 1) i = n - 1;
    double inBar = double(beatInBar[i]) + (beat - double(i));
    double p = std::fmod(inBar, double(beatsPerBar));
    return p < 0 ? p + beatsPerBar : p;
  }
};

template <typename T>
inline void releaseHandle(T* p) {
  if (p && p->releaseRef()) delete p;
}

}  // namespace sm
