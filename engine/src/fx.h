// Real-time effects: beat FX, sound-colour SPACE / DUB ECHO and the send/return bus.
// All buffers are sized once in init() (called from the Engine constructor, never from the audio callback);
// process()/setters do arithmetic only. Effects are computational models of the named club-mixer effects
// (delay networks, Schroeder/Freeverb reverb, modulated delays, all-pass phaser, gates, loop capture,
// Doppler pitch shifting); they are not measurements of any manufacturer's algorithm.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

#include "dsp.h"

namespace sm::fx {

// Stereo circular delay line with fractional (linear) read.
struct Ring {
  std::vector<float> b[2];
  size_t n = 1, w = 0;
  void init(size_t frames) { n = std::max<size_t>(frames, 4); b[0].assign(n, 0.f); b[1].assign(n, 0.f); w = 0; }
  void clear() { std::fill(b[0].begin(), b[0].end(), 0.f); std::fill(b[1].begin(), b[1].end(), 0.f); }
  inline void push(double l, double r) { b[0][w] = float(l); b[1][w] = float(r); if (++w == n) w = 0; }
  // delay in frames behind the most recent write (1 = last sample written)
  inline double read(int ch, double d) const {
    d = std::clamp(d, 1.0, double(n - 2));
    double p = double(w) - d;
    while (p < 0) p += double(n);
    const size_t i0 = size_t(p);
    const double fr = p - double(i0);
    const size_t i1 = i0 + 1 == n ? 0 : i0 + 1;
    return b[ch][i0] * (1.0 - fr) + b[ch][i1] * fr;
  }
};

struct OnePoleLp {
  double a = 0, z[2] = {0, 0};
  void set(double fs, double hz) { a = 1.0 - std::exp(-2.0 * dsp::kPi * std::min(hz, fs * 0.45) / fs); }
  inline double process(int ch, double x) { z[ch] += a * (x - z[ch]); return z[ch]; }
  void reset() { z[0] = z[1] = 0; }
};

// Freeverb-style reverb (8 damped combs + 4 all-passes per side, stereo spread), tunings scaled to fs.
struct Reverb {
  struct Comb { std::vector<float> b; size_t i = 0; double store = 0; };
  struct Ap { std::vector<float> b; size_t i = 0; };
  Comb comb[2][8];
  Ap ap[2][4];
  double fb = 0.84, damp = 0.2;
  void init(double fs) {
    static const int kc[8] = {1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617}, ka[4] = {556, 441, 341, 225};
    const double s = fs / 44100.0;
    for (int ch = 0; ch < 2; ++ch) {
      for (int i = 0; i < 8; ++i) comb[ch][i].b.assign(size_t((kc[i] + 23 * ch) * s) + 1, 0.f);
      for (int i = 0; i < 4; ++i) ap[ch][i].b.assign(size_t((ka[i] + 23 * ch) * s) + 1, 0.f);
    }
  }
  void clear() {
    for (auto& side : comb) for (auto& c : side) { std::fill(c.b.begin(), c.b.end(), 0.f); c.store = 0; }
    for (auto& side : ap) for (auto& a : side) std::fill(a.b.begin(), a.b.end(), 0.f);
  }
  // size 0..1 (room / decay), tone 0..1 (1 = bright)
  void set(double size, double tone) { fb = 0.70 + 0.28 * std::clamp(size, 0.0, 1.0); damp = 0.05 + 0.6 * (1.0 - std::clamp(tone, 0.0, 1.0)); }
  inline void process(double inL, double inR, double& outL, double& outR) {
    const double in = (inL + inR) * 0.015;
    for (int ch = 0; ch < 2; ++ch) {
      double acc = 0;
      for (auto& c : comb[ch]) {
        const double y = c.b[c.i];
        c.store = y * (1.0 - damp) + c.store * damp;
        c.b[c.i] = float(in + c.store * fb);
        if (++c.i == c.b.size()) c.i = 0;
        acc += y;
      }
      for (auto& a : ap[ch]) {
        const double bo = a.b[a.i];
        const double y = -acc + bo;
        a.b[a.i] = float(acc + bo * 0.5);
        if (++a.i == a.b.size()) a.i = 0;
        acc = y;
      }
      (ch == 0 ? outL : outR) = acc;
    }
  }
};

// Doppler pitch shifter: two crossfaded read taps sweeping through a short window of a Ring.
struct Doppler {
  double phase = 0, win = 2400;
  void init(double fs) { win = 0.05 * fs; phase = 0; }
  // base: delay (frames) the shifted read sits behind the write head (2 = "now")
  inline void process(const Ring& r, double ratio, double& l, double& rr, double base = 2.0) {
    phase += (1.0 - ratio) / win;
    phase -= std::floor(phase);
    const double p2 = phase + 0.5 - std::floor(phase + 0.5);
    const double g1 = std::sin(dsp::kPi * phase), g2 = std::sin(dsp::kPi * p2);
    const double d1 = base + phase * win, d2 = base + p2 * win;
    l = r.read(0, d1) * g1 * g1 + r.read(0, d2) * g2 * g2;
    rr = r.read(1, d1) * g1 * g1 + r.read(1, d2) * g2 * g2;
  }
};

// Three-way complementary band split (one-pole, sums back exactly): low < ~300 Hz, high > ~3 kHz.
struct BandSplit {
  OnePoleLp lo, mid;
  void init(double fs) { lo.set(fs, 300.0); mid.set(fs, 3000.0); }
  // returns the part of x in the selected bands (mask 1 low, 2 mid, 4 high)
  inline double select(int ch, double x, int mask) {
    if (mask == 7) return x;
    const double l = lo.process(ch, x), rest = x - l, m = mid.process(ch, rest), h = rest - m;
    return ((mask & 1) ? l : 0.0) + ((mask & 2) ? m : 0.0) + ((mask & 4) ? h : 0.0);
  }
};

enum BeatType : int {
  Delay = 0, Echo, PingPong, Spiral, Reverb_, Shimmer, Flanger, Phaser, Filter, TripletFilter, Trans, Roll,
  TripletRoll, Pitch, VinylBrake, Helix, Mobius,
  // appended (ADR-066)
  TimeSweepEcho, DuckingEcho, EchoOut, FillOut, HelixOut, HpFilter, LpFilter, FaderSynth, BackSpin,
  // appended (ADR-067)
  TimeWarp, EnigmaJet, Stretch, BitCrush, RevRoll, BeatBreak,
  // appended (ADR-068)
  Scratch, Pumper, OneShotSpin, OneShotBrake, Kill, FaderPitch, ResoGate, PitchVerb, Distortion, DuckDown, BackSpinFade,
  kBeatTypes
};

// Note sets (semitones within an octave) for FADER SYNTH / FADER PITCH scale quantisation. Index = BeatFxScale.
// The manufacturers publish the scale names only, not the note sets: these are common textbook definitions
// (JAPANESE = hirajoshi, CHINESE = major pentatonic, HAWAIIAN = major scale, RYUKYU = 0,4,5,7,11).
constexpr int kScales = 12;
inline const int* scaleNotes(int idx, int& count) {
  static const int kNotes[kScales][12] = {
      {0},                                   // 0 continuous (LINEAR / 2OCT ANALOG): no quantisation
      {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11},  // 1 chromatic
      {0, 2, 4, 5, 7, 9, 11},                // 2 major
      {0, 2, 3, 5, 7, 8, 10},                // 3 natural minor
      {0, 2, 3, 5, 7, 8, 11},                // 4 harmonic minor
      {0, 2, 4, 7, 9},                       // 5 major pentatonic
      {0, 3, 5, 7, 10},                      // 6 minor pentatonic
      {0, 2, 3, 7, 8},                       // 7 japanese (hirajoshi)
      {0, 2, 4, 7, 9},                       // 8 chinese (pentatonic)
      {0, 2, 4, 5, 7, 9, 11},                // 9 hawaiian (major)
      {0, 4, 5, 7, 11},                      // 10 ryukyu
      {0},                                   // 11 4-step (handled separately)
  };
  static const int kCount[kScales] = {0, 12, 7, 7, 7, 5, 5, 5, 5, 7, 5, 0};
  idx = std::clamp(idx, 0, kScales - 1);
  count = kCount[idx];
  return kNotes[idx];
}
// Quantise a pitch offset in semitones (>= 0, up to the range) to the nearest note of a scale.
inline double quantiseSemitones(double semis, int scale, double range) {
  if (scale == 0) return semis;
  if (scale == 11) return range * std::round(3.0 * std::clamp(semis / std::max(1.0, range), 0.0, 1.0)) / 3.0;  // 4 steps
  int n = 0;
  const int* notes = scaleNotes(scale, n);
  const double oct = std::floor(semis / 12.0), rest = semis - oct * 12.0;
  double best = 0.0, bd = 1e9;
  for (int o = 0; o < 2; ++o)
    for (int i = 0; i < n; ++i) {
      const double cand = double(notes[i]) + 12.0 * o;
      const double d = std::fabs(cand - rest);
      if (d < bd) { bd = d; best = cand; }
    }
  return oct * 12.0 + best;
}

// One beat-synchronised effect unit (Pioneer-style BEAT FX section). `time` is in beats for timed effects,
// 0..1 size for REVERB/SHIMMER and −1..+1 (−50 %…+100 %) for PITCH; `depth` is LEVEL/DEPTH 0..1.
struct BeatFx {
  double fs = 48000;
  Ring ring;              // input history (delays, flanger, pitch, brake)
  Ring fbRing;            // feedback network for echoes
  std::vector<float> roll[2];
  Reverb rv;
  Doppler dop;
  BandSplit split;
  dsp::Svf svf, svf2, wetHp;
  double wetHpApplied = -1, sweepD = 0, duckEnv = 0, outGain = 1.0, synthPhase = 0, spinSpeed = 0, spinRead = 0;
  double hxRead = 0, hxSpeed = 1, hxGain = 1, jetPhase = 0, stRead = 0, stGrainPh = 0, stGrainA = 0, stGrainB = 0;
  double crushHeld[2] = {0, 0}, bbRead = 0, fillCell = 0;
  int crushCount = 0, bbStep = -1, fillStep = -1;
  // ADR-068 state: wet low-pass, KILL ramp, PUMPER gain, FADER PITCH / SYNTH smoothing, HP/LP fine LFO, RESO GATE
  dsp::Svf wetLp, resoSvf;
  double wetLpApplied = -1, killT = 0, pumpG = 1.0, fineLfo = 0, pitchS = 0, synthHz = 220.0, synthPh2 = 0, scrRead = 0;
  double duckEnv2 = 0, bsT = 0;
  long lastCyc = -1000000;
  uint32_t rnd = 0x2545F491u;
  dsp::Biquad ap[6];
  OnePoleLp fbTone;
  double apState[2] = {0, 0};
  // params (control rate)
  bool on = false;
  bool preview = false;   // FX CUE with the effect off: the unit runs so the headphones can hear it
  int type = Echo, bands = 7;
  double param = -1.0;    // sub-parameter 0..1 (feedback / resonance / tone / gate duty); < 0 = the type's default
  // further sub-parameters (< 0 = default): wet high-pass, delay swing, modulation/brake speed, modulation depth,
  // roll mute amount, MOBIUS waveform; reverb freeze and flanger polarity switches
  double hpf = 0.0, swing = 0.0, rate = -1.0, modDepth = -1.0, mute = -1.0, shape = -1.0;
  bool freeze = false, invert = false;
  double pitchSemi = 0.0;  // TIMEWARP / PITCH VERB pitch shift in the delay or reverb loop, semitones
  double lpf = 0.0;        // wet low-pass 0..1 (0 = off, 1 = 200 Hz); DISTORTION: its LPF
  double fine = -1.0;      // HP/LP FILTER fine fluctuation cycle 0..1 (< 0 = none)
  double focus = 0.5;      // RESO GATE resonator frequency 0..1 (80 Hz .. 5 kHz)
  int scale = 0;           // FADER SYNTH / FADER PITCH scale (scaleNotes index)
  double faderPos = 1.0;   // channel-fader position 0..1 of the assigned channel (FADER PITCH / SYNTH use it as the control)
  int pattern = 0x1111;    // BEAT BREAK: 16 steps of the bar, bit k = re-strike on 16th k (main beats always strike)
  double time = 0.5, depth = 0.5, bpm = 120.0, beatPhase = 0.0, beatInc = 0.0;
  // runtime
  dsp::Smoother inGain, wetGain;
  double lfo = 0, brakeSpeed = 1.0, brakeRead = 0;
  size_t rollLen = 1, rollPos = 0;
  bool rolling = false, wasOn = false;
  double tailEnergy = 0;

