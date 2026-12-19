// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) PRIME 4+ four-deck standalone top panel.
// Geometry: measured on the official top-down product image (denondj.com PRIME 4+ page) scaled to the 728.47 mm width of
// the user guide's technical specifications; the layout was cross-checked against the user guide's "Top Panel" drawing
// (v4 guide: PRIME 4 / PRIME 4+). Colours sampled from the same image. No manufacturer logos or wordmarks are drawn
// (only the printed model name and console legend). Controls behave as the user guide describes: DECK 1/3 and 2/4 layers,
// pad modes (hot cue, manual/auto loop, roll, slicer/slicer loop), two FX units with OLED read-outs, Sweep FX, browse/load,
// view/control centre, pitch-fader takeover, edit grid, censor, key lock/key sync, track skip, beat jump and the mixer.
// Hardware SUBMOTIF does not have (mic inputs, zone outputs, media slots) stays drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, GridOp, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import type { Tr } from "../../hardware/PlayerFace";
import { SFader, SJog, SKnob, SMeter, SPush, SScreen, Unit } from "../../rig/Svg";
import { dbFmt, NA, type ControllerProps } from "./common";

// ---- geometry: reference pixels (top-down image, body 107…1475 px = 728.47 mm) → mm ----
const K = 728.47 / 1369;
const X = (p: number) => (p - 107) * K;
const Y = (p: number) => (p - 183) * K;
const L = (p: number) => p * K;
const W = 728.5, H = +(903 * K).toFixed(1); // 480.5 mm (top view incl. the raised screen module and front jacks)
const OFF = 916;                             // left deck section → right deck section (px)
const CHX = [697, 885, 603, 979];            // channel strip centre per deck index (panel order 3 · 1 · 2 · 4)
const MTX = [666, 916, 571, 1010];           // channel meter column per deck index
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const LEG = "#d9d9d9", DIM = "#9a9a9a", BLUE = "#1f72ff", TEAL = "#15e6e3", AMBER = "#e39040", GREEN = "#2be08a";
// Pad LED colours sampled on the reference (hot cues 1–8).
const PAD = ["#fadb32", "#fa9e27", "#b235fd", "#ec3557", "#86cc4c", "#26e98e", "#15e6e3", "#6d46e9"];
const RANGES = [4, 8, 10, 20, 50]; // ±100 % is not offered: the engine's slowest rate is 0.25 (−75 %)
const JUMPS = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const SIZES = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const PADSIZES = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const ROLLS = [1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 2]; // 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 (user guide)
// BPM FX of the guide's appendix that the engine's beat-FX units implement. FX 1 and FX 2 are identical BPM FX units
// (guide: "FX Select: … the active effect for FX 1 and FX 2"), on the engine's two beat-FX units (target 0 / 1).
// 4th field = variant of the engine type: 1 = HOLD ECHO (ECHO + `beat_fx_freeze`), 2 = FLANGER (—) (FLANGER + `beat_fx_polarity` 1).
// HOLD ECHO has no FEEDBACK parameter: its guide parameter "Amount / Feedback" is the wet/dry knob (see holdAmt / holdSet).
type Kind = "beats" | "size" | "pitch" | "none";
const FX1: [string, number, Kind, (1 | 2)?][] = [["ECHO", 1, "beats"], ["ECHO OUT", 19, "beats"], ["HOLD ECHO", 1, "beats", 1], ["DELAY", 0, "beats"], ["PING PONG", 2, "beats"], ["REVERB", 4, "size"], ["FLANGER", 6, "beats"],
  ["FLANGER (—)", 6, "beats", 2], ["PHASER", 7, "beats"], ["ROLL", 11, "beats"], ["BEATBREAK", 31, "none"], ["LFO FILTER", 8, "beats"], ["GATE", 10, "beats"], ["BRAKE", 14, "beats"], ["BACKSPIN", 25, "beats"], ["CRUSH", 29, "none"],
  ["PITCH", 13, "pitch"]];
const fxIdx = (type: number, freeze: number, pol: number) =>
  Math.max(0, FX1.findIndex((x) => x[1] === type && (x[3] === 1) === (type === 1 && freeze > 0.5) && (x[3] === 2) === (type === 6 && pol > 0.5)));
// HOLD ECHO "Amount / Feedback" (guide, 0–100 %) on one knob a: 0 not heard; a < 50 % mixed with the programme (wet = 2a);
// 50 % = 100 % wet; above that wet stays 100 % and the feedback rises to "no decay" at 100 % (engine: the sub-parameter
// beat_fx_param 0 → 1 = feedback 0.4 → exactly 1.0). Implemented, not fully verified: the engine's loop keeps taking
// new input while the guide's effect grabs one chunk and holds it, and a = 0 does not clear the buffer.
const holdAmt = (depth: number, par: number) => (depth < 0.999 ? depth / 2 : 0.5 + Math.max(0, par) / 2);
// BeatBreak PATTERN (FX Parameter knob): the guide has 10 patterns ("as shown in the second display") but prints only these
// three (16 steps, block = hit, line = rest) → the engine's BEAT BREAK mask (bit k = strike on 16th k of the bar). Patterns 4–10
// are NOT published in the guide, so they are not offered (not invented); the knob and the OLED say "of 10".
const BB_PATTERNS = ["███_███_███_███_", "█_█_█_█_█_█_█_█_", "█__██__██__██__█"];
const bbMask = (p: string) => [...p].reduce((m, ch, k) => (ch === "█" ? m | (1 << k) : m), 0);
const FXBEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2, 2, 3, 4, 8, 16, 32, 64];
// Sweep FX keys → engine sound-colour type (WASH = the engine's WASH OUT: beat echo takes over while the dry channel fades).
// The guide's WASH OUT (1-beat echo counter-clockwise, 1/2-beat clockwise) matches the engine's directions.
const SWEEP: [string, number][] = [["FILTER", 0], ["ECHO", 5], ["WASH", 6], ["NOISE", 2]];
// FX 1 PARAMETER for the timed types the guide gives a second parameter the engine has (beat_fx_param; appendix "FX Parameters").
// BACKSPIN "Speed" (High / Medium / Low) is the engine's spin speed `beat_fx_rate` (0.25 ×0.5, 0.5 ×1, 0.75 ×2).
// CRUSH "Crush 0–100 %" = the engine's bit depth (beat_fx_param).
const FX1PAR: Record<number, string> = { 1: "FEEDBACK", 6: "FEEDBACK", 7: "FEEDBACK", 8: "RESONANCE", 25: "SPEED", 29: "CRUSH" }; // (HOLD ECHO: none, see FX1)
const fx1PId = (code: number) => (code === 25 ? "beat_fx_rate" : "beat_fx_param");
const SPEEDS = ["LOW", "MEDIUM", "HIGH"];
const speedIdx = (y: number) => (y < 0.375 ? 0 : y < 0.625 ? 1 : 2);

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
const freqBands = (x: number) => (x < -0.6 ? 1 : x < -0.2 ? 3 : x <= 0.2 ? 7 : x <= 0.6 ? 6 : 4);

// ---- static artwork (SVG string, px → mm) ----
type TO = { c?: string; w?: number; a?: "start" | "middle" | "end"; ls?: number };
const tx = (x: number, y: number, s: string, size = 2.4, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y))}" font-size="${size}" fill="${o.c ?? LEG}" font-weight="${o.w ?? 600}" text-anchor="${o.a ?? "middle"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = "#8a8a8a", w = 0.35) => `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** light label plate with dark text (RESET, SIZE, OFF, STUTTER, …) */
const plate = (x: number, y: number, w: number, s: string) => box(x - w / 2, y - 4.2, x + w / 2, y + 4.2, "#c9c9c9", "none", 0.4) + tx(x, y + 2.6, s, 2.3, { c: "#151515", w: 700 });
/** dark label plate with light text (SELECT, PARAMETER, MIC 1, …) */
const dplate = (x: number, y: number, w: number, s: string, size = 2.3) => box(x - w / 2, y - 4.6, x + w / 2, y + 4.6, "#2b2b2c", "none", 0.4) + tx(x, y + 2.5, s, size, { c: "#e6e6e6" });
const screw = (x: number, y: number) => circ(x, y, 4, "#0d0d0d", "#3a3a3a", 0.3) + circ(x, y, 2.2, "#262626");
/** dot scale around a knob (11 dots, 270°) */
const dots = (x: number, y: number, R: number, n = 11) => Array.from({ length: n }, (_, i) => {
  const a = ((-135 + (i * 270) / (n - 1) - 90) * Math.PI) / 180;
  return `<circle cx="${f(X(x + Math.cos(a) * R))}" cy="${f(Y(y + Math.sin(a) * R))}" r="${i === (n - 1) / 2 ? 0.42 : 0.3}" fill="#bdbdbd"/>`;
}).join("");

const DEFS = `<defs>
<linearGradient id="p4-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1d1d1e"/><stop offset="1" stop-color="#141415"/></linearGradient>
<linearGradient id="p4-topL" x1="0" y1="0" x2="1" y2="0.3"><stop stop-color="#1a1a1a"/><stop offset=".5" stop-color="#2f2f2f"/><stop offset="1" stop-color="#505050"/></linearGradient>
<linearGradient id="p4-topR" x1="1" y1="0" x2="0" y2="0.3"><stop stop-color="#1a1a1a"/><stop offset=".5" stop-color="#2f2f2f"/><stop offset="1" stop-color="#505050"/></linearGradient>
<linearGradient id="p4-plate" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3e3e3e"/><stop offset=".3" stop-color="#2e2e2e"/><stop offset=".65" stop-color="#262626"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
<pattern id="p4-brush" width="9" height="0.9" patternUnits="userSpaceOnUse"><rect width="9" height="0.9" fill="none"/><path d="M0 0.45H6" stroke="#ffffff" stroke-opacity=".05" stroke-width="0.3"/></pattern>
<linearGradient id="p4-back" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9a9a9a"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
<radialGradient id="p4-knob" cx="40%" cy="30%" r="75%"><stop stop-color="#4a4a4b"/><stop offset=".55" stop-color="#1c1c1d"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient>
<radialGradient id="p4-cap" cx="40%" cy="30%" r="75%"><stop stop-color="#38383a"/><stop offset="1" stop-color="#121213"/></radialGradient>
<radialGradient id="p4-silver" cx="38%" cy="30%" r="78%"><stop stop-color="#a8a8a8"/><stop offset=".55" stop-color="#5a5a5a"/><stop offset="1" stop-color="#2a2a2a"/></radialGradient>
<linearGradient id="p4-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#333334"/><stop offset="1" stop-color="#252526"/></linearGradient>
<linearGradient id="p4-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#323233"/><stop offset="1" stop-color="#262627"/></linearGradient>
<linearGradient id="p4-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8a8a8a"/><stop offset=".45" stop-color="#4a4a4a"/><stop offset=".55" stop-color="#2a2a2a"/><stop offset="1" stop-color="#5a5a5a"/></linearGradient>
<linearGradient id="p4-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#7a7a7a"/><stop offset=".5" stop-color="#3a3a3a"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient>
<radialGradient id="p4-art" cx="40%" cy="35%" r="75%"><stop stop-color="#5fd6e8"/><stop offset=".45" stop-color="#1d6f8c"/><stop offset=".8" stop-color="#c76b28"/><stop offset="1" stop-color="#1a1a2a"/></radialGradient>
<linearGradient id="p4-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".3" stop-color="#8a8a8a"/><stop offset=".55" stop-color="#e6e6e6"/><stop offset=".8" stop-color="#7a7a7a"/><stop offset="1" stop-color="#dcdcdc"/></linearGradient>
<filter id="p4-led" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="0.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

function deckArt(o: number, model: string | null) {
  const P = (p: number) => p + o;
  let s = "";
  s += box(P(110), 492, P(548), 1046, "url(#p4-plate)", "#0a0a0a", 2, 0.5) + box(P(110), 492, P(548), 1046, "url(#p4-brush)", "none", 2);
  s += [120, 333, 545].map((x) => screw(P(x), 500)).join("") + screw(P(120), 742) + screw(P(545), 742) + screw(P(120), 1028) + screw(P(545), 1028);
  if (model) s += tx(P(333), 529, model, 7.4, { c: "#e6e6e6", w: 300, ls: 1.2 });
  // AUTO LOOP / SLIP / VINYL / KEY LOCK
  s += tx(P(157), 523, "• AUTO LOOP", 2.4) + tx(P(157), 561, "SIZE", 2.3) + plate(P(157), 568, 26, "MOVE");
  s += `<path d="M${f(X(P(143)))} ${f(Y(553))}a${f(L(17))} ${f(L(17))} 0 0 0 ${f(L(28))} 0" fill="none" stroke="#bdbdbd" stroke-width="0.35"/>`;
  s += tx(P(162), 600, "MANUAL LOOP", 2.4) + plate(P(147), 641, 30, "REVERSE");
  s += tx(P(510), 529, "KEY LOCK", 2.5) + plate(P(510), 557, 26, "RESET") + tx(P(510), 566.5, "━ KEY SYNC", 2.3);
  // DECK layer box
  s += box(P(130), 661, P(158), 731, "none", "#8a8a8a", 1.4, 0.4) + tx(P(144), 699, "DECK", 2.3);
  s += tx(P(161), 779, "TRACK SKIP", 2.4) + tx(P(161), 823, "BEAT JUMP", 2.4) + plate(P(161), 867, 50, "SIZE");
  s += plate(P(162), 909, 50, "OFF") + plate(P(162), 1040, 50, "STUTTER");
  s += tx(P(272), 878, "PERFORMANCE MODES", 2.4) + ln(P(326), 875, P(443), 875, "#8a8a8a", 0.4);
  s += tx(P(304), 911, "AUTOLOOP", 2.3) + tx(P(362), 911, "SAMPLER", 2.3) + tx(P(420), 911, "SLICER LOOP", 2.3) + ln(P(224), 915, P(443), 915, "#8a8a8a", 0.4);
  // BEAT GRID box, PARAMETER, PITCH BEND
  s += box(P(468), 927, P(542), 1006, "none", "#9a9a9a", 1.4, 0.4) + box(P(486), 924, P(524), 930, "#1c1c1c") + tx(P(505), 929, "BEAT GRID", 2.3);
  s += plate(P(507), 958, 50, "RESET") + plate(P(488), 999, 20, "/2") + plate(P(523), 999, 20, "X2") + tx(P(505), 1040, "PARAMETER", 2.3);
  s += tx(P(519), 825, "PITCH BEND", 2.4) + box(P(493), 829, P(546), 856, "none", "#bdbdbd", 5, 0.4) + plate(P(519), 863, 26, "RANGE");
  // pitch fader housing and scale
  s += box(P(500), 573, P(541), 800, "#141414", "#3a3a3a", 1.2, 0.4) + box(P(515), 582, P(526), 792, "#050505", "none", 0.6);
  s += Array.from({ length: 21 }, (_, i) => 590 + i * 10).map((y) => ln(P(503), y, P(512), y, "#5a5a5a", 0.3) + ln(P(529), y, P(538), y, "#5a5a5a", 0.3)).join("");
  s += ln(P(489), 585, P(489), 806, "#4a4a4a", 0.35) + circ(P(489), 697, 2.2, "#d8d8d8") + tx(P(481), 583, "−", 2.6, { w: 700 }) + tx(P(481), 814, "+", 2.6, { w: 700 });
  // jog recess and printed REV / FWD
  s += circ(P(333), 696.5, 142, "#0c0c0c", "#3a3a3a", 0.5) + circ(P(333), 696.5, 136, "#101010", "#1e1e1e", 0.4);
  s += tx(P(232), 828, "REV", 2.3) + tx(P(434), 828, "FWD", 2.3);
  s += `<path d="M${f(X(P(218)))} ${f(Y(782))}q${f(L(8))} ${f(L(14))} ${f(L(22))} ${f(L(22))}M${f(X(P(447)))} ${f(Y(782))}q${f(L(-8))} ${f(L(14))} ${f(L(-22))} ${f(L(22))}" fill="none" stroke="#bdbdbd" stroke-width="0.35"/>`;
  return s;
}

