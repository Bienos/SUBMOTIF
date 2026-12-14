// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-450 top panel: 230 × 306.1 mm (the panel
// itself; the spec sheet's 230 × 320 mm footprint includes the rear terminals). Positions are measured in millimetres on the
// official top-down product image (panel 1326 × 1765 px at 2000 px, 5.765 px/mm) with a 5 mm grid.
// Behaviour follows the DJM-450 operating instructions (behaviour table: scratchpad/behaviour/lic-djm450.md):
// SOUND COLOR FX keys flash while selected and cancel on a second press; BEAT FX with AUTO / TAP (tap to measure, press and
// hold for AUTO, hold TAP + turn TIME for a manual BPM), BEAT ◀ ▶, TIME (ms), LEVEL/DEPTH, ON/OFF flashing while on, the
// 8-position effect selector, the effect channel selector and the BPM / beat display; EQ CURVE (ISOLATOR: −∞ at the left
// end; EQ: −26 dB), CROSS F.CURVE (THRU / gradual / steep), CROSS F.REVERSE, master CUE. Hardware the app does not have
// (AUX / MIC inputs, input selectors, the mobile-device SEND/RETURN) is drawn disabled with the reason.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { dbFmt, NA, type MixerProps } from "./common";

// --- geometry (mm) -----------------------------------------------------------------------------------------------------
const W = 230, H = 306.1;
const CH = [80, 150];          // channel centre lines
const XL = 28;                 // AUX / MIC / colour FX / headphones column
const XM = 115;                // master column
const XR = 200;                // send/return + beat FX column
const EQ_Y = [57, 86, 115];    // HI / MID / LOW
const TRIM_Y = 29, COLOR_Y = 150.5;
const ROW = (i: number) => 60 + i * 6.4;   // meter rows (12 … −24)
const M_LBL = [12, 9, 6, 3, 0, -3, -6, -9, -12, -18, -24];

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#e9eaeb", LINE = "#e2e3e3";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
/** Legend centred (vertically) on (x, y) mm. */
const tx = (x: number, y: number, s: string, sz = 2.6, o: TO = {}) => {
  const size = +(sz * 1.1).toFixed(2);   // the printed legends are set slightly larger and heavier than the nominal sizes below
  return `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
};
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.3) =>
  `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.6, sw = 0.35) =>
  `<rect x="${f(x0)}" y="${f(y0)}" width="${f(x1 - x0)}" height="${f(y1 - y0)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.35) =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const dot = (x: number, y: number, r = 0.32, c = INK) => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}"/>`;
