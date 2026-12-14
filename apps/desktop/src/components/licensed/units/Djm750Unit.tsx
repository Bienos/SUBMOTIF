// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-750MK2 top panel (320 × 374.5 mm: the panel
// itself with its front lip; the spec sheet's 387.9 mm depth includes the rear terminals). Every position below is measured
// in pixels on the official 2969 × 3574 top-down product image (panel spans x 0…2884, y 125…3500, top plate ends at 3445)
// and converted with X()/Y()/L().
// Behaviour follows the DJM-750MK2 operating instructions (behaviour table: scratchpad/behaviour/lic-djm750mk2.md):
// SOUND COLOR FX keys blink while selected and cancel on a second press, BEAT FX (11 types) with AUTO/TAP (TAP only in TAP
// mode, ≥ 2 taps, beat → 1/1, TAP + TIME sets the BPM, + AUTO/TAP in 0.1 steps), beat ◀ ▶ with the manual's per-type ranges
// (the beat row blinks when the beat is outside the type's TIME limits), TIME (ms), the effect name / channel shown for a
// second on changes, the UTILITY screen (long press) for the settings the app has, master CUE, booth. Hardware the app does
// not have (microphone, USB audio, send/return effector or mobile device, input selectors) is disabled with the reason.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { dbFmt, NA, type MixerProps } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 320 / 2884;                        // mm per reference pixel (panel width 320 mm = 2884 px)
const X = (p: number) => p * K;
const Y = (p: number) => (p - 125) * K;
const L = (p: number) => p * K;
const W = 320, H = +(3375 * K).toFixed(1);   // 374.5 mm
const LIP = 3445;                            // top plate ends, front lip below
const CH = [665, 1053, 1441, 1829];          // channel centre lines (px)
const XL = 250;                              // left (mic / colour FX / headphones) column centre
const XM = 2190;                             // master column centre
const XR = 2595;                             // beat FX column centre
const EQ_Y = [932, 1210, 1487];              // HI / MID / LOW knob rows

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#cfcfcf", LINE = "#bdbdbd";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

