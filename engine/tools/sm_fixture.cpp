// Synthetic techno fixture generator with ground truth (for analyzer/planner tests).
// These are synthetic signals, not music evidence: they test extraction, not taste.
// Usage: sm_fixture <out.wav> [--bpm 128] [--rate 44100] [--offset-ms 0] [--root 9]
//                   [--minor 1] [--layout intro:16,groove:32,breakdown:16,groove:24,outro:16] [--seed 1]
//                   [--style full|perc]   perc = kick-less percussion/texture tool (odd-16th shaker, rim, pads)
//                   [--hats offbeat|sixteenths]   full style: open hat on the off-beat 8th (default) or on the
//                   2nd and 4th sixteenths (a different upper groove over the same kick)
//                   [--lead voice|synth|chords:FROM-TO[,FROM-TO...]]   add a melodic line over those (0-based) bars:
//                   voice = sung vowel (glottal-tilt harmonics 1/h^1.2, three formants, vibrato, breath noise), synth = saw lead,
//                   chords = three sustained saw notes (a polyphonic pad: the negative control for lead detection)
// Writes <out.wav> (24-bit) and <out.wav>.truth.json.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <random>
#include <string>
#include <vector>

#include "fsutil.h"
#include "submotif_engine.h"

struct Section { std::string kind; int bars; };

