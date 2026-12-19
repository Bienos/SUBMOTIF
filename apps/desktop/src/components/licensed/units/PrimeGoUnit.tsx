// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) PRIME GO+ two-deck portable standalone top panel.
// Geometry: measured on the official top-down product image (denondj.com PRIME GO+ page, "Gallery-Top") scaled to the 411 mm
// width of the user guide's technical specifications (411 × 274 × 53 mm); layout cross-checked against the user guide's
// PRIME GO / PRIME GO+ "Top Panel" drawing (combined Engine OS user guide v4). Colours sampled from the same image. No
// manufacturer logos or wordmarks are drawn (only the printed model name and legends). Controls behave as the user guide
// describes: pad modes (hot cue, manual/auto loop, roll; BANK for pads 5–8), AUTO LOOP encoder with SHIFT jump/move, SYNC with
// hold-for-key-sync, VINYL with hold-for-grid-edit, one FX unit (select, time/parameter, wet/dry, on, assign 1/2), Sweep FX A,
// browse/load/view/control centre, touchscreen performance and library views. Hardware SUBMOTIF does not have (mic and aux
// inputs, battery, Wi-Fi streaming, media slots) stays drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, GridOp, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import type { Tr } from "../../hardware/PlayerFace";
import { SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { dbFmt, NA, type ControllerProps } from "./common";

// ---- geometry: reference pixels (top-down image, body 137…859 px = 411 mm) → mm ----
const K = 411 / 722;
const X = (p: number) => (p - 137) * K;
const Y = (p: number) => (p - 50) * K;
const L = (p: number) => p * K;
const W = 411, H = +((553 - 50) * K).toFixed(1); // 286.3 mm: 274 mm body plus the front-panel knobs seen from above
const TOFF = 519.4;                              // top FX/EQ panel left → right (px)
const OFF = 495;                                 // lower deck section left → right (px)
const CHX = [401.5, 590];                        // mixer channel centres (px)
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const LEG = "#1d1d1e", DIM = "#3c3c3e", BLUE = "#3a8cff", GREEN = "#38e05a";
const PAD = ["#fa9e27", "#ec3557", "#6d6cf0", "#ec3557", "#86cc4c", "#26e98e", "#15e6e3", "#fadb32"]; // hot cue 1–8 (1–4 sampled)
const RANGES = [4, 8, 10, 20, 50]; // ±100 % is not offered: the engine's slowest rate is 0.25 (−75 %)
const JUMPS = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const SIZES = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const PADSIZES = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const ROLLS = [1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 2]; // 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 (user guide)
// BPM FX of the guide's appendix that the engine's beat-FX unit implements.
// 4th field = variant of the engine type: 1 = HOLD ECHO (ECHO + `beat_fx_freeze`), 2 = FLANGER (—) (FLANGER + `beat_fx_polarity` 1).
// HOLD ECHO has no FEEDBACK parameter: its guide parameter "Amount / Feedback" is the wet/dry knob (see holdAmt / holdSet).
type Kind = "beats" | "size" | "pitch" | "none";
const FX: [string, number, Kind, (1 | 2)?][] = [["ECHO", 1, "beats"], ["ECHO OUT", 19, "beats"], ["HOLD ECHO", 1, "beats", 1], ["DELAY", 0, "beats"], ["PING PONG", 2, "beats"], ["REVERB", 4, "size"], ["FLANGER", 6, "beats"],
  ["FLANGER (—)", 6, "beats", 2], ["PHASER", 7, "beats"], ["ROLL", 11, "beats"], ["BEATBREAK", 31, "none"], ["LFO FILTER", 8, "beats"], ["GATE", 10, "beats"], ["BRAKE", 14, "beats"], ["BACKSPIN", 25, "beats"], ["CRUSH", 29, "none"],
  ["PITCH", 13, "pitch"]];
const fxIdx = (type: number, freeze: number, pol: number) =>
  Math.max(0, FX.findIndex((x) => x[1] === type && (x[3] === 1) === (type === 1 && freeze > 0.5) && (x[3] === 2) === (type === 6 && pol > 0.5)));
// HOLD ECHO "Amount / Feedback" (guide, 0–100 %) on the wet/dry knob a: 0 not heard; a < 50 % mixed with the programme (wet = 2a);
// 50 % = 100 % wet; above that wet stays 100 % and the feedback rises to "no decay" at 100 % (engine: the sub-parameter
// beat_fx_param 0 → 1 = feedback 0.4 → exactly 1.0). Implemented, not fully verified: the engine's loop keeps taking
// new input while the guide's effect grabs one chunk and holds it, and a = 0 does not clear the buffer.
const holdAmt = (depth: number, par: number) => (depth < 0.999 ? depth / 2 : 0.5 + Math.max(0, par) / 2);
// BeatBreak PATTERN (Engine DJ appendix: 10 patterns "as shown in the second display", only these three printed; 16 steps, block = hit,
// line = rest) → the engine's BEAT BREAK mask (bit k = strike on 16th k of the bar). Patterns 4–10 are NOT published in the guide,
// so they are not offered (not invented); the encoder and the FX bar say "of 10".
const BB_PATTERNS = ["███_███_███_███_", "█_█_█_█_█_█_█_█_", "█__██__██__██__█"];
const bbMask = (p: string) => [...p].reduce((m, ch, k) => (ch === "█" ? m | (1 << k) : m), 0);
const FXBEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2, 2, 3, 4, 8, 16, 32, 64];
const FREQ = [[1, "LOW"], [3, "LOW+MID"], [7, "FULL"], [6, "MID+HIGH"], [4, "HIGH"]] as const;

const beatsTxt = (b: number) => {
  if (b >= 1) return Number.isInteger(b) ? `${b}` : `${Math.round(b * 2)}/2`;
  const den = Math.round(1 / b);
  if (Math.abs(1 / den - b) < 1e-6) return `1/${den}`;
  return `${Math.round(b * 4)}/4`;
};
const rem = (s: number) => { const t = Math.max(0, s); const m = Math.floor(t / 60), x = t - m * 60; return `${String(m).padStart(2, "0")}:${x.toFixed(1).padStart(4, "0")}`; };
const camShift = (c: string | null | undefined, semis: number) => {
  const m = /^(\d{1,2})([AB])$/.exec(c ?? "");
  if (!m) return c ?? null;
  return `${((((Number(m[1]) - 1 + 7 * semis) % 12) + 12) % 12) + 1}${m[2]}`;
};
const keySyncSemis = (from: string | null | undefined, to: string | null | undefined) => {
  const a = /^(\d{1,2})[AB]$/.exec(from ?? ""), b = /^(\d{1,2})[AB]$/.exec(to ?? "");
  if (!a || !b) return null;
  let s = (((7 * (Number(b[1]) - Number(a[1]))) % 12) + 12) % 12;
  if (s > 6) s -= 12;
  return s;
};

// ---- static artwork (SVG string, px → mm) ----
type TO = { c?: string; w?: number; a?: "start" | "middle" | "end"; ls?: number };
const tx = (x: number, y: number, s: string, size = 2.4, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y))}" font-size="${size}" fill="${o.c ?? LEG}" font-weight="${o.w ?? 600}" text-anchor="${o.a ?? "middle"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = "#3a3a3c", w = 0.35) => `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** dark label plate with light text (JUMP | MOVE, RANGE, SLIP, TALKOVER) */
const plate = (x: number, y: number, w: number, s: string, size = 2.3) => box(x - w / 2, y - 3.4, x + w / 2, y + 3.4, "#1f1f20", "none", 0.4) + tx(x, y + 1.9, s, size, { c: "#e6e6e6" });
/** dot scale around a knob (11 dots, 270°) */
const dots = (x: number, y: number, R: number, n = 11) => Array.from({ length: n }, (_, i) => {
  const a = ((-135 + (i * 270) / (n - 1) - 90) * Math.PI) / 180;
  return `<circle cx="${f(X(x + Math.cos(a) * R))}" cy="${f(Y(y + Math.sin(a) * R))}" r="${i === (n - 1) / 2 ? 0.4 : 0.28}" fill="#2a2a2c"/>`;
}).join("");

const DEFS = `<defs>
<linearGradient id="pgo-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5e5e60"/><stop offset="1" stop-color="#3e3e40"/></linearGradient>
<linearGradient id="pgo-top" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a3a2a3"/><stop offset=".55" stop-color="#b9b8b9"/><stop offset="1" stop-color="#c6c6c6"/></linearGradient>
<linearGradient id="pgo-deck" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#b4b4b5"/><stop offset=".45" stop-color="#ababac"/><stop offset="1" stop-color="#8c8c8d"/></linearGradient>
<linearGradient id="pgo-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a6a5a6"/><stop offset=".5" stop-color="#959596"/><stop offset="1" stop-color="#a2a1a2"/></linearGradient>
<pattern id="pgo-brush" width="7" height="0.7" patternUnits="userSpaceOnUse"><path d="M0 0.35H5" stroke="#ffffff" stroke-opacity=".08" stroke-width="0.25"/></pattern>
<pattern id="pgo-vent" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><rect width="1.1" height="1.1" fill="#9a9a9b"/><circle cx=".55" cy=".55" r=".32" fill="#5e5e60"/></pattern>
<radialGradient id="pgo-knob" cx="40%" cy="30%" r="75%"><stop stop-color="#3a3a3c"/><stop offset=".55" stop-color="#121213"/><stop offset="1" stop-color="#050506"/></radialGradient>
<radialGradient id="pgo-cap" cx="40%" cy="30%" r="75%"><stop stop-color="#2c2c2e"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient>
<linearGradient id="pgo-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#262627"/><stop offset="1" stop-color="#111112"/></linearGradient>
<linearGradient id="pgo-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1e1e20"/><stop offset="1" stop-color="#121214"/></linearGradient>
<linearGradient id="pgo-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4b"/><stop offset=".45" stop-color="#232324"/><stop offset=".55" stop-color="#151516"/><stop offset="1" stop-color="#3a3a3b"/></linearGradient>
<linearGradient id="pgo-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#4a4a4b"/><stop offset=".5" stop-color="#1a1a1b"/><stop offset="1" stop-color="#3a3a3b"/></linearGradient>
<linearGradient id="pgo-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".35" stop-color="#9a9a9a"/><stop offset=".6" stop-color="#e6e6e6"/><stop offset="1" stop-color="#8a8a8a"/></linearGradient>
<filter id="pgo-led" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="0.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