// --- static artwork (string → injected once as the unit background) --------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
/** Legend centred (vertically) on reference pixel (x, y); size in mm. */
const tx = (x: number, y: number, s: string, size = 3.4, o: TO = {}) => {
  const z = size * 0.93;   // the unit's legend face is narrower than the UI sans: same cap height, tighter set
  return `<text x="${f(X(x))}" y="${f(Y(y) + z * 0.36)}" font-size="${f(z)}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 600}" letter-spacing="${o.ls ?? -0.06}">${esc(s)}</text>`;
};
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.4) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const pl = (pts: [number, number][], c = INK, w = 0.4) =>
  `<path d="M${pts.map(([x, y]) => `${f(X(x))} ${f(Y(y))}`).join("L")}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const dot = (x: number, y: number, r = 0.55, c = INK) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${r}" fill="${c}"/>`;
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(26);
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r + 0.8)}" fill="#050505"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#d750-screw)" stroke="#4a4a4a" stroke-width=".35"/>`
    + `<path d="M${f(cx - r * 0.45)} ${f(cy)}h${f(r * 0.9)}M${f(cx)} ${f(cy - r * 0.45)}v${f(r * 0.9)}" stroke="#020202" stroke-width=".55"/>`;
};
/** Printed knob scale: dots every 30° (pointer travel ±135°), end ticks at ±148°, optional centre line. Radius in px. */
const dots = (x: number, y: number, R: number, o: { top?: "dot" | "line" } = {}) => {
  const cx = X(x), cy = Y(y), r = L(R);
  let s = "";
  for (let a = -120; a <= 120; a += 30) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && o.top === "line") s += `<path d="M${f(cx)} ${f(cy - r - 0.6)}v2.2" stroke="${INK}" stroke-width=".5"/>`;
    else s += `<circle cx="${f(cx + c * r)}" cy="${f(cy + q * r)}" r=".55" fill="${INK}"/>`;
  }
  for (const a of [-148, 148]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(cx + c * (r - 2.4))} ${f(cy + q * (r - 2.4))}L${f(cx + c * (r + 0.2))} ${f(cy + q * (r + 0.2))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
const arcPath = (x: number, y: number, R: number, a0: number, a1: number) => {
  const cx = X(x), cy = Y(y), r = L(R);
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.1)}" cy="${f(Y(y) + L(r) * 0.22)}" r="${f(L(r) * 1.28)}" fill="url(#d750-shadow)"/>`;
const laptop = (x: number, y: number, s = 1) =>
  `<rect x="${f(X(x) - 1.7 * s)}" y="${f(Y(y) - 1.5 * s)}" width="${f(3.4 * s)}" height="${f(2.3 * s)}" fill="none" stroke="${INK}" stroke-width=".4"/><path d="M${f(X(x) - 2.4 * s)} ${f(Y(y) + 1.2 * s)}h${f(4.8 * s)}" stroke="${INK}" stroke-width=".55"/>`;
/** Grey dotted legend band (MIC, MASTER, …) with its title. */
const band = (x0: number, y0: number, x1: number, y1: number, title: string, size = 5.0) =>
  box(x0, y0, x1, y1, "url(#d750-bandg)", "none", 0.3) + box(x0, y0, x1, y1, "url(#d750-dots)", "none", 0.3) + tx((x0 + x1) / 2, (y0 + y1) / 2, title, size, { w: 600, c: "#e6e6e6" });
/** Black box with a light "−∞" (the EQ kill legend). */
const killMark = (x: number, y: number) => box(x - 24, y - 12, x + 24, y + 12, "#cfcfcf", "none", 0.3) + tx(x, y, "−∞", 2.9, { c: "#0c0c0c", w: 700 });
/** Fader-curve legend glyphs (filled ramps) and crossfader-curve glyphs (crossing lines). */
const rampIcon = (x: number, y: number, k: number) => {
  const x0 = X(x - 26), x1 = X(x + 26), yb = Y(y + 12), yt = Y(y - 12);
  const d = k === 0 ? `M${f(x0)} ${f(yb)}Q${f(x1 - 1.8)} ${f(yb)} ${f(x1)} ${f(yt)}V${f(yb)}Z` : k === 1 ? `M${f(x0)} ${f(yb)}L${f(x1)} ${f(yt)}V${f(yb)}Z`
    : `M${f(x0)} ${f(yb)}Q${f(x0 + 0.7)} ${f(yt)} ${f(x0 + 2.2)} ${f(yt)}H${f(x1)}V${f(yb)}Z`;
  return `<path d="${d}" fill="${INK}"/>`;
};
const xfIcon = (x: number, y: number, k: number) => {
  const a = X(x - 22), b = X(x + 22), yb = Y(y + 12), yt = Y(y - 12), m = X(x);
  const d = k === 0 ? `M${f(a)} ${f(yb)}L${f(m - 0.9)} ${f(yt)}H${f(m + 0.9)}L${f(b)} ${f(yb)}M${f(a)} ${f(yt)}H${f(m + 0.9)}M${f(m - 0.9)} ${f(yt)}H${f(b)}`
    : k === 1 ? `M${f(a)} ${f(yt)}Q${f(m)} ${f(yb + 1.4)} ${f(b)} ${f(yt)}M${f(a)} ${f(yb)}Q${f(m)} ${f(yt - 1.4)} ${f(b)} ${f(yb)}`
    : `M${f(a)} ${f(yt)}L${f(b)} ${f(yb)}M${f(a)} ${f(yb)}L${f(b)} ${f(yt)}`;
  return `<path d="${d}" stroke="${INK}" stroke-width=".5" fill="none"/>`;
};
/** Channel / master meter LED rows: one printed label per pair of LEDs (pair centres 69.5 px apart, LEDs ±15 px). */
const PAIR = (i: number) => 765.5 + i * 69.5;
const LED_Y = Array.from({ length: 22 }, (_, k) => PAIR(k >> 1) + (k & 1 ? 15 : -15));
const meterBack = (x: number) => box(x - 18, 708, x + 18, 1517, "#060606", "#3a3a3a", 0.9, 0.4);

const DEFS = `<defs>
<linearGradient id="d750-shx" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".76"/><stop offset=".02" stop-color="#fff" stop-opacity=".74"/><stop offset=".07" stop-color="#fff" stop-opacity=".65"/><stop offset=".10" stop-color="#fff" stop-opacity=".55"/><stop offset=".146" stop-color="#fff" stop-opacity=".40"/><stop offset=".187" stop-color="#fff" stop-opacity=".30"/><stop offset=".215" stop-color="#fff" stop-opacity=".24"/><stop offset=".277" stop-color="#fff" stop-opacity=".14"/><stop offset=".347" stop-color="#fff" stop-opacity=".08"/><stop offset=".45" stop-color="#fff" stop-opacity=".055"/><stop offset=".55" stop-color="#fff" stop-opacity=".035"/><stop offset=".7" stop-color="#fff" stop-opacity=".015"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="d750-shy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".01" stop-color="#f6f6f6"/><stop offset=".144" stop-color="#a3a3a3"/><stop offset=".26" stop-color="#6e6e6e"/><stop offset=".41" stop-color="#454545"/><stop offset=".556" stop-color="#171717"/><stop offset=".74" stop-color="#050505"/><stop offset="1" stop-color="#000"/></linearGradient>
<mask id="d750-shm" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#d750-shy)"/></mask>
<linearGradient id="d750-base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#121212"/><stop offset="1" stop-color="#0b0b0b"/></linearGradient>
<radialGradient id="d750-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="d750-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#4a4a4a"/><stop offset=".55" stop-color="#2a2a2a"/><stop offset="1" stop-color="#161616"/></radialGradient>
<radialGradient id="d750-kg" cx="40%" cy="30%" r="75%"><stop stop-color="#bdbdbd"/><stop offset=".6" stop-color="#8c8c8c"/><stop offset="1" stop-color="#666"/></radialGradient>
<linearGradient id="d750-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ececec"/><stop offset=".22" stop-color="#5e5e5e"/><stop offset=".45" stop-color="#d6d6d6"/><stop offset=".6" stop-color="#3e3e3e"/><stop offset=".8" stop-color="#b8b8b8"/><stop offset="1" stop-color="#303030"/></linearGradient>
<linearGradient id="d750-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#d8d8d8"/><stop offset="1" stop-color="#8a8a8a"/></linearGradient>
<radialGradient id="d750-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3a3a3a"/><stop offset="1" stop-color="#0e0e0e"/></radialGradient>
<linearGradient id="d750-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".12" stop-color="#262626"/><stop offset=".4" stop-color="#1a1a1a"/><stop offset=".6" stop-color="#1a1a1a"/><stop offset=".88" stop-color="#262626"/><stop offset="1" stop-color="#101010"/></linearGradient>
<linearGradient id="d750-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#141414"/><stop offset=".3" stop-color="#3a3a3a"/><stop offset=".42" stop-color="#d0d0d0"/><stop offset=".56" stop-color="#8a8a8a"/><stop offset=".64" stop-color="#2a2a2a"/><stop offset="1" stop-color="#141414"/></linearGradient>
<linearGradient id="d750-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2a2a2a"/><stop offset=".3" stop-color="#4e4e4e"/><stop offset=".7" stop-color="#424242"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
<radialGradient id="d750-blue" cx="45%" cy="42%" r="65%"><stop stop-color="#a6e6fc"/><stop offset=".55" stop-color="#6cb4f6"/><stop offset="1" stop-color="#3a6ee6"/></radialGradient>
<linearGradient id="d750-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".5" stop-color="#181818"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="d750-glare" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".16"/><stop offset=".45" stop-color="#fff" stop-opacity=".07"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="d750-gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f6e09a"/><stop offset=".5" stop-color="#a07a24"/><stop offset="1" stop-color="#eccf70"/></linearGradient>
<linearGradient id="d750-bandg" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#5a5a5a"/><stop offset=".55" stop-color="#3c3c3c"/><stop offset="1" stop-color="#262626"/></linearGradient>
<pattern id="d750-dots" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><circle cx=".55" cy=".55" r=".2" fill="#a6a6a6" fill-opacity=".55"/></pattern>
<pattern id="d750-dotsl" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><rect width="1.1" height="1.1" fill="#3a3a3a"/><circle cx=".55" cy=".55" r=".2" fill="#9a9a9a"/></pattern>
<pattern id="d750-dotsd" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><rect width="1.1" height="1.1" fill="#121212"/><circle cx=".55" cy=".55" r=".19" fill="#5a5a5a"/></pattern>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // panel and front lip
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.5" fill="url(#d750-base)" stroke="#040404" stroke-width=".6"/>`);
  s.push(`<rect x=".3" y="${f(Y(LIP))}" width="${W - 0.6}" height="${f(H - Y(LIP) - 0.3)}" fill="#1e1e1e"/><path d="M0 ${f(Y(LIP))}H${W}" stroke="#050505" stroke-width=".5"/>`);
  s.push(`<path d="M.5 .4H${W - 0.5}" stroke="#4a4a4a" stroke-width=".45"/>`);

  // section lines
  const SEP = L(9);
  s.push(ln(458, 245, 458, 3283, LINE, SEP), ln(2037, 245, 2037, 3283, LINE, SEP), ln(2321, 245, 2321, 3283, LINE, SEP));
  for (const cx of CH.slice(0, 3)) {
    const x = cx + 194;
    s.push(ln(x, 327, x, 2262, LINE, SEP));
    if (cx === CH[1]) s.push(ln(x, 2742, x, 2905, LINE, SEP), ln(x, 2985, x, 3035, LINE, SEP)); else s.push(ln(x, 2742, x, 3035, LINE, SEP));
  }
  for (const [x, y] of [[72, 203], [928, 203], [1962, 205], [2817, 205], [72, 1074], [2817, 980], [512, 2190], [1247, 2190], [1983, 2192], [2383, 1996], [2817, 2142],
    [72, 2527], [2817, 2788], [1247, 2945], [2385, 3093], [72, 3358], [512, 3358], [1983, 3358], [2817, 3358]]) s.push(screw(x, y));

  // ---- USB / POWER legends
  s.push(laptop(242, 176, 1.15), tx(340, 178, "USB", 3.9, { w: 600 }), pl([[396, 177], [462, 177], [462, 150]], INK, 0.45));
  s.push(`<path d="${arcPath(2518, 182, 15, 35, 325)}" stroke="${INK}" stroke-width=".5" fill="none"/>`, ln(2518, 160, 2518, 182, INK, 0.5), pl([[2550, 183], [2617, 183], [2617, 150]], INK, 0.45));

  // ---- MIC
  s.push(band(60, 403, 440, 455, "MIC"));
  s.push(tx(XL, 553, "LEVEL", 3.6), shade(XL, 668, 66), dots(XL, 668, 88), tx(165, 765, "−∞", 3.4), tx(316, 765, "0", 3.4));
  for (const [y, n] of [[932, "HI"], [1210, "LOW"]] as [number, string][]) {
    s.push(tx(XL, y - 114, n, 3.6), shade(XL, y, 66), dots(XL, y, 88, { top: "line" }), tx(172, y + 104, "−12", 3.4), tx(322, y + 104, "+12", 3.4));
  }
  s.push(pl([[369, 936], [397, 936], [397, 1047]], INK, 0.4), pl([[397, 1103], [397, 1210], [369, 1210]], INK, 0.4), tx(397, 1074, "EQ", 3.6));
  s.push(tx(178, 1400, "OFF", 3.2), tx(248, 1400, "ON", 3.2), tx(350, 1400, "TALK OVER", 3.2));
  s.push(pl([[178, 1421], [178, 1435], [357, 1435], [357, 1421]], INK, 0.35), dot(223, 1435, 0.6), dot(250, 1435, 0.6), dot(277, 1435, 0.6));

  // ---- SOUND COLOR FX
  s.push(box(60, 1667, 442, 2250, "url(#d750-dotsl)", "none", 0.5));
  s.push(tx(XL, 1830, "SOUND COLOR FX", 4.3, { c: "#e8e8e8" }));
  s.push(tx(XL, 2010, "PARAMETER", 3.6, { c: "#e8e8e8" }), shade(XL, 2130, 66), dots(XL, 2130, 88, { top: "line" }), tx(168, 2225, "MIN", 3.2, { c: "#e8e8e8" }), tx(340, 2225, "MAX", 3.2, { c: "#e8e8e8" }));

  // ---- HEADPHONES
  s.push(band(60, 2270, 440, 2320, "HEADPHONES", 4.6));
  s.push(tx(148, 2342, "MONO SPLIT", 3.2), dot(237, 2347, 0.6), dot(263, 2347, 0.6), tx(325, 2342, "STEREO", 3.2));
  s.push(tx(XL, 2497, "MIXING", 3.6), shade(XL, 2610, 66), dots(XL, 2610, 88, { top: "line" }), tx(168, 2713, "CUE", 3.2), tx(355, 2713, "MASTER", 3.2));
  s.push(tx(XL, 2755, "LEVEL", 3.6), shade(XL, 2867, 66), dots(XL, 2867, 88), tx(165, 2970, "−∞", 3.4), tx(313, 2970, "0", 3.4));
  s.push(tx(XL, 3045, "PHONES", 3.6));
  s.push(circ(XL, 3148, 42, "#0c0c0c", "#2e2e2e", 0.4), circ(XL, 3148, 32, "#1a1a1a", "#3e3e3e", 0.5), circ(XL, 3148, 14, "#000"));
  s.push(circ(XL, 3312, 48, "#0a0a0a", "#222", 0.4), circ(XL, 3312, 38, "none", "url(#d750-gold)", L(12)), circ(XL, 3312, 31, "#030303"));

  // ---- channels
  CH.forEach((cx, c) => {
    // input selector
    s.push(laptop(cx - 108, 338, 1.0), tx(cx - 107, 368, ["3/C", "1/A", "2/B", "4/D"][c], 3.2), tx(cx - 48, 314, "LINE", 3.0, { ls: -0.12 }), tx(cx + 42, 314, "PHONO", 3.0, { ls: -0.12 }));
    s.push(tx(cx + 148, 338, "RETURN", 2.9, { a: "end", ls: -0.12 }), tx(cx + 148, 364, "AUX", 2.9, { a: "end", ls: -0.12 }));
    s.push(ln(cx - 77, 354, cx - 53, 377, INK, 0.4), ln(cx - 27, 331, cx - 21, 351, INK, 0.4), ln(cx + 27, 331, cx + 21, 353, INK, 0.4), ln(cx + 77, 354, cx + 54, 377, INK, 0.4));
    s.push(shade(cx, 430, 70));
    // trim
    s.push(tx(cx, 553, "TRIM", 3.6), shade(cx, 668, 66), dots(cx, 668, 88), tx(cx - 75, 765, "−∞", 3.4), tx(cx + 73, 765, "+9", 3.4));
    // EQ / ISO
    EQ_Y.forEach((y, i) => {
      s.push(tx(cx, y - 114, ["HI", "MID", "LOW"][i], 3.6), shade(cx, y, 70), dots(cx, y, 88, { top: "line" }), circ(cx, y, 66, "none", "url(#d750-ring)", L(15)));
      s.push(tx(cx - 77, y + 105, "−26/", 3.3), killMark(cx - 16, y + 105), tx(cx + 66, y + 105, "+6", 3.4));
    });
    s.push(pl([[cx + 122, 936], [cx + 147, 936], [cx + 147, 1160]], INK, 0.4), pl([[cx + 147, 1256], [cx + 147, 1487], [cx + 122, 1487]], INK, 0.4));
    s.push(tx(cx + 146, 1192, "EQ/", 3.5), box(cx + 118, 1215, cx + 172, 1241, "#cfcfcf", "none", 0.3), tx(cx + 145, 1228, "ISO", 2.9, { c: "#0c0c0c", w: 700 }));
    // meter + scale
    s.push(meterBack(cx - 165));
    ["12", "9", "6", "3", "0", "−3", "−6", "−9", "−12", "−18", "−24"].forEach((v, i) => s.push(tx(cx - 128, PAIR(i), v, 3.1, { w: 500 })));
    s.push(tx(cx - 117, 1510, "dB", 3.0, { w: 500 }));
    // colour
    s.push(box(cx - 185, 1667, cx + 185, 1985, "url(#d750-dotsd)", "none", 0.4));
    s.push(tx(cx, 1703, "COLOR", 3.7), shade(cx, 1830, 72));
    s.push(`<path d="${arcPath(cx, 1830, 106, -146, -4)}" stroke="url(#d750-ring)" stroke-width="${f(L(8))}" fill="none"/><path d="${arcPath(cx, 1830, 106, 4, 146)}" stroke="url(#d750-ring)" stroke-width="${f(L(8))}" fill="none"/>`);
    s.push(tx(cx - 97, 1945, "LOW", 3.2), tx(cx + 90, 1945, "HI", 3.2));
    // channel number
    s.push(tx(cx - 4, 2185, String(c + 1), 12.4, { w: 500, c: "#c6c6c6" }));
    // fader scale (numbers sit on the separator line to the right of channels 1–3)
    s.push(box(cx - 15, 2270, cx + 15, 2734, "#000", "#333", 0.9, 0.35));
    for (let i = 0; i <= 10; i++) {
      const y = 2303 + i * 39.7;
      const w = i === 0 || i === 10 ? 0.75 : 0.55;
      s.push(ln(cx - 127, y, cx - 22, y, "#c4c4c4", w), ln(cx + 22, y, cx + 127, y, "#c4c4c4", w));
      if (c < 3) s.push(tx(cx + 193, y, String(10 - i), 3.6, { w: 500 }));
    }
    // crossfader assign legend
    s.push(tx(cx - 70, 2858, "A", 3.6), tx(cx - 2, 2858, "THRU", 3.6), tx(cx + 66, 2858, "B", 3.6));
    s.push(pl([[cx - 70, 2878], [cx - 70, 2887], [cx + 68, 2887], [cx + 68, 2878]], INK, 0.35));
    for (const d of [-19, 0, 19]) s.push(dot(cx + d, 2887, 0.65));
  });
  // crossfader
  s.push(tx(1247, 3074, "CROSS FADER ASSIGN", 3.4), pl([[600, 3055], [600, 3074], [1040, 3074]], INK, 0.4), pl([[1455, 3074], [1895, 3074], [1895, 3055]], INK, 0.4));
  s.push(tx(880, 3287, "‹A", 5.8, { w: 500 }), tx(1613, 3287, "B›", 5.8, { w: 500 }));
  for (let k = -5; k <= 5; k++) {
    if (!k) continue;
    const x = 1247 + k * 40.6;
    s.push(ln(x, 3175, x, 3262, "#c4c4c4", 0.5), ln(x, 3298, x, 3395, "#c4c4c4", 0.5));
  }
  s.push(box(1008, 3270, 1487, 3289, "#000", "#3a3a3a", 0.8, 0.3));

  // ---- MASTER column
  s.push(band(2054, 245, 2300, 298, "MASTER"), tx(XM, 318, "LEVEL", 3.6), shade(XM, 430, 66), dots(XM, 430, 88));
  s.push(`<path d="${arcPath(XM, 430, 92, 60, 122)}" stroke="${INK}" stroke-width=".55" fill="none"/>`, tx(2117, 532, "−∞", 3.4), tx(2250, 532, "0", 3.4));
  s.push(box(2137, 587, 2245, 622, "#080808", "#3a3a3a", 0.5, 0.35));
  s.push(meterBack(2123), meterBack(2258));
  ["15", "12", "9", "6", "3", "0", "−3", "−6", "−9", "−15", "−24"].forEach((v, i) => s.push(tx(XM, PAIR(i), v, 3.1, { w: 500 })));
  s.push(tx(2123, 1545, "L", 3.0, { w: 500 }), tx(XM, 1545, "dB", 3.0, { w: 500 }), tx(2258, 1545, "R", 3.0, { w: 500 }));
  s.push(tx(XM, 1984, "MASTER", 3.6));
  s.push(ln(2055, 2157, 2302, 2157, "#9a9a9a", 0.45));
  s.push(tx(XM, 2193, "BOOTH MONITOR", 3.6), shade(XM, 2311, 66), dots(XM, 2311, 88), tx(2116, 2414, "−∞", 3.4), tx(2250, 2414, "0", 3.4));
  s.push(ln(2055, 2440, 2302, 2440, "#9a9a9a", 0.45));
  s.push(tx(XM, 2464, "EQ CURVE", 3.6), box(2056, 2489, 2190, 2516, "#cfcfcf", "none", 0.3), tx(2123, 2502.5, "ISOLATOR", 2.75, { c: "#0c0c0c", w: 700 }), tx(2225, 2502, "EQ", 3.0));
  s.push(dot(2181, 2526, 0.6), dot(2200, 2526, 0.6));
  s.push(tx(XM, 2658, "CH FADER", 3.6), rampIcon(2117, 2690, 0), rampIcon(2186, 2690, 1), rampIcon(2260, 2690, 2));
  s.push(tx(XM, 2839, "CROSS FADER", 3.6), xfIcon(2115, 2871, 0), xfIcon(2191, 2871, 1), xfIcon(2265, 2871, 2));

  // ---- SEND / RETURN
  s.push(band(2340, 245, 2835, 298, "SEND / RETURN"));
  s.push(tx(2386, 340, "1/4\" JACK", 2.9), dot(2443, 343, 0.6), dot(2468, 343, 0.6), tx(2506, 340, "USB", 3.1));
  s.push(`<path d="M${f(X(2548))} ${f(Y(340))}h${f(L(42))}M${f(X(2556))} ${f(Y(340))}l${f(L(9))} ${f(-L(8))}h${f(L(12))}M${f(X(2558))} ${f(Y(340))}l${f(L(9))} ${f(L(8))}h${f(L(12))}" stroke="${INK}" stroke-width=".4" fill="none"/>`, circ(2548, 340, 4, INK));
  s.push(ln(2532, 390, 2607, 390, INK, 0.45));
  s.push(tx(2455, 485, "RETURN TYPE", 3.6), tx(2393, 520, "AUX", 3.1), dot(2440, 523, 0.6), dot(2466, 523, 0.6), tx(2528, 520, "INSERT", 3.1));
  s.push(box(2625, 362, 2818, 602, "#070707", "#2c2c2c", 1.2, 0.5), box(2638, 375, 2805, 520, "#202020", "#050505", 0.7, 0.4), box(2660, 395, 2783, 500, "#0e0e0e", "none", 0.4));
  s.push(tx(2721, 582, "5V ⎓ 2.1A", 2.1, { c: "#4a4a4a" }));
  s.push(tx(2455, 720, "LEVEL", 3.6), shade(2455, 842, 66), dots(2455, 842, 88), tx(2378, 945, "MIN", 3.2), tx(2535, 945, "MAX", 3.2));
  s.push(tx(2725, 720, "ON/OFF", 3.6), circ(2722, 845, 95, "url(#d750-bezel)", "#050505", 0.4), circ(2722, 845, 84, "#0a0a0a"));

  // ---- BEAT FX
  s.push(band(2340, 1025, 2835, 1075, "BEAT FX"));
  s.push(box(2375, 1090, 2812, 1673, "#0d0d0d", "#4a4a4a", 1.2, 0.5), `<rect x="${f(X(2375))}" y="${f(Y(1090))}" width="${f(L(437))}" height="${f(L(583))}" rx="1.2" fill="url(#d750-glare)"/>`);
  s.push(box(2420, 1122, 2770, 1268, "#000", "#1e1e1e", 0.6, 0.35));
  s.push(ln(2540, 1337, 2647, 1337, "#cfcfcf", 0.4), ln(2540, 1398, 2647, 1398, "#cfcfcf", 0.4), tx(2593, 1368, "BEAT", 3.7));
  s.push(tx(2437, 1505, "AUTO", 3.2), tx(2437, 1531, "/TAP", 3.2));
  s.push(ln(2690, 1505, 2706, 1505, INK, 0.6), tx(2716, 1505, "UTILITY", 3.2, { a: "start" }), box(2694, 1525, 2798, 1550, "#a6a6a6", "none", 0.3), tx(2746, 1537.5, "WAKE UP", 2.6, { c: "#111", w: 700 }));
  s.push(circ(2593, 1567, 76, "none", "#c6c6c6", L(7)), circ(2593, 1567, 70, "#050505"));
  s.push(tx(XR, 1754, "FX FREQUENCY", 3.6));
  // beat effect selector
  const SEL_LBL: [string, number, number, "start" | "middle" | "end"][] = [["DELAY", 2463, 2162, "middle"], ["ECHO", 2458, 2127, "middle"], ["PING PONG", 2423, 2087, "middle"], ["SPIRAL", 2462, 2052, "middle"],
    ["REVERB", 2485, 2015, "middle"], ["TRANS", 2531, 1982, "middle"], ["FLANGER", 2662, 1982, "middle"], ["PITCH", 2692, 2015, "middle"], ["ROLL", 2718, 2052, "middle"], ["VINYL BRAKE", 2758, 2087, "middle"],
    ["HELIX", 2732, 2127, "middle"]];
  for (const [t, x, y, a] of SEL_LBL) s.push(tx(x, y, t, 3.1, { a }));
  s.push(shade(XR, 2107, 62));
  for (const a of SEL_ANG) {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(X(XR) + c0 * L(76))} ${f(Y(2107) + q0 * L(76))}l${f(c0 * L(16))} ${f(q0 * L(16))}" stroke="${INK}" stroke-width=".4"/>`);
  }
  // effect channel selector
  for (const [t, x, y] of [["1", 2510, 2287], ["2", 2566, 2259], ["3", 2620, 2259], ["4", 2674, 2287], ["MIC", 2470, 2343], ["A", 2485, 2394], ["B", 2486, 2440]] as [string, number, number][]) s.push(tx(x, y, t, 3.3));
  s.push(tx(2697, 2341, "MASTER", 3.3, { a: "start" }), tx(2425, 2405, "CROSS", 2.8), tx(2425, 2432, "FADER", 2.8));
  s.push(shade(XR, 2367, 62));
  for (const a of CHS_ANG) {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(X(XR) + c0 * L(76))} ${f(Y(2367) + q0 * L(76))}l${f(c0 * L(16))} ${f(q0 * L(16))}" stroke="${INK}" stroke-width=".4"/>`);
  }
  s.push(tx(XR, 2527, "TIME", 3.6), shade(XR, 2635, 66));
  s.push(tx(XR, 2830, "LEVEL / DEPTH", 3.6), shade(XR, 2948, 66), dots(XR, 2948, 88, { top: "line" }), tx(2517, 3050, "MIN", 3.2), tx(2673, 3050, "MAX", 3.2));
  s.push(tx(XR, 3103, "ON/OFF", 3.6), circ(XR, 3238, 107, "url(#d750-bezel)", "#050505", 0.4), circ(XR, 3238, 92, "#0a0a0a"));
  s.push(tx(2396, 3405, "4 CHANNEL DJ MIXER", 3.1, { a: "end", ls: -0.05 }), tx(2738, 3398, "DJM-750MK2", 5.9, { a: "end", w: 500, c: "#d4d4d4", ls: -0.18 }));
  // the top-left reflection of the product photograph lies over everything printed on the panel
  s.push(`<rect x="0" y="0" width="${W}" height="${f(Y(LIP))}" rx="1.5" fill="url(#d750-shx)" mask="url(#d750-shm)" style="pointer-events:none"/>`);
  return s.join("");
}
/** Beat effect selector: 11 positions DELAY … HELIX (measured: −123° … +102°, 22.5° apart). */
const SEL_ANG = Array.from({ length: 11 }, (_, i) => -123 + i * 22.5);
/** FX channel selector positions, clockwise: CROSS FADER B, CROSS FADER A, MIC, 1, 2, 3, 4, MASTER (measured on the panel). */
const CHS_ANG = [-136, -106, -77, -45, -15, 17, 45, 76];
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "dark" | "grey" | "eq" | "color" | "enc";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string }> = {
  dark: { skirt: "#151515", face: "url(#d750-kd)", ring: "#303030", teeth: "#000" },
  grey: { skirt: "#b4b4b4", face: "url(#d750-kg)", ring: "#6a6a6a", teeth: "#9a9a9a" },
  eq: { skirt: "#151515", face: "url(#d750-kd)", ring: "#1a1a1a", teeth: "#000" },
  color: { skirt: "url(#d750-spun)", face: "url(#d750-spun)", ring: "#2a2a2a", teeth: "#111" },
  enc: { skirt: "#121212", face: "url(#d750-kd)", ring: "#2e2e2e", teeth: "#000" },
};
type KnobP = { x: number; y: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Value printed at 12 o'clock (centre detent): the pointer travel is split piecewise-linearly around it, as on the unit. */
  centre?: number };