  void init(double sampleRate, double seconds = 8.0) {
    fs = sampleRate;
    ring.init(size_t(fs * seconds));
    fbRing.init(size_t(fs * seconds));
    roll[0].assign(size_t(fs * seconds), 0.f);
    roll[1].assign(size_t(fs * seconds), 0.f);
    rv.init(fs);
    dop.init(fs);
    split.init(fs);
    fbTone.set(fs, 6000);
    inGain.setTimeConstant(0.004, fs);
    wetGain.setTimeConstant(0.004, fs);
  }
  bool hasTail() const {
    return type == Echo || type == Spiral || type == Helix || type == Reverb_ || type == Shimmer || type == PingPong ||
           type == TimeSweepEcho || type == DuckingEcho || type == EchoOut || type == TimeWarp || type == ResoGate || type == PitchVerb;
  }
  // wet signal added on top of the dry (the tail rings out when the effect is off)
  bool additive() const {
    return type == Delay || type == Echo || type == Spiral || type == PingPong || type == Reverb_ || type == Shimmer ||
           type == TimeSweepEcho || type == DuckingEcho || type == TimeWarp || type == ResoGate || type == PitchVerb;
  }
  // wet HPF / LPF apply to these
  bool wetFiltered() const { return additive() || type == EchoOut || type == Helix; }
  // the channel fader is the control (its volume is bypassed while the unit is on)
  bool usesFader() const { return type == FaderPitch || type == FaderSynth; }
  double rateMul() const { return rate < 0.0 ? 1.0 : 0.25 * std::pow(16.0, std::clamp(rate, 0.0, 1.0)); }
  double beatFrames() const { return 60.0 * fs / std::clamp(bpm, 40.0, 300.0); }
  double timedFrames() const {
    const double t = (type == TripletFilter || type == TripletRoll) ? time * 2.0 / 3.0 : time;
    return std::clamp(t * beatFrames(), 16.0, double(ring.n - 4));
  }
  // Is the unit producing anything (on, or an echo/reverb tail still ringing)?
  bool active() const { return on || preview || wetGain.value > 1e-6 || tailEnergy > 1e-9; }
  // sub-parameter, or the type's default when unset
  double sub(double def) const { return param < 0.0 ? def : param; }
  // while bypassed keep the input history current, so delays never replay stale audio when engaged
  inline void feed(double l, double r) { ring.push(l, r); }