/** Upper FX / EQ (left) or mic / booth / main / EQ (right) panel. */
function topArt(side: 0 | 1) {
  const o = side ? TOFF : 0, P = (p: number) => p + o;
  let s = box(P(139), 53, P(338), 251, "url(#pgo-top)", "#4a4a4c", 1.2, 0.4) + box(P(139), 53, P(338), 251, "url(#pgo-brush)", "none", 1.2);
  if (!side) {
    s += tx(162, 93, "FX", 3) + tx(162, 131.5, "FX SELECT", 2.3) + tx(212, 131.5, "FX TIME/", 2.3) + tx(212, 137.5, "PARAMETER", 2.3);
    s += dots(260.7, 111, 19.5) + tx(247, 130.5, "MIN", 2.3) + tx(275, 130.5, "MAX", 2.3) + tx(261, 137.5, "WET/DRY", 2.3) + tx(309, 114, "ASSIGN", 2.3);
    s += circ(309, 68, 2.4, "#1a1a1a", "#4a4a4c", 0.3) + tx(300, 70.4, "⚡", 2.3, { a: "end" });
  } else {
    s += tx(746, 74.5, "PRIME GO+", 5.8, { w: 400, ls: 0.5 });
    s += circ(827.3, 72.7, 13, "url(#pgo-chrome)") + circ(827.3, 72.7, 10.6, "#151516");
    s += [[681.7, "MIC 1", "+20"], [730, "MIC 2", "+20"], [779, "BOOTH", "+10"]].map(([x, l, mx]) => tx(x as number, 92, l as string, 2.3) + dots(x as number, 111.7, 19)
      + tx((x as number) - 13, 131, "−∞", 2.2, { c: DIM }) + tx((x as number) + 13, 131, mx as string, 2.2, { c: DIM }) + tx(x as number, 137.5, "LEVEL", 2.3)).join("");
    s += `<path d="M${f(X(817))} ${f(Y(89))}H${f(X(806))}Q${f(X(803))} ${f(Y(89))} ${f(X(803))} ${f(Y(92))}V${f(Y(137))}Q${f(X(803))} ${f(Y(140))} ${f(X(806))} ${f(Y(140))}H${f(X(847))}Q${f(X(850))} ${f(Y(140))} ${f(X(850))} ${f(Y(137))}V${f(Y(92))}Q${f(X(850))} ${f(Y(89))} ${f(X(847))} ${f(Y(89))}H${f(X(837))}" fill="none" stroke="${LEG}" stroke-width="0.4"/>`;
    s += tx(827, 91.3, "MAIN", 2.3) + dots(826.7, 111.7, 21) + tx(813, 131, "−∞", 2.2, { c: DIM }) + tx(841, 131, "+10", 2.2, { c: DIM }) + tx(827, 137.5, "LEVEL", 2.3);
    s += plate(680.7, 160, 27, "TALKOVER", 2.3);
  }
  s += box(P(150), 165, P(328), 169.5, "url(#pgo-vent)", "none", 0.3);
  s += dots(P(162.3), 193.3, 18) + tx(P(150), 212.5, "MIN", 2.2, { c: DIM }) + tx(P(175), 212.5, "MAX", 2.2, { c: DIM }) + tx(P(162.3), 218.8, "LEVEL", 2.3);
  s += [[211.7, "LOW", "+6"], [260, "MID", "+10"], [308.7, "HIGH", "+10"]].map(([x, l, mx]) => dots(P(x as number), 193.3, 19.5)
    + tx(P((x as number) - 12), 212.5, "−∞", 2.2, { c: DIM }) + tx(P((x as number) + 12), 212.5, mx as string, 2.2, { c: DIM }) + tx(P(x as number), 218.8, l as string, 2.3)
    + circ(P(x as number), 193.3, 16.2, "none", "#ececec", 0.6)).join("");
  s += tx(P(side ? 236 : 239), 244, side ? "DECK 2" : "DECK 1", 3.2, { w: 500 });
  return s;
}

/** Lower deck section (pads, platter, transport, pitch). */
function deckArt(side: 0 | 1) {
  const o = side ? OFF : 0, P = (p: number) => p + o;
  let s = box(P(139), 253, P(360), 528, "url(#pgo-deck)", "#4a4a4c", 1.2, 0.4) + box(P(139), 253, P(360), 528, "url(#pgo-brush)", "none", 1.2);
  s += ln(P(147), 284, P(297), 284, "#3a3a3c", 0.5);
  s += tx(P(329.3), 277, "AUTO LOOP", 2.3) + circ(P(329.3), 299, 16.7, "#f4f4f4") + plate(P(329.3), 320, 35, "JUMP | MOVE", 2.3);
  s += tx(P(331), 352, "━ KEY SYNC", 2.3);
  // platter recess, outer rubber ring and the brushed metal top with its four light reflections
  s += circ(P(221.7), 400, 71, "#2b2b2d", "#5a5a5c", 0.4) + circ(P(221.7), 400, 68.5, "#0b0b0c") + circ(P(221.7), 400, 63.5, "none", "#262628", 0.9) + circ(P(221.7), 400, 60.8, "none", "#1e1e20", 0.6);
  s += circ(P(221.7), 400, 58.6, "#17161c", "#060607", 0.5);
  const cx = X(P(221.7)), cy = Y(400), R = L(58);
  s += `<radialGradient id="pgo-wedge${side}" gradientUnits="userSpaceOnUse" cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}"><stop stop-color="#c4c1ca"/><stop offset=".55" stop-color="#6a6771"/><stop offset="1" stop-color="#2a2930"/></radialGradient>`;
  for (const a of [0, 90, 180, 270]) {
    const p = (d: number) => `${f(cx + R * Math.sin(((a + d) * Math.PI) / 180))} ${f(cy - R * Math.cos(((a + d) * Math.PI) / 180))}`;
    s += `<path d="M${f(cx)} ${f(cy)}L${p(-40)}A${f(R)} ${f(R)} 0 0 1 ${p(40)}Z" fill="url(#pgo-wedge${side})" opacity=".6"/>`;
    s += `<path d="M${f(cx)} ${f(cy)}L${p(-22)}A${f(R)} ${f(R)} 0 0 1 ${p(22)}Z" fill="url(#pgo-wedge${side})" opacity=".3"/>`;
  }
  s += circ(P(221.7), 400, 58.6, "none", "#2a2a30", 0.8);
  s += tx(P(289.3), 451, "VINYL", 2.3) + plate(P(289.3), 472.3, 14, "SLIP", 2.3);
  // pitch fader housing and scale
  s += box(P(311.7), 367.3, P(348.3), 472.7, "#9a9a9c", "#2a2a2c", 1.2, 0.4) + box(P(314.5), 371, P(345.5), 469, "#2e2e30", "none", 0.6);
  s += Array.from({ length: 19 }, (_, i) => 378 + i * 4.8).map((y) => ln(P(315.5), y, P(326), y, "#7a7a7c", 0.5) + ln(P(334), y, P(344.5), y, "#7a7a7c", 0.5)).join("");
  s += ln(P(306.7), 370, P(306.7), 466, LEG, 0.35) + tx(P(302.5), 374, "−", 2.6, { w: 700 }) + tx(P(302.5), 470, "+", 2.6, { w: 700 });
  s += `<path d="M${f(X(P(306.7)))} ${f(Y(367.5))}l-0.8 1.6h1.6zM${f(X(P(306.7)))} ${f(Y(468.5))}l-0.8 -1.6h1.6z" fill="${LEG}"/>`;
  s += tx(P(323.3), 489, "PITCH BEND", 2.3) + plate(P(323.3), 515, 18, "RANGE", 2.3);
  return s;
}

function buildBg(): string {
  let s = DEFS;
  s += box(137, 50, 859, 530, "url(#pgo-body)", "#1a1a1b", 3, 0.6);
  // touch-screen bezel
  s += box(340, 52, 654.8, 254, "#050505", "#2a2a2c", 1.4, 0.4) + box(362, 68, 632, 244, "#000", "#141416", 0.6, 0.4);
  s += topArt(0) + topArt(1) + deckArt(0) + deckArt(1);
  // mixer
  s += box(359, 253, 632.5, 528, "url(#pgo-mix)", "#4a4a4c", 1.2, 0.4) + box(359, 253, 632.5, 528, "url(#pgo-brush)", "none", 1.2);
  s += [438, 553.5].map((x) => box(x - 1.6, 262, x + 1.6, 482, "#7a7a7c", "#5e5e60", 0.4, 0.3) + ln(x + 1, 263, x + 1, 481, "#b4b4b6", 0.3)).join("");
  for (const x of CHX) {
    s += circ(x, 279, 16.4, "none", "#2a2a2c", 1.1) + tx(x, 300.5, "SWEEP FX", 2.3) + ln(x - 28, 324, x + 30, 324, "#3a3a3c", 0.5);
    s += Array.from({ length: 11 }, (_, i) => 375 + i * 9).map((y, i) => ln(x - 21, y, x - 7, y, i % 5 === 0 ? "#1a1a1b" : "#55555a", 0.4) + ln(x + 7, y, x + 21, y, i % 5 === 0 ? "#1a1a1b" : "#55555a", 0.4)).join("");
  }
  // browse block (BACK / FWD / LOAD quadrants around the browse knob)
  s += [[451.5, 263.5, 494.5, 298], [497.5, 263.5, 541.2, 298], [451.5, 300.5, 494.5, 336.5], [497.5, 300.5, 541.2, 336.5]].map(([a, b, c2, d]) => box(a, b, c2, d, "#202121", "#0a0a0a", 2, 0.3)).join("");
  s += circ(495.8, 299.2, 27, "#7a7a7c") + circ(495.8, 299.2, 25.5, "#202121");
  s += tx(468, 274, "BACK", 2.4, { c: "#e8e8e8" }) + tx(525, 274, "FWD", 2.4, { c: "#e8e8e8" }) + tx(468, 332, "◀ LOAD", 2.3, { c: "#e8e8e8" }) + tx(525, 332, "LOAD ▶", 2.3, { c: "#e8e8e8" });
  s += circ(495.8, 299.2, 23.8, "#f4f4f4");
  s += tx(497, 368.5, "━ MENU", 2.3);
  // main meters
  s += tx(472.7, 402, "L", 2.3) + tx(497, 402, "MAIN", 2.3) + tx(517.7, 402, "R", 2.3) + tx(497, 431, "dB", 2.2, { c: DIM });
  s += [485.6, 508.6].map((x) => box(x - 5.6, 408.5, x + 5.6, 475.5, "#141415", "#2a2a2c", 0.6, 0.3)).join("");
  s += ["PEAK", "0", "−6", "−10", "−20"].map((t, i) => tx(476.5, 417 + i * 13.2, t, 2.2, { c: DIM, a: "end" }) + tx(517.5, 417 + i * 13.2, t, 2.2, { c: DIM, a: "start" })).join("");
  // crossfader recess and scale
  s += [452, 461, 470, 479, 488, 504, 513, 522, 531, 540].map((x) => ln(x, 481, x, 520, "#1a1a1c", 0.45)).join("");
  // front panel: headphone jacks and the knobs that stand out of the front edge (CUE MIX, PHONES LEVEL, AUX LEVEL)
  s += box(170, 530, 186, 535, "#1a1a1b", "#3a3a3c", 0.6, 0.3) + box(192, 530, 202, 534, "#1a1a1b", "#3a3a3c", 0.6, 0.3);
  return s;
}
const BG = buildBg();

// ---- shared keys ----
type KeyX = Record<string, any>;
const sbtn: React.CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer", lineHeight: 1 };
const flag: React.CSSProperties = { padding: "0.3px 1.4px", borderRadius: 0.6, color: "#fff", lineHeight: "2.8px" };
const scrBtn = (label: ReactNode, onClick: () => void, aria: string, extra: React.CSSProperties = {}, pressed?: boolean) =>
  <button type="button" onClick={onClick} aria-label={aria} aria-pressed={pressed} style={{ ...sbtn, border: "0.3px solid #4a4e53", borderRadius: 0.8, padding: "1px 2px", background: "#1b1e22", ...extra }}>{label}</button>;
