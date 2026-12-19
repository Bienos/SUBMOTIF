// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale DJM-A9 top panel (407.4 × 424.2 mm,
// the panel itself without the rear connector strip). Every position below is measured in pixels on the official
// 1000 × 1137 top-down product image (panel spans x 50…950, y 138…1075) and converted with X()/Y()/L().
// Enabled controls drive the engine; mic, CUE B / headphones B, Bluetooth, MIDI, USB audio and multi I/O are drawn but
// disabled with the reason. The UTILITY screen (hold QUANTIZE/UTILITY; BEAT ◀▶ or TIME select, TAP enters / confirms, AUTO/TAP
// cancels, QUANTIZE closes) offers the settings that have an engine equivalent (balance, master / booth ATT and MONO/STEREO,
// peak limiter ON/OFF, HEADPHONES A MONO SPLIT, BEAT FX QUANTIZE). MOBIUS reaches negative (falling) beats and times;
// the REVERB X-PAD drives the engine's wet low-pass (beat_fx_lpf).
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { EqProfile, Telemetry } from "../../../api";
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 407.4 / 900;                       // mm per reference pixel (panel width 407.4 mm = 900 px)
const X = (p: number) => (p - 50) * K;
const Y = (p: number) => (p - 138) * K;
const L = (p: number) => p * K;
const W = 407.4, H = +(937 * K).toFixed(1);  // 424.2 mm
const CH = [322.8, 417.7, 512.6, 607.5];     // channel centre lines (px)

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f1f1f1", LINE = "#a4a6a8", PANEL = "#1a1a1a";
const MET: [string, string, string] = ["#41f547", "#ffd21a", "#ff3a1c"];
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

