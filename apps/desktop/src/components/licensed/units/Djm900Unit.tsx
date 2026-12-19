// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-900NXS2 top panel (333 × 396.4 mm: the
// panel itself; the spec sheet's 414.2 mm depth includes the rear terminals). Every position below is measured in pixels
// on the official 2208 × 2724 top-down product image (panel spans x 1…2207, y 96…2722) and converted with X()/Y()/L().
// Behaviour follows the DJM-900NXS2 operating instructions (behaviour table: scratchpad/behaviour/lic-djm900nxs2.md):
// SOUND COLOR FX keys blink while selected and cancel on a second press, BEAT FX with AUTO/TAP, QUANTIZE, beat ◀ ▶,
// TIME (ms), X-PAD, effect / channel selectors and the effect display, LINK CUE, booth. The REVERB X-PAD zones move the
// engine's wet low-pass (beat_fx_lpf). Holding QUANTIZE/UTILITY (> 1 s) opens the UTILITY screen (BEAT ◀▶ select, TAP enter /
// confirm, AUTO/TAP back, QUANTIZE closes) with the settings that have an engine equivalent: MASTER OUT PEAK LIMITER / ATT. /
// MONO/STEREO, BOOTH OUT ATT. / MONO/STEREO. Hardware the app does not have (microphones, USB audio, MIDI out, send/return
// effector) is disabled with the reason.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { dbFmt, NA, type MixerProps } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 333 / 2206;                        // mm per reference pixel (panel width 333 mm = 2206 px)
const X = (p: number) => (p - 1) * K;
const Y = (p: number) => (p - 96) * K;
const L = (p: number) => p * K;
const W = 333, H = +(2626 * K).toFixed(1);   // 396.4 mm
const CH = [544, 828.67, 1113.33, 1398];     // channel centre lines (px)
const XL = 205;                              // left (mic / colour FX / headphones) column centre
const XM = 1662;                             // master column centre
const XR = 1967;                             // send/return + beat FX column centre

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f2f2f2", LINE = "#6c6c6c";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

