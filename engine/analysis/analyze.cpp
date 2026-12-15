// submotif-analyze: isolated analysis worker. Reads ONE audio file with the same
// decoder the engine uses (identical source-frame coordinates), writes a JSON
// analysis document to stdout. Never writes the database; the host validates and
// stores results. Deterministic DSP baseline (no neural models).
//
// Usage: submotif-analyze <file> [--max-seconds N]
//        submotif-analyze --version
#include <algorithm>
#include <array>
#include <cmath>
#include <complex>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <numeric>
#include <string>
#include <vector>

#include "dsp.h"
#include "pcm.h"
#include "signalsmith-linear/fft.h"

using namespace sm;

static const char* kVersion = "submotif-analyze 0.4.0";
static const char* kConfig = "analysis-config-1";  // bump when any algorithm/threshold changes

// ------------------------------------------------------------------ JSON
struct Json {
  std::string s;
  bool needComma = false;
  void raw(const std::string& x) { s += x; }
  void sep() { if (needComma) s += ','; needComma = false; }
  void key(const char* k) { sep(); s += '"'; s += k; s += "\":"; }
  void open(char c) { s += c; needComma = false; }
  void close(char c) { s += c; needComma = true; }
  void str(const std::string& v) {
    sep(); s += '"';
    for (char ch : v) {
      if (ch == '"' || ch == '\\') { s += '\\'; s += ch; }
      else if (uint8_t(ch) < 0x20) { char b[8]; std::snprintf(b, 8, "\\u%04x", ch); s += b; }
      else s += ch;
    }
    s += '"'; needComma = true;
  }
  void num(double v, const char* fmt = "%.6g") {
    sep();
    if (!std::isfinite(v)) { s += "null"; } else { char b[48]; std::snprintf(b, 48, fmt, v); s += b; }
    needComma = true;
  }
  void boolean(bool v) { sep(); s += v ? "true" : "false"; needComma = true; }
  void null() { sep(); s += "null"; needComma = true; }
  void kv(const char* k, double v, const char* fmt = "%.6g") { key(k); num(v, fmt); }
  void kv(const char* k, const std::string& v) { key(k); str(v); }
  void kvb(const char* k, bool v) { key(k); boolean(v); }
  template <class T> void arr(const char* k, const std::vector<T>& v, const char* fmt = "%.4g") {
    key(k); open('[');
    for (auto x : v) num(double(x), fmt);
    close(']');
  }
};

static std::string base64(const std::vector<uint8_t>& d) {
  static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string o;
  o.reserve((d.size() + 2) / 3 * 4);
  for (size_t i = 0; i < d.size(); i += 3) {
    uint32_t v = uint32_t(d[i]) << 16;
    if (i + 1 < d.size()) v |= uint32_t(d[i + 1]) << 8;
    if (i + 2 < d.size()) v |= d[i + 2];
    o += t[(v >> 18) & 63]; o += t[(v >> 12) & 63];
    o += i + 1 < d.size() ? t[(v >> 6) & 63] : '=';
    o += i + 2 < d.size() ? t[v & 63] : '=';
  }
  return o;
}

static double db(double p) { return p > 1e-20 ? 10.0 * std::log10(p) : -200.0; }
static double mean(const std::vector<double>& v) { return v.empty() ? 0 : std::accumulate(v.begin(), v.end(), 0.0) / v.size(); }
static double median(std::vector<double> v) {
  if (v.empty()) return 0;
  std::nth_element(v.begin(), v.begin() + v.size() / 2, v.end());
  return v[v.size() / 2];
}
static double interp(const std::vector<double>& v, double x) {
  if (x < 0 || v.empty()) return 0;
  const size_t i = size_t(x);
  if (i + 1 >= v.size()) return i < v.size() ? v[i] : 0;
  const double f = x - double(i);
  return v[i] * (1 - f) + v[i + 1] * f;
}

// ------------------------------------------------------------------ loudness (BS.1770-4)
struct Loudness { double integrated = NAN, samplePeak = 0, truePeak = 0, lra = NAN; };

static Loudness loudness(const PcmBuffer& p) {
  Loudness L;
  const double fs = p.sampleRate;
  dsp::Biquad shelf, hp;
  {
    const double f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
    const double A = std::pow(10.0, G / 40.0), w0 = 2 * dsp::kPi * f0 / fs, c = std::cos(w0), al = std::sin(w0) / (2 * Q);
    const double sa = 2 * std::sqrt(A) * al;
    const double a0 = (A + 1) - (A - 1) * c + sa;
    shelf.b0 = A * ((A + 1) + (A - 1) * c + sa) / a0;
    shelf.b1 = -2 * A * ((A - 1) + (A + 1) * c) / a0;
    shelf.b2 = A * ((A + 1) + (A - 1) * c - sa) / a0;
    shelf.a1 = 2 * ((A - 1) - (A + 1) * c) / a0;
    shelf.a2 = ((A + 1) - (A - 1) * c - sa) / a0;
    hp.setHighpass(fs, 38.13547087602444, 0.5003270373238773);
  }
  const size_t n = p.frames;
  const size_t step = size_t(fs * 0.1), block = size_t(fs * 0.4);
  std::vector<double> sq(n / step + 1, 0.0);  // per 100 ms sum of K-weighted squares (both channels)
  for (size_t i = 0; i < n; ++i) {
    double e = 0;
    for (int ch = 0; ch < 2; ++ch) {
      const double x = p.samples[i * 2 + ch];
      L.samplePeak = std::max(L.samplePeak, std::fabs(x));
      const double y = hp.process(ch, shelf.process(ch, x));
      e += y * y;
    }
    sq[i / step] += e;
  }
  // 400 ms blocks, 75 % overlap
  std::vector<double> blocks;
  const size_t per = block / step;
  for (size_t b = 0; b + per <= sq.size(); ++b) {
    double s = 0;
    for (size_t k = 0; k < per; ++k) s += sq[b + k];
    blocks.push_back(s / double(per * step));
  }
  auto lufs = [](double ms) { return -0.691 + 10.0 * std::log10(std::max(ms, 1e-20)); };
  std::vector<double> gated;
  for (double z : blocks) if (lufs(z) > -70.0) gated.push_back(z);
  if (!gated.empty()) {
    const double rel = lufs(mean(gated)) - 10.0;
    std::vector<double> g2;
    for (double z : gated) if (lufs(z) > rel) g2.push_back(z);
    if (!g2.empty()) L.integrated = lufs(mean(g2));
  }
  // short-term (3 s) loudness range: 10th..95th percentile of relative-gated values
  {
    std::vector<double> st;
    const size_t per3 = size_t(3.0 / 0.1);
    for (size_t b = 0; b + per3 <= sq.size(); b += 1) {
      double s = 0;
      for (size_t k = 0; k < per3; ++k) s += sq[b + k];
      const double l = lufs(s / double(per3 * step));
      if (l > -70) st.push_back(l);
    }
    if (st.size() > 10) {
      const double m = -0.691 + 10 * std::log10(std::accumulate(st.begin(), st.end(), 0.0, [](double a, double l) { return a + std::pow(10.0, (l + 0.691) / 10); }) / st.size());
      std::vector<double> r;
      for (double l : st) if (l > m - 20) r.push_back(l);
      std::sort(r.begin(), r.end());
      if (r.size() > 10) L.lra = r[size_t(r.size() * 0.95) - 1] - r[size_t(r.size() * 0.10)];
    }
  }
  // true peak: 4x oversampled check, evaluated only near large samples (bounded cost)
  L.truePeak = L.samplePeak;
  const float thr = float(L.samplePeak * 0.7);
  const auto& tab = dsp::SincTable::get().table;
  for (size_t i = 8; i + 9 < n; ++i) {
    for (int ch = 0; ch < 2; ++ch) {
      if (std::fabs(p.samples[i * 2 + ch]) < thr && std::fabs(p.samples[(i + 1) * 2 + ch]) < thr) continue;
      for (int q = 1; q < 4; ++q) {
        const float* row = &tab[(dsp::SincTable::kPhases * q / 4) * dsp::SincTable::kTaps];
        double acc = 0;
        for (int t = 0; t < dsp::SincTable::kTaps; ++t) acc += row[t] * p.samples[(i - 7 + t) * 2 + ch];
        L.truePeak = std::max(L.truePeak, std::fabs(acc));
      }
    }
  }
  return L;
}

// ------------------------------------------------------------------ main analysis
struct Frames {  // STFT-rate data (hop ~10 ms)
  double fps = 100;
  size_t hop = 441, n = 0;
  std::vector<double> flux, fluxLow, fluxHigh;   // onset envelopes
  std::vector<std::array<double, 4>> band;        // power per band
  std::vector<std::array<float, 12>> chroma;
  std::vector<float> lead;                        // lead/vocal-like line strength per frame (0 = none), see leadFrame()
  std::vector<double> centroid, flatness;
  std::vector<std::array<float, 24>> bark;        // power per critical band (Zwicker Bark scale)
};

// Critical-band edges (Hz), Zwicker & Terhardt; 24 bands from 20 Hz to 15.5 kHz.
static const double kBarkEdges[25] = {20, 100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320,
                                      2700, 3150, 3700, 4400, 5300, 6400, 7700, 9500, 12000, 15500};

