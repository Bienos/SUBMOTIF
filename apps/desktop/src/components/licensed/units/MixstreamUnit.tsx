// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) MIXSTREAM PRO+ two-deck standalone top panel.
// Geometry: measured on the official top-down product image (numark.com Mixstream Pro+ page, "MixstreamProPlus_Amazon")
// scaled to the 566 mm width of the user guide's technical specifications (566 × 284 mm); layout cross-checked against the
// user guide's "Top Panel" drawing (Mixstream Pro / Pro+ / Pro Go User Guide v5.4.0). Colours sampled from the same image.
// No manufacturer logos or wordmarks are drawn (only the printed model name and legends). Controls behave as the user guide
// describes: touchscreen (Performance view with layouts 1–3, Library view, Control Center, key menu, beat-grid edit,
// Touch FX), browse / load / view, per-channel level, 3-band EQ, filter and FX paddle, FX select, cue, faders, crossfader,
// scratch modes (smart / normal / jog), sync, cue, play, pitch fader and bend, and the four pad modes with two banks.
// Hardware SUBMOTIF does not have (built-in speakers, Wi-Fi streaming, Bluetooth, lighting, sampler, stems) stays drawn
// but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, GridOp, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import type { Tr } from "../../hardware/PlayerFace";
import { SFader, SJog, SKnob, SMeter, SPush, SScreen, Unit } from "../../rig/Svg";
import { dbFmt, NA, type ControllerProps } from "./common";

// ---- geometry: reference pixels (top-down image, body 140…1061 px = 566 mm) → mm ----
const K = 566 / 921;
const X = (p: number) => (p - 140) * K;
const Y = (p: number) => (p - 111) * K;
const L = (p: number) => p * K;
const W = 566, H = +(457 * K).toFixed(1); // 280.9 mm (top view)
const OFF = 606;                           // left deck controls → right deck controls (px)
const JOG: [number, number][] = [[293, 271], [909, 271]];
const KX = [477, 722];                     // channel knob column per channel
const FX_X = [540, 660];                   // channel fader / paddle centre per channel
const MX = [580, 621];                     // main meter / headphone preview per channel
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const LEG = "#e2e2e2", RED = "#ff2b2b", RLED = "#e3202a", GREEN = "#36e06a";
const PAD = ["#fadb32", "#fa9e27", "#b235fd", "#ec3557", "#86cc4c", "#26e98e", "#15e6e3", "#6d46e9"]; // Engine hot-cue colours (screen)
const RANGES = [4, 8, 10, 20, 50, 100];   // user guide; the engine's slowest rate is 0.25 (−75 %)
const AUTO = [[1, 2, 4, 8], [1 / 4, 1 / 2, 16, 32]];
const ROLL = [[1 / 8, 1 / 4, 1 / 2, 1], [1 / 32, 1 / 16, 2, 4]];
// FX SELECT buttons (engine beat FX) with the beat values of the guide's appendix.
type FxDef = { name: string; key: string; code: number; beats: number[]; def: number };
const FXS: FxDef[] = [
  { name: "ECHO", key: "ECHO", code: 1, beats: [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2, 2, 3, 4], def: 1 / 2 },
  { name: "FLANGER", key: "FLNGR", code: 6, beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32], def: 8 },
  { name: "DELAY", key: "DELAY", code: 0, beats: [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 3, 4], def: 1 / 2 },
  { name: "PHASER", key: "PHSR", code: 7, beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64], def: 8 },
];
/** FX with a FEEDBACK parameter in the guide's appendix (ECHO, FLANGER, PHASER; DELAY has none) → beat_fx_param. */
const FB_CODES = [1, 6, 7];
const FE_BEATS = [1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2, 2, 4]; // Settings › FX › Fader Echo Beats
// Touch FX (guide appendix): X / Y axes and the slider.
type TouchDef = { name: string; xs: string; ys: string; slider: string; xBeats?: number[] };
const TOUCH: TouchDef[] = [
  { name: "Filter Echo", xs: "BEATS", ys: "FILTER", slider: "AMOUNT", xBeats: [1, 3 / 4, 1 / 2, 1 / 4, 1 / 8, 1 / 16] },
  { name: "Filter Reverb", xs: "AMOUNT", ys: "FILTER", slider: "ROOM SIZE" },
  { name: "Filter Roll", xs: "BEATS", ys: "FILTER", slider: "RESONANCE", xBeats: [2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32] },
  { name: "LFO Echo", xs: "BEATS", ys: "RESONANCE", slider: "FEEDBACK", xBeats: [8, 4, 2, 1, 3 / 4, 1 / 2, 1 / 4, 1 / 8] },
];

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
const FREQ_TXT: Record<number, string> = { 1: "LOW", 3: "LOW+MID", 7: "ALL BANDS", 6: "MID+HIGH", 4: "HIGH" };

// ---- static artwork (SVG string, px → mm) ----
type TO = { c?: string; w?: number; a?: "start" | "middle" | "end"; ls?: number };
const tx = (x: number, y: number, s: string, size = 2.2, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y))}" font-size="${size}" fill="${o.c ?? LEG}" font-weight="${o.w ?? 700}" text-anchor="${o.a ?? "middle"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = "#9a9a9a", w = 0.3) => `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 1, sw = 0.5) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.5) => `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** knob range ticks (MIN / MAX marks at ±135°) */
const ends = (x: number, y: number, R: number) => [-135, 135].map((a) => {
  const t = ((a - 90) * Math.PI) / 180;
  return ln(x + Math.cos(t) * R, y + Math.sin(t) * R, x + Math.cos(t) * (R + 3.5), y + Math.sin(t) * (R + 3.5), "#d0d0d0", 0.35);
}).join("");
/** dense dotted scale (the FILTER knobs' knurled scale) */
const scale = (x: number, y: number, R: number, n = 41) => Array.from({ length: n }, (_, i) => {
  const a = ((-135 + (i * 270) / (n - 1) - 90) * Math.PI) / 180;
  const big = i === 0 || i === n - 1 || i === (n - 1) / 2;
  return `<path d="M${f(X(x + Math.cos(a) * R))} ${f(Y(y + Math.sin(a) * R))}L${f(X(x + Math.cos(a) * (R + (big ? 4.5 : 3))))} ${f(Y(y + Math.sin(a) * (R + (big ? 4.5 : 3))))}" stroke="#cfcfcf" stroke-width="${big ? 0.4 : 0.22}"/>`;
}).join("");
const hpIcon = (x: number, y: number, s = 1, c = LEG) => `<path d="M${f(X(x) - 1.6 * s)} ${f(Y(y) + 0.8 * s)}v-0.9a${f(1.6 * s)} ${f(1.6 * s)} 0 0 1 ${f(3.2 * s)} 0v0.9" fill="none" stroke="${c}" stroke-width="${0.35 * s}"/><rect x="${f(X(x) - 1.9 * s)}" y="${f(Y(y) + 0.3 * s)}" width="${f(0.8 * s)}" height="${f(1.2 * s)}" rx="0.2" fill="${c}"/><rect x="${f(X(x) + 1.1 * s)}" y="${f(Y(y) + 0.3 * s)}" width="${f(0.8 * s)}" height="${f(1.2 * s)}" rx="0.2" fill="${c}"/>`;