// --- static artwork (string → injected once as the unit background) --------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
/** Legend centred (vertically) on reference pixel (x, y). */
const tx = (x: number, y: number, s: string, size = 3.4, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y) + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = LINE, w = 0.55) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(6.2);
  return `<circle cx="${f(cx + 0.4)}" cy="${f(cy + 0.6)}" r="${f(r + 0.6)}" fill="#050505" opacity=".7"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#a9-screw)" stroke="#060606" stroke-width=".45"/>`
    + `<path d="M${f(cx - r * 0.55)} ${f(cy)}h${f(r * 1.1)}M${f(cx)} ${f(cy - r * 0.55)}v${f(r * 1.1)}" stroke="#0b0b0b" stroke-width=".55"/>`;
};
/** Printed knob scale: dots every 27° (pointer travel ±135°), end ticks, optional centre line. Radius in px. */
const dots = (x: number, y: number, R: number, o: { top?: "dot" | "line" | "none"; ends?: boolean; big?: number } = {}) => {
  const cx = X(x), cy = Y(y), r = L(R);
  let s = "";
  for (let a = -108; a <= 108; a += 27) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && o.top === "none") continue;
    if (a === 0 && o.top === "line") s += `<path d="M${f(cx)} ${f(cy - r - 0.9)}v1.9" stroke="${INK}" stroke-width=".55"/>`;
    else s += `<circle cx="${f(cx + c * r)}" cy="${f(cy + q * r)}" r="${a === o.big ? 0.75 : 0.42}" fill="${INK}"/>`;
  }
  if (o.ends !== false) for (const a of [-135, 135]) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    s += `<path d="M${f(cx + c * (r - 1.2))} ${f(cy + q * (r - 1.2))}L${f(cx + c * (r + 1.3))} ${f(cy + q * (r + 1.3))}" stroke="${INK}" stroke-width=".5"/>`;
  }
  return s;
};
const arcPath = (x: number, y: number, R: number, a0: number, a1: number) => {
  const cx = X(x), cy = Y(y), r = L(R);
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
/** Silver printed arc around COLOR / mic parameter knobs. */
const silverArc = (x: number, y: number, R: number, a0: number, a1: number, w = 1.2) =>
  `<path d="${arcPath(x, y, R, a0, a1)}" stroke="url(#a9-arc)" stroke-width="${w}" fill="none" stroke-linecap="butt"/>`;
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.18)}" cy="${f(Y(y) + L(r) * 0.32)}" r="${f(L(r) * 1.38)}" fill="url(#a9-shadow)"/>`;
const laptop = (x: number, y: number) =>
  `<rect x="${f(X(x) - 1.6)}" y="${f(Y(y) - 1.3)}" width="3.2" height="2.1" fill="none" stroke="${INK}" stroke-width=".38"/><path d="M${f(X(x) - 2.1)} ${f(Y(y) + 1.15)}h4.2" stroke="${INK}" stroke-width=".45"/>`;
const phone = (x: number, y: number) => `<rect x="${f(X(x) - 0.85)}" y="${f(Y(y) - 1.4)}" width="1.7" height="2.8" rx=".3" fill="none" stroke="${INK}" stroke-width=".35"/>`;
const btGlyph = (x: number, y: number, s = 1, c = INK, w = 0.38) => {
  const cx = X(x), cy = Y(y);
  return `<path d="M${f(cx - 0.9 * s)} ${f(cy - 0.8 * s)}L${f(cx + 0.9 * s)} ${f(cy + 0.8 * s)}L${f(cx)} ${f(cy + 1.6 * s)}V${f(cy - 1.6 * s)}L${f(cx + 0.9 * s)} ${f(cy - 0.8 * s)}L${f(cx - 0.9 * s)} ${f(cy + 0.8 * s)}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linejoin="round"/>`;
};
/** Meter column backing + scale (rows match the LED segments). */
const meterBack = (x0: number, x1: number) => box(x0 - 1.2, 270, x1 + 1.2, 488, "#050505", "#2c2c2c", 0.6, 0.35);
const ROW = (i: number) => 279.1 + i * 14.36;

const DEFS = `<defs>
<radialGradient id="a9-sheen" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="215" gradientTransform="matrix(1 0 0 1.05 0 0)">
<stop stop-color="#fff" stop-opacity=".42"/><stop offset=".22" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="a9-shadow"><stop offset=".5" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="a9-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#4d4d4d"/><stop offset=".55" stop-color="#2e2e2e"/><stop offset="1" stop-color="#1c1c1c"/></radialGradient>
<radialGradient id="a9-kg" cx="40%" cy="32%" r="75%"><stop stop-color="#7c7c7c"/><stop offset=".6" stop-color="#5f5f5f"/><stop offset="1" stop-color="#454545"/></radialGradient>
<linearGradient id="a9-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d9d9d9"/><stop offset=".22" stop-color="#565656"/><stop offset=".45" stop-color="#c4c4c4"/><stop offset=".6" stop-color="#3c3c3c"/><stop offset=".8" stop-color="#a9a9a9"/><stop offset="1" stop-color="#2b2b2b"/></linearGradient>
<linearGradient id="a9-arc" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f2f2f2"/><stop offset="1" stop-color="#8e8e8e"/></linearGradient>
<radialGradient id="a9-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#4a4a4a"/><stop offset="1" stop-color="#151515"/></radialGradient>
<linearGradient id="a9-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".3" stop-color="#1c1c1c"/><stop offset=".7" stop-color="#121212"/><stop offset="1" stop-color="#2e2e2e"/></linearGradient>
<linearGradient id="a9-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0c0c0c"/><stop offset=".25" stop-color="#3a3a3a"/><stop offset=".42" stop-color="#9c9c9c"/><stop offset=".55" stop-color="#2a2a2a"/><stop offset=".8" stop-color="#4a4a4a"/><stop offset="1" stop-color="#0c0c0c"/></linearGradient>
<linearGradient id="a9-flap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4d4d4d"/><stop offset=".8" stop-color="#363636"/><stop offset=".86" stop-color="#151515"/><stop offset="1" stop-color="#2a2a2a"/></linearGradient>
<linearGradient id="a9-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#6a6a6a"/><stop offset=".25" stop-color="#c9c9c9"/><stop offset=".75" stop-color="#b0b0b0"/><stop offset="1" stop-color="#5a5a5a"/></linearGradient>
<radialGradient id="a9-onoff" cx="42%" cy="38%" r="70%"><stop stop-color="#d8e8ff"/><stop offset=".55" stop-color="#86b1ff"/><stop offset="1" stop-color="#3d6fe8"/></radialGradient>
<linearGradient id="a9-glare" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".06"/><stop offset=".42" stop-color="#fff" stop-opacity=".03"/><stop offset=".43" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="a9-pad" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#1a1a1b"/><circle cx=".5" cy=".5" r=".26" fill="#2e2f31"/></pattern>
<linearGradient id="a9-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8a8a8a"/><stop offset=".5" stop-color="#2a2a2a"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // panel, reflection, front lip
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.2" fill="${PANEL}" stroke="#050505" stroke-width=".6"/>`);
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.2" fill="url(#a9-sheen)"/>`);
  s.push(`<rect x=".3" y="${f(Y(1062))}" width="${W - 0.6}" height="${f(H - Y(1062) - 0.3)}" fill="#2e2e2e"/><path d="M0 ${f(Y(1062))}H${W}" stroke="#0c0c0c" stroke-width=".5"/>`);
  s.push(`<path d="M.4 .4H${W - 0.4}" stroke="#4a4a4a" stroke-width=".5"/>`);

  // section lines
  s.push(ln(160, 256, 160, 1010), ln(166, 477, 269.5, 477), ln(269.5, 178, 269.5, 767), ln(166, 767, 269.5, 767), ln(269.5, 772, 269.5, 1010));
  for (const x of [368.8, 463.7, 558.6]) s.push(ln(x, 198, x, 542), ln(x, 553, x, 632), ln(x, 650, x, 728), ln(x, 737, x, 755), ln(x, 885, x, 962));
  s.push(`<rect x="${f(X(270))}" y="${f(Y(547.5))}" width="${f(L(381))}" height="${f(L(90))}" rx="2" fill="none" stroke="${LINE}" stroke-width=".55"/>`);
  s.push(`<path d="M${f(X(277.5))} ${f(Y(1062))}V${f(Y(734) + 2)}Q${f(X(277.5))} ${f(Y(734))} ${f(X(277.5) + 2)} ${f(Y(734))}H${f(X(651) - 2)}Q${f(X(651))} ${f(Y(734))} ${f(X(651))} ${f(Y(734) + 2)}V${f(Y(1062))}" stroke="${LINE}" stroke-width=".55" fill="none"/>`);
  s.push(ln(661, 178, 661, 1009), ln(758, 178, 758, 1009), ln(674, 886, 750, 886));
  // crossfader assign bracket
  s.push(ln(305, 966, 305, 971), ln(305, 971, 412, 971), ln(518, 971, 625, 971), ln(625, 971, 625, 966), tx(465, 971, "CROSSFADER ASSIGN", 3.1));

  // screws
  for (const [x, y] of [[70, 158], [322.5, 159], [676, 161], [929, 159], [929, 302], [70, 503], [70, 749], [255.7, 711], [464, 524], [464, 712], [290, 746], [640, 746],
    [464, 941], [290, 1039.5], [640, 1039.5], [70, 1040], [156.7, 1040], [259, 1040], [666, 1040], [929, 1040], [772, 712], [929, 712]]) s.push(screw(x, y));

  // ---- USB A / B
  s.push(tx(160, 169, "USB", 4.6, { w: 700 }), laptop(103, 181.5), tx(113, 181.5, "A", 3.2, { w: 700 }), laptop(205, 181.5), tx(215, 181.5, "B", 3.2, { w: 700 }));
  s.push(box(70.7, 193, 250, 248.7, "#0d0d0d", "#3c3c3c", 1.2, 0.5));
  for (const [a, b] of [[74, 146.7], [175, 248]]) {
    s.push(box(a, 196, b, 236, "url(#a9-flap)", "#060606", 0.6, 0.4), box(a + 1, 241, b - 1, 245.5, "#0f2c5e", "none", 0.4));
  }

  // ---- MIC
  s.push(tx(110, 265, "MIC", 5.2, { w: 700 }));
  for (const [y, n] of [[293, "1"], [348.7, "2"]] as [number, string][]) {
    s.push(shade(110, y, 15.5), dots(110, y, 20), tx(80, y + 4, n, 3.4, { w: 700 }), tx(91, y + 21, "−∞", 3.0, { w: 700 }), tx(126, y + 21, "0", 3.0, { w: 700 }));
  }
  s.push(ln(136, 296, 141, 296), ln(141, 296, 141, 316), ln(141, 334, 141, 351), ln(136, 351, 141, 351), tx(143, 325, "LEVEL", 3.4, { w: 700 }));
  for (const [y, n] of [[410.7, "HI"], [464.7, "LOW"]] as [number, string][]) {
    s.push(shade(110, y, 15), dots(110, y, 19.5, { top: "line" }), tx(n === "HI" ? 80 : 77, y + 3, n, 3.4, { w: 700 }), tx(89, y + 20, "−12", 3.0, { w: 700 }), tx(130, y + 20, "+12", 3.0, { w: 700 }));
  }
  s.push(ln(136, 413, 141, 413), ln(141, 413, 141, 431), ln(141, 448, 141, 466), ln(136, 466, 141, 466), tx(140, 440, "EQ", 3.4, { w: 700 }));
  s.push(tx(110, 503, "TALKOVER", 3.4, { w: 700 }), tx(110, 554, "MIC FX", 3.4, { w: 700 }), ln(110, 588, 110, 609, "#4a4a4a", 0.9), ln(110, 633, 110, 655, "#4a4a4a", 0.9), ln(110, 678, 110, 692, "#4a4a4a", 0.9));
  s.push(tx(110, 700, "PARAMETER", 3.4, { w: 700 }), shade(110, 726.7, 18), silverArc(110, 726.7, 22.5, -138, -6, 0.9), silverArc(110, 726.7, 22.5, 6, 138, 0.9), tx(88, 751, "LOW", 3.0, { w: 700 }), tx(130, 751, "HI", 3.0, { w: 700 }));
  s.push(tx(110, 782, "MIC REVERB", 3.4, { w: 700 }));
  s.push(tx(110, 830, "PARAMETER", 3.4, { w: 700 }), shade(110, 856.7, 18), silverArc(110, 856.7, 22.5, -138, 98, 0.9), tx(87, 881, "MIN", 3.0, { w: 700 }), tx(133, 881, "MAX", 3.0, { w: 700 }));
  s.push(tx(110, 914, "BEAT FX", 3.0, { w: 700 }), tx(110, 952, "MIC", 4.2, { w: 700 }), tx(110, 963, "— PUSH TO TALK", 2.6, { w: 700 }));

  // ---- MIC 1 PHANTOM / BLUETOOTH / MIDI
  s.push(ln(183, 266, 189, 266), tx(215, 266, "MIC 1 PHANTOM", 3.0, { w: 700 }), ln(241, 266, 247, 266), tx(215, 279, "— ON/OFF", 2.8, { w: 700 }));
  s.push(ln(179, 324.5, 187, 324.5), tx(215, 324.5, "BLUETOOTH", 3.4, { w: 700 }), ln(243, 324.5, 251, 324.5), tx(215, 334.5, "— PAIRING", 2.8, { w: 700 }));
  s.push(ln(177, 378, 199, 378), tx(215, 378, "MIDI", 4.2, { w: 700 }), ln(231, 378, 253, 378), tx(215, 392, "ON/OFF", 3.0, { w: 700 }), tx(215, 437, "START/STOP", 3.0, { w: 700 }));

  // ---- SOUND COLOR FX
  s.push(tx(215.5, 487, "SOUND COLOR FX", 4.6, { w: 700 }));
  s.push(box(176, 499, 258, 511.5, "none", "#e6e6e6", 0.5, 0.45), tx(206, 505.3, "CENTER LOCK", 3.0, { w: 700 }), box(240, 500, 257, 510.5, "#ededed", "none", 0.3));
  s.push(tx(202, 517, "OFF", 2.6, { w: 700 }), `<circle cx="${f(X(210.5))}" cy="${f(Y(519))}" r=".42" fill="${INK}"/><circle cx="${f(X(218.5))}" cy="${f(Y(517))}" r=".42" fill="${INK}"/>`, tx(228, 517, "ON", 2.6, { w: 700 }));
  s.push(tx(215.5, 700, "PARAMETER", 3.4, { w: 700 }), shade(215, 725, 16.7), dots(215, 725, 22.5, { top: "line" }), tx(196, 751, "MIN", 3.0, { w: 700 }), tx(236, 751, "MAX", 3.0, { w: 700 }));

  // ---- HEADPHONES A
  s.push(tx(214, 781.7, "HEADPHONES", 4.4, { w: 700, a: "middle" }).replace(">HEADPHONES<", ">HEADPHONES <tspan font-size=\"5.4\">A</tspan><"));
  s.push(tx(215, 831, "MIX", 3.4, { w: 700 }), shade(215, 856.7, 16.7), dots(215, 856.7, 22, { top: "line" }), tx(193, 883, "CUE", 2.8, { w: 700 }), tx(240, 883, "MASTER", 2.8, { w: 700 }));
  s.push(tx(215, 894, "LEVEL", 3.4, { w: 700 }), shade(215, 920, 16.7), dots(215, 920, 22), tx(197, 946.7, "−∞", 3.0, { w: 700 }), tx(232, 946.7, "0", 3.0, { w: 700 }));
  s.push(tx(215, 962, "PHONES A", 3.4, { w: 700 }));
  s.push(circ(215, 990, 10.5, "#0b0b0b", "#3a3a3a", 0.5), circ(215, 990, 6.5, "#1d1d1d", "#4d4d4d", 0.4), circ(215, 990, 3.2, "#000"));
  s.push(circ(215, 1030, 12.5, "#0b0b0b", "#333", 0.4), circ(215, 1030, 9.5, "none", "#d6a85a", 1.4), circ(215, 1030, 6.6, "#020202"));

  // ---- channels
  CH.forEach((cx, c) => {
    // input selector
    s.push(tx(cx - 21.2, 199.6, "DIGITAL", 2.5, { w: 700 }), tx(cx + 1.6, 199.6, "LINE", 2.5, { w: 700 }), tx(cx + 23.4, 199.6, "PHONO", 2.5, { w: 700 }));
    s.push(laptop(cx - 30, 211.6), tx(cx - 23.5, 211.6, "B", 2.5, { w: 700 }), tx(cx + 15.5, 211.6, "RETURN", 2.5, { w: 700, a: "start" }));
    s.push(laptop(cx - 30, 223.6), tx(cx - 23.5, 223.6, "A", 2.5, { w: 700 }), phone(cx + 19.5, 223.6), tx(cx + 23, 223.6, "USB", 2.5, { w: 700, a: "start" }), btGlyph(cx - 28.8, 234, 0.75, INK, 0.3));
    for (const [a, r0] of [[-62, 14], [-28, 14], [0, 14], [28, 14], [62, 14], [-90, 14], [-118, 14], [90, 14], [118, 14]].map(([a]) => [a, 16]) as [number, number][]) {
      const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
      s.push(`<path d="M${f(X(cx) + c0 * L(r0))} ${f(Y(222) + q0 * L(r0))}l${f(c0 * 1.4)} ${f(q0 * 1.4)}" stroke="${INK}" stroke-width=".4"/>`);
    }
    s.push(shade(cx, 222, 13.5));
    // number + trim
    s.push(tx(cx - 25.8, 260, String(c + 1), 12.4, { w: 700 }), tx(cx + 0.2, 262, "TRIM", 3.4, { w: 700 }));
    s.push(shade(cx, 286, 15.4), dots(cx, 286, 19.5), tx(cx - 13, 307, "−∞", 3.0, { w: 700 }), tx(cx + 15, 307, "+9", 3.0, { w: 700 }));
    // EQ
    s.push(tx(cx - 25, 320.5, "EQ/", 3.0, { w: 700 }), tx(cx - 25, 329, "ISO", 3.0, { w: 700 }));
    for (const [y, n] of [[354.8, "HI"], [426, "MID"], [498, "LOW"]] as [number, string][]) {
      s.push(tx(cx + 0.2, y - 27.5, n, 3.4, { w: 700 }), shade(cx, y, 18.5), dots(cx, y, 23, { top: "line" }), circ(cx, y, 17.2, "none", "url(#a9-arc)", L(2.4)));
      s.push(tx(cx - 17, y + 26, "−26/−∞", 2.5, { w: 700 }), tx(cx + 19.5, y + 26, "+6", 3.0, { w: 700 }));
    }
    // meter + scale
    s.push(meterBack(cx - 46.8, cx - 39.4));
    ["12", "9", "6", "3", "0", "−3", "−6", "−9", "−12", "−15", "−18", "−21", "−24", "−27", "−30"].forEach((v, i) => s.push(tx(cx - 34.5, ROW(i), v, 2.6, { w: 700 })));
    s.push(tx(cx - 34.5, 492.5, "dB", 2.6, { w: 700 }));
    // colour
    s.push(tx(cx + 0.7, 559, "COLOR", 3.4, { w: 700 }), box(cx - 8, 566.3, cx + 9.4, 571, "#efefef", "none", 0.35), tx(cx + 0.7, 568.7, "LOCK", 2.2, { w: 700, c: "#111" }));
    s.push(shade(cx - 0.3, 596, 21.5), silverArc(cx - 0.3, 596, 26.3, -140, -5, 1.5), silverArc(cx - 0.3, 596, 26.3, 5, 140, 1.5));
    s.push(tx(cx - 22.8, 624.5, "LOW", 3.0, { w: 700 }), tx(cx + 22.2, 624.5, "HI", 3.0, { w: 700 }));
    // cue + beat fx indicator legend
    s.push(tx(cx - 30.3, 661, "A", 3.2, { w: 700 }), tx(cx + 17.2, 661, "B", 3.2, { w: 700 }), tx(cx - 5.3, 712.3, "BEAT FX", 2.8, { w: 700, a: "start" }));
    // fader scale
    const fx = cx - 0.3;
    s.push(box(fx - 2.3, 770, fx + 2.3, 882.5, "#030303", "#2a2a2a", 0.8, 0.35));
    for (let i = 0; i <= 10; i++) {
      const y = 777.5 + i * 9.75;
      s.push(ln(fx - 30, y, fx - 7, y, "#d2d2d2", 0.62), ln(fx + 7, y, fx + 31, y, "#d2d2d2", 0.62));
      if (c < 3) s.push(tx(fx + 46.2, y, String(10 - i), 2.6, { w: 700 }));
    }
    // crossfader assign legend
    s.push(tx(cx - 16, 920, "A", 2.8, { w: 700 }), tx(cx - 2.5, 920, "THRU", 2.8, { w: 700 }), tx(cx + 11.5, 920, "B", 2.8, { w: 700 }));
    s.push(`<path d="M${f(X(cx - 16))} ${f(Y(924))}v${f(L(3))}H${f(X(cx + 12))}v${f(-L(3))}" stroke="${INK}" stroke-width=".35" fill="none"/>`);
    for (const d of [-8, -1, 6]) s.push(`<circle cx="${f(X(cx + d))}" cy="${f(Y(926.5))}" r=".42" fill="${INK}"/>`);
  });
  // crossfader
  s.push(tx(376, 1024, "‹A", 4.2, { w: 700 }), tx(553, 1024, "B›", 4.2, { w: 700 }));
  for (let i = 0; i <= 12; i++) {
    const x = 415 + i * 8.5;
    s.push(ln(x, 997.5, x, 1015, "#c9c9c9", 0.45), ln(x, 1030, x, 1047.5, "#c9c9c9", 0.45));
  }
  s.push(box(402, 1019.5, 528, 1025.5, "#030303", "#2a2a2a", 1, 0.35));

  // ---- MASTER
  s.push(tx(712, 168.8, "MASTER", 4.6, { w: 700 }), tx(712, 180, "LEVEL", 3.4, { w: 700 }), shade(712, 206, 17), dots(712, 206, 21.5, { big: 81 }));
  s.push(tx(740, 196, "0", 2.6, { w: 700, a: "start" }), tx(745.5, 197, "dB", 2.2, { w: 700, a: "start" }), tx(694, 233, "−∞", 3.0, { w: 700 }), tx(729, 233, "+5", 3.0, { w: 700 }), tx(737.5, 234, "dB", 2.2, { w: 700 }));
  s.push(tx(688.8, 263.2, "L", 2.8, { w: 700 }), tx(712, 263.2, "dB", 2.8, { w: 700 }), tx(735.5, 263.2, "R", 2.8, { w: 700 }));
  s.push(meterBack(685, 692.4), meterBack(732, 739.4));
  ["9", "6", "3", "0", "−3", "−6", "−9", "−12", "−15", "−18", "−21", "−24", "−27", "−30", "−33"].forEach((v, i) => s.push(tx(712, ROW(i), v, 2.6, { w: 700 })));
  // booth
  s.push(tx(712, 502, "BOOTH EQ", 3.4, { w: 700 }));
  for (const [y, n] of [[526, "HI"], [569, "LOW"]] as [number, string][]) {
    s.push(shade(712, y, 12), dots(712, y, 16, { top: "line" }), tx(n === "HI" ? 685 : 682, y, n, 3.2, { w: 700 }), tx(696, y + 16, "−12", 2.7, { w: 700 }), tx(728, y + 16, "+6", 2.7, { w: 700 }));
  }
  s.push(tx(712, 594, "BOOTH LEVEL", 3.4, { w: 700 }), shade(712, 622, 17), dots(712, 622, 21.5), tx(690, 644, "−∞", 3.0, { w: 700 }), tx(730, 644, "0", 3.0, { w: 700 }));
  s.push(tx(681, 661, "A", 3.2, { w: 700 }), tx(729, 661, "B", 3.2, { w: 700 }), tx(706, 712.3, "BEAT FX", 2.8, { w: 700, a: "start" }));
  s.push(tx(712, 738, "HEADPHONES", 4.4, { w: 700 }).replace(">HEADPHONES<", ">HEADPHONES <tspan font-size=\"5.4\">B</tspan><"));
  s.push(tx(712, 783, "MIX", 3.4, { w: 700 }), shade(712, 806, 15.6), dots(712, 806, 20.5, { top: "line" }), tx(693, 823, "CUE", 2.7, { w: 700 }), tx(733, 823, "MASTER", 2.7, { w: 700 }));
  s.push(tx(712, 837, "LEVEL", 3.4, { w: 700 }), shade(712, 858, 15.6), dots(712, 858, 20.5), tx(694, 875, "−∞", 3.0, { w: 700 }), tx(727, 875, "0", 3.0, { w: 700 }));
  s.push(tx(712, 894, "EQ CURVE", 3.2, { w: 700 }), tx(685, 911.5, "ISO", 3.2, { w: 700 }), tx(739, 911.5, "EQ", 3.2, { w: 700 }));
  s.push(tx(712, 928, "CH FADER", 3.2, { w: 700 }));
  for (const [x, k] of [[696, 0], [711, 1], [728, 2]] as [number, number][]) {
    const x0 = X(x - 6), x1 = X(x + 6), yb = Y(941), yt = Y(934.5);
    const d = k === 0 ? `M${f(x0)} ${f(yb)}Q${f(x1 - 1)} ${f(yb)} ${f(x1)} ${f(yt)}V${f(yb)}Z` : k === 1 ? `M${f(x0)} ${f(yb)}L${f(x1)} ${f(yt)}V${f(yb)}Z` : `M${f(x0)} ${f(yb)}Q${f(x0 + 1)} ${f(yt)} ${f(x1)} ${f(yt)}V${f(yb)}Z`;
    s.push(`<path d="${d}" fill="${INK}"/>`);
  }
  s.push(tx(712, 973, "CROSSFADER", 3.2, { w: 700 }));
  {
    const yb = Y(987), yt = Y(979.5), a = X(685.5), b = X(696.5), c0 = X(704.5), d0 = X(715.5), e = X(723.5), g = X(734.5);
    s.push(`<path d="M${f(a)} ${f(yb)}V${f(yt)}H${f(b)}V${f(yb)}M${f(c0)} ${f(yb)}L${f(c0 + 1.6)} ${f(yt)}H${f(d0 - 1.6)}L${f(d0)} ${f(yb)}M${f(c0)} ${f(yt)}L${f(d0)} ${f(yb)}M${f(c0)} ${f(yb)}L${f(d0)} ${f(yt)}`
      + `M${f(e)} ${f(yt)}Q${f((e + g) / 2)} ${f(yb + 1.2)} ${f(g)} ${f(yt)}M${f(e)} ${f(yb)}Q${f((e + g) / 2)} ${f(yt - 1.2)} ${f(g)} ${f(yb)}" stroke="${INK}" stroke-width=".45" fill="none"/>`);
  }

  // ---- MULTI I/O
  s.push(tx(852, 168.8, "MULTI I/O", 4.6, { w: 700 }), tx(792, 185, "SEND CH", 3.2, { w: 700 }));
  s.push(shade(788, 216, 13), tx(783, 195, "MIC", 2.4, { w: 700 }), tx(798, 195, "CF.A", 2.4, { w: 700 }), tx(812, 203, "CF.B", 2.4, { w: 700, a: "start" }), tx(818, 212, "MASTER", 2.4, { w: 700, a: "start" }));
  for (const [y, n] of [[203, "4"], [212, "3"], [221, "2"], [231, "1"]] as [number, string][]) s.push(tx(769, y, n, 2.6, { w: 700 }));
  s.push(tx(850, 185, "INSERT SOURCE", 3.0, { w: 700 }), tx(850, 195, "RETURN", 2.8, { w: 700 }), phone(842, 239), tx(853, 239, "USB", 2.8, { w: 700 }));
  s.push(phone(887, 185), tx(904, 185, "USB", 3.4, { w: 700 }), box(884, 194, 922, 240, "#0d0d0d", "#4a4a4a", 1, 0.5), box(889, 199, 917, 235, "#1d1d1d", "#050505", 0.6, 0.4));
  s.push(box(884, 246.5, 892, 253.5, "none", INK, 0.4, 0.35), tx(912, 250, "5V ⎓ 2.1A", 2.2, { w: 700 }), ln(901, 256, 901, 270, "#8a8a8a", 0.35), box(896, 278, 906, 283, "#0f2c5e", "none", 0.4));
  s.push(tx(792, 254, "SEND LEVEL", 3.2, { w: 700 }), shade(792, 280, 16), dots(792, 280, 21), tx(774, 303, "MIN", 2.7, { w: 700 }), tx(811, 303, "MAX", 2.7, { w: 700 }));
  s.push(tx(850, 259, "INSERT", 3.2, { w: 700 }));
  s.push(`<path d="M${f(X(894))} ${f(Y(141))}v${f(L(6))}h${f(L(7))}" stroke="${INK}" stroke-width=".4" fill="none"/>`, circ(907.5, 146, 3, "none", INK, 0.4));

  // ---- BEAT FX
  s.push(tx(852, 314, "BEAT FX", 4.6, { w: 700 }));
  s.push(box(773, 323, 929, 602, "#0f0f0f", "#2c2c2c", 1.2, 0.5));
  s.push(box(774.5, 324.5, 927.5, 443, "#090909", "#333", 1, 0.4), box(788, 338, 916, 436, "#000", "#1c1c1c", 0.5, 0.3));
  s.push(`<rect x="${f(X(788))}" y="${f(Y(338))}" width="${f(L(128))}" height="${f(L(98))}" fill="url(#a9-glare)"/>`);
  s.push(ln(776, 447, 926, 447, "#2e2e2e", 0.6), tx(852, 463, "X-PAD", 3.2, { w: 700 }));
  s.push(box(778, 470, 925, 501, "url(#a9-pad)", "#3a3a3a", 0.8, 0.4), `<path d="M${f(X(782))} ${f(Y(476))}H${f(X(921))}" stroke="#2f6cf0" stroke-width=".35" stroke-dasharray=".5 .4"/>`, ln(778, 501.5, 925, 501.5, "#bdbdbd", 0.8));
  for (let i = 1; i < 7; i++) s.push(ln(778 + i * 21, 480, 778 + i * 21, 484, "#6a6a6a", 0.4));
  s.push(ln(834, 522, 866, 522, "#bdbdbd", 0.45), ln(834, 545, 866, 545, "#bdbdbd", 0.45), tx(850, 533.5, "BEAT", 3.2, { w: 700 }));
  s.push(tx(807, 556, "AUTO", 2.8, { w: 700 }), tx(807, 563.5, "/TAP", 2.8, { w: 700 }), tx(893, 556, "QUANTIZE", 2.8, { w: 700 }), tx(893, 564, "— UTILITY", 2.6, { w: 700 }));
  s.push(box(880, 591, 906, 599, "#e8e8e8", "none", 0.3), tx(893, 595, "WAKE UP", 2.2, { w: 700, c: "#111" }));
  s.push(circ(850, 573, 19, "url(#a9-bezel)", "#0a0a0a", 0.4));
  s.push(tx(850, 610, "FX FREQUENCY", 3.4, { w: 700 }));
  s.push(shade(850, 684, 15.6));
  for (const [t, x, y] of [["FLANGER", 849, 655], ["REVERB", 836, 663], ["HELIX", 834, 671.5], ["SPIRAL", 826, 680], ["PING PONG", 826, 689], ["ECHO", 829, 698], ["DELAY", 836, 707]] as [string, number, number][]) s.push(tx(x, y, t, 2.5, { w: 700, a: "end" }));
  for (const [t, x, y] of [["PHASER", 854, 655], ["FILTER", 866, 663], ["TRIPLET FILTER", 873, 671.5], ["TRANS", 875, 680], ["ROLL", 875, 689], ["TRIPLET ROLL", 873, 698], ["MOBIUS", 866, 707]] as [string, number, number][]) s.push(tx(x, y, t, 2.5, { w: 700, a: "start" }));
  for (let i = 0; i < 14; i++) {
    const a = -135 + i * (270 / 13), c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(`<path d="M${f(X(850) + c0 * L(18))} ${f(Y(684) + q0 * L(18))}l${f(c0 * 1.1)} ${f(q0 * 1.1)}" stroke="${INK}" stroke-width=".4"/>`);
  }
  s.push(tx(850, 769, "CH SELECT", 3.4, { w: 700 }));
  s.push(tx(850, 827, "TIME", 3.4, { w: 700 }), shade(850, 852, 17.5));
  s.push(tx(850, 900, "LEVEL/DEPTH", 3.4, { w: 700 }), shade(850, 929, 17), dots(850, 929, 21.5, { top: "line" }), tx(832, 954, "MIN", 2.8, { w: 700 }), tx(870, 954, "MAX", 2.8, { w: 700 }));
  s.push(tx(850, 975, "ON/OFF", 3.4, { w: 700 }), circ(850, 1006, 26, "url(#a9-bezel)", "#050505", 0.5), circ(850, 1006, 23, "#0b0b0b"));
  s.push(tx(822, 1050.5, "PROFESSIONAL MIXER", 2.6, { w: 700 }), tx(886, 1049.5, "DJM-A9", 6.2, { w: 700 }));
  return s.join("");
}
const BG = buildBg();

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "dark" | "grey" | "eq" | "color" | "enc";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string }> = {
  dark: { skirt: "#161616", face: "url(#a9-kd)", ring: "#2c2c2c", teeth: "#000" },
  grey: { skirt: "#3a3a3a", face: "url(#a9-kg)", ring: "#252525", teeth: "#1a1a1a" },
  eq: { skirt: "#151515", face: "url(#a9-kd)", ring: "#e6e6e6", teeth: "#000" },
  color: { skirt: "#141414", face: "url(#a9-spun)", ring: "#3a3a3a", teeth: "#6a6a6a" },
  enc: { skirt: "#161616", face: "url(#a9-kd)", ring: "#2a2a2a", teeth: "#000" },
};
type KnobP = { x: number; y: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Value printed at 12 o'clock (centre detent): the pointer travel is split piecewise-linearly around it, as on the unit. */
  centre?: number };