function buildBg(): string {
  let s = DEFS;
  // body, front lip, screen module
  s += box(107, 258, 1475, 1052, "url(#p4-body)", "#050505", 3, 0.6);
  s += box(107, 1044, 1475, 1052, "#111112", "none", 1) + ln(107, 1044, 1475, 1044, "#2e2e2e", 0.4);
  s += box(559, 183, 1023, 492, "#0c0c0c", "none", 3) + box(563, 184, 1019, 198, "url(#p4-back)", "none", 2);
  s += box(562, 196, 1020, 489, "#262627", "#0a0a0a", 2, 0.5) + box(568, 203, 1015, 481, "#050505", "#1a1a1a", 1, 0.4);
  // top sections (mic / FX 1 left, main / zone / booth / media / FX 2 right)
  s += box(110, 262, 548, 490, "url(#p4-topL)", "#0a0a0a", 2, 0.5) + box(1034, 262, 1472, 490, "url(#p4-topR)", "#0a0a0a", 2, 0.5);
  s += ln(125, 377, 535, 377, "#9a9a9a", 0.5) + ln(1047, 377, 1457, 377, "#9a9a9a", 0.5);
  // mic section legends
  s += dplate(130, 279, 30, "MIC 1", 3) + dplate(130, 345, 30, "MIC 2", 3);
  s += [279, 345].map((y, k) => tx(205, y + 20, "ON/OFF", 2.3) + ln(214, y, 241, y) + ln(272, y, 302, y) + ln(332, y, 362, y) + (k ? "" : ln(393, y, 425, y))
    + tx(257, y + 20, "LEVEL", 2.3) + tx(240, y + 15, "−∞", 2.1, { c: DIM }) + tx(274, y + 15, "+20", 2.1, { c: DIM }) + dots(257, y, 17) + circ(271, y - 14, 2, "#f0a030")
    + tx(301, y + 15, "−15", 2.1, { c: DIM }) + tx(333, y + 15, "+15", 2.1, { c: DIM }) + dots(317, y, 15)
    + tx(362, y + 15, "−15", 2.1, { c: DIM }) + tx(394, y + 15, "+15", 2.1, { c: DIM }) + dots(378, y, 15) + dots(440, y, 15)).join("");
  s += tx(317, 299, "LOW", 2.3) + tx(378, 299, "MID", 2.3) + tx(440, 299, "HIGH", 2.3) + tx(424, 294, "−15", 2.1, { c: DIM }) + tx(456, 294, "+15", 2.1, { c: DIM });
  s += tx(317, 365, "LOW", 2.3) + tx(378, 365, "HIGH", 2.3) + tx(440, 365, "ECHO LEVEL", 2.3) + tx(424, 360, "MIN", 2.1, { c: DIM }) + tx(456, 360, "MAX", 2.1, { c: DIM });
  s += ln(468, 266, 468, 294, "#8a8a8a", 0.4) + ln(410, 334, 410, 360, "#8a8a8a", 0.4);
  s += tx(490, 265, "MIC 1", 2.3) + tx(490, 299, "ECHO", 2.3) + tx(490, 305, "ON/OFF", 2.3) + tx(490, 331, "MIC 2", 2.3) + tx(490, 365, "ECHO", 2.3) + tx(490, 371, "ON/OFF", 2.3);
  s += `<path d="M${f(X(503))} ${f(Y(275))}h${f(L(8))}v${f(L(70))}h${f(L(-8))}" fill="none" stroke="#9a9a9a" stroke-width="0.4"/>`;
  // main / zone / booth / media legends
  s += dplate(1069, 288, 30, "MAIN", 2.8) + dots(1068, 314, 20) + tx(1068, 340, "LEVEL", 2.3) + tx(1049, 334, "−∞", 2.1, { c: DIM }) + tx(1088, 334, "+10", 2.1, { c: DIM });
  s += dplate(1128, 266, 26, "ZONE", 2.6) + tx(1128, 303, "PLAYLIST", 2.3) + tx(1128, 309.5, "TO ZONE", 2.3) + dplate(1127, 343, 30, "BOOTH", 2.6);
  s += [280, 340].map((y) => ln(1140, y, 1160, y) + ln(1192, y, 1219, y) + ln(1253, y, 1270, y) + dots(1175, y, 17) + dots(1236, y, 15) + dots(1287, y, 15)
    + tx(1175, y + 19, "LEVEL", 2.3) + tx(1236, y + 19, "LOW", 2.3) + tx(1287, y + 19, "HIGH", 2.3)
    + tx(1158, y + 14, "−∞", 2.1, { c: DIM }) + tx(1192, y + 14, "+10", 2.1, { c: DIM }) + tx(1221, y + 14, "−15", 2.1, { c: DIM }) + tx(1251, y + 14, "+15", 2.1, { c: DIM })
    + tx(1272, y + 14, "−15", 2.1, { c: DIM }) + tx(1302, y + 14, "+15", 2.1, { c: DIM })).join("");
  s += ln(1325, 268, 1325, 352, "#8a8a8a", 0.4) + tx(1330, 262, "POWER ━", 2.3);
  s += box(1344, 266, 1380, 354, "#0c0c0c", "#4a4a4a", 2, 0.5) + box(1352, 274, 1372, 346, "#1c1c1c", "none", 1) + tx(1361, 371, "▢ SD", 2.3);
  s += [1404, 1440].map((x, i) => box(x - 13, 266, x + 13, 309, "#0c0c0c", "#4a4a4a", 2, 0.5) + box(x - 8, 272, x + 8, 300, "#1c1c1c", "none", 0.8) + box(x - 5, 312, x + 5, 315, "#a8a8a8", "none", 0.3) + tx(x, 323, `USB ${i + 1}`, 2.3)).join("");
  // FX strips (OLED windows) and plates
  for (const [o, x0, x1, xs, name] of [[0, 128, 540, [200, 287, 380, 472], "FX 1"], [1, 1045, 1455, [1110, 1202, 1295, 1387], "FX 2"]] as [number, number, number, number[], string][]) {
    s += box(x0, 383, x1, 411, "#050506", "#2a2a2a", 0.6, 0.4) + tx(x0 + 20, 401, name, 3.6, { c: "#e8e8e8", w: 500 });
    s += xs.map((x, i) => dplate(x, 450, i === 0 ? 46 : 58, ["SELECT", "PARAMETER", "FREQUENCY", "WET/DRY"][i])).join("");
    s += dplate(o ? 1387 : 472, 483, 32, "BEATS");
  }
  s += deckArt(0, null) + deckArt(OFF, "PRIME 4+");
  // mixer
  s += box(551, 492, 1031, 1044, "#1d1d1e", "#0a0a0a", 1.5, 0.5);
  s += ln(651, 500, 651, 975, "#6a6a6a", 0.5) + ln(933, 500, 933, 975, "#6a6a6a", 0.5) + ln(743, 590, 743, 978, "#6a6a6a", 0.5) + ln(839, 590, 839, 978, "#6a6a6a", 0.5);
  s += box(744, 498, 838, 593, "#151516", "#0a0a0a", 6, 0.5);
  for (const [c, num] of [[2, "3"], [0, "1"], [1, "2"], [3, "4"]] as [number, string][]) {
    const x = CHX[c], mx = MTX[c], left = c >= 2 ? c === 2 : c === 0;
    s += tx(x, 500, "FX", 2.3) + dots(x, 553, 17) + tx(x - 13, 569, "MIN", 2.1, { c: DIM }) + tx(x + 13, 569, "MAX", 2.1, { c: DIM }) + tx(x, 575, "LEVEL", 2.4);
    s += tx(left ? x - 32 : x + 32, 611, num, 4.6, { c: "#f0f0f0", w: 500 });
    s += [600, 664, 720].map((y, i) => dots(x, y, 16) + tx(x, y + 21, ["HIGH", "MID", "LOW"][i], 2.4) + tx(x - 13, y + 15, "−∞", 2.1, { c: DIM }) + tx(x + 14, y + 15, i === 2 ? "+6" : "+10", 2.1, { c: DIM })).join("");
    s += box(mx - 4, 628, mx + 4, 760, "#080808", "#262626", 0.5, 0.3) + tx(mx + (left ? 9 : -9), 638, "PK", 2.1, { c: DIM });
    s += `<path d="M${f(X(x - 17))} ${f(Y(790))}A${f(L(23))} ${f(L(23))} 0 1 1 ${f(X(x + 17))} ${f(Y(790))}" fill="none" stroke="#e8e8e8" stroke-width="0.9"/>`;
    s += box(x - 24, 801, x + 24, 811, "#1d1d1e", "#e0e0e0", 0.4, 0.4) + tx(x, 808.6, "SWEEP FX", 2.3);
    s += Array.from({ length: 10 }, (_, i) => 857 + i * 10.4).map((y, i) => ln(x - 24, y, x - 6, y, i === 0 || i === 9 ? "#cfcfcf" : "#777", 0.4) + ln(x + 6, y, x + 24, y, i === 0 || i === 9 ? "#cfcfcf" : "#777", 0.4)).join("");
    s += tx(x, 990, "L • • • R", 2.1, { c: DIM }) + tx(x, 996, "THRU", 2.1, { c: DIM });
  }
  // centre: browse block legends, main meters, phones, sweep FX box, crossfader recess
  s += tx(791, 599.5, "━ MENU", 2.3) + tx(791, 628, "MAIN", 2.6) + tx(764, 628, "L", 2.4) + tx(818, 628, "R", 2.4) + tx(791, 701, "dB", 2.3, { c: DIM });
  s += [763, 819].map((x) => box(x - 4, 634, x + 4, 760, "#080808", "#262626", 0.5, 0.3)).join("");
  s += ["PEAK", "+10", "+6", "0", "−4", "−8", "−10", "−20", "−30", "−40"].map((t, i) => tx(749, 641 + i * 13, t, 2.1, { c: DIM, a: "end" }) + tx(833, 641 + i * 13, t, 2.1, { c: DIM, a: "start" })).join("");
  s += ln(749, 768, 767, 768, "#cfcfcf", 0.4) + ln(815, 768, 833, 768, "#cfcfcf", 0.4) + tx(791, 771, "PHONES", 2.4);
  s += dots(791, 790, 16) + tx(772, 806, "CUE", 2.1, { c: DIM }) + tx(811, 806, "MAIN", 2.1, { c: DIM }) + tx(791, 812, "MIX", 2.4);
  s += dots(791, 845, 17) + tx(774, 862, "−∞", 2.1, { c: DIM }) + tx(808, 862, "+10", 2.1, { c: DIM }) + tx(791, 868, "LEVEL", 2.4);
  s += box(750, 921, 832, 978, "none", "#bdbdbd", 2, 0.4) + box(765, 946, 817, 954, "#1d1d1e", "#e0e0e0", 0.4, 0.4) + tx(791, 952.6, "SWEEP FX", 2.3);
  s += box(700, 984, 882, 1036, "#161617", "#2c2c2c", 3, 0.4);
  s += [752, 762, 772, 782, 800, 810, 820, 830].map((x) => ln(x, 992, x, 1024, "#cfcfcf", 0.35)).join("");
  s += tx(950, 1024, "4-DECK STAND-ALONE", 2.3) + tx(950, 1031, "PROFESSIONAL DJ CONSOLE", 2.3);
  s += [692, 889].map((x) => screw(x, 1012)).join("");
  // front: headphone jacks (front panel) and the crossfader contour knob protruding from the front edge
  s += box(190, 1052, 212, 1068, "#0e0e0e", "#3a3a3a", 1, 0.4) + box(196, 1066, 206, 1072, "#1a1a1a", "none", 0.6);
  return s;
}
const BG = buildBg();

// ---- shared keys ----
type KeyX = Record<string, any>;
const sbtn: React.CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer", lineHeight: 1 };
const flag: React.CSSProperties = { padding: "0.3px 1.4px", borderRadius: 0.6, color: "#fff", lineHeight: "2.8px" };
const scrBtn = (label: ReactNode, onClick: () => void, aria: string, extra: React.CSSProperties = {}) =>
  <button type="button" onClick={onClick} aria-label={aria} style={{ ...sbtn, border: "0.3px solid #4a4e53", borderRadius: 0.8, padding: "1px 2px", background: "#1b1e22", ...extra }}>{label}</button>;
/** Rectangular rubber key in the reference finish (coordinates in reference px). */
const key = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.9} label={label} size={2.4} fill="url(#p4-key)" ring="#060607" ringWidth={0.5}
    textColor="#e2e2e2" color="#3a3a3c" litText="#ffffff" {...extra} />;