// Lead / vocal-like activity: one dominant harmonic line (a sung or played melody) above the bass range.
// Engineering heuristic, not a singing-voice detector: it finds the best harmonic series among the spectral peaks of the
// frame (f0 150-1200 Hz, >= 4 matched harmonics up to 4.5 kHz, a series that misses its own harmonics scores lower) and asks
//  (a) dominance: it carries at least half of the tonal power above 150 Hz and no second series among the remaining peaks
//      has more than a third of its score (a chord, pad or dense texture splits its power across several series);
//  (b) audibility: at least `kLeadMinShare` of all spectral power in 150 Hz - 4.5 kHz;
//  (c) presence: at least a quarter of its power above 400 Hz, where voices and leads carry their character — a bass line,
//      whose partials fall away quickly, does not meet it.
// Returns the strength (matched / tonal power) or 0. Drums, noise and sub-bass fall out of the 150 Hz floor and the peak tests.
static constexpr double kLeadMinStrength = 0.5, kLeadMinShare = 0.12, kLeadMaxRival = 0.35, kLeadPresenceHz = 400.0, kLeadMinPresence = 0.25;
static float leadFrame(const std::complex<float>* spec, size_t half, double binHz, std::vector<std::array<double, 3>>& pk) {
  pk.clear();
  const size_t k0 = std::max<size_t>(6, size_t(std::ceil(150.0 / binHz))), k1 = std::min(half - 10, size_t(4500.0 / binHz));
  if (k1 <= k0 + 8) return 0.f;
  double total = 0;
  for (size_t k = k0 - 2; k <= k1 + 2; ++k) total += double(std::norm(spec[k]));
  if (total <= 1e-12) return 0.f;
  // every local maximum within 25 dB of the strongest one (partials of a chord sit closer than the ring test allows);
  // `strict` marks those that also stand 3x above the spectrum 4-8 bins away: only strict peaks may be a series' f0
  double maxLobe = 0;
  for (size_t k = k0; k <= k1; ++k) {
    const float m = std::abs(spec[k]);
    if (m < std::abs(spec[k - 1]) || m < std::abs(spec[k + 1]) || m < std::abs(spec[k - 2]) || m < std::abs(spec[k + 2])) continue;
    const double lobe = double(std::norm(spec[k - 1])) + double(std::norm(spec[k])) + double(std::norm(spec[k + 1]));
    maxLobe = std::max(maxLobe, lobe);
  }
  if (maxLobe < 2e-4 * total) return 0.f;
  for (size_t k = k0; k <= k1; ++k) {
    const float m = std::abs(spec[k]);
    if (m < std::abs(spec[k - 1]) || m < std::abs(spec[k + 1]) || m < std::abs(spec[k - 2]) || m < std::abs(spec[k + 2])) continue;
    const double lobe = double(std::norm(spec[k - 1])) + double(std::norm(spec[k])) + double(std::norm(spec[k + 1]));
    if (lobe < 0.003 * maxLobe) continue;
    float ring = 0.f; int rn = 0;
    for (int o = 4; o <= 8; ++o) { ring += std::abs(spec[k - size_t(o)]) + std::abs(spec[k + size_t(o)]); rn += 2; }
    const double a = std::log(std::abs(spec[k - 1]) + 1e-9), b = std::log(m + 1e-9), c = std::log(std::abs(spec[k + 1]) + 1e-9);
    const double den = a - 2 * b + c;
    const double delta = std::fabs(den) > 1e-12 ? std::clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0.0;
    pk.push_back({(double(k) + delta) * binHz, lobe, m > 3.f * (ring / rn) ? 1.0 : 0.0});
  }
  if (pk.size() < 4) return 0.f;
  if (pk.size() > 60) { std::nth_element(pk.begin(), pk.begin() + 60, pk.end(), [](auto& x, auto& y) { return x[1] > y[1]; }); pk.resize(60); }
  std::sort(pk.begin(), pk.end(), [](auto& x, auto& y) { return x[0] < y[0]; });
  double tonal = 0;
  for (auto& q : pk) tonal += q[1];
  // harmonic series rooted at each candidate peak: matched peaks (indices into pk), their power, refit f0
  struct Series { std::vector<size_t> idx; double power = 0, score = 0, high = 0; int expected = 0; };
  auto series = [&](double f0, const std::vector<char>* skip) {
    Series best;
    for (int pass = 0; pass < 2; ++pass) {  // second pass: refit f0 from the matched harmonics, then re-match tighter
      const double tol = pass == 0 ? 0.035 : 0.025;
      double num = 0, den = 0;
      Series cur;
      for (int h = 1; h <= 10; ++h) {
        const double target = h * f0;
        if (target > 4500.0) break;
        ++cur.expected;
        long hit = -1;
        for (size_t i = 0; i < pk.size(); ++i) {
          if (skip && (*skip)[i]) continue;
          if (std::fabs(pk[i][0] - target) <= tol * target && (hit < 0 || std::fabs(pk[i][0] - target) < std::fabs(pk[size_t(hit)][0] - target))) hit = long(i);
        }
        if (hit < 0) continue;
        cur.idx.push_back(size_t(hit)); cur.power += pk[size_t(hit)][1]; num += h * pk[size_t(hit)][0]; den += double(h) * h;
        if (pk[size_t(hit)][0] >= kLeadPresenceHz) cur.high += pk[size_t(hit)][1];
      }
      if (cur.idx.size() < (skip ? 3u : 4u)) return Series{};
      // a subharmonic candidate (f0/2, f0/3) also lands on the real partials but misses its own in between: the share of
      // expected harmonics found weighs the score, so the true f0 wins
      const double found = double(cur.idx.size()) / double(std::max(1, cur.expected));
      cur.score = cur.power * found * found;
      best = cur;
      f0 = num / den;
    }
    return best;
  };
  Series lead;
  for (auto& cand : pk) {
    if (cand[2] < 0.5 || cand[0] < 150.0 || cand[0] > 1200.0) continue;
    Series sr = series(cand[0], nullptr);
    if (sr.score > lead.score) lead = std::move(sr);
  }
  if (lead.idx.empty()) return 0.f;
  // dominance: a chord, a pad or a layered texture has a second harmonic series of comparable power among the peaks the
  // best series does not explain; a single melody line does not
  std::vector<char> used(pk.size(), 0);
  for (size_t i : lead.idx) used[i] = 1;
  double rival = 0;
  for (size_t i = 0; i < pk.size(); ++i) {
    if (used[i] || pk[i][0] < 150.0 || pk[i][0] > 1200.0) continue;
    rival = std::max(rival, series(pk[i][0], &used).score);
  }
  const double strength = tonal > 0 ? lead.power / tonal : 0.0;
  if (strength < kLeadMinStrength || lead.power / total < kLeadMinShare || rival > kLeadMaxRival * lead.score || lead.high < kLeadMinPresence * lead.power) return 0.f;
  return float(strength);
}

static Frames stft(const PcmBuffer& p) {
  Frames F;
  const double fs = p.sampleRate;
  F.hop = size_t(std::lround(fs / 100.0));
  F.fps = fs / double(F.hop);
  const size_t N = fs > 60000 ? 4096 : 2048;
  const size_t total = p.frames;
  F.n = total / F.hop + 1;
  signalsmith::linear::RealFFT<float> fft(N);
  std::vector<float> win(N), buf(N);
  for (size_t i = 0; i < N; ++i) win[i] = float(0.5 - 0.5 * std::cos(2 * dsp::kPi * i / N));
  std::vector<std::complex<float>> spec(N / 2);
  std::vector<float> prevLog(N / 2, 0.f), logm(N / 2);
  const double binHz = fs / N;
  auto bandOf = [&](size_t k) { const double f = k * binHz; return f < 150 ? 0 : f < 600 ? 1 : f < 3000 ? 2 : f < 16000 ? 3 : -1; };
  // pitch-class map for chroma (55 Hz .. 4 kHz, A4 = 440 tuning)
  std::vector<int> pc(N / 2, -1);
  for (size_t k = 1; k < N / 2; ++k) {
    const double f = k * binHz;
    if (f < 70 || f > 2500) continue;
    const double midi = 69 + 12 * std::log2(f / 440.0);
    pc[k] = ((int(std::lround(midi)) % 12) + 12) % 12;
  }
  F.flux.assign(F.n, 0); F.fluxLow.assign(F.n, 0); F.fluxHigh.assign(F.n, 0);
  F.band.assign(F.n, {0, 0, 0, 0}); F.chroma.assign(F.n, {}); F.centroid.assign(F.n, 0); F.flatness.assign(F.n, 0);
  F.bark.assign(F.n, {});
  F.lead.assign(F.n, 0.f);
  std::vector<std::array<double, 3>> leadPk;
  std::vector<int> barkOf(N / 2, -1);
  for (size_t k = 1; k < N / 2; ++k) {
    const double f = k * binHz;
    for (int z = 0; z < 24; ++z) if (f >= kBarkEdges[z] && f < kBarkEdges[z + 1]) { barkOf[k] = z; break; }
  }
  for (size_t t = 0; t < F.n; ++t) {
    const int64_t center = int64_t(t * F.hop);
    for (size_t i = 0; i < N; ++i) {
      const int64_t idx = center - int64_t(N / 2) + int64_t(i);
      float x = 0;
      if (idx >= 0 && idx < int64_t(total)) x = 0.5f * (p.samples[idx * 2] + p.samples[idx * 2 + 1]);
      buf[i] = x * win[i];
    }
    fft.fft(buf.data(), spec.data());
    spec[0] = {spec[0].real(), 0.f};
    double fl = 0, flL = 0, flH = 0, cs = 0, ms = 0, logSum = 0, linSum = 0;
    int cnt = 0, nAll = 0, nLow = 0, nHigh = 0;
    auto& ch = F.chroma[t];
    for (size_t k = 1; k < N / 2; ++k) {
      const float mag = std::abs(spec[k]);
      const double pw = double(mag) * mag;
      const int b = bandOf(k);
      if (b >= 0) F.band[t][b] += pw;
      if (barkOf[k] >= 0) F.bark[t][size_t(barkOf[k])] += float(pw);
      logm[k] = std::log1p(100.f * mag);
      const float d = std::max(0.f, logm[k] - prevLog[k]);
      if (b >= 0) { fl += d; ++nAll; }
      if (b == 0) { flL += d; ++nLow; }
      else if (b == 3) { flH += d; ++nHigh; }
      // chroma from tonal peaks only (local maxima >= 2x both neighbours): suppresses
      // noise (hats) and smeared kick sweeps
      if (pc[k] >= 0 && k + 1 < N / 2) {
        const float m0 = std::abs(spec[k - 1]), m2 = std::abs(spec[k + 1]);
        // local maximum standing well above its surroundings (+-6..10 bins)
        float ring = 0.f;
        int rn = 0;
        for (int o = 6; o <= 10; ++o) {
          if (k >= size_t(o)) { ring += std::abs(spec[k - o]); ++rn; }
          if (k + o < N / 2) { ring += std::abs(spec[k + o]); ++rn; }
        }
        ring = rn ? ring / rn : 0.f;
        if (mag >= m0 && mag >= m2 && mag > 4.f * ring) {
          // parabolic interpolation on log magnitude gives sub-bin peak frequency
          const double a = std::log(m0 + 1e-9), b = std::log(mag + 1e-9), c = std::log(m2 + 1e-9);
          const double den = a - 2 * b + c;
          const double delta = std::fabs(den) > 1e-12 ? 0.5 * (a - c) / den : 0.0;
          const double f = (double(k) + std::clamp(delta, -0.5, 0.5)) * binHz;
          const double midi = 69 + 12 * std::log2(f / 440.0);
          const double frac = midi - std::round(midi);
          if (std::fabs(frac) < 0.35) ch[((int(std::lround(midi)) % 12) + 12) % 12] += std::sqrt(mag);
        }
      }
      cs += k * binHz * mag; ms += mag;
      if (k * binHz > 100 && k * binHz < 10000) { logSum += std::log(pw + 1e-12); linSum += pw; ++cnt; }
    }
    F.lead[t] = leadFrame(spec.data(), N / 2, binHz, leadPk);
    std::swap(prevLog, logm);
    // per-band mean flux: broadband hats must not swamp the few low (kick) bins
    F.flux[t] = nAll ? fl / nAll : 0; F.fluxLow[t] = nLow ? flL / nLow : 0; F.fluxHigh[t] = nHigh ? flH / nHigh : 0;
    F.centroid[t] = ms > 1e-9 ? cs / ms : 0;
    F.flatness[t] = (cnt && linSum > 1e-12) ? std::exp(logSum / cnt) / (linSum / cnt) : 0;
  }
  return F;
}

