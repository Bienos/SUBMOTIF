// Real-time safe DSP building blocks. All state is fixed-size; prepare/setters
// do arithmetic only (no allocation), so they may be called from the callback.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

namespace sm::dsp {

constexpr double kPi = 3.14159265358979323846;

inline double dbToGain(double db) { return db <= -120.0 ? 0.0 : std::pow(10.0, db / 20.0); }
inline double gainToDb(double g) { return g <= 1e-6 ? -120.0 : 20.0 * std::log10(g); }
inline float sanitize(float x) { return std::isfinite(x) ? x : 0.0f; }

// One-pole smoother with a time constant in seconds, ticked per sample or per control tick.
struct Smoother {
  double value = 0.0, target = 0.0, coef = 1.0;
  void setTimeConstant(double seconds, double tickRate) {
    coef = seconds <= 0.0 ? 1.0 : 1.0 - std::exp(-1.0 / (seconds * tickRate));
  }
  void reset(double v) { value = target = v; }
  inline double tick() {
    value += (target - value) * coef;
    if (std::fabs(target - value) < 1e-9) value = target;
    return value;
  }
  bool settled() const { return value == target; }
};

// RBJ-cookbook biquad, transposed direct form II, double precision state per channel.
struct Biquad {
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  double z1[2] = {0, 0}, z2[2] = {0, 0};

  void reset() { z1[0] = z1[1] = z2[0] = z2[1] = 0; }
  void setIdentity() { b0 = 1; b1 = b2 = a1 = a2 = 0; }