// --- static artwork (string → injected once as the unit background) --------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
/** Legend centred (vertically) on reference pixel (x, y); size in mm. */
const tx = (x: number, y: number, s: string, size = 3.3, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y) + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 600}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.4) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const dot = (x: number, y: number, r = 0.42, c = INK) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${r}" fill="${c}"/>`;
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(20);
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r + 0.7)}" fill="#050505"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#d900-screw)" stroke="#5a5a5a" stroke-width=".35"/>`
    + `<path d="M${f(cx - r * 0.5)} ${f(cy)}h${f(r)}M${f(cx)} ${f(cy - r * 0.5)}v${f(r)}" stroke="#050505" stroke-width=".6"/>`;
};
/** Printed knob scale: dots every 27° (pointer travel ±135°), end ticks, optional centre line. Radius in px. */
const dots = (x: number, y: number, R: number, o: { top?: "dot" | "line" | "none"; ends?: boolean } = {}) => {
  const cx = X(x), cy = Y(y), r = L(R);
  let s = "";
  for (let a = -108; a <= 108; a += 27) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && o.top === "none") continue;
    if (a === 0 && o.top === "line") s += `<path d="M${f(cx)} ${f(cy - r - 0.9)}v2" stroke="${INK}" stroke-width=".5"/>`;
    else s += `<circle cx="${f(cx + c * r)}" cy="${f(cy + q * r)}" r=".5" fill="${INK}"/>`;
  }
  if (o.ends !== false) for (const a of [-145, 145]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(cx + c * (r - 2.6))} ${f(cy + q * (r - 2.6))}L${f(cx + c * (r - 0.4))} ${f(cy + q * (r - 0.4))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
const arcPath = (x: number, y: number, R: number, a0: number, a1: number) => {
  const cx = X(x), cy = Y(y), r = L(R);
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.12)}" cy="${f(Y(y) + L(r) * 0.25)}" r="${f(L(r) * 1.3)}" fill="url(#d900-shadow)"/>`;
const laptop = (x: number, y: number, s = 1) =>
  `<rect x="${f(X(x) - 1.6 * s)}" y="${f(Y(y) - 1.3 * s)}" width="${f(3.2 * s)}" height="${f(2.1 * s)}" fill="none" stroke="${INK}" stroke-width=".35"/><path d="M${f(X(x) - 2.1 * s)} ${f(Y(y) + 1.15 * s)}h${f(4.2 * s)}" stroke="${INK}" stroke-width=".45"/>`;
/** Grey dotted legend band (USB, MIC, MASTER, …) with its title. */
const band = (x0: number, y0: number, x1: number, y1: number, title: string, size = 4.6) =>
  box(x0, y0, x1, y1, "url(#d900-dots)", "none", 0.4) + tx((x0 + x1) / 2, (y0 + y1) / 2, title, size, { w: 600 });
/** Pill LED backing for a meter column (x centre, first/last row). */
const meterBack = (x: number, y0: number, y1: number) => box(x - 13, y0 - 22, x + 13, y1 + 22, "#060606", "#242424", 0.9, 0.35);
const CROW = (i: number) => 509 + i * 44.5;   // channel meter rows (12 … −30)
const MROW = (i: number) => 527 + i * 43.9;   // master meter rows (15 … −27)
const ISO_Y = [700, 900, 1098];
/** FX channel selector positions, clockwise: CROSS FADER B, CROSS FADER A, MIC, 1, 2, 3, 4, MASTER (measured on the panel). */
const CHS_ANG = [-105, -84, -64, -33, -8, 15, 37, 63];
/** Beat effect selector: 14 positions from DELAY (−150°) to HELIX (+150°). */
const SEL_ANG = Array.from({ length: 14 }, (_, i) => -150 + (i * 300) / 13);               // HI / MID / LOW knob rows
/** Black box with a white "−∞" (the EQ kill legend). */
const killMark = (x: number, y: number) => box(x - 20, y - 11, x + 20, y + 11, "#f2f2f2", "none", 0.3) + tx(x, y, "−∞", 2.9, { c: "#111", w: 700 });
/** Fader-curve legend glyphs (filled ramps) and crossfader-curve glyphs (crossing lines). */
const rampIcon = (x: number, y: number, k: number) => {
  const x0 = X(x - 22), x1 = X(x + 22), yb = Y(y + 9), yt = Y(y - 9);
  const d = k === 0 ? `M${f(x0)} ${f(yb)}Q${f(x1 - 1.5)} ${f(yb)} ${f(x1)} ${f(yt)}V${f(yb)}Z` : k === 1 ? `M${f(x0)} ${f(yb)}L${f(x1)} ${f(yt)}V${f(yb)}Z`
    : `M${f(x0)} ${f(yb)}Q${f(x0 + 0.6)} ${f(yt)} ${f(x0 + 2)} ${f(yt)}H${f(x1)}V${f(yb)}Z`;
  return `<path d="${d}" fill="${INK}"/>`;
};
const xfIcon = (x: number, y: number, k: number) => {
  const a = X(x - 20), b = X(x + 20), yb = Y(y + 10), yt = Y(y - 10), m = X(x);
  const d = k === 0 ? `M${f(a)} ${f(yb)}L${f(m - 0.9)} ${f(yt)}H${f(m + 0.9)}L${f(b)} ${f(yb)}M${f(a)} ${f(yt)}H${f(m + 0.9)}M${f(m - 0.9)} ${f(yt)}H${f(b)}`
    : k === 1 ? `M${f(a)} ${f(yt)}Q${f(m)} ${f(yb + 1.4)} ${f(b)} ${f(yt)}M${f(a)} ${f(yb)}Q${f(m)} ${f(yt - 1.4)} ${f(b)} ${f(yb)}`
    : `M${f(a)} ${f(yt)}L${f(b)} ${f(yb)}M${f(a)} ${f(yb)}L${f(b)} ${f(yt)}`;
  return `<path d="${d}" stroke="${INK}" stroke-width=".45" fill="none"/>`;
};

const DEFS = `<defs>
<linearGradient id="d900-shx" x1="0" y1="0" x2="1" y2="0"><stop offset="0.000" stop-color="#fff" stop-opacity="0.680"/><stop offset="0.075" stop-color="#fff" stop-opacity="0.496"/><stop offset="0.150" stop-color="#fff" stop-opacity="0.326"/><stop offset="0.225" stop-color="#fff" stop-opacity="0.218"/><stop offset="0.300" stop-color="#fff" stop-opacity="0.143"/><stop offset="0.450" stop-color="#fff" stop-opacity="0.068"/><stop offset="0.601" stop-color="#fff" stop-opacity="0.034"/><stop offset="1.000" stop-color="#fff" stop-opacity="0.000"/></linearGradient>
<linearGradient id="d900-shy" x1="0" y1="0" x2="0" y2="1"><stop offset="0.000" stop-color="#ffffff"/><stop offset="0.126" stop-color="#b2b2b2"/><stop offset="0.189" stop-color="#7f7f7f"/><stop offset="0.252" stop-color="#5e5e5e"/><stop offset="0.378" stop-color="#333333"/><stop offset="0.505" stop-color="#191919"/><stop offset="0.631" stop-color="#0a0a0a"/><stop offset="1.000" stop-color="#000000"/></linearGradient>
<mask id="d900-shm" maskUnits="userSpaceOnUse" x="0" y="0" width="333" height="396.4"><rect width="333" height="396.4" fill="url(#d900-shy)"/></mask>
<linearGradient id="d900-base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#141414"/><stop offset="1" stop-color="#070707"/></linearGradient>
<radialGradient id="d900-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="d900-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#454545"/><stop offset=".55" stop-color="#272727"/><stop offset="1" stop-color="#151515"/></radialGradient>
<radialGradient id="d900-kg" cx="40%" cy="30%" r="75%"><stop stop-color="#9a9a9a"/><stop offset=".6" stop-color="#7a7a7b"/><stop offset="1" stop-color="#555"/></radialGradient>
<linearGradient id="d900-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e6e6e6"/><stop offset=".22" stop-color="#5a5a5a"/><stop offset=".45" stop-color="#d0d0d0"/><stop offset=".6" stop-color="#3a3a3a"/><stop offset=".8" stop-color="#b4b4b4"/><stop offset="1" stop-color="#2e2e2e"/></linearGradient>
<linearGradient id="d900-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#e2e2e2"/><stop offset="1" stop-color="#8e8e8e"/></linearGradient>
<radialGradient id="d900-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3a3a3a"/><stop offset="1" stop-color="#0e0e0e"/></radialGradient>
<linearGradient id="d900-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".12" stop-color="#262626"/><stop offset=".4" stop-color="#1a1a1a"/><stop offset=".6" stop-color="#1a1a1a"/><stop offset=".88" stop-color="#262626"/><stop offset="1" stop-color="#101010"/></linearGradient>
<linearGradient id="d900-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#141414"/><stop offset=".3" stop-color="#3a3a3a"/><stop offset=".4" stop-color="#d8d8d8"/><stop offset=".55" stop-color="#8a8a8a"/><stop offset=".62" stop-color="#2a2a2a"/><stop offset="1" stop-color="#141414"/></linearGradient>
<linearGradient id="d900-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2a2a2a"/><stop offset=".3" stop-color="#5a5a5a"/><stop offset=".7" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
<radialGradient id="d900-blue" cx="45%" cy="42%" r="65%"><stop stop-color="#7fa8f0"/><stop offset=".55" stop-color="#3c6ad0"/><stop offset="1" stop-color="#1a3c9a"/></radialGradient>
<linearGradient id="d900-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".5" stop-color="#1c1c1c"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
<linearGradient id="d900-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8c8c8c"/><stop offset=".5" stop-color="#6e6e6e"/><stop offset="1" stop-color="#5c5c5c"/></linearGradient>
<linearGradient id="d900-glare" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".08"/><stop offset=".4" stop-color="#fff" stop-opacity=".04"/><stop offset=".41" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="d900-gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f3d27a"/><stop offset=".5" stop-color="#9a6e1e"/><stop offset="1" stop-color="#e8c060"/></linearGradient>
<pattern id="d900-dots" width="1.06" height="1.06" patternUnits="userSpaceOnUse"><rect width="1.06" height="1.06" fill="#3e3e3e"/><circle cx=".53" cy=".53" r=".2" fill="#9c9c9c"/></pattern>
<pattern id="d900-dotsd" width="1.06" height="1.06" patternUnits="userSpaceOnUse"><rect width="1.06" height="1.06" fill="#0e0e0e"/><circle cx=".53" cy=".53" r=".19" fill="#5e5e5e"/></pattern>
<linearGradient id="d900-cp1" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".55" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="d900-pdots" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><circle cx=".55" cy=".55" r=".22" fill="#e8e8e8"/></pattern>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // panel, reflection, front lip
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.5" fill="url(#d900-base)" stroke="#040404" stroke-width=".6"/>`);
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.5" fill="url(#d900-shx)" mask="url(#d900-shm)" opacity=".8"/>`);
  s.push(`<rect x=".3" y="${f(Y(2691))}" width="${W - 0.6}" height="${f(H - Y(2691) - 0.3)}" fill="#232323"/><path d="M0 ${f(Y(2691))}H${W}" stroke="#050505" stroke-width=".5"/>`);
  s.push(`<path d="M.5 .4H${W - 0.5}" stroke="#5a5a5a" stroke-width=".45"/>`);

  // section lines
  const SEP = 0.62;
  s.push(ln(392, 181, 392, 2550, LINE, SEP), ln(1553, 181, 1553, 2560, LINE, SEP), ln(1761, 181, 1761, 2556, LINE, SEP));
  for (const cx of CH.slice(0, 3)) s.push(ln(cx + 139, 290, cx + 139, 1690, LINE, SEP), ln(cx + 139, 1715, cx + 139, 1790, LINE, SEP), ln(cx + 139, 2160, cx + 139, 2380, LINE, SEP));
  s.push(`<path d="M${f(X(405))} ${f(Y(2691))}V${f(Y(1703) + 1.6)}Q${f(X(405))} ${f(Y(1703))} ${f(X(405) + 1.6)} ${f(Y(1703))}H${f(X(1541) - 1.6)}Q${f(X(1541))} ${f(Y(1703))} ${f(X(1541))} ${f(Y(1703) + 1.6)}V${f(Y(2691))}" stroke="#3a3a3a" stroke-width=".45" fill="none"/>`);

  for (const [x, y] of [[47, 150], [685, 152], [1500, 152], [2160, 150], [42, 1088], [42, 2615], [373, 2615], [444, 1740], [1494, 1740], [437, 2622], [1493, 2621], [969, 2324], [969, 1195],
    [1573, 2620], [2157, 2620], [2160, 2056], [2160, 1720]]) s.push(screw(x, y));
  s.push(tx(1908, 135, "POWER", 3.3, { w: 600 }), ln(1990, 118, 1990, 142), ln(1980, 142, 1990, 142));

  // ---- USB / MIDI
  s.push(band(31, 181, 378, 220, "USB"), laptop(XL, 245));
  for (const x0 of [49, 239]) {
    s.push(box(x0, 256, x0 + 123, 421, "#060606", "#2c2c2c", 1.4, 0.5), box(x0 + 9, 265, x0 + 114, 412, "#1c1c1c", "#000", 0.9, 0.4));
    s.push(box(x0 + 17, 275, x0 + 106, 380, "#262626", "#0a0a0a", 0.6, 0.35), `<path d="${arcPath(x0 + 61.5, 380, 34, -90, 90)}" fill="#1a1a1a"/>`);
  }
  s.push(tx(110, 446, "A", 4.6, { w: 600 }), tx(302, 446, "B", 4.6, { w: 600 }), tx(XL, 487, "MIDI", 2.9, { w: 600 }), tx(XL, 508, "ON/OFF", 2.9, { w: 600 }));

  // ---- MIC
  s.push(band(31, 541, 378, 579, "MIC"));
  s.push(tx(XL, 600, "LEVEL", 3.3, { w: 600 }), ln(128, 611, 128, 600), ln(128, 600, 160, 600), ln(250, 600, 285, 600), ln(285, 600, 285, 611));
  s.push(tx(125, 628, "MIC 1", 3.3, { w: 600 }), tx(287, 628, "MIC 2", 3.3, { w: 600 }));
  for (const x of [122, 293]) s.push(shade(x, 690, 46), dots(x, 690, 64), tx(x - 39, 746, "−∞", 3.0), tx(x + 33, 746, "0", 3.0));
  for (const [y, n] of [[836, "HI"], [946, "LOW"]] as [number, string][]) {
    s.push(shade(XL, y, 33), dots(XL, y, 52, { top: "line" }), tx(n === "HI" ? 122 : 110, y, n, 3.3, { w: 600 }), tx(158, y + 49, "−12", 2.8), tx(255, y + 49, "+12", 2.8));
  }
  s.push(ln(285, 830, 297, 830), ln(297, 830, 297, 875), ln(297, 905, 297, 948), ln(285, 948, 297, 948), tx(303, 890, "EQ", 3.3, { w: 600, a: "start" }));
  s.push(tx(154, 1030, "OFF", 2.9, { w: 600 }), tx(205, 1030, "ON", 2.9, { w: 600 }), tx(290, 1030, "TALK OVER", 2.9, { w: 600 }));
  s.push(`<path d="M${f(X(150))} ${f(Y(1041))}v${f(L(5))}H${f(X(330))}v${f(-L(5))}" stroke="${INK}" stroke-width=".3" fill="none"/>`, dot(185, 1046, 0.4), dot(205, 1046, 0.4), dot(222, 1046, 0.4));

  // ---- SOUND COLOR FX
  s.push(box(31, 1242, 381, 1691, "url(#d900-dots)", "none", 0.6));
  s.push(tx(XL, 1366, "SOUND COLOR FX", 4.7, { w: 600 }));
  s.push(tx(XL, 1512, "PARAMETER", 3.4, { w: 600 }), shade(XL, 1597, 46), dots(XL, 1597, 64, { top: "line" }), tx(172, 1663, "MIN", 2.9), tx(270, 1663, "MAX", 2.9));

  // ---- LINK / HEADPHONES
  s.push(band(31, 1700, 378, 1730, "LINK", 4.3), band(31, 1820, 378, 1856, "HEADPHONES", 4.6));
  s.push(tx(125, 1880, "MONO SPLIT", 2.8, { w: 600 }), dot(195, 1882), dot(217, 1882), tx(262, 1880, "STEREO", 2.8, { w: 600 }));
  s.push(tx(XL, 1993, "MIXING", 3.3, { w: 600 }), shade(XL, 2073, 45), dots(XL, 2073, 64, { top: "line" }), tx(155, 2155, "CUE", 2.8), tx(285, 2155, "MASTER", 2.8));
  s.push(tx(XL, 2183, "LEVEL", 3.3, { w: 600 }), shade(XL, 2265, 45), dots(XL, 2265, 64), tx(145, 2342, "−∞", 3.0), tx(250, 2342, "0", 3.0));
  s.push(tx(XL, 2397, "PHONES", 3.3, { w: 600 }));
  s.push(circ(XL, 2475, 30, "#0c0c0c", "#2c2c2c", 0.4), circ(XL, 2475, 22, "#1a1a1a", "#3a3a3a", 0.5), circ(XL, 2475, 11, "#000"));
  s.push(circ(XL, 2590, 31, "#0a0a0a", "#202020", 0.4), circ(XL, 2590, 22, "none", "url(#d900-gold)", L(9)), circ(XL, 2590, 13, "#020202"));

  // ---- channels
  CH.forEach((cx, c) => {
    // input selector
    s.push(laptop(cx - 95, 232, 0.95), tx(cx - 31, 232, "DIGITAL", 2.8, { w: 600 }), tx(cx + 38, 232, "LINE", 2.8, { w: 600 }));
    s.push(tx(cx - 114, 260, "A", 2.8, { w: 600 }), tx(cx - 77, 260, "B", 2.8, { w: 600 }), tx(cx + 94, 260, "PHONO", 2.8, { w: 600 }));
    s.push(tx(cx + 126, 287, "RETURN", 2.5, { w: 600, a: "end" }), tx(cx + 126, 306, "AUX", 2.5, { w: 600, a: "end" }));
    s.push(ln(cx - 115, 274, cx - 115, 289, INK, 0.3), ln(cx - 115, 289, cx - 55, 304, INK, 0.3), ln(cx - 81, 264, cx - 40, 282, INK, 0.3), ln(cx - 26, 246, cx - 18, 264, INK, 0.3),
      ln(cx + 13, 247, cx + 7, 264, INK, 0.3), ln(cx + 50, 266, cx + 33, 280, INK, 0.3), ln(cx + 62, 302, cx + 48, 305, INK, 0.3));
    s.push(shade(cx, 316, 52));
    // number, clip, trim
    s.push(tx(cx + 96, 364.5, String(c + 1), 13.2, { w: 500 }));
    s.push(tx(cx, 433, "TRIM", 3.4, { w: 600 }), tx(cx + 81, 430, ["DECK 3/C", "DECK 1/A", "DECK 2/B", "DECK 4/D"][c], 2.2, { w: 600, c: "#a8a8a8" }));
    s.push(box(cx - 132, 420, cx - 51, 447, "#0a0a0a", "#3a3a3a", 0.6, 0.35));
    s.push(shade(cx, 506, 47), dots(cx, 506, 59), tx(cx - 51, 570, "−∞", 3.0), tx(cx + 45, 570, "+9", 3.0));
    // EQ / ISO
    ISO_Y.forEach((y, i) => {
      s.push(tx(cx, y - 86, ["HI", "MID", "LOW"][i], 3.4, { w: 600 }), shade(cx, y, 56), dots(cx, y, 67, { top: "line" }), circ(cx, y, 49.5, "none", "url(#d900-ring)", L(11)));
      s.push(tx(cx - 62, y + 80, "−26/", 2.8), killMark(cx - 16, y + 80), tx(cx + 45, y + 80, "+6", 2.9));
    });
    s.push(ln(cx + 92, 705, cx + 106, 705, INK, 0.3), ln(cx + 106, 705, cx + 106, 880, INK, 0.3), ln(cx + 106, 950, cx + 106, 1100, INK, 0.3), ln(cx + 92, 1100, cx + 106, 1100, INK, 0.3));
    s.push(tx(cx + 106, 903, "EQ/", 3.0, { w: 600 }), box(cx + 89, 919, cx + 123, 941, "#f2f2f2", "none", 0.3), tx(cx + 106, 930, "ISO", 2.6, { c: "#111", w: 700 }));
    // meter + scale
    s.push(meterBack(cx - 122, CROW(0), CROW(14)));
    ["12", "9", "6", "3", "0", "−3", "−6", "−9", "−12", "−15", "−18", "−21", "−24", "−27", "−30"].forEach((v, i) => s.push(tx(cx - 98, CROW(i), v, 2.6, { w: 600 })));
    s.push(tx(cx - 100, 1163, "dB", 2.5, { w: 600 }));
    // colour
    s.push(box(cx - 142, 1232, cx + 137, 1480, "url(#d900-dotsd)", "none", 0.4));
    if (c === 0) s.push(box(cx - 142, 1232, cx + 137, 1480, "url(#d900-cp1)", "none", 0.4));   // the photograph's reflection catches channel 1
    s.push(tx(cx, 1268, "COLOR", 3.4, { w: 600 }), shade(cx - 3, 1350, 62));
    s.push(`<path d="${arcPath(cx - 3, 1350, 78, -140, -4)}" stroke="url(#d900-ring)" stroke-width="${f(L(6))}" fill="none"/><path d="${arcPath(cx - 3, 1350, 78, 4, 140)}" stroke="url(#d900-ring)" stroke-width="${f(L(6))}" fill="none"/>`);
    s.push(tx(cx - 74, 1450, "LOW", 2.8), tx(cx + 66, 1450, "HI", 2.8));
    // fader scale
    s.push(box(cx - 7, 1813, cx + 9, 2148, "#000", "#2a2a2a", 0.8, 0.35));
    for (let i = 0; i <= 10; i++) {
      const y = 1835 + i * 29;
      s.push(ln(cx - 94, y, cx - 24, y, "#d6d6d6", 0.5), ln(cx + 21, y, cx + 96, y, "#d6d6d6", 0.5), tx(cx + 139, y, String(10 - i), 2.8, { w: 600 }));
    }
    // crossfader assign legend
    s.push(tx(cx - 51, 2265, "A", 2.8, { w: 600 }), tx(cx - 6, 2265, "THRU", 2.8, { w: 600 }), tx(cx + 46, 2265, "B", 2.8, { w: 600 }));
    s.push(`<path d="M${f(X(cx - 55))} ${f(Y(2278))}v${f(L(7))}H${f(X(cx + 50))}v${f(-L(7))}" stroke="${INK}" stroke-width=".3" fill="none"/>`);
    for (const d of [-24, 1, 23]) s.push(dot(cx + d, 2285, 0.4));
  });
  // crossfader
  s.push(tx(972, 2417, "CROSS FADER ASSIGN", 3.3, { w: 600 }), ln(490, 2400, 490, 2412, INK, 0.35), ln(490, 2412, 820, 2412, INK, 0.35), ln(1125, 2412, 1450, 2412, INK, 0.35), ln(1450, 2412, 1450, 2400, INK, 0.35));
  s.push(tx(700, 2572, "‹A", 4.6, { w: 600 }), tx(1239, 2572, "B›", 4.6, { w: 600 }));
  for (let k = -5; k <= 5; k++) {
    if (!k) continue;
    const x = 972 + k * 30;
    s.push(ln(x, 2494, x, 2560, "#e0e0e0", 0.45), ln(x, 2594, x, 2650, "#e0e0e0", 0.45));
  }
  s.push(box(794, 2567, 1147, 2587, "#000", "#9a9a9a", 0.6, 0.35));

  // ---- MASTER column
  s.push(band(1565, 182, 1745, 222, "MASTER", 4.9), tx(XM, 233, "LEVEL", 3.4, { w: 600 }), shade(XM, 300, 45), dots(XM, 300, 64));
  s.push(`<path d="${arcPath(XM, 300, 68, 52, 112)}" stroke="${INK}" stroke-width=".55" fill="none"/>`, tx(1612, 390, "−∞", 3.0), tx(1707, 390, "0", 3.0));
  s.push(box(1625, 422, 1700, 446, "#0a0a0a", "#3a3a3a", 0.6, 0.35));
  s.push(meterBack(1608, MROW(0), MROW(14)), meterBack(1716, MROW(0), MROW(14)));
  ["15", "12", "9", "6", "3", "0", "−3", "−6", "−9", "−12", "−15", "−18", "−21", "−24", "−27"].forEach((v, i) => s.push(tx(XM, MROW(i), v, 2.6, { w: 600 })));
  s.push(tx(1598, 1183, "L", 2.7, { w: 600 }), tx(XM, 1183, "dB", 2.7, { w: 600 }), tx(1714, 1183, "R", 2.7, { w: 600 }));
  s.push(tx(XM, 1278, "BALANCE", 3.4, { w: 600 }), shade(XM, 1362, 48), dots(XM, 1362, 66, { top: "line" }), tx(1617, 1440, "L", 2.9), tx(1709, 1440, "R", 2.9));
  s.push(tx(XM, 1726, "BOOTH MONITOR", 3.3, { w: 600 }), shade(XM, 1803, 45), dots(XM, 1803, 64), tx(1617, 1885, "−∞", 3.0), tx(1707, 1885, "0", 3.0));
  s.push(ln(1565, 1906, 1745, 1906, "#8a8a8a", 0.35));
  s.push(tx(XM, 1935, "EQ CURVE", 3.3, { w: 600 }), box(1563, 1952, 1664, 1974, "#f2f2f2", "none", 0.3), tx(1613.5, 1963, "ISOLATOR", 2.6, { c: "#111", w: 700 }), tx(1693, 1963, "EQ", 2.7, { w: 600 }));
  s.push(dot(1660, 1980, 0.35), dot(1680, 1980, 0.35));
  s.push(tx(XM, 2085, "CH FADER", 3.3, { w: 600 }), rampIcon(1602, 2118, 0), rampIcon(1661, 2118, 1), rampIcon(1720, 2118, 2));
  s.push(tx(XM, 2236, "CROSS FADER", 3.3, { w: 600 }), xfIcon(1602, 2265, 0), xfIcon(1661, 2265, 1), xfIcon(1720, 2265, 2));

  // ---- SEND / RETURN
  s.push(band(1775, 182, 2160, 222, "SEND / RETURN", 3.8));
  s.push(tx(1830, 239, "1/4\" JACK", 2.6, { w: 600 }), dot(1880, 241), dot(1898, 241), tx(1930, 239, "USB", 2.6, { w: 600 }));
  s.push(`<path d="M${f(X(1952))} ${f(Y(239))}h${f(L(36))}M${f(X(1958))} ${f(Y(239))}l${f(L(7))} ${f(-L(7))}h${f(L(10))}M${f(X(1960))} ${f(Y(239))}l${f(L(7))} ${f(L(7))}h${f(L(10))}" stroke="${INK}" stroke-width=".35" fill="none"/>`, circ(1990, 239, 3, INK));
  s.push(ln(1948, 278, 2008, 278, INK, 0.35));
  s.push(tx(1890, 318, "RETURN TYPE", 2.6, { w: 600 }), tx(1846, 337, "AUX", 2.6, { w: 600 }), dot(1880, 339), dot(1898, 339), tx(1945, 337, "INSERT", 2.6, { w: 600 }));
  s.push(box(2020, 230, 2150, 392, "#070707", "#2e2e2e", 1.2, 0.5), box(2030, 240, 2140, 345, "#232323", "#050505", 0.7, 0.4), box(2048, 255, 2122, 330, "#101010", "none", 0.4));
  s.push(tx(2085, 382, "5V ⎓ 2.1A", 2.0, { w: 600, c: "#5a5a5a" }));
  s.push(tx(1890, 433, "LEVEL", 3.4, { w: 600 }), shade(1890, 520, 50), dots(1890, 520, 70), tx(1830, 590, "MIN", 2.9), tx(1955, 590, "MAX", 2.9));
  s.push(tx(2088, 433, "ON/OFF", 3.4, { w: 600 }), circ(2087.5, 527.5, 70, "url(#d900-bezel)", "#050505", 0.4), circ(2087.5, 527.5, 63, "#0a0a0a"));

  // ---- BEAT FX
  s.push(band(1780, 615, 2160, 645, "BEAT FX", 3.8));
  s.push(box(1782, 648, 2160, 925, "#0b0b0b", "#262626", 1, 0.4), box(1830, 680, 2105, 895, "#000", "#1a1a1a", 0.6, 0.35));
  s.push(`<rect x="${f(X(1830))}" y="${f(Y(680))}" width="${f(L(275))}" height="${f(L(215))}" fill="url(#d900-glare)"/>`);
  s.push(tx(XR, 950, "X-PAD", 3.4, { w: 600 }));
  s.push(box(1785, 968, 2150, 1462, "#0b0b0b", "#2c2c2c", 1.6, 0.45));
  s.push(box(1798, 995, 2137, 1192, "url(#d900-pad)", "#1a1a1a", 1, 0.5), box(1808, 1078, 2127, 1093, "url(#d900-pdots)", "none", 0));
  s.push(`<path d="M${f(X(1812))} ${f(Y(1085.5))}l${f(L(14))} ${f(-L(8))}v${f(L(16))}ZM${f(X(2123))} ${f(Y(1085.5))}l${f(-L(14))} ${f(-L(8))}v${f(L(16))}Z" fill="#f2f2f2"/>`);
  for (const [l, x, y] of [["1/16", 1840, 1035], ["1/8", 1930, 1035], ["1/4", 2015, 1035], ["1/2", 2104, 1035], ["3/4", 1840, 1137], ["1", 1930, 1137], ["2", 2015, 1137], ["4", 2104, 1137]] as [string, number, number][]) {
    s.push(`<rect x="${f(X(x - 35))}" y="${f(Y(y - 31))}" width="${f(L(70))}" height="${f(L(62))}" rx=".3" fill="none" stroke="#eaeaea" stroke-width=".35" stroke-dasharray=".25 .5"/>`, tx(x, y, l, 3.6, { w: 600 }));
  }
  s.push(ln(1925, 1235, 2005, 1235, "#d0d0d0", 0.35), ln(1925, 1280, 2005, 1280, "#d0d0d0", 0.35), tx(1965, 1258, "BEAT", 3.3, { w: 600 }));
  s.push(tx(1845, 1320, "AUTO", 2.8, { w: 600 }), tx(1845, 1340, "/TAP", 2.8, { w: 600 }));
  s.push(`<path d="M${f(X(2030))} ${f(Y(1313))}l${f(L(7))} ${f(L(5))}v${f(L(9))}l${f(-L(7))} ${f(L(5))}l${f(-L(7))} ${f(-L(5))}v${f(-L(9))}Z" stroke="${INK}" stroke-width=".3" fill="none"/>`, dot(2030, 1322, 0.4));
  s.push(tx(2093, 1320, "QUANTIZE", 2.8, { w: 600 }), tx(2085, 1342, "— UTILITY", 2.6, { w: 600, c: "#8a8a8a" }));
  s.push(box(2063, 1427, 2138, 1450, "#d8d8d8", "none", 0.3), tx(2100.5, 1438.5, "WAKE UP", 2.1, { c: "#111", w: 700 }));
  s.push(circ(1965, 1372, 75, "url(#d900-bezel)", "#050505", 0.4), circ(1965, 1372, 66, "#0b0b0b"));
  s.push(tx(XR, 1484, "FX FREQUENCY", 3.4, { w: 600 }));
  // beat effect selector
  for (const [t, x, y] of [["FILTER", 1928, 1618], ["TRANS", 1897, 1643], ["REVERB", 1896, 1670], ["SPIRAL", 1896, 1697], ["PING PONG", 1896, 1723], ["ECHO", 1908, 1750], ["DELAY", 1926, 1776]] as [string, number, number][])
    s.push(tx(x, y, t, 2.5, { w: 600, a: x === 1928 ? "middle" : "end" }));
  for (const [t, x, y, b] of [["FLANGER", 2015, 1618], ["PHASER", 2035, 1643], ["PITCH", 2038, 1670], ["SLIP ROLL", 2043, 1697], ["ROLL", 2043, 1723], ["VINYL BRAKE", 2038, 1750], ["HELIX", 2014, 1776, 1]] as [string, number, number, number?][])
    s.push(tx(x, y, t, b ? 2.9 : 2.5, { w: b ? 700 : 500, a: x === 2015 ? "middle" : "start" }));
  s.push(shade(XR, 1705, 40));
  for (let i = 0; i < 14; i++) {
    const a = -150 + i * (300 / 13), c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(X(XR) + c0 * L(48))} ${f(Y(1705) + q0 * L(48))}l${f(c0 * L(14))} ${f(q0 * L(14))}" stroke="${INK}" stroke-width=".35"/>`);
  }
  // effect channel selector
  for (const [t, x, y] of [["1", 1925, 1830], ["2", 1955, 1818], ["3", 1987, 1818], ["4", 2014, 1830], ["MIC", 1888, 1856], ["A", 1888, 1886], ["B", 1888, 1915]] as [string, number, number][]) s.push(tx(x, y, t, 2.6, { w: 600 }));
  s.push(tx(2040, 1856, "MASTER", 2.6, { w: 600, a: "start" }), tx(1844, 1889, "CROSS", 2.3, { w: 600 }), tx(1844, 1907, "FADER", 2.3, { w: 600 }));
  s.push(shade(1966, 1894, 42));
  for (const a of CHS_ANG) {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(X(1966) + c0 * L(50))} ${f(Y(1894) + q0 * L(50))}l${f(c0 * L(12))} ${f(q0 * L(12))}" stroke="${INK}" stroke-width=".35"/>`);
  }
  s.push(tx(XR, 2017, "TIME", 3.4, { w: 600 }), shade(XR, 2097, 48));
  s.push(tx(XR, 2237, "LEVEL / DEPTH", 3.4, { w: 600 }), shade(1968, 2321, 45), dots(1968, 2321, 64, { top: "line" }), tx(1903, 2400, "MIN", 2.9), tx(2030, 2400, "MAX", 2.9));
  s.push(tx(XR, 2442, "ON/OFF", 3.4, { w: 600 }), circ(1971.5, 2540, 70, "url(#d900-bezel)", "#050505", 0.4), circ(1971.5, 2540, 62, "#0a0a0a"));
  s.push(tx(1755, 2655, "PROFESSIONAL MIXER", 2.6, { w: 600 }), tx(2026, 2650, "DJM-900NXS2", 5.6, { w: 600, ls: 0.15 }));
  // the top-left reflection lies over everything printed on the panel (as in the product photograph)
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.5" fill="url(#d900-shx)" mask="url(#d900-shm)" opacity=".4" style="pointer-events:none"/>`);
  return s.join("");
}
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "dark" | "grey" | "eq" | "color" | "enc";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string }> = {
  dark: { skirt: "#141414", face: "url(#d900-kd)", ring: "#2c2c2c", teeth: "#000" },
  grey: { skirt: "#4a4a4b", face: "url(#d900-kg)", ring: "#2a2a2a", teeth: "#2a2a2a" },
  eq: { skirt: "#141414", face: "url(#d900-kd)", ring: "#1a1a1a", teeth: "#000" },
  color: { skirt: "#2a2a2a", face: "url(#d900-spun)", ring: "#5a5a5a", teeth: "#0a0a0a" },
  enc: { skirt: "#111", face: "url(#d900-kd)", ring: "#2a2a2a", teeth: "#000" },
};
type KnobP = { x: number; y: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Value printed at 12 o'clock (centre detent): the pointer travel is split piecewise-linearly around it, as on the unit. */
  centre?: number };