/** Rectangular rubber key in the reference finish (coordinates in reference px). */
const key = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.9} label={label} size={2.4} fill="url(#pgo-key)" ring="#060607" ringWidth={0.5}
    textColor="#e2e2e2" color="#3a3a3c" litText="#ffffff" {...extra} />;
const rkey = (cx: number, cy: number, r: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${cx},${cy}`} cx={X(cx)} cy={Y(cy)} r={L(r)} label={label} size={2.4} fill="url(#pgo-key)" ring="#060607" ringWidth={0.6} textColor="#e2e2e2" color="#3a3a3c" litText="#ffffff" {...extra} />;
type KnobX = Partial<React.ComponentProps<typeof SKnob>>;
const knob = (x: number, y: number, r: number, p: KnobX & { value: number; min: number; max: number; def: number }) =>
  <SKnob x={X(x)} y={Y(y)} r={L(r)} tick="none" skirt="#0a0a0b" ring="#1a1a1b" face="url(#pgo-knob)" capFill="url(#pgo-cap)" pointer="#f4f4f4" capScale={1.1} {...p} />;

/** Endless rotary encoder: reports detent steps (drag, arrow keys); the drawn position is free-running. */
function Enc({ x, y, r, aria, onStep, text, disabled, title }: { x: number; y: number; r: number; aria: string; onStep: (s: number) => void; text: string; disabled?: boolean; title?: string }) {
  const [raw, setRaw] = useState(20);
  const last = useRef(20);
  const drag = useRef(false);
  return (
    <g onPointerDown={() => (drag.current = true)} onPointerUp={() => { drag.current = false; setRaw(20); last.current = 20; }} onPointerCancel={() => (drag.current = false)}>
      {knob(x, y, r, { aria, value: raw, min: 0, max: 40, def: 20, pointer: "none", format: () => text, ...(disabled ? { disabled: true, title } : {
        onChange: (v: number) => {
          const k = Math.round(v), st = k - last.current;
          if (st) { last.current = k; onStep(st); }
          if (!drag.current && (k <= 2 || k >= 38)) { setRaw(20); last.current = 20; } else setRaw(v);
        } }) })}
    </g>
  );
}

type Mode = "hotcue" | "mloop" | "aloop" | "roll" | "sampler";
/** A saved loop pad: a memory loop stored with the track (cue id, source frames). */
type Saved = { id: string; start: number; end: number };
// FX PARAMETER for the timed types the guide gives a second parameter the engine has (beat_fx_param; appendix "FX Parameters").
// BACKSPIN "Speed" (Low / Medium / High) is the engine's spin speed `beat_fx_rate` (0.25 ×0.5, 0.5 ×1, 0.75 ×2).
// CRUSH "Crush 0–100 %" = the engine's bit depth (beat_fx_param).
const FXPAR: Record<number, string> = { 1: "FEEDBACK", 6: "FEEDBACK", 7: "FEEDBACK", 8: "RESONANCE", 25: "SPEED", 29: "CRUSH" };
const SPEEDS = ["LOW", "MEDIUM", "HIGH"], SPEED_V = [0.25, 0.5, 0.75];
const speedIdx = (y: number) => (y < 0.375 ? 0 : y < 0.625 ? 1 : 2);
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", mloop: "MANUAL LOOP", aloop: "AUTO LOOP", roll: "ROLL", sampler: "SAMPLER" };
const rollTxt = (b: number, i: number) => (i % 2 === 1 && i < 6 ? `${["1/4", "1/2", "1"][(i - 1) / 2]}T` : beatsTxt(b));

type SideP = {
  side: 0 | 1; decks: (DeckView | undefined)[]; tr: Tr; colors: string[];
  shift: boolean; clearShift: () => void; quantize: boolean; detail: TrackDetail | null; reload: () => void;
  range: number; setRange: (r: number) => void; setKey: (s: number) => void; syncSemis: number | null; jump: number;
  onMode: (m: string, bank: number) => void;
};

/** One deck section (left: deck 1, right: deck 2): pads, auto loop, sync, platter, vinyl, pitch and transport. */
function Side({ side, decks, tr, colors, shift, clearShift, quantize, detail, reload, range, setRange, setKey, syncSemis, jump, onMode }: SideP) {
  const { notify } = useApp() as any;
  const dn = side;
  const o = side ? OFF : 0;
  const P = (p: number) => p + o;
  const d = decks[dn];
  const color = colors[dn] ?? BLUE;
  const T = (c: TransportCmd) => tr(dn, c);
  const [vinyl, setVinyl] = useState(true);
  const [mode, setModeRaw] = useState<Mode>("hotcue");
  const [bank, setBank] = useState(0);
  const [auto, setAuto] = useState(SIZES.indexOf(4));
  const [roll, setRoll] = useState<number | null>(null);
  const [slots, setSlots] = useState<Record<string, (string | null)[]>>({});   // asset → memory-loop cue id per pad (this session)
  const [pendIn, setPendIn] = useState<{ pad: number; start: number } | null>(null);
  const [page, setPage] = useState<"grid" | "adjust" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const msgT = useRef<number | null>(null);
  const flash = (m: string) => { setMsg(m); if (msgT.current) window.clearTimeout(msgT.current); msgT.current = window.setTimeout(() => setMsg(null), 1500); };
  useEffect(() => () => { if (msgT.current) window.clearTimeout(msgT.current); }, []);
  useEffect(() => onMode(MODE_NAME[mode], bank), [mode, bank]);
  const owns = useRef({ roll: false });
  useEffect(() => { setPendIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const beats = g?.beats ?? [];
  const beatIdx = (fr: number) => { let lo = 0, hi = beats.length - 1; if (hi < 0 || fr < beats[0]) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (beats[m] <= fr) lo = m; else hi = m - 1; } return lo; };
  const beatAt = (i: number) => (i < beats.length ? beats[i] : (beats[beats.length - 1] ?? 0) + (i - beats.length + 1) * fpb);
  const snap = (fr: number) => { if (!quantize || !beats.length) return fr; let best = beats[0]; for (const b of beats) if (Math.abs(b - fr) < Math.abs(best - fr)) best = b; return best; };
  const sh = (e?: { shiftKey?: boolean }) => shift || !!e?.shiftKey;
  const used = () => clearShift();
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));

  // ---- pitch fader (two decks, no layers: the fader always follows its deck) ----
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); T({ action: "rate", rate: Math.max(0.25, 1 + x / 100) }); };
  const changeRange = (r: number) => { setRange(r); flash(`±${r}%`); if (has && Math.abs(pitch) > r) setPitch(Math.sign(pitch) * r); };

  // ---- loops ----
  const loopLen = d && d.loop_end_s > d.loop_start_s ? (d.loop_end_s - d.loop_start_s) * sr : 0;
  const loopBeats = loopLen ? loopLen / fpb : 0;
  // saved loops live in the library as the track's memory loops; pads keep the slot they were saved on this session,
  // the others fill the free pads in track order
  const memLoops = (detail?.cues ?? []).filter((c) => c.role === "memory" && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16).sort((a, b) => a.frame - b.frame);
  const mySaved: (Saved | null)[] = (() => {
    const map = (d?.asset_id && slots[d.asset_id]) || [];
    const placed: (CueInfo | null)[] = Array.from({ length: 8 }, (_, i) => memLoops.find((c) => c.id === map[i]) ?? null);
    const rest = memLoops.filter((c) => !placed.includes(c));
    for (let i = 0; i < 8 && rest.length; i++) if (!placed[i]) placed[i] = rest.shift()!;
    return placed.map((c) => (c ? { id: c.id, start: c.frame, end: c.loop_end_frame! } : null));
  })();
  const saveLoop = (i: number, start: number, end: number) => {
    const id = d?.asset_id; if (!id) return;
    api.addMemoryCue(id, start, end).then((c) => { setSlots((all) => { const l = [...(all[id] ?? Array(8).fill(null))]; l[i] = c.id; return { ...all, [id]: l }; }); reload(); }).catch(fail);
  };
  const activeIs = (s: Saved | null) => !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 2 && Math.abs(d.loop_end_s * sr - s.end) < 2;
  const autoLoop = (b: number) => {
    if (!d) return;
    if (d.loop_active && Math.abs(loopBeats - b) < 0.01) { T({ action: "loop_exit" }); return; }
    T({ action: "loop", beats: b });
  };
  const moveLoop = (step: number) => {
    if (!d?.loop_active || !loopLen) return;
    const a = d.loop_start_s * sr + step * fpb;
    if (a >= 0 && a + loopLen < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + loopLen });
    flash(step > 0 ? "LOOP ▶" : "◀ LOOP");
  };
  /** AUTO LOOP turn: size (resizes an active loop); SHIFT + turn: loop move with a loop, beat jump without. */
  const turnAuto = (step: number) => {
    if (sh()) {
      if (d?.loop_active && loopLen) moveLoop(step);
      else if (d?.grid_valid) { T({ action: "beat_jump", beats: jump * step }); flash(`${step > 0 ? "▶" : "◀"} ${beatsTxt(jump)}`); }
      return;
    }
    const k = Math.max(0, Math.min(SIZES.length - 1, auto + step));
    if (k === auto) return;
    setAuto(k); flash(`LOOP ${beatsTxt(SIZES[k])}`);
    if (d?.loop_active && loopLen) {
      const a = d.loop_start_s * sr, len = loopLen * Math.pow(2, k - auto);
      if (len > sr * 0.005 && a + len < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + len });
    }
  };

  // ---- pads ----
  const setMode = (m: Mode) => { setModeRaw(m); setPendIn(null); };
  // hot cue: SLIP on → playback jumps to the cue while the pad is held and resumes where it would have been on release
  // (without SLIP a plain jump); a hot cue stored as a loop starts that loop
  const hotHeld = useRef(false);
  const hotDown = (i: number) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    if (sh()) { if (c) api.deleteCue(c.id).then(reload).catch(fail); used(); return; }
    if (!c) { api.setHotcue(d.asset_id, i, snap(pos)).then(reload).catch(fail); return; }
    if (c.loop_end_frame != null && c.loop_end_frame > c.frame + 16) { T({ action: "seek", frame: c.frame }); T({ action: "loop_set", start: c.frame, end: c.loop_end_frame }); return; }
    hotHeld.current = true; T({ action: "slip_jump", frame: c.frame, hold: true });
  };
  const hotUp = () => { if (hotHeld.current) { hotHeld.current = false; T({ action: "slip_jump", frame: 0, hold: false }); } };
  const loopPad = (i: number, del: boolean) => {
    if (!d) return;
    const s = mySaved[i];
    if (del) { if (s) api.deleteCue(s.id).then(reload).catch(fail); if (pendIn?.pad === i) setPendIn(null); used(); return; }
    if (s) { if (activeIs(s)) T({ action: "loop_exit" }); else { T({ action: "loop_set", start: s.start, end: s.end }); T({ action: "seek", frame: s.start }); } return; }
    if (d.loop_active && loopLen) { saveLoop(i, d.loop_start_s * sr, d.loop_end_s * sr); return; }
    if (pendIn?.pad === i) {
      const end = snap(pos);
      if (end > pendIn.start + 16) { saveLoop(i, pendIn.start, end); T({ action: "loop_set", start: pendIn.start, end }); }
      setPendIn(null); return;
    }
    setPendIn({ pad: i, start: snap(pos) });
  };
  const rollDown = (i: number) => { if (!has || !d) return; owns.current.roll = !d.slip; if (!d.slip) T({ action: "slip", on: true }); T({ action: "loop", beats: ROLLS[i] }); setRoll(i); };
  const rollUp = () => { if (roll == null) return; T({ action: "loop_exit" }); if (owns.current.roll) T({ action: "slip", on: false }); owns.current.roll = false; setRoll(null); };

  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const cueSkip = useRef(false);
  const syncHold = useRef<number | null>(null);
  const syncDid = useRef(false);
  const vinylHold = useRef<number | null>(null);
  const vinylDid = useRef(false);
  const taps = useRef<number[]>([]);
  const grid = (op: GridOp) => { if (d?.asset_id && g?.id) api.correctGrid(d.asset_id, g.id, op).then(reload).catch(fail); };

  // pad behaviour for the current mode (pad i of the current bank → slot k)
  const pad = (i: number): { p: KeyX; led: string; on: boolean; blink?: boolean; dim: number } => {
    const k = i + bank * 4;
    switch (mode) {
      case "hotcue": { const c = hot[k]; return { led: PAD[k], on: !!c, dim: 0.3, p: { aria: c ? `Deck ${dn + 1} hot cue ${k + 1} (SHIFT: clear)` : `Deck ${dn + 1} set hot cue ${k + 1}`, disabled: !has, onDown: () => hotDown(k), onUp: hotUp } }; }
      case "mloop": {
        const s = mySaved[k];
        return { led: activeIs(s) ? "#f2d22a" : "#3a7bf0", on: !!s, blink: pendIn?.pad === k, dim: 0.3,
          p: { aria: s ? `Deck ${dn + 1} saved loop ${k + 1} (SHIFT: delete)` : `Deck ${dn + 1} save loop ${k + 1}`, disabled: !has,
            title: "Manual loop pad: press for loop in, again for loop out (or press during a loop to save it). Saved loops are stored with the track (memory loops).", onClick: (e: React.MouseEvent) => loopPad(k, sh(e)) } };
      }
      case "aloop": { const b = PADSIZES[k]; return { led: "#3a7bf0", on: !!d?.loop_active && Math.abs(loopBeats - b) < 0.01, dim: 0.4, p: { aria: `Deck ${dn + 1} auto loop ${beatsTxt(b)} beats`, disabled: !d?.grid_valid, onClick: () => autoLoop(b) } }; }
      case "roll": { const b = ROLLS[k], trip = k % 2 === 1 && k < 6; return { led: trip ? "#a050f0" : "#3a7bf0", on: roll === k, dim: 0.4, p: { aria: `Deck ${dn + 1} roll ${rollTxt(b, k)} beats (hold)`, disabled: !d?.grid_valid, onDown: () => rollDown(k), onUp: rollUp } }; }
      default: return { led: "#f7862a", on: false, dim: 0.2, p: { aria: `Deck ${dn + 1} sample ${k + 1}`, ...dead("sampler — SUBMOTIF has no sample player") } };
    }
  };
  const modeKey = (cx: number, l: string, on: boolean, onClick: () => void, extra: KeyX = {}) =>
    key(P(cx - 15), 266.3, P(cx + 15), 279, l, { size: 2.3, aria: `Deck ${dn + 1} ${l} pad mode`, lit: on, color: "#0f2a5c", litText: "#8ec2ff", textColor: "#d8d8d8", onClick, ...extra });
  const JX = X(P(221.7)), JY = Y(400);
  const sx = side ? 497.5 : 365; // screen half for this deck (px)

  return (
    <g>
      {/* pad-mode keys and BANK */}
      {modeKey(161.7, "HOT CUE", mode === "hotcue", () => setMode("hotcue"))}
      {modeKey(201.7, "LOOP", mode === "mloop" || mode === "aloop", () => setMode(mode === "mloop" ? "aloop" : "mloop"), { aria: `Deck ${dn + 1} loop pad mode (${mode === "aloop" ? "auto" : "manual"})`, blink: mode === "aloop" })}
      {modeKey(241.7, "ROLL", mode === "roll" || mode === "sampler", () => { if (sh() || mode === "roll") { setMode("sampler"); used(); } else setMode("roll"); }, { aria: `Deck ${dn + 1} roll pad mode (again or SHIFT: sampler)`, blink: mode === "sampler" })}
      {modeKey(281.7, "BANK", bank === 1, () => setBank((b) => 1 - b), { aria: `Deck ${dn + 1} pad bank (${bank ? "pads 5–8" : "pads 1–4"})`, ring: "#c27a20", color: "#5a3608", litText: "#ffc36a", textColor: "#f0b060", blink: bank === 1 })}

      {/* performance pads (4, BANK selects 5–8) */}
      {Array.from({ length: 4 }, (_, i) => {
        const cx = [161.7, 201.7, 241.7, 281.7][i];
        const { p, led, on, blink, dim } = pad(i);
        return (
          <g key={i}>
            <SPush x={X(P(cx - 15.6))} y={Y(290)} w={L(31.3)} h={L(30.7)} rx={1} label="" fill="url(#pgo-pad)" ring="#060607" ringWidth={0.6} color="#2c2c2f" lit={false} {...p} />
            <rect x={X(P(cx - 11.5))} y={Y(293)} width={L(23)} height={1.1} rx={0.5} fill={led} opacity={on ? 1 : dim} filter={on ? "url(#pgo-led)" : undefined}
              style={{ pointerEvents: "none", animation: blink ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }} />
          </g>
        );
      })}

      {/* AUTO LOOP encoder (turn: size; SHIFT + turn: loop move / beat jump; push: loop on/off) */}
      <Enc x={P(329.3)} y={299} r={12.5} aria={`Deck ${dn + 1} auto loop size (SHIFT: jump / move)`} text={`${beatsTxt(SIZES[auto])} beats`} onStep={turnAuto} />
      {rkey(P(329.3), 299, 6, "", { aria: `Deck ${dn + 1} auto loop on/off`, fill: "url(#pgo-cap)", ring: "#0a0a0b", disabled: !d?.grid_valid, lit: d?.loop_active, color: "#1d4a6a",
        onClick: () => { if (d?.loop_active) T({ action: "loop_exit" }); else { T({ action: "loop", beats: SIZES[auto] }); flash(`LOOP ${beatsTxt(SIZES[auto])}`); } } })}

      {/* SYNC (press: on/off; SHIFT: off; hold while playing: key sync) */}
      {key(P(318.3), 333, P(340.3), 346, "SYNC", { size: 2.3, textColor: GREEN, aria: `Deck ${dn + 1} sync (SHIFT: sync off; hold while playing: key sync)`, disabled: !has, lit: d?.sync, color: "#11481f", litText: "#a8ffbc",
        onDown: () => {
          syncDid.current = false;
          if (sh()) { T({ action: "sync", on: false }); used(); syncDid.current = true; return; }
          syncHold.current = window.setTimeout(() => {
            syncHold.current = null;
            if (d?.playing) {
              syncDid.current = true;
              if (syncSemis == null) { flash("NO KEY SYNC"); return; }
              setKey(syncSemis); if (!d.keylock) T({ action: "keylock", on: true }); flash("KEY SYNC");
            }
          }, 600);
        },
        onUp: () => { if (syncHold.current) { window.clearTimeout(syncHold.current); syncHold.current = null; } if (!syncDid.current) T({ action: "sync", on: !d?.sync }); syncDid.current = true; } })}

      {/* platter: SJog (top = scratch in VINYL, side = bend); SHIFT + platter = fast search */}
      <g onPointerUp={() => { if (shift) used(); }}>
        <SJog cx={JX} cy={JY} r={L(70)} innerR={L(3)} n={dn} d={d} tr={tr} vinyl={vinyl || shift} sensitivity={shift ? 6 : 1} color={color} />
      </g>
      <g style={{ pointerEvents: "none" }}>
        <circle cx={JX} cy={JY} r={L(4.6)} fill="#8a8792" />
        <circle cx={JX} cy={JY} r={L(61)} fill="none" stroke={d?.playing ? color : "transparent"} strokeWidth={0.5} opacity={0.55} />
      </g>

      {/* VINYL (press: vinyl mode; hold: grid edit; SHIFT: slip; SHIFT + hold: cue/loop adjust) */}
      {rkey(P(289.3), 460.7, 6.2, "", { aria: `Deck ${dn + 1} vinyl (hold: grid edit; SHIFT: slip; SHIFT + hold: adjust cue/loop)`, fill: "#101014", ring: vinyl ? "#2f7bff" : "#1d3a6a", ringWidth: 1.1,
        lit: vinyl, blink: !!d?.slip_active, color: "#173f8c", litText: "#fff",
        onDown: () => {
          vinylDid.current = false;
          const shifted = shift;
          vinylHold.current = window.setTimeout(() => {
            vinylHold.current = null; vinylDid.current = true;
            if (!has) { flash("NO TRACK"); return; }
            if (shifted) { used(); setPage(page === "adjust" ? null : "adjust"); } else setPage(page === "grid" ? null : "grid");
          }, 600);
        },
        onUp: () => {
          if (vinylHold.current) { window.clearTimeout(vinylHold.current); vinylHold.current = null; }
          if (vinylDid.current) return;
          vinylDid.current = true;
          if (shift) { if (has) { T({ action: "slip", on: !d?.slip }); flash(d?.slip ? "SLIP OFF" : "SLIP ON"); } used(); return; }
          setVinyl((x) => !x); flash(vinyl ? "VINYL OFF" : "VINYL ON");
        } })}
      {d?.slip && <circle cx={X(P(289.3))} cy={Y(460.7)} r={L(2)} fill="#ff3048" filter="url(#pgo-led)" style={{ pointerEvents: "none" }} />}

      {/* pitch fader, PITCH BEND −/+ (SHIFT: range) */}
      <SFader x={X(P(330)) - L(2)} y={Y(376)} w={L(4)} h={L(88)} aria={`Deck ${dn + 1} pitch`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
        onChange={has && (!d?.sync || d?.is_master) ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent (range ±${range} %)`}
        capw={L(33)} caph={L(10)} tickSide="none" capFill="url(#pgo-fcap)" capLine="#f2f2f4" slotFill="#050505" />
      {key(P(297), 492.5, P(320), 507.5, "−", { size: 3.6, aria: `Deck ${dn + 1} pitch bend down (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.max(0, RANGES.indexOf(range) - 1)]); used(); } else T({ action: "nudge", amount: -0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}
      {key(P(327), 492.5, P(350), 507.5, "+", { size: 3.6, aria: `Deck ${dn + 1} pitch bend up (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.min(RANGES.length - 1, RANGES.indexOf(range) + 1)]); used(); } else T({ action: "nudge", amount: 0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}

      {/* CUE, PLAY / PAUSE */}
      {key(P(155), 481, P(215), 520, "CUE", { size: 4.6, aria: `Deck ${dn + 1} cue (SHIFT: set cue)`, disabled: !has, fill: "#2a2a2c", color: "#3a3a3c", ring: atCue || d?.playing ? "#f4f4f4" : "#b4b4b6", ringWidth: 1.8, blink: atCue && !d?.playing,
        onDown: () => { if (sh()) { cueSkip.current = true; T({ action: "set_cue", frame: snap(pos) }); used(); } else T({ action: "cue_down" }); },
        onUp: () => { if (cueSkip.current) cueSkip.current = false; else T({ action: "cue_up" }); } })}
      {key(P(226.7), 481, P(286.7), 520, "▶/❚❚", { size: 4.4, textColor: GREEN, aria: d?.playing ? `Deck ${dn + 1} pause` : `Deck ${dn + 1} play (SHIFT: stutter from cue)`, disabled: !has, fill: "#232325", ring: d?.playing ? "#5aff6a" : "#2a8a3a", ringWidth: 1.8, color: "#1d2a1f", litText: "#7dff8a",
        lit: d?.playing, blink: has && !d?.playing, onClick: (e: React.MouseEvent) => {
          if (!d) return;
          if (sh(e)) { T({ action: "seek", frame: d.cue_s * sr }); T({ action: "play", quantize: false }); used(); return; }
          T(d.playing ? { action: "pause" } : { action: "play", quantize });
        } })}

      {/* touch-screen read-outs for this deck: transient values and the beat-grid / cue-loop adjust pages */}
      {msg && (
        <g style={{ pointerEvents: "none" }}>
          <rect x={X(sx + 30)} y={Y(146)} width={L(72)} height={L(18)} rx={1} fill="#0c0d0fe8" stroke={color} strokeWidth={0.4} />
          <text x={X(sx + 66)} y={Y(158.5)} fontSize={4} fontWeight={700} fill="#fff" textAnchor="middle">{msg}</text>
        </g>
      )}
      {page && has && (
        <SScreen x={X(sx)} y={Y(170)} w={L(130)} h={L(52)}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.2, height: "100%", boxSizing: "border-box", background: "#16181bf2", padding: "1px 1.6px", border: `0.4px solid ${color}`, borderRadius: 0.8, fontSize: 2.6, color: "#e8eaec" }}>
            {page === "grid" ? <>
              <b style={{ width: "100%", fontSize: 2.9 }}>BEAT GRID EDIT · DECK {dn + 1} {g?.status === "confirmed" ? "🔒" : ""}</b>
              {scrBtn("DOWNBEAT ◀", () => grid({ op: "shift", frames: -Math.round(fpb) }), "Downbeat left")}
              {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(fpb) }), "Downbeat right")}
              {scrBtn("SHIFT ◀", () => grid({ op: "shift", frames: -Math.round(sr * 0.005) }), "Shift grid left")}
              {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(sr * 0.005) }), "Shift grid right")}
              {scrBtn("ANCHOR", () => { if (beats.length) grid({ op: "shift", frames: Math.round(pos - beatAt(beatIdx(pos + fpb / 2))) }); }, "Insert anchor at the playhead")}
              {scrBtn("BPM −", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm - 0.05) * 100) / 100 }), "Decrease BPM")}
              <span style={{ fontSize: 3 }}>{g?.bpm ? g.bpm.toFixed(2) : "—"}</span>
              {scrBtn("BPM +", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm + 0.05) * 100) / 100 }), "Increase BPM")}
              {scrBtn("/2", () => grid({ op: "halve" }), "Halve BPM")}
              {scrBtn("2X", () => grid({ op: "double" }), "Double BPM")}
              {scrBtn("TAP", () => {
                const now = performance.now(); taps.current = [...taps.current.filter((t) => now - t < 3000), now];
                if (taps.current.length >= 4) { const iv = (taps.current[taps.current.length - 1] - taps.current[0]) / (taps.current.length - 1); grid({ op: "set_bpm", bpm: Math.round((60000 / iv) * 100) / 100 }); }
              }, "Tap tempo")}
              {scrBtn("RESET", () => { if (d?.asset_id) api.reanalyze(d.asset_id).then(() => { reload(); notify?.("Beat grid reset (re-analysed)", "ok"); }).catch(fail); }, "Reset beat grid (re-analyse)")}
              {scrBtn("LOCK", () => grid({ op: "confirm" }), "Lock beat grid")}
              {scrBtn("✕", () => setPage(null), "Close beat grid edit")}
            </> : <>
              <b style={{ width: "100%", fontSize: 2.9 }}>CUE / LOOP ADJUST · DECK {dn + 1}</b>
              {scrBtn("CUE ◀", () => d && T({ action: "set_cue", frame: Math.max(0, d.cue_s * sr - fpb / 32) }), "Move cue point left")}
              {scrBtn("CUE ▶", () => d && T({ action: "set_cue", frame: d.cue_s * sr + fpb / 32 }), "Move cue point right")}
              {scrBtn("IN ◀", () => d && loopLen && T({ action: "loop_set", start: Math.max(0, d.loop_start_s * sr - fpb / 32), end: d.loop_end_s * sr }), "Move loop in left")}
              {scrBtn("IN ▶", () => d && loopLen > fpb / 16 && T({ action: "loop_set", start: d.loop_start_s * sr + fpb / 32, end: d.loop_end_s * sr }), "Move loop in right")}
              {scrBtn("OUT ◀", () => d && loopLen > fpb / 16 && T({ action: "loop_set", start: d.loop_start_s * sr, end: d.loop_end_s * sr - fpb / 32 }), "Move loop out left")}
              {scrBtn("OUT ▶", () => d && loopLen && T({ action: "loop_set", start: d.loop_start_s * sr, end: d.loop_end_s * sr + fpb / 32 }), "Move loop out right")}
              {scrBtn("✕", () => setPage(null), "Close cue and loop adjust")}
            </>}
          </div>
        </SScreen>
      )}
    </g>
  );
}

