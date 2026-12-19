// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale X1850 PRIME top panel (311 × 434.3 mm: the
// top plate; the spec sheet's 445 mm depth includes the rear connectors). Every position below is measured in pixels on
// the official top-down product image (X1850-features-topK.png, panel spans x 309…965, y 66…982) and converted with
// X()/Y()/L(); the user guide's "Top Panel" drawing confirmed the layout.
// Behaviour follows the X1850 PRIME User Guide v1.1 (behaviour table: VALIDATION/RESULTS/skins/lic-x1850.md): BPM FX module
// (FX SELECT with the guide's effects except SENDRTN incl. BIT CRUSH / REVROLL / BEATBREAK / SCRATCH / PUMPER / ECHO HOLD,
// FX TIME/PARAMETER with beat/ms modes, TAP/-AUTO per FX CHANNEL ASSIGN position, Engine Connect tempo, QUANTIZE, INSTANT
// touch strip, FX FREQUENCY, FX AMOUNT, FX CHANNEL ASSIGN, the two OLED displays, the Utility menu's Beat Break Edit),
// Sweep FX (one type for all channels, lit key cancels; GATE = the engine's TIME GATER), per-channel filters + FILTER on/off,
// contours, fader / crossfader start, split cue, booth, pan.
// Hardware the app does not have (microphones, USB audio, input selectors, MIDI out, external send/return) is drawn
// disabled with the reason.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, errText } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { dbFmt, NA, type MixerProps } from "./common";

// --- reference-pixel → millimetre mapping -------------------------------------------------------------------------
const K = 311 / 656;                         // mm per reference pixel (panel width 311 mm = 656 px)
const X = (p: number) => (p - 309) * K;
const Y = (p: number) => (p - 66) * K;
const L = (p: number) => p * K;
const W = 311, H = +(916 * K).toFixed(1);   // 434.3 mm
const CH = [458, 532.7, 607.3, 682];         // channel centre lines (px)
const XL = 359.5;                            // left column (microphone / sweep FX / headphones)
const XM = 777.5;                            // master column
const XS = 892.5;                            // FX column (display / FX SELECT / channel assign)
const XF = 860.5;                            // FX column, left half (TIME, TAP, FREQUENCY, ON/OFF)

// --- finish ---------------------------------------------------------------------------------------------------------
const INK = "#f0f0f0";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

// --- static artwork ---------------------------------------------------------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
/** Legend centred (vertically) on reference pixel (x, y); size in mm. */
const tx = (x: number, y: number, s: string, size = 2.9, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y) + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.ls != null ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.4) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const dot = (x: number, y: number, r = 0.42, c = INK) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${r}" fill="${c}"/>`;
const screw = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), r = L(6.5);
  let hex = "";
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; hex += `${i ? "L" : "M"}${f(cx + Math.cos(a) * r * 0.45)} ${f(cy + Math.sin(a) * r * 0.45)}`; }
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r + 0.5)}" fill="#050505"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#x18-screw)" stroke="#4a4a4a" stroke-width=".3"/>`
    + `<path d="${hex}Z" fill="#060606" stroke="#3a3a3a" stroke-width=".2"/>`;
};
/** Printed knob scale: dots on radius R px at the given angles (12 o'clock = 0); the 12 o'clock dot is bigger. */
const dots = (x: number, y: number, R: number, angles: number[], big = true) => {
  const cx = X(x), cy = Y(y), r = L(R);
  return angles.map((a) => `<circle cx="${f(cx + Math.cos(rad(a)) * r)}" cy="${f(cy + Math.sin(rad(a)) * r)}" r="${a === 0 && big ? 0.62 : 0.42}" fill="${INK}"/>`).join("");
};
const A11 = Array.from({ length: 11 }, (_, i) => -150 + i * 30);  // −150 … +150, every 30°
const A9 = Array.from({ length: 9 }, (_, i) => -120 + i * 30);    // −120 … +120
const shade = (x: number, y: number, r: number) =>
  `<circle cx="${f(X(x) + L(r) * 0.1)}" cy="${f(Y(y) + L(r) * 0.22)}" r="${f(L(r) * 1.28)}" fill="url(#x18-shadow)"/>`;
