// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-S5 two-channel scratch mixer: the top panel
// (245.0 × 348.6 mm; the 363.5 mm spec depth includes the front knobs) measured in pixels on the official 1100 × 1227 top-down
// product image (panel spans x 154…945, y 42…1169) and converted with X()/Y()/L(), plus the front panel (MIC / AUX level,
// crossfader FEELING ADJUST, PHONES) drawn as a band below it from the official front image (front face 817 px = 245 mm).
// Behaviour follows the DJM-S5 Instruction Manual (Serato DJ Pro mode): CH 1 drives deck 0 and CH 2 deck 1 — BROWSE / LOAD
// (Instant Doubles, VIEW, PREPARE), the Performance Pads (MODE + pad: Hot Cue, Roll, Auto Loop, Gate Cue, Cue Loop, Saved Loop,
// Pitch Play, Slicer Loop, Transport; PAD 5-8 bank; SHIFT + PAD 5-8 auto loop), FX/CUT keys (Serato FX 1 / 2 → the beat FX
// engine — several FX/CUT keys of a unit select several effects that sound together, up to 3 per unit, chained in key order on
// the engine's FX units 0…2 (Serato FX 1) and 3…5 (Serato FX 2); hold 1 s → Scratch Cutter), BEAT ◀▶, AUTO BPM / TAP, LEVEL/DEPTH,
// effect levers (up = LOCK ON, down = ON), SHIFT +
// FX/CUT functions (CF.REVERSE, CURVE, steep CURVE, CF.HOT CUE, BANK A/B), Fader Start / Crossfader Start, Crossfader Hot Cue
// and the Utility settings shown on the level indicators (hold BROWSE 1 s). Behaviour table: scratchpad behaviour/lic-djms5.md.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, S, dbFmt } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 245 / 792;                           // mm per top-view pixel (panel width 245 mm = 792 px)
const X = (p: number) => (p - 154) * K;
const Y = (p: number) => (p - 42) * K;
const L = (p: number) => p * K;
const W = 245, TH = +(1127 * K).toFixed(1);    // 348.6 mm top panel
const FK = 245 / 817;                          // mm per front-image pixel (front face 817 px = 245 mm)
const F0 = TH + 3;                             // front band origin (mm)
const FX = (p: number) => (p - 141) * FK;
const FY = (p: number) => F0 + (p - 93) * FK;
const FL = (p: number) => p * FK;
const FH = +((362 - 93) * FK).toFixed(1);
const H = +(F0 + FH).toFixed(1);
const MIR = (x: number, c: number) => (c ? 1099 - x : x);   // mirror about the panel centre line (x = 549.5 px)
const SPLIT = 681;                             // black (upper) / red (lower) boundary

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f0f0f0", DARK = "#141010", RED = "#cc0a0a";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
const T = (x: number, y: number, s: string, size: number, o: TO = {}) =>
  `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const tx = (x: number, y: number, s: string, size = 3.0, o: TO = {}) => T(X(x), Y(y), s, size, o);
const ftx = (x: number, y: number, s: string, size = 2.9, o: TO = {}) => T(FX(x), FY(y), s, size, o);
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.5) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.8, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const poly = (pts: [number, number][], fill: string) => `<path d="M${pts.map(([x, y]) => `${f(X(x))} ${f(Y(y))}`).join("L")}Z" fill="${fill}"/>`;
/** Grey printed label plate (VIEW, PREPARE, CF. REVERSE …): light text on mid grey, or dark text on light grey. */
const plate = (x0: number, y0: number, x1: number, y1: number, s: string, size = 2.4, light = false) =>
  box(x0, y0, x1, y1, light ? "#8f8f8f" : "#4f4f4f", "none", 0.3) + T(X((x0 + x1) / 2), Y((y0 + y1) / 2), s, size, { c: light ? "#161616" : "#c9c9c9" });
const screw = (x: number, y: number, onRed: boolean) => {
  const cx = X(x), cy = Y(y), r = L(10.5);
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r + 0.55)}" fill="${onRed ? "#7a0606" : "#b40f12"}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#s5-screw)" stroke="#050505" stroke-width=".35"/>`
    + `<ellipse cx="${f(cx - r * 0.25)}" cy="${f(cy - r * 0.3)}" rx="${f(r * 0.35)}" ry="${f(r * 0.22)}" fill="#fff" opacity=".25" transform="rotate(-35 ${f(cx - r * 0.25)} ${f(cy - r * 0.3)})"/>`;
};
/** Printed knob scale (top view, radius R px): end lines at ±150°, optional dots every 30°, optional 12 o'clock line. */
const scale = (cx: number, cy: number, R: number, o: { dots?: boolean; top?: boolean; big?: number; c?: string } = {}) => {
  const x = X(cx), y = Y(cy), r = L(R), c = o.c ?? INK;
  let s = "";
  if (o.dots) for (let a = -120; a <= 120; a += 30) s += `<circle cx="${f(x + Math.cos(rad(a)) * r)}" cy="${f(y + Math.sin(rad(a)) * r)}" r="${a === o.big ? 0.8 : 0.55}" fill="${c}"/>`;
  if (o.top) s += `<path d="M${f(x)} ${f(y - r - 0.9)}v2.4" stroke="${c}" stroke-width=".7"/>`;
  for (const a of [-150, 150]) {
    const q0 = Math.cos(rad(a)), q1 = Math.sin(rad(a));
    s += `<path d="M${f(x + q0 * (r - 1.6))} ${f(y + q1 * (r - 1.6))}L${f(x + q0 * (r + 0.9))} ${f(y + q1 * (r + 0.9))}" stroke="${c}" stroke-width=".6"/>`;
  }
  return s;
};
const fscale = (cx: number, cy: number, R: number) => {
  const x = FX(cx), y = FY(cy), r = FL(R);
  let s = "";
  for (const a of [-150, 150]) {
    const q0 = Math.cos(rad(a)), q1 = Math.sin(rad(a));
    s += `<path d="M${f(x + q0 * (r - 1.4))} ${f(y + q1 * (r - 1.4))}L${f(x + q0 * (r + 0.8))} ${f(y + q1 * (r + 0.8))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.15)}" cy="${f(Y(y) + L(r) * 0.3)}" r="${f(L(r) * 1.3)}" fill="url(#s5-shadow)"/>`;
const laptop = (x: number, y: number) =>
  `<rect x="${f(X(x) - 1.4)}" y="${f(Y(y) - 1.1)}" width="2.8" height="1.8" fill="none" stroke="${INK}" stroke-width=".35"/><path d="M${f(X(x) - 1.9)} ${f(Y(y) + 1)}h3.8" stroke="${INK}" stroke-width=".45"/>`;
const phones = (x: number, y: number, c = DARK) => {
  const cx = X(x), cy = Y(y), k = 1.1;
  return `<path d="M${f(cx - 1.25 * k)} ${f(cy + 0.9 * k)}V${f(cy)}A${f(1.25 * k)} ${f(1.25 * k)} 0 0 1 ${f(cx + 1.25 * k)} ${f(cy)}V${f(cy + 0.9 * k)}" stroke="${c}" stroke-width=".42" fill="none"/>`
    + `<rect x="${f(cx - 1.55 * k)}" y="${f(cy + 0.25 * k)}" width="${f(0.6 * k)}" height="${f(k)}" rx=".15" fill="${c}"/><rect x="${f(cx + 0.95 * k)}" y="${f(cy + 0.25 * k)}" width="${f(0.6 * k)}" height="${f(k)}" rx=".15" fill="${c}"/>`;
};
/** Crossfader-curve glyphs printed on the CURVE plates: gentle (dip) and steep. */
const curveGlyph = (x: number, y: number, steep: boolean) => {
  const cx = X(x), cy = Y(y);
  return steep ? `<path d="M${f(cx - 1.6)} ${f(cy + 0.8)}L${f(cx - 1.1)} ${f(cy - 0.8)}H${f(cx + 1.1)}L${f(cx + 1.6)} ${f(cy + 0.8)}M${f(cx - 0.3)} ${f(cy - 0.8)}L${f(cx + 1)} ${f(cy + 0.8)}" stroke="#c9c9c9" stroke-width=".35" fill="none"/>`
    : `<path d="M${f(cx - 1.6)} ${f(cy - 0.8)}Q${f(cx)} ${f(cy + 1.2)} ${f(cx + 1.6)} ${f(cy - 0.8)}M${f(cx - 1.6)} ${f(cy + 0.8)}L${f(cx)} ${f(cy - 0.7)}L${f(cx + 1.6)} ${f(cy + 0.8)}" stroke="#c9c9c9" stroke-width=".35" fill="none"/>`;
};

const DEFS = `<defs>
<clipPath id="s5-clip"><rect x="0" y="0" width="${W}" height="${TH}" rx="1.9"/></clipPath>
<radialGradient id="s5-black" gradientUnits="userSpaceOnUse" cx="${f(X(175))}" cy="${f(Y(95))}" r="150"><stop stop-color="#646464"/><stop offset=".22" stop-color="#3a3a3a"/><stop offset=".5" stop-color="#171717"/><stop offset="1" stop-color="#0b0b0b"/></radialGradient>
<linearGradient id="s5-sheen" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="s5-sheenv" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
<mask id="s5-sheenm"><rect x="${f(X(585))}" y="0" width="${f(L(130))}" height="${f(Y(330))}" fill="url(#s5-sheenv)"/></mask>
<linearGradient id="s5-red" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d00c0c"/><stop offset="1" stop-color="#c40606"/></linearGradient>
<radialGradient id="s5-redgloss" gradientUnits="userSpaceOnUse" cx="${f(X(215))}" cy="${f(Y(705))}" r="48"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".6" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="s5-skirt" cx="38%" cy="30%" r="75%"><stop stop-color="#555"/><stop offset=".5" stop-color="#232323"/><stop offset="1" stop-color="#080808"/></radialGradient>
<radialGradient id="s5-kb" cx="40%" cy="30%" r="78%"><stop stop-color="#4a4a4a"/><stop offset=".55" stop-color="#262626"/><stop offset="1" stop-color="#111"/></radialGradient>
<linearGradient id="s5-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f4f4f4"/><stop offset=".25" stop-color="#8d8d8d"/><stop offset=".45" stop-color="#e8e8e8"/><stop offset=".62" stop-color="#7a7a7a"/><stop offset=".8" stop-color="#d0d0d0"/><stop offset="1" stop-color="#5e5e5e"/></linearGradient>
<radialGradient id="s5-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="s5-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#444"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient>
<linearGradient id="s5-cap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".2" stop-color="#2a2a2a"/><stop offset=".5" stop-color="#3e3e3e"/><stop offset=".8" stop-color="#1e1e1e"/><stop offset="1" stop-color="#0e0e0e"/></linearGradient>
<linearGradient id="s5-caph" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#151515"/><stop offset=".25" stop-color="#4a4a4a"/><stop offset=".5" stop-color="#2c2c2c"/><stop offset=".75" stop-color="#4a4a4a"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="s5-lever" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".45" stop-color="#3a3a3a"/><stop offset="1" stop-color="#1a1a1a"/></linearGradient>
<linearGradient id="s5-bar" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e6e6e6"/><stop offset=".5" stop-color="#9a9a9a"/><stop offset="1" stop-color="#d0d0d0"/></linearGradient>
<linearGradient id="s5-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1c1c1c"/><stop offset=".1" stop-color="#141414"/><stop offset="1" stop-color="#0f0f0f"/></linearGradient>
<linearGradient id="s5-window" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3a"/><stop offset="1" stop-color="#232323"/></linearGradient>
<radialGradient id="s5-gold" cx="45%" cy="40%" r="60%"><stop stop-color="#f6dc8a"/><stop offset="1" stop-color="#9a7428"/></radialGradient>
<linearGradient id="s5-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#fff" stop-opacity=".05"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="s5-padglow" cx="50%" cy="45%" r="60%"><stop stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>`;

const FXKX = [176.5, 234, 291.5];   // left FX/CUT key x0 (42 px wide); right side mirrored
const PADX = [172.5, 257.5, 343.5, 428.5], PADR = [593, 677.5, 764, 849];
const ROWS7 = [812, 829.25, 847, 864.5, 882.5, 900, 917.5];

function buildBg(): string {
  const s: string[] = [DEFS, `<g clip-path="url(#s5-clip)">`];
  // ---- panel: glossy black upper plate, gloss red lower plate
  s.push(`<rect x="0" y="0" width="${W}" height="${TH}" fill="url(#s5-red)"/>`, `<rect x="0" y="0" width="${W}" height="${TH}" fill="url(#s5-redgloss)"/>`);
  s.push(`<rect x="0" y="0" width="${W}" height="${f(Y(SPLIT))}" fill="url(#s5-black)"/>`);
  s.push(`<rect x="${f(X(585))}" y="0" width="${f(L(130))}" height="${f(Y(330))}" fill="url(#s5-sheen)" mask="url(#s5-sheenm)"/>`);
  s.push(`<path d="M0 ${f(Y(SPLIT))}H${W}" stroke="#7a0505" stroke-width=".5"/>`);
  // red speed stripes across the black plate (left, mirrored right) and the centre line
  for (const c of [0, 1]) {
    const m = (x: number) => MIR(x, c);
    s.push(poly([[m(154), 464.2], [m(251), 464.2], [m(251), 466], [m(154), 466]], RED));
    s.push(poly([[m(245), 464.2], [m(253), 464.2], [m(314), 534], [m(306), 534]], "#b30808"));
    s.push(poly([[m(259.5), 464.2], [m(264), 464.2], [m(325), 532], [m(320.5), 534]], RED));
  }
  s.push(poly([[320.5, 532], [778.5, 532], [778.5, 534], [320.5, 534]], RED));
  s.push(`</g>`);
  s.push(`<rect x="0" y="0" width="${W}" height="${TH}" rx="1.9" fill="none" stroke="#000" stroke-width=".6"/>`);

  // ---- screws
  for (const [x, y] of [[186, 71], [913, 71], [186, 512.5], [913, 512.5]]) s.push(screw(x, y, false));
  for (const [x, y] of [[186, 862.5], [914, 862.5], [186, 1134], [914, 1134]]) s.push(screw(x, y, true));

  // ---- channel columns
  for (const c of [0, 1]) {
    const m = (x: number) => MIR(x, c), o = c ? 590 : 0;
    // input selector switch (USB / PHONO/LINE)
    s.push(laptop(240 + o, 85), `<circle cx="${f(X(250 + o))}" cy="${f(Y(88))}" r=".38" fill="${INK}"/><circle cx="${f(X(255.5 + o))}" cy="${f(Y(88))}" r=".38" fill="${INK}"/>`,
      tx(265 + o, 75, "PHONO/", 2.5, { a: "start" }), tx(265 + o, 84.5, "LINE", 2.5, { a: "start" }));
    s.push(box(233 + o, 93, 277 + o, 118, "#050505", "#2e2e2e", 0.9, 0.4), box(236 + o, 96, 274 + o, 115, "#1b1b1b", "#3a3a3a", 0.7, 0.3));
    // TRIM / FILTER column
    const kx = m(254);
    s.push(tx(kx, 155, "TRIM", 3.1), shade(kx, 189, 20.5), scale(kx, 189, 26.5), tx(kx - 24, 227.5, "−∞", 3.2), tx(kx + 27, 227.5, "+9", 2.8));
    s.push(tx(kx, 247.5, "FILTER", 3.1), shade(kx, 284, 21));
    s.push(`<path d="${arc(X(kx), Y(284), L(28.5), -148, -6)}" stroke="#d41414" stroke-width="${f(L(3.6))}" fill="none"/><path d="${arc(X(kx), Y(284), L(28.5), 6, 148)}" stroke="#d41414" stroke-width="${f(L(3.6))}" fill="none"/>`);
    s.push(tx(kx - 28, 326, "LPF", 2.7), tx(kx + 31, 326, "HPF", 2.7));
    // EQ column
    const ex = m(377.5);
    for (const [ly, ky, n] of [[62, 104, "HI"], [155, 192.5, "MID"], [246, 286, "LOW"]] as [number, number, string][]) {
      s.push(tx(ex, ly, n, 3.1), shade(ex, ky, 23.5), scale(ex, ky, 29, { top: true }), tx(ex - 24.5, ky + 37.5, "−∞", 3.2), tx(ex + 25, ky + 37.5, "+6", 2.8));
    }
    // FX/CUT keys: printed shift plates, bus line, unit label
    const plates = c ? [["CF. HOT CUE", 0], ["BANK A", 0], ["BANK B", 0]] : [["CF. REVERSE", 0], ["CURVE", 1], ["CURVE", 2]];
    FXKX.forEach((x0, i) => {
      const a = c ? 1099 - (FXKX[2 - i] + 42) : x0;   // right unit keeps FX1…FX3 order left → right
      const [t, g] = plates[i] as [string, number];
      s.push(plate(a - 2, 396, a + 44, 406, t, 2.15));
      if (g) { s.push(box(a - 2, 396, a + 44, 406, "#4f4f4f", "none", 0.3), tx(a + 16, 401, t, 2.15, { c: "#c9c9c9" }), curveGlyph(a + 33.5, 401, g === 2)); }
    });
    s.push(c ? ln(670, 370, 923, 370, "#8a8a8a", 0.45) : ln(176, 370, 430, 370, "#8a8a8a", 0.45));
    s.push(c ? tx(670, 359, "• SERATO FX 2", 2.75, { a: "start" }) : tx(357.5, 359, "• SERATO FX 1", 2.75, { a: "start" }));
    s.push(c ? tx(670, 380, "– SCRATCH CUTTER", 2.3, { a: "start" }) : tx(357.5, 380, "– SCRATCH CUTTER", 2.3, { a: "start" }));
    // effect lever housing + labels
    const hx = c ? 653 : 344;
    s.push(box(hx, 422.5, hx + 102, 509, "#030303", "#2c2c2c", 1.6, 0.45), box(hx + 8.5, 432.5, hx + 93.5, 497.5, "#0d0d0d", "#262626", 1.2, 0.35));
    s.push(c ? tx(766, 431, "LOCK", 2.9, { a: "start" }) + tx(766, 442.5, "ON", 2.9, { a: "start" }) + tx(766, 500, "ON", 2.9, { a: "start" })
      : tx(333, 431, "LOCK", 2.9, { a: "end" }) + tx(333, 442.5, "ON", 2.9, { a: "end" }) + tx(333, 500, "ON", 2.9, { a: "end" }));
    // PAD 5-8
    const px = m(236);
    s.push(tx(px, 505, "PAD", 3.0), plate(px - 20, 549, px + 20, 559, "AUTO LOOP", 2.15, true));
    // performance pads: frames + labels
    const P = c ? PADR : PADX;
    ["HOT CUE", "ROLL", "AUTO LOOP", "SAMPLER"].forEach((t, i) => s.push(tx(P[i] + 38.75, 577.5, `• ${t}`, 2.6)));
    ["GATE CUE", "CUE LOOP", "SAVED LOOP", "SCRATCH BANK"].forEach((t, i) => s.push(tx(P[i] + 38.75, 672.5, `•• ${t}`, 2.6)));
    for (const x0 of P) s.push(box(x0, 586, x0 + 77.5, 663.5, "#101010", "#8a8a8a", 1.5, 0.55), box(x0 + 2, 588, x0 + 75.5, 661.5, "#2a2a2a", "#000", 1.2, 0.3));
    // channel fader slot + scale
    const fc = c ? 684.25 : 415.75;
    s.push(box(fc - 4.75, 785, fc + 4.75, 954, "#151515", "#0a0a0a", 0.9, 0.4));
    for (let i = 0; i < 11; i++) {
      const y = 796.5 + i * 14.5, end = i === 0 || i === 10;
      s.push(ln(fc - 42, y, fc - (end ? 30 : 32), y, DARK, end ? 0.6 : 0.42), ln(fc + (end ? 30 : 32), y, fc + 42, y, DARK, end ? 0.6 : 0.42));
    }
  }
  // ---- centre: master / booth / browse / beat / level-depth / shift / mode
  s.push(tx(550, 62.3, "MASTER LEVEL", 3.1), shade(549.3, 100, 23), scale(549.3, 100, 29, { dots: true, big: 60 }), tx(520, 135, "−∞", 3.2), tx(578, 135.7, "+5", 2.6, { a: "start" }),
    tx(585.5, 136.5, "dB", 1.9, { a: "start" }), tx(578.5, 88, "0", 2.6, { a: "start" }), tx(583.5, 89, "dB", 1.9, { a: "start" }));
  s.push(tx(550, 155, "BOOTH LEVEL", 3.1), shade(549.3, 194, 23), scale(549.3, 194, 29, { dots: true }), tx(523, 233, "−∞", 3.2), tx(572, 233, "0", 2.8));
  s.push(plate(458.3, 281.3, 505.7, 290.7, "VIEW", 2.3), plate(593.3, 281.3, 640.7, 290.7, "PREPARE", 2.3), tx(482, 298.5, "··INST. DOUBLES", 2.0, { c: "#bdbdbd" }), tx(617, 298.5, "··INST. DOUBLES", 2.0, { c: "#bdbdbd" }));
  s.push(ln(516.7, 260.7, 583.3, 260.7, "#bdbdbd", 0.45), tx(550, 271.7, "BROWSE", 3.1), plate(535, 280, 565, 289.3, "BACK", 2.3));
  s.push(`<circle cx="${f(X(550))}" cy="${f(Y(321.7))}" r="${f(L(30))}" fill="#000"/><circle cx="${f(X(550))}" cy="${f(Y(321.7))}" r="${f(L(27.8))}" fill="none" stroke="#d6d6d6" stroke-width="${f(L(2.6))}"/>`);
  s.push(tx(548.3, 357.3, "– UTILITY", 2.3, { c: "#bdbdbd" }));
  s.push(ln(516.7, 376, 583.3, 376, "#bdbdbd", 0.45), ln(516.7, 400, 583.3, 400, "#bdbdbd", 0.45), tx(550, 388.3, "BEAT", 3.2));
  s.push(plate(459, 408.3, 505.7, 417.7, "AUTO BPM", 2.3, true), plate(593.3, 408.3, 640, 417.7, "TAP", 2.4, true));
  s.push(tx(550, 427.7, "LEVEL / DEPTH", 3.1), shade(550, 470, 22), scale(550, 470, 28.5, { top: true }), tx(521.7, 503.3, "MIN", 2.5), tx(578.3, 503.3, "MAX", 2.5));
  s.push(box(527.5, 548.75, 571.5, 578.75, "#060606", "#1c1c1c", 1, 0.4), box(527.5, 609.5, 571.5, 639.5, "#060606", "#1c1c1c", 1, 0.4));
  // ---- level meter window
  s.push(box(500, 785, 600.5, 951, "#b50808", "#e03a3a", 1.2, 0.5), box(500, 785, 600.5, 951, "url(#s5-glass)", "none", 1.2));
  s.push(tx(517.5, 794.5, "CH1", 2.4, { c: "#3a0505" }), tx(550, 794.5, "MASTER", 2.4, { c: "#3a0505" }), tx(582.5, 794.5, "CH2", 2.4, { c: "#100000" }));
  ["12", "6", "3", "0", "−3", "−6", "−15"].forEach((v, i) => s.push(tx(531.75, ROWS7[i], v, 2.3, { c: "#200000" }), tx(567, ROWS7[i], v, 2.3, { c: "#200000" })));
  s.push(tx(531.75, 927.5, "dB", 2.1, { c: "#200000" }), tx(567, 927.5, "dB", 2.1, { c: "#200000" }));
  // ---- model / crossfader band
  s.push(tx(226.5, 775, "PERFORMANCE MIXER", 2.75, { c: DARK }), tx(227, 794, "DJM-S5", 7.2, { c: DARK, w: 800 }));
  s.push(box(461, 1075, 638.5, 1084, "#141414", "#0a0a0a", 1, 0.35));
  for (const x of [478.5, 550, 621]) s.push(ln(x, 1036, x, 1047.5, DARK, 0.6), ln(x, 1111, x, 1122.5, DARK, 0.6));
  s.push(`<g clip-path="url(#s5-clip)">`, poly([[405, 1141], [694, 1141], [726, 1170], [373, 1170]], "#0d0f0f"));
  for (const d of [0, 1]) {
    const m = (x: number) => (d ? 1099 - x : x);
    s.push(poly([[m(392), 1141], [m(400), 1141], [m(372), 1170], [m(364), 1170]], RED), poly([[m(424), 1141], [m(431), 1141], [m(402), 1170], [m(395), 1170]], RED));
  }
  s.push(`</g>`, tx(550, 1155.5, "MAGVEL FADER PRO", 3.6, { c: "#e01a1a", w: 800, ls: 0.25 }));
  // ---- headphones
  s.push(tx(823.5, 690, "LEVEL", 2.9, { c: DARK }), phones(861.5, 689), tx(901, 690, "MIX", 2.9, { c: DARK }));
  s.push(shade(823.5, 725, 19), scale(823.5, 725, 24, { c: DARK }), shade(901, 725, 19), scale(901, 725, 24, { top: true, c: DARK }));
  s.push(tx(805, 752.5, "−∞", 2.5, { c: DARK }), tx(838.5, 752.5, "0", 2.5, { c: DARK }), tx(885, 752.5, "CUE", 2.4, { c: DARK }), tx(920, 752.5, "MASTER", 2.4, { c: DARK }));
  s.push(box(822.5, 788, 901.5, 795, "#141414", "#0a0a0a", 0.8, 0.35), ln(830, 771.5, 830, 811, DARK, 0.6), ln(894.5, 771.5, 894.5, 811, DARK, 0.6));

  // ================= front band =================
  s.push(`<path d="M0 ${f(F0)}H${W}V${f(F0 + FH - 6)}L${f(W - 6)} ${f(F0 + FH)}H6L0 ${f(F0 + FH - 6)}Z" fill="url(#s5-front)" stroke="#000" stroke-width=".6"/>`);
  s.push(`<path d="M0 ${f(F0 + 0.4)}H${W}" stroke="#b00a0a" stroke-width=".8"/>`);
  s.push(ftx(215, 138, "MIC", 2.9), ftx(215, 154, "LEVEL", 2.9), fscale(213, 190, 24), ftx(188, 227, "−∞", 2.5), ftx(238, 227, "0", 2.4));
  s.push(ftx(318, 138, "AUX", 2.9), ftx(318, 154, "LEVEL", 2.9), fscale(316, 190, 24), ftx(291, 227, "−∞", 2.5), ftx(341, 227, "0", 2.4));
  s.push(`<rect x="${f(FX(400))}" y="${f(FY(105))}" width="${f(FL(305))}" height="${f(FL(170))}" rx="2" fill="#090909" stroke="#2a2a2a" stroke-width=".5"/>`,
    `<rect x="${f(FX(408))}" y="${f(FY(112))}" width="${f(FL(289))}" height="${f(FL(155))}" rx="1.5" fill="url(#s5-window)" opacity=".9"/>`);
  s.push(ftx(468, 190, "CROSSFADER", 2.8, { a: "middle" }), ftx(632, 190, "FEELING ADJUST", 2.8), ftx(522, 226, "LIGHT", 2.2), ftx(574, 226, "HEAVY", 2.2));
  for (const a of [-120, -90, -60, 60, 90, 120]) s.push(`<circle cx="${f(FX(545) + Math.cos(rad(a)) * FL(30))}" cy="${f(FY(190) + Math.sin(rad(a)) * FL(30))}" r=".4" fill="${INK}"/>`);
  s.push(fscale(545, 190, 24));
  s.push(ftx(822, 145, "PHONES", 2.9), `<circle cx="${f(FX(785))}" cy="${f(FY(190))}" r="${f(FL(13))}" fill="#0a0a0a" stroke="#3a3a3a" stroke-width=".4"/><circle cx="${f(FX(785))}" cy="${f(FY(190))}" r="${f(FL(6.5))}" fill="#000" stroke="#555" stroke-width=".3"/>`,
    `<path d="M${f(FX(805))} ${f(FY(190))}H${f(FX(838))}" stroke="#bdbdbd" stroke-width=".45"/>`,
    `<circle cx="${f(FX(860))}" cy="${f(FY(190))}" r="${f(FL(17))}" fill="#0a0a0a" stroke="#333" stroke-width=".4"/><circle cx="${f(FX(860))}" cy="${f(FY(190))}" r="${f(FL(13))}" fill="none" stroke="url(#s5-gold)" stroke-width="${f(FL(4.5))}"/><circle cx="${f(FX(860))}" cy="${f(FY(190))}" r="${f(FL(8))}" fill="#000"/>`);
  return s.join("");
}
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "black" | "spun";
type KnobP = { cx: number; cy: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string; centre?: number; at?: number };
/** Knurled knob at millimetre centre (cx, cy), body radius r mm; the printed scale is panel artwork. `centre`/`at`: the
 *  printed value at a fraction of travel (pointer split piecewise-linearly around it). */
function Kn({ cx, cy, r, fin = "black", centre, at = 0.5, ...p }: KnobP) {
  const spun = fin === "spun", tr = r * 0.86, teeth = Math.max(14, Math.round((2 * Math.PI * tr) / 1.15));
  const dead = p.disabled || !p.onChange;
  let q: Omit<KnobP, "cx" | "cy" | "r" | "fin" | "centre" | "at"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? at * (v - lo) / (c - lo) : at + (1 - at) * (v - c) / (hi - c));
    const inv = (u: number) => (u < at ? lo + (u / at) * (c - lo) : c + ((u - at) / (1 - at)) * (hi - c));
    q = { ...p, value: Math.max(0, m(p.value)), min: 0, max: 1, def: m(p.def), floor: undefined, format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  const lo0 = q.floor ?? q.min, ang = -135 + ((clampN(q.value, lo0, q.max) - lo0) / (q.max - lo0)) * 270;
  return (
    <>
      <SKnob x={cx} y={cy} r={r} {...q} tick="none" skirt="url(#s5-skirt)" face={spun ? "url(#s5-spun)" : "url(#s5-kb)"} ring="#1a1a1a" capFill={spun ? "url(#s5-spun)" : "url(#s5-kb)"}
        capScale={0.02} pointer="none" />
      <circle cx={cx} cy={cy} r={tr} fill="none" stroke="#000" strokeWidth={r * 0.12} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`}
        opacity={dead ? 0.35 : 0.6} style={{ pointerEvents: "none" }} />
      <path d={`M${f(cx)} ${f(cy - r * (spun ? 0.15 : 0.05))}V${f(cy - r * (spun ? 0.72 : 1.04))}`} transform={`rotate(${f(ang)} ${f(cx)} ${f(cy)})`} stroke={spun ? "#1a1a1a" : "#f6f6f6"}
        strokeWidth={r * (spun ? 0.11 : 0.13)} strokeLinecap="round" style={{ pointerEvents: "none" }} />
    </>
  );
}
const TK = ({ x, y, r, ...p }: Omit<KnobP, "cx" | "cy" | "r"> & { x: number; y: number; r: number }) => <Kn cx={X(x)} cy={Y(y)} r={L(r)} {...p} />;
const FKn = ({ x, y, r, ...p }: Omit<KnobP, "cx" | "cy" | "r"> & { x: number; y: number; r: number }) => <Kn cx={FX(x)} cy={FY(y)} r={FL(r)} {...p} />;
const key = (x0: number, y0: number, x1: number, y1: number, rx = 1.0) => ({ x: X(x0), y: Y(y0), w: L(x1 - x0), h: L(y1 - y0), rx });
const GKEY = { fill: "#2c2c2c", ring: "#121212", ringWidth: 0.6, textColor: "#efefef" };
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
const Blink = ({ on }: { on: boolean }) => (on ? <animate attributeName="opacity" values="1;0.12" dur="0.9s" calcMode="discrete" repeatCount="indefinite" /> : null);

/** LED column (7 LEDs: +12 … −15 dB, 0 dB = −12 dBFS). In Utility mode `ov` overrides which LEDs light / blink. */
function Leds({ x, peak, label, ov }: { x: number; peak: number; label: string; ov?: { on: boolean[]; blink: boolean } | null }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const sc = [12, 6, 3, 0, -3, -6, -15];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {sc.map((v, i) => {
        const on = ov ? ov.on[i] : db >= v - 12;
        const col = i === 0 ? "#ff2a1a" : i <= 3 ? "#ffc21f" : "#35f01e";
        const off = i === 0 ? "#6a0a08" : i <= 3 ? "#6a3a08" : "#3a4a08";
        return <rect key={v} x={X(x) - 0.47} y={Y(ROWS7[i]) - 1.4} width={0.94} height={2.8} rx={0.2} fill={on ? col : off}>{ov?.blink && on ? <Blink on /> : null}</rect>;
      })}
    </g>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const dim = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, m = (x: number) => Math.round(26 + (x - 26) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
};

// --- beat FX: the Serato FX slots map onto the engine's beat FX types -------------------------------------------------
const BEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const REV_PCT = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const beatTxt = (b: number) => (b >= 1 ? String(b) : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
type FxDef = { id: number; min: number; max: number; pct?: boolean };
const FXT: Record<string, FxDef> = {
  ECHO: { id: 1, min: 1 / 32, max: 16 }, DELAY: { id: 0, min: 1 / 32, max: 4 }, "PING PONG": { id: 2, min: 1 / 16, max: 16 }, SPIRAL: { id: 3, min: 1 / 16, max: 16 },
  HELIX: { id: 15, min: 1 / 16, max: 16 }, REVERB: { id: 4, min: 0, max: 0, pct: true }, SHIMMER: { id: 5, min: 0, max: 0, pct: true }, "VINYL BRAKE": { id: 14, min: 1 / 16, max: 16 },
  FLANGER: { id: 6, min: 1 / 16, max: 16 }, PHASER: { id: 7, min: 1 / 16, max: 16 }, TRANS: { id: 10, min: 1 / 16, max: 16 }, ROLL: { id: 11, min: 1 / 16, max: 16 },
};
/** FX slot assignment per BANK (A, B) × Serato FX unit (1 = left keys / CH 1 lever, 2 = right keys / CH 2 lever) × FX1–FX3. */
const BANKS: string[][][] = [
  [["ECHO", "REVERB", "FLANGER"], ["DELAY", "PHASER", "VINYL BRAKE"]],
  [["PING PONG", "SPIRAL", "HELIX"], ["SHIMMER", "TRANS", "ROLL"]],
];
const fxValues = (name: string | null) => { const d = name ? FXT[name] : null; return !d ? BEATS : d.pct ? REV_PCT : BEATS.filter((b) => b >= d.min - 1e-9 && b <= d.max + 1e-9); };
/** Sub-parameter controls the unit has no keys for: held at the engine defaults on both FX units. */
const FX_SUB_DEF: Record<string, number> = { beat_fx_param: -1, beat_fx_hpf: 0, beat_fx_swing: 0, beat_fx_rate: -1, beat_fx_mod_depth: -1, beat_fx_mute: -1, beat_fx_shape: -1, beat_fx_cue: 0,
  beat_fx_freeze: 0, beat_fx_polarity: 0, beat_fx_lpf: 0, beat_fx_fine: -1, beat_fx_scale: 0, beat_fx_pitch: 0, beat_fx_pattern: 4369, beat_fx_unit_bpm: 0, beat_fx_tempo_deck: -1 };
const fxTime = (name: string | null, val: number) => (name && FXT[name]?.pct ? val / 100 : val);
/** Scratch Cutter: the six cutting patterns run on the engine's TRANS (rhythmic cut) effect at these multiples of the BEAT value. */
const CUT_MUL = [1, 0.5, 2, 2 / 3, 0.25, 4];
const CUT_NAME = ["straight", "double", "half", "triplet", "quad", "long"];
const CUT_BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1];

// --- pad modes ---------------------------------------------------------------------------------------------------------
type Mode = "hotcue" | "roll" | "autoloop" | "sampler" | "gatecue" | "cueloop" | "savedloop" | "scratchbank" | "pitchplay" | "slicer" | "savedflip" | "transport"
  | "user1" | "user2" | "user3" | "user4";
const ONCE: Mode[] = ["hotcue", "roll", "autoloop", "sampler"];
const TWICE: Mode[] = ["gatecue", "cueloop", "savedloop", "scratchbank"];
const SONCE: Mode[] = ["pitchplay", "slicer", "savedflip", "transport"];
const STWICE: Mode[] = ["user1", "user2", "user3", "user4"];
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", roll: "ROLL", autoloop: "AUTO LOOP", sampler: "SAMPLER", gatecue: "GATE CUE", cueloop: "CUE LOOP",
  savedloop: "SAVED LOOP", scratchbank: "SCRATCH BANK", pitchplay: "PITCH PLAY", slicer: "SLICER LOOP", savedflip: "SAVED FLIP", transport: "TRANSPORT",
  user1: "USER 1", user2: "USER 2", user3: "USER 3", user4: "USER 4" };
const NOPAD: Partial<Record<Mode, string>> = {
  sampler: "DJ-software sampler slots — SUBMOTIF has no sample player",
  scratchbank: "Serato Scratch Bank slots (no SUBMOTIF equivalent)",
  savedflip: "Serato Flip recordings (no SUBMOTIF equivalent)",
  user1: "User mode pads send MIDI to DJ software (MIDI output)", user2: "User mode pads send MIDI to DJ software (MIDI output)",
  user3: "User mode pads send MIDI to DJ software (MIDI output)", user4: "User mode pads send MIDI to DJ software (MIDI output)",
};
const MODE_COL: Record<string, string> = { hotcue: "#ff4b3a", gatecue: "#ff4b3a", roll: "#ff9330", cueloop: "#ff9330", autoloop: "#2f8cff", savedloop: "#2f8cff",
  pitchplay: "#b05cff", slicer: "#40e0d0", transport: "#e8e8e8" };
const HC = ["#ff4b3a", "#ff9330", "#2f8cff", "#ffd640", "#3fdc5c", "#d070ff", "#2fe0ea", "#8b7bff"];
const ROLL_B = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const AUTO_B = [2, 4, 8, 16, 1 / 8, 1 / 4, 1 / 2, 1];
const PITCH = [0, 1, 2, 3, -4, -3, -2, -1];
const SLICE_BEATS = 8;
const TRANSPORT_FN = ["pitch bend −", "pitch bend +", "pitch nudge − (SHIFT: reset)", "pitch nudge + (SHIFT: reset)", "key lock", "sync (SHIFT: off)", "temp cue (SHIFT: previous track)", "play/pause (SHIFT: stutter)"];
type Notify = (m: string, k?: any) => void;

type SLoop = { id: string; a: number; b: number };

/** One deck's Performance Pad section (4 pads × PAD 5-8 bank) driven through the transport API. */
function useDeck(c: number, d: DeckView | undefined, live: boolean, shift: boolean, unshift: () => void, notify: Notify, set: S) {
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then((x) => setDetail(x ?? null)).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); }, [d?.asset_id]);
  const [mode, setMode] = useState<Mode>("hotcue");
  const [bank, setBank] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const ownSlip = useRef(false);
  const gateHold = useRef(false);
  const cueSampler = useRef(false);
  const [cueLoopPad, setCueLoopPad] = useState<number | null>(null);
  const [autoPad, setAutoPad] = useState<number | null>(null);
  const [ppCue, setPpCue] = useState(-1);
  const [sliceStart, setSliceStart] = useState<number | null>(null);
  const lastHot = useRef<number | null>(null);
  const autoBeats = 4;
  const skey = `s5.savedloops.${d?.asset_id ?? ""}`;
  // pad → library cue id of its saved loop (the loop itself is a memory loop in the library, so it stays with the track)
  const [slotIds, setSlotIds] = useState<(string | null)[]>(Array(8).fill(null));
  useEffect(() => { try { const j = JSON.parse(localStorage.getItem(skey) ?? "null"); setSlotIds(Array.isArray(j) && j.length === 8 ? j.map((x) => (typeof x === "string" ? x : null)) : Array(8).fill(null)); } catch { setSlotIds(Array(8).fill(null)); } }, [skey]);
  useEffect(() => { lastHot.current = null; }, [d?.asset_id]);
  const has = live && !!d?.has_track;
  const sr = detail?.sample_rate ?? (d && d.position_s > 0 ? d.position_frames / d.position_s : 44100);
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? null;
  const pos = d?.position_frames ?? 0;
  const snap = (fr: number) => { if (!g?.beats?.length) return fr; let b = g.beats[0]; for (const x of g.beats) if (Math.abs(x - fr) < Math.abs(b - fr)) b = x; return b; };
  const run = async (...cmds: TransportCmd[]) => { try { for (const x of cmds) await api.transport(c, x); } catch (e) { notify(errText(e), "err"); } };
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((q) => q.hotcue_slot === i));
  const loopA = (d?.loop_start_s ?? 0) * sr, loopB = (d?.loop_end_s ?? 0) * sr;
  const loopOn = !!d?.loop_active;
  // Saved loops = the track's memory loops in the library. Each pad keeps its loop; loops without a pad (e.g. stored on
  // another unit) fill the free pads in track order.
  const memLoops = cues.filter((q) => q.role === "memory" && q.loop_end_frame != null);
  const saved: (SLoop | null)[] = slotIds.map((id) => { const q = id ? memLoops.find((x) => x.id === id) : undefined; return q ? { id: q.id, a: q.frame, b: q.loop_end_frame! } : null; });
  for (const q of memLoops.filter((x) => !slotIds.includes(x.id))) { const k = saved.indexOf(null); if (k < 0) break; saved[k] = { id: q.id, a: q.frame, b: q.loop_end_frame! }; }
  /** Store loop a…b (source frames) on pad k: a memory loop in the library; a changed loop replaces the pad's old one. */
  const storeSlot = async (k: number, a: number, b: number) => {
    const id = d?.asset_id;
    if (!id) return;
    const old = saved[k];
    try {
      const q = await api.addMemoryCue(id, a, b);
      if (old && old.id !== q.id && !saved.some((x, j) => j !== k && x?.id === old.id)) await api.deleteCue(old.id);
      const nx = saved.map((x) => x?.id ?? null); nx[k] = q.id;
      setSlotIds(nx); localStorage.setItem(skey, JSON.stringify(nx)); reload();
    } catch (e) { notify(errText(e), "err"); }
  };
  const near = (s: SLoop) => loopOn && Math.abs(s.a - loopA) < sr * 0.02 && Math.abs(s.b - loopB) < sr * 0.02;
  const play = (): TransportCmd => ({ action: "play", quantize: false });

  const changeMode = (m: Mode) => {
    if (mode === "slicer" && m !== "slicer" && has) run({ action: "loop_exit" });
    setMode(m); setActive(null);
    if (m === "slicer") {
      if (!fpb || !has) { setSliceStart(null); if (has) notify("Slicer Loop needs a track with a beat grid", "warn"); return; }
      const st = snap(pos); setSliceStart(st); run({ action: "loop_set", start: st, end: st + SLICE_BEATS * fpb });
    }
  };
  /** MODE + pad p (0…3): once / twice / SHIFT once / SHIFT twice (manual p. 46). */
  const pickMode = (p: number, sh: boolean) => {
    if (sh) changeMode(mode === SONCE[p] ? STWICE[p] : SONCE[p]);
    else changeMode(mode === ONCE[p] ? TWICE[p] : mode === TWICE[p] ? ONCE[p] : ONCE[p]);
  };
  /** Call hot cue q from pad i. Playing: slip jump (with SLIP on, release returns to where the track would have been;
   *  without SLIP a plain jump). Paused: jump and play. A hot cue that carries a loop end (hot loop) starts that loop. */
  const callHot = (q: CueInfo, i: number) => {
    lastHot.current = q.frame; if (q.loop_end_frame != null) run({ action: "loop_set", start: q.frame, end: q.loop_end_frame }, { action: "seek", frame: q.frame }, ...(d?.playing ? [] : [play()]));
    else if (d?.playing) { setActive(i); run({ action: "slip_jump", frame: q.frame, hold: true }); }
    else run({ action: "seek", frame: q.frame }, play());
  };
  const setHot = async (i: number) => { if (!d?.asset_id) return; const fr = snap(pos); try { await api.setHotcue(d.asset_id, i, fr); lastHot.current = fr; reload(); } catch (e) { notify(errText(e), "err"); } };
  const padDown = async (p: number) => {
    if (!has) return;
    const i = bank * 4 + p, q = hot[i];
    switch (mode) {
      case "hotcue":
        if (shift && q) { unshift(); try { await api.deleteCue(q.id); reload(); } catch (e) { notify(errText(e), "err"); } }
        else if (q) callHot(q, i); else setHot(i);
        return;
      case "gatecue":
        if (!q) { setHot(i); return; }
        gateHold.current = shift; if (shift) unshift();
        setActive(i); lastHot.current = q.frame; run({ action: "seek", frame: q.frame }, play());
        return;
      case "pitchplay": {
        if (shift) { unshift(); if (q) setPpCue(i); return; }
        set("key_shift", c, PITCH[i]);
        const tq = hot[ppCue] ?? hot.find(Boolean);
        if (tq) run({ action: "seek", frame: tq.frame }, play());
        return;
      }
      case "roll": case "slicer": {
        if (mode === "slicer" && (!fpb || sliceStart == null)) { notify("Slicer Loop needs a track with a beat grid", "warn"); return; }
        ownSlip.current = !d?.slip;
        setActive(i);
        const pre: TransportCmd[] = ownSlip.current ? [{ action: "slip", on: true }] : [];
        if (mode === "roll") run(...pre, { action: "loop", beats: ROLL_B[i] });
        else { const sec = (SLICE_BEATS * fpb!) / 8, a = sliceStart! + i * sec; run(...pre, { action: "loop_set", start: a, end: a + sec }); }
        return;
      }
      case "savedloop": {
        const s = saved[i];
        if (shift && s) { unshift(); run({ action: "loop_set", start: s.a, end: s.b }, { action: "seek", frame: s.a }); }
        else if (s) run(near(s) ? { action: "loop_exit" } : { action: "loop_set", start: s.a, end: s.b });
        else if (loopOn) storeSlot(i, loopA, loopB);
        else notify("Saved Loop: start a loop first, then press a pad to save it", "info");
        return;
      }
      case "cueloop":
        if (shift && q) { unshift(); run({ action: "seek", frame: q.frame }, ...(d?.playing ? [] : [play()])); return; }
        if (cueLoopPad === i && loopOn) { setCueLoopPad(null); run({ action: "loop_exit" }); return; }
        setCueLoopPad(i);
        if (q) { lastHot.current = q.frame; run({ action: "seek", frame: q.frame }, { action: "loop", beats: autoBeats }); }
        else { await setHot(i); run({ action: "loop", beats: autoBeats }); }
        return;
      case "autoloop":
        if (autoPad === i && loopOn) { setAutoPad(null); run({ action: "loop_exit" }); return; }
        setAutoPad(i); run({ action: "loop", beats: AUTO_B[i] });
        return;
      case "transport":
        if (i === 0 || i === 1) { setActive(i); run({ action: "nudge", amount: i ? 0.04 : -0.04 }); }
        else if (i === 2 || i === 3) { if (shift) { unshift(); run({ action: "rate", rate: 1 }); } else run({ action: "rate", rate: clampN((d?.rate ?? 1) + (i === 3 ? 0.001 : -0.001), 0.25, 3) }); }
        else if (i === 4) { if (shift) { unshift(); notify(NA("Serato DVS playback modes (INT / REL / ABS)"), "warn"); } else run({ action: "keylock", on: !d?.keylock }); }
        else if (i === 5) { if (shift) unshift(); run({ action: "sync", on: !shift }); }
        else if (i === 6) {
          if (shift) {
            unshift();
            if ((d?.position_s ?? 0) > 1) run({ action: "seek", frame: 0 });
            else { try { const l = (await api.listTracks("")) ?? []; const k = l.findIndex((x) => x.id === d?.asset_id); if (k > 0) await api.loadDeck(c, l[k - 1].id); } catch (e) { notify(errText(e), "err"); } }
          } else { setActive(6); cueSampler.current = false; run({ action: "cue_down" }); }
        } else if (i === 7) {
          if (shift) { unshift(); run({ action: "seek", frame: (d?.cue_s ?? 0) * sr }, play()); }
          else if (active === 6) { cueSampler.current = true; run(play()); }
          else run(d?.playing ? { action: "pause" } : play());
        }
        return;
      default:
    }
  };
  const padUp = (p: number) => {
    const i = bank * 4 + p;
    if (active !== i) return;
    setActive(null);
    const post: TransportCmd[] = ownSlip.current ? [{ action: "slip", on: false }] : [];
    if (mode === "roll") run({ action: "loop_exit" }, ...post);
    else if (mode === "slicer") run({ action: "loop_exit" }, ...post, ...(sliceStart != null && fpb ? [{ action: "loop_set", start: sliceStart, end: sliceStart + SLICE_BEATS * fpb } as TransportCmd] : []));
    else if (mode === "hotcue") run({ action: "slip_jump", frame: 0, hold: false });
    else if (mode === "gatecue") { if (!gateHold.current) run({ action: "pause" }); }
    else if (mode === "transport") { if (i < 2) run({ action: "nudge", amount: 0 }); if (i === 6 && !cueSampler.current) run({ action: "cue_up" }); }
  };
  const padView = (p: number): { fill: string; lit: boolean; title: string; dead?: string } => {
    const i = bank * 4 + p, q = hot[i], on = active === i, m = mode;
    if (NOPAD[m]) return { fill: "#262626", lit: false, title: "", dead: NOPAD[m] };
    const mc = MODE_COL[m] ?? "#888888";
    switch (m) {
      case "hotcue": case "gatecue": case "cueloop": return { fill: q ? (on || (m === "cueloop" && cueLoopPad === i && loopOn) ? "#ffffff" : HC[i]) : dim(mc, 0.18), lit: !!q,
        title: `${MODE_NAME[m]} ${i + 1}: ${q ? (m === "hotcue" ? "call (SHIFT+pad deletes)" : m === "gatecue" ? "plays while held (SHIFT+pad: keeps playing)" : "loop from this cue (again: cancel; SHIFT: back to loop in)") : "set at the playhead"}` };
      case "pitchplay": { const st = PITCH[i]; return { fill: st === 0 ? "#f0e8ff" : dim("#b05cff", 0.45 + Math.min(1, Math.abs(st) / 4) * 0.55), lit: true,
        title: `Pitch Play ${st > 0 ? "+" : ""}${st} semitones from hot cue ${ppCue >= 0 ? ppCue + 1 : "(first set)"}; SHIFT+pad selects the hot cue` }; }
      case "roll": case "autoloop": { const b = m === "roll" ? ROLL_B[i] : AUTO_B[i], act = on || (m === "autoloop" && autoPad === i && loopOn);
        return { fill: act ? "#ffffff" : dim(mc, 0.55), lit: true, title: `${MODE_NAME[m]} ${beatTxt(b)} beat${b > 1 ? "s" : ""}${m === "autoloop" ? " (press again: cancel)" : " (while held)"}` }; }
      case "savedloop": { const s = saved[i]; return { fill: s ? (near(s) ? "#ffffff" : "#2f6bff") : dim(mc, 0.18), lit: !!s, title: s ? `Saved loop ${i + 1}: activate / cancel (SHIFT: play from loop start)` : `Saved loop ${i + 1}: empty — press during a loop to save it` }; }
      case "slicer": { const sec = fpb ? (SLICE_BEATS * fpb) / 8 : 0, cur = sliceStart != null && sec ? Math.floor((pos - sliceStart) / sec) : -1;
        return { fill: on ? "#ffffff" : cur === i ? "#40e0d0" : dim("#40e0d0", 0.4), lit: true, title: `Slicer section ${i + 1} of ${SLICE_BEATS} beats (while held)` }; }
      case "transport": { const lit = i === 4 ? !!d?.keylock : i === 5 ? !!d?.sync : i === 7 ? !!d?.playing : on;
        return { fill: lit ? ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffb000", "#2f8cff", "#ff9330", "#3fdc5c"][i] : "#4a4a4a", lit, title: `Transport: ${TRANSPORT_FN[i]}` }; }
    }
    return { fill: "#262626", lit: false, title: "" };
  };
  /** SHIFT + PAD 5-8: Auto Beat Loop on / off. */
  const shiftLoop = () => { if (!has) return; run(loopOn ? { action: "loop_exit" } : { action: "loop", beats: autoBeats }); };
  return { detail, has, sr, mode, bank, setBank, pickMode, padDown, padUp, padView, shiftLoop, loopOn, lastHot, hot };
}

/** BROWSE rotary encoder: turn (drag / wheel / arrows) steps, click / Enter pushes, hold ≥ 1 s = long press (Utility). */
function Encoder({ cx, cy, r, aria, onStep, onPush, onLong, title }: { cx: number; cy: number; r: number; aria: string; onStep: (d: number) => void; onPush: () => void; onLong: () => void; title: string }) {
  const [ang, setAng] = useState(0);
  const drag = useRef<{ y: number; moved: boolean; long: boolean; t: number } | null>(null);
  const kt = useRef<{ t: number; long: boolean } | null>(null);
  const step = (d: number) => { setAng((a) => a + d * 15); onStep(d); };
  const tr = r * 0.86, teeth = Math.round((2 * Math.PI * tr) / 1.15);
  const startHold = (onFire: () => void) => window.setTimeout(onFire, 1000);
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={title} className="s-knob" style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => {
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ }
        const s = { y: e.clientY, moved: false, long: false, t: 0 };
        s.t = startHold(() => { if (!s.moved) { s.long = true; onLong(); } });
        drag.current = s;
      }}
      onPointerMove={(e) => { const s = drag.current; if (!s) return; const dy = e.clientY - s.y; if (Math.abs(dy) >= 9) { step(dy > 0 ? 1 : -1); s.y = e.clientY; s.moved = true; window.clearTimeout(s.t); } }}
      onPointerUp={() => { const s = drag.current; drag.current = null; if (!s) return; window.clearTimeout(s.t); if (!s.moved && !s.long) onPush(); }}
      onPointerCancel={() => { if (drag.current) window.clearTimeout(drag.current.t); drag.current = null; }}
      onWheel={(e) => step(e.deltaY > 0 ? 1 : -1)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { step(1); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) { const k = { t: 0, long: false }; k.t = startHold(() => { k.long = true; onLong(); }); kt.current = k; e.preventDefault(); }
      }}
      onKeyUp={(e) => { if (e.key === "Enter" || e.key === " ") { const k = kt.current; kt.current = null; if (!k) return; window.clearTimeout(k.t); if (!k.long) onPush(); } }}>
      <title>{title}</title>
      <circle cx={cx} cy={cy} r={r} fill="url(#s5-skirt)" stroke="#2a2a2a" strokeWidth={0.6} />
      <circle cx={cx} cy={cy} r={tr} fill="none" stroke="#000" strokeWidth={r * 0.12} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={0.6}
        transform={`rotate(${ang} ${cx} ${cy})`} />
      <circle cx={cx} cy={cy} r={r * 0.72} fill="url(#s5-kb)" stroke="#08090a" strokeWidth={0.8} />
    </g>
  );
}

type Pad = "off" | "lock" | "mom";
/** Effect lever: up = LOCK ON (stays), centre = off, down = ON while held (springs back). Housing x0 in px. */
function Lever({ hx, state, onSet, aria, title, live }: { hx: number; state: Pad; onSet: (s: Pad) => void; aria: string; title: string; live: boolean }) {
  const dy = state === "lock" ? -L(10) : state === "mom" ? L(10) : 0;
  return (
    <g role="slider" tabIndex={live ? 0 : -1} aria-label={aria} aria-disabled={!live} aria-valuetext={state === "lock" ? "LOCK ON" : state === "mom" ? "ON" : "off"} aria-valuemin={-1} aria-valuemax={1}
      aria-valuenow={state === "lock" ? 1 : state === "mom" ? -1 : 0} style={{ cursor: live ? "pointer" : "not-allowed", touchAction: "none" }}
      onKeyDown={(e) => {
        if (!live) return;
        if (e.key === "ArrowUp") { onSet(state === "lock" ? "off" : "lock"); e.preventDefault(); }
        if (e.key === "ArrowDown" && !e.repeat) { onSet("mom"); e.preventDefault(); }
      }}
      onKeyUp={(e) => { if (live && e.key === "ArrowDown" && state === "mom") onSet("off"); }}>
      <title>{title}</title>
      <rect x={X(hx + 11)} y={Y(452) + dy} width={L(80)} height={L(31)} rx={1.2} fill="url(#s5-lever)" stroke="#000" strokeWidth={0.3} />
      <rect x={X(hx + 18.5)} y={Y(462.5) + dy} width={L(65)} height={L(9)} rx={0.5} fill="url(#s5-bar)" stroke="#2a2a2a" strokeWidth={0.25} />
      <rect x={X(hx)} y={Y(422.5)} width={L(102)} height={L(43)} fill="transparent" onClick={live ? () => onSet(state === "lock" ? "off" : "lock") : undefined} />
      <rect x={X(hx)} y={Y(465.5)} width={L(102)} height={L(43.5)} fill="transparent"
        onPointerDown={live ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } onSet("mom"); } : undefined}
        onPointerUp={live ? () => onSet("off") : undefined} onPointerCancel={live ? () => onSet("off") : undefined} />
    </g>
  );
}

const crossGains = (x: number, curve: number) => {
  const tt = (x + 1) / 2;
  if (curve === 1) return [tt <= 0.96 ? 1 : (1 - tt) / 0.04, tt >= 0.04 ? 1 : tt / 0.04];
  if (curve === 2) return [Math.min(1, 2 * (1 - tt)), Math.min(1, 2 * tt)];
  return [Math.cos((tt * Math.PI) / 2), Math.sin((tt * Math.PI) / 2)];
};

// --- Utility settings (manual p. 64–75), shown on the level indicators ------------------------------------------------
type Util = { xfCurve: number; cfhc: number; chRev: number; chCurve: number; phones: number; boothTerm: number; boothOut: number; limiter: number; mOut: number };
const U_DEF: Util = { xfCurve: 4, cfhc: 1, chRev: 1, chCurve: 4, phones: 0, boothTerm: 1, boothOut: 0, limiter: 0, mOut: 0 };
const U_KEY = "s5.utility";
type Item = { name: string; k?: keyof Util; num?: [number, number]; opts?: [string, string]; fixed?: number; dead?: string; reset?: boolean };
/** Item order = indicator code (CH1 LED = group, MASTER LED = position). Two-choice values: first option = upper 4 LEDs of CH2. */
const ITEMS: Item[] = [
  { name: "CROSSFADER CURVE", k: "xfCurve", num: [1, 7] },
  { name: "CROSSFADER HOT CUE threshold", k: "cfhc", num: [1, 4] },
  { name: "CH FADER REVERSE", k: "chRev", opts: ["ON", "OFF"] },
  { name: "CH FADER CURVE", k: "chCurve", num: [1, 7] },
  { name: "AUX INPUT LEVEL", opts: ["12 dB", "0 dB"], fixed: 1, dead: "AUX input" },
  { name: "MIC LOW CUT", opts: ["ON", "OFF"], fixed: 0, dead: "microphone input" },
  { name: "MIC TO BOOTH", opts: ["ON", "OFF"], fixed: 0, dead: "microphone input" },
  { name: "MIC LIMITER", opts: ["ON", "OFF"], fixed: 0, dead: "microphone input" },
  { name: "PHONES OUT", k: "phones", opts: ["STEREO", "MONO SPLIT"] },
  { name: "BOOTH/MASTER2 terminal setting", k: "boothTerm", opts: ["MASTER", "BOOTH"] },
  { name: "MASTER LIMITER", k: "limiter", opts: ["ON", "OFF"] },
  { name: "MASTER OUT", k: "mOut", opts: ["STEREO", "MONO"] },
  { name: "BOOTH OUT", k: "boothOut", opts: ["STEREO", "MONO"] },
  { name: "PC UTILITY", opts: ["ON", "OFF"], fixed: 0, dead: "unit setting with no SUBMOTIF equivalent (Setting Utility auto-launch)" },
  { name: "FACTORY RESET", opts: ["RESET", "CANCEL"], fixed: 1, reset: true },
];
const xfEngine = (u: number) => (u <= 2 ? 1 : u <= 5 ? 2 : 0);   // 1–2 steep (sharp cut), 3–5 medium (full at centre), 6–7 gradual (constant power)
const fcEngine = (u: number) => (u <= 2 ? 2 : u <= 5 ? 0 : 1);   // 1–2 steep (fast start), 3–5 linear, 6–7 gradual (slow start)

export function DjmS5Unit({ n, v, set, t, profile }: MixerProps) {
  const app = useApp();
  const notify: Notify = (m, k) => app?.notify?.(m, k);
  const live = (c: number) => c < n;
  const decks = t?.decks ?? [];
  const ready = !!t?.controls;

  // ---- SHIFT / MODE (latching: lit until the next shifted / mode action, or pressed again) ----
  const [shift, setShift] = useState(false);
  const unshift = () => setShift(false);
  const [modeArm, setModeArm] = useState(false);

  // ---- Utility settings ----
  const [U, setU] = useState<Util>(() => { try { return { ...U_DEF, ...JSON.parse(localStorage.getItem(U_KEY) ?? "{}") }; } catch { return U_DEF; } });
  const saveU = (u: Util) => { setU(u); localStorage.setItem(U_KEY, JSON.stringify(u)); };
  const [ut, setUt] = useState<{ open: boolean; item: number; edit: boolean; prev: Util | null; reset: number }>({ open: false, item: 0, edit: false, prev: null, reset: 1 });
  const itemVal = (it: Item) => (it.reset ? ut.reset : it.k ? U[it.k] : it.fixed ?? 0);
  const utStep = (d: number) => {
    if (!ut.edit) { setUt((s) => ({ ...s, item: clampN(s.item + d, 0, ITEMS.length - 1) })); return; }
    const it = ITEMS[ut.item];
    if (it.dead) { notify(NA(it.dead), "warn"); return; }
    if (it.reset) { setUt((s) => ({ ...s, reset: s.reset ? 0 : 1 })); return; }
    if (!it.k) return;
    const nv = it.num ? clampN(U[it.k] + d, it.num[0], it.num[1]) : U[it.k] ? 0 : 1;
    setU({ ...U, [it.k]: nv });   // reflected immediately, saved on confirm
  };
  const utSelect = () => {
    if (!ut.edit) { setUt((s) => ({ ...s, edit: true, prev: U, reset: 1 })); return; }
    const it = ITEMS[ut.item];
    if (it.reset && ut.reset === 0) { saveU(U_DEF); notify("DJM-S5 Utility: factory settings restored", "info"); }
    else saveU(U);
    setUt((s) => ({ ...s, edit: false, prev: null }));
  };
  const utLong = () => {
    if (!ut.open) { setUt({ open: true, item: 0, edit: false, prev: null, reset: 1 }); return; }
    if (ut.edit) { if (ut.prev) setU(ut.prev); setUt((s) => ({ ...s, edit: false, prev: null })); return; }
    setUt((s) => ({ ...s, open: false }));
  };
  const curItem = ITEMS[ut.item];
  const utText = `UTILITY: ${curItem.name} = ${curItem.num ? itemVal(curItem) : curItem.opts![itemVal(curItem)]}${ut.edit ? " (changing)" : ""}${curItem.dead ? ` — ${NA(curItem.dead)}` : ""}`;
  const ovCh1 = ut.open ? { on: [0, 1, 2, 3, 4, 5, 6].map((r) => r === Math.floor(ut.item / 7)), blink: !ut.edit } : null;
  const ovMst = ut.open ? { on: [0, 1, 2, 3, 4, 5, 6].map((r) => r === ut.item % 7), blink: !ut.edit } : null;
  const ovCh2 = ut.open ? (() => {
    const it = curItem, val = itemVal(it);
    const on = it.num ? [0, 1, 2, 3, 4, 5, 6].map((r) => 6 - r < val) : [0, 1, 2, 3, 4, 5, 6].map((r) => (val === 0 ? r < 4 : r >= 4));
    return { on, blink: ut.edit };
  })() : null;

  // ---- crossfader reverse / curve / hot cue, channel-fader reverse ----
  const a0 = v("xf_assign", 0, 0), a1 = v("xf_assign", 1, 0);
  // No assign switches on the S5: CH 1 is on side A and CH 2 on side B (CF.REVERSE swaps them).
  useEffect(() => {
    if (!ready) return;
    if (n > 0 && a0 === 0) set("xf_assign", 0, a1 === 1 ? 2 : 1);
    if (n > 1 && a1 === 0) set("xf_assign", 1, a0 === 2 ? 1 : 2);
  }, [ready, n, a0, a1]);
  const xfRev = a0 === 2 && (n < 2 || a1 === 1);
  const toggleXfRev = () => { if (n > 0) set("xf_assign", 0, xfRev ? 1 : 2); if (n > 1) set("xf_assign", 1, xfRev ? 2 : 1); };
  const [steep, setSteep] = useState(false);
  const [cfHot, setCfHot] = useState(false);
  const chRev = U.chRev === 0;
  const xc = steep ? 1 : xfEngine(U.xfCurve);
  const sys: Record<string, number> = { xf_curve: xc, fader_curve: fcEngine(U.chCurve), output_mode: U.phones ? 3 : 0, booth_mono: U.boothTerm === 1 && U.boothOut === 1 ? 1 : 0, color_fx: 0,
    master_limiter: U.limiter === 0 ? 1 : 0, master_mono: U.mOut };
  if (U.boothTerm === 0) sys.booth_db = v("master_db", 0, 0);   // BOOTH/MASTER2 = MASTER: the terminals carry the master mix at master level
  const sysKey = JSON.stringify(sys);
  useEffect(() => { for (const [id, x] of Object.entries(sys)) if (Math.abs(v(id, 0, -999) - x) > 1e-6) set(id, 0, x); }, [sysKey]);

  const dk = [useDeck(0, decks[0], live(0), shift, unshift, notify, set), useDeck(1, decks[1], live(1), shift, unshift, notify, set)];

  // ---- beat FX / Scratch Cutter ----
  const [bankFx, setBankFx] = useState(0);
  const [cutMode, setCutMode] = useState(false);
  const [fxSel, setFxSel] = useState<boolean[][]>([[false, false, false], [false, false, false]]);   // FX/CUT keys on, per Serato FX unit (several = Multi FX)
  const [fxFoc, setFxFoc] = useState([0, 0]);   // the key pressed last on each unit: the effect BEAT ◀▶ acts on
  const [cutSel, setCutSel] = useState<[number | null, number | null]>([null, null]);
  const [focus, setFocus] = useState(0);
  const [beatIdx, setBeatIdx] = useState<Record<string, number>>({});
  const [cutBeat, setCutBeat] = useState(2);
  const [depthKnob, setDepthKnob] = useState(() => v("beat_fx_depth", 0, 0.5));
  const [levers, setLevers] = useState<[Pad, Pad]>(["off", "off"]);
  const slotName = (u: number, k: number) => BANKS[bankFx][u][k];
  /** The effect BEAT ◀▶ acts on: the unit's last-pressed selected key, else its first selected key. */
  const unitFx = (u: number) => { const k = fxSel[u][fxFoc[u]] ? fxFoc[u] : fxSel[u].indexOf(true); return k >= 0 ? slotName(u, k) : null; };
  const unitNames = (u: number) => [0, 1, 2].filter((k) => fxSel[u][k]).map((k) => slotName(u, k));
  const biOf = (name: string | null) => { const vals = fxValues(name); return clampN(beatIdx[name ?? ""] ?? (FXT[name ?? ""]?.pct ? 5 : vals.indexOf(1)), 0, vals.length - 1); };
  const beatOf = (name: string | null) => fxValues(name)[biOf(name)];
  /** Engine type / time a key (unit u, key s) applies when its unit's lever is engaged (null: key not selected). */
  const slotWant = (u: number, s: number): { type: number; time: number; label: string } | null => {
    if (cutMode) { if (cutSel[u] !== s) return null; const b = CUT_BEATS[cutBeat] * CUT_MUL[u * 3 + s]; return { type: 10, time: b, label: `CUT${u * 3 + s + 1}` }; }
    if (!fxSel[u][s]) return null;
    const nm = slotName(u, s);
    return { type: FXT[nm].id, time: fxTime(nm, beatOf(nm)), label: nm };
  };
  const unitLabel = (u: number) => [0, 1, 2].map((s) => slotWant(u, s)?.label).filter(Boolean).join(" + ") || null;
  const engaged = (u: number) => levers[u] !== "off" && live(u);
  // Serato FX 1 / FX 2 → engine beat FX units 0…2 / 3…5 (key s of unit u = engine unit 3u + s): the keys of one unit share the
  // target bit of its channel, so every selected key chains in key order = Multi FX, up to 3 effects per unit and 6 at once.
  const unitEng = (u: number, s: number): Record<string, number> => {
    const w = slotWant(u, s);
    return { ...FX_SUB_DEF, ...(w ? { beat_fx_type: w.type, beat_fx_time: w.time } : {}), beat_fx_depth: depthKnob, beat_fx_target: 1 << u, beat_fx_bands: 7, beat_fx_on: engaged(u) && w ? 1 : 0 };
  };
  const want = [0, 1, 2, 3, 4, 5].map((e) => unitEng(Math.floor(e / 3), e % 3));
  const wantKey = JSON.stringify(want);
  useEffect(() => { want.forEach((w, e) => { for (const [id, x] of Object.entries(w)) if (Math.abs(v(id, e, -999) - x) > 1e-6) set(id, e, x); }); }, [wantKey]);
  const setLever = (u: number, s: Pad) => setLevers((p) => (u ? [p[0], s] : [s, p[1]]));

  const master = decks.find((d, i) => i < n && d?.is_master && d.has_track);
  const fxBpmSet = v("beat_fx_bpm", 0, 0);
  const fxBpm = fxBpmSet > 0 ? fxBpmSet : master?.bpm ? master.bpm * (master.rate || 1) : 120;
  const taps = useRef<number[]>([]);
  const tap = () => {
    const now = performance.now(), ts = taps.current;
    if (ts.length && now - ts[ts.length - 1] > 2000) ts.length = 0;
    ts.push(now); if (ts.length > 8) ts.shift();
    if (ts.length >= 2) { const bpm = 60000 / ((ts[ts.length - 1] - ts[0]) / (ts.length - 1)); if (bpm >= 40 && bpm <= 300) set("beat_fx_bpm", 0, Math.round(bpm * 10) / 10); }
    else notify("TAP: keep tapping (SHIFT stays on) to set the BPM", "info");
  };
  const beatKey = (dir: -1 | 1) => {
    if (ut.open) { utStep(dir); return; }
    if (shift) {
      if (dir < 0) { unshift(); taps.current = []; set("beat_fx_bpm", 0, 0); notify("Beat FX BPM: AUTO (master deck)", "info"); }
      else tap();   // SHIFT + BEAT ▶ = TAP; SHIFT stays latched so the next taps count
      return;
    }
    flash();
    if (cutMode) { setCutBeat((b) => clampN(b + dir, 0, CUT_BEATS.length - 1)); return; }
    const nm = unitFx(focus) ?? unitFx(1 - focus);
    const vals = fxValues(nm);
    setBeatIdx((m) => ({ ...m, [nm ?? ""]: clampN(biOf(nm) + dir, 0, vals.length - 1) }));
  };
  const beatLabel = cutMode ? `${beatTxt(CUT_BEATS[cutBeat])} beat` : (() => { const nm = unitFx(focus) ?? unitFx(1 - focus); return nm && FXT[nm].pct ? `${beatOf(nm)}%` : `${beatTxt(beatOf(nm))} beat`; })();

  // FX/CUT keys: tap = select / deselect, hold ≥ 1 s = Serato FX ⇄ Scratch Cutter, SHIFT + key = mixer function
  const hold = useRef<{ t: number; done: boolean } | null>(null);
  const shiftFn = (k: number) => {
    unshift();
    if (k === 0) toggleXfRev();
    else if (k === 1) setSteep(false);
    else if (k === 2) setSteep((s) => !s);
    else if (k === 3) setCfHot((s) => !s);
    else setBankFx(k === 4 ? 0 : 1);
  };
  const fxDown = (k: number) => {
    if (shift) { shiftFn(k); hold.current = { t: 0, done: true }; return; }
    const h = { t: 0, done: false };
    h.t = window.setTimeout(() => { h.done = true; setCutMode((m) => { notify(m ? "FX/CUT: Serato FX mode" : "FX/CUT: Scratch Cutter mode", "info"); return !m; }); }, 1000);
    hold.current = h;
  };
  const fxUp = (k: number) => {
    const h = hold.current; hold.current = null;
    if (!h) return;
    window.clearTimeout(h.t);
    if (h.done) return;
    const u = k < 3 ? 0 : 1, s = k % 3;
    setFocus(u); flash();
    if (cutMode) setCutSel((p) => { const nx: [number | null, number | null] = [...p]; nx[u] = p[u] === s ? null : s; return nx; });
    else { setFxFoc((p) => p.map((x, i) => (i === u ? s : x))); setFxSel((p) => p.map((a, i) => (i === u ? a.map((b, j) => (j === s ? !b : b)) : a))); }   // Multi FX: each key toggles its own effect
  };
  const shiftState = [xfRev, !steep, steep, cfHot, bankFx === 0, bankFx === 1];
  const SHIFT_TXT = ["CF. REVERSE (crossfader reverse)", "CURVE (Utility crossfader curve)", "CURVE (steep crossfader curve)", "CF. HOT CUE", "BANK A (FX slot set A)", "BANK B (FX slot set B)"];

  // ---- fader start / crossfader start / crossfader hot cue ----
  const startDeck = (c: number) => { const d = decks[c]; if (!d?.has_track) return; const sr = dk[c].sr; api.transport(c, { action: "seek", frame: d.cue_s * sr }).then(() => api.transport(c, { action: "play", quantize: false })).catch((e) => notify(errText(e), "err")); };
  const backCue = (c: number) => { const d = decks[c]; if (!d?.has_track) return; if (d.playing) api.transport(c, { action: "cue_down" }).then(() => api.transport(c, { action: "cue_up" })).catch((e) => notify(errText(e), "err")); else api.transport(c, { action: "set_cue", frame: d.position_frames }).catch((e) => notify(errText(e), "err")); };
  const faderMove = (c: number, x: number) => {
    const prev = v("fader", c, 1);
    if (shift && decks[c]?.has_track) { if (prev <= 0.01 && x > 0.01) { unshift(); startDeck(c); } else if (prev > 0.01 && x <= 0.01) { unshift(); backCue(c); } }
    set("fader", c, x);
  };
  const chGain = (c: number, x: number) => { const g = crossGains(x, xc); const a = v("xf_assign", c, 0); return a === 1 ? g[0] : a === 2 ? g[1] : 1; };
  const hotAt = useRef<[number, number]>([0, 0]);
  const cfHotCue = (c: number) => {
    const d = decks[c], fr = dk[c].lastHot.current;
    if (!d?.has_track || fr == null) return;
    const thrBeats = [0, 0.25, 0.5, 1][U.cfhc - 1] ?? 0, bpm = (d.bpm || 120) * (d.rate || 1), now = performance.now();
    if (thrBeats > 0 && now - hotAt.current[c] < (thrBeats * 60000) / bpm) return;
    hotAt.current[c] = now;
    api.transport(c, { action: "seek", frame: fr }).then(() => (d.playing ? undefined : api.transport(c, { action: "play", quantize: false }))).catch((e) => notify(errText(e), "err"));
  };
  const xfMove = (x: number) => {
    const prev = v("xf_pos", 0, 0);
    for (let c = 0; c < Math.min(n, 2); c++) {
      const p = chGain(c, prev), q = chGain(c, x);
      if (shift) { if (p <= 0.001 && q > 0.001) { unshift(); startDeck(c); } else if (p > 0.001 && q <= 0.001) { unshift(); backCue(c); } }
      else if (cfHot && p <= 0.001 && q > 0.001) cfHotCue(c);
    }
    set("xf_pos", 0, x);
  };
  const cue0 = v("cue", 0, 0) > 0.5, cue1 = v("cue", 1, 0) > 0.5;
  const cuePos = cue0 && !cue1 ? 0 : cue1 && !cue0 ? 1 : 0.5;
  const setCue = (x: number) => { const z = x < 0.3 ? 0 : x > 0.7 ? 2 : 1; if (n > 0) set("cue", 0, z !== 2 ? 1 : 0); if (n > 1) set("cue", 1, z !== 0 ? 1 : 0); };

  // ---- browse ("software screen": the DJ-software browser the S5 drives, shown over the panel while browsing) ----
  const [scr, setScr] = useState<{ open: boolean; pinned: boolean; at: number }>({ open: false, pinned: false, at: 0 });
  const flash = () => setScr((s) => ({ ...s, open: true, at: Date.now() }));
  useEffect(() => { if (!scr.open || scr.pinned) return; const h = window.setTimeout(() => setScr((s) => ({ ...s, open: false })), 8000); return () => window.clearTimeout(h); }, [scr.open, scr.pinned, scr.at]);
  const [pane, setPane] = useState<"crates" | "lib">("lib");
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crateIdx, setCrateIdx] = useState(0);
  const [cursor, setCursor] = useState(0);
  const fetchLib = () => {
    api.listTracks("").then((l) => setTracks(l ?? [])).catch((e) => { setTracks([]); notify(errText(e), "err"); });
    api.listCrates().then((l) => setCrates(l ?? [])).catch(() => setCrates([]));
  };
  const crateList = [{ id: "*", name: "All tracks", members: [] as string[] }, ...crates];
  const crate = crateList[clampN(crateIdx, 0, crateList.length - 1)];
  const lib = (tracks ?? []).filter((x) => crate.id === "*" || crate.members.includes(x.id));
  const sel = lib[clampN(cursor, 0, Math.max(0, lib.length - 1))];
  const touchBrowse = () => { flash(); if (!tracks) fetchLib(); };
  const browseStep = (d: number) => {
    if (ut.open) { utStep(d); return; }
    const wasOpen = scr.open;
    touchBrowse();
    if (!wasOpen) return;
    if (pane === "crates") { setCrateIdx((k) => clampN(k + d, 0, crateList.length - 1)); setCursor(0); } else setCursor((k) => clampN(k + d, 0, Math.max(0, lib.length - 1)));
  };
  const browsePush = () => {
    if (ut.open) { utSelect(); return; }
    if (shift) unshift();   // SHIFT + BROWSE (BACK): crates ⇄ library, like a plain push in Serato DJ Pro
    touchBrowse(); setPane((p) => (p === "crates" ? "lib" : "crates"));
  };
  const lastLoad = useRef<[number, number]>([0, 0]);
  const loadTo = async (c: number) => {
    if (!live(c)) return;
    if (shift) {
      unshift();
      if (c === 0) { setScr((s) => ({ open: !s.pinned, pinned: !s.pinned, at: Date.now() })); if (!tracks) fetchLib(); return; }   // VIEW: browser layout on / off
      try {   // PREPARE: add the selected track to the "Prepare" crate
        const l = tracks ?? (await api.listTracks("")) ?? [];
        if (!tracks) setTracks(l);
        const id = sel?.id ?? l[0]?.id;
        if (!id) { notify("The library is empty — import music in Library", "warn"); return; }
        const cs = (await api.listCrates()) ?? [];
        let pc = cs.find((x) => x.name === "Prepare");
        const cid = pc?.id ?? (await api.createCrate("Prepare"));
        const members = pc?.members ?? [];
        if (!members.includes(id)) await api.setCrateMembers(cid, [...members, id]);
        setCrates((await api.listCrates()) ?? []);
        notify("Added to the Prepare crate", "info");
      } catch (e) { notify(errText(e), "err"); }
      return;
    }
    const now = Date.now(), other = decks[1 - c];
    try {
      if (now - lastLoad.current[c] < 700 && other?.has_track && other.asset_id) {   // press twice: Instant Doubles
        lastLoad.current[c] = 0;
        await api.loadDeck(c, other.asset_id);
        await api.transport(c, { action: "seek", frame: other.position_frames });
        if (other.playing) await api.transport(c, { action: "play", quantize: false });
        return;
      }
      lastLoad.current[c] = now;
      let target = sel?.id;
      if (!target && !tracks) { const l = (await api.listTracks("")) ?? []; setTracks(l); target = l[0]?.id; }
      if (!target) { notify("The library is empty — import music in Library", "warn"); return; }
      await api.loadDeck(c, target);
    } catch (e) { notify(errText(e), "err"); }
  };

  const fxLine = `${cutMode ? "SCRATCH CUTTER" : `BANK ${bankFx ? "B" : "A"}`} · FX1: ${cutMode ? (cutSel[0] != null ? `CUT${cutSel[0] + 1} ${CUT_NAME[cutSel[0]]}` : "—") : unitNames(0).join(" + ") || "—"} · FX2: ${cutMode ? (cutSel[1] != null ? `CUT${cutSel[1] + 4} ${CUT_NAME[cutSel[1] + 3]}` : "—") : unitNames(1).join(" + ") || "—"} · ${beatLabel} · ${fxBpm.toFixed(1)} BPM ${fxBpmSet > 0 ? "TAP" : "AUTO"}`;
  const rows = 9, first = clampN((pane === "lib" ? cursor : crateIdx) - 4, 0, Math.max(0, (pane === "lib" ? lib.length : crateList.length) - rows));
  const screen: ReactNode = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "1px 1.2px", boxSizing: "border-box", gap: 0.6, fontFamily: "Inter, Arial, sans-serif",
      background: "rgba(10,12,14,0.96)", border: "0.3px solid #4a4f55", borderRadius: 1, color: "#e6e8ea" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.3, color: "#9aa3aa" }}>
        <span>DJ software browser{scr.pinned ? " (VIEW)" : ""}</span>
        <span role="button" tabIndex={0} title="Close" style={{ cursor: "pointer" }} onClick={() => setScr({ open: false, pinned: false, at: 0 })}>✕</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, fontSize: 2.3, color: "#c9ccd0" }}>
        {[0, 1].map((c) => <span key={c} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c + 1}: {decks[c]?.has_track ? decks[c]!.title : "—"} · {MODE_NAME[dk[c].mode]}</span>)}
      </div>
      <div style={{ fontSize: 2.6, fontWeight: 700, color: pane === "crates" ? "#ffb02a" : "#e6e8ea" }}>{pane === "crates" ? "CRATES" : crate.name}</div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 0.3 }}>
        {tracks == null ? <span style={{ fontSize: 2.6, color: "#8b949b" }}>Loading library…</span> : pane === "crates"
          ? crateList.slice(first, first + rows).map((x, k) => (
            <div key={x.id} onClick={() => { flash(); setCrateIdx(first + k); setCursor(0); setPane("lib"); }}
              style={{ fontSize: 2.7, padding: "0.4px 0.8px", background: first + k === crateIdx ? "#1d6ed8" : "#111418", borderRadius: 0.4, cursor: "pointer" }}>{x.name}</div>))
          : lib.length === 0 ? <span style={{ fontSize: 2.6, color: "#8b949b" }}>No tracks</span>
            : lib.slice(first, first + rows).map((x, k) => (
              <div key={x.id} onClick={() => { flash(); setCursor(first + k); }}
                style={{ display: "flex", gap: 0.8, fontSize: 2.6, padding: "0.4px 0.8px", background: first + k === cursor ? "#1d6ed8" : "#111418", borderRadius: 0.4, cursor: "pointer" }}>
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
                <span style={{ color: "#c9ccd0" }}>{x.bpm ? x.bpm.toFixed(0) : ""}</span><span style={{ color: "#9aa3aa", width: 4 }}>{x.camelot ?? ""}</span>
              </div>))}
      </div>
      <div style={{ fontSize: 2.2, color: "#c9d0d6", borderTop: "0.3px solid #2b3036", paddingTop: 0.4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{fxLine}</div>
    </div>
  );

  const masterPeak = t?.master_peak ?? [0, 0];
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- centre: master / booth / browse / load / beat / level-depth / shift / mode */}
      <TK x={549.3} y={100} r={23} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={5} def={0} centre={0} at={(60 + 135) / 270} format={dbFmt}
        onChange={(x) => set("master_db", 0, x)} />
      <TK x={549.3} y={194} r={23} aria="Booth level" value={v("booth_db", 0, 0)} min={-60} max={0} def={-10} centre={-10} at={0.55} format={dbFmt}
        {...(U.boothTerm === 1 ? { onChange: (x: number) => set("booth_db", 0, x), title: `Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6` }
          : { disabled: true, title: "BOOTH/MASTER2 is set to MASTER in the Utility settings: the terminals carry the master output (Booth output: interface outputs 5/6)" })} />
      <SPush {...key(460, 248, 505, 275.7)} {...GKEY} label="LOAD" size={3.0} aria="Deck 1 load" title="LOAD the selected track on deck 1 (press twice: Instant Doubles; SHIFT: VIEW — browser layout)"
        {...(live(0) ? { onClick: () => loadTo(0) } : DEAD("channel not in use"))} />
      <SPush {...key(594, 248, 639, 275.7)} {...GKEY} label="LOAD" size={3.0} aria="Deck 2 load" title="LOAD the selected track on deck 2 (press twice: Instant Doubles; SHIFT: add to the Prepare crate)"
        {...(live(1) ? { onClick: () => loadTo(1) } : DEAD("channel not in use"))} />
      <Encoder cx={X(550)} cy={Y(321.7)} r={L(22)} aria="Browse" onStep={browseStep} onPush={browsePush} onLong={utLong}
        title={ut.open ? `${utText} — turn: ${ut.edit ? "change value" : "select item"}, push: ${ut.edit ? "confirm" : "select"}, hold 1 s: ${ut.edit ? "cancel" : "exit Utility"}`
          : `BROWSE: turn = move the cursor, push = crates ⇄ library, hold 1 s = Utility settings${scr.open ? ` — ${pane === "lib" ? `track: ${sel?.title ?? "—"}` : `crate: ${crate.name}`}` : ""}`} />
      <SPush {...key(460.5, 375, 504.5, 401.7)} {...GKEY} label="◀" size={3.0} aria="Beat left" title={ut.open ? "BEAT ◀: previous Utility item / value" : `BEAT ◀ (${beatLabel}); SHIFT: AUTO BPM`} onClick={() => beatKey(-1)} />
      <SPush {...key(594.5, 375, 638.5, 401.7)} {...GKEY} label="▶" size={3.0} aria="Beat right" title={ut.open ? "BEAT ▶: next Utility item / value" : `BEAT ▶ (${beatLabel}); SHIFT: TAP (${fxBpm.toFixed(1)} BPM ${fxBpmSet > 0 ? "TAP" : "AUTO"})`} onClick={() => beatKey(1)} />
      <TK x={550} y={470} r={23} aria="Beat FX level/depth" value={depthKnob} min={0} max={1} def={0.5} format={pct} onChange={setDepthKnob} />
      <SPush {...key(529.5, 551, 569.5, 576.5)} fill="#2c2c2c" ring="#121212" ringWidth={0.5} label="" aria="Shift" lit={false}
        title={ut.open ? "SHIFT: select / confirm the Utility item" : `SHIFT ${shift ? "on" : "off"} (latches until the next shifted action)`} onClick={() => (ut.open ? utSelect() : setShift((s) => !s))} />
      <rect x={X(533)} y={Y(556)} width={L(33)} height={L(14.5)} rx={0.3} fill={shift ? "#ffffff" : "#8c8c8c"} style={{ pointerEvents: "none" }} filter={shift ? "url(#glow)" : undefined} />
      <text x={X(549.5)} y={Y(563.3) + 0.95} fontSize={2.7} fill="#151515" textAnchor="middle" fontWeight={800} style={{ pointerEvents: "none" }}>SHIFT</text>
      <SPush {...key(529.5, 612, 569.5, 637.5)} fill={modeArm ? "#e8e8e8" : "#3a3a3a"} ring="#121212" ringWidth={0.5} label="MODE" size={2.8} textColor="#f2f2f2" litText="#111"
        lit={false} aria="Pad mode" title={`MODE ${modeArm ? "armed — press a Performance Pad 1–4 to choose its pad mode" : "(press, then a pad: once / twice / with SHIFT)"}`}
        onClick={() => setModeArm((m) => !m)} />
      {modeArm && <text x={X(549.5)} y={Y(624.7) + 1} fontSize={2.8} fill="#111" textAnchor="middle" fontWeight={800} style={{ pointerEvents: "none" }}>MODE</text>}

      {/* ---- FX/CUT keys (Serato FX 1 left, Serato FX 2 right) */}
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const u = k < 3 ? 0 : 1, s = k % 3;
        const x0 = u ? 1099 - (FXKX[2 - s] + 42) : FXKX[s];
        const selected = cutMode ? cutSel[u] === s : fxSel[u][s];
        const led = cutMode ? "#ff3a2a" : "#ffffff";
        const showShift = shift;
        const on = showShift ? shiftState[k] : selected;
        const ringCol = showShift ? (on ? led : "#5a5a5a") : on ? led : cutMode ? "#7a2a22" : "#8a8a8a";
        const name = cutMode ? `CUT${k + 1} (${CUT_NAME[k]} cut pattern)` : slotName(u, s);
        return (
          <g key={`fx${k}`}>
            <SPush {...key(x0, 348.5, x0 + 42, 391.5, 1.2)} fill="#0b0b0b" ring="none" ringWidth={0} label={[<tspan key="a" x={X(x0 + 21)} dy={-2.1}>{`FX${s + 1}`}</tspan>, <tspan key="b" x={X(x0 + 21)} dy={4.4}>{`CUT${k + 1}`}</tspan>]}
              size={2.7} textColor={on && !showShift ? "#ffffff" : "#d8d8d8"} aria={`${u ? "Serato FX 2" : "Serato FX 1"} FX${s + 1}/CUT${k + 1}`}
              title={showShift ? `SHIFT + FX${s + 1}/CUT${k + 1}: ${SHIFT_TXT[k]} — ${shiftState[k] ? "ON (blinking)" : "OFF (dim)"}`
                : `${cutMode ? "Scratch Cutter" : `Serato FX ${u + 1}`}: ${name}${selected ? " (selected — press again to deselect)" : ""}${cutMode ? "" : "; several keys of one unit sound together (up to 3)"}; hold 1 s: ${cutMode ? "Serato FX" : "Scratch Cutter"} mode; applied with the ${u ? "CH 2" : "CH 1"} effect lever`}
              onDown={() => fxDown(k)} onUp={() => fxUp(k)} />
            <rect x={X(x0 + 1)} y={Y(349.5)} width={L(40)} height={L(41)} rx={1.1} fill="none" stroke={ringCol} strokeWidth={on ? 1.05 : 0.75} opacity={showShift && !on ? 0.5 : 1}
              filter={on && !showShift ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }}><Blink on={showShift && on} /></rect>
            <path d={`M${f(X(x0 + 6))} ${f(Y(370))}H${f(X(x0 + 36))}`} stroke="#8a8a8a" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
          </g>
        );
      })}

      {[0, 1].map((c) => {
        const on = live(c), D = dk[c], off = DEAD("channel not in use");
        const m = (x: number) => MIR(x, c);
        const kx = m(254), ex = m(377.5), fc = c ? 684.25 : 415.75, P = c ? PADR : PADX;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            {/* input selector switch */}
            <g role="radiogroup" aria-label={`Channel ${c + 1} input selector`} aria-disabled="true" className="dead">
              <title>{NA("input selector — the channel plays its SUBMOTIF deck (USB position)")}</title>
              <rect x={X(236 + (c ? 590 : 0))} y={Y(96)} width={L(38)} height={L(19)} fill="transparent" />
              <rect x={X(239 + (c ? 590 : 0))} y={Y(98)} width={L(14)} height={L(15)} rx={0.4} fill="#8a8a8a" stroke="#222" strokeWidth={0.25} />
              <path d={`M${f(X(243 + (c ? 590 : 0)))} ${f(Y(100))}V${f(Y(111))}M${f(X(249 + (c ? 590 : 0)))} ${f(Y(100))}V${f(Y(111))}`} stroke="#444" strokeWidth={0.3} />
            </g>
            <TK x={kx} y={189} r={20.5} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={9} def={0} centre={0} format={dbFmt}
              {...(on ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <TK key={b.control} x={ex} y={[104, 192.5, 286][i]} r={23.5} aria={b.control === "eq_lo" ? `Channel ${c + 1} Low` : `Channel ${c + 1} ${["Hi", "Mid", "Low"][i]}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={Math.min(b.max, 6)} def={0} floor={b.kill ? floor : undefined} centre={0}
                format={(x) => (b.kill && x <= floor ? "−∞ (kill)" : dbFmt(x))} {...(on ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <TK x={kx} y={284} r={21.5} fin="spun" aria={`Channel ${c + 1} filter`} value={v("color", c, 0)} min={-1} max={1} def={0}
              format={(x) => (Math.abs(x) < 0.03 ? "off" : `${x < 0 ? "LPF" : "HPF"} ${Math.round(Math.abs(x) * 100)}%`)} {...(on ? { onChange: (x: number) => set("color", c, x) } : off)} />
            {/* effect lever */}
            <Lever hx={c ? 653 : 344} state={levers[c]} live={on} onSet={(s) => setLever(c, s)} aria={`Channel ${c + 1} effect lever`}
              title={on ? `Effect lever CH ${c + 1}: up = LOCK ON, hold down = ON — applies ${unitLabel(c) ?? `the Serato FX ${c + 1} selection (none selected)`} to CH ${c + 1}` : NA("channel not in use")} />
            {/* PAD 5-8 */}
            <SPush {...key(m(236) - 19.75, 516, m(236) + 19.75, 544, 0.9)} fill={D.bank ? "#ff4a4a" : "#3a0d0f"} ring={D.bank ? "#ff7a7a" : "#c84a50"} ringWidth={0.9}
              label="5-8" size={3.0} textColor="#f08a84" litText="#3a0505" lit={false} aria={`Deck ${c + 1} pad 5-8`}
              title={`PAD 5-8: pads show ${D.bank ? "5–8 (lit)" : "1–4"}; SHIFT + PAD 5-8: auto loop (4 beats) on / off`}
              {...(on ? { onClick: () => { if (shift) { unshift(); D.shiftLoop(); } else D.setBank(D.bank ? 0 : 1); } } : off)} />
            {D.bank ? <text x={X(m(236))} y={Y(530) + 1.08} fontSize={3.0} fill="#3a0505" textAnchor="middle" fontWeight={700} style={{ pointerEvents: "none" }}>5-8</text> : null}
            {/* performance pads */}
            {[0, 1, 2, 3].map((p) => {
              const x0 = P[p], pv = D.padView(p);
              const usable = on && !modeArm ? D.has && !pv.dead : on && modeArm;
              const why = !on ? NA("channel not in use") : modeArm ? `MODE + pad ${p + 1}: ${MODE_NAME[ONCE[p]]} (again: ${MODE_NAME[TWICE[p]]}; with SHIFT: ${MODE_NAME[SONCE[p]]}, again: ${MODE_NAME[STWICE[p]]})`
                : pv.dead ? `${MODE_NAME[D.mode]}: ${NA(pv.dead)}` : !D.has ? `${MODE_NAME[D.mode]} mode${D.bank ? " (pads 5–8)" : ""}: load a track on deck ${c + 1} first` : pv.title;
              return (
                <g key={p}>
                  <SPush {...key(x0 + 4, 590, x0 + 73.5, 659.5, 1.3)} fill={modeArm ? dim(MODE_COL[ONCE[p]] ?? "#ffd640", 0.8) : pv.fill} ring="#050505" ringWidth={0.4} label="" aria={`Deck ${c + 1} performance pad ${p + 1}`} title={why}
                    {...(usable ? { onDown: () => { if (modeArm) { setModeArm(false); D.pickMode(p, shift); if (shift) unshift(); } else D.padDown(p); }, onUp: () => D.padUp(p) } : { disabled: true })} />
                  {(pv.lit || modeArm) && <rect x={X(x0 + 6)} y={Y(592)} width={L(65.5)} height={L(65.5)} rx={1.2} fill="url(#s5-padglow)" opacity={0.8} style={{ pointerEvents: "none" }} />}
                </g>
              );
            })}
            {/* meter + fader */}
            <Leds x={c ? 582.5 : 517.5} peak={on ? decks[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} ov={c ? ovCh2 : ovCh1} />
            <SFader x={X(fc) - 0.3} y={Y(796.5)} w={0.6} h={L(145)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} invert={chRev}
              capw={L(66.5)} caph={L(38.5)} tickSide="none" capFill="url(#s5-cap)" capLine="#ffffff" slotFill="#151515"
              format={(x) => `${pct(x)}${chRev ? " (reverse)" : ""}`} onChange={on ? (x) => faderMove(c, x) : undefined} />
          </g>
        );
      })}

      {/* ---- master meters, REV indicator, utility status */}
      <g>
        {ut.open && <title>{utText}</title>}
        <Leds x={547.5} peak={masterPeak[0] ?? 0} label="Master level left" ov={ovMst} />
        <Leds x={553} peak={masterPeak[1] ?? 0} label="Master level right" ov={ovMst} />
      </g>
      <g role="img" aria-label={xfRev ? "REV indicator: crossfader reverse on" : "REV indicator: off"}>
        <title>{xfRev ? "REV: crossfader reverse is on (SHIFT + FX1/CUT1)" : "REV: crossfader reverse off"}</title>
        <rect x={X(538.75)} y={Y(933)} width={L(22.5)} height={L(11)} rx={0.4} fill={xfRev ? "#f4f4f4" : "#1a1414"} filter={xfRev ? "url(#glow)" : undefined} />
        <text x={X(550)} y={Y(938.6) + 0.8} fontSize={2.3} fill={xfRev ? "#111" : "#d8d8d8"} textAnchor="middle" fontWeight={800} style={{ pointerEvents: "none" }}>REV</text>
      </g>
      {ut.open && <text x={X(550)} y={Y(958)} fontSize={2.2} fill="#1a0000" textAnchor="middle" fontWeight={700} style={{ pointerEvents: "none" }}>
        {`${curItem.name} = ${curItem.num ? itemVal(curItem) : curItem.opts![itemVal(curItem)]}`}</text>}

      {/* ---- crossfader */}
      <SFader x={X(478.5)} y={Y(1079.5) - 0.3} w={L(142.5)} h={0.6} horizontal capw={L(37.5)} caph={L(66)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#s5-caph)" capLine="#ffffff" slotFill="#141414"
        format={(x) => `${Math.abs(x) < 0.01 ? "centre" : x < 0 ? `CH ${xfRev ? 2 : 1} side ${pct(-x)}` : `CH ${xfRev ? 1 : 2} side ${pct(x)}`} (${steep ? "steep curve" : `curve ${U.xfCurve}`}${cfHot ? ", CF hot cue on" : ""})`}
        onChange={xfMove} />

      {/* ---- headphones */}
      <TK x={823.5} y={725} r={19} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} centre={0} at={0.75} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <TK x={901} y={725} r={19} aria="Headphone mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${pct(x)} master`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SFader x={X(830)} y={Y(791.5) - 0.3} w={L(64.5)} h={0.6} horizontal capw={L(22)} caph={L(33.5)} aria="Headphones cue fader" value={cuePos} min={0} max={1} def={0.5}
        tickSide="none" capFill="url(#s5-caph)" capLine="#ffffff" slotFill="#141414"
        format={(x) => (x < 0.3 ? "CH 1 cue" : x > 0.7 ? "CH 2 cue" : "CH 1 + CH 2 cue")} onChange={n > 0 ? setCue : undefined} />

      {/* ---- software browser overlay (the Serato screen the S5 drives) */}
      {scr.open && !ut.open && <SScreen x={X(428)} y={Y(46)} w={L(244)} h={L(196)}>{screen}</SScreen>}

      {/* engine read-back of the controls this unit drives (inspection / tests) */}
      <g data-s5-engine={JSON.stringify(Object.fromEntries(["beat_fx_type", "beat_fx_time", "beat_fx_on", "beat_fx_target", "beat_fx_depth", "beat_fx_bpm", "xf_curve", "fader_curve",
        "output_mode", "booth_mono", "color_fx", "master_limiter", "master_mono"].map((id) => [id, v(id, 0, -1)]).concat([["xf_assign0", v("xf_assign", 0, -1)], ["xf_assign1", v("xf_assign", 1, -1)], ["key_shift0", v("key_shift", 0, 0)]])))} />

      {/* ================= front panel ================= */}
      <g role="group" aria-label="Front panel">
        <FKn x={213} y={190} r={19} aria="Mic level" value={0} min={0} max={1} def={0} {...DEAD("microphone input")} />
        <FKn x={316} y={190} r={19} aria="Aux level" value={0} min={0} max={1} def={0} {...DEAD("AUX input")} />
        <FKn x={545} y={190} r={19} aria="Crossfader feeling adjust" value={0.5} min={0} max={1} def={0.5} {...DEAD("mechanical fader tension (physical hardware only)")} />
      </g>
    </Unit>
  );
}

