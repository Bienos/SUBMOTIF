// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-S7 two-channel scratch/performance mixer:
// the top panel (267.0 × 378.6 mm; the 397.4 mm spec depth includes rear connectors and the front guards) measured in
// pixels on the official 1100 × 1270 top-down product image (panel spans x 136…964, y 44…1218) and converted with
// X()/Y()/L(), plus the front panel (mic / Bluetooth / AUX / crossfader / channel curves / phones) drawn as a band below
// it from the official front image (front face x 122…977, y 87…345 → FX()/FY()/FL()).
// Behaviour follows the DJM-S7 operating instructions (Serato DJ Pro mode): CH 1 drives deck 0 and CH 2 deck 1 — browse /
// load / Instant Doubles, loop keys, the Serato pad modes (hot cue, roll, saved loop, pitch play, slicer loop, gate cue,
// cue loop, auto loop, transport, combo pads), FX SELECT modes (Beat FX, Loop MIDI 1/2, FX Bank A/B; hold a key + turn
// BROWSE to reassign it), BEAT ◀▶ / TAP / LEVEL-DEPTH, FX levers (up = LOCK ON, down = ON), fader/crossfader start,
// front-panel curves and reverse switches, booth, and the OLED effect display with the Utility menu (hold PANEL/UTILITY).
// Beat FX list: the DJM-S7 operating instructions could not be fetched while writing this; the S7 is wired to the same 22 Beat
// FX as the DJM-S11 manual (ADR-068: ONE-SHOT SPIN / ONE-SHOT BRAKE once per engage, BACK SPIN / VINYL BRAKE cyclic, KILL,
// HP/LP FILTER with fine-fluctuation sub parameter, FADER PITCH, FADER SYNTH SINE/SAW/SQUARE — those two are played with the
// channel fader, which then no longer sets the volume). Implemented, not fully verified against the S7's own manual.
// Mic/Bluetooth/AUX inputs, the input selectors, the DJ-software sampler / Scratch Bank / Flip / software FX / user modes
// stay disabled. Behaviour table: scratchpad behaviour/lic-djms7.md.
import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, S, dbFmt } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 267 / 828;                           // mm per top-view pixel (panel width 267 mm = 828 px)
const X = (p: number) => (p - 136) * K;
const Y = (p: number) => (p - 44) * K;
const L = (p: number) => p * K;
const W = 267, TH = +(1174 * K).toFixed(1);    // 378.6 mm top panel
const FK = 267 / 855;                          // mm per front-image pixel (front face 855 px = 267 mm)
const F0 = TH + 3;                             // front band origin (mm)
const FX = (p: number) => (p - 122) * FK;
const FY = (p: number) => F0 + (p - 87) * FK;
const FL = (p: number) => p * FK;
const FH = +(258 * FK).toFixed(1);             // front band height
const H = +(F0 + FH).toFixed(1);
const MIR = (x: number, c: number) => (c ? 1100 - x : x);
const EQX = [446, 654];                        // HI / MID / LOW column
const TRX = [342.5, 754], FLX = [341, 755.5];  // TRIM, FILTER (the right block is shifted, not mirrored)
const SELX = [0, 410.5];                       // input-selector block offset
const OB = [0, 681];                           // browse / loop block offset (CH 2 block is shifted, not mirrored)

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f0f0f0", GREY = "#b3b3b3";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
const T = (x: number, y: number, s: string, size: number, o: TO = {}) =>
  `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
/** Legend centred (vertically) on top-view pixel (x, y). */
const tx = (x: number, y: number, s: string, size = 3.5, o: TO = {}) => T(X(x), Y(y), s, size, o);
/** Legend on the front band at front-image pixel (x, y). */
const ftx = (x: number, y: number, s: string, size = 3.0, o: TO = {}) => T(FX(x), FY(y), s, size, o);
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.5) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const fln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.5) =>
  `<path d="M${f(FX(x1))} ${f(FY(y1))}L${f(FX(x2))} ${f(FY(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.8, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** Grey printed label plate with dark text (VIEW, PREPARE, ACTIVE, IN/OUT …). */