/** Knurled knob at reference pixel (x, y), body radius r px; the printed scale is part of the panel artwork. */
function Kn({ x, y, r, fin = "dark", centre, ...p }: KnobP) {
  const F = FIN[fin], R = L(r), tr = R * 0.86, teeth = fin === "color" ? 18 : Math.max(14, Math.round((2 * Math.PI * tr) / 1.3));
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
        pointer={fin === "enc" ? "none" : fin === "color" ? "#f4f4f4" : "#f6f6f6"} />
      <circle cx={X(x)} cy={Y(y)} r={tr} fill="none" stroke={F.teeth} strokeWidth={R * (fin === "color" ? 0.26 : 0.2)}
        strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={dead ? 0.35 : 0.6} style={{ pointerEvents: "none" }} />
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
      <circle cx={cx} cy={cy} r={R} fill="#0c0c0c" stroke="#2a2a2a" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={R * 0.86} fill="url(#d900-kd)" />
      <g transform={`rotate(${angles[idx] ?? 0} ${cx} ${cy})`}>
        <rect x={cx - R * 0.36} y={cy - R * 0.95} width={R * 0.72} height={R * 1.9} rx={R * 0.18} fill="#2c2c2c" stroke="#050505" strokeWidth={0.3} />
        <path d={`M${cx} ${cy - R * 0.98}v${R * 0.62}`} stroke="#ececec" strokeWidth={Math.max(0.9, R * 0.14)} strokeLinecap="round" />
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
const ORANGE = { fill: "#3a1e0c", ring: "#ff8a3c", ringWidth: 0.9, textColor: "#ffb07a", color: "#ff9f60", litText: "#2a1200" };
const BLUE = { fill: "#0c1a36", ring: "#3f8ff0", ringWidth: 0.9, textColor: "#7ab8ff", color: "#5aa8ff", litText: "#ffffff" };
const SCFX = { fill: "#161616", ring: "#d0d0d0", ringWidth: 1.4, textColor: "#f4f4f4", color: "#f4f4f4", litText: "#111111" };
const LIME = { fill: "#0e0f0a", ring: "#b4d63c", ringWidth: 1.4, textColor: "#c8e85a" };

/** Slide switch (2 or 3 positions, sliding sideways) at reference-pixel box; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, lever = 28 }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
  value: number; onPick?: (v: number) => void; aria: string; title?: string; lever?: number }) {
  const x = X(x0), y = Y(y0), w = L(x1 - x0), h = L(y1 - y0), n = values.length;
  const idx = Math.max(0, values.indexOf(value));
  const lw = L(lever), lh = h - 1.8, pad = 1.2;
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
      <rect x={x} y={y} width={w} height={h} rx={1.2} fill="#050505" stroke="#3a3a3a" strokeWidth={0.45} />
      <rect x={x + 0.6} y={y + 0.6} width={w - 1.2} height={h - 1.2} rx={0.8} fill="#141414" />
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.5} fill="url(#d900-lever)" stroke="#000" strokeWidth={0.3} />
        <rect x={lx - 0.35} y={ly - lh * 0.34} width={0.7} height={lh * 0.68} rx={0.3} fill="#d8d8d8" />
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={x + (k * w) / n} y={y} width={w / n} height={h} fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }}
          onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Small status LED / indicator bar (indicator only). */
const Led = ({ x0, y0, x1, y1, on, color, off, title, rx = 0.5, children }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; color: string; off: string; title: string; rx?: number; children?: ReactNode }) => (
  <g role="img" aria-label={title}>
    <rect x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={rx} fill={on ? color : off} stroke="#000" strokeWidth={0.3}><title>{title}</title></rect>
    {children}
  </g>
);
/** Pill-LED level meter: printed scale `labels` (top first), red/orange/yellow LED colours as printed; the top LED
 *  is reached at −0.5 dBFS, every LED below follows the printed dB spacing. */