const screw = (x: number, y: number) => {
  const r = 2.1;
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 0.6)}" fill="#030303" stroke="#2a2a2c" stroke-width=".3"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#d450-screw)"/>`
    + `<path d="M${f(x - r * 0.5)} ${f(y)}h${f(r)}M${f(x)} ${f(y - r * 0.5)}v${f(r)}" stroke="#020202" stroke-width=".45"/>`;
};
/** Printed knob scale: 11 dots over ±135° (optionally a line at 12 o'clock). */
const dots = (x: number, y: number, r: number, o: { top?: "dot" | "line" | "none"; n?: number } = {}) => {
  let s = "";
  const n = o.n ?? 11;
  for (let i = 0; i < n; i++) {
    const a = -135 + (i * 270) / (n - 1);
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (Math.abs(a) < 1 && o.top === "none") continue;
    if (Math.abs(a) < 1 && o.top === "line") s += `<path d="M${f(x)} ${f(y - r - 0.7)}v1.5" stroke="${INK}" stroke-width=".4"/>`;
    else s += `<circle cx="${f(x + c * r)}" cy="${f(y + q * r)}" r=".48" fill="${INK}"/>`;
  }
  return s;
};
const arcPath = (x: number, y: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => `${f(x + Math.cos(rad(a)) * r)} ${f(y + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
const shade = (x: number, y: number, r: number) => `<circle cx="${f(x + r * 0.1)}" cy="${f(y + r * 0.22)}" r="${f(r * 1.32)}" fill="url(#d450-shadow)"/>`;
const laptop = (x: number, y: number, s = 1) =>
  `<rect x="${f(x - 1.3 * s)}" y="${f(y - 1.1 * s)}" width="${f(2.6 * s)}" height="${f(1.7 * s)}" fill="none" stroke="${INK}" stroke-width=".3"/><path d="M${f(x - 1.7 * s)} ${f(y + 0.95 * s)}h${f(3.4 * s)}" stroke="${INK}" stroke-width=".4"/>`;
/** Dotted legend band (AUX, MIC, SEND / RETURN, BEAT FX) with its title. */
const band = (x0: number, y0: number, x1: number, y1: number, title: string, size = 2.7) =>
  box(x0, y0, x1, y1, "url(#d450-band)", "none", 0.2) + tx((x0 + x1) / 2, (y0 + y1) / 2, title, size, { w: 700 });
/** "−26/" + white box with "−∞" (the ISOLATOR end value) under an EQ knob. */
const killMark = (x: number, y: number) => tx(x - 3.4, y, "−26/", 2.2) + box(x - 1.4, y - 1.2, x + 2.4, y + 1.2, "#e9eaeb", "none", 0.2) + tx(x + 0.5, y, "−∞", 2.0, { c: "#111", w: 800 });
/** Crossfader-curve glyphs: gradual (crossing arcs) and steep (crossing with flat tops). */
const xfIcon = (x: number, y: number, k: number) => {
  const a = x - 2.2, b = x + 2.2, yb = y + 1.2, yt = y - 1.2;
  const d = k === 0 ? `M${f(a)} ${f(yt)}Q${f(x)} ${f(yb + 1.2)} ${f(b)} ${f(yt)}M${f(a)} ${f(yb)}Q${f(x)} ${f(yt - 1.2)} ${f(b)} ${f(yb)}`
    : `M${f(a)} ${f(yb)}L${f(a + 0.8)} ${f(yt)}H${f(b)}M${f(a)} ${f(yt)}H${f(b - 0.8)}L${f(b)} ${f(yb)}`;
  return `<path d="${d}" stroke="${INK}" stroke-width=".35" fill="none"/>`;
};

const DEFS = `<defs>
<linearGradient id="d450-base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0f0f11"/><stop offset="1" stop-color="#060607"/></linearGradient>
<radialGradient id="d450-glare" cx="0.08" cy="0.1" r="0.55"><stop stop-color="#fff" stop-opacity=".26"/><stop offset=".4" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="d450-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="d450-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#3e3e42"/><stop offset=".55" stop-color="#202023"/><stop offset="1" stop-color="#0e0e10"/></radialGradient>
<radialGradient id="d450-kg" cx="38%" cy="30%" r="78%"><stop stop-color="#d2d4d8"/><stop offset=".55" stop-color="#a7aaaf"/><stop offset="1" stop-color="#6c6f74"/></radialGradient>
<linearGradient id="d450-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#eef0f2"/><stop offset=".22" stop-color="#6a6d72"/><stop offset=".45" stop-color="#d8dbde"/><stop offset=".6" stop-color="#46494d"/><stop offset=".8" stop-color="#c0c4c8"/><stop offset="1" stop-color="#3a3c40"/></linearGradient>
<linearGradient id="d450-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#d8d9db"/><stop offset="1" stop-color="#8e8f92"/></linearGradient>
<radialGradient id="d450-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3a3a3c"/><stop offset="1" stop-color="#0c0c0d"/></radialGradient>
<linearGradient id="d450-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3c3f"/><stop offset=".18" stop-color="#1a1a1c"/><stop offset=".82" stop-color="#141416"/><stop offset="1" stop-color="#050505"/></linearGradient>
<linearGradient id="d450-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#1a1a1c"/><stop offset=".3" stop-color="#3a3a3c"/><stop offset=".42" stop-color="#f0f0f0"/><stop offset=".58" stop-color="#9a9a9c"/><stop offset=".7" stop-color="#2a2a2c"/><stop offset="1" stop-color="#141416"/></linearGradient>
<linearGradient id="d450-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#202022"/><stop offset=".3" stop-color="#4a4a4d"/><stop offset=".7" stop-color="#3a3a3d"/><stop offset="1" stop-color="#141416"/></linearGradient>
<radialGradient id="d450-blue" cx="42%" cy="38%" r="65%"><stop stop-color="#9ccaf8"/><stop offset=".5" stop-color="#4b92e7"/><stop offset="1" stop-color="#1e57b8"/></radialGradient>
<linearGradient id="d450-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5d"/><stop offset=".5" stop-color="#18181a"/><stop offset="1" stop-color="#48484b"/></linearGradient>
<linearGradient id="d450-meter" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1e1e22"/><stop offset="1" stop-color="#121215"/></linearGradient>
<pattern id="d450-band" width=".9" height=".9" patternUnits="userSpaceOnUse"><rect width=".9" height=".9" fill="#1c1d20"/><circle cx=".45" cy=".45" r=".17" fill="#46484c"/></pattern>
<pattern id="d450-mesh" width=".9" height=".9" patternUnits="userSpaceOnUse"><rect width=".9" height=".9" fill="#0c0c0e"/><circle cx=".45" cy=".45" r=".16" fill="#26272a"/></pattern>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="2.2" fill="url(#d450-base)" stroke="#2a2a2c" stroke-width=".5"/>`);
  s.push(`<path d="M1 .35H${W - 1}" stroke="#4a4a4d" stroke-width=".4"/>`);

  // section lines (bright inlays) and the master-column rules
  s.push(ln(58, 7, 58, 286, LINE, 0.9), ln(172, 7, 172, 286, LINE, 0.9));
  s.push(ln(98.4, 16, 98.4, 42, "#bfc0c2", 0.5), ln(131.8, 16, 131.8, 42, "#bfc0c2", 0.5));
  s.push(ln(98.3, 171, 98.3, 259, "#bfc0c2", 0.5), ln(131.8, 171, 131.8, 259, "#bfc0c2", 0.5));
  // sound colour FX mesh (left column and the channel row)
  s.push(box(3.5, 131, 57, 197, "url(#d450-mesh)", "none", 0.3), box(59, 131, 171, 167, "url(#d450-mesh)", "none", 0.3));
  for (const [x, y] of [[6, 8], [6, 117], [7, 292], [64, 189], [64, 262], [166, 189], [166, 262], [222.5, 8.5], [222.5, 161], [222.5, 292]]) s.push(screw(x, y));

  // ---- top legends: USB, POWER
  s.push(ln(10.5, 1.8, 16.5, 1.8, INK, 0.3), ln(10.5, 1.8, 10.5, 0.6, INK, 0.3), laptop(20, 2.3, 0.9), tx(27.5, 2.6, "USB", 2.5));
  s.push(`<circle cx="207" cy="2.5" r="1.2" fill="none" stroke="${INK}" stroke-width=".3"/><path d="M207 1v1.4" stroke="${INK}" stroke-width=".3"/>`, ln(209.5, 2.5, 215, 2.5), ln(215, 2.5, 215, 1));

  // ---- AUX
  s.push(band(11, 6.5, 55, 11, "AUX", 2.7));
  s.push(laptop(18, 18.6, 0.85), tx(24.8, 18.8, "LINE", 2.0), tx(33, 15.6, "RETURN", 1.9), tx(33, 18.2, "AUX", 1.9));
  for (const x of [22.5, 25, 27.5, 30]) s.push(dot(x, 20.8, 0.25));
  s.push(tx(XL, 36, "LEVEL", 2.6), shade(XL, 48, 7.2), dots(XL, 48, 10.2), tx(19.5, 60, "−∞", 2.4), tx(37, 60, "0", 2.4));
  // ---- MIC
  s.push(band(4, 64.5, 55, 69, "MIC", 2.7));
  s.push(tx(XL, 75, "LEVEL", 2.6), shade(XL, 85, 7.2), dots(XL, 85, 10.2), tx(19.5, 97.5, "−∞", 2.4), tx(37, 97.5, "0", 2.4));
  s.push(tx(XL, 103, "TONE", 2.6), shade(XL, 114, 6.4), dots(XL, 114, 10.2, { top: "line" }), tx(19, 127, "LOW", 2.2), tx(37, 127, "HI", 2.2));
  // ---- SOUND COLOR FX (left column)
  s.push(tx(XL, 170.5, "PARAMETER", 2.6), shade(XL, 180.5, 6.2), dots(XL, 180.5, 9.6, { top: "line" }), tx(20, 193, "MIN", 2.1), tx(37, 193, "MAX", 2.1));
  // ---- HEADPHONES
  s.push(tx(XL, 199.8, "HEADPHONES", 2.7, { w: 700 }), tx(16.3, 204, "MONO SPLIT", 2.0), dot(26.8, 204.4, 0.3), dot(29.2, 204.4, 0.3), tx(37.5, 204, "STEREO", 2.0));
  s.push(tx(XL, 219.3, "MIXING", 2.6), shade(XL, 228.5, 6.2), dots(XL, 228.5, 9.6, { top: "line" }), tx(19.5, 242.8, "CUE", 2.1), tx(38.5, 242.8, "MASTER", 2.1));
  s.push(tx(XL, 248.3, "LEVEL", 2.6), shade(XL, 258.5, 6.2), dots(XL, 258.5, 9.6), tx(19.5, 271.5, "−∞", 2.4), tx(36.5, 271.5, "0", 2.4));
  s.push(tx(17, 303, "PHONES", 2.3), ln(22, 303, 26, 303, INK, 0.3), box(26, 302.2, 27.2, 303.8, INK, "none", 0.2));

  // ---- channels
  CH.forEach((cx, c) => {
    s.push(laptop(cx - 8, 1.9, 0.85), tx(cx - 1.5, 2.1, "LINE", 2.0), tx(cx + 6.5, 2.1, "PHONO", 2.0));
    for (const d of [-6, -3, 0, 3, 6]) s.push(dot(cx + d, 4.4, 0.22));
    s.push(tx(cx, 17.5, "TRIM", 2.6), shade(cx, TRIM_Y, 7.4), dots(cx, TRIM_Y, 10.4), tx(cx - 8.6, 42.4, "−∞", 2.3), tx(cx + 8.8, 42.4, "+9", 2.3));
    EQ_Y.forEach((y, i) => {
      s.push(tx(cx, y - 11.6, ["HI", "MID", "LOW"][i], 2.6), shade(cx, y, 7.6), dots(cx, y, 10.6, { top: "line" }));
      s.push(circ(cx, y, 7.2, "none", "url(#d450-ring)", 1.5), killMark(cx - 5.2, y + 12.5), tx(cx + 9, y + 12.5, "+6", 2.2));
    });
    const bx = c === 0 ? 64.5 : 166;   // EQ/ISO bracket
    const ox = c === 0 ? 1.6 : -1.6;
    s.push(ln(bx + ox, 58, bx, 58, "#cfd0d2", 0.3), ln(bx, 58, bx, 80.5, "#cfd0d2", 0.3), ln(bx, 91.5, bx, 117, "#cfd0d2", 0.3), ln(bx, 117, bx + ox, 117, "#cfd0d2", 0.3));
    s.push(tx(bx, 83, "EQ/", 2.2), box(bx - 2.3, 86.6, bx + 2.3, 89.6, "#e9eaeb", "none", 0.2), tx(bx, 88.1, "ISO", 1.9, { c: "#111", w: 800 }));
    // colour
    s.push(tx(cx, 136.2, "COLOR", 2.6), shade(cx - 0.4, COLOR_Y, 9));
    s.push(`<path d="${arcPath(cx - 0.4, COLOR_Y, 12.2, -138, -4)}" stroke="url(#d450-ring)" stroke-width=".9" fill="none"/><path d="${arcPath(cx - 0.4, COLOR_Y, 12.2, 4, 138)}" stroke="url(#d450-ring)" stroke-width=".9" fill="none"/>`);
    s.push(tx(cx - 10.6, 163.2, "LOW", 2.1), tx(cx + 9.5, 163.2, "HI", 2.1));
    // number + fader scale
    s.push(tx(cx, 188.2, String(c + 1), 8.6, { w: 600 }));
    s.push(box(cx - 0.9, 197.6, cx + 0.9, 250.4, "#000", "#2a2a2c", 0.6, 0.3));
    for (let i = 0; i <= 10; i++) {
      const y = 201.6 + i * 4.5;
      s.push(ln(cx - 14.5, y, cx - 4, y, "#d0d1d3", 0.55), ln(cx + 4, y, cx + 14.5, y, "#d0d1d3", 0.55), tx(c === 0 ? cx - 18.4 : cx + 18.4, y, String(10 - i), 2.1));
    }
  });
  s.push(tx(XM, 151.3, "SOUND COLOR FX", 2.7, { w: 700 }));

  // ---- master column
  s.push(box(102, 6.4, 128, 10.6, "url(#d450-band)", "none", 0.2), tx(XM, 8.6, "MASTER", 2.6, { w: 700 }));
  s.push(tx(XM, 13.8, "LEVEL", 2.6), shade(XM, 27.5, 7.2), dots(XM, 27.5, 10.2));
  s.push(`<path d="${arcPath(XM, 27.5, 11.8, 52, 118)}" stroke="${INK}" stroke-width=".4" fill="none"/>`, tx(107.5, 41.8, "−∞", 2.3), tx(123, 41.8, "0", 2.3));
  // meter bridge
  s.push(box(98.6, 44.2, 131.6, 131, "url(#d450-meter)", "#3a3a3e", 1.4, 0.4));
  s.push(tx(103.5, 50.8, "CH1", 1.9, { c: "#cfd0d2" }), tx(XM, 50.8, "MASTER", 1.9, { c: "#cfd0d2" }), tx(127, 50.8, "CH2", 1.9, { c: "#cfd0d2" }));
  M_LBL.forEach((v, i) => s.push(tx(109.2, ROW(i), v > 0 ? String(v) : v === 0 ? "0" : `−${-v}`, 1.8, { c: "#cfd0d2" }), tx(121.4, ROW(i), v > 0 ? String(v) : v === 0 ? "0" : `−${-v}`, 1.8, { c: "#cfd0d2" })));
  s.push(tx(109.2, 128, "dB", 1.7, { c: "#cfd0d2" }), tx(121.4, 128, "dB", 1.7, { c: "#cfd0d2" }));
  // master switches
  s.push(tx(XM, 188.7, "MASTER", 2.7, { w: 700 }));
  s.push(tx(XM, 198.3, "EQ CURVE", 2.1), box(100.4, 200.4, 115.6, 202.7, "#e9eaeb", "none", 0.2), tx(108, 201.55, "ISOLATOR", 1.8, { c: "#111", w: 800 }), tx(118.8, 201.6, "EQ", 2.0));
  s.push(dot(113.8, 204.1, 0.28), dot(116.4, 204.1, 0.28));
  s.push(tx(XM, 219, "CROSS F. CURVE", 2.1), tx(104.3, 222.8, "THRU", 1.9), xfIcon(112.6, 222.8, 0), xfIcon(119.6, 222.8, 1));
  s.push(tx(XM, 240.7, "CROSS F. REVERSE", 2.1), tx(109, 244.2, "OFF", 1.9), dot(113.8, 244.4, 0.28), dot(116.4, 244.4, 0.28), tx(121, 244.2, "ON", 1.9));
  // crossfader
  s.push(tx(XM, 269.6, "MAGVEL FADER", 3.4, { w: 800, ls: 0.15 }));
  for (let k = -5; k <= 5; k++) {
    if (!k) continue;
    const x = XM + k * 4.57;
    s.push(ln(x, 275.6, x, 285.6, "#d8d9db", 0.55), ln(x, 288.6, x, 298.8, "#d8d9db", 0.55));
  }
  s.push(box(95, 286.4, 135, 288, "#000", "#5a5a5d", 0.5, 0.3));
  s.push(tx(75.5, 287.3, "‹A", 3.2), tx(155.5, 287.3, "B›", 3.2));

  // ---- SEND / RETURN
  s.push(band(175, 6.5, 217.5, 11, "SEND / RETURN", 2.6));
  s.push(tx(186, 15.2, "RETURN TYPE", 1.9), tx(182.6, 17.9, "AUX", 1.9), tx(189.6, 17.9, "INSERT", 1.9), dot(185, 20, 0.25), dot(187.2, 20, 0.25));
  s.push(tx(211, 13.4, "⎓ 5V ⎓ 1A", 1.6, { c: "#9a9a9c" }));
  s.push(box(202.6, 15.6, 220.2, 31.6, "#050506", "#3a3a3d", 1.2, 0.4), box(204.2, 17.2, 218.6, 27.2, "#202023", "#000", 0.6, 0.3), `<path d="${arcPath(211.4, 27.2, 4.2, -90, 90)}" fill="#141416"/>`);
  s.push(tx(186, 36.2, "LEVEL", 2.6), shade(186, 47.5, 6.4), dots(186, 47.5, 9.6), tx(179.5, 58.3, "MIN", 2.0), tx(193, 58.3, "MAX", 2.0));
  s.push(tx(213.2, 36.2, "ON/OFF", 2.6), circ(213.2, 49.2, 8.1, "url(#d450-bezel)", "#030303", 0.3), circ(213.2, 49.2, 7.1, "#08080a"));

  // ---- BEAT FX
  s.push(band(175, 61.5, 225, 66, "BEAT FX", 2.6));
  s.push(box(178.4, 66.6, 221.4, 129.4, "#0a0a0c", "#2a2a2d", 1.6, 0.4), box(182.6, 69.8, 218.2, 82.6, "#000", "#2c2c30", 0.6, 0.35));
  s.push(ln(195.4, 92.6, 205, 92.6, "#9a9a9d", 0.45), ln(195.4, 101.4, 205, 101.4, "#9a9a9d", 0.45), tx(200.2, 97, "BEAT", 2.2));
  s.push(tx(200.2, 110.4, "— AUTO", 2.1), circ(200.3, 122.4, 8.2, "url(#d450-bezel)", "#030303", 0.3), circ(200.3, 122.4, 7.2, "#0a0a0c"));
  s.push(box(210, 118.2, 222, 120.9, "#d8d9db", "none", 0.25), tx(216, 119.55, "WAKE UP", 1.6, { c: "#111", w: 800 }));
  // effect selector
  for (const [t, x, y, a] of [["REVERB", 194.3, 142.9, "middle"], ["TRANS", 206.4, 142.9, "middle"], ["SPIRAL", 192.2, 148.8, "end"], ["ECHO", 190, 154.8, "end"], ["DELAY", 189.4, 160.6, "end"],
    ["FLANGER", 209.2, 148.8, "start"], ["PITCH", 211.4, 154.8, "start"], ["ROLL", 211.4, 160.6, "start"]] as [string, number, number, "middle" | "end" | "start"][])
    s.push(tx(x, y, t, 2.0, { a }));
  s.push(shade(200.9, 156.5, 6.8));
  for (const a of SEL_ANG) {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(200.9 + c0 * 8)} ${f(156.5 + q0 * 8)}l${f(c0 * 1.4)} ${f(q0 * 1.4)}" stroke="${INK}" stroke-width=".3"/>`);
  }
  // effect channel selector
  for (const [t, x, y, a] of [["AUX", 196, 173.4, "middle"], ["1", 205, 172.8, "middle"], ["2", 210, 175.8, "middle"], ["MIC", 191.6, 177.8, "end"], ["A", 190.8, 182.1, "end"], ["B", 190.8, 188.6, "end"],
    ["MASTER", 211.6, 182.5, "start"]] as [string, number, number, "middle" | "end" | "start"][]) s.push(tx(x, y, t, 2.0, { a }));
  s.push(tx(181.4, 184.6, "CROSS", 1.7), tx(181.4, 187.2, "FADER", 1.7));
  s.push(shade(201.8, 182.5, 6.8));
  for (const a of CHS_ANG) {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(201.8 + c0 * 8)} ${f(182.5 + q0 * 8)}l${f(c0 * 1.3)} ${f(q0 * 1.3)}" stroke="${INK}" stroke-width=".3"/>`);
  }
  s.push(tx(XR, 203.2, "TIME", 2.6), shade(XR, 214, 6.6));
  s.push(tx(XR, 236.8, "LEVEL/DEPTH", 2.6), shade(XR, 248.2, 6.2), dots(XR, 248.2, 9.6, { top: "line" }), tx(192.6, 261.2, "MIN", 2.0), tx(208, 261.2, "MAX", 2.0));
  s.push(tx(XR, 268, "ON/OFF", 2.6), circ(XR, 279.6, 10, "url(#d450-bezel)", "#030303", 0.3), circ(XR, 279.6, 8.9, "#08080a"));
  s.push(tx(186, 302.6, "2 CHANNEL DJ MIXER", 1.9), tx(214, 302.2, "DJM-450", 4.6, { w: 600, ls: 0.1 }));
  // the photograph's top-left light falls over the whole panel
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="2.2" fill="url(#d450-glare)" style="pointer-events:none"/>`);
  return s.join("");
}

/** Effect selector, clockwise DELAY … ROLL (measured), and the effect channel selector B, A, MIC, AUX, 1, 2, MASTER. */
const SEL_ANG = [-110, -75, -38, -13, 13, 38, 75, 110];
const CHS_ANG = [-118, -91, -62, -22, 21, 53, 90];
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "dark" | "grey" | "eq" | "color" | "enc";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string }> = {
  dark: { skirt: "#111113", face: "url(#d450-kd)", ring: "#2a2a2d", teeth: "#000" },
  grey: { skirt: "url(#d450-kg)", face: "url(#d450-kg)", ring: "#1a1a1c", teeth: "#5a5d62" },
  eq: { skirt: "#0a0a0b", face: "url(#d450-kd)", ring: "#0a0a0b", teeth: "#000" },
  color: { skirt: "#2a2a2d", face: "url(#d450-spun)", ring: "#5a5a5d", teeth: "#0a0a0b" },
  enc: { skirt: "#0e0e10", face: "url(#d450-kd)", ring: "#2a2a2d", teeth: "#000" },
};
type KnobP = { x: number; y: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Value at 12 o'clock (centre detent): pointer travel split piecewise-linearly around it, as printed. */
  centre?: number };
/** Knurled knob at (x, y) mm, body radius r mm; the printed scale is part of the panel artwork. */
function Kn({ x, y, r, fin = "dark", centre, ...p }: KnobP) {
  const F = FIN[fin], tr = r * 0.86, teeth = fin === "color" ? 16 : Math.max(14, Math.round((2 * Math.PI * tr) / 1.2));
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
      <SKnob x={x} y={y} r={r} {...q} tick="none" skirt={F.skirt} face={F.face} ring={F.ring} capFill={F.face} capScale={0.02}
        pointer={fin === "enc" ? "none" : fin === "grey" ? "#ffffff" : "#f4f4f4"} />
      <circle cx={x} cy={y} r={tr} fill="none" stroke={F.teeth} strokeWidth={r * (fin === "color" ? 0.26 : 0.18)}
        strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={dead ? 0.35 : 0.6} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Rotary selector with a bar pointer at one of `angles`; drag up/down or arrow keys step through the positions. */
function Sel({ x, y, r, angles, idx, labels, aria, why, onPick }: { x: number; y: number; r: number; angles: number[]; idx: number; labels?: string[]; aria: string; why?: string;
  onPick?: (i: number, dir: number) => void }) {
  const live = !!onPick;
  const drag = useRef<{ y: number; i: number } | null>(null);
  const go = (i: number, dir: number) => onPick?.(Math.max(0, Math.min(angles.length - 1, i)), dir);
  return (
    <g className={`s-knob${live ? "" : " dead"}`} role="slider" aria-label={aria} aria-disabled={!live} tabIndex={live ? 0 : -1}
      aria-valuemin={0} aria-valuemax={angles.length - 1} aria-valuenow={idx} aria-valuetext={live ? labels?.[idx] ?? String(idx) : "not available"}
      style={{ cursor: live ? "ns-resize" : "not-allowed", touchAction: "none" }}
      onPointerDown={(e) => { if (!live) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, i: idx }; }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; const k = d.i + Math.round((d.y - e.clientY) / 14); if (k !== idx) go(k, Math.sign(k - idx)); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (!live) return;
        const st = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
        if (st) { go(idx + st, st); e.preventDefault(); }
        if (e.key === "Home") go(0, -1);
        if (e.key === "End") go(angles.length - 1, 1);
      }}>
      <title>{live ? `${aria}: ${labels?.[idx] ?? idx}` : NA(why ?? "")}</title>
      <circle cx={x} cy={y} r={r} fill="#0a0a0c" stroke="#2a2a2d" strokeWidth={0.35} />
      <circle cx={x} cy={y} r={r * 0.86} fill="url(#d450-kd)" />
      <g transform={`rotate(${angles[idx] ?? 0} ${x} ${y})`}>
        <rect x={x - r * 0.34} y={y - r * 0.95} width={r * 0.68} height={r * 1.9} rx={r * 0.18} fill="#26262a" stroke="#050505" strokeWidth={0.3} />
        <path d={`M${x} ${y - r * 0.96}v${r * 0.66}`} stroke="#f0f0f0" strokeWidth={Math.max(0.8, r * 0.14)} strokeLinecap="round" />
      </g>
    </g>
  );
}
/** Slide switch (2 or 3 positions, sideways) in an (x0,y0)-(x1,y1) mm recess; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, lever = 4.4 }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
  value: number; onPick?: (v: number) => void; aria: string; title?: string; lever?: number }) {
  const w = x1 - x0, h = y1 - y0, n = values.length;
  const idx = Math.max(0, values.indexOf(value));
  const lw = lever, lh = h - 1.6, pad = 1.0;
  const lx = x0 + pad + lw / 2 + (idx * (w - 2 * pad - lw)) / (n - 1), ly = y0 + h / 2;
  const live = !!onPick;
  const kd = (e: KeyboardEvent, k: number) => {
    if (!onPick) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(n - 1, idx + 1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, idx - 1) : e.key === " " || e.key === "Enter" ? k : -1;
    if (next >= 0) { onPick(values[next]); e.preventDefault(); }
  };
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live}>
      {title && <title>{title}</title>}
      <rect x={x0} y={y0} width={w} height={h} rx={1.1} fill="#040405" stroke="#2e2e31" strokeWidth={0.4} />
      <rect x={x0 + 0.5} y={y0 + 0.5} width={w - 1} height={h - 1} rx={0.7} fill="#111113" />
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.5} fill="url(#d450-lever)" stroke="#000" strokeWidth={0.3} />
        <rect x={lx - 0.3} y={ly - lh * 0.32} width={0.6} height={lh * 0.64} rx={0.25} fill="#9a9a9d" />
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={x0 + (k * w) / n} y={y0} width={w / n} height={h} fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }}
          onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Small status LED / indicator. */
const Led = ({ x0, y0, x1, y1, on, color, off, title, rx = 0.4, blink, children }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; color: string; off: string; title: string; rx?: number;
  blink?: string; children?: ReactNode }) => (
  <g role="img" aria-label={title}>
    <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={rx} fill={on ? color : off} stroke="#000" strokeWidth={0.25}><title>{title}</title>
      {on && blink && <animate attributeName="fill" values={`${color};${color};${off};${off}`} keyTimes="0;0.5;0.5;1" dur={blink} repeatCount="indefinite" />}</rect>
    {children}
  </g>
);
/** LED bar meter: printed scale (top first); the top LED is reached at −0.5 dBFS, the others follow the printed dB spacing. */
function Leds({ x, peak, label, w = 2.2 }: { x: number; peak: number; label: string; w?: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {M_LBL.map((v, i) => {
        const on = db >= v - 12 - 0.5;
        const col = i === 0 ? ["#ff2e5a", "#3a0a14"] : i < 5 ? ["#f4d21e", "#3a3208"] : ["#d8ec2a", "#2c3208"];
        return <rect key={i} x={x - w / 2} y={ROW(i) - 2.1} width={w} height={4.2} rx={0.35} fill={on ? col[0] : col[1]} />;
      })}
    </g>
  );
}

const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
/** SOUND COLOR FX keys as printed (x, y) → engine colour-FX id (DUB ECHO 5, SWEEP 3, NOISE 2, FILTER 0). */
const FX: [string, number, number, number][] = [["DUB ECHO", 21, 141, 5], ["SWEEP", 38, 141, 3], ["NOISE", 21, 157.6, 2], ["FILTER", 38, 157.6, 0]];
const FX_IDS = FX.map((e) => e[3]);
const SCFX = { fill: "#141416", ring: "#e6e7ea", ringWidth: 0.9, textColor: "#f4f4f4", color: "#f4f4f4", litText: "#111111" };
const ORANGE = { fill: "#6a3410", ring: "#d8782a", ringWidth: 0.8, textColor: "#ffb56a", color: "#fbb65d", litText: "#3a1600" };

// --- BEAT FX model (operating instructions, "Types of BEAT FX") ------------------------------------------------------
type U = "beat" | "rev" | "pitch";
/** Beat values for BEAT ◀ ▶ (manual: 1/16 … 16 beats; FLANGER 1/16 … 64). REVERB 1 … 100 %; PITCH −50 … +100 %. */
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_FLG = [...B_STD, 32, 64];
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
/** Selector positions clockwise: [engine type, display name, TIME range (ms, or %), unit, beat list]. */
const SEL: [number, string, number, number, U, number[]][] = [
  [0, "DELAY", 1, 4000, "beat", B_STD], [1, "ECHO", 1, 4000, "beat", B_STD], [3, "SPIRAL", 10, 4000, "beat", B_STD], [4, "REVERB", 1, 100, "rev", B_REV],
  [10, "TRANS", 10, 16000, "beat", B_STD], [6, "FLANGER", 10, 32000, "beat", B_FLG], [13, "PITCH", -50, 100, "pitch", B_PIT], [11, "ROLL", 10, 4000, "beat", B_STD],
];
const FRAC: Record<string, string> = { "0.0625": "1/16", "0.125": "1/8", "0.25": "1/4", "0.5": "1/2", "0.75": "3/4" };
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
const valLabel = (b: number, u: U) => (u === "rev" ? `${Math.round(b * 100)}` : u === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}` : FRAC[b.toFixed(4).replace(/0+$/, "")] ?? `${+b.toFixed(2)}`);
/** Effect channel selector (CHS_ANG order) → engine target bits (MIC / AUX inputs do not exist in the app). */
const CHS: [string, number | null][] = [["CROSS FADER B", 32], ["CROSS FADER A", 16], ["MIC", null], ["AUX", null], ["1", 1], ["2", 2], ["MASTER", 64]];
const blinkA = (dur: string) => <animate attributeName="opacity" values="1;1;0.12;0.12" keyTimes="0;0.5;0.5;1" dur={dur} repeatCount="indefinite" />;
/** AUTO measures 70 … 180 BPM: a master tempo outside is read at double / half time. */
const fold = (b: number) => { let x = b; while (x > 0 && x < 70) x *= 2; while (x > 180) x /= 2; return x; };

