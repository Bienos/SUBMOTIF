// SUBMOTIF landing page: realistic track waveforms and the example library (ADR-085).
// Every picture of "a track" on the page comes from here, so they all look like what DJ software shows: a peak
// waveform split into three frequency bands (low blue, mid amber, high white), drawn beat by beat from a musical
// structure (kick on every beat, off-beat bass, hats, claps on 2 and 4, pads, stabs, fills before each phrase).
// It is generated, not decoded audio, and the page says so. No network, no inline styles (CSP).
(() => {
  "use strict";
  // ------------------------------------------------------------------------------------------- example library
  // Invented artists and titles in the shape of a real techno library. Tempo, key and energy are the values the
  // demonstrations use; the page labels them as an example library.
  const LIB = [
    { id: 1, a: "Halden", t: "Low Tide", m: "Original Mix", bpm: 124, key: "8A", e: 3, len: 402, g: "Deep techno", st: "rumble", seed: 11 },
    { id: 2, a: "Ilse Varga", t: "Night Bus", m: "Original Mix", bpm: 125, key: "8A", e: 4, len: 377, g: "Hypnotic", st: "rolling", seed: 23 },
    { id: 3, a: "Nils Arvo", t: "Static Bloom", m: "Extended Mix", bpm: 126, key: "9A", e: 4, len: 431, g: "Hypnotic", st: "rumble", seed: 37 },
    { id: 4, a: "Ostra", t: "Dark Matter", m: "Original Mix", bpm: 127, key: "9A", e: 5, len: 395, g: "Techno", st: "offbeat", seed: 41 },
    { id: 5, a: "Teodora K", t: "Velvet Pulse", m: "Dub Mix", bpm: 127, key: "10A", e: 5, len: 448, g: "Dub techno", st: "rumble", seed: 53 },
    { id: 6, a: "Kessler Daum", t: "Concrete Garden", m: "Original Mix", bpm: 128, key: "10A", e: 6, len: 386, g: "Techno", st: "offbeat", seed: 67 },
    { id: 7, a: "Phase Department", t: "Signal Rooms", m: "Original Mix", bpm: 128, key: "11A", e: 6, len: 412, g: "Techno", st: "rolling", seed: 71 },
    { id: 8, a: "Vera Lind", t: "Pressure System", m: "Original Mix", bpm: 129, key: "11A", e: 7, len: 369, g: "Peak time", st: "offbeat", seed: 83 },
    { id: 9, a: "Marek Sol", t: "Glass Run", m: "Original Mix", bpm: 130, key: "12A", e: 7, len: 354, g: "Peak time", st: "rolling", seed: 97 },
    { id: 10, a: "Ruhr Assembly", t: "Furnace 3", m: "Original Mix", bpm: 131, key: "12A", e: 8, len: 341, g: "Hard techno", st: "offbeat", seed: 101 },
    { id: 11, a: "Ana Ferro", t: "Echo Engine", m: "Original Mix", bpm: 132, key: "1A", e: 8, len: 362, g: "Peak time", st: "rolling", seed: 113 },
    { id: 12, a: "Brut Club", t: "Hammer Ritual", m: "Original Mix", bpm: 134, key: "1A", e: 9, len: 328, g: "Hard techno", st: "offbeat", seed: 127 },
    { id: 13, a: "Kalt", t: "Substation", m: "Original Mix", bpm: 126, key: "7A", e: 4, len: 418, g: "Hypnotic", st: "rumble", seed: 131 },
    { id: 14, a: "Yuna Hale", t: "Northern Line", m: "Original Mix", bpm: 128, key: "8A", e: 5, len: 397, g: "Techno", st: "rolling", seed: 149 },
    { id: 15, a: "Mono Archive", t: "Cold Storage", m: "Original Mix", bpm: 129, key: "9A", e: 6, len: 380, g: "Techno", st: "rumble", seed: 151 },
    { id: 16, a: "Dorne", t: "Lunar Drive", m: "Original Mix", bpm: 130, key: "10A", e: 7, len: 366, g: "Peak time", st: "rolling", seed: 163 },
    { id: 17, a: "Selin Aras", t: "Afterhours Prayer", m: "Original Mix", bpm: 125, key: "6A", e: 3, len: 455, g: "Deep techno", st: "rumble", seed: 173 },
    { id: 18, a: "Ostra", t: "Moth Theory", m: "Original Mix", bpm: 131, key: "11A", e: 8, len: 350, g: "Peak time", st: "offbeat", seed: 181 },
    { id: 19, a: "Kessler Daum", t: "Tunnel Vision", m: "Original Mix", bpm: 133, key: "12A", e: 9, len: 334, g: "Hard techno", st: "rolling", seed: 191 },
    { id: 20, a: "Vera Lind", t: "Five AM Light", m: "Original Mix", bpm: 127, key: "8B", e: 5, len: 423, g: "Melodic techno", st: "offbeat", seed: 197 },
    { id: 21, a: "Halden", t: "Granite", m: "Original Mix", bpm: 129, key: "10A", e: 6, len: 391, g: "Techno", st: "offbeat", seed: 211 },
    { id: 22, a: "Nils Arvo", t: "Breathing Walls", m: "Original Mix", bpm: 126, key: "9A", e: 4, len: 440, g: "Hypnotic", st: "rolling", seed: 223 },
    { id: 23, a: "Teodora K", t: "Iron Lung", m: "Original Mix", bpm: 132, key: "12A", e: 8, len: 357, g: "Peak time", st: "offbeat", seed: 227 },
    { id: 24, a: "Marek Sol", t: "Parallel Rain", m: "Original Mix", bpm: 128, key: "7A", e: 5, len: 404, g: "Techno", st: "rumble", seed: 233 },
  ];
  const byId = (id) => LIB.find((x) => x.id === id);
  const name = (x) => `${x.a} – ${x.t}`;
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  // ------------------------------------------------------------------------------------------- structure
  // A section: bars and which parts play. k kick, b bass, h hats, c clap, p pad, s stab/synth, r percussion.
  const SEC = {
    intro: { k: 1, h: 0.6, r: 0.6 }, groove: { k: 1, b: 1, h: 1, c: 1, r: 0.6 }, main: { k: 1, b: 1, h: 1, c: 1, s: 1, r: 1 },
    break: { h: 0.4, p: 1, s: 0.5 }, outro: { k: 1, b: 0.8, h: 0.8, r: 0.5 }, build: { h: 1, c: 1, p: 0.6, s: 0.6, roll: 1 },
  };
  /** A full track as sections, scaled from its length. */
  const fullForm = (x) => {
    const bars = Math.round((x.len / 60) * x.bpm / 4);
    const q = (f) => Math.max(8, Math.round((bars * f) / 8) * 8);
    const r = rng(x.seed * 3 + 1), j = (f) => f * (0.7 + r() * 0.6); // every track is arranged a little differently
    const intro = q(j(0.12)), groove = q(j(0.22)), brk = q(j(0.08)), build = 8, outro = q(j(0.13));
    const main = Math.max(16, bars - intro - groove - brk - build - outro);
    if (r() < 0.5) { const m1 = Math.max(8, Math.round(main / 16) * 8); return [["intro", intro], ["groove", groove], ["break", brk], ["build", build], ["main", m1], ["break", 8], ["main", Math.max(8, main - m1 - 8)], ["outro", outro]]; }
    return [["intro", intro], ["groove", groove], ["break", brk], ["build", build], ["main", main], ["outro", outro]];
  };
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  /**
   * Band envelopes for a track: RES columns per beat, values 0..1. `form` is a list of [sectionName, bars]; default
   * is the track's whole arrangement. Deterministic per track (seeded), so the same track always looks the same.
   */
  const RES = 16;
  function render(x, form) {
    form = form || fullForm(x);
    const r = rng(x.seed);
    const stabPat = Array.from({ length: 16 }, () => (r() < 0.28 ? 0.6 + r() * 0.4 : 0));
    const percPat = Array.from({ length: 16 }, (_, i) => (i % 4 !== 0 && r() < 0.32 ? 0.5 + r() * 0.5 : 0));
    const bassGain = 0.62 + r() * 0.18, kickGain = 0.9 + r() * 0.08, hatGain = 0.5 + r() * 0.25;
    const total = form.reduce((s, f) => s + f[1], 0) * 4 * RES;
    const lo = new Float32Array(total), mid = new Float32Array(total), hi = new Float32Array(total), sec = [];
    let c = 0, barAt = 0;
    for (const [nm, bars] of form) {
      const P = SEC[nm] || SEC.main;
      sec.push({ name: nm, from: barAt, bars });
      for (let bar = 0; bar < bars; bar++) {
        const phraseEnd = (bar % 8) === 7, lastOfSec = bar === bars - 1;
        for (let beat = 0; beat < 4; beat++) {
          for (let k = 0; k < RES; k++, c++) {
            const f = k / RES, s16 = Math.floor(f * 4), f16 = f * 4 - s16, step = beat * 4 + s16;
            // a little sustained body under the hits, as real mixes have (reverb tails, pads, room)
            let L = 0.02 + (P.b ? 0.14 * P.b : 0) + (P.k ? 0.04 : 0), M = 0.03 + (P.s ? 0.1 : 0) + (P.c ? 0.04 : 0) + (P.r ? 0.04 : 0), H = 0.02 + (P.h ? 0.07 * P.h : 0);
            const fill = P.k && phraseEnd && beat === 3;
            if (P.k && !(lastOfSec && nm === "groove" && beat === 3 && bar % 2)) {
              L += kickGain * Math.exp(-f * 5.2); M += 0.3 * Math.exp(-f * 30); H += 0.1 * Math.exp(-f * 60);
            }
            if (P.b) {
              if (x.st === "offbeat") { const g = f >= 0.5 ? Math.exp(-(f - 0.5) * 4.2) * Math.min(1, (f - 0.5) * 30) : 0; L += P.b * bassGain * g; M += P.b * 0.18 * g; }
              else if (x.st === "rolling") { const g = s16 > 0 ? Math.exp(-f16 * 3.2) * Math.min(1, f16 * 25) : 0; L += P.b * bassGain * 0.82 * g; M += P.b * 0.16 * g; }
              else { const g = (1 - Math.exp(-f * 4.5)) * 0.9; L += P.b * bassGain * 0.62 * g; M += P.b * 0.08 * g; }
            }
            if (P.h) {
              const open = f >= 0.5 ? Math.exp(-(f - 0.5) * 11) : 0, closed = Math.exp(-f16 * 22) * (s16 % 2 ? 0.55 : 0.35);
              H += P.h * hatGain * (open * 0.95 + closed); M += P.h * 0.05 * open;
            }
            if (P.c && (beat === 1 || beat === 3)) { const g = Math.exp(-f * 13); M += P.c * 0.5 * g; H += P.c * 0.42 * g; }
            if (P.r && percPat[step]) { const g = Math.exp(-f16 * 9) * percPat[step]; M += P.r * 0.36 * g; H += P.r * 0.16 * g; }
            if (P.s && stabPat[step]) { const g = Math.exp(-f16 * 2.6) * stabPat[step]; M += P.s * 0.5 * g; H += P.s * 0.14 * g; }
            if (P.p) { const sw = 0.5 + 0.5 * Math.sin((barAt + bar + beat / 4 + f / 4) * 0.7); M += P.p * (0.22 + 0.12 * sw); H += P.p * 0.06; L += P.p * 0.06; }
            if (P.roll) { const dens = bar < bars / 2 ? 2 : bar < bars - 2 ? 4 : 8; const ff = (f * dens) % 1, g = Math.exp(-ff * 10) * (0.35 + 0.55 * (bar + beat / 4) / bars); M += g * 0.6; H += g * 0.45; }
            if (fill) { const g = Math.exp(-f16 * 12) * 0.55; M += g * 0.5; H += g * 0.4; }
            const n = 0.86 + r() * 0.28;
            lo[c] = Math.min(1, L * n); mid[c] = Math.min(1, M * (0.9 + r() * 0.2)); hi[c] = Math.min(1, H * (0.88 + r() * 0.24));
          }
        }
      }
      barAt += bars;
    }
    return { meta: x, res: RES, beats: total / RES, bars: barAt, lo, mid, hi, sec };
  }

  // ------------------------------------------------------------------------------------------- drawing
  const COL = { lo: [44, 108, 255], mid: [255, 166, 61], hi: [246, 243, 234] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  /** Sets the canvas backing store to its CSS size times the pixel ratio; returns [w, h] in CSS pixels. */
  function fit(cv) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [r.width, r.height, ctx];
  }
  /**
   * Draws beats [b0, b1) of a rendered track into the box (x, y, w, h), mirrored around the middle.
   * o.gain(beat) -> {lo, mid, hi} multiplies each band (EQ and fader); o.ghost draws the unprocessed waveform faintly
   * underneath; o.alpha fades the whole lane; o.mono draws in one colour (overviews of the other deck).
   */
  function draw(ctx, tr, x, y, w, h, b0, b1, o = {}) {
    const n = tr.lo.length, per = (b1 - b0) / w, mid = y + h / 2, half = h / 2 - 1;
    const step = Math.max(1, Math.round(w / 900)) ;
    const layer = (band, scale, col, a, g) => {
      ctx.fillStyle = rgba(col, a);
      ctx.beginPath();
      for (let px = 0; px < w; px += step) {
        const c0 = Math.floor((b0 + px * per) * tr.res), c1 = Math.max(c0 + 1, Math.floor((b0 + (px + step) * per) * tr.res));
        if (c1 <= 0 || c0 >= n) continue;
        let v = 0, sum = 0, k = 0;
        for (let c = Math.max(0, c0); c < Math.min(n, c1); c++) { const x = tr[band][c]; if (x > v) v = x; sum += x; k++; }
        if (k > 3) v = 0.5 * v + 0.5 * (sum / k) * 1.15; // zoomed out: between peak and average, as overviews look
        if (g) v *= g((c0 + c1) / 2 / tr.res)[band];
        const hh = Math.max(v > 0.02 ? 0.6 : 0, v * scale * half);
        ctx.rect(x + px, mid - hh, step, hh * 2);
      }
      ctx.fill();
    };
    const A = o.alpha == null ? 1 : o.alpha;
    if (o.ghost && o.gain) { layer("lo", 1, [120, 128, 140], 0.16 * A); layer("mid", 0.86, [120, 128, 140], 0.12 * A); }
    layer("lo", 1, COL.lo, 0.95 * A, o.gain);
    layer("mid", 0.74, COL.mid, 0.9 * A, o.gain);
    layer("hi", 0.44, COL.hi, 0.82 * A, o.gain);
  }
  /** Beat grid: thin lines on beats, stronger on bars, numbered every `label` bars when given. */
  function grid(ctx, x, y, w, h, b0, b1, o = {}) {
    const pxPerBeat = w / (b1 - b0);
    ctx.save();
    for (let b = Math.ceil(b0); b < b1; b++) {
      const px = x + (b - b0) * pxPerBeat, bar = b % 4 === 0;
      if (!bar && pxPerBeat < 6) continue;
      ctx.fillStyle = bar ? (b % 64 === 0 && o.phrase ? "rgba(201,250,54,.55)" : "rgba(233,235,228,.22)") : "rgba(233,235,228,.07)";
      ctx.fillRect(Math.round(px), y, 1, h);
      if (bar && o.label && (b / 4) % o.label === 0) {
        ctx.fillStyle = "rgba(233,235,228,.45)"; ctx.font = "600 10px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillText(String(b / 4 + 1 + (o.offset || 0)), Math.round(px) + 3, y + 11);
      }
    }
    ctx.restore();
  }
  /** Whole-track overview into a small canvas (library rows, deck headers). */
  function overview(cv, x, o = {}) {
    const [w, h, ctx] = fit(cv);
    ctx.clearRect(0, 0, w, h);
    const tr = render(x);
    draw(ctx, tr, 0, 0, w, h, 0, tr.beats, o);
    return tr;
  }
  window.SMW = { LIB, byId, name, mmss, render, draw, grid, fit, overview, RES, COL, rgba };
})();