const arcPath = (x: number, y: number, R: number, a0: number, a1: number) => {
  const cx = X(x), cy = Y(y), r = L(R);
  const p = (a: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  return `M${p(a0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
/** White crescent printed round each FILTER knob (open at the bottom, widening towards LPF / HPF). */
const crescent = (x: number, y: number) => {
  const cx = X(x), cy = Y(y), ro = L(24.5);
  const pt = (a: number, r: number) => `${f(cx + Math.cos(rad(a)) * r)} ${f(cy + Math.sin(rad(a)) * r)}`;
  const ri = (a: number) => L(24.5 - 1.3 - 2.2 * (Math.abs(a) / 140) ** 3);
  let d = `M${pt(-140, ro)}A${f(ro)} ${f(ro)} 0 1 1 ${pt(140, ro)}`;
  for (let a = 140; a >= -140; a -= 10) d += `L${pt(a, ri(a))}`;
  return `<path d="${d}Z" fill="#f4f4f4"/>`;
};
/** Vertical-lever slide switch body (the live lever is drawn by <Lev>). */
const switchBox = (x: number, y: number, w: number, h: number) =>
  box(x - w / 2 - 2, y - h / 2 - 2, x + w / 2 + 2, y + h / 2 + 2, "#0e0e0e", "#2c2c2c", 0.8, 0.3) + box(x - w / 2, y - h / 2, x + w / 2, y + h / 2, "#050505", "#1c1c1c", 0.6, 0.3);
const glyphSmooth = (x: number, y: number) => {   // crossfader contour: smooth (crossing curves)
  const a = X(x - 7), b = X(x + 7), t = Y(y - 3.5), u = Y(y + 3.5);
  return `<path d="M${f(a)} ${f(t)}Q${f(X(x))} ${f(u + 1.2)} ${f(b)} ${f(t)}M${f(a)} ${f(u)}Q${f(X(x))} ${f(t - 1.2)} ${f(b)} ${f(u)}" stroke="${INK}" stroke-width=".45" fill="none"/>`;
};
const glyphCut = (x: number, y: number) => {      // crossfader contour: sharp cut
  const a = X(x - 6), b = X(x + 6), t = Y(y - 3.5), u = Y(y + 3.5);
  return `<path d="M${f(a)} ${f(u)}V${f(t)}H${f(b)}V${f(u)}" stroke="${INK}" stroke-width=".45" fill="none"/>`;
};
const glyphCurve = (x: number, y: number, late: boolean) => {  // channel fader contour (late / early rise)
  const a = X(x - 8), b = X(x + 8), t = Y(y - 4), u = Y(y + 4);
  return late ? `<path d="M${f(a)} ${f(u)}H${f(X(x))}L${f(b)} ${f(t)}" stroke="${INK}" stroke-width=".45" fill="none"/>`
    : `<path d="M${f(a)} ${f(u)}L${f(X(x))} ${f(t)}H${f(b)}" stroke="${INK}" stroke-width=".45" fill="none"/>`;
};

const DEFS = `<defs>
<linearGradient id="x18-base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1d1d1d"/><stop offset="1" stop-color="#171717"/></linearGradient>
<radialGradient id="x18-glare" cx="50%" cy="50%" r="50%"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".3" stop-color="#fff" stop-opacity=".45"/><stop offset=".65" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="x18-gloss" cx="50%" cy="50%" r="50%"><stop stop-color="#fff" stop-opacity=".36"/><stop offset=".45" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="x18-black" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0b0c0e"/><stop offset="1" stop-color="#08090b"/></linearGradient>
<radialGradient id="x18-shadow"><stop offset=".55" stop-color="#000" stop-opacity=".65"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="x18-kb" cx="40%" cy="30%" r="75%"><stop stop-color="#3c3c3c"/><stop offset=".55" stop-color="#1c1c1c"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient>
<radialGradient id="x18-kg" cx="40%" cy="30%" r="78%"><stop stop-color="#b4b4b4"/><stop offset=".6" stop-color="#8c8c8c"/><stop offset="1" stop-color="#5c5c5c"/></radialGradient>
<linearGradient id="x18-silver" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f2f2f2"/><stop offset=".45" stop-color="#b8b8b8"/><stop offset=".75" stop-color="#7a7a7a"/><stop offset="1" stop-color="#b0b0b0"/></linearGradient>
<radialGradient id="x18-screw" cx="38%" cy="32%" r="70%"><stop stop-color="#3a3a3a"/><stop offset="1" stop-color="#0e0e0e"/></radialGradient>
<linearGradient id="x18-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".12" stop-color="#1c1c1c"/><stop offset=".36" stop-color="#2a2a2a"/><stop offset=".42" stop-color="#d0d0d0"/><stop offset=".58" stop-color="#9a9a9a"/><stop offset=".64" stop-color="#2a2a2a"/><stop offset=".88" stop-color="#141414"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="x18-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#101010"/><stop offset=".3" stop-color="#3a3a3a"/><stop offset=".45" stop-color="#cfcfcf"/><stop offset=".6" stop-color="#6a6a6a"/><stop offset="1" stop-color="#101010"/></linearGradient>
<radialGradient id="x18-blue" cx="45%" cy="40%" r="62%"><stop stop-color="#d4f2ff"/><stop offset=".45" stop-color="#5cc8ff"/><stop offset=".85" stop-color="#1a7ad8"/><stop offset="1" stop-color="#2a3ab0"/></radialGradient>
<radialGradient id="x18-blueoff" cx="45%" cy="40%" r="62%"><stop stop-color="#1c3448"/><stop offset="1" stop-color="#0a1624"/></radialGradient>
<linearGradient id="x18-strip" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#262626"/><stop offset=".5" stop-color="#303030"/><stop offset="1" stop-color="#202020"/></linearGradient>
<linearGradient id="x18-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3a"/><stop offset=".5" stop-color="#161616"/><stop offset="1" stop-color="#2a2a2a"/></linearGradient>
<clipPath id="x18-clip"><rect width="${W}" height="${H}" rx="1.5"/></clipPath>
</defs>`;

function buildBg(): string {
  const s: string[] = [DEFS];
  // plate, top strip, glossy FX panel, front lip
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="1.5" fill="url(#x18-base)" stroke="#050505" stroke-width=".6"/>`);
  s.push(`<g clip-path="url(#x18-clip)"><ellipse cx="${f(X(335))}" cy="${f(Y(160))}" rx="${f(L(300))}" ry="${f(L(520))}" fill="url(#x18-glare)"/></g>`);
  s.push(`<path d="M0 ${f(Y(100))}H${W}" stroke="#040404" stroke-width=".7"/><path d="M0 ${f(Y(100) + 0.5)}H${W}" stroke="#3a3a3a" stroke-width=".25"/>`);
  s.push(box(818.5, 100.5, 960, 951, "url(#x18-black)", "none", 0.3));
  s.push(`<g clip-path="url(#x18-clip)"><ellipse cx="${f(X(830))}" cy="${f(Y(112))}" rx="${f(L(120))}" ry="${f(L(150))}" fill="url(#x18-gloss)"/></g>`);
  s.push(`<rect x=".3" y="${f(Y(951))}" width="${W - 0.6}" height="${f(H - Y(951) - 0.3)}" fill="#252525"/><path d="M0 ${f(Y(951))}H${W}" stroke="#050505" stroke-width=".6"/>`);
  s.push(`<path d="M.6 ${f(H - 0.6)}H${W - 0.6}" stroke="#4a4a4a" stroke-width=".5"/><path d="M.5 .4H${W - 0.5}" stroke="#5a5a5a" stroke-width=".4"/>`);
  for (const [x, y] of [[327.5, 87], [687, 87], [950, 87], [327.5, 125], [950, 124.5], [496, 116], [645, 116], [327, 488], [645, 530], [950.5, 529], [327.5, 923], [392.5, 923],
    [777.5, 923], [950.5, 923], [327.5, 965], [637.5, 965], [950.5, 965]]) s.push(screw(x, y));

  // ---- MICROPHONE
  s.push(tx(XL, 113, "MICROPHONE", 2.7));
  s.push(circ(XL, 157.5, 25, "#0a0a0a", "#2e2e2e", 0.5), circ(XL, 157.5, 21, "url(#x18-bezel)", "#080808", 0.4), circ(XL, 157.5, 17, "#101010", "#3c3c3c", 0.4));
  s.push(`<path d="M${f(X(XL - 7))} ${f(Y(155))}h${f(L(14))}v${f(L(5))}h${f(-L(14))}ZM${f(X(XL - 2.5))} ${f(Y(146))}h${f(L(5))}v${f(L(22))}h${f(-L(5))}Z" fill="#000"/>`);
  for (const [dx, dy] of [[-9, -5], [9, -5], [0, 10]]) s.push(circ(XL + dx, 157.5 + dy, 2.2, "#000"));
  s.push(tx(XL, 191, "MIC 1", 2.7));
  for (const [y, n] of [[209.5, "MIC 1"], [283, "MIC 2"]] as [number, string][]) {
    const ky = y + 23.5 + (n === "MIC 2" ? 1.5 : 0);
    s.push(tx(342, y, n, 2.7), shade(342, ky, 14), dots(342, ky, 20, A9), tx(351.5, y + 7.5, "o", 2.5, { w: 500 }));
    s.push(tx(330, ky + 23.5, "−∞", 2.5, { w: 500 }), tx(356, ky + 23.5, "+20", 2.5, { w: 500 }), tx(342, ky + 30.5, "LEVEL", 2.85));
  }
  s.push(tx(382.5, 250, "MIC 1", 2.7), tx(382.5, 287, "MIC 2", 2.7), tx(382.5, 323, "TALK", 2.5), tx(382.5, 328.5, "OVER", 2.5));
  for (const [y, n] of [[381, "HIGH"], [456, "LOW"]] as [number, string][]) {
    s.push(shade(358, y, 13), dots(358, y, 19, A9), tx(349.5, y + 22, "−15", 2.5, { w: 500 }), tx(370.5, y + 22, "+15", 2.5, { w: 500 }), tx(358, y + 28.5, n, 2.85));
  }
  s.push(ln(336, 491, 382.5, 491, "#5a5a5a", 0.5));

  // ---- FILTER / SWEEP FX keys
  s.push(`<path d="M${f(X(338))} ${f(Y(532.5))}H${f(X(319.5) + 1)}Q${f(X(319.5))} ${f(Y(532.5))} ${f(X(319.5))} ${f(Y(532.5) + 1)}V${f(Y(621) - 1)}Q${f(X(319.5))} ${f(Y(621))} ${f(X(319.5) + 1)} ${f(Y(621))}H${f(X(400) - 1)}Q${f(X(400))} ${f(Y(621))} ${f(X(400))} ${f(Y(621) - 1)}V${f(Y(532.5) + 1)}Q${f(X(400))} ${f(Y(532.5))} ${f(X(400) - 1)} ${f(Y(532.5))}H${f(X(382))}" stroke="${INK}" stroke-width=".4" fill="none"/>`);
  s.push(tx(XL + 0.5, 532.5, "SWEEP FX", 2.7), ln(400, 594.5, 424.5, 594.5));
  s.push(tx(338, 569, "DUB", 2.6), tx(338, 575, "ECHO", 2.6), tx(380, 569, "NOISE", 2.6), tx(338, 611, "WASH", 2.6), tx(338, 617, "OUT", 2.6), tx(380, 611, "GATE", 2.6));

  // ---- HEADPHONES
  s.push(tx(XL, 634, "HEADPHONES", 2.6), switchBox(XL, 648, 17, 13), tx(337.5, 648.5, "OFF", 2.6), tx(378, 648.5, "ON", 2.6), tx(XL, 664, "SPLIT CUE", 2.6));
  s.push(shade(357, 712.5, 13), dots(357, 712.5, 19.5, A9), tx(346, 733, "CUE", 2.5, { w: 500 }), tx(377.5, 733, "MASTER", 2.5, { w: 500 }), tx(357, 739.5, "CUE MIX", 2.85));
  s.push(shade(357, 786, 13), dots(357, 786, 19.5, A9), tx(344, 806, "−∞", 2.5, { w: 500 }), tx(373, 806, "+10", 2.5, { w: 500 }), tx(357, 812.5, "LEVEL", 2.85));
  // headphone icon + jacks
  s.push(`<path d="${arcPath(XL, 856, 5, -100, 100)}" stroke="${INK}" stroke-width=".55" fill="none"/>`, box(XL - 6, 855, XL - 3.5, 860, INK, "none", 0.3), box(XL + 3.5, 855, XL + 6, 860, INK, "none", 0.3));
  s.push(circ(XL, 881, 12, "#0c0c0c", "#8a8a8a", 0.6), circ(XL, 881, 9.5, "#1a1a1a", "#3a3a3a", 0.4), circ(XL, 881, 6.5, "#000"));
  s.push(circ(XL, 923, 7, "#0c0c0c", "#6a6a6a", 0.45), circ(XL, 923, 4, "#000"));

  // ---- channels
  s.push(box(424, 669, 717, 695, "#07080a", "none", 0.6));
  CH.forEach((cx, c) => {
    // USB 1/2 switch, input selector legends
    s.push(switchBox(cx + 0.5, 116, 17, 13), tx(cx - 12.5, 116, "USB 1", 2.5, { w: 500, a: "end" }), tx(cx + 13.5, 116, "USB 2", 2.5, { w: 500, a: "start" }));
    // input positions DIGITAL −60°, LINE −30°, PHONO 0°, USB +30°, DVS +60° (dots on r 23 px) and their legends
    for (const a of [-60, -30, 0, 30, 60]) s.push(dot(cx + Math.sin((a * Math.PI) / 180) * 23, 159.5 - Math.cos((a * Math.PI) / 180) * 23, 0.42));
    s.push(tx(cx - 22, 145.5, "DIGITAL", 2.3, { w: 500, a: "end" }), tx(cx - 12.5, 137, "LINE", 2.5, { w: 500, a: "end" }), tx(cx, 131.5, "PHONO", 2.5, { w: 500 }),
      tx(cx + 20.5, 145.5, "DVS", 2.3, { w: 500, a: "start" }));
    { const ux = X(cx + 16), uy = Y(137);
      s.push(`<path d="M${f(ux - 2)} ${f(uy)}h${f(4.2)}M${f(ux - 0.4)} ${f(uy)}l1 -1h1.2M${f(ux + 0.3)} ${f(uy)}l.9 .9h1.1" stroke="${INK}" stroke-width=".3" fill="none"/><circle cx="${f(ux - 2.2)}" cy="${f(uy)}" r=".45" fill="${INK}"/>`); }
    s.push(shade(cx, 159.5, 19), tx(cx, 187.5, "INPUT", 3.2), tx(cx, 195.5, "SELECT", 3.2));
    // level
    s.push(shade(cx, 233, 15), dots(cx, 233, 22.5, A11.slice(1, 10)), tx(cx - 12, 256, "MIN", 2.5, { w: 500 }), tx(cx + 14.5, 256, "MAX", 2.5, { w: 500 }), tx(cx, 263, "LEVEL", 3.15));
    // EQ
    ([[305, "HIGH", "+10"], [381, "MID", "+10"], [456, "LOW", "+6"]] as [number, string, string][]).forEach(([y, n, top]) => {
      s.push(shade(cx, y, 15), dots(cx, y, 20.5, A9), tx(cx - 12, y + 22.5, "−∞", 2.5, { w: 500 }), tx(cx + 14, y + 22.5, top, 2.3, { w: 500 }), tx(cx, y + 29, n, 3.15));
    });
    s.push(circ(cx, 344.5, 3.2, "#0c0c0c", "#2a2a2a", 0.3));
    // meter strip + scale
    s.push(box(cx - 36.5, 220, cx - 23.5, 490, "#0c0c0c", "#2e2e2e", 0.5, 0.3));
    ["PK", "+10", "+6", "+3", "0", "-1", "-2", "-4", "-6", "-8", "-10", "-12", "-16", "-20", "-25", "-30", "-40"].forEach((v, i) =>
      s.push(tx(cx - 44, 234 + i * 15.25, v, 2.3, { w: 500, c: "#d8d8d8" })));
    s.push(tx(cx - 44, 488, "dB", 2.3, { w: 500, c: "#d8d8d8" }));
    // filter
    s.push(tx(cx, 503, "FILTER", 3.15), crescent(cx, 531), shade(cx, 531, 18), tx(cx - 19, 554, "LPF", 2.5, { w: 500 }), tx(cx + 17, 554, "HPF", 2.5, { w: 500 }));
    // sweep
    s.push(shade(cx, 594, 17), dots(cx, 594, 21.5, A11), tx(cx, 622, "SWEEP FX", 3.15));
    // cue rim, BPM FX row, number
    s.push(box(cx - 18, 636, cx + 18, 654, "#101010", "#2a2a2a", 0.9, 0.35));
    s.push(tx(cx, 674.5, "BPM FX", 2.45), tx(cx, 705, String(c + 1), 4.6, { w: 800 }));
    // fader scale + slot
    const fx = cx + 1.25;
    for (let i = 0; i <= 10; i++) {
      const y = 728 + i * 9.65, w = i === 0 || i === 5 || i === 10 ? 0.75 : 0.55;
      s.push(ln(fx - 24, y, fx - 4, y, "#e8e8e8", w), ln(fx + 4, y, fx + 24, y, "#e8e8e8", w));
    }
    s.push(box(fx - 3.2, 716, fx + 3.2, 836.5, "#000", "#262626", 1.2, 0.3));
    // crossfader assign
    s.push(tx(cx + 0.5, 852, "THRU", 2.45, { w: 500 }), tx(cx - 9.5, 857.5, "A", 2.5, { w: 600 }), tx(cx + 11, 857.5, "B", 2.5, { w: 600 }));
    for (const d of [-4, 0.5, 5]) s.push(dot(cx + d, 857.5, 0.3));
    s.push(switchBox(cx + 1, 869.5, 20, 13));
  });
  // sweep knob bracket (bottom line broken by the four SWEEP FX legends)
  const sx0 = 424.5, sx1 = 717.5, sy0 = 564, sy1 = 622, rr = 1.2;
  s.push(`<path d="M${f(X(CH[0] - 20))} ${f(Y(sy1))}H${f(X(sx0) + rr)}Q${f(X(sx0))} ${f(Y(sy1))} ${f(X(sx0))} ${f(Y(sy1) - rr)}V${f(Y(sy0) + rr)}Q${f(X(sx0))} ${f(Y(sy0))} ${f(X(sx0) + rr)} ${f(Y(sy0))}H${f(X(sx1) - rr)}Q${f(X(sx1))} ${f(Y(sy0))} ${f(X(sx1))} ${f(Y(sy0) + rr)}V${f(Y(sy1) - rr)}Q${f(X(sx1))} ${f(Y(sy1))} ${f(X(sx1) - rr)} ${f(Y(sy1))}H${f(X(CH[3] + 20))}" stroke="${INK}" stroke-width=".4" fill="none"/>`);
  for (let c = 0; c < 3; c++) s.push(ln(CH[c] + 20, 622, CH[c + 1] - 20, 622, INK, 0.4));
  // crossfader panel
  s.push(box(406.5, 895, 734, 950, "#1c1c1c", "#2c2c2c", 0.8, 0.4));
  for (const x of [420, 721]) s.push(circ(x, 923, 5, "#141414", "#3a3a3a", 0.35), `<path d="M${f(X(x - 3))} ${f(Y(923))}h${f(L(6))}M${f(X(x))} ${f(Y(920))}v${f(L(6))}" stroke="#3a3a3a" stroke-width=".35"/>`);
  s.push(tx(449, 923, "A", 2.85), tx(691, 923, "B", 2.85), tx(437, 945, "FLEX FADER", 2.5));
  s.push(box(511, 920, 630, 926, "#000", "#1a1a1a", 0.4, 0.3));
  for (const x of [523.75, 533, 542.5, 552, 589.5, 599, 608.5, 618]) s.push(ln(x, 900, x, 918, "#ececec", 0.6), ln(x, 928, x, 947, "#ececec", 0.6));

  // ---- MASTER column
  s.push(switchBox(XM, 116, 17, 13), tx(765, 116, "STEREO", 2.5, { w: 500, a: "end" }), tx(790, 116, "MONO", 2.5, { w: 500, a: "start" }));
  s.push(tx(XM, 135, "MASTER", 3.15), shade(XM, 158, 15), dots(XM, 158, 20.5, A9.filter((a) => a !== 30)), tx(787.5, 141.5, "o", 2.5, { w: 500 }), tx(764.5, 182, "−∞", 2.5, { w: 500 }), tx(791, 182, "+10", 2.5, { w: 500 }));
  s.push(tx(XM, 208, "PAN", 3.15), shade(XM, 233, 15), dots(XM, 233, 20.5, A9), tx(765, 256, "L", 2.85), tx(790.5, 256, "R", 2.85));
  for (const x of [763.75, 791.75]) s.push(box(x - 6.5, 267, x + 6.5, 490, "#0c0c0c", "#2e2e2e", 0.5, 0.3));
  ["PK", "+10", "+6", "0", "-1", "-2", "-4", "-6", "-8", "-10", "-15", "-20", "-30", "-40"].forEach((v, i) => s.push(tx(749, 279 + i * 15.25, v, 2.3, { w: 500, c: "#d8d8d8" })));
  s.push(tx(749, 488, "dB", 2.3, { w: 500, c: "#d8d8d8" }));
  s.push(shade(XM, 531, 15), dots(XM, 531, 22, A9.filter((a) => a !== 30)), tx(789, 512, "o", 2.5, { w: 500 }), tx(764, 556, "−∞", 2.5, { w: 500 }), tx(792.5, 556, "+10", 2.5, { w: 500 }), tx(XM, 564, "BOOTH", 3.15));
  s.push(switchBox(XM, 594, 17, 13), tx(755, 594.5, "OFF", 2.6), tx(797.5, 594.5, "ON", 2.6), tx(XM, 609.5, "CHANNEL FADER", 2.45), tx(XM, 615.5, "START", 2.45));
  s.push(switchBox(XM, 648, 17, 13), tx(755, 648.5, "OFF", 2.6), tx(797.5, 648.5, "ON", 2.6), tx(XM, 663, "X FADER", 2.45), tx(XM, 669, "START", 2.45));
  s.push(shade(XM, 711, 16), dots(XM, 711, 23, A9), glyphCurve(760, 736, true), glyphCurve(795, 736, false), tx(XM, 743, "CH FADER", 2.45), tx(XM, 749.5, "CONTOUR", 2.45));
  s.push(shade(XM, 785.5, 16), dots(XM, 785.5, 23, A9), glyphSmooth(759, 812.5), glyphCut(794, 812.5), tx(XM, 819, "X FADER", 2.45), tx(XM, 825.5, "CONTOUR", 2.45));

  // ---- FX panel (glossy black)
  s.push(tx(891, 117.5, "X1850", 7.4, { w: 800, ls: -0.2 }), box(910, 126, 939, 132.5, "#f0f0f0", "none", 0.2), tx(924.5, 129.2, "PRIME", 2.5, { w: 800, c: "#0a0a0a" }));
  for (const x0 of [844, 908]) {
    s.push(box(x0 + 9, 135, x0 + 24, 142, "#262626", "#121212", 0.5, 0.3), box(x0, 139, x0 + 33, 187.5, "#232323", "#0e0e0e", 1.2, 0.35));
    const ux = X(x0 + 16.5), uy = Y(163);
    s.push(`<path d="M${f(ux)} ${f(uy - 3)}v6M${f(ux)} ${f(uy + 0.5)}l-1.2 -1.2v-1.2M${f(ux)} ${f(uy + 1.4)}l1.2 -1.2v-1" stroke="#141414" stroke-width=".35" fill="none"/>`);
  }
  s.push(tx(860, 195, "USB 1", 2.9), tx(924, 195, "USB 2", 2.9));
  s.push(tx(850, 255.5, "QUANTIZE", 2.45), tx(850, 261.5, "− UTILITY", 2.45), tx(892.5, 255.5, "MIDI START/", 2.45), tx(892.5, 261.5, "STOP", 2.45));
  // Engine Connect key legend: a plain link glyph (no logo)
  { const lx = X(935), ly = Y(258.5);
    s.push(`<path d="M${f(lx - 1.6)} ${f(ly + 1.8)}v-2.2a1.6 1.6 0 0 1 3.2 0v2.2" stroke="${INK}" stroke-width=".55" fill="none"/><rect x="${f(lx - 2.2)}" y="${f(ly + 0.6)}" width="${f(4.4)}" height="${f(2)}" rx=".4" fill="${INK}"/>`); }
  // display bezel and glass
  s.push(box(830, 270, 955, 423, "url(#x18-bezel)", "#050505", 1.2, 0.4), box(836, 276, 949, 417, "#0d0e10", "#000", 0.8, 0.4), box(851, 283, 933, 328, "#000", "#1c1c1c", 0.4, 0.3), box(851, 355, 933, 399, "#000", "#1c1c1c", 0.4, 0.3));
  s.push(ln(830, 433, 866, 433, INK, 0.4), ln(919, 433, 951, 433, INK, 0.4), tx(XS, 433, "FX SELECT", 2.85));
  s.push(tx(849.5, 480.5, "BACK", 2.5), tx(XS, 480.5, "ENTER", 2.5), tx(934.5, 480.5, "FX CUE", 2.5));
  // FX channel assign legends
  s.push(shade(XS, 526, 16));
  ASSIGN_ANG.forEach((a) => {
    const c0 = Math.cos(rad(a)), q0 = Math.sin(rad(a));
    s.push(dot(XS + c0 * 23, 526 + q0 * 23, 0.42));
  });
  s.push(tx(866, 537, "1", 2.5, { w: 600 }), tx(865.5, 525.5, "2", 2.5, { w: 600 }), tx(869.5, 513, "3", 2.5, { w: 600 }), tx(882, 503.5, "4", 2.5, { w: 600 }));
  s.push(tx(898, 503.5, "X-FADER A", 2.3, { w: 600, a: "start" }), tx(912, 514, "X-FADER B", 2.3, { w: 600, a: "start" }), tx(918, 525.5, "MIC", 2.3, { w: 600, a: "start" }), tx(918, 537, "MASTER", 2.3, { w: 600, a: "start" }));
  s.push(tx(XS, 556, "FX CHANNEL", 2.85), tx(XS, 564, "ASSIGN", 2.85));
  s.push(tx(860, 617, "FX TIME/", 2.85), tx(860, 625.5, "PARAMETER", 2.85), tx(860, 692.5, "-AUTO", 2.85));
  s.push(shade(XF, 747.5, 16), dots(XF, 747.5, 22.5, A9), tx(842.5, 775.5, "LOW", 2.6), tx(878, 775.5, "HIGH", 2.6), tx(XF, 784, "FX FREQUENCY", 2.6));
  // touch strip
  s.push(box(895, 574, 950, 857.5, "#0b0b0b", "#3a3a3a", 1, 0.4), box(899, 578, 946, 853.5, "url(#x18-strip)", "#0a0a0a", 0.6, 0.35));
  s.push(`<path d="M${f(X(899))} ${f(Y(578))}L${f(X(904))} ${f(Y(584))}H${f(X(941))}L${f(X(946))} ${f(Y(578))}Z" fill="#5a5a5a" opacity=".6"/><path d="M${f(X(899))} ${f(Y(853.5))}L${f(X(904))} ${f(Y(847))}H${f(X(941))}L${f(X(946))} ${f(Y(853.5))}Z" fill="#000" opacity=".5"/>`);
  STRIP.forEach((b, i) => {
    const y = STRIP_Y[i], lb = FRAC_TXT[b] ?? String(b);
    if (lb.includes("/")) {
      const [n, d] = lb.split("/");
      s.push(tx(911, y - 3.4, n, 2.5, { w: 600, c: "#9a9a9a" }), ln(907.5, y, 914.5, y, "#9a9a9a", 0.3), tx(911, y + 3.6, d, 2.5, { w: 600, c: "#9a9a9a" }));
    } else s.push(tx(911, y, lb, 3.3, { w: 600, c: "#9a9a9a" }));
  });
  for (let i = 0; i < 7; i++) { const y = (STRIP_Y[i] + STRIP_Y[i + 1]) / 2; s.push(box(906, y - 1.5, 916, y + 1.5, "#161616", "#262626", 0.3, 0.2), box(931, y - 1.5, 942, y + 1.5, "#161616", "#262626", 0.3, 0.2)); }
  s.push(tx(924, 866, "TIME DIVISION", 2.6));
  s.push(tx(XF, 875, "BPM FX", 3.3), tx(XF, 883, "ON/OFF", 2.45));
  s.push(circ(XF, 916, 25, "#0a1a28", "#16384e", 0.6));
  s.push(shade(924.5, 915, 16), dots(924.5, 915, 22, A9), tx(905, 939, "MIN", 2.5), tx(944.5, 939, "MAX", 2.5), tx(924.5, 946, "FX AMOUNT", 2.6));
  return s.join("");
}

