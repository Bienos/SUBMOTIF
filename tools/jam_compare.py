#!/usr/bin/env python3
"""Compares the landing sketch's offline renders with real techno tracks of the same style (ADR-088, ADR-089).

Usage:
  python3 -I tools/jam_compare.py <reference-dir> <render-dir> [<render-dir> ...]
<reference-dir> holds WAV excerpts of real tracks named seg-<style>-<anything>.wav (44.1 kHz stereo); <render-dir> holds the output
of tools/jam_render.js (jam-<style>.wav) or tools/booth_render.js (booth-<style>-<id>-main.wav, ADR-090). Each render is compared with the references of its own style (and, for styles without
references, with all of them). Everything is normalised to -13 dB RMS first.

Measures (all heuristics for comparison, not standards):
  sub/low/lmid/mid/hmid/high  band RMS (dB) at 30-60, 60-150, 150-500, 500-2k, 2-6k, 6-16k Hz
  hfMed     median level of 20 ms frames above 4 kHz: how much high end there is most of the time
  flat      spectral flatness at 5-15 kHz (1 = white noise, low = metallic or tonal)
  lowGap    10th percentile of 20 ms frames below 150 Hz: bass left in the gaps between kicks
  kHz       kick pitch: strongest frequency 40-130 Hz, 30-150 ms after each beat
  kDec      kick decay: ms from the beat's low-band peak to -20 dB, averaged over beats
  hatC      spectral centroid above 4 kHz (kHz): hat brightness
  hatDec    ms for the high band to fall 12 dB after its peak, averaged over 16th steps
  offb      high-band energy on the off-beat 16th relative to the beat's average (dB): off-beat emphasis
  wMid/wHi  side-to-mid ratio (dB) at 200-2k and above 2 kHz: stereo width
"""
import glob, os, sys, wave
import numpy as np

SR = 44100
BANDS = [("sub", 30, 60), ("low", 60, 150), ("lmid", 150, 500), ("mid", 500, 2000), ("hmid", 2000, 6000), ("high", 6000, 16000)]
COLS = [b[0] for b in BANDS] + ["hfMed", "flat", "lowGap", "kHz", "kDec", "hatC", "hatDec", "offb", "wMid", "wHi"]

def load(path, render):
    w = wave.open(path); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2) / 32768.0
    if render: x = x[SR:-int(SR * 2.5)]  # skip the first second and the silent render tail
    g = 10 ** (-13 / 20) / np.sqrt((x.mean(1) ** 2).mean()); return x * g

def bp(x, lo, hi):
    X = np.fft.rfft(x); fr = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(np.where((fr >= lo) & (fr < hi), X, 0), len(x))

def frames(x, n=882):
    k = len(x) // n; return 20 * np.log10(np.sqrt((x[:k * n].reshape(k, n) ** 2).mean(1)) + 1e-9)

def envelope(x, hop):
    k = len(x) // hop; return np.sqrt((x[:k * hop].reshape(k, hop) ** 2).mean(1)) + 1e-9

