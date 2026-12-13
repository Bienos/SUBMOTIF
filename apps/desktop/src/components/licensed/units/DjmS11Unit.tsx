// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-S11 two-channel scratch/battle mixer:
// the top panel (267.0 × 423.6 mm; the 452.2 mm spec depth includes rear connectors and front knobs) measured in pixels on
// the official 950 × 1200 top-down product image (panel spans x 122…828, y 43…1163) and converted with X()/Y()/L(),
// plus the front panel (crossfader / channel-curve / mic / aux / phones) drawn as a band below it from the front photo
// and the operating-instructions drawing (front face 643 px = 267 mm, converted with FX()/FY()/FL()).
// Bound: TRIM, HI/MID/LOW (active EQ profile), FILTER (colour FX = FILTER), channel faders (+ per-fader REVERSE, on-screen),
// meters + CLIP, MAGVEL crossfader, crossfader CURVE, crossfader REVERSE (swaps each channel's A/B side), CH 1/2 CURVE
// (one engine fader curve, so the two knobs are linked), MASTER LEVEL, headphones LEVEL / MIXING and the headphones cue
// fader (CH 1 · both · CH 2). The touch screen shows read-only deck status. Performance pads, pad modes, loop, browse,
// beat/software FX, FX paddles, sampler, Smooth Echo, booth, mic/aux and input selection are drawn but disabled.
import { KeyboardEvent, ReactNode, useEffect, useState } from "react";
import { fmtTime } from "../../../api";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt } from "./common";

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
    s.push(`<rect x="${f(X(p0 + 8))}" y="${f(Y(488))}" width="${f(L(62.5))}" height="${f(L(47))}" rx="1.4" fill="url(#s11-lever)" stroke="#000" stroke-width=".3"/>`);
    s.push(`<rect x="${f(X(p0 + 12))}" y="${f(Y(511.5))}" width="${f(L(54.5))}" height="${f(L(9))}" rx=".6" fill="#05070a" stroke="#3a3a3a" stroke-width=".3"/>`);
    s.push(`<rect x="${f(X(p0 + 14))}" y="${f(Y(514))}" width="${f(L(50.5))}" height="${f(L(4.5))}" rx=".4" fill="#0d4fc0"/>`);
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
  s.push(tx(475.5, 1036, "MAGVEL FADER PRO", 3.1, { ls: 0.2 }));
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
const MODES: [string, string][] = [["HOT CUE", "#f4e600"], ["ROLL", "#35e035"], ["SAVED LOOP", "#1f5dff"], ["SAMPLER", "#ff4a4a"]];
const PADS = ["#b8604f", "#bf7c54", "#3c86b4", "#bea44d", "#4fa45b", "#ac74b4", "#36a4ad", "#7d74b6"];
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