// --- BPM FX model (User Guide: "BPM Effect Module") ------------------------------------------------------------------
type FxU = "beat" | "rev" | "bit" | "pat" | "pump";
/** FX SELECT list in the guide's order, limited to the effects the engine has (engine beat_fx_type ids). HALL ECHO uses
 *  the engine's SPIRAL (echo with a long filtered tail). ECHO HOLD = ECHO with `beat_fx_freeze` 1 and `beat_fx_param` 1.0
 *  (feedback exactly 1.0: the repeats recirculate until released) while FX AMOUNT is past its centre. BIT CRUSH (29: FX
 *  PARAMETER = bit average + bit depth), REVROLL (30: samples the time division and repeats it backwards), BEATBREAK
 *  (31: FX TIME picks Pattern 0-15, a 16-step mask of the bar), SCRATCH (32: each cell of FX TIME beats plays forwards,
 *  then reversed) and PUMPER (33: ducks on the downbeat; FX TIME = OFFSET -1/16 ... -1/2 beat, FX PARAMETER = DUCK
 *  -2 ... -20 dB) are the engine's X1850 types. SENDRTN needs external hardware: left out of the list. */
const FXL: { name: string; id: number; u: FxU }[] = [
  { name: "ECHO", id: 1, u: "beat" }, { name: "DELAY", id: 0, u: "beat" }, { name: "HALL ECHO", id: 3, u: "beat" }, { name: "PING PONG", id: 2, u: "beat" },
  { name: "TRANS", id: 10, u: "beat" }, { name: "FLANGER", id: 6, u: "beat" }, { name: "FILTER", id: 8, u: "beat" }, { name: "PHASER", id: 7, u: "beat" },
  { name: "BIT CRUSH", id: 29, u: "bit" }, { name: "REVERB", id: 4, u: "rev" }, { name: "ROLL", id: 11, u: "beat" }, { name: "REVROLL", id: 30, u: "beat" },
  { name: "BEATBREAK", id: 31, u: "pat" }, { name: "SCRATCH", id: 32, u: "beat" }, { name: "PUMPER", id: 33, u: "pump" }, { name: "ECHO HOLD", id: 1, u: "beat" },
];
const ECHO_HOLD = FXL.findIndex((e) => e.name === "ECHO HOLD");
const PUMPER = FXL.findIndex((e) => e.name === "PUMPER");
const SCRATCH = FXL.findIndex((e) => e.name === "SCRATCH");
/** PUMPER OFFSET (FX TIME): the guide's four values, in beats (negative = the duck starts before the downbeat). The guide
 *  names no default; the first listed value is used. */
const PUMP_OFF = [-1 / 16, -1 / 8, -1 / 4, -1 / 2];
/** PUMPER DUCK (FX PARAMETER) -2 ... -20 dB in 1 dB steps ↔ engine beat_fx_param 0 ... 1. */
const duckDb = (p: number) => 2 + Math.round(Math.min(1, Math.max(0, p)) * 18);
/** FX PARAMETER per FXL index (guide: ECHO "Feedback", HALL ECHO "Decay" of the echo, BIT CRUSH "Bit Average and Bit
 *  Depth", PUMPER "Duck") → engine beat_fx_param (feedback / bit reduction / duck 0…1). BIT CRUSH has no time division: FX
 *  TIME turns it directly. */
const PARAM: Record<number, string> = { 0: "FEEDBACK", 2: "DECAY", 8: "BIT", [PUMPER]: "DUCK" };
// --- BEATBREAK patterns (Utility > FX > Beat Break Edit) ---------------------------------------------------------------
/** The 16 patterns as engine masks: bit k = strike on 16th k of the bar; the four main beats (bits 0, 4, 8, 12) always
 *  strike. The guide prints NO factory pattern list (its only content is three drawn examples: a hit on each beat, on every
 *  8th note and on every 16th note), so every slot starts as the plain 0x1111 (the four main beats) and is a user pattern;
 *  the three documented examples are offered as presets in the editor. Edited patterns are stored with the unit's settings
 *  (localStorage, like the unit's own memory). */
const BB_MAIN = 0x1111;
const BB_PRESETS: [string, number][] = [["EACH BEAT", 0x1111], ["EVERY 8TH", 0x5555], ["EVERY 16TH", 0xffff]];
const BB_DEF = Array.from({ length: 16 }, () => BB_MAIN);
/** The 12 editable 16ths (everything but the main beats). */
const BB_EDIT = Array.from({ length: 16 }, (_, k) => k).filter((k) => k % 4);
/** Editor entries: the 12 editable 16ths, then the three documented example presets. */
const BB_ITEMS = BB_EDIT.length + BB_PRESETS.length;
const BB_STORE = "submotif.lic.x1850.beatbreak.v2";   // v1 held invented factory patterns and is no longer read
const loadBB = (): { pats: number[]; idx: number } => {
  try {
    const j = JSON.parse(localStorage.getItem(BB_STORE) ?? "{}");
    const pats = Array.isArray(j.pats) && j.pats.length === 16 && j.pats.every((m: unknown) => Number.isInteger(m) && (m as number) >= 0 && (m as number) <= 0xffff)
      ? (j.pats as number[]).map((m) => m | BB_MAIN) : BB_DEF;
    const idx = Number.isInteger(j.idx) && j.idx >= 0 && j.idx < 16 ? j.idx : 0;
    return { pats, idx };
  } catch { return { pats: BB_DEF, idx: 0 }; }
};
const saveBB = (pats: number[], idx: number) => { try { localStorage.setItem(BB_STORE, JSON.stringify({ pats, idx })); } catch { /* storage unavailable */ } };
/** Utility menu tree (guide "Utility Menu"); only FX > Beat Break Edit is implemented, the other settings say so. */
const UTIL: [string, string[]][] = [
  ["EQ", ["TYPE", "HIGH CROSS OVER", "LOW CROSS OVER", "RESET EQ DEFAULT"]],
  ["FILTER", ["RESONANCE", "EXTREME TYPE"]],
  ["HEADPHONE", ["ATTENUATION", "SPLIT CUE OUTPUT"]],
  ["MICROPHONE", ["ATTENUATION", "GATE THRESHOLD", "TALK OVER LEVEL", "TALK OVER RESUME", "EQ HIGH", "EQ LOW", "BOOTH RECEIVE", "HEADPHONE RECEIVE", "RESET MIC DEFAULT"]],
  ["FX", ["FX RETURN", "BEAT BREAK EDIT", "FX LIST CUSTOMIZE", "BPM FX ON COLOR", "NOISE LEVEL", "FX QUANTIZE", "FX LIMITER"]],
  ["ADVANCED AUDIO", ["SAMPLING RATE", "MASTER OUT LEVEL", "MASTER LIMITER", "BOOTH SETTINGS", "USB AUDIO", "DVS SETUP", "DIGITAL SETTINGS", "CROSS FADER CUT"]],
  ["SYSTEM", ["INFO", "DISPLAY", "ENGINE CONNECT", "CUE SETTINGS", "CONTOUR LOCK", "THROUGH POSITION LOCK", "NETWORK SETTINGS", "MIDI"]],
];
const UTIL_FX = 4, UTIL_BB = 1;
const bbTxt = (m: number) => Array.from({ length: 16 }, (_, k) => ((m >> k) & 1 ? "█" : "_")).join("");
/** Step display: 16 blocks (hit) / lines (rest) across reference pixels x0…x1, centred on row y; `cur` underlines a step. */
const Steps = ({ x0, x1, y, mask, cur }: { x0: number; x1: number; y: number; mask: number; cur?: number }) => {
  const w = L(x1 - x0) / 16;
  return <>{Array.from({ length: 16 }, (_, k) => {
    const hit = (mask >> k) & 1, x = X(x0) + k * w;
    return <g key={k}>
      {hit ? <rect x={x + w * 0.12} y={Y(y) - L(2)} width={w * 0.76} height={L(4)} fill="#f4f4f4" />
        : <rect x={x + w * 0.12} y={Y(y) + L(1.4)} width={w * 0.76} height={L(0.6)} fill="#f4f4f4" />}
      {cur === k && <rect x={x} y={Y(y) - L(3)} width={w} height={L(6)} fill="none" stroke="#f4f4f4" strokeWidth={0.2} />}
    </g>;
  })}</>;
};
type Menu = { lv: 0 | 1 | 2 | 3; cat: number; item: number; pat: number; step: number };
/** Time divisions reachable with FX TIME (beat mode). */
const BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
/** Touch-strip divisions, top to bottom, and their printed rows (px). */
const STRIP = [4, 2, 1, 3 / 4, 1 / 2, 1 / 4, 1 / 8, 1 / 16];
const STRIP_Y = [597.5, 634, 668, 700, 734, 767.5, 800, 835.5];
const FRAC_TXT: Record<number, string> = { 0.0625: "1/16", 0.125: "1/8", 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" };
const beatTxt = (b: number) => FRAC_TXT[b] ?? (Number.isInteger(b) ? String(b) : b.toFixed(2));
/** FX CHANNEL ASSIGN positions (clockwise, measured on the panel) → engine target bits (MIC: no microphone input). */
const ASSIGN_ANG = [-116, -87, -55, -21, 18, 53, 88, 118];
const ASSIGN: [string, number | null][] = [["CHANNEL 1", 1], ["CHANNEL 2", 2], ["CHANNEL 3", 4], ["CHANNEL 4", 8], ["X-FADER A", 16], ["X-FADER B", 32], ["MIC", null], ["MASTER", 64]];
/** FX FREQUENCY knob zones → engine band mask (bits 1 low < ~300 Hz, 2 mid, 4 high > ~3 kHz). */
const freqBands = (x: number) => (x <= -0.6 ? 1 : x <= -0.15 ? 3 : x < 0.15 ? 7 : x < 0.6 ? 6 : 4);
const BAND_TXT: Record<number, string> = { 1: "< 300Hz", 3: "< 3kHz", 7: "FULL", 6: "> 300Hz", 4: "> 3kHz" };
const freqOfBands = (b: number) => (b === 1 ? -1 : b === 3 ? -0.4 : b === 6 ? 0.4 : b === 4 ? 1 : 0);

// --- Sweep FX (User Guide: "Sweep FX") → engine sound-colour types ------------------------------------------------------
/** [name, engine color_fx, PARAMETER (color_res)]. WASH OUT is the engine's WASH OUT (beat echo takes over while the dry
 *  channel fades out, rings out after the knob returns) and washes in towards the knob's ends like the guide's "most
 *  counter-clockwise / clockwise position". The guide gives a 1/2-beat echo counter-clockwise and a 1-beat echo
 *  clockwise; the engine's WASH OUT is 1 beat on the negative side and 1/2 beat on the positive side, so the knob is
 *  mirrored for WASH OUT. GATE is the engine's TIME GATER (colour FX 9): a gate on the master beat phase (cell = 1/2 beat
 *  at PARAMETER 0.35) whose closed part grows with the knob in both directions, plus the engine's low-pass (CCW) / high-pass
 *  (CW) flavour. The guide only says "CCW: gate synchronised with the channel's tempo; CW: gate that attenuates the
 *  signal, the farther the greater the attenuation": the cell size and the filter flavour are the engine's, not the guide's. */
const SWEEP: [string, number, number][] = [["DUB ECHO", 5, 0.55], ["NOISE", 2, 0.6], ["WASH OUT", 6, 0.6], ["GATE", 9, 0.35]];
const sweepCurve = (i: number, k: number) => (i === 2 ? -Math.sign(k) * Math.min(1, Math.max(0, (Math.abs(k) - 0.55) / 0.45)) : k);

// --- level tapers -------------------------------------------------------------------------------------------------------
/** Pointer fraction of the printed "o" (0 dB) mark on MASTER / BOOTH; the engine stops at +6 dB (printed +10). */
const U0 = (31.5 + 135) / 270;
const dbOfU = (u: number) => (u >= U0 ? ((u - U0) / (1 - U0)) * 6 : u < 0.02 ? -60 : Math.max(-60, 40 * Math.log10(u / U0)));
const uOfDb = (db: number) => (db >= 0 ? U0 + (db / 6) * (1 - U0) : db <= -59.5 ? 0 : U0 * 10 ** (db / 40));
/** Per-channel FILTER knob (−1 LPF … 0 off … +1 HPF) on the engine's channel contour filters. */
const lpOf = (x: number) => (x < -0.03 ? 20000 * 0.01 ** Math.min(1, -x) : 20000);
const hpOf = (x: number) => (x > 0.03 ? 20 * 100 ** Math.min(1, x) : 20);
const filtOf = (lp: number, hp: number) => (lp < 19900 ? Math.log(lp / 20000) / Math.log(100) : hp > 20.5 ? Math.log(hp / 20) / Math.log(100) : 0);
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);