const rkey = (cx: number, cy: number, r: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${cx},${cy}`} cx={X(cx)} cy={Y(cy)} r={L(r)} label={label} size={2.4} fill="url(#p4-key)" ring="#060607" ringWidth={0.6} textColor="#e2e2e2" color="#3a3a3c" litText="#ffffff" {...extra} />;
type KnobX = Partial<React.ComponentProps<typeof SKnob>>;
const knob = (x: number, y: number, r: number, p: KnobX & { value: number; min: number; max: number; def: number }, silver = false) =>
  <SKnob x={X(x)} y={Y(y)} r={L(r)} tick="none" skirt="#0b0b0c" ring="#2a2a2b" face={silver ? "url(#p4-silver)" : "url(#p4-knob)"} capFill={silver ? "url(#p4-silver)" : "url(#p4-cap)"}
    pointer="#f4f4f4" capScale={1.1} {...p} />;

/** Platter display and LED ring (pointer-transparent, drawn over SJog). */
function JogFace({ cx, cy, d, msg, touch, warn, deckNo, color }: { cx: number; cy: number; d?: DeckView; msg: string | null; touch: boolean; warn: boolean; deckNo: number; color: string }) {
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const slipRot = d?.slip_active ? ((d.slip_position_s ?? 0) * 200) % 360 : null;
  const R = { led: L(128.5), plat: L(125), dark: L(61), tick: L(46), art: L(39) };
  const ticks = 60;
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={cx} cy={cy} r={L(131.5)} fill="none" stroke="url(#p4-chrome)" strokeWidth={L(5)} />
      <circle cx={cx} cy={cy} r={R.led} fill="none" stroke={warn ? "#ff3048" : "#3c7afc"} strokeWidth={1.2} opacity={touch ? 1 : 0.9} filter="url(#p4-led)">
        {warn && <animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" />}
      </circle>
      <circle cx={cx} cy={cy} r={R.plat} fill="#232324" stroke="#0a0a0a" strokeWidth={0.6} />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {Array.from({ length: 18 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={R.dark + 2 + i * 1.75} fill="none" stroke="#252526" strokeWidth={0.25} />)}
        <path d={`M${cx} ${cy - R.plat + 1}v3`} stroke="#3a3a3b" strokeWidth={1.2} />
      </g>
      <circle cx={cx} cy={cy} r={R.dark} fill="#070707" stroke="#1a1a1a" strokeWidth={0.5} />
      {Array.from({ length: ticks }, (_, i) => {
        const a = (i * 360) / ticks;
        const lit = Math.abs((((a - rot) % 360) + 540) % 360 - 180) > 172;
        return <path key={i} d={`M${cx} ${cy - R.tick}v${L(6)}`} transform={`rotate(${a} ${cx} ${cy})`} stroke={lit ? color : "#e8e8e8"} strokeWidth={lit ? 1.1 : 0.7} />;
      })}
      {slipRot != null && <path d={`M${cx} ${cy - R.tick - 0.6}v${L(7)}`} transform={`rotate(${slipRot} ${cx} ${cy})`} stroke="#ff3048" strokeWidth={1.2} />}
      <circle cx={cx} cy={cy} r={R.art} fill={d?.has_track ? "url(#p4-art)" : "#0b0b0c"} />
      <circle cx={cx} cy={cy} r={R.art} fill="#000" opacity={d?.has_track ? 0.35 : 0} />
      <text x={cx} y={cy - 9} fontSize={3.2} fontWeight={700} fill={color} textAnchor="middle">{deckNo}</text>
      {msg
        ? <text x={cx} y={cy + 2.2} fontSize={5.6} fontWeight={800} fill="#fff" textAnchor="middle">{msg}</text>
        : <>
          <text x={cx} y={cy + 1.6} fontSize={4.4} fontWeight={700} fill="#fff" textAnchor="middle">{d?.has_track ? fmtTime(d.position_s) : "—"}</text>
          <text x={cx} y={cy + 7.6} fontSize={2.6} fontWeight={600} fill="#e6e6e6" textAnchor="middle">{(d?.title ?? "").slice(0, 16)}</text>
        </>}
    </g>
  );
}

type Mode = "hotcue" | "mloop" | "aloop" | "roll" | "slicer" | "sliceloop" | "sampler";
/** A saved loop pad: a memory loop stored with the track (cue id, source frames) + its ACTIVE LOOP flag (library). */
type Saved = { id: string; start: number; end: number; active: boolean };
// Saved-loop pad order per track (asset id). The library stores the loops themselves (memory cues with a loop end) and
// their ACTIVE LOOP flag (`cues[i].active`, written with api.setCueActive); the pad slot has no library field, so it
// lives in localStorage like the units' slot orders.
const LS_SLOTS = "submotif.lic.prime4.loopSlots";
// ACTIVE LOOP flags used to live in localStorage (`activeloops.<asset>`): migrated once into the library flag.
const ACTIVE_EVT = "submotif:active-loops";
const activeChanged = (asset: string) => window.dispatchEvent(new CustomEvent(ACTIVE_EVT, { detail: asset }));
const activeKey = (asset: string) => `activeloops.${asset}`;
const migrating = new Set<string>();
/** One-time migration of the old localStorage flags into the library: ids still saved loops get setCueActive(id, true). */
const migrateActive = (asset: string, cues: CueInfo[], done: () => void) => {
  let ids: unknown;
  try { const raw = localStorage.getItem(activeKey(asset)); if (raw == null || migrating.has(asset)) return; ids = JSON.parse(raw); } catch { ids = []; }
  migrating.add(asset);
  const keep = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && cues.some((c) => c.id === x && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16 && !c.active));
  Promise.all(keep.map((id) => api.setCueActive(id, true))).then(() => {
    try { localStorage.removeItem(activeKey(asset)); } catch { /* storage unavailable */ }
    if (keep.length) { activeChanged(asset); done(); }
  }).catch(() => { /* keep the key: retried on the next load */ }).finally(() => migrating.delete(asset));
};
const lsGet = <X,>(k: string): Record<string, X> => { try { const j = JSON.parse(localStorage.getItem(k) ?? "null"); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch { return {}; } };
const lsPut = <X,>(k: string, asset: string, x: X) => { try { localStorage.setItem(k, JSON.stringify({ ...lsGet<X>(k), [asset]: x })); } catch { /* storage unavailable */ } };
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", mloop: "MANUAL LOOP", aloop: "AUTO LOOP", roll: "ROLL", slicer: "SLICER", sliceloop: "SLICER LOOP", sampler: "SAMPLER" };
const rollTxt = (b: number, i: number) => (i % 2 === 1 && i < 6 ? `${["1/4", "1/2", "1"][(i - 1) / 2]}T` : beatsTxt(b));

type SideP = {
  side: 0 | 1; n: number; dn: number; setDn: (d: number) => void; decks: (DeckView | undefined)[]; tr: Tr; colors: string[];
  shift: boolean; setShift: (b: boolean) => void; quantize: boolean; detail: TrackDetail | null; reload: () => void;
  range: number; setRange: (r: number) => void; ks: number; setKey: (s: number) => void; syncSemis: number | null;
  twoDeck: boolean; setTwoDeck: (b: boolean) => void; onMode: (m: string) => void;
};

/** One deck section (left: decks 1/3, right: decks 2/4) with its transport, loop, pad, pitch and platter controls. */
function Side({ side, n, dn, setDn, decks, tr, colors, shift, setShift, quantize, detail, reload, range, setRange, ks, setKey, syncSemis, twoDeck, setTwoDeck, onMode }: SideP) {
  const { notify } = useApp() as any;
  const o = side ? OFF : 0;
  const P = (p: number) => p + o;
  const d = decks[dn];
  const color = colors[dn] ?? BLUE;
  const T = (c: TransportCmd) => tr(dn, c);
  const [jump, setJump] = useState(4);
  const [vinyl, setVinyl] = useState(true);
  const [mode, setModeRaw] = useState<Mode>("hotcue");
  const [bank, setBank] = useState(0);
  const [sliceRep, setSliceRep] = useState(1);
  const [phrase, setPhrase] = useState<number | null>(null);
  const [auto, setAuto] = useState(SIZES.indexOf(4));
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [edit, setEdit] = useState<"in" | "out" | null>(null);
  const [roll, setRoll] = useState<number | null>(null);
  const [slice, setSlice] = useState<number | null>(null);
  const [censor, setCensor] = useState(false);
  const [touch, setTouch] = useState(false);
  const [slots, setSlots] = useState<Record<string, (string | null)[]>>(() => lsGet(LS_SLOTS));   // asset → memory-loop cue id per pad
  // the other deck section may have written the same track: re-read the stored slot map when this deck's track changes
  useEffect(() => { setSlots(lsGet(LS_SLOTS)); }, [d?.asset_id]);
  const [pendIn, setPendIn] = useState<{ pad: number; start: number } | null>(null);
  const [arm, setArm] = useState(false);
  const [page, setPage] = useState<"grid" | "adjust" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const msgT = useRef<number | null>(null);
  const flash = (m: string) => { setMsg(m); if (msgT.current) window.clearTimeout(msgT.current); msgT.current = window.setTimeout(() => setMsg(null), 1500); };
  useEffect(() => () => { if (msgT.current) window.clearTimeout(msgT.current); }, []);
  useEffect(() => onMode(MODE_NAME[mode]), [mode]);
  const owns = useRef({ censor: false, roll: false, slice: false });
  const search = useRef(false);
  useEffect(() => { setLoopIn(null); setEdit(null); setPendIn(null); }, [d?.asset_id, dn]);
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
  const used = () => setShift(false);
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));

  // ---- pitch fader with takeover (the fader keeps its physical position when the DECK layer changes) ----
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const [fn, setFn] = useState(0);          // physical fader position −1 … +1 (+ = faster, towards the front)
  const [pick, setPick] = useState(true);   // fader controls the deck (takeover done)
  const lastMove = useRef(0);
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); T({ action: "rate", rate: Math.max(0.25, 1 + x / 100) }); };
  useEffect(() => { setPick(Math.abs(fn * range - ((d?.rate ?? 1) - 1) * 100) < 0.3); }, [dn]);
  useEffect(() => { if (pick && Date.now() - lastMove.current > 900 && has && Math.abs(fn * range - pitch) > 0.5) setPick(false); }, [Math.round(pitch * 10)]);
  const moveFader = (x: number) => {
    const prev = fn * range; const nx = x / range; setFn(nx); lastMove.current = Date.now();
    if (!has) return;
    if (!pick) { if ((prev - pitch) * (x - pitch) <= 0 || Math.abs(x - pitch) < 0.3) setPick(true); else return; }
    setPitch(x);
  };
  const changeRange = (r: number) => { setRange(r); flash(`±${r}%`); if (pick && has) setPitch(fn * r); };
  const takeover = has && !pick ? (pitch > fn * range ? "down" : "up") : null;

  // ---- loops ----
  const loopLen = d && d.loop_end_s > d.loop_start_s ? (d.loop_end_s - d.loop_start_s) * sr : 0;
  const loopBeats = loopLen ? loopLen / fpb : 0;
  // saved loops live in the library as the track's memory loops; pads keep the slot they were saved on this session,
  // the others fill the free pads in track order
  const memLoops = cues.filter((c) => c.role === "memory" && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16).sort((a, b) => a.frame - b.frame);
  const mySaved: (Saved | null)[] = (() => {
    const map = (d?.asset_id && slots[d.asset_id]) || [];
    const placed: (CueInfo | null)[] = Array.from({ length: 8 }, (_, i) => memLoops.find((c) => c.id === map[i]) ?? null);
    const rest = memLoops.filter((c) => !placed.includes(c));
    for (let i = 0; i < 8 && rest.length; i++) if (!placed[i]) placed[i] = rest.shift()!;
    return placed.map((c) => (c ? { id: c.id, start: c.frame, end: c.loop_end_frame!, active: !!c.active } : null));
  })();
  const saveLoop = (i: number, start: number, end: number) => {
    const id = d?.asset_id; if (!id) return;
    api.addMemoryCue(id, start, end).then((c) => { setSlots((all) => { const l = [...(all[id] ?? Array(8).fill(null))]; l[i] = c.id; lsPut(LS_SLOTS, id, l); return { ...all, [id]: l }; }); reload(); }).catch(fail);
  };
  const activeIs = (s: Saved | null) => !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 2 && Math.abs(d.loop_end_s * sr - s.end) < 2;
  const toggleActive = (s: Saved) => {
    const id = d?.asset_id; if (!id) return;
    api.setCueActive(s.id, !s.active).then(() => { reload(); activeChanged(id); }).catch(fail);
  };
  // ACTIVE LOOP: the first active saved loop ahead of the playhead is armed in the engine (`loop_arm`), which engages it
  // sample-accurately when playback reaches its start; re-armed after it engages / exits, after seeks and flag changes.
  // Every library loop flagged active counts (also one flagged on another player or not placed on a pad).
  const nextActive = cues.filter((c) => c.active && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16 && c.frame > pos + 1)
    .map((c) => ({ start: c.frame, end: c.loop_end_frame! })).sort((a, b) => a.start - b.start)[0] ?? null;
  const armKey = nextActive ? `${nextActive.start}:${nextActive.end}` : "";
  const armed = useRef("");
  useEffect(() => {
    if (!has) { armed.current = ""; return; }
    if (armKey === armed.current && (!armKey || d?.loop_armed !== false)) return;
    armed.current = armKey;
    T(nextActive ? { action: "loop_arm", start: nextActive.start, end: nextActive.end } : { action: "loop_arm", start: 0, end: 0 });
  }, [armKey, has, d?.loop_armed]);
  const autoLoop = (b: number) => {
    if (!d) return;
    if (d.loop_active && Math.abs(loopBeats - b) < 0.01) { T({ action: "loop_exit" }); return; }
    T({ action: "loop", beats: b });
  };
  const moveLoop = (step: number) => {
    if (!d?.loop_active || !loopLen) return;
    const a = d.loop_start_s * sr + step * fpb;
    if (a >= 0 && a + loopLen < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + loopLen });
    flash(step > 0 ? "▶" : "◀");
  };
  const turnAuto = (x: number) => {
    const k = Math.max(0, Math.min(SIZES.length - 1, Math.round(x)));
    const step = k - auto;
    if (!step) return;
    if (sh()) { moveLoop(step); return; }
    setAuto(k); flash(beatsTxt(SIZES[k]));
    if (d?.loop_active && loopLen) {
      const a = d.loop_start_s * sr, len = loopLen * Math.pow(2, step);
      if (len > sr * 0.005 && a + len < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + len });
    }
  };
  const editDrag = useRef<{ a: number; s: number; e: number; sent: number } | null>(null);
  const editRef = useRef<SVGCircleElement>(null);
  const angle = (ev: React.PointerEvent) => { const b = editRef.current!.getBoundingClientRect(); return (Math.atan2(ev.clientY - (b.top + b.height / 2), ev.clientX - (b.left + b.width / 2)) * 180) / Math.PI; };
  const applyEdit = (s: number, e: number) => { if (e > s + 16 && s >= 0) T({ action: "loop_set", start: s, end: e }); };

  // ---- pads ----
  const setMode = (m: Mode) => {
    if (mode === "sliceloop" && m !== "sliceloop") T({ action: "loop_exit" });
    if ((m === "sliceloop" || m === "slicer") && d?.grid_valid && beats.length) {
      const ps = Math.floor(beatIdx(pos) / 8) * 8;
      setPhrase(ps);
      if (m === "sliceloop") T({ action: "loop_set", start: beatAt(ps), end: beatAt(ps + 8) });
    }
    setModeRaw(m); setBank(0); setArm(false); setPendIn(null);
  };
  const padSize = (i: number) => PADSIZES[i] * Math.pow(2, bank);
  const rollSize = (i: number) => ROLLS[i] * Math.pow(2, bank);
  const curIdx = beats.length ? beatIdx(pos) : 0;
  const ps = mode === "sliceloop" && phrase != null ? phrase : Math.floor(curIdx / 8) * 8;
  const playingSlice = d?.grid_valid && beats.length && curIdx >= ps && curIdx < ps + 8 ? curIdx - ps : null;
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
    if (arm) { if (s) toggleActive(s); setArm(false); return; }
    if (s) { if (activeIs(s)) T({ action: "loop_exit" }); else { T({ action: "loop_set", start: s.start, end: s.end }); T({ action: "seek", frame: s.start }); } return; }
    if (d.loop_active && loopLen) { saveLoop(i, d.loop_start_s * sr, d.loop_end_s * sr); return; }
    if (pendIn?.pad === i) {
      const end = snap(pos);
      if (end > pendIn.start + 16) { saveLoop(i, pendIn.start, end); T({ action: "loop_set", start: pendIn.start, end }); }
      setPendIn(null); return;
    }
    setPendIn({ pad: i, start: snap(pos) });
  };
  const rollDown = (i: number) => { if (!has || !d) return; owns.current.roll = !d.slip; if (!d.slip) T({ action: "slip", on: true }); T({ action: "loop", beats: rollSize(i) }); setRoll(i); };
  const rollUp = () => { if (roll == null) return; T({ action: "loop_exit" }); if (owns.current.roll) T({ action: "slip", on: false }); owns.current.roll = false; setRoll(null); };
  const sliceDown = (i: number) => {
    if (!has || !d || !beats.length) return;
    owns.current.slice = !d.slip;
    if (!d.slip) T({ action: "slip", on: true });
    const a = beatAt(ps + i), len = (beatAt(ps + i + 1) - a) * sliceRep;
    T({ action: "loop_set", start: a, end: a + len });
    setSlice(i);
  };
  const sliceUp = () => {
    if (slice == null || !d) return;
    if (mode === "sliceloop" && phrase != null) {
      const a = beatAt(phrase), Ln = beatAt(phrase + 8) - a;
      const sp = (d.slip_active ? d.slip_position_s : d.position_s) * sr;
      const p = a + ((((sp - a) % Ln) + Ln) % Ln);
      T({ action: "slip", on: false }); T({ action: "loop_set", start: a, end: a + Ln }); T({ action: "seek", frame: p });
      if (!owns.current.slice) T({ action: "slip", on: true });
    } else { T({ action: "loop_exit" }); if (owns.current.slice) T({ action: "slip", on: false }); }
    owns.current.slice = false; setSlice(null);
  };

  // ---- transport helpers ----
  const censorDown = () => {
    if (!has || !d) return;
    if (sh()) { T({ action: "reverse", on: !d.reverse }); used(); return; }
    if (d.reverse) { T({ action: "reverse", on: false }); return; }
    owns.current.censor = !d.slip;
    if (!d.slip) T({ action: "slip", on: true });
    T({ action: "reverse", on: true }); setCensor(true);
  };
  const censorUp = () => { if (!censor) return; T({ action: "reverse", on: false }); if (owns.current.censor) T({ action: "slip", on: false }); owns.current.censor = false; setCensor(false); };
  const searchDown = (dir: 1 | -1) => { search.current = true; T({ action: "scratch", touch: true, speed: 4 * dir }); used(); };
  const searchUp = () => { if (search.current) { search.current = false; T({ action: "scratch", touch: false, speed: 0 }); } };
  const skip = async (dir: 1 | -1) => {
    try {
      if (dir < 0 && d?.has_track && !d.playing && d.position_s > 0.5) { T({ action: "seek", frame: 0 }); return; }
      const list = await api.listTracks("");
      const ids = (list ?? []).filter((t) => !t.stem_of).map((t) => t.id);
      if (!ids.length) { notify?.("The Library is empty", "warn"); return; }
      const at0 = d?.asset_id ? ids.indexOf(d.asset_id) : -1;
      const k = at0 < 0 ? (dir > 0 ? 0 : ids.length - 1) : at0 + dir;
      if (k < 0 || k >= ids.length) { if (dir < 0) T({ action: "seek", frame: 0 }); return; }
      await api.loadDeck(dn, ids[k]);
    } catch (e) { fail(e); }
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const cueSkip = useRef(false);
  const keyHold = useRef<number | null>(null);
  const keyDid = useRef(false);
  const taps = useRef<number[]>([]);
  const grid = (op: GridOp) => { if (d?.asset_id && g?.id) api.correctGrid(d.asset_id, g.id, op).then(reload).catch(fail); };
  const warn = !!d?.playing && has && d.duration_s - d.position_s < 30;
  const camelot = detail?.summary?.camelot ?? null;

  // pad behaviour for the current mode
  const pad = (i: number): { p: KeyX; led: string; on: boolean; blink?: boolean; dim: number } => {
    switch (mode) {
      case "hotcue": { const c = hot[i]; return { led: PAD[i], on: !!c, dim: 0.35, p: { aria: c ? `Deck ${dn + 1} hot cue ${i + 1} (SHIFT: clear)` : `Deck ${dn + 1} set hot cue ${i + 1}`, disabled: !has, onDown: () => hotDown(i), onUp: hotUp } }; }
      case "mloop": {
        const s = mySaved[i];
        return { led: s?.active ? "#f2d22a" : "#3a7bf0", on: !!s, blink: pendIn?.pad === i || (arm && !!s), dim: 0.3,
          p: { aria: s ? `Deck ${dn + 1} saved loop ${i + 1}${s.active ? " (active)" : ""} (SHIFT: delete)` : `Deck ${dn + 1} save loop ${i + 1}`, disabled: !has,
            title: "Manual loop pad: press for loop in, again for loop out (or press during a loop to save it). Saved loops are stored with the track (memory loops).", onClick: (e: React.MouseEvent) => loopPad(i, sh(e)) } };
      }
      case "aloop": { const k = padSize(i); return { led: "#3a7bf0", on: !!d?.loop_active && Math.abs(loopBeats - k) < 0.01, dim: 0.4, p: { aria: `Deck ${dn + 1} auto loop ${beatsTxt(k)} beats`, disabled: !d?.grid_valid, onClick: () => autoLoop(k) } }; }
      case "roll": { const k = rollSize(i), trip = i % 2 === 1 && i < 6; return { led: trip ? "#a050f0" : "#3a7bf0", on: roll === i, dim: 0.4, p: { aria: `Deck ${dn + 1} roll ${rollTxt(k, i)} beats (hold)`, disabled: !d?.grid_valid, onDown: () => rollDown(i), onUp: rollUp } }; }
      case "slicer": case "sliceloop":
        return { led: mode === "slicer" ? "#22d47a" : "#1fd3cf", on: slice === i || playingSlice === i, dim: 0.25,
          p: { aria: `Deck ${dn + 1} slice ${i + 1} (hold)`, disabled: !d?.grid_valid || !beats.length, onDown: () => sliceDown(i), onUp: sliceUp } };
      default: return { led: "#f7862a", on: false, dim: 0.2, p: { aria: `Deck ${dn + 1} sample ${i + 1}`, ...dead("sampler — SUBMOTIF has no sample player") } };
    }
  };
  const modeKey = (cx: number, l: string, on: boolean, onClick: () => void, extra: KeyX = {}) =>
    key(P(cx - 23), 886, P(cx + 23), 902, l, { size: 2.4, aria: `Deck ${dn + 1} ${l} pad mode`, lit: on, color: "#0f2a5c", litText: "#5aa0ff", textColor: "#e2e2e2", onClick, ...extra });
  const p1 = side ? 2 : 1, p3 = side ? 4 : 3;
  const can34 = n >= 4 && !twoDeck;
  const JX = X(P(333)), JY = Y(696.5);

  return (
    <g>
      {/* AUTO LOOP encoder (turn: size, SHIFT + turn: move loop; press: loop on/off) */}
      {knob(P(157), 540, 15, { aria: `Deck ${dn + 1} auto loop size (SHIFT: loop move)`, value: auto, min: 0, max: SIZES.length - 1, def: SIZES.indexOf(4), onChange: turnAuto,
        format: (x) => `${beatsTxt(SIZES[Math.round(x)])} beats`, pointer: "none" })}
      {rkey(P(157), 540, 6.5, "", { aria: `Deck ${dn + 1} auto loop on/off`, fill: "url(#p4-cap)", ring: "#1a1a1c", disabled: !d?.grid_valid, lit: d?.loop_active, color: "#1d4a6a",
        onClick: () => { if (d?.loop_active) T({ action: "loop_exit" }); else { T({ action: "loop", beats: SIZES[auto] }); flash(beatsTxt(SIZES[auto])); } } })}
      {rkey(P(217), 541, 9.5, "SLIP", { size: 2.2, aria: `Deck ${dn + 1} slip`, disabled: !has, lit: d?.slip, blink: d?.slip_active, color: "#8a1c2a", litText: "#ffd0d6", onClick: () => T({ action: "slip", on: !d?.slip }) })}
      {rkey(P(460), 541, 10, "VINYL", { size: 2.2, textColor: "#2a7cff", aria: `Deck ${dn + 1} vinyl (platter scratch mode)`, lit: vinyl, color: "#0f3a8a", litText: "#9cc4ff", onClick: () => setVinyl((x) => !x) })}
      {key(P(498), 533, P(522), 549, "♪", { size: 3.6, textColor: "#4a8aff", aria: `Deck ${dn + 1} key lock (SHIFT: reset key; hold while playing: key sync)`, disabled: !has, lit: d?.keylock, blink: !!d?.keylock && ks !== 0, color: "#0f3a8a", litText: "#cfe0ff",
        onDown: () => { keyDid.current = false; if (sh()) { setKey(0); used(); flash(camelot ?? "KEY"); keyDid.current = true; return; }
          keyHold.current = window.setTimeout(() => { keyHold.current = null; if (d?.playing && syncSemis != null) { setKey(syncSemis); if (!d.keylock) T({ action: "keylock", on: true }); flash("KEY SYNC"); keyDid.current = true; } }, 600); },
        onUp: () => { if (keyHold.current) { window.clearTimeout(keyHold.current); keyHold.current = null; } if (!keyDid.current) T({ action: "keylock", on: !d?.keylock }); keyDid.current = true; } })}

      {key(P(132), 577, P(156), 591, "IN", { aria: edit === "in" ? `Deck ${dn + 1} loop in (commit edit)` : `Deck ${dn + 1} loop in`, disabled: !has, lit: (loopIn != null && !d?.loop_active) || edit === "in", blink: edit === "in", color: "#3a3d4a",
        onClick: () => { if (edit === "in") setEdit(null); else if (d?.loop_active && loopLen) setEdit("in"); else setLoopIn(snap(pos)); } })}
      {key(P(168), 577, P(192), 591, "OUT", { aria: edit === "out" ? `Deck ${dn + 1} loop out (commit edit)` : `Deck ${dn + 1} loop out`, disabled: !has || (loopIn == null && !d?.loop_active), lit: d?.loop_active || edit === "out", blink: edit === "out", color: "#3a3d4a",
        onClick: () => {
          if (!d) return;
          if (edit === "out") { setEdit(null); return; }
          if (loopIn != null) { const end = snap(pos); if (end > loopIn + 16) T({ action: "loop_set", start: loopIn, end }); setLoopIn(null); return; }
          if (d.loop_active && loopLen) setEdit("out");
        } })}
      {key(P(132), 619, P(162), 634, "CENSOR", { size: 2.2, textColor: "#2a6cff", aria: `Deck ${dn + 1} censor (hold; SHIFT: reverse)`, disabled: !has, lit: censor || d?.reverse, blink: !!d?.reverse && !censor, color: "#0f3a8a", litText: "#cfe0ff", onDown: censorDown, onUp: censorUp })}

      {/* DECK layer buttons */}
      {rkey(P(143.5), 677, 8.5, String(p1), { size: 3.4, textColor: dn === side ? TEAL : "#2a6a6a", aria: `Deck ${p1}`, lit: dn === side, color: "#0b3a3a", litText: TEAL, ringWidth: 0.5,
        onClick: () => { if (dn !== side) { setDn(side); flash(`DECK ${p1}`); } } })}
      {rkey(P(143.5), 715, 8.5, String(p3), { size: 3.4, textColor: dn === side + 2 ? AMBER : "#6a4a2a", aria: `Deck ${p3} (SHIFT: two-/four-deck operation)`, lit: dn === side + 2, color: "#4a2e10", litText: AMBER, ringWidth: 0.5,
        ...(n < 4 ? dead("the Booth is in two-deck setup") : {
          title: twoDeck ? "Two-deck operation (SHIFT + DECK 3/4: back to four decks)" : undefined,
          onClick: (e: React.MouseEvent) => { if (sh(e)) { setTwoDeck(!twoDeck); used(); if (!twoDeck && dn >= 2) setDn(side); return; } if (can34 && dn !== side + 2) { setDn(side + 2); flash(`DECK ${p3}`); } } }) })}

      {/* TRACK SKIP / BEAT JUMP */}
      {rkey(P(141), 797, 11, "|◀◀", { size: 2.8, aria: `Deck ${dn + 1} previous track (SHIFT: search back)`, onDown: () => (sh() ? (has && searchDown(-1)) : skip(-1)), onUp: searchUp })}
      {rkey(P(181), 797, 11, "▶▶|", { size: 2.8, aria: `Deck ${dn + 1} next track (SHIFT: search forward)`, onDown: () => (sh() ? (has && searchDown(1)) : skip(1)), onUp: searchUp })}
      {rkey(P(141), 842, 11, "↶", { size: 4.6, aria: `Deck ${dn + 1} beat jump back ${beatsTxt(jump)} (SHIFT: smaller jump)`, disabled: !d?.grid_valid && !shift,
        onClick: (e: React.MouseEvent) => { if (sh(e)) { const j = JUMPS[Math.max(0, JUMPS.indexOf(jump) - 1)]; setJump(j); flash(beatsTxt(j)); used(); } else T({ action: "beat_jump", beats: -jump }); } })}
      {rkey(P(181), 842, 11, "↷", { size: 4.6, aria: `Deck ${dn + 1} beat jump forward ${beatsTxt(jump)} (SHIFT: larger jump)`, disabled: !d?.grid_valid && !shift,
        onClick: (e: React.MouseEvent) => { if (sh(e)) { const j = JUMPS[Math.min(JUMPS.length - 1, JUMPS.indexOf(jump) + 1)]; setJump(j); flash(beatsTxt(j)); used(); } else T({ action: "beat_jump", beats: jump }); } })}

      {/* SYNC, CUE, PLAY */}
      {key(P(136), 888, P(188), 905, "SYNC", { size: 2.6, textColor: "#2a6cff", aria: `Deck ${dn + 1} sync (SHIFT: sync off)`, disabled: !has, lit: d?.sync, color: "#0f3a8a", litText: "#cfe0ff",
        onClick: (e: React.MouseEvent) => { if (sh(e)) { T({ action: "sync", on: false }); used(); } else T({ action: "sync", on: !d?.sync }); } })}
      {key(P(136), 927, P(187), 978, "CUE", { size: 4, aria: `Deck ${dn + 1} cue (SHIFT: set cue)`, disabled: !has, fill: "url(#p4-pad)", color: "#3a3a3d", ring: atCue ? "#f2f2f2" : "#6a6a6a", ringWidth: 0.7, blink: atCue && !d?.playing,
        onDown: () => { if (sh()) { cueSkip.current = true; T({ action: "set_cue", frame: snap(pos) }); used(); } else T({ action: "cue_down" }); },
        onUp: () => { if (cueSkip.current) cueSkip.current = false; else T({ action: "cue_up" }); } })}
      {key(P(136), 984, P(187), 1036, "▶/❚❚", { size: 3.8, textColor: GREEN, aria: d?.playing ? `Deck ${dn + 1} pause` : `Deck ${dn + 1} play (SHIFT: stutter from cue)`, disabled: !has, fill: "url(#p4-pad)", ring: d?.playing ? GREEN : "#2a8a64", ringWidth: 0.8, color: "#103d26", litText: "#7dffb8",
        lit: d?.playing, blink: has && !d?.playing, onClick: (e: React.MouseEvent) => {
          if (!d) return;
          if (sh(e)) { T({ action: "seek", frame: d.cue_s * sr }); T({ action: "play", quantize: false }); used(); return; }
          T(d.playing ? { action: "pause" } : { action: "play", quantize });
        } })}

      {/* platter: SJog handles touch (top = scratch in VINYL, side = bend); the platter display is drawn above */}
      <g onPointerDown={() => has && setTouch(true)} onPointerUp={() => setTouch(false)} onPointerCancel={() => setTouch(false)}>
        <SJog cx={JX} cy={JY} r={L(128)} innerR={L(61)} n={dn} d={d} tr={tr} vinyl={vinyl} color={color} />
      </g>
      <JogFace cx={JX} cy={JY} d={d} msg={msg ?? (edit ? `EDIT ${edit.toUpperCase()}` : null)} touch={touch} warn={warn} deckNo={dn + 1} color={color} />
      {edit && (
        <circle ref={editRef} cx={JX} cy={JY} r={L(128)} fill="transparent" role="slider" tabIndex={0} aria-label={`Deck ${dn + 1} loop ${edit} edit (turn the platter)`}
          aria-valuenow={Number(((edit === "in" ? d?.loop_start_s : d?.loop_end_s) ?? 0).toFixed(3))} style={{ cursor: "grab", touchAction: "none" }}
          onPointerDown={(e) => { if (!d) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } editDrag.current = { a: angle(e), s: d.loop_start_s * sr, e: d.loop_end_s * sr, sent: 0 }; }}
          onPointerMove={(e) => {
            const st = editDrag.current; if (!st) return;
            let da = angle(e) - st.a; if (da > 180) da -= 360; if (da < -180) da += 360;
            st.a += da; const df = (da / 90) * fpb;
            if (edit === "in") st.s += df; else st.e += df;
            const now = performance.now(); if (now - st.sent > 30) { st.sent = now; applyEdit(st.s, st.e); }
          }}
          onPointerUp={() => { const st = editDrag.current; if (st) applyEdit(st.s, st.e); editDrag.current = null; }}
          onKeyDown={(e) => { if (!d || !loopLen) return; if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const fr = (e.key === "ArrowRight" ? 1 : -1) * fpb / 16; const s = d.loop_start_s * sr, en = d.loop_end_s * sr; applyEdit(edit === "in" ? s + fr : s, edit === "out" ? en + fr : en); e.preventDefault(); } if (e.key === "Enter") setEdit(null); }} />
      )}

      {/* pitch fader with takeover LEDs, PITCH BEND −/+ (SHIFT: range) */}
      <path d={`M${X(P(489))} ${Y(572)}l-1.6 2.8h3.2z`} fill={takeover === "up" ? "#40ea9d" : "#1d4a35"} filter={takeover === "up" ? "url(#p4-led)" : undefined} style={{ pointerEvents: "none" }} />
      <path d={`M${X(P(489))} ${Y(818)}l-1.6 -2.8h3.2z`} fill={takeover === "down" ? "#40ea9d" : "#1d4a35"} filter={takeover === "down" ? "url(#p4-led)" : undefined} style={{ pointerEvents: "none" }} />
      <SFader x={X(P(519))} y={Y(588)} w={L(4)} h={L(200)} aria={`Deck ${dn + 1} pitch`} value={fn * range} min={-range} max={range} def={0} invert centerDetent
        onChange={has && (!d?.sync || d?.is_master) ? moveFader : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent${takeover ? " (takeover: move to the deck's pitch)" : ""}`}
        capw={L(36)} caph={L(22)} tickSide="none" capFill="url(#p4-fcap)" capLine="#f2f2f4" slotFill="#020202" />
      {rkey(P(504), 842, 9, "−", { size: 3.8, aria: `Deck ${dn + 1} pitch bend down (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.max(0, RANGES.indexOf(range) - 1)]); used(); } else T({ action: "nudge", amount: -0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}
      {rkey(P(536), 842, 9, "+", { size: 3.8, aria: `Deck ${dn + 1} pitch bend up (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.min(RANGES.length - 1, RANGES.indexOf(range) + 1)]); used(); } else T({ action: "nudge", amount: 0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}

      {/* pad modes, SHIFT, beat grid, parameter */}
      {modeKey(246, "HOT CUE", mode === "hotcue", () => { if (mode === "hotcue") flash("NO STEMS"); setMode("hotcue"); },
        { title: "HOT CUE (a second press enters Stems mode only for stem-enabled tracks: SUBMOTIF decks have no per-deck stem mute)" })}
      {modeKey(304, "LOOP", mode === "mloop" || mode === "aloop", () => setMode(mode === "mloop" ? "aloop" : "mloop"), { aria: `Deck ${dn + 1} loop pad mode (${mode === "aloop" ? "auto" : "manual"})`, blink: mode === "aloop" })}
      {modeKey(362, "ROLL", mode === "roll" || mode === "sampler", () => { if (sh() || mode === "roll") { setMode("sampler"); used(); } else setMode("roll"); }, { aria: `Deck ${dn + 1} roll pad mode (again or SHIFT: sampler)`, blink: mode === "sampler" })}
      {modeKey(420, "SLICER", mode === "slicer" || mode === "sliceloop", () => setMode(mode === "slicer" ? "sliceloop" : "slicer"), { aria: `Deck ${dn + 1} slicer pad mode${mode === "sliceloop" ? " (loop)" : ""}`, blink: mode === "sliceloop" })}
      <rect x={X(P(475))} y={Y(884)} width={L(61)} height={L(20)} rx={1.4} fill="none" stroke="#e8e8e8" strokeWidth={0.6} style={{ pointerEvents: "none" }} />
      {key(P(479), 888, P(532), 900, "SHIFT", { size: 2.6, aria: `Deck ${dn + 1} side shift (latching)`, fill: "#1a1a1c", ring: "#d6d6d8", ringWidth: 0.4, lit: shift, color: "#d6d6d8", litText: "#111",
        title: "SHIFT (latching: press, then the shifted function; Shift on the keyboard also works)", onClick: () => setShift(!shift) })}
      {key(P(479), 937, P(534), 951, "▪EDIT GRID", { size: 2.3, textColor: "#2a6cff", aria: `Deck ${dn + 1} edit grid (SHIFT: reset grid / adjust cue & loop points)`, disabled: !has, lit: page === "grid" || page === "adjust", color: "#0f3a8a", litText: "#cfe0ff",
        onClick: (e: React.MouseEvent) => {
          if (sh(e)) { used(); if (page === "grid") { if (d?.asset_id) api.reanalyze(d.asset_id).then(() => { reload(); notify?.("Beat grid reset (re-analysed)", "ok"); }).catch(fail); } else setPage(page === "adjust" ? null : "adjust"); return; }
          setPage(page === "grid" ? null : "grid");
        } })}
      {key(P(477), 976, P(499), 991, "|<", { size: 2.8, textColor: "#2a6cff", aria: `Deck ${dn + 1} grid marker back (SHIFT: halve BPM)`, disabled: page !== "grid",
        onClick: (e: React.MouseEvent) => { if (sh(e)) { grid({ op: "halve" }); used(); } else grid({ op: "shift", frames: -Math.round(fpb) }); } })}
      {key(P(512), 976, P(534), 991, ">|", { size: 2.8, textColor: "#2a6cff", aria: `Deck ${dn + 1} grid marker forward (SHIFT: double BPM)`, disabled: page !== "grid",
        onClick: (e: React.MouseEvent) => { if (sh(e)) { grid({ op: "double" }); used(); } else grid({ op: "shift", frames: Math.round(fpb) }); } })}
      {key(P(477), 1014, P(499), 1029, "◀", { size: 3, ...(mode === "mloop" ? { aria: `Deck ${dn + 1} parameter left (then a saved-loop pad: active loop on/off)`, lit: arm, color: "#4a4a20", onClick: () => setArm((a) => !a) }
        : mode === "aloop" || mode === "roll" ? { aria: `Deck ${dn + 1} parameter left (halve pad sizes; SHIFT in auto loop: move loop back)`, disabled: bank <= -2 && !(mode === "aloop" && d?.loop_active),
          onClick: (e: React.MouseEvent) => { if (mode === "aloop" && sh(e) && d?.loop_active) { moveLoop(-1); used(); } else setBank((b) => Math.max(-2, b - 1)); } }
        : mode === "slicer" || mode === "sliceloop" ? { aria: `Deck ${dn + 1} parameter left (shorter slice, now ${beatsTxt(sliceRep)})`, disabled: sliceRep <= 1 / 8, onClick: () => setSliceRep((r) => r / 2) }
        : { aria: `Deck ${dn + 1} parameter left`, disabled: true, title: "PARAMETER ◀ has no function in this pad mode (user guide)" }) })}
      {key(P(512), 1014, P(534), 1029, "▶", { size: 3, ...(mode === "aloop" || mode === "roll" ? { aria: `Deck ${dn + 1} parameter right (double pad sizes; SHIFT in auto loop: move loop forward)`, disabled: bank >= 2 && !(mode === "aloop" && d?.loop_active),
          onClick: (e: React.MouseEvent) => { if (mode === "aloop" && sh(e) && d?.loop_active) { moveLoop(1); used(); } else setBank((b) => Math.min(2, b + 1)); } }
        : mode === "slicer" || mode === "sliceloop" ? { aria: `Deck ${dn + 1} parameter right (longer slice, now ${beatsTxt(sliceRep)})`, disabled: sliceRep >= 1, onClick: () => setSliceRep((r) => r * 2) }
        : { aria: `Deck ${dn + 1} parameter right`, disabled: true, title: "PARAMETER ▶ has no function in this pad mode (user guide)" }) })}

      {/* performance pads (4 × 2) */}
      {Array.from({ length: 8 }, (_, i) => {
        const x0 = [224, 282, 340, 397][i % 4], y0 = i < 4 ? 924 : 983;
        const { p, led, on, blink, dim } = pad(i);
        return (
          <g key={i}>
            <SPush x={X(P(x0))} y={Y(y0)} w={L(46)} h={L(47)} rx={1.2} label="" fill="url(#p4-pad)" ring="#060607" ringWidth={0.6} color="#2c2c2f" lit={false} {...p} />
            <rect x={X(P(x0 + 9))} y={Y(y0 + 7)} width={L(28)} height={1.1} rx={0.5} fill={led} opacity={on ? 1 : dim} filter={on ? "url(#p4-led)" : undefined}
              style={{ pointerEvents: "none", animation: blink ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }} />
          </g>
        );
      })}

      {/* screen overlays for this deck: beat grid edit and cue / loop point adjust */}
      {page && has && (
        <SScreen x={X(side ? 795 : 592)} y={Y(398)} w={L(200)} h={L(68)}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.4, height: "100%", boxSizing: "border-box", background: "#16181bf2", padding: "1px 2px", border: `0.4px solid ${color}`, borderRadius: 0.8, fontSize: 2.9, color: "#e8eaec" }}>
            {page === "grid" ? <>
              <b style={{ width: "100%", fontSize: 3.2 }}>BEAT GRID EDIT · DECK {dn + 1} {g?.status === "confirmed" ? "🔒" : ""}</b>
              {scrBtn("DOWNBEAT ◀", () => grid({ op: "shift", frames: -Math.round(fpb) }), "Downbeat left")}
              {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(fpb) }), "Downbeat right")}
              {scrBtn("SHIFT ◀", () => grid({ op: "shift", frames: -Math.round(sr * 0.005) }), "Shift grid left")}
              {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(sr * 0.005) }), "Shift grid right")}
              {scrBtn("ANCHOR", () => { if (beats.length) grid({ op: "shift", frames: Math.round(pos - beatAt(beatIdx(pos + fpb / 2))) }); }, "Insert anchor at the playhead")}
              {scrBtn("BPM −", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm - 0.05) * 100) / 100 }), "Decrease BPM")}
              <span style={{ fontSize: 3.4 }}>{g?.bpm ? g.bpm.toFixed(2) : "—"}</span>
              {scrBtn("BPM +", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm + 0.05) * 100) / 100 }), "Increase BPM")}
              {scrBtn("/2", () => grid({ op: "halve" }), "Halve BPM")}
              {scrBtn("2X", () => grid({ op: "double" }), "Double BPM")}
              {scrBtn("TAP", () => {
                const now = performance.now(); taps.current = [...taps.current.filter((t) => now - t < 3000), now];
                if (taps.current.length >= 4) { const iv = (taps.current[taps.current.length - 1] - taps.current[0]) / (taps.current.length - 1); grid({ op: "set_bpm", bpm: Math.round((60000 / iv) * 100) / 100 }); }
              }, "Tap tempo")}
              {scrBtn("LOCK", () => grid({ op: "confirm" }), "Lock beat grid")}
              {scrBtn("✕", () => setPage(null), "Close beat grid edit")}
            </> : <>
              <b style={{ width: "100%", fontSize: 3.2 }}>CUE / LOOP ADJUST · DECK {dn + 1}</b>
              {scrBtn("CUE ◀", () => d && T({ action: "set_cue", frame: Math.max(0, d.cue_s * sr - fpb / 32) }), "Move cue point left")}
              {scrBtn("CUE ▶", () => d && T({ action: "set_cue", frame: d.cue_s * sr + fpb / 32 }), "Move cue point right")}
              {scrBtn("IN ◀", () => d && loopLen && applyEdit(d.loop_start_s * sr - fpb / 32, d.loop_end_s * sr), "Move loop in left")}
              {scrBtn("IN ▶", () => d && loopLen && applyEdit(d.loop_start_s * sr + fpb / 32, d.loop_end_s * sr), "Move loop in right")}
              {scrBtn("OUT ◀", () => d && loopLen && applyEdit(d.loop_start_s * sr, d.loop_end_s * sr - fpb / 32), "Move loop out left")}
              {scrBtn("OUT ▶", () => d && loopLen && applyEdit(d.loop_start_s * sr, d.loop_end_s * sr + fpb / 32), "Move loop out right")}
              {scrBtn("✕", () => setPage(null), "Close cue and loop adjust")}
            </>}
          </div>
        </SScreen>
      )}
    </g>
  );
}