  // x: the signal the effect is inserted on (already band-limited by the caller-independent split below)
  inline void process(double& l, double& r) {
    const bool eng = on || preview;  // engaged (on, or previewed in the headphones)
    if (eng && !wasOn) {  // engage: capture points for ROLL / VINYL BRAKE / HELIX OUT / BACK SPIN, ECHO OUT fade
      rolling = false; rollPos = 0; rollLen = size_t(timedFrames()); brakeSpeed = 1.0; brakeRead = 0;
      sweepD = timedFrames(); outGain = 1.0; spinSpeed = 3.0; spinRead = 1.0;
      hxRead = 0; hxSpeed = 1; hxGain = 1; stRead = 0; stGrainPh = 0; stGrainA = stGrainB = 0; crushCount = 0; bbStep = -1;
      fillStep = -1; fillCell = 0;
      killT = 0; pumpG = 1.0; bsT = 0; duckEnv2 = 0;
    }
    wasOn = eng;
    const bool tail = hasTail();
    inGain.target = eng ? 1.0 : 0.0;
    wetGain.target = eng ? 1.0 : (tail ? 1.0 : 0.0);
    const double ig = inGain.tick(), wg = wetGain.tick();
    if (!eng && !tail && wg <= 1e-6) { ring.push(l, r); return; }

    const double sl = split.select(0, l, bands), sr = split.select(1, r, bands);
    const double dl = l - sl, dr = r - sr;  // parts of the signal outside the selected bands pass dry
    double xl = sl * ig, xr = sr * ig;
    ring.push(sl, sr);
    double el = 0, er = 0;          // effect output (replaces the selected bands, mixed by depth)
    double mix = depth;             // wet amount
    const double D = timedFrames();
    lfo += rateMul() / std::max(16.0, (type == TripletFilter ? 2.0 / 3.0 : 1.0) * std::fabs(time) * beatFrames());
    if (lfo >= 1.0) lfo -= 1.0;
    switch (type) {
      case Delay: {  // SWING: every second repeat lands later (up to a third of the delay)
        const double cyc = beatPhase / std::max(1e-9, 2.0 * time) - std::floor(beatPhase / std::max(1e-9, 2.0 * time));
        const double Dd = cyc >= 0.5 ? D * (1.0 + 0.33 * std::clamp(swing, 0.0, 1.0)) : D;
        el = ring.read(0, Dd); er = ring.read(1, Dd);
        break;
      }
      case TimeSweepEcho: case DuckingEcho: case EchoOut: {
        // TIME SWEEP: the echo time glides to a new value (pitch sweep); DUCKING: the echo hides under the dry signal;
        // ECHO OUT: the dry track fades out over one echo time and only the echoes remain
        sweepD += (D - sweepD) * (type == TimeSweepEcho ? 0.00004 * rateMul() : 1.0);
        el = fbRing.read(0, sweepD); er = fbRing.read(1, sweepD);
        const double fb = 0.25 + 0.7 * sub(0.6);
        double inL = xl, inR = xr;
        if (type == EchoOut && eng) { outGain = std::max(0.0, outGain - 1.0 / std::max(64.0, D)); inL *= outGain; inR *= outGain; }
        fbRing.push(inL + el * fb, inR + er * fb);
        if (type == DuckingEcho) {
          const double lv = std::fabs(xl) + std::fabs(xr);
          duckEnv += (lv - duckEnv) * (lv > duckEnv ? 0.01 : 0.0002);
          const double dk = std::clamp(1.0 - 4.0 * duckEnv, 0.1, 1.0);
          el *= dk; er *= dk;
        }
        break;
      }
      case Echo: case Spiral: case Helix: {
        // ECHO HOLD (`freeze`): extra feedback; at sub-parameter 1.0 the feedback is exactly 1.0, so the repeats recirculate
        // for ever (a soft clip keeps the loop bounded while the input keeps arriving)
        const bool hold = type == Echo && freeze;
        const double fb = type == Echo ? (hold ? 0.4 + 0.6 * sub(0.9) : 0.25 + 0.7 * sub(0.43)) : type == Spiral ? 0.6 + 0.38 * sub(0.58)
                                                       : (depth > 0.95 ? 1.0 : 0.6 + 0.35 * depth);
        double rd = D;
        if (type == Spiral) rd *= 1.0 - 0.004 * std::sin(2 * dsp::kPi * lfo);
        if (type == Helix && rate >= 0.0 && std::fabs(rateMul() - 1.0) > 1e-3)
          dop.process(fbRing, std::pow(rateMul(), 0.125), el, er, rd);  // HELIX speed: each repeat a little faster / slower
        else { el = fbRing.read(0, rd); er = fbRing.read(1, rd); }
        double inL = xl, inR = xr;
        if (type == Helix) { inL *= 1.0 - depth; inR *= 1.0 - depth; mix = 1.0; }
        double fl = el * fb, fr = er * fb;
        if (type == Spiral) { fl = fbTone.process(0, fl); fr = fbTone.process(1, fr); }
        if (hold && fb >= 0.999) fbRing.push(std::tanh(inL + fl), std::tanh(inR + fr));
        else fbRing.push(inL + fl, inR + fr);
        break;
      }
      case PingPong: {
        el = fbRing.read(0, D); er = fbRing.read(1, D);
        const double pf = 0.9 * sub(0.67);
        fbRing.push(0.5 * (xl + xr) + er * pf, el * pf);  // alternating sides
        break;
      }
      case Reverb_: case Shimmer: {
        rv.set(std::clamp(time, 0.0, 1.0), sub(0.7));  // sub-parameter = tone (dark .. bright)
        if (freeze) rv.fb = 0.999;                     // FREEZE: the reverb holds what it has, takes no new input
        double il = freeze ? 0.0 : xl, ir = freeze ? 0.0 : xr;
        if (type == Shimmer) {  // octave-up feed, its level pulsing at the sparkle rate
          double pl, pr; dop.process(fbRing, 2.0, pl, pr);
          const double sp = 0.6 * (rate < 0.0 ? 1.0 : 0.5 + 0.5 * std::sin(2 * dsp::kPi * lfo * 4.0));
          il += sp * pl; ir += sp * pr;
        }
        rv.process(il, ir, el, er);
        if (type == Shimmer) fbRing.push(el, er);
        break;
      }
      case Flanger: {
        const double tri = 1.0 - std::fabs(2.0 * lfo - 1.0);
        const double d = (0.0008 + 0.0072 * tri * (modDepth < 0.0 ? 1.0 : modDepth)) * fs;
        el = fbRing.read(0, d); er = fbRing.read(1, d);
        const double ff = 0.9 * sub(0.67) * (invert ? -1.0 : 1.0);  // feedback (POLARITY inverts it)
        fbRing.push(xl + ff * el, xr + ff * er);
        el = 0.5 * (xl + el); er = 0.5 * (xr + er);
        break;
      }
      case Phaser: {
        const double tri = 1.0 - std::fabs(2.0 * lfo - 1.0);
        const double hz = 200.0 * std::pow(20.0, tri * (modDepth < 0.0 ? 1.0 : modDepth));
        const double t = std::tan(dsp::kPi * std::min(hz, fs * 0.45) / fs), a = (t - 1.0) / (t + 1.0);
        const double pfb = 0.9 * sub(0.56);  // feedback
        double yl = xl + pfb * apState[0], yr = xr + pfb * apState[1];
        for (int s = 0; s < 6; ++s) {  // first-order all-pass chain (state in z1 of each biquad slot)
          for (int ch = 0; ch < 2; ++ch) {
            double& v = ch ? yr : yl;
            const double y = a * v + ap[s].z1[ch];
            ap[s].z1[ch] = v - a * y;
            v = y;
          }
        }
        apState[0] = yl; apState[1] = yr;
        el = 0.5 * (xl + yl); er = 0.5 * (xr + yr);
        break;
      }
      case Filter: case TripletFilter: case Mobius: {
        // MOBIUS with a negative time (the DDJ-FLX10 beat list shows negative values) sweeps downwards: the cycle runs backwards
        const double lf = (type == Mobius && time < 0.0) ? 1.0 - lfo : lfo;
        double pos = 1.0 - std::fabs(2.0 * lf - 1.0);
        if (type == Mobius) pos = shape < 0.0 || shape < 0.34 ? lf : shape > 0.66 ? 1.0 - lf : 1.0 - std::fabs(2.0 * lf - 1.0);  // saw up / triangle / saw down
        const double hz = 120.0 * std::pow(100.0, pos);
        const double q = param < 0.0 ? 1.2 + 4.0 * depth : 0.7 + 9.0 * param;  // sub-parameter = resonance
        svf.set(fs, hz, q);
        el = svf.process(0, xl, 2); er = svf.process(1, xr, 2);
        if (type == Mobius) {  // second band an octave-cycle later, crossfaded (Shepard-like)
          const double p2 = lf + 0.5 - std::floor(lf + 0.5);
          svf2.set(fs, 120.0 * std::pow(100.0, p2), q);
          const double g1 = std::sin(dsp::kPi * lf), g2 = std::sin(dsp::kPi * p2);
          el = el * g1 + svf2.process(0, xl, 2) * g2; er = er * g1 + svf2.process(1, xr, 2) * g2;
        }
        mix = 1.0;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth;
        break;
      }
      case Trans: {
        // gate aligned to the master beat: open for the first half of each `time`-beat cell
        const double cell = std::max(1.0 / 16.0, time);
        const double ph = beatPhase / cell - std::floor(beatPhase / cell);
        const double g = ph < 0.1 + 0.8 * sub(0.5) ? 1.0 : 0.0;  // sub-parameter = gate duty
        el = xl * g; er = xr * g; mix = depth;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case Roll: case TripletRoll: {
        if (!rolling && eng) rolling = true;
        if (rollPos < rollLen) { roll[0][rollPos] = float(sl); roll[1][rollPos] = float(sr); }
        const size_t i = rollPos % std::max<size_t>(rollLen, 1);
        el = roll[0][i]; er = roll[1][i];
        if (eng) ++rollPos;
        mix = depth;
        const double keep = (1.0 - mix) * (1.0 - std::clamp(mute < 0.0 ? 0.0 : mute, 0.0, 1.0));  // MUTE: original under the roll
        el = xl * keep + el * mix; er = xr * keep + er * mix; mix = 1.0;
        break;
      }
      case FillOut: {
        // a fill (a roll whose rhythm follows the selected pattern) over `time` beats, then the input is muted and the
        // fill's echo repeats while dying away. Pattern = shape (8 choices: 1..7, R).
        const double bf = beatFrames(), fillLen = std::max(1.0, time) * bf;
        const double t = double(rollPos);
        if (eng) ++rollPos;
        if (t < fillLen) {
          const int pat = shape < 0.0 ? 0 : std::min(7, int(shape * 8.0));
          const int step = int(t / (0.25 * bf));
          if (step != fillStep) {  // a new 1/4-beat cell: choose its roll length
            fillStep = step;
            static const double cells[7][4] = {{0.25, 0.25, 0.25, 0.25}, {0.125, 0.125, 0.125, 0.125}, {0.0625, 0.0625, 0.0625, 0.0625},
                                               {0.25, 0.125, 0.25, 0.125}, {0.125, 0.0625, 0.125, 0.0625}, {0.25, 0.25, 0.125, 0.0625},
                                               {1.0 / 6.0, 1.0 / 6.0, 1.0 / 12.0, 1.0 / 12.0}};
            if (pat == 7) { rnd ^= rnd << 13; rnd ^= rnd >> 17; rnd ^= rnd << 5; fillCell = std::array<double, 3>{0.25, 0.125, 0.0625}[rnd % 3]; }
            else if (pat == 5) fillCell = std::max(1.0 / 32.0, 0.25 * std::pow(0.5, 3.0 * t / fillLen));  // accelerating
            else fillCell = cells[pat][step & 3];
          }
          const double c0 = double(fillStep) * 0.25 * bf, len = std::max(32.0, fillCell * bf);
          const size_t k = size_t(t - c0);
          if (k < roll[0].size() && double(k) < len) { roll[0][k] = float(sl); roll[1][k] = float(sr); }
          const size_t i = size_t(std::fmod(t - c0, len));
          el = roll[0][std::min(i, roll[0].size() - 1)]; er = roll[1][std::min(i, roll[1].size() - 1)];
          fbRing.push(el, er);
        } else {  // after the fill: input muted, the fill's 1/2-beat echo dies away
          const double D2 = std::clamp(0.5 * bf, 16.0, double(fbRing.n - 4));
          el = fbRing.read(0, D2) * 0.6; er = fbRing.read(1, D2) * 0.6;
          fbRing.push(el, er);
        }
        const double after = t >= fillLen ? 1.0 : 0.0;
        el = xl * (1.0 - depth) * (1.0 - after) + el * depth; er = xr * (1.0 - depth) * (1.0 - after) + er * depth; mix = 1.0;
        break;
      }
      case HelixOut: {
        // records `time` beats, then repeats them over and over, each pass faster and higher, fading by the fade-out
        // sub-parameter (beat_fx_param: 1 = no fade); the original is muted
        if (rollPos < rollLen && rollPos < roll[0].size()) { roll[0][rollPos] = float(sl); roll[1][rollPos] = float(sr); }
        if (eng) ++rollPos;
        if (rollPos <= rollLen) { el = sl; er = sr; }
        else {
          const double L = double(std::max<size_t>(rollLen, 2));
          const size_t i = size_t(hxRead);
          el = roll[0][std::min(i, rollLen - 1)] * hxGain; er = roll[1][std::min(i, rollLen - 1)] * hxGain;
          hxRead += hxSpeed;
          if (hxRead >= L) { hxRead -= L; hxSpeed = std::min(4.0, hxSpeed * (1.0 + 0.06 * rateMul())); hxGain *= 0.5 + 0.5 * sub(1.0); }
        }
        mix = 1.0;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth;
        break;
      }
      case TimeWarp: {  // delay with a pitch shifter in its loop (PITCH semitones), DECAY = feedback (sub-parameter)
        dop.process(fbRing, std::pow(2.0, std::clamp(pitchSemi, -12.0, 12.0) / 12.0), el, er, D);
        const double fb = 0.95 * sub(0.5);
        fbRing.push(xl + el * fb, xr + er * fb);
        break;
      }
      case EnigmaJet: {  // a flanger whose pitch keeps rising (or falling): two crossfaded sweeping taps, high feedback
        const bool up = shape < 0.5;
        jetPhase += rateMul() / std::max(64.0, std::max(1.0 / 16.0, time) * beatFrames());
        jetPhase -= std::floor(jetPhase);
        const double pa = jetPhase, pb = jetPhase + 0.5 - std::floor(jetPhase + 0.5);
        auto dly = [&](double ph) { return (0.0006 + 0.009 * (up ? 1.0 - ph : ph)) * fs; };
        const double ga = std::sin(dsp::kPi * pa), gb = std::sin(dsp::kPi * pb);
        const double tl = fbRing.read(0, dly(pa)) * ga + fbRing.read(0, dly(pb)) * gb;
        const double tr = fbRing.read(1, dly(pa)) * ga + fbRing.read(1, dly(pb)) * gb;
        const double ff = 0.75 * sub(1.0);
        fbRing.push(xl + ff * tl, xr + ff * tr);
        el = 0.5 * (xl + tl); er = 0.5 * (xr + tr);
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case Stretch: {
        // records the input when engaged (again every `time` beats) and plays it stretched: grains at normal speed
        // whose start moves at 1/k, k = 1..4 set by LEVEL/DEPTH (the number of beats of stretch)
        const double cyc = std::max(64.0, std::max(1.0 / 16.0, time) * beatFrames());
        if (double(rollPos) >= cyc) { rollPos = 0; stRead = 0; }
        if (rollPos < roll[0].size()) { roll[0][rollPos] = float(sl); roll[1][rollPos] = float(sr); }
        if (eng) ++rollPos;
        const double k = 1.0 + 3.0 * depth, G = 0.04 * fs;
        stRead += 1.0 / k;
        stGrainPh += 1.0 / G;
        if (stGrainPh >= 1.0) { stGrainPh -= 1.0; stGrainA = stGrainB; stGrainB = stRead; }
        const double wa = std::cos(0.5 * dsp::kPi * stGrainPh), wb = std::sin(0.5 * dsp::kPi * stGrainPh);
        const double off = stGrainPh * G;
        const size_t ia = std::min(size_t(stGrainA + off + G), size_t(rollPos ? rollPos - 1 : 0));
        const size_t ib = std::min(size_t(stGrainB + off), size_t(rollPos ? rollPos - 1 : 0));
        el = roll[0][ia] * wa + roll[0][ib] * wb; er = roll[1][ia] * wa + roll[1][ib] * wb;
        mix = 1.0;
        break;
      }
      case BitCrush: {  // sample-and-hold + bit reduction; the parameter sets bit average (hold) and depth together
        const double a = sub(0.5);
        if (crushCount == 0) {
          const double step = std::pow(2.0, 1.0 - (16.0 - 13.0 * a));
          crushHeld[0] = std::round(xl / step) * step; crushHeld[1] = std::round(xr / step) * step;
        }
        if (++crushCount >= 1 + int(a * 15.0)) crushCount = 0;
        el = xl * (1.0 - depth) + crushHeld[0] * depth; er = xr * (1.0 - depth) + crushHeld[1] * depth; mix = 1.0;
        break;
      }
      case RevRoll: {  // samples `time` beats and repeats them backwards
        if (rollPos < rollLen && rollPos < roll[0].size()) { roll[0][rollPos] = float(sl); roll[1][rollPos] = float(sr); }
        if (eng) ++rollPos;
        if (rollPos <= rollLen) { el = xl; er = xr; }
        else {
          const size_t L = std::max<size_t>(rollLen, 2), i = L - 1 - ((rollPos - rollLen) % L);
          el = roll[0][i]; er = roll[1][i];
        }
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case BeatBreak: {
        // samples each beat from its start and re-strikes it on the pattern's 16th steps (main beats always strike)
        const double bf = beatFrames(), fr = beatPhase - std::floor(beatPhase);
        const size_t w = size_t(fr * bf);
        if (w < roll[0].size()) { roll[0][w] = float(sl); roll[1][w] = float(sr); }
        const int step = int(std::floor(beatPhase * 4.0)) & 15;
        if (step != bbStep) {
          bbStep = step;
          if ((step & 3) == 0 || ((pattern >> step) & 1)) bbRead = 0.0;  // strike: back to the start of the beat
        }
        const size_t i = std::min(size_t(bbRead), w);
        bbRead += 1.0;
        el = roll[0][i]; er = roll[1][i];
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case HpFilter: case LpFilter: {  // cycling high-/low-pass sweep over `time` beats, resonance = sub-parameter
        const double tri = 1.0 - std::fabs(2.0 * lfo - 1.0);
        double hz = type == HpFilter ? 30.0 * std::pow(200.0, tri) : 20000.0 * std::pow(0.01, tri);
        if (fine >= 0.0) {  // "cycle to finely fluctuate the effect" (sub-parameter 1..9): a faster ripple on the cut-off, ±1/3 octave
          fineLfo += (3.0 + 9.0 * fine) * rateMul() / std::max(16.0, std::fabs(time) * beatFrames());
          fineLfo -= std::floor(fineLfo);
          hz *= std::pow(2.0, 0.33 * std::sin(2.0 * dsp::kPi * fineLfo));
        }
        svf.set(fs, hz, 0.7 + 6.0 * (param < 0.0 ? 0.3 : param));
        el = svf.process(0, xl, type == HpFilter ? 4 : 1); er = svf.process(1, xr, type == HpFilter ? 4 : 1);
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case FaderSynth: {
        // DJM-S11 / DDJ-REV7: a synth voice is the audio source; the channel fader sets its pitch (the fader no longer
        // controls the volume), the beat buttons (`time`, -3..+3) its base frequency and the sub-parameter its scale.
        // Model: base C3 shifted by 6 semitones per level; the fader spans two octaves above it, quantised to the scale.
        const double lvl = std::clamp(std::round(time), -3.0, 3.0);
        const double base = 130.81 * std::pow(2.0, lvl * 0.5);
        const double fp = std::clamp(faderPos, 0.0, 1.0);
        const double note = quantiseSemitones(fp * 24.0, scale, 24.0);
        const double target = base * std::pow(2.0, note / 12.0);
        synthHz += (target - synthHz) * 0.002;  // glide so a stepped scale does not click
        synthPh2 += synthHz / fs; synthPh2 -= std::floor(synthPh2);
        double w;  // SINE / SAW / SQUARE (shape < 0.34 sine, < 0.67 saw (default), else square)
        if (shape >= 0.0 && shape < 0.34) w = std::sin(2.0 * dsp::kPi * synthPh2);
        else if (shape > 0.66) w = synthPh2 < 0.5 ? 0.7 : -0.7;
        else w = 2.0 * synthPh2 - 1.0;
        const double v = w * 0.3 * depth;
        el = xl + v; er = xr + v; mix = 1.0;
        break;
      }
      case BackSpin: {  // the record spun backwards: the read head runs back fast, slows down and stops; repeats every cycle
        const double cb = std::max(1.0 / 16.0, std::fabs(time));
        const long cyc = long(std::floor(beatPhase / cb));
        if (cyc != lastCyc) { lastCyc = cyc; spinSpeed = 3.0; spinRead = 1.0; }  // cyclic (DJM-S11 / REV7 BACK SPIN)
        const double T = std::max(64.0, std::fabs(time) * beatFrames() / rateMul());
        if (eng) spinSpeed = std::max(0.0, spinSpeed - 3.0 / T);
        spinRead = std::min(spinRead + 1.0 + spinSpeed, double(ring.n - 8));
        const double g = spinSpeed > 0.0 ? 1.0 : 0.0;
        el = ring.read(0, spinRead) * g; er = ring.read(1, spinRead) * g;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case Scratch: {
        // X1850 PRIME SCRATCH: each beat (cell of `time` beats) plays forwards for its first half and then the same
        // audio backwards, like a vinyl scratch. Model after the user-guide wording, not the manufacturer's algorithm.
        const double cellBeats = std::max(1.0 / 16.0, std::fabs(time));
        const double cell = std::clamp(cellBeats * beatFrames(), 64.0, double(roll[0].size()) * 2.0 - 8.0);
        const double cp = beatPhase / cellBeats - std::floor(beatPhase / cellBeats);
        const double pos = cp * cell, half = 0.5 * cell;
        if (pos < half) {
          const size_t w = size_t(pos);
          if (w < roll[0].size()) { roll[0][w] = float(sl); roll[1][w] = float(sr); }
          el = xl; er = xr;
        } else {
          const double back = std::clamp(half - 1.0 - (pos - half), 0.0, double(roll[0].size() - 1));
          el = roll[0][size_t(back)]; er = roll[1][size_t(back)];
        }
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case Pumper: {
        // X1850 PRIME PUMPER: ducks the audio on each downbeat like a sidechain compressor. DUCK = sub-parameter
        // (-2 dB .. -20 dB); OFFSET = `time` in beats (-1/16, -1/8, -1/4, -1/2: the duck starts before the beat).
        const double offs = std::clamp(time, -1.0, 1.0);
        double ph = beatPhase - offs; ph -= std::floor(ph);
        const double lo = dsp::dbToGain(-2.0 - 18.0 * sub(0.5));
        const double rec = std::clamp(ph / 0.6, 0.0, 1.0);
        const double g = lo + (1.0 - lo) * (1.0 - (1.0 - rec) * (1.0 - rec));  // instant drop, fast then slow recovery
        pumpG += (g - pumpG) * 0.02;  // ~1 ms attack so the drop does not click
        el = xl * (1.0 - depth + depth * pumpG); er = xr * (1.0 - depth + depth * pumpG); mix = 1.0;
        break;
      }
      case OneShotSpin: case OneShotBrake: {
        // DJM-S11 / DDJ-REV7 ONE-SHOT SPIN: the input is quickly reversed; ONE-SHOT BRAKE: it slows down and stops. `time` = effect
        // time in beats, LEVEL/DEPTH = balance and playback speed, sub-parameter = curve. Once only per engage (no restart).
        const double T = std::max(64.0, std::fabs(time) * beatFrames() / rateMul());
        const double curve = 0.5 + 2.0 * sub(0.5);
        const double wmix = std::clamp(depth * 2.0, 0.0, 1.0), spd0 = 1.0 + 3.0 * depth;
        if (eng) bsT += 1.0;
        const double rem = std::clamp(1.0 - bsT / T, 0.0, 1.0), sp = std::pow(rem, curve);
        if (type == OneShotSpin) {  // reverse playback from "now" at speed spd0·sp, decelerating to a stop
          spinRead = std::min(spinRead + 1.0 + spd0 * sp, double(ring.n - 8));
          const double g = sp > 0.0 ? 1.0 : 0.0;
          el = ring.read(0, spinRead) * g; er = ring.read(1, spinRead) * g;
        } else {  // the read head slows from 1 to 0 while the input keeps arriving (delay grows)
          brakeRead += 1.0 - sp;
          el = ring.read(0, 1.0 + brakeRead) * sp; er = ring.read(1, 1.0 + brakeRead) * sp;
        }
        el = xl * (1.0 - wmix) + el * wmix; er = xr * (1.0 - wmix) + er * wmix; mix = 1.0;
        break;
      }
      case BackSpinFade: {
        // SEVENTY-TWO pad FX BACKSPIN: the audio plays backwards and speeds up as if a platter is spun backwards, fading out
        // to silence after the selected time (`time` beats).
        const double T = std::max(64.0, std::fabs(time) * beatFrames() / rateMul());
        if (eng) bsT += 1.0;
        const double u = std::clamp(bsT / T, 0.0, 1.0);
        spinRead = std::min(spinRead + 1.0 + (1.0 + 2.0 * u), double(ring.n - 8));
        const double g = 1.0 - u;
        el = ring.read(0, spinRead) * g; er = ring.read(1, spinRead) * g;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case Kill: {
        // DJM-S11 KILL: the input is attenuated gradually and then muted. `time` = attenuation time in beats, LEVEL/DEPTH =
        // balance and attenuation time (full = the whole time), sub-parameter = attenuation curve.
        if (eng) killT += 1.0;
        const double T = std::max(64.0, std::fabs(time) * beatFrames() * (0.2 + 0.8 * depth));
        const double e = 0.4 + 2.6 * sub(0.5);
        const double g = std::pow(std::clamp(1.0 - killT / T, 0.0, 1.0), e);
        const double wmix = std::clamp(depth * 2.0, 0.0, 1.0);
        el = xl * (1.0 - wmix + wmix * g); er = xr * (1.0 - wmix + wmix * g); mix = 1.0;
        break;
      }
      case FaderPitch: {
        // DJM-S11 FADER PITCH: the pitch of the input follows the channel fader (the fader no longer sets the volume).
        // `time` = maximum pitch change in octaves (-2, -1, +1, +2), sub = scale. Model: fader at the top = unchanged,
        // moving it down walks toward the maximum change, quantised to the scale.
        const double oct = std::clamp(time, -2.0, 2.0);
        const double range = std::fabs(oct) * 12.0;
        const double semis = quantiseSemitones((1.0 - std::clamp(faderPos, 0.0, 1.0)) * range, scale, range);
        const double tgt = (oct < 0 ? -semis : semis);
        pitchS += (tgt - pitchS) * 0.003;
        dop.process(ring, std::pow(2.0, pitchS / 12.0), el, er);
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case ResoGate: {
        // XONE:PX5 RESO GATE: a stereo beat delay (time offset = `time` beats) feeds a gated resonator: sub-parameter = decay
        // (release time of the resonance), FOCUS = resonator frequency. Model: high-Q band-pass excited by the delayed signal.
        const double D = timedFrames();
        const double hz = 80.0 * std::pow(2.0, 6.0 * std::clamp(focus, 0.0, 1.0));
        const double q = 4.0 + 56.0 * sub(0.5);
        resoSvf.set(fs, hz, q);
        el = resoSvf.process(0, ring.read(0, D), 2); er = resoSvf.process(1, ring.read(1, D), 2);
        el = std::tanh(2.5 * el); er = std::tanh(2.5 * er);  // narrow band-pass of broadband input is quiet: boost, bounded by the soft clip
        break;
      }
      case PitchVerb: {
        // XONE:PX5 PITCH VERB: a reverb whose output is pitch-shifted (FOCUS = semitones, up to an octave either way) and fed back
        // into itself, so the tail climbs or falls. `time` = reverb decay (0..1), sub-parameter = HF slope (tone).
        rv.set(std::clamp(time, 0.0, 1.0), sub(0.6));
        double pl, pr; dop.process(fbRing, std::pow(2.0, std::clamp(pitchSemi, -12.0, 12.0) / 12.0), pl, pr);
        rv.process(xl + 0.5 * pl, xr + 0.5 * pr, el, er);
        fbRing.push(el, er);
        break;
      }
      case Distortion: {
        // XONE:PX5 DISTORTION: clipper (drive = sub-parameter) followed by a low-pass filter (FOCUS = `lpf`)
        const double dr = 1.0 + 40.0 * sub(0.4) * sub(0.4);
        const double norm = 1.0 / std::tanh(dr);
        double yl = std::tanh(dr * xl) * norm, yr = std::tanh(dr * xr) * norm;
        if (lpf > 0.001) {
          svf.set(fs, 20000.0 * std::pow(0.01, std::min(lpf, 1.0)), 0.7);
          yl = svf.process(0, yl, 1); yr = svf.process(1, yr, 1);
        }
        el = xl * (1.0 - depth) + yl * depth; er = xr * (1.0 - depth) + yr * depth; mix = 1.0;
        break;
      }
      case DuckDown: {
        // DDJ-REV7 DUCK DOWN: a roll that fades out while lowering its pitch (each pass slower and quieter), the
        // sub-parameter sets the fade-out time; the original is muted by LEVEL/DEPTH
        if (rollPos < rollLen && rollPos < roll[0].size()) { roll[0][rollPos] = float(sl); roll[1][rollPos] = float(sr); }
        if (eng) ++rollPos;
        if (rollPos <= rollLen) { el = sl; er = sr; }
        else {
          const double L = double(std::max<size_t>(rollLen, 2));
          const size_t i = size_t(hxRead);
          el = roll[0][std::min(i, rollLen - 1)] * hxGain; er = roll[1][std::min(i, rollLen - 1)] * hxGain;
          hxRead += hxSpeed;
          if (hxRead >= L) { hxRead -= L; hxSpeed = std::max(0.25, hxSpeed * 0.9); hxGain *= 0.55 + 0.4 * sub(0.5); }
        }
        mix = 1.0;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth;
        break;
      }
      case Pitch: {
        const double ratio = time >= 0 ? 1.0 + time : 1.0 + 0.5 * time;  // −50 % … +100 %
        dop.process(ring, std::clamp(ratio, 0.5, 2.0), el, er);
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      case VinylBrake: {
        // turntable stop over `time` beats: read speed falls from 1 to 0 while the input keeps arriving; repeats every cycle
        const double cb = std::max(1.0 / 16.0, std::fabs(time));
        const long cyc = long(std::floor(beatPhase / cb));
        if (cyc != lastCyc) { lastCyc = cyc; brakeSpeed = 1.0; brakeRead = 0; }  // cyclic (DJM-S11 / REV7 VINYL BRAKE)
        const double T = std::max(64.0, std::fabs(time) * beatFrames() / rateMul());
        if (eng) brakeSpeed = std::max(0.0, brakeSpeed - 1.0 / T);
        brakeRead += 1.0 - brakeSpeed;  // delay grows as the read head slows
        el = ring.read(0, 1.0 + brakeRead) * brakeSpeed; er = ring.read(1, 1.0 + brakeRead) * brakeSpeed;
        el = xl * (1.0 - depth) + el * depth; er = xr * (1.0 - depth) + er * depth; mix = 1.0;
        break;
      }
      default: el = xl; er = xr; mix = 1.0; break;
    }
    beatPhase += beatInc;
    // timed delays/echoes add the wet signal on top of the dry; transform effects replace it
    double ol, orr;
    if (hpf > 0.001 && wetFiltered()) {  // HPF on the wet
      if (hpf != wetHpApplied) { wetHp.set(fs, 20.0 * std::pow(400.0, std::min(hpf, 1.0)), 0.7); wetHpApplied = hpf; }
      el = wetHp.process(0, el, 4); er = wetHp.process(1, er, 4);
    }
    if (lpf > 0.001 && wetFiltered()) {  // LPF on the wet (OPUS-QUAD XY pad lower half): 20 kHz .. 200 Hz
      if (lpf != wetLpApplied) { wetLp.set(fs, 20000.0 * std::pow(0.01, std::min(lpf, 1.0)), 0.7); wetLpApplied = lpf; }
      el = wetLp.process(0, el, 1); er = wetLp.process(1, er, 1);
    }
    if (type == EchoOut) {
      const double dg = eng ? outGain : 1.0;
      ol = sl * dg + mix * el * wg; orr = sr * dg + mix * er * wg;
    } else if (additive()) {
      ol = sl + mix * el * wg; orr = sr + mix * er * wg;  // wet on top of the dry; when off the tail rings out
    } else if (type == Helix) {
      ol = sl * (1.0 - depth * wg) + el * wg; orr = sr * (1.0 - depth * wg) + er * wg;
      if (!eng) { ol = sl + el * wg; orr = sr + er * wg; }
    } else {
      ol = sl + (el - sl) * wg; orr = sr + (er - sr) * wg;
    }
    tailEnergy = 0.9995 * tailEnergy + 0.0005 * (el * el + er * er);
    if (!eng && tailEnergy < 1e-10 && tail) { wetGain.reset(0.0); tailEnergy = 0; }
    l = dl + ol;
    r = dr + orr;
  }
};

// Per-channel sound-colour SPACE (reverb) and DUB ECHO (filtered echo). `amount` = |COLOR| 0..1,
// `side` = sign of COLOR (−1 low-pass flavoured, +1 high-pass flavoured), `param` = PARAMETER 0..1.
struct ColorTail {
  Reverb rv;
  Ring echo;
  dsp::Svf tone, wash;
  Doppler dop;
  double fs = 48000, energy = 0;
  void init(double sampleRate) { fs = sampleRate; rv.init(fs); echo.init(size_t(fs * 2.0)); dop.init(fs); }
  bool ringing() const { return energy > 1e-10; }
  // returns the wet signal to add (the dry passes unchanged); input is sent with `amount`
  inline void process(int kind, double l, double r, double amount, int side, double param, double beatFrames,
                      double& wl, double& wr) {
    if (kind == 4) {  // SPACE
      rv.set(0.35 + 0.6 * param, side < 0 ? 0.2 : 0.95);
      rv.process(l * amount, r * amount, wl, wr);
      wl *= 1.5; wr *= 1.5;
    } else if (kind == 7) {  // PITCH: the channel transposed up to an octave either way (Doppler shifter on its history)
      echo.push(l, r);
      dop.process(echo, std::pow(2.0, side * amount), wl, wr);
    } else if (kind == 6) {  // WASH OUT: echo (1 beat counter-clockwise, 1/2 beat clockwise) into a short reverb, high-passed
      const double D = std::clamp(side < 0 ? beatFrames : 0.5 * beatFrames, 64.0, double(echo.n - 4));
      const double el = echo.read(0, D), er = echo.read(1, D);
      const double fb = 0.5 + 0.45 * param;  // input scaled by (1 - fb): a held note washes at about its own level
      echo.push(l * amount * (1.0 - fb) + el * fb, r * amount * (1.0 - fb) + er * fb);
      double rl, rr;
      rv.set(0.55 + 0.4 * param, 0.8);
      rv.process(el, er, rl, rr);
      wash.set(fs, 80.0 * std::pow(15.0, amount), 0.7);
      wl = wash.process(0, el + 0.8 * rl, 4); wr = wash.process(1, er + 0.8 * rr, 4);
    } else {          // DUB ECHO: 3/4-beat echo, feedback from PARAMETER, filtered in the loop
      const double D = std::clamp(0.75 * beatFrames, 64.0, double(echo.n - 4));
      wl = echo.read(0, D); wr = echo.read(1, D);
      const double fb = 0.35 + 0.55 * param;
      tone.set(fs, side < 0 ? 900.0 + 5000.0 * (1.0 - amount) : 300.0 + 2500.0 * amount, 0.8);
      const int mode = side < 0 ? 1 : 4;
      echo.push(l * amount + tone.process(0, wl, mode) * fb, r * amount + tone.process(1, wr, mode) * fb);
    }
    energy = 0.999 * energy + 0.001 * (wl * wl + wr * wr);
  }
};

// Send/return bus (DJM-V10-style SEND): SHORT DELAY, LONG DELAY, DUB ECHO, REVERB.
struct SendFx {
  Ring ring;
  Reverb rv;
  dsp::Svf tone, loopTone;
  double fs = 48000;
  void init(double sampleRate) { fs = sampleRate; ring.init(size_t(fs * 3.0)); rv.init(fs); }
  // size: feedback / room 0..1, time 0..1, toneCtl −1 (low-pass) … +1 (high-pass)
  inline void process(int type, double l, double r, double size, double time, double toneCtl, double& ol, double& orr) {
    if (type == 3) {
      rv.set(size, 0.5 + 0.5 * std::max(0.0, toneCtl));
      rv.process(l, r, ol, orr);
      ol *= 2.0; orr *= 2.0;
    } else {
      const double base = type == 0 ? 0.03 + 0.17 * time : type == 1 ? 0.2 + 0.8 * time : 0.25 + 0.75 * time;  // seconds
      const double D = std::clamp(base * fs, 16.0, double(ring.n - 4));
      ol = ring.read(0, D); orr = ring.read(1, D);
      const double fb = type == 2 ? 0.45 + 0.5 * size : 0.15 + 0.6 * size;
      double fl = ol * fb, fr = orr * fb;
      if (type == 2) { loopTone.set(fs, 2500.0, 0.7); fl = loopTone.process(0, fl, 1); fr = loopTone.process(1, fr, 1); }
      ring.push(l + fl, r + fr);
    }
    if (std::fabs(toneCtl) > 0.02 && type != 3) {
      const double hz = toneCtl < 0 ? 18000.0 * std::pow(0.02, -toneCtl) : 30.0 * std::pow(60.0, toneCtl);
      tone.set(fs, hz, 0.7);
      ol = tone.process(0, ol, toneCtl < 0 ? 1 : 4);
      orr = tone.process(1, orr, toneCtl < 0 ? 1 : 4);
    }
  }
};

}  // namespace sm::fx