// --- live helpers ----------------------------------------------------------------------------------------------------
type Fin = "black" | "ring" | "grey" | "filter" | "input";
const FIN: Record<Fin, { skirt: string; face: string; ring: string; teeth: string; cap?: number }> = {
  black: { skirt: "#101010", face: "url(#x18-kb)", ring: "#2a2a2a", teeth: "#000" },
  ring: { skirt: "url(#x18-silver)", face: "url(#x18-kb)", ring: "#3a3a3a", teeth: "#000" },
  grey: { skirt: "#3a3a3a", face: "url(#x18-kg)", ring: "#1a1a1a", teeth: "#4a4a4a" },
  filter: { skirt: "#2a2a2a", face: "url(#x18-kg)", ring: "#1a1a1a", teeth: "#555" },
  input: { skirt: "#080808", face: "url(#x18-kb)", ring: "#2a2a2a", teeth: "#000" },
};
type KnobP = { x: number; y: number; r: number; fin?: Fin; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string;
  /** Value printed at 12 o'clock (centre detent): the pointer travel is split piecewise-linearly around it. */
  centre?: number };
/** Knurled knob at reference pixel (x, y), outer radius r px; the printed scale is part of the panel artwork. */
function Kn({ x, y, r, fin = "black", centre, ...p }: KnobP) {
  const F = FIN[fin], R = L(r), tr = R * (fin === "ring" ? 0.66 : 0.8), teeth = Math.max(14, Math.round((2 * Math.PI * tr) / 1.25));
  const dead = p.disabled || !p.onChange;
  let q: Omit<KnobP, "x" | "y" | "r" | "fin" | "centre"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? (v - c) / (c - lo) : (v - c) / (hi - c));
    const inv = (u: number) => (u < 0 ? c + u * (c - lo) : c + u * (hi - c));
    q = { ...p, value: m(p.value), min: m(p.min), max: 1, def: m(p.def), floor: p.floor != null ? -1 : undefined, format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  return (
    <>
      <SKnob x={X(x)} y={Y(y)} r={R} {...q} tick="none" skirt={F.skirt} face={F.face} ring={F.ring} capFill={F.face} capScale={0.02}
        pointer={fin === "grey" || fin === "filter" ? "#fafafa" : "#f4f4f4"} />
      <circle cx={X(x)} cy={Y(y)} r={tr} fill="none" stroke={F.teeth} strokeWidth={R * 0.12}
        strokeDasharray={`${f((2 * Math.PI * tr) / teeth / 2)} ${f((2 * Math.PI * tr) / teeth / 2)}`} opacity={dead ? 0.35 : 0.55} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Endless push encoder (FX SELECT/ENTER, FX TIME/PARAMETER): drag or arrow keys turn in detents, a click / Enter
 *  presses it; Shift while turning = "press and turn". */
function Enc({ x, y, r, aria, text, onStep, onPress, title }: { x: number; y: number; r: number; aria: string; text: string; onStep: (d: number, pressed: boolean) => void; onPress?: () => void; title: string }) {
  const cx = X(x), cy = Y(y), R = L(r);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const [rot, setRot] = useState(0);
  const step = (d: number, pressed: boolean) => { setRot((a) => a + d * 15); onStep(d, pressed); };
  const n = Math.max(16, Math.round((2 * Math.PI * R * 0.82) / 1.1));
  return (
    <g className="s-knob" role="slider" aria-label={aria} tabIndex={0} aria-valuetext={text} aria-valuenow={0} style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, moved: false }; }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const k = Math.trunc((d.y - e.clientY) / 10);
        if (k) { d.moved = true; d.y -= k * 10; for (let i = 0; i < Math.abs(k); i++) step(Math.sign(k), e.shiftKey); }
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved) onPress?.(); }} onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => step(e.deltaY < 0 ? 1 : -1, e.shiftKey)}
      onKeyDown={(e) => {
        const st = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
        if (st) { step(st, e.shiftKey); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) { onPress?.(); e.preventDefault(); }
      }}>
      <title>{title}</title>
      <circle cx={cx} cy={cy} r={R} fill="#0a0a0a" stroke="#2c2c2c" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={R * 0.82} fill="url(#x18-kb)" stroke="#000" strokeWidth={0.3} />
      <circle cx={cx} cy={cy} r={R * 0.82} fill="none" stroke="#000" strokeWidth={R * 0.16} transform={`rotate(${rot} ${cx} ${cy})`}
        strokeDasharray={`${f((2 * Math.PI * R * 0.82) / n / 2)} ${f((2 * Math.PI * R * 0.82) / n / 2)}`} opacity={0.6} />
      <circle cx={cx - R * 0.15} cy={cy - R * 0.2} r={R * 0.45} fill="#fff" opacity={0.05} />
    </g>
  );
}
/** Rotary selector (FX CHANNEL ASSIGN, input select) with a pointer at one of `angles`. */
function Sel({ x, y, r, angles, idx, labels, aria, why, onPick, fin = "black" }: { x: number; y: number; r: number; angles: number[]; idx: number; labels?: string[]; aria: string; why?: string;
  onPick?: (i: number) => void; fin?: Fin }) {
  const cx = X(x), cy = Y(y), R = L(r), live = !!onPick;
  const drag = useRef<{ y: number; i: number } | null>(null);
  const go = (i: number) => onPick?.(Math.max(0, Math.min(angles.length - 1, i)));
  const teeth = Math.max(16, Math.round((2 * Math.PI * R * 0.8) / 1.25));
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
      <circle cx={cx} cy={cy} r={R} fill={FIN[fin].skirt} stroke="#2a2a2a" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={R * 0.8} fill="url(#x18-kb)" />
      <circle cx={cx} cy={cy} r={R * 0.8} fill="none" stroke="#000" strokeWidth={R * 0.12} strokeDasharray={`${f((2 * Math.PI * R * 0.8) / teeth / 2)} ${f((2 * Math.PI * R * 0.8) / teeth / 2)}`} opacity={0.5} />
      <g transform={`rotate(${angles[idx] ?? 0} ${cx} ${cy})`}>
        <path d={`M${cx} ${cy - R * 0.92}v${R * 0.52}`} stroke="#f4f4f4" strokeWidth={Math.max(1, R * 0.13)} strokeLinecap="round" />
      </g>
    </g>
  );
}
/** Vertical-lever slide switch at reference pixel (x, y): 2 or 3 positions left → right, each a radio. */
function Lev({ x, y, w, h, labels, values, value, onPick, aria, title }: { x: number; y: number; w: number; h: number; labels: string[]; values: number[]; value: number;
  onPick?: (v: number) => void; aria: string; title?: string }) {
  const n = values.length, idx = Math.max(0, values.indexOf(value)), live = !!onPick;
  const span = L(w) * 0.5, lx = X(x) + (n === 1 ? 0 : (idx / (n - 1) - 0.5) * span), lw = L(4), lh = L(h) * 0.8;
  const kd = (e: KeyboardEvent, k: number) => {
    if (!onPick) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(n - 1, idx + 1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, idx - 1) : e.key === " " || e.key === "Enter" ? k : -1;
    if (next >= 0) { onPick(values[next]); e.preventDefault(); }
  };
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live}>
      {title && <title>{title}</title>}
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2 - 0.5} y={Y(y) - lh / 2 - 0.3} width={lw + 1} height={lh + 0.6} rx={0.4} fill="#2a2a2a" />
        <rect x={lx - lw / 2 + 0.55} y={Y(y) - lh / 2 + 0.2} width={lw - 1.1} height={lh - 0.4} rx={0.3} fill="#f2f2f2" />
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={X(x - w / 2) + (k * L(w)) / n} y={Y(y - h / 2)} width={L(w) / n} height={L(h)} fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }}
          onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Indicator LED (rect, reference-pixel corners). */
const Led = ({ x0, y0, x1, y1, on, dim, color, off, title, rx = 0.4 }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; dim?: boolean; color: string; off: string; title: string; rx?: number }) => (
  <rect role="img" aria-label={title} x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={rx} fill={on ? color : off} opacity={on && dim ? 0.55 : 1}
    filter={on && !dim ? "url(#glow)" : undefined}><title>{title}</title></rect>
);
/** Channel / master level meter: printed scale (top first); "0" = −12 dBFS, PK = −0.5 dBFS (the guide gives no
 *  reference level; this is our calibration). Blue PK/+10, white to 0 (−1 on the master), green below. */
function Meter({ x, top, labels, peak, label, w = 3.7 }: { x: number; top: number; labels: number[]; peak: number; label: string; w?: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {labels.map((v, i) => {
        const on = db >= (i === 0 ? -0.5 : v - 12);
        const col = i < 2 ? ["#4f86ff", "#14204a"] : i < 5 ? ["#f4f4f4", "#3a3a3a"] : ["#48e048", "#123412"];
        return <rect key={i} x={X(x - w / 2)} y={Y(top + i * 15.25 - 5)} width={L(w)} height={L(10)} rx={0.25} fill={on ? col[0] : col[1]} />;
      })}
    </g>
  );
}
const key = (x0: number, y0: number, x1: number, y1: number, rx = 0.8) => ({ x: X(x0), y: Y(y0), w: L(x1 - x0), h: L(y1 - y0), rx });
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
const BOOTH = "Booth output: interface outputs 5/6";
const GREEN = { fill: "#141414", ring: "#2a2a2a", ringWidth: 0.6, textColor: "#3ed04a", color: "#3ed04a", litText: "#062a0a" };
const blinkA = (dur: string) => <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur={dur} repeatCount="indefinite" />;
const CH_LBL = [99, 10, 6, 3, 0, -1, -2, -4, -6, -8, -10, -12, -16, -20, -25, -30, -40];
const M_LBL = [99, 10, 6, 0, -1, -2, -4, -6, -8, -10, -15, -20, -30, -40];

