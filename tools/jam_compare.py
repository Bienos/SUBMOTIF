#!/usr/bin/env python3
"""Compares the landing sketch's offline renders with real techno tracks (ADR-087).

Usage: python3 -I tools/jam_compare.py <reference-dir> <render-dir> [<render-dir> ...]
<reference-dir> holds WAV excerpts of real tracks (ref-*.wav, 44.1 kHz stereo); <render-dir> holds the output of
tools/jam_render.js (jam-*.wav). Every clip is normalised to -13 dB RMS, then measured: band RMS (sub 30-60, low 60-150,
lmid 150-500, mid 500-2k, hmid 2-6k, high 6-16k Hz), the median level of 20 ms frames above 4 kHz (how much high end is
there most of the time), the spread of those frames (p95-p10: hats as ticks vs a constant wash), the spectral flatness at
5-15 kHz (1 = white noise, low = metallic/tonal), the 10th percentile of 20 ms frames below 150 Hz (bass in the gaps) and a
tempo estimate. Each render lists the measures that fall outside the references' range. Reference audio is not kept in
the repository (licences differ per track); VALIDATION/RESULTS/jam_sound.md lists the tracks used.
"""
import glob, sys, wave
import numpy as np

SR = 44100
BANDS = [("sub", 30, 60), ("low", 60, 150), ("lmid", 150, 500), ("mid", 500, 2000), ("hmid", 2000, 6000), ("high", 6000, 16000)]
COLS = [b[0] for b in BANDS] + ["hfMed", "hfPulse", "flat", "lowGap"]

def load(path, render):
    w = wave.open(path); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2) / 32768.0
    if render: x = x[SR:-int(SR * 2.5)]  # skip the first second and the silent render tail
    m = x.mean(1); return m / np.sqrt((m ** 2).mean()) * 10 ** (-13 / 20)

def bandpass(X, fr, lo, hi, n): return np.fft.irfft(np.where((fr >= lo) & (fr < hi), X, 0), n)

def frames(x, n=882):
    k = len(x) // n; return 20 * np.log10(np.sqrt((x[:k * n].reshape(k, n) ** 2).mean(1)) + 1e-9)

def tempo(low):
    hop = 441; e = np.abs(low)[: len(low) // hop * hop].reshape(-1, hop).mean(1)
    d = np.maximum(np.diff(e), 0); d -= d.mean(); ac = np.correlate(d, d, "full")[len(d) - 1:]
    bpm = 60 * (SR / hop) / np.maximum(np.arange(len(ac)), 1); m = (bpm > 110) & (bpm < 160)
    return float(bpm[m][np.argmax(ac[m])])

def measure(path, render):
    x = load(path, render); n = len(x); X = np.fft.rfft(x); fr = np.fft.rfftfreq(n, 1 / SR)
    m = {k: 10 * np.log10((bandpass(X, fr, lo, hi, n) ** 2).mean() + 1e-12) for k, lo, hi in BANDS}
    hf = frames(bandpass(X, fr, 4000, 16000, n)); low = bandpass(X, fr, 30, 150, n)
    flat = []
    for i in range(0, n - 2048, 4096):
        sp = np.abs(np.fft.rfft(x[i:i + 2048] * np.hanning(2048)))[232:697] ** 2 + 1e-15
        if sp.mean() > 1e-9: flat.append(np.exp(np.log(sp).mean()) / sp.mean())
    m.update(bpm=tempo(low), hfMed=np.percentile(hf, 50), hfPulse=np.percentile(hf, 95) - np.percentile(hf, 10),
             flat=float(np.median(flat)), lowGap=np.percentile(frames(low), 10))
    return m

def row(name, m, extra=""):
    print("%-34s %4.0f | " % (name[:34], m.get("bpm", 0)) + " ".join("%6.2f" % m[k] if k == "flat" else "%6.1f" % m[k] for k in COLS) + extra)

def main():
    refs = {p: measure(p, False) for p in sorted(glob.glob(sys.argv[1] + "/ref-*.wav"))}
    if not refs: sys.exit("no ref-*.wav in " + sys.argv[1])
    print("%-34s %4s | " % ("clip", "bpm") + " ".join("%6s" % k for k in COLS))
    for p, m in refs.items(): row(p.split("ref-", 1)[1], m)
    lo = {k: min(m[k] for m in refs.values()) for k in COLS}; hi = {k: max(m[k] for m in refs.values()) for k in COLS}
    print("-" * 118); row("reference median (%d tracks)" % len(refs), {k: float(np.median([m[k] for m in refs.values()])) for k in COLS})
    row("reference min", lo); row("reference max", hi); print("-" * 118)
    for d in sys.argv[2:]:
        for p in sorted(glob.glob(d + "/jam-*.wav")):
            if "drop" in p: continue
            m = measure(p, True); out = [k for k in COLS if m[k] < lo[k] or m[k] > hi[k]]
            row(d.rstrip("/").split("/")[-1] + ":" + p.split("jam-", 1)[1], m, "   outside: " + (",".join(out) or "-"))

if __name__ == "__main__":
    main()