function Pills({ x, rows, labels, reds, peak, label, w = 18 }: { x: number; rows: (i: number) => number; labels: number[]; reds: number; peak: number; label: string; w?: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const top = labels[0];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {labels.map((v, i) => {
        const on = db >= v - top - 0.5;
        const col = i < reds ? ["#ff1e3c", "#5a0a14"] : i < reds + 4 ? ["#ffae4a", "#4a2a08"] : ["#f2f21c", "#3a3a0a"];
        return <rect key={i} x={X(x - w / 2)} y={Y(rows(i) - 15)} width={L(w)} height={L(30)} rx={L(w / 2 - 1)} fill={on ? col[0] : col[1]} />;
      })}
    </g>
  );
}

const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
const BOOTH = "Booth output: interface outputs 5/6";
/** SOUND COLOR FX keys as printed (column, row) and the engine colour-FX id. */
const FX: [string, number, number, number][] = [["SPACE", 4, 0, 0], ["DUB ECHO", 5, 1, 0], ["SWEEP", 3, 2, 0], ["NOISE", 2, 0, 1], ["CRUSH", 1, 1, 1], ["FILTER", 0, 2, 1]];
const CH_LBL = [12, 9, 6, 3, 0, -3, -6, -9, -12, -15, -18, -21, -24, -27, -30];
const M_LBL = [15, 12, 9, 6, 3, 0, -3, -6, -9, -12, -15, -18, -21, -24, -27];