// ---- mixer pieces ----
function XfSwitch({ x, y, value, onPick, ch, live }: { x: number; y: number; value: number; onPick: (v: number) => void; ch: number; live: boolean }) {
  const pos = value === 1 ? -1 : value === 2 ? 1 : 0;
  const opts: [number, string, number][] = [[1, "L", -1], [0, "THRU", 0], [2, "R", 1]];
  return (
    <g role="radiogroup" aria-label={`Channel ${ch + 1} crossfader assign`}>
      <rect x={X(x - 11)} y={Y(y - 6)} width={L(22)} height={L(12)} rx={0.6} fill="#0a0a0a" stroke="#4a4a4a" strokeWidth={0.4} />
      <rect x={X(x - 3 + pos * 6.5)} y={Y(y - 5)} width={L(6)} height={L(10)} rx={0.4} fill="#d8d8d8" style={{ pointerEvents: "none" }} />
      {opts.map(([v, l, k]) => (
        <rect key={v} x={X(x - 11 + (k + 1) * 7.33)} y={Y(y - 6)} width={L(7.33)} height={L(12)} fill="transparent" role="radio" aria-checked={value === v} aria-label={`Channel ${ch + 1} crossfader assign ${l}`}
          tabIndex={live ? 0 : -1} aria-disabled={!live} style={{ cursor: live ? "pointer" : "default" }}
          onClick={() => live && onPick(v)} onKeyDown={(e) => { if (live && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPick(v); } }}>
          <title>{live ? `Crossfader assign: ${l}` : NA("channel not in use")}</title>
        </rect>
      ))}
    </g>
  );
}

