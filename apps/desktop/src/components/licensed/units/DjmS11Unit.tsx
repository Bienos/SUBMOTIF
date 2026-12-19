// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-S11 two-channel scratch/battle mixer:
// the top panel (267.0 × 423.6 mm; the 452.2 mm spec depth includes rear connectors and front knobs) measured in pixels on
// the official 950 × 1200 top-down product image (panel spans x 122…828, y 43…1163) and converted with X()/Y()/L(),
// plus the front panel (crossfader / channel-curve / mic / aux / phones) drawn as a band below it from the front photo
// and the operating-instructions drawing (front face 643 px = 267 mm, converted with FX()/FY()/FL()).
// Behaviour follows the operating instructions (Serato DJ Pro mode): CH 1 drives deck 0 and CH 2 deck 1 — browse/load,
// loop keys, the eight Serato pad modes (hot cue, roll, saved loop, pitch play, slicer loop, gate cue, cue loop, auto
// loop, transport, combo pads), beat FX (select keys, beat ◀▶, TAP, LEVEL/DEPTH, FX paddles: up = LOCK ON, down = ON),
// Smooth Echo, fader/crossfader start, booth, and the touch screen pages (waveform, browse, touch FX, FX setting).
// All 22 Beat FX of the manual's list are engine effects (ADR-092): ONE-SHOT SPIN / ONE-SHOT BRAKE (once per engage),
// BACK SPIN / VINYL BRAKE (cyclic: restart every cycle), KILL, HP/LP FILTER with the fine-fluctuation sub parameter, FADER
// PITCH and FADER SYNTH SINE/SAW/SQUARE (the channel fader is the control: while one is on the fader no longer sets the
// volume, as the manual says). Mic/AUX inputs, the input selectors, the DJ-software sampler / Scratch Bank / Flip and the
// software FX units (Serato's own effects) stay disabled.
// Behaviour table: scratchpad behaviour/lic-djms11.md.
import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, fmtTime, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, S, dbFmt } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 267 / 706;                          // mm per top-view pixel (panel width 267 mm = 706 px)
const X = (p: number) => (p - 122) * K;
const Y = (p: number) => (p - 43) * K;
const L = (p: number) => p * K;
const W = 267, TH = +(1120 * K).toFixed(1);   // 423.6 mm top panel
const FK = 267 / 643;                         // mm per front-photo pixel (front face 643 px = 267 mm)
const F0 = TH + 3;                            // front band origin (mm)
const FX = (p: number) => (p - 3) * FK;
const FY = (p: number) => F0 + p * FK;
const FL = (p: number) => p * FK;
const FH = +(192 * FK).toFixed(1);            // front band height
const H = +(F0 + FH).toFixed(1);
const CH = [318, 632];                         // channel strip centre lines (px)
const OUT = [0, 552.5];                        // outer column offset (browse / load / loop) for channel 2
const MIR = (x: number, c: number) => (c ? 950 - x : x);

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f0f0f0", GREY = "#a9a9a9";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
const T = (x: number, y: number, s: string, size: number, o: TO = {}) =>
  `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
/** Legend centred (vertically) on top-view pixel (x, y). */
const tx = (x: number, y: number, s: string, size = 3.7, o: TO = {}) => T(X(x), Y(y), s, size, o);
/** Legend on the front band at front-photo pixel (x, y). */
const ftx = (x: number, y: number, s: string, size = 3.0, o: TO = {}) => T(FX(x), FY(y), s, size, o);
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.5) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const fln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.5) =>
  `<path d="M${f(FX(x1))} ${f(FY(y1))}L${f(FX(x2))} ${f(FY(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.8, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** Grey printed label plate with dark text (VIEW, PREPARE, ACTIVE, IN/OUT …). */