int main(int argc, char** argv) {
  if (argc < 2) { std::fprintf(stderr, "usage: sm_fixture out.wav [options]\n"); return 64; }
  double bpm = 128, offsetMs = 0;
  int rate = 44100, root = 9, minor = 1, seed = 1;
  std::string style = "full";
  std::string hats = "offbeat";
  std::string leadSpec;
  std::string layout = "intro:16,groove:32,breakdown:16,groove:24,outro:16";
  for (int i = 2; i + 1 < argc; i += 2) {
    std::string k = argv[i];
    if (k == "--bpm") bpm = std::atof(argv[i + 1]);
    else if (k == "--rate") rate = std::atoi(argv[i + 1]);
    else if (k == "--offset-ms") offsetMs = std::atof(argv[i + 1]);
    else if (k == "--root") root = std::atoi(argv[i + 1]);
    else if (k == "--minor") minor = std::atoi(argv[i + 1]);
    else if (k == "--layout") layout = argv[i + 1];
    else if (k == "--seed") seed = std::atoi(argv[i + 1]);
    else if (k == "--style") style = argv[i + 1];
    else if (k == "--hats") hats = argv[i + 1];
    else if (k == "--lead") leadSpec = argv[i + 1];
  }
  std::vector<Section> secs;
  for (size_t p = 0; p < layout.size();) {
    size_t c = layout.find(',', p);
    std::string item = layout.substr(p, c == std::string::npos ? std::string::npos : c - p);
    size_t colon = item.find(':');
    secs.push_back({item.substr(0, colon), std::atoi(item.substr(colon + 1).c_str())});
    if (c == std::string::npos) break;
    p = c + 1;
  }
  int totalBars = 0;
  for (auto& s : secs) totalBars += s.bars;
  const double spb = 60.0 / bpm * rate;  // samples per beat (fractional, absolute positions)
  const double off = offsetMs / 1000.0 * rate;
  const size_t n = size_t(off + totalBars * 4 * spb + rate * 1.0);
  std::vector<float> L(n, 0.f), R(n, 0.f);
  std::mt19937 rng(seed);
  std::uniform_real_distribution<float> uni(-1.f, 1.f);
  const double pi = 3.14159265358979323846;
  auto midiHz = [](double m) { return 440.0 * std::pow(2.0, (m - 69) / 12.0); };
  const int scale[7] = {0, 2, 3, 5, 7, 8, 10};
  const int scaleMaj[7] = {0, 2, 4, 5, 7, 9, 11};
  const int* sc = minor ? scale : scaleMaj;
  const double bassRoot = 36 + root;  // C2 + root

  auto addKick = [&](double at, float g) {
    double ph = 0;
    for (int k = 0; k < int(0.35 * rate); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      const double t = double(k) / rate;
      const double f = 45 + 75 * std::exp(-t * 35);
      ph += 2 * pi * f / rate;
      const float s = float(std::sin(ph) * std::exp(-t * 7.5) * g);
      L[i] += s; R[i] += s;
    }
  };
  auto addHat = [&](double at, float g, float pan) {
    float hp = 0, prev = 0;
    for (int k = 0; k < int(0.05 * rate); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      const float w = uni(rng);
      hp = 0.85f * (hp + w - prev); prev = w;
      const float s = hp * float(std::exp(-double(k) / rate * 70)) * g;
      L[i] += s * (1 - pan); R[i] += s * (1 + pan);
    }
  };
  auto addClap = [&](double at, float g) {
    for (int k = 0; k < int(0.12 * rate); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      const float s = uni(rng) * float(std::exp(-double(k) / rate * 30)) * g;
      L[i] += s * 0.9f; R[i] += s * 1.1f;
    }
  };
  auto addBass = [&](double at, double len, double hz, float g) {
    double ph = 0, lp = 0;
    for (int k = 0; k < int(len); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      ph += hz / rate; ph -= std::floor(ph);
      const double saw = 2 * ph - 1;
      lp += 0.08 * (saw - lp);
      const double env = std::min(1.0, k / 40.0) * std::exp(-double(k) / rate * 6);
      const float s = float(lp * env * g);
      L[i] += s; R[i] += s;
    }
  };
  auto addPad = [&](double at, double len, float g) {
    const int chord[3] = {0, minor ? 3 : 4, 7};
    for (int c = 0; c < 3; ++c) {
      const double hz = midiHz(60 + root + chord[c]);
      for (int k = 0; k < int(len); ++k) {
        const size_t i = size_t(at) + k;
        if (i >= n) break;
        const double env = std::min(1.0, k / (0.5 * rate)) * std::min(1.0, (len - k) / (0.3 * rate));
        const double t = double(k) / rate;
        L[i] += float(std::sin(2 * pi * hz * 1.003 * t) * env * g);
        R[i] += float(std::sin(2 * pi * hz * 0.997 * t + 0.5) * env * g);
      }
    }
  };

  // melodic line: notes of 1.5 and 1 beats per half bar (a gap of a quarter beat), degrees walk the scale
  auto addVoiceNote = [&](double at, double len, double hz, float g, std::mt19937& r) {
    std::uniform_real_distribution<float> u(-1.f, 1.f);
    double ph[16] = {0}, vph = 0, lpn = 0;
    for (int k = 0; k < int(len); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      const double t = double(k) / rate;
      vph += 2 * pi * 5.5 / rate;
      const double cents = 35.0 * std::sin(vph) * std::min(1.0, t / 0.2);
      const double f0 = hz * std::pow(2.0, cents / 1200.0);
      double v = 0;
      for (int h = 1; h <= 14; ++h) {
        ph[h] += 2 * pi * f0 * h / rate;
        const double f = f0 * h;
        // vowel /a/: formants near 700, 1200 and 2600 Hz over a floor, source tilt 1/h^1.2 (partials stay visible to a few kHz)
        const double formant = 0.35 + std::exp(-std::pow((f - 700) / 300, 2)) + 0.7 * std::exp(-std::pow((f - 1200) / 350, 2)) + 0.35 * std::exp(-std::pow((f - 2600) / 500, 2));
        v += std::sin(ph[h]) / std::pow(double(h), 1.2) * formant;
      }
      lpn += 0.3 * (u(r) - lpn);
      const double env = std::min(1.0, k / (0.03 * rate)) * std::min(1.0, (len - k) / (0.08 * rate));
      const float s = float((v + 0.04 * lpn) * env * g);
      L[i] += s; R[i] += s;
    }
  };
  auto addSawNote = [&](double at, double len, double hz, float g, int harmonics) {
    double ph[16] = {0};
    for (int k = 0; k < int(len); ++k) {
      const size_t i = size_t(at) + k;
      if (i >= n) break;
      double v = 0;
      for (int h = 1; h <= harmonics; ++h) { ph[h] += 2 * pi * hz * h / rate; v += std::sin(ph[h]) / h; }
      const double env = std::min(1.0, k / (0.01 * rate)) * std::min(1.0, (len - k) / (0.05 * rate));
      const float s = float(v * env * g);
      L[i] += s; R[i] += s;
    }
  };
  std::string leadTruth;
  {
    std::mt19937 lr(seed * 7919u + 13u);
    const size_t c = leadSpec.find(':');
    if (c != std::string::npos) {
      const std::string kind = leadSpec.substr(0, c);
      for (size_t p = c + 1; p < leadSpec.size();) {
        size_t cm = leadSpec.find(',', p);
        const std::string item = leadSpec.substr(p, cm == std::string::npos ? std::string::npos : cm - p);
        const size_t dash = item.find('-');
        const int b0 = std::atoi(item.c_str()), b1 = std::atoi(item.c_str() + dash + 1);
        leadTruth += std::string(leadTruth.empty() ? "" : ",") + "{\"kind\":\"" + kind + "\",\"start_bar\":" + std::to_string(b0) + ",\"end_bar\":" + std::to_string(b1) + "}";
        for (int b = b0; b < b1 && b < totalBars; ++b) {
          const double at = off + b * 4 * spb;
          if (kind == "chords") {
            // three notes held for the bar, an octave above the bass: root, third, fifth
            const int chord[3] = {0, minor ? 3 : 4, 7};
            for (int ci = 0; ci < 3; ++ci) addSawNote(at, 4 * spb * 0.97, midiHz(60 + root + chord[ci]), 0.07f, 8);
            continue;
          }
          for (int half = 0; half < 2; ++half) {
            const int deg = ((b * 3 + half * 2 + seed) % 7 + 7) % 7;
            const double t0 = at + half * 2 * spb;
            const double len = (half == 0 ? 1.5 : 1.0) * spb;
            if (kind == "voice") addVoiceNote(t0, len, midiHz(57 + root + sc[deg]), 0.30f, lr);
            else addSawNote(t0, len, midiHz(69 + root + sc[deg]) / 2, 0.16f, 12);
          }
        }
        if (cm == std::string::npos) break;
        p = cm + 1;
      }
    }
  }
  std::string truth = "{\"bpm\":" + std::to_string(bpm) + ",\"sample_rate\":" + std::to_string(rate) +
                      ",\"first_downbeat_frame\":" + std::to_string(off) + ",\"frames_per_beat\":" + std::to_string(spb) +
                      ",\"key\":\"" + std::to_string(root) + (minor ? "m" : "") + "\",\"sections\":[";
  int bar = 0;
  for (size_t si = 0; si < secs.size(); ++si) {
    const auto& s = secs[si];
    truth += std::string(si ? "," : "") + "{\"kind\":\"" + s.kind + "\",\"start_bar\":" + std::to_string(bar) + ",\"bars\":" + std::to_string(s.bars) + "}";
    for (int b = 0; b < s.bars; ++b, ++bar) {
      for (int beat = 0; beat < 4; ++beat) {
        const double at = off + (bar * 4 + beat) * spb;  // absolute, no accumulation
        const bool perc = style == "perc";
        const bool kick = s.kind != "breakdown" && !perc;
        const bool full = s.kind == "groove" && !perc;
        if (perc) {  // percussion/texture tool: shaker on odd 16ths, rim on the 3rd 16th, no low end
          addHat(at, 0.22f, 0.0f);  // on-beat tick: real tools usually carry one (lets the grid lock to quarters)
          for (int sx = 1; sx < 4; sx += 2) addHat(at + sx * spb / 4, s.kind == "groove" ? 0.10f : 0.06f, sx == 1 ? 0.4f : -0.4f);
          if (s.kind == "groove" && beat % 2 == 1) addHat(at + spb / 2, 0.12f, 0.0f);
          if (beat == 0 && bar % 4 == 0) addPad(at, 4 * 4 * spb, 0.07f);
          continue;
        }
        if (kick) addKick(at, 0.8f);
        if (hats == "sixteenths") {
          for (int sx = 1; sx < 4; sx += 2) addHat(at + sx * spb / 4, s.kind == "breakdown" ? 0.06f : 0.14f, sx == 1 ? -0.3f : 0.3f);
        } else {
          addHat(at + spb / 2, s.kind == "breakdown" ? 0.08f : 0.18f, (beat % 2) ? 0.3f : -0.3f);
        }
        if (full && (beat == 1 || beat == 3)) addClap(at, 0.25f);
        if (full) {
          for (int sx = 0; sx < 4; ++sx) {
            if (sx == 0) continue;  // leave room for the kick
            const int deg = ((bar + beat + sx) * 5 + seed) % 7;
            addBass(at + sx * spb / 4, spb / 4 * 0.9, midiHz(bassRoot + sc[deg % 3 == 0 ? 0 : (deg % 2 ? 4 : 0)]), 0.35f);
          }
        }
        if (full && beat == 0 && bar % 2 == 0) addHat(at, 0.25f, 0.0f);  // open accent on bar start
      }
      if (s.kind == "breakdown" && b % 4 == 0) addPad(off + bar * 4 * spb, 4 * 4 * spb, 0.12f);
    }
  }
  truth += "],\"lead\":[" + leadTruth + "]}";
  std::vector<float> lr(n * 2);
  float peak = 0;
  for (size_t i = 0; i < n; ++i) { peak = std::max(peak, std::max(std::fabs(L[i]), std::fabs(R[i]))); }
  const float norm = peak > 0 ? 0.89f / peak : 1.f;
  for (size_t i = 0; i < n; ++i) { lr[i * 2] = L[i] * norm; lr[i * 2 + 1] = R[i] * norm; }
  sm_pcm* p = sm_pcm_from_interleaved(lr.data(), n, uint32_t(rate));
  const int rc = sm_pcm_write_wav(p, argv[1], 24);
  sm_pcm_release(p);
  if (rc != 0) { std::fprintf(stderr, "write failed\n"); return 1; }
  FILE* f = sm::openUtf8(std::string(argv[1]) + ".truth.json", "wb");
  if (f) { std::fputs(truth.c_str(), f); std::fclose(f); }
  return 0;
}