export function Djm450Unit({ n, v, set, t, profile }: MixerProps) {
  const split = v("output_mode", 0, 0) === 3;
  const mPeak = t?.master_peak ?? [0, 0];
  const aux = DEAD("AUX input (USB / LINE / RETURN AUX) — the app has no external input");
  const mic = DEAD("microphone input");
  const sr = DEAD("SEND/RETURN needs a mobile device on the USB port (external effect return input)");

  // ---- one-time: the physical selectors of this unit (8 beat effects, no FX FREQUENCY keys, 4 colour FX)
  useEffect(() => {
    if (v("beat_fx_bands", 0, 7) !== 7) set("beat_fx_bands", 0, 7);
    if (!SEL.some((e) => e[0] === v("beat_fx_type", 0, 0))) set("beat_fx_type", 0, 0);
    if (!CHS.some((c) => c[1] === v("beat_fx_target", 0, 64))) set("beat_fx_target", 0, 64);
    if (!FX_IDS.includes(v("color_fx", 0, 0))) set("color_fx", 0, 0);
    if (v("beat_fx_param", 0, -1) !== -1) set("beat_fx_param", 0, -1);  // no sub-parameter control: type defaults
  }, []);

  // ---- SOUND COLOR FX: the selected key flashes; pressing the flashing key cancels (COLOR knobs inactive)
  const fx = v("color_fx", 0, 0);
  const [scOn, setScOn] = useState(true);
  const [stash, setStash] = useState([0, 0]);
  const colorOf = (c: number) => (scOn ? v("color", c, 0) : stash[c]);
  const pickColorFx = (id: number) => {
    if (scOn && fx === id) {
      setStash([0, 1].map((c) => v("color", c, 0)));
      [0, 1].forEach((c) => set("color", c, 0));
      setScOn(false);
      return;
    }
    set("color_fx", 0, id);
    if (!scOn) { stash.forEach((x, c) => set("color", c, x)); setScOn(true); }
  };
  const turnColor = (c: number, x: number) => (scOn ? set("color", c, x) : setStash((s) => s.map((y, k) => (k === c ? x : y))));

  // ---- EQ CURVE: ISOLATOR = the left end kills the band (−∞), EQ = the left end is −26 dB
  const [isoCurve, setIsoCurve] = useState(false);
  const pickCurve = (iso: boolean) => {
    setIsoCurve(iso);
    for (let c = 0; c < Math.min(n, 2); c++) for (const b of profile.bands.slice(0, 3)) {
      const x = v(b.control, c, 0);
      if (iso && x <= -25.9) set(b.control, c, -80);
      if (!iso && x < -26) set(b.control, c, -26);
    }
  };

  // ---- crossfader: channel 1 → A, channel 2 → B; THRU bypasses it; REVERSE swaps the sides
  const a0 = v("xf_assign", 0, 1), a1 = v("xf_assign", 1, 2);
  const thru = a0 === 0 && a1 === 0;
  const [revThru, setRevThru] = useState(false);
  const rev = thru ? revThru : a0 === 2;
  const xfMode = thru ? 0 : v("xf_curve", 0, 0) === 1 ? 2 : 1;   // 0 THRU, 1 gradual, 2 steep
  const assign = (r: boolean) => { set("xf_assign", 0, r ? 2 : 1); set("xf_assign", 1, r ? 1 : 2); };
  const pickXf = (m: number) => {
    if (m === 0) { setRevThru(rev); set("xf_assign", 0, 0); set("xf_assign", 1, 0); return; }
    set("xf_curve", 0, m === 2 ? 1 : 0);
    if (thru || xfMode === 0) assign(rev);
  };
  const pickRev = (r: number) => { if (thru) setRevThru(!!r); else assign(!!r); };

  // ---- BEAT FX
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 0);
  const bTime = v("beat_fx_time", 0, 1);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBpmSet = v("beat_fx_bpm", 0, 0);
  const sIdx = Math.max(0, SEL.findIndex((e) => e[0] === bType));
  const [, name, msMin, msMax, unit, list] = SEL[sIdx];
  const master = t?.decks?.find((d) => d.is_master && d.playing && d.bpm > 0);
  const lastBpm = useRef(120);
  if (master) lastBpm.current = fold(master.bpm);
  const tap = bBpmSet > 0;
  const bpm = tap ? bBpmSet : lastBpm.current;
  const bpmOk = tap || !!master;          // AUTO with nothing to measure: the previous value flashes
  const beatMs = 60000 / bpm;
  // the beat value chosen with BEAT ◀ ▶; the effect time is limited to the type's TIME range (the value then blinks)
  const [selB, setSelB] = useState<number | null>(null);
  const limit = (b: number) => (unit === "beat" ? Math.min(Math.max(b, msMin / beatMs), msMax / beatMs) : b);
  const exact = list.findIndex((b) => Math.abs(b - bTime) < 1e-4);
  const curB = selB != null && Math.abs(limit(selB) - bTime) < 1e-4 ? selB : exact >= 0 ? list[exact] : null;
  const curIdx = curB != null ? list.findIndex((b) => Math.abs(b - curB) < 1e-6) : -1;
  const nearIdx = curIdx >= 0 ? curIdx : list.reduce((bi, b, i) => (Math.abs(b - bTime) < Math.abs(list[bi] - bTime) ? i : bi), 0);
  const outside = curB != null && Math.abs(limit(curB) - curB) > 1e-6;
  const setBeat = (b: number) => { setSelB(b); set("beat_fx_time", 0, limit(b)); };
  // keep the set beat value in step with the tempo (the effect time follows the BPM; limits move with it)
  useEffect(() => { if (selB != null && curB === selB && unit === "beat") { const want = limit(selB); if (Math.abs(want - bTime) > 1e-4) set("beat_fx_time", 0, want); } }, [Math.round(bpm * 10)]);
  const timeMem = useRef<Record<number, number>>({});
  const pickType = (k: number) => {
    const [id, , , , u] = SEL[k];
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    set("beat_fx_type", 0, id);
    setSelB(null);
    set("beat_fx_time", 0, timeMem.current[id] ?? (u === "rev" ? 0.5 : u === "pitch" ? 0 : 1));
  };
  const [showMs, setShowMs] = useState(0);
  useEffect(() => { if (!showMs) return; const h = window.setTimeout(() => setShowMs(0), 1500); return () => window.clearTimeout(h); }, [showMs]);
  // TAP (AUTO, WAKE UP): a press in AUTO switches to TAP; taps (≥ 2) set the BPM and the beat to 1/1; press and hold
  // returns to AUTO; holding TAP while turning TIME sets the BPM manually
  const [tapHeld, setTapHeld] = useState(false);
  const taps = useRef<number[]>([]);
  const holdT = useRef<number | null>(null);
  const turned = useRef(false);
  useEffect(() => () => { if (holdT.current) window.clearTimeout(holdT.current); }, []);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  const tapDown = () => {
    setTapHeld(true);
    turned.current = false;
    const now = performance.now();
    if (!tap) { setBpm(bpm); taps.current = [now]; }
    else {
      taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
      if (taps.current.length >= 2) {
        const d = taps.current.slice(1).map((p, i) => p - taps.current[i]);
        setBpm(60000 / (d.reduce((a, b) => a + b, 0) / d.length));
        if (unit === "beat") { setSelB(1); set("beat_fx_time", 0, 1); }
      }
    }
    if (holdT.current) window.clearTimeout(holdT.current);
    holdT.current = window.setTimeout(() => {
      holdT.current = null;
      if (!turned.current) { set("beat_fx_bpm", 0, 0); taps.current = []; }
    }, 1000);
  };
  const tapUp = () => { setTapHeld(false); if (holdT.current) { window.clearTimeout(holdT.current); holdT.current = null; } };
  const step = (dir: 1 | -1) => {
    const ref = curB ?? bTime;
    const next = dir > 0 ? list.find((b) => b > ref + 1e-6) : [...list].reverse().find((b) => b < ref - 1e-6);
    if (next != null) setBeat(next);
    setShowMs(0);
  };
  // TIME: ms on a log scale over the type's range (engine limit 64 beats); % for REVERB / PITCH; with TAP held, the BPM
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, 64 * beatMs));
  const msNow = bTime * beatMs;
  const timeU = tapHeld ? (bpm - 40) / 260 : unit === "rev" ? bTime : unit === "pitch" ? (pct(bTime) + 50) / 150
    : Math.log(Math.min(hi, Math.max(lo, msNow)) / lo) / Math.log(hi / lo);
  const onTime = (u: number) => {
    if (tapHeld) { turned.current = true; setBpm(Math.round(40 + u * 260)); return; }
    setShowMs(Date.now());
    setSelB(null);
    if (unit === "rev") { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (unit === "pitch") { const p = Math.round(-50 + u * 150); set("beat_fx_time", 0, p < 0 ? p / 50 : p / 100); return; }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const valText = unit === "beat" ? `${fmtMs(msNow)} ms` : `${valLabel(bTime, unit)} %`;
  const chsIdx = Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  const pickChs = (i: number, dir: number) => {
    let k = i;
    while (CHS[k] && CHS[k][1] == null) k += dir || 1;
    const bit = CHS[Math.max(0, Math.min(CHS.length - 1, k))][1];
    if (bit != null) set("beat_fx_target", 0, bit);
  };

  const mp = Math.max(...mPeak), mClip = mp >= 0.999 ? "fast" : mp >= 0.89 ? "slow" : null;
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- left: AUX, MIC (inputs the app does not have) */}
      <Slide x0={20.6} y0={23} x1={35.6} y1={29.4} labels={["USB", "LINE", "RETURN AUX"]} values={[0, 1, 2]} value={1} aria="AUX input selector" title={aux.title} lever={4} />
      <Kn x={XL} y={48} r={7.2} fin="grey" aria="AUX level" value={0.5} min={0} max={1} def={0.5} {...aux} />
      <Kn x={XL} y={85} r={7.2} fin="grey" aria="Mic level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={XL} y={114} r={6.4} aria="Mic tone" value={0.5} min={0} max={1} def={0.5} {...mic} />

      {/* ---- SOUND COLOR FX: the selected key flashes; pressing it again cancels the effect */}
      {FX.map(([nm, cx, cy, id]) => {
        const sel = scOn && fx === id;
        return (
          <SPush key={nm} x={cx - 6} y={cy - 4.2} w={12} h={8.4} rx={1.1} {...SCFX} size={nm === "DUB ECHO" ? 1.8 : 2.0} lit={sel} blink={sel} aria={`Sound colour ${nm}`}
            label={nm === "DUB ECHO" ? [<tspan key="a" x={cx} dy={-1.0}>DUB</tspan>, <tspan key="b" x={cx} dy={2.0}>ECHO</tspan>] : nm} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (flashing) — press again to cancel SOUND COLOR FX` : `Select ${nm}`} />
        );
      })}
      <Kn x={XL} y={180.5} r={6.2} aria="PARAMETER" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3}
        format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />

      {/* ---- HEADPHONES */}
      <Slide x0={23.4} y0={206.6} x1={32.6} y1={213.4} labels={["MONO SPLIT", "STEREO"]} values={[3, 0]} value={split ? 3 : 0} aria="Headphones mono split / stereo" lever={4}
        onPick={(x) => set("output_mode", 0, x)} />
      <Kn x={XL} y={228.5} r={6.2} aria="Headphones mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <Kn x={XL} y={258.5} r={6.2} aria="Headphones level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

      {/* ---- channels */}
      {CH.map((cx, c) => {
        const live = c < n;
        const off = DEAD("channel not in use");
        const peak = live ? t?.decks?.[c]?.peak ?? 0 : 0;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Slide x0={cx - 7.6} y0={7.6} x1={cx + 7.6} y1={14.4} labels={["USB", "LINE", "PHONO"]} values={[0, 1, 2]} value={1} aria={`Channel ${c + 1} input selector`}
              title={NA("input selector — each channel plays its deck")} lever={4} />
            <Kn x={cx} y={TRIM_Y} r={7.4} fin="grey" centre={0} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={9} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = -26;
              const val = v(b.control, c, 0);
              return <Kn key={b.control} x={cx} y={EQ_Y[i]} r={6.4} fin="eq" centre={0} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${["HI", "MID", "LOW"][i]}`}
                value={Math.max(val, floor)} min={floor} max={b.max} def={0}
                format={(x) => (x <= floor + 0.05 ? (isoCurve ? "−∞ (ISOLATOR)" : "−26.0 dB") : dbFmt(x))}
                {...(live ? { onChange: (x: number) => set(b.control, c, x <= floor + 0.05 && isoCurve ? -80 : Math.max(floor, x)) } : off)} />;
            })}
            <Leds x={c === 0 ? 103.5 : 127} peak={peak} label={`Channel ${c + 1} level (before the channel fader)`} />
            <Kn x={cx - 0.4} y={COLOR_Y} r={8.8} fin="color" aria={`Channel ${c + 1} colour`} value={colorOf(c)} min={-1} max={1} def={0}
              format={(x) => (!scOn ? "SOUND COLOR FX cancelled" : Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(x) * 100)}`)}
              {...(live ? { onChange: (x: number) => turnColor(c, x) } : off)} />
            <SPush x={cx - 10.3} y={170.2} w={20.6} h={9.8} rx={1} {...ORANGE} label="CUE" size={2.6} lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SFader x={cx - 1} y={201.6} w={2} h={45} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={20.4} caph={7.6}
              tickSide="none" capFill="url(#d450-fcap)" capLine="#f2f2f2" slotFill="#000"
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
          </g>
        );
      })}
      <SFader x={97} y={286.2} w={36} h={2} horizontal capw={4.4} caph={21} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#d450-xcap)" capLine="#f4f4f4" slotFill="#000"
        format={(x) => (thru ? "THRU (crossfader bypassed)" : Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* ---- MASTER column */}
      <Kn x={XM} y={27.5} r={7} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <Led x0={110.6} y0={53.6} x1={119.4} y1={56.4} on={!!mClip} blink={mClip === "fast" ? "0.25s" : "0.8s"} color="#ff2a3a" off="#1a1a1e"
        title={`Master CLIP${mClip === "fast" ? " (fast flashing: sound is distorted)" : mClip ? " (slow flashing: sound will become distorted)" : ""}`}>
        <Label x={XM} y={55.75} size={1.9} weight={800} fill={mClip ? "#ffffff" : "#ff3a4a"}>CLIP</Label>
      </Led>
      <Leds x={113.6} peak={mPeak[0] ?? 0} label="Master level left" w={1.9} />
      <Leds x={116.4} peak={mPeak[1] ?? 0} label="Master level right" w={1.9} />
      <SPush x={104.6} y={170.2} w={20.6} h={9.8} rx={1} {...ORANGE} label="CUE" size={2.6} lit={v("master_cue", 0, 0) > 0.5} aria="Master cue"
        onClick={() => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1)} title="Master CUE: monitor the master mix in the headphones" />
      <Slide x0={107.4} y0={206.2} x1={122.6} y1={214} labels={["ISOLATOR", "EQ"]} values={[1, 0]} value={isoCurve ? 1 : 0} aria="EQ curve" lever={4.6}
        onPick={(x) => pickCurve(x === 1)} />
      <Slide x0={105.4} y0={227} x1={124.6} y1={234.6} labels={["THRU", "gradual", "steep"]} values={[0, 1, 2]} value={xfMode} aria="Cross fader curve" lever={4.6} onPick={pickXf} />
      <Slide x0={107.4} y0={247.6} x1={122.6} y1={255.2} labels={["OFF", "ON"]} values={[0, 1]} value={rev ? 1 : 0} aria="Cross fader reverse" lever={4.6} onPick={pickRev} />

      {/* ---- SEND / RETURN (mobile device on the USB port) */}
      <Slide x0={180} y0={22.6} x1={192.4} y1={29.2} labels={["AUX", "INSERT"]} values={[0, 1]} value={0} aria="Return type" title={sr.title} lever={4} />
      <Kn x={186} y={47.5} r={6.4} aria="Send/return level" value={0.5} min={0} max={1} def={0.5} {...sr} />
      <SPush cx={213.2} cy={49.2} r={6.2} label="" fill="url(#d450-blue)" ring="#5c9ae8" ringWidth={0.8} aria="Send/return on/off" {...sr} />

      {/* ---- BEAT FX display: AUTO/TAP, BPM, beat / parameter row */}
      <g role="status" aria-label={`Beat FX display: ${name}, ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM, ${curB != null ? valLabel(curB, unit) + (unit === "beat" ? " beat, " : " %, ") : ""}${valText}, ${bOn ? "on" : "off"}`}
        style={{ pointerEvents: "none" }}>
        <rect x={184} y={71.3} width={11.2} height={3.6} rx={0.3} fill="#d8d8da" />
        <Label x={189.6} y={73.95} size={2.0} weight={800} fill="#111">{tap ? "TAP" : "AUTO"}</Label>
        <Label x={209.6} y={75.6} size={5.6} weight={400} fill="#f2f2f2" anchor="end">{bpm.toFixed(bpm % 1 ? 1 : 0)}{!bpmOk && blinkA("1s")}</Label>
        <Label x={210.6} y={75.4} size={2.0} weight={600} fill="#d8d8da" anchor="start">BPM</Label>
        <rect x={184} y={76.6} width={32.4} height={5} fill="none" stroke="#6a6a6e" strokeWidth={0.22} />
        {showMs && unit === "beat"
          ? <Label x={200.2} y={80.4} size={3.6} weight={500} fill="#f2f2f2">{fmtMs(msNow)}<tspan fontSize={1.8}> ms</tspan></Label>
          : [-1, 0, 1].map((d) => {
            const b = list[nearIdx + d], x = 200.2 + d * 10.8;
            if (b == null) return null;
            const hl = d === 0 && curIdx >= 0;
            return <g key={d}>{hl && <rect x={x - 5.2} y={76.9} width={10.4} height={4.4} fill="#f2f2f2">{outside && blinkA("0.6s")}</rect>}
              <Label x={x} y={80.4} size={3.6} weight={600} fill={hl ? "#111" : "#e8e8e8"}>{valLabel(b, unit)}</Label></g>;
          })}
      </g>
      <SPush x={181.2} y={93.4} w={14.4} h={7.6} rx={0.8} fill="#2c2c30" ring="#3a3a3e" ringWidth={0.5} textColor="#f0f0f0" label="◀" size={3.2} aria="Beat left"
        onClick={() => step(-1)} title={unit === "beat" ? "BEAT ◀: shorter beat fraction" : "BEAT ◀: lower value"} />
      <SPush x={205.2} y={93.4} w={14.4} h={7.6} rx={0.8} fill="#2c2c30" ring="#3a3a3e" ringWidth={0.5} textColor="#f0f0f0" label="▶" size={3.2} aria="Beat right"
        onClick={() => step(1)} title={unit === "beat" ? "BEAT ▶: longer beat fraction" : "BEAT ▶: higher value"} />
      <SPush cx={200.3} cy={122.4} r={6.1} label="TAP" size={2.6} fill="#2a2a2e" ring="#9a9a9e" ringWidth={0.6} textColor="#f0f0f0" color="#e8e8ea" lit={tapHeld} aria="Beat FX tap (auto, wake up)"
        onDown={tapDown} onUp={tapUp}
        title={`TAP — ${tap ? "TAP mode: tap at least twice in time to set the BPM (beat → 1/1); press and hold for AUTO" : "AUTO mode (BPM from the master deck): press to switch to TAP"}; hold TAP and turn TIME to set the BPM`} />
      <Led x0={213.6} y0={122.6} x1={215.4} y1={124.4} rx={0.9} color="#ff2a4a" off="#3a0a14" title="WAKE UP indicator: off (the app has no auto standby)" />

      {/* ---- effect selectors, TIME, LEVEL/DEPTH, ON/OFF */}
      <Sel x={200.9} y={156.5} r={6.8} angles={SEL_ANG} idx={sIdx} labels={SEL.map((e) => e[1])} aria="Beat effect selector" onPick={(i) => pickType(i)} />
      <Sel x={201.8} y={182.5} r={6.8} angles={CHS_ANG} idx={chsIdx} labels={CHS.map((c) => c[0])} aria="Effect channel selector" onPick={pickChs} />
      <Kn x={XR} y={214} r={7.4} fin="enc" aria="Beat FX time" value={Math.min(1, Math.max(0, timeU))} min={0} max={1} def={Math.min(1, Math.max(0, timeU))}
        format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : valText)} onChange={onTime} />
      <Kn x={XR} y={248.2} r={6.2} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
      <SPush cx={XR} cy={279.6} r={8} label="" fill="#1a3a78" color="url(#d450-blue)" ring="#5c9ae8" ringWidth={0.8} lit={bOn} blink={bOn} aria="Beat FX on/off"
        onClick={() => set("beat_fx_on", 0, bOn ? 0 : 1)} title={`BEAT FX ${bOn ? "on (flashing) — press to turn off" : "off — press to turn on"}`} />
    </Unit>
  );
}