  void setPeaking(double fs, double f0, double q, double gainDb) {
    const double A = std::pow(10.0, gainDb / 40.0);
    const double w0 = 2 * kPi * f0 / fs, alpha = std::sin(w0) / (2 * q), c = std::cos(w0);
    norm(1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A);
  }
  void setLowShelf(double fs, double f0, double slope, double gainDb) {
    const double A = std::pow(10.0, gainDb / 40.0);
    const double w0 = 2 * kPi * f0 / fs, c = std::cos(w0), s = std::sin(w0);
    const double alpha = s / 2 * std::sqrt((A + 1 / A) * (1 / slope - 1) + 2), sa = 2 * std::sqrt(A) * alpha;
    norm(A * ((A + 1) - (A - 1) * c + sa), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sa),
         (A + 1) + (A - 1) * c + sa, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sa);
  }
  void setHighShelf(double fs, double f0, double slope, double gainDb) {
    const double A = std::pow(10.0, gainDb / 40.0);
    const double w0 = 2 * kPi * f0 / fs, c = std::cos(w0), s = std::sin(w0);
    const double alpha = s / 2 * std::sqrt((A + 1 / A) * (1 / slope - 1) + 2), sa = 2 * std::sqrt(A) * alpha;
    norm(A * ((A + 1) + (A - 1) * c + sa), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sa),
         (A + 1) - (A - 1) * c + sa, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sa);
  }
  void setLowpass(double fs, double f0, double q) {
    const double w0 = 2 * kPi * f0 / fs, alpha = std::sin(w0) / (2 * q), c = std::cos(w0);
    norm((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  }
  void setHighpass(double fs, double f0, double q) {
    const double w0 = 2 * kPi * f0 / fs, alpha = std::sin(w0) / (2 * q), c = std::cos(w0);
    norm((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  }
  inline double process(int ch, double x) {
    const double y = b0 * x + z1[ch];
    z1[ch] = b1 * x - a1 * y + z2[ch];
    z2[ch] = b2 * x - a2 * y;
    return y;
  }
  // Magnitude response (for tests / UI curves).
  double magnitudeAt(double fs, double f) const {
    const double w = 2 * kPi * f / fs;
    const double cr = std::cos(w), ci = -std::sin(w), c2r = std::cos(2 * w), c2i = -std::sin(2 * w);
    const double nr = b0 + b1 * cr + b2 * c2r, ni = b1 * ci + b2 * c2i;
    const double dr = 1 + a1 * cr + a2 * c2r, di = a1 * ci + a2 * c2i;
    return std::sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
  }

 private:
  void norm(double nb0, double nb1, double nb2, double na0, double na1, double na2) {
    b0 = nb0 / na0; b1 = nb1 / na0; b2 = nb2 / na0; a1 = na1 / na0; a2 = na2 / na0;
  }
};

// Zavalishin topology-preserving state-variable filter. Stable under fast cutoff
// modulation; provides simultaneous LP/BP/HP outputs for the shared VCF.
struct Svf {
  double ic1[2] = {0, 0}, ic2[2] = {0, 0};
  double a1 = 1, a2 = 0, a3 = 0, k = 1.414;
  void reset() { ic1[0] = ic1[1] = ic2[0] = ic2[1] = 0; }
  void set(double fs, double cutoff, double q) {
    cutoff = std::clamp(cutoff, 10.0, fs * 0.49);
    const double g = std::tan(kPi * cutoff / fs);
    k = 1.0 / std::max(q, 0.1);
    a1 = 1.0 / (1.0 + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
  }
  // mask: 1 = LP, 2 = BP, 4 = HP (summed when combined).
  inline double process(int ch, double v0, int mask) {
    const double v3 = v0 - ic2[ch];
    const double v1 = a1 * ic1[ch] + a2 * v3;
    const double v2 = ic2[ch] + a2 * ic1[ch] + a3 * v3;
    ic1[ch] = 2 * v1 - ic1[ch];
    ic2[ch] = 2 * v2 - ic2[ch];
    double out = 0;
    if (mask & 1) out += v2;
    if (mask & 2) out += k * v1;  // unity-peak band-pass
    if (mask & 4) out += v0 - k * v1 - v2;
    return out;
  }
};

// Windowed-sinc polyphase interpolator for variable-rate playback / SRC at the deck
// boundary. 16 taps, 512 phases, Kaiser window, linear interpolation between phases.
// At integer positions the kernel is an exact unit impulse, so rate 1.0 at equal
// sample rates is bit-exact passthrough.
struct SincTable {
  static constexpr int kTaps = 16, kHalf = 8, kPhases = 512;
  std::array<float, (kPhases + 1) * kTaps> table{};
  SincTable() {
    auto bessel0 = [](double x) {
      double sum = 1, term = 1;
      for (int k = 1; k < 30; ++k) { term *= (x / (2 * k)) * (x / (2 * k)); sum += term; }
      return sum;
    };
    const double beta = 7.0, i0b = bessel0(beta);
    for (int p = 0; p <= kPhases; ++p) {
      const double frac = double(p) / kPhases;
      double row[kTaps], sum = 0;
      for (int t = 0; t < kTaps; ++t) {
        const double x = double(t - (kHalf - 1)) - frac;  // taps cover i-7 .. i+8
        double s;
        if (std::fabs(x) < 1e-12) s = 1.0;
        else if (std::fabs(x - std::round(x)) < 1e-12) s = 0.0;
        else s = std::sin(kPi * x) / (kPi * x);
        const double r = x / kHalf;
        const double w = std::fabs(r) >= 1.0 ? 0.0 : bessel0(beta * std::sqrt(1 - r * r)) / i0b;
        row[t] = s * w;
        sum += row[t];
      }
      for (int t = 0; t < kTaps; ++t) table[p * kTaps + t] = float(row[t] / sum);
    }
  }
  static const SincTable& get() {
    static const SincTable t;
    return t;
  }
};

// Peak meter with exponential decay, ticked per block (no allocation).
struct PeakMeter {
  float peak = 0;
  void update(float blockPeak, double decayPerFrame, uint32_t frames) {
    const float decayed = float(peak * std::pow(decayPerFrame, double(frames)));
    peak = std::max(blockPeak, decayed);
  }
};

}  // namespace sm::dsp