const plate = (x0: number, y0: number, x1: number, y1: number, s: string, size = 2.5) =>
  box(x0, y0, x1, y1, GREY, "none", 0.35) + T(X((x0 + x1) / 2), Y((y0 + y1) / 2), s, size, { c: "#151515" });
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(9);
  return `<circle cx="${f(cx + 0.3)}" cy="${f(cy + 0.5)}" r="${f(r + 0.5)}" fill="#000" opacity=".8"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#s11-screw)" stroke="#050505" stroke-width=".4"/>`
    + `<path d="M${f(cx - r * 0.5)} ${f(cy)}h${f(r)}M${f(cx)} ${f(cy - r * 0.5)}v${f(r)}" stroke="#090909" stroke-width=".55"/>`;
};
/** Printed knob scale (top view): dots every 30° ±120°, end ticks at ±150°, optional centre line. Radius in px. */
const dots = (cx: number, cy: number, R: number, o: { top?: "dot" | "line"; ends?: boolean; big?: number } = {}) => {
  let s = "";
  const x = X(cx), y = Y(cy), r = L(R);
  for (let a = -120; a <= 120; a += 30) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && o.top === "line") s += `<path d="M${f(x)} ${f(y - r - 1.1)}v2.4" stroke="${INK}" stroke-width=".6"/>`;
    else s += `<circle cx="${f(x + c * r)}" cy="${f(y + q * r)}" r="${a === o.big ? 0.75 : 0.55}" fill="${INK}"/>`;
  }
  if (o.ends !== false) for (const a of [-150, 150]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(x + c * (r - 1.9))} ${f(y + q * (r - 1.9))}L${f(x + c * (r + 0.6))} ${f(y + q * (r + 0.6))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
/** Same scale on the front band (front-photo pixels). */
const fdots = (cx: number, cy: number, R: number, top: "dot" | "line" = "dot") => {
  let s = "";
  const x = FX(cx), y = FY(cy), r = FL(R);
  for (let a = -120; a <= 120; a += 30) {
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
  `<circle cx="${f(X(x) + L(r) * 0.15)}" cy="${f(Y(y) + L(r) * 0.3)}" r="${f(L(r) * 1.32)}" fill="url(#s11-shadow)"/>`;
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
<linearGradient id="s11-gloss" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".35" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".07"/></linearGradient>
<linearGradient id="s11-gloss2" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity=".05"/></linearGradient>
<radialGradient id="s11-lower" gradientUnits="userSpaceOnUse" cx="0" cy="${f(Y(560))}" r="150"><stop stop-color="#2f2f2f"/><stop offset=".55" stop-color="#151515"/><stop offset="1" stop-color="#0e0e0e"/></radialGradient>
<linearGradient id="s11-bevel" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8a8a8a"/><stop offset=".5" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1a1a1a"/></linearGradient>
<linearGradient id="s11-bevelv" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5b5b5b"/><stop offset=".7" stop-color="#2a2a2a"/><stop offset="1" stop-color="#121212"/></linearGradient>
<radialGradient id="s11-skirt" cx="38%" cy="30%" r="75%"><stop stop-color="#5c5c5c"/><stop offset=".5" stop-color="#262626"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient>
<radialGradient id="s11-ke" cx="40%" cy="30%" r="80%"><stop stop-color="#7a7a7a"/><stop offset=".6" stop-color="#4c4c4c"/><stop offset="1" stop-color="#262626"/></radialGradient>
<radialGradient id="s11-padglow" cx="50%" cy="45%" r="60%"><stop stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="s11-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".8"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="s11-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3c3c3c"/><stop offset="1" stop-color="#101010"/></radialGradient>
<radialGradient id="s11-kb" cx="40%" cy="30%" r="78%"><stop stop-color="#3d3d3d"/><stop offset=".55" stop-color="#1f1e1e"/><stop offset="1" stop-color="#0d0d0d"/></radialGradient>
<radialGradient id="s11-ks" cx="40%" cy="30%" r="80%"><stop stop-color="#e2e2e2"/><stop offset=".5" stop-color="#a9a9a9"/><stop offset="1" stop-color="#5a5a5a"/></radialGradient>
<linearGradient id="s11-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f4f4f4"/><stop offset=".25" stop-color="#8d8d8d"/><stop offset=".45" stop-color="#e8e8e8"/><stop offset=".62" stop-color="#7a7a7a"/><stop offset=".8" stop-color="#d0d0d0"/><stop offset="1" stop-color="#5e5e5e"/></linearGradient>
<linearGradient id="s11-chrome" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a6a6a6"/><stop offset=".14" stop-color="#4c4c4c"/><stop offset=".4" stop-color="#6a6a6a"/><stop offset=".5" stop-color="#d6d6d6"/><stop offset=".6" stop-color="#5c5c5c"/><stop offset=".86" stop-color="#363636"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient>
<linearGradient id="s11-chromeh" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#1c1c1c"/><stop offset=".18" stop-color="#5a5a5a"/><stop offset=".4" stop-color="#cfcfcf"/><stop offset=".5" stop-color="#8a8a8a"/><stop offset=".6" stop-color="#d0d0d0"/><stop offset=".82" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient>
<linearGradient id="s11-paddle" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e9e9e9"/><stop offset=".5" stop-color="#8d8d8d"/><stop offset="1" stop-color="#d6d6d6"/></linearGradient>
<linearGradient id="s11-lever" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3c3c"/><stop offset=".45" stop-color="#1c1c1c"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<linearGradient id="s11-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1e1e1e"/><stop offset=".08" stop-color="#151515"/><stop offset="1" stop-color="#101010"/></linearGradient>
<linearGradient id="s11-guard" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2c2c2c"/><stop offset=".3" stop-color="#151515"/><stop offset="1" stop-color="#050505"/></linearGradient>
<radialGradient id="s11-gold" cx="45%" cy="40%" r="60%"><stop stop-color="#f6dc8a"/><stop offset="1" stop-color="#9a7428"/></radialGradient>
<linearGradient id="s11-glare" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".07"/><stop offset=".45" stop-color="#fff" stop-opacity=".03"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // ---- panel: glossy upper plate, matte lower plate (pads / faders), centre screen housing
  s.push(`<rect x="0" y="0" width="${W}" height="${TH}" rx="1.6" fill="#080304" stroke="#000" stroke-width=".6"/>`);
  s.push(`<path d="M0 ${f(Y(43))}H${f(X(368))}V${f(Y(278))}L${f(X(279))} ${f(Y(420))}H0Z" fill="url(#s11-gloss)"/>`);
  s.push(`<path d="M${f(X(584))} 0H${f(X(652))}L${f(X(584))} ${f(Y(88))}Z" fill="url(#s11-gloss2)"/>`);
  const lower = `M0 ${f(Y(535))}H${f(X(256))}Q${f(X(262))} ${f(Y(535))} ${f(X(266))} ${f(Y(539))}L${f(X(312))} ${f(Y(588))}Q${f(X(316))} ${f(Y(592))} ${f(X(322))} ${f(Y(592))}`
    + `H${f(X(628))}Q${f(X(634))} ${f(Y(592))} ${f(X(638))} ${f(Y(588))}L${f(X(684))} ${f(Y(539))}Q${f(X(688))} ${f(Y(535))} ${f(X(694))} ${f(Y(535))}H${W}V${TH}H0Z`;
  s.push(`<path d="${lower}" fill="url(#s11-lower)" stroke="#2c2c2c" stroke-width=".45"/>`);
  s.push(`<path d="M0 ${f(Y(535) + 0.25)}H${f(X(256))}" stroke="#3a3a3a" stroke-width=".4"/>`);
  // centre housing (raised plate carrying the touch screen), left bevel catches the light
  s.push(`<path d="M${f(X(368))} 0H${f(X(584))}V${f(Y(405))}Q${f(X(584))} ${f(Y(415))} ${f(X(574))} ${f(Y(415))}H${f(X(378))}Q${f(X(368))} ${f(Y(415))} ${f(X(368))} ${f(Y(405))}Z" fill="#0d0b0b" stroke="#1d1d1d" stroke-width=".4"/>`);
  s.push(`<path d="M${f(X(368))} 0H${f(X(379))}L${f(X(376))} ${f(Y(130))}V${f(Y(400))}L${f(X(368))} ${f(Y(405))}Z" fill="url(#s11-bevel)" opacity=".75"/>`);
  s.push(`<path d="M${f(X(584))} 0H${f(X(580))}V${f(Y(405))}L${f(X(584))} ${f(Y(405))}Z" fill="#262626"/>`);
  // touch-screen bezel
  s.push(box(389, 129, 562.5, 407.5, "#1a1a1a", "#4a4a4a", 2.2, 0.55), box(396, 134, 555.5, 400.5, "#070707", "#2a2a2a", 1.2, 0.4));
  s.push(`<path d="M${f(X(396))} ${f(Y(400.5))}L${f(X(406))} ${f(Y(392.5))}H${f(X(545))}L${f(X(555.5))} ${f(Y(400.5))}Z" fill="#6a6a6a" opacity=".7"/>`);
  s.push(`<path d="M${f(X(545))} ${f(Y(140))}L${f(X(555.5))} ${f(Y(134))}V${f(Y(400.5))}L${f(X(545))} ${f(Y(392.5))}Z" fill="#4a4a4a" opacity=".7"/>`);

  // ---- screws
  for (const [x, y] of [[142, 554], [808, 554], [142, 936], [809, 936], [142, 1135], [809, 1134]]) s.push(screw(x, y));

  // ---- booth / master
  s.push(tx(423.7, 61, "BOOTH LEVEL", 3.5), shade(423.5, 92, 19), dots(423.5, 92, 24.5), tx(404, 122.5, "−∞", 3.0), tx(442, 122.5, "0", 3.0));
  s.push(tx(525, 61, "MASTER LEVEL", 3.5), shade(525, 92, 19), dots(525, 92, 24.5, { big: 60 }), tx(506, 122.5, "−∞", 3.0), tx(541.5, 122.5, "+5", 3.0, { a: "start" }),
    tx(552, 123.5, "dB", 2.3, { a: "start" }), tx(547.5, 76, "0", 2.4, { a: "start" }), tx(552.5, 77, "dB", 2.3, { a: "start" }));

  // ---- centre: bank / tap, LEVEL/DEPTH, SHIFT
  s.push(plate(402.5, 455, 438.5, 465, "◀BANK", 2.6), plate(450, 455, 501, 465, "AUTO BPM", 2.6), plate(512.5, 455, 547.5, 465, "BANK▶", 2.6));
  s.push(tx(475, 476.5, "LEVEL/DEPTH", 3.5), shade(475, 507.5, 18), dots(475, 507.5, 23), tx(456, 542.5, "MIN", 2.9), tx(495, 542.5, "MAX", 2.9));

  // ---- channel columns + outer columns
  for (const c of [0, 1]) {
    const cx = CH[c], o = OUT[c];
    // input selector (USB A · LINE · PHONO · USB B)
    const sx = 198.7 + (c ? 549 : 0);
    s.push(tx(sx - 14, 61.7, "LINE", 2.9), tx(sx + 19, 61.7, "PHONO", 2.9), laptop(sx - 36.5, 79), tx(sx - 29.5, 79, "A", 3.2), laptop(sx + 30.5, 79), tx(sx + 38, 79, "B", 3.2));
    for (const a of [-63, -23, 30, 67]) {
      const q0 = Math.cos(rad(a)), q1 = Math.sin(rad(a));
      s.push(`<path d="M${f(X(sx) + q0 * L(19.5))} ${f(Y(95) + q1 * L(19.5))}l${f(q0 * 2.2)} ${f(q1 * 2.2)}" stroke="${INK}" stroke-width=".4"/>`);
    }
    s.push(shade(sx, 95, 17));
    // BROWSE / BACK / LOAD
    const bx = 198.7 + o;
    s.push(tx(bx, 148.3, "BROWSE"), circ(bx, 186.7, 30, "#000", "none"), circ(bx, 186.7, 27.5, "none", "#e6e6e6", L(3.6)));
    s.push(tx(bx + 22.5, 227.3, "INST. DOUBLES", 2.4), `<circle cx="${f(X(bx + 2.4))}" cy="${f(Y(227.3))}" r=".32" fill="${INK}"/><circle cx="${f(X(bx + 4.6))}" cy="${f(Y(227.3))}" r=".32" fill="${INK}"/>`);
    s.push(plate(155.3 + o, 271.7, 184.3 + o, 280.7, "VIEW", 2.7), plate(197.3 + o, 280, 243 + o, 289.3, "PREPARE", 2.7));
    // LOOP
    s.push(tx(199.3 + o, 299, "LOOP"), plate(154.7 + o, 335, 242 + o, 345, "ACTIVE", 2.8));
    s.push(box(189 + o, 355, 209 + o, 371, "#262626", "#111", 0.4, 0.3));
    s.push(plate(154.7 + o, 380, 188.7 + o, 389.3, "IN", 2.7), plate(208 + o, 380, 242 + o, 389.3, "OUT", 2.7));
    // TRIM / EQ
    s.push(tx(cx, 61, "TRIM"), shade(cx, 94.4, 18.4), dots(cx, 94.4, 24), tx(cx - 21, 121.7, "−∞", 3.0), tx(cx + 19.5, 121.7, "+9", 3.0));
    for (const [ly, ky, n] of [[134.3, 167.3, "HI"], [209, 242.3, "MID"], [284.3, 317.3, "LOW"]] as [number, number, string][]) {
      s.push(tx(cx, ly, n), shade(cx, ky, 18.4), dots(cx, ky, 24, { top: "line" }), tx(cx - 21, ky + 30, "−∞", 3.0), tx(cx + 19.5, ky + 30, "+6", 3.0));
    }
    // FILTER
    const fx = cx - 0.25;
    s.push(tx(cx, 363.3, "FILTER"), shade(fx, 396.3, 18.4));
    s.push(`<path d="${arc(X(fx), Y(396.3), L(23.6), -146, -5)}" stroke="#ededed" stroke-width="${f(L(2.4))}" fill="none"/><path d="${arc(X(fx), Y(396.3), L(23.6), 5, 146)}" stroke="#ededed" stroke-width="${f(L(2.4))}" fill="none"/>`);
    s.push(tx(fx - 23.5, 424, "LPF", 2.9), tx(fx + 21, 424, "HPF", 2.9));
    // FX select labels + paddle
    s.push(c ? tx(752.5, 470, "SOFTWARE FX SELECT", 3.2) : tx(199.5, 470.5, "BEAT FX SELECT", 3.2));
    const p0 = c ? 564 : 309.5, lx = c ? 661 : 289.5;
    s.push(tx(lx, 485, "LOCK", 3.1), tx(lx, 495.5, "ON", 3.1), tx(lx, 539, "ON", 3.1));
    s.push(`<rect x="${f(X(p0))}" y="${f(Y(480))}" width="${f(L(78.5))}" height="${f(L(65))}" rx="2.6" fill="url(#s11-paddle)" stroke="#2a2a2a" stroke-width=".4"/>`);
    s.push(`<rect x="${f(X(p0 + 4))}" y="${f(Y(484))}" width="${f(L(70.5))}" height="${f(L(57))}" rx="1.9" fill="#101010"/>`);
    // PARAMETER 1 / 2
    const pa = MIR(166, c), pb = MIR(254.5, c), pl = Math.min(pa, pb);
    s.push(tx(pl + 44.25, 549, "PARAMETER 1", 3.3), box(pl + 35, 561, pl + 53.5, 578, "#2a2a2a", "#111", 0.4, 0.3), plate(pl + 1, 585, pl + 87, 595, "◀ PARAMETER 2 ▶", 2.8));
    // pad mode sub labels
    const m0 = c ? 496 : 153;
    ["PITCH PLAY", "SLICER LOOP", "SAVED FLIP", "SCRATCH BANK"].forEach((t, i) => s.push(plate(m0 + i * 79.6, 630.5, m0 + i * 79.6 + 64.5, 640.5, t, 2.75)));
    // channel fader scale
    const fc = c ? 584.25 : 365.75;
    for (let i = 0; i < 11; i++) {
      const y = 873 + i * 10.35;
      s.push(ln(fc - 35, y, fc - 8, y, "#e4e4e4", 0.42), ln(fc + 8, y, fc + 35, y, "#e4e4e4", 0.42));
    }
  }
  // ---- sampler volume / smooth echo
  s.push(tx(178.5, 798, "SAMPLER", 3.4), tx(178.5, 808.5, "VOLUME", 3.4), shade(179.5, 832.5, 15), dots(179.5, 832.5, 19.5, { ends: true }).replace(/<circle[^>]*\/>/g, ""), tx(161, 852.5, "−∞", 2.9), tx(195, 852.5, "0", 2.9));
  s.push(tx(179.5, 869, "SMOOTH ECHO", 3.4), plate(157, 904, 202, 912, "SAMPLER FX", 2.5), box(163, 916, 195, 925, "none", "#9a9a9a", 0.4, 0.35), tx(179, 920.5, "WAKE UP", 2.4, { c: "#bdbdbd" }));
  // ---- level meter window
  s.push(box(433.5, 832.5, 517.5, 996, "#040202", "#2c2c2c", 1, 0.45), box(433.5, 832.5, 517.5, 996, "url(#s11-glare)", "none", 1));
  s.push(tx(448, 840, "CH1", 2.6), tx(475, 840, "MASTER", 2.6), tx(502, 840, "CH 2", 2.6));
  const ROWS = [864.5, 879, 893.5, 908, 922, 936.5, 950.5, 965, 979.5];
  ["12", "9", "6", "3", "0", "−3", "−6", "−15", "−24"].forEach((v, i) => s.push(tx(460.5, ROWS[i], v, 2.5), tx(490.5, ROWS[i], v, 2.5)));
  s.push(tx(460.5, 990.5, "dB", 2.5), tx(490.5, 990.5, "dB", 2.5));
  // ---- crossfader
  // fader grooves (slot = travel + cap length)
  for (const fc of [365.75, 584.25]) s.push(box(fc - 4.75, 858.5, fc + 4.75, 991.5, "#030303", "#3a3a3a", 1.2, 0.4));
  s.push(box(403, 1086, 548.5, 1094, "#030303", "#3a3a3a", 1.2, 0.4), box(726, 886.5, 792.5, 891.5, "#030303", "#3a3a3a", 0.8, 0.35));
  s.push(ln(417, 1055, 417, 1125, "#e6e6e6", 0.55), ln(533.5, 1055, 533.5, 1125, "#e6e6e6", 0.55));
  // ---- headphones
  s.push(phones(707, 802), tx(729, 803.5, "LEVEL", 3.4), shade(727.5, 831, 16.5), dots(727.5, 831, 21).replace(/<circle[^>]*\/>/g, ""), tx(712, 856, "−∞", 2.9), tx(740.5, 856, "0", 2.9));
  s.push(phones(768, 802), tx(794, 803.5, "MIXING", 3.4), shade(790, 831, 16.5), `<path d="M${f(X(790))} ${f(Y(831) - L(21) - 1.1)}v2.2" stroke="${INK}" stroke-width=".55"/>`,
    tx(777, 856, "CUE", 2.7), tx(806.5, 856, "MASTER", 2.7));
  s.push(ln(735, 873, 735, 905, "#e6e6e6", 0.5), ln(782.5, 873, 782.5, 905, "#e6e6e6", 0.5), tx(734, 910, "CH 1", 2.7), tx(782.5, 910, "CH 2", 2.7));
  // ---- model
  s.push(tx(794, 1131.5, "DJM-S11", 6.6, { a: "end" }), tx(793.5, 1145, "PROFESSIONAL MIXER", 2.45, { a: "end" }));

  // ================= front band =================
  s.push(`<path d="M0 ${f(F0)}H${W}V${f(F0 + FH - 6)}L${f(W - 6)} ${f(F0 + FH)}H6L0 ${f(F0 + FH - 6)}Z" fill="url(#s11-front)" stroke="#000" stroke-width=".6"/>`);
  s.push(`<path d="M0 ${f(F0 + 0.3)}H${W}" stroke="#3a3a3a" stroke-width=".5"/>`);
  for (const [a, b] of [[27.5, 65], [585, 622.5]]) {
    s.push(`<rect x="${f(FX(a))}" y="${f(FY(15))}" width="${f(FL(b - a))}" height="${f(FL(150))}" rx="2.4" fill="url(#s11-guard)" stroke="#000" stroke-width=".5"/>`,
      `<rect x="${f(FX(a + 7))}" y="${f(FY(25))}" width="${f(FL(b - a - 18))}" height="${f(FL(130))}" rx="1.6" fill="#0b0b0b" stroke="#262626" stroke-width=".35"/>`);
  }
  // section headers
  const head = (x0: number, x1: number, y: number, t: string, size = 3.2) => {
    const cx = (x0 + x1) / 2, half = (t.length * size * 0.33 + 1.6) / FK;
    return fln(x0, y, cx - half, y, INK, 0.55) + fln(cx + half, y, x1, y, INK, 0.55) + ftx(cx, y, t, size);
  };
  s.push(head(77.5, 285, 24, "MIC", 3.4), head(300, 475, 25, "CROSS FADER", 3.4), head(239, 285, 107.5, "AUX", 3.2), head(300, 382.5, 107.5, "CH1 CURVE", 3.2), head(395, 475, 107.5, "CH2 CURVE", 3.2));
  // mic
  s.push(ftx(96, 44, "ON", 2.9), ftx(134, 41, "TALK", 2.9), ftx(134, 48.5, "OVER", 2.9), fln(104, 44, 124, 44), fln(144, 44, 160, 44), `<circle cx="${f(FX(165))}" cy="${f(FY(46))}" r=".7" fill="#2a2a2a" stroke="#777" stroke-width=".25"/>`);
  s.push(`<rect x="${f(FX(89))}" y="${f(FY(51))}" width="${f(FL(17))}" height="${f(FL(48))}" rx="3" fill="#060606" stroke="#3c3c3c" stroke-width=".45"/>`,
    `<rect x="${f(FX(91.5))}" y="${f(FY(70))}" width="${f(FL(12))}" height="${f(FL(26))}" rx="2.4" fill="url(#s11-chromeh)" stroke="#111" stroke-width=".3"/>`, ftx(96, 105, "OFF", 2.9));
  s.push(`<rect x="${f(FX(125))}" y="${f(FY(57.5))}" width="${f(FL(20))}" height="${f(FL(32.5))}" rx=".8" fill="#070707" stroke="#4a4a4a" stroke-width=".45"/>`,
    `<rect x="${f(FX(128))}" y="${f(FY(66))}" width="${f(FL(14))}" height="${f(FL(14))}" rx=".5" fill="#2c2c2c" stroke="#000" stroke-width=".3"/>`, ftx(135, 98.5, "OFF", 2.9));
  s.push(ftx(198.5, 46, "EQ HI", 2.9), fdots(198.5, 71.5, 19, "line"), ftx(183, 96.5, "−12", 2.5), ftx(215, 96.5, "+12", 2.5));
  s.push(ftx(261, 46, "ECHO", 2.9), fdots(261, 71.5, 19), ftx(248.5, 96.5, "MIN", 2.5), ftx(275, 96.5, "MAX", 2.5));
  s.push(ftx(135, 119, "LEVEL", 2.9), fdots(135, 145, 19), ftx(120, 169, "−∞", 2.5), ftx(149, 169, "0", 2.5));
  s.push(ftx(198.5, 119, "EQ LOW", 2.9), fdots(198.5, 145, 19, "line"), ftx(183, 169, "−12", 2.5), ftx(215, 169, "+12", 2.5));
  s.push(ftx(261, 119, "LEVEL", 2.9), fdots(261, 145, 19), ftx(247, 169, "−∞", 2.5), ftx(275, 169, "0", 2.5));
  // crossfader
  s.push(ftx(325, 36, "FEELING", 2.9), ftx(325, 43, "ADJUST", 2.9), fdots(325, 71.5, 19), ftx(312, 96.5, "LIGHT", 2.45), ftx(342, 96.5, "HEAVY", 2.45));
  s.push(ftx(389, 46, "REVERSE", 2.9), ftx(389, 53.5, "ON", 2.5), ftx(389, 89, "OFF", 2.5));
  s.push(ftx(452.5, 46, "CURVE", 2.9), fdots(452.5, 71.5, 19));
  {
    const y = FY(95.5), a = FX(431), b = FX(467.5);
    s.push(`<path d="M${f(a - 2)} ${f(y - 1)}Q${f(a)} ${f(y + 1.2)} ${f(a + 2)} ${f(y - 1)}M${f(a - 2)} ${f(y + 1)}Q${f(a)} ${f(y - 1.2)} ${f(a + 2)} ${f(y + 1)}" stroke="${INK}" stroke-width=".4" fill="none"/>`,
      `<path d="M${f(b - 2)} ${f(y + 1.1)}L${f(b - 1.4)} ${f(y - 1.1)}H${f(b + 1.4)}L${f(b + 2)} ${f(y + 1.1)}" stroke="${INK}" stroke-width=".4" fill="none"/>`);
  }
  // channel curves + reverse
  for (const [kx, rx, ra] of [[325, 372.5, 360], [452.5, 402.5, 414]] as [number, number, number][]) {
    s.push(fdots(kx, 145, 19), curveGlyph(kx + 1, 116, 1, 0.9), curveGlyph(kx - 21, 170, 0, 0.8), curveGlyph(kx + 20, 170, 2, 0.8));
    s.push(ftx(ra, 121.5, "REVERSE", 2.65), ftx(rx, 131.5, "ON", 2.45), ftx(rx, 161.5, "OFF", 2.45));
  }
  // phones
  s.push(ftx(526, 47.5, "PHONES", 3.1), `<circle cx="${f(FX(526))}" cy="${f(FY(72.5))}" r="${f(FL(12.5))}" fill="#0a0a0a" stroke="#333" stroke-width=".4"/>`,
    `<circle cx="${f(FX(526))}" cy="${f(FY(72.5))}" r="${f(FL(10))}" fill="none" stroke="url(#s11-gold)" stroke-width="${f(FL(3.2))}"/><circle cx="${f(FX(526))}" cy="${f(FY(72.5))}" r="${f(FL(6))}" fill="#000"/>`,
    fln(526, 92, 526, 114, "#bdbdbd", 0.45), `<circle cx="${f(FX(526))}" cy="${f(FY(131))}" r="${f(FL(7.5))}" fill="#0a0a0a" stroke="#3a3a3a" stroke-width=".4"/><circle cx="${f(FX(526))}" cy="${f(FY(131))}" r="${f(FL(3.8))}" fill="#000" stroke="#555" stroke-width=".3"/>`);
  return s.join("");
}
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "black" | "silver" | "spun" | "select" | "enc";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string; ptr: string }> = {
  black: { skirt: "url(#s11-skirt)", face: "url(#s11-kb)", ring: "#2a2a2a", teeth: "#000", ptr: "#f6f6f6" },
  silver: { skirt: "url(#s11-skirt)", face: "url(#s11-ks)", ring: "#1b1b1b", teeth: "#2a2a2a", ptr: "#f8f8f8" },
  spun: { skirt: "#3c3c3c", face: "url(#s11-spun)", ring: "#1a1a1a", teeth: "#202020", ptr: "#fafafa" },
  select: { skirt: "url(#s11-skirt)", face: "url(#s11-kb)", ring: "#2a2a2a", teeth: "#000", ptr: "#f6f6f6" },
  enc: { skirt: "url(#s11-skirt)", face: "url(#s11-ke)", ring: "#3a3a3a", teeth: "#000", ptr: "none" },
};
type KnobP = { cx: number; cy: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Printed value at `at` (fraction of travel, default 12 o'clock): pointer travel is split piecewise-linearly around it. */
  centre?: number; at?: number };
/** Knurled knob at millimetre centre (cx, cy), body radius r mm; the printed scale is part of the panel artwork. */
function Kn({ cx, cy, r, fin = "black", centre, at = 0.5, ...p }: KnobP) {
  const F = FIN[fin], tr = r * 0.86, teeth = Math.max(14, Math.round((2 * Math.PI * tr) / 1.15));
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
/** Front-band knob at front-photo pixel (x, y), body radius r px. */
const FKn = ({ x, y, r, ...p }: Omit<KnobP, "cx" | "cy" | "r"> & { x: number; y: number; r: number }) => <Kn cx={FX(x)} cy={FY(y)} r={FL(r)} {...p} />;
/** Rectangular key from top-view pixel corners. */
const key = (x0: number, y0: number, x1: number, y1: number, rx = 1.1) => ({ x: X(x0), y: Y(y0), w: L(x1 - x0), h: L(y1 - y0), rx });
const two = (x0: number, x1: number, a: string, b: string, size: number) => {
  const cx = X((x0 + x1) / 2);
  return [<tspan key="a" x={cx} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={cx} dy={size * 1.1}>{b}</tspan>];
};
const GKEY = { fill: "#262626", ring: "#555555", ringWidth: 0.6, textColor: "#ededed" };
const ORANGE = { fill: "#0c0702", ring: "#ff9921", ringWidth: 1.25, textColor: "#ffaa2a" };
const BLUE = { fill: "#0b1220", ring: "#1791ff", ringWidth: 1.25, textColor: "#3aa2ff" };
const RED = { fill: "#160909", ring: "#fd5555", ringWidth: 1.25, textColor: "#ff6d6d" };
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
      <rect x={x} y={y} width={w} height={h} rx={0.7} fill="#060606" stroke="#5a5a5a" strokeWidth={0.4} />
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
function Leds({ x, peak, label, ys }: { x: number; peak: number; label: string; ys: number[] }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const scale = [12, 9, 6, 3, 0, -3, -6, -15, -24];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {scale.map((v, i) => {
        const on = db >= v - 12;
        const col = v >= 12 ? "#ff2a1a" : v >= 0 ? "#ff9a1f" : "#c8f01e";
        const off = v >= 12 ? "#3a0c08" : v >= 0 ? "#3a2408" : "#2c3608";
        return <rect key={v} x={X(x) - 0.85} y={Y(ys[i]) - 1.45} width={1.7} height={2.9} rx={0.25} fill={on ? col : off} />;
      })}
    </g>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const FREV = "s11.fader_reverse";
const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const dim = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, m = (x: number) => Math.round(26 + (x - 26) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
};

// --- beat FX (engine types available on the S11's BEAT FX SELECT keys) ---------------------------------------------------
const BEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];
const REV_PCT = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const beatTxt = (b: number) => (b >= 1 ? String(b) : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
/** list: the BEAT ◀▶ values are a fixed list (FADER PITCH octaves, FADER SYNTH base level); shape: `beat_fx_shape` of the voice
 *  (SINE 0, SAW 0.5, SQUARE 1); fader: the channel fader is the control (engine: volume bypassed while on); start: first value. */
type FxDef = { id: number; min: number; max: number; pct?: boolean; list?: number[]; shape?: number; fader?: boolean; start?: number };
const FXT: Record<string, FxDef> = {
  ECHO: { id: 1, min: 1 / 32, max: 16 }, DELAY: { id: 0, min: 1 / 32, max: 4 }, SPIRAL: { id: 3, min: 1 / 16, max: 16 }, HELIX: { id: 15, min: 1 / 16, max: 16 },
  REVERB: { id: 4, min: 0, max: 0, pct: true }, "VINYL BRAKE": { id: 14, min: 1 / 16, max: 64 }, FLANGER: { id: 6, min: 1 / 16, max: 64 }, PHASER: { id: 7, min: 1 / 16, max: 64 },
  TRANS: { id: 10, min: 1 / 16, max: 16 }, ROLL: { id: 11, min: 1 / 16, max: 16 }, "BACK SPIN": { id: 25, min: 1 / 16, max: 64 },
  "DUCKING ECHO": { id: 18, min: 1 / 32, max: 16 }, "ECHO OUT": { id: 19, min: 1 / 32, max: 16 }, "HP FILTER": { id: 22, min: 1 / 16, max: 64 }, "LP FILTER": { id: 23, min: 1 / 16, max: 64 },
  "ONE-SHOT SPIN": { id: 34, min: 1 / 16, max: 64 }, "ONE-SHOT BRAKE": { id: 35, min: 1 / 16, max: 64 }, KILL: { id: 36, min: 1 / 32, max: 64 },
  "FADER PITCH": { id: 37, min: 0, max: 0, list: [-2, -1, 1, 2], fader: true, start: 1 },
  "FADER SYNTH SINE": { id: 24, min: 0, max: 0, list: [-3, -2, -1, 0, 1, 2, 3], shape: 0, fader: true, start: 0 },
  "FADER SYNTH SAW": { id: 24, min: 0, max: 0, list: [-3, -2, -1, 0, 1, 2, 3], shape: 0.5, fader: true, start: 0 },
  "FADER SYNTH SQUARE": { id: 24, min: 0, max: 0, list: [-3, -2, -1, 0, 1, 2, 3], shape: 1, fader: true, start: 0 },
};
/** What each type does, from the manual (key tooltips). */
const FX_NOTE: Record<string, string> = {
  "BACK SPIN": "cyclic: the reverse spin restarts every cycle (BEAT)", "VINYL BRAKE": "cyclic: the brake restarts every cycle (BEAT)",
  "ONE-SHOT SPIN": "once per engage: BEAT = reverse playback time, then silence until the effect is released", "ONE-SHOT BRAKE": "once per engage: BEAT = brake time, then the sound stays stopped until the effect is released",
  KILL: "BEAT = attenuation time, then muted (LEVEL/DEPTH fully right = the whole time)",
  "FADER PITCH": "BEAT = maximum pitch change in octaves; the CHANNEL FADER sets the pitch and no longer the volume while it is on (manual: the volume cannot be adjusted with the fader)",
  "FADER SYNTH SINE": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on (manual)",
  "FADER SYNTH SAW": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on (manual)",
  "FADER SYNTH SQUARE": "BEAT = base frequency level −3…+3; the CHANNEL FADER plays the synth and no longer sets the volume while it is on (manual)",
};
/** LEVEL/DEPTH meaning per type (manual), where it is more than the original/effect balance. */
const DEPTH_NOTE: Record<string, string> = {
  "BACK SPIN": "balance and playback speed", "VINYL BRAKE": "balance and playback speed", "ONE-SHOT SPIN": "balance and playback speed", "ONE-SHOT BRAKE": "balance and playback speed",
  KILL: "balance and attenuation time", "FADER PITCH": "balance", "FADER SYNTH SINE": "synth volume", "FADER SYNTH SAW": "synth volume", "FADER SYNTH SQUARE": "synth volume",
};
const FX_NAMES = Object.keys(FXT);
const CFX_NAME = ["FILTER", "CRUSH", "NOISE", "SWEEP", "SPACE", "DUB ECHO", "WASH OUT", "PITCH", "WIDE FILTER"];
const SLOT_DEFAULT = ["ECHO", "BACK SPIN", "FLANGER", "REVERB", "VINYL BRAKE", "PHASER"];
const SLOT_KEY = "s11.beatfx_slots";
const SUB_KEY = "s11.beatfx_sub";
/** Beat FX sub parameter (1–9, FX SETTING screen) as the manual lists it per effect, and the engine control it drives
 *  (value (n − 1)/8): ECHO/REVERB HPF cut-off → beat_fx_hpf (1 = off … 9 = 8 kHz), DELAY swing → beat_fx_swing,
 *  SPIRAL speed / VINYL BRAKE brake speed → beat_fx_rate (5 = ×1, 1 = ×¼, 9 = ×4), FLANGER/PHASER depth → beat_fx_mod_depth,
 *  ROLL mute amount → beat_fx_mute, TRANS duty → beat_fx_param (gate 0.1…0.9). Starting values = the engine's defaults
 *  for the type, so an untouched sub parameter sounds as before. HELIX speed (each repeat a little faster / slower) and
 *  BACK SPIN spin speed → beat_fx_rate; DUCKING ECHO / ECHO OUT HPF → beat_fx_hpf. ONE-SHOT SPIN brake speed / ONE-SHOT BRAKE
 *  spin speed / KILL attenuation curve → beat_fx_param (n − 1)/8. HP/LP FILTER "cycle to finely fluctuate the effect" →
 *  beat_fx_fine (n − 1)/8; the manual gives no factory value and no off state, so it is sent only once the slider is moved
 *  (untouched: −1, no fine fluctuation). FADER PITCH / FADER SYNTH sub parameter = scale list → beat_fx_scale (mapping below). */
const PITCH_SCALES = ["LINEAR", "CHROMATIC", "MAJOR", "MINOR", "MAJOR P", "MINOR P", "4STEP"], PITCH_SCALE_ID = [0, 1, 2, 3, 5, 6, 11];
const SYNTH_SCALES = ["AUTO SCALE", "MAJOR", "MINOR", "MINOR H", "JAPANESE", "CHINESE", "HAWAIIAN", "RYUKYU", "2OCT ANALOG"], SYNTH_SCALE_ID = [2, 2, 3, 4, 7, 8, 9, 10, 0];
const SYNTH_NAMES = ["FADER SYNTH SINE", "FADER SYNTH SAW", "FADER SYNTH SQUARE"];
const SUB_NAME: Record<string, string> = { "DUCKING ECHO": "HPF cut-off", "ECHO OUT": "HPF cut-off", "BACK SPIN": "spin speed", "HP FILTER": "fine fluctuation cycle", "LP FILTER": "fine fluctuation cycle", ECHO: "HPF cut-off", DELAY: "swing", SPIRAL: "speed", HELIX: "speed", REVERB: "HPF cut-off", "VINYL BRAKE": "brake speed",
  FLANGER: "flanger depth", PHASER: "phaser depth", TRANS: "duty", ROLL: "mute amount", "ONE-SHOT SPIN": "brake speed", "ONE-SHOT BRAKE": "spin speed", KILL: "attenuation curve", "FADER PITCH": "scale",
  "FADER SYNTH SINE": "scale", "FADER SYNTH SAW": "scale", "FADER SYNTH SQUARE": "scale" };
const SUB_ID: Record<string, string> = { ECHO: "beat_fx_hpf", REVERB: "beat_fx_hpf", "DUCKING ECHO": "beat_fx_hpf", "ECHO OUT": "beat_fx_hpf", HELIX: "beat_fx_rate", "BACK SPIN": "beat_fx_rate", DELAY: "beat_fx_swing", SPIRAL: "beat_fx_rate", "VINYL BRAKE": "beat_fx_rate",
  FLANGER: "beat_fx_mod_depth", PHASER: "beat_fx_mod_depth", ROLL: "beat_fx_mute", TRANS: "beat_fx_param", "ONE-SHOT SPIN": "beat_fx_param", "ONE-SHOT BRAKE": "beat_fx_param", KILL: "beat_fx_param",
  "HP FILTER": "beat_fx_fine", "LP FILTER": "beat_fx_fine", "FADER PITCH": "beat_fx_scale", "FADER SYNTH SINE": "beat_fx_scale", "FADER SYNTH SAW": "beat_fx_scale", "FADER SYNTH SQUARE": "beat_fx_scale" };
const SUB_DEF: Record<string, number> = { ECHO: 1, REVERB: 1, "DUCKING ECHO": 1, "ECHO OUT": 1, HELIX: 5, "BACK SPIN": 5, DELAY: 1, SPIRAL: 5, "VINYL BRAKE": 5, FLANGER: 9, PHASER: 9, ROLL: 1, TRANS: 5,
  "ONE-SHOT SPIN": 5, "ONE-SHOT BRAKE": 5, KILL: 5, "HP FILTER": 1, "LP FILTER": 1, "FADER PITCH": 1, "FADER SYNTH SINE": 1, "FADER SYNTH SAW": 1, "FADER SYNTH SQUARE": 1 };
/** Value names of the list-type sub parameters (the slider shows the name). */
const SUB_TXT: Record<string, string[]> = { "FADER PITCH": PITCH_SCALES, "FADER SYNTH SINE": SYNTH_SCALES, "FADER SYNTH SAW": SYNTH_SCALES, "FADER SYNTH SQUARE": SYNTH_SCALES };
const SUB_MAX = (nm: string | null) => (nm && SUB_TXT[nm] ? SUB_TXT[nm].length : 9);
/** Engine value of sub parameter k (default (k − 1)/8). */
const subVal = (nm: string, k: number) => nm === "FADER PITCH" ? PITCH_SCALE_ID[k - 1] ?? 0 : SYNTH_NAMES.includes(nm) ? SYNTH_SCALE_ID[k - 1] ?? 2 : (k - 1) / 8;
/** Sent only after the slider was moved (the manual gives no factory value for it). */
const SUB_UNTOUCHED_DEFAULT = new Set(["HP FILTER", "LP FILTER"]);
/** Engine sub-parameter controls at their type defaults (sent whenever the effect or its sub parameter changes). */
const SUB_RESET: Record<string, number> = { beat_fx_param: -1, beat_fx_hpf: 0, beat_fx_swing: 0, beat_fx_rate: -1, beat_fx_mod_depth: -1, beat_fx_mute: -1, beat_fx_fine: -1, beat_fx_scale: 0, beat_fx_shape: -1 };
const SUB_OK = new Set(Object.keys(SUB_ID));
const subWant = (name: string | null, k: number, touched = true): Record<string, number> => {
  const sh: Record<string, number> = name && FXT[name]?.shape != null ? { beat_fx_shape: FXT[name].shape! } : {};
  if (!name || !SUB_ID[name] || (!touched && SUB_UNTOUCHED_DEFAULT.has(name))) return { ...SUB_RESET, ...sh };
  return { ...SUB_RESET, ...sh, [SUB_ID[name]]: subVal(name, k) };
};
const fxValues = (name: string | null) => { const d = name ? FXT[name] : null; return !d ? BEATS : d.pct ? REV_PCT : d.list ?? BEATS.filter((b) => b >= d.min - 1e-9 && b <= d.max + 1e-9); };
const fxTime = (name: string | null, val: number) => (name && FXT[name]?.pct ? val / 100 : val);
/** BEAT ◀▶ value as printed: beat fraction, REVERB %, FADER PITCH octaves / FADER SYNTH level with sign. */
const fxBeatTxt = (name: string | null, b: number) => { const d = name ? FXT[name] : null; return d?.pct ? `${b}%` : d?.list ? (b > 0 ? `+${b}` : String(b)) : beatTxt(b); };

// --- pad modes (Serato DJ Pro layout printed on the unit) ----------------------------------------------------------------
type Mode = "hotcue" | "roll" | "savedloop" | "sampler" | "pitchplay" | "slicer" | "savedflip" | "scratchbank" | "gatecue" | "cueloop" | "autoloop" | "transport";
const MKEY: { label: string; col: string; base: Mode; shift: Mode; twice: Mode }[] = [
  { label: "HOT CUE", col: "#f4e600", base: "hotcue", shift: "pitchplay", twice: "gatecue" },
  { label: "ROLL", col: "#35e035", base: "roll", shift: "slicer", twice: "cueloop" },
  { label: "SAVED LOOP", col: "#1f5dff", base: "savedloop", shift: "savedflip", twice: "autoloop" },
  { label: "SAMPLER", col: "#ff4a4a", base: "sampler", shift: "scratchbank", twice: "transport" },
];
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", roll: "ROLL", savedloop: "SAVED LOOP", sampler: "SAMPLER", pitchplay: "PITCH PLAY", slicer: "SLICER LOOP",
  savedflip: "SAVED FLIP", scratchbank: "SCRATCH BANK", gatecue: "GATE CUE", cueloop: "CUE LOOP", autoloop: "AUTO LOOP", transport: "TRANSPORT" };
const NOPAD: Partial<Record<Mode, string>> = {
  sampler: "DJ-software sampler slots — SUBMOTIF has no sample player",
  savedflip: "Serato Flip recordings (no SUBMOTIF equivalent)",
  scratchbank: "Serato Scratch Bank slots (no SUBMOTIF equivalent)",
};
const HC = ["#ff4b3a", "#ff9330", "#2f8cff", "#ffd640", "#3fdc5c", "#d070ff", "#2fe0ea", "#8b7bff"];
const ROLL_START = [1 / 32, 1 / 16, 1 / 8, 1 / 4];
const PP_RANGES = [[4, 5, 6, 7, 0, 1, 2, 3], [0, 1, 2, 3, -4, -3, -2, -1], [-3, -2, -1, 0, -7, -6, -5, -4]];  // up, middle, down
const PP_NAMES = ["UP", "MIDDLE", "DOWN"];
const SLICE_DOM = [2, 4, 8, 16, 32, 64], SLICE_Q = [1 / 8, 1 / 4, 1 / 2, 1];
const TRANSPORT_FN = ["pitch bend −", "pitch bend +", "pitch nudge − (SHIFT: reset)", "pitch nudge + (SHIFT: reset)", "key lock", "sync (SHIFT: off)", "temp cue (SHIFT: previous track)", "play/stop (SHIFT: stutter)"];
type Trig = "CROSSFADER" | "CH FADER" | "HOT CUE" | "GATE CUE" | "LOAD";
type Notify = (m: string, k?: any) => void;

type SLoop = { id: string; a: number; b: number };

/** One deck's performance section (pads, pad modes, PARAMETER, loop keys) driven through the transport API. */
function useDeck(c: number, d: DeckView | undefined, live: boolean, shift: boolean, unshift: () => void, notify: Notify, echo: (w: Trig, c: number) => void, set: S) {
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
  const skey = `s11.savedloops.${d?.asset_id ?? ""}`;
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
    if (shift) { unshift(); changeMode(mk.shift); return; }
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
  };
  const paramTitle = ({ roll: `Roll range ${beatTxt(ROLL_START[rollRange])}–${beatTxt(ROLL_START[rollRange] * 128)}`, autoloop: "Loop length ½ / ×2 (SHIFT: move loop); no loop: pad range",
    savedloop: "Loop length ½ / ×2", cueloop: "Loop length ½ / ×2", pitchplay: `Pitch range ${PP_NAMES[pp.range]} (SHIFT: ±1 semitone, offset ${pp.off})`,
    slicer: `Quantize ${beatTxt(SLICE_Q[slice.q])} (SHIFT: domain ${SLICE_DOM[slice.dom]} beats)` } as Partial<Record<Mode, string>>)[mainMode] ?? "No PARAMETER function in this pad mode";

  /** Call hot cue q from pad i. Playing: slip jump (with SLIP on, release returns to where the track would have been;
   *  without SLIP a plain jump). Paused: jump and play. A hot cue that carries a loop end (hot loop) starts that loop. */
  const callHot = (q: CueInfo, i: number) => {
    if (q.loop_end_frame != null) run({ action: "loop_set", start: q.frame, end: q.loop_end_frame }, { action: "seek", frame: q.frame }, ...(d?.playing ? [] : [play()]));
    else if (d?.playing) { setActive(i); run({ action: "slip_jump", frame: q.frame, hold: true }); }
    else run({ action: "seek", frame: q.frame }, play()); echo("HOT CUE", c);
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
    else if (m === "gatecue") { run({ action: "pause" }); echo("GATE CUE", c); }
    else if (m === "transport") { if (i < 2) run({ action: "nudge", amount: 0 }); if (i === 6 && !cueSampler.current) run({ action: "cue_up" }); }
  };
  /** Pad LED colour + function text for the hover title. */
  const padView = (i: number): { fill: string; lit: boolean; title: string; dead?: string } => {
    const m = modeOf(i), q = hot[i], on = active === i;
    if (NOPAD[m]) return { fill: "#262626", lit: false, title: "", dead: NOPAD[m] };
    switch (m) {
      case "hotcue": case "gatecue": case "cueloop": return { fill: q ? (on || (m === "cueloop" && cueLoopPad === i && loopOn) ? "#ffffff" : HC[i]) : "#262626", lit: !!q,
        title: `${MODE_NAME[m]} ${i + 1}: ${q ? (m === "hotcue" ? "call (SHIFT+pad deletes)" : m === "gatecue" ? "plays while held" : "loop from this cue (again: cancel)") : "set at the playhead"}` };
      case "pitchplay": { const st = clampN(PP_RANGES[pp.range][i] + pp.off, -12, 12); return { fill: st === 0 ? "#f0e8ff" : dim("#b05cff", 0.45 + Math.min(1, Math.abs(st) / 8) * 0.55), lit: true,
        title: `Pitch Play ${st > 0 ? "+" : ""}${st} semitones from hot cue ${pp.cue >= 0 ? pp.cue + 1 : "(first set)"}; SHIFT+pad selects the hot cue` }; }
      case "roll": case "autoloop": { const b = ROLL_START[rollRange] * 2 ** i, act = on || (m === "autoloop" && autoPad === i && loopOn);
        return { fill: act ? "#ffffff" : dim(m === "roll" ? "#35e035" : "#1f8fff", 0.55), lit: true, title: `${MODE_NAME[m]} ${beatTxt(b)} beat${b > 1 ? "s" : ""}` }; }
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
  return { detail, has, sr, top, bottom, modeDown, modeUp, modeLit, modeBlink, param, paramTitle, padDown, padUp, padView, autoLoop, half, dbl, autoBeats, loopOn, mainMode };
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
      <circle cx={cx} cy={cy} r={r} fill="url(#s11-skirt)" stroke="#3a3a3a" strokeWidth={0.7} />
      <circle cx={cx} cy={cy} r={tr} fill="none" stroke="#000" strokeWidth={r * 0.12} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={0.6}
        transform={`rotate(${ang} ${cx} ${cy})`} />
      <circle cx={cx} cy={cy} r={r * 0.73} fill="url(#s11-ke)" stroke="#08090a" strokeWidth={1} />
    </g>
  );
}

type Pad = "off" | "lock" | "mom";
/** FX paddle (effect lever): up = LOCK ON (stays), centre = off, down = ON while held (springs back). */
function Paddle({ p0, state, onSet, lit, aria, title }: { p0: number; state: Pad; onSet: (s: Pad) => void; lit: boolean; aria: string; title: string }) {
  const dy = state === "lock" ? -L(9) : state === "mom" ? L(9) : 0;
  const x = X(p0 + 8), y = Y(488) + dy, w = L(62.5), h = L(47);
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={state === "lock" ? "LOCK ON" : state === "mom" ? "ON" : "off"} aria-valuemin={-1} aria-valuemax={1}
      aria-valuenow={state === "lock" ? 1 : state === "mom" ? -1 : 0} style={{ cursor: "pointer", touchAction: "none" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") { onSet(state === "lock" ? "off" : "lock"); e.preventDefault(); }
        if (e.key === "ArrowDown" && !e.repeat) { onSet("mom"); e.preventDefault(); }
      }}
      onKeyUp={(e) => { if (e.key === "ArrowDown" && state === "mom") onSet("off"); }}>
      <title>{title}</title>
      <rect x={x} y={y} width={w} height={h} rx={1.4} fill="url(#s11-lever)" stroke="#000" strokeWidth={0.3} />
      <rect x={X(p0 + 12)} y={Y(511.5) + dy} width={L(54.5)} height={L(9)} rx={0.6} fill="#05070a" stroke="#3a3a3a" strokeWidth={0.3} />
      <rect x={X(p0 + 14)} y={Y(514) + dy} width={L(50.5)} height={L(4.5)} rx={0.4} fill={lit ? "#2f86ff" : "#0d3f9a"} filter={lit ? "url(#glow)" : undefined} />
      <rect x={X(p0)} y={Y(480)} width={L(78.5)} height={L(32.5)} fill="transparent" onClick={() => onSet(state === "lock" ? "off" : "lock")} />
      <rect x={X(p0)} y={Y(512.5)} width={L(78.5)} height={L(32.5)} fill="transparent"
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
const SORTS = ["TRACK", "SONG", "ARTIST", "BPM", "KEY"] as const;
type Page = "wave" | "browse" | "menu" | "fx" | "touchfx";

export function DjmS11Unit({ n, v, set, t, profile }: MixerProps) {
  const app = useApp();
  const notify: Notify = (m, k) => app?.notify?.(m, k);
  const live = (c: number) => c < n;
  const decks = t?.decks ?? [];
  const a0 = v("xf_assign", 0, 0), a1 = v("xf_assign", 1, 0);
  const ready = !!t?.controls;
  // The S11 has no crossfader-assign switches: CH 1 is always on side A and CH 2 on side B (REVERSE swaps them).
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
  const mic = DEAD("microphone input");
  const soft = DEAD("software FX units — the manual's up to 6 software effects are Serato DJ Pro's own effect set, which SUBMOTIF does not have; the BEAT FX SELECT keys drive SUBMOTIF's 22 beat effects (engine FX unit 1)");

  // ---- SHIFT (latching: lit until the next shifted action) ----
  const [shift, setShift] = useState(false);
  const unshift = () => setShift(false);

  // ---- Smooth Echo ----
  const [seOn, setSeOn] = useState(false);
  const [se, setSe] = useState<{ trig: Trig; beats: number; level: number }>({ trig: "CROSSFADER", beats: 1, level: 0.6 });
  const [seFire, setSeFire] = useState<{ bits: number; id: number } | null>(null);
  const seTimer = useRef<number | null>(null);
  const master = decks.find((d, i) => i < n && d?.is_master && d.has_track);
  const fxBpmSet = v("beat_fx_bpm", 0, 0);
  const fxBpm = fxBpmSet > 0 ? fxBpmSet : master?.bpm ? master.bpm * (master.rate || 1) : 120;
  const echo = (w: Trig, c: number) => {
    if (!seOn || se.trig !== w || !live(c)) return;
    if (seTimer.current) window.clearTimeout(seTimer.current);
    const id = Date.now();
    setSeFire({ bits: 1 << c, id });
    seTimer.current = window.setTimeout(() => setSeFire((s) => (s?.id === id ? null : s)), (4 * se.beats * 60000) / Math.max(40, fxBpm));
  };
  useEffect(() => () => { if (seTimer.current) window.clearTimeout(seTimer.current); }, []);

  const dk = [useDeck(0, decks[0], live(0), shift, unshift, notify, echo, set), useDeck(1, decks[1], live(1), shift, unshift, notify, echo, set)];

  // ---- beat FX ----
  const [slots, setSlots] = useState<string[]>(() => { try { const j = JSON.parse(localStorage.getItem(SLOT_KEY) ?? "null"); return Array.isArray(j) && j.length === 6 ? j : SLOT_DEFAULT; } catch { return SLOT_DEFAULT; } });
  const saveSlots = (s: string[]) => { setSlots(s); localStorage.setItem(SLOT_KEY, JSON.stringify(s)); };
  const [subs, setSubs] = useState<Record<string, number>>(() => { try { const j = JSON.parse(localStorage.getItem(SUB_KEY) ?? "{}"); return j && typeof j === "object" ? j : {}; } catch { return {}; } });
  const subOf = (nm: string | null) => (nm ? subs[nm] ?? SUB_DEF[nm] ?? 5 : 5);
  const setSub = (nm: string, k: number) => { const nx = { ...subs, [nm]: clampN(Math.round(k), 1, 9) }; setSubs(nx); localStorage.setItem(SUB_KEY, JSON.stringify(nx)); };
  const [fxSel, setFxSel] = useState<number | null>(() => { const ty = v("beat_fx_type", 0, -1); const k = slots.findIndex((s) => FXT[s]?.id === ty); return k >= 0 ? k : null; });
  const fxName = fxSel != null && FXT[slots[fxSel]] ? slots[fxSel] : null;
  const vals = fxValues(fxName);
  const [beatIdx, setBeatIdx] = useState<Record<string, number>>({});
  const bi = clampN(beatIdx[fxName ?? ""] ?? (FXT[fxName ?? ""]?.pct ? 5 : FXT[fxName ?? ""]?.start != null ? vals.indexOf(FXT[fxName!].start!) : vals.indexOf(1)), 0, vals.length - 1);
  const beatVal = vals[bi];
  const depth = v("beat_fx_depth", 0, 0.5);
  const [depthKnob, setDepthKnob] = useState(depth);
  const [pads, setPads] = useState<[Pad, Pad]>(["off", "off"]);
  const [touchCh, setTouchCh] = useState<[boolean, boolean]>([true, false]);
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  const padBits = pads.reduce((b, p, c) => (p !== "off" && live(c) ? b | (1 << c) : b), 0);
  const touchBits = touch ? touchCh.reduce((b, on, c) => (on && live(c) ? b | (1 << c) : b), 0) : 0;
  const tVals = touch ? vals[clampN(Math.floor(touch.x * vals.length), 0, vals.length - 1)] : beatVal;
  const chBits = Array.from({ length: Math.min(n, 2) }, (_, c) => 1 << c).reduce((a, b) => a | b, 0);
  const fxSub = subWant(fxName, subOf(fxName), !!fxName && subs[fxName] != null);
  /** The channel fader is the control of FADER PITCH / FADER SYNTH while one is engaged on that channel (no volume then). */
  const faderFx = (c: number) => !!fxName && !!FXT[fxName]?.fader && ((padBits | touchBits) & (1 << c)) !== 0;
  const want: Record<string, number> = fxName && (padBits || touchBits)
    ? { beat_fx_type: FXT[fxName].id, beat_fx_time: fxTime(fxName, touch ? tVals : beatVal), beat_fx_depth: touch ? touch.y : depthKnob, ...fxSub, beat_fx_target: padBits | touchBits, beat_fx_on: 1 }
    : seOn && seFire ? { beat_fx_type: 1, beat_fx_time: se.beats, beat_fx_depth: se.level, ...SUB_RESET, beat_fx_target: seFire.bits, beat_fx_on: 1 }
      : seOn ? { beat_fx_type: 1, beat_fx_time: se.beats, beat_fx_depth: se.level, ...SUB_RESET, beat_fx_target: chBits || 1, beat_fx_on: 0 }
        : { ...(fxName ? { beat_fx_type: FXT[fxName].id, beat_fx_time: fxTime(fxName, beatVal) } : {}), beat_fx_depth: depthKnob, ...fxSub, beat_fx_on: 0 };
  const wantKey = JSON.stringify(want);
  useEffect(() => { for (const [id, x] of Object.entries(want)) if (Math.abs(v(id, 0, -999) - x) > 1e-6) set(id, 0, x); }, [wantKey]);
  const selectFx = (k: number) => { if (fxSel === k) setFxSel(null); else setFxSel(k); };
  // TAP tempo / BEAT ◀ ▶
  const taps = useRef<number[]>([]);
  const tapHeld = useRef(false);
  const tapDown = () => {
    tapHeld.current = true;
    if (shift) { unshift(); set("beat_fx_bpm", 0, 0); taps.current = []; return; }
    const now = performance.now(), ts = taps.current;
    if (ts.length && now - ts[ts.length - 1] > 2000) ts.length = 0;
    ts.push(now); if (ts.length > 8) ts.shift();
    if (ts.length >= 2) { const bpm = 60000 / ((ts[ts.length - 1] - ts[0]) / (ts.length - 1)); if (bpm >= 40 && bpm <= 300) set("beat_fx_bpm", 0, Math.round(bpm * 10) / 10); }
  };
  const beatKey = (dir: -1 | 1) => {
    if (tapHeld.current) { const fine = shift; if (shift) unshift(); set("beat_fx_bpm", 0, clampN(Math.round((fxBpm + dir * (fine ? 0.1 : 1)) * 10) / 10, 40, 300)); return; }
    if (shift) { unshift(); notify(NA("FX Bank presets (unit setting)"), "warn"); return; }
    setBeatIdx((m) => ({ ...m, [fxName ?? ""]: clampN(bi + dir, 0, vals.length - 1) }));
  };

  // ---- fader / crossfader start (SHIFT) and Smooth Echo triggers ----
  const startDeck = (c: number) => { const d = decks[c]; if (!d?.has_track) return; const sr = dk[c].sr; api.transport(c, { action: "seek", frame: d.cue_s * sr }).then(() => api.transport(c, { action: "play", quantize: false })).catch((e) => notify(errText(e), "err")); };
  const backCue = (c: number) => { const d = decks[c]; if (!d?.has_track) return; if (d.playing) api.transport(c, { action: "cue_down" }).then(() => api.transport(c, { action: "cue_up" })).catch((e) => notify(errText(e), "err")); else api.transport(c, { action: "set_cue", frame: d.position_frames }).catch((e) => notify(errText(e), "err")); };
  const faderMove = (c: number, x: number) => {
    const prev = v("fader", c, 1);
    if (shift && decks[c]?.has_track) { if (prev <= 0.01 && x > 0.01) { unshift(); startDeck(c); } else if (prev > 0.01 && x <= 0.01) { unshift(); backCue(c); } }
    set("fader", c, x);
  };
  const chGain = (c: number, x: number) => { const g = crossGains(x, xc); const a = v("xf_assign", c, 0); return a === 1 ? g[0] : a === 2 ? g[1] : 1; };
  const xfMove = (x: number) => {
    const prev = v("xf_pos", 0, 0);
    if (shift) for (let c = 0; c < Math.min(n, 2); c++) { const p = chGain(c, prev), q = chGain(c, x); if (p <= 0.001 && q > 0.001) { unshift(); startDeck(c); } else if (p > 0.001 && q <= 0.001) { unshift(); backCue(c); } }
    set("xf_pos", 0, x);
  };
  const f0 = v("fader", 0, 1), f1 = v("fader", 1, 1), xp = v("xf_pos", 0, 0);
  const prevMix = useRef<{ f: number[]; g: number[] } | null>(null);
  useEffect(() => {
    const now = { f: [f0, f1], g: [chGain(0, xp), chGain(1, xp)] };
    const p = prevMix.current; prevMix.current = now;
    if (!p || !seOn) return;
    for (let c = 0; c < Math.min(n, 2); c++) {
      if (p.f[c] > 0.02 && now.f[c] <= 0.02) echo("CH FADER", c);
      if (p.g[c] > 0.01 && now.g[c] <= 0.01) echo("CROSSFADER", c);
    }
  }, [f0, f1, xp, a0, a1, xc]);

  // ---- browse ----
  const [page, setPage] = useState<Page>("wave");
  const [prevPage, setPrevPage] = useState<Page>("wave");
  const [pane, setPane] = useState<"crates" | "lib">("lib");
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crateIdx, setCrateIdx] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [sort, setSort] = useState<{ k: number; asc: boolean }>({ k: 0, asc: true });
  const [lastBrowse, setLastBrowse] = useState(0);
  const fetchLib = () => {
    api.listTracks("").then((l) => setTracks(l ?? [])).catch((e) => { setTracks([]); notify(errText(e), "err"); });
    api.listCrates().then((l) => setCrates(l ?? [])).catch(() => setCrates([]));
  };
  const crateList = [{ id: "*", name: "All tracks", members: [] as string[] }, ...crates];
  const crate = crateList[clampN(crateIdx, 0, crateList.length - 1)];
  const lib = (() => {
    const base = (tracks ?? []).filter((x) => crate.id === "*" || crate.members.includes(x.id)).map((x, i) => ({ x, i }));
    const key = SORTS[sort.k];
    const val = (e: { x: TrackSummary; i: number }): string | number => key === "SONG" ? e.x.title.toLowerCase() : key === "ARTIST" ? (e.x.artist ?? "").toLowerCase() : key === "BPM" ? e.x.bpm ?? 0 : key === "KEY" ? e.x.camelot ?? "" : e.i;
    base.sort((a, b) => { const p = val(a), q = val(b); return (p < q ? -1 : p > q ? 1 : 0) * (sort.asc ? 1 : -1); });
    return base.map((e) => e.x);
  })();
  const sel = lib[clampN(cursor, 0, Math.max(0, lib.length - 1))];
  const touchBrowse = () => { setLastBrowse(Date.now()); if (page !== "browse") { setPage("browse"); if (!tracks) fetchLib(); } };
  useEffect(() => { if (page !== "browse") return; const h = window.setTimeout(() => setPage("wave"), 20000); return () => window.clearTimeout(h); }, [page, lastBrowse]);
  const browseStep = (d: number) => {
    const wasOpen = page === "browse";
    touchBrowse();
    if (!wasOpen) return;
    if (pane === "crates") { setCrateIdx((k) => clampN(k + d, 0, crateList.length - 1)); setCursor(0); } else setCursor((k) => clampN(k + d, 0, Math.max(0, lib.length - 1)));
  };
  const browsePush = () => { touchBrowse(); if (pane === "crates") setPane("lib"); };
  const back = () => { if (shift) { unshift(); return; } touchBrowse(); setPane((p) => (p === "crates" ? "lib" : "crates")); };
  const lastLoad = useRef<[number, number]>([0, 0]);
  const loadTo = async (c: number, id?: string) => {
    if (!live(c)) return;
    if (shift) { unshift(); notify(NA("Serato Prepare pane"), "warn"); return; }
    const now = Date.now(), other = decks[1 - c];
    try {
      if (!id && now - lastLoad.current[c] < 700 && other?.has_track && other.asset_id) {  // Instant Doubles
        lastLoad.current[c] = 0;
        await api.loadDeck(c, other.asset_id);
        await api.transport(c, { action: "seek", frame: other.position_frames });
        if (other.playing) await api.transport(c, { action: "play", quantize: false });
        return;
      }
      lastLoad.current[c] = now;
      let target = id ?? sel?.id;
      if (!target && !tracks) { const l = (await api.listTracks("")) ?? []; setTracks(l); target = l[0]?.id; }
      if (!target) { notify("The library is empty — import music in Library", "warn"); return; }
      await api.loadDeck(c, target);
      echo("LOAD", c);
    } catch (e) { notify(errText(e), "err"); }
  };
  const swipe = useRef<{ x: number; id: string } | null>(null);

  // ---- screen ----
  const btn = (on: boolean, txt: ReactNode, onClick?: () => void, title?: string, extra: CSSProperties = {}) => (
    <button type="button" title={title} disabled={!onClick} onClick={onClick}
      style={{ flex: 1, minHeight: 6.6, borderRadius: 0.6, border: "0.3px solid #3a4048", background: on ? "#1d6ed8" : "#262a30", color: onClick ? (on ? "#fff" : "#c9d0d6") : "#5a6066",
        fontSize: 2.9, fontWeight: 800, padding: 0, cursor: onClick ? "pointer" : "not-allowed", fontFamily: "inherit", ...extra }}>{txt}</button>
  );
  const fxBar = (
    <div role="button" tabIndex={0} title="Effect display — touch for MENU" onClick={() => { if (page === "menu") setPage(prevPage); else { setPrevPage(page); setPage("menu"); } }}
      style={{ borderTop: "0.3px solid #2b3036", paddingTop: 0.6, cursor: "pointer", color: "#e6e8ea" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 1 }}>
        <span style={{ fontSize: 2.3, border: "0.25px solid #cfd3d6", padding: "0 0.5px", borderRadius: 0.3 }}>{seOn ? "SE" : "C"}</span>
        <span style={{ flex: 1, textAlign: "center", fontSize: (fxName ?? "").length > 14 ? 3 : 4.2, fontWeight: 700, whiteSpace: "nowrap" }}>{fxName ?? "—"}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 0.8, fontSize: 3.4, fontWeight: 700 }}>
        <span style={{ fontSize: 2.2, background: "#cfd3d6", color: "#000", padding: "0 0.5px", borderRadius: 0.3 }}>{fxBpmSet > 0 ? "TAP" : "AUTO"}</span>
        <span>{fxBpm.toFixed(1)}</span><span style={{ color: "#7b8288" }}>◂</span><span>{fxBeatTxt(fxName, beatVal)}</span><span style={{ color: "#7b8288" }}>▸</span>
        <span style={{ flex: 1, textAlign: "right", fontSize: 2.6 }}>{CFX_NAME[v("color_fx", 0, 0)] ?? "FILTER"}</span>
        <span style={{ fontSize: 3.6 }}>≡</span>
      </div>
    </div>
  );
  const wave = (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.2 }}>
        {[0, 1].map((c) => {
          const d = decks[c];
          const bpm = d?.has_track && d.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—";
          const tr = (cmd: TransportCmd) => api.transport(c, cmd).catch((e) => notify(errText(e), "err"));
          const kl = btn(!!d?.keylock, "KEY", live(c) && d?.has_track ? () => tr({ action: "keylock", on: !d?.keylock }) : undefined, "Key lock on/off");
          const sy = btn(!!d?.sync, "SYNC", live(c) && d?.has_track ? () => { tr({ action: "sync", on: !shift }); if (shift) unshift(); } : undefined, "SYNC on (SHIFT+SYNC: off)");
          return (
            <div key={c} style={{ display: "flex", flexDirection: "column", gap: 0.8, opacity: live(c) ? 1 : 0.35 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 4.4, fontWeight: 700, color: "#f2f2f2" }}>
                {c ? <><span>{bpm}</span><span style={{ fontSize: 3.2, color: dk[c].loopOn ? "#ffb02a" : "#c9ccd0" }}>↻{beatTxt(dk[c].autoBeats)}</span></>
                  : <><span style={{ fontSize: 3.2, color: dk[c].loopOn ? "#ffb02a" : "#c9ccd0" }}>↻{beatTxt(dk[c].autoBeats)}</span><span>{bpm}</span></>}
              </div>
              <div style={{ display: "flex", gap: 0.8 }}>{c ? <>{sy}{kl}</> : <>{kl}{sy}</>}</div>
            </div>
          );
        })}
      </div>
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "3.6px 1fr 1fr 3.6px", gap: 1, minHeight: 0 }}>
        {[0, 1].map((c) => {
          const d = decks[c];
          const frac = d?.has_track ? Math.min(1, (d.position_s ?? 0) / Math.max(1, d.duration_s ?? 1)) : 0;
          return [
            <div key={`b${c}`} style={{ gridColumn: c ? 4 : 1, gridRow: 1, background: "#1a1d20", position: "relative", borderRadius: 0.4 }}>
              <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${frac * 100}%`, background: c ? "#4b5d70" : "#705a4b" }} />
              <div style={{ position: "absolute", left: -0.4, right: -0.4, top: `${frac * 100}%`, height: 0.5, background: "#fff" }} />
            </div>,
            <div key={`t${c}`} style={{ gridColumn: c ? 3 : 2, gridRow: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "1px 0.6px", background: "#0b0d10", borderRadius: 0.4, overflow: "hidden" }}>
              <span style={{ fontSize: 3.0, color: "#d6dadd", lineHeight: 1.15, wordBreak: "break-word", maxHeight: 26, overflow: "hidden" }}>{d?.has_track ? d.title ?? "Untitled" : live(c) ? "No track" : "—"}</span>
              <span style={{ fontSize: 2.5, color: "#9aa3aa" }}>{MODE_NAME[dk[c].top]}{dk[c].bottom ? ` / ${MODE_NAME[dk[c].bottom!]}` : ""}</span>
              <span style={{ fontSize: 3.8, color: "#f4f6f8", fontVariantNumeric: "tabular-nums" }}>{d?.has_track ? fmtTime(d.position_s) : ""}</span>
              <span style={{ fontSize: 2.8, color: "#8b949b" }}>{d?.has_track ? `−${fmtTime(Math.max(0, (d.duration_s ?? 0) - (d.position_s ?? 0)))}` : ""}{d?.playing ? "  ▶" : ""}</span>
            </div>,
          ];
        })}
      </div>
    </>
  );
  const rows = 11, first = clampN((pane === "lib" ? cursor : crateIdx) - 5, 0, Math.max(0, (pane === "lib" ? lib.length : crateList.length) - rows));
  const browsePage = (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, fontSize: 2.5, color: "#c9ccd0" }}>
        {[0, 1].map((c) => <span key={c} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c + 1}: {decks[c]?.has_track ? decks[c]!.title : "—"}</span>)}
      </div>
      <div style={{ display: "flex", gap: 0.8, alignItems: "center", fontSize: 2.7 }}>
        <span style={{ flex: 1, fontWeight: 700, color: pane === "crates" ? "#ffb02a" : "#e6e8ea" }}>{pane === "crates" ? "CRATES" : crate.name}</span>
        {btn(false, `${SORTS[sort.k]} ${sort.asc ? "▲" : "▼"}`, () => { setLastBrowse(Date.now()); setSort((s) => (s.asc ? { ...s, asc: false } : { k: (s.k + 1) % SORTS.length, asc: true })); }, "Sort item / order", { flex: "0 0 17px" })}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 0.3 }}
        title={pane === "lib" ? "Swipe a track left to load deck 1, right to load deck 2" : "Crates"}>
        {tracks == null ? <span style={{ fontSize: 2.8, color: "#8b949b" }}>Loading library…</span> : pane === "crates"
          ? crateList.slice(first, first + rows).map((x, k) => (
            <div key={x.id} onClick={() => { setLastBrowse(Date.now()); setCrateIdx(first + k); setCursor(0); setPane("lib"); }}
              style={{ fontSize: 2.9, padding: "0.5px 0.8px", background: first + k === crateIdx ? "#1d6ed8" : "#111418", borderRadius: 0.4, cursor: "pointer" }}>{x.name}</div>))
          : lib.length === 0 ? <span style={{ fontSize: 2.8, color: "#8b949b" }}>No tracks</span>
            : lib.slice(first, first + rows).map((x, k) => (
              <div key={x.id} style={{ display: "flex", gap: 0.8, fontSize: 2.7, padding: "0.5px 0.8px", background: first + k === cursor ? "#1d6ed8" : "#111418", borderRadius: 0.4, cursor: "pointer", touchAction: "none" }}
                onPointerDown={(e) => { swipe.current = { x: e.clientX, id: x.id }; setCursor(first + k); setLastBrowse(Date.now()); }}
                onPointerUp={(e) => { const s = swipe.current; swipe.current = null; if (!s) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const dx = (e.clientX - s.x) / Math.max(1, r.width); if (dx < -0.25) loadTo(0, s.id); else if (dx > 0.25) loadTo(1, s.id); }}>
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
                <span style={{ color: "#c9ccd0" }}>{x.bpm ? x.bpm.toFixed(0) : ""}</span><span style={{ color: "#9aa3aa", width: 4 }}>{x.camelot ?? ""}</span>
              </div>))}
      </div>
    </>
  );
  const menuItem = (label: string, go?: () => void, why?: string) => btn(false, label, go, why ? NA(why) : undefined, { minHeight: 9 });
  const menuPage = (
    <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.2, alignContent: "start" }}>
      {menuItem("UTILITY", undefined, "unit Utility settings")}
      {menuItem("BROWSE", () => { setPage("browse"); setLastBrowse(Date.now()); if (!tracks) fetchLib(); })}
      {menuItem("FX SETTING", () => setPage("fx"))}
      {menuItem("TOUCH MIDI", undefined, "MIDI output")}
      {menuItem("TOUCH FX", () => setPage("touchfx"))}
      {menuItem("DECK 3", undefined, "decks 3/4 — this two-channel mixer runs decks 1 and 2")}
      {menuItem("DECK 4", undefined, "decks 3/4 — this two-channel mixer runs decks 1 and 2")}
      {menuItem("WAVEFORM", () => setPage("wave"))}
    </div>
  );
  const sel2: CSSProperties = { fontSize: 2.6, background: "#111418", color: "#e6e8ea", border: "0.3px solid #3a4048", borderRadius: 0.4, minWidth: 0, flex: 1, height: 4.6, padding: 0 };
  const cfx = v("color_fx", 0, 0);
  const fxPage = (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 0.9, fontSize: 2.6, overflow: "hidden" }}>
      <b style={{ fontSize: 2.8 }}>FILTER</b>
      <div style={{ display: "flex", gap: 0.6, flexWrap: "wrap" }}>
        {([["FILTER", 0], ["DUB ECHO", 5], ["NOISE", 2], ["PITCH", 7], ["WIDE FILTER", 8]] as [string, number][]).map(([l, id]) =>
          btn(cfx === id, l, () => set("color_fx", 0, id), undefined, { flex: "1 0 30%", fontSize: 2.4 }))}
      </div>
      <label style={{ display: "flex", gap: 1, alignItems: "center", color: cfx === 7 ? "#6a7078" : undefined }} title={cfx === 7 ? "PITCH: the FILTER knob sets the pitch (left down to −1 octave, right up to +1 octave); no further parameter" : undefined}>
        {cfx === 5 ? "Feedback" : cfx === 2 ? "Noise vol." : cfx === 7 ? "—" : "Resonance"}
        <input type="range" min={0} max={1} step={0.01} value={v("color_res", 0, 0.3)} disabled={cfx === 7} onChange={(e) => set("color_res", 0, Number(e.target.value))} style={{ flex: 1, height: 3 }} /></label>
      <b style={{ fontSize: 2.8 }}>BEAT FX SELECT</b>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 0.6 }}>
        {slots.map((s, k) => (
          <select key={k} aria-label={`Beat FX select key ${k + 1}`} value={s} style={sel2} onChange={(e) => { const nx = [...slots]; nx[k] = e.target.value; saveSlots(nx); }}>
            {FX_NAMES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        ))}
      </div>
      {(() => {
        const ok = !!fxName && SUB_OK.has(fxName), k = subOf(fxName), mx = SUB_MAX(fxName), kk = Math.min(k, mx);
        const shown = ok && fxName && SUB_TXT[fxName] ? SUB_TXT[fxName][kk - 1] : String(kk);
        const note = !fxName ? "" : fxName === "HP FILTER" || fxName === "LP FILTER" ? " — cycle to finely fluctuate the effect; the manual gives no factory value or off state, so nothing is sent until you move it"
          : fxName === "FADER PITCH" ? " — pitch scale: LINEAR, CHROMATIC, MAJOR, MINOR, MAJOR P, MINOR P, 4STEP"
          : SYNTH_NAMES.includes(fxName) ? " — scale: AUTO SCALE plays MAJOR (SUBMOTIF has no key detection); JAPANESE / CHINESE / HAWAIIAN / RYUKYU use textbook note sets (the manual publishes only the names)" : "";
        return <label style={{ display: "flex", gap: 1, alignItems: "center", color: ok ? undefined : "#6a7078" }}
          title={!fxName ? "Select a BEAT FX to set its sub parameter" : ok ? `${fxName} sub parameter: ${SUB_NAME[fxName]} ${shown} (1–${mx})${note}` : `${fxName}: the manual lists no sub parameter for this effect`}>
          {`SUB ${fxName ? `${fxName} ${SUB_NAME[fxName] ?? ""}` : "—"}`.toUpperCase()}
          <input type="range" aria-label="Beat FX sub parameter" aria-valuetext={ok ? shown : undefined} min={1} max={mx} step={1} value={kk} disabled={!ok} onChange={(e) => fxName && setSub(fxName, Number(e.target.value))} style={{ flex: 1, height: 3 }} />
          <span>{ok ? shown : "–"}</span></label>;
      })()}
      <b style={{ fontSize: 2.8 }}>SMOOTH ECHO</b>
      <div style={{ display: "flex", gap: 0.6 }}>
        <select aria-label="Smooth Echo trigger" value={se.trig} style={sel2} onChange={(e) => setSe((s) => ({ ...s, trig: e.target.value as Trig }))}>
          {["CROSSFADER", "CH FADER", "HOT CUE", "GATE CUE", "LOAD"].map((x) => <option key={x}>{x}</option>)}
          <option disabled>SILENT CUE</option>
        </select>
        <select aria-label="Smooth Echo beats" value={se.beats} style={sel2} onChange={(e) => setSe((s) => ({ ...s, beats: Number(e.target.value) }))}>
          {[1 / 4, 1 / 2, 3 / 4, 1, 2, 4].map((b) => <option key={b} value={b}>{beatTxt(b)} BEAT</option>)}
        </select>
      </div>
      <label style={{ display: "flex", gap: 1, alignItems: "center" }}>LEVEL
        <input type="range" aria-label="Smooth Echo level" min={0} max={1} step={0.01} value={se.level} onChange={(e) => setSe((s) => ({ ...s, level: Number(e.target.value) }))} style={{ flex: 1, height: 3 }} /></label>
    </div>
  );
  const padRef = useRef<HTMLDivElement>(null);
  const touchAt = (e: React.PointerEvent) => { const r = padRef.current!.getBoundingClientRect(); setTouch({ x: clampN((e.clientX - r.left) / r.width, 0, 0.999), y: clampN(1 - (e.clientY - r.top) / r.height, 0, 1) }); };
  const touchPage = (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 1 }}>
      <div style={{ display: "flex", gap: 0.8 }}>
        {[0, 1].map((c) => btn(touchCh[c], `CH ${c + 1}`, live(c) ? () => setTouchCh((s) => (c ? [s[0], !s[1]] : [!s[0], s[1]])) : undefined))}
      </div>
      <div ref={padRef} title={fxName ? `Touch FX: ${fxName} — left/right beat, up/down level` : "Select a BEAT FX first"}
        style={{ flex: 1, background: touch ? "#13305e" : "#0d1520", border: "0.3px solid #2f6cf0", borderRadius: 0.6, position: "relative", touchAction: "none", cursor: fxName ? "crosshair" : "not-allowed" }}
        onPointerDown={(e) => { if (!fxName) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } touchAt(e); }}
        onPointerMove={(e) => { if (touch) touchAt(e); }} onPointerUp={() => setTouch(null)} onPointerCancel={() => setTouch(null)}>
        {vals.map((b, k) => <span key={k} style={{ position: "absolute", bottom: 0.4, left: `${((k + 0.5) / vals.length) * 100}%`, transform: "translateX(-50%)", fontSize: 1.9, color: "#6a7a90" }}>{fxName && FXT[fxName].pct ? b : fxBeatTxt(fxName, b)}</span>)}
        {touch && <div style={{ position: "absolute", left: `${touch.x * 100}%`, top: `${(1 - touch.y) * 100}%`, width: 4, height: 4, margin: -2, borderRadius: 2, background: "#fff" }} />}
        <span style={{ position: "absolute", top: 0.6, left: 0.8, fontSize: 2.6, color: "#c9d0d6" }}>{fxName ?? "No BEAT FX selected"}</span>
      </div>
    </div>
  );
  const screen: ReactNode = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "1.2px 1.4px", boxSizing: "border-box", gap: 1.2, fontFamily: "Inter, Arial, sans-serif" }}>
      {page === "browse" ? browsePage : page === "menu" ? menuPage : page === "fx" ? fxPage : page === "touchfx" ? touchPage : wave}
      {fxBar}
    </div>
  );

  const FXK = [[139.5, 428.5], [181, 428.5], [223.5, 428.5], [139.5, 484], [181, 484], [223.5, 484]];
  const PRINT = ["ECHO", "BACK|SPIN", "FLANGER", "REVERB", "VINYL|BRAKE", "PHASER"];
  const ROWS9 = [864.5, 879, 893.5, 908, 922, 936.5, 950.5, 965, 979.5];
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- centre: booth / master / screen / beat / tap / level-depth / shift */}
      <TK x={423.5} y={92} r={20} aria="Booth level" value={v("booth_db", 0, 0)} min={-60} max={6} def={0} centre={0} at={0.91} format={dbFmt}
        title={`Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`} onChange={(x) => set("booth_db", 0, x)} />
      <TK x={525} y={92} r={20} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} centre={0} at={(60 + 135) / 270} format={dbFmt}
        onChange={(x) => set("master_db", 0, x)} />
      <SScreen x={X(406)} y={Y(140)} w={L(139)} h={L(252.5)}>{screen}</SScreen>
      <SPush {...key(402.5, 427.5, 440, 451)} {...GKEY} label="◀" size={3.2} aria="Beat FX beat left" title={`BEAT ◀ (TAP held: BPM −1, +SHIFT −0.1; SHIFT: FX bank)${fxName && FXT[fxName].list ? ` — ${fxName}: ${FXT[fxName].fader && fxName === "FADER PITCH" ? "octaves −2, −1, +1, +2" : "base level −3 … +3"}` : ""}`} onClick={() => beatKey(-1)} />
      <SPush {...key(449, 427.5, 502.5, 451)} {...GKEY} label="TAP" size={3.2} aria="Beat FX tap" title="TAP tempo (SHIFT+TAP: AUTO BPM)" onDown={tapDown} onUp={() => (tapHeld.current = false)} />
      <SPush {...key(511, 427.5, 549, 451)} {...GKEY} label="▶" size={3.2} aria="Beat FX beat right" title={`BEAT ▶ (TAP held: BPM +1, +SHIFT +0.1; SHIFT: FX bank)${fxName && FXT[fxName].list ? ` — ${fxName}: ${fxName === "FADER PITCH" ? "octaves −2, −1, +1, +2" : "base level −3 … +3"}` : ""}`} onClick={() => beatKey(1)} />
      <TK x={475} y={507.5} r={18} aria="Beat FX level/depth" value={depthKnob} min={0} max={1} def={0.5} format={pct} onChange={setDepthKnob}
        title={`BEAT FX LEVEL/DEPTH${fxName && DEPTH_NOTE[fxName] ? ` — ${fxName}: ${DEPTH_NOTE[fxName]}` : " — original / effect balance"}`} />
      <SPush {...key(449, 557.5, 502.5, 580)} {...GKEY} label="" size={2.9} aria="Shift" lit={shift} color="#e8e8e8" title="SHIFT (latches until the next shifted action)" onClick={() => setShift((s) => !s)} />
      <rect x={X(461)} y={Y(563)} width={L(29)} height={L(11)} rx={0.3} fill={shift ? "#ffffff" : GREY} style={{ pointerEvents: "none" }} />
      <Label x={X(475.5)} y={Y(568.5) + 1.05} size={2.9} fill="#151515" weight={700}>SHIFT</Label>

      {/* ---- beat FX select (left) / software FX select (right) */}
      {FXK.map(([x0, y0], k) => {
        const name = slots[k], ok = !!FXT[name], [p, q] = PRINT[k].split("|");
        return <SPush key={`bfx${k}`} {...key(x0, y0, x0 + 35.5, y0 + 27)} {...BLUE} size={2.5} aria={`Beat FX select ${name}`} lit={fxSel === k} color="#3aa2ff" litText="#ffffff"
          label={q ? two(x0, x0 + 35.5, p, q, 2.4) : p}
          {...(ok ? { onClick: () => selectFx(k), title: `BEAT FX: ${name}${name !== PRINT[k].replace("|", " ") ? " (assigned in FX SETTING)" : ""} — press again to deselect${FX_NOTE[name] ? `. ${FX_NOTE[name]}` : ""}` }
            : { disabled: true, title: NA(`"${name}" is not one of this unit's 22 beat effects — assign another effect to this key in MENU › FX SETTING`) })} />;
      })}
      {[692.5, 735, 777.5].map((x0, i) => [0, 1].map((row) => {
        const y0 = row ? 484 : 428.5;
        return <SPush key={`sfx${i}${row}`} {...key(x0, y0, x0 + 35.5, y0 + 27)} {...BLUE} size={2.6} aria={`Software FX ${row + 1} slot ${i + 1}`}
          label={[<tspan key="a" x={X(x0 + 17.75)} dy={-1.6} fontSize={2.3}>{`FX${row + 1}`}</tspan>, <tspan key="b" x={X(x0 + 17.75)} dy={3.5} fontSize={3.2}>{i + 1}</tspan>]} {...soft} />;
      }))}

      {[0, 1].map((c) => {
        const cx = CH[c], o = OUT[c], on = live(c), D = dk[c];
        const off = DEAD("channel not in use");
        const fc = c ? 584.25 : 365.75;
        const pa = Math.min(MIR(166, c), MIR(254.5, c));
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <TK x={198.7 + (c ? 549 : 0)} y={95} r={18.5} fin="select" aria={`Channel ${c + 1} input selector`} value={0.415} min={0} max={1} def={0.415}
              {...DEAD("input selector — the channel plays its SUBMOTIF deck")} />
            {/* browse / back / load */}
            <Encoder cx={X(198.7 + o)} cy={Y(186.7)} r={L(23.5)} aria={`Deck ${c + 1} browse`} onStep={browseStep} onPush={browsePush}
              title={page === "browse" ? (pane === "lib" ? `Track: ${sel?.title ?? "—"}` : `Crate: ${crate.name}`) : "BROWSE: turn to open the library on the touch screen"} />
            <SPush {...key(153.7 + o, 243.3, 186 + o, 266.7)} {...GKEY} label="BACK" size={2.9} aria={`Deck ${c + 1} back`} title="BACK: crates pane ⇄ library pane" onClick={back} />
            <SPush {...key(196 + o, 235, 243.7 + o, 275)} {...GKEY} fill="#303030" label="LOAD" size={3.2} aria={`Deck ${c + 1} load`}
              title={`LOAD the selected track on deck ${c + 1} (press twice: Instant Doubles)`} {...(on ? { onClick: () => loadTo(c) } : off)} />
            {/* loop */}
            <SPush {...key(153.7 + o, 307.7, 243.7 + o, 329.3)} {...ORANGE} color="#ff9921" litText="#1a0d00" lit={D.loopOn} label="AUTO LOOP" size={3.1} aria={`Deck ${c + 1} auto loop`}
              title={`AUTO LOOP ${beatTxt(D.autoBeats)} beats (SHIFT: loop on/off)`} {...(on ? { onClick: D.autoLoop } : off)} />
            <SPush {...key(153.7 + o, 352.3, 190.3 + o, 374)} {...ORANGE} label="1/2X" size={3} aria={`Deck ${c + 1} loop 1/2X`} title="1/2X (SHIFT: loop in)" {...(on ? { onClick: D.half } : off)} />
            <SPush {...key(208 + o, 352.3, 243.3 + o, 374)} {...ORANGE} label="2X" size={3} aria={`Deck ${c + 1} loop 2X`} title="2X (SHIFT: loop out)" {...(on ? { onClick: D.dbl } : off)} />
            {/* channel strip */}
            <TK x={cx} y={94.4} r={19.6} fin="silver" aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} centre={0} format={dbFmt}
              {...(on ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <TK key={b.control} x={cx} y={[167.3, 242.3, 317.3][i]} r={19.6} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined} centre={0}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(on ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <TK x={cx - 0.25} y={396.3} r={19} fin="spun" aria={`Channel ${c + 1} filter`} value={v("color", c, 0)} min={-1} max={1} def={0}
              format={(x) => `${CFX_NAME[v("color_fx", 0, 0)] ?? "FILTER"} ${Math.abs(x) < 0.03 ? "off" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`}`}
              {...(on ? { onChange: (x: number) => set("color", c, x) } : off)} />
            {/* FX paddle */}
            <Paddle p0={c ? 564 : 309.5} state={pads[c]} lit={!!fxName && pads[c] !== "off" && on} aria={`Channel ${c + 1} FX paddle`}
              title={on ? `Effect lever CH ${c + 1}: up = LOCK ON, hold down = ON — applies ${fxName ?? "the selected BEAT FX"} to CH ${c + 1}${fxName && FXT[fxName].fader ? `. While ${fxName} is on, the CH ${c + 1} fader ${fxName === "FADER PITCH" ? "sets the pitch" : "plays the synth"} and no longer sets the volume (manual)` : ""}` : NA("channel not in use")}
              onSet={(s) => on && setPads((p) => (c ? [p[0], s] : [s, p[1]]))} />
            {/* parameter, pad modes, pads */}
            <SPush {...key(pa, 559, pa + 35, 580)} {...RED} label="◀" size={3.2} aria={`Deck ${c + 1} parameter left`} title={`PARAMETER ◀: ${D.paramTitle}`} {...(on ? { onClick: () => D.param(-1) } : off)} />
            <SPush {...key(pa + 53.5, 559, pa + 88.5, 580)} {...RED} label="▶" size={3.2} aria={`Deck ${c + 1} parameter right`} title={`PARAMETER ▶: ${D.paramTitle}`} {...(on ? { onClick: () => D.param(1) } : off)} />
            {MKEY.map((mk, i) => {
              const x0 = (c ? 496 : 153) + i * 79.6;
              return <SPush key={mk.label} {...key(x0, 608.5, x0 + 64.5, 626, 0.8)} fill={mk.label === "SAVED LOOP" ? "#0a2f78" : "#141414"} ring={mk.col} ringWidth={1.25}
                textColor={mk.label === "SAVED LOOP" ? "#5d8dff" : mk.col} color={mk.col} litText="#0b0b0b" lit={D.modeLit(i)} blink={D.modeBlink(i)}
                label={mk.label} size={3.2} aria={`Deck ${c + 1} pad mode ${mk.label}`}
                title={`${MODE_NAME[mk.base]} (SHIFT: ${MODE_NAME[mk.shift]}; press twice: ${MODE_NAME[mk.twice]}; hold + another mode key: combo pads)`}
                {...(on ? { onDown: () => D.modeDown(i), onUp: () => D.modeUp(i) } : off)} />;
            })}
            {Array.from({ length: 8 }, (_, i) => {
              const x0 = (c ? 493.5 : 150.5) + (i % 4) * 79.25, y0 = i < 4 ? 651 : 720;
              const pv = D.padView(i);
              const usable = on && D.has && !pv.dead;
              const why = !on ? NA("channel not in use") : pv.dead ? NA(pv.dead) : !D.has ? `Load a track on deck ${c + 1} first` : pv.title;
              return (
                <g key={i}>
                  <SPush {...key(x0, y0, x0 + 70, y0 + 59, 1.6)} fill={pv.fill} ring="#050505" ringWidth={0.5} label="" aria={`Deck ${c + 1} performance pad ${i + 1}`} title={why}
                    {...(usable ? { onDown: () => D.padDown(i), onUp: () => D.padUp(i) } : { disabled: true })} />
                  {pv.lit && <rect x={X(x0 + 2)} y={Y(y0 + 2)} width={L(66)} height={L(55)} rx={1.4} fill="url(#s11-padglow)" opacity={0.8} style={{ pointerEvents: "none" }} />}
                </g>
              );
            })}
            {/* meter + fader */}
            <Leds x={c ? 502 : 448} peak={on ? decks[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} ys={ROWS9} />
            <SFader x={X(fc) - 0.3} y={Y(873.5)} w={0.6} h={L(103)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} invert={frev[c]}
              capw={L(54)} caph={L(30)} tickSide="none" capFill="url(#s11-chrome)" capLine="#ffffff" slotFill="#050505"
              format={(x) => `${pct(x)}${frev[c] ? " (reverse)" : ""}${faderFx(c) ? ` — ${fxName} on: the fader ${fxName === "FADER PITCH" ? "sets the pitch" : "plays the synth"}, not the volume` : ""}`} onChange={on ? (x) => faderMove(c, x) : undefined} />
          </g>
        );
      })}

      {/* ---- master meters + clip */}
      <Leds x={470.5} peak={t?.master_peak?.[0] ?? 0} label="Master level left" ys={ROWS9} />
      <Leds x={479.5} peak={t?.master_peak?.[1] ?? 0} label="Master level right" ys={ROWS9} />
      <g role="img" aria-label={clip ? "Master clip" : "Master clip indicator"}><Label x={X(475)} y={Y(851.5) + 0.85} size={2.4} weight={800} fill={clip ? "#ff3a2a" : "#5a1410"}>CLIP</Label></g>

      {/* ---- sampler / smooth echo */}
      <TK x={179.5} y={832.5} r={15} aria="Sampler volume" value={0.5} min={0} max={1} def={0.5} {...DEAD("DJ-software sampler — SUBMOTIF has no sample player")} />
      <SPush {...key(163.5, 878, 195.5, 898.5)} {...BLUE} color="#3aa2ff" litText="#ffffff" lit={seOn} label="ON" size={3} aria="Smooth Echo on"
        title={`SMOOTH ECHO ${seOn ? "ON" : "OFF"} — trigger ${se.trig}, ${beatTxt(se.beats)} beat echo (settings: MENU › FX SETTING)`} onClick={() => { setSeOn((s) => !s); setSeFire(null); }} />

      {/* ---- crossfader */}
      <SFader x={X(417)} y={Y(1090) - 0.3} w={L(116.5)} h={0.6} horizontal capw={L(21)} caph={L(55)} aria="Crossfader position" value={xp} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#s11-chromeh)" capLine="#ffffff" slotFill="#060606"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `CH 1 side ${pct(-x)}` : `CH 2 side ${pct(x)}`)} onChange={xfMove} />

      {/* ---- headphones */}
      <TK x={727.5} y={831} r={16.5} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} centre={0} at={0.91} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <TK x={790} y={831} r={16.5} aria="Headphone mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${pct(x)} master`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SFader x={X(735)} y={Y(889) - 0.3} w={L(47.5)} h={0.6} horizontal capw={L(15)} caph={L(29)} aria="Headphones cue fader" value={cuePos} min={0} max={1} def={0.5}
        tickSide="none" capFill="url(#s11-chromeh)" capLine="#ffffff" slotFill="#060606"
        format={(x) => (x < 0.3 ? "CH 1 cue" : x > 0.7 ? "CH 2 cue" : "CH 1 + CH 2 cue")} onChange={n > 0 ? setCue : undefined} />

      {/* ================= front panel ================= */}
      <g role="group" aria-label="Front panel">
        <g role="switch" aria-label="Mic on" aria-disabled="true" className="dead"><title>{NA("microphone input")}</title><rect x={FX(89)} y={FY(51)} width={FL(17)} height={FL(48)} fill="transparent" /></g>
        <Toggle x={FX(125)} y={FY(57.5)} w={FL(20)} h={FL(32.5)} on={false} aria="Mic talk over" title={NA("microphone input")} />
        <FKn x={198.5} y={71.5} r={15.5} aria="Mic EQ hi" value={0.5} min={0} max={1} def={0.5} {...mic} />
        <FKn x={261} y={71.5} r={15.5} aria="Mic echo" value={0} min={0} max={1} def={0} {...mic} />
        <FKn x={135} y={145} r={15.5} aria="Mic level" value={0} min={0} max={1} def={0} {...mic} />
        <FKn x={198.5} y={145} r={15.5} aria="Mic EQ low" value={0.5} min={0} max={1} def={0.5} {...mic} />
        <FKn x={261} y={145} r={15.5} aria="Aux level" value={0} min={0} max={1} def={0} {...DEAD("AUX input")} />
        <FKn x={325} y={71.5} r={15.5} aria="Crossfader feeling adjust" value={0.5} min={0} max={1} def={0.5} {...DEAD("mechanical fader tension (physical hardware only)")} />
        <Toggle x={FX(382)} y={FY(57)} w={FL(14)} h={FL(24)} on={xfRev} aria="Crossfader reverse" onToggle={n > 0 ? toggleXfRev : undefined}
          title={`Crossfader REVERSE (hamster): ${xfRev ? "ON — CH 1 on the right, CH 2 on the left" : "OFF"}`} />
        <Steps3 pos={XC_U[xc] ?? 0} pick={(u) => { const z = u < 1 / 3 ? 0 : u < 2 / 3 ? 2 : 1; if (z !== xc) set("xf_curve", 0, z); }}>
          <FKn x={452.5} y={71.5} r={15.5} aria="Crossfader curve" value={XC_U[xc] ?? 0} min={0} max={1} def={0}
            format={(u) => (u < 1 / 3 ? "smooth (constant power)" : u < 2 / 3 ? "constant (full centre)" : "sharp cut")}
            onChange={(u) => { const z = u < 1 / 3 ? 0 : u < 2 / 3 ? 2 : 1; if (z !== xc) set("xf_curve", 0, z); }} />
        </Steps3>
        {[0, 1].map((c) => (
          <g key={c}>
            <Steps3 pos={FC_U[fcv] ?? 0.5} pick={(u) => { const z = u < 1 / 3 ? 1 : u < 2 / 3 ? 0 : 2; if (z !== fcv) set("fader_curve", 0, z); }}>
              <FKn x={c ? 452.5 : 325} y={145} r={15.5} aria={`Channel ${c + 1} fader curve`} value={FC_U[fcv] ?? 0.5} min={0} max={1} def={0.5}
                format={(u) => `${u < 1 / 3 ? "slow start" : u < 2 / 3 ? "linear" : "fast start"} (one curve for both channels)`}
                onChange={(u) => { const z = u < 1 / 3 ? 1 : u < 2 / 3 ? 0 : 2; if (z !== fcv) set("fader_curve", 0, z); }} />
            </Steps3>
            <Toggle x={FX(c ? 397.5 : 367.5)} y={FY(137.5)} w={FL(10)} h={FL(18)} on={frev[c]} aria={`Channel ${c + 1} fader reverse`} onToggle={() => flipFader(c)}
              title={`CH ${c + 1} fader REVERSE: ${frev[c] ? "ON — fader works upside down" : "OFF"} (on-screen fader)`} />
          </g>
        ))}
      </g>
    </Unit>
  );
}