def grid(low):
    """tempo and the sample position of the first beat, from the low-band onset envelope"""
    hop = 441; e = envelope(low, hop); d = np.maximum(np.diff(e), 0); d -= d.mean()
    ac = np.correlate(d, d, "full")[len(d) - 1:]; lag = np.arange(len(ac))
    bpm = 60 * (SR / hop) / np.maximum(lag, 1); ok = (bpm > 110) & (bpm < 160); L = lag[ok][np.argmax(ac[ok])]
    period = L * hop; phases = [(d[p::L][: len(d) // L - 1]).sum() for p in range(L)]
    return 60 * SR / period, int(np.argmax(phases) * hop), period

def measure(path, render):
    x = load(path, render); m_ = x.mean(1); s_ = (x[:, 0] - x[:, 1]) / 2; n = len(m_)
    m = {k: 10 * np.log10((bp(m_, lo, hi) ** 2).mean() + 1e-12) for k, lo, hi in BANDS}
    hi4 = bp(m_, 4000, 16000); low = bp(m_, 40, 130)
    hf = frames(hi4); m["hfMed"] = np.percentile(hf, 50); m["lowGap"] = np.percentile(frames(bp(m_, 30, 150)), 10)
    flat = []
    for i in range(0, n - 2048, 4096):
        sp = np.abs(np.fft.rfft(m_[i:i + 2048] * np.hanning(2048)))[232:697] ** 2 + 1e-15
        if sp.mean() > 1e-9: flat.append(np.exp(np.log(sp).mean()) / sp.mean())
    m["flat"] = float(np.median(flat))
    bpm, first, period = grid(low); m["bpm"] = bpm
    beats = np.arange(first, n - int(period), period).astype(int)
    # kick pitch and decay, beat by beat
    pitches, decs = [], []
    for b in beats:
        seg = low[b: b + int(period)]
        if len(seg) < int(period) or np.abs(seg).max() < 1e-4: continue
        e = 20 * np.log10(envelope(seg, 44)); pk = int(np.argmax(e[:20])); below = np.nonzero(e[pk:] < e[pk] - 20)[0]
        if len(below): decs.append((below[0]) * 1000 * 44 / SR)
        w = m_[b + int(0.03 * SR): b + int(0.15 * SR)]
        if len(w) > 1000:
            sp = np.abs(np.fft.rfft(w * np.hanning(len(w)), 16384)); fr = np.fft.rfftfreq(16384, 1 / SR); k = (fr > 40) & (fr < 130)
            pitches.append(fr[k][np.argmax(sp[k])])
    m["kHz"] = float(np.median(pitches)) if pitches else 0; m["kDec"] = float(np.median(decs)) if decs else 0
    # hats: brightness, decay per 16th, off-beat emphasis
    S = np.abs(np.fft.rfft(hi4)) ** 2; fr = np.fft.rfftfreq(n, 1 / SR); m["hatC"] = float((S * fr).sum() / S.sum() / 1000)
    step = period / 4; he = envelope(hi4, 44); per16 = [[], [], [], []]; hd = []
    for b in beats:
        for q in range(4):
            a = int((b + q * step) / 44); z = int((b + (q + 1) * step) / 44); seg = he[a:z]
            if len(seg) < 5: continue
            per16[q].append((seg ** 2).mean()); s = 20 * np.log10(seg); pk = int(np.argmax(s)); below = np.nonzero(s[pk:] < s[pk] - 12)[0]
            if len(below): hd.append(below[0] * 1000 * 44 / SR)
    p = [np.mean(v) for v in per16]; m["offb"] = 10 * np.log10(p[2] / np.mean(p)); m["hatDec"] = float(np.median(hd)) if hd else 0
    for k, lo, hi in [("wMid", 200, 2000), ("wHi", 2000, 16000)]:
        mm = bp(m_, lo, hi); ss = bp(s_, lo, hi); m[k] = 10 * np.log10((ss ** 2).mean() / ((mm ** 2).mean() + 1e-12) + 1e-9)
    return m

FMT = {"flat": "%6.2f", "hatC": "%6.1f", "kHz": "%6.0f", "kDec": "%6.0f", "hatDec": "%6.0f"}
def row(name, m, extra=""):
    print("%-30s %4.0f | " % (name[:30], m.get("bpm", 0)) + " ".join((FMT.get(k, "%6.1f")) % m[k] for k in COLS) + extra)

def main():
    refs = {}
    for p in sorted(glob.glob(os.path.join(sys.argv[1], "seg-*.wav"))):
        style = os.path.basename(p).split("-")[1]; refs.setdefault(style, []).append((p, measure(p, False)))
    allm = [m for v in refs.values() for _, m in v]
    print("%-30s %4s | " % ("clip", "bpm") + " ".join("%6s" % k for k in COLS))
    for d in sys.argv[2:]:
        for p in sorted(glob.glob(os.path.join(d, "jam-*.wav"))) + sorted(glob.glob(os.path.join(d, "booth-*-main.wav"))):
            if "drop" in p: continue
            b = os.path.basename(p); style = b.split("-")[1] if b.startswith("booth-") else b[4:-4]; group = [m for _, m in refs.get(style, [])] or allm
            print("=" * 150); print("%s (%d reference excerpts)" % (style.upper(), len(group)))
            for rp, rm in refs.get(style, []): row("  " + os.path.basename(rp)[4 + len(style) + 1:-4], rm)
            med = {k: float(np.median([g[k] for g in group])) for k in COLS}; lo = {k: min(g[k] for g in group) for k in COLS}; hi = {k: max(g[k] for g in group) for k in COLS}
            row("  reference median", med); row("  reference min", lo); row("  reference max", hi)
            m = measure(p, True); out = [k for k in COLS if m[k] < lo[k] or m[k] > hi[k]]
            tag = b[6:-9] if b.startswith("booth-") else style
            row("> " + os.path.basename(d.rstrip("/")) + ":" + tag, m, "   outside: " + (",".join(out) or "-"))

if __name__ == "__main__":
    main()