/** Knurled knob at reference pixel (x, y), body radius r px; the printed scale is part of the panel artwork. */
function Kn({ x, y, r, fin = "dark", centre, ...p }: KnobP) {
  const F = FIN[fin], R = L(r), tr = R * (fin === "color" ? 0.95 : 0.86), teeth = fin === "color" ? 14 : Math.max(14, Math.round((2 * Math.PI * tr) / 1.3));
  const dead = p.disabled || !p.onChange;
  let q: Omit<KnobP, "x" | "y" | "r" | "fin" | "centre"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? (v - c) / (c - lo) : (v - c) / (hi - c));
    const inv = (u: number) => (u < 0 ? c + u * (c - lo) : c + u * (hi - c));
    q = { ...p, value: m(p.value), min: m(p.min), max: 1, def: m(p.def), floor: p.floor != null ? -1 : undefined,
      format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  return (
    <>
      <SKnob x={X(x)} y={Y(y)} r={R} {...q} tick="none" skirt={F.skirt} face={F.face} ring={F.ring} capFill={F.face} capScale={0.02}
        pointer={fin === "enc" ? "none" : fin === "grey" ? "#f4f4f4" : "#f2f2f2"} />
      <circle cx={X(x)} cy={Y(y)} r={tr} fill="none" stroke={F.teeth} strokeWidth={R * (fin === "color" ? 0.1 : 0.2)}
        strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={dead ? 0.35 : 0.6} style={{ pointerEvents: "none" }} />
      {fin === "color" && (() => {
        // the COLOR knob is spun metal right to its scalloped edge: draw the full-size cap over the primitive's body
        const lo = q.floor ?? q.min, u = (Math.min(q.max, Math.max(lo, q.value)) - lo) / (q.max - lo), a = -135 + u * 270, cx = X(x), cy = Y(y);
        return (
          <g style={{ pointerEvents: "none" }} opacity={dead ? 0.75 : 1}>
            <circle cx={cx} cy={cy} r={R * 0.97} fill="url(#d750-spun)" stroke="#1a1a1a" strokeWidth={0.3} />
            <circle cx={cx} cy={cy} r={R * 0.93} fill="none" stroke="#202020" strokeWidth={R * 0.09} strokeDasharray={`${f((2 * Math.PI * R * 0.93) / 28)} ${f((2 * Math.PI * R * 0.93) / 28)}`} opacity={0.55} />
            <circle cx={cx} cy={cy} r={R * 0.8} fill="url(#d750-spun)" />
            <g transform={`rotate(${f(a)} ${f(cx)} ${f(cy)})`}><path d={`M${f(cx)} ${f(cy - R * 0.84)}v${f(R * 0.5)}`} stroke="#f6f6f6" strokeWidth={R * 0.12} strokeLinecap="round" /></g>
          </g>
        );
      })()}
    </>
  );
}
/** Rotary selector with a bar-shaped pointer at one of `angles` (input / beat FX / FX channel selectors). Live when
 *  `onPick` is given: drag up/down or use the arrow keys to step through the positions. */