const plate = (x0: number, y0: number, x1: number, y1: number, s: string, size = 2.5) =>
  box(x0, y0, x1, y1, GREY, "none", 0.3) + T(X((x0 + x1) / 2), Y((y0 + y1) / 2), s, size, { c: "#141414" });
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(10);
  return `<circle cx="${f(cx + 0.3)}" cy="${f(cy + 0.5)}" r="${f(r + 0.5)}" fill="#000" opacity=".8"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#s7-screw)" stroke="#050505" stroke-width=".4"/>`
    + `<path d="M${f(cx - r * 0.5)} ${f(cy)}h${f(r)}M${f(cx)} ${f(cy - r * 0.5)}v${f(r)}" stroke="#090909" stroke-width=".55"/>`;
};
/** Printed knob scale (top view): dots every 30° ±120°, end ticks at ±150°, optional centre line. Radius in px. */
const dots = (cx: number, cy: number, R: number, o: { top?: "dot" | "line"; ends?: boolean; noDots?: boolean } = {}) => {
  let s = "";
  const x = X(cx), y = Y(cy), r = L(R);
  if (!o.noDots) for (let a = -120; a <= 120; a += 30) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && o.top === "line") s += `<path d="M${f(x)} ${f(y - r - 0.3)}v1.9" stroke="${INK}" stroke-width=".6"/>`;
    else s += `<circle cx="${f(x + c * r)}" cy="${f(y + q * r)}" r=".5" fill="${INK}"/>`;
  }
  if (o.ends !== false) for (const a of [-150, 150]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(x + c * (r - 1.9))} ${f(y + q * (r - 1.9))}L${f(x + c * (r + 0.6))} ${f(y + q * (r + 0.6))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
/** Same scale on the front band (front-image pixels). */
const fdots = (cx: number, cy: number, R: number, top: "dot" | "line" = "dot", noDots = false) => {
  let s = "";
  const x = FX(cx), y = FY(cy), r = FL(R);
  if (!noDots) for (let a = -120; a <= 120; a += 30) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && top === "line") s += `<path d="M${f(x)} ${f(y - r - 1)}v2.2" stroke="${INK}" stroke-width=".55"/>`;
    else s += `<circle cx="${f(x + c * r)}" cy="${f(y + q * r)}" r=".38" fill="${INK}"/>`;
  }
  for (const a of [-150, 150]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(x + c * (r - 1.6))} ${f(y + q * (r - 1.6))}L${f(x + c * (r + 0.5))} ${f(y + q * (r + 0.5))}" stroke="${INK}" stroke-width=".45"/>`;
  }
  return s;
};
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.15)}" cy="${f(Y(y) + L(r) * 0.3)}" r="${f(L(r) * 1.3)}" fill="url(#s7-shadow)"/>`;
const laptop = (x: number, y: number) =>
  `<rect x="${f(X(x) - 1.5)}" y="${f(Y(y) - 1.2)}" width="3" height="1.9" fill="none" stroke="${INK}" stroke-width=".35"/><path d="M${f(X(x) - 2)} ${f(Y(y) + 1.05)}h4" stroke="${INK}" stroke-width=".45"/>`;
const phones = (x: number, y: number, k = 1) => {
  const cx = X(x), cy = Y(y);
  return `<path d="M${f(cx - 1.25 * k)} ${f(cy + 0.9 * k)}V${f(cy)}A${f(1.25 * k)} ${f(1.25 * k)} 0 0 1 ${f(cx + 1.25 * k)} ${f(cy)}V${f(cy + 0.9 * k)}" stroke="${INK}" stroke-width=".42" fill="none"/>`
    + `<rect x="${f(cx - 1.55 * k)}" y="${f(cy + 0.25 * k)}" width="${f(0.6 * k)}" height="${f(1 * k)}" rx=".15" fill="${INK}"/><rect x="${f(cx + 0.95 * k)}" y="${f(cy + 0.25 * k)}" width="${f(0.6 * k)}" height="${f(1 * k)}" rx=".15" fill="${INK}"/>`;
};
/** Channel-fader curve glyphs (front panel): 0 slow start, 1 linear, 2 fast start. */
const curveGlyph = (x: number, y: number, k: 0 | 1 | 2, s = 1) => {
  const x0 = FX(x) - 1.6 * s, x1 = FX(x) + 1.6 * s, yb = FY(y) + 0.65 * s, yt = FY(y) - 0.65 * s;
  const d = k === 0 ? `M${f(x0)} ${f(yb)}Q${f(x1 - 0.4)} ${f(yb)} ${f(x1)} ${f(yt)}V${f(yb)}Z`
    : k === 1 ? `M${f(x0)} ${f(yb)}L${f(x1)} ${f(yt)}V${f(yb)}Z` : `M${f(x0)} ${f(yb)}L${f(x0 + 0.5 * s)} ${f(yt)}H${f(x1)}V${f(yb)}Z`;
  return `<path d="${d}" fill="${INK}"/>`;
};

const DEFS = `<defs>
<linearGradient id="s7-gloss" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${f(X(420))}" y2="${f(Y(330))}"><stop stop-color="#9a9a9a"/><stop offset=".16" stop-color="#3d3838"/><stop offset=".55" stop-color="#2a2525"/><stop offset="1" stop-color="#1c1818"/></linearGradient>
<linearGradient id="s7-gloss2" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3a3636"/><stop offset="1" stop-color="#151212"/></linearGradient>
<linearGradient id="s7-lower" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#141416"/><stop offset="1" stop-color="#0c0c0e"/></linearGradient>
<linearGradient id="s7-house" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#252526"/><stop offset="1" stop-color="#1c1c1d"/></linearGradient>
<radialGradient id="s7-skirt" cx="38%" cy="30%" r="75%"><stop stop-color="#5c5c5c"/><stop offset=".5" stop-color="#262626"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient>
<radialGradient id="s7-wskirt" cx="40%" cy="30%" r="75%"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#dcdcdc"/><stop offset="1" stop-color="#8a8a8a"/></radialGradient>
<radialGradient id="s7-ke" cx="40%" cy="30%" r="80%"><stop stop-color="#7a7a7a"/><stop offset=".6" stop-color="#4c4c4c"/><stop offset="1" stop-color="#262626"/></radialGradient>
<radialGradient id="s7-padglow" cx="50%" cy="45%" r="60%"><stop stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="s7-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".8"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="s7-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3c3c3c"/><stop offset="1" stop-color="#101010"/></radialGradient>
<radialGradient id="s7-kb" cx="40%" cy="30%" r="78%"><stop stop-color="#3d3d3d"/><stop offset=".55" stop-color="#1f1e1e"/><stop offset="1" stop-color="#0d0d0d"/></radialGradient>
<radialGradient id="s7-ks" cx="40%" cy="30%" r="80%"><stop stop-color="#ececec"/><stop offset=".5" stop-color="#b4b4b4"/><stop offset="1" stop-color="#6a6a6a"/></radialGradient>
<linearGradient id="s7-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f4f4f4"/><stop offset=".25" stop-color="#8d8d8d"/><stop offset=".45" stop-color="#e8e8e8"/><stop offset=".62" stop-color="#7a7a7a"/><stop offset=".8" stop-color="#d0d0d0"/><stop offset="1" stop-color="#5e5e5e"/></linearGradient>
<linearGradient id="s7-chrome" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a6a6a6"/><stop offset=".14" stop-color="#4c4c4c"/><stop offset=".4" stop-color="#6a6a6a"/><stop offset=".5" stop-color="#e2e2e2"/><stop offset=".6" stop-color="#5c5c5c"/><stop offset=".86" stop-color="#363636"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient>
<linearGradient id="s7-chromeh" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#1c1c1c"/><stop offset=".18" stop-color="#5a5a5a"/><stop offset=".4" stop-color="#dcdcdc"/><stop offset=".5" stop-color="#8a8a8a"/><stop offset=".6" stop-color="#dcdcdc"/><stop offset=".82" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient>
<linearGradient id="s7-lever" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#454545"/><stop offset=".45" stop-color="#1e1e1e"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<linearGradient id="s7-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#202020"/><stop offset=".08" stop-color="#1c1c1c"/><stop offset="1" stop-color="#171717"/></linearGradient>
<linearGradient id="s7-guard" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#343434"/><stop offset=".3" stop-color="#1a1a1a"/><stop offset="1" stop-color="#070707"/></linearGradient>
<radialGradient id="s7-gold" cx="45%" cy="40%" r="60%"><stop stop-color="#fde08a"/><stop offset="1" stop-color="#a07a2a"/></radialGradient>
<linearGradient id="s7-glare" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".08"/><stop offset=".45" stop-color="#fff" stop-opacity=".03"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // ---- panel: glossy upper plate (reflection in the top-left), matte lower plate, raised centre housing
  s.push(`<rect x="0" y="0" width="${W}" height="${TH}" rx="1.6" fill="#070202" stroke="#000" stroke-width=".6"/>`);
  s.push(`<path d="M0 0H${f(X(496))}V${f(Y(124))}L${f(X(170))} ${f(Y(464))}H0Z" fill="url(#s7-gloss)"/>`);
  s.push(`<path d="M${f(X(604))} 0H${f(X(652))}L${f(X(604))} ${f(Y(96))}Z" fill="url(#s7-gloss2)"/>`);
  const lower = `M0 ${f(Y(466))}H${f(X(298))}Q${f(X(303))} ${f(Y(466))} ${f(X(307))} ${f(Y(470))}L${f(X(359))} ${f(Y(532))}Q${f(X(363))} ${f(Y(536))} ${f(X(369))} ${f(Y(536))}`
    + `H${f(X(731))}Q${f(X(737))} ${f(Y(536))} ${f(X(741))} ${f(Y(532))}L${f(X(793))} ${f(Y(470))}Q${f(X(797))} ${f(Y(466))} ${f(X(802))} ${f(Y(466))}H${W}V${TH}H0Z`;
  s.push(`<path d="${lower}" fill="url(#s7-lower)" stroke="#6a6a6a" stroke-width=".45"/>`);
  s.push(`<path d="M${f(X(496))} 0H${f(X(604))}V${f(Y(330))}Q${f(X(604))} ${f(Y(341))} ${f(X(593))} ${f(Y(341))}H${f(X(507))}Q${f(X(496))} ${f(Y(341))} ${f(X(496))} ${f(Y(330))}Z" fill="url(#s7-house)" stroke="#4a4a4a" stroke-width=".45"/>`);
  // ---- screws
  for (const [x, y] of [[158.5, 489], [941.5, 489], [160, 936], [941.5, 936], [160, 1185], [941.5, 1185]]) s.push(screw(x, y));

  // ---- centre housing: master / booth / panel-utility / shift
  s.push(tx(551, 66, "MASTER LEVEL", 3.4), shade(550, 103.5, 19), dots(550, 103.5, 30), `<circle cx="${f(X(579))}" cy="${f(Y(86.5))}" r=".75" fill="${INK}"/>`,
    tx(583, 86, "0", 2.6, { a: "start" }), tx(588.5, 87, "dB", 2.0, { a: "start" }), tx(524, 139, "−∞", 3.0), tx(572, 139, "+5", 3.0), tx(581, 140, "dB", 2.0, { a: "start" }));
  s.push(tx(550, 154, "BOOTH LEVEL", 3.4), shade(550, 189, 19), dots(550, 189, 30), tx(524, 228.5, "−∞", 3.0), tx(572, 228.5, "0", 3.0));
  s.push(tx(552, 247, "PANEL / −UTILITY", 3.0), `<circle cx="${f(X(507))}" cy="${f(Y(247))}" r=".4" fill="${INK}"/>`);
  s.push(box(530, 276, 569, 287, "#111", "#cfcfcf", 0.35, 0.35), tx(549.5, 281.5, "WAKE UP", 2.3));

  // ---- centre FX: BEAT ◀▶ plates, display window, LEVEL/DEPTH, TAP
  s.push(plate(444, 391, 500, 400, "◀PARAMETER", 2.4), plate(599, 391, 655, 400, "PARAMETER▶", 2.4));
  s.push(box(513, 352, 587, 393, "#0b0b0b", "#3a3a3a", 0.6, 0.4));
  s.push(tx(550, 400, "LEVEL/DEPTH", 3.4), shade(549.5, 437.5, 21), dots(549.5, 437.5, 32), tx(526, 476.5, "MIN", 2.8), tx(574, 476.5, "MAX", 2.8));
  s.push(plate(520, 525, 579, 536, "AUTO BPM", 2.6));

  // ---- channel / outer columns
  for (const c of [0, 1]) {
    const m = (x: number) => MIR(x, c), b = (x: number) => x + OB[c];
    // BROWSE / BACK / LOAD
    s.push(tx(b(209.5), 66, "BROWSE"), `<circle cx="${f(X(b(209.5)))}" cy="${f(Y(102.5))}" r="${f(L(31))}" fill="#000" stroke="#ececec" stroke-width="${f(L(4.2))}"/>`);
    s.push(tx(b(209.5) + 27, 154, "INST. DOUBLES", 2.3), `<circle cx="${f(X(b(209.5) + 1.5))}" cy="${f(Y(154))}" r=".3" fill="${INK}"/><circle cx="${f(X(b(209.5) + 4.5))}" cy="${f(Y(154))}" r=".3" fill="${INK}"/>`);
    s.push(plate(b(158), 204, b(192), 215, "VIEW", 2.6), plate(b(207), 214, b(261), 225, "PREPARE", 2.6));
    // LOOP
    s.push(tx(b(209.5), 241, "LOOP"), plate(b(158), 290, b(260), 301, "ACTIVE", 2.7));
    s.push(box(b(193), 313, b(219), 333, "#262626", "#111", 0.4, 0.3));
    s.push(plate(b(159), 341, b(198), 352, "IN", 2.6), plate(b(221), 341, b(260), 352, "OUT", 2.6));
    // input selector (USB A · LINE · PHONO · USB B), block shifted for CH 2
    const o = SELX[c];
    s.push(tx(324.5 + o, 71, "LINE", 2.8), tx(368.5 + o, 71, "PHONO", 2.8), laptop(306 + o, 85), tx(316 + o, 85, "A", 3.0), laptop(362 + o, 85), tx(373 + o, 85, "B", 3.0));
    for (let i = 0; i < 4; i++) s.push(`<circle cx="${f(X(331 + o + i * 6))}" cy="${f(Y(86))}" r=".45" fill="${INK}"/>`);
    s.push(box(320 + o, 94, 370 + o, 117, "#050505", "#3c3c3c", 0.8, 0.4));
    // TRIM / EQ / FILTER
    const tr = TRX[c], ex = EQX[c], fl = FLX[c];
    s.push(tx(tr, 154, "TRIM"), shade(tr, 187.5, 17), dots(tr, 187.5, 27), tx(tr - 22, 221.5, "−∞", 2.9), tx(tr + 22, 221.5, "+9", 2.9));
    for (const [ly, ky, nm] of [[63.5, 102.5, "HI"], [152.5, 189, "MID"], [241, 275, "LOW"]] as [number, number, string][]) {
      s.push(tx(ex, ly, nm), shade(ex, ky, 21), dots(ex, ky, 31, { top: "line" }), tx(ex - 24, ky + 35, "−∞", 2.9), tx(ex + 23.5, ky + 35, "+6", 2.9));
    }
    s.push(tx(fl + 2, 242.5, "FILTER"), shade(fl, 275, 20));
    s.push(`<path d="${arc(X(fl), Y(275), L(26.5), -146, -18)}" stroke="#ededed" stroke-width="${f(L(4))}" fill="none"/><path d="${arc(X(fl), Y(275), L(26.5), 18, 146)}" stroke="#ededed" stroke-width="${f(L(4))}" fill="none"/>`);
    s.push(tx(fl - 22.5, 315, "LPF", 2.8), tx(fl + 28, 315, "HPF", 2.8));
    // FX SELECT
    s.push(tx(m(226), 384, "FX SELECT", 3.3));
    const subs = c ? ["↻MIDI 2", "BANK A", "BANK B"] : ["BEAT FX", "SOFT FX", "↻MIDI 1"];
    [156, 206, 255].forEach((x0, i) => { const a = c ? 1100 - (x0 + 42) : x0; const k = c ? 2 - i : i; s.push(plate(a, 443, a + 42, 455, subs[k], 2.3)); });
    // FX lever housing + legends
    const lx = m(332.5);
    s.push(tx(lx, 404, "LOCK", 3.0), tx(lx, 415.5, "ON", 3.0), tx(m(338.5), 480, "ON", 3.0));
    const hx = c ? 652 : 356;
    s.push(`<rect x="${f(X(hx))}" y="${f(Y(405))}" width="${f(L(92))}" height="${f(L(77.5))}" rx="2.6" fill="#030303" stroke="#4a4a4a" stroke-width=".5"/>`);
    s.push(`<rect x="${f(X(hx + 4))}" y="${f(Y(409))}" width="${f(L(84))}" height="${f(L(69.5))}" rx="2" fill="#0c0c0c" stroke="#222" stroke-width=".3"/>`);
    // PARAMETER 1 / 2
    s.push(tx(m(240), 478.5, "PARAMETER 1", 3.2), box(Math.min(m(231), m(250)), 492, Math.max(m(231), m(250)), 513, "#262626", "#111", 0.4, 0.3),
      plate(Math.min(m(190), m(290)), 520, Math.max(m(190), m(290)), 531, "◀ PARAMETER 2 ▶", 2.6));
    // pad-mode sub labels
    const m0 = c ? 571 : 174;
    ["PITCH PLAY", "SLICER LOOP", "SAVED FLIP", "SCRATCH BANK"].forEach((t, i) => s.push(plate(m0 + i * 93, 580, m0 + i * 93 + 76, 592, t, 2.55)));
    // channel fader scale + slot
    const fc = c ? 678.5 : 421.5;
    for (let i = 0; i < 11; i++) {
      const y = 860 + i * 14;
      s.push(ln(fc - 40.5, y, fc - 8, y, "#e4e4e4", 0.45), ln(fc + 7, y, fc + 40.5, y, "#e4e4e4", 0.45));
    }
    s.push(box(fc - 4.5, 849, fc + 4.5, 1012, "#030303", "#3a3a3a", 1.2, 0.4));
  }
  // ---- sampler volume
  s.push(tx(203, 776, "SAMPLER", 3.2), tx(203, 788.5, "VOLUME", 3.2), shade(201, 811.5, 14), dots(201, 811.5, 20, { noDots: true }), tx(185, 841.5, "−∞", 2.8), tx(217.5, 841.5, "0", 2.8));
  // ---- level meter window
  s.push(box(502, 815, 598, 1007, "#040000", "#2a2a2b", 1, 0.6), box(502, 815, 598, 1007, "url(#s7-glare)", "none", 1));
  s.push(tx(514, 824, "CH1", 2.5), tx(550, 824, "MASTER", 2.5), tx(585, 824, "CH2", 2.5));
  const ROWS = [851.5, 869, 886, 903, 920, 937, 954, 971, 986];
  ["12", "9", "6", "3", "0", "−3", "−6", "−15", "−24"].forEach((v, i) => s.push(tx(532.5, ROWS[i], v, 2.4, { c: "#cfcfcf" }), tx(567.5, ROWS[i], v, 2.4, { c: "#cfcfcf" })));
  s.push(tx(532.5, 999, "dB", 2.4, { c: "#cfcfcf" }), tx(567.5, 999, "dB", 2.4, { c: "#cfcfcf" }));
  // ---- crossfader
  s.push(tx(550, 1078, "MAGVEL FADER PRO", 2.6, { ls: 0.15 }));
  s.push(box(465, 1128, 635, 1137, "#030303", "#3a3a3a", 1.2, 0.4));
  s.push(ln(483, 1090, 483, 1160, "#e6e6e6", 0.55), ln(617, 1090, 617, 1160, "#e6e6e6", 0.55));
  // ---- headphones
  s.push(phones(826, 780.5), tx(849, 782, "LEVEL", 3.2), shade(842.5, 811.5, 15.5), dots(842.5, 811.5, 21, { noDots: true }), tx(826, 843.5, "−∞", 2.8), tx(858.5, 843.5, "0", 2.8));
  s.push(phones(892, 780.5), tx(921, 782, "MIXING", 3.2), shade(918.5, 811.5, 15.5), `<path d="M${f(X(918.5))} ${f(Y(811.5) - L(21) - 1.1)}v2.2" stroke="${INK}" stroke-width=".55"/>`,
    tx(903.5, 843.5, "CUE", 2.6), tx(936.5, 843.5, "MASTER", 2.6));
  s.push(ln(851, 862.5, 851, 897.5, "#e6e6e6", 0.5), ln(911.5, 862.5, 911.5, 897.5, "#e6e6e6", 0.5), tx(850.5, 906, "CH1", 2.6), tx(912.5, 906, "CH2", 2.6));
  s.push(box(842.5, 877, 920, 885, "#030303", "#3a3a3a", 0.8, 0.35));
  // ---- model
  s.push(tx(872, 1178, "DJM-S7", 6.4), tx(872, 1194, "PERFORMANCE MIXER", 2.3));

  // ================= front band =================
  const fw = FX(977), fb = F0 + FH;
  s.push(`<path d="M0 ${f(F0)}H${f(fw)}V${f(fb - 13)}L${f(fw - 9)} ${f(fb)}H9L0 ${f(fb - 13)}Z" fill="url(#s7-front)" stroke="#000" stroke-width=".6"/>`);
  s.push(`<path d="M0 ${f(F0 + 0.3)}H${f(fw)}" stroke="#3a3a3a" stroke-width=".5"/>`);
  for (const [a, b] of [[152.5, 199], [901, 947.5]]) {
    s.push(`<rect x="${f(FX(a))}" y="${f(FY(109))}" width="${f(FL(b - a))}" height="${f(FL(213.5))}" rx="2.4" fill="url(#s7-guard)" stroke="#000" stroke-width=".5"/>`,
      `<rect x="${f(FX(a + 8))}" y="${f(FY(122))}" width="${f(FL(b - a - 18))}" height="${f(FL(187))}" rx="1.6" fill="#0b0b0b" stroke="#262626" stroke-width=".35"/>`);
  }
  // grey section header bars with legs
  const head = (x0: number, x1: number, y: number, t: string, legs: [boolean, boolean] = [true, true]) =>
    `<rect x="${f(FX(x0))}" y="${f(FY(y))}" width="${f(FL(x1 - x0))}" height="${f(FL(10))}" fill="#b3b3b3"/>`
    + (legs[0] ? `<rect x="${f(FX(x0))}" y="${f(FY(y))}" width="${f(FL(3))}" height="${f(FL(30))}" fill="#b3b3b3"/>` : "")
    + (legs[1] ? `<rect x="${f(FX(x1 - 3))}" y="${f(FY(y))}" width="${f(FL(3))}" height="${f(FL(30))}" fill="#b3b3b3"/>` : "")
    + T(FX((x0 + x1) / 2), FY(y + 5), t, 3.5, { c: "#141414" });
  s.push(head(235, 499, 106, "MIC"), head(509, 758.5, 106, "CROSSFADER"), head(235, 421, 216, "BLUETOOTH"), head(431, 499, 216, "AUX"), head(509, 629, 216, "CH1 CURVE"), head(639, 759, 216, "CH2 CURVE"));
  // mic
  s.push(ftx(255, 151, "OFF", 2.8), ftx(277.5, 151, "ON", 2.8), ftx(309, 142.5, "TALK", 2.8), ftx(309, 152.5, "OVER", 2.8),
    fln(260, 160, 296, 160, INK, 0.35), `<circle cx="${f(FX(277))}" cy="${f(FY(160))}" r=".45" fill="${INK}"/><circle cx="${f(FX(286))}" cy="${f(FY(160))}" r=".45" fill="${INK}"/>`);
  s.push(`<rect x="${f(FX(255))}" y="${f(FY(166))}" width="${f(FL(46.5))}" height="${f(FL(23))}" rx=".8" fill="#060606" stroke="#3c3c3c" stroke-width=".4"/>`,
    `<rect x="${f(FX(266))}" y="${f(FY(168))}" width="${f(FL(18))}" height="${f(FL(19))}" rx=".5" fill="#2c2c2c" stroke="#000" stroke-width=".3"/>`);
  s.push(ftx(381, 136.5, "LEVEL", 2.8), fdots(381.5, 178, 25, "dot", true), ftx(358.5, 209, "−∞", 2.6), ftx(401.5, 209, "0", 2.6));
  s.push(ftx(466, 136.5, "TONE", 2.8), fdots(466, 176, 25, "line", true), ftx(444, 209, "LOW", 2.4), ftx(483, 209, "HI", 2.4));
  // bluetooth / aux
  s.push(ftx(295, 246.5, "− PAIRING", 2.8), `<circle cx="${f(FX(296.5))}" cy="${f(FY(274))}" r="${f(FL(16.5))}" fill="#0a0a0a" stroke="#2a2a2a" stroke-width=".4"/>`);
  s.push(ftx(381, 237.5, "LEVEL", 2.8), fdots(381.5, 274, 25, "dot", true), ftx(358.5, 306, "−∞", 2.6), ftx(401.5, 306, "0", 2.6));
  s.push(ftx(466, 237.5, "LEVEL", 2.8), fdots(466, 274, 25, "dot", true), ftx(444, 306, "−∞", 2.6), ftx(487, 306, "0", 2.6));
  // crossfader section
  s.push(ftx(548, 127.5, "FEELING", 2.8), ftx(548, 138, "ADJUST", 2.8), fdots(548, 177.5, 25), ftx(524, 209, "LIGHT", 2.3), ftx(575, 209, "HEAVY", 2.3));
  s.push(ftx(634, 136.5, "REVERSE", 2.8), ftx(634, 155, "ON", 2.5), ftx(634, 202.5, "OFF", 2.5));
  s.push(ftx(718.5, 136.5, "CURVE", 2.8), fdots(718.5, 176, 25));
  {
    const y = FY(208), a = FX(690), b = FX(745);
    s.push(`<path d="M${f(a - 2)} ${f(y - 1)}Q${f(a)} ${f(y + 1.2)} ${f(a + 2)} ${f(y - 1)}M${f(a - 2)} ${f(y + 1)}Q${f(a)} ${f(y - 1.2)} ${f(a + 2)} ${f(y + 1)}" stroke="${INK}" stroke-width=".4" fill="none"/>`,
      `<path d="M${f(b - 2)} ${f(y + 1.1)}L${f(b - 1.4)} ${f(y - 1.1)}H${f(b + 1.4)}L${f(b + 2)} ${f(y + 1.1)}" stroke="${INK}" stroke-width=".4" fill="none"/>`);
  }
  // channel curves + reverse
  for (const [kx, rx] of [[548, 614], [718.5, 653.5]] as [number, number][]) {
    s.push(fdots(kx, 274, 25), curveGlyph(kx + 10, 240, 1, 0.9), curveGlyph(kx - 26, 305, 0, 0.8), curveGlyph(kx + 27, 305, 2, 0.8));
    s.push(ftx(rx - (kx < 600 ? 16 : -16), 237.5, "REVERSE", 2.6), ftx(rx, 251.5, "ON", 2.4), ftx(rx, 299, "OFF", 2.4));
  }
  // phones
  s.push(ftx(817.5, 136.5, "PHONES", 3.0), `<circle cx="${f(FX(817.5))}" cy="${f(FY(178.5))}" r="${f(FL(17.5))}" fill="#0a0a0a" stroke="#333" stroke-width=".4"/>`,
    `<circle cx="${f(FX(817.5))}" cy="${f(FY(178.5))}" r="${f(FL(13))}" fill="none" stroke="url(#s7-gold)" stroke-width="${f(FL(4.5))}"/><circle cx="${f(FX(817.5))}" cy="${f(FY(178.5))}" r="${f(FL(8.5))}" fill="#000"/>`,
    fln(817.5, 202.5, 817.5, 237.5, "#bdbdbd", 0.45), `<circle cx="${f(FX(817.5))}" cy="${f(FY(255))}" r="${f(FL(11))}" fill="#0a0a0a" stroke="#3a3a3a" stroke-width=".4"/><circle cx="${f(FX(817.5))}" cy="${f(FY(255))}" r="${f(FL(5.5))}" fill="#000" stroke="#555" stroke-width=".3"/>`);
  return s.join("");
}
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "black" | "white" | "silver" | "spun" | "select";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string; ptr: string }> = {
  black: { skirt: "url(#s7-skirt)", face: "url(#s7-kb)", ring: "#2a2a2a", teeth: "#000", ptr: "#f6f6f6" },
  white: { skirt: "url(#s7-wskirt)", face: "url(#s7-kb)", ring: "#bdbdbd", teeth: "#000", ptr: "#f6f6f6" },
  silver: { skirt: "url(#s7-skirt)", face: "url(#s7-ks)", ring: "#1b1b1b", teeth: "#2a2a2a", ptr: "#f8f8f8" },
  spun: { skirt: "#3c3c3c", face: "url(#s7-spun)", ring: "#1a1a1a", teeth: "#202020", ptr: "#fafafa" },
  select: { skirt: "url(#s7-skirt)", face: "url(#s7-kb)", ring: "#2a2a2a", teeth: "#000", ptr: "#f6f6f6" },
};
type KnobP = { cx: number; cy: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Printed value at `at` (fraction of travel, default 12 o'clock): pointer travel is split piecewise-linearly around it. */
  centre?: number; at?: number };
/** Knurled knob at millimetre centre (cx, cy), body radius r mm; the printed scale is part of the panel artwork. */
function Kn({ cx, cy, r, fin = "black", centre, at = 0.5, ...p }: KnobP) {
  const F = FIN[fin], tr = r * 0.82, teeth = Math.max(14, Math.round((2 * Math.PI * tr) / 1.15));
  const dead = p.disabled || !p.onChange;
  let q: Omit<KnobP, "cx" | "cy" | "r" | "fin" | "centre" | "at"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? at * (v - lo) / (c - lo) : at + (1 - at) * (v - c) / (hi - c));
    const inv = (u: number) => (u < at ? lo + (u / at) * (c - lo) : c + ((u - at) / (1 - at)) * (hi - c));
    q = { ...p, value: Math.max(0, m(p.value)), min: 0, max: 1, def: m(p.def), floor: undefined, format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  return (
    <>
      <SKnob x={cx} y={cy} r={r} {...q} tick="none" skirt={F.skirt} face={F.face} ring={F.ring} capFill={F.face} capScale={0.02} pointer={F.ptr} />
      <circle cx={cx} cy={cy} r={tr} fill="none" stroke={F.teeth} strokeWidth={r * 0.12} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`}
        opacity={dead ? 0.35 : 0.6} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Top-view knob at reference pixel (x, y), body radius r px. */