export function DjmS11Unit({ n, v, set, t, profile }: MixerProps) {
  const live = (c: number) => c < n;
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
  const pads = DEAD("performance pads drive DJ-software deck functions (hot cues, rolls, sampler) and the mixer has no deck transport — use the player");
  const loop = DEAD("loop keys drive the deck transport — use the player's loop section");
  const browse = DEAD("library browsing on the mixer — load decks from the SUBMOTIF library or by drag-and-drop on a player");
  const beat = DEAD("beat FX (not built yet)");
  const soft = DEAD("software FX slots of a DJ application");
  const mic = DEAD("microphone input");
  const decks = t?.decks ?? [];

  const screen: ReactNode = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "1.2px 1.4px", boxSizing: "border-box", gap: 1.2, fontFamily: "Inter, Arial, sans-serif" }}
      title="Status only: the S11 touch keys (key lock, SYNC, menus) control a DJ application's decks">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.2 }}>
        {[0, 1].map((c) => {
          const d = decks[c];
          const bpm = d?.has_track && d.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—";
          const chip = (on: boolean | undefined, txt: string) => (
            <span style={{ flex: 1, height: 7.6, borderRadius: 0.6, background: on ? "#1d6ed8" : "#262a30", color: on ? "#fff" : "#8a929a", fontSize: 3.0, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{txt}</span>
          );
          return (
            <div key={c} style={{ display: "flex", flexDirection: "column", gap: 0.8, opacity: live(c) ? 1 : 0.35 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 4.6, fontWeight: 700, color: "#f2f2f2" }}>
                <span style={{ fontSize: 2.9, color: d?.loop_active ? "#ffb02a" : "#7b8288" }}>{c ? "CH2" : "CH1"}</span><span>{bpm}</span>
              </div>
              <div style={{ display: "flex", gap: 0.8 }}>{c ? <>{chip(d?.sync, "SYNC")}{chip(d?.keylock, "KEY")}</> : <>{chip(d?.keylock, "KEY")}{chip(d?.sync, "SYNC")}</>}</div>
            </div>
          );
        })}
      </div>
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "3.6px 1fr 1fr 3.6px", gap: 1, minHeight: 0, position: "relative" }}>
        {[0, 1].map((c) => {
          const d = decks[c];
          const frac = d?.has_track ? Math.min(1, (d.position_s ?? 0) / Math.max(1, d.duration_s ?? 1)) : 0;
          const bar = (
            <div key={`b${c}`} style={{ gridColumn: c ? 4 : 1, gridRow: 1, background: "#1a1d20", position: "relative", borderRadius: 0.4 }}>
              <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${frac * 100}%`, background: c ? "#4b5d70" : "#705a4b" }} />
              <div style={{ position: "absolute", left: -0.4, right: -0.4, top: `${frac * 100}%`, height: 0.5, background: "#fff" }} />
            </div>
          );
          const body = (
            <div key={`t${c}`} style={{ gridColumn: c ? 3 : 2, gridRow: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "1px 0.6px", background: "#0b0d10", borderRadius: 0.4, overflow: "hidden" }}>
              <span style={{ fontSize: 3.0, color: "#d6dadd", lineHeight: 1.15, wordBreak: "break-word", maxHeight: 26, overflow: "hidden" }}>{d?.has_track ? d.title ?? "Untitled" : live(c) ? "No track" : "—"}</span>
              <span style={{ fontSize: 3.8, color: "#f4f6f8", fontVariantNumeric: "tabular-nums" }}>{d?.has_track ? fmtTime(d.position_s) : ""}</span>
              <span style={{ fontSize: 2.8, color: "#8b949b" }}>{d?.has_track ? `−${fmtTime(Math.max(0, (d.duration_s ?? 0) - (d.position_s ?? 0)))}` : ""}{d?.playing ? "  ▶" : ""}</span>
            </div>
          );
          return [bar, body];
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "0.3px solid #2b3036", paddingTop: 0.8, fontSize: 3.2, color: "#cfd3d6" }}>
        <span style={{ fontSize: 2.4, border: "0.25px solid #cfd3d6", padding: "0 0.6px", borderRadius: 0.3 }}>DJM-S11</span>
        <span style={{ fontWeight: 700 }}>FILTER</span>
        <span style={{ fontSize: 2.7, color: "#8b949b" }}>{[0, 1].map((c) => { const x = v("color", c, 0); return Math.abs(x) < 0.03 ? "—" : `${x < 0 ? "L" : "H"}${Math.round(Math.abs(x) * 100)}`; }).join(" · ")}</span>
      </div>
    </div>
  );

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- centre: booth / master / screen / bank / level-depth / shift */}
      <TK x={423.5} y={92} r={20} aria="Booth level" value={0} min={0} max={1} def={0} {...DEAD("booth output")} />
      <TK x={525} y={92} r={20} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} centre={0} at={(60 + 135) / 270} format={dbFmt}
        onChange={(x) => set("master_db", 0, x)} />
      <SScreen x={X(406)} y={Y(140)} w={L(139)} h={L(252.5)}>{screen}</SScreen>
      <SPush {...key(402.5, 427.5, 440, 451)} {...GKEY} label="◀" size={3.2} aria="Beat FX bank left" {...beat} />
      <SPush {...key(449, 427.5, 502.5, 451)} {...GKEY} label="TAP" size={3.2} aria="Beat FX tap" {...beat} />
      <SPush {...key(511, 427.5, 549, 451)} {...GKEY} label="▶" size={3.2} aria="Beat FX bank right" {...beat} />
      <TK x={475} y={507.5} r={18} aria="Beat FX level/depth" value={0.5} min={0} max={1} def={0.5} {...beat} />
      <SPush {...key(449, 557.5, 502.5, 580)} {...GKEY} label="" size={2.9} aria="Shift" {...DEAD("SHIFT layer of the S11's DJ-software controls")} />
      <rect x={X(461)} y={Y(563)} width={L(29)} height={L(11)} rx={0.3} fill={GREY} style={{ pointerEvents: "none" }} />
      <Label x={X(475.5)} y={Y(568.5) + 1.05} size={2.9} fill="#151515" weight={700}>SHIFT</Label>

      {[0, 1].map((c) => {
        const cx = CH[c], o = OUT[c], on = live(c);
        const off = DEAD("channel not in use");
        const fc = c ? 584.25 : 365.75;
        const p0 = c ? 564 : 309.5;
        const fxk = c ? [692.5, 735, 777.5] : [139.5, 181, 223.5];
        const pa = Math.min(MIR(166, c), MIR(254.5, c));
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <TK x={198.7 + (c ? 549 : 0)} y={95} r={18.5} fin="select" aria={`Channel ${c + 1} input selector`} value={0.415} min={0} max={1} def={0.415}
              {...DEAD("input selector — the channel plays its SUBMOTIF deck")} />
            {/* browse / back / load */}
            <TK x={198.7 + o} y={186.7} r={23.5} fin="enc" aria={`Deck ${c + 1} browse`} value={0.5} min={0} max={1} def={0.5} {...browse} />
            <SPush {...key(153.7 + o, 243.3, 186 + o, 266.7)} {...GKEY} label="BACK" size={2.9} aria={`Deck ${c + 1} back`} {...browse} />
            <SPush {...key(196 + o, 235, 243.7 + o, 275)} {...GKEY} fill="#303030" label="LOAD" size={3.2} aria={`Deck ${c + 1} load`} {...browse} />
            {/* loop */}
            <SPush {...key(153.7 + o, 307.7, 243.7 + o, 329.3)} {...ORANGE} label="AUTO LOOP" size={3.1} aria={`Deck ${c + 1} auto loop`} {...loop} />
            <SPush {...key(153.7 + o, 352.3, 190.3 + o, 374)} {...ORANGE} label="1/2X" size={3} aria={`Deck ${c + 1} loop 1/2X`} {...loop} />
            <SPush {...key(208 + o, 352.3, 243.3 + o, 374)} {...ORANGE} label="2X" size={3} aria={`Deck ${c + 1} loop 2X`} {...loop} />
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
              format={(x) => (Math.abs(x) < 0.03 ? "off" : `${x < 0 ? "LPF" : "HPF"} ${Math.round(Math.abs(x) * 100)}`)}
              {...(on ? { onChange: (x: number) => { if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0); set("color", c, x); } } : off)} />
            {/* FX select keys */}
            {fxk.map((x0, i) => [0, 1].map((row) => {
              const y0 = row ? 484 : 428.5, l = c ? `FX${row + 1}|${i + 1}` : [["ECHO", "BACK|SPIN", "FLANGER"], ["REVERB", "VINYL|BRAKE", "PHASER"]][row][i];
              const [p, q] = l.split("|");
              return <SPush key={`${i}${row}`} {...key(x0, y0, x0 + 35.5, y0 + 27)} {...BLUE} size={c ? 2.6 : 2.5} aria={c ? `Software FX ${row + 1} slot ${i + 1}` : `Beat FX select ${l.replace("|", " ")}`}
                label={q ? (c ? [<tspan key="a" x={X(x0 + 17.75)} dy={-1.6} fontSize={2.3}>{p}</tspan>, <tspan key="b" x={X(x0 + 17.75)} dy={3.5} fontSize={3.2}>{q}</tspan>] : two(x0, x0 + 35.5, p, q, 2.4)) : p}
                {...(c ? soft : beat)} />;
            }))}
            <g role="slider" aria-label={`Channel ${c + 1} FX paddle`} aria-disabled="true" className="dead">
              <title>{NA(c ? "FX paddle for software FX of a DJ application" : "FX paddle (beat FX not built yet)")}</title>
              <rect x={X(p0)} y={Y(480)} width={L(78.5)} height={L(65)} rx={2.6} fill="transparent" />
            </g>
            {/* parameter, pad modes, pads */}
            <SPush {...key(pa, 559, pa + 35, 580)} {...RED} label="◀" size={3.2} aria={`Deck ${c + 1} parameter left`} {...pads} />
            <SPush {...key(pa + 53.5, 559, pa + 88.5, 580)} {...RED} label="▶" size={3.2} aria={`Deck ${c + 1} parameter right`} {...pads} />
            {MODES.map(([m, col], i) => {
              const x0 = (c ? 496 : 153) + i * 79.6;
              return <SPush key={m} {...key(x0, 608.5, x0 + 64.5, 626, 0.8)} fill={m === "SAVED LOOP" ? "#0a2f78" : "#141414"} ring={col} ringWidth={1.25} textColor={m === "SAVED LOOP" ? "#5d8dff" : col}
                label={m} size={3.2} aria={`Deck ${c + 1} pad mode ${m}`} {...pads} />;
            })}
            {PADS.map((col, i) => {
              const x0 = (c ? 493.5 : 150.5) + (i % 4) * 79.25, y0 = i < 4 ? 651 : 720;
              return <SPush key={i} {...key(x0, y0, x0 + 70, y0 + 59, 1.6)} fill={col} ring="#050505" ringWidth={0.5} label="" aria={`Deck ${c + 1} performance pad ${i + 1}`} {...pads} />;
            })}
            {PADS.map((_, i) => {
              const x0 = (c ? 493.5 : 150.5) + (i % 4) * 79.25, y0 = i < 4 ? 651 : 720;
              return <rect key={`g${i}`} x={X(x0 + 2)} y={Y(y0 + 2)} width={L(66)} height={L(55)} rx={1.4} fill="url(#s11-padglow)" opacity={0.8} style={{ pointerEvents: "none" }} />;
            })}
            {/* meter + fader */}
            <Leds x={c ? 502 : 448} peak={on ? decks[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} ys={[864.5, 879, 893.5, 908, 922, 936.5, 950.5, 965, 979.5]} />
            <SFader x={X(fc) - 0.3} y={Y(873.5)} w={0.6} h={L(103)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} invert={frev[c]}
              capw={L(54)} caph={L(30)} tickSide="none" capFill="url(#s11-chrome)" capLine="#ffffff" slotFill="#050505"
              format={(x) => `${pct(x)}${frev[c] ? " (reverse)" : ""}`} onChange={on ? (x) => set("fader", c, x) : undefined} />
          </g>
        );
      })}

      {/* ---- master meters + clip */}
      <Leds x={470.5} peak={t?.master_peak?.[0] ?? 0} label="Master level left" ys={[864.5, 879, 893.5, 908, 922, 936.5, 950.5, 965, 979.5]} />
      <Leds x={479.5} peak={t?.master_peak?.[1] ?? 0} label="Master level right" ys={[864.5, 879, 893.5, 908, 922, 936.5, 950.5, 965, 979.5]} />
      <g role="img" aria-label={clip ? "Master clip" : "Master clip indicator"}><Label x={X(475)} y={Y(851.5) + 0.85} size={2.4} weight={800} fill={clip ? "#ff3a2a" : "#5a1410"}>CLIP</Label></g>

      {/* ---- sampler / smooth echo */}
      <TK x={179.5} y={832.5} r={15} aria="Sampler volume" value={0.5} min={0} max={1} def={0.5} {...DEAD("DJ-software sampler")} />
      <SPush {...key(163.5, 878, 195.5, 898.5)} {...BLUE} label="ON" size={3} aria="Smooth Echo on" {...DEAD("Smooth Echo (not built yet)")} />

      {/* ---- crossfader */}
      <SFader x={X(417)} y={Y(1090) - 0.3} w={L(116.5)} h={0.6} horizontal capw={L(21)} caph={L(55)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#s11-chromeh)" capLine="#ffffff" slotFill="#060606"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `CH 1 side ${pct(-x)}` : `CH 2 side ${pct(x)}`)} onChange={(x) => set("xf_pos", 0, x)} />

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