// --- BEAT FX model (operating instructions, "Types of BEAT FX"; engine time unit = beats, REVERB size 0…1, PITCH −1…1) --
type Unit_ = "beat" | "rev" | "pitch";
/** Beat values reachable with BEAT ◀ ▶ (manual: 1/16 … 16 beats; FILTER / FLANGER / PHASER go to 64).
 *  REVERB: 1 … 100 %. PITCH: −50 … +100 %. */
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_LONG = [...B_STD, 32, 64];
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
/** X-PAD zones as printed (top row then bottom row). */
const PAD_BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4];
const PAD_PITCH = [-50, -30, -10, 10, 25, 50, 75, 100].map((p) => (p < 0 ? p / 50 : p / 100));
/** Selector positions clockwise (DELAY … HELIX): [engine type id, display name, TIME range ms (or %), unit]. SLIP ROLL uses the
 *  engine's ROLL (the engine has no separate slip roll; the deck keeps playing underneath either way). */
const SEL: [number, string, number, number, Unit_][] = [
  [0, "DELAY", 1, 4000, "beat"], [1, "ECHO", 1, 4000, "beat"], [2, "PINGPONG", 1, 4000, "beat"], [3, "SPIRAL", 10, 4000, "beat"],
  [4, "REVERB", 1, 100, "rev"], [10, "TRANS", 10, 16000, "beat"], [8, "FILTER", 10, 32000, "beat"], [6, "FLANGER", 10, 32000, "beat"],
  [7, "PHASER", 10, 32000, "beat"], [13, "PITCH", -50, 100, "pitch"], [11, "SLIP ROLL", 10, 4000, "beat"], [11, "ROLL", 10, 4000, "beat"],
  [14, "VINYL BRAKE", 10, 4000, "beat"], [15, "HELIX", 10, 4000, "beat"],
];
const FRAC: Record<string, string> = { "0.0625": "1/16", "0.125": "1/8", "0.25": "1/4", "0.5": "1/2", "0.75": "3/4" };
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
const valLabel = (b: number, u: Unit_) => (u === "rev" ? `${Math.round(b * 100)}` : u === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}` : FRAC[b.toFixed(4).replace(/0+$/, "")] ?? `${+b.toFixed(2)}`);
/** FX channel selector positions (CHS_ANG order) → engine target bits (MIC: no microphone input, skipped). */
const CHS: [string, number | null][] = [["CROSS FADER B", 32], ["CROSS FADER A", 16], ["MIC", null], ["1", 1], ["2", 2], ["3", 4], ["4", 8], ["MASTER", 64]];
// UTILITY items that have an engine equivalent (manual "Configuración de preferencias"; values are the manual's)
type UItem = { name: string; opts: string[] };
const ATT_STEPS = [-12, -9, -6, -3, 0];
const ATT_OPTS = ["-12 dB", "-9 dB", "-6 dB", "-3 dB", "0 dB"];
const UMENU: { name: string; items: UItem[] }[] = [
  { name: "MASTER OUT", items: [{ name: "PEAK LIMITER", opts: ["OFF", "ON"] }, { name: "ATT.", opts: ATT_OPTS }, { name: "MONO/STEREO", opts: ["MONO", "STEREO"] }] },
  { name: "BOOTH OUT", items: [{ name: "ATT.", opts: ATT_OPTS }, { name: "MONO/STEREO", opts: ["MONO", "STEREO"] }] },
];
type UState = { lvl: 0 | 1 | 2; menu: number; item: number; pend: number };   // lvl: 0 menu, 1 detailed item, 2 value
const nearestIdx = (list: number[], x: number) => list.reduce((bi, y, k) => (Math.abs(y - x) < Math.abs(list[bi] - x) ? k : bi), 0);
const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const blinkA = (dur: string) => <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur={dur} repeatCount="indefinite" />;

export function Djm900Unit({ n, v, set, t, profile }: MixerProps) {
  const split = v("output_mode", 0, 0) === 3;
  const iso = profile.id === 1;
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
  const [selIdx, setSelIdx] = useState(() => Math.max(0, SEL.findIndex((e) => e[0] === bType)));
  const sIdx = SEL[selIdx][0] === bType ? selIdx : Math.max(0, SEL.findIndex((e) => e[0] === bType));
  const [, name, msMin, msMax, unit] = SEL[sIdx];
  const list = unit === "rev" ? B_REV : unit === "pitch" ? B_PIT : msMax >= 32000 ? B_LONG : B_STD;
  const master = t?.decks?.find((d) => d.is_master && d.playing && d.bpm > 0);
  const lastBpm = useRef(120);
  if (master) lastBpm.current = master.bpm;
  const tap = bBpmSet > 0;
  const bpm = tap ? bBpmSet : lastBpm.current;
  const bpmOk = tap || !!master;
  const beatMs = 60000 / bpm;
  const tRef = useRef(t); tRef.current = t;
  const [quant, setQuant] = useState(false);
  const gridOk = !!t?.decks?.find((d) => d.is_master && d.playing && d.grid_valid && d.bpm > 0);
  const pending = useRef<number | null>(null);
  useEffect(() => () => { if (pending.current) window.clearTimeout(pending.current); }, []);
  const cancelPending = () => { if (pending.current) { window.clearTimeout(pending.current); pending.current = null; } };
  /** ON — with QUANTIZE (and a gridded master deck) on the next beat of the master deck's grid. */
  const engage = () => {
    cancelPending();
    const m = tRef.current?.decks?.find((d) => d.is_master && d.playing && d.grid_valid && d.bpm > 0);
    if (quant && m) {
      const wait = (Math.ceil(m.beat) - m.beat) * (60000 / m.bpm);
      pending.current = window.setTimeout(() => { pending.current = null; set("beat_fx_on", 0, 1); }, wait);
    } else set("beat_fx_on", 0, 1);
  };
  const disengage = () => { cancelPending(); set("beat_fx_on", 0, 0); };
  const timeMem = useRef<Record<number, number>>({});
  const pickType = (k: number) => {
    setSelIdx(k);
    const [id, , , , u] = SEL[k];
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    set("beat_fx_type", 0, id);
    set("beat_fx_time", 0, timeMem.current[id] ?? (u === "rev" ? 0.5 : u === "pitch" ? 0 : 1));
    set("beat_fx_param", 0, -1); set("beat_fx_lpf", 0, 0);  // the X-PAD filter of REVERB starts from the default
  };
  // the 900NXS2 has no sub-parameter control: the engine's beat FX sub-parameter / wet low-pass stay at the type default (X-PAD excepted)
  useEffect(() => {
    if (v("beat_fx_param", 0, -1) !== -1) set("beat_fx_param", 0, -1);
    if (v("beat_fx_lpf", 0, 0) !== 0) set("beat_fx_lpf", 0, 0);
  }, []);
  // ---- UTILITY screen: hold QUANTIZE/UTILITY > 1 s; BEAT ◀▶ select, TAP enters / confirms, AUTO/TAP goes back, QUANTIZE closes ----
  const [util, setUtil] = useState<UState | null>(null);
  const qHold = useRef<{ timer: number; used: boolean } | null>(null);
  useEffect(() => () => { if (qHold.current) window.clearTimeout(qHold.current.timer); }, []);
  const uCur = (m: number, i: number): number => {
    if (m === 0) {
      if (i === 0) return v("master_limiter", 0, 0) > 0.5 ? 1 : 0;
      if (i === 1) return nearestIdx(ATT_STEPS, v("master_att", 0, 0));
      return v("master_mono", 0, 0) > 0.5 ? 0 : 1;
    }
    return i === 0 ? nearestIdx(ATT_STEPS, v("booth_att", 0, 0)) : v("booth_mono", 0, 0) > 0.5 ? 0 : 1;
  };
  const uApply = (m: number, i: number, k: number) => {
    if (m === 0) {
      if (i === 0) set("master_limiter", 0, k);
      else if (i === 1) set("master_att", 0, ATT_STEPS[k]);
      else set("master_mono", 0, k === 0 ? 1 : 0);
    } else if (i === 0) set("booth_att", 0, ATT_STEPS[k]);
    else set("booth_mono", 0, k === 0 ? 1 : 0);
  };
  const utilMove = (d: number) => setUtil((u) => {
    if (!u) return u;
    const items = UMENU[u.menu].items;
    if (u.lvl === 0) return { ...u, menu: clampN(u.menu + d, 0, UMENU.length - 1) };
    if (u.lvl === 1) return { ...u, item: clampN(u.item + d, 0, items.length - 1) };
    return { ...u, pend: clampN(u.pend + d, 0, items[u.item].opts.length - 1) };
  });
  const utilTap = () => {
    if (!util) return;
    if (util.lvl === 0) setUtil({ ...util, lvl: 1, item: 0 });
    else if (util.lvl === 1) setUtil({ ...util, lvl: 2, pend: uCur(util.menu, util.item) });
    else { uApply(util.menu, util.item, util.pend); setUtil({ ...util, lvl: 1 }); }
  };
  const utilBack = () => { if (util) setUtil(util.lvl === 0 ? null : { ...util, lvl: (util.lvl - 1) as 0 | 1 }); };
  // display: TIME turns show the time in ms for a moment, BEAT ◀ ▶ the beat row
  const [showMs, setShowMs] = useState(0);
  useEffect(() => { if (!showMs) return; const h = window.setTimeout(() => setShowMs(0), 1500); return () => window.clearTimeout(h); }, [showMs]);
  // TAP / AUTO
  const [tapHeld, setTapHeld] = useState(false);
  const fine = useRef(false);
  const taps = useRef<number[]>([]);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  const onTap = () => {
    if (util) { utilTap(); return; }
    setTapHeld(true);
    const now = performance.now();
    taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
    if (taps.current.length >= 2) {
      const d = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (d.reduce((a, b) => a + b, 0) / d.length));
      if (unit === "beat") set("beat_fx_time", 0, 1);  // the beat fraction becomes 1/1
    }
  };
  const autoTapDown = () => {
    if (util) { utilBack(); return; }
    if (tapHeld) { fine.current = true; return; }  // TAP + AUTO/TAP held: TIME sets the BPM in 0.1 steps
    if (tap) set("beat_fx_bpm", 0, 0); else setBpm(bpm);
  };
  const step = (dir: 1 | -1) => {
    if (util) { utilMove(dir); return; }
    if (tapHeld) { setBpm(bpm + dir * (fine.current ? 0.1 : 1)); return; }
    const next = dir > 0 ? list.find((b) => b > bTime + 1e-6) : [...list].reverse().find((b) => b < bTime - 1e-6);
    if (next != null) set("beat_fx_time", 0, next);
    setShowMs(0);
  };
  const curBeat = list.findIndex((b) => Math.abs(b - bTime) < 1e-4);
  const nearBeat = curBeat >= 0 ? curBeat : list.reduce((bi, b, i) => (Math.abs(b - bTime) < Math.abs(list[bi] - bTime) ? i : bi), 0);
  // TIME: ms on a log scale within the type's range (and ≤ 64 beats); % for REVERB / PITCH;
  // with TAP held it sets the BPM (1 BPM steps, 0.1 with AUTO/TAP also held)
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, 64 * beatMs));
  const msNow = bTime * beatMs;
  const timeU = tapHeld ? (bpm - 40) / 260 : unit === "rev" ? bTime : unit === "pitch" ? (pct(bTime) + 50) / 150
    : Math.log(Math.min(hi, Math.max(lo, msNow)) / lo) / Math.log(hi / lo);
  const onTime = (u: number) => {
    if (util) return;   // in the UTILITY screen the manual selects with BEAT ◀▶ only
    if (tapHeld) { setBpm(fine.current ? 40 + u * 260 : Math.round(40 + u * 260)); return; }
    setShowMs(Date.now());
    if (unit === "rev") { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (unit === "pitch") { const p = Math.round(-50 + u * 150); set("beat_fx_time", 0, p < 0 ? p / 50 : p / 100); return; }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const valText = unit === "beat" ? `${fmtMs(msNow)} ms` : `${valLabel(bTime, unit)} %`;
  // X-PAD: touching a zone turns the effect on at that zone's value; sliding changes it; releasing turns it off and
  // restores the set value — unless ON/OFF was pressed while touching (then the effect stays on). REVERB: the zones set the
  // cut-off of the effect's filter = the engine's wet low-pass (beat_fx_lpf; zone 1 = 200 Hz … zone 8 = open; the manual does
  // not say which side is which).
  const [pad, setPad] = useState<number | null>(null);
  const padHold = useRef<{ time: number; wasOn: boolean; keep: boolean } | null>(null);
  const padRef = useRef<SVGRectElement>(null);
  const padParam = unit !== "rev";
  const padAt = (z: number) => {
    const k = Math.max(0, Math.min(7, z));
    setPad(k);
    if (padParam) set("beat_fx_time", 0, unit === "pitch" ? PAD_PITCH[k] : PAD_BEATS[k]);
    else set("beat_fx_lpf", 0, 1 - k / 7);
  };
  const padDown = (z: number) => {
    padHold.current = { time: bTime, wasOn: bOn, keep: false };
    padAt(z);
    if (!bOn) engage();
  };
  const padUp = () => {
    const h = padHold.current;
    if (!h) return;
    padHold.current = null;
    setPad(null);
    if (h.keep) return;
    if (padParam) set("beat_fx_time", 0, h.time); else set("beat_fx_lpf", 0, 0);
    if (!h.wasOn) disengage();
  };
  const padZone = (e: React.PointerEvent) => {
    const r = padRef.current!.getBoundingClientRect();
    const col = Math.min(3, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 4))), row = (e.clientY - r.top) / r.height < 0.5 ? 0 : 1;
    return row * 4 + col;
  };
  const onOff = () => {
    if (padHold.current) { padHold.current.keep = true; set("beat_fx_on", 0, 1); return; }
    if (bOn) disengage(); else engage();
  };
  const chsIdx = Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  const fxLit = (c: number) => bTarget === 1 << c || (bTarget === 16 && v("xf_assign", c, 0) === 1) || (bTarget === 32 && v("xf_assign", c, 0) === 2);
  const blueLed = { color: "#5aa8ff", off: "#1d4f9a" };

  const utilView = util && (() => {
    const mn = UMENU[util.menu], items = mn.items, it = items[util.item];
    const x0 = X(1846), w = L(244), rowH = L(38), top = Y(736);
    const row = (k: number, name: string, val: string, sel: boolean) => (
      <g key={name}>
        {sel && <rect x={x0} y={top + k * rowH} width={w} height={rowH - 0.5} fill="#f4f4f4" />}
        <Label x={x0 + 1} y={top + k * rowH + rowH / 2 + 1} size={2.8} weight={600} fill={sel ? "#111" : "#e8e8e8"} anchor="start">{name}</Label>
        {val && <Label x={x0 + w - 1} y={top + k * rowH + rowH / 2 + 1} size={2.8} weight={600} fill={sel ? "#111" : "#9a9a9a"} anchor="end">{val}</Label>}
      </g>);
    return <>
      <Label x={x0} y={Y(724)} size={3.0} weight={700} fill="#f4f4f4" anchor="start">{util.lvl === 0 ? "UTILITY" : mn.name}</Label>
      {util.lvl === 0 && UMENU.map((m, k) => row(k, m.name, "", k === util.menu))}
      {util.lvl === 1 && items.map((m, k) => row(k, m.name, m.opts[uCur(util.menu, k)], k === util.item))}
      {util.lvl === 2 && <>
        <Label x={x0 + 1} y={Y(748)} size={2.6} weight={600} fill="#e8e8e8" anchor="start">{it.name}</Label>
        <Label x={x0 + w / 2} y={Y(808)} size={5.6} weight={700} fill="#ffffff">{it.opts[util.pend]}</Label>
        <Label x={x0 + w / 2} y={Y(858)} size={1.7} weight={600} fill="#9a9a9a">BEAT ◀ ▶: change   TAP: OK   AUTO/TAP: CANCEL</Label>
      </>}
    </>;
  })();

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- left: USB, MIDI, mic */}
      <Led x0={61} y0={400} x1={159} y1={415} color="#d8f03c" off="#3a4410" title={NA("USB audio interface A (the deck audio comes from SUBMOTIF itself)")} rx={0.4} />
      <Led x0={251} y0={400} x1={352} y1={415} color="#d8f03c" off="#3a4410" title={NA("USB audio interface B")} rx={0.4} />
      <SPush {...key(67, 471, 151, 528)} {...LIME} label="—" size={4.4} aria="MIDI on/off A" {...DEAD("mixer MIDI output (controller mapping lives in Settings › MIDI)")} />
      <SPush {...key(261, 471, 344, 528)} {...LIME} label="—" size={4.4} aria="MIDI on/off B" {...DEAD("mixer MIDI output (controller mapping lives in Settings › MIDI)")} />
      <Kn x={122} y={690} r={46} fin="grey" aria="Mic 1 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={293} y={690} r={46} fin="grey" aria="Mic 2 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={XL} y={836} r={33} aria="Mic EQ hi" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={XL} y={946} r={33} aria="Mic EQ low" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Led x0={339} y0={1020} x1={359} y1={1040} color="#ff2020" off="#5a0a10" title={`Mic indicator — ${NA("microphone input")}`} rx={L(10)} />
      <Slide x0={138} y0={1062} x1={275} y1={1110} labels={["OFF", "ON", "TALK OVER"]} values={[0, 1, 2]} value={0} aria="Mic off/on/talk over" title={NA("microphone input")} lever={34} />
      <Led x0={139} y0={1150} x1={272} y1={1177} {...blueLed} title={`Mic beat FX indicator — ${NA("microphone input")}`} rx={0.5}>
        <Label x={X(205.5)} y={Y(1163.5) + 1.0} size={2.8} weight={500} fill="#e8f2ff">BEAT FX</Label>
      </Led>

      {/* ---- SOUND COLOR FX: the selected key blinks; pressing it again cancels the effect */}
      {FX.map(([nm, id, col, row]) => {
        const cx = [92, 205, 319][col], cy = [1297, 1432][row];
        const sel = scOn && fx === id;
        return (
          <SPush key={nm} {...key(cx - 40, cy - 29, cx + 40, cy + 29, 1.4)} {...SCFX} size={2.6} lit={sel} blink={sel} aria={`Sound colour ${nm}`}
            label={nm === "DUB ECHO" ? two(cx - 40, cx + 40, "DUB", "ECHO", 2.5) : nm} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (blinking) — press again to cancel SOUND COLOR FX` : `Select ${nm}`} />
        );
      })}
      <Kn x={XL} y={1597} r={46} fin="color" aria="PARAMETER" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3}
        format={(x) => (fx === 3 ? `${Math.round(100 * 100 ** x)} Hz` : `${Math.round(x * 100)}%`)} onChange={(x) => set("color_res", 0, x)} />

      {/* ---- LINK (LINK MONITOR = the Library's track preview, played into the cue bus) / HEADPHONES */}
      {(() => {
        const link = v("preview_db", 0, 0) > -59.5;
        return <SPush {...key(138, 1748, 274, 1807)} {...ORANGE} label="CUE" size={3.4} lit={link} aria="Link cue"
          onClick={() => set("preview_db", 0, link ? -60 : 0)} title={`LINK CUE ${link ? "on" : "off"}: monitor the Library track preview in the headphones`} />;
      })()}
      <Slide x0={158} y0={1897} x1={250} y1={1945} labels={["MONO SPLIT", "STEREO"]} values={[3, 0]} value={split ? 3 : 0} aria="Headphones mono split / stereo" lever={26}
        onPick={(x) => set("output_mode", 0, x)} />
      <Kn x={XL} y={2073} r={45} aria="Headphones mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <Kn x={XL} y={2265} r={45} aria="Headphones level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

      {/* ---- channels */}
      {CH.map((cx, c) => {
        const live = c < n;
        const off = DEAD("channel not in use");
        const peak = live ? t?.decks?.[c]?.peak ?? 0 : 0;
        const clip = peak >= 0.999 ? "fast" : peak >= 0.89 ? "slow" : null;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Sel x={cx} y={316} r={52} angles={[16]} idx={0} aria={`Channel ${c + 1} input selector`} why="input selector — the channel plays its deck" />
            <Led x0={cx - 129} y0={423} x1={cx - 54} y1={444} on={!!clip} color="#ff2a1a" off="#1a0606" title={`Channel ${c + 1} clip${clip === "fast" ? " (distorted)" : clip ? " (level too high)" : ""}`} rx={0.4}>
              <Label x={X(cx - 91.5)} y={Y(433.5) + 0.85} size={2.4} weight={800} fill={clip ? "#ffffff" : "#e8202a"}>CLIP</Label>
              {clip && <rect x={X(cx - 129)} y={Y(423)} width={L(75)} height={L(21)} rx={0.4} fill="#1a0606" style={{ pointerEvents: "none" }}>
                <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.5;0.5;1" dur={clip === "fast" ? "0.25s" : "0.8s"} repeatCount="indefinite" /></rect>}
            </Led>
            <Kn x={cx} y={506} r={47} fin="grey" centre={0} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={9} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <Kn key={b.control} x={cx} y={ISO_Y[i]} r={44} fin="eq" centre={0} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(live ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <Pills x={cx - 122} rows={CROW} labels={CH_LBL} reds={1} peak={peak} label={`Channel ${c + 1} level`} w={15} />
            <Kn x={cx - 3} y={1350} r={66} fin="color" aria={`Channel ${c + 1} colour`} value={colorOf(c)} min={-1} max={1} def={0}
              format={(x) => (!scOn ? "SOUND COLOR FX cancelled" : Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)}
              {...(live ? { onChange: (x: number) => turnColor(c, x) } : off)} />
            <SPush {...key(cx - 68, 1508, cx + 68, 1567)} {...ORANGE} label="CUE" size={3.4} lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <Led x0={cx - 68} y0={1623} x1={cx + 67} y1={1651} {...blueLed} on={fxLit(c)} title={`Channel ${c + 1} beat FX indicator: ${fxLit(c) ? "lit (selected by the FX channel selector)" : "off"}`}>
              <Label x={X(cx)} y={Y(1637) + 1.0} size={2.8} weight={500} fill="#e8f2ff">BEAT FX</Label>
            </Led>
            <SFader x={X(cx + 1) - L(8)} y={Y(1835)} w={L(16)} h={L(290)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={L(125)} caph={L(57)}
              tickSide="none" capFill="url(#d900-fcap)" capLine="#ececec" slotFill="#000"
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
            <Slide x0={cx - 52} y0={2295} x1={cx + 53} y1={2355} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)}
              aria={`Channel ${c + 1} crossfader assign`} onPick={live ? (x) => set("xf_assign", c, x) : undefined} title={live ? undefined : NA("channel not in use")} />
          </g>
        );
      })}
      <SFader x={X(822)} y={Y(2577) - L(6)} w={L(300)} h={L(12)} horizontal capw={L(50)} caph={L(145)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#d900-xcap)" capLine="#f4f4f4" slotFill="#000"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* ---- MASTER column */}
      <Kn x={XM} y={300} r={45} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      {(() => {
        const mp = Math.max(...mPeak), clip = mp >= 0.999 ? "fast" : mp >= 0.89 ? "slow" : null;
        return (
          <Led x0={1628} y0={425} x1={1697} y1={443} on={!!clip} color="#ff2a1a" off="#1a0606" title={`Master clip${clip ? " (level too high)" : ""}`} rx={0.4}>
            <Label x={X(1662.5)} y={Y(434) + 0.85} size={2.4} weight={800} fill={clip ? "#ffffff" : "#e8202a"}>CLIP</Label>
            {clip && <rect x={X(1628)} y={Y(425)} width={L(69)} height={L(18)} rx={0.4} fill="#1a0606" style={{ pointerEvents: "none" }}>
              <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.5;0.5;1" dur={clip === "fast" ? "0.25s" : "0.8s"} repeatCount="indefinite" /></rect>}
          </Led>
        );
      })()}
      <Pills x={1608} rows={MROW} labels={M_LBL} reds={2} peak={mPeak[0] ?? 0} label="Master level left" />
      <Pills x={1716} rows={MROW} labels={M_LBL} reds={2} peak={mPeak[1] ?? 0} label="Master level right" />
      <Kn x={XM} y={1362} r={48} centre={0} aria="Master balance" value={v("master_balance", 0, 0)} min={-1} max={1} def={0}
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : `${x < 0 ? "L" : "R"} ${Math.round(Math.abs(x) * 100)}`)} onChange={(x) => set("master_balance", 0, Math.abs(x) < 0.02 ? 0 : x)} />
      {(() => {
        const on = v("master_cue", 0, 0) > 0.5;
        return <SPush {...key(1595, 1507, 1731, 1567)} {...ORANGE} label="CUE" size={3.4} lit={on} aria="Master cue"
          onClick={() => set("master_cue", 0, on ? 0 : 1)} title={`Master CUE ${on ? "on" : "off"}: monitor the master output in the headphones`} />;
      })()}
      <Led x0={1596} y0={1623} x1={1730} y1={1651} {...blueLed} on={bTarget === 64} title={`Master beat FX indicator: ${bTarget === 64 ? "lit" : "off"}`}>
        <Label x={X(1663)} y={Y(1637) + 1.0} size={2.8} weight={500} fill="#e8f2ff">BEAT FX</Label>
      </Led>
      <Kn x={XM} y={1803} r={45} aria="Booth monitor level" value={v("booth_db", 0, -60)} min={-60} max={0} def={-60} format={(x) => `${dbFmt(x)} — ${BOOTH}`}
        onChange={(x) => set("booth_db", 0, x)} title={undefined} />
      <Slide x0={1626} y0={1991} x1={1714} y1={2050} labels={["ISOLATOR", "EQ"]} values={[1, 2]} value={iso ? 1 : 2} aria="EQ curve" lever={26} onPick={(x) => set("eq_profile", 0, x)} />
      <Slide x0={1626} y0={2138} x1={1714} y1={2197} labels={["rises sharply at the far end", "rises gradually (linear)", "rises steeply at the near end"]} values={[1, 0, 2]}
        value={v("fader_curve", 0, 0)} aria="Channel fader curve" lever={26} onPick={(x) => set("fader_curve", 0, x)} />
      <Slide x0={1626} y0={2288} x1={1714} y1={2348} labels={["sharp (cut)", "between", "gradual (smooth)"]} values={[1, 2, 0]} value={v("xf_curve", 0, 0)} aria="Crossfader curve" lever={26}
        onPick={(x) => set("xf_curve", 0, x)} />

      {/* ---- SEND / RETURN (external effector or mobile device) */}
      <Slide x0={1845} y0={255} x1={1930} y1={310} labels={["1/4\" JACK", "USB"]} values={[0, 1]} value={1} aria="Send/return source" title={sr.title} lever={26} />
      <Slide x0={1845} y0={345} x1={1930} y1={400} labels={["AUX", "INSERT"]} values={[0, 1]} value={1} aria="Return type" title={sr.title} lever={26} />
      <Led x0={2040} y0={355} x1={2135} y1={368} color="#d8f03c" off="#3a4410" title={NA("mobile device USB port indicator")} rx={0.4} />
      <Kn x={1890} y={520} r={50} aria="Send/return level" value={0.5} min={0} max={1} def={0.5} {...sr} />
      <SPush cx={X(2087.5)} cy={Y(527.5)} r={L(57)} label="" fill="url(#d900-blue)" ring="#5c8ae8" ringWidth={1} aria="Send/return on/off" {...sr} />

      {/* ---- BEAT FX display: effect name, AUTO/TAP, QUANTIZE, BPM, beat / parameter row, X-PAD touch row */}
      <g role="status" aria-label={util ? `UTILITY ${UMENU[util.menu].name}` : `Beat FX display: ${name}, ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM, ${unit === "beat" ? valLabel(list[nearBeat], unit) + " beat, " : ""}${valText}, ${bOn ? "on" : "off"}${quant ? ", quantize" : ""}`}
        style={{ pointerEvents: "none" }}>
        {util ? utilView : <>
        <Label x={X(1846)} y={Y(712) + 1.8} size={5.0} weight={500} fill="#f4f4f4" anchor="start">{name}</Label>
        <rect x={X(1846)} y={Y(738)} width={L(54)} height={L(17)} rx={0.3} fill={tap ? "none" : "#e8e8e8"} stroke="#e8e8e8" strokeWidth={0.25} />
        <Label x={X(1873)} y={Y(746.5) + 0.75} size={2.0} weight={700} fill={tap ? "#e8e8e8" : "#111"}>{tap ? "TAP" : "AUTO"}</Label>
        {quant && <Label x={X(1873)} y={Y(770) + 0.7} size={2.0} weight={700} fill="#e8e8e8">QUANTIZE{!gridOk && blinkA("0.8s")}</Label>}
        <Label x={X(2052)} y={Y(760) + 2.4} size={6.4} weight={400} fill="#f4f4f4" anchor="end">{bpm.toFixed(bpm % 1 ? 1 : 0)}{!bpmOk && blinkA("1s")}</Label>
        <Label x={X(2058)} y={Y(762) + 1.1} size={2.6} weight={500} fill="#e8e8e8" anchor="start">BPM</Label>
        <rect x={X(1846)} y={Y(792)} width={L(244)} height={L(44)} fill="none" stroke="#8a8a8a" strokeWidth={0.25} />
        {showMs && unit === "beat"
          ? <Label x={X(1968)} y={Y(814) + 1.6} size={4.4} weight={500} fill="#f4f4f4">{fmtMs(msNow)}<tspan fontSize={2.2}> ms</tspan></Label>
          : [-1, 0, 1].map((d) => {
            const b = list[nearBeat + d], x = X(1968 + d * 80);
            if (b == null) return null;
            const hl = d === 0 && curBeat >= 0;
            return <g key={d}>{hl && <rect x={x - L(36)} y={Y(795)} width={L(72)} height={L(38)} fill="#f4f4f4" />}
              <Label x={x} y={Y(814) + 1.6} size={4.4} weight={600} fill={hl ? "#111" : "#e8e8e8"}>{valLabel(b, unit)}</Label></g>;
          })}
        <Label x={X(1968)} y={Y(845) + 0.6} size={1.7} weight={600} fill="#9a9a9a">{unit === "beat" ? "BEAT" : unit === "rev" ? "LEVEL %" : "PITCH %"}</Label>
        <rect x={X(1846)} y={Y(856)} width={L(244)} height={L(14)} fill="#111" stroke="#5a5a5a" strokeWidth={0.2} />
        {PAD_BEATS.map((_, i) => i > 0 && <rect key={i} x={X(1846) + (i * L(244)) / 8 - 0.1} y={Y(856)} width={0.2} height={L(14)} fill="#5a5a5a" />)}
        {pad != null && <rect x={X(1846) + (pad * L(244)) / 8 + 0.2} y={Y(857.5)} width={L(244) / 8 - 0.4} height={L(11)} fill="#f4f4f4" />}
        {bOn && <circle cx={X(2080)} cy={Y(712)} r={0.9} fill="#5aa8ff">{blinkA("0.6s")}</circle>}
        </>}
      </g>
      <rect ref={padRef} x={X(1800)} y={Y(997)} width={L(335)} height={L(193)} fill="transparent" role="slider" tabIndex={0} aria-label="X-PAD"
        aria-valuemin={0} aria-valuemax={7} aria-valuenow={pad ?? 0}
        aria-valuetext={pad != null ? (padParam ? `touched: ${valLabel(unit === "pitch" ? PAD_PITCH[pad] : PAD_BEATS[pad], unit)}` : `touched: filter ${pad + 1} of 8`) : "released"}
        style={{ cursor: "pointer", touchAction: "none", outline: "none" }}
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } if (util) return; padDown(padZone(e)); }}
        onPointerMove={(e) => { if (padHold.current) { const z = padZone(e); if (z !== pad) padAt(z); } }}
        onPointerUp={padUp} onPointerCancel={padUp}
        onKeyDown={(e) => {
          if (util) return;
          if ((e.key === " " || e.key === "Enter") && !e.repeat && !padHold.current) { padDown(Math.max(0, PAD_BEATS.findIndex((b) => Math.abs(b - bTime) < 1e-4))); e.preventDefault(); }
          if (padHold.current && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { padAt((pad ?? 0) + (e.key === "ArrowRight" ? 1 : -1)); e.preventDefault(); }
        }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") padUp(); }}>
        <title>{`X-PAD: touch a beat to turn the effect on at that value, slide to change it, release to turn it off (press ON/OFF while touching to keep it on)${padParam ? "" : " — REVERB: the zones set the filter cut-off (wet low-pass: zone 1 = 200 Hz … zone 8 = open; the manual does not give the direction)"}${util ? " — UTILITY is open: the pad is not used" : ""}`}</title>
      </rect>
      <SPush {...key(1803, 1225, 1895, 1290)} fill="#1c1c1c" ring="#3a3a3a" ringWidth={0.6} textColor="#f0f0f0" label="◀" size={3.4} aria="Beat left" onClick={() => step(-1)}
        title={tapHeld ? "BPM down" : unit === "beat" ? "Shorter beat fraction" : "Lower value"} />
      <SPush {...key(2028, 1225, 2120, 1290)} fill="#1c1c1c" ring="#3a3a3a" ringWidth={0.6} textColor="#f0f0f0" label="▶" size={3.4} aria="Beat right" onClick={() => step(1)}
        title={tapHeld ? "BPM up" : unit === "beat" ? "Longer beat fraction" : "Higher value"} />
      <SPush cx={X(1845)} cy={Y(1390)} r={L(30)} label="" fill="#151515" ring="#3a3a3a" ringWidth={0.7} aria="Beat FX auto/tap" onDown={autoTapDown} onUp={() => { fine.current = false; }}
        title={`BPM measurement: ${tap ? "TAP (press for AUTO)" : "AUTO from the master deck (press for TAP)"}`} />
      <SPush cx={X(1965)} cy={Y(1372)} r={L(52)} label="TAP" size={3.4} fill="#0c160e" ring="#22e34a" ringWidth={1.3} textColor="#30f060" color="#30f060" lit={tapHeld} aria="Beat FX tap"
        onDown={onTap} onUp={() => { setTapHeld(false); fine.current = false; }}
        title="TAP: tap at least twice in time to set the BPM (beat → 1/1); hold and turn TIME to set the BPM (also hold AUTO/TAP for 0.1 steps)" />
      <SPush cx={X(2097)} cy={Y(1388)} r={L(30)} label="●" size={3.2} fill="#151515" ring="#3a3a3a" ringWidth={0.7} textColor={quant ? "#ff2a5a" : "#4a1020"} aria="Beat FX quantize"
        lit={false}
        onDown={() => { qHold.current = { used: false, timer: window.setTimeout(() => { if (qHold.current) { qHold.current.used = true; setUtil({ lvl: 0, menu: 0, item: 0, pend: 0 }); } }, 1000) }; }}
        onUp={() => { const h = qHold.current; qHold.current = null; if (!h) return; window.clearTimeout(h.timer); if (h.used) return; if (util) setUtil(null); else setQuant((q) => !q); }}
        title={`QUANTIZE ${quant ? "on" : "off"}: ON / X-PAD engage on the next beat of the master deck's grid. Hold (> 1 s) = UTILITY screen; press while it is open = close it`} />
      {[["LOW", 1798, 1], ["MID", 1927, 2], ["HI", 2057, 4]].map(([l, x, bit]) => {
        const onB = (bBands & (bit as number)) !== 0;
        return <SPush key={l as string} {...key(x as number, 1508, (x as number) + 89, 1567)} {...BLUE} label={l as string} size={3.2} lit={onB} aria={`FX frequency ${l}`}
          onClick={() => { const nb = bBands ^ (bit as number); if (nb) set("beat_fx_bands", 0, nb); }} title={`FX FREQUENCY ${l}: ${onB ? "lit — effect applied to this band" : "off"} (at least one band stays on)`} />;
      })}
      <Sel x={XR} y={1705} r={40} angles={SEL_ANG} idx={sIdx} labels={SEL.map((e) => e[1] === "PINGPONG" ? "PING PONG" : e[1])} aria="Beat effect selector" onPick={pickType} />
      <Sel x={1966} y={1894} r={42} angles={CHS_ANG} idx={chsIdx} labels={CHS.map((c) => c[0])} aria="Beat FX channel selector"
        onPick={(i) => { const k = CHS[i][1] == null ? (i > chsIdx ? i + 1 : i - 1) : i; const bit = CHS[Math.max(0, Math.min(7, k))][1]; if (bit != null) set("beat_fx_target", 0, bit); }} />
      <Kn x={XR} y={2097} r={48} fin="enc" aria="Beat FX time" value={Math.min(1, Math.max(0, timeU))} min={0} max={1} def={Math.min(1, Math.max(0, timeU))}
        format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : valText)} onChange={onTime} />
      <Kn x={1968} y={2321} r={45} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
      <SPush cx={X(1971.5)} cy={Y(2540)} r={L(56)} label="" fill="#1a2f66" color="url(#d900-blue)" ring="#5c8ae8" ringWidth={1} lit={bOn} blink={bOn} aria="Beat FX on/off"
        onClick={onOff} title={`BEAT FX ${bOn ? "on (blinking) — press to turn off" : "off — press to turn on"}`} />
    </Unit>
  );
}