const TK = ({ x, y, r, ...p }: Omit<KnobP, "cx" | "cy" | "r"> & { x: number; y: number; r: number }) => <Kn cx={X(x)} cy={Y(y)} r={L(r)} {...p} />;
/** Front-band knob at front-image pixel (x, y), body radius r px. */
const FKn = ({ x, y, r, ...p }: Omit<KnobP, "cx" | "cy" | "r"> & { x: number; y: number; r: number }) => <Kn cx={FX(x)} cy={FY(y)} r={FL(r)} {...p} />;
/** Rectangular key from top-view pixel corners. */
const key = (x0: number, y0: number, x1: number, y1: number, rx = 1.1) => ({ x: X(Math.min(x0, x1)), y: Y(y0), w: L(Math.abs(x1 - x0)), h: L(y1 - y0), rx });
const two = (cx: number, a: string, b: string, size: number) =>
  [<tspan key="a" x={X(cx)} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={X(cx)} dy={size * 1.1}>{b}</tspan>];
const GKEY = { fill: "#262626", ring: "#5a5a5a", ringWidth: 0.6, textColor: "#ededed" };
const ORANGE = { fill: "#0c0702", ring: "#ffaf02", ringWidth: 1.25, textColor: "#ffb020" };
const RED = { fill: "#160909", ring: "#fa8979", ringWidth: 1.25, textColor: "#ff7a6a" };
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });

/** Two-position vertical slide/toggle switch (front panel REVERSE). */
function Toggle({ x, y, w, h, on, onToggle, aria, title }: { x: number; y: number; w: number; h: number; on: boolean; onToggle?: () => void; aria: string; title?: string }) {
  const live = !!onToggle;
  const kd = (e: KeyboardEvent) => { if (live && (e.key === " " || e.key === "Enter")) { onToggle!(); e.preventDefault(); } };
  const lh = h * 0.46;
  return (
    <g role="switch" aria-checked={on} aria-label={aria} aria-disabled={!live} tabIndex={live ? 0 : -1} className={live ? "s-push" : "s-push dead"}
      onClick={live ? onToggle : undefined} onKeyDown={kd} style={{ cursor: live ? "pointer" : "not-allowed" }}>
      <title>{title ?? `${aria}: ${on ? "ON" : "OFF"}`}</title>
      <rect x={x} y={y} width={w} height={h} rx={0.7} fill="#060606" stroke="#d0d0d0" strokeWidth={0.4} />
      <rect x={x + 0.6} y={on ? y + 0.6 : y + h - 0.6 - lh} width={w - 1.2} height={lh} rx={0.4} fill="#3a3a3a" stroke="#000" strokeWidth={0.25} />
      <path d={`M${x + 1.2} ${(on ? y + 0.6 : y + h - 0.6 - lh) + lh / 2}h${w - 2.4}`} stroke="#777" strokeWidth={0.35} />
    </g>
  );
}

/** Keyboard stepping for three-position (detented) knobs: arrows / PageUp / PageDown move one position. */
function Steps3({ pos, pick, children }: { pos: number; pick: (u: number) => void; children: ReactNode }) {
  const kd = (e: KeyboardEvent) => {
    const d = e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "PageUp" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "PageDown" ? -1 : 0;
    if (!d) return;
    e.stopPropagation(); e.preventDefault();
    pick(Math.min(1, Math.max(0, Math.round(pos * 2) / 2 + d * 0.5)));
  };
  return <g onKeyDownCapture={kd}>{children}</g>;
}