const DEFS = `<defs>
<linearGradient id="msp-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#323233"/><stop offset=".45" stop-color="#262627"/><stop offset="1" stop-color="#1d1d1e"/></linearGradient>
<linearGradient id="msp-centre" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#262627"/><stop offset="1" stop-color="#1b1b1c"/></linearGradient>
<pattern id="msp-brush" width="200" height="0.6" patternUnits="userSpaceOnUse"><path d="M0 0.3H200" stroke="#ffffff" stroke-opacity=".035" stroke-width="0.2"/></pattern>
<pattern id="msp-grille" width="1.5" height="1.3" patternUnits="userSpaceOnUse"><rect width="1.5" height="1.3" fill="#333334"/><circle cx="0.37" cy="0.32" r="0.36" fill="#0e0e0e"/><circle cx="1.12" cy="0.97" r="0.36" fill="#0e0e0e"/></pattern>
<radialGradient id="msp-knob" cx="40%" cy="32%" r="75%"><stop stop-color="#8a8a8c"/><stop offset=".55" stop-color="#4a4a4c"/><stop offset="1" stop-color="#1c1c1d"/></radialGradient>
<radialGradient id="msp-cap" cx="40%" cy="30%" r="75%"><stop stop-color="#6a6a6c"/><stop offset="1" stop-color="#2a2a2b"/></radialGradient>
<linearGradient id="msp-tkey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d9d9da"/><stop offset=".5" stop-color="#a9a9ab"/><stop offset="1" stop-color="#7b7b7d"/></linearGradient>
<linearGradient id="msp-skey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a5a5a6"/><stop offset="1" stop-color="#6e6e70"/></linearGradient>
<linearGradient id="msp-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e2e2f"/><stop offset="1" stop-color="#1e1e1f"/></linearGradient>
<linearGradient id="msp-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5b"/><stop offset=".45" stop-color="#2a2a2b"/><stop offset=".55" stop-color="#1a1a1b"/><stop offset="1" stop-color="#404041"/></linearGradient>
<linearGradient id="msp-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#4a4a4b"/><stop offset=".5" stop-color="#1c1c1d"/><stop offset="1" stop-color="#3a3a3b"/></linearGradient>
<linearGradient id="msp-paddle" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e8e8e8"/><stop offset=".35" stop-color="#9a9a9a"/><stop offset=".6" stop-color="#d0d0d0"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient>
<linearGradient id="msp-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".3" stop-color="#7a7a7a"/><stop offset=".55" stop-color="#e6e6e6"/><stop offset=".8" stop-color="#6a6a6a"/><stop offset="1" stop-color="#dcdcdc"/></linearGradient>
<radialGradient id="msp-plat" cx="45%" cy="40%" r="70%"><stop stop-color="#1e1e1f"/><stop offset=".7" stop-color="#0d0d0d"/><stop offset="1" stop-color="#050505"/></radialGradient>
<radialGradient id="msp-label" cx="40%" cy="35%" r="75%"><stop stop-color="#e8e8e8"/><stop offset=".5" stop-color="#9a9a9a"/><stop offset="1" stop-color="#4a4a4a"/></radialGradient>
<filter id="msp-led" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="0.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

function deckArt(side: 0 | 1) {
  const o = side ? OFF : 0;
  const P = (p: number) => p + o;
  const [jx, jy] = JOG[side];
  let s = "";
  // jog: knurled outer ring (bumps), recess
  s += circ(jx, jy, 131, "#0d0d0d", "#2c2c2c", 0.4) + circ(jx, jy, 126, "#161617", "#232323", 0.3);
  s += Array.from({ length: 36 }, (_, i) => {
    const a = (i * 10 * Math.PI) / 180;
    return circ(jx + Math.cos(a) * 121, jy + Math.sin(a) * 121, 4.8, "#1b1b1c", "#2f2f30", 0.35) + circ(jx + Math.cos(a) * 121 - 1.2, jy + Math.sin(a) * 121 - 1.2, 1.8, "#272728");
  }).join("");
  // scratch mode legend
  s += tx(P(172), 344, "SCRATCH MODE", 1.8) + tx(P(161), 350, "● SMART", 1.6, { a: "start" }) + tx(P(161), 355.5, "○ NORMAL", 1.6, { a: "start" });
  s += ln(P(186), 359, P(193), 352, "#e8e8e8", 0.45);
  s += tx(P(172), 414.5, "SYNC OFF", 2, { c: RED }) + tx(P(172), 449.5, "|◀◀", 2.1, { c: RED }) + tx(P(172), 485, "STUTTER", 2, { c: RED });
  s += tx(P(368), 400, "PITCH BEND", 2) + tx(P(368), 425.5, "PITCH RANGE", 2, { c: RED });
  // pitch fader slot and scale
  s += box(P(416), 389, P(426), 466, "#0b0b0b", "#2a2a2a", 0.6, 0.3) + box(P(419.5), 392, P(422.5), 463, "#030303", "none", 0.4);
  s += [392, 400, 408, 416, 427.5, 439, 447, 455, 463].map((y, i) => {
    const big = i === 0 || i === 4 || i === 8;
    return ln(P(big ? 404 : 406), y, P(415), y, big ? "#efefef" : "#8a8a8a", big ? 0.5 : 0.3) + ln(P(427), y, P(big ? 438 : 436), y, big ? "#efefef" : "#8a8a8a", big ? 0.5 : 0.3);
  }).join("");
  s += tx(P(398), 394, "–%", 1.7, { a: "middle" }) + tx(P(398), 466, "+%", 1.7, { a: "middle" });
  // speaker grille
  s += box(side ? 756 : 146, 487, side ? 1055 : 449, 566, "url(#msp-grille)", "#121212", 1.2, 0.4);
  return s;
}

function buildBg(): string {
  let s = DEFS;
  s += box(140, 111, 1061, 568, "url(#msp-body)", "#060606", 3, 0.6) + box(142, 113, 1059, 566, "none", "#4a4a4b", 2.4, 0.35);
  // centre module: screen housing (top) and brushed mixer plate
  s += box(450, 111, 755, 568, "url(#msp-centre)", "#0a0a0a", 1, 0.5) + box(450, 290, 755, 568, "url(#msp-brush)", "none", 1) + box(450, 290, 755, 568, "url(#msp-brush)", "none", 1);
  s += box(457, 112, 748, 291, "#070707", "#1a1a1a", 1.4, 0.4) + box(476, 130, 727, 280, "#000", "#2a2a2a", 0.6, 0.3);
  s += ln(450, 292, 755, 292, "#3a3a3a", 0.4);
  s += deckArt(0) + deckArt(1);
  // top-left: headphone MIX / VOLUME
  s += ends(158, 133, 10.5) + ends(205, 133, 10.5) + hpIcon(181.5, 131, 1.1);
  s += hpIcon(146, 146, 0.7) + tx(171, 147.5, "MAIN", 1.4, { a: "start" }) + tx(158, 153, "MIX", 1.7);
  s += tx(194, 147.5, "MIN", 1.4) + tx(219, 147.5, "MAX", 1.4) + tx(205, 153, "VOLUME", 1.7);
  // FILTER knobs, LIGHTING / CONTROL CENTER, Wi-Fi indicator
  for (const x of [430, 768]) s += scale(x, 138, 15.5) + tx(x - 10, 155, "LO", 1.3) + tx(x + 10, 155, "HI", 1.3) + tx(x, 163, "FILTER", 1.8);
  s += tx(431, 206, "LIGHTING", 1.7);
  s += `<path d="M${f(X(763))} ${f(Y(203))}a${f(L(7))} ${f(L(7))} 0 0 1 ${f(L(10))} 0M${f(X(765))} ${f(Y(205.5))}a${f(L(4))} ${f(L(4))} 0 0 1 ${f(L(6))} 0" fill="none" stroke="#e8e8e8" stroke-width="0.4"/>` + circ(768, 208, 1.2, "#e8e8e8") + tx(768, 215.5, "WIFI", 1.6);
  // model name (printed, plain text) and MAIN / SPEAKER
  s += tx(903, 131, "MIXSTREAM PRO+", 6.6, { w: 500, ls: 1.4 });
  s += ends(997, 133, 10.5) + ends(1038, 133, 10.5) + tx(986, 147.5, "MIN", 1.4) + tx(1008, 147.5, "MAX", 1.4) + tx(1027, 147.5, "MIN", 1.4) + tx(1049, 147.5, "MAX", 1.4);
  s += tx(997, 153, "MAIN", 1.7) + tx(1038, 153, "SPEAKER", 1.7);
  // browse block legends
  s += tx(566, 327, "LOAD", 1.9) + tx(600, 331, "BROWSE", 2.1) + tx(634, 327, "LOAD", 1.9);
  // channel knob legends
  for (const x of KX) {
    s += ends(x, 317, 12) + tx(x - 10, 329, "MIN", 1.4) + tx(x + 10, 329, "MAX", 1.4) + tx(x, 335.5, "LEVEL", 2.3);
    s += [[362, "TREBLE"], [408, "MID"], [455, "BASS"]].map(([y, l]) => ends(x, y as number, 12) + tx(x - 11, (y as number) + 12, "-∞", 1.4) + tx(x + 12, (y as number) + 12, "+6dB", 1.4) + tx(x, (y as number) + 18, l as string, 2.3)).join("");
  }
  // FX paddles: housings and HOLD / ON legends
  for (const [k, x] of FX_X.entries()) {
    s += box(x - 18, 340, x + 18, 390, "#0b0b0b", "#3a3a3a", 1.2, 0.4) + box(x - 12, 346, x + 12, 384, "#030303", "#1a1a1a", 0.8, 0.3);
    const lx = k ? x + 28 : x - 28;
    s += tx(lx, 347, "HOLD", 1.9) + tx(lx, 386, "ON", 1.9);
  }
  s += tx(600, 390, "FX SELECT", 1.9) + ln(582, 388.5, 588, 388.5, "#bdbdbd") + ln(612, 388.5, 618, 388.5, "#bdbdbd");
  // channel faders, meters, channel numbers
  for (const [k, x] of FX_X.entries()) {
    s += box(x - 3, 412, x + 3, 488, "#050505", "#262626", 0.5, 0.3);
    s += Array.from({ length: 11 }, (_, i) => 415 + i * 7).map((y, i) => {
      const big = i === 0 || i === 10;
      return ln(x - 17, y, x - 6, y, big ? "#efefef" : "#bdbdbd", big ? 0.5 : 0.35) + ln(x + 6, y, x + 17, y, big ? "#efefef" : "#bdbdbd", big ? 0.5 : 0.35);
    }).join("");
    s += box(x - 6, 499, x + 6, 515, "none", "#e8e8e8", 0.8, 0.45) + tx(x, 510.5, String(k + 1), 4.2, { w: 600 });
  }
  for (const x of MX) s += box(x - 2.4, 428, x + 2.4, 486, "#060606", "#1e1e1e", 0.4, 0.3);
  // crossfader recess and marks
  s += box(561, 530, 639, 534, "#030303", "#2c2c2c", 0.4, 0.3);
  s += ln(563, 515, 563, 549, "#d8d8d8", 0.45) + ln(637, 515, 637, 549, "#d8d8d8", 0.45) + ln(600, 545, 600, 552, "#d8d8d8", 0.45);
  s += tx(690, 556, "SMART LIGHTING CONTROL", 1.7, { w: 600 });
  return s;
}
const BG = buildBg();

// ---- keys ----
type KeyX = Record<string, any>;
const sbtn: React.CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer", lineHeight: 1 };
const flag: React.CSSProperties = { padding: "0.3px 1.2px", borderRadius: 0.5, color: "#fff", lineHeight: "2.6px", fontStyle: "normal" };
const scrBtn = (label: ReactNode, onClick: () => void, aria: string, extra: React.CSSProperties = {}, more: Record<string, any> = {}) =>
  <button key={aria} type="button" onClick={onClick} aria-label={aria} {...more} style={{ ...sbtn, border: "0.3px solid #4a4e53", borderRadius: 0.8, padding: "0.8px 1.6px", background: "#1b1e22", ...extra }}>{label}</button>;
const key = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.8} label={label} size={2} fill="url(#msp-key)" ring="#070707" ringWidth={0.45}
    textColor="#e2e2e2" color="#4a4a4c" litText="#ffffff" {...extra} />;
const rkey = (cx: number, cy: number, r: number, label: ReactNode, extra: KeyX = {}) =>
  <SPush key={`${cx},${cy}`} cx={X(cx)} cy={Y(cy)} r={L(r)} label={label} size={2} fill="url(#msp-key)" ring="#070707" ringWidth={0.5} textColor="#e2e2e2" color="#3a3a3c" litText="#ffffff" {...extra} />;
type KnobX = Partial<React.ComponentProps<typeof SKnob>>;
const knob = (x: number, y: number, r: number, p: KnobX & { value: number; min: number; max: number; def: number }) =>
  <SKnob x={X(x)} y={Y(y)} r={L(r)} tick="none" skirt="#111112" ring="#3a3a3b" face="url(#msp-knob)" capFill="url(#msp-cap)" pointer="#f4f4f4" capScale={1.05} {...p} />;
const dead = (why: string) => ({ disabled: true, title: NA(why) });

/** Touchscreen slider (mm-scaled; native range inputs are drawn at CSS-pixel size inside the panel screen). */
function MiniSlider({ value, min, max, step, onChange, aria, text }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; aria: string; text?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const q = (x: number) => Math.max(min, Math.min(max, Math.round(x / step) * step));
  const at = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(); onChange(q(min + ((e.clientX - b.left) / b.width) * (max - min))); };
  const n = (Math.max(min, Math.min(max, value)) - min) / (max - min);
  return (
    <div ref={ref} role="slider" tabIndex={0} aria-label={aria} aria-valuemin={min} aria-valuemax={max} aria-valuenow={Number(value.toFixed(2))} aria-valuetext={text}
      style={{ flex: 1, minWidth: 8, height: 3, position: "relative", cursor: "pointer", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } at(e); }} onPointerMove={(e) => { if (e.buttons) at(e); }}
      onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowUp") { onChange(q(value + step)); e.preventDefault(); } if (e.key === "ArrowLeft" || e.key === "ArrowDown") { onChange(q(value - step)); e.preventDefault(); } }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1.1, height: 0.8, borderRadius: 0.4, background: "#2c3035" }} />
      <div style={{ position: "absolute", left: 0, width: `${n * 100}%`, top: 1.1, height: 0.8, borderRadius: 0.4, background: "#e3202a" }} />
      <div style={{ position: "absolute", left: `calc(${n * 100}% - 1.2px)`, top: 0.3, width: 2.4, height: 2.4, borderRadius: 1.2, background: "#f2f2f2" }} />
    </div>
  );
}

/** Platter centre label, chrome edge and the red jog-ring light (drawn over SJog, pointer-transparent). */
function JogFace({ cx, cy, d, touch, color, mode, msg }: { cx: number; cy: number; d?: DeckView; touch: boolean; color: string; mode: string; msg: string | null }) {
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const R = { edge: L(112), plat: L(109), lab: L(47), labIn: L(39), adp: L(31) };
  const warn = !!d?.playing && !!d?.has_track && d.duration_s - d.position_s < 30;
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* jog-ring light: a red arc that turns with the platter (full ring while touched; flashes in the last 30 s) */}
      <circle cx={cx} cy={cy} r={L(124)} fill="none" stroke={RLED} strokeWidth={1.4} filter="url(#msp-led)" opacity={!d?.has_track ? 0.12 : touch ? 0.95 : 0.85}
        strokeDasharray={touch ? undefined : `${2 * Math.PI * L(124) * 0.28} 999`} transform={`rotate(${rot + 90} ${cx} ${cy})`}>
        {warn && <animate attributeName="opacity" values="0.9;0.15;0.9" dur="0.8s" repeatCount="indefinite" />}
      </circle>
      <circle cx={cx} cy={cy} r={R.edge} fill="none" stroke="url(#msp-chrome)" strokeWidth={L(3.4)} />
      <circle cx={cx} cy={cy} r={R.plat} fill="url(#msp-plat)" />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={R.lab + 3 + i * 2.6} fill="none" stroke="#1a1a1b" strokeWidth={0.2} />)}
        <path d={`M${cx} ${cy - R.plat + 0.8}v3.4`} stroke={color} strokeWidth={1} opacity={0.8} />
      </g>
      <circle cx={cx} cy={cy} r={R.lab} fill="#0a0a0a" stroke="url(#msp-chrome)" strokeWidth={0.7} />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {Array.from({ length: 72 }, (_, i) => <path key={i} d={`M${cx} ${cy - R.lab + 0.9}v2.2`} transform={`rotate(${i * 5} ${cx} ${cy})`} stroke="#bdbdbd" strokeWidth={0.35} />)}
        <circle cx={cx} cy={cy} r={R.labIn} fill="#0b0b0b" stroke="#8a8a8a" strokeWidth={0.35} />
        {/* 45-rpm adapter */}
        <circle cx={cx} cy={cy} r={R.adp} fill="url(#msp-label)" />
        {[0, 120, 240].map((a) => <path key={a} d={`M${cx} ${cy}m-2.2 -${R.adp * 0.95}h4.4l1.4 ${R.adp * 0.55}h-7.2z`} transform={`rotate(${a} ${cx} ${cy})`} fill="#0b0b0b" />)}
        <circle cx={cx} cy={cy} r={L(6)} fill="#0b0b0b" />
      </g>
      {msg && <g><rect x={cx - 13} y={cy - 3.6} width={26} height={6} rx={1} fill="#000c" /><text x={cx} y={cy + 1.3} fontSize={3.8} fontWeight={800} fill="#fff" textAnchor="middle">{msg}</text></g>}
      <text x={cx} y={cy + R.plat - 4} fontSize={2.2} fontWeight={700} fill="#6a6a6a" textAnchor="middle">{mode}</text>
    </g>
  );
}

type Mode = "cue" | "saved" | "auto" | "roll" | "sampler" | "stems";
/** A saved loop pad: a memory loop stored with the track (cue id, source frames). */
type Saved = { id: string; start: number; end: number };
const MODE_NAME: Record<Mode, string> = { cue: "CUE", saved: "SAVED LOOP", auto: "AUTO LOOP", roll: "ROLL", sampler: "SAMPLER", stems: "STEMS" };
export type PadState = { mode: Mode; bank: number };
type Scratch = "smart" | "normal" | "jog";

type SideP = {
  side: 0 | 1; d?: DeckView; tr: Tr; color: string; shift: boolean; setShift: (b: boolean) => void; quantize: boolean; detail: TrackDetail | null; reload: () => void;
  range: number; setRange: (r: number) => void; pad: PadState; setPad: (p: PadState) => void; scratch: Scratch; setScratch: (s: Scratch) => void;
  onGrid: () => void; gridOpen: boolean; padLock: boolean;
};

/** One deck section (left: deck 1, right: deck 2) with its transport, pads, pitch and platter controls. */
function Side({ side, d, tr, color, shift, setShift, quantize, detail, reload, range, setRange, pad, setPad, scratch, setScratch, onGrid, gridOpen, padLock }: SideP) {
  const { notify } = useApp() as any;
  const o = side ? OFF : 0;
  const P = (p: number) => p + o;
  const dn = side;
  const T = (c: TransportCmd) => tr(dn, c);
  const [touch, setTouch] = useState(false);
  const [roll, setRoll] = useState<number | null>(null);
  const [slots, setSlots] = useState<Record<string, (string | null)[]>>({});   // asset → memory-loop cue id per pad (this session)
  const [pendIn, setPendIn] = useState<{ pad: number; start: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const msgT = useRef<number | null>(null);
  const flash = (m: string) => { setMsg(m); if (msgT.current) window.clearTimeout(msgT.current); msgT.current = window.setTimeout(() => setMsg(null), 1300); };
  useEffect(() => () => { if (msgT.current) window.clearTimeout(msgT.current); }, []);
  useEffect(() => { setPendIn(null); }, [d?.asset_id]);
  const owns = useRef({ roll: false, smart: false });
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const beats = g?.beats ?? [];
  const snap = (fr: number) => { if (!quantize || !beats.length) return fr; let best = beats[0]; for (const b of beats) if (Math.abs(b - fr) < Math.abs(best - fr)) best = b; return best; };
  const sh = (e?: { shiftKey?: boolean }) => shift || !!e?.shiftKey;
  const used = () => setShift(false);
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const cues = detail?.cues ?? [];
  const hot = (slot: number): CueInfo | undefined => cues.find((c) => c.hotcue_slot === slot);

  // ---- pitch fader (±range; SHIFT + bend changes the range) ----
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); T({ action: "rate", rate: Math.max(0.25, Math.min(3, 1 + x / 100)) }); };
  const changeRange = (r: number) => { const ratio = range ? pitch / range : 0; setRange(r); flash(`±${r}%`); if (has && !d?.sync) setPitch(ratio * r); };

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
    return placed.map((c) => (c ? { id: c.id, start: c.frame, end: c.loop_end_frame! } : null));
  })();
  const saveLoop = (i: number, start: number, end: number) => {
    const id = d?.asset_id; if (!id) return;
    api.addMemoryCue(id, start, end).then((c) => { setSlots((all) => { const l = [...(all[id] ?? Array(8).fill(null))]; l[i] = c.id; return { ...all, [id]: l }; }); reload(); }).catch(fail);
  };
  const activeIs = (s: Saved | null) => !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 2 && Math.abs(d.loop_end_s * sr - s.end) < 2;

  // ---- pads ----
  const { mode, bank } = pad;
  const pickMode = (m: Mode) => {
    if (padLock) return;
    if (m === mode && (m === "cue" || m === "saved" || m === "auto" || m === "roll" || m === "sampler")) { setPad({ mode: m, bank: bank ? 0 : 1 }); flash(`${MODE_NAME[m]} ${bank ? 1 : 2}`); }
    else { setPad({ mode: m, bank: 0 }); flash(MODE_NAME[m]); }
    setPendIn(null);
  };
  const hotPad = async (slot: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot(slot);
    try {
      if (del) { if (c) { await api.deleteCue(c.id); reload(); } used(); }
      else if (c) {  // Paused Hot Cue Behavior: Trigger; a hot cue stored as a loop starts that loop
        T({ action: "seek", frame: c.frame });
        if (c.loop_end_frame != null && c.loop_end_frame > c.frame + 16) T({ action: "loop_set", start: c.frame, end: c.loop_end_frame });
        if (!d.playing) T({ action: "play", quantize: false });
      }
      else { await api.setHotcue(d.asset_id, slot, snap(pos)); reload(); }
    } catch (e) { fail(e); }
  };
  const loopPad = (slot: number, del: boolean) => {
    if (!d) return;
    const s = mySaved[slot];
    if (del) { if (s) api.deleteCue(s.id).then(reload).catch(fail); if (pendIn?.pad === slot) setPendIn(null); used(); return; }
    if (s) { if (activeIs(s)) T({ action: "loop_exit" }); else T({ action: "loop_set", start: s.start, end: s.end }); return; }
    if (pendIn?.pad === slot) {
      const end = snap(pos);
      if (end > pendIn.start + 16) { saveLoop(slot, pendIn.start, end); T({ action: "loop_set", start: pendIn.start, end }); }
      setPendIn(null); return;
    }
    setPendIn({ pad: slot, start: snap(pos) });
  };
  const autoLoop = (b: number) => { if (!d) return; if (d.loop_active && Math.abs(loopBeats - b) < 0.01) T({ action: "loop_exit" }); else T({ action: "loop", beats: b }); };
  const rollDown = (i: number) => { if (!has || !d) return; owns.current.roll = !d.slip; if (!d.slip) T({ action: "slip", on: true }); T({ action: "loop", beats: ROLL[bank][i] }); setRoll(i); };
  const rollUp = () => { if (roll == null) return; T({ action: "loop_exit" }); if (owns.current.roll) T({ action: "slip", on: false }); owns.current.roll = false; setRoll(null); };
  const padP = (i: number): { p: KeyX; on: boolean; blink?: boolean } => {
    const slot = bank * 4 + i;
    if (padLock) return { on: false, p: { aria: `Deck ${dn + 1} pad ${i + 1}`, disabled: true, title: "Pad Lock is on (Control Center)" } };
    switch (mode) {
      case "cue": { const c = hot(slot); return { on: !!c, p: { aria: c ? `Deck ${dn + 1} hot cue ${slot + 1} (SHIFT: clear)` : `Deck ${dn + 1} set hot cue ${slot + 1}`, disabled: !has, onClick: (e: React.MouseEvent) => hotPad(slot, sh(e)) } }; }
      case "saved": {
        const s = mySaved[slot];
        return { on: !!s && activeIs(s), blink: pendIn?.pad === slot, p: { aria: s ? `Deck ${dn + 1} saved loop ${slot + 1}${activeIs(s) ? " (active)" : ""} (SHIFT: delete)` : `Deck ${dn + 1} save loop ${slot + 1}`, disabled: !has,
          title: "Saved loop pad: press for loop in, again for loop out (the loop activates); press a saved loop to deactivate / reactivate it. Saved loops are stored with the track (memory loops).", onClick: (e: React.MouseEvent) => loopPad(slot, sh(e)) } };
      }
      case "auto": { const k = AUTO[bank][i]; return { on: !!d?.loop_active && Math.abs(loopBeats - k) < 0.01, p: { aria: `Deck ${dn + 1} auto loop ${beatsTxt(k)} beats`, disabled: !d?.grid_valid, onClick: () => autoLoop(k) } }; }
      case "roll": { const k = ROLL[bank][i]; return { on: roll === i, p: { aria: `Deck ${dn + 1} roll ${beatsTxt(k)} beats (hold)`, disabled: !d?.grid_valid, onDown: () => rollDown(i), onUp: rollUp } }; }
      case "sampler": return { on: false, p: { aria: `Deck ${dn + 1} sampler slot ${slot + 1}`, ...dead("sampler — SUBMOTIF has no sample player") } };
      default: return { on: false, p: { aria: `Deck ${dn + 1} stem ${["vocal", "melody", "bass", "drums"][i]}`, ...dead("per-deck stem muting — SUBMOTIF decks play the full mix (stems are separate library assets)") } };
    }
  };

  // ---- transport helpers ----
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const cueHeld = useRef(false);
  const cueSkip = useRef(false);
  const scrHold = useRef<number | null>(null);
  const scrDid = useRef(false);
  const vinyl = scratch !== "jog";
  const JX = X(JOG[side][0]), JY = Y(JOG[side][1]);
  const modeLegend = scratch === "smart" ? "SMART SCRATCH" : scratch === "normal" ? "NORMAL (VINYL)" : "JOG";

  return (
    <g>
      {/* platter: SJog handles touch (top = scratch, side = bend); Smart Scratch keeps the timeline running (slip while touched) */}
      <g onPointerDownCapture={(e) => {
        if (!has) return; setTouch(true);
        const el = e.target as Element; const b = el.getBoundingClientRect();
        const rr = Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2)) / (b.width / 2);
        if (scratch === "smart" && d?.playing && rr < 0.8 && !d.slip) { owns.current.smart = true; T({ action: "slip", on: true }); }
      }} onPointerUp={() => { setTouch(false); if (owns.current.smart) { owns.current.smart = false; T({ action: "slip", on: false }); } }}
        onPointerCancel={() => { setTouch(false); if (owns.current.smart) { owns.current.smart = false; T({ action: "slip", on: false }); } }}>
        <SJog cx={JX} cy={JY} r={L(110)} innerR={L(47)} n={dn} d={d} tr={tr} vinyl={vinyl} color={color} />
      </g>
      <JogFace cx={JX} cy={JY} d={d} touch={touch} color={color} mode={modeLegend} msg={msg} />

      {/* SCRATCH (smart / normal; SHIFT: jog mode; hold: beat-grid edit) */}
      {rkey(P(172), 368, 12.5, "SCRATCH", { size: 1.5, fill: "#0e0e0e", ring: scratch === "jog" ? "#5a1a1a" : RLED, ringWidth: scratch === "smart" ? 1.1 : 0.6, textColor: RED, lit: false,
        aria: `Deck ${dn + 1} scratch mode (${scratch}; SHIFT: jog mode; hold: beat grid edit)`, title: "Lit: Smart Scratch · dim: Normal (vinyl) · off: jog mode",
        onDown: () => { scrDid.current = false; scrHold.current = window.setTimeout(() => { scrHold.current = null; scrDid.current = true; if (has) onGrid(); else notify?.("Beat grid editing needs a track on the deck", "warn"); }, 600); },
        onUp: () => {
          if (scrHold.current) { window.clearTimeout(scrHold.current); scrHold.current = null; }
          if (scrDid.current) return; scrDid.current = true;
          if (shift) { setScratch(scratch === "jog" ? "smart" : "jog"); used(); return; }
          setScratch(scratch === "smart" ? "normal" : "smart");
        } })}
      {scratch === "smart" && <circle cx={X(P(172))} cy={Y(368)} r={L(12.5)} fill="none" stroke={RLED} strokeWidth={0.5} filter="url(#msp-led)" style={{ pointerEvents: "none" }} />}

      {/* SYNC, CUE, PLAY */}
      {key(P(157), 392, P(188), 407, "SYNC", { size: 2.8, fill: "url(#msp-tkey)", ring: "#3a3a3a", textColor: "#d01818", color: "#ffd2d2", litText: "#e01010",
        aria: `Deck ${dn + 1} sync (SHIFT: sync off; tap the BPM on screen: sync lead)`, disabled: !has, lit: d?.sync,
        onClick: (e: React.MouseEvent) => { if (sh(e)) { T({ action: "sync", on: false }); used(); } else T({ action: "sync", on: !d?.sync }); } })}
      {key(P(157), 418, P(188), 442, "CUE", { size: 3.6, fill: "url(#msp-tkey)", ring: atCue ? "#ffffff" : "#3a3a3a", textColor: "#d01818", color: "#ffd2d2", litText: "#e01010",
        aria: `Deck ${dn + 1} cue (SHIFT: back to the start)`, disabled: !has, lit: atCue && !d?.playing, blink: atCue && !d?.playing,
        onDown: () => { if (sh()) { cueSkip.current = true; T({ action: "seek", frame: 0 }); used(); return; } cueHeld.current = true; T({ action: "cue_down" }); },
        onUp: () => { cueHeld.current = false; if (cueSkip.current) cueSkip.current = false; else T({ action: "cue_up" }); } })}
      {key(P(157), 453, P(188), 477, "▶❚❚", { size: 3.4, fill: "url(#msp-tkey)", ring: "#3a3a3a", textColor: "#1aa83a", color: "#d2ffd8", litText: "#0a9a2a",
        aria: d?.playing ? `Deck ${dn + 1} pause` : `Deck ${dn + 1} play (SHIFT: stutter from the cue)`, disabled: !has, lit: d?.playing,
        onClick: (e: React.MouseEvent) => {
          if (!d) return;
          if (sh(e)) { T({ action: "seek", frame: d.cue_s * sr }); T({ action: "play", quantize: false }); used(); return; }
          if (cueHeld.current) { cueSkip.current = true; T({ action: "play", quantize: false }); return; } // hold CUE + PLAY, release both: keep playing
          T(d.playing ? { action: "pause" } : { action: "play", quantize });
        } })}

      {/* SHIFT (hold on the hardware; latching here, Shift on the keyboard also works) */}
      {key(P(212), 407, P(239), 417, "SHIFT", { size: 1.8, fill: "url(#msp-skey)", ring: "#2a2a2a", textColor: "#c43a3a", lit: shift, color: "#e8e8e8", litText: "#b01010",
        aria: `Deck ${dn + 1} shift (latching)`, title: "SHIFT (latching here: press, then the shifted function; Shift on the keyboard also works)", onClick: () => setShift(!shift) })}

      {/* PITCH BEND − / + (SHIFT: pitch range) */}
      {rkey(P(357), 411, 6.5, "−", { size: 3, fill: "#151515", ring: "#bdbdbd", ringWidth: 0.35, aria: `Deck ${dn + 1} pitch bend down (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.max(0, RANGES.indexOf(range) - 1)]); used(); } else T({ action: "nudge", amount: -0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}
      {rkey(P(380), 411, 6.5, "+", { size: 3, fill: "#151515", ring: "#bdbdbd", ringWidth: 0.35, aria: `Deck ${dn + 1} pitch bend up (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
        onDown: () => { if (sh()) { changeRange(RANGES[Math.min(RANGES.length - 1, RANGES.indexOf(range) + 1)]); used(); } else T({ action: "nudge", amount: 0.03 }); },
        onUp: () => has && T({ action: "nudge", amount: 0 }) })}
      <SFader x={X(P(419))} y={Y(392)} w={L(4)} h={L(71)} aria={`Deck ${dn + 1} pitch`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
        onChange={has && (!d?.sync || d?.is_master) ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`}
        capw={L(33)} caph={L(11)} tickSide="none" capFill="url(#msp-fcap)" capLine="#f2f2f4" slotFill="#020202" />

      {/* pad mode keys (press again: second bank; SHIFT + CUE: stems, SHIFT + ROLL: sampler) */}
      {([["cue", 205, 246, "CUE"], ["saved", 253, 293, "SAVED LOOP"], ["auto", 301, 341, "AUTO LOOP"], ["roll", 348, 388, "ROLL"]] as [Mode, number, number, string][]).map(([m, a, b, l]) => {
        const on = mode === m || (m === "cue" && mode === "stems") || (m === "roll" && mode === "sampler");
        return key(P(a), 433, P(b), 444, l, { size: 1.95, fill: "#0e0e0e", ring: on ? "#ff3a3a" : "#c81a1a", ringWidth: 0.6, textColor: "#ff3434", lit: on && !padLock, color: "#5a0c10", litText: "#ffe0e0",
          blink: on && (bank === 1 || mode === "stems" || mode === "sampler"), aria: `Deck ${dn + 1} ${l} pad mode${m === "cue" ? " (SHIFT: stems)" : m === "roll" ? " (SHIFT: sampler)" : ""}`,
          ...(padLock ? { disabled: true, title: "Pad Lock is on (Control Center)" } : { onClick: (e: React.MouseEvent) => {
            if (sh(e) && (m === "cue" || m === "roll")) { pickMode(m === "cue" ? "stems" : "sampler"); used(); return; }
            pickMode(m);
          } }) });
      })}

      {/* performance pads (4 per deck) */}
      {[205, 253, 301, 348].map((x0, i) => {
        const { p, on, blink } = padP(i);
        const w = [41, 40, 40, 40][i];
        return (
          <g key={i}>
            <SPush x={X(P(x0))} y={Y(453)} w={L(w)} h={L(25)} rx={1} label="" fill="#0c0c0c" ring="#090909" ringWidth={0.3} color="#2a0a0a" lit={false} {...p} />
            <rect x={X(P(x0)) + 0.4} y={Y(453) + 0.4} width={L(w) - 0.8} height={L(25) - 0.8} rx={0.9} fill="none" stroke={padLock ? "#3a0d0d" : on ? "#ff5a4a" : "#c41818"} strokeWidth={on ? 1 : 0.6}
              filter={on ? "url(#msp-led)" : undefined} style={{ pointerEvents: "none", animation: blink ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }} />
          </g>
        );
      })}
      {gridOpen && <rect x={JX - 13} y={JY + 9} width={26} height={4.4} rx={0.8} fill="#000a" style={{ pointerEvents: "none" }} />}
      {gridOpen && <text x={JX} y={JY + 12.3} fontSize={2.6} fontWeight={800} fill="#fff" textAnchor="middle" style={{ pointerEvents: "none" }}>GRID EDIT</text>}
    </g>
  );
}

// ---- mixer pieces ----
/** FX paddle: push away = latched (HOLD), pull toward you = momentary (ON), centre = off. */
function Paddle({ x, ch, state, setState }: { x: number; ch: number; state: number; setState: (s: number) => void }) {
  const lever = state === 1 ? 351 : state === 2 ? 373 : 362;
  const zone = (y0: number, y1: number, aria: string, pressed: boolean, down: () => void, up?: () => void) => (
    <rect x={X(x - 18)} y={Y(y0)} width={L(36)} height={L(y1 - y0)} fill="transparent" role="button" tabIndex={0} aria-label={aria} aria-pressed={pressed} style={{ cursor: "pointer" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } down(); }} onPointerUp={up} onPointerCancel={up}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); down(); } }} onKeyUp={(e) => { if (up && (e.key === "Enter" || e.key === " ")) up(); }}>
      <title>{aria}</title>
    </rect>
  );
  return (
    <g>
      <rect x={X(x - 11)} y={Y(lever - 9)} width={L(22)} height={L(18)} rx={0.8} fill="url(#msp-paddle)" stroke="#2a2a2a" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
      <rect x={X(x - 11)} y={Y(lever - 1)} width={L(22)} height={L(2)} fill="#5a5a5a" style={{ pointerEvents: "none" }} />
      {zone(340, 362, `Channel ${ch + 1} FX paddle: push away to latch the effect (HOLD)`, state === 1, () => setState(state === 1 ? 0 : 1))}
      {zone(362, 390, `Channel ${ch + 1} FX paddle: pull and hold for the effect momentarily (ON)`, state === 2, () => setState(2), () => setState(0))}
    </g>
  );
}