/** Knurled A9 knob at reference pixel (x, y), body radius r px; the printed scale is part of the panel artwork. */
function Kn({ x, y, r, fin = "dark", centre, ...p }: KnobP) {
  const F = FIN[fin], R = L(r), tr = R * 0.865, teeth = Math.max(14, Math.round((2 * Math.PI * tr) / 1.25));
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
        pointer={fin === "enc" ? "none" : "#f6f6f6"} />
      <circle cx={X(x)} cy={Y(y)} r={tr} fill="none" stroke={F.teeth} strokeWidth={R * 0.2} strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`}
        opacity={dead ? 0.3 : 0.55} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Rectangular key from reference-pixel corners. */
const key = (x0: number, y0: number, x1: number, y1: number) => ({ x: X(x0), y: Y(y0), w: L(x1 - x0), h: L(y1 - y0), rx: 1.1 });
const two = (x0: number, x1: number, a: string, b: string, size: number) => {
  const cx = X((x0 + x1) / 2);
  return [<tspan key="a" x={cx} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={cx} dy={size * 1.1}>{b}</tspan>];
};
const BLUE = { fill: "#0b1426", ring: "#1f4fb0", ringWidth: 0.85, textColor: "#3c7fcf", color: "#1f5be0", litText: "#bfe6ff" };
const ORANGE = { fill: "#2b1a0a", ring: "#ff9f3a", ringWidth: 0.85, textColor: "#ffa640", color: "#ff9a33", litText: "#2a1500" };
const WHITE = { fill: "#38383c", ring: "#e2e2f6", ringWidth: 1.0, textColor: "#f4f4f4", color: "#f2f2ff", litText: "#111111" };
const AMBER = { fill: "#232120", ring: "#4a4a4a", ringWidth: 0.6, textColor: "#e9a82a", color: "#f0b030", litText: "#201400" };
const PLAIN = { fill: "#1e1e1e", ring: "#3c3c3c", ringWidth: 0.6, textColor: "#2f7dff" };

/** Slide switch (2 or 3 positions) at reference-pixel box; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, vertical }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
  value: number; onPick?: (v: number) => void; aria: string; title?: string; vertical?: boolean }) {
  const x = X(x0), y = Y(y0), w = L(x1 - x0), h = L(y1 - y0), n = values.length;
  const idx = Math.max(0, values.indexOf(value));
  const lw = vertical ? w - 1.6 : (w - 1.6) / (n === 2 ? 1.9 : 2.5), lh = vertical ? (h - 1.6) / (n === 2 ? 1.9 : 2.5) : h - 1.6;
  const pos = (k: number) => (vertical ? y + 0.8 + lh / 2 + (k * (h - 1.6 - lh)) / (n - 1) : x + 0.8 + lw / 2 + (k * (w - 1.6 - lw)) / (n - 1));
  const lx = vertical ? x + w / 2 : pos(idx), ly = vertical ? pos(idx) : y + h / 2;
  const live = !!onPick;
  const kd = (e: KeyboardEvent, k: number) => {
    if (!onPick) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(n - 1, idx + 1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, idx - 1) : e.key === " " || e.key === "Enter" ? k : -1;
    if (next >= 0) { onPick(values[next]); e.preventDefault(); }
  };
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live} className={live ? "a9-slide" : "a9-slide dead"}>
      {title && <title>{title}</title>}
      <rect x={x} y={y} width={w} height={h} rx={1} fill="#0a0a0a" stroke="#4c4c4c" strokeWidth={0.5} />
      <rect x={x + 0.7} y={y + 0.7} width={w - 1.4} height={h - 1.4} rx={0.6} fill="#151515" />
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.6} fill="url(#a9-lever)" stroke="#000" strokeWidth={0.3} />
        {vertical ? <path d={`M${lx - lw * 0.32} ${ly}h${lw * 0.64}`} stroke="#111" strokeWidth={0.8} /> : <path d={`M${lx} ${ly - lh * 0.32}v${lh * 0.64}`} stroke="#111" strokeWidth={0.8} />}
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={vertical ? x : pos(k) - (w - 1.6) / n / 2} y={vertical ? pos(k) - (h - 1.6) / n / 2 : y} width={vertical ? w : (w - 1.6) / n} height={vertical ? (h - 1.6) / n : h}
          fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }} onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Small status LED (indicator only). */
const Led = ({ x0, y0, x1, y1, on, blink, color = "#2f8bff", title }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; blink?: boolean; color?: string; title: string }) => (
  <rect x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={0.5} fill={on ? color : "#0d2246"} stroke="#000" strokeWidth={0.3}
    role="img" aria-label={`${title}: ${on ? (blink ? "blinking" : "lit") : "off"}`}>
    <title>{title}</title>
    {on && blink && <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur="1s" repeatCount="indefinite" />}
  </rect>
);
/** Black separators over an SMeter so its segments read like the A9's spaced LEDs. */
const MeterGaps = ({ x0, x1 }: { x0: number; x1: number }) => {
  const y = Y(272), h = L(214), seg = h / 15;
  return <g style={{ pointerEvents: "none" }}>{Array.from({ length: 14 }, (_, i) => <rect key={i} x={X(x0) - 0.1} y={y + (i + 1) * seg - 0.75} width={L(x1 - x0) + 0.2} height={1.5} fill="#050505" />)}</g>;
};


const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
const FX: [string, number, number, number][] = [["SPACE", 4, 0, 0], ["DUB ECHO", 5, 1, 0], ["CRUSH", 1, 0, 1], ["SWEEP", 3, 1, 1], ["NOISE", 2, 0, 2], ["FILTER", 0, 1, 2]];

// --- BEAT FX model (manual "Beat FX types and settings"; engine time unit = beats, REVERB = size 0…1) ----------------
/** Selector positions clockwise from DELAY to MOBIUS: [engine type id, name, TIME range ms, beat list]. */
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_LONG = [...B_STD, 32, 64];   // FLANGER / PHASER / FILTER / MOBIUS reach 64 beats
const B_TRI = [1 / 12, 1 / 6, 1 / 3, 2 / 3, 1, 4 / 3, 2, 8 / 3, 4];
/** MOBIUS: 1/16 … 64 beats and −64 … −1/16 beats (falling cycle); the manual's list has no 3/4. */
const B_MOB = [-64, -32, -16, -8, -4, -2, -1, -1 / 2, -1 / 4, -1 / 8, -1 / 16, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const SEL: [number, string, number, number, number[]][] = [
  [0, "DELAY", 1, 4000, B_STD], [1, "ECHO", 1, 4000, B_STD], [2, "PING PONG", 10, 4000, B_STD], [3, "SPIRAL", 10, 4000, B_STD],
  [15, "HELIX", 10, 4000, B_STD], [4, "REVERB", 0, 0, B_REV], [6, "FLANGER", 10, 32000, B_LONG], [7, "PHASER", 10, 32000, B_LONG],
  [8, "FILTER", 10, 32000, B_LONG], [9, "TRIPLET FILTER", 10, 32000, B_TRI], [10, "TRANS", 10, 16000, B_STD], [11, "ROLL", 10, 4000, B_STD],
  [12, "TRIPLET ROLL", 10, 4000, B_TRI], [16, "MOBIUS", 10, 32000, B_MOB],
];
const REVERB = 4;
const FRAC: Record<string, string> = { "0.0625": "1/16", "0.125": "1/8", "0.25": "1/4", "0.5": "1/2", "0.75": "3/4", "0.0833": "1/12", "0.1667": "1/6", "0.3333": "1/3", "0.6667": "2/3", "1.3333": "4/3", "2.6667": "8/3" };
const beatLabel = (b: number, type: number): string => (b < 0 ? `−${beatLabel(-b, type)}` : type === REVERB ? `${Math.round(b * 100)}` : FRAC[b.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")] ?? FRAC[b.toFixed(4)] ?? `${+b.toFixed(2)}`);

// UTILITY screen items that have an engine equivalent (manual "Utility settings": MIXER SETTINGS / MY SETTINGS; values are the manual's)
type UItem = { name: string; opts?: string[] };   // opts undefined = BALANCE (L128 … R127)
const ATT_STEPS = [-12, -9, -6, -3, 0];
const ATT_OPTS = ["-12dB", "-9dB", "-6dB", "-3dB", "0dB"];
const UMENU: { name: string; items: UItem[] }[] = [
  { name: "MIXER SETTINGS", items: [
    { name: "BALANCE" }, { name: "MASTER OUT PEAK LIMITER", opts: ["OFF", "ON"] }, { name: "MASTER OUT ATT.", opts: ATT_OPTS },
    { name: "MASTER OUT MONO/STEREO", opts: ["MONO", "STEREO"] }, { name: "BOOTH OUT ATT.", opts: ATT_OPTS }, { name: "BOOTH OUT MONO/STEREO", opts: ["MONO", "STEREO"] }] },
  { name: "MY SETTINGS", items: [{ name: "HEADPHONES A MONO SPLIT", opts: ["STEREO", "MONO SPLIT"] }, { name: "BEAT FX QUANTIZE", opts: ["OFF", "ON"] }] },
];
type UState = { lvl: 0 | 1 | 2; menu: number; item: number; pend: number };   // lvl: 0 menu, 1 item, 2 value
const nearestIdx = (list: number[], x: number) => list.reduce((bi, y, k) => (Math.abs(y - x) < Math.abs(list[bi] - x) ? k : bi), 0);
const balLabel = (b: number) => (b < 0 ? `L${-b}` : b === 0 ? "0" : `R${b}`);
const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const CHSEL: [string, number | null][] = [["1", 1], ["2", 2], ["3", 4], ["4", 8], ["MIC", null], ["CF.A", 16], ["CF.B", 32], ["MST", 64]];
const BOOTH = "Booth output: interface outputs 5/6";

export function DjmUnit({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const fx = v("color_fx", 0, 0);
  const split = v("output_mode", 0, 0) === 3;
  const iso = profile.id === 1;
  const clip = Math.max(...(t?.master_peak ?? [0])) >= 0.999;
  const mic = DEAD("microphone input");
  const hpB = DEAD("second headphone output (HEADPHONES B)");
  const mio = DEAD("multi I/O send/return needs external effect hardware");

  // ---- Sound Color FX: pressing the selected key again turns the effect off (COLOR knobs then do nothing)
  const [scOn, setScOn] = useState(true);
  const [stash, setStash] = useState([0, 0, 0, 0]);
  const [centerLock, setCenterLock] = useState(false);
  const locked = useRef([false, false, false, false]);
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
  const turnColor = (c: number, x: number) => {
    const prev = colorOf(c);
    if (centerLock) {
      if (locked.current[c]) return;  // held at centre until the knob is released
      if ((prev < 0 && x >= 0) || (prev > 0 && x <= 0)) { x = 0; locked.current[c] = true; }
    }
    if (scOn) set("color", c, x); else setStash((s) => s.map((y, k) => (k === c ? x : y)));
  };
  const releaseColor = (c: number) => { locked.current[c] = false; };

  // ---- Beat FX
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 1);
  const bTime = v("beat_fx_time", 0, 0.5);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBands = v("beat_fx_bands", 0, 7);
  const bBpmSet = v("beat_fx_bpm", 0, 0);
  const selIdx = Math.max(0, SEL.findIndex((e) => e[0] === bType));
  const [, name, msMin, msMax, beats] = SEL[selIdx];
  const isRev = bType === REVERB;
  const isMob = bType === 16;
  const master = t?.decks?.find((d) => d.is_master && d.playing && d.grid_valid && d.bpm > 0);
  const lastBpm = useRef(120);
  if (master) lastBpm.current = master.bpm;
  const tap = bBpmSet > 0;
  const bpm = tap ? bBpmSet : lastBpm.current;
  const bpmOk = tap || !!master;
  const beatMs = 60000 / bpm;
  const tRef = useRef(t); tRef.current = t;
  const [quant, setQuant] = useState(false);
  const pending = useRef<number | null>(null);
  useEffect(() => () => { if (pending.current) window.clearTimeout(pending.current); }, []);
  // the A9 has no sub-parameter control: the engine's beat FX sub-parameters / wet low-pass stay at the type defaults (X-PAD excepted)
  useEffect(() => {
    if (v("beat_fx_param", 0, -1) !== -1) set("beat_fx_param", 0, -1);
    if (v("beat_fx_shape", 0, -1) !== -1) set("beat_fx_shape", 0, -1);
    if (v("beat_fx_lpf", 0, 0) !== 0) set("beat_fx_lpf", 0, 0);
  }, []);
  const cancelPending = () => { if (pending.current) { window.clearTimeout(pending.current); pending.current = null; } };
  /** ON (with QUANTIZE: on the next beat of the master deck's grid). */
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
    const idx = Math.min(SEL.length - 1, Math.max(0, k));
    const id = SEL[idx][0];
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    set("beat_fx_type", 0, id);
    set("beat_fx_time", 0, timeMem.current[id] ?? (id === REVERB ? 0.5 : 1));
    set("beat_fx_param", 0, -1); set("beat_fx_shape", 0, -1); set("beat_fx_lpf", 0, 0);  // the X-PAD parameter starts from the type's default
  };
  // ---- UTILITY screen: hold QUANTIZE/UTILITY ≥ 0.8 s; BEAT ◀▶ / TIME select, TAP enters / confirms, AUTO/TAP goes back, QUANTIZE closes ----
  const [util, setUtil] = useState<UState | null>(null);
  const qHold = useRef<{ timer: number; used: boolean } | null>(null);
  const utilPad = useRef(false);
  useEffect(() => () => { if (qHold.current) window.clearTimeout(qHold.current.timer); }, []);
  const uCur = (m: number, i: number): number => {
    if (m === 0) {
      if (i === 0) return clampN(Math.round(v("master_balance", 0, 0) * 128), -128, 127);
      if (i === 1) return v("master_limiter", 0, 0) > 0.5 ? 1 : 0;
      if (i === 2) return nearestIdx(ATT_STEPS, v("master_att", 0, 0));
      if (i === 3) return v("master_mono", 0, 0) > 0.5 ? 0 : 1;
      if (i === 4) return nearestIdx(ATT_STEPS, v("booth_att", 0, 0));
      return v("booth_mono", 0, 0) > 0.5 ? 0 : 1;
    }
    return i === 0 ? (split ? 1 : 0) : quant ? 1 : 0;
  };
  const uApply = (m: number, i: number, k: number) => {
    if (m === 0) {
      if (i === 0) set("master_balance", 0, clampN(k / 128, -1, 1));
      else if (i === 1) set("master_limiter", 0, k);
      else if (i === 2) set("master_att", 0, ATT_STEPS[k]);
      else if (i === 3) set("master_mono", 0, k === 0 ? 1 : 0);
      else if (i === 4) set("booth_att", 0, ATT_STEPS[k]);
      else set("booth_mono", 0, k === 0 ? 1 : 0);
      return;
    }
    if (i === 0) set("output_mode", 0, k ? 3 : 0); else setQuant(k === 1);
  };
  const utilMove = (d: number) => setUtil((u) => {
    if (!u) return u;
    const items = UMENU[u.menu].items;
    if (u.lvl === 0) return { ...u, menu: clampN(u.menu + d, 0, UMENU.length - 1) };
    if (u.lvl === 1) return { ...u, item: clampN(u.item + d, 0, items.length - 1) };
    const o = items[u.item].opts;
    return { ...u, pend: o ? clampN(u.pend + d, 0, o.length - 1) : clampN(u.pend + d, -128, 127) };
  });
  /** TIME knob while UTILITY is open: the knob position picks the menu / item / value. */
  const utilKnob = (x: number) => setUtil((u) => {
    if (!u) return u;
    const items = UMENU[u.menu].items;
    if (u.lvl === 0) return { ...u, menu: Math.round(x * (UMENU.length - 1)) };
    if (u.lvl === 1) return { ...u, item: Math.round(x * (items.length - 1)) };
    const o = items[u.item].opts;
    return { ...u, pend: o ? Math.round(x * (o.length - 1)) : Math.round(x * 255) - 128 };
  });
  const utilTap = () => {
    if (!util) return;
    if (util.lvl === 0) setUtil({ ...util, lvl: 1, item: 0 });
    else if (util.lvl === 1) setUtil({ ...util, lvl: 2, pend: uCur(util.menu, util.item) });
    else { uApply(util.menu, util.item, util.pend); setUtil({ ...util, lvl: 1 }); }
  };
  const utilBack = () => { if (util) setUtil(util.lvl === 0 ? null : { ...util, lvl: (util.lvl - 1) as 0 | 1 }); };
  const utilPadAt = (frac: number) => { if (util && util.lvl === 2 && util.menu === 0 && util.item === 0) setUtil({ ...util, pend: clampN(Math.round(frac * 255) - 128, -128, 127) }); };
  const [selPos, setSelPos] = useState<number | null>(null);
  const [tapHeld, setTapHeld] = useState(false);
  const taps = useRef<number[]>([]);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  const onTap = () => {
    if (util) { utilTap(); return; }
    setTapHeld(true);
    const now = performance.now();
    const last = taps.current[taps.current.length - 1];
    taps.current = (last != null && now - last < 2000 ? [...taps.current, now] : [now]).slice(-8);  // a pause > 2 s starts a new count
    if (taps.current.length >= 3) {
      const d = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (d.reduce((a, b) => a + b, 0) / d.length));
      if (!isRev) set("beat_fx_time", 0, 1);  // the beat fraction becomes 1/1
    }
  };
  const step = (dir: 1 | -1) => {
    if (util) { utilMove(dir); return; }
    if (tapHeld) { setBpm(bpm + dir * 0.1); return; }
    const next = dir > 0 ? beats.find((b) => b > bTime + 1e-6) : [...beats].reverse().find((b) => b < bTime - 1e-6);
    if (next != null) set("beat_fx_time", 0, next);
  };
  const curBeat = beats.findIndex((b) => Math.abs(b - bTime) < 1e-4);
  const nearBeat = curBeat >= 0 ? curBeat : beats.reduce((bi, b, i) => (Math.abs(b - bTime) < Math.abs(beats[bi] - bTime) ? i : bi), 0);
  // TIME knob: a rotary encoder; ms on a log scale (REVERB: 1…100 %); with TAP held it sets the BPM
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, 64 * beatMs));
  const msNow = bTime * beatMs;
  // MOBIUS TIME runs from −32000 … −10 ms (left half, falling) through 10 … 32000 ms (right half, rising)
  const logU = (ms: number) => Math.log(Math.min(hi, Math.max(lo, Math.abs(ms))) / lo) / Math.log(hi / lo);
  const timeU = tapHeld ? (bpm - 40) / 260 : isRev ? bTime : isMob ? 0.5 + (bTime < 0 ? -0.5 : 0.5) * logU(msNow) : logU(msNow);
  const onTime = (u: number) => {
    if (util) { utilKnob(u); return; }
    if (tapHeld) { setBpm(40 + u * 260); return; }
    if (isRev) { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (isMob) {
      const sgn = u < 0.5 ? -1 : u > 0.5 ? 1 : bTime < 0 ? -1 : 1;
      set("beat_fx_time", 0, (sgn * lo * (hi / lo) ** (Math.abs(u - 0.5) * 2)) / beatMs);
      return;
    }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  // X-PAD: touch engages the effect at the touched beat value; release restores. REVERB: the pad sets the cut-off of the
  // effect's filter = the engine's wet low-pass (beat_fx_lpf 0 off … 1 = 200 Hz; left = 200 Hz, right = open — the manual does
  // not say which side is which); MOBIUS: the pad sets the oscillator waveform (beat_fx_shape: left third saw up, middle
  // triangle, right third saw down); release returns to default.
  const [pad, setPad] = useState<number | null>(null);
  const padHold = useRef<{ time: number; wasOn: boolean } | null>(null);
  const padRef = useRef<SVGRectElement>(null);
  const padParam = !isRev && !isMob;
  const padAt = (frac: number) => {
    const f0 = Math.min(0.999, Math.max(0, frac));
    setPad(f0);
    if (padParam) set("beat_fx_time", 0, beats[Math.floor(f0 * beats.length)]);
    else if (isRev) set("beat_fx_lpf", 0, 1 - f0);
    else if (isMob) set("beat_fx_shape", 0, f0);
  };
  const padDown = (frac: number) => {
    padHold.current = { time: bTime, wasOn: bOn };
    padAt(frac);
    if (!bOn) engage();
  };
  const padUp = () => {
    const h = padHold.current;
    if (!h) return;
    padHold.current = null;
    setPad(null);
    if (padParam) set("beat_fx_time", 0, h.time);
    else if (isRev) set("beat_fx_lpf", 0, 0);
    else if (isMob) set("beat_fx_shape", 0, -1);
    if (!h.wasOn) disengage();
  };
  const padFrac = (e: React.PointerEvent) => { const r = padRef.current!.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
  const fmtMs = (ms: number) => { const a = Math.abs(ms), t = a >= 100 ? Math.round(a).toString() : a.toFixed(1); return ms < 0 ? `−${t}` : t; };
  const chLed = (bit: number) => ({ on: bTarget === bit, blink: bOn });

  const utilView = util && (() => {
    const mn = UMENU[util.menu], items = mn.items, it = items[util.item];
    const x0 = X(791), w = L(120), rowH = L(14), top = Y(358);
    const valOf = (m: number, i: number) => { const c = uCur(m, i), o = UMENU[m].items[i].opts; return o ? o[c] : balLabel(c); };
    const row = (k: number, name: string, val: string, sel: boolean) => (
      <g key={name}>
        {sel && <rect x={x0} y={top + k * rowH} width={w} height={rowH - 0.6} fill="#f4f4f4" />}
        <Label x={x0 + 1.2} y={top + k * rowH + rowH / 2 + 0.9} size={2.4} weight={700} fill={sel ? "#111" : "#e8e8e8"} anchor="start">{name}</Label>
        {val && <Label x={x0 + w - 1.2} y={top + k * rowH + rowH / 2 + 0.9} size={2.4} weight={700} fill={sel ? "#111" : "#9a9a9a"} anchor="end">{val}</Label>}
      </g>);
    const first = clampN(util.item - 1, 0, Math.max(0, items.length - 4));
    return <>
      <Label x={x0 + 0.6} y={Y(352.5)} size={2.6} weight={800} fill="#f4f4f4" anchor="start">{util.lvl === 0 ? "UTILITY" : mn.name}</Label>
      {util.lvl === 1 && <Label x={x0 + w - 0.6} y={Y(352.5)} size={2.2} weight={600} fill="#9a9a9a" anchor="end">{`${util.item + 1}/${items.length}`}</Label>}
      <rect x={x0} y={Y(355.2)} width={w} height={0.25} fill="#5a5a5a" />
      {util.lvl === 0 && UMENU.map((m, k) => row(k, m.name, "", k === util.menu))}
      {util.lvl === 1 && items.slice(first, first + 4).map((m, k) => row(k, m.name, valOf(util.menu, first + k), first + k === util.item))}
      {util.lvl === 2 && <>
        <Label x={x0 + 0.6} y={Y(366)} size={2.4} weight={700} fill="#e8e8e8" anchor="start">{it.name}</Label>
        <Label x={x0 + w / 2} y={Y(395)} size={6.4} weight={800} fill="#ffffff">{it.opts ? it.opts[util.pend] : balLabel(util.pend)}</Label>
        <Label x={x0 + w / 2} y={Y(425)} size={1.9} weight={600} fill="#9a9a9a">{it.opts ? "BEAT ◀ ▶ / TIME: change   TAP: OK   AUTO/TAP: CANCEL" : "X-PAD / BEAT ◀ ▶ / TIME: change   TAP: OK   AUTO/TAP: CANCEL"}</Label>
      </>}
    </>;
  })();

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- left: USB indicators, mic, phantom / Bluetooth / MIDI */}
      <Led x0={75} y0={241} x1={145} y1={245.5} title={NA("USB audio interface A (the deck audio comes from SUBMOTIF itself)")} />
      <Led x0={176} y0={241} x1={247} y1={245.5} title={NA("USB audio interface B")} />
      <Kn x={110} y={293} r={15.5} fin="grey" aria="Mic 1 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={110} y={348.7} r={15.5} fin="grey" aria="Mic 2 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={110} y={410.7} r={15} aria="Mic EQ hi" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={110} y={464.7} r={15} aria="Mic EQ low" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <SPush cx={X(110)} cy={Y(523)} r={L(8.5)} label="●" size={3.2} fill="#151515" ring="#3a3a3a" ringWidth={0.6} textColor="#ff2b2b" aria="Talkover" {...mic} />
      {[["ECHO", 566], ["PITCH", 610.7], ["MEGA-PHONE", 656]].map(([l, y]) => (
        <SPush key={l} {...key(94.3, y as number, 125.5, (y as number) + 20.5)} {...BLUE} size={2.6} aria={`Mic FX ${l}`} {...mic}
          label={l === "MEGA-PHONE" ? two(94.3, 125.5, "MEGA-", "PHONE", 2.4) : (l as string)} />
      ))}
      <Kn x={110} y={726.7} r={18} aria="Mic FX parameter" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <SPush {...key(94.3, 794, 125.5, 814.5)} {...BLUE} label="ON" size={3} aria="Mic reverb on" {...mic} />
      <Kn x={110} y={856.7} r={18} aria="Mic reverb parameter" value={0} min={0} max={1} def={0} {...mic} />
      <Led x0={105} y0={924} x1={115} y1={931} title={`Mic beat FX indicator — ${NA("microphone input")}`} />
      <SPush cx={X(110)} cy={Y(986)} r={L(13)} label="ON" size={3.2} fill="#0b1322" ring="#2a68ee" ringWidth={1.2} textColor="#4aa8ff" aria="Mic on" {...mic} />

      <SPush {...key(199.5, 287, 231.5, 308)} label="+48V" size={3} fill="#1b0f0f" ring="#e23a3a" ringWidth={0.85} textColor="#ff4b4b" aria="Mic 1 phantom power" {...DEAD("microphone input / phantom power")} />
      <SPush {...key(200, 341.5, 231, 363)} {...PLAIN} label="ᛒ" size={4} aria="Bluetooth pairing" {...DEAD("Bluetooth input")} />
      <SPush {...key(200, 400, 231, 421)} {...PLAIN} label="—" size={4} aria="MIDI on/off" {...DEAD("mixer MIDI output (controller mapping lives in Settings › MIDI)")} />
      <SPush {...key(200, 445, 231, 466)} {...PLAIN} label="►/■" size={2.8} aria="MIDI start/stop" {...DEAD("mixer MIDI clock output")} />

      {/* ---- SOUND COLOR FX: the selected key blinks; pressing it again turns the effect off */}
      <rect x={X(243.5)} y={Y(502.3)} width={L(10)} height={L(5.9)} rx={0.9} fill={centerLock ? "#fafafa" : "#111"} stroke="#000" strokeWidth={0.2}
        role="img" aria-label={`Centre lock indicator: ${centerLock ? "lit" : "off"}`} />
      <Slide x0={200} y0={523} x1={230} y1={540} labels={["OFF", "ON"]} values={[0, 1]} value={centerLock ? 1 : 0} aria="Colour FX centre lock"
        onPick={(x) => setCenterLock(x === 1)} />
      {FX.map(([nm, id, col, row]) => {
        const x0 = col ? 222.3 : 176, y0 = 565 + row * 45.3;
        const sel = scOn && fx === id;
        return (
          <SPush key={nm} {...key(x0, y0, x0 + 31.5, y0 + 21.5)} {...WHITE} size={2.6} lit={sel} blink={sel} aria={`Sound colour ${nm}`}
            label={nm === "DUB ECHO" ? two(x0, x0 + 31.5, "DUB", "ECHO", 2.5) : nm} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (press again to turn Sound Color FX off)` : `Select ${nm}`} />
        );
      })}
      <Kn x={215} y={725} r={16.7} aria="PARAMETER" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3}
        format={(x) => (fx === 3 ? `${Math.round(100 * 100 ** x)} Hz` : `${Math.round(x * 100)}%`)} onChange={(x) => set("color_res", 0, x)} />

      {/* ---- HEADPHONES A (LINK CUE = the Library's track preview, which plays into the cue bus) */}
      {(() => {
        const link = v("preview_db", 0, 0) > -59.5;
        return <SPush {...key(176, 793, 207.5, 814)} {...AMBER} size={2.5} label={two(176, 207.5, "LINK", "CUE", 2.5)} lit={link} aria="Headphones A link cue"
          onClick={() => set("preview_db", 0, link ? -60 : 0)} title="LINK CUE: monitor the Library track preview in the headphones" />;
      })()}
      <SPush {...key(222.3, 793, 254, 814)} {...AMBER} size={2.5} label={two(222.3, 254, "MONO", "SPLIT", 2.5)} lit={split} aria="Mono split"
        onClick={() => set("output_mode", 0, split ? 0 : 3)} title="MONO SPLIT: cue left, master right (unlit = stereo cue)" />
      <Kn x={215} y={856.7} r={16.7} aria="MIX" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <Kn x={215} y={920} r={16.7} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

      {/* ---- channels */}
      {CH.map((cx, c) => {
        const live = c < n;
        const off = DEAD("channel not in use");
        const fx0 = cx - 0.3;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Kn x={cx} y={222} r={13.5} aria={`Channel ${c + 1} input selector`} value={0.5} min={0} max={1} def={0.5} {...DEAD("input selector — the channel plays its deck")} />
            <Kn x={cx} y={286} r={15.4} fin="grey" centre={0} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <Kn key={b.control} x={cx} y={[354.8, 426, 498][i]} r={15.6} fin="eq" centre={0} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(live ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <g onPointerUp={() => releaseColor(c)} onPointerCancel={() => releaseColor(c)} onKeyUp={() => releaseColor(c)}>
              <Kn x={cx - 0.3} y={596} r={21.5} fin="color" aria={`Channel ${c + 1} colour`} value={colorOf(c)} min={-1} max={1} def={0}
                format={(x) => (!scOn ? "Sound Color FX off" : Math.abs(x) < 0.03 ? "centre" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)}
                {...(live ? { onChange: (x: number) => turnColor(c, x) } : off)} />
            </g>
            <SPush {...key(cx - 37.8, 669, cx + 2.2, 688.5)} {...ORANGE} label="CUE" size={3.2} lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SPush {...key(cx + 12.2, 669, cx + 37.2, 688.5)} {...ORANGE} label="CUE" size={3.2} aria={`Channel ${c + 1} cue B`} {...hpB} />
            <Led x0={cx - 22.8} y0={709.5} x1={cx - 11.8} y1={715} {...chLed(1 << c)} title={`Channel ${c + 1} beat FX indicator`} />
            <SMeter x={X(cx - 46.1)} y={Y(272)} w={L(6)} h={L(214)} n={15} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} off="#2a2c2c" colors={MET} />
            <MeterGaps x0={cx - 46.8} x1={cx - 39.4} />
            <SFader x={X(fx0 - 2)} y={Y(777.5)} w={L(4)} h={L(97.5)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={L(46)} caph={L(18)}
              tickSide="none" capFill="url(#a9-fcap)" capLine="#ffffff" slotFill="#030303"
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
            <Slide x0={cx - 15.5} y0={931.5} x1={cx + 16} y1={950} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)}
              aria={`Channel ${c + 1} crossfader assign`} onPick={live ? (x) => set("xf_assign", c, x) : undefined} title={live ? undefined : NA("channel not in use")} />
          </g>
        );
      })}
      <SFader x={X(413)} y={Y(1020.5)} w={L(104)} h={L(4)} horizontal capw={L(21)} caph={L(44)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#a9-xcap)" capLine="#f4f4f4" slotFill="#030303"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* ---- MASTER column */}
      <Kn x={712} y={206} r={17} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <g role="img" aria-label={clip ? "Master clip" : "Master clip indicator"}>
        <rect x={X(700)} y={Y(243)} width={L(25)} height={L(8)} rx={0.5} fill={clip ? "#ff2a1a" : "#2a0606"} stroke="#000" strokeWidth={0.3} />
        <Label x={X(712.5)} y={Y(247) + 0.85} size={2.4} weight={800} fill={clip ? "#ffffff" : "#ff3a30"}>CLIP</Label>
      </g>
      <SMeter x={X(685.7)} y={Y(272)} w={L(6)} h={L(214)} n={15} peak={t?.master_peak?.[0] ?? 0} label="Master level" off="#2a2c2c" colors={MET} />
      <SMeter x={X(732.7)} y={Y(272)} w={L(6)} h={L(214)} n={15} peak={t?.master_peak?.[1] ?? 0} label="Master level right" off="#2a2c2c" colors={MET} />
      <MeterGaps x0={685} x1={692.4} /><MeterGaps x0={732} x1={739.4} />
      <Kn x={712} y={526} r={12} centre={0} aria="Booth EQ hi" value={v("booth_eq_hi", 0, 0)} min={-12} max={6} def={0} format={(x) => `${dbFmt(x)} — ${BOOTH}`} onChange={(x) => set("booth_eq_hi", 0, x)} />
      <Kn x={712} y={569} r={12} centre={0} aria="Booth EQ low" value={v("booth_eq_lo", 0, 0)} min={-12} max={6} def={0} format={(x) => `${dbFmt(x)} — ${BOOTH}`} onChange={(x) => set("booth_eq_lo", 0, x)} />
      <Kn x={712} y={622} r={17} aria="Booth level" value={v("booth_db", 0, 0)} min={-60} max={6} def={0} format={(x) => `${dbFmt(x)} — ${BOOTH}`} onChange={(x) => set("booth_db", 0, x)} />
      {(() => {
        const on = v("master_cue", 0, 0) > 0.5;
        return <SPush {...key(675, 669, 713, 689)} {...ORANGE} label="CUE" size={3.2} lit={on} aria="Master cue A"
          onClick={() => set("master_cue", 0, on ? 0 : 1)} title={`Master CUE A ${on ? "on" : "off"}: monitor the master output in headphones A`} />;
      })()}
      <SPush {...key(724, 669, 749, 689)} {...ORANGE} label="CUE" size={3.2} aria="Master cue B" {...hpB} />
      <Led x0={689} y0={709.5} x1={700} y1={715} {...chLed(64)} title="Master beat FX indicator" />
      <SPush {...key(675, 749, 700, 769.5)} {...AMBER} size={2.4} label={two(675, 700, "LINK", "CUE", 2.4)} aria="Headphones B link cue" {...hpB} />
      <SPush {...key(724, 749, 749, 769.5)} {...AMBER} size={2.4} label={two(724, 749, "MONO", "SPLIT", 2.4)} aria="Headphones B mono split" {...hpB} />
      <Kn x={712} y={806} r={15.6} aria="Headphones B mix" value={0} min={0} max={1} def={0} {...hpB} />
      <Kn x={712} y={858} r={15.6} aria="Headphones B level" value={0} min={0} max={1} def={0} {...hpB} />
      <Slide x0={696} y0={903} x1={728} y1={920} labels={["ISO", "EQ"]} values={[1, 2]} value={iso ? 1 : 2} aria="EQ curve" onPick={(x) => set("eq_profile", 0, x)} />
      <Slide x0={696} y0={946} x1={728} y1={963.5} labels={["slow start", "linear", "fast cut"]} values={[1, 0, 2]} value={v("fader_curve", 0, 0)} aria="Channel fader curve" onPick={(x) => set("fader_curve", 0, x)} />
      <Slide x0={696} y0={990} x1={728} y1={1008} labels={["CUT", "MID", "SMOOTH"]} values={[1, 2, 0]} value={v("xf_curve", 0, 0)} aria="Crossfader curve" onPick={(x) => set("xf_curve", 0, x)} />

      {/* ---- MULTI I/O (external effect hardware) */}
      <Kn x={788} y={216} r={13} aria="Multi I/O send channel" value={0.5} min={0} max={1} def={0.5} {...mio} />
      <Slide x0={843} y0={202} x1={858} y1={224} labels={["RETURN", "USB"]} values={[0, 1]} value={0} aria="Insert source" title={NA("multi I/O send/return needs external effect hardware")} vertical />
      <Kn x={792} y={280} r={16} aria="Multi I/O send level" value={0} min={0} max={1} def={0} {...mio} />
      <SPush cx={X(850)} cy={Y(282)} r={L(13)} label="●" size={5} fill="#141414" ring="#3a3a3a" ringWidth={0.7} textColor="#1f6bff" aria="Multi I/O insert" {...mio} />
      <Led x0={896} y0={278} x1={906} y1={283} title={NA("USB charging port indicator")} />

      {/* ---- BEAT FX screen: QUANTIZE / AUTO-TAP / BPM / effect / beat row / time / X-PAD status */}
      <g role="status" aria-label={util ? `UTILITY ${UMENU[util.menu].name}` : `Beat FX ${name}, ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM, ${isRev ? `${Math.round(bTime * 100)} %` : `${fmtMs(msNow)} ms`}, ${bOn ? "on" : "off"}`} style={{ pointerEvents: "none" }}>
        {util ? utilView : <>
        {quant && <><rect x={X(791)} y={Y(346)} width={L(25)} height={L(8.5)} fill="none" stroke={master ? "#ff4a2a" : "#8a8a8a"} strokeWidth={0.3} />
          <Label x={X(803.5)} y={Y(350.3) + 0.7} size={2.0} weight={700} fill={master ? "#ff4a2a" : "#8a8a8a"}>QUANTIZE</Label></>}
        <rect x={X(819)} y={Y(346)} width={L(16)} height={L(8.5)} fill="#f2f2f2" />
        <Label x={X(827)} y={Y(350.3) + 0.7} size={2.0} weight={800} fill="#111">{tap ? "TAP" : "AUTO"}</Label>
        <Label x={X(897)} y={Y(355)} size={5.4} weight={600} fill="#f4f4f4" anchor="end">{bpm.toFixed(1)}
          {!bpmOk && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur="1s" repeatCount="indefinite" />}</Label>
        <Label x={X(899)} y={Y(355)} size={1.9} weight={600} fill="#9a9a9a" anchor="start">BPM</Label>
        <Label x={X(852)} y={Y(372)} size={4.8} weight={700} fill="#f4f4f4">{name}</Label>
        <rect x={X(798)} y={Y(377)} width={L(105)} height={L(18)} fill="none" stroke="#5a5a5a" strokeWidth={0.3} />
        {[-1, 0, 1].map((d) => {
          const i = nearBeat + d, b = beats[i], x = X(850 + d * 35);
          if (b == null) return null;
          const hl = d === 0 && curBeat >= 0;
          return <g key={d}>{hl && <rect x={x - L(16)} y={Y(378)} width={L(32)} height={L(16)} fill="#f4f4f4" />}
            <Label x={x} y={Y(386) + 1.4} size={3.6} weight={600} fill={hl ? "#111" : "#e8e8e8"}>{beatLabel(b, bType)}</Label></g>;
        })}
        <Label x={X(836)} y={Y(403) + 0.8} size={2.0} weight={600} fill="#9a9a9a" anchor="end">{isRev ? "LEVEL" : "TIME"}</Label>
        <Label x={X(838)} y={Y(403) + 1.2} size={3.4} weight={700} fill="#f4f4f4" anchor="start">{isRev ? `${Math.round(bTime * 100)}` : fmtMs(msNow)}
          <tspan fontSize={2.0} fill="#9a9a9a" fontWeight={600}>{isRev ? " %" : " msec"}</tspan></Label>
        <rect x={X(791)} y={Y(408)} width={L(120)} height={L(7)} fill={pad != null ? "#7a2cff" : "#4a16b8"} />
        <Label x={X(851)} y={Y(411.5) + 0.7} size={2.0} weight={700} fill="#fff">X-PAD</Label>
        {beats.map((_, i) => i > 0 && <rect key={i} x={X(791) + (i * L(120)) / beats.length - 0.1} y={Y(419)} width={0.2} height={L(12)} fill="#3a3a3a" />)}
        {pad != null
          ? <rect x={X(791) + pad * L(120) - 0.6} y={Y(418)} width={1.2} height={L(14)} fill="#ffffff" />
          : padParam && curBeat >= 0 && <rect x={X(791) + (curBeat * L(120)) / beats.length + 0.3} y={Y(424)} width={L(120) / beats.length - 0.6} height={L(3)} fill="#6a6a6a" />}
        </>}
      </g>
      <rect ref={padRef} x={X(778)} y={Y(470)} width={L(147)} height={L(31)} fill="transparent" role="slider" tabIndex={0} aria-label="X-PAD"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((pad ?? 0) * 100)} aria-valuetext={pad != null ? (padParam ? `touched: ${beatLabel(beats[Math.floor(pad * beats.length)], bType)}` : isRev ? `touched: filter ${Math.round(pad * 100)} %` : "touched") : "released"}
        style={{ cursor: "pointer", touchAction: "none", outline: "none" }}
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } if (util) { utilPad.current = true; utilPadAt(padFrac(e)); return; } padDown(padFrac(e)); }}
        onPointerMove={(e) => { if (utilPad.current) utilPadAt(padFrac(e)); else if (padHold.current) padAt(padFrac(e)); }}
        onPointerUp={() => { if (utilPad.current) utilPad.current = false; else padUp(); }} onPointerCancel={() => { if (utilPad.current) utilPad.current = false; else padUp(); }}
        onKeyDown={(e) => {
          if (util) return;
          if ((e.key === " " || e.key === "Enter") && !e.repeat && !padHold.current) { padDown((nearBeat + 0.5) / beats.length); e.preventDefault(); }
          if (padHold.current && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { padAt((pad ?? 0) + (e.key === "ArrowRight" ? 1 : -1) / beats.length); e.preventDefault(); }
        }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") padUp(); }}>
        <title>X-PAD: touch to turn the effect on at that beat value, release to turn it off{util ? " (UTILITY open: the pad sets BALANCE while it is being edited)" : padParam ? "" : isRev ? " (REVERB: the pad sets the filter cut-off — wet low-pass, left 200 Hz … right open; the manual does not give the direction)" : " (MOBIUS: the pad sets the oscillator waveform — left saw up, middle triangle, right saw down)"}</title>
      </rect>
      <SPush {...key(795, 525, 832, 542)} fill="#141414" ring="#4a4a4a" ringWidth={0.6} textColor="#eeeeee" label="◀" size={3.4} aria="Beat FX beat left" onClick={() => step(-1)}
        title={tapHeld ? "BPM −0.1" : "Shorter beat value"} />
      <SPush {...key(870, 525, 906, 542)} fill="#141414" ring="#4a4a4a" ringWidth={0.6} textColor="#eeeeee" label="▶" size={3.4} aria="Beat FX beat right" onClick={() => step(1)}
        title={tapHeld ? "BPM +0.1" : "Longer beat value"} />
      <SPush cx={X(807)} cy={Y(578)} r={L(8.5)} label="" fill="#121212" ring="#3c3c3c" ringWidth={0.7} aria="Beat FX auto/tap"
        onClick={() => { if (util) { utilBack(); return; } if (tap) set("beat_fx_bpm", 0, 0); else setBpm(bpm); }} title={`BPM mode: ${tap ? "TAP (press for AUTO)" : "AUTO from the master deck (press for TAP)"}`} />
      <SPush cx={X(850)} cy={Y(573)} r={L(14)} label="TAP" size={3.4} fill="#1a1518" ring="#22e322" ringWidth={1.1} textColor="#22e322" color="#22e322" lit={tapHeld} aria="Beat FX tap"
        onDown={onTap} onUp={() => setTapHeld(false)} title="TAP: tap 3+ times in time to set the BPM (beat → 1/1); hold and turn TIME or press BEAT ◀ ▶ to adjust" />
      <SPush cx={X(892)} cy={Y(578)} r={L(8.5)} label="●" size={3.2} fill="#121212" ring="#3c3c3c" ringWidth={0.7} textColor="#4a1a1a" color="#141414" litText="#ff3a3a" aria="Beat FX quantize"
        lit={quant}
        onDown={() => { qHold.current = { used: false, timer: window.setTimeout(() => { if (qHold.current) { qHold.current.used = true; setUtil({ lvl: 0, menu: 0, item: 0, pend: 0 }); } }, 800) }; }}
        onUp={() => { const h = qHold.current; qHold.current = null; if (!h) return; window.clearTimeout(h.timer); if (h.used) return; if (util) setUtil(null); else setQuant((q) => !q); }}
        title={`QUANTIZE ${quant ? "on" : "off"}: ON / X-PAD engage on the next beat of the master deck's grid. Hold (≥ 0.8 s) = UTILITY screen; press while it is open = close it`} />
      {["LOW", "MID", "HI"].map((l, i) => {
        const bit = 1 << i, onB = (bBands & bit) !== 0;
        return <SPush key={l} {...key(792 + i * 43, 617, 823 + i * 43, 637.5)} {...BLUE} label={l} size={3} lit={onB} aria={`FX frequency ${l}`}
          onClick={() => { const nb = bBands ^ bit; if (nb) set("beat_fx_bands", 0, nb); }} title={`FX FREQUENCY ${l}: ${onB ? "on" : "off"} (at least one band stays on)`} />;
      })}
      <g onPointerUp={() => setSelPos(null)} onPointerCancel={() => setSelPos(null)}
        onKeyDownCapture={(e) => {
          const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
          if (d) { pickType(selIdx + d); e.stopPropagation(); e.preventDefault(); }
        }}>
        <Kn x={850} y={684} r={15.6} aria="Beat FX select" value={selPos ?? selIdx} min={0} max={SEL.length - 1} def={selIdx}
          format={(x) => SEL[Math.round(x)][1]} onChange={(x) => { setSelPos(x); pickType(Math.round(x)); }} />
      </g>
      {CHSEL.map(([l, bit], i) => {
        const x0 = 785.5 + (i % 4) * 35.4, y0 = i < 4 ? 742 : 782;
        return <SPush key={l} {...key(x0, y0, x0 + 23, y0 + 14.5)} {...BLUE} label={l} size={2.6} aria={`Beat FX channel select ${l}`} lit={bit != null && bTarget === bit}
          {...(bit == null ? DEAD("microphone input") : { onClick: () => set("beat_fx_target", 0, bit) })} />;
      })}
      <Kn x={850} y={852} r={17.5} fin="enc" aria="Beat FX time" value={Math.min(1, Math.max(0, timeU))} min={0} max={1} def={Math.min(1, Math.max(0, timeU))}
        format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : isRev ? `${Math.round(bTime * 100)} %` : `${fmtMs(msNow)} ms`)} onChange={onTime} />
      <Kn x={850} y={929} r={17} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
      <SPush cx={X(850)} cy={Y(1006)} r={L(20)} label="" fill="#1b2c55" color="url(#a9-onoff)" ring="#101010" ringWidth={1.2} lit={bOn} blink={bOn} aria="Beat FX on/off"
        onClick={() => (bOn ? disengage() : engage())} title={`Beat FX ${bOn ? "on (blinking) — press to turn off" : "off — press to turn on"}`} />
    </Unit>
  );
}