function Sel({ x, y, r, angles, idx, labels, aria, why, onPick }: { x: number; y: number; r: number; angles: number[]; idx: number; labels?: string[]; aria: string; why?: string;
  onPick?: (i: number) => void }) {
  const cx = X(x), cy = Y(y), R = L(r), live = !!onPick;
  const drag = useRef<{ y: number; i: number } | null>(null);
  const go = (i: number) => onPick?.(Math.max(0, Math.min(angles.length - 1, i)));
  return (
    <g className={`s-knob${live ? "" : " dead"}`} role="slider" aria-label={aria} aria-disabled={!live} tabIndex={live ? 0 : -1}
      aria-valuemin={0} aria-valuemax={angles.length - 1} aria-valuenow={idx} aria-valuetext={live ? labels?.[idx] ?? String(idx) : "not available"}
      style={{ cursor: live ? "ns-resize" : "not-allowed", touchAction: "none" }}
      onPointerDown={(e) => { if (!live) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, i: idx }; }}
      onPointerMove={(e) => { const d = drag.current; if (d) go(d.i + Math.round((d.y - e.clientY) / 14)); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (!live) return;
        const st = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
        if (st) { go(idx + st); e.preventDefault(); }
        if (e.key === "Home") go(0);
        if (e.key === "End") go(angles.length - 1);
      }}>
      <title>{live ? `${aria}: ${labels?.[idx] ?? idx}` : NA(why ?? "")}</title>
      <circle cx={cx} cy={cy} r={R} fill="#0c0c0c" stroke="#2e2e2e" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={R * 0.86} fill="url(#d750-kd)" />
      <g transform={`rotate(${angles[idx] ?? 0} ${cx} ${cy})`}>
        <rect x={cx - R * 0.36} y={cy - R * 0.95} width={R * 0.72} height={R * 1.9} rx={R * 0.18} fill="#303030" stroke="#050505" strokeWidth={0.3} />
        <path d={`M${cx} ${cy - R * 0.98}v${R * 0.62}`} stroke="#ececec" strokeWidth={Math.max(0.9, R * 0.12)} strokeLinecap="round" />
      </g>
    </g>
  );
}
/** Rectangular key from reference-pixel corners. */
const key = (x0: number, y0: number, x1: number, y1: number, rx = 1.1) => ({ x: X(x0), y: Y(y0), w: L(x1 - x0), h: L(y1 - y0), rx });
const two = (x0: number, x1: number, a: string, b: string, size: number) => {
  const cx = X((x0 + x1) / 2);
  return [<tspan key="a" x={cx} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={cx} dy={size * 1.1}>{b}</tspan>];
};
const ORANGE = { fill: "#3a1e0c", ring: "#ff8a3c", ringWidth: 1.0, textColor: "#ffb07a", color: "#fd9858", litText: "#1a0a00" };