/** Main meter: five LEDs per side (PEAK, 0, −6, −10, −20); legend 0 = −6 dBFS, PEAK = −0.5 dBFS. */
function MainMeter({ x, peak, label }: { x: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const th = [-0.5, -6, -12, -16, -26];
  const col = ["#2f6bff", "#f2f2f2", "#3ee05a", "#3ee05a", "#3ee05a"];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))} style={{ pointerEvents: "none" }}>
      {th.map((t, i) => <rect key={i} x={X(x - 3.6)} y={Y(410.8 + i * 13.2)} width={L(7.2)} height={L(10)} rx={0.3} fill={db >= t ? col[i] : "#26292a"} filter={db >= t ? "url(#pgo-led)" : undefined} />)}
    </g>
  );
}

export function PrimeGoUnit({ v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const [shift, setShift] = useState(false);
  const clearShift = () => setShift(false);
  const [quantize, setQuantize] = useState(true);
  const [view, setView] = useState<"perf" | "lib" | "cc">("perf");
  const [ranges, setRanges] = useState([8, 8]);
  const [jump, setJump] = useState(4);
  const [keyShift, setKeyShift] = useState<Record<number, number>>({});
  const [modes, setModes] = useState<[string, number][]>([["HOT CUE", 0], ["HOT CUE", 0]]);
  const [keyPage, setKeyPage] = useState<number | null>(null);
  const [fxBar, setFxBar] = useState(true);
  const [fxParam, setFxParam] = useState(false);
  const [details, setDetails] = useState<Record<string, TrackDetail | null>>({});
  const reload = (id: string | null | undefined) => { if (id) api.trackDetail(id).then((x) => setDetails((m) => ({ ...m, [id]: x }))).catch(() => setDetails((m) => ({ ...m, [id]: null }))); };
  const two = [decks[0], decks[1]];
  const ids = two.map((d) => d?.asset_id ?? "").join("|");
  useEffect(() => { for (const d of two) if (d?.asset_id && !(d.asset_id in details)) reload(d.asset_id); }, [ids]);
  const det = (dk: number) => (decks[dk]?.asset_id ? details[decks[dk]!.asset_id!] ?? null : null);
  const decksRef = useRef(decks); decksRef.current = decks;
  const setKey = (dk: number, s: number) => { const x = Math.max(-12, Math.min(12, Math.round(s))); setKeyShift((k) => ({ ...k, [dk]: x })); api.setControl("key_shift", dk, x).catch(fail); };
  // KEY SYNC: to the other deck's key (the guide: playback must be enabled on both decks)
  const syncSemisFor = (dk: number) => { const o = 1 - dk; return decks[o]?.playing && decks[o]?.has_track ? keySyncSemis(camShift(det(dk)?.summary?.camelot, 0), camShift(det(o)?.summary?.camelot, keyShift[o] ?? 0)) : null; };

  // ---- library browsing (BROWSE knob, LOAD, BACK / FWD, VIEW) ----
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const [pickDeck, setPickDeck] = useState<number | null>(null);
  const loadLib = () => api.listTracks("").then((l) => setLib((l ?? []).filter((x) => !x.stem_of))).catch(fail);
  useEffect(() => { if (view === "lib") loadLib(); }, [view]);
  const selected = lib[Math.min(sel, lib.length - 1)];
  const loadTo = (dk: number) => { if (!selected) { notify?.("Select a track with the Browse knob", "warn"); return; } api.loadDeck(dk, selected.id).catch(fail); };
  const loadTimer = useRef<number | null>(null);
  const loadKey = (dk: number) => {
    const other = 1 - dk;
    if (shift) { clearShift(); api.unloadDeck(dk).then(() => notify?.(`Deck ${dk + 1} unloaded`, "ok")).catch(fail); return; }
    if (loadTimer.current) { // double press: instant double of the track playing on the other deck
      window.clearTimeout(loadTimer.current); loadTimer.current = null;
      const src = decksRef.current[other];
      if (!src?.asset_id) { notify?.(`Deck ${other + 1} has no track to double`, "warn"); return; }
      api.loadDeck(dk, src.asset_id).then(() => {
        const s = decksRef.current[other];
        if (s) { tr(dk, { action: "seek", frame: s.position_frames }); if (s.playing) tr(dk, { action: "play", quantize: false }); }
      }).catch(fail);
      return;
    }
    loadTimer.current = window.setTimeout(() => { loadTimer.current = null; loadTo(dk); }, 300);
  };
  const prepare = async () => {
    if (!selected) return;
    try {
      const cs = await api.listCrates();
      const c = cs.find((x) => x.name === "Prepare");
      const id = c ? c.id : await api.createCrate("Prepare");
      const members = c?.members ?? [];
      if (!members.includes(selected.id)) await api.setCrateMembers(id, [...members, selected.id]);
      notify?.(`Added “${selected.title}” to Prepare`, "ok");
    } catch (e) { fail(e); }
  };
  const browseStep = (s: number) => {
    if (pickDeck != null) { setPickDeck((p) => Math.max(0, Math.min(1, (p ?? 0) + s))); return; }
    if (view !== "lib") { setView("lib"); return; }
    setSel((x) => Math.max(0, Math.min(Math.max(0, lib.length - 1), x + s)));
  };
  const viewHold = useRef<number | null>(null);
  const viewDid = useRef(false);
  const viewLast = useRef(0);

  // ---- FX (engine beat FX: one unit, assign to deck 1 / deck 2) ----
  const ti = fxIdx(v("beat_fx_type", 0, 1), v("beat_fx_freeze", 0, 0), v("beat_fx_polarity", 0, 0));
  const [fxName, , fxKind, fxVariant] = FX[ti];
  const fxHold = fxVariant === 1;
  const fxTime = v("beat_fx_time", 0, 1);
  const target = v("beat_fx_target", 0, 64);
  const fxOn = v("beat_fx_on", 0, 0) > 0.5;
  const bands = v("beat_fx_bands", 0, 7);
  const fxDef = (k: Kind) => (k === "size" ? 0.5 : k === "pitch" ? 0 : 1);
  const pickFx = (i: number) => { const [, code, k, variant] = FX[i]; set("beat_fx_type", 0, code); set("beat_fx_param", 0, -1); set("beat_fx_rate", 0, -1); set("beat_fx_freeze", 0, variant === 1 ? 1 : 0); set("beat_fx_polarity", 0, variant === 2 ? 1 : 0); if (code === 31) set("beat_fx_pattern", 0, bbMask(BB_PATTERNS[0])); if (k !== fxKind) set("beat_fx_time", 0, fxDef(k)); };
  const fxBB = FX[ti][1] === 31, bbI = Math.max(0, BB_PATTERNS.findIndex((p) => bbMask(p) === v("beat_fx_pattern", 0, 4369)));
  const fxPar = fxHold ? undefined : FXPAR[FX[ti][1]];
  const holdA = holdAmt(v("beat_fx_depth", 0, 0.5), v("beat_fx_param", 0, -1));
  const holdSet = (a: number) => { set("beat_fx_depth", 0, Math.min(1, 2 * a)); set("beat_fx_param", 0, Math.max(0, 2 * a - 1)); };
  const fxSpeed = FX[ti][1] === 25;
  const fxPV = v(fxSpeed ? "beat_fx_rate" : "beat_fx_param", 0, -1), fxPVal = fxPV < 0 ? 0.5 : fxPV;
  const beatI = FXBEATS.reduce((b, x, i) => (Math.abs(x - fxTime) < Math.abs(FXBEATS[b] - fxTime) ? i : b), 0);
  const fxStep = (s: number) => {
    // BEATBREAK / CRUSH have no time: the encoder edits their parameter in either mode
    if (fxBB) { set("beat_fx_pattern", 0, bbMask(BB_PATTERNS[Math.max(0, Math.min(BB_PATTERNS.length - 1, bbI + s))])); return; }
    if (fxKind === "none" && fxPar) { set("beat_fx_param", 0, Math.max(0, Math.min(1, Math.round((fxPVal + s * 0.05) * 20) / 20))); return; }
    if (fxParam && fxSpeed) { set("beat_fx_rate", 0, SPEED_V[Math.max(0, Math.min(2, speedIdx(fxPVal) + s))]); return; }
    if (fxParam && fxPar) { set("beat_fx_param", 0, Math.max(0, Math.min(1, Math.round((fxPVal + s * 0.05) * 20) / 20))); return; }
    if (fxKind === "beats") set("beat_fx_time", 0, FXBEATS[Math.max(0, Math.min(FXBEATS.length - 1, beatI + s))]);
    else if (fxKind === "size") set("beat_fx_time", 0, Math.max(0, Math.min(1, fxTime + s * 0.05)));
    else set("beat_fx_time", 0, Math.max(-1, Math.min(1, fxTime + s * 0.05)));
  };
  const fxVal = fxBB ? `PATTERN ${bbI + 1}/10 ${BB_PATTERNS[bbI]}` : fxKind === "none" ? `${fxPar} ${Math.round(fxPVal * 100)}%` : fxKind === "beats" ? `${beatsTxt(FXBEATS[beatI])} BEAT` : fxKind === "size" ? `${Math.round(fxTime * 100)}%` : `${fxTime >= 0 ? "+" : ""}${Math.round(fxTime * 100)}%`;
  const pName = fxBB ? "PATTERN" : fxKind === "none" ? (fxPar ?? "PARAMETER") : fxKind === "size" ? "ROOM SIZE" : fxKind === "pitch" ? "PITCH" : "TIME";
  const assigned = (c: number) => !!(target & (1 << c)) && !(target & 64);
  const assign = (c: number) => { const base = target & 64 ? 0 : target; set("beat_fx_target", 0, base ^ (1 << c)); };

  // ---- Sweep FX (per channel: A = Filter, B = Wash Out) ----
  // sw[c]: 0 off, 1 = A (FILTER), 2 = B (WASH OUT). Each channel has its own sound-colour type (`color_fx_ch` 0 / 6), so
  // channel 1 can wash out while channel 2 filters, as on the unit.
  const [sw, setSw] = useState<number[]>([0, 0]);
  const [sk, setSk] = useState(() => [0, 1].map((c) => v("color", c, 0)));
  const pickSw = (c: number, k: number) => {
    const on = sw[c] === k ? 0 : k;
    setSw((w) => w.map((x, i) => (i === c ? on : x)));
    if (on) set("color_fx_ch", c, on === 2 ? 6 : 0);
    set("color", c, on ? sk[c] : 0);
  };
  const turnSweep = (c: number, x: number) => { setSk((s) => s.map((y, i) => (i === c ? x : y))); if (sw[c]) set("color", c, x); };
  // the unit's own wiring on first use: Sweep FX = FILTER and off, deck 1 on the crossfader's left, deck 2 on the right
  useEffect(() => { [0, 1].forEach((c) => { set("color_fx_ch", c, 0); set("color", c, 0); }); set("xf_assign", 0, 1); set("xf_assign", 1, 2); }, []);

  const sideProps = (side: 0 | 1): SideP => ({
    side, decks, tr, colors, quantize, shift, clearShift, jump,
    detail: det(side), reload: () => reload(decks[side]?.asset_id),
    range: ranges[side], setRange: (r: number) => setRanges((rs) => rs.map((x, i) => (i === side ? r : x))),
    setKey: (s: number) => setKey(side, s), syncSemis: syncSemisFor(side),
    onMode: (m: string, b: number) => setModes((ms) => ms.map((x, i) => (i === side ? [m, b] : x)) as [string, number][]),
  });

  // ---- touch screen ----
  const header = (dk: number) => {
    const d = decks[dk], dt = det(dk), has = !!d?.has_track, ks = keyShift[dk] ?? 0;
    const pitch = d ? (d.rate - 1) * 100 : 0;
    const keyNow = camShift(dt?.summary?.camelot, ks);
    return (
      <div key={dk} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", gap: 0.5, background: "#16181b", borderTop: `0.6px solid ${colors[dk]}`, padding: "0.8px 1.2px", boxSizing: "border-box" }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(dk, id).catch(fail); }}>
        <div style={{ display: "flex", alignItems: "center", gap: 1.4, fontSize: 3.1 }}>
          <span style={{ minWidth: 4, textAlign: "center", background: colors[dk], color: "#000", fontWeight: 700, borderRadius: 0.4, fontSize: 2.8 }}>{dk + 1}</span>
          <b style={{ flex: 1, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: has ? "#f2f2f2" : "#8a8f94" }}>{d?.title ?? "No track loaded"}</b>
          {d?.loop_active && <span style={{ color: GREEN, fontSize: 2.6 }}>⟲ {beatsTxt(Math.round(((d.loop_end_s - d.loop_start_s) * (d.bpm || 120)) / 60 * 32) / 32)}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 1.6, fontSize: 2.8, color: "#c3c6ca" }}>
          <span style={{ ...flag, fontSize: 1.9, fontWeight: 700, background: d?.sync ? "#22a85a" : "#2a2d31" }}>{d?.is_master ? "LEAD" : "SYNC"}</span>
          <span>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}%`}</span>
          <span>±{ranges[dk]}</span>
          <button type="button" style={{ ...sbtn, color: ks ? "#ffd166" : "#3aa0ff", textDecoration: "underline" }} aria-label={`Deck ${dk + 1} key ${keyNow ?? "unknown"} (tap: key change)`}
            onClick={() => setKeyPage(keyPage === dk ? null : dk)}>{keyNow ?? "—"}{ks ? ` ${ks > 0 ? "+" : ""}${ks}` : ""}</button>
          {d?.keylock && <b style={{ color: GREEN }}>♪</b>}
          <span style={{ color: d?.sync ? GREEN : "#f2f2f2" }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</span>
          {d?.slip && <span style={{ ...flag, background: d.slip_active ? "#f0465a" : "#5a2028" }}>SLIP</span>}
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 3.2, color: has && d!.duration_s - d!.position_s < 30 ? "#ff4a5a" : "#f2f2f2" }}>{has ? `-${rem(d!.duration_s - d!.position_s)}` : "--:--.-"}</span>
        </div>
        <Waveform label={`Deck ${dk + 1} overview`} placeholder={has ? undefined : " "} wf={dt?.waveform ?? null} height={7} resolution={4}
          frames={dt?.frames ?? undefined} position={d?.position_frames ?? 0} cues={dt?.cues} onSeek={(fr) => tr(dk, { action: "seek", frame: fr })} />
      </div>
    );
  };
  const cueStrip = (dk: number) => {
    const cues = det(dk)?.cues ?? [];
    const b = modes[dk][0] === "HOT CUE" ? modes[dk][1] : -1;
    return (
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.5, fontSize: 2.3, color: "#c3c6ca" }}>
        {Array.from({ length: 8 }, (_, i) => { const c = cues.find((x) => x.hotcue_slot === i); return (
          <span key={i} style={{ textAlign: "center", background: Math.floor(i / 4) === b ? "#25292e" : "#1a1c1f", borderBottom: `0.6px solid ${c ? PAD[i] : "#2c3034"}`, lineHeight: "2.9px", whiteSpace: "nowrap", overflow: "hidden" }}>{c?.label ?? `Cue ${i + 1}`}</span>
        ); })}
      </div>
    );
  };
  const keyDeck = keyPage != null ? decks[keyPage] : undefined;
  const perfView = (
    <>
      <div style={{ display: "flex", gap: 1, height: 17, flexShrink: 0 }}>{header(0)}{header(1)}</div>
      <div style={{ display: "flex", gap: 1, height: 6, flexShrink: 0 }}>{cueStrip(0)}{cueStrip(1)}</div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.6, minHeight: 0 }}>
        {[0, 1].map((dk) => {
          const d = decks[dk], dt = det(dk), sr = dt?.sample_rate ?? 44100, pos = d?.position_frames ?? 0, fpb = dt?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
          return (
            <div key={dk} style={{ flex: 1, display: "flex", gap: 0.8, minHeight: 0 }}>
              <span style={{ width: 4, display: "flex", alignItems: "center", justifyContent: "center", background: "#202326", borderLeft: `0.8px solid ${colors[dk]}`, fontSize: 3 }}>{dk + 1}</span>
              <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                <Waveform label={`Deck ${dk + 1} waveform`} placeholder={d?.has_track ? undefined : " "} wf={dt?.waveform ?? null} height={fxBar ? 19 : 23} resolution={4} beats={dt?.grid?.beats}
                  beatInBar={dt?.grid?.beat_in_bar} cues={dt?.cues} frames={dt?.frames ?? undefined} position={pos} view={[pos - fpb * 8, pos + fpb * 8]} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
  const rowsShown = fxBar ? 11 : 13;
  const top = Math.max(0, Math.min(sel - 5, lib.length - rowsShown));
  const cols = "5mm 1fr 0.7fr 10mm 8mm 11mm";
  const libView = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 1, fontSize: 2.4, color: "#8a8f94", borderBottom: "0.3px solid #333", paddingBottom: 0.5 }}>
        <span>#</span><span>TITLE</span><span>ARTIST</span><span>BPM</span><span>KEY</span><span>TIME</span>
      </div>
      {lib.length === 0 && <div style={{ fontSize: 3.2, color: "#8a8f94", padding: 3 }}>The Library is empty — import music in the Library.</div>}
      {lib.slice(top, top + rowsShown).map((x, k) => {
        const i = top + k;
        return (
          <div key={x.id} role="option" aria-selected={i === sel} onClick={() => setSel(i)} onDoubleClick={() => { setSel(i); setPickDeck(0); }}
            draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", x.id)}
            style={{ display: "grid", gridTemplateColumns: cols, gap: 1, fontSize: 2.8, lineHeight: "5px", height: 5, cursor: "pointer",
              background: i === sel ? "#1f4f9a" : k % 2 ? "#121417" : "transparent", color: "#e8eaec", whiteSpace: "nowrap", overflow: "hidden" }}>
            <span style={{ color: "#8a8f94" }}>{i + 1}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", color: "#b8bcc0" }}>{x.artist ?? ""}</span>
            <span>{x.bpm ? x.bpm.toFixed(1) : "—"}</span><span>{x.camelot ?? x.key ?? "—"}</span><span>{x.duration_s ? fmtTime(x.duration_s) : ""}</span>
          </div>
        );
      })}
      {pickDeck != null && (
        <div style={{ position: "absolute", inset: "18% 14%", background: "#0c0d0fee", border: "0.4px solid #2a7cff", borderRadius: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2.4, fontSize: 3.2 }}>
          <span>Load “{selected?.title ?? "—"}” to</span>
          <div style={{ display: "flex", gap: 2.4 }}>
            {[0, 1].map((dk) => scrBtn(`DECK ${dk + 1}`, () => { loadTo(dk); setPickDeck(null); }, `Load to deck ${dk + 1}`,
              { padding: "1.4px 3px", background: pickDeck === dk ? "#1f4f9a" : "#1b1e22", borderColor: colors[dk] }))}
          </div>
          {scrBtn("✕", () => setPickDeck(null), "Cancel loading")}
        </div>
      )}
    </div>
  );
  const ccView = (
    <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2.4, padding: 4, fontSize: 3.2, alignContent: "start" }}>
      {scrBtn(`QUANTIZE ${quantize ? "ON" : "OFF"}`, () => setQuantize((q) => !q), "Quantize", { padding: 3, background: quantize ? "#14532d" : "#1b1e22" }, quantize)}
      {scrBtn("SOURCE", () => go?.("library"), "Source (SUBMOTIF Library)", { padding: 3 })}
      {scrBtn("LIBRARY VIEW", () => setView("lib"), "Library view", { padding: 3 })}
      {scrBtn("PERFORMANCE", () => setView("perf"), "Performance view", { padding: 3 })}
      <span style={{ display: "flex", alignItems: "center", gap: 1.2 }}>
        {scrBtn("◀", () => setJump((j) => JUMPS[Math.max(0, JUMPS.indexOf(j) - 1)]), "Beat jump size smaller", { padding: 2 })}
        <span style={{ flex: 1, textAlign: "center", fontSize: 2.8 }}>JUMP {beatsTxt(jump)}</span>
        {scrBtn("▶", () => setJump((j) => JUMPS[Math.min(JUMPS.length - 1, JUMPS.indexOf(j) + 1)]), "Beat jump size larger", { padding: 2 })}
      </span>
      {scrBtn("BEAT GRID", () => notify?.("Hold VINYL on a deck to edit its beat grid", "ok"), "Beat grid edit (hold VINYL)", { padding: 3 })}
      <span style={{ gridColumn: "1 / -1", fontSize: 2.6, color: "#8a8f94" }}>{NA("Wi-Fi streaming services, Bluetooth, Record, Engine Lighting and Settings are device menus or hardware with no SUBMOTIF equivalent.")}</span>
    </div>
  );
  const fxBarView = (
    <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr 1fr 1.6fr 1fr", gap: 1, height: 9, flexShrink: 0, fontSize: 2.3, color: "#c3c6ca", borderTop: "0.3px solid #2a2d31", paddingTop: 0.6 }}>
      <span style={{ display: "flex", flexDirection: "column" }}><i style={{ fontStyle: "normal", color: "#8a8f94" }}>FX SELECT{fxOn ? " · ON" : ""}</i><b style={{ color: fxOn ? "#3aa0ff" : "#f2f2f2" }}>{fxName}</b></span>
      <span style={{ display: "flex", flexDirection: "column", color: fxParam ? "#8a8f94" : "#f2f2f2" }}><i style={{ fontStyle: "normal" }}>{fxParam ? "○" : "●"} {fxKind === "beats" ? "BEATS" : pName}</i><b>{fxVal}</b></span>
      <span style={{ display: "flex", flexDirection: "column", color: fxParam ? "#f2f2f2" : "#8a8f94" }}><i style={{ fontStyle: "normal" }}>{fxParam ? "●" : "○"} PARAMETER</i><b>{fxKind === "none" ? fxVal : fxSpeed ? `SPEED ${SPEEDS[speedIdx(fxPVal)]}` : fxPar ? `${fxPar} ${Math.round(fxPVal * 100)}%` : fxKind === "beats" ? "time (no separate parameter)" : fxVal}</b></span>
      <span style={{ display: "flex", flexDirection: "column" }}>
        <i style={{ fontStyle: "normal", color: "#8a8f94" }}>FREQUENCY · {FREQ.find((q) => q[0] === bands)?.[1] ?? "FULL"}</i>
        <span role="radiogroup" aria-label="FX frequency" style={{ display: "flex", gap: 0.4, height: 2.6 }}>
          {FREQ.map(([b, l]) => <button key={b} type="button" role="radio" aria-checked={bands === b} aria-label={`FX frequency ${l}`} onClick={() => set("beat_fx_bands", 0, b)}
            style={{ ...sbtn, flex: 1, background: bands === b ? "#e8e8e8" : "#2a2d31", borderRadius: 0.3 }} />)}
        </span>
      </span>
      <span style={{ display: "flex", flexDirection: "column" }}><i style={{ fontStyle: "normal", color: "#8a8f94" }}>AMOUNT</i>
        <span style={{ height: 1.6, marginTop: 0.6, background: "#2a2d31" }}><span style={{ display: "block", height: "100%", width: `${Math.round((fxHold ? holdA : v("beat_fx_depth", 0, 0.5)) * 100)}%`, background: "#e8e8e8" }} /></span></span>
    </div>
  );

  const mic = (why: string) => ({ disabled: true, title: NA(why) });
  const micWhy = "microphone inputs — SUBMOTIF has no mic input";

  return (
    <div>
      <Unit w={W} h={H} bg={BG} label="PRIME GO+ portable standalone DJ system" className="lic-unit">
        {/* ---- FX unit (top left) ---- */}
        <Enc x={162.3} y={110} r={14} aria="FX select" text={fxName} onStep={(s) => pickFx(Math.max(0, Math.min(FX.length - 1, ti + s)))} />
        <Enc x={212} y={110} r={14} aria={`FX ${fxParam ? "parameter" : "time"} (${pName.toLowerCase()}; push: time / parameter)`} text={fxVal} onStep={fxStep} />
        {rkey(212, 110, 6, "", { aria: "FX time / parameter push", fill: "url(#pgo-cap)", ring: "#0a0a0b", lit: fxParam, color: "#2a3a5a", onClick: () => setFxParam((p) => !p) })}
        {fxHold ? knob(260.7, 111, 15.5, { aria: "FX amount (hold echo)", value: holdA, min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}% amount`, title: "HOLD ECHO Amount / Feedback: below 50 % mixed with the programme, 50 % fully wet, above 50 % more feedback up to no decay (implemented, not fully verified)", onChange: holdSet })
          : knob(260.7, 111, 15.5, { aria: "FX wet/dry", value: v("beat_fx_depth", 0, 0.5), min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}% wet`, onChange: (y) => set("beat_fx_depth", 0, y) })}
        {key(147, 140.5, 179, 154, "ON", { size: 2.6, textColor: "#6c99d5", aria: "FX on (SHIFT: show / hide the FX bar)", lit: fxOn, color: "#1f5fc8", litText: "#fff",
          onClick: (e: React.MouseEvent) => { if (shift || e.shiftKey) { setFxBar((b) => !b); clearShift(); } else set("beat_fx_on", 0, fxOn ? 0 : 1); } })}
        {[0, 1].map((c) => key(298, c ? 119 : 89, 320, c ? 134 : 104, String(c + 1), { size: 2.8, textColor: "#4888cc", aria: `FX assign deck ${c + 1}`, lit: assigned(c), color: "#1f5fc8", litText: "#fff", onClick: () => assign(c) }))}
        <circle cx={X(309)} cy={Y(68)} r={L(1.6)} fill="#1d3a22" style={{ pointerEvents: "auto" }}><title>{NA("battery charging indicator — SUBMOTIF runs on the computer's power, the unit has no battery here")}</title></circle>

        {/* ---- channel LEVEL / EQ (top panels) ---- */}
        {[0, 1].map((c) => {
          const o = c ? TOFF : 0;
          const bs = profile.bands.slice(0, 3);
          return (
            <g key={c}>
              {knob(162.3 + o, 193.3, 14, { aria: `Channel ${c + 1} level (trim)`, value: v("trim", c, 0), min: -24, max: 12, def: 0, format: dbFmt, onChange: (y) => set("trim", c, y) })}
              {bs.map((b, i) => {
                const floor = b.kill ? -26 : b.min;
                const x = [308.7, 260, 211.7][i] + o;
                return <g key={b.control}>{knob(x, 193.3, 14, { aria: `Channel ${c + 1} ${["high", "mid", "low"][i]} EQ`, value: Math.max(v(b.control, c, 0), b.min), min: b.min, max: b.max, def: 0,
                  floor: b.kill ? floor : undefined, format: (y: number) => (b.kill && y <= floor ? "kill" : dbFmt(y)), onChange: (y: number) => set(b.control, c, b.kill && y <= floor ? -80 : y) })}</g>;
              })}
            </g>
          );
        })}

        {/* ---- mic / booth / main / eject (top right) ---- */}
        {[0, 1].map((k) => (
          <g key={k}>
            {knob(681.7 + k * 48.3, 111.7, 14, { aria: `Mic ${k + 1} level`, value: 0, min: 0, max: 1, def: 0, disabled: true, title: NA(micWhy) })}
            <circle cx={X(696 + k * 48.3)} cy={Y(96.8)} r={L(2.2)} fill="#2a2a2c" stroke="#555" strokeWidth={0.2}><title>{NA(`Mic ${k + 1} peak light — ${micWhy}`)}</title></circle>
            {key(665 + k * 48.3, 140.5, 697 + k * 48.3, 154, "ON", { size: 2.6, aria: k ? "Mic 2 on/off" : "Mic 1 on/off (SHIFT: talkover)", ...mic(micWhy) })}
          </g>
        ))}
        {knob(779, 111.7, 14, { aria: "Booth level", title: `Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`, value: v("booth_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("booth_db", 0, y) })}
        {knob(826.7, 111.7, 16.5, { aria: "Main level", value: v("master_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("master_db", 0, y) })}
        {rkey(827.3, 72.7, 9.8, "⏏", { size: 3.6, ring: "#0a0a0a", ringWidth: 0.4, fill: "#151516", textColor: "#e8e8e8", aria: "Eject (SHIFT: source menu)", title: "Eject: USB / SD media are hardware SUBMOTIF does not have; SHIFT + Eject opens the Source (Library)",
          onClick: () => { if (shift) { clearShift(); go?.("library"); } else notify?.(NA("USB/SD media — tracks come from the Library"), "warn"); } })}

        {/* ---- touch screen ---- */}
        <SScreen x={X(364)} y={Y(70)} w={L(266)} h={L(172)}>
          <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 3.2, color: "#e8eaec", background: "#050505", boxSizing: "border-box", padding: "0.8px 1.4px", gap: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 3, height: 5, color: "#c3c6ca", fontSize: 2.9 }}>
              <button type="button" onClick={() => setView(view === "lib" ? "perf" : "lib")} aria-label="Browse (library view)" style={{ ...sbtn, color: view === "lib" ? "#3aa0ff" : undefined }}>▮ Browse</button>
              <button type="button" onClick={() => go?.("library")} aria-label="Search library" style={sbtn}>⌕</button>
              <span style={{ flex: 1, display: "flex", justifyContent: "center" }}><i style={{ width: 10, height: 0.7, background: "#3a3d41", borderRadius: 0.4 }} /></span>
              <span style={{ fontSize: 2.4, color: "#8fd0ff" }}>{modes.map(([m, b]) => `${m}${b ? " 5–8" : ""}`).join(" · ")}</span>
              <button type="button" onClick={() => setQuantize((q) => !q)} aria-label="Quantize" aria-pressed={quantize}
                style={{ ...sbtn, padding: "0 1.2px", borderRadius: 0.6, background: quantize ? "#22c55e" : "#2a2d31", color: quantize ? "#000" : "#c3c6ca", fontWeight: 700, fontSize: 2.4 }}>Q</button>
              <span title={NA("battery status — SUBMOTIF runs on the computer's power")} style={{ fontSize: 2.4, color: "#6a6f74" }}>▭ —</span>
              <span title={NA("Wi-Fi streaming services — device network streaming is not part of SUBMOTIF's local library")} style={{ fontSize: 2.4, color: "#6a6f74" }}>≋</span>
              {view !== "perf" && <button type="button" onClick={() => { setView("perf"); setPickDeck(null); }} aria-label="Close" style={sbtn}>✕</button>}
            </div>
            {keyPage != null && keyDeck ? (
              <div style={{ display: "flex", alignItems: "center", gap: 2, height: 9, background: "#16181b", padding: "0 1.6px", borderRadius: 0.6, fontSize: 3.4 }}>
                <b style={{ fontSize: 2.8 }}>KEY · DECK {keyPage + 1}</b>
                {scrBtn("♪", () => tr(keyPage, { action: "keylock", on: !keyDeck.keylock }), "Key lock", { color: keyDeck.keylock ? GREEN : "#c3c6ca" }, !!keyDeck.keylock)}
                {scrBtn("SYNC", () => { const s = syncSemisFor(keyPage); if (s != null) { setKey(keyPage, s); if (!keyDeck.keylock) tr(keyPage, { action: "keylock", on: true }); } else notify?.("Key sync needs both decks playing with known keys", "warn"); }, "Key sync to the other deck")}
                {scrBtn("−", () => setKey(keyPage, (keyShift[keyPage] ?? 0) - 1), "Key down one semitone", { width: 7 })}
                <span style={{ minWidth: 14, textAlign: "center", color: "#3aa0ff" }}>{camShift(det(keyPage)?.summary?.camelot, keyShift[keyPage] ?? 0) ?? "—"}{keyShift[keyPage] ? ` (${keyShift[keyPage]! > 0 ? "+" : ""}${keyShift[keyPage]})` : ""}</span>
                {scrBtn("+", () => setKey(keyPage, (keyShift[keyPage] ?? 0) + 1), "Key up one semitone", { width: 7 })}
                {scrBtn("RESET", () => { setKey(keyPage, 0); if (!keyDeck.keylock) tr(keyPage, { action: "keylock", on: true }); }, "Reset key (and lock it)")}
                <span style={{ flex: 1 }} />
                {scrBtn("✕", () => setKeyPage(null), "Close key change")}
              </div>
            ) : null}
            {view === "lib" ? libView : view === "cc" ? ccView : perfView}
            {fxBar && fxBarView}
          </div>
        </SScreen>

        {/* ---- browse block: BACK / FWD, browse knob, LOAD ◀ ▶; VIEW; SHIFT ---- */}
        {key(453, 265, 494, 285, "", { aria: "Back", fill: "transparent", ring: "transparent", onClick: () => { if (pickDeck != null) setPickDeck(null); else if (keyPage != null) setKeyPage(null); else if (view === "perf") setView("lib"); else setView("perf"); } })}
        {key(498.5, 265, 539.5, 285, "", { aria: "Forward (SHIFT: quantize on/off)", fill: "transparent", ring: "transparent",
          onClick: () => { if (shift) { setQuantize((q) => !q); clearShift(); notify?.(`Quantize ${quantize ? "off" : "on"}`, "ok"); } else setView(view === "perf" ? "lib" : "perf"); } })}
        {key(453, 314, 494, 335, "", { aria: "Load to deck 1 (double press: instant double; SHIFT: unload)", fill: "transparent", ring: "transparent", onClick: () => loadKey(0) })}
        {key(498.5, 314, 539.5, 335, "", { aria: "Load to deck 2 (double press: instant double; SHIFT: unload)", fill: "transparent", ring: "transparent", onClick: () => loadKey(1) })}
        <Enc x={495.8} y={299.2} r={18} aria={pickDeck != null ? "Browse (deck to load)" : "Browse"} text={pickDeck != null ? `deck ${pickDeck + 1}` : selected?.title ?? "—"} onStep={browseStep} />
        {rkey(495.8, 299.2, 8, "", { aria: "Browse push (select / load; SHIFT: add to Prepare)", fill: "url(#pgo-cap)", ring: "#1a1a1c", color: "#3a3a4a",
          onClick: () => { if (shift) { clearShift(); prepare(); return; } if (view !== "lib") { setView("lib"); return; } if (pickDeck != null) { loadTo(pickDeck); setPickDeck(null); } else setPickDeck(0); } })}
        {key(481.6, 348.5, 512.4, 360.7, "VIEW", { size: 2.3, aria: "View (hold: control center)", lit: view === "cc", color: "#3a3a4a",
          onDown: () => { viewDid.current = false; viewHold.current = window.setTimeout(() => { viewHold.current = null; viewDid.current = true; setView("cc"); }, 600); },
          onUp: () => {
            if (viewHold.current) { window.clearTimeout(viewHold.current); viewHold.current = null; }
            if (viewDid.current) return;
            viewDid.current = true;
            if (shift) { clearShift(); notify?.(NA("layout presets View 1–3 (device menu)"), "warn"); return; }
            const now = Date.now(); if (now - viewLast.current < 350) notify?.(NA("Engine Lighting view (device menu)"), "warn"); viewLast.current = now;
            setView(view === "perf" ? "lib" : "perf");
          } })}
        {key(481.6, 381, 512.4, 393, "SHIFT", { size: 2.3, aria: "Shift (latching)", fill: "url(#pgo-key)", ring: "#d6d6d8", ringWidth: 0.4, lit: shift, color: "#d6d6d8", litText: "#111",
          title: "SHIFT (latching: press, then the shifted function; Shift on the keyboard also works)", onClick: () => setShift(!shift) })}

        {/* ---- mixer channels ---- */}
        {[0, 1].map((c) => {
          const x = CHX[c];
          return (
            <g key={c}>
              {knob(x, 279, 13, { aria: `Channel ${c + 1} sweep FX`, value: sk[c], min: -1, max: 1, def: 0, format: (y: number) => (Math.abs(y) < 0.02 ? "centre" : sw[c] === 2 ? `wash out ${Math.round(Math.abs(y) * 100)}%` : `${y < 0 ? "low-pass" : "high-pass"} ${Math.round(Math.abs(y) * 100)}%`),
                onChange: (y: number) => turnSweep(c, Math.abs(y) < 0.03 ? 0 : y) })}
              {rkey(x - 17, 312.3, 7.4, "A", { size: 2.4, textColor: "#92c592", aria: `Channel ${c + 1} sweep FX A (filter)`, lit: sw[c] === 1, color: "#2e9a3e", litText: "#fff", ring: "#0a0a0a", onClick: () => pickSw(c, 1) })}
              {rkey(x + 17, 312.3, 7.4, "B", { size: 2.4, textColor: "#92c592", aria: `Channel ${c + 1} sweep FX B (wash out)`, lit: sw[c] === 2, color: "#2e9a3e", litText: "#fff", ring: "#0a0a0a",
                title: "Sweep FX B (Wash Out): turn the knob to an end — counter-clockwise a 1-beat echo, clockwise a 1/2-beat echo takes over while the channel's dry signal fades out", onClick: () => pickSw(c, 2) })}
              {key(x - 16.3, 332.5, x + 16.3, 346, "CUE", { size: 2.4, aria: `Channel ${c + 1} cue`, lit: v("cue", c, 0) > 0.5, color: "#e3a020", litText: "#1a1000", onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) })}
              <SFader x={X(x) - L(2)} y={Y(375)} w={L(4)} h={L(90)} aria={`Channel ${c + 1} fader`} value={v("fader", c, 1)} min={0} max={1} def={1} onChange={(y) => set("fader", c, y)}
                capw={L(36)} caph={L(9)} tickSide="none" capFill="url(#pgo-fcap)" capLine="#f2f2f2" slotFill="#050505" />
            </g>
          );
        })}
        <MainMeter x={485.6} peak={t?.master_peak?.[0] ?? 0} label="Main level left" />
        <MainMeter x={508.6} peak={t?.master_peak?.[1] ?? 0} label="Main level right" />
        <SFader x={X(452)} y={Y(498)} w={L(89)} h={L(4)} horizontal aria="Crossfader position (deck 1 ↔ deck 2)" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} onChange={(y) => set("xf_pos", 0, y)}
          capw={L(11)} caph={L(26)} tickSide="none" capFill="url(#pgo-xcap)" capLine="#f2f2f2" slotFill="#050505" />

        {/* ---- front panel knobs seen from above: CUE MIX, PHONES LEVEL, AUX LEVEL ---- */}
        {knob(263, 541, 9, { aria: "Cue mix (front panel)", value: v("cue_mix", 0, 0), min: 0, max: 1, def: 0.5, format: (y) => `${Math.round((1 - y) * 100)}% cue / ${Math.round(y * 100)}% main`, onChange: (y) => set("cue_mix", 0, y) })}
        {knob(309, 541, 9, { aria: "Phones level (front panel)", value: v("cue_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("cue_db", 0, y) })}
        {knob(357, 541, 9, { aria: "Aux level (front panel)", value: 0, min: 0, max: 1, def: 0, disabled: true, title: NA("AUX input — SUBMOTIF has no line input") })}

        {/* ---- deck sections ---- */}
        <Side {...sideProps(0)} />
        <Side {...sideProps(1)} />
      </Unit>
    </div>
  );
}