/** FX OLED read-out (128 × 32 px display) in the strip above the FX knobs. */
function Oled({ xs, type, pname, pval, freq, beats }: { xs: number[]; type: string; pname: string; pval: number; freq: number; beats: string }) {
  const bar = (x: number, v: number, centre = false) => {
    const w = L(44), x0 = X(x) - w / 2, y0 = Y(399), h = 1.4;
    return <g>
      <rect x={x0} y={y0} width={w} height={h} fill="none" stroke="#e8e8e8" strokeWidth={0.25} />
      {centre ? <rect x={Math.min(x0 + w / 2, x0 + w / 2 + (v * w) / 2)} y={y0} width={Math.max(0.4, Math.abs((v * w) / 2))} height={h} fill="#e8e8e8" />
        : <rect x={x0} y={y0} width={Math.max(0, Math.min(1, v)) * w} height={h} fill="#e8e8e8" />}
    </g>;
  };
  return (
    <g style={{ pointerEvents: "none" }} fontWeight={700} fill="#f2f2f2">
      <text x={X(xs[0])} y={Y(398)} fontSize={2.4} textAnchor="middle">{type}</text>
      <text x={X(xs[1])} y={Y(395)} fontSize={2.1} textAnchor="middle">{pname}</text>{bar(xs[1], pval)}
      <text x={X(xs[2])} y={Y(395)} fontSize={2.1} textAnchor="middle">FREQUENCY</text>{bar(xs[2], freq, true)}
      <text x={X(xs[3])} y={Y(395)} fontSize={2.1} textAnchor="middle">{beats}</text>{bar(xs[3], 1)}
    </g>
  );
}