export function X1850Unit({ n, v, set, t, profile }: MixerProps) {
  const { notify } = useApp();
  const fail = (e: unknown) => notify(errText(e), "err");
  const mic = DEAD("microphone input");
  const mPeak = t?.master_peak ?? [0, 0];
  const decks = t?.decks ?? [];

  // ---- per-channel FILTER knobs (contour HPF / LPF) + FILTER on/off for all channels
  const [filtOn, setFiltOn] = useState(true);
  const [filtStash, setFiltStash] = useState([0, 0, 0, 0]);
  const filtPos = (c: number) => (filtOn ? filtOf(v("contour_lp", c, 20000), v("contour_hp", c, 20)) : filtStash[c]);
  const applyFilt = (c: number, x: number) => { set("contour_lp", c, lpOf(x)); set("contour_hp", c, hpOf(x)); };
  const turnFilt = (c: number, x: number) => (filtOn ? applyFilt(c, x) : setFiltStash((s) => s.map((y, k) => (k === c ? x : y))));
  const filterKey = () => {
    if (filtOn) { setFiltStash([0, 1, 2, 3].map(filtPos)); [0, 1, 2, 3].forEach((c) => applyFilt(c, 0)); setFiltOn(false); }
    else { filtStash.forEach((x, c) => applyFilt(c, x)); setFiltOn(true); }
  };

  // ---- Sweep FX: one effect for all channels; the lit key cancels; the knob centre bypasses
  const [swSel, setSwSel] = useState<number | null>(() => { const fx = v("color_fx", 0, 0); return fx === 5 ? 0 : fx === 2 ? 1 : fx === 6 ? 2 : fx === 9 ? 3 : null; });
  const [swKnob, setSwKnob] = useState(() => [0, 1, 2, 3].map((c) => v("color", c, 0)));
  const pickSweep = (i: number) => {
    if (swSel === i) { [0, 1, 2, 3].forEach((c) => set("color", c, 0)); setSwSel(null); return; }
    set("color_fx", 0, SWEEP[i][1]); set("color_res", 0, SWEEP[i][2]);
    swKnob.forEach((k, c) => set("color", c, sweepCurve(i, k)));
    setSwSel(i);
  };
  const turnSweep = (c: number, k: number) => {
    setSwKnob((s) => s.map((y, j) => (j === c ? k : y)));
    if (swSel != null) set("color", c, sweepCurve(swSel, k));
  };

  // ---- contours (continuous knobs on the engine's three curves)
  const [chCont, setChCont] = useState(() => [0.15, 0.5, 0.85][[1, 0, 2].indexOf(v("fader_curve", 0, 0))] ?? 0.5);
  const [xfCont, setXfCont] = useState(() => [0.15, 0.85, 0.5][v("xf_curve", 0, 0)] ?? 0.5);
  const turnChCont = (u: number) => { setChCont(u); const k = u < 1 / 3 ? 1 : u > 2 / 3 ? 2 : 0; if (k !== v("fader_curve", 0, 0)) set("fader_curve", 0, k); };
  const turnXfCont = (u: number) => { setXfCont(u); const k = u < 1 / 3 ? 0 : u > 2 / 3 ? 1 : 2; if (k !== v("xf_curve", 0, 0)) set("xf_curve", 0, k); };

  // ---- fader start / crossfader start (compatible players = the app's decks)
  const [chStart, setChStart] = useState(false);
  const [xfStart, setXfStart] = useState(false);
  const startDeck = (c: number) => { const d = decks[c]; if (c < n && d?.has_track && !d.playing) api.transport(c, { action: "play", quantize: false }).catch(fail); };
  const moveFader = (c: number, x: number) => {
    if (chStart && v("fader", c, 1) <= 0.02 && x > 0.02) startDeck(c);
    set("fader", c, x);
  };
  const moveXf = (x: number) => {
    const prev = v("xf_pos", 0, 0);
    if (xfStart) {
      if (prev <= -0.98 && x > -0.98) [0, 1, 2, 3].forEach((c) => v("xf_assign", c, 0) === 2 && startDeck(c));
      if (prev >= 0.98 && x < 0.98) [0, 1, 2, 3].forEach((c) => v("xf_assign", c, 0) === 1 && startDeck(c));
    }
    set("xf_pos", 0, x);
  };

  // ---- BPM FX module
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 1);
  const bTime = v("beat_fx_time", 0, 0.5);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBands = v("beat_fx_bands", 0, 7);
  const bDepth = v("beat_fx_depth", 0, 0.5);
  const bBpmSet = v("beat_fx_unit_bpm", 0, 0);
  const bTempoDeck = v("beat_fx_tempo_deck", 0, -1);
  const bFreeze = v("beat_fx_freeze", 0, 0) > 0.5;
  const [selIdx, setSelIdx] = useState(() => (bType === 1 && bFreeze ? ECHO_HOLD : Math.max(0, FXL.findIndex((e) => e.id === bType))));
  const sIdx = FXL[selIdx].id === bType ? selIdx : Math.max(0, FXL.findIndex((e) => e.id === bType));
  const fx = FXL[sIdx];
  const hold = sIdx === ECHO_HOLD;
  const [amount, setAmount] = useState(() => (bType === 1 && bFreeze ? 0.75 : Math.min(0.5, bDepth / 2)));
  const amt = hold ? amount : bDepth;
  // Tempo (guide: TAP / AUTO set the module's rate for the channel chosen with FX CHANNEL ASSIGN, the other channels keep
  // theirs): TAP = the unit's own tempo (beat_fx_unit_bpm); AUTO = follows the deck of the assigned channel
  // (beat_fx_tempo_deck; X-FADER / MASTER positions have no single channel: the master deck); LINK (Engine Connect) = the
  // shared tempo (master deck). Each FX CHANNEL ASSIGN position remembers its own setting (tmem, below).
  const tap = bBpmSet > 0;
  const [src, setSrc] = useState<"link" | "auto">(() => (v("beat_fx_tempo_deck", 0, -1) >= 0 ? "auto" : "link"));
  const chOf = (tg: number) => (tg === 1 ? 0 : tg === 2 ? 1 : tg === 4 ? 2 : tg === 8 ? 3 : -1);
  const fdeck = !tap && src === "auto" ? chOf(bTarget) : -1;
  const master = decks.find((d) => d.is_master && d.playing && d.bpm > 0);
  const followed = fdeck >= 0 && fdeck < n && decks[fdeck]?.has_track && decks[fdeck].bpm > 0 ? decks[fdeck] : master;
  const lastBpm = useRef(120);
  if (followed) lastBpm.current = followed.bpm * (followed.rate || 1);
  const bpm = tap ? bBpmSet : lastBpm.current;
  const beatMs = 60000 / bpm;
  const tRef = useRef(t); tRef.current = t;
  const [quant, setQuant] = useState(false);
  const qDeck = (ds: typeof decks) => {
    const f = fdeck >= 0 ? ds[fdeck] : undefined;
    return f && f.playing && f.grid_valid && f.bpm > 0 ? f : ds.find((d) => d.is_master && d.playing && d.grid_valid && d.bpm > 0);
  };
  const gridOk = !!qDeck(decks);
  const pending = useRef<number | null>(null);
  useEffect(() => () => { if (pending.current) window.clearTimeout(pending.current); }, []);
  const cancelPending = () => { if (pending.current) { window.clearTimeout(pending.current); pending.current = null; } };
  /** ON — with QUANTIZE (FX Quantize = 1 beat) on the next beat of the master deck's grid. */
  const engage = () => {
    cancelPending();
    const m = qDeck(tRef.current?.decks ?? []);
    if (quant && m) {
      const wait = (Math.ceil(m.beat) - m.beat) * (60000 / m.bpm);
      pending.current = window.setTimeout(() => { pending.current = null; set("beat_fx_on", 0, 1); }, wait);
    } else set("beat_fx_on", 0, 1);
  };
  const disengage = () => { cancelPending(); set("beat_fx_on", 0, 0); };
  const onOff = () => (bOn || pending.current ? disengage() : engage());
  /** ECHO HOLD (guide: FX AMOUNT past the centre holds the repeats on the last echo, back past the centre removes the hold):
   *  below the centre FX AMOUNT = the echo's wet amount (×2); past the centre the engine ECHO runs with beat_fx_freeze 1 and
   *  beat_fx_param 1.0 (feedback exactly 1 = the repeats do not decay, the input stops feeding the echo). The hold is only
   *  applied while the BPM FX is on and is released when it goes off, the knob returns, or another effect is selected. */
  const turnAmount = (a: number) => { if (hold) { setAmount(a); set("beat_fx_depth", 0, a > 0.5 ? 1 : a * 2); } else set("beat_fx_depth", 0, a); };
  const holdOn = hold && bOn && amount > 0.5;
  const heldRef = useRef(false);
  const setRef = useRef(set); setRef.current = set;
  useEffect(() => {
    if (holdOn) { heldRef.current = true; setRef.current("beat_fx_freeze", 0, 1); setRef.current("beat_fx_param", 0, 1); }
    else if (heldRef.current) { heldRef.current = false; setRef.current("beat_fx_freeze", 0, 0); setRef.current("beat_fx_param", 0, -1); }
  }, [holdOn]);
  useEffect(() => () => { if (heldRef.current) { heldRef.current = false; setRef.current("beat_fx_freeze", 0, 0); setRef.current("beat_fx_param", 0, -1); } }, []);
  const timeMem = useRef<Record<number, number>>({});
  const paramMem = useRef<Record<number, number>>({});
  const bParam = v("beat_fx_param", 0, -1);
  const pName = PARAM[sIdx];
  // BEATBREAK: Pattern 0–15 (FX TIME) from the 16 stored patterns (Utility > FX > Beat Break Edit)
  const [bb, setBb] = useState(loadBB);
  const bbRef = useRef(bb); bbRef.current = bb;
  const bbApply = (pats: number[], idx: number) => {
    setBb({ pats, idx }); saveBB(pats, idx);
    if (v("beat_fx_type", 0, 1) === 31) set("beat_fx_pattern", 0, pats[idx]);
  };
  useEffect(() => { const b = bbRef.current; if (bType === 31 && v("beat_fx_pattern", 0, BB_MAIN) !== b.pats[b.idx]) set("beat_fx_pattern", 0, b.pats[b.idx]); }, [bType]); // eslint-disable-line react-hooks/exhaustive-deps
  const parVal = bParam < 0 ? 0.5 : bParam;
  const pickFx = (d: number) => {
    const k = Math.max(0, Math.min(FXL.length - 1, sIdx + d));
    if (k === sIdx) return;
    timeMem.current[sIdx] = bTime;
    paramMem.current[sIdx] = bParam;
    set("beat_fx_param", 0, PARAM[k] ? paramMem.current[k] ?? -1 : -1);
    const e = FXL[k];
    setTMode((m) => (e.u === "pump" ? (m === 1 ? 0 : m) : !PARAM[k] && m === 2 ? 0 : m));
    setSelIdx(k);
    if (e.u === "pat") set("beat_fx_pattern", 0, bb.pats[bb.idx]);
    if (hold) { heldRef.current = false; set("beat_fx_freeze", 0, 0); }
    if (k === ECHO_HOLD) { setAmount(Math.min(0.5, bDepth / 2)); set("beat_fx_type", 0, 1); set("beat_fx_depth", 0, Math.min(1, bDepth)); }
    else { if (hold) set("beat_fx_depth", 0, amt > 0.5 ? 1 : amt * 2); set("beat_fx_type", 0, e.id); }
    const mem = timeMem.current[k];
    if (e.u === "rev") set("beat_fx_time", 0, mem ?? 0.5);
    else if (e.u === "pump") set("beat_fx_time", 0, mem != null && mem < 0 ? mem : PUMP_OFF[0]);   // PUMPER: negative time = offset
    else if (k === SCRATCH && mem == null) set("beat_fx_time", 0, 1);                                 // SCRATCH: each beat (guide)
    else if (fx.u === "rev" || fx.u === "pump" || mem != null) set("beat_fx_time", 0, mem ?? 1);
  };
  // REVERB freeze (guide: press FX PARAMETER while the reverb is active = "freeze" the reverb and kill the channel audio):
  // beat_fx_freeze holds the reverb (no new input) and the channels the BPM FX is assigned to are muted (the mute sits
  // before the effect, so the frozen tail keeps ringing). Released by pressing again, switching the effect or BPM FX off.
  // (beat_fx_freeze is also the ECHO HOLD flag: revFz marks a freeze that the REVERB press set, so the two do not cancel each other)
  const revFz = useRef(bFreeze && bType === 4);
  const frozen = bFreeze && revFz.current;
  const frozeMuted = useRef<number[]>([]);
  const fxChannels = () => {
    const all = [0, 1, 2, 3].filter((c) => c < n);
    if (bTarget === 64) return all;
    if (bTarget === 16 || bTarget === 32) return all.filter((c) => v("xf_assign", c, 0) === (bTarget === 16 ? 1 : 2));
    return all.filter((c) => (bTarget >> c) & 1);
  };
  const releaseFreeze = () => {
    revFz.current = false;
    set("beat_fx_freeze", 0, 0);
    frozeMuted.current.forEach((c) => set("mute", c, 0));
    frozeMuted.current = [];
  };
  const toggleFreeze = () => {
    if (frozen) { releaseFreeze(); return; }
    if (!bOn || fx.u !== "rev") return;
    revFz.current = true;
    set("beat_fx_freeze", 0, 1);
    frozeMuted.current = fxChannels();
    frozeMuted.current.forEach((c) => set("mute", c, 1));
  };
  const relRef = useRef(releaseFreeze); relRef.current = releaseFreeze;
  useEffect(() => { if (frozen && (!bOn || fx.u !== "rev")) relRef.current(); }, [frozen, bOn, fx.u]);
  useEffect(() => () => { if (frozeMuted.current.length) relRef.current(); }, []);
  // FX TIME / PARAMETER: press cycles beat → ms (→ FEEDBACK / DECAY for ECHO / HALL ECHO); REVERB decay; with TAP held
  // it sets the BPM (±1, press-and-turn ±0.1)
  const [tMode, setTMode] = useState(0);
  const msMode = tMode === 1;
  const parMode = tMode === 2 && !!pName && (fx.u === "beat" || fx.u === "pump");
  const setBpm = (x: number) => {
    if (bTempoDeck >= 0) set("beat_fx_tempo_deck", 0, -1);
    set("beat_fx_unit_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  };
  const tapHeld = useRef(false);
  const tapTurned = useRef(false);
  const [tapDown, setTapDown] = useState(false);
  const timeStep = (d: number, pressed: boolean) => {
    if (tapHeld.current) { tapTurned.current = true; cancelAutoTimer(); setBpm(bpm + d * (pressed ? 0.1 : 1)); return; }
    if (fx.u === "rev") { set("beat_fx_time", 0, Math.min(1, Math.max(0.05, Math.round((bTime + d * 0.05) * 20) / 20))); return; }
    if (fx.u === "bit") { set("beat_fx_param", 0, Math.min(1, Math.max(0, Math.round((parVal + d * 0.05) * 20) / 20))); return; }
    if (fx.u === "pat") { const i = Math.max(0, Math.min(15, bb.idx + d)); if (i !== bb.idx) bbApply(bb.pats, i); return; }
    if (parMode && fx.u === "pump") { set("beat_fx_param", 0, Math.min(1, Math.max(0, Math.round((parVal + d / 18) * 18) / 18))); return; }   // DUCK in 1 dB steps
    if (parMode) { set("beat_fx_param", 0, Math.min(1, Math.max(0, Math.round((parVal + d * 0.05) * 20) / 20))); return; }
    if (fx.u === "pump") {   // OFFSET: the guide's four values
      const i = PUMP_OFF.findIndex((o) => Math.abs(o - bTime) < 1e-6);
      set("beat_fx_time", 0, PUMP_OFF[i < 0 ? 0 : Math.max(0, Math.min(PUMP_OFF.length - 1, i + d))]);
      return;
    }
    if (msMode) {
      const ms = bTime * beatMs, st = ms < 100 ? 1 : ms < 1000 ? 5 : 10;
      set("beat_fx_time", 0, Math.min(16, Math.max(1 / 64, (Math.round(ms / st) * st + d * st) / beatMs)));
      return;
    }
    const next = d > 0 ? BEATS.find((b) => b > bTime + 1e-6) : [...BEATS].reverse().find((b) => b < bTime - 1e-6);
    if (next != null) set("beat_fx_time", 0, next);
  };
  // TAP/-AUTO: ≥ 3 taps set the BPM (dim); hold 1 s = AUTO from the channel's audio (bright)
  const taps = useRef<number[]>([]);
  const autoTimer = useRef<number | null>(null);
  const cancelAutoTimer = () => { if (autoTimer.current) { window.clearTimeout(autoTimer.current); autoTimer.current = null; } };
  const tapOn = () => {
    tapHeld.current = true; tapTurned.current = false; setTapDown(true);
    cancelAutoTimer();
    autoTimer.current = window.setTimeout(() => {
      autoTimer.current = null; tapTurned.current = true; taps.current = [];
      set("beat_fx_unit_bpm", 0, 0); set("beat_fx_tempo_deck", 0, chOf(bTarget)); setSrc("auto");
    }, 1000);
  };
  const tapOff = () => {
    const was = autoTimer.current != null;
    cancelAutoTimer();
    tapHeld.current = false; setTapDown(false);
    if (!was || tapTurned.current) return;
    const now = performance.now();
    taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
    if (taps.current.length >= 3) {
      const ds = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (ds.reduce((a, b) => a + b, 0) / ds.length));
    }
  };
  useEffect(() => () => cancelAutoTimer(), []);
  // Engine Connect: tempo from the decks (the app's players) — lit while linked
  const linked = !tap && src === "link";
  const engineConnect = () => { if (linked) setBpm(bpm); else { set("beat_fx_unit_bpm", 0, 0); set("beat_fx_tempo_deck", 0, -1); setSrc("link"); } };
  // QUANTIZE/-UTILITY: press toggles FX quantize; hold 1 s enters / exits the Utility menu (FX SELECT turns = select,
  // press = ENTER, BACK = previous screen). Only FX > Beat Break Edit is implemented; other settings show a notice.
  const qTimer = useRef<number | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuMsg, setMenuMsg] = useState(0);
  useEffect(() => { if (!menuMsg) return; const h = window.setTimeout(() => setMenuMsg(0), 2000); return () => window.clearTimeout(h); }, [menuMsg]);
  const qDown = () => {
    if (qTimer.current) window.clearTimeout(qTimer.current);
    qTimer.current = window.setTimeout(() => { qTimer.current = null; setMenuMsg(0); setMenu((m) => (m ? null : { lv: 0, cat: 0, item: 0, pat: bbRef.current.idx, step: 0 })); }, 1000);
  };
  const menuStep = (d: number) => {
    if (!menu) return;
    setMenuMsg(0);
    const cl = (x: number, n: number) => Math.max(0, Math.min(n - 1, x + d));
    if (menu.lv === 0) setMenu({ ...menu, cat: cl(menu.cat, UTIL.length) });
    else if (menu.lv === 1) setMenu({ ...menu, item: cl(menu.item, UTIL[menu.cat][1].length) });
    else if (menu.lv === 2) setMenu({ ...menu, pat: cl(menu.pat, 16) });
    else setMenu({ ...menu, step: cl(menu.step, BB_ITEMS) });
  };
  const menuEnter = () => {
    if (!menu) return;
    if (menu.lv === 0) setMenu({ ...menu, lv: 1, item: 0 });
    else if (menu.lv === 1) {
      if (menu.cat === UTIL_FX && menu.item === UTIL_BB) setMenu({ ...menu, lv: 2, pat: bb.idx });
      else setMenuMsg(Date.now());
    } else if (menu.lv === 2) setMenu({ ...menu, lv: 3, step: 0 });
    else if (menu.step < BB_EDIT.length) {
      const pats = bb.pats.map((m, i) => (i === menu.pat ? m ^ (1 << BB_EDIT[menu.step]) : m));
      bbApply(pats, bb.idx);
    } else {   // one of the guide's three drawn examples: loaded into the pattern being edited
      const pre = BB_PRESETS[menu.step - BB_EDIT.length][1] | BB_MAIN;
      bbApply(bb.pats.map((m, i) => (i === menu.pat ? pre : m)), bb.idx);
    }
  };
  const menuBack = () => {
    if (!menu) return;
    setMenuMsg(0);
    if (menu.lv === 0) setMenu(null);
    else setMenu({ ...menu, lv: (menu.lv - 1) as Menu["lv"] });
  };
  const qUp = () => { if (qTimer.current) { window.clearTimeout(qTimer.current); qTimer.current = null; setQuant((q) => !q); } };
  useEffect(() => () => { if (qTimer.current) window.clearTimeout(qTimer.current); }, []);
  // INSTANT + touch strip
  const [instant, setInstant] = useState(false);
  const [touch, setTouch] = useState<number | null>(null);
  const stripHold = useRef<{ wasOn: boolean } | null>(null);
  const stripRef = useRef<SVGRectElement>(null);
  const zoneOf = (e: React.PointerEvent) => {
    const r = stripRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(7, Math.floor(((e.clientY - r.top) / r.height) * 8)));
  };
  const stripAt = (z: number) => { setTouch(z); if (fx.u === "beat") set("beat_fx_time", 0, STRIP[z]); };
  const stripDown = (z: number) => {
    stripAt(z);
    if (instant) { stripHold.current = { wasOn: bOn }; if (!bOn) engage(); }
  };
  const stripUp = () => {
    setTouch(null);
    const h = stripHold.current;
    stripHold.current = null;
    if (h && !h.wasOn) disengage();
  };
  const stripLit = (z: number) => fx.u === "beat" && Math.abs(STRIP[z] - bTime) < 1e-4;
  // FX FREQUENCY / channel assign
  const [freq, setFreq] = useState(() => freqOfBands(bBands));
  const freqPos = freqBands(freq) === bBands ? freq : freqOfBands(bBands);
  const turnFreq = (x: number) => { setFreq(x); const b = freqBands(x); if (b !== bBands) set("beat_fx_bands", 0, b); };
  const asIdx = Math.max(0, ASSIGN.findIndex((a) => a[1] === bTarget));
  /** Tempo setting remembered per FX CHANNEL ASSIGN position (guide: TAP / AUTO act on the assigned channel only). */
  const tmem = useRef<Record<number, { src: "link" | "auto"; bpm: number }>>({});
  const pickAssign = (i: number) => {
    const k = ASSIGN[i][1] == null ? (i > asIdx ? i + 1 : i - 1) : i;
    const bit = ASSIGN[Math.max(0, Math.min(7, k))][1];
    if (bit == null || bit === bTarget) return;
    tmem.current[bTarget] = { src, bpm: tap ? bBpmSet : 0 };
    const m = tmem.current[bit] ?? { src: "link" as const, bpm: 0 };
    setSrc(m.src);
    if (m.bpm > 0) { set("beat_fx_tempo_deck", 0, -1); set("beat_fx_unit_bpm", 0, m.bpm); }
    else { set("beat_fx_unit_bpm", 0, 0); set("beat_fx_tempo_deck", 0, m.src === "auto" ? chOf(bit) : -1); }
    set("beat_fx_target", 0, bit);
  };
  const chFx = (c: number) => bTarget === 1 << c || bTarget === 64 || (bTarget === 16 && v("xf_assign", c, 0) === 1) || (bTarget === 32 && v("xf_assign", c, 0) === 2);
  const msNow = bTime * beatMs;
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const timeTxt = fx.u === "rev" ? `decay ${Math.round(bTime * 100)}%` : fx.u === "bit" ? `bit ${Math.round(parVal * 100)}%`
    : fx.u === "pat" ? `pattern ${bb.idx}: ${bbTxt(bb.pats[bb.idx])}` : fx.u === "pump" ? (parMode ? `duck -${duckDb(parVal)} dB` : `offset -${beatTxt(Math.abs(bTime))} beat`)
    : parMode ? `${pName.toLowerCase()} ${Math.round(parVal * 100)}%` : msMode ? `${fmtMs(msNow)} ms` : `${beatTxt(bTime)} beat`;
  /** Parameter row of the lower display (BIT CRUSH, PUMPER, and the pressed FX PARAMETER of ECHO / HALL ECHO). */
  const rowOn = fx.u === "bit" || fx.u === "pump" || parMode;
  const rowLbl = fx.u === "bit" ? "BIT AVG/DEPTH" : fx.u === "pump" && !parMode ? "OFFSET" : pName;
  const rowVal = fx.u === "pump" ? (parMode ? `-${duckDb(parVal)}dB` : `-${beatTxt(Math.abs(bTime))}`) : `${Math.round(parVal * 100)}%`;
  const menuTxt = !menu ? "" : menu.lv === 0 ? UTIL[menu.cat][0] : menu.lv === 1 ? `${UTIL[menu.cat][0]} > ${UTIL[menu.cat][1][menu.item]}`
    : menu.lv === 2 ? `Beat Break Edit, pattern ${menu.pat}: ${bbTxt(bb.pats[menu.pat])}`
    : menu.step < BB_EDIT.length ? `Beat Break Edit, pattern ${menu.pat}, 16th ${BB_EDIT[menu.step] + 1}: ${(bb.pats[menu.pat] >> BB_EDIT[menu.step]) & 1 ? "hit" : "rest"}`
    : `Beat Break Edit, pattern ${menu.pat}: load the guide's example "${BB_PRESETS[menu.step - BB_EDIT.length][0].toLowerCase()}"`;
  const srTxt = t?.sample_rate ? `${Math.round(t.sample_rate / 1000)}K` : null;

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- microphone (no microphone input in the app) */}
      <Kn x={342} y={233} r={14.6} aria="Mic 1 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={342} y={308} r={14.6} aria="Mic 2 level" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Led x0={357.5} y0={212.5} x1={363.5} y1={218.5} rx={L(3)} color="#ff2a2a" off="#3a0808" title={`Mic 1 signal light — ${NA("microphone input")}`} />
      <Led x0={357.5} y0={287} x1={363.5} y1={293} rx={L(3)} color="#ff2a2a" off="#3a0808" title={`Mic 2 signal light — ${NA("microphone input")}`} />
      <SPush cx={X(382.5)} cy={Y(234)} r={L(10.5)} label="ON" size={2.4} {...GREEN} ring="#262626" aria="Mic 1 on/off" {...mic} />
      <SPush cx={X(382.5)} cy={Y(270.5)} r={L(10.5)} label="ON" size={2.4} {...GREEN} ring="#262626" aria="Mic 2 on/off" {...mic} />
      <SPush cx={X(382.5)} cy={Y(308)} r={L(10.5)} label="" {...GREEN} ring="#2fb83a" aria="Talk over" {...mic} />
      <Kn x={358} y={381} r={13} aria="Mic EQ high" value={0.5} min={0} max={1} def={0.5} {...mic} />
      <Kn x={358} y={456} r={13} aria="Mic EQ low" value={0.5} min={0} max={1} def={0.5} {...mic} />

      {/* ---- FILTER key + SWEEP FX keys */}
      <SPush {...key(340.5, 499.5, 379, 517)} {...GREEN} textColor="#24502a" color="#1a2a1c" litText="#52f060" label="FILTER" size={2.5} lit={filtOn} aria="Filter on/off (all channels)" onClick={filterKey}
        title={`FILTER ${filtOn ? "on (lit): the FILTER knobs act on every channel — press to bypass all" : "off: FILTER knobs bypassed — press to enable"}`} />
      {SWEEP.map(([nm], i) => {
        const cx = i % 2 ? 380 : 338, cy = i < 2 ? 552 : 594, sel = swSel === i;
        return <SPush key={nm} cx={X(cx)} cy={Y(cy)} r={L(9.5)} label="" fill="#141414" ring={sel ? "#7aff86" : "#2fb83c"} ringWidth={sel ? 1.3 : 0.9} color="#1e5a26" lit={sel} aria={`Sweep FX ${nm}`}
          onClick={() => pickSweep(i)} title={sel ? `${nm} on (lit) — press to turn Sweep FX off` : `Select ${nm} for the Sweep FX knobs${i === 2 ? " (beat echo wash, the channel's dry signal fades out; engages towards the knob ends)" : i === 3 ? " (engine TIME GATER: a beat-synchronised gate that closes more the further the knob is turned; the filter flavour and the 1/2-beat cell are the engine's)" : ""}`} />;
      })}

      {/* ---- headphones */}
      <Lev x={XL} y={648} w={17} h={13} labels={["OFF (blend)", "ON (split cue)"]} values={[0, 3]} value={v("output_mode", 0, 0) === 3 ? 3 : 0} aria="Split cue"
        onPick={(x) => set("output_mode", 0, x)} />
      <Kn x={357} y={712.5} r={13} aria="Cue mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round((1 - x) * 100)}% cue / ${Math.round(x * 100)}% master`)} onChange={(x) => set("cue_mix", 0, x)} />
      <Kn x={357} y={786} r={13} aria="Headphone level" value={uOfDb(v("cue_db", 0, 0))} min={0} max={1} def={U0} format={(u) => dbFmt(dbOfU(u))} onChange={(u) => set("cue_db", 0, dbOfU(u))} />

      {/* ---- channels */}
      {CH.map((cx, c) => {
        const live = c < n;
        const off = DEAD("channel not in use");
        const peak = live ? t?.decks?.[c]?.peak ?? 0 : 0;
        const fpos = filtPos(c), sk = swKnob[c];
        const fxLit = chFx(c);
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Lev x={cx + 0.5} y={116} w={17} h={13} labels={["USB 1", "USB 2"]} values={[1, 2]} value={1} aria={`Channel ${c + 1} USB 1/2`} title={NA("USB audio interface (the channel plays its deck)")} />
            <Sel x={cx} y={159.5} r={19} fin="input" angles={[30]} idx={0} aria={`Channel ${c + 1} input select`} why="input selector — the channel plays its deck" />
            <Kn x={cx} y={233} r={14.8} fin="grey" centre={0} aria={`Channel ${c + 1} level`} value={v("trim", c, 0)} min={-24} max={12} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.slice(0, 3).map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <Kn key={b.control} x={cx} y={[305, 381, 456][i]} r={15} fin="ring" centre={0} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(live ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <Meter x={cx - 30} top={234} labels={CH_LBL} peak={peak} label={`Channel ${c + 1} level meter`} />
            <Kn x={cx} y={531} r={18.5} fin="filter" centre={0} aria={`Channel ${c + 1} filter`} value={fpos} min={-1} max={1} def={0}
              format={(x) => `${x < -0.03 ? `LPF ${hz(lpOf(x))}` : x > 0.03 ? `HPF ${hz(hpOf(x))}` : "off (centre)"}${filtOn ? "" : " — FILTER key off (bypassed)"}`}
              {...(live ? { onChange: (x: number) => turnFilt(c, x) } : off)} />
            <Kn x={cx} y={594} r={17} fin="ring" centre={0} aria={`Channel ${c + 1} sweep FX`} value={sk} min={-1} max={1} def={0}
              format={(x) => (swSel == null ? "no Sweep FX selected" : Math.abs(x) < 0.03 ? `${SWEEP[swSel][0]}: centre (dry)` : `${SWEEP[swSel][0]} ${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)}
              {...(live ? { onChange: (x: number) => turnSweep(c, x) } : off)} />
            <SPush {...key(cx - 16, 639, cx + 16, 651, 0.5)} fill="#101a30" ring="#3a6ae8" ringWidth={0.55} textColor="#4a82ff" color="#3a78ff" litText="#ffffff" label="CUE" size={2.4}
              lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`} {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <Led x0={cx - 18.5} y0={682} x1={cx + 20} y1={689} on={fxLit} dim={!bOn} color="#f4f4f4" off="#3a3a3a"
              title={`Channel ${c + 1} BPM FX indicator: ${fxLit ? (bOn ? "lit — the BPM FX is applied" : "dim — selected, effect off") : "off"}`} />
            <SFader x={X(cx + 1.25) - L(2.75)} y={Y(723)} w={L(5.5)} h={L(107)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={L(42)} caph={L(16)}
              tickSide="none" capFill="url(#x18-fcap)" capLine="#f0f0f0" slotFill="#000"
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => moveFader(c, x) : undefined} />
            <Lev x={cx + 1} y={869.5} w={20} h={13} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
              onPick={live ? (x) => set("xf_assign", c, x) : undefined} title={live ? undefined : NA("channel not in use")} />
          </g>
        );
      })}
      <Led x0={453} y0={920.5} x1={458} y1={925.5} on={bTarget === 16} dim={!bOn} color="#f4f4f4" off="#4a4a4a" title={`Crossfader A FX indicator: ${bTarget === 16 ? "lit" : "off"}`} />
      <Led x0={680.5} y0={920.5} x1={685.5} y1={925.5} on={bTarget === 32} dim={!bOn} color="#f4f4f4" off="#4a4a4a" title={`Crossfader B FX indicator: ${bTarget === 32 ? "lit" : "off"}`} />
      <SFader x={X(522)} y={Y(923) - L(3)} w={L(97)} h={L(6)} horizontal capw={L(19)} caph={L(47)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
        centerDetent tickSide="none" capFill="url(#x18-xcap)" capLine="#f4f4f4" slotFill="#000"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={moveXf} />

      {/* ---- MASTER column */}
      <Lev x={XM} y={116} w={17} h={13} labels={["STEREO", "MONO"]} values={[0, 1]} value={v("master_mono", 0, 0) > 0.5 ? 1 : 0} aria="Master stereo/mono"
        onPick={(x) => set("master_mono", 0, x)} title={`Master outputs: ${v("master_mono", 0, 0) > 0.5 ? "MONO (left and right summed)" : "STEREO"}`} />
      <Kn x={XM} y={158} r={15} aria="Master level" value={uOfDb(v("master_db", 0, 0))} min={0} max={1} def={U0} format={(u) => dbFmt(dbOfU(u))} onChange={(u) => set("master_db", 0, dbOfU(u))} />
      <Kn x={XM} y={233} r={15} centre={0} aria="Master pan" value={v("master_balance", 0, 0)} min={-1} max={1} def={0}
        format={(x) => (Math.abs(x) < 0.02 ? "centre" : `${x < 0 ? "L" : "R"} ${Math.round(Math.abs(x) * 100)}%`)} onChange={(x) => set("master_balance", 0, x)} />
      <Meter x={763.75} top={279} labels={M_LBL} peak={mPeak[0] ?? 0} label="Master level left" w={4} />
      <Meter x={791.75} top={279} labels={M_LBL} peak={mPeak[1] ?? 0} label="Master level right" w={4} />
      <Kn x={XM} y={531} r={15} aria="Booth level" value={uOfDb(v("booth_db", 0, -60))} min={0} max={1} def={0} format={(u) => `${dbFmt(dbOfU(u))} — ${BOOTH}`}
        onChange={(u) => set("booth_db", 0, dbOfU(u))} />
      <Lev x={XM} y={594} w={17} h={13} labels={["OFF", "ON"]} values={[0, 1]} value={chStart ? 1 : 0} aria="Channel fader start" onPick={(x) => setChStart(x === 1)}
        title={`CHANNEL FADER START ${chStart ? "on: raising a channel fader from the bottom starts its deck" : "off"}`} />
      <Lev x={XM} y={648} w={17} h={13} labels={["OFF", "ON"]} values={[0, 1]} value={xfStart ? 1 : 0} aria="Crossfader start" onPick={(x) => setXfStart(x === 1)}
        title={`X FADER START ${xfStart ? "on: moving the crossfader away from one end starts the decks assigned to the other side" : "off"}`} />
      <Kn x={XM} y={711} r={16} aria="Channel fader contour" value={chCont} min={0} max={1} def={0.5}
        format={(u) => (u < 1 / 3 ? "slow start (louder late)" : u > 2 / 3 ? "fast cut (louder early)" : "linear")} onChange={turnChCont} />
      <Kn x={XM} y={785.5} r={16} aria="Crossfader contour" value={xfCont} min={0} max={1} def={0.5}
        format={(u) => (u < 1 / 3 ? "smooth (mixing)" : u > 2 / 3 ? "sharp cut (scratching)" : "club (constant power)")} onChange={turnXfCont} />

      {/* ---- FX panel: USB, QUANTIZE, MIDI, Engine Connect */}
      <SPush cx={X(850)} cy={Y(233)} r={L(8.5)} label="" fill="#0c0c0c" ring="#e8e8e8" ringWidth={0.8} color="#f4f4f4" lit={quant} aria="Quantize / utility" onDown={qDown} onUp={qUp}
        title={`QUANTIZE ${quant ? "on (lit): BPM FX switch on at the next beat of the master deck" : "off"} — hold 1 s to ${menu ? "exit" : "enter"} the Utility menu (only FX > Beat Break Edit is implemented)`} />
      <SPush cx={X(892.5)} cy={Y(233)} r={L(8.5)} label="" fill="#0c0c0c" ring="#e8e8e8" ringWidth={0.8} aria="MIDI start/stop" {...DEAD("MIDI output / MIDI clock out")} />
      <SPush cx={X(935)} cy={Y(233)} r={L(8.5)} label="" fill="#0c0c0c" ring="#e8e8e8" ringWidth={0.8} color="#f4f4f4" lit={linked} aria="Engine Connect" onClick={engineConnect}
        title={`ENGINE CONNECT ${linked ? "on (lit): the BPM FX follow the master deck's tempo — press to keep the current BPM manually" : "off — press to take the tempo from the decks"} (hold: player channel assignment — ${NA("networked media players")})`} />

      {/* ---- displays */}
      <g role="status" aria-label={`BPM FX display: ${menu ? `Utility menu: ${menuTxt}` : `${fx.name}${bOn ? " on" : ""}, FX assign ${ASSIGN[asIdx][0]}, frequency ${BAND_TXT[bBands] ?? "custom"}, ${bpm.toFixed(1)} BPM ${tap ? "TAP" : src === "auto" ? "AUTO" : "LINK"}, FX time ${timeTxt}`}`}
        style={{ pointerEvents: "none" }}>
        {menu ? <>
          <Label x={X(892)} y={Y(289.5) + 0.8} size={2.5} weight={700} fill="#f4f4f4">{menu.lv === 0 ? "UTILITY" : menu.lv === 1 ? UTIL[menu.cat][0] : menu.lv === 2 ? "BEAT BREAK EDIT" : `PATTERN ${menu.pat}`}</Label>
          <rect x={X(855)} y={Y(293.5)} width={L(74)} height={0.2} fill="#8a8a8a" />
          {menu.lv < 2 ? (() => {
            const list = menu.lv === 0 ? UTIL.map((c) => c[0]) : UTIL[menu.cat][1];
            const cur = menu.lv === 0 ? menu.cat : menu.item;
            const top = Math.max(0, Math.min(list.length - 4, cur - 1));
            return list.slice(top, top + 4).map((name, i) => {
              const k = top + i, y = 299.5 + i * 7.5, sel = k === cur;
              return <g key={name}>
                {sel && <rect x={X(855)} y={Y(y - 3.4)} width={L(74)} height={L(6.8)} fill="#f4f4f4" />}
                <Label x={X(857)} y={Y(y) + 0.8} size={2.2} weight={sel ? 700 : 500} fill={sel ? "#000" : "#d8d8d8"} anchor="start">{name}</Label>
                {menu.lv === 0 && <Label x={X(929)} y={Y(y) + 0.8} size={2.2} weight={600} fill={sel ? "#000" : "#d8d8d8"} anchor="end">›</Label>}
              </g>;
            });
          })() : menu.lv === 2 ? <>
            <rect x={X(855)} y={Y(296.5)} width={L(74)} height={L(7)} fill="#f4f4f4" />
            <Label x={X(892)} y={Y(300) + 0.8} size={2.3} weight={700} fill="#000">{`‹  PATTERN ${menu.pat}  ›`}</Label>
            <Steps x0={855} x1={929} y={312} mask={bb.pats[menu.pat]} />
            <Label x={X(892)} y={Y(323) + 0.7} size={1.9} weight={500} fill="#bcbcbc">PRESS TO EDIT · BACK</Label>
          </> : menu.step < BB_EDIT.length ? <>
            <Steps x0={855} x1={929} y={303} mask={bb.pats[menu.pat]} cur={BB_EDIT[menu.step]} />
            <Label x={X(892)} y={Y(314) + 0.8} size={2.2} weight={600} fill="#f4f4f4">{`16TH ${BB_EDIT[menu.step] + 1}: ${(bb.pats[menu.pat] >> BB_EDIT[menu.step]) & 1 ? "HIT" : "REST"}`}</Label>
            <Label x={X(892)} y={Y(323) + 0.7} size={1.9} weight={500} fill="#bcbcbc">PRESS = HIT / REST · BACK</Label>
          </> : <>
            <Steps x0={855} x1={929} y={303} mask={BB_PRESETS[menu.step - BB_EDIT.length][1]} />
            <Label x={X(892)} y={Y(314) + 0.8} size={2.2} weight={600} fill="#f4f4f4">{`EXAMPLE: ${BB_PRESETS[menu.step - BB_EDIT.length][0]}`}</Label>
            <Label x={X(892)} y={Y(323) + 0.7} size={1.9} weight={500} fill="#bcbcbc">PRESS = LOAD · BACK</Label>
          </>}
          {menuMsg > 0 && <>
            <rect x={X(853)} y={Y(305)} width={L(78)} height={L(14)} fill="#000" stroke="#f4f4f4" strokeWidth={0.25} />
            <Label x={X(892)} y={Y(309.5) + 0.7} size={2.1} weight={600} fill="#f4f4f4">{UTIL[menu.cat][1][menu.item]}</Label>
            <Label x={X(892)} y={Y(315) + 0.7} size={1.9} weight={500} fill="#c8c8c8">not available in SUBMOTIF</Label>
          </>}
        </> : <>
          <Label x={X(892)} y={Y(293.5) + 1.6} size={4.4} weight={500} fill="#f4f4f4">{fx.name}</Label>
          {bOn && <rect x={X(921)} y={Y(286)} width={L(10)} height={L(7)} rx={0.3} fill="#f4f4f4"><title>effect on</title></rect>}
          {bOn && <Label x={X(926)} y={Y(289.5) + 0.75} size={2.0} weight={800} fill="#000">ON</Label>}
          <Label x={X(854)} y={Y(304.5) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">FX ASSIGN:</Label>
          <Label x={X(931)} y={Y(304.5) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="end">{ASSIGN[asIdx][0]}</Label>
          <Label x={X(854)} y={Y(311) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">FREQUENCY:</Label>
          <Label x={X(931)} y={Y(311) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="end">{BAND_TXT[bBands] ?? "—"}</Label>
          <rect x={X(855)} y={Y(315)} width={L(74)} height={L(4.5)} fill="none" stroke="#d8d8d8" strokeWidth={0.2} />
          <rect x={X(855) + ((freqPos + 1) / 2) * L(74) - L(5)} y={Y(315)} width={L(10)} height={L(4.5)} fill="#f4f4f4" />
          <Label x={X(854)} y={Y(323.5) + 0.7} size={2.3} weight={500} fill="#bcbcbc" anchor="start">LOW</Label>
          <Label x={X(931)} y={Y(323.5) + 0.7} size={2.3} weight={500} fill="#bcbcbc" anchor="end">HIGH</Label>
        </>}
        {srTxt && <><rect x={X(854)} y={Y(358)} width={L(9)} height={L(5)} rx={0.2} fill="#d8d8d8" /><Label x={X(858.5)} y={Y(360.5) + 0.65} size={1.8} weight={800} fill="#000">{srTxt}</Label></>}
        {quant && <Label x={X(866)} y={Y(360.5) + 0.65} size={1.9} weight={700} fill="#d8d8d8" anchor="start">Q{!gridOk && blinkA("0.8s")}</Label>}
        <Label x={X(857)} y={Y(368) + 0.7} size={2.3} weight={500} fill="#d8d8d8" anchor="start">{tap ? "TAP" : src === "auto" ? "INPUT" : "LINK"}</Label>
        <Label x={X(857)} y={Y(373) + 0.7} size={2.3} weight={500} fill="#d8d8d8" anchor="start">TEMPO</Label>
        <Label x={X(916)} y={Y(370) + 2.5} size={6.6} weight={400} fill="#f4f4f4" anchor="end">{bpm.toFixed(1)}{!tap && !followed && blinkA("1s")}</Label>
        <rect x={X(917.5)} y={Y(361.5)} width={L(13.5)} height={L(5.5)} rx={0.2} fill="none" stroke="#d8d8d8" strokeWidth={0.2} />
        <Label x={X(924.25)} y={Y(364.25) + 0.65} size={1.8} weight={700} fill="#d8d8d8">{tap ? "TAP" : src === "auto" ? "AUTO" : "LINK"}</Label>
        <Label x={X(924.25)} y={Y(371.5) + 0.7} size={2.3} weight={500} fill="#d8d8d8">BPM</Label>
        {rowOn ? <>
          <Label x={X(854)} y={Y(384) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">{rowLbl} :</Label>
          <rect x={X(912)} y={Y(380.5)} width={L(19)} height={L(7)} fill="#f4f4f4" />
          <Label x={X(930)} y={Y(384) + 0.8} size={2.3} weight={600} fill="#000" anchor="end">{rowVal}</Label>
        </> : fx.u === "pat" ? <>
          <Label x={X(854)} y={Y(380.5) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">PATTERN :</Label>
          <rect x={X(915)} y={Y(377)} width={L(16)} height={L(7)} fill="#f4f4f4" />
          <Label x={X(930)} y={Y(380.5) + 0.8} size={2.3} weight={600} fill="#000" anchor="end">{bb.idx}</Label>
          <Steps x0={855} x1={931} y={388.5} mask={bb.pats[bb.idx]} />
        </> : fx.u === "beat" ? <>
          <Label x={X(854)} y={Y(384) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">FX TIME :</Label>
          {!msMode && <rect x={X(882)} y={Y(380.5)} width={L(14)} height={L(7)} fill="#f4f4f4" />}
          <Label x={X(889)} y={Y(384) + 0.8} size={2.3} weight={600} fill={msMode ? "#d8d8d8" : "#000"}>{beatTxt(bTime)}</Label>
          <rect x={X(899)} y={Y(380.5)} width={0.25} height={L(7)} fill="#d8d8d8" />
          {msMode && <rect x={X(902)} y={Y(380.5)} width={L(29)} height={L(7)} fill="#f4f4f4" />}
          <Label x={X(930)} y={Y(384) + 0.8} size={2.3} weight={600} fill={msMode ? "#000" : "#d8d8d8"} anchor="end">{fmtMs(msNow)}ms</Label>
        </> : <>
          <Label x={X(854)} y={Y(384) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">FX DECAY :</Label>
          <Label x={X(930)} y={Y(384) + 0.8} size={2.3} weight={600} fill="#d8d8d8" anchor="end">{Math.round(bTime * 100)}%</Label>
        </>}
        <Label x={X(854)} y={Y(fx.u === "pat" ? 395 : 392.5) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="start">{hold ? "FX HOLD :" : "FX AMOUNT :"}</Label>
        <Label x={X(930)} y={Y(fx.u === "pat" ? 395 : 392.5) + 0.8} size={2.3} weight={500} fill="#d8d8d8" anchor="end">{hold && amt > 0.5 ? "HOLD" : `${Math.round((hold ? amt * 2 : amt) * 100)}%`}</Label>
      </g>

      {/* ---- FX SELECT row */}
      <SPush cx={X(849.5)} cy={Y(457)} r={L(8.25)} label="" fill="#0c0c0c" ring="#e8e8e8" ringWidth={0.8} aria="Back" onClick={menuBack}
        title={menu ? "BACK: return to the previous Utility screen (top level: exit the menu)" : "BACK: works only in the Utility menu (hold QUANTIZE 1 s to open it)"} />
      <Enc x={XS} y={457} r={13.75} aria="FX select" text={menu ? menuTxt : fx.name} onStep={(d) => (menu ? menuStep(d) : pickFx(d))} onPress={menu ? menuEnter : undefined}
        title={menu ? `ENTER (Utility menu): turn to select, press to confirm / enter — ${menuTxt}` : `FX SELECT: turn to choose the BPM effect (${fx.name}); press = ENTER in the Utility menu (hold QUANTIZE 1 s)`} />
      <SPush cx={X(934.5)} cy={Y(457)} r={L(8.25)} label="" fill="#0c0c0c" ring="#3a78ff" ringWidth={0.8} aria="FX cue"
        color="#3a78ff" lit={v("beat_fx_cue", 0, 0) > 0.5} onClick={() => set("beat_fx_cue", 0, v("beat_fx_cue", 0, 0) > 0.5 ? 0 : 1)}
        title={`FX CUE ${v("beat_fx_cue", 0, 0) > 0.5 ? "on (lit): the BPM FX is sent to the headphones' cue channel (effect off = preview in the headphones only)" : "off — press to preview the BPM FX in the headphones' cue channel"}`} />
      <Sel x={XS} y={526} r={16} angles={ASSIGN_ANG} idx={asIdx} labels={ASSIGN.map((a) => a[0])} aria="FX channel assign" onPick={pickAssign} />

      {/* ---- FX TIME, TAP, FREQUENCY, INSTANT, ON/OFF, AMOUNT */}
      <Enc x={860} y={594} r={12.5} aria="FX time / parameter" text={timeTxt} onStep={timeStep} onPress={() => { if (fx.u === "beat") setTMode((m) => (m + 1) % (pName ? 3 : 2)); else if (fx.u === "pump") setTMode((m) => (m === 2 ? 0 : 2)); else if (fx.u === "rev") toggleFreeze(); }}
        title={tapDown ? `TAP held: turn to set the BPM (${bpm.toFixed(1)}) in steps of 1, Shift+turn (press and turn) in steps of 0.1`
          : fx.u === "rev" ? `REVERB decay ${Math.round(bTime * 100)}% — ${frozen ? "FROZEN (the reverb holds, the channel audio is killed): press to release" : bOn ? "press to freeze the reverb and kill the channel audio" : "turn BPM FX on, then press to freeze the reverb"}`
          : fx.u === "bit" ? `FX PARAMETER bit average / bit depth ${Math.round(parVal * 100)}%: turn to change (more = coarser)`
          : fx.u === "pat" ? `FX TIME: Pattern ${bb.idx} (${bbTxt(bb.pats[bb.idx])}) — turn to select Pattern 0–15; edit them in Utility > FX > Beat Break Edit (the guide does not publish the factory patterns: here all 16 start as the four main beats, the guide's three examples are presets in the editor)`
          : fx.u === "pump" ? (parMode ? `PUMPER DUCK -${duckDb(parVal)} dB (guide: -2 … -20 dB): turn to change, press for the offset` : `PUMPER OFFSET -${beatTxt(Math.abs(bTime))} beat (guide: -1/16, -1/8, -1/4, -1/2): turn to change, press for the duck amount (the guide does not say which knob edits which)`)
          : fx.name === "SCRATCH" ? `SCRATCH cell ${timeTxt}: each beat alternates forward / reverse (guide); turn to change the cell length, press to switch between beat division and milliseconds`
          : parMode ? `FX PARAMETER ${pName} ${Math.round(parVal * 100)}%: turn to change, press for the beat division`
          : `FX TIME ${timeTxt}: turn to change, press to switch between beat division and milliseconds${pName ? ` (and ${pName})` : ""}`} />
      <SPush cx={X(860)} cy={Y(671)} r={L(9.5)} label="TAP" size={2.6} fill="#121212" ring="#2a2a2a" ringWidth={0.6} textColor="#3ed04a"
        color={tap ? "#1f7a2a" : "#45e050"} litText={tap ? "#c8ffd0" : "#052a08"} lit={tap || src === "auto" || tapDown} aria="Tap / auto"
        onDown={tapOn} onUp={tapOff}
        title={`TAP: tap 3 or more times in tempo (dim = tapped BPM); hold 1 s = AUTO tempo from the deck of the FX CHANNEL ASSIGN channel (bright; the X-FADER / MASTER positions use the master deck). Each FX CHANNEL ASSIGN position keeps its own tempo. Now: ${tap ? `TAP ${bpm.toFixed(1)} BPM` : src === "auto" ? "AUTO" : "Engine Connect (LINK)"}`} />
      <Kn x={XF} y={747.5} r={16} centre={0} aria="FX frequency" value={freqPos} min={-1} max={1} def={0}
        format={(x) => `${BAND_TXT[freqBands(x)]}${freqBands(x) === 7 ? " (whole spectrum)" : ""}`} onChange={turnFreq} />
      <SPush {...key(842.5, 840, 879, 854, 0.6)} {...GREEN} ring="#2a2a2a" label="INSTANT" size={2.3} textColor="#24502a" color="#1a2a1c" litText="#52f060" lit={instant} aria="Instant FX mode" onClick={() => setInstant((i) => !i)}
        title={`INSTANT ${instant ? "on (lit): touch and hold the strip to play the effect, slide to change the division" : "off: tap the strip to choose the time division"}`} />
      <g role="group" aria-label="Time division lights" style={{ pointerEvents: "none" }}>
        {STRIP.map((b, z) => {
          const on = stripLit(z) || touch === z;
          return <rect key={b} x={X(931)} y={Y(STRIP_Y[z] - 2)} width={L(11)} height={L(4)} rx={0.3} fill={on ? "#f4f4f4" : "#1a1a1a"} filter={on ? "url(#glow)" : undefined} />;
        })}
      </g>
      <rect ref={stripRef} x={X(899)} y={Y(580)} width={L(47)} height={L(272)} fill="transparent" role="slider" tabIndex={0} aria-label="FX touch strip"
        aria-valuemin={0} aria-valuemax={7} aria-valuenow={touch ?? Math.max(0, STRIP.findIndex((b) => Math.abs(b - bTime) < 1e-4))}
        aria-valuetext={touch != null ? `touched: ${beatTxt(STRIP[touch])}` : fx.u === "beat" ? `${beatTxt(bTime)} beat` : "released"}
        style={{ cursor: "pointer", touchAction: "none", outline: "none" }}
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } stripDown(zoneOf(e)); }}
        onPointerMove={(e) => { if (touch != null) { const z = zoneOf(e); if (z !== touch) stripAt(z); } }}
        onPointerUp={stripUp} onPointerCancel={stripUp}
        onKeyDown={(e) => {
          const cur = touch ?? Math.max(0, STRIP.findIndex((b) => Math.abs(b - bTime) < 1e-4));
          if ((e.key === " " || e.key === "Enter") && !e.repeat && touch == null) { stripDown(cur); e.preventDefault(); }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            const z = Math.max(0, Math.min(7, cur + (e.key === "ArrowDown" ? 1 : -1)));
            if (touch != null) stripAt(z); else if (!instant) { stripAt(z); setTouch(null); }
            e.preventDefault();
          }
        }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stripUp(); }}>
        <title>{instant ? "FX touch strip (INSTANT): touch and hold to switch the effect on, slide to change the division, release to switch it off"
          : `FX touch strip: tap a division to select it${fx.u === "beat" ? "" : ` (${fx.name} has no time division)`}`}</title>
      </rect>
      <SPush cx={X(XF)} cy={Y(916)} r={L(21.5)} label="" fill="url(#x18-blueoff)" color="url(#x18-blue)" ring="#3a6ad0" ringWidth={0.8} lit={bOn} blink={bOn} aria="BPM FX on/off"
        onClick={onOff} title={`BPM FX ${bOn ? "on (flashing) — press to turn off" : `off — press to turn on${quant ? " (quantized to the next beat)" : ""}`}`} />
      <Kn x={924.5} y={915} r={16.5} aria="FX amount" value={amt} min={0} max={1} def={0.5}
        format={(x) => (hold ? (x > 0.5 ? "echo HOLD (past centre: the repeats are held while the BPM FX is on)" : `echo ${Math.round(x * 200)}%`) : x < 0.01 ? "dry" : `${Math.round(x * 100)}% wet`)} onChange={turnAmount} />
    </Unit>
  );
}
const BG = buildBg();