// Fine low-band envelope (kick attack locator), hop = 32 frames.
static std::vector<double> lowOnsetFine(const PcmBuffer& p, size_t hop) {
  dsp::Biquad a, b;
  a.setLowpass(p.sampleRate, 130, 0.7071);
  b.setLowpass(p.sampleRate, 130, 0.7071);
  const size_t n = p.frames / hop + 1;
  std::vector<double> env(n, 0.0);
  double e = 0;
  const double rel = std::exp(-1.0 / (0.010 * p.sampleRate));
  for (size_t i = 0; i < p.frames; ++i) {
    const double x = 0.5 * (p.samples[i * 2] + p.samples[i * 2 + 1]);
    const double y = std::fabs(b.process(0, a.process(0, x)));
    e = y > e ? y : e * rel;
    env[i / hop] = std::max(env[i / hop], e);
  }
  std::vector<double> on(n, 0.0);
  for (size_t i = 1; i < n; ++i) {
    const double d = std::log(env[i] + 1e-4) - std::log(env[i - 1] + 1e-4);
    on[i] = d > 0 ? d : 0;
  }
  return on;
}

static std::vector<double> normalizeOnset(const std::vector<double>& o, size_t win) {
  std::vector<double> r(o.size(), 0.0);
  double acc = 0;
  std::vector<double> pre(o.size() + 1, 0.0);
  for (size_t i = 0; i < o.size(); ++i) pre[i + 1] = pre[i] + o[i];
  for (size_t i = 0; i < o.size(); ++i) {
    const size_t a = i > win ? i - win : 0, b = std::min(o.size(), i + win + 1);
    const double m = (pre[b] - pre[a]) / double(b - a);
    r[i] = std::max(0.0, o[i] - m);
    acc += r[i];
  }
  (void)acc;
  return r;
}

struct TempoHyp { double bpm, score; };
struct GridFit {
  double period = 0, phase = 0, bpm = 0, confidence = 0, groupDelayMs = 0, residualMs = NAN, inlierFrac = 0, driftMsPerMin = NAN;
  bool snapped = false, valid = false;
  std::vector<TempoHyp> hyps;
};

static GridFit fitGrid(const PcmBuffer& p, const Frames& F) {
  GridFit G;
  const double fs = p.sampleRate;
  std::vector<double> o = normalizeOnset(F.flux, size_t(F.fps));
  // weight low-band (kick) onsets: techno pulse lives there
  std::vector<double> oc(o.size());
  std::vector<double> oL = normalizeOnset(F.fluxLow, size_t(F.fps));
  for (size_t i = 0; i < o.size(); ++i) oc[i] = o[i] + 2.0 * oL[i];
  // autocorrelation
  const size_t maxLag = size_t(F.fps * 60.0 / 55.0) + 2;
  std::vector<double> ac(maxLag, 0.0);
  for (size_t l = 1; l < maxLag; ++l) {
    double s = 0;
    for (size_t i = l; i < oc.size(); ++i) s += oc[i] * oc[i - l];
    ac[l] = s;
  }
  std::vector<std::pair<double, double>> scores;
  for (double bpm = 60.0; bpm <= 200.0; bpm += 0.05) {
    const double lag = 60.0 * F.fps / bpm;
    double s = 0;
    for (int k = 1; k <= 4; ++k) s += interp(ac, lag * k) / k;
    const double prior = std::exp(-0.5 * std::pow(std::log2(bpm / 128.0) / 0.55, 2));
    scores.push_back({bpm, s * prior});
  }
  double best = 0, bestBpm = 0;
  for (auto& [b, s] : scores) if (s > best) { best = s; bestBpm = b; }
  if (best <= 0) return G;
  // hypotheses: local maxima, distinct by > 2 %
  std::vector<std::pair<double, double>> peaks;
  for (size_t i = 1; i + 1 < scores.size(); ++i)
    if (scores[i].second > scores[i - 1].second && scores[i].second >= scores[i + 1].second) peaks.push_back(scores[i]);
  std::sort(peaks.begin(), peaks.end(), [](auto& a, auto& b) { return a.second > b.second; });
  for (auto& pk : peaks) {
    bool distinct = true;
    for (auto& h : G.hyps) if (std::fabs(h.bpm - pk.first) / h.bpm < 0.02) distinct = false;
    if (distinct) G.hyps.push_back({pk.first, pk.second / best});
    if (G.hyps.size() >= 4) break;
  }
  // coarse period/phase search. Techno pulse = kick attacks: search on the fine
  // low-band attack envelope (max-filtered) when it carries energy, else on oc.
  const double P0 = 60.0 * fs / bestBpm;  // source frames per beat
  const size_t fh = 32;
  std::vector<double> fine = lowOnsetFine(p, fh);
  std::vector<double> fineAll = fine;
  double fineSum = 0;
  for (double x : fine) fineSum += x;
  const bool useFine = fineSum / double(fine.size()) > 1e-4;
  const std::vector<double>& env = useFine ? fine : oc;
  const double eh = useFine ? double(fh) : double(F.hop);
  std::vector<double> envS(env.size(), 0.0);
  for (size_t k = 0; k < env.size(); ++k)
    for (size_t j = k > 3 ? k - 3 : 0; j <= k + 3 && j < env.size(); ++j) envS[k] = std::max(envS[k], env[j]);
  double bestS = -1, bestP = P0, bestPh = 0;
  for (double rel = -0.012; rel <= 0.012 + 1e-12; rel += 0.0003) {
    const double P = P0 * (1 + rel);
    for (double ph = 0; ph < P; ph += eh * 2) {
      double s = 0;
      for (double x = ph; x < double(p.frames); x += P) {
        const size_t k = size_t(x / eh);
        if (k < envS.size()) s += envS[k];
      }
      if (s > bestS) { bestS = s; bestP = P; bestPh = ph; }
    }
  }
  // fine refinement: locate kick attacks near each predicted beat, robust linear fit
  double P = bestP, ph = bestPh;
  std::vector<double> nList, tList;
  for (int iter = 0; iter < 3; ++iter) {
    nList.clear(); tList.clear();
    const double win = std::min(0.04 * fs, P * 0.2);
    std::vector<double> strengths;
    int n0 = int(std::ceil(-ph / P));
    for (int n = n0;; ++n) {
      const double pred = ph + n * P;
      if (pred >= double(p.frames)) break;
      const int64_t a = int64_t((pred - win) / fh), b = int64_t((pred + win) / fh);
      double mx = 0; int64_t arg = -1;
      for (int64_t k = std::max<int64_t>(a, 1); k <= b && k < int64_t(fine.size()); ++k)
        if (fine[k] > mx) { mx = fine[k]; arg = k; }
      if (arg < 0) continue;
      strengths.push_back(mx);
      nList.push_back(n);
      tList.push_back(double(arg) * fh);
    }
    if (nList.size() < 8) break;
    // keep strong onsets only
    const double thr = 0.35 * median(strengths) + 1e-6;
    std::vector<double> nn, tt;
    for (size_t i = 0; i < nList.size(); ++i) if (strengths[i] >= thr) { nn.push_back(nList[i]); tt.push_back(tList[i]); }
    // trimmed least squares (reject |res| > 3 MAD)
    auto lsq = [](const std::vector<double>& x, const std::vector<double>& y, double& slope, double& icpt) {
      const double mx = mean(x), my = mean(y);
      double sxx = 0, sxy = 0;
      for (size_t i = 0; i < x.size(); ++i) { sxx += (x[i] - mx) * (x[i] - mx); sxy += (x[i] - mx) * (y[i] - my); }
      slope = sxx > 0 ? sxy / sxx : 0; icpt = my - slope * mx;
    };
    double sl, ic;
    lsq(nn, tt, sl, ic);
    std::vector<double> res;
    for (size_t i = 0; i < nn.size(); ++i) res.push_back(std::fabs(tt[i] - (ic + sl * nn[i])));
    const double mad = median(res) + 1.0;
    std::vector<double> n2, t2;
    for (size_t i = 0; i < nn.size(); ++i) if (res[i] < 3 * mad + 0.004 * fs) { n2.push_back(nn[i]); t2.push_back(tt[i]); }
    if (n2.size() < 8) break;
    lsq(n2, t2, sl, ic);
    if (sl > P * 0.97 && sl < P * 1.03) { P = sl; ph = ic; }
    nList = n2; tList = t2;
  }
  // snap near-integer BPM (common production practice), re-fit phase only
  double bpm = 60.0 * fs / P;
  if (std::fabs(bpm - std::round(bpm)) < 0.015) {
    const double Ps = 60.0 * fs / std::round(bpm);
    double s = 0;
    for (size_t i = 0; i < nList.size(); ++i) s += tList[i] - nList[i] * Ps;
    if (!nList.empty()) { ph = s / nList.size(); P = Ps; bpm = std::round(bpm); G.snapped = true; }
  }
  ph = std::fmod(ph, P);
  if (ph < 0) ph += P;
  G.period = P; G.phase = ph; G.bpm = bpm;
  // confidence: inliers within 25 ms among audible beats, residual spread, drift
  std::vector<double> res;
  int audible = 0, inl = 0;
  std::vector<double> rs, ns;
  const double win = 0.06 * fs;
  for (double x = ph; x < double(p.frames); x += P) {
    const int64_t a = int64_t((x - win) / fh), b = int64_t((x + win) / fh);
    double mx = 0; int64_t arg = -1;
    for (int64_t k = std::max<int64_t>(a, 1); k <= b && k < int64_t(fineAll.size()); ++k) if (fineAll[k] > mx) { mx = fineAll[k]; arg = k; }
    if (arg < 0 || mx < 0.05) continue;
    ++audible;
    const double r = double(arg) * fh - x;
    if (std::fabs(r) < 0.025 * fs) { ++inl; res.push_back(r); rs.push_back(r); ns.push_back(x); }
  }
  G.inlierFrac = audible ? double(inl) / audible : 0;
  if (res.size() > 4) {
    const double m = mean(res);
    double v = 0;
    for (double r : res) v += (r - m) * (r - m);
    G.residualMs = 1000.0 * std::sqrt(v / res.size()) / fs;
    // drift: slope of residual vs time
    const double mx = mean(ns), my = mean(rs);
    double sxx = 0, sxy = 0;
    for (size_t i = 0; i < ns.size(); ++i) { sxx += (ns[i] - mx) * (ns[i] - mx); sxy += (ns[i] - mx) * (rs[i] - my); }
    G.driftMsPerMin = sxx > 0 ? (sxy / sxx) * 60.0 * 1000.0 : 0;  // ms of offset per minute
  }
  const double spread = std::isfinite(G.residualMs) ? std::clamp(1.0 - (G.residualMs - 2.0) / 12.0, 0.0, 1.0) : 0;
  const double hypMargin = G.hyps.size() > 1 ? std::clamp(1.0 - G.hyps[1].score, 0.0, 1.0) : 1.0;
  G.confidence = std::clamp(G.inlierFrac * (0.6 + 0.4 * spread) * (0.8 + 0.2 * hypMargin), 0.0, 1.0);
  if (audible < 16) G.confidence *= 0.3;
  G.valid = P > 0 && audible >= 8;
  return G;
}