/** LED column using the printed scale (+12 … −24 dB, 0 dB = −12 dBFS, so the top red LED is 0 dBFS). */
function Leds({ x, peak, label, ys, k = 1 }: { x: number; peak: number; label: string; ys: number[]; k?: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const scale = [12, 9, 6, 3, 0, -3, -6, -15, -24];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {scale.map((v, i) => {
        const on = db >= v - 12;
        const col = v >= 12 ? "#e54946" : v >= 0 ? "#fba12f" : "#d5f041";
        const off = v >= 12 ? "#3a0c08" : v >= 0 ? "#3a2408" : "#2c3608";
        return <rect key={v} x={X(x) - 0.75} y={Y(ys[i]) - 1.55} width={1.5} height={3.1} rx={0.25} fill={on ? col : off} opacity={on ? k : 1} />;
      })}
    </g>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const FREV = "s7.fader_reverse";
const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const dim = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, m = (x: number) => Math.round(26 + (x - 26) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
};

// --- beat FX (22 engine effects, ADR-068; the S7's own list could not be read, it follows the DJM-S11's) ---------------------
const BEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];
const REV_PCT = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const beatTxt = (b: number) => (b >= 1 ? String(b) : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
/** list: the BEAT ◀▶ values are a fixed list (FADER PITCH octaves, FADER SYNTH base level); shape: `beat_fx_shape` of the voice
 *  (SINE 0, SAW 0.5, SQUARE 1); fader: the channel fader is the control (engine: volume bypassed while on); start: first value. */
type FxDef = { id: number; min: number; max: number; pct?: boolean; list?: number[]; shape?: number; fader?: boolean; start?: number };
const SYNTH_LV = [-3, -2, -1, 0, 1, 2, 3];
const FXT: Record<string, FxDef> = {
  ECHO: { id: 1, min: 1 / 32, max: 16 }, SPIRAL: { id: 3, min: 1 / 16, max: 16 }, HELIX: { id: 15, min: 1 / 16, max: 16 }, DELAY: { id: 0, min: 1 / 32, max: 4 },
  REVERB: { id: 4, min: 0, max: 0, pct: true }, "VINYL BRAKE": { id: 14, min: 1 / 16, max: 64 }, FLANGER: { id: 6, min: 1 / 16, max: 64 }, PHASER: { id: 7, min: 1 / 16, max: 64 },
  TRANS: { id: 10, min: 1 / 16, max: 16 }, ROLL: { id: 11, min: 1 / 16, max: 16 },
  "BACK SPIN": { id: 25, min: 1 / 16, max: 64 }, "DUCKING ECHO": { id: 18, min: 1 / 32, max: 16 }, "ECHO OUT": { id: 19, min: 1 / 32, max: 16 },
  "HP FILTER": { id: 22, min: 1 / 16, max: 64 }, "LP FILTER": { id: 23, min: 1 / 16, max: 64 },
  "ONE-SHOT SPIN": { id: 34, min: 1 / 16, max: 64 }, "ONE-SHOT BRAKE": { id: 35, min: 1 / 16, max: 64 }, KILL: { id: 36, min: 1 / 32, max: 64 },
  "FADER PITCH": { id: 37, min: 0, max: 0, list: [-2, -1, 1, 2], fader: true, start: 1 },
  "FADER SYNTH SINE": { id: 24, min: 0, max: 0, list: SYNTH_LV, shape: 0, fader: true, start: 0 },
  "FADER SYNTH SAW": { id: 24, min: 0, max: 0, list: SYNTH_LV, shape: 0.5, fader: true, start: 0 },
  "FADER SYNTH SQUARE": { id: 24, min: 0, max: 0, list: SYNTH_LV, shape: 1, fader: true, start: 0 },
};
const FX_NAMES = Object.keys(FXT);
const PRINT = ["ECHO", "BACK SPIN", "FLANGER", "REVERB", "VINYL BRAKE", "PHASER"];
/** Two-line key labels (the key shows the assigned effect). */
const KEY_LABEL = (name: string): [string, string?] => name === "FADER SYNTH SINE" ? ["SYNTH", "SINE"] : name === "FADER SYNTH SAW" ? ["SYNTH", "SAW"] : name === "FADER SYNTH SQUARE" ? ["SYNTH", "SQUARE"]
  : (() => { const i = name.indexOf(" "); return i < 0 ? [name] : [name.slice(0, i), name.slice(i + 1)]; })();
/** What each type does, from the DJM-S11 manual (key tooltips). */
const FX_NOTE: Record<string, string> = {
  "BACK SPIN": "cyclic: the reverse spin restarts every cycle (BEAT)", "VINYL BRAKE": "cyclic: the brake restarts every cycle (BEAT)",
  "ONE-SHOT SPIN": "once per engage: BEAT = reverse playback time, then silence until the lever is released", "ONE-SHOT BRAKE": "once per engage: BEAT = brake time, then the sound stays stopped until the lever is released",
  KILL: "BEAT = attenuation time, then muted",
  "FADER PITCH": "BEAT = maximum pitch change in octaves; the CHANNEL FADER sets the pitch and no longer the volume while it is on",
  "FADER SYNTH SINE": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on",
  "FADER SYNTH SAW": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on",
  "FADER SYNTH SQUARE": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on",
};
const fxValues = (name: string | null) => { const d = name ? FXT[name] : null; return !d ? BEATS : d.pct ? REV_PCT : d.list ?? BEATS.filter((b) => b >= d.min - 1e-9 && b <= d.max + 1e-9); };
const fxTime = (name: string | null, val: number) => (name && FXT[name]?.pct ? val / 100 : val);
/** BEAT ◀▶ value as printed: beat fraction, REVERB %, FADER PITCH octaves / FADER SYNTH level with sign. */
const fxBeatTxt = (name: string | null, b: number) => { const d = name ? FXT[name] : null; return d?.pct ? `${b}%` : d?.list ? (b > 0 ? `+${b}` : String(b)) : beatTxt(b); };
/** FX SELECT modes (SHIFT + key): colour of the keys and of the lever LED (operating instructions, FX SELECT mode table). */
const MODES = [
  { name: "BEAT FX", col: "#1f7bff" }, { name: "SOFTWARE FX", col: "#5fd8ff" }, { name: "LOOP MIDI 1", col: "#3fe04a" },
  { name: "LOOP MIDI 2", col: "#f4e600" }, { name: "BANK A", col: "#ff3c3c" }, { name: "BANK B", col: "#ff5fc8" },
];
type LmFn = { k: "hot"; slot: number } | { k: "key"; dir: 1 | -1 } | { k: "censor" } | { k: "mute" } | { k: "sampler"; slot: number };
/** Loop MIDI defaults for Serato DJ Pro (lever ON; the function repeats at the BEAT interval while the lever is on). */
const LOOP_MIDI: LmFn[][] = [
  [{ k: "sampler", slot: 1 }, { k: "sampler", slot: 2 }, { k: "sampler", slot: 3 }, { k: "hot", slot: 0 }, { k: "hot", slot: 1 }, { k: "hot", slot: 2 }],
  [{ k: "key", dir: 1 }, { k: "key", dir: -1 }, { k: "censor" }, { k: "hot", slot: 0 }, { k: "sampler", slot: 1 }, { k: "mute" }],
];
const lmName = (fn: LmFn) => fn.k === "hot" ? `HOT CUE ${fn.slot + 1}` : fn.k === "key" ? (fn.dir > 0 ? "KEY UP" : "KEY DOWN") : fn.k === "censor" ? "CENSOR" : fn.k === "mute" ? "MUTE" : `SAMPLER ${fn.slot}`;
const COLOR_FX: [string, number][] = [["FILTER", 0], ["DUB ECHO", 5], ["NOISE", 2], ["PITCH", 7], ["WIDE FILTER", 8]];
const STORE = "s7.fx";
/** Stored assignments from before ADR-068 used one "FADER SYNTH" (one saw voice): it is the SINE/SAW/SQUARE choice now — keep the saw voice it had. */
const OLD_NAME = (x: string) => (x === "FADER SYNTH" ? "FADER SYNTH SAW" : x);
type Bank = { slots: string[]; filter: number };
type FxStore = { slots: string[]; filter: number; banks: [Bank, Bank]; fstart: boolean; led: number; bank: number; subs: Record<string, number> };
const migrate = (c: FxStore): FxStore => ({ ...c, slots: c.slots.map(OLD_NAME), banks: c.banks.map((b) => ({ ...b, slots: b.slots.map(OLD_NAME) })) as [Bank, Bank], subs: c.subs ?? {} });
const DEF_STORE = (): FxStore => ({ slots: [...PRINT], filter: 0, banks: [{ slots: [...PRINT], filter: 0 }, { slots: [...PRINT], filter: 0 }], fstart: false, led: 1, bank: 0, subs: {} });
/** Beat FX sub parameter (1–9, SHIFT + ◀PARAMETER / PARAMETER▶) as the DJM-S11 manual lists it per effect (the S7 manual could not
 *  be read), and the engine control it drives (value (n − 1)/8): ECHO/REVERB HPF cut-off → beat_fx_hpf (1 = off … 9 = 8 kHz),
 *  DELAY swing → beat_fx_swing, SPIRAL speed / VINYL BRAKE brake speed → beat_fx_rate (5 = ×1, 1 = ×¼, 9 = ×4), FLANGER/PHASER
 *  depth → beat_fx_mod_depth, ROLL mute amount → beat_fx_mute, TRANS duty → beat_fx_param (gate 0.1…0.9). Starting values = the
 *  engine's defaults for the type. HELIX speed and BACK SPIN spin speed → beat_fx_rate; DUCKING ECHO / ECHO OUT HPF → beat_fx_hpf.
 *  ONE-SHOT SPIN brake speed / ONE-SHOT BRAKE spin speed / KILL attenuation curve → beat_fx_param (n − 1)/8. HP/LP FILTER "cycle to
 *  finely fluctuate the effect" → beat_fx_fine (n − 1)/8; the manual gives no factory value and no off state, so it is sent only
 *  once the parameter was moved (untouched: −1 = no fine fluctuation). FADER PITCH / FADER SYNTH sub parameter = scale list →
 *  beat_fx_scale (mapping below; AUTO SCALE plays MAJOR — no key detection; JAPANESE / CHINESE / HAWAIIAN / RYUKYU are textbook
 *  note sets, the manuals publish only the names). */
const PITCH_SCALES = ["LINEAR", "CHROMATIC", "MAJOR", "MINOR", "MAJOR P", "MINOR P", "4STEP"], PITCH_SCALE_ID = [0, 1, 2, 3, 5, 6, 11];
const SYNTH_SCALES = ["AUTO SCALE", "MAJOR", "MINOR", "MINOR H", "JAPANESE", "CHINESE", "HAWAIIAN", "RYUKYU", "2OCT ANALOG"], SYNTH_SCALE_ID = [2, 2, 3, 4, 7, 8, 9, 10, 0];
const SYNTH_NAMES = ["FADER SYNTH SINE", "FADER SYNTH SAW", "FADER SYNTH SQUARE"];
const SUB_NAME: Record<string, string> = { "DUCKING ECHO": "HPF cut-off", "ECHO OUT": "HPF cut-off", "BACK SPIN": "spin speed", "HP FILTER": "fine fluctuation cycle", "LP FILTER": "fine fluctuation cycle", ECHO: "HPF cut-off", SPIRAL: "speed", HELIX: "speed", DELAY: "swing", REVERB: "HPF cut-off", "VINYL BRAKE": "brake speed",
  FLANGER: "flanger depth", PHASER: "phaser depth", TRANS: "duty", ROLL: "mute amount", "ONE-SHOT SPIN": "brake speed", "ONE-SHOT BRAKE": "spin speed", KILL: "attenuation curve", "FADER PITCH": "scale",
  "FADER SYNTH SINE": "scale", "FADER SYNTH SAW": "scale", "FADER SYNTH SQUARE": "scale" };
const SUB_ID: Record<string, string> = { ECHO: "beat_fx_hpf", REVERB: "beat_fx_hpf", "DUCKING ECHO": "beat_fx_hpf", "ECHO OUT": "beat_fx_hpf", HELIX: "beat_fx_rate", "BACK SPIN": "beat_fx_rate", DELAY: "beat_fx_swing", SPIRAL: "beat_fx_rate", "VINYL BRAKE": "beat_fx_rate",
  FLANGER: "beat_fx_mod_depth", PHASER: "beat_fx_mod_depth", ROLL: "beat_fx_mute", TRANS: "beat_fx_param", "ONE-SHOT SPIN": "beat_fx_param", "ONE-SHOT BRAKE": "beat_fx_param", KILL: "beat_fx_param",
  "HP FILTER": "beat_fx_fine", "LP FILTER": "beat_fx_fine", "FADER PITCH": "beat_fx_scale", "FADER SYNTH SINE": "beat_fx_scale", "FADER SYNTH SAW": "beat_fx_scale", "FADER SYNTH SQUARE": "beat_fx_scale" };
const SUB_DEF: Record<string, number> = { ECHO: 1, REVERB: 1, "DUCKING ECHO": 1, "ECHO OUT": 1, HELIX: 5, "BACK SPIN": 5, DELAY: 1, SPIRAL: 5, "VINYL BRAKE": 5, FLANGER: 9, PHASER: 9, ROLL: 1, TRANS: 5,
  "ONE-SHOT SPIN": 5, "ONE-SHOT BRAKE": 5, KILL: 5, "HP FILTER": 1, "LP FILTER": 1, "FADER PITCH": 1, "FADER SYNTH SINE": 1, "FADER SYNTH SAW": 1, "FADER SYNTH SQUARE": 1 };
/** Value names of the list-type sub parameters (the OLED shows the name). */
const SUB_TXT: Record<string, string[]> = { "FADER PITCH": PITCH_SCALES, "FADER SYNTH SINE": SYNTH_SCALES, "FADER SYNTH SAW": SYNTH_SCALES, "FADER SYNTH SQUARE": SYNTH_SCALES };
const SUB_MAX = (nm: string | null) => (nm && SUB_TXT[nm] ? SUB_TXT[nm].length : 9);
/** Engine value of sub parameter k (default (k − 1)/8). */
const subVal = (nm: string, k: number) => nm === "FADER PITCH" ? PITCH_SCALE_ID[k - 1] ?? 0 : SYNTH_NAMES.includes(nm) ? SYNTH_SCALE_ID[k - 1] ?? 2 : (k - 1) / 8;
/** Sent only after the parameter was moved (the manual gives no factory value for it). */
const SUB_UNTOUCHED_DEFAULT = new Set(["HP FILTER", "LP FILTER"]);
const SUB_RESET: Record<string, number> = { beat_fx_param: -1, beat_fx_hpf: 0, beat_fx_swing: 0, beat_fx_rate: -1, beat_fx_mod_depth: -1, beat_fx_mute: -1, beat_fx_fine: -1, beat_fx_scale: 0, beat_fx_shape: -1 };
const SUB_OK = new Set(Object.keys(SUB_ID));
const subWant = (name: string | null, k: number, touched = true): Record<string, number> => {
  const sh: Record<string, number> = name && FXT[name]?.shape != null ? { beat_fx_shape: FXT[name].shape! } : {};
  if (!name || !SUB_ID[name] || (!touched && SUB_UNTOUCHED_DEFAULT.has(name))) return { ...SUB_RESET, ...sh };
  return { ...SUB_RESET, ...sh, [SUB_ID[name]]: subVal(name, k) };
};

// --- pad modes (Serato DJ Pro layout printed on the unit) ----------------------------------------------------------------
type Mode = "hotcue" | "roll" | "savedloop" | "sampler" | "pitchplay" | "slicer" | "savedflip" | "scratchbank" | "gatecue" | "cueloop" | "autoloop" | "transport";
const MKEY: { label: string; col: string; base: Mode; shift: Mode; twice: Mode }[] = [
  { label: "HOT CUE", col: "#fcfc44", base: "hotcue", shift: "pitchplay", twice: "gatecue" },
  { label: "ROLL", col: "#65f542", base: "roll", shift: "slicer", twice: "cueloop" },
  { label: "SAVED LOOP", col: "#1f81ff", base: "savedloop", shift: "savedflip", twice: "autoloop" },
  { label: "SAMPLER", col: "#fd5e5d", base: "sampler", shift: "scratchbank", twice: "transport" },
];
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", roll: "ROLL", savedloop: "SAVED LOOP", sampler: "SAMPLER", pitchplay: "PITCH PLAY", slicer: "SLICER LOOP",
  savedflip: "SAVED FLIP", scratchbank: "SCRATCH BANK", gatecue: "GATE CUE", cueloop: "CUE LOOP", autoloop: "AUTO LOOP", transport: "TRANSPORT" };
const NOPAD: Partial<Record<Mode, string>> = {
  sampler: "DJ-software sampler slots — SUBMOTIF has no sample player",
  savedflip: "Serato Flip recordings (no SUBMOTIF equivalent)",
  scratchbank: "Serato Scratch Bank slots (no SUBMOTIF equivalent)",
};
const HC = ["#fa8979", "#feb37c", "#4cbbff", "#fede71", "#6bea89", "#f7abff", "#44eaf3", "#b5aaff"];
const ROLL_START = [1 / 32, 1 / 16, 1 / 8, 1 / 4];
const PP_RANGES = [[4, 5, 6, 7, 0, 1, 2, 3], [0, 1, 2, 3, -4, -3, -2, -1], [-3, -2, -1, 0, -7, -6, -5, -4]];  // up, middle, down
const PP_NAMES = ["UP", "MIDDLE", "DOWN"];
const SLICE_DOM = [2, 4, 8, 16, 32, 64], SLICE_Q = [1 / 8, 1 / 4, 1 / 2, 1];
const TRANSPORT_FN = ["pitch bend −", "pitch bend +", "pitch nudge − (SHIFT: reset)", "pitch nudge + (SHIFT: reset)", "key lock", "sync (SHIFT: off)", "temp cue (SHIFT: previous track)", "play/stop (SHIFT: stutter)"];
type Notify = (m: string, k?: any) => void;

type SLoop = { id: string; a: number; b: number };

/** One deck's performance section (pads, pad modes, PARAMETER, loop keys) driven through the transport API. */
function useDeck(c: number, d: DeckView | undefined, live: boolean, shift: boolean, unshift: () => void, notify: Notify, set: S) {
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then((x) => setDetail(x ?? null)).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); }, [d?.asset_id]);
  const [top, setTop] = useState<Mode>("hotcue");
  const [bottom, setBottom] = useState<Mode | null>(null);
  const held = useRef<number | null>(null);
  const [rollRange, setRollRange] = useState(2);
  const [autoBeats, setAutoBeats] = useState(4);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const ownSlip = useRef(false);
  const cueSampler = useRef(false);
  const [cueLoopPad, setCueLoopPad] = useState<number | null>(null);
  const [autoPad, setAutoPad] = useState<number | null>(null);
  const [pp, setPp] = useState({ range: 1, off: 0, cue: -1 });
  const [slice, setSlice] = useState<{ dom: number; q: number; start: number | null }>({ dom: 2, q: 3, start: null });
  const skey = `s7.savedloops.${d?.asset_id ?? ""}`;
  // pad → library cue id of its saved loop (the loop itself is a memory loop in the library, so it stays with the track)
  const [slotIds, setSlotIds] = useState<(string | null)[]>(Array(8).fill(null));
  useEffect(() => { try { const j = JSON.parse(localStorage.getItem(skey) ?? "null"); setSlotIds(Array.isArray(j) && j.length === 8 ? j.map((x) => (typeof x === "string" ? x : null)) : Array(8).fill(null)); } catch { setSlotIds(Array(8).fill(null)); } }, [skey]);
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
  const slotOfLoop = saved.findIndex((s) => !!s && near(s));
  const modeOf = (i: number): Mode => (bottom && i >= 4 ? bottom : top);
  const mainMode = top;
  const play = (): TransportCmd => ({ action: "play", quantize: false });

  const resize = (k: number) => {
    if (!loopOn) return false;
    const len = (loopB - loopA) * k;
    if (len < sr * 0.004 || loopA + len > (d?.duration_s ?? 0) * sr) return true;
    run({ action: "loop_set", start: loopA, end: loopA + len });
    if (slotOfLoop >= 0) storeSlot(slotOfLoop, loopA, loopA + len);
    return true;
  };
  const moveLoop = (dir: number) => {
    if (!loopOn || !fpb) return;
    const beats = (loopB - loopA) / fpb;
    run({ action: "beat_jump", beats: dir * beats });
    if (slotOfLoop >= 0) { const dl = dir * (loopB - loopA); if (loopA + dl >= 0) storeSlot(slotOfLoop, loopA + dl, loopB + dl); }
  };
  const setDomain = (dom: number) => {
    if (!fpb || !has) { setSlice((s) => ({ ...s, dom, start: null })); return; }
    const start = snap(pos);
    setSlice((s) => ({ ...s, dom, start }));
    run({ action: "loop_set", start, end: start + SLICE_DOM[dom] * fpb });
  };
  const changeMode = (m: Mode, b: Mode | null = null) => {
    if (top === "slicer" && m !== "slicer" && has) run({ action: "loop_exit" });
    setTop(m); setBottom(b); setActive(null);
    if (m === "slicer") { if (!fpb && has) notify("Slicer Loop needs a track with a beat grid", "warn"); setDomain(slice.dom); }
  };
  const modeDown = (k: number) => {
    const mk = MKEY[k], h = held.current;
    held.current = k;
    if (h != null && h !== k) { changeMode(MKEY[h].base, mk.base); return; }  // combo pads: first key top row, second key bottom row
    if (shift) {
      unshift();
      if (top === mk.shift) { notify(NA(`User mode ${k + 1} (pads MIDI-mapped to DJ-software functions)`), "warn"); return; }  // SHIFT + press twice
      changeMode(mk.shift); return;
    }
    if (top === mk.base && !bottom) changeMode(mk.twice);
    else if (top === mk.twice) changeMode(mk.base);
    else changeMode(mk.base);
  };
  const modeUp = (k: number) => { if (held.current === k) held.current = null; };
  const modeLit = (k: number) => { const mk = MKEY[k]; return [top, bottom].some((m) => m === mk.base || m === mk.shift || m === mk.twice); };
  const modeBlink = (k: number) => { const mk = MKEY[k]; return [top, bottom].some((m) => m === mk.shift || m === mk.twice); };

  const param = (dir: -1 | 1) => {
    const m = mainMode;
    if (m === "roll") setRollRange((r) => clampN(r + dir, 0, 3));
    else if (m === "autoloop") { if (shift && loopOn) { unshift(); moveLoop(dir); } else if (!resize(dir < 0 ? 0.5 : 2)) setRollRange((r) => clampN(r + dir, 0, 3)); }
    else if (m === "savedloop" || m === "cueloop") resize(dir < 0 ? 0.5 : 2);
    else if (m === "pitchplay") { if (shift) { unshift(); setPp((p) => ({ ...p, off: clampN(p.off + dir, -5, 5) })); } else setPp((p) => ({ ...p, range: clampN(p.range - dir, 0, 2) })); }
    else if (m === "slicer") { if (shift) { unshift(); setDomain(clampN(slice.dom + dir, 0, SLICE_DOM.length - 1)); } else setSlice((s) => ({ ...s, q: clampN(s.q + dir, 0, 3) })); }
    else if (m === "sampler") notify(NA("sampler banks of the DJ software (SUBMOTIF has no sample player)"), "warn");
  };
  const paramTitle = ({ roll: `Roll range ${beatTxt(ROLL_START[rollRange])}–${beatTxt(ROLL_START[rollRange] * 128)}`, autoloop: "Loop length ½ / ×2 (SHIFT: move loop); no loop: pad range",
    savedloop: "Loop length ½ / ×2", cueloop: "Loop length ½ / ×2", pitchplay: `Pitch range ${PP_NAMES[pp.range]} (SHIFT: ±1 semitone, offset ${pp.off})`,
    slicer: `Quantize ${beatTxt(SLICE_Q[slice.q])} (SHIFT: domain ${SLICE_DOM[slice.dom]} beats)` } as Partial<Record<Mode, string>>)[mainMode] ?? "No PARAMETER function in this pad mode";

  /** Call hot cue q from pad i. Playing: slip jump (with SLIP on, release returns to where the track would have been;
   *  without SLIP a plain jump). Paused: jump and play. A hot cue that carries a loop end (hot loop) starts that loop. */
  const callHot = (q: CueInfo, i: number) => {
    if (q.loop_end_frame != null) run({ action: "loop_set", start: q.frame, end: q.loop_end_frame }, { action: "seek", frame: q.frame }, ...(d?.playing ? [] : [play()]));
    else if (d?.playing) { setActive(i); run({ action: "slip_jump", frame: q.frame, hold: true }); }
    else run({ action: "seek", frame: q.frame }, play());
  };
  const setHot = async (i: number) => { if (!d?.asset_id) return; try { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); } catch (e) { notify(errText(e), "err"); } };
  const padDown = async (i: number) => {
    if (!has) return;
    const m = modeOf(i), q = hot[i];
    switch (m) {
      case "hotcue":
        if (shift && q) { unshift(); try { await api.deleteCue(q.id); reload(); } catch (e) { notify(errText(e), "err"); } }
        else if (q) callHot(q, i); else setHot(i);
        return;
      case "gatecue":
        if (shift && q) { unshift(); run({ action: "seek", frame: q.frame }, play()); return; }  // SHIFT: plays on after release
        if (q) { setActive(i); run({ action: "seek", frame: q.frame }, play()); } else setHot(i);
        return;
      case "pitchplay": {
        if (shift) { unshift(); if (q) setPp((p) => ({ ...p, cue: i })); return; }
        set("key_shift", c, clampN(PP_RANGES[pp.range][i] + pp.off, -12, 12));
        const tq = hot[pp.cue] ?? hot.find(Boolean);
        if (tq) run({ action: "seek", frame: tq.frame }, play());
        return;
      }
      case "roll": case "slicer": {
        if (m === "slicer" && (!fpb || slice.start == null)) { notify("Slicer Loop needs a track with a beat grid", "warn"); return; }
        ownSlip.current = !d?.slip;
        setActive(i);
        const pre: TransportCmd[] = ownSlip.current ? [{ action: "slip", on: true }] : [];
        if (m === "roll") run(...pre, { action: "loop", beats: ROLL_START[rollRange] * 2 ** i });
        else { const sec = (SLICE_DOM[slice.dom] * fpb!) / 8, a = slice.start! + i * sec; run(...pre, { action: "loop_set", start: a, end: a + sec * SLICE_Q[slice.q] }); }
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
        if (q) run({ action: "seek", frame: q.frame }, { action: "loop", beats: autoBeats });
        else { await setHot(i); run({ action: "loop", beats: autoBeats }); }
        return;
      case "autoloop": {
        if (autoPad === i && loopOn) { setAutoPad(null); run({ action: "loop_exit" }); return; }
        setAutoPad(i); run({ action: "loop", beats: ROLL_START[rollRange] * 2 ** i });
        return;
      }
      case "transport":
        if (i === 0 || i === 1) { setActive(i); run({ action: "nudge", amount: i ? 0.04 : -0.04 }); }
        else if (i === 2 || i === 3) { if (shift) { unshift(); run({ action: "rate", rate: 1 }); } else run({ action: "rate", rate: clampN((d?.rate ?? 1) + (i === 3 ? 0.001 : -0.001), 0.25, 3) }); }
        else if (i === 4) { if (shift) { unshift(); notify(NA("Serato DVS playback modes"), "warn"); } else run({ action: "keylock", on: !d?.keylock }); }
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
  const padUp = (i: number) => {
    if (active !== i) return;
    const m = modeOf(i);
    setActive(null);
    const post: TransportCmd[] = ownSlip.current ? [{ action: "slip", on: false }] : [];
    if (m === "roll") run({ action: "loop_exit" }, ...post);
    else if (m === "slicer") run({ action: "loop_exit" }, ...post, ...(slice.start != null && fpb ? [{ action: "loop_set", start: slice.start, end: slice.start + SLICE_DOM[slice.dom] * fpb } as TransportCmd] : []));
    else if (m === "hotcue") run({ action: "slip_jump", frame: 0, hold: false });
    else if (m === "gatecue") run({ action: "pause" });
    else if (m === "transport") { if (i < 2) run({ action: "nudge", amount: 0 }); if (i === 6 && !cueSampler.current) run({ action: "cue_up" }); }
  };
  /** Pad LED colour + function text for the hover title. */
  const padView = (i: number): { fill: string; lit: boolean; title: string; dead?: string } => {
    const m = modeOf(i), q = hot[i], on = active === i;
    if (NOPAD[m]) return { fill: "#262626", lit: false, title: "", dead: NOPAD[m] };
    switch (m) {
      case "hotcue": case "gatecue": case "cueloop": return { fill: q ? (on || (m === "cueloop" && cueLoopPad === i && loopOn) ? "#ffffff" : HC[i]) : "#262626", lit: !!q,
        title: `${MODE_NAME[m]} ${i + 1}: ${q ? (m === "hotcue" ? "call (SHIFT+pad deletes)" : m === "gatecue" ? "plays while held (SHIFT: keeps playing)" : "loop from this cue (again: cancel)") : "set at the playhead"}` };
      case "pitchplay": { const st = clampN(PP_RANGES[pp.range][i] + pp.off, -12, 12); return { fill: st === 0 ? "#f0e8ff" : dim("#b05cff", 0.45 + Math.min(1, Math.abs(st) / 8) * 0.55), lit: true,
        title: `Pitch Play ${st > 0 ? "+" : ""}${st} semitones from hot cue ${pp.cue >= 0 ? pp.cue + 1 : "(first set)"}; SHIFT+pad selects the hot cue` }; }
      case "roll": case "autoloop": { const b = ROLL_START[rollRange] * 2 ** i, act = on || (m === "autoloop" && autoPad === i && loopOn);
        return { fill: act ? "#ffffff" : dim(m === "roll" ? "#65f542" : "#1f8fff", 0.55), lit: true, title: `${MODE_NAME[m]} ${beatTxt(b)} beat${b > 1 ? "s" : ""}` }; }
      case "savedloop": { const s = saved[i]; return { fill: s ? (near(s) ? "#ffffff" : "#2f6bff") : "#262626", lit: !!s, title: s ? `Saved loop ${i + 1}: activate / cancel (SHIFT: play from loop start)` : `Saved loop ${i + 1}: empty — press during a loop to save it` }; }
      case "slicer": { const st = slice.start, sec = fpb ? (SLICE_DOM[slice.dom] * fpb) / 8 : 0, cur = st != null && sec ? Math.floor((pos - st) / sec) : -1;
        return { fill: on ? "#ffffff" : cur === i ? "#40e0d0" : dim("#40e0d0", 0.4), lit: true, title: `Slicer section ${i + 1} of ${SLICE_DOM[slice.dom]} beats (quantize ${beatTxt(SLICE_Q[slice.q])})` }; }
      case "transport": { const lit = i === 4 ? !!d?.keylock : i === 5 ? !!d?.sync : i === 7 ? !!d?.playing : on;
        return { fill: lit ? ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffb000", "#2f8cff", "#ff9330", "#3fdc5c"][i] : "#4a4a4a", lit, title: `Transport: ${TRANSPORT_FN[i]}` }; }
    }
    return { fill: "#262626", lit: false, title: "" };
  };
  // loop section
  const autoLoop = () => { if (!has) return; if (shift) { unshift(); run(loopOn ? { action: "loop_exit" } : { action: "reloop" }); } else run(loopOn ? { action: "loop_exit" } : { action: "loop", beats: autoBeats }); };
  const half = () => {
    if (shift) { unshift(); if (mainMode === "savedloop" && loopOn) moveLoop(-1); else if (has) { setLoopIn(snap(pos)); notify(`Deck ${c + 1}: loop in set`, "info"); } return; }
    if (!resize(0.5)) setAutoBeats((b) => Math.max(1 / 32, b / 2));
  };
  const dbl = () => {
    if (shift) { unshift(); if (mainMode === "savedloop" && loopOn) moveLoop(1); else if (has && loopIn != null && pos > loopIn + 16) run({ action: "loop_set", start: loopIn, end: pos }); return; }
    if (!resize(2)) setAutoBeats((b) => Math.min(32, b * 2));
  };
  return { detail, has, sr, hot, top, bottom, modeDown, modeUp, modeLit, modeBlink, param, paramTitle, padDown, padUp, padView, autoLoop, half, dbl, autoBeats, loopOn, mainMode };
}

/** BROWSE rotary encoder with push: drag / wheel / arrows step the cursor, click or Enter pushes. */
function Encoder({ cx, cy, r, aria, onStep, onPush, title }: { cx: number; cy: number; r: number; aria: string; onStep: (d: number) => void; onPush: () => void; title: string }) {
  const [ang, setAng] = useState(0);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const step = (d: number) => { setAng((a) => a + d * 15); onStep(d); };
  const tr = r * 0.86, teeth = Math.round((2 * Math.PI * tr) / 1.15);
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={title} className="s-knob" style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, moved: false }; }}
      onPointerMove={(e) => { const s = drag.current; if (!s) return; const dy = e.clientY - s.y; if (Math.abs(dy) >= 9) { step(dy > 0 ? 1 : -1); s.y = e.clientY; s.moved = true; } }}
      onPointerUp={() => { const s = drag.current; drag.current = null; if (s && !s.moved) onPush(); }} onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => step(e.deltaY > 0 ? 1 : -1)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { step(1); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPush(); e.preventDefault(); }
      }}>
      <title>{title}</title>
      <circle cx={cx} cy={cy} r={r} fill="url(#s7-skirt)" stroke="#2a2a2a" strokeWidth={0.6} />
      <circle cx={cx} cy={cy} r={tr} fill="none" stroke="#000" strokeWidth={r * 0.12} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={0.6}
        transform={`rotate(${ang} ${cx} ${cy})`} />
      <circle cx={cx} cy={cy} r={r * 0.72} fill="url(#s7-ke)" stroke="#08090a" strokeWidth={1} />
    </g>
  );
}