export function MixstreamUnit({ v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const [shift, setShiftArr] = useState<[boolean, boolean]>([false, false]);
  const anyShift = shift[0] || shift[1];
  const clearShift = () => setShiftArr([false, false]);
  const [quantize, setQuantize] = useState(true);
  const [view, setView] = useState<"perf" | "lib" | "cc" | "touch" | "layout">("perf");
  const [layout, setLayout] = useState(1);
  const [ranges, setRanges] = useState([8, 8]);
  const [scratch, setScratch] = useState<[Scratch, Scratch]>(["smart", "smart"]);
  const [pads, setPads] = useState<[PadState, PadState]>([{ mode: "cue", bank: 0 }, { mode: "cue", bank: 0 }]);
  const [keyShift, setKeyShift] = useState<Record<number, number>>({});
  const [keyPage, setKeyPage] = useState<number | null>(null);
  const [gridDeck, setGridDeck] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState([false, false]);
  const [dayMode, setDayMode] = useState(false);
  const [contin, setContin] = useState(false);
  const [padLock, setPadLock] = useState(false);
  const [xfOn, setXfOn] = useState(true);
  const [stopTime, setStopTime] = useState(0);
  const [details, setDetails] = useState<Record<string, TrackDetail | null>>({});
  const reload = (id: string | null | undefined) => { if (id) api.trackDetail(id).then((x) => setDetails((m) => ({ ...m, [id]: x }))).catch(() => setDetails((m) => ({ ...m, [id]: null }))); };
  const ids = decks.map((d) => d?.asset_id ?? "").join("|");
  useEffect(() => { for (const d of decks) if (d?.asset_id && !(d.asset_id in details)) reload(d.asset_id); }, [ids]);
  const det = (dk: number) => (decks[dk]?.asset_id ? details[decks[dk]!.asset_id!] ?? null : null);
  const decksRef = useRef(decks); decksRef.current = decks;
  const setKey = (dk: number, s: number) => { const x = Math.max(-12, Math.min(12, Math.round(s))); setKeyShift((k) => ({ ...k, [dk]: x })); api.setControl("key_shift", dk, x).catch(fail); };
  const masterIdx = decks.slice(0, 2).findIndex((d) => !!d?.is_master && !!d?.has_track);
  const masterBpm = masterIdx >= 0 && decks[masterIdx]?.bpm ? decks[masterIdx]!.bpm * (decks[masterIdx]!.rate || 1) : 120;

  // ---- one-time mixer state of the unit: the crossfader mixes deck 1 (left) and deck 2 (right); FILTER knobs = filter colour FX ----
  useEffect(() => { set("color_fx", 0, 0); set("xf_assign", 0, 1); set("xf_assign", 1, 2); }, []);
  const setXf = (on: boolean) => { setXfOn(on); set("xf_assign", 0, on ? 1 : 0); set("xf_assign", 1, on ? 2 : 0); };

  // ---- library browsing (BROWSE knob, LOAD 1 / 2, BACK, VIEW) ----
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const [pickDeck, setPickDeck] = useState<number | null>(null);
  const [panel, setPanel] = useState<"collection" | "prepare">("collection");
  const [panelOpen, setPanelOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [prepIds, setPrepIds] = useState<string[]>([]);
  const loadLib = () => api.listTracks(search).then((l) => setLib((l ?? []).filter((x) => !x.stem_of))).catch(fail);
  const loadPrep = () => api.listCrates().then((cs) => setPrepIds(cs.find((c) => c.name === "Prepare")?.members ?? [])).catch(() => setPrepIds([]));
  useEffect(() => { if (view === "lib" || (view === "perf" && layout !== 3)) loadLib(); }, [view, search, layout]);
  useEffect(() => { if (view === "lib" && panel === "prepare") loadPrep(); }, [view, panel]);
  const shown = view === "lib" && panel === "prepare" ? lib.filter((x) => prepIds.includes(x.id)) : lib;
  const selected = shown[Math.min(sel, shown.length - 1)];
  const loadTo = (dk: number) => { if (!selected) { notify?.("Select a track with the Browse knob", "warn"); return; } api.loadDeck(dk, selected.id).catch(fail); };
  const loadTimer = useRef<number | null>(null);
  const loadKey = (dk: number) => {
    const other = 1 - dk;
    if (anyShift) { clearShift(); api.unloadDeck(dk).then(() => notify?.(`Deck ${dk + 1} unloaded`, "ok")).catch(fail); return; }
    if (loadTimer.current) { // double press: instant double of the other deck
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
      setPrepIds([...members, selected.id]);
      notify?.(`Added “${selected.title}” to Prepare`, "ok");
    } catch (e) { fail(e); }
  };
  const viewHold = useRef<number | null>(null);
  const viewDid = useRef(false);
  const skipNext = async (dk: number) => {
    try {
      const list = await api.listTracks("");
      const all = (list ?? []).filter((x) => !x.stem_of).map((x) => x.id);
      const at = decksRef.current[dk]?.asset_id ? all.indexOf(decksRef.current[dk]!.asset_id!) : -1;
      if (at < 0 || at + 1 >= all.length) return;
      await api.loadDeck(dk, all[at + 1]); tr(dk, { action: "play", quantize: false });
    } catch (e) { fail(e); }
  };
  // Continue: keep playing the next library track when a deck's track ends
  const ended = decks.slice(0, 2).map((d) => !!d?.end_reached).join("");
  useEffect(() => { if (!contin) return; decks.slice(0, 2).forEach((d, dk) => { if (d?.end_reached) skipNext(dk); }); }, [ended]);

  // ---- FX: FX SELECT keys + per-channel paddles on engine beat-FX unit 0; Touch FX on unit 1 and Fader Echo on unit 2 (ADR-092:
  // eight chained units), so paddle effect, Touch FX and Fader Echo all work together (a channel on several: the paddle effect,
  // then the Touch FX, then the echo, in unit order). Implemented, not fully verified. ----
  const [fxSel, setFxSel] = useState<number | null>(null);
  const [fxBeats, setFxBeats] = useState(FXS.map((x) => x.beats.indexOf(x.def)));
  const [fxAmt, setFxAmt] = useState([0.5, 0.5, 0.5, 0.5]);
  const [fxFb, setFxFb] = useState([-1, -1, -1, -1]);   // FDBK per effect (−1 = the effect's default) → beat_fx_param
  const [fxFreq, setFxFreq] = useState(0);
  const [paddle, setPaddleArr] = useState([0, 0]);
  const setPaddle = (c: number, s: number) => setPaddleArr((p) => p.map((x, i) => (i === c ? s : x)));
  const [feOn, setFeOn] = useState(false);
  const [feBeats, setFeBeats] = useState(FE_BEATS.indexOf(1));
  const [feFb, setFeFb] = useState(0.43);   // Settings › FX › Fader Echo Feedback (0–100 %) → beat_fx_param (echo feedback)
  const [faderEcho, setFaderEcho] = useState(0);
  const [xfEcho, setXfEcho] = useState(0);
  const echoMask = faderEcho | xfEcho;
  const [touch, setTouch] = useState<{ fx: number; deck: number; x: number; y: number; slider: number; latch: boolean; held: boolean }>({ fx: 0, deck: 0, x: 0.5, y: 0.5, slider: 0.5, latch: false, held: false });
  const touchActive = touch.held || touch.latch;
  const touchTarget = touch.deck === 2 ? 64 : 1 << touch.deck;
  const tdef = TOUCH[touch.fx];
  const tBeats = tdef.xBeats ? tdef.xBeats[Math.min(tdef.xBeats.length - 1, Math.floor(touch.x * tdef.xBeats.length))] : 1;
  // desired beat-FX state per engine unit
  type Fx = { on: number; type: number; time: number; depth: number; target: number; bands: number; param: number };
  const fx1: Fx = (() => {
    const tgt = (paddle[0] ? 1 : 0) | (paddle[1] ? 2 : 0);
    const k = fxSel ?? 0, d = FXS[k];
    return { on: fxSel != null && tgt ? 1 : 0, type: d.code, time: d.beats[fxBeats[k]], depth: fxAmt[k], target: tgt || 3, bands: freqBands(fxFreq), param: FB_CODES.includes(d.code) ? fxFb[k] : -1 };
  })();
  const fx2: Fx = touchActive
    ? touch.fx === 0 ? { on: 1, type: 1, time: tBeats, depth: touch.slider, target: touchTarget, bands: 7, param: -1 }
      : touch.fx === 1 ? { on: 1, type: 4, time: touch.slider, depth: touch.x, target: touchTarget, bands: 7, param: -1 }
      : touch.fx === 2 ? { on: 1, type: 11, time: tBeats, depth: 1, target: touchTarget, bands: 7, param: -1 }
      : { on: 1, type: 1, time: 1 / 2, depth: 0.5, target: touchTarget, bands: 7, param: touch.slider }   // LFO Echo: slider = echo FEEDBACK
    : { on: 0, type: 1, time: 1, depth: 0.5, target: 3, bands: 7, param: -1 };
  // Fader Echo: its own engine unit (2), independent of Touch FX
  const fx3: Fx = echoMask ? { on: 1, type: 1, time: FE_BEATS[feBeats], depth: 0.7, target: echoMask, bands: 7, param: feFb }
    : { on: 0, type: 1, time: 1, depth: 0.5, target: 3, bands: 7, param: -1 };
  const sendFx = (u: number, x: Fx) => {
    set("beat_fx_type", u, x.type); set("beat_fx_time", u, x.time); set("beat_fx_depth", u, x.depth); set("beat_fx_param", u, x.param);
    set("beat_fx_target", u, x.target); set("beat_fx_bands", u, x.bands); set("beat_fx_on", u, x.on);
  };
  useEffect(() => sendFx(0, fx1), [fx1.on, fx1.type, fx1.time, fx1.depth, fx1.target, fx1.bands, fx1.param]);
  useEffect(() => sendFx(1, fx2), [fx2.on, fx2.type, fx2.time, fx2.depth, fx2.target, fx2.bands, fx2.param]);
  useEffect(() => sendFx(2, fx3), [fx3.on, fx3.type, fx3.time, fx3.depth, fx3.target, fx3.bands, fx3.param]);
  // Touch FX filter part (filter unit 1 assigned to the touched deck(s))
  const tf = (() => {
    if (!touchActive) return { assign: 0, mode: 0, cut: 20000, res: 0, lfo: 0, hz: 1 };
    const res = touch.fx === 2 ? touch.slider : touch.fx === 3 ? touch.y : 0.3;
    if (touch.fx === 3) return { assign: 1, mode: 1, cut: 1800, res, lfo: 0.85, hz: masterBpm / 60 / tBeats };
    const yy = touch.y - 0.5;
    if (Math.abs(yy) < 0.04) return { assign: 1, mode: 0, cut: 20000, res, lfo: 0, hz: 1 };
    return yy < 0 ? { assign: 1, mode: 1, cut: Math.round(20000 * Math.pow(150 / 20000, -yy * 2)), res, lfo: 0, hz: 1 } : { assign: 1, mode: 4, cut: Math.round(20 * Math.pow(8000 / 20, yy * 2)), res, lfo: 0, hz: 1 };
  })();
  useEffect(() => {
    [0, 1].forEach((c) => set("filter_assign", c, tf.assign && (touch.deck === 2 || touch.deck === c) ? 1 : 0));
    if (tf.assign) { set("filter_mode", 0, tf.mode); set("filter_cutoff", 0, tf.cut); set("filter_res", 0, tf.res); set("filter_lfo_depth", 0, tf.lfo); set("filter_lfo_hz", 0, tf.hz); }
    else set("filter_lfo_depth", 0, 0);
  }, [tf.assign, tf.mode, tf.cut, tf.res, tf.lfo, Math.round(tf.hz * 100), touch.deck]);
  // Fader Echo: echo the channel out when its fader closes or the crossfader cuts it
  const fader = (c: number, y: number) => {
    const prev = v("fader", c, 1);
    set("fader", c, y);
    if (!feOn) return;
    if (prev >= 0.25 && y < 0.25) setFaderEcho((m) => m | (1 << c));
    else if (y >= 0.25) setFaderEcho((m) => m & ~(1 << c));
  };
  const xfader = (y: number) => {
    set("xf_pos", 0, y);
    if (!feOn || !xfOn) return;
    setXfEcho(y >= 0.9 ? 1 : y <= -0.9 ? 2 : 0); // crossfader right cuts channel 1, left cuts channel 2
  };
  useEffect(() => { if (!feOn) { setFaderEcho(0); setXfEcho(0); } }, [feOn]);
  // Filter knobs: one-knob filter (sound-colour FILTER), resonance from Settings › FX › Filter Resonance
  const [fres, setFres] = useState(7);
  useEffect(() => { set("color_res", 0, fres / 15); }, [fres]);
  useEffect(() => { [0, 1].forEach((c) => set("vinyl_brake", c, stopTime)); }, [stopTime]);

  const sideProps = (side: 0 | 1) => ({
    side, d: decks[side], tr, color: colors[side] ?? RLED, quantize, padLock,
    shift: shift[side], setShift: (b: boolean) => setShiftArr((s) => (side ? [s[0], b] : [b, s[1]]) as [boolean, boolean]),
    detail: det(side), reload: () => reload(decks[side]?.asset_id),
    range: ranges[side], setRange: (r: number) => setRanges((rs) => rs.map((x, i) => (i === side ? r : x))),
    pad: pads[side], setPad: (p: PadState) => setPads((ps) => (side ? [ps[0], p] : [p, ps[1]]) as [PadState, PadState]),
    scratch: scratch[side], setScratch: (s: Scratch) => setScratch((ss) => (side ? [ss[0], s] : [s, ss[1]]) as [Scratch, Scratch]),
    onGrid: () => setGridDeck((g) => (g === side ? null : side)), gridOpen: gridDeck === side,
  });

  // ---- touchscreen ----
  const syncSemisFor = (dk: number) => { const o = 1 - dk; return decks[o]?.has_track ? keySyncSemis(det(dk)?.summary?.camelot, det(o)?.summary?.camelot) : null; };
  const header = (dk: number) => {
    const d = decks[dk], dt = det(dk), has = !!d?.has_track;
    return (
      <div key={dk} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.4, background: "#15171a", padding: "0.6px 1px", boxSizing: "border-box", borderTop: `0.5px solid ${colors[dk]}` }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(dk, id).catch(fail); }}>
        <div style={{ display: "flex", alignItems: "center", gap: 1.2, fontSize: 2.8 }}>
          <b style={{ flex: 1, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: has ? "#f2f2f2" : "#8a8f94" }}>{d?.title ?? "No track loaded"}</b>
          {d?.loop_active && <span style={{ color: GREEN, fontSize: 2.4 }}>⟲ {beatsTxt(Math.round(((d.loop_end_s - d.loop_start_s) * (d.bpm || 120)) / 60 * 32) / 32)}</span>}
          <span style={{ ...flag, background: colors[dk], color: "#000", fontWeight: 700, fontSize: 2.2 }}>{dk + 1}</span>
        </div>
        <div style={{ height: 5, overflow: "hidden", animation: has && d!.playing && d!.duration_s - d!.position_s < 30 ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }}>
          <Waveform label={`Deck ${dk + 1} overview`} placeholder={has ? undefined : " "} wf={dt?.waveform ?? null} height={5} resolution={4}
            frames={dt?.frames ?? undefined} position={d?.position_frames ?? 0} cues={dt?.cues} onSeek={(fr) => tr(dk, { action: "seek", frame: fr })} />
        </div>
      </div>
    );
  };
  const info = (dk: number) => {
    const d = decks[dk], dt = det(dk), has = !!d?.has_track, ks = keyShift[dk] ?? 0;
    const pitch = d ? (d.rate - 1) * 100 : 0;
    const keyNow = camShift(dt?.summary?.camelot, ks);
    return (
      <div key={dk} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 1.2, fontSize: 2.6, color: "#c3c6ca", background: "#101215", padding: "0 1px" }}>
        <span style={{ display: "flex", flexDirection: "column", gap: 0.2, fontSize: 1.6, fontWeight: 700 }}>
          <i style={{ ...flag, background: d?.sync ? "#22a85a" : "#2a2d31" }}>SYNC</i>
          <i style={{ ...flag, background: d?.is_master ? "#2a5ad8" : "#2a2d31" }}>LEAD</i>
        </span>
        <button type="button" style={{ ...sbtn, fontSize: 3.2, color: d?.sync ? GREEN : "#f2f2f2" }} aria-label={`Deck ${dk + 1} tempo (tap: make sync lead)`} onClick={() => has && tr(dk, { action: "master" })}>
          {d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</button>
        <span style={{ display: "flex", flexDirection: "column", fontSize: 1.9 }}><span>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(1)}%`}</span><span>±{ranges[dk]}</span></span>
        <button type="button" style={{ ...sbtn, color: ks ? "#ffd166" : "#3aa0ff", textDecoration: "underline" }} aria-label={`Deck ${dk + 1} key ${keyNow ?? "unknown"} (tap: key menu)`}
          onClick={() => setKeyPage(dk)}>{keyNow ?? "—"}{ks ? `${ks > 0 ? "+" : ""}${ks}` : ""}{d?.keylock ? " ♪" : ""}</button>
        <span style={{ flex: 1 }} />
        <button type="button" style={{ ...sbtn, fontSize: 3, color: has && d!.duration_s - d!.position_s < 30 ? "#ff4a5a" : "#f2f2f2" }} aria-label={`Deck ${dk + 1} time (tap: elapsed / remaining)`}
          onClick={() => setElapsed((e) => e.map((x, i) => (i === dk ? !x : x)))}>{has ? (elapsed[dk] ? rem(d!.position_s) : `-${rem(d!.duration_s - d!.position_s)}`) : "--:--.-"}</button>
      </div>
    );
  };
  const vwave = (dk: number, w: number, h: number) => {
    const d = decks[dk], dt = det(dk), sr = dt?.sample_rate ?? 44100, pos = d?.position_frames ?? 0, fpb = dt?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
    return ( // vertical waveform: the canvas is drawn horizontally and turned so the upcoming audio comes from the top
      <div style={{ width: w, height: h, position: "relative", overflow: "hidden", background: "#050607" }}>
        <div style={{ position: "absolute", left: 0, top: h, width: h, height: w, transform: "rotate(-90deg)", transformOrigin: "0 0" }}>
          <Waveform label={`Deck ${dk + 1} waveform`} placeholder={d?.has_track ? undefined : " "} wf={dt?.waveform ?? null} height={w} resolution={4} beats={dt?.grid?.beats}
            beatInBar={dt?.grid?.beat_in_bar} cues={dt?.cues} frames={dt?.frames ?? undefined} position={pos} view={[pos - fpb * 6, pos + fpb * 10]} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: h * 0.625, height: 0.4, background: "#fff" }} />
      </div>
    );
  };
  const hwave = (dk: number, h: number) => {
    const d = decks[dk], dt = det(dk), sr = dt?.sample_rate ?? 44100, pos = d?.position_frames ?? 0, fpb = dt?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
    return (
      <div key={dk} style={{ height: h, display: "flex", gap: 0.6 }}>
        <span style={{ width: 3, background: "#202326", borderLeft: `0.6px solid ${colors[dk]}`, fontSize: 2.4, display: "flex", alignItems: "center", justifyContent: "center" }}>{dk + 1}</span>
        <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
          <Waveform label={`Deck ${dk + 1} waveform`} placeholder={d?.has_track ? undefined : " "} wf={dt?.waveform ?? null} height={h} resolution={4} beats={dt?.grid?.beats}
            beatInBar={dt?.grid?.beat_in_bar} cues={dt?.cues} frames={dt?.frames ?? undefined} position={pos} view={[pos - fpb * 8, pos + fpb * 8]} />
        </div>
      </div>
    );
  };
  const padStrip = (dk: number) => {
    const { mode, bank } = pads[dk], cues = det(dk)?.cues ?? [];
    return (
      <div key={dk} style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.5, fontSize: 2, color: "#c3c6ca" }}>
        {Array.from({ length: 4 }, (_, i) => {
          const slot = bank * 4 + i, c = cues.find((x) => x.hotcue_slot === slot);
          const label = mode === "cue" ? c?.label ?? `Cue ${slot + 1}` : mode === "auto" ? `${beatsTxt(AUTO[bank][i])} beat` : mode === "roll" ? `${beatsTxt(ROLL[bank][i])}` : mode === "saved" ? `Loop ${slot + 1}` : "—";
          return <span key={i} style={{ textAlign: "center", background: "#1d2024", borderBottom: `0.5px solid ${mode === "cue" && c ? PAD[slot] : "#2c3034"}`, lineHeight: "2.8px", whiteSpace: "nowrap", overflow: "hidden" }}>{label}</span>;
        })}
      </div>
    );
  };
  const rowH = 4.2;
  const libList = (rows: number, compact: boolean) => {
    const top = Math.max(0, Math.min(sel - Math.floor(rows / 2), shown.length - rows));
    return (
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" }}>
        {shown.length === 0 && <div style={{ fontSize: 2.8, color: "#8a8f94", padding: 2 }}>{panel === "prepare" && view === "lib" ? "The Prepare list is empty (SHIFT + Browse adds a track)." : "The Library is empty — import music in the Library."}</div>}
        {shown.slice(top, top + rows).map((x, k) => {
          const i = top + k;
          return (
            <div key={x.id} role="option" aria-selected={i === sel} onClick={() => setSel(i)} onDoubleClick={() => { setSel(i); setPickDeck(0); }}
              draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", x.id)}
              style={{ display: "grid", gridTemplateColumns: compact ? "1fr 7mm 8mm" : "1fr 0.7fr 9mm 8mm 10mm", gap: 0.8, fontSize: 2.5, lineHeight: `${rowH}px`, height: rowH, cursor: "pointer",
                background: i === sel ? "#3f5fa6" : k % 2 ? "#121417" : "#181a1e", color: "#e8eaec", whiteSpace: "nowrap", overflow: "hidden", padding: "0 0.8px" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
              {!compact && <span style={{ overflow: "hidden", textOverflow: "ellipsis", color: "#b8bcc0" }}>{x.artist ?? ""}</span>}
              <span style={{ color: "#c084fc" }}>{x.camelot ?? x.key ?? "—"}</span><span>{x.bpm ? x.bpm.toFixed(0) : "—"}</span>{!compact && <span>{x.duration_s ? fmtTime(x.duration_s) : ""}</span>}
            </div>
          );
        })}
        {pickDeck != null && (
          <div style={{ position: "absolute", inset: "15% 8%", background: "#0c0d0fee", border: "0.4px solid #3a7bf0", borderRadius: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, fontSize: 3 }}>
            <span style={{ maxWidth: "90%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Load “{selected?.title ?? "—"}” to</span>
            <div style={{ display: "flex", gap: 2 }}>
              {[0, 1].map((dk) => scrBtn(`DECK ${dk + 1}`, () => { loadTo(dk); setPickDeck(null); }, `Load to deck ${dk + 1}`, { padding: "1.2px 3px", background: pickDeck === dk ? "#1f4f9a" : "#1b1e22", borderColor: colors[dk] }))}
            </div>
            {scrBtn("✕", () => setPickDeck(null), "Cancel loading")}
          </div>
        )}
      </div>
    );
  };
  const fxDef = fxSel != null ? FXS[fxSel] : null;
  const fxBar = (big: boolean) => fxDef && (
    <div style={{ display: "flex", alignItems: "center", gap: 1.4, height: big ? 10 : 6, flexShrink: 0, background: "#16181b", borderTop: "0.4px solid #e3202a", fontSize: big ? 3 : 2.5, padding: "0 1px" }}>
      <b style={{ color: "#ff6a6a", minWidth: 13 }}>{fxDef.name}</b>
      {scrBtn("◀", () => setFxBeats((b) => b.map((x, i) => (i === fxSel ? Math.max(0, x - 1) : x))), "FX beats down")}
      <span style={{ minWidth: 9, textAlign: "center" }}>{beatsTxt(fxDef.beats[fxBeats[fxSel!]])}</span>
      {scrBtn("▶", () => setFxBeats((b) => b.map((x, i) => (i === fxSel ? Math.min(fxDef.beats.length - 1, x + 1) : x))), "FX beats up")}
      {FB_CODES.includes(fxDef.code) ? <>
        <span style={{ color: "#c8c8c8" }}>FDBK</span>
        <MiniSlider value={fxFb[fxSel!] < 0 ? 0.5 : fxFb[fxSel!]} min={0} max={1} step={0.01} aria="FX feedback" text={`${Math.round((fxFb[fxSel!] < 0 ? 0.5 : fxFb[fxSel!]) * 100)}%`}
          onChange={(y) => setFxFb((a) => a.map((x, i) => (i === fxSel ? y : x)))} />
      </> : <span style={{ color: "#6a6f74" }} title={`${fxDef.name} has no feedback parameter (guide appendix: beats, frequency, amount)`}>FDBK —</span>}
      {scrBtn("FREQ ◀", () => setFxFreq((x) => Math.max(-1, +(x - 0.4).toFixed(1))), "FX frequency lower")}
      <span style={{ minWidth: 12, textAlign: "center", fontSize: big ? 2.6 : 2.1 }}>{FREQ_TXT[freqBands(fxFreq)]}</span>
      {scrBtn("▶", () => setFxFreq((x) => Math.min(1, +(x + 0.4).toFixed(1))), "FX frequency higher")}
      <MiniSlider value={fxAmt[fxSel!]} min={0} max={1} step={0.01} aria="FX amount" text={`${Math.round(fxAmt[fxSel!] * 100)}%`}
        onChange={(y) => setFxAmt((a) => a.map((x, i) => (i === fxSel ? y : x)))} />
      <span style={{ minWidth: 6 }}>{Math.round(fxAmt[fxSel!] * 100)}%</span>
    </div>
  );
  const perfView = (
    <>
      <div style={{ display: "flex", gap: 0.8, flexShrink: 0 }}>{header(0)}{header(1)}</div>
      {layout === 1 ? (
        <div role="group" aria-label="Performance view, layout 1" style={{ flex: 1, minHeight: 0, display: "flex", gap: 0.6 }}>
          {vwave(0, 21, 58)}
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.5 }}>
            <div style={{ display: "flex", gap: 0.6 }}>{padStrip(0)}{padStrip(1)}</div>
            {libList(12, true)}
          </div>
          {vwave(1, 21, 58)}
        </div>
      ) : (
        <div role="group" aria-label={`Performance view, layout ${layout}`} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 0.6 }}>
          {hwave(0, layout === 3 ? 22 : 13)}{hwave(1, layout === 3 ? 22 : 13)}
          {layout === 2 && <><div style={{ display: "flex", gap: 0.6 }}>{padStrip(0)}{padStrip(1)}</div>{libList(5, false)}</>}
        </div>
      )}
      {fxBar(layout === 3)}
      <div style={{ display: "flex", gap: 0.8, height: 6, flexShrink: 0 }}>{info(0)}{info(1)}</div>
    </>
  );
  const libView = (
    <div style={{ flex: 1, display: "flex", gap: 0.8, minHeight: 0 }}>
      {panelOpen && (
        <div style={{ width: 22, display: "flex", flexDirection: "column", gap: 0.8, fontSize: 2.6, background: "#101215", padding: 0.8 }}>
          {scrBtn("Collection", () => { setPanel("collection"); setSel(0); }, "Collection", { background: panel === "collection" ? "#1f4f9a" : "#1b1e22" })}
          {scrBtn("Prepare", () => { setPanel("prepare"); setSel(0); }, "Prepare list", { background: panel === "prepare" ? "#1f4f9a" : "#1b1e22" })}
          {scrBtn("Source", () => go?.("library"), "Source (SUBMOTIF Library)")}
          <span style={{ fontSize: 2, color: "#6a6f74" }}>USB / SD / streaming sources: tracks come from the SUBMOTIF Library</span>
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.6 }}>
        <input value={search} onChange={(e) => { setSearch(e.target.value); setSel(0); }} placeholder="⌕ Search" aria-label="Search tracks"
          style={{ height: 4.6, fontSize: 2.6, background: "#1b1e22", color: "#e8eaec", border: "0.3px solid #3a3d41", borderRadius: 0.6, padding: "0 1px", boxSizing: "border-box" }} />
        {libList(15, false)}
      </div>
    </div>
  );
  const ccBtn = (label: string, on: boolean | null, onClick: () => void, aria: string, why?: string) => why
    ? <span key={aria} title={NA(why)} aria-label={aria} aria-disabled="true" style={{ border: "0.3px solid #2a2d31", borderRadius: 0.8, padding: 1.6, color: "#5a5f64", fontSize: 2.6, textAlign: "center" }}>{label}</span>
    : scrBtn(`${label}${on == null ? "" : on ? " · ON" : " · OFF"}`, onClick, aria, { padding: 1.6, fontSize: 2.6, background: on ? "#14532d" : "#1b1e22" }, on == null ? {} : { "aria-pressed": on });
  const ccView = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1.4, padding: 1.4, fontSize: 2.6 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1.2 }}>
        {ccBtn("QUANTIZE", quantize, () => setQuantize((q) => !q), "Quantize")}
        {ccBtn("CONTINUE", contin, () => setContin((c) => !c), "Continue")}
        {ccBtn("BEAT GRID EDIT", gridDeck != null, () => setGridDeck((g) => (g == null ? (decks[0]?.has_track ? 0 : decks[1]?.has_track ? 1 : null) : null)), "Beat grid edit")}
        {ccBtn("SPLIT CUE", v("output_mode", 0, 0) === 3, () => set("output_mode", 0, v("output_mode", 0, 0) === 3 ? 0 : 3), "Split cue")}
        {ccBtn("X FADER", xfOn, () => setXf(!xfOn), "Crossfader on/off")}
        {ccBtn("FADER ECHO", feOn, () => setFeOn((x) => !x), "Fader echo")}
        {ccBtn("PAD LOCK", padLock, () => setPadLock((x) => !x), "Pad lock")}
        {ccBtn("DAY MODE", dayMode, () => setDayMode((x) => !x), "Day mode")}
        {ccBtn("COMPUTER MODE", null, () => {}, "Computer mode", "computer (MIDI controller) mode — MIDI output to a computer")}
        {ccBtn("SAMPLER VOL", null, () => {}, "Sampler volume", "sampler — SUBMOTIF has no sample player")}
        {ccBtn("BT VOLUME", null, () => {}, "Bluetooth device volume", "Bluetooth audio input")}
        {ccBtn("LAYOUT", null, () => setView("layout"), "Layout menu")}
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 1.4 }}><span style={{ minWidth: 26 }}>STOP TIME</span>
        <MiniSlider value={stopTime} min={0} max={6} step={0.1} aria="Stop time" text={`${stopTime.toFixed(1)} s`} onChange={setStopTime} />
        <span style={{ minWidth: 8 }}>{stopTime.toFixed(1)} s</span></label>
      <label style={{ display: "flex", alignItems: "center", gap: 1.4 }}><span style={{ minWidth: 26 }}>X FADER CONTOUR</span>
        <MiniSlider value={[0, 2, 1][v("xf_curve", 0, 0)] ?? 0} min={0} max={2} step={1} aria="Crossfader contour" text={["smooth", "sharp cut", "club"][v("xf_curve", 0, 0)]}
          onChange={(y) => set("xf_curve", 0, [0, 2, 1][Math.round(y)])} />
        <span style={{ minWidth: 14 }}>{["smooth", "sharp cut", "club"][v("xf_curve", 0, 0)] ?? ""}</span></label>
      <label style={{ display: "flex", alignItems: "center", gap: 1.4 }}>FADER ECHO BEATS
        {scrBtn("◀", () => setFeBeats((b) => Math.max(0, b - 1)), "Fader echo beats down")}<span>{beatsTxt(FE_BEATS[feBeats])}</span>{scrBtn("▶", () => setFeBeats((b) => Math.min(FE_BEATS.length - 1, b + 1)), "Fader echo beats up")}
        <span style={{ width: 4 }} />FILTER RESONANCE {scrBtn("−", () => setFres((r) => Math.max(0, r - 1)), "Filter resonance down")}<span>{fres}</span>{scrBtn("+", () => setFres((r) => Math.min(15, r + 1)), "Filter resonance up")}</label>
      <label style={{ display: "flex", alignItems: "center", gap: 1.4 }}><span style={{ minWidth: 26 }}>FADER ECHO FEEDBACK</span>
        <MiniSlider value={feFb} min={0} max={1} step={0.01} aria="Fader echo feedback" text={`${Math.round(feFb * 100)}%`} onChange={setFeFb} />
        <span style={{ minWidth: 8 }}>{Math.round(feFb * 100)}%</span>
        <span style={{ width: 4 }} />SUM MAIN OUT TO MONO {scrBtn(v("master_mono", 0, 0) > 0.5 ? "ON" : "OFF", () => set("master_mono", 0, v("master_mono", 0, 0) > 0.5 ? 0 : 1), "Sum main out to mono",
          { background: v("master_mono", 0, 0) > 0.5 ? "#14532d" : "#1b1e22" }, { "aria-pressed": v("master_mono", 0, 0) > 0.5 })}</label>
      <div style={{ display: "flex", gap: 1, flexWrap: "wrap", marginTop: "auto" }}>
        {scrBtn("SOURCE", () => go?.("library"), "Source (SUBMOTIF Library)", { padding: 1.2 })}
        {(["Profile", "Settings", "Wi-Fi", "Bluetooth", "Record", "Engine Lighting"] as const).map((m) => (
          <span key={m} title={NA(m === "Wi-Fi" ? "Wi-Fi streaming services (Amazon Music, TIDAL, Beatport, SoundCloud, Dropbox) — not connected to SUBMOTIF" : m === "Bluetooth" ? "Bluetooth audio input" : m === "Record" ? "on-device recording to USB / SD (record out)" : m === "Engine Lighting" ? "lighting hardware (SoundSwitch / Hue / Nanoleaf)" : "device menu with no SUBMOTIF equivalent")}
            aria-disabled="true" style={{ border: "0.3px solid #2a2d31", borderRadius: 0.8, padding: 1.2, color: "#5a5f64" }}>{m}</span>
        ))}
      </div>
    </div>
  );
  const layoutView = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, padding: 2, fontSize: 3 }}>
      <b>LAYOUT</b>
      <div style={{ display: "flex", gap: 2 }}>{[1, 2, 3].map((k) => scrBtn(`VIEW ${k}`, () => setLayout(k), `Layout view ${k}`, { padding: 2, background: layout === k ? "#1f4f9a" : "#1b1e22" }, { "aria-pressed": layout === k }))}</div>
      <span style={{ fontSize: 2.6, color: "#8a8f94" }}>View 1: vertical waveforms, performance pads and library · View 2: horizontal waveforms, pads and library · View 3: horizontal waveforms and Main FX.</span>
      {scrBtn("✕", () => setView("cc"), "Close layout")}
    </div>
  );
  // Touch FX X/Y pad
  const xyRef = useRef<HTMLDivElement>(null);
  const xyAt = (e: React.PointerEvent) => { const b = xyRef.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)), y: Math.max(0, Math.min(1, 1 - (e.clientY - b.top) / b.height)) }; };
  const touchView = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 1.2, fontSize: 2.8 }}>
        {[0, 1, 2].map((k) => scrBtn(k === 2 ? "M" : String(k + 1), () => setTouch((s) => ({ ...s, deck: k, latch: false })), k === 2 ? "Touch FX on the main output" : `Touch FX on deck ${k + 1}`,
          { padding: "0.8px 2px", background: touch.deck === k ? "#1f4f9a" : "#1b1e22" }, { "aria-pressed": touch.deck === k }))}
        <span style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{touch.deck === 2 ? "MAIN" : decks[touch.deck]?.title ?? "—"}</span>
        <b style={{ color: touchActive ? "#ff6a6a" : "#8a8f94" }}>{tdef.name}{tdef.xBeats ? ` · ${beatsTxt(tBeats)}` : ""}</b>
        {scrBtn("✕", () => setView("perf"), "Close Touch FX")}
      </div>
      <div ref={xyRef} role="slider" tabIndex={0} aria-label={`Touch FX pad (${tdef.xs} ↔, ${tdef.ys} ↕)`} aria-valuenow={Number(touch.x.toFixed(2))} aria-valuetext={`x ${Math.round(touch.x * 100)}%, y ${Math.round(touch.y * 100)}%`}
        style={{ flex: 1, position: "relative", background: "radial-gradient(circle at 50% 50%, #2a1214, #0c0c0e)", border: "0.4px solid #e3202a55", borderRadius: 1, touchAction: "none", cursor: "crosshair" }}
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } const p = xyAt(e); setTouch((s) => ({ ...s, ...p, held: true })); }}
        onPointerMove={(e) => { if (!touch.held) return; const p = xyAt(e); setTouch((s) => ({ ...s, ...p })); }}
        onPointerUp={() => setTouch((s) => ({ ...s, held: false }))} onPointerCancel={() => setTouch((s) => ({ ...s, held: false }))}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTouch((s) => ({ ...s, latch: !s.latch })); } }}>
        <span style={{ position: "absolute", left: 1, bottom: 0.6, fontSize: 2.2, color: "#8a8f94" }}>{tdef.xs} →</span>
        <span style={{ position: "absolute", left: 1, top: 0.6, fontSize: 2.2, color: "#8a8f94" }}>↑ {tdef.ys}</span>
        {touchActive && <span style={{ position: "absolute", left: `${touch.x * 100}%`, top: `${(1 - touch.y) * 100}%`, width: 5, height: 5, margin: "-2.5px 0 0 -2.5px", borderRadius: 3, background: "#ff3030aa", boxShadow: "0 0 3px #ff3030" }} />}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 1.2, fontSize: 2.6 }}>
        {TOUCH.map((d, k) => scrBtn(d.name, () => setTouch((s) => ({ ...s, fx: k, latch: false })), `Touch FX ${d.name}`, { padding: "0.8px 1.2px", background: touch.fx === k ? "#5a0c10" : "#1b1e22" }, { "aria-pressed": touch.fx === k }))}
        <span>{tdef.slider}</span>
        <MiniSlider value={touch.slider} min={0} max={1} step={0.01} aria={`Touch FX ${tdef.slider.toLowerCase()}`} text={`${Math.round(touch.slider * 100)}%`} onChange={(y) => setTouch((s) => ({ ...s, slider: y }))} />
        {scrBtn("LATCH", () => setTouch((s) => ({ ...s, latch: !s.latch })), "Touch FX latch", { padding: "0.8px 1.2px", background: touch.latch ? "#14532d" : "#1b1e22" }, { "aria-pressed": touch.latch })}
      </div>
    </div>
  );
  const keyDeck = keyPage != null ? decks[keyPage] : undefined;
  const gd = gridDeck != null ? decks[gridDeck] : undefined;
  const gdt = gridDeck != null ? det(gridDeck) : null;
  const grid = (op: GridOp) => { if (gd?.asset_id && gdt?.grid?.id) api.correctGrid(gd.asset_id, gdt.grid.id, op).then(() => reload(gd.asset_id)).catch(fail); };
  const taps = useRef<number[]>([]);
  const gsr = gdt?.sample_rate ?? 44100, gfpb = gdt?.grid?.frames_per_beat ?? (gd?.bpm ? (gsr * 60) / gd.bpm : gsr / 2), gbeats = gdt?.grid?.beats ?? [];
  const nearestBeat = (fr: number) => gbeats.reduce((b, x) => (Math.abs(x - fr) < Math.abs(b - fr) ? x : b), gbeats[0] ?? fr);
  const locked = gdt?.grid?.status === "confirmed";

  const onBits = v("beat_fx_target", 0, 3);
  const engaged = v("beat_fx_on", 0, 0) > 0.5 ? `engine FX on: ${onBits & 64 ? "main" : [0, 1].filter((c) => onBits & (1 << c)).map((c) => `channel ${c + 1}`).join(" + ")}` : "engine FX off";
  const ch = (c: number) => {
    const x = KX[c];
    return (
      <g key={c}>
        {knob(x, 317, 11.5, { aria: `Channel ${c + 1} level`, value: v("trim", c, 0), min: -24, max: 12, def: 0, format: dbFmt, onChange: (y: number) => set("trim", c, y) })}
        {profile.bands.slice(0, 3).map((b, i) => {
          const floor = b.kill ? -26 : b.min;
          return <g key={b.control}>{knob(x, [362, 408, 455][i], 11.5, { aria: `Channel ${c + 1} ${["treble", "mid", "bass"][i]} EQ`, value: Math.max(v(b.control, c, 0), b.min), min: b.min, max: Math.min(b.max, 6), def: 0,
            floor: b.kill ? floor : undefined, format: (y: number) => (b.kill && y <= floor ? "kill" : dbFmt(y)), onChange: (y: number) => set(b.control, c, b.kill && y <= floor ? -80 : y) })}</g>;
        })}
        {knob(c ? 768 : 430, 138, 13.5, { aria: `Channel ${c + 1} filter`, value: v("color", c, 0), min: -1, max: 1, def: 0,
          format: (y: number) => (Math.abs(y) < 0.02 ? "off (centre)" : y < 0 ? `low-pass ${Math.round(-y * 100)}%` : `high-pass ${Math.round(y * 100)}%`), onChange: (y: number) => set("color", c, Math.abs(y) < 0.03 ? 0 : y) })}
        <Paddle x={FX_X[c]} ch={c} state={paddle[c]} setState={(s) => setPaddle(c, s)} />
        {rkey(MX[c], 412, 6, "", { fill: "#140606", ring: RLED, ringWidth: 0.5, aria: `Channel ${c + 1} headphone preview (cue)`, lit: v("cue", c, 0) > 0.5, color: "#ff2a2a",
          onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) })}
        <path d={`M${X(MX[c]) - 1.4} ${Y(413)}v-0.6a1.4 1.4 0 0 1 2.8 0v0.6`} fill="none" stroke={v("cue", c, 0) > 0.5 ? "#300" : "#ff4040"} strokeWidth={0.35} style={{ pointerEvents: "none" }} />
        <SMeter x={X(MX[c] - 1.6)} y={Y(430)} w={L(3.2)} h={L(54)} n={8} peak={t?.master_peak?.[c] ?? 0} label={`Main level ${c ? "right" : "left"}`} off="#2a0c0e" colors={["#ff2a2a", "#ff2a2a", "#ffffff"]} />
        <SFader x={X(FX_X[c] - 2)} y={Y(414)} w={L(4)} h={L(72)} aria={`Channel ${c + 1} fader`} value={v("fader", c, 1)} min={0} max={1} def={1} onChange={(y) => fader(c, y)}
          capw={L(34)} caph={L(10)} tickSide="none" capFill="url(#msp-fcap)" capLine="#f2f2f2" slotFill="#030303" />
      </g>
    );
  };

  return (
    <div>
      <Unit w={W} h={H} bg={BG} label="MIXSTREAM PRO+ standalone DJ controller" className="lic-unit">
        {/* headphones (top-left): MIX and VOLUME */}
        {knob(158, 133, 10.5, { aria: "Headphone mix (cue / main)", value: v("cue_mix", 0, 0.5), min: 0, max: 1, def: 0.5, format: (y) => `${Math.round((1 - y) * 100)}% cue / ${Math.round(y * 100)}% main`, onChange: (y) => set("cue_mix", 0, y) })}
        {knob(205, 133, 10.5, { aria: "Headphone volume", value: v("cue_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("cue_db", 0, y) })}
        {/* MAIN and SPEAKER (top-right) */}
        {knob(997, 133, 10.5, { aria: "Main level", value: v("master_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (y) => set("master_db", 0, y) })}
        {knob(1038, 133, 10.5, { aria: "Speaker level", value: 0.5, min: 0, max: 1, def: 0.5, disabled: true, title: NA("built-in speakers — SUBMOTIF plays through the audio interface outputs") })}
        {/* LIGHTING, CONTROL CENTER, Wi-Fi indicator */}
        {rkey(431, 191, 8.5, "", { fill: "#101010", ring: "#3a3a3a", ringWidth: 0.4, aria: "Lighting (Engine Lighting menu)", ...dead("Engine Lighting — lighting hardware (SoundSwitch, DMX, Philips Hue, Nanoleaf)") })}
        <circle cx={X(431)} cy={Y(191)} r={1.4} fill="#f4f4f4" style={{ pointerEvents: "none" }} />
        {rkey(768, 191, 8.5, "⚙", { size: 4.4, fill: "#101010", ring: "#3a3a3a", ringWidth: 0.4, textColor: "#f0f0f0", aria: "Control Center", lit: view === "cc" || view === "layout", color: "#3a3a3c",
          onClick: () => setView(view === "cc" || view === "layout" ? "perf" : "cc") })}
        <rect x={X(760)} y={Y(198)} width={L(16)} height={L(20)} fill="transparent"><title>{NA("Wi-Fi status: streaming and cloud services are not connected to SUBMOTIF")}</title></rect>

        {/* touchscreen */}
        <SScreen x={X(478)} y={Y(132)} w={L(247)} h={L(146)}>
          <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 2.8, color: "#e8eaec", background: "#050505", boxSizing: "border-box", padding: "0.6px 1px", gap: 0.8, filter: dayMode ? "invert(1) hue-rotate(180deg)" : undefined }}>
            <div style={{ display: "flex", alignItems: "center", gap: 2.4, height: 4.4, flexShrink: 0, color: "#c3c6ca", fontSize: 2.5 }}>
              <button type="button" onClick={() => setView(view === "lib" ? "perf" : "lib")} aria-label="Browse (library view)" style={{ ...sbtn, color: view === "lib" ? "#3aa0ff" : undefined }}>▤ Browse</button>
              <button type="button" onClick={() => { setView("lib"); setPanel("collection"); }} aria-label="Search" style={sbtn}>⌕ Search</button>
              <button type="button" onClick={() => setView(view === "touch" ? "perf" : "touch")} aria-label="Touch FX" aria-pressed={view === "touch"}
                style={{ ...sbtn, color: touch.latch ? "#ff6a6a" : view === "touch" ? "#3aa0ff" : undefined, animation: touch.latch && view !== "touch" ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }}>✦ Touch FX</button>
              <button type="button" onClick={() => setFeOn((x) => !x)} aria-label="Fader echo" aria-pressed={feOn} style={{ ...sbtn, color: feOn ? "#ff6a6a" : undefined }}>◢ Fader Echo</button>
              <button type="button" onClick={() => setQuantize((q) => !q)} aria-label="Quantize" aria-pressed={quantize}
                style={{ ...sbtn, padding: "0 1.2px", borderRadius: 0.5, background: quantize ? "#22c55e" : "#2a2d31", color: quantize ? "#000" : "#c3c6ca", fontWeight: 700 }}>Q</button>
              {contin && <span title="Continue is on">∞</span>}
              <span style={{ flex: 1 }} />
              <span title={NA("Wi-Fi streaming services")} style={{ color: "#5a5f64" }}>Wi-Fi ✕</span>
              <span>{new Date().toTimeString().slice(0, 5)}</span>
              <button type="button" onClick={() => setView(view === "cc" ? "perf" : "cc")} aria-label="Control Center (screen)" style={sbtn}>⚙</button>
            </div>
            {keyPage != null && keyDeck ? (
              <div style={{ display: "flex", alignItems: "center", gap: 1.6, height: 8, flexShrink: 0, background: "#16181b", padding: "0 1.4px", borderRadius: 0.6, fontSize: 3 }}>
                <b style={{ fontSize: 2.4 }}>KEY · DECK {keyPage + 1}</b>
                {scrBtn(keyDeck.keylock ? "♪ ON" : "♪ OFF", () => tr(keyPage, { action: "keylock", on: !keyDeck.keylock }), "Key lock", { background: keyDeck.keylock ? "#14532d" : "#1b1e22" }, { "aria-pressed": !!keyDeck.keylock })}
                {scrBtn("SYNC", () => {
                  const s = syncSemisFor(keyPage);
                  if (!keyDeck.playing || !decks[1 - keyPage]?.playing) { notify?.("Key Sync needs both decks playing", "warn"); return; }
                  if (s == null) { notify?.("Key Sync needs analysed keys on both decks", "warn"); return; }
                  setKey(keyPage, s); if (!keyDeck.keylock) tr(keyPage, { action: "keylock", on: true });
                }, "Key sync")}
                {scrBtn("−", () => setKey(keyPage, (keyShift[keyPage] ?? 0) - 1), "Key down one semitone", { width: 6 })}
                <span style={{ minWidth: 14, textAlign: "center", color: "#3aa0ff" }}>{camShift(det(keyPage)?.summary?.camelot, keyShift[keyPage] ?? 0) ?? "—"}{(keyShift[keyPage] ?? 0) ? ` (${(keyShift[keyPage] ?? 0) > 0 ? "+" : ""}${keyShift[keyPage]})` : ""}</span>
                {scrBtn("+", () => setKey(keyPage, (keyShift[keyPage] ?? 0) + 1), "Key up one semitone", { width: 6 })}
                {scrBtn("RESET", () => setKey(keyPage, 0), "Reset key")}
                <span style={{ flex: 1 }} />
                {scrBtn("✕", () => setKeyPage(null), "Close key menu")}
              </div>
            ) : null}
            {gridDeck != null && gd?.has_track ? (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, flexShrink: 0, background: "#16181bf2", padding: "0.6px 1px", border: `0.4px solid ${colors[gridDeck]}`, borderRadius: 0.6, fontSize: 2.4 }}>
                <b style={{ width: "100%", fontSize: 2.6 }}>BEAT GRID EDIT · DECK {gridDeck + 1} · {gd.title}{locked ? " 🔒" : ""}</b>
                {scrBtn("DOWNBEAT ◀", () => grid({ op: "shift", frames: -Math.round(gfpb) }), "Downbeat left", {}, { disabled: locked })}
                {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(gfpb) }), "Downbeat right", {}, { disabled: locked })}
                {scrBtn("SHIFT ◀", () => grid({ op: "shift", frames: -Math.round(gsr * 0.005) }), "Shift grid left", {}, { disabled: locked })}
                {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(gsr * 0.005) }), "Shift grid right", {}, { disabled: locked })}
                {scrBtn("ANCHOR", () => { if (gbeats.length) grid({ op: "shift", frames: Math.round((gd.position_frames ?? 0) - nearestBeat(gd.position_frames ?? 0)) }); }, "Insert anchor at the playhead", {}, { disabled: locked })}
                {scrBtn("BPM −", () => gdt?.grid?.bpm && grid({ op: "set_bpm", bpm: Math.round((gdt.grid.bpm - 0.05) * 100) / 100 }), "Decrease BPM", {}, { disabled: locked })}
                <span style={{ fontSize: 3 }}>{gdt?.grid?.bpm ? gdt.grid.bpm.toFixed(2) : "—"}</span>
                {scrBtn("BPM +", () => gdt?.grid?.bpm && grid({ op: "set_bpm", bpm: Math.round((gdt.grid.bpm + 0.05) * 100) / 100 }), "Increase BPM", {}, { disabled: locked })}
                {scrBtn("/2", () => grid({ op: "halve" }), "Halve BPM", {}, { disabled: locked })}
                {scrBtn("2X", () => grid({ op: "double" }), "Double BPM", {}, { disabled: locked })}
                {scrBtn("TAP", () => {
                  const now = performance.now(); taps.current = [...taps.current.filter((x) => now - x < 3000), now];
                  if (taps.current.length >= 4) { const iv = (taps.current[taps.current.length - 1] - taps.current[0]) / (taps.current.length - 1); grid({ op: "set_bpm", bpm: Math.round((60000 / iv) * 100) / 100 }); }
                }, "Tap tempo", {}, { disabled: locked })}
                {scrBtn("RESET", () => { if (gd.asset_id) api.reanalyze(gd.asset_id).then(() => reload(gd.asset_id)).catch(fail); }, "Reset beat grid (re-analyse)", {}, { disabled: locked })}
                {scrBtn(locked ? "🔒" : "LOCK", () => grid({ op: "confirm" }), "Lock beat grid", {}, { disabled: locked })}
                {scrBtn("✕", () => setGridDeck(null), "Close beat grid edit")}
              </div>
            ) : null}
            {view === "lib" ? libView : view === "cc" ? ccView : view === "layout" ? layoutView : view === "touch" ? touchView : perfView}
          </div>
        </SScreen>

        {/* browse block: BACK, LOAD 1, BROWSE (turn / push; SHIFT + push: Prepare), LOAD 2, VIEW */}
        {key(512, 307, 541, 318, "BACK", { size: 2.2, aria: "Back",
          onClick: () => { if (pickDeck != null) setPickDeck(null); else if (keyPage != null) setKeyPage(null); else if (gridDeck != null) setGridDeck(null); else if (view === "layout") setView("cc"); else if (view !== "perf") setView("perf"); } })}
        {rkey(566, 312, 5.8, "1", { size: 2.6, fill: "#0e0e0e", ring: "#d8d8d8", ringWidth: 0.35, aria: "Load 1 (double press: instant double of deck 2; SHIFT: unload)", onClick: () => loadKey(0) })}
        {rkey(634, 312, 5.8, "2", { size: 2.6, fill: "#0e0e0e", ring: "#d8d8d8", ringWidth: 0.35, aria: "Load 2 (double press: instant double of deck 1; SHIFT: unload)", onClick: () => loadKey(1) })}
        {knob(600, 312, 10, pickDeck != null
          ? { aria: "Browse (deck to load)", value: pickDeck, min: 0, max: 1, def: 0, format: (y) => `deck ${Math.round(y) + 1}`, onChange: (y) => setPickDeck(Math.round(y)), pointer: "none" }
          : { aria: "Browse", value: Math.min(sel, Math.max(0, shown.length - 1)), min: 0, max: Math.max(1, shown.length - 1), def: 0, format: (y) => shown[Math.round(y)]?.title ?? "—",
            onChange: (y) => { if (view !== "lib") setView("lib"); setSel(Math.max(0, Math.min(shown.length - 1, Math.round(y)))); }, pointer: "none" })}
        {rkey(600, 312, 5, "", { aria: "Browse push (select / load; SHIFT: add to Prepare)", fill: "url(#msp-cap)", ring: "#2a2a2c", color: "#3a3a4a",
          onClick: () => { if (anyShift) { clearShift(); prepare(); return; } if (view !== "lib") { setView("lib"); return; } if (pickDeck != null) { loadTo(pickDeck); setPickDeck(null); } else setPickDeck(0); } })}
        {key(659, 307, 688, 318, "VIEW", { size: 2.2, aria: "View (hold: Control Center; SHIFT: layout View 1–3)", lit: view === "cc", color: "#4a4a4c",
          onDown: () => { viewDid.current = false; viewHold.current = window.setTimeout(() => { viewHold.current = null; viewDid.current = true; setView("cc"); }, 600); },
          onUp: () => {
            if (viewHold.current) { window.clearTimeout(viewHold.current); viewHold.current = null; }
            if (viewDid.current) return;
            viewDid.current = true;
            if (anyShift) { clearShift(); if (view === "lib") setPanelOpen((p) => !p); else { const nx = (layout % 3) + 1; setLayout(nx); notify?.(`View ${nx}`, "ok"); } return; }
            setView(view === "perf" ? "lib" : "perf");
          } })}

        {/* FX SELECT: one effect at a time (press the lit key again: off); the title reads the engine state back */}
        {FXS.map((d, i) => {
          const [x0, y0] = [[578, 348], [603, 348], [578, 368], [603, 368]][i];
          return key(x0, y0, x0 + 19, y0 + 14, d.key, { size: 2.1, fill: "#0e0e0e", ring: fxSel === i ? "#ff3030" : "#b0161e", ringWidth: 0.6, textColor: "#ff3a3a", lit: fxSel === i, color: "#6a0c12", litText: "#ffe6e6",
            aria: `FX select ${d.name.toLowerCase()}`, onClick: () => setFxSel(fxSel === i ? null : i),
            title: `${d.name}${fxSel === i ? ` — selected; ${engaged}` : ""} (press again: deselect; the channel paddles switch it on)` });
        })}

        {[0, 1].map(ch)}

        <SFader x={X(565)} y={Y(530)} w={L(70)} h={L(4)} horizontal aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} onChange={xfOn ? xfader : undefined}
          format={(y) => (xfOn ? `${Math.round(y * 100)}` : "crossfader off (Control Center)")} capw={L(7)} caph={L(28)} tickSide="none" capFill="url(#msp-xcap)" capLine="#f2f2f2" slotFill="#030303" />

        {/* deck sections */}
        <Side {...sideProps(0)} />
        <Side {...sideProps(1)} />
      </Unit>
    </div>
  );
}