export function Prime4Unit({ n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const live = (c: number) => c < n;
  const [focus, setFocus] = useState<[number, number]>([0, 1]);
  const [shift, setShiftArr] = useState<[boolean, boolean]>([false, false]);
  const anyShift = shift[0] || shift[1];
  const clearShift = () => setShiftArr([false, false]);
  const [twoDeck, setTwoDeck] = useState(false);
  const [quantize, setQuantize] = useState(true);
  const [view, setView] = useState<"perf" | "lib" | "cc">("perf");
  const [ranges, setRanges] = useState([8, 8, 8, 8]);
  const [keyShift, setKeyShift] = useState<Record<number, number>>({});
  const [modes, setModes] = useState(["HOT CUE", "HOT CUE"]);
  const [keyPage, setKeyPage] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<string, TrackDetail | null>>({});
  const reload = (id: string | null | undefined) => { if (id) api.trackDetail(id).then((x) => setDetails((m) => ({ ...m, [id]: x }))).catch(() => setDetails((m) => ({ ...m, [id]: null }))); };
  const ids = decks.map((d) => d?.asset_id ?? "").join("|");
  useEffect(() => { for (const d of decks) if (d?.asset_id && !(d.asset_id in details)) reload(d.asset_id); }, [ids]);
  // ACTIVE LOOP flags: migrate the old localStorage set once per loaded track; reload when any unit changes a flag
  useEffect(() => { for (const [id, x] of Object.entries(details)) if (x?.cues) migrateActive(id, x.cues, () => reload(id)); }, [details]);
  useEffect(() => {
    const on = (e: Event) => { const id = (e as CustomEvent).detail; if (typeof id === "string" && decksRef.current.some((d) => d?.asset_id === id)) reload(id); };
    window.addEventListener(ACTIVE_EVT, on); return () => window.removeEventListener(ACTIVE_EVT, on);
  }, []);
  const det = (dk: number) => (decks[dk]?.asset_id ? details[decks[dk]!.asset_id!] ?? null : null);
  const decksRef = useRef(decks); decksRef.current = decks;
  const setKey = (dk: number, s: number) => { const x = Math.max(-12, Math.min(12, Math.round(s))); setKeyShift((k) => ({ ...k, [dk]: x })); api.setControl("key_shift", dk, x).catch(fail); };
  const syncSemisFor = (dk: number) => { const m = decks.findIndex((d, i) => i !== dk && !!d?.is_master && !!d?.has_track); return m < 0 ? null : keySyncSemis(det(dk)?.summary?.camelot, det(m)?.summary?.camelot); };
  useEffect(() => { if (n < 4) setFocus(([a, b]) => [a % 2 === 0 ? 0 : a, b === 3 ? 1 : b]); }, [n]);

  // ---- library browsing (BROWSE knob, LOAD, BACK / FWD, VIEW) ----
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const [pickDeck, setPickDeck] = useState<number | null>(null);
  const loadLib = () => api.listTracks("").then((l) => setLib((l ?? []).filter((x) => !x.stem_of))).catch(fail);
  useEffect(() => { if (view === "lib") loadLib(); }, [view]);
  const selected = lib[Math.min(sel, lib.length - 1)];
  const loadTo = (dk: number) => { if (!selected) { notify?.("Select a track with the Browse knob", "warn"); return; } api.loadDeck(dk, selected.id).catch(fail); };
  const loadTimer = useRef<number | null>(null);
  const loadKey = (side: 0 | 1) => {
    const dk = focus[side], other = focus[1 - side];
    if (anyShift) { clearShift(); api.unloadDeck(dk).then(() => notify?.(`Deck ${dk + 1} unloaded`, "ok")).catch(fail); return; }
    if (loadTimer.current) { // double press: instant double from the focused deck on the other side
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
      let c = cs.find((x) => x.name === "Prepare");
      const id = c ? c.id : await api.createCrate("Prepare");
      const members = c?.members ?? [];
      if (!members.includes(selected.id)) await api.setCrateMembers(id, [...members, selected.id]);
      notify?.(`Added “${selected.title}” to Prepare`, "ok");
    } catch (e) { fail(e); }
  };
  const viewHold = useRef<number | null>(null);
  const viewDid = useRef(false);
  const viewLast = useRef(0);

  // ---- FX 1 / FX 2 (engine beat-FX units 0 / 1) ----
  const [fxFreq, setFxFreq] = useState([0, 0]);
  const fxS = (u: number) => {
    const ti = fxIdx(v("beat_fx_type", u, 1), v("beat_fx_freeze", u, 0), v("beat_fx_polarity", u, 0));
    const [name, code, kind, variant] = FX1[ti];
    const time = v("beat_fx_time", u, 1);
    const hold = variant === 1;
    const par = hold ? undefined : FX1PAR[code];
    return { ti, name, code, kind, time, par, hold, speed: code === 25, pval: v(fx1PId(code), u, -1), on: v("beat_fx_on", u, 0) > 0.5, target: v("beat_fx_target", u, 64),
      amt: holdAmt(v("beat_fx_depth", u, 0.5), v("beat_fx_param", u, -1)),
      beatIdx: FXBEATS.reduce((b, x, i) => (Math.abs(x - time) < Math.abs(FXBEATS[b] - time) ? i : b), 0),
      bb: Math.max(0, BB_PATTERNS.findIndex((p) => bbMask(p) === v("beat_fx_pattern", u, 4369))) };
  };
  const fxDef = (k: Kind) => (k === "size" ? 0.5 : k === "pitch" ? 0 : 1);
  const pickFx = (u: number, i: number) => {
    const [, code, k, variant] = FX1[i], cur = fxS(u);
    set("beat_fx_type", u, code); set("beat_fx_param", u, -1); set("beat_fx_rate", u, -1);
    set("beat_fx_freeze", u, variant === 1 ? 1 : 0); set("beat_fx_polarity", u, variant === 2 ? 1 : 0);
    if (code === 31) set("beat_fx_pattern", u, bbMask(BB_PATTERNS[0]));
    if (k !== cur.kind) set("beat_fx_time", u, fxDef(k));
  };
  const holdSet = (u: number, a: number) => { set("beat_fx_depth", u, Math.min(1, 2 * a)); set("beat_fx_param", u, Math.max(0, 2 * a - 1)); };
  const stepFx = (u: number, st: number) => set("beat_fx_time", u, FXBEATS[Math.max(0, Math.min(FXBEATS.length - 1, fxS(u).beatIdx + st))]);
  const setFreq = (u: number, x: number) => { setFxFreq((a) => a.map((y, i) => (i === u ? x : y))); set("beat_fx_bands", u, freqBands(x)); };

  // ---- Sweep FX ----
  const [sweep, setSweep] = useState<number | null>(0); // index into SWEEP, null = off
  const [sk, setSk] = useState(() => [0, 1, 2, 3].map((c) => v("color", c, 0)));
  const pickSweep = (i: number) => {
    const next = sweep === i ? null : i;
    setSweep(next);
    if (next != null) set("color_fx", 0, SWEEP[next][1]);
    [0, 1, 2, 3].forEach((c) => live(c) && set("color", c, next == null ? 0 : sk[c]));
  };
  // the unit's own state on first use: Sweep FX = FILTER, nothing on the send bus (the FX units are beat-FX units)
  useEffect(() => { set("color_fx", 0, 0); [0, 1, 2, 3].forEach((c) => live(c) && set("send", c, 0)); }, []);
  const turnSweep = (c: number, x: number) => { setSk((s) => s.map((y, i) => (i === c ? x : y))); if (sweep != null) set("color", c, x); };

  const sideProps = (side: 0 | 1) => ({
    side, n, dn: focus[side], decks, tr, colors, quantize,
    setDn: (dk: number) => setFocus((fc) => (side ? [fc[0], dk] : [dk, fc[1]]) as [number, number]),
    shift: shift[side], setShift: (b: boolean) => setShiftArr((s) => (side ? [s[0], b] : [b, s[1]]) as [boolean, boolean]),
    detail: det(focus[side]), reload: () => reload(decks[focus[side]]?.asset_id),
    range: ranges[focus[side]], setRange: (r: number) => setRanges((rs) => rs.map((x, i) => (i === focus[side] ? r : x))),
    ks: keyShift[focus[side]] ?? 0, setKey: (s: number) => setKey(focus[side], s), syncSemis: syncSemisFor(focus[side]),
    twoDeck, setTwoDeck, onMode: (m: string) => setModes((ms) => (side ? [ms[0], m] : [m, ms[1]])),
  });

  // ---- touch screen ----
  const header = (dk: number) => {
    const d = decks[dk], dt = det(dk), has = !!d?.has_track, focused = focus[0] === dk || focus[1] === dk, ks = keyShift[dk] ?? 0;
    const pitch = d ? (d.rate - 1) * 100 : 0;
    const keyNow = camShift(dt?.summary?.camelot, ks);
    if (!live(dk)) return <div key={dk} style={{ flex: 1, background: "#0d0e10", borderTop: "0.5px solid #222", opacity: 0.4, fontSize: 3, padding: 1 }}>Deck {dk + 1} — not in use (two-deck setup)</div>;
    return (
      <div key={dk} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", gap: 0.6, background: "#16181b", borderTop: `0.6px solid ${focused ? "#2a7cff" : "#2a2d31"}`, padding: "0.8px 1.2px", boxSizing: "border-box" }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(dk, id).catch(fail); }}>
        <div style={{ display: "flex", alignItems: "center", gap: 1.6, fontSize: 3.4 }}>
          <span style={{ minWidth: 4.4, textAlign: "center", background: colors[dk], color: "#000", fontWeight: 700, borderRadius: 0.4, fontSize: 3 }}>{dk + 1}</span>
          <b style={{ flex: 1, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: has ? "#f2f2f2" : "#8a8f94" }}>{d?.title ?? "No track loaded"}</b>
          {d?.loop_active && <span style={{ color: GREEN, fontSize: 2.8 }}>⟲ {beatsTxt(Math.round(((d.loop_end_s - d.loop_start_s) * (d.bpm || 120)) / 60 * 32) / 32)}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 3, color: "#c3c6ca" }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 0.3, fontSize: 1.9, fontWeight: 700 }}>
            <i style={{ ...flag, fontStyle: "normal", background: d?.sync ? "#22a85a" : "#2a2d31" }}>SYNC</i>
            <i style={{ ...flag, fontStyle: "normal", background: d?.is_master ? "#2a5ad8" : "#2a2d31" }}>LEAD</i>
          </span>
          <span>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}%`}</span>
          <span>±{ranges[dk]}</span>
          <button type="button" style={{ ...sbtn, color: ks ? "#ffd166" : "#3aa0ff", textDecoration: "underline" }} aria-label={`Deck ${dk + 1} key ${keyNow ?? "unknown"} (tap to change)`}
            onClick={() => (d?.keylock ? setKeyPage(dk) : notify?.("Turn on KEY LOCK to change the key", "warn"))}>{keyNow ?? "—"}{ks ? ` ${ks > 0 ? "+" : ""}${ks}` : ""}</button>
          <span>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</span>
          {d?.keylock && <b style={{ color: GREEN }}>♪</b>}
          {d?.slip && <span style={{ ...flag, background: d.slip_active ? "#f0465a" : "#5a2028" }}>SLIP</span>}
          {d?.reverse && <span style={{ ...flag, background: "#f7862a" }}>REV</span>}
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 3.6, color: has && d!.duration_s - d!.position_s < 30 ? "#ff4a5a" : "#f2f2f2" }}>{has ? `-${rem(d!.duration_s - d!.position_s)}` : "--:--.-"}</span>
        </div>
        <Waveform label={`Deck ${dk + 1} overview`} placeholder={has ? undefined : " "} wf={dt?.waveform ?? null} height={n >= 4 ? 7 : 12} resolution={4}
          frames={dt?.frames ?? undefined} position={d?.position_frames ?? 0} cues={dt?.cues} onSeek={(fr) => tr(dk, { action: "seek", frame: fr })} />
      </div>
    );
  };
  const cueStrip = (dk: number) => {
    const cues = det(dk)?.cues ?? [];
    return (
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.6, fontSize: 2.3, color: "#c3c6ca" }}>
        {Array.from({ length: 8 }, (_, i) => { const c = cues.find((x) => x.hotcue_slot === i); return (
          <span key={i} style={{ textAlign: "center", background: "#1d2024", borderBottom: `0.6px solid ${c ? PAD[i] : "#2c3034"}`, lineHeight: "3px", whiteSpace: "nowrap", overflow: "hidden" }}>{c?.label ?? `Cue ${i + 1}`}</span>
        ); })}
      </div>
    );
  };
  const keyDeck = keyPage != null ? decks[keyPage] : undefined;
  const perfView = (
    <>
      <div style={{ display: "flex", gap: 1, height: n >= 4 ? 40 : 24, flexShrink: 0 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.8 }}>{header(0)}{n >= 4 && header(2)}</div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.8 }}>{header(1)}{n >= 4 && header(3)}</div>
      </div>
      <div style={{ display: "flex", gap: 1, height: 7, flexShrink: 0 }}>{cueStrip(focus[0])}{cueStrip(focus[1])}</div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.6, minHeight: 0 }}>
        {(n >= 4 ? [2, 0, 1, 3] : [0, 1]).map((dk) => {
          const d = decks[dk], dt = det(dk), sr = dt?.sample_rate ?? 44100, pos = d?.position_frames ?? 0, fpb = dt?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
          return (
            <div key={dk} style={{ flex: 1, display: "flex", gap: 0.8, minHeight: 0 }}>
              <span style={{ width: 4.4, display: "flex", alignItems: "center", justifyContent: "center", background: "#202326", borderLeft: `0.8px solid ${colors[dk]}`, fontSize: 3.2 }}>{dk + 1}</span>
              <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                <Waveform label={`Deck ${dk + 1} waveform`} placeholder={d?.has_track ? undefined : " "} wf={dt?.waveform ?? null} height={n >= 4 ? 13 : 30} resolution={4} beats={dt?.grid?.beats}
                  beatInBar={dt?.grid?.beat_in_bar} cues={dt?.cues} frames={dt?.frames ?? undefined} position={pos} view={[pos - fpb * 8, pos + fpb * 8]} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
  const rowsShown = 16;
  const top = Math.max(0, Math.min(sel - 6, lib.length - rowsShown));
  const libView = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
      <div style={{ display: "grid", gridTemplateColumns: "6mm 1fr 0.7fr 12mm 10mm 13mm", gap: 1, fontSize: 2.6, color: "#8a8f94", borderBottom: "0.3px solid #333", paddingBottom: 0.6 }}>
        <span>#</span><span>TITLE</span><span>ARTIST</span><span>BPM</span><span>KEY</span><span>TIME</span>
      </div>
      {lib.length === 0 && <div style={{ fontSize: 3.4, color: "#8a8f94", padding: 4 }}>The Library is empty — import music in the Library.</div>}
      {lib.slice(top, top + rowsShown).map((x, k) => {
        const i = top + k;
        return (
          <div key={x.id} role="option" aria-selected={i === sel} onClick={() => setSel(i)} onDoubleClick={() => { setSel(i); setPickDeck(focus[0]); }}
            draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", x.id)}
            style={{ display: "grid", gridTemplateColumns: "6mm 1fr 0.7fr 12mm 10mm 13mm", gap: 1, fontSize: 3.1, lineHeight: "5.4px", height: 5.4, cursor: "pointer",
              background: i === sel ? "#1f4f9a" : k % 2 ? "#121417" : "transparent", color: "#e8eaec", whiteSpace: "nowrap", overflow: "hidden" }}>
            <span style={{ color: "#8a8f94" }}>{i + 1}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", color: "#b8bcc0" }}>{x.artist ?? ""}</span>
            <span>{x.bpm ? x.bpm.toFixed(1) : "—"}</span><span>{x.camelot ?? x.key ?? "—"}</span><span>{x.duration_s ? fmtTime(x.duration_s) : ""}</span>
          </div>
        );
      })}
      {pickDeck != null && (
        <div style={{ position: "absolute", inset: "20% 15%", background: "#0c0d0fee", border: "0.4px solid #2a7cff", borderRadius: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, fontSize: 3.6 }}>
          <span>Load “{selected?.title ?? "—"}” to</span>
          <div style={{ display: "flex", gap: 2.4 }}>
            {Array.from({ length: n }, (_, dk) => scrBtn(`DECK ${dk + 1}`, () => { loadTo(dk); setPickDeck(null); }, `Load to deck ${dk + 1}`,
              { padding: "1.4px 3px", background: pickDeck === dk ? "#1f4f9a" : "#1b1e22", borderColor: colors[dk] }))}
          </div>
          {scrBtn("✕", () => setPickDeck(null), "Cancel loading")}
        </div>
      )}
    </div>
  );
  const ccView = (
    <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 3, padding: 6, fontSize: 3.6, alignContent: "start" }}>
      {scrBtn(`QUANTIZE ${quantize ? "ON" : "OFF"}`, () => setQuantize((q) => !q), "Quantize", { padding: 4, background: quantize ? "#14532d" : "#1b1e22" })}
      {scrBtn("SOURCE", () => go?.("library"), "Source (SUBMOTIF Library)", { padding: 4 })}
      {scrBtn("LIBRARY VIEW", () => setView("lib"), "Library view", { padding: 4 })}
      {scrBtn("PERFORMANCE", () => setView("perf"), "Performance view", { padding: 4 })}
      <span style={{ gridColumn: "1 / -1", fontSize: 2.8, color: "#8a8f94" }}>Wi-Fi, Bluetooth, Record, Profile, Settings and Engine Lighting are device menus with no SUBMOTIF equivalent.</span>
    </div>
  );

  const ch = (c: number) => {
    const x = CHX[c], ok = live(c), noUse = { disabled: true, title: NA("channel not in use") };
    const bands = profile.bands.slice(0, 3);
    return (
      <g key={c}>
        {[0, 1].map((u) => { const tg = fxS(u).target; return <g key={`fa${u}`}>{key(x + (u ? 6 : -26), 505, x + (u ? 27 : -5), 519, `${u + 1}`, { size: 2.6, aria: `Channel ${c + 1} to FX ${u + 1}`, lit: !!(tg & (1 << c)) && !(tg & 64), color: "#2a6cff", litText: "#fff",
          ...(ok ? { onClick: () => { const base = tg & 64 ? 0 : tg; set("beat_fx_target", u, base ^ (1 << c)); } } : noUse) })}</g>; })}
        {knob(x, 553, 14, { aria: `Channel ${c + 1} level (trim)`, value: v("trim", c, 0), min: -24, max: 12, def: 0, format: dbFmt, ...(ok ? { onChange: (y: number) => set("trim", c, y) } : noUse) }, true)}
        {bands.map((b, i) => {
          const floor = b.kill ? -26 : b.min;
          return <g key={b.control}>{knob(x, [600, 664, 720][i], 14, { aria: `Channel ${c + 1} ${["high", "mid", "low"][i]} EQ`, value: Math.max(v(b.control, c, 0), b.min), min: b.min, max: b.max, def: 0,
            floor: b.kill ? floor : undefined, format: (y: number) => (b.kill && y <= floor ? "kill" : dbFmt(y)),
            ...(ok ? { onChange: (y: number) => set(b.control, c, b.kill && y <= floor ? -80 : y) } : noUse) })}</g>;
        })}
        <SMeter x={X(MTX[c] - 3)} y={Y(631)} w={L(6)} h={L(126)} n={11} peak={ok ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} off="#161616" colors={["#f2f2f2", "#2f7bff", "#ff6a00"]} />
        {knob(x, 775, 15, { aria: `Channel ${c + 1} sweep FX`, value: sk[c], min: -1, max: 1, def: 0, format: (y: number) => (Math.abs(y) < 0.02 ? "centre" : `${y < 0 ? "◀" : "▶"} ${Math.round(Math.abs(y) * 100)}%`),
          ...(ok ? { onChange: (y: number) => turnSweep(c, Math.abs(y) < 0.03 ? 0 : y) } : noUse) })}
        {key(x - 16, 820, x + 16, 835, "CUE", { size: 2.5, aria: `Channel ${c + 1} cue`, lit: v("cue", c, 0) > 0.5, color: "#e3a020", litText: "#1a1000", ...(ok ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : noUse) })}
        <SFader x={X(x - 2)} y={Y(856)} w={L(4)} h={L(94)} aria={`Channel ${c + 1} fader`} value={v("fader", c, 1)} min={0} max={1} def={1} onChange={ok ? (y) => set("fader", c, y) : undefined}
          capw={L(32)} caph={L(13)} tickSide="none" capFill="url(#p4-fcap)" capLine="#f2f2f2" slotFill="#030303" />
        <XfSwitch x={x} y={975} value={v("xf_assign", c, 0)} onPick={(y) => set("xf_assign", c, y)} ch={c} live={ok} />
      </g>
    );
  };

  const fxSection = (u: 0 | 1) => {
    const xs = u ? [1110, 1202, 1295, 1387] : [200, 287, 380, 472];
    const k0 = (i: number, aria: string, p: KnobX & { value: number; min: number; max: number; def: number }) => knob(xs[i], 428, 15, { aria, pointer: "none", ...p }); // rubber encoders: read-out on the OLED
    const bx = (x: number, l: string, extra: KeyX) => key(x - 15, 460, x + 15, 474, l, { size: 2.4, ...extra });
    const F = fxS(u), N = `FX ${u + 1}`, bb = F.code === 31;
    const pv = bb ? F.bb / (BB_PATTERNS.length - 1) : F.hold ? F.amt : F.par ? (F.pval < 0 ? 0.5 : F.pval) : F.kind === "size" ? F.time : F.kind === "pitch" ? (F.time + 1) / 2 : F.kind === "beats" ? F.beatIdx / (FXBEATS.length - 1) : 0;
    const [bl, br] = u ? [1356, 1390] : [441, 474];
    return <g>
      <Oled xs={xs} type={F.name} pname={bb ? `PATTERN ${F.bb + 1}/10` : F.hold ? "AMOUNT" : F.par ?? (F.kind === "size" ? "ROOM SIZE" : F.kind === "pitch" ? "PITCH" : F.kind === "beats" ? "TIME" : "—")} pval={pv} freq={fxFreq[u]}
        beats={bb ? BB_PATTERNS[F.bb] : F.kind === "beats" ? `${beatsTxt(FXBEATS[F.beatIdx])} BEAT` : F.kind === "size" ? `${Math.round(F.time * 100)}%` : F.kind === "pitch" ? `${F.time >= 0 ? "+" : ""}${Math.round(F.time * 100)}%` : "—"} />
      {k0(0, `${N} select`, { value: F.ti, min: 0, max: FX1.length - 1, def: 0, format: (y) => FX1[Math.round(y)][0], onChange: (y) => pickFx(u, Math.round(y)) })}
      {bb ? k0(1, `${N} parameter (pattern)`, { value: F.bb, min: 0, max: BB_PATTERNS.length - 1, def: 0, format: (y) => `pattern ${Math.round(y) + 1} of 10: ${BB_PATTERNS[Math.round(y)]}`, title: "BeatBreak has 10 patterns; the guide prints only these 3 (4-10 are not published, so not offered)", onChange: (y) => set("beat_fx_pattern", u, bbMask(BB_PATTERNS[Math.round(y)])) })
        : k0(1, `${N} parameter (${F.par ? F.par.toLowerCase() : F.kind === "size" ? "room size" : F.kind === "pitch" ? "pitch" : F.kind === "beats" ? "time in beats" : "none"})`, F.par
        ? F.speed ? { value: F.pval < 0 ? 0.5 : F.pval, min: 0, max: 1, def: 0.5, format: (y) => SPEEDS[speedIdx(y)], onChange: (y) => set("beat_fx_rate", u, [0.25, 0.5, 0.75][speedIdx(y)]) }
          : { value: F.pval < 0 ? 0.5 : F.pval, min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}%`, onChange: (y) => set("beat_fx_param", u, y) }
        : F.kind === "size" ? { value: F.time, min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}%`, onChange: (y) => set("beat_fx_time", u, y) }
        : F.kind === "pitch" ? { value: F.time, min: -1, max: 1, def: 0, format: (y) => `${Math.round(y * 100)}%`, onChange: (y) => set("beat_fx_time", u, y) }
        : F.kind === "beats" ? { value: F.beatIdx, min: 0, max: FXBEATS.length - 1, def: FXBEATS.indexOf(1), format: (y) => `${beatsTxt(FXBEATS[Math.round(y)])} beat`, onChange: (y) => set("beat_fx_time", u, FXBEATS[Math.round(y)]) }
        : { value: 0, min: 0, max: 1, def: 0, disabled: true, title: "this effect has no parameter" })}
      {k0(2, `${N} frequency`, { value: fxFreq[u], min: -1, max: 1, def: 0, format: (y) => ["low", "low + mid", "all bands", "mid + high", "high"][[1, 3, 7, 6, 4].indexOf(freqBands(y))], onChange: (y) => setFreq(u, y) })}
      {F.hold ? k0(3, `${N} amount (hold echo)`, { value: F.amt, min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}%`, title: "HOLD ECHO Amount / Feedback: below 50 % mixed with the programme, 50 % fully wet, above 50 % more feedback up to no decay (implemented, not fully verified)", onChange: (y) => holdSet(u, y) })
        : k0(3, `${N} wet/dry`, { value: v("beat_fx_depth", u, 0.5), min: 0, max: 1, def: 0.5, format: (y) => `${Math.round(y * 100)}%`, onChange: (y) => set("beat_fx_depth", u, y) })}
      {bx(xs[0], "FX ON", { aria: `${N} on`, lit: F.on, color: "#2a6cff", litText: "#fff", onClick: () => set("beat_fx_on", u, F.on ? 0 : 1) })}
      {bx(xs[1], "PARAM", { aria: `${N} parameter reset`, onClick: () => (bb ? set("beat_fx_pattern", u, bbMask(BB_PATTERNS[0])) : F.par ? set(fx1PId(F.code), u, -1) : set("beat_fx_time", u, fxDef(F.kind))) })}
      {bx(xs[2], "RESET", { aria: `${N} reset frequency (SHIFT: effect default, wet/dry 0)`, onClick: () => { setFreq(u, 0); if (anyShift) { set("beat_fx_time", u, fxDef(F.kind)); set("beat_fx_param", u, -1); set("beat_fx_rate", u, -1); if (bb) set("beat_fx_pattern", u, bbMask(BB_PATTERNS[0])); set("beat_fx_depth", u, 0); clearShift(); } } })}
      {key(bl, 460, bl + 28, 474, "◀", { size: 2.8, aria: `${N} beats down`, disabled: F.kind !== "beats", onClick: () => stepFx(u, -1) })}
      {key(br, 460, br + 28, 474, "▶", { size: 2.8, aria: `${N} beats up`, disabled: F.kind !== "beats", onClick: () => stepFx(u, 1) })}
    </g>;
  };

  const mic = (why: string) => ({ disabled: true, title: NA(why) });
  const micWhy = "microphone inputs — SUBMOTIF has no mic input";
  const zoneWhy = "zone output — SUBMOTIF has master, cue and booth (5/6) outputs only";

  return (
    <div>
      <Unit w={W} h={H} bg={BG} label="PRIME 4+ standalone DJ system" className="lic-unit">
        {/* microphone section (inputs SUBMOTIF does not have) */}
        {[279, 345].map((y, k) => (
          <g key={y}>
            {rkey(205, y, 7.5, "", { aria: `Mic ${k + 1} on/off`, ring: "#d8d8d8", ringWidth: 0.5, fill: "#151515", ...mic(micWhy) })}
            {knob(257, y, 16, { aria: `Mic ${k + 1} level`, value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(micWhy) }, true)}
            {knob(317, y, 14, { aria: `Mic ${k + 1} low`, value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(micWhy) })}
            {knob(378, y, 14, { aria: `Mic ${k + 1} ${k ? "high" : "mid"}`, value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(micWhy) })}
            {k === 0 && knob(440, y, 14, { aria: "Mic 1 high", value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(micWhy) })}
            {rkey(490, y, 7.5, "", { aria: `Mic ${k + 1} echo on/off`, ring: "#d8d8d8", ringWidth: 0.5, fill: "#151515", ...mic(micWhy) })}
          </g>
        ))}
        {knob(440, 345, 14, { aria: "Mic echo level", value: 0, min: 0, max: 1, def: 0, disabled: true, title: NA(micWhy) })}
        {key(122, 306, 154, 320, "TALKOVER", { size: 2.1, aria: "Talkover", ...mic(micWhy) })}

        {/* main / zone / booth, media */}
        {knob(1068, 314, 19, { aria: "Main level", value: v("master_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("master_db", 0, y) }, true)}
        {rkey(1128, 285, 7.5, "", { aria: "Zone channel assign (deck 4 to zone)", ring: "#d8d8d8", ringWidth: 0.5, fill: "#151515", ...mic(zoneWhy) })}
        {knob(1175, 280, 16, { aria: "Zone level", value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(zoneWhy) }, true)}
        {knob(1236, 280, 14, { aria: "Zone low", value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(zoneWhy) })}
        {knob(1287, 280, 14, { aria: "Zone high", value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA(zoneWhy) })}
        {knob(1175, 340, 16, { aria: "Booth level", title: `Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`, value: v("booth_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("booth_db", 0, y) }, true)}
        {knob(1236, 340, 14, { aria: "Booth low", title: `Booth low: ${dbFmt(v("booth_eq_lo", 0, 0))} — Booth output: interface outputs 5/6`, value: v("booth_eq_lo", 0, 0), min: -12, max: 10, def: 0, format: dbFmt, onChange: (y) => set("booth_eq_lo", 0, y) })}
        {knob(1287, 340, 14, { aria: "Booth high", title: `Booth high: ${dbFmt(v("booth_eq_hi", 0, 0))} — Booth output: interface outputs 5/6`, value: v("booth_eq_hi", 0, 0), min: -12, max: 10, def: 0, format: dbFmt, onChange: (y) => set("booth_eq_hi", 0, y) })}
        <rect x={X(1344)} y={Y(266)} width={L(36)} height={L(88)} fill="transparent"><title>{NA("SD card slot — tracks come from the Library")}</title></rect>
        {[1404, 1440].map((x, i) => <rect key={x} x={X(x - 13)} y={Y(266)} width={L(26)} height={L(43)} fill="transparent"><title>{NA(`USB ${i + 1} port — tracks come from the Library`)}</title></rect>)}
        {rkey(1419, 347, 10, "⏏", { size: 3.4, ring: "#d8d8d8", ringWidth: 0.6, fill: "#0e0e0e", aria: "Eject (SHIFT: source menu)", title: "Eject: media slots are hardware SUBMOTIF does not have; SHIFT + Eject opens the Source (Library)",
          onClick: () => { if (anyShift) { clearShift(); go?.("library"); } else notify?.(NA("USB/SD media — tracks come from the Library"), "warn"); } })}

        {fxSection(0)}
        {fxSection(1)}

        {/* touch screen */}
        <SScreen x={X(590)} y={Y(208)} w={L(406)} h={L(261)}>
          <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 3.4, color: "#e8eaec", background: "#050505", boxSizing: "border-box", padding: "1px 1.6px", gap: 1.2 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, height: 6, color: "#c3c6ca", fontSize: 3.2 }}>
              <button type="button" onClick={() => setView(view === "lib" ? "perf" : "lib")} aria-label="Browse (library view)" style={{ ...sbtn, color: view === "lib" ? "#3aa0ff" : undefined }}>▮ Browse</button>
              <button type="button" onClick={() => go?.("library")} aria-label="Search library" style={sbtn}>⌕ Search</button>
              <span style={{ flex: 1, display: "flex", justifyContent: "center" }}><i style={{ width: 12, height: 0.8, background: "#3a3d41", borderRadius: 0.4 }} /></span>
              <span style={{ fontSize: 2.6, color: "#8fd0ff" }}>{modes[0]} · {modes[1]}</span>
              <button type="button" onClick={() => setQuantize((q) => !q)} aria-label="Quantize" aria-pressed={quantize}
                style={{ ...sbtn, padding: "0 1.4px", borderRadius: 0.6, background: quantize ? "#22c55e" : "#2a2d31", color: quantize ? "#000" : "#c3c6ca", fontWeight: 700, fontSize: 2.6 }}>Q</button>
              {(view !== "perf") && <button type="button" onClick={() => { setView("perf"); setPickDeck(null); }} aria-label="Close" style={sbtn}>✕</button>}
            </div>
            {keyPage != null && keyDeck ? (
              <div style={{ display: "flex", alignItems: "center", gap: 2.4, height: 12, background: "#16181b", padding: "0 2px", borderRadius: 0.6, fontSize: 4 }}>
                <b style={{ fontSize: 3 }}>KEY · DECK {keyPage + 1}</b>
                {scrBtn("SYNC", () => { const s = syncSemisFor(keyPage); if (s != null) setKey(keyPage, s); }, "Key sync to the sync lead deck")}
                {scrBtn("−", () => setKey(keyPage, (keyShift[keyPage] ?? 0) - 1), "Key down one semitone", { width: 8 })}
                <span style={{ minWidth: 18, textAlign: "center", color: "#3aa0ff" }}>{camShift(det(keyPage)?.summary?.camelot, keyShift[keyPage] ?? 0) ?? "—"}</span>
                {scrBtn("+", () => setKey(keyPage, (keyShift[keyPage] ?? 0) + 1), "Key up one semitone", { width: 8 })}
                {scrBtn("RESET", () => setKey(keyPage, 0), "Reset key")}
                <span style={{ flex: 1 }} />
                {scrBtn("✕", () => setKeyPage(null), "Close key change")}
              </div>
            ) : null}
            {view === "lib" ? libView : view === "cc" ? ccView : perfView}
          </div>
        </SScreen>

        {/* browse block: BACK / FWD, browse knob (turn: scroll; push: select / load menu; SHIFT + push: Prepare), LOAD ◀ ▶, VIEW */}
        {key(746, 501, 788, 522, "BACK", { size: 2.4, aria: "Back", onClick: () => { if (pickDeck != null) setPickDeck(null); else if (view === "perf") setView("lib"); else setView("perf"); } })}
        {key(794, 501, 836, 522, "FWD", { size: 2.4, aria: "Forward (SHIFT: quantize on/off)", lit: anyShift && quantize, color: "#14532d",
          onClick: () => { if (anyShift) { setQuantize((q) => !q); clearShift(); notify?.(`Quantize ${quantize ? "off" : "on"}`, "ok"); } else setView(view === "perf" ? "lib" : "perf"); } })}
        {key(746, 571, 788, 590, "◀ LOAD", { size: 2.3, textColor: "#3a8aff", aria: `Load to deck ${focus[0] + 1} (double press: instant double)`, onClick: () => loadKey(0) })}
        {key(794, 571, 836, 590, "LOAD ▶", { size: 2.3, textColor: "#3a8aff", aria: `Load to deck ${focus[1] + 1} (double press: instant double)`, onClick: () => loadKey(1) })}
        <circle cx={X(791)} cy={Y(547)} r={L(23)} fill="#0d0d0e" stroke="#e8e8e8" strokeWidth={1.6} style={{ pointerEvents: "none" }} />
        {knob(791, 547, 20, pickDeck != null
          ? { aria: "Browse (deck to load)", value: pickDeck, min: 0, max: n - 1, def: 0, format: (y) => `deck ${Math.round(y) + 1}`, onChange: (y) => setPickDeck(Math.round(y)), pointer: "none" }
          : { aria: "Browse", value: Math.min(sel, Math.max(0, lib.length - 1)), min: 0, max: Math.max(1, lib.length - 1), def: 0, format: (y) => lib[Math.round(y)]?.title ?? "—",
            onChange: (y) => { if (view !== "lib") setView("lib"); setSel(Math.max(0, Math.min(lib.length - 1, Math.round(y)))); }, pointer: "none" })}
        {rkey(791, 547, 9, "", { aria: "Browse push (select / load; SHIFT: add to Prepare)", fill: "url(#p4-cap)", ring: "#2a2a2c", color: "#3a3a4a",
          onClick: () => { if (anyShift) { clearShift(); prepare(); return; } if (view !== "lib") { setView("lib"); return; } if (pickDeck != null) { loadTo(pickDeck); setPickDeck(null); } else setPickDeck(focus[0]); } })}
        {key(780, 603, 802, 617, "VIEW", { size: 2.2, aria: "View (hold: control center)", lit: view === "cc", color: "#3a3a4a",
          onDown: () => { viewDid.current = false; viewHold.current = window.setTimeout(() => { viewHold.current = null; viewDid.current = true; setView("cc"); }, 600); },
          onUp: () => {
            if (viewHold.current) { window.clearTimeout(viewHold.current); viewHold.current = null; }
            if (viewDid.current) return;
            viewDid.current = true;
            if (anyShift) { clearShift(); notify?.(NA("layout presets (device menu)"), "warn"); return; }
            const now = Date.now(); if (now - viewLast.current < 350) notify?.(NA("Engine Lighting view (device menu)"), "warn"); viewLast.current = now;
            setView(view === "perf" ? "lib" : "perf");
          } })}

        {/* channels (panel order 3 · 1 · 2 · 4) */}
        {[2, 0, 1, 3].map(ch)}

        {/* main meters, phones, split, sweep FX keys, crossfader */}
        <SMeter x={X(760)} y={Y(636)} w={L(6)} h={L(123)} n={10} peak={t?.master_peak?.[0] ?? 0} label="Main level left" off="#161616" colors={["#f2f2f2", "#2f7bff", "#ff6a00"]} />
        <SMeter x={X(816)} y={Y(636)} w={L(6)} h={L(123)} n={10} peak={t?.master_peak?.[1] ?? 0} label="Main level right" off="#161616" colors={["#f2f2f2", "#2f7bff", "#ff6a00"]} />
        {knob(791, 790, 14, { aria: "Phones mix (cue / main)", value: v("cue_mix", 0, 0), min: 0, max: 1, def: 0.5, format: (y) => `${Math.round((1 - y) * 100)}% cue / ${Math.round(y * 100)}% main`, onChange: (y) => set("cue_mix", 0, y) })}
        {knob(791, 845, 15, { aria: "Phones level", value: v("cue_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("cue_db", 0, y) })}
        {key(776, 882, 806, 897, "SPLIT", { size: 2.4, aria: "Split cue", lit: v("output_mode", 0, 0) === 3, color: "#d8d8d8", litText: "#111", onClick: () => set("output_mode", 0, v("output_mode", 0, 0) === 3 ? 0 : 3) })}
        {SWEEP.map(([l, code], i) => {
          const [cx, cy] = [[775, 934], [808, 934], [775, 965], [808, 965]][i];
          return key(cx - 13, cy - 7, cx + 13, cy + 7, l, { size: 2.2, textColor: "#1f62d8", aria: `Sweep FX ${l === "WASH" ? "wash out" : l.toLowerCase()}`, lit: sweep === i, color: "#1f62d8", litText: "#fff",
            title: code === 6 ? "Wash Out: turn a Sweep FX knob towards an end — counter-clockwise a 1-beat echo, clockwise a 1/2-beat echo takes over while the channel's dry signal fades out" : undefined, onClick: () => pickSweep(i) });
        })}
        <SFader x={X(748)} y={Y(1006)} w={L(85)} h={L(4)} horizontal aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} onChange={(y) => set("xf_pos", 0, y)}
          capw={L(14)} caph={L(36)} tickSide="none" capFill="url(#p4-xcap)" capLine="#f2f2f2" slotFill="#030303" />
        {/* front panel X-FADER CONTOUR knob (left smooth, centre club, right sharp cut) */}
        <SKnob x={X(1122)} y={Y(1064)} r={4.6} aria="Crossfader contour (front panel)" tick="none" skirt="#0b0b0c" ring="#3a3a3a" face="url(#p4-knob)" capFill="url(#p4-cap)" pointer="#f2f2f2"
          value={v("xf_curve", 0, 0) === 0 ? 0 : v("xf_curve", 0, 0) === 2 ? 0.5 : 1} min={0} max={1} def={0.5}
          format={(y) => (y < 0.33 ? "smooth (mixing)" : y > 0.66 ? "sharp cut (scratching)" : "club")} onChange={(y) => set("xf_curve", 0, y < 0.33 ? 0 : y > 0.66 ? 1 : 2)} />

        {/* deck sections */}
        <Side {...sideProps(0)} />
        <Side {...sideProps(1)} />
      </Unit>
    </div>
  );
}