type Pad = "off" | "lock" | "mom";
/** FX lever: up = LOCK ON (stays), centre = off, down = ON while held (springs back). LED in the FX SELECT mode colour. */
function Paddle({ hx, state, onSet, lit, col, aria, title }: { hx: number; state: Pad; onSet: (s: Pad) => void; lit: boolean; col: string; aria: string; title: string }) {
  const dy = state === "lock" ? -L(16) : state === "mom" ? L(16) : 0;
  const x = X(hx + 6), y = Y(430) + dy, w = L(80), h = L(28);
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={state === "lock" ? "LOCK ON" : state === "mom" ? "ON" : "off"} aria-valuemin={-1} aria-valuemax={1}
      aria-valuenow={state === "lock" ? 1 : state === "mom" ? -1 : 0} style={{ cursor: "pointer", touchAction: "none" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") { onSet(state === "lock" ? "off" : "lock"); e.preventDefault(); }
        if (e.key === "ArrowDown" && !e.repeat) { onSet("mom"); e.preventDefault(); }
      }}
      onKeyUp={(e) => { if (e.key === "ArrowDown" && state === "mom") onSet("off"); }}>
      <title>{title}</title>
      <rect x={x} y={y} width={w} height={h} rx={1.4} fill="url(#s7-lever)" stroke="#5a5a5a" strokeWidth={0.35} />
      <rect x={X(hx + 10)} y={Y(440) + dy} width={L(72)} height={L(10)} rx={0.6} fill="#05070a" stroke="#3a3a3a" strokeWidth={0.3} />
      <rect x={X(hx + 12)} y={Y(442.5) + dy} width={L(68)} height={L(5)} rx={0.4} fill={lit ? col : dim(col, 0.7)} filter={lit ? "url(#glow)" : undefined} />
      <rect x={X(hx)} y={Y(405)} width={L(92)} height={L(39)} fill="transparent" onClick={() => onSet(state === "lock" ? "off" : "lock")} />
      <rect x={X(hx)} y={Y(444)} width={L(92)} height={L(38.5)} fill="transparent"
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } onSet("mom"); }}
        onPointerUp={() => onSet("off")} onPointerCancel={() => onSet("off")} />
    </g>
  );
}

const crossGains = (x: number, curve: number) => {
  const tt = (x + 1) / 2;
  if (curve === 1) return [tt <= 0.96 ? 1 : (1 - tt) / 0.04, tt >= 0.04 ? 1 : tt / 0.04];
  if (curve === 2) return [Math.min(1, 2 * (1 - tt)), Math.min(1, 2 * tt)];
  return [Math.cos((tt * Math.PI) / 2), Math.sin((tt * Math.PI) / 2)];
};

// --- Utility menu (hold PANEL/UTILITY > 1 s; BEAT ◀▶ select, SHIFT enter/confirm, PANEL/UTILITY back) -----------------
type UItem = { name: string; vals?: string[]; na?: string; pc?: boolean };
/** Output attenuators (MASTER ATT. / BOOTH ATT.): engine master_att / booth_att in dB. */
const ATT_VALS = ["0 dB", "−3 dB", "−6 dB"], ATT_DB = [0, -3, -6];
const attIdx = (db: number) => ATT_DB.reduce((bi, x, k) => (Math.abs(x - db) < Math.abs(ATT_DB[bi] - db) ? k : bi), 0);
const UTIL: UItem[] = [
  { name: "BLUETOOTH INPUT", na: "Bluetooth input" }, { name: "BT LINK TONE", na: "Bluetooth input" }, { name: "AUX INPUT LEVEL", na: "AUX input" },
  { name: "MIC TALKOVER", na: "microphone input" }, { name: "TALKOVER LEVEL", na: "microphone input" }, { name: "MIC LOW CUT", na: "microphone input" },
  { name: "MIC TO BOOTH", na: "microphone input" }, { name: "MASTER ATT.", vals: ATT_VALS },
  { name: "MASTER LIMITER", vals: ["OFF", "ON"] }, { name: "MASTER OUT", vals: ["STEREO", "MONO"] },
  { name: "BOOTH ATT.", vals: ATT_VALS }, { name: "BOOTH OUT", vals: ["STEREO", "MONO"] },
  { name: "AUTO STANDBY", na: "unit standby (power)" }, { name: "LED BRIGHTNESS", vals: ["1", "2", "3"] }, { name: "PC UTILITY", na: "launching the PC Setting Utility" },
  { name: "FACTORY RESET", vals: ["Cancel", "reset"] },
  // PC Setting Utility functions (PREFERENCE / FX BANK tabs on the real unit) — reachable here because SUBMOTIF is the host application
  { name: "FADER START", vals: ["OFF", "ON"], pc: true }, { name: "FILTER TYPE", vals: COLOR_FX.map((x) => x[0]), pc: true },
  { name: "SAVE FX BANK", vals: ["—", "BANK A", "BANK B"], pc: true },
];