int main(int argc, char** argv) {
  if (argc >= 2 && !std::strcmp(argv[1], "--version")) { std::printf("%s (%s)\n", kVersion, kConfig); return 0; }
  if (argc < 2) { std::fprintf(stderr, "usage: submotif-analyze <file> [--max-seconds N]\n"); return 64; }
  double maxSec = 1800;
  bool userGrid = false;
  double ugFirst = 0, ugPeriod = 0, ugDown = 0;
  for (int i = 2; i + 1 < argc; ++i) if (!std::strcmp(argv[i], "--max-seconds")) maxSec = std::atof(argv[i + 1]);
  for (int i = 2; i + 3 < argc; ++i)
    if (!std::strcmp(argv[i], "--grid")) {
      userGrid = true;
      ugFirst = std::atof(argv[i + 1]); ugPeriod = std::atof(argv[i + 2]); ugDown = std::atof(argv[i + 3]);
      if (!(ugPeriod > 1000 && ugPeriod < 200000) || !std::isfinite(ugFirst) || !std::isfinite(ugDown)) {
        std::fprintf(stderr, "invalid --grid\n");
        return 64;
      }
    }

  std::string err;
  PcmBuffer* pcm = decodeFile(argv[1], err, maxSec);
  Json J;
  J.open('{');
  J.kv("schema", 1);
  J.kv("analyzer", kVersion);
  J.kv("config", kConfig);
  if (!pcm) {
    J.kv("status", "failed");
    J.kv("error", err);
    J.close('}');
    std::fwrite(J.s.data(), 1, J.s.size(), stdout);
    return 2;
  }
  const PcmBuffer& p = *pcm;
  const double fs = p.sampleRate;
  J.kv("status", "ok");
  J.key("decode"); J.open('{');
  J.kv("decoder", "miniaudio 0.11.26");
  J.kv("sample_rate", fs);
  J.kv("frames", double(p.frames), "%.0f");
  J.kv("source_channels", p.sourceChannels);
  J.kv("format", p.formatName);
  J.close('}');

  // ---- loudness / peaks
  const Loudness L = loudness(p);
  J.key("loudness"); J.open('{');
  if (std::isfinite(L.integrated)) J.kv("integrated_lufs", L.integrated, "%.2f"); else { J.key("integrated_lufs"); J.null(); J.kv("integrated_missing_reason", "below absolute gate"); }
  J.kv("sample_peak_dbfs", 20 * std::log10(std::max(L.samplePeak, 1e-10)), "%.2f");
  J.kv("true_peak_dbtp", 20 * std::log10(std::max(L.truePeak, 1e-10)), "%.2f");
  J.kv("true_peak_method", "4x windowed-sinc near peaks (approximation)");
  if (std::isfinite(L.lra)) J.kv("lra_lu", L.lra, "%.2f"); else { J.key("lra_lu"); J.null(); }
  J.close('}');

  // ---- stereo
  {
    double sl = 0, sr = 0, slr = 0, mid = 0, side = 0;
    for (size_t i = 0; i < p.frames; ++i) {
      const double l = p.samples[i * 2], r = p.samples[i * 2 + 1];
      sl += l * l; sr += r * r; slr += l * r;
      mid += 0.25 * (l + r) * (l + r); side += 0.25 * (l - r) * (l - r);
    }
    J.key("stereo"); J.open('{');
    if (sl > 1e-9 && sr > 1e-9) J.kv("correlation", slr / std::sqrt(sl * sr), "%.4f"); else { J.key("correlation"); J.null(); }
    J.kv("side_to_mid_db", db(side + 1e-20) - db(mid + 1e-20), "%.2f");
    J.kv("mono_loss_db", db(mid * 4 / 2 + 1e-20) - db((sl + sr) / 2 + 1e-20), "%.2f");
    J.kvb("source_mono", p.sourceChannels == 1);
    J.close('}');
  }

  // ---- STFT features
  const Frames F = stft(p);
  // ---- key (Krumhansl-Kessler)
  {
    static const double maj[12] = {6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88};
    static const double mnr[12] = {6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17};
    static const char* names[12] = {"C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"};
    static const int camMaj[12] = {8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1};
    static const int camMin[12] = {5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10};
    std::array<double, 12> c{};
    double salSum = 0; int salN = 0;
    for (size_t t = 0; t < F.n; ++t) {
      double s = 0, mx = 0;
      for (int k = 0; k < 12; ++k) { s += F.chroma[t][k]; mx = std::max(mx, double(F.chroma[t][k])); }
      if (s < 1e-3) continue;
      for (int k = 0; k < 12; ++k) c[k] += F.chroma[t][k] / s;
      salSum += mx / s; ++salN;
    }
    if (std::getenv("SM_DEBUG_CHROMA")) { for (int k = 0; k < 12; ++k) std::fprintf(stderr, "%s %.1f\n", names[k], c[k]); }
    auto corr = [&](const double* prof, int root) {
      double mc = 0, mp = 0;
      for (int k = 0; k < 12; ++k) { mc += c[k]; mp += prof[k]; }
      mc /= 12; mp /= 12;
      double num = 0, dc = 0, dp = 0;
      for (int k = 0; k < 12; ++k) {
        const double x = c[(k + root) % 12] - mc, y = prof[k] - mp;
        num += x * y; dc += x * x; dp += y * y;
      }
      return dc > 0 ? num / std::sqrt(dc * dp) : 0;
    };
    std::vector<std::pair<double, int>> ks;
    for (int r = 0; r < 12; ++r) { ks.push_back({corr(maj, r), r}); ks.push_back({corr(mnr, r), 12 + r}); }
    std::sort(ks.begin(), ks.end(), std::greater<>());
    J.key("key"); J.open('{');
    if (salN > 0) {
      const int k = ks[0].second;
      const bool minor = k >= 12;
      const int root = k % 12;
      const double conf = std::clamp((ks[0].first - ks[1].first) * 4.0, 0.0, 1.0) * std::clamp(ks[0].first * 1.5, 0.0, 1.0);
      J.kv("name", std::string(names[root]) + (minor ? "m" : ""));
      J.kv("camelot", std::to_string(minor ? camMin[root] : camMaj[root]) + (minor ? "A" : "B"));
      J.kv("correlation", ks[0].first, "%.4f");
      J.kv("confidence", conf, "%.3f");
      J.kv("tonal_salience", salSum / salN, "%.4f");
      J.key("alternatives"); J.open('[');
      for (int i = 1; i < 3; ++i) {
        J.sep(); J.open('{');
        const int kk = ks[i].second;
        J.kv("name", std::string(names[kk % 12]) + (kk >= 12 ? "m" : ""));
        J.kv("correlation", ks[i].first, "%.4f");
        J.close('}');
      }
      J.close(']');
    } else {
      J.key("name"); J.null();
      J.kv("missing_reason", "no tonal energy");
    }
    J.close('}');
  }

  // ---- grid
  GridFit G;
  if (userGrid) {
    G.period = ugPeriod;
    G.phase = std::fmod(ugFirst, ugPeriod);
    if (G.phase < 0) G.phase += ugPeriod;
    G.bpm = 60.0 * fs / ugPeriod;
    G.confidence = 1.0;
    G.inlierFrac = 1.0;
    G.valid = true;
  } else {
    G = fitGrid(p, F);
  }
  std::vector<double> beats;
  if (G.valid) for (double x = G.phase; x < double(p.frames); x += G.period) beats.push_back(x);
  const bool gridOk = G.valid && beats.size() >= 8;

  // per-beat band features (log power) and change
  const size_t nb = beats.size();
  std::vector<std::array<double, 4>> bf(nb);
  std::vector<double> kick(nb, 0), hats(nb, 0), beatRms(nb, 0);
  auto frameIdx = [&](double srcFrame) { return std::min(F.n - 1, size_t(std::max(0.0, srcFrame / double(F.hop)))); };
  for (size_t i = 0; i < nb; ++i) {
    const size_t a = frameIdx(beats[i]), b = std::max(a + 1, frameIdx(i + 1 < nb ? beats[i + 1] : beats[i] + G.period));
    std::array<double, 4> s{};
    double hh = 0;
    for (size_t t = a; t < b && t < F.n; ++t) { for (int k = 0; k < 4; ++k) s[k] += F.band[t][k]; hh += F.fluxHigh[t]; }
    for (int k = 0; k < 4; ++k) bf[i][k] = db(s[k] / double(b - a) + 1e-12);
    hats[i] = hh / double(b - a);
    // kick prominence: low onset at the beat vs mean of the beat interval
    double at = 0, mid = 0;
    for (size_t t = a; t < std::min(a + 3, F.n); ++t) at = std::max(at, F.fluxLow[t]);
    for (size_t t = a + 3; t < b && t < F.n; ++t) mid += F.fluxLow[t];
    mid /= std::max<size_t>(1, b - a - 3);
    kick[i] = at - mid;
    beatRms[i] = db((s[0] + s[1] + s[2] + s[3]) / double(b - a) + 1e-12);
  }
  // downbeat phase
  int barPhase = 0, phraseOffsetBars = 0;
  double downConf = 0;
  if (gridOk) {
    std::array<double, 4> sc{};
    std::array<int, 4> cnt{};
    for (size_t i = 1; i < nb; ++i) {
      double c = 0;
      for (int k = 0; k < 4; ++k) c += std::fabs(bf[i][k] - bf[i - 1][k]);
      c += 0.5 * std::max(0.0, kick[i] - kick[i - 1]);
      sc[i % 4] += c; cnt[i % 4]++;
    }
    // kick (re)entry after >= 2 beats of absence is strong downbeat evidence
    {
      const double kref = *std::max_element(kick.begin(), kick.end());
      std::array<double, 4> ent{};
      for (size_t i = 2; i < nb; ++i)
        if (kick[i] > 0.4 * kref && kick[i - 1] < 0.2 * kref && kick[i - 2] < 0.2 * kref) ent[i % 4] += 1.0;
      double tot = ent[0] + ent[1] + ent[2] + ent[3];
      if (tot > 0) {
        double avg = 0;
        for (int o = 0; o < 4; ++o) avg += sc[o] / std::max(1, cnt[o]);
        avg /= 4;
        for (int o = 0; o < 4; ++o) sc[o] += 3.0 * avg * (ent[o] / tot) * std::max(1, cnt[o]);
      }
    }
    for (int o = 0; o < 4; ++o) sc[o] /= std::max(1, cnt[o]);
    // first audible beat prior (DJ tracks usually start on a bar)
    const double loudest = *std::max_element(beatRms.begin(), beatRms.end());
    for (size_t i = 0; i < nb; ++i) if (beatRms[i] > loudest - 30) { sc[i % 4] *= 1.5; break; }
    int best = 0;
    for (int o = 1; o < 4; ++o) if (sc[o] > sc[best]) best = o;
    double second = 0;
    for (int o = 0; o < 4; ++o) if (o != best) second = std::max(second, sc[o]);
    barPhase = best;
    downConf = sc[best] > 0 ? std::clamp((sc[best] - second) / sc[best] * 3.0, 0.0, 1.0) : 0;
    if (userGrid) {  // user-specified downbeat overrides the estimate
      const long k = std::lround((ugDown - beats.front()) / G.period);
      barPhase = int(((k % 4) + 4) % 4);
      downConf = 1.0;
    }
  }
  // bars
  std::vector<double> barStart;  // source frames
  for (size_t i = size_t(barPhase); i < nb; i += 4) barStart.push_back(beats[i]);
  const size_t nbar = barStart.size();
  struct Bar { double rms, low, lowmid, mid, high, kick, hats, side, centroid; bool kickOn; };
  std::vector<Bar> bars(nbar);
  for (size_t b = 0; b < nbar; ++b) {
    const size_t i0 = size_t(barPhase) + b * 4;
    Bar& B = bars[b];
    double r = 0, lo = 0, lm = 0, md = 0, hi = 0, k = 0, h = 0;
    int c = 0;
    for (size_t i = i0; i < std::min(nb, i0 + 4); ++i, ++c) {
      r += std::pow(10, beatRms[i] / 10); lo += std::pow(10, bf[i][0] / 10); lm += std::pow(10, bf[i][1] / 10);
      md += std::pow(10, bf[i][2] / 10); hi += std::pow(10, bf[i][3] / 10); k += kick[i]; h += hats[i];
    }
    c = std::max(c, 1);
    B.rms = db(r / c); B.low = db(lo / c); B.lowmid = db(lm / c); B.mid = db(md / c); B.high = db(hi / c);
    B.kick = k / c; B.hats = h / c;
    const size_t a = size_t(barStart[b]), e = std::min<size_t>(p.frames, size_t(b + 1 < nbar ? barStart[b + 1] : barStart[b] + 4 * G.period));
    double mp = 0, sp = 0;
    for (size_t s = a; s < e; s += 4) {
      const double l = p.samples[s * 2], rr = p.samples[s * 2 + 1];
      mp += (l + rr) * (l + rr); sp += (l - rr) * (l - rr);
    }
    B.side = db(sp + 1e-12) - db(mp + 1e-12);
    double cs = 0; int cn = 0;
    for (size_t t = frameIdx(barStart[b]); t < frameIdx(double(e)) && t < F.n; ++t) { cs += F.centroid[t]; ++cn; }
    B.centroid = cn ? cs / cn : 0;
  }
  // kick presence: low band near track's loud low level AND clear attack
  {
    std::vector<double> lows, ks;
    for (auto& B : bars) { lows.push_back(B.low); ks.push_back(B.kick); }
    const double lowRef = lows.empty() ? 0 : *std::max_element(lows.begin(), lows.end());
    const double kRef = ks.empty() ? 0 : *std::max_element(ks.begin(), ks.end());
    for (auto& B : bars) B.kickOn = B.low > lowRef - 12 && B.kick > 0.25 * kRef;
  }
  // phrase offset: bar index mod 8 where kick changes / novelty concentrate
  std::vector<double> nov(nbar, 0.0);
  if (nbar >= 8) {
    // z-normalised descriptors
    const int D = 8;
    std::vector<std::array<double, D>> z(nbar);
    for (size_t b = 0; b < nbar; ++b) z[b] = {bars[b].rms, bars[b].low, bars[b].lowmid, bars[b].mid, bars[b].high, bars[b].kick * 10, bars[b].hats * 5, bars[b].side};
    for (int d = 0; d < D; ++d) {
      double m = 0, v = 0;
      for (auto& x : z) m += x[d];
      m /= nbar;
      for (auto& x : z) v += (x[d] - m) * (x[d] - m);
      const double sd = std::sqrt(v / nbar) + 1e-6;
      for (auto& x : z) x[d] = (x[d] - m) / sd;
    }
    const int w = 4;
    for (size_t b = 1; b < nbar; ++b) {
      std::array<double, D> m1{}, m2{};
      int c1 = 0, c2 = 0;
      for (int k = 1; k <= w; ++k) if (b >= size_t(k)) { for (int d = 0; d < D; ++d) m1[d] += z[b - k][d]; ++c1; }
      for (int k = 0; k < w; ++k) if (b + k < nbar) { for (int d = 0; d < D; ++d) m2[d] += z[b + k][d]; ++c2; }
      double dist = 0;
      for (int d = 0; d < D; ++d) dist += std::pow(m1[d] / c1 - m2[d] / c2, 2);
      nov[b] = std::sqrt(dist);
    }
    std::array<double, 8> ph{};
    for (size_t b = 0; b < nbar; ++b) ph[b % 8] += nov[b];
    phraseOffsetBars = int(std::max_element(ph.begin(), ph.end()) - ph.begin());
  }
  // ---- groove (SPECIFICATIONS/GROOVE_INTELLIGENCE.md): 16-step accents per bar (low / high band),
  // syncopation proxy, onset density, microtiming, critical-band spectra and bar recurrence.
  // Activity proxies from onset envelopes, not identified instruments.
  std::vector<std::array<float, 16>> accL(nbar), accH(nbar);
  std::vector<double> syncop(nbar, 0.0), dens(nbar, 0.0);
  std::vector<std::array<float, 24>> barBark(nbar);
  // per-bar pitch-class profile (mean of the per-frame tonal-peak chroma, each frame normalised to sum 1) and the share of the
  // bar's frames that had any tonal peak at all: the host judges key on the overlapping bars, not the whole-track label
  std::vector<std::array<float, 12>> barChroma(nbar);
  std::vector<double> barTonal(nbar, 0.0);
  // lead/vocal-like activity (leadFrame) consolidated over time — gaps up to 50 ms closed (vibrato, consonants), runs under
  // 80 ms dropped — then one bit per 16th of the bar (set when at least half of the slot's frames are on)
  std::vector<int> barLead(nbar, 0);
  std::vector<char> leadOn(F.n, 0);
  for (size_t t = 0; t < F.n; ++t) leadOn[t] = F.lead[t] > 0.f;
  for (size_t t = 0; t < F.n;) {
    if (leadOn[t]) { ++t; continue; }
    size_t e = t; while (e < F.n && !leadOn[e]) ++e;
    if (t > 0 && e < F.n && e - t <= 5) for (size_t u = t; u < e; ++u) leadOn[u] = 1;
    t = e;
  }
  for (size_t t = 0; t < F.n;) {
    if (!leadOn[t]) { ++t; continue; }
    size_t e = t; while (e < F.n && leadOn[e]) ++e;
    if (e - t < 8) for (size_t u = t; u < e; ++u) leadOn[u] = 0;
    t = e;
  }
  std::vector<double> mtEven, mtOdd, mtLowRef;  // high-band offsets; low-band quarter offsets = analysis-bias reference
  {
    const std::vector<double> nL = normalizeOnset(F.fluxLow, size_t(F.fps)), nH = normalizeOnset(F.fluxHigh, size_t(F.fps));
    auto pct = [](std::vector<double> v, double q) { if (v.empty()) return 1.0; std::sort(v.begin(), v.end()); return std::max(1e-9, v[size_t(q * (v.size() - 1))]); };
    const double refL = pct(nL, 0.995), refH = pct(nH, 0.995);
    static const int w[16] = {0, -4, -3, -4, -2, -4, -3, -4, -1, -4, -3, -4, -2, -4, -3, -4};  // metrical weights (4/4, 16ths)
    const int win = std::max(1, int(std::lround(0.020 * F.fps)));       // ±20 ms accent window
    const int mwin = std::max(2, int(std::lround(0.040 * F.fps)));      // ±40 ms microtiming search
    for (size_t b = 0; b < nbar; ++b) {
      const double a = barStart[b], len = (b + 1 < nbar ? barStart[b + 1] : barStart[b] + 4 * G.period) - a;
      int events = 0;
      std::array<bool, 16> on{};
      for (int st = 0; st < 16; ++st) {
        const double tf = (a + len * st / 16.0) / double(F.hop);
        const long c = std::lround(tf);
        double mL = 0, mH = 0; long arg = c, argL = c; double best = -1, bestL = -1;
        for (long f = c - mwin; f <= c + mwin; ++f) {
          if (f < 0 || f >= long(F.n)) continue;
          if (std::labs(f - c) <= win) { mL = std::max(mL, nL[size_t(f)]); mH = std::max(mH, nH[size_t(f)]); }
          if (nH[size_t(f)] > best) { best = nH[size_t(f)]; arg = f; }
          if (nL[size_t(f)] > bestL) { bestL = nL[size_t(f)]; argL = f; }
        }
        if (st % 4 == 0 && bestL > 0.3 * refL) mtLowRef.push_back((double(argL) - tf) * 1000.0 / F.fps);
        accL[b][size_t(st)] = float(std::clamp(mL / refL, 0.0, 1.0));
        accH[b][size_t(st)] = float(std::clamp(mH / refH, 0.0, 1.0));
        on[size_t(st)] = accL[b][size_t(st)] > 0.3f || accH[b][size_t(st)] > 0.3f;
        events += on[size_t(st)];
        if (best > 0.3 * refH) {
          const double ms = (double(arg) - tf) * 1000.0 / F.fps;
          (st % 2 ? mtOdd : mtEven).push_back(ms);
        }
      }
      dens[b] = events / 4.0;
      // syncopation (Longuet-Higgins & Lee style): an event followed by silence on a stronger position
      double sy = 0;
      for (int st = 0; st < 16; ++st) {
        if (!on[size_t(st)]) continue;
        for (int r = st + 1; r < 16; ++r) if (w[r] > w[st]) { if (!on[size_t(r)]) sy += w[r] - w[st]; break; }
      }
      syncop[b] = sy / 16.0;
      // critical-band spectrum of the bar (dB)
      std::array<double, 24> acc{};
      size_t cnt = 0;
      for (size_t t = frameIdx(a); t < frameIdx(a + len) && t < F.n; ++t, ++cnt) for (int z = 0; z < 24; ++z) acc[size_t(z)] += F.bark[t][size_t(z)];
      for (int z = 0; z < 24; ++z) barBark[b][size_t(z)] = float(db(acc[size_t(z)] / double(std::max<size_t>(cnt, 1)) + 1e-12));
      {
        std::array<double, 12> ca{};
        size_t used = 0, all = 0;
        for (size_t t = frameIdx(a); t < frameIdx(a + len) && t < F.n; ++t, ++all) {
          double sum = 0;
          for (int k = 0; k < 12; ++k) sum += F.chroma[t][size_t(k)];
          if (sum < 1e-3) continue;
          for (int k = 0; k < 12; ++k) ca[size_t(k)] += F.chroma[t][size_t(k)] / sum;
          ++used;
        }
        for (int k = 0; k < 12; ++k) barChroma[b][size_t(k)] = used ? float(ca[size_t(k)] / double(used)) : 0.f;
        barTonal[b] = all ? double(used) / double(all) : 0.0;
        for (int st = 0; st < 16; ++st) {
          const size_t f0 = frameIdx(a + len * st / 16.0), f1 = std::max(f0 + 1, frameIdx(a + len * (st + 1) / 16.0));
          size_t on = 0, cnt = 0;
          for (size_t t = f0; t < f1 && t < F.n; ++t, ++cnt) on += leadOn[t];
          if (cnt && 2 * on >= cnt) barLead[b] |= 1 << st;
        }
      }
    }
  }
  // track summary over kick bars (the groove proper); all bars if none
  std::array<double, 16> patL{}, patH{};
  double meanSync = 0, densL = 0, densH = 0, mtMean = NAN, mtSd = NAN, swingMs = NAN;
  std::array<double, 5> recurrence{};
  const int lags[5] = {1, 2, 4, 8, 16};
  {
    std::vector<size_t> use;
    for (size_t b = 0; b < nbar; ++b) if (bars[b].kickOn) use.push_back(b);
    if (use.empty()) for (size_t b = 0; b < nbar; ++b) use.push_back(b);
    for (int st = 0; st < 16 && !use.empty(); ++st) {
      std::vector<double> vl, vh;
      for (size_t b : use) { vl.push_back(accL[b][size_t(st)]); vh.push_back(accH[b][size_t(st)]); }
      std::nth_element(vl.begin(), vl.begin() + vl.size() / 2, vl.end()); patL[size_t(st)] = vl[vl.size() / 2];
      std::nth_element(vh.begin(), vh.begin() + vh.size() / 2, vh.end()); patH[size_t(st)] = vh[vh.size() / 2];
    }
    // summary patterns are relative accent shapes (strongest step = 1)
    for (auto* pat : {&patL, &patH}) {
      const double mx = *std::max_element(pat->begin(), pat->end());
      if (mx > 1e-9) for (double& x : *pat) x /= mx;
    }
    for (size_t b : use) {
      meanSync += syncop[b];
      for (int st = 0; st < 16; ++st) { densL += accL[b][size_t(st)] > 0.3f; densH += accH[b][size_t(st)] > 0.3f; }
    }
    if (!use.empty()) { meanSync /= use.size(); densL /= 4.0 * use.size(); densH /= 4.0 * use.size(); }
    // remove the analysis-window onset bias, measured identically on the low-band (kick) quarters
    if (mtLowRef.size() >= 8) {
      std::nth_element(mtLowRef.begin(), mtLowRef.begin() + mtLowRef.size() / 2, mtLowRef.end());
      const double ref = mtLowRef[mtLowRef.size() / 2];
      for (double& x : mtEven) x -= ref;
      for (double& x : mtOdd) x -= ref;
    }
    std::vector<double> all(mtEven); all.insert(all.end(), mtOdd.begin(), mtOdd.end());
    if (all.size() >= 8) {
      double m = 0; for (double x : all) m += x; m /= all.size();
      double v = 0; for (double x : all) v += (x - m) * (x - m);
      mtMean = m; mtSd = std::sqrt(v / all.size());
      if (mtOdd.size() >= 4 && mtEven.size() >= 4) {
        double mo = 0, me = 0; for (double x : mtOdd) mo += x; for (double x : mtEven) me += x;
        swingMs = mo / mtOdd.size() - me / mtEven.size();
      }
    }
    // recurrence: mean cosine similarity of bar descriptors (accents + z-scored Bark spectrum) at lag L
    std::vector<std::vector<double>> desc(nbar);
    std::array<double, 24> zm{}, zs{};
    for (size_t b = 0; b < nbar; ++b) for (int z = 0; z < 24; ++z) zm[size_t(z)] += barBark[b][size_t(z)];
    for (int z = 0; z < 24; ++z) zm[size_t(z)] /= std::max<size_t>(nbar, 1);
    for (size_t b = 0; b < nbar; ++b) for (int z = 0; z < 24; ++z) zs[size_t(z)] += std::pow(barBark[b][size_t(z)] - zm[size_t(z)], 2);
    for (int z = 0; z < 24; ++z) zs[size_t(z)] = std::sqrt(zs[size_t(z)] / std::max<size_t>(nbar, 1)) + 1e-6;
    for (size_t b = 0; b < nbar; ++b) {
      for (int st = 0; st < 16; ++st) { desc[b].push_back(accL[b][size_t(st)]); desc[b].push_back(accH[b][size_t(st)]); }
      for (int z = 0; z < 24; ++z) desc[b].push_back(0.25 * (barBark[b][size_t(z)] - zm[size_t(z)]) / zs[size_t(z)]);
    }
    auto cosv = [](const std::vector<double>& x, const std::vector<double>& y) {
      double d = 0, a = 0, c = 0; for (size_t i = 0; i < x.size(); ++i) { d += x[i] * y[i]; a += x[i] * x[i]; c += y[i] * y[i]; }
      return (a > 1e-12 && c > 1e-12) ? d / std::sqrt(a * c) : 0.0; };
    for (int li = 0; li < 5; ++li) {
      double sum = 0; size_t n = 0;
      for (size_t b = 0; b + size_t(lags[li]) < nbar; ++b) { sum += cosv(desc[b], desc[b + size_t(lags[li])]); ++n; }
      recurrence[size_t(li)] = n ? sum / n : NAN;
    }
  }

  // structure segmentation: novelty peaks snapped to phrase grid, min 8 bars apart
  std::vector<size_t> bounds = {0};
  if (nbar >= 16) {
    const double m = mean(nov);
    double sd = 0;
    for (double x : nov) sd += (x - m) * (x - m);
    sd = std::sqrt(sd / nbar);
    std::vector<std::pair<double, size_t>> cand;
    for (size_t b = 2; b + 2 < nbar; ++b) {
      if (nov[b] < nov[b - 1] || nov[b] < nov[b + 1]) continue;
      const int rel = int((b + 8 - size_t(phraseOffsetBars)) % 8);
      const double w = rel == 0 ? 1.5 : (rel % 4 == 0 ? 1.15 : 0.6);
      const double s = nov[b] * w;
      if (s > m + 0.5 * sd) cand.push_back({s, b});
    }
    std::sort(cand.begin(), cand.end(), std::greater<>());
    for (auto& [s, b] : cand) {
      bool ok = b >= 8 && b + 8 <= nbar;
      for (size_t x : bounds) if ((b > x ? b - x : x - b) < 8) ok = false;
      if (ok) bounds.push_back(b);
    }
    std::sort(bounds.begin(), bounds.end());
  }
  struct Seg { size_t a, b; std::string label; double energy, kickRatio, slope, fullness; };
  std::vector<Seg> segs;
  double maxSegEnergy = -200;
  for (size_t i = 0; i < bounds.size() && nbar > 0; ++i) {
    Seg s{bounds[i], i + 1 < bounds.size() ? bounds[i + 1] : nbar, "unknown", 0, 0, 0, 0};
    double e = 0, fu = 0; int k = 0;
    for (size_t b = s.a; b < s.b; ++b) {
      e += std::pow(10, bars[b].rms / 10); k += bars[b].kickOn;
      fu += std::pow(10, bars[b].lowmid / 10) + std::pow(10, bars[b].mid / 10);  // bass/claps/synths, not kick
    }
    s.fullness = db(fu / double(s.b - s.a));
    s.energy = db(e / double(s.b - s.a));
    s.kickRatio = double(k) / double(s.b - s.a);
    const size_t h = (s.b - s.a) / 2;
    if (h > 0) {
      double e1 = 0, e2 = 0;
      for (size_t b = s.a; b < s.a + h; ++b) e1 += bars[b].rms;
      for (size_t b = s.a + h; b < s.b; ++b) e2 += bars[b].rms;
      s.slope = e2 / double(s.b - s.a - h) - e1 / double(h);
    }
    maxSegEnergy = std::max(maxSegEnergy, s.energy);
    segs.push_back(s);
  }
  double maxFull = -200;
  for (auto& sg : segs) if (sg.kickRatio >= 0.35) maxFull = std::max(maxFull, sg.fullness);
  for (size_t i = 0; i < segs.size(); ++i) {
    Seg& s = segs[i];
    const bool first = i == 0, last = i + 1 == segs.size();
    const bool sparse = s.energy < maxSegEnergy - 2.0 || s.kickRatio < 0.7 || s.fullness < maxFull - 4.0;
    if (s.kickRatio < 0.35 && !first && !last) s.label = s.slope > 2.0 ? "build" : "breakdown";
    else if (first && sparse && segs.size() > 1) s.label = "intro";
    else if (last && sparse && segs.size() > 1) s.label = "outro";
    else if (s.kickRatio < 0.35) s.label = "texture";
    else s.label = s.energy >= maxSegEnergy - 1.5 ? "core" : "stable_groove";
  }

  // ---- emit grid
  J.key("grid"); J.open('{');
  if (gridOk) {
    J.kv("status", userGrid ? "user_verified" : "estimated");
    J.kv("method", userGrid ? "user correction" : "onset-autocorrelation + kick-attack robust linear fit (constant tempo)");
    J.kv("bpm", G.bpm, "%.4f");
    J.kv("frames_per_beat", G.period, "%.6f");
    J.kv("first_beat_frame", beats.front(), "%.3f");
    J.kv("confidence", G.confidence, "%.3f");
    J.kv("downbeat_confidence", downConf, "%.3f");
    J.kv("inlier_fraction", G.inlierFrac, "%.3f");
    J.kv("residual_ms", G.residualMs, "%.3f");
    J.kv("marker_convention", "low-band attack envelope peak (synthetic fixtures: ~1.5 ms after onset)");
    J.kv("drift_ms_per_min", G.driftMsPerMin, "%.3f");
    J.kvb("bpm_snapped_integer", G.snapped);
    J.kv("bar_phase", barPhase);
    J.kv("phrase_offset_bars", phraseOffsetBars);
    J.kv("beats_per_bar", 4);
    J.arr("beats", beats, "%.3f");
    std::vector<int> bib(nb);
    for (size_t i = 0; i < nb; ++i) bib[i] = int((i + 4 - size_t(barPhase) % 4) % 4);
    J.arr("beat_in_bar", bib, "%.0f");
  } else {
    J.kv("status", "unknown");
    J.kv("missing_reason", "insufficient periodic onsets for a reliable grid");
    J.kv("confidence", 0);
  }
  J.key("tempo_hypotheses"); J.open('[');
  for (auto& h : G.hyps) { J.sep(); J.open('{'); J.kv("bpm", h.bpm, "%.2f"); J.kv("score", h.score, "%.3f"); J.close('}'); }
  J.close(']');
  J.close('}');

  // ---- bars
  J.key("bars"); J.open('{');
  {
    std::vector<double> st, rms, lo, lm, md, hi, kk, hh, sd, ce, nv;
    std::vector<int> ko;
    for (size_t b = 0; b < nbar; ++b) {
      st.push_back(barStart[b]); rms.push_back(bars[b].rms); lo.push_back(bars[b].low); lm.push_back(bars[b].lowmid);
      md.push_back(bars[b].mid); hi.push_back(bars[b].high); kk.push_back(bars[b].kick); hh.push_back(bars[b].hats);
      sd.push_back(bars[b].side); ce.push_back(bars[b].centroid); nv.push_back(nov[b]); ko.push_back(bars[b].kickOn);
    }
    J.arr("start_frame", st, "%.3f");
    J.arr("rms_db", rms, "%.2f"); J.arr("low_db", lo, "%.2f"); J.arr("lowmid_db", lm, "%.2f");
    J.arr("mid_db", md, "%.2f"); J.arr("high_db", hi, "%.2f"); J.arr("kick_prominence", kk, "%.3f");
    J.arr("hat_activity", hh, "%.3f"); J.arr("side_to_mid_db", sd, "%.2f"); J.arr("centroid_hz", ce, "%.0f");
    J.arr("novelty", nv, "%.3f"); J.arr("kick_on", ko, "%.0f");
    J.arr("syncopation", syncop, "%.3f"); J.arr("onsets_per_beat", dens, "%.2f");
    auto rows = [&](const char* k, auto& m) {
      J.key(k); J.open('[');
      for (auto& row : m) { J.sep(); J.open('['); for (auto x : row) J.num(double(x), "%.2f"); J.close(']'); }
      J.close(']');
    };
    rows("accent_low", accL); rows("accent_high", accH);
    J.key("bark_db"); J.open('[');
    for (auto& row : barBark) { J.sep(); J.open('['); for (auto x : row) J.num(double(x), "%.1f"); J.close(']'); }
    J.close(']');
    J.key("chroma"); J.open('[');
    for (auto& row : barChroma) { J.sep(); J.open('['); for (auto x : row) J.num(double(x), "%.3f"); J.close(']'); }
    J.close(']');
    J.arr("tonal_share", barTonal, "%.3f");
    J.arr("lead_mask", barLead, "%.0f");
  }
  J.close('}');

  // ---- groove summary
  J.key("groove"); J.open('{');
  J.kv("method", "onset-envelope accents on a 16-step bar grid (low <150 Hz / high >3 kHz), Longuet-Higgins-style syncopation, Bark-band recurrence; activity proxies; microtiming resolution about ±5 ms (10 ms hop), bias-corrected against low-band onsets");
  J.arr("low_pattern", std::vector<double>(patL.begin(), patL.end()), "%.2f");
  J.arr("high_pattern", std::vector<double>(patH.begin(), patH.end()), "%.2f");
  J.kv("syncopation", meanSync, "%.3f");
  J.kv("low_onsets_per_beat", densL, "%.2f"); J.kv("high_onsets_per_beat", densH, "%.2f");
  J.kv("microtiming_mean_ms", mtMean, "%.2f"); J.kv("microtiming_sd_ms", mtSd, "%.2f"); J.kv("swing_ms", swingMs, "%.2f");
  J.arr("recurrence_lags_bars", std::vector<int>(lags, lags + 5), "%.0f");
  J.arr("recurrence", std::vector<double>(recurrence.begin(), recurrence.end()), "%.3f");
  J.arr("bark_edges_hz", std::vector<double>(kBarkEdges, kBarkEdges + 25), "%.0f");
  J.close('}');

  // ---- structure
  auto barFrame = [&](size_t b) { return b < nbar ? barStart[b] : double(p.frames); };
  J.key("structure"); J.open('{');
  J.kv("method", "bar-descriptor novelty, phrase-snapped, heuristic labels");
  J.key("segments"); J.open('[');
  for (auto& s : segs) {
    J.sep(); J.open('{');
    J.kv("start_bar", double(s.a), "%.0f"); J.kv("end_bar", double(s.b), "%.0f");
    J.kv("start_frame", barFrame(s.a), "%.3f"); J.kv("end_frame", barFrame(s.b), "%.3f");
    J.kv("label", s.label); J.kv("energy_db", s.energy, "%.2f"); J.kv("fullness_db", s.fullness, "%.2f"); J.kv("kick_ratio", s.kickRatio, "%.2f");
    J.close('}');
  }
  J.close(']');
  // events: kick enter/exit (stable for >= 2 bars)
  struct Ev { std::string kind; size_t bar; double score; };
  std::vector<Ev> evs;
  for (size_t b = 1; b + 1 < nbar; ++b) {
    if (!bars[b - 1].kickOn && bars[b].kickOn && bars[b + 1].kickOn) evs.push_back({"kick_enter", b, std::min(1.0, bars[b].kick * 2)});
    if (bars[b - 1].kickOn && !bars[b].kickOn && !bars[b + 1].kickOn) evs.push_back({"kick_exit", b, 0.7});
  }
  for (size_t i = 1; i < segs.size(); ++i) evs.push_back({"boundary", segs[i].a, std::min(1.0, nov[segs[i].a] / 4.0)});
  J.key("events"); J.open('[');
  for (auto& e : evs) {
    J.sep(); J.open('{'); J.kv("kind", e.kind); J.kv("bar", double(e.bar), "%.0f"); J.kv("frame", barFrame(e.bar), "%.3f");
    J.kv("score", e.score, "%.3f"); J.close('}');
  }
  J.close(']');
  J.close('}');

  // ---- cues (role-specific candidates; algorithmic origin, never protected)
  struct Cue { std::string role; size_t bar; double score; std::string why; };
  std::vector<Cue> cues;
  if (nbar >= 8) {
    size_t firstAudible = 0;
    const double loud = *std::max_element(beatRms.begin(), beatRms.end());
    for (size_t b = 0; b < nbar; ++b) if (bars[b].rms > loud - 25) { firstAudible = b; break; }
    cues.push_back({"entry", firstAudible, segs.size() && segs[0].label == "intro" ? 0.9 : 0.6, "first audible bar"});
    for (auto& e : evs) if (e.kind == "kick_enter") cues.push_back({"bass_exchange", e.bar, 0.7, "kick enters"});
    for (size_t i = 0; i < segs.size(); ++i) {
      const auto& s = segs[i];
      if (s.label == "breakdown" || s.label == "build") cues.push_back({"bridge", s.a, 0.7, s.label + " starts"});
      if ((s.label == "core" || s.label == "stable_groove") && i > 0 && (segs[i - 1].label == "breakdown" || segs[i - 1].label == "build"))
        cues.push_back({"release", s.a, 0.8, "groove returns after " + segs[i - 1].label});
      if (s.label == "outro") cues.push_back({"exit", s.a, 0.9, "outro starts"});
      if (s.label == "intro" && s.b - s.a >= 8) {
        cues.push_back({"loop_in", s.a, 0.5, "intro loop candidate (unverified)"});
        cues.push_back({"loop_out", s.a + 8, 0.5, "8-bar loop end (unverified)"});
      }
    }
    bool hasExit = false;
    for (auto& c : cues) if (c.role == "exit") hasExit = true;
    if (!hasExit) {
      size_t b = nbar > 32 ? nbar - 32 : 0;
      while (b > 0 && (b + 8 - size_t(phraseOffsetBars)) % 8 != 0) --b;
      cues.push_back({"exit", b, 0.5, "32 bars before end (phrase-aligned)"});
    }
    // percussion entry: hats rise at a boundary
    for (size_t i = 1; i < segs.size(); ++i) {
      const size_t b = segs[i].a;
      if (b >= 1 && bars[b].hats > bars[b - 1].hats * 1.5 && bars[b].hats > 0.05) cues.push_back({"percussion_entry", b, 0.6, "hi-hat activity rises"});
    }
    // emergency: any phrase start in the core (technical option only)
    for (size_t b = size_t(phraseOffsetBars); b < nbar; b += 16) cues.push_back({"emergency", b, 0.2, "phrase start (technical option, not curated)"});
  }
  J.key("cues"); J.open('[');
  for (size_t i = 0; i < cues.size(); ++i) {
    const auto& c = cues[i];
    J.sep(); J.open('{');
    J.kv("id", "c" + std::to_string(i)); J.kv("role", c.role); J.kv("bar", double(c.bar), "%.0f");
    J.kv("frame", barFrame(c.bar), "%.3f"); J.kv("score", c.score, "%.3f"); J.kv("reason", c.why);
    J.close('}');
  }
  J.close(']');

  // ---- passages: entry->exit candidate pairs (12-32), overlapping allowed
  J.key("passages"); J.open('[');
  {
    std::vector<size_t> starts, ends;
    for (auto& c : cues) {
      if (c.role == "entry" || c.role == "release" || c.role == "bass_exchange") starts.push_back(c.bar);
      if (c.role == "exit" || c.role == "bridge") ends.push_back(c.bar);
    }
    ends.push_back(nbar);
    std::sort(starts.begin(), starts.end()); starts.erase(std::unique(starts.begin(), starts.end()), starts.end());
    std::sort(ends.begin(), ends.end()); ends.erase(std::unique(ends.begin(), ends.end()), ends.end());
    int count = 0;
    for (size_t s : starts) {
      for (size_t e : ends) {
        if (e <= s + 16 || count >= 32) continue;
        double en = 0, lowShare = 0, hatsA = 0, side = 0; int k = 0;
        for (size_t b = s; b < e; ++b) { en += std::pow(10, bars[b].rms / 10); k += bars[b].kickOn; lowShare += bars[b].low - bars[b].rms; hatsA += bars[b].hats; side += bars[b].side; }
        const double n = double(e - s);
        J.sep(); J.open('{');
        J.kv("id", "p" + std::to_string(count));
        J.kv("start_bar", double(s), "%.0f"); J.kv("end_bar", double(e), "%.0f");
        J.kv("start_frame", barFrame(s), "%.3f"); J.kv("end_frame", barFrame(e), "%.3f");
        J.kv("bars", n, "%.0f");
        J.kv("energy_db", db(en / n), "%.2f");
        J.kv("start_energy_db", bars[s].rms, "%.2f");
        J.kv("end_energy_db", bars[e - 1].rms, "%.2f");
        J.kv("kick_ratio", k / n, "%.3f");
        J.key("roles"); J.open('{');
        J.kv("foundation", std::clamp((lowShare / n + 12) / 12, 0.0, 1.0), "%.3f");
        J.kv("percussion", std::clamp(hatsA / n * 4, 0.0, 1.0), "%.3f");
        J.kv("texture", std::clamp((side / n + 20) / 20, 0.0, 1.0), "%.3f");
        J.close('}');
        J.close('}');
        ++count;
      }
    }
  }
  J.close(']');

  // ---- track-level spectral summary
  {
    std::vector<double> cen, fl;
    double tot[4] = {0, 0, 0, 0};
    for (size_t t = 0; t < F.n; ++t) {
      double s = 0;
      for (int k = 0; k < 4; ++k) { s += F.band[t][k]; tot[k] += F.band[t][k]; }
      if (s > 1e-6) { cen.push_back(F.centroid[t]); fl.push_back(F.flatness[t]); }
    }
    const double all = tot[0] + tot[1] + tot[2] + tot[3] + 1e-20;
    J.key("spectral"); J.open('{');
    J.kv("centroid_hz", median(cen), "%.0f");
    J.kv("flatness", median(fl), "%.4f");
    J.kv("low_share", tot[0] / all, "%.4f"); J.kv("lowmid_share", tot[1] / all, "%.4f");
    J.kv("mid_share", tot[2] / all, "%.4f"); J.kv("high_share", tot[3] / all, "%.4f");
    J.close('}');
  }

  // ---- waveform overview: 150 bins/s, per bin peak + low/mid/high RMS as u8
  {
    const size_t fpb = std::max<size_t>(1, size_t(std::lround(fs / 150.0)));
    const size_t nbins = (p.frames + fpb - 1) / fpb;
    std::vector<uint8_t> pk(nbins), lo(nbins), mi(nbins), hi(nbins);
    dsp::Biquad lp1, lp2, hp1, hp2;
    lp1.setLowpass(fs, 200, 0.7071); lp2.setLowpass(fs, 200, 0.7071);
    hp1.setHighpass(fs, 2500, 0.7071); hp2.setHighpass(fs, 2500, 0.7071);
    for (size_t b = 0; b < nbins; ++b) {
      double mx = 0, sl = 0, sm = 0, sh = 0;
      const size_t a = b * fpb, e = std::min<size_t>(p.frames, a + fpb);
      for (size_t i = a; i < e; ++i) {
        const double l = p.samples[i * 2], r = p.samples[i * 2 + 1];
        mx = std::max({mx, std::fabs(l), std::fabs(r)});
        const double m = 0.5 * (l + r);
        const double yl = lp2.process(0, lp1.process(0, m)), yh = hp2.process(0, hp1.process(0, m)), ym = m - yl - yh;
        sl += yl * yl; sm += ym * ym; sh += yh * yh;
      }
      const double n = double(e - a);
      auto q = [](double v) { return uint8_t(std::clamp(std::sqrt(std::clamp(v, 0.0, 1.0)) * 255.0, 0.0, 255.0)); };
      pk[b] = q(mx * mx);
      lo[b] = q(2 * sl / n); mi[b] = q(2 * sm / n); hi[b] = q(4 * sh / n);
    }
    J.key("waveform"); J.open('{');
    J.kv("frames_per_bin", double(fpb), "%.0f");
    J.kv("bins", double(nbins), "%.0f");
    J.kv("encoding", "u8 sqrt-scaled, base64");
    J.kv("peak", base64(pk)); J.kv("low", base64(lo)); J.kv("mid", base64(mi)); J.kv("high", base64(hi));
    J.close('}');
  }
  J.close('}');
  std::fwrite(J.s.data(), 1, J.s.size(), stdout);
  releaseHandle(pcm);
  return 0;
}