/** Slide switch (2 or 3 positions, sliding sideways) at reference-pixel box; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, lever = 52 }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
  value: number; onPick?: (v: number) => void; aria: string; title?: string; lever?: number }) {
  const x = X(x0), y = Y(y0), w = L(x1 - x0), h = L(y1 - y0), n = values.length;
  const idx = Math.max(0, values.indexOf(value));
  const lw = L(lever), lh = h - 2.2, pad = 1.3;
  const pos = (k: number) => x + pad + lw / 2 + (k * (w - 2 * pad - lw)) / (n - 1);
  const lx = pos(idx), ly = y + h / 2;
  const live = !!onPick;
  const kd = (e: KeyboardEvent, k: number) => {
    if (!onPick) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(n - 1, idx + 1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, idx - 1) : e.key === " " || e.key === "Enter" ? k : -1;
    if (next >= 0) { onPick(values[next]); e.preventDefault(); }
  };
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live}>
      {title && <title>{title}</title>}
      <rect x={x} y={y} width={w} height={h} rx={1.4} fill="#050505" stroke="#4a4a4a" strokeWidth={0.45} />
      <rect x={x + 0.7} y={y + 0.7} width={w - 1.4} height={h - 1.4} rx={1} fill="#151515" stroke="#2a2a2a" strokeWidth={0.3} />
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.6} fill="url(#d750-lever)" stroke="#000" strokeWidth={0.3} />
        <rect x={lx - 0.45} y={ly - lh * 0.34} width={0.9} height={lh * 0.68} rx={0.3} fill="#0a0a0a" stroke="#5a5a5a" strokeWidth={0.2} />
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={x + (k * w) / n} y={y} width={w / n} height={h} fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }}
          onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Small status LED / indicator (indicator only). */
const Led = ({ x0, y0, x1, y1, on, color, off, title, rx = 0.5, children }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; color: string; off: string; title: string; rx?: number; children?: ReactNode }) => (
  <g role="img" aria-label={title}>
    <rect x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={rx} fill={on ? color : off} stroke="#000" strokeWidth={0.3}><title>{title}</title></rect>
    {children}
  </g>
);
/** 22-LED level meter (two LEDs per printed label). The top LED is reached at −0.5 dBFS; every LED below follows the
 *  printed dB spacing (upper LED of a pair = its label, lower LED half-way to the next label). */
function Meter({ x, labels, reds, peak, label }: { x: number; labels: number[]; reds: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const top = labels[0];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {LED_Y.map((y, k) => {
        const i = k >> 1, v = k & 1 ? (labels[i] + (labels[i + 1] ?? labels[i] - 6)) / 2 : labels[i];
        const on = db >= v - top - 0.5;
        const col = k < reds ? ["#ff3a3a", "#3a0a0c"] : k < reds + 8 ? ["#ffa01a", "#3a2408"] : ["#b8e612", "#26300a"];
        return <rect key={k} x={X(x - 7)} y={Y(y - 13)} width={L(14)} height={L(26)} rx={0.25} fill={on ? col[0] : col[1]} />;
      })}
    </g>
  );
}

const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
/** Key whose LED lights the ring and legend (SOUND COLOR FX: white, FX FREQUENCY: blue) over a black face; blinks when asked. */
function RingKey({ x0, y0, x1, y1, lit, blink, col, dim, label, size, aria, title, onClick }: { x0: number; y0: number; x1: number; y1: number; lit: boolean; blink?: boolean;
  col: string; dim: string; label: ReactNode; size: number; aria: string; title: string; onClick: () => void }) {
  const k = key(x0, y0, x1, y1, 1.3);
  return (
    <g>
      <SPush {...k} fill="#0a0a0a" ring={dim} ringWidth={1.3} color="#0a0a0a" litText={col} textColor={dim} label={label} size={size} lit={lit} aria={aria} title={title} onClick={onClick} />
      {lit && <rect x={k.x} y={k.y} width={k.w} height={k.h} rx={k.rx} fill="none" stroke={col} strokeWidth={1.4} filter="url(#glow)" style={{ pointerEvents: "none" }}>
        {blink && <animate attributeName="opacity" values="1;1;0.12;0.12" keyTimes="0;0.5;0.5;1" dur="1s" repeatCount="indefinite" />}</rect>}
    </g>
  );
}
const BOOTH = "Booth output: interface outputs 5/6";
/** SOUND COLOR FX keys as printed (column, row) and the engine colour-FX id. */
const FX: [string, number, number, number][] = [["DUB ECHO", 5, 0, 0], ["SWEEP", 3, 1, 0], ["NOISE", 2, 0, 1], ["FILTER", 0, 1, 1]];
const CH_LBL = [12, 9, 6, 3, 0, -3, -6, -9, -12, -18, -24];
const M_LBL = [15, 12, 9, 6, 3, 0, -3, -6, -9, -15, -24];