export function DjmS7Unit({ n, v, set, t, profile }: MixerProps) {
  const app = useApp();
  const notify: Notify = (m, k) => app?.notify?.(m, k);
  const live = (c: number) => c < n;
  const decks = t?.decks ?? [];
  const a0 = v("xf_assign", 0, 0), a1 = v("xf_assign", 1, 0);
  const ready = !!t?.controls;
  // The S7 has no crossfader-assign switches: CH 1 is always on side A and CH 2 on side B (REVERSE swaps them).
  useEffect(() => {
    if (!ready) return;
    if (n > 0 && a0 === 0) set("xf_assign", 0, a1 === 1 ? 2 : 1);
    if (n > 1 && a1 === 0) set("xf_assign", 1, a0 === 2 ? 1 : 2);
  }, [ready, n, a0, a1]);
  const xfRev = a0 === 2 && (n < 2 || a1 === 1);
  const toggleXfRev = () => { if (n > 0) set("xf_assign", 0, xfRev ? 1 : 2); if (n > 1) set("xf_assign", 1, xfRev ? 2 : 1); };
  const [frev, setFrev] = useState<[boolean, boolean]>(() => { try { const j = JSON.parse(localStorage.getItem(FREV) ?? "[]"); return [!!j[0], !!j[1]]; } catch { return [false, false]; } });
  const flipFader = (c: number) => setFrev((r) => { const nx: [boolean, boolean] = c ? [r[0], !r[1]] : [!r[0], r[1]]; localStorage.setItem(FREV, JSON.stringify(nx)); return nx; });
  const xc = v("xf_curve", 0, 0), fcv = v("fader_curve", 0, 0);
  const XC_U = [0, 1, 0.5], FC_U = [0.5, 0, 1];  // knob position of each engine curve
  const clip = Math.max(...(t?.master_peak ?? [0])) >= 0.999;
  const cue0 = v("cue", 0, 0) > 0.5, cue1 = v("cue", 1, 0) > 0.5;
  const cuePos = cue0 && !cue1 ? 0 : cue1 && !cue0 ? 1 : 0.5;
  const setCue = (x: number) => { const z = x < 0.3 ? 0 : x > 0.7 ? 2 : 1; if (n > 0) set("cue", 0, z !== 2 ? 1 : 0); if (n > 1) set("cue", 1, z !== 0 ? 1 : 0); };

  // ---- persistent unit settings (FX SELECT assignment, banks, Setting-Utility preferences, LED brightness) ----
  const [cfg, setCfgS] = useState<FxStore>(() => { try { const j = JSON.parse(localStorage.getItem(STORE) ?? "null"); return j && Array.isArray(j.slots) && j.slots.length === 6 ? migrate({ ...DEF_STORE(), ...j }) : DEF_STORE(); } catch { return DEF_STORE(); } });
  const setCfg = (fn: (c: FxStore) => FxStore) => setCfgS((c) => { const nx = fn(c); localStorage.setItem(STORE, JSON.stringify(nx)); return nx; });
  const ledK = [0.6, 0.8, 1][clampN(cfg.led, 1, 3) - 1];

  // ---- SHIFT (latching: lit until the next shifted action) ----
  const [shift, setShift] = useState(false);
  const unshift = () => setShift(false);
  const dk = [useDeck(0, decks[0], live(0), shift, unshift, notify, set), useDeck(1, decks[1], live(1), shift, unshift, notify, set)];

  // ---- OLED messages ----
  const [flash, setFlash] = useState<{ a: string; b: string; id: number } | null>(null);
  const say = (a: string, b = "") => { const id = Date.now(); setFlash({ a, b, id }); window.setTimeout(() => setFlash((s) => (s?.id === id ? null : s)), 1600); };

  // ---- FX SELECT modes / beat FX ----
  const [mode, setMode] = useState(0);                     // 0 Beat FX, 1 Software FX, 2 Loop MIDI 1, 3 Loop MIDI 2
  const [fxSel, setFxSel] = useState<number | null>(() => { const ty = v("beat_fx_type", 0, -1); const k = cfg.slots.findIndex((s) => FXT[s]?.id === ty); return k >= 0 ? k : FXT[cfg.slots[0]] ? 0 : null; });
  const [lmSel, setLmSel] = useState<number[]>([]);
  const fxName = fxSel != null && FXT[cfg.slots[fxSel]] ? cfg.slots[fxSel] : null;
  const vals = mode >= 2 ? BEATS : fxValues(fxName);
  const bkey = mode >= 2 ? `LM${mode}` : fxName ?? "";
  const [beatIdx, setBeatIdx] = useState<Record<string, number>>({});
  const bi = clampN(beatIdx[bkey] ?? (mode < 2 && FXT[fxName ?? ""]?.pct ? 5 : mode < 2 && FXT[fxName ?? ""]?.start != null ? vals.indexOf(FXT[fxName!].start!) : vals.indexOf(0.5)), 0, vals.length - 1);
  const beatVal = vals[bi];
  const depth = v("beat_fx_depth", 0, 0.5);
  const [pads, setPads] = useState<[Pad, Pad]>(["off", "off"]);
  const padBits = pads.reduce((b, p, c) => (p !== "off" && live(c) ? b | (1 << c) : b), 0);
  const master = decks.find((d, i) => i < n && d?.is_master && d.has_track);
  const fxBpmSet = v("beat_fx_bpm", 0, 0);
  const fxBpm = fxBpmSet > 0 ? fxBpmSet : master?.bpm ? master.bpm * (master.rate || 1) : 120;
  const subOf = (nm: string | null) => (nm ? cfg.subs?.[nm] ?? SUB_DEF[nm] ?? 5 : 5);
  const fxSub = subWant(mode === 0 ? fxName : null, subOf(fxName), !!fxName && cfg.subs?.[fxName] != null);
  /** The channel fader is the control of FADER PITCH / FADER SYNTH while one is engaged on that channel (no volume then). */
  const faderFx = (c: number) => mode === 0 && !!fxName && !!FXT[fxName]?.fader && (padBits & (1 << c)) !== 0;
  const want: Record<string, number> = mode === 0 && fxName && padBits
    ? { beat_fx_type: FXT[fxName].id, beat_fx_time: fxTime(fxName, beatVal), ...fxSub, beat_fx_target: padBits, beat_fx_on: 1 }
    : { ...(mode === 0 && fxName ? { beat_fx_type: FXT[fxName].id, beat_fx_time: fxTime(fxName, beatVal) } : {}), ...fxSub, beat_fx_on: 0 };
  const wantKey = JSON.stringify(want);
  useEffect(() => { for (const [id, x] of Object.entries(want)) if (Math.abs(v(id, 0, -999) - x) > 1e-6) set(id, 0, x); }, [wantKey]);
  // FILTER knob type follows the loaded FX bank setting
  useEffect(() => { if (ready && v("color_fx", 0, 0) !== cfg.filter) set("color_fx", 0, cfg.filter); }, [ready, cfg.filter]);

  const fxHeld = useRef<number | null>(null);
  const loadBank = (b: number) => {
    const bank = cfg.banks[b];
    setCfg((c) => ({ ...c, slots: [...bank.slots], filter: bank.filter, bank: b }));
    setMode(0); setLmSel([]);
    say(b ? "BANK B" : "BANK A", "loaded");
  };
  const fxDown = (k: number) => {
    fxHeld.current = k;
    if (shift) {
      unshift();
      if (k >= 4) { loadBank(k - 4); return; }
      setMode(k); setLmSel([]); say(MODES[k].name);
      return;
    }
    if (mode === 1) { notify(NA("software FX units — the DJ software's own effect set (Serato DJ Pro), which SUBMOTIF does not have; SHIFT+ECHO selects BEAT FX mode (22 SUBMOTIF beat effects)"), "warn"); return; }
    if (mode >= 2) {
      const fn = LOOP_MIDI[mode - 2][k];
      if (fn.k === "sampler") { notify(NA("DJ-software sampler slots — SUBMOTIF has no sample player"), "warn"); return; }
      setLmSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
      return;
    }
    const name = cfg.slots[k];
    if (!FXT[name]) { notify(NA(`"${name}" is not one of the 22 beat effects — hold this key and turn BROWSE to assign another effect`), "warn"); return; }
    setFxSel((s) => (s === k ? null : k));
  };
  const fxUp = (k: number) => { if (fxHeld.current === k) fxHeld.current = null; };
  const assignStep = (k: number, d: number) => {
    const cur = FX_NAMES.indexOf(cfg.slots[k]);
    const nx = FX_NAMES[(cur < 0 ? (d > 0 ? 0 : FX_NAMES.length - 1) : (cur + d + FX_NAMES.length) % FX_NAMES.length)];
    setCfg((c) => { const s = [...c.slots]; s[k] = nx; return { ...c, slots: s }; });
    if (mode === 0) setFxSel(k);
    say(nx, `FX SELECT ${k + 1}`);
  };

  // ---- TAP tempo / BEAT ◀ ▶ ----
  const taps = useRef<number[]>([]);
  const tapHeld = useRef(false);
  const tapDown = () => {
    tapHeld.current = true;
    if (util) return;
    if (shift) { unshift(); set("beat_fx_bpm", 0, 0); taps.current = []; say("AUTO BPM"); return; }
    const now = performance.now(), ts = taps.current;
    if (ts.length && now - ts[ts.length - 1] > 2000) ts.length = 0;
    ts.push(now); if (ts.length > 8) ts.shift();
    if (ts.length >= 2) { const bpm = 60000 / ((ts[ts.length - 1] - ts[0]) / (ts.length - 1)); if (bpm >= 40 && bpm <= 300) set("beat_fx_bpm", 0, Math.round(bpm * 10) / 10); }
  };

  // ---- Utility menu ----
  const [util, setUtil] = useState(false);
  const [uIdx, setUIdx] = useState(0);
  const [uEdit, setUEdit] = useState<number | null>(null);
  const uVal = (it: UItem): number => it.name === "BOOTH OUT" ? (v("booth_mono", 0, 0) > 0.5 ? 1 : 0) : it.name === "LED BRIGHTNESS" ? cfg.led - 1
    : it.name === "MASTER ATT." ? attIdx(v("master_att", 0, 0)) : it.name === "BOOTH ATT." ? attIdx(v("booth_att", 0, 0))
    : it.name === "MASTER LIMITER" ? (v("master_limiter", 0, 0) > 0.5 ? 1 : 0) : it.name === "MASTER OUT" ? (v("master_mono", 0, 0) > 0.5 ? 1 : 0)
    : it.name === "FADER START" ? (cfg.fstart ? 1 : 0) : it.name === "FILTER TYPE" ? Math.max(0, COLOR_FX.findIndex((x) => x[1] === cfg.filter)) : 0;
  const uCommit = (it: UItem, k: number) => {
    if (it.name === "BOOTH OUT") set("booth_mono", 0, k);
    else if (it.name === "MASTER ATT.") set("master_att", 0, ATT_DB[k]);
    else if (it.name === "BOOTH ATT.") set("booth_att", 0, ATT_DB[k]);
    else if (it.name === "MASTER LIMITER") set("master_limiter", 0, k);
    else if (it.name === "MASTER OUT") set("master_mono", 0, k);
    else if (it.name === "LED BRIGHTNESS") setCfg((c) => ({ ...c, led: k + 1 }));
    else if (it.name === "FADER START") setCfg((c) => ({ ...c, fstart: k === 1 }));
    else if (it.name === "FILTER TYPE") setCfg((c) => ({ ...c, filter: COLOR_FX[k][1] }));
    else if (it.name === "SAVE FX BANK" && k > 0) { setCfg((c) => { const b: [Bank, Bank] = [...c.banks] as [Bank, Bank]; b[k - 1] = { slots: [...c.slots], filter: c.filter }; return { ...c, banks: b }; }); say(`BANK ${k === 1 ? "A" : "B"}`, "saved"); }
    else if (it.name === "FACTORY RESET" && k === 1) {
      setCfg(() => DEF_STORE()); set("booth_mono", 0, 0); set("master_att", 0, 0); set("booth_att", 0, 0); set("master_limiter", 0, 1); set("master_mono", 0, 0); localStorage.removeItem(FREV); setFrev([false, false]); setFxSel(null); setMode(0); setLmSel([]); say("FACTORY RESET", "done");
    }
  };
  const beatKey = (dir: -1 | 1) => {
    if (util) {
      if (uEdit != null) { const it = UTIL[uIdx]; setUEdit((e) => clampN((e ?? 0) + dir, 0, (it.vals?.length ?? 1) - 1)); }
      else setUIdx((i) => clampN(i + dir, 0, UTIL.length - 1));
      return;
    }
    if (tapHeld.current) { const fine = shift; if (shift) unshift(); set("beat_fx_bpm", 0, clampN(Math.round((fxBpm + dir * (fine ? 0.1 : 1)) * 10) / 10, 40, 300)); return; }
    if (shift) {
      unshift();
      if (mode !== 0 || !fxName) return;
      if (!SUB_OK.has(fxName)) { say(fxName, "no sub parameter"); return; }
      const mx = SUB_MAX(fxName), k = clampN(Math.min(subOf(fxName), mx) + dir, 1, mx);
      setCfg((c) => ({ ...c, subs: { ...(c.subs ?? {}), [fxName]: k } }));
      say(fxName, SUB_TXT[fxName] ? `${SUB_NAME[fxName]} ${SUB_TXT[fxName][k - 1]}` : `SUB ${k} (${SUB_NAME[fxName]})`);
      return;
    }
    if (mode === 1) return;
    setBeatIdx((m) => ({ ...m, [bkey]: clampN(bi + dir, 0, vals.length - 1) }));
  };
  const shiftKey = () => {
    if (util) {
      const it = UTIL[uIdx];
      if (uEdit == null) { if (it.na) say(it.name, "N/A"); else setUEdit(uVal(it)); }
      else { uCommit(it, uEdit); setUEdit(null); }
      return;
    }
    setShift((s) => !s);
  };
  const panelTimer = useRef<number | null>(null);
  const panelLong = useRef(false);
  const [panel, setPanel] = useState(false);              // PANEL: library panel on the display
  const panelDown = () => {
    panelLong.current = false;
    panelTimer.current = window.setTimeout(() => { panelLong.current = true; if (!util) { setUtil(true); setUEdit(null); setShift(false); } }, 1000);
  };
  const panelUp = () => {
    if (panelTimer.current) window.clearTimeout(panelTimer.current);
    panelTimer.current = null;
    if (panelLong.current) return;
    if (util) { if (uEdit != null) setUEdit(null); else setUtil(false); return; }
    setPanel((p) => !p);
  };
  useEffect(() => () => { if (panelTimer.current) window.clearTimeout(panelTimer.current); }, []);

  // ---- Loop MIDI (lever ON / LOCK ON repeats the selected functions at the BEAT interval) ----
  const decksRef = useRef(decks); decksRef.current = decks;
  const hotRef = useRef([dk[0].hot, dk[1].hot]); hotRef.current = [dk[0].hot, dk[1].hot];
  const shiftRef = useRef(shift); shiftRef.current = shift;
  const vRef = useRef(v); vRef.current = v;
  const lmKey = mode >= 2 ? `${mode}|${lmSel.join(",")}|${pads.join(",")}|${beatVal}|${Math.round(fxBpm)}` : "off";
  useEffect(() => {
    if (mode < 2) return;
    const fns = lmSel.map((k) => LOOP_MIDI[mode - 2][k]).filter((fn) => fn.k !== "sampler");
    const stops: (() => void)[] = [];
    for (let c = 0; c < Math.min(n, 2); c++) {
      if (pads[c] === "off" || !fns.length) continue;
      const tr = (cmd: TransportCmd) => api.transport(c, cmd).catch((e) => notify(errText(e), "err"));
      const shifted = shiftRef.current;
      if (shifted) setShift(false);
      const fire = () => {
        const d = decksRef.current[c];
        for (const fn of fns) {
          if (fn.k === "hot") { const q = hotRef.current[c][fn.slot]; if (q && d?.has_track) { tr({ action: "seek", frame: q.frame }); if (!d.playing) tr({ action: "play", quantize: false }); } }
          else if (fn.k === "key") set("key_shift", c, shifted ? 0 : clampN(Math.round(vRef.current("key_shift", c, 0)) + fn.dir, -12, 12));
        }
      };
      fire();
      const repeat = fns.some((fn) => fn.k === "hot" || (fn.k === "key" && !shifted));
      const id = repeat ? window.setInterval(fire, Math.max(60, (beatVal * 60000) / Math.max(40, fxBpm))) : null;
      const censor = fns.some((fn) => fn.k === "censor"), mute = fns.some((fn) => fn.k === "mute");
      const ownSlip = censor && !decksRef.current[c]?.slip;
      if (censor) { if (ownSlip) tr({ action: "slip", on: true }); tr({ action: "reverse", on: true }); }
      const keep = vRef.current("fader", c, 1);
      if (mute) set("fader", c, 0);
      stops.push(() => {
        if (id) window.clearInterval(id);
        if (censor) { tr({ action: "reverse", on: false }); if (ownSlip) tr({ action: "slip", on: false }); }
        if (mute) set("fader", c, keep);
      });
    }
    return () => stops.forEach((s) => s());
  }, [lmKey]);

  // ---- fader / crossfader start (SHIFT, enabled by FADER START) ----
  const startDeck = (c: number) => { const d = decks[c]; if (!d?.has_track) return; const sr = dk[c].sr; api.transport(c, { action: "seek", frame: d.cue_s * sr }).then(() => api.transport(c, { action: "play", quantize: false })).catch((e) => notify(errText(e), "err")); };
  const backCue = (c: number) => { const d = decks[c]; if (!d?.has_track) return; if (d.playing) api.transport(c, { action: "cue_down" }).then(() => api.transport(c, { action: "cue_up" })).catch((e) => notify(errText(e), "err")); else api.transport(c, { action: "set_cue", frame: d.position_frames }).catch((e) => notify(errText(e), "err")); };
  const faderMove = (c: number, x: number) => {
    const prev = v("fader", c, 1);
    if (shift && cfg.fstart && decks[c]?.has_track) { if (prev <= 0.01 && x > 0.01) { unshift(); startDeck(c); } else if (prev > 0.01 && x <= 0.01) { unshift(); backCue(c); } }
    set("fader", c, x);
  };
  const chGain = (c: number, x: number) => { const g = crossGains(x, xc); const a = v("xf_assign", c, 0); return a === 1 ? g[0] : a === 2 ? g[1] : 1; };
  const xfMove = (x: number) => {
    const prev = v("xf_pos", 0, 0);
    if (shift && cfg.fstart) for (let c = 0; c < Math.min(n, 2); c++) { const p = chGain(c, prev), q = chGain(c, x); if (p <= 0.001 && q > 0.001) { unshift(); startDeck(c); } else if (p > 0.001 && q <= 0.001) { unshift(); backCue(c); } }
    set("xf_pos", 0, x);
  };
  const xp = v("xf_pos", 0, 0);

  // ---- browse ----
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crateIdx, setCrateIdx] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [pane, setPane] = useState<"crates" | "lib">("lib");
  const [lastBrowse, setLastBrowse] = useState(0);
  const [, setTick] = useState(0);
  const fetchLib = () => {
    api.listTracks("").then((l) => setTracks(l ?? [])).catch((e) => { setTracks([]); notify(errText(e), "err"); });
    api.listCrates().then((l) => setCrates(l ?? [])).catch(() => setCrates([]));
  };
  const crateList = [{ id: "*", name: "All tracks", members: [] as string[] }, ...crates];
  const crate = crateList[clampN(crateIdx, 0, crateList.length - 1)];
  const lib = (tracks ?? []).filter((x) => crate.id === "*" || crate.members.includes(x.id));
  const sel = lib[clampN(cursor, 0, Math.max(0, lib.length - 1))];
  const browsing = panel || Date.now() - lastBrowse < 6000;
  useEffect(() => { if (!lastBrowse) return; const h = window.setTimeout(() => setTick((k) => k + 1), 6100); return () => window.clearTimeout(h); }, [lastBrowse]);
  const touchBrowse = () => { setLastBrowse(Date.now()); if (!tracks) fetchLib(); };
  const browseStep = (d: number) => {
    if (fxHeld.current != null) { assignStep(fxHeld.current, d); return; }  // hold FX SELECT + turn BROWSE: change the key's effect
    const wasOpen = browsing;
    touchBrowse();
    if (!wasOpen) return;
    if (pane === "crates") { setCrateIdx((k) => clampN(k + d, 0, crateList.length - 1)); setCursor(0); } else setCursor((k) => clampN(k + d, 0, Math.max(0, lib.length - 1)));
  };
  const browsePush = () => { touchBrowse(); setPane((p) => (p === "crates" ? "lib" : p)); };
  const back = () => { if (shift) { unshift(); return; } touchBrowse(); setPane((p) => (p === "crates" ? "lib" : "crates")); };
  const lastLoad = useRef<[number, number]>([0, 0]);
  const loadTo = async (c: number) => {
    if (!live(c)) return;
    if (shift) { unshift(); notify(NA("Serato Prepare pane"), "warn"); return; }
    const now = Date.now(), other = decks[1 - c];
    try {
      if (now - lastLoad.current[c] < 700 && other?.has_track && other.asset_id) {  // Instant Doubles
        lastLoad.current[c] = 0;
        await api.loadDeck(c, other.asset_id);
        await api.transport(c, { action: "seek", frame: other.position_frames });
        if (other.playing) await api.transport(c, { action: "play", quantize: false });
        say("INST. DOUBLES", `deck ${c + 1}`);
        return;
      }
      lastLoad.current[c] = now;
      let target = sel?.id;
      if (!target && !tracks) { const l = (await api.listTracks("")) ?? []; setTracks(l); target = l[0]?.id; }
      if (!target) { notify("The library is empty — import music in Library", "warn"); return; }
      await api.loadDeck(c, target);
      say(`LOAD ${c + 1}`, (tracks ?? []).find((x) => x.id === target)?.title ?? "");
    } catch (e) { notify(errText(e), "err"); }
  };

  // ---- OLED display (effect section display) ----
  const line = (s: ReactNode, size: number, extra: CSSProperties = {}) =>
    <div style={{ fontSize: size, lineHeight: 1.05, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "center", ...extra }}>{s}</div>;
  const mcol = MODES[mode].col;
  let oled: ReactNode;
  if (util) {
    const it = UTIL[uIdx];
    oled = <>{line(it.name, 2.3, { color: it.na ? "#7a7a7a" : "#f2f2f2" })}
      {line(it.na ? "N/A" : uEdit != null ? `▸ ${it.vals![uEdit]}` : it.vals![uVal(it)], 3.4, { fontWeight: 700 })}
      {line(it.pc ? "PC UTILITY SETTING" : "UTILITY", 1.9, { color: "#8a8a8a" })}</>;
  } else if (flash) {
    oled = <>{line(flash.a, 3.4, { fontWeight: 700 })}{line(flash.b, 2.4, { color: "#cfcfcf" })}</>;
  } else if (browsing) {
    oled = <>{line(pane === "crates" ? `▸ ${crate.name}` : crate.name, 2.0, { color: pane === "crates" ? "#ffffff" : "#9a9a9a" })}
      {line(tracks == null ? "Loading…" : pane === "lib" ? (sel ? `▸ ${sel.title}` : "No tracks") : `${lib.length} tracks`, 2.6, { fontWeight: 700 })}
      {line(pane === "lib" && sel ? `${sel.bpm ? sel.bpm.toFixed(1) : "--"} BPM  ${sel.camelot ?? ""}` : "BROWSE", 2.0, { color: "#bdbdbd" })}</>;
  } else {
    const title = mode === 0 ? fxName ?? (fxSel != null ? cfg.slots[fxSel] : "----") : mode === 1 ? "SOFTWARE FX"
      : lmSel.length ? lmSel.map((k) => lmName(LOOP_MIDI[mode - 2][k])).join("+") : MODES[mode].name;
    oled = <>{line(title, title.length > 14 ? 2.4 : title.length > 10 ? 2.9 : 3.3, { fontWeight: 600 })}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: "0 0.6px" }}>
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1, fontSize: 1.6, color: "#d8d8d8" }}><span>{fxBpmSet > 0 ? "TAP" : "AUTO"}</span><span style={{ fontSize: 2.4 }}>{fxBpm.toFixed(fxBpm % 1 ? 1 : 0)}</span></div>
        <span style={{ fontSize: 3.8, fontWeight: 600 }}>{mode === 1 ? "" : mode === 0 ? fxBeatTxt(fxName, beatVal) : beatTxt(beatVal)}</span>
        <span style={{ fontSize: 1.8, border: "0.2px solid #d8d8d8", padding: "0 0.4px", lineHeight: 1.1, color: "#d8d8d8" }}>{mode >= 2 ? `M${mode - 1}` : mode === 1 ? "S" : "–"}</span>
      </div></>;
  }
  const screen = (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 0.3, height: "100%", padding: "0.4px 0.8px", boxSizing: "border-box", color: "#f2f2f2",
      background: "#0d0d0d", fontFamily: "Inter, Arial, sans-serif", opacity: 0.75 + 0.25 * ledK }} title="Effect display (hold PANEL/UTILITY for the Utility menu)">{oled}</div>
  );

  const FXK = [156, 206, 255];
  const ROWS9 = [851.5, 869, 886, 903, 920, 937, 954, 971, 986];
  const off = DEAD("channel not in use");
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- centre: master / booth / panel-utility / shift */}
      <TK x={550} y={103.5} r={22} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={5} def={0} centre={0} at={(60 + 135) / 270} format={dbFmt}
        onChange={(x) => set("master_db", 0, x)} />
      <TK x={550} y={189} r={22} aria="Booth level" value={v("booth_db", 0, -60)} min={-60} max={0} def={-60} format={dbFmt}
        title={`Booth level: ${dbFmt(v("booth_db", 0, -60))} — Booth output: interface outputs 5/6`} onChange={(x) => set("booth_db", 0, x)} />
      <SPush {...key(533, 256.5, 568, 271, 1.2)} fill="#1a1a1a" ring="#4a4a4a" ringWidth={0.4} label="" aria="Panel / utility"
        title={util ? "PANEL/UTILITY: back / close the Utility menu" : "PANEL: show/hide the library panel on the display; hold > 1 s: Utility menu"} onDown={panelDown} onUp={panelUp} />
      <rect x={X(541)} y={Y(262)} width={L(19)} height={L(3.5)} rx={0.5} fill={util ? "#ff5e5d" : panel ? "#fd5e5d" : "#7a2020"} filter={util || panel ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
      <SPush {...key(519, 291.5, 581, 318.5)} fill="#191919" ring="#555" ringWidth={0.5} label="" aria="Shift" lit={shift} color="#3a3a3a"
        title={util ? "SHIFT: enter / confirm the Utility setting" : "SHIFT (latches until the next shifted action)"} onClick={shiftKey} />
      <rect x={X(534)} y={Y(299)} width={L(32)} height={L(11)} rx={0.3} fill={shift ? "#ffffff" : "#111"} stroke="#e0e0e0" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
      <Label x={X(550)} y={Y(304.5) + 0.95} size={2.7} fill={shift ? "#111" : "#f0f0f0"} weight={700}>SHIFT</Label>

      {/* ---- centre FX: BEAT ◀ ▶, display, LEVEL/DEPTH, TAP */}
      <SPush {...key(451, 357.5, 494, 389)} {...GKEY} label="◀" size={3.0} aria="Beat left" title={util ? "Utility: previous item / value" : `BEAT ◀ (TAP held: BPM −1, TAP+SHIFT: −0.1; SHIFT: ◀PARAMETER)${mode === 0 && fxName && FXT[fxName].list ? ` — ${fxName}: ${fxName === "FADER PITCH" ? "octaves −2, −1, +1, +2" : "base level −3 … +3"}` : ""}`} onClick={() => beatKey(-1)} />
      <SPush {...key(606, 357.5, 649, 389)} {...GKEY} label="▶" size={3.0} aria="Beat right" title={util ? "Utility: next item / value" : `BEAT ▶ (TAP held: BPM +1, TAP+SHIFT: +0.1; SHIFT: PARAMETER▶)${mode === 0 && fxName && FXT[fxName].list ? ` — ${fxName}: ${fxName === "FADER PITCH" ? "octaves −2, −1, +1, +2" : "base level −3 … +3"}` : ""}`} onClick={() => beatKey(1)} />
      <SScreen x={X(516)} y={Y(355)} w={L(68)} h={L(35)}>{screen}</SScreen>
      <TK x={549.5} y={437.5} r={22} aria="Beat FX level/depth" value={depth} min={0} max={1} def={0.5} format={pct} onChange={(x) => set("beat_fx_depth", 0, x)}
        title={`LEVEL/DEPTH${mode === 0 && fxName ? ` — ${fxName}: ${fxName.startsWith("FADER SYNTH") ? "synth volume" : fxName === "KILL" ? "balance and attenuation time" : /SPIN|BRAKE/.test(fxName) ? "balance and playback speed" : "original / effect balance"}` : " — original / effect balance"}`} />
      <SPush {...key(519, 495, 582, 521)} {...GKEY} label="TAP" size={3.2} aria="Tap" title="TAP: tap the BPM (SHIFT+TAP: AUTO BPM from the master deck)" onDown={tapDown} onUp={() => (tapHeld.current = false)} />

      {/* ---- FX SELECT (left: ECHO / BACK SPIN / FLANGER, right: REVERB / VINYL BRAKE / PHASER) */}
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const x0 = k < 3 ? FXK[k] : 1100 - (FXK[5 - k] + 42);
        const name = cfg.slots[k], [p, q] = KEY_LABEL(name);
        const sCol = MODES[k].col;
        const lmFn = mode >= 2 ? LOOP_MIDI[mode - 2][k] : null;
        const sel = mode === 0 ? fxSel === k : mode >= 2 ? lmSel.includes(k) : false;
        const col = shift ? sCol : mcol;
        const title = shift ? `SHIFT+${PRINT[k]}: ${k >= 4 ? `load FX ${MODES[k].name}` : `${MODES[k].name} mode`}`
          : mode === 0 ? `BEAT FX: ${name}${FXT[name] ? "" : " (not one of the 22 beat effects)"} — press to select / deselect; hold + turn BROWSE to assign another effect${FX_NOTE[name] ? `. ${FX_NOTE[name]}` : ""}`
            : mode === 1 ? NA("software FX units — Serato DJ Pro's own effect set, not in SUBMOTIF") : `${MODES[mode].name}: ${lmName(lmFn!)}${lmFn!.k === "sampler" ? " — " + NA("no sample player") : " (lever ON repeats at the BEAT interval)"}`;
        return <SPush key={`fx${k}`} {...key(x0, 399, x0 + 42, 439)} fill="#060a14" ring={col} ringWidth={1.3} textColor={dim(col, 1)} color={col} litText="#ffffff"
          lit={shift || sel} size={2.8} aria={`FX select ${PRINT[k]}`} label={q ? two(x0 + 21, p, q, 2.7) : p} title={title} onDown={() => fxDown(k)} onUp={() => fxUp(k)} />;
      })}

      {[0, 1].map((c) => {
        const on = live(c), D = dk[c];
        const m = (x: number) => MIR(x, c);
        const fc = c ? 678.5 : 421.5;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            {/* input selector (four-position slide) */}
            <g role="slider" aria-label={`Channel ${c + 1} input selector`} aria-disabled="true" className="dead">
              <title>{NA("input selector — the channel plays its SUBMOTIF deck")}</title>
              <rect x={X(338 + SELX[c])} y={Y(96)} width={L(16)} height={L(19)} rx={0.5} fill="#3a3a3a" stroke="#000" strokeWidth={0.3} />
              <path d={`M${X(343 + SELX[c])} ${Y(99)}v${L(13)}M${X(346 + SELX[c])} ${Y(99)}v${L(13)}M${X(349 + SELX[c])} ${Y(99)}v${L(13)}`} stroke="#111" strokeWidth={0.3} />
            </g>
            {/* browse / back / load */}
            <Encoder cx={X(209.5 + OB[c])} cy={Y(102.5)} r={L(24)} aria={`Deck ${c + 1} browse`} onStep={browseStep} onPush={browsePush}
              title={browsing ? (pane === "lib" ? `Track: ${sel?.title ?? "—"}` : `Crate: ${crate.name}`) : "BROWSE: turn to browse the library on the display (hold an FX SELECT key: change its effect)"} />
            <SPush {...key(157 + OB[c], 171, 193 + OB[c], 199)} {...GKEY} label="BACK" size={3.3} aria={`Deck ${c + 1} back`} title="BACK: crates pane ⇄ library pane" onClick={back} />
            <SPush {...key(206 + OB[c], 162.5, 262 + OB[c], 207.5)} {...GKEY} fill="#2c2c2c" label="LOAD" size={3.6} aria={`Deck ${c + 1} load`}
              title={`LOAD the selected track on deck ${c + 1} (press twice: Instant Doubles)`} {...(on ? { onClick: () => loadTo(c) } : off)} />
            {/* loop */}
            <SPush {...key(157 + OB[c], 250, 261 + OB[c], 282.5)} {...ORANGE} color="#ffaf02" litText="#1a0d00" lit={D.loopOn} label="AUTO LOOP" size={3.5} aria={`Deck ${c + 1} auto loop`}
              title={`AUTO LOOP ${beatTxt(D.autoBeats)} beats (SHIFT: loop on/off)`} {...(on ? { onClick: D.autoLoop } : off)} />
            <SPush {...key(157 + OB[c], 310, 191 + OB[c], 335)} {...ORANGE} label="1/2X" size={3.3} aria={`Deck ${c + 1} loop 1/2X`} title="1/2X (SHIFT: loop IN)" {...(on ? { onClick: D.half } : off)} />
            <SPush {...key(220 + OB[c], 310, 261 + OB[c], 335)} {...ORANGE} label="2X" size={3.3} aria={`Deck ${c + 1} loop 2X`} title="2X (SHIFT: loop OUT)" {...(on ? { onClick: D.dbl } : off)} />
            {/* channel strip */}
            <TK x={TRX[c]} y={187.5} r={19.5} fin="silver" aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} centre={0} format={dbFmt}
              {...(on ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <TK key={b.control} x={EQX[c]} y={[102.5, 189, 275][i]} r={23} fin="white" aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined} centre={0}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(on ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <TK x={FLX[c]} y={275} r={22.5} fin="spun" aria={`Channel ${c + 1} filter`} value={v("color", c, 0)} min={-1} max={1} def={0}
              format={(x) => `${COLOR_FX.find((z) => z[1] === v("color_fx", 0, 0))?.[0] ?? "FILTER"} ${Math.abs(x) < 0.03 ? "off" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`}`}
              {...(on ? { onChange: (x: number) => set("color", c, x) } : off)} />
            {/* FX lever */}
            <Paddle hx={c ? 652 : 356} state={pads[c]} col={mcol} lit={on && pads[c] !== "off" && (mode === 0 ? !!fxName : mode >= 2 ? lmSel.length > 0 : false)} aria={`Channel ${c + 1} FX lever`}
              title={on ? `FX lever CH ${c + 1}: up = LOCK ON, hold down = ON — ${mode === 0 ? `applies ${fxName ?? "the selected BEAT FX"} to CH ${c + 1}` : mode === 1 ? NA("software FX units — Serato DJ Pro's own effect set, not in SUBMOTIF") : `${MODES[mode].name} functions on deck ${c + 1}`}${mode === 0 && fxName && FXT[fxName].fader ? `. While ${fxName} is on, the CH ${c + 1} fader ${fxName === "FADER PITCH" ? "sets the pitch" : "plays the synth"} and no longer sets the volume` : ""}` : NA("channel not in use")}
              onSet={(s) => on && setPads((p) => (c ? [p[0], s] : [s, p[1]]))} />
            {/* parameter, pad modes, pads */}
            <SPush {...key(m(c ? 250 : 187), 489, m(c ? 294 : 231), 516)} {...RED} label="◀" size={3.2} aria={`Deck ${c + 1} parameter left`} title={`PARAMETER ◀: ${D.paramTitle}`} {...(on ? { onClick: () => D.param(-1) } : off)} />
            <SPush {...key(m(c ? 187 : 250), 489, m(c ? 231 : 294), 516)} {...RED} label="▶" size={3.2} aria={`Deck ${c + 1} parameter right`} title={`PARAMETER ▶: ${D.paramTitle}`} {...(on ? { onClick: () => D.param(1) } : off)} />
            {MKEY.map((mk, i) => {
              const x0 = (c ? 571 : 174) + i * 93;
              return <SPush key={mk.label} {...key(x0, 554, x0 + 76, 576, 0.8)} fill={mk.label === "SAVED LOOP" ? "#0a2f78" : "#141414"} ring={mk.col} ringWidth={1.25}
                textColor={mk.label === "SAVED LOOP" ? "#7aa8ff" : mk.col} color={mk.col} litText="#0b0b0b" lit={D.modeLit(i)} blink={D.modeBlink(i)}
                label={mk.label} size={3.1} aria={`Deck ${c + 1} pad mode ${mk.label}`}
                title={`${MODE_NAME[mk.base]} (SHIFT: ${MODE_NAME[mk.shift]}; press twice: ${MODE_NAME[mk.twice]}; hold + another mode key: combo pads)`}
                {...(on ? { onDown: () => D.modeDown(i), onUp: () => D.modeUp(i) } : off)} />;
            })}
            {Array.from({ length: 8 }, (_, i) => {
              const x0 = (c ? 570 : 173) + (i % 4) * 93, y0 = i < 4 ? 608 : 688;
              const pv = D.padView(i);
              const usable = on && D.has && !pv.dead;
              const why = !on ? NA("channel not in use") : pv.dead ? NA(pv.dead) : !D.has ? `Load a track on deck ${c + 1} first` : pv.title;
              return (
                <g key={i}>
                  <SPush {...key(x0, y0, x0 + 79, y0 + 66, 1.6)} fill={pv.fill} ring="#050505" ringWidth={0.5} label="" aria={`Deck ${c + 1} performance pad ${i + 1}`} title={why}
                    {...(usable ? { onDown: () => D.padDown(i), onUp: () => D.padUp(i) } : { disabled: true })} />
                  {pv.lit && <rect x={X(x0 + 2)} y={Y(y0 + 2)} width={L(75)} height={L(62)} rx={1.4} fill="url(#s7-padglow)" opacity={0.5 + 0.5 * ledK} style={{ pointerEvents: "none" }} />}
                </g>
              );
            })}
            {/* meter + fader */}
            <Leds x={c ? 581.5 : 518.5} peak={on ? decks[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} ys={ROWS9} k={0.75 + 0.25 * ledK} />
            <SFader x={X(fc) - 0.3} y={Y(860)} w={0.6} h={L(140)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} invert={frev[c]}
              capw={L(64)} caph={L(36)} tickSide="none" capFill="url(#s7-chrome)" capLine="#ffffff" slotFill="#050505"
              format={(x) => `${pct(x)}${frev[c] ? " (reverse)" : ""}${faderFx(c) ? ` — ${fxName} on: the fader ${fxName === "FADER PITCH" ? "sets the pitch" : "plays the synth"}, not the volume` : ""}`} onChange={on ? (x) => faderMove(c, x) : undefined} />
          </g>
        );
      })}

      {/* ---- master meters + clip (blinks on overload) */}
      <Leds x={545} peak={t?.master_peak?.[0] ?? 0} label="Master level left" ys={ROWS9} k={0.75 + 0.25 * ledK} />
      <Leds x={555} peak={t?.master_peak?.[1] ?? 0} label="Master level right" ys={ROWS9} k={0.75 + 0.25 * ledK} />
      <g role="img" aria-label={clip ? "Master clip" : "Master clip indicator"} style={clip ? { animation: "hw-blink-flag 0.5s steps(2, start) infinite" } : undefined}>
        <Label x={X(550)} y={Y(837.5) + 0.85} size={2.4} weight={800} fill={clip ? "#ff3a2a" : "#6a1612"}>CLIP</Label>
      </g>

      {/* ---- sampler volume */}
      <TK x={201} y={811.5} r={14} aria="Sampler volume" value={0.5} min={0} max={1} def={0.5} {...DEAD("DJ-software sampler — SUBMOTIF has no sample player")} />

      {/* ---- crossfader */}
      <SFader x={X(483)} y={Y(1132.5) - 0.3} w={L(134)} h={0.6} horizontal capw={L(36)} caph={L(65)} aria="Crossfader position" value={xp} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#s7-chromeh)" capLine="#ffffff" slotFill="#060606"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `CH 1 side ${pct(-x)}` : `CH 2 side ${pct(x)}`)} onChange={xfMove} />

      {/* ---- headphones */}
      <TK x={842.5} y={811.5} r={15.5} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={0} def={-12} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <TK x={918.5} y={811.5} r={15.5} aria="Headphone mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${pct(x)} master`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SFader x={X(851)} y={Y(881) - 0.3} w={L(60.5)} h={0.6} horizontal capw={L(20)} caph={L(33)} aria="Headphones cue fader" value={cuePos} min={0} max={1} def={0.5}
        tickSide="none" capFill="url(#s7-chromeh)" capLine="#ffffff" slotFill="#060606"
        format={(x) => (x < 0.3 ? "CH 1 cue" : x > 0.7 ? "CH 2 cue" : "CH 1 + CH 2 cue")} onChange={n > 0 ? setCue : undefined} />

      {/* ================= front panel ================= */}
      <g role="group" aria-label="Front panel">
        <g role="slider" aria-label="Mic switch" aria-disabled="true" className="dead"><title>{NA("microphone input")}</title>
          <rect x={FX(255)} y={FY(166)} width={FL(46.5)} height={FL(23)} fill="transparent" /></g>
        <circle cx={FX(326.5)} cy={FY(161.5)} r={FL(4)} fill="#5a1410" stroke="#000" strokeWidth={0.2} role="img" aria-label="Mic indicator (off)" />
        <FKn x={381.5} y={178} r={22} aria="Mic level" value={0} min={0} max={1} def={0} {...DEAD("microphone input")} />
        <FKn x={466} y={176} r={22} aria="Mic tone" value={0.5} min={0} max={1} def={0.5} {...DEAD("microphone input")} />
        <SPush cx={FX(296.5)} cy={FY(274)} r={FL(11)} fill="#151515" ring="#333" ringWidth={0.4} color="#2a6aff" label="ᛒ" size={3} textColor="#cfcfcf" aria="Bluetooth pairing" {...DEAD("Bluetooth input")} />
        <circle cx={FX(326.5)} cy={FY(258.5)} r={FL(4)} fill="#0c1f4a" stroke="#000" strokeWidth={0.2} role="img" aria-label="Bluetooth indicator (off)" />
        <FKn x={381.5} y={274} r={22} aria="Bluetooth level" value={0} min={0} max={1} def={0} {...DEAD("Bluetooth input")} />
        <FKn x={466} y={274} r={22} aria="Aux level" value={0} min={0} max={1} def={0} {...DEAD("AUX input")} />
        <FKn x={548} y={177.5} r={22} aria="Crossfader feeling adjust" value={0.5} min={0} max={1} def={0.5} {...DEAD("mechanical fader tension (physical hardware only)")} />
        <Toggle x={FX(624)} y={FY(164)} w={FL(20)} h={FL(28.5)} on={xfRev} aria="Crossfader reverse" onToggle={n > 0 ? toggleXfRev : undefined}
          title={`Crossfader REVERSE: ${xfRev ? "ON — CH 1 on the right, CH 2 on the left" : "OFF"}`} />
        <Steps3 pos={XC_U[xc] ?? 0} pick={(u) => { const z = u < 1 / 3 ? 0 : u < 2 / 3 ? 2 : 1; if (z !== xc) set("xf_curve", 0, z); }}>
          <FKn x={718.5} y={176} r={22} aria="Crossfader curve" value={XC_U[xc] ?? 0} min={0} max={1} def={0}
            format={(u) => (u < 1 / 3 ? "smooth (constant power)" : u < 2 / 3 ? "constant (full centre)" : "sharp cut")}
            onChange={(u) => { const z = u < 1 / 3 ? 0 : u < 2 / 3 ? 2 : 1; if (z !== xc) set("xf_curve", 0, z); }} />
        </Steps3>
        {[0, 1].map((c) => (
          <g key={c}>
            <Steps3 pos={FC_U[fcv] ?? 0.5} pick={(u) => { const z = u < 1 / 3 ? 1 : u < 2 / 3 ? 0 : 2; if (z !== fcv) set("fader_curve", 0, z); }}>
              <FKn x={c ? 718.5 : 548} y={274} r={22} aria={`Channel ${c + 1} fader curve`} value={FC_U[fcv] ?? 0.5} min={0} max={1} def={0.5}
                format={(u) => `${u < 1 / 3 ? "slow start" : u < 2 / 3 ? "linear" : "fast start"} (one curve for both channels)`}
                onChange={(u) => { const z = u < 1 / 3 ? 1 : u < 2 / 3 ? 0 : 2; if (z !== fcv) set("fader_curve", 0, z); }} />
            </Steps3>
            <Toggle x={FX(c ? 643.5 : 604)} y={FY(259)} w={FL(21)} h={FL(30)} on={frev[c]} aria={`Channel ${c + 1} fader reverse`} onToggle={() => flipFader(c)}
              title={`CH ${c + 1} fader REVERSE: ${frev[c] ? "ON — fader works upside down" : "OFF"} (on-screen fader)`} />
          </g>
        ))}
      </g>
    </Unit>
  );
}