// --- BEAT FX model (operating instructions, "Types of BEAT FX"; engine time unit = beats, REVERB size 0…1, PITCH −1…1) --
type Unit_ = "beat" | "rev" | "pitch";
/** Beat values reachable with BEAT ◀ ▶: 1/16 … 16 beats (FLANGER 1/16 … 64). REVERB: 1 … 100 %. PITCH: −50 … +100 %. */
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_FL = [...B_STD, 32, 64];
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
/** Selector positions clockwise (DELAY … HELIX): [engine type id, display name, TIME range ms (or %), unit, beat list]. */
const SEL: [number, string, number, number, Unit_, number[]][] = [
  [0, "DELAY", 1, 4000, "beat", B_STD], [1, "ECHO", 1, 4000, "beat", B_STD], [2, "PING PONG", 10, 4000, "beat", B_STD], [3, "SPIRAL", 10, 4000, "beat", B_STD],
  [4, "REVERB", 1, 100, "rev", B_REV], [10, "TRANS", 10, 16000, "beat", B_STD], [6, "FLANGER", 10, 32000, "beat", B_FL], [13, "PITCH", -50, 100, "pitch", B_PIT],
  [11, "ROLL", 10, 4000, "beat", B_STD], [14, "VINYL BRAKE", 10, 4000, "beat", B_STD], [15, "HELIX", 10, 4000, "beat", B_STD],
];
const FRAC: Record<string, string> = { "0.0625": "1/16", "0.125": "1/8", "0.25": "1/4", "0.5": "1/2", "0.75": "3/4" };
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
const valLabel = (b: number, u: Unit_) => (u === "rev" ? `${Math.round(b * 100)}` : u === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}` : FRAC[b.toFixed(4).replace(/0+$/, "")] ?? `${+b.toFixed(2)}`);
/** FX channel selector positions (CHS_ANG order) → engine target bits (MIC: no microphone input, skipped) and display badge. */
const CHS: [string, number | null, string][] = [["CROSS FADER B", 32, "B"], ["CROSS FADER A", 16, "A"], ["MIC", null, "MIC"], ["1", 1, "1"], ["2", 2, "2"], ["3", 4, "3"], ["4", 8, "4"], ["MASTER", 64, "MASTER"]];
const blinkA = (dur: string) => <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur={dur} repeatCount="indefinite" />;
/** UTILITY items that have an app equivalent (the rest of the unit's settings menu is device configuration). */
type UItem = { name: string; opts: string[] };
const UTIL: UItem[] = [{ name: "BOOTH OUT MONO/ST", opts: ["MONO", "STEREO"] }, { name: "OLED BRIGHTNESS", opts: ["1", "2", "3"] },
  { name: "PEAK LIMITER", opts: ["OFF", "ON"] }, { name: "MASTER ATT.", opts: ["0 dB", "−6 dB", "−12 dB"] },
  { name: "BOOTH ATT.", opts: ["0 dB", "−6 dB", "−12 dB"] }, { name: "MASTER MONO/ST", opts: ["MONO", "STEREO"] }];
const ATT_DB = [0, -6, -12];   // manual (Utility settings): ATT. = −12 dB, −6 dB, 0 dB for MASTER OUT and BOOTH OUT
const attIdx = (db: number) => ATT_DB.reduce((bi, x, k) => (Math.abs(x - db) < Math.abs(ATT_DB[bi] - db) ? k : bi), 0);

export function Djm750Unit({ n, v, set, t, profile }: MixerProps) {
  const split = v("output_mode", 0, 0) === 3;
  const iso = v("eq_profile", 0, profile.id) === 1;
  const mic = DEAD("microphone input");
  const sr = DEAD("send/return needs an external effector or mobile device (return input)");
  const mPeak = t?.master_peak ?? [0, 0];

  // ---- SOUND COLOR FX: the selected key blinks; pressing the blinking key cancels the effect (COLOR knobs inactive)
  const fx = v("color_fx", 0, 0);
  const [scOn, setScOn] = useState(true);
  const [stash, setStash] = useState([0, 0, 0, 0]);
  const colorOf = (c: number) => (scOn ? v("color", c, 0) : stash[c]);
  const pickColorFx = (id: number) => {
    if (scOn && fx === id) {
      setStash([0, 1, 2, 3].map((c) => v("color", c, 0)));
      [0, 1, 2, 3].forEach((c) => set("color", c, 0));
      setScOn(false);
      return;
    }
    set("color_fx", 0, id);
    if (!scOn) { stash.forEach((x, c) => set("color", c, x)); setScOn(true); }
  };
  const turnColor = (c: number, x: number) => (scOn ? set("color", c, x) : setStash((s) => s.map((y, k) => (k === c ? x : y))));

  // ---- BEAT FX
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 1);
  const bTime = v("beat_fx_time", 0, 0.5);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBands = v("beat_fx_bands", 0, 7);
  const bBpmSet = v("beat_fx_bpm", 0, 0);
  const sIdx = Math.max(0, SEL.findIndex((e) => e[0] === bType));
  const [, name, msMin, msMax, unit, list] = SEL[sIdx];
  const master = t?.decks?.find((d) => d.is_master && d.playing && d.bpm > 0);
  const autoOk = !!master && master.bpm >= 70 && master.bpm <= 180;   // AUTO measures 70 … 180 BPM
  const lastBpm = useRef(120);
  if (autoOk) lastBpm.current = master!.bpm;
  const tap = bBpmSet > 0;
  const bpm = tap ? bBpmSet : lastBpm.current;
  const bpmOk = tap || autoOk;
  const beatMs = 60000 / bpm;
  /** The beat the TIME range allows (the display blinks when the chosen beat is outside the type's TIME limits). */
  const fit = (b: number) => (unit === "beat" ? Math.min(msMax / beatMs, Math.max(msMin / beatMs, b)) : b);
  const [beatSel, setBeatSel] = useState<number | null>(null);
  const applyBeat = (b: number) => { setBeatSel(b); set("beat_fx_time", 0, fit(b)); };
  useEffect(() => {   // BPM changed: keep the chosen beat within the type's TIME limits
    if (beatSel != null && unit === "beat" && Math.abs(fit(beatSel) - bTime) > 1e-4 && list.includes(beatSel)) set("beat_fx_time", 0, fit(beatSel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm]);
  const disengage = () => set("beat_fx_on", 0, 0);
  const engage = () => set("beat_fx_on", 0, 1);
  // effect name / effect channel shown on the display for a second after a change
  const [flash, setFlash] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => { if (!flash) return; const h = window.setTimeout(() => setFlash(null), 1000); return () => window.clearTimeout(h); }, [flash]);
  // no sub-parameter control on this unit: the engine's beat FX sub-parameter stays at the type defaults
  useEffect(() => { if (v("beat_fx_param", 0, -1) !== -1) set("beat_fx_param", 0, -1); }, []);
  const timeMem = useRef<Record<number, number>>({});
  const pickType = (k: number) => {
    const [id, nm, , , u] = SEL[k];
    setFlash({ text: nm, at: Date.now() });
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    setBeatSel(null);
    set("beat_fx_type", 0, id);
    set("beat_fx_time", 0, timeMem.current[id] ?? (u === "rev" ? 0.5 : u === "pitch" ? 0 : 1));
  };
  // display: TIME turns show the time in ms for a moment
  const [showMs, setShowMs] = useState(0);
  useEffect(() => { if (!showMs) return; const h = window.setTimeout(() => setShowMs(0), 1500); return () => window.clearTimeout(h); }, [showMs]);
  // TAP / AUTO
  const [tapHeld, setTapHeld] = useState(false);
  const fine = useRef(false);
  const taps = useRef<number[]>([]);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  // UTILITY screen (press and hold UTILITY for over a second)
  const [util, setUtil] = useState<{ item: number; edit: number | null } | null>(null);
  const [bright, setBright] = useState(3);
  const holdT = useRef<number | null>(null);
  useEffect(() => () => { if (holdT.current) window.clearTimeout(holdT.current); }, []);
  const uGet = (i: number) => (i === 0 ? (v("booth_mono", 0, 0) > 0.5 ? 0 : 1) : i === 1 ? bright - 1 : i === 2 ? (v("master_limiter", 0, 0) > 0.5 ? 1 : 0)
    : i === 3 ? attIdx(v("master_att", 0, 0)) : i === 4 ? attIdx(v("booth_att", 0, 0)) : v("master_mono", 0, 0) > 0.5 ? 0 : 1);
  const uSet = (i: number, k: number) => (i === 0 ? set("booth_mono", 0, k === 0 ? 1 : 0) : i === 1 ? setBright(k + 1) : i === 2 ? set("master_limiter", 0, k)
    : i === 3 ? set("master_att", 0, ATT_DB[k]) : i === 4 ? set("booth_att", 0, ATT_DB[k]) : set("master_mono", 0, k === 0 ? 1 : 0));
  const onTap = () => {
    setTapHeld(true);
    if (util) { if (util.edit == null) setUtil({ ...util, edit: uGet(util.item) }); else { uSet(util.item, util.edit); setUtil({ ...util, edit: null }); } return; }
    if (!tap) return;   // TAP inputs the BPM only in TAP mode
    const now = performance.now();
    taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
    if (taps.current.length >= 2) {
      const d = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (d.reduce((a, b) => a + b, 0) / d.length));
      if (unit === "beat") { setBeatSel(1); set("beat_fx_time", 0, 1); }  // the beat fraction becomes 1/1
    }
  };
  const autoTapDown = () => {
    if (util) { if (util.edit != null) setUtil({ ...util, edit: null }); return; }   // back without changing
    if (tapHeld) { fine.current = true; return; }  // TAP + AUTO/TAP held: TIME sets the BPM in 0.1 steps
    taps.current = [];
    if (tap) set("beat_fx_bpm", 0, 0); else setBpm(bpm);
  };
  const step = (dir: 1 | -1) => {
    if (util) {
      if (util.edit == null) setUtil({ ...util, item: (util.item + dir + UTIL.length) % UTIL.length });
      else setUtil({ ...util, edit: Math.max(0, Math.min(UTIL[util.item].opts.length - 1, util.edit + dir)) });
      return;
    }
    if (tapHeld) { setBpm(bpm + dir * (fine.current ? 0.1 : 1)); return; }
    const ref = beatSel != null && Math.abs(fit(beatSel) - bTime) < 1e-4 ? beatSel : bTime;
    const next = dir > 0 ? list.find((b) => b > ref + 1e-6) : [...list].reverse().find((b) => b < ref - 1e-6);
    if (next != null) applyBeat(next);
    setShowMs(0);
  };
  const utilDown = () => {
    if (util) { setUtil(null); return; }
    holdT.current = window.setTimeout(() => { holdT.current = null; setUtil({ item: 0, edit: null }); }, 1000);
  };
  const utilUp = () => { if (holdT.current) { window.clearTimeout(holdT.current); holdT.current = null; } };
  const selBeat = beatSel != null && Math.abs(fit(beatSel) - bTime) < 1e-4 ? beatSel : null;
  const curBeat = selBeat != null ? list.indexOf(selBeat) : list.findIndex((b) => Math.abs(b - bTime) < 1e-4);
  const nearBeat = curBeat >= 0 ? curBeat : list.reduce((bi, b, i) => (Math.abs(b - bTime) < Math.abs(list[bi] - bTime) ? i : bi), 0);
  const outside = selBeat != null && Math.abs(fit(selBeat) - selBeat) > 1e-6;
  // TIME: ms on a log scale within the type's range (and ≤ the longest beat value); % for REVERB / PITCH;
  // with TAP held it sets the BPM (1 BPM steps, 0.1 with AUTO/TAP also held)
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, list[list.length - 1] * beatMs));
  const msNow = bTime * beatMs;
  const timeU = tapHeld ? (bpm - 40) / 260 : unit === "rev" ? bTime : unit === "pitch" ? (pct(bTime) + 50) / 150
    : Math.log(Math.min(hi, Math.max(lo, msNow)) / lo) / Math.log(hi / lo);
  const onTime = (u: number) => {
    if (tapHeld) { setBpm(fine.current ? 40 + u * 260 : Math.round(40 + u * 260)); return; }
    setShowMs(Date.now());
    setBeatSel(null);
    if (unit === "rev") { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (unit === "pitch") { const p = Math.round(-50 + u * 150); set("beat_fx_time", 0, p < 0 ? p / 50 : p / 100); return; }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const valText = unit === "beat" ? `${fmtMs(msNow)} ms` : `${valLabel(bTime, unit)} %`;
  const chsIdx = Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  const pickChs = (i: number) => {
    const k = CHS[i][1] == null ? (i > chsIdx ? i + 1 : i - 1) : i;
    const e = CHS[Math.max(0, Math.min(7, k))];
    if (e[1] != null) { set("beat_fx_target", 0, e[1]); setFlash({ text: e[0] === "MASTER" ? "MASTER" : e[0].startsWith("CROSS") ? `CF.${e[2]}` : `CH${e[0]}`, at: Date.now() }); }
  };
  const dim = [0.5, 0.75, 1][bright - 1];

  // display geometry (reference px)
  const DX0 = 2443, DX1 = 2745;

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- MIC (no microphone input in SUBMOTIF) */}
      <Kn x={XL} y={668} r={66} fin="grey" aria="Mic level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={XL} y={932} r={66} aria="Mic EQ hi" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={XL} y={1210} r={66} aria="Mic EQ low" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Led x0={343} y0={1346} x1={367} y1={1370} color="#ff2020" off="#4a0a0c" title={`Microphone indicator — ${NA("microphone input")}`} rx={L(12)} />
      <Slide x0={172} y0={1452} x1={327} y1={1522} labels={["OFF", "ON", "TALK OVER"]} values={[0, 1, 2]} value={0} aria="Mic off/on/talk over" title={NA("microphone input")} lever={52} />

      {/* ---- SOUND COLOR FX: the selected key blinks; pressing it again cancels the effect */}
      {FX.map(([nm, id, col, row]) => {
        const cx = [171, 327][col], cy = [1752, 1903][row];
        const sel = scOn && fx === id;
        return (
          <RingKey key={nm} x0={cx - 52} y0={cy - 40} x1={cx + 52} y1={cy + 40} col="#ffffff" dim="#a8a8a8" size={2.8} lit={sel} blink={sel} aria={`Sound colour ${nm}`}
            label={nm === "DUB ECHO" ? two(cx - 52, cx + 52, "DUB", "ECHO", 2.7) : nm} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (blinking) — press again to cancel SOUND COLOR FX` : `Select ${nm}`} />
        );
      })}
      <Kn x={XL} y={2130} r={66} aria="PARAMETER" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3}
        format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />

      {/* ---- HEADPHONES */}
      <Slide x0={187} y0={2362} x1={313} y1={2430} labels={["MONO SPLIT", "STEREO"]} values={[3, 0]} value={split ? 3 : 0} aria="Headphones mono split / stereo"
        onPick={(x) => set("output_mode", 0, x)} />
      <Kn x={XL} y={2610} r={66} aria="Headphones mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <Kn x={XL} y={2867} r={66} aria="Headphones level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

      {/* ---- channels */}
      {CH.map((cx, c) => {
        const live = c < n;
        const off = DEAD("channel not in use");
        const peak = live ? t?.decks?.[c]?.peak ?? 0 : 0;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Sel x={cx} y={430} r={70} angles={[-15]} idx={0} aria={`Channel ${c + 1} input selector`} why="input selector — the channel plays its deck" />
            <Kn x={cx} y={668} r={66} fin="grey" centre={0} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={9} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <Kn key={b.control} x={cx} y={EQ_Y[i]} r={58} fin="eq" centre={0} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(live ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <Meter x={cx - 165} labels={CH_LBL} reds={2} peak={peak} label={`Channel ${c + 1} level`} />
            <Kn x={cx} y={1830} r={80} fin="color" aria={`Channel ${c + 1} colour`} value={colorOf(c)} min={-1} max={1} def={0}
              format={(x) => (!scOn ? "SOUND COLOR FX cancelled" : Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)}
              {...(live ? { onChange: (x: number) => turnColor(c, x) } : off)} />
            <SPush {...key(cx - 93, 2027, cx + 93, 2112, 1.4)} {...ORANGE} label="CUE" size={3.8} lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SFader x={X(cx) - L(14)} y={Y(2303)} w={L(28)} h={L(397)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={L(186)} caph={L(80)}
              tickSide="none" capFill="url(#d750-fcap)" capLine="#d4d4d4" slotFill="#000"
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
            <Slide x0={cx - 65} y0={2900} x1={cx + 67} y1={2995} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} lever={48}
              aria={`Channel ${c + 1} crossfader assign`} onPick={live ? (x) => set("xf_assign", c, x) : undefined} title={live ? undefined : NA("channel not in use")} />
          </g>
        );
      })}
      <SFader x={X(1008) + L(42)} y={Y(3279.5) - L(9)} w={L(479 - 84)} h={L(18)} horizontal capw={L(83)} caph={L(188)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#d750-xcap)" capLine="#f0f0f0" slotFill="#000"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* ---- MASTER column */}
      <Kn x={XM} y={430} r={66} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      {(() => {
        const mp = Math.max(...mPeak), clip = mp >= 0.999 ? "fast" : mp >= 0.89 ? "slow" : null;
        return (
          <Led x0={2141} y0={590} x1={2241} y1={619} on={!!clip} color="#ff2a1a" off="#120404" title={`Master clip${clip === "fast" ? " (distorted — blinking fast)" : clip ? " (about to distort — blinking slowly)" : ""}`} rx={0.4}>
            <Label x={X(2191)} y={Y(604.5) + 1.0} size={2.9} weight={700} fill={clip ? "#ffffff" : "#e01a1a"}>CLIP</Label>
            {clip && <rect x={X(2141)} y={Y(590)} width={L(100)} height={L(29)} rx={0.4} fill="#120404" style={{ pointerEvents: "none" }}>
              <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.5;0.5;1" dur={clip === "fast" ? "0.25s" : "0.8s"} repeatCount="indefinite" /></rect>}
          </Led>
        );
      })()}
      <Meter x={2123} labels={M_LBL} reds={4} peak={mPeak[0] ?? 0} label="Master level left" />
      <Meter x={2258} labels={M_LBL} reds={4} peak={mPeak[1] ?? 0} label="Master level right" />
      {(() => {
        const on = v("master_cue", 0, 0) > 0.5;
        return <SPush {...key(2098, 2027, 2283, 2112, 1.4)} {...ORANGE} label="CUE" size={3.8} lit={on} aria="Master cue"
          onClick={() => set("master_cue", 0, on ? 0 : 1)} title={`Master CUE ${on ? "on" : "off"}: monitor the master output in the headphones`} />;
      })()}
      <Kn x={XM} y={2311} r={66} aria="Booth monitor level" value={v("booth_db", 0, -60)} min={-60} max={0} def={-60} format={(x) => `${dbFmt(x)} — ${BOOTH}`}
        onChange={(x) => set("booth_db", 0, x)} />
      <Slide x0={2128} y0={2543} x1={2255} y1={2632} labels={["ISOLATOR", "EQ"]} values={[1, 2]} value={iso ? 1 : 2} aria="EQ curve" lever={56} onPick={(x) => set("eq_profile", 0, x)} />
      <Slide x0={2125} y0={2723} x1={2257} y1={2813} labels={["rises sharply at the far end", "rises gradually (linear)", "rises steeply at the near end"]} values={[1, 0, 2]}
        value={v("fader_curve", 0, 0)} aria="Channel fader curve" lever={48} onPick={(x) => set("fader_curve", 0, x)} />
      <Slide x0={2125} y0={2905} x1={2257} y1={2995} labels={["sharp (cut)", "between", "gradual (smooth)"]} values={[1, 2, 0]} value={v("xf_curve", 0, 0)} aria="Crossfader curve" lever={48}
        onPick={(x) => set("xf_curve", 0, x)} />

      {/* ---- SEND / RETURN (external effector or mobile device) */}
      <Slide x0={2392} y0={360} x1={2518} y1={430} labels={["1/4\" JACK", "USB"]} values={[0, 1]} value={1} aria="Send/return source" title={sr.title} />
      <Slide x0={2392} y0={540} x1={2518} y1={610} labels={["AUX", "INSERT"]} values={[0, 1]} value={1} aria="Return type" title={sr.title} />
      <Led x0={2672} y0={543} x1={2770} y1={560} color="#d5f722" off="#2e3a0a" title={NA("mobile device USB port indicator (no mobile device connection)")} rx={0.4} />
      <Kn x={2455} y={842} r={66} aria="Send/return level" value={0.5} min={0} max={1} def={0.5} {...sr} />
      <SPush cx={X(2722)} cy={Y(845)} r={L(74)} label="" fill="#15244e" ring="#2a50b8" ringWidth={1.2} aria="Send/return on/off" {...sr} />

      {/* ---- BEAT FX display: AUTO/TAP, BPM, effect channel, beat / parameter row; effect name or channel for a second on changes */}
      <g role="status" style={{ pointerEvents: "none" }} opacity={dim}
        aria-label={util ? `UTILITY: ${UTIL[util.item].name} ${UTIL[util.item].opts[util.edit ?? uGet(util.item)]}${util.edit != null ? " (editing)" : ""}`
          : `Beat FX display: ${name}, ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM${bpmOk ? "" : " (not detected, blinking)"}, channel ${CHS[chsIdx][2]}, ${unit === "beat" ? valLabel(list[nearBeat], unit) + " beat" + (outside ? " (outside the TIME range, blinking)" : "") + ", " : ""}${valText}, ${bOn ? "on" : "off"}`}>
        {util ? <>
          <Label x={X(DX0)} y={Y(1160) + 1.2} size={3.4} weight={600} fill="#f4f4f4" anchor="start">UTILITY</Label>
          <Label x={X(DX0)} y={Y(1196) + 1.2} size={3.4} weight={500} fill="#f4f4f4" anchor="start">{UTIL[util.item].name}</Label>
          <rect x={X(DX0)} y={Y(1212)} width={L(DX1 - DX0)} height={L(44)} fill={util.edit != null ? "#f4f4f4" : "none"} stroke="#9a9a9a" strokeWidth={0.25} />
          <Label x={X((DX0 + DX1) / 2)} y={Y(1234) + 1.5} size={4.2} weight={600} fill={util.edit != null ? "#111" : "#f4f4f4"}>{UTIL[util.item].opts[util.edit ?? uGet(util.item)]}</Label>
        </> : <>
          {flash
            ? <Label x={X((DX0 + DX1) / 2)} y={Y(1162) + 2.3} size={6.0} weight={500} fill="#f4f4f4">{flash.text}</Label>
            : <>
              <rect x={X(DX0)} y={Y(1149)} width={L(86)} height={L(27)} rx={0.3} fill="#f0f0f0" />
              <Label x={X(DX0 + 43)} y={Y(1162.5) + 1.05} size={2.9} weight={700} fill="#111">{tap ? "TAP" : "AUTO"}</Label>
              <Label x={X(2660)} y={Y(1166) + 2.5} size={7.0} weight={300} fill="#f4f4f4" anchor="end">{Math.round(bpm)}{!bpmOk && blinkA("1s")}</Label>
              <rect x={X(2667)} y={Y(1141)} width={L(CHS[chsIdx][2].length > 1 ? 58 : 18)} height={L(21)} rx={0.2} fill="#f0f0f0" />
              <Label x={X(2667) + L(CHS[chsIdx][2].length > 1 ? 29 : 9)} y={Y(1151.5) + 0.7} size={CHS[chsIdx][2].length > 1 ? 1.45 : 2.0} weight={800} fill="#111">{CHS[chsIdx][2]}</Label>
              <Label x={X(2667)} y={Y(1178) + 0.95} size={2.7} weight={600} fill="#f0f0f0" anchor="start">BPM</Label>
            </>}
          <path d={`M${X(DX0 - 8)} ${Y(1192)}H${X(DX1 + 8)}M${X(DX0 - 8)} ${Y(1240)}H${X(DX1 + 8)}M${X(DX0 + 10)} ${Y(1192)}V${Y(1240)}M${X(DX1 - 10)} ${Y(1192)}V${Y(1240)}`} stroke="#e8e8e8" strokeWidth={0.3} fill="none" />
          {showMs && unit === "beat"
            ? <Label x={X(2594)} y={Y(1216) + 1.7} size={4.6} weight={500} fill="#f4f4f4">{fmtMs(msNow)}<tspan fontSize={2.4}> ms</tspan></Label>
            : <g>{[-1, 0, 1].map((d) => {
              const b = list[nearBeat + d], x = X(2594 + d * 96);
              if (b == null) return null;
              const hl = d === 0 && curBeat >= 0;
              return <g key={d}>{hl && <rect x={x - L(46)} y={Y(1195)} width={L(92)} height={L(42)} fill="#f4f4f4" />}
                <Label x={x} y={Y(1216) + 1.7} size={4.6} weight={600} fill={hl ? "#111" : "#e8e8e8"}>{valLabel(b, unit)}</Label></g>;
            })}{outside && blinkA("0.6s")}</g>}
        </>}
      </g>
      <SPush {...key(2398, 1328, 2530, 1410, 1.2)} fill="#202020" ring="#444" ringWidth={0.6} textColor="#e0e0e0" label="◀" size={4.0} aria="Beat left" onClick={() => step(-1)}
        title={util ? (util.edit == null ? "UTILITY: previous item" : "UTILITY: previous value") : tapHeld ? "BPM down" : unit === "beat" ? "Shorter beat fraction" : "Lower value"} />
      <SPush {...key(2660, 1328, 2792, 1410, 1.2)} fill="#202020" ring="#444" ringWidth={0.6} textColor="#e0e0e0" label="▶" size={4.0} aria="Beat right" onClick={() => step(1)}
        title={util ? (util.edit == null ? "UTILITY: next item" : "UTILITY: next value") : tapHeld ? "BPM up" : unit === "beat" ? "Longer beat fraction" : "Higher value"} />
      <SPush cx={X(2437)} cy={Y(1595)} r={L(33)} label="" fill="#262626" ring="#4a4a4a" ringWidth={0.7} aria="Beat FX auto/tap" onDown={autoTapDown} onUp={() => { fine.current = false; }}
        title={util ? "UTILITY: back without changing" : `BPM measurement: ${tap ? "TAP (press for AUTO)" : "AUTO from the master deck, 70–180 BPM (press for TAP)"}`} />
      <SPush cx={X(2593)} cy={Y(1567)} r={L(68)} label="TAP" size={4.2} fill="#070707" ring="#2a2a2a" ringWidth={0.5} textColor="#e6e6e6" color="#e6e6e6" lit={false} aria="Beat FX tap"
        onDown={onTap} onUp={() => { setTapHeld(false); fine.current = false; }}
        title={util ? "UTILITY: show / enter the value" : tap ? "TAP: tap at least twice in time to set the BPM (beat → 1/1); hold and turn TIME to set the BPM (also hold AUTO/TAP for 0.1 steps)"
          : "TAP (BPM measurement is AUTO — press AUTO/TAP for TAP mode first); hold and turn TIME to set the BPM"} />
      <SPush cx={X(2750)} cy={Y(1595)} r={L(33)} label="●" size={3.2} fill="#262626" ring="#4a4a4a" ringWidth={0.7} textColor={util ? "#ff3030" : "#c81010"} aria="Utility (wake up)"
        lit={false} onDown={utilDown} onUp={utilUp}
        title={util ? "UTILITY screen open (indicator lit) — press to close" : "UTILITY: press and hold for over a second to open the settings the app has (booth mono/stereo, display brightness, peak limiter, master/booth attenuators, master mono/stereo)"} />
      {util && <circle cx={X(2750)} cy={Y(1595)} r={L(12)} fill="#ff3030" filter="url(#glow)" style={{ pointerEvents: "none" }} />}
      {[["LOW", 2375, 1], ["MID", 2533, 2], ["HI", 2692, 4]].map(([l, x, bit]) => {
        const onB = (bBands & (bit as number)) !== 0;
        return <RingKey key={l as string} x0={x as number} y0={1797} x1={(x as number) + 119} y1={1873} col="#4d94f6" dim="#1c3466" label={l as string} size={3.7} lit={onB} aria={`FX frequency ${l}`}
          onClick={() => { const nb = bBands ^ (bit as number); if (nb) set("beat_fx_bands", 0, nb); }} title={`FX FREQUENCY ${l}: ${onB ? "lit — effect applied to this band" : "off"} (at least one band stays on)`} />;
      })}
      <Sel x={XR} y={2107} r={70} angles={SEL_ANG} idx={sIdx} labels={SEL.map((e) => e[1])} aria="Beat effect selector" onPick={pickType} />
      <Sel x={XR} y={2367} r={70} angles={CHS_ANG} idx={chsIdx} labels={CHS.map((c) => c[0])} aria="Beat FX channel selector" onPick={pickChs} />
      <Kn x={XR} y={2635} r={66} fin="enc" aria="Beat FX time" value={Math.min(1, Math.max(0, timeU))} min={0} max={1} def={Math.min(1, Math.max(0, timeU))}
        format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : valText)} onChange={onTime} />
      <Kn x={XR} y={2948} r={66} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
      <SPush cx={X(XR)} cy={Y(3238)} r={L(80)} label="" fill="#15244e" color="url(#d750-blue)" ring="#3a6ee6" ringWidth={1.4} lit={bOn} blink={bOn} aria="Beat FX on/off"
        onClick={() => (bOn ? disengage() : engage())} title={`BEAT FX ${bOn ? "on (blinking) — press to turn off" : "off — press to turn on"}`} />
    </Unit>
  );
}
