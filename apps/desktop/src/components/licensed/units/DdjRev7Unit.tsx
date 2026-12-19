// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) DDJ-REV7 two-channel motorised scratch
// controller (battle layout: deck | mixer | deck). Geometry: measured in pixels on the official top-down product image
// (pioneerdj.com product page, left deck + mixer, 2.012 px/mm, unit width 732 mm per the operating instructions'
// specifications) — the right deck is the left deck translated by +488.9 mm (cross-correlation of the two decks on the
// operating instructions' "Top panel" drawing). Panel depth 360 mm (the spec's 382.2 mm includes rear jacks and front
// knobs). The front panel (MIC, CH 1/2 CURVE, CROSSFADER, PHONES, AUX) is drawn as a band below the top panel from the
// manual's "Front panel" drawing (2.169 px/mm). Colours sampled from the product image. No manufacturer logos.
// Behaviour follows the DDJ-REV7 operating instructions (Serato DJ Pro): motorised platters (turn with playback at 33/45
// rpm; touching scratches), On Jog Displays (Waveform / Virtual Deck / Artwork / DJ Logo, digital marker), STOP TIME,
// tempo with ±8/16/50 %, KEY LOCK, SYNC, SLIP, CENSOR, KEY −/+ (key sync / reset), AUTO LOOP / ½X / 2X, deck pads,
// Instant Scratch (scratch sounds = the "Scratch Bank" crate), performance pad modes, browse/LOAD/Instant Doubles, the
// Utility settings on the jog display (hold BACK), FX SELECT + effect levers, Smooth Echo, Silent Cue, headphones cue
// fader, CH curves / crossfader curve + reverse. Beat FX = the manual's 20 effects as engine effects (ADR-092): ONE-SHOT SPIN /
// ONE-SHOT BRAKE (once per engage), DUCK DOWN (engine roll that fades while lowering its pitch), HP/LP FILTER with the
// fine-fluctuation sub parameter, FADER SYNTH SINE/SAW/SQUARE (base level −3…+3, scale sub parameter; played with the
// channel fader, which then no longer sets the volume — the manual says so). Behaviour table: scratchpad behaviour/lic-ddjrev7.md.
import { memo, ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, fmtTime, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { SFader, SJog, SKnob, SMeter, SPush, SScreen, Unit } from "../../rig/Svg";
import { dbFmt, NA, type ControllerProps } from "./common";

const W = 732, HT = 360, FY = 366, H = 416;      // top panel depth, front band origin, total drawing height
const DX = 488.9;                                  // right deck = left deck + DX
const JX = 121, JY = 231.3, RD = 34.5, DS = 0.95;  // platter centre, display layout radius and its scale (screen r ≈ 33 mm)
const CHX = [324.6, 407.4];                        // channel fader centres
const LEG = "#e4e4e4", SUBBG = "#7c7c7c", SUBTX = "#161616";
const BLUE = "#2a8cff", AMBER = "#f0a828", RED = "#ff3b36";
const SAMPLER_WHY = "the DJ software's sampler (SUBMOTIF has no sample player)";
const MIC_WHY = "microphone inputs (hardware input not available in SUBMOTIF)";
const INPUT_WHY = "input selector (each channel plays its deck; PHONO/LINE inputs and a second computer are hardware inputs)";
const FLIP_WHY = "Serato Flip (the DJ software's hot-cue sequence recorder) is not in SUBMOTIF";
const SCRATCH_CRATE = "Scratch Bank";

// ---------------------------------------------------------------------------------------------------------------
// Static artwork helpers (mm).
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x: number, y: number, s: string, size = 2.6, fill = LEG, w = 700, anchor = "middle") =>
  `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${(size >= 2 ? size * 1.15 : size).toFixed(2)}" fill="${fill}" font-weight="${w}" text-anchor="${anchor}">${esc(s)}</text>`;
const SUB = (x: number, y: number, w: number, s: string, size = 1.85) =>
  `<rect x="${(x - w / 2).toFixed(2)}" y="${(y - 1.75).toFixed(2)}" width="${w}" height="3" rx=".3" fill="${SUBBG}"/>${T(x, y + 0.65, s, size, SUBTX, 700)}`;
const LINE = (x1: number, y1: number, x2: number, y2: number, c = "#9a9a9a", w = 0.45) => `<path d="M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}" stroke="${c}" stroke-width="${w}"/>`;
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const DOTS = (cx: number, cy: number, r: number, n = 11, a0 = -135, a1 = 135, c = "#e8e8e8", s = 0.42) =>
  Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); return `<circle cx="${(cx + r * Math.cos(rad(a))).toFixed(2)}" cy="${(cy + r * Math.sin(rad(a))).toFixed(2)}" r="${s}" fill="${c}"/>`; }).join("");
const ENDS = (cx: number, cy: number, r: number) => [-140, 140].map((a) => LINE(cx + (r - 2.6) * Math.cos(rad(a)), cy + (r - 2.6) * Math.sin(rad(a)), cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a)), "#e8e8e8", 0.5)).join("");
const ARC = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => `${(cx + r * Math.cos(rad(a))).toFixed(2)} ${(cy + r * Math.sin(rad(a))).toFixed(2)}`;
  return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};
/** Centre-detent pot: position p ∈ [−1, 1] with 0 dB at 12 o'clock (TRIM −∞…+9, EQ −∞…+6 as printed). */
const c2db = (p: number, lo: number, hi: number) => (p < 0 ? p * -lo : p * hi);
const db2c = (db: number, lo: number, hi: number) => Math.max(-1, Math.min(1, db < 0 ? db / -lo : db / hi));
/** MASTER LEVEL: −∞ … 0 dB (printed dot, ~2 o'clock) … +5 dB; BOOTH LEVEL −∞ … 0 dB (audio taper). */
const m2db = (p: number) => (p >= 0.72 ? (5 * (p - 0.72)) / 0.28 : p <= 0.002 ? -60 : Math.max(-60, 40 * Math.log10(p / 0.72)));
const db2m = (db: number) => (db >= 0 ? 0.72 + (db / 5) * 0.28 : db <= -59.9 ? 0 : 0.72 * Math.pow(10, db / 40));
const b2db = (p: number) => (p <= 0.002 ? -60 : Math.max(-60, Math.min(0, 40 * Math.log10(p))));
const db2b = (db: number) => (db <= -59.9 ? 0 : Math.min(1, Math.pow(10, db / 40)));
const beatTxt = (b: number) => (b >= 1 ? String(Math.round(b * 100) / 100) : Math.abs(b - 1 / 3) < 1e-3 ? "1/3" : Math.abs(b - 0.75) < 1e-3 ? "3/4" : `1/${Math.round(1 / b)}`);
const clampN = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

const DEFS = `<defs>
<linearGradient id="rev7-top" x1="0" y1="0" x2=".55" y2="1"><stop stop-color="#555555"/><stop offset=".3" stop-color="#3e3e3e"/><stop offset="1" stop-color="#242424"/></linearGradient>
<linearGradient id="rev7-plat" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#353535"/><stop offset=".45" stop-color="#262626"/><stop offset="1" stop-color="#1a1a1a"/></linearGradient>
<linearGradient id="rev7-mixtop" x1="0" y1="0" x2=".3" y2="1"><stop stop-color="#262626"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="rev7-mixlow" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1e1e1e"/><stop offset="1" stop-color="#141414"/></linearGradient>
<pattern id="rev7-brush" width="60" height=".9" patternUnits="userSpaceOnUse"><rect width="60" height=".3" fill="#fff" fill-opacity=".04"/><rect x="13" y=".5" width="31" height=".2" fill="#000" fill-opacity=".18"/></pattern>
<linearGradient id="rev7-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2a2a2a"/><stop offset=".1" stop-color="#1c1c1c"/><stop offset="1" stop-color="#121212"/></linearGradient>
<radialGradient id="rev7-knob" cx="40%" cy="32%" r="75%"><stop stop-color="#5a5a5c"/><stop offset=".5" stop-color="#2c2c2e"/><stop offset="1" stop-color="#0e0e0f"/></radialGradient>
<radialGradient id="rev7-cap" cx="40%" cy="35%" r="70%"><stop stop-color="#444446"/><stop offset="1" stop-color="#1c1c1d"/></radialGradient>
<radialGradient id="rev7-chrome" cx="38%" cy="32%" r="75%"><stop stop-color="#ffffff"/><stop offset=".45" stop-color="#b4b4b4"/><stop offset=".8" stop-color="#6a6a6a"/><stop offset="1" stop-color="#3a3a3a"/></radialGradient>
<radialGradient id="rev7-trim" cx="40%" cy="32%" r="75%"><stop stop-color="#c8c8c8"/><stop offset=".6" stop-color="#8a8a8a"/><stop offset="1" stop-color="#4a4a4a"/></radialGradient>
<linearGradient id="rev7-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".3" stop-color="#a8a8a8"/><stop offset=".55" stop-color="#e4e4e4"/><stop offset=".8" stop-color="#8a8a8a"/><stop offset="1" stop-color="#d8d8d8"/></linearGradient>
<linearGradient id="rev7-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f4f4f4"/><stop offset=".35" stop-color="#b8b8b8"/><stop offset=".5" stop-color="#ffffff"/><stop offset=".65" stop-color="#9a9a9a"/><stop offset="1" stop-color="#5a5a5a"/></linearGradient>
<linearGradient id="rev7-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#5a5a5a"/><stop offset=".3" stop-color="#d8d8d8"/><stop offset=".5" stop-color="#ffffff"/><stop offset=".7" stop-color="#c0c0c0"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
<linearGradient id="rev7-tcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8a8a8a"/><stop offset=".25" stop-color="#f6f6f6"/><stop offset=".5" stop-color="#bcbcbc"/><stop offset=".55" stop-color="#5a5a5a"/><stop offset=".6" stop-color="#d4d4d4"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient>
<radialGradient id="rev7-start" cx="40%" cy="35%" r="70%"><stop stop-color="#9a9a9a"/><stop offset=".55" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1e1e1e"/></radialGradient>
<linearGradient id="rev7-lever" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".45" stop-color="#1e1e1e"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<radialGradient id="rev7-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff5a7a"/><stop offset=".55" stop-color="#b8204a"/><stop offset="1" stop-color="#3a0a1a"/></radialGradient>
</defs>`;

function deckArt(ox: number, right: boolean): string {
  const x = (v: number) => v + ox;
  const s: string[] = [];
  s.push(`<rect x="${x(1.6)}" y="1.6" width="236" height="115.4" rx="3" fill="url(#rev7-top)"/><rect x="${x(1.6)}" y="1.6" width="236" height="115.4" rx="3" fill="url(#rev7-brush)"/>`);
  s.push(`<rect x="${x(1.6)}" y="117.6" width="236" height="241" rx="3" fill="url(#rev7-plat)" stroke="#0c0c0c" stroke-width=".6"/>`);
  s.push(LINE(x(1.6), 117.3, x(237.6), 117.3, "#0a0a0a", 0.8));
  // tempo slider housing and scale
  s.push(`<rect x="${x(17)}" y="11.5" width="129.4" height="25" rx="3.2" fill="#0a0a0a" stroke="#5c5c5c" stroke-width=".5"/>`);
  s.push(`<rect x="${x(18.7)}" y="13.2" width="126" height="21.6" rx="2.4" fill="#151515" stroke="#2c2c2c" stroke-width=".4"/>`);
  s.push(`<rect x="${x(27)}" y="22.8" width="109" height="2.4" rx="1" fill="#000"/>`);
  s.push(LINE(x(31), 38, x(132), 38, "#d0d0d0", 0.45));
  for (let i = 0; i <= 10; i++) s.push(LINE(x(31 + i * 10.1), 38, x(31 + i * 10.1), i === 5 ? 41.4 : 39.6, "#d0d0d0", 0.45));
  s.push(T(x(31), 43.6, "−", 2.8), T(x(132), 44.4, "+", 3));
  if (!right) s.push(`<path d="M${x(113.4)} 3.6v3.4h3" fill="none" stroke="#bdbdbd" stroke-width=".4"/>`, T(x(119.4), 9.2, "⏻", 3, "#cfcfcf", 500));
  s.push(T(x(32.2), 51.6, "TEMPO", 2.4, LEG, 700, "start"), T(x(32.2), 55.2, "RANGE", 2.4, LEG, 700, "start"));
  s.push(T(x(68.6), 53.6, "RESET", 2.4), T(x(97), 51.6, "KEY", 2.4), T(x(97), 55.2, "LOCK", 2.4));
  s.push(T(x(127.6), 51.4, "SYNC", 2.5), SUB(x(127.6), 55.3, 7.4, "OFF", 1.6));
  // browse
  s.push(`<circle cx="${x(206)}" cy="21" r="13.3" fill="#0e0e0e" stroke="url(#rev7-ring)" stroke-width="1.1"/>`);
  s.push(T(x(195.3), 43.3, "— UTILITY", 1.85), SUB(x(195.4), 58, 10.6, "VIEW", 1.7));
  s.push(T(x(214), 40.6, "•• INST. DOUBLES", 1.85), SUB(x(214), 61.6, 17, "PREPARE", 1.7));
  // loop row, deck pads row
  s.push(LINE(x(57), 78.4, x(69), 78.4, "#bdbdbd", 0.5), SUB(x(36.8), 86.6, 32.5, "ACTIVE"), SUB(x(79.2), 86.6, 14, "IN"), SUB(x(98.7), 86.6, 14.5, "OUT"));
  s.push(`<rect x="${x(87.4)}" y="76.2" width="3.2" height="6.4" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/><rect x="${x(87.9)}" y="78.6" width="2.2" height="3.4" fill="#d8d8d8"/>`);
  s.push(T(x(143.8), 70.8, "SLIP", 2.6), T(x(162.8), 70.8, "CENSOR", 2.6), T(x(206.2), 70.8, "KEY", 2.6));
  s.push(SUB(x(143.8), 86.6, 14, "WAKE UP"), SUB(x(162.8), 86.6, 14, "REVERSE"), SUB(x(196.4), 86.6, 14, "KEY SYNC"), SUB(x(216.2), 86.6, 14, "KEY RESET"));
  s.push(`<rect x="${x(204.3)}" y="76.2" width="4.2" height="6.4" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/><rect x="${x(204.9)}" y="78.6" width="3" height="3.4" fill="#d8d8d8"/>`);
  s.push(LINE(x(57), 103.2, x(69), 103.2, "#bdbdbd", 0.5), LINE(x(174.5), 103.2, x(185.5), 103.2, "#bdbdbd", 0.5));
  s.push(SUB(x(196.4), 112, 14, "SAVED LOOP", 1.6), SUB(x(216.2), 112, 14, "SAMPLER", 1.6));
  s.push(`<rect x="${x(204.3)}" y="101.2" width="4.2" height="6.4" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/><rect x="${x(204.9)}" y="103.6" width="3" height="3.4" fill="#d8d8d8"/>`);
  // platter surround: notch marker, STOP TIME scale, pitch bend / 33-45 legends
  s.push(`<path d="M${x(119.4)} 117.8h3.2v2.6l-1.6 1.4-1.6-1.4z" fill="#e8e8e8"/>`);
  s.push(T(x(206), 125.6, "STOP TIME", 2.4), DOTS(x(206), 137.5, 8.2, 7, -130, 130, "#e8e8e8", 0.45));
  s.push(`<path d="M${x(194.2)} 147.6h2.2v-3.2h2.2" fill="none" stroke="#e8e8e8" stroke-width=".5"/><path d="M${x(213.2)} 144.4h1.8l2.6 3.2h1.6" fill="none" stroke="#e8e8e8" stroke-width=".5"/>`);
  s.push(`<path d="M${x(207.5)} 155.8c1.6 0 2.6 1.1 2.6 2.4s-1.2 2.4-2.6 2.4-2.6-1.2-2.6-2.4l0-2.4z" fill="#e0e0e0"/>`);
  s.push(T(x(36.6), 337.8, "PITCH BEND", 2.5), SUB(x(36.6), 350.8, 33, "− WAVEFORM ZOOM +", 1.7));
  s.push(`<rect x="${x(34.4)}" y="341.2" width="4.2" height="5.4" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/><rect x="${x(35)}" y="343.2" width="3" height="2.8" fill="#d8d8d8"/>`);
  s.push(T(x(171), 337.6, "•• DIGITAL MARKER ON/OFF", 1.85), SUB(x(171), 351, 33, "◀ DISPLAY MODE ▶", 1.7));
  s.push(`<rect x="${x(168.9)}" y="341.2" width="4.2" height="5.4" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/><rect x="${x(169.5)}" y="343.2" width="3" height="2.8" fill="#d8d8d8"/>`);
  s.push(`<circle cx="${x(210.5)}" cy="333.5" r="19.4" fill="#0e0e0e"/>`);
  if (right) {
    s.push(`<circle cx="${x(163.2)}" cy="21.4" r="5.4" fill="#0c0c0c" stroke="#5a5a5a" stroke-width=".4"/>`);
    s.push(`<path d="M${x(160.4)} 21.4h5.6M${x(159.6)} 20.4h1.6v2h-1.6zM${x(165.2)} 20.4h1.6v2h-1.6z" fill="none" stroke="#e8e8e8" stroke-width=".45"/>`);
    s.push(T(x(163.2), 30.2, "P’NT DJ", 1.9));
  }
  return s.join("");
}

function mixerArt(): string {
  const s: string[] = [];
  s.push(`<rect x="238.4" y="1.6" width="255.2" height="356.9" rx="2" fill="url(#rev7-mixlow)"/>`);
  s.push(`<path d="M238.4 3.6Q238.4 1.6 240.4 1.6H491.6Q493.6 1.6 493.6 3.6V117.4H445.6Q443.8 117.4 442.6 118.8L420.6 146.4Q419.4 147.8 417.6 147.8H314.4Q312.6 147.8 311.4 146.4L289.4 118.8Q288.2 117.4 286.4 117.4H238.4Z" fill="url(#rev7-mixtop)"/>`);
  s.push(`<path d="M238.4 3.6Q238.4 1.6 240.4 1.6H491.6Q493.6 1.6 493.6 3.6V117.4H445.6Q443.8 117.4 442.6 118.8L420.6 146.4Q419.4 147.8 417.6 147.8H314.4Q312.6 147.8 311.4 146.4L289.4 118.8Q288.2 117.4 286.4 117.4H238.4Z" fill="url(#rev7-brush)" stroke="#060606" stroke-width=".6"/>`);
  s.push(LINE(238.2, 1.6, 238.2, 358.5, "#050505", 0.8), LINE(493.8, 1.6, 493.8, 358.5, "#050505", 0.8));
  for (const side of [0, 1]) {
    const m = (x: number) => (side ? 732 - x : x);
    const fx = m(263.5), ex = m(303.5);
    // input selector, trim, filter
    s.push(T(fx, 10.6, "PHONO/", 2.1), T(fx, 14.2, "LINE", 2.1), T(fx - 11.4, 14.2, "▭ A", 2.0), T(fx + 11.4, 14.2, "▭ B", 2.0));
    s.push(`<path d="M${fx - 6.5} 15.4v1h13v-1" fill="none" stroke="#bdbdbd" stroke-width=".35"/>`, DOTS(fx, 16.4, 3.4, 3, -60, 60, "#d8d8d8", 0.35));
    s.push(T(fx, 34.4, "TRIM", 2.6), DOTS(fx, 45.5, 8.8), ENDS(fx, 45.5, 8.4), T(fx - 8.6, 56.6, "−∞", 2.1), T(fx + 9, 56.6, "+9", 2.1));
    s.push(T(fx, 59.8, "FILTER", 2.7), `<path d="${ARC(fx, 71, 9.8, -140, 140)}" fill="none" stroke="#e8e8e8" stroke-width=".8"/>`, T(fx - 7.8, 82.6, "LPF", 2.1), T(fx + 7.8, 82.6, "HPF", 2.1));
    // EQ column
    for (const [lab, y] of [["HI", 21], ["MID", 46], ["LOW", 70.5]] as [string, number][]) {
      s.push(T(ex, y - 10.8, lab, 2.6), DOTS(ex, y, 9.2), ENDS(ex, y, 8.8), T(ex - 9, y + 11.2, "−∞", 2.1), T(ex + 9.4, y + 11.2, "+6", 2.1));
    }
    // FX SELECT, LOCK ON / ON, paddle housing
    s.push(T(fx, 96, "FX SELECT", 2.6));
    if (side === 0) s.push(SUB(249, 112.6, 10, "BEAT FX", 1.5), SUB(263.5, 112.6, 17, "SOFTWARE FX", 1.5));
    else s.push(SUB(469, 112.6, 10, "BANK A", 1.5), SUB(484, 112.6, 10, "BANK B", 1.5));
    s.push(T(m(296), 102.6, "LOCK", 2.3), T(m(296), 106.4, "ON", 2.3), T(m(297.4), 123, "ON", 2.3));
    const hx = side ? 401 : 302.5;
    s.push(`<rect x="${hx}" y="102" width="28.5" height="23.6" rx="2.6" fill="#0c0c0c" stroke="#4a4a4a" stroke-width=".55"/><rect x="${hx + 2.2}" y="104.2" width="24.1" height="19.2" rx="1.6" fill="#050505" stroke="#262626" stroke-width=".4"/>`);
    // PARAMETER 1 / SILENT CUE
    s.push(T(m(256.2), 130, "PARAMETER 1", 2.4), SUB(m(256.5), 145.8, 24, "◀ PARAMETER 2 ▶", 1.55), T(m(280.5), 130, "SILENT CUE", 2.4));
    s.push(`<rect x="${m(side ? 257.6 : 253.9) - 0}" y="134.2" width="3.7" height="6.6" rx=".4" fill="#111" stroke="#444" stroke-width=".3"/>`);
    // pad mode subs
    const px0 = side ? 372 : 244.5;
    ["PITCH PLAY", "SLICER LOOP", "SAVED FLIP", "SCRATCH BANK"].forEach((l, i) => s.push(SUB(px0 + i * 30 + 12.75, 165.6, 24.6, l, 1.6)));
  }
  // centre: booth / master, name, FX display, beat keys, level/depth
  s.push(T(346.5, 10.4, "BOOTH LEVEL", 2.5), DOTS(346.5, 21, 9.2), ENDS(346.5, 21, 8.8), T(338.6, 33.6, "−∞", 2.1), T(353.8, 33.6, "0", 2.1));
  s.push(T(385.5, 10.4, "MASTER LEVEL", 2.5), DOTS(385.5, 21, 9.2), ENDS(385.5, 21, 8.8), T(377.4, 33.6, "−∞", 2.1), T(394, 33.6, "+5dB", 1.9), T(396.2, 16.4, "0dB", 1.7));
  s.push(`<circle cx="392.2" cy="16" r=".9" fill="#f0f0f0"/>`);
  s.push(T(366, 41.6, "MOTORIZED DJ CONTROLLER", 2.2, "#d8d8d8"), T(366, 49, "DDJ-REV7", 5.6, "#f2f2f2", 800));
  s.push(`<rect x="347.6" y="53.6" width="38.2" height="16.4" rx="1.6" fill="#1a1a1a" stroke="#3a3a3a" stroke-width=".5"/>`);
  s.push(SUB(348, 89.6, 15, "◀PARAMETER", 1.5), SUB(366.8, 89.6, 14, "AUTO BPM", 1.5), SUB(385.6, 89.6, 15, "PARAMETER▶", 1.5));
  s.push(T(366.5, 101.8, "LEVEL / DEPTH", 2.5), DOTS(366.5, 114, 8.8, 7, -140, 140), ENDS(366.5, 114, 8.4), T(357.4, 126, "MIN", 2.1), T(375.8, 126, "MAX", 2.1));
  s.push(`<rect x="356.8" y="133" width="20.6" height="14.2" rx="1.8" fill="#0c0c0c" stroke="#3a3a3a" stroke-width=".5"/>`);
  // sampler volume, smooth echo
  s.push(T(254.6, 227.4, "SAMPLER", 2.4), T(254.6, 231.2, "VOLUME", 2.4), DOTS(254.6, 239.5, 6.6, 7, -140, 140), T(247.6, 249.4, "−∞", 2), T(261.2, 249.4, "0", 2));
  s.push(T(254.6, 256.8, "SMOOTH ECHO", 2.4), SUB(254.6, 272.4, 17, "SAMPLER FX", 1.55));
  // channel fader scales and slots
  for (const cx of CHX) {
    for (let i = 0; i <= 10; i++) { const y = 250.5 + i * 4; s.push(LINE(cx - 13, y, cx - 2.2, y, "#d8d8d8", 0.6), LINE(cx + 2.2, y, cx + 13, y, "#d8d8d8", 0.6)); }
    s.push(`<rect x="${cx - 1.6}" y="243" width="3.2" height="54" rx="1" fill="#000" stroke="#2a2a2a" stroke-width=".3"/>`);
  }
  // meter box
  s.push(`<rect x="351" y="236.5" width="31" height="63" rx="1.4" fill="#000" stroke="#3a3a3a" stroke-width=".6"/><path d="M352 270L381 249.8V237.5H352Z" fill="#fff" fill-opacity=".07"/>`);
  s.push(T(357, 241.2, "CH1", 2.1), T(366.4, 241.2, "MASTER", 2.1), T(376.4, 241.2, "CH2", 2.1));
  ["12", "9", "6", "3", "0", "−3", "−6", "−15", "−24"].forEach((l, i) => { const y = 249.7 + i * 5.48; s.push(T(360.5, y, l, 1.9, "#bdbdbd", 600), T(372.5, y, l, 1.9, "#bdbdbd", 600)); });
  s.push(T(360.5, 297, "dB", 1.8, "#9a9a9a"), T(372.5, 297, "dB", 1.8, "#9a9a9a"));
  // headphones
  const hp = (x: number) => `<path d="M${x - 1.5} 229.6v-.9a1.5 1.5 0 0 1 3 0v.9" fill="none" stroke="${LEG}" stroke-width=".4"/><rect x="${x - 1.7}" y="229" width=".7" height="1.2" fill="${LEG}"/><rect x="${x + 1}" y="229" width=".7" height="1.2" fill="${LEG}"/>`;
  s.push(hp(449.4), T(457.2, 230.6, "LEVEL", 2.4), hp(473.6), T(480.2, 230.6, "MIX", 2.4));
  s.push(DOTS(455.5, 239.5, 6.6, 7, -140, 140), T(448.4, 249.4, "−∞", 2), T(461.8, 249.4, "0", 2), DOTS(478.5, 239.5, 6.6, 7, -140, 140), T(472, 249.4, "CUE", 1.8), T(487.2, 249.4, "MASTER", 1.8));
  s.push(LINE(469.6, 255.6, 469.6, 265.6, "#d8d8d8", 0.5), LINE(487.6, 255.6, 487.6, 265.6, "#d8d8d8", 0.5), T(469.6, 268.6, "CH 1", 1.9), T(487.6, 268.6, "CH 2", 1.9));
  s.push(`<rect x="466" y="259.4" width="25" height="2.2" rx=".8" fill="#050505" stroke="#3a3a3a" stroke-width=".3"/>`);
  // crossfader
  s.push(T(366, 315.2, "MAGVEL FADER PRO", 2.4, "#e8e8e8", 800));
  s.push(LINE(344.5, 320, 344.5, 330.6, "#d8d8d8", 0.6), LINE(344.5, 336.4, 344.5, 347, "#d8d8d8", 0.6), LINE(387.5, 320, 387.5, 330.6, "#d8d8d8", 0.6), LINE(387.5, 336.4, 387.5, 347, "#d8d8d8", 0.6));
  s.push(`<rect x="338.6" y="332.4" width="54.8" height="2.4" rx="1" fill="#000" stroke="#2a2a2a" stroke-width=".3"/>`);
  return s.join("");
}

// Front panel band (manual "Front panel" drawing, x = (px − 172) / 2.169; band y = FY + (py − 435) / 2.169).
const fy = (y: number) => FY + y;
function frontArt(): string {
  const s: string[] = [];
  s.push(`<rect x="0" y="${FY}" width="${W}" height="${H - FY - 1}" rx="3" fill="url(#rev7-front)" stroke="#060606" stroke-width=".7"/>`);
  s.push(T(366, fy(-0.8), "FRONT PANEL", 1.8, "#6a6a6a", 600));
  // MIC section
  s.push(T(131, fy(6.6), "MIC", 2.4), LINE(52, fy(5.8), 126, fy(5.8), "#bdbdbd", 0.4), LINE(136, fy(5.8), 210, fy(5.8), "#bdbdbd", 0.4));
  s.push(T(107.4, fy(17.2), "LEVEL", 2.1), LINE(87, fy(16.4), 100, fy(16.4), "#bdbdbd", 0.35), LINE(115, fy(16.4), 128, fy(16.4), "#bdbdbd", 0.35));
  s.push(T(159.5, fy(17.2), "EQ", 2.1), LINE(138, fy(16.4), 155, fy(16.4), "#bdbdbd", 0.35), LINE(164, fy(16.4), 181, fy(16.4), "#bdbdbd", 0.35));
  s.push(T(57.4, fy(24.4), "OFF", 1.8), T(64.6, fy(24.4), "ON", 1.8), T(72.4, fy(22.2), "TALK", 1.7), T(72.4, fy(24.4), "OVER", 1.7));
  ([[95, "MIC 1", "−∞", "0"], [120.8, "MIC 2", "−∞", "0"], [146.6, "LOW", "−12", "+12"], [172.9, "HI", "−12", "+12"], [198.7, "ECHO", "MIN", "MAX"]] as [number, string, string, string][]).forEach(([x, l, a, b]) => {
    s.push(T(x, fy(24.4), l, 2.1), DOTS(x, fy(35), 7.2, 11, -135, 135, "#d8d8d8", 0.35), T(x - 6.2, fy(45), a, 1.8), T(x + 6.2, fy(45), b, 1.8));
  });
  // CH CURVE / CROSSFADER
  for (const [x0, lab] of [[291.8, "CH 1 CURVE"], [439.8, "CH 2 CURVE"]] as [number, string][]) {
    s.push(T(x0, fy(6.6), lab, 2.2), LINE(x0 - 15, fy(5.8), x0 - 9.6, fy(5.8), "#bdbdbd", 0.4), LINE(x0 + 9.6, fy(5.8), x0 + 15, fy(5.8), "#bdbdbd", 0.4));
    s.push(T(x0 - 13.3, fy(12.6), "REVERSE", 1.8), T(x0 - 13.3, fy(15), "ON", 1.8), T(x0 - 13.3, fy(43), "OFF", 1.8));
    s.push(DOTS(x0 + 13, fy(29), 6.8, 11, -135, 135, "#d8d8d8", 0.35));
    s.push(`<path d="M${x0 + 7} ${fy(40)}h2.6M${x0 + 16.4} ${fy(40.4)}l3-1.6v1.6z" stroke="#d8d8d8" stroke-width=".5" fill="#d8d8d8"/><path d="M${x0 + 11.4} ${fy(20.6)}l3-1.4v1.4z" fill="#d8d8d8"/>`);
  }
  s.push(T(366, fy(6.6), "CROSSFADER", 2.2), LINE(347, fy(5.8), 355, fy(5.8), "#bdbdbd", 0.4), LINE(377, fy(5.8), 385, fy(5.8), "#bdbdbd", 0.4));
  s.push(T(339.3, fy(12.6), "REVERSE", 1.8), T(339.3, fy(15), "ON", 1.8), T(339.3, fy(43), "OFF", 1.8));
  s.push(T(366, fy(12.6), "FEELING", 1.8), T(366, fy(15), "ADJUST", 1.8), DOTS(366, fy(29), 6.8, 11, -135, 135, "#d8d8d8", 0.35), T(359.6, fy(40.2), "LIGHT", 1.6), T(372.6, fy(40.2), "HEAVY", 1.6));
  s.push(T(391.4, fy(15), "CURVE", 1.8), DOTS(391.4, fy(29), 6.8, 11, -135, 135, "#d8d8d8", 0.35), T(386, fy(40.4), "⋏", 2), T(397, fy(40.4), "⊓", 2));
  // PHONES / AUX
  s.push(T(519, fy(13.2), "PHONES", 2.1), `<circle cx="507.6" cy="${fy(29)}" r="4.6" fill="#050505" stroke="#8a8a8a" stroke-width=".8"/><circle cx="507.6" cy="${fy(29)}" r="2.6" fill="#000"/>`);
  s.push(LINE(512.6, fy(29), 529.4, fy(29), "#8a8a8a", 0.4), `<circle cx="533" cy="${fy(29)}" r="2.8" fill="#050505" stroke="#8a8a8a" stroke-width=".7"/><circle cx="533" cy="${fy(29)}" r="1.5" fill="#000"/>`);
  s.push(T(611.6, fy(13.6), "AUX", 2.2), LINE(590, fy(12.8), 606, fy(12.8), "#bdbdbd", 0.4), LINE(617, fy(12.8), 634, fy(12.8), "#bdbdbd", 0.4));
  s.push(T(590.6, fy(24.4), "OFF", 1.7), T(597.6, fy(21.4), "LINE", 1.7), T(605.6, fy(24.4), "PORTABLE", 1.7), T(626.6, fy(24.4), "LEVEL", 2.1));
  s.push(DOTS(626.6, fy(35), 7.2, 11, -135, 135, "#d8d8d8", 0.35), T(620.4, fy(45), "−∞", 1.8), T(632.8, fy(45), "0", 1.8));
  return s.join("");
}

const BG = DEFS + `<rect x="0" y="0" width="${W}" height="${HT}" rx="4" fill="#0a0a0a"/>` + deckArt(0, false) + deckArt(DX, true) + mixerArt() + frontArt()
  + `<rect x=".3" y=".3" width="${W - 0.6}" height="${HT - 0.6}" rx="4" fill="none" stroke="#050505" stroke-width=".8"/>`;

// ---------------------------------------------------------------------------------------------------------------
// Beat FX catalogue (operating instructions, "Beat FX types and settings") mapped to the engine's beat FX.
// t: engine type; null: not available. lv: BEAT ◀/▶ is a fixed integer list sent as `beat_fx_time` (FADER SYNTH base level −3…+3);
// shape: `beat_fx_shape` of the voice (SINE 0, SAW 0.5, SQUARE 1); fill: FILL OUT fill sound; rnd: the list ends with R (random).
type FxDef = { t: number | null; min: number; max: number; pct?: boolean; lv?: number[]; fill?: boolean; shape?: number; rnd?: boolean; why?: string };
const SYNTH_LV = [-3, -2, -1, 0, 1, 2, 3];
const FXC: Record<string, FxDef> = {
  ECHO: { t: 1, min: 1 / 32, max: 16 }, "TIME SWEEP ECHO": { t: 17, min: 1 / 32, max: 16 }, "DUCKING ECHO": { t: 18, min: 1 / 32, max: 16 },
  "ECHO OUT": { t: 19, min: 1 / 32, max: 16 }, "FILL OUT": { t: 20, min: 1, max: 1, fill: true },
  SPIRAL: { t: 3, min: 1 / 16, max: 16 }, HELIX: { t: 15, min: 1 / 16, max: 16 }, "HELIX OUT": { t: 21, min: 1 / 16, max: 2 },
  DELAY: { t: 0, min: 1 / 32, max: 4 }, REVERB: { t: 4, min: 0, max: 0, pct: true }, "ONE-SHOT SPIN": { t: 34, min: 1 / 16, max: 64 },
  "ONE-SHOT BRAKE": { t: 35, min: 1 / 16, max: 64 }, "DUCK DOWN": { t: 41, min: 1 / 16, max: 2, rnd: true }, FLANGER: { t: 6, min: 1 / 16, max: 64 }, PHASER: { t: 7, min: 1 / 16, max: 64 },
  "HP FILTER": { t: 22, min: 1 / 16, max: 64 }, "LP FILTER": { t: 23, min: 1 / 16, max: 64 },
  TRANS: { t: 10, min: 1 / 16, max: 16 }, ROLL: { t: 11, min: 1 / 16, max: 16 },
  "FADER SYNTH SINE": { t: 24, min: 1, max: 1, lv: SYNTH_LV, shape: 0 }, "FADER SYNTH SAW": { t: 24, min: 1, max: 1, lv: SYNTH_LV, shape: 0.5 }, "FADER SYNTH SQUARE": { t: 24, min: 1, max: 1, lv: SYNTH_LV, shape: 1 },
};
/** Stored FX SELECT assignments from before ADR-092: SPIN / BRAKE were the unit's keys for BACK SPIN / VINYL BRAKE; the manual lists
 *  them as ONE-SHOT SPIN / ONE-SHOT BRAKE. FADER SYNTH was one saw voice. */
const OLD_FX: Record<string, string> = { SPIN: "ONE-SHOT SPIN", BRAKE: "ONE-SHOT BRAKE", "FADER SYNTH": "FADER SYNTH SAW" };
const DUCK_LEN = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2];
/** What the effect does, from the manual (key tooltips). */
const FX_NOTE: Record<string, string> = {
  "ONE-SHOT SPIN": "once per engage: BEAT = reverse playback time, then silence until the lever is released; LEVEL/DEPTH = balance and playback speed; sub parameter = brake speed",
  "ONE-SHOT BRAKE": "once per engage: BEAT = effect time, then the sound stays stopped until the lever is released; LEVEL/DEPTH = balance and playback speed; sub parameter = spin speed",
  "DUCK DOWN": "a roll that fades out while lowering its pitch; BEAT 1/16…2 or R (random); LEVEL/DEPTH = balance and mute amount; sub parameter = fade-out time",
  "FADER SYNTH SINE": "synth voice: BEAT = base level −3…+3, LEVEL/DEPTH = synth volume, sub parameter = scale; the CHANNEL FADER plays it and no longer sets the volume while it is on (manual)",
  "FADER SYNTH SAW": "synth voice: BEAT = base level −3…+3, LEVEL/DEPTH = synth volume, sub parameter = scale; the CHANNEL FADER plays it and no longer sets the volume while it is on (manual)",
  "FADER SYNTH SQUARE": "synth voice: BEAT = base level −3…+3, LEVEL/DEPTH = synth volume, sub parameter = scale; the CHANNEL FADER plays it and no longer sets the volume while it is on (manual)",
};
// Sub parameter (SHIFT + ◀/▶; manual "Beat FX types and settings") per effect → engine beat FX sub-parameter control.
// 1–9 maps to 0…1 ((n − 1)/8); TRANS Duty n → n/10; FILL OUT = output beats 1/2/4 (→ `beat_fx_time`); DUCK DOWN =
// fade-out time → `beat_fx_param` ((n − 1)/8; the engine's roll gets quieter each pass, 1 = fastest); ONE-SHOT SPIN brake speed /
// ONE-SHOT BRAKE spin speed → `beat_fx_param` (n − 1)/8; HP/LP FILTER "cycle to finely fluctuate" → `beat_fx_fine` (n − 1)/8, sent
// only once moved (the manual gives no factory value or off state); FADER SYNTH scale → `beat_fx_scale` through SYNTH_SCALE_ID
// and always sent; HELIX OUT fade-out time 1 (short) … 9 (long) → `beat_fx_param` (1 = no fade) and is always sent (the unit's
// default 5 differs from the engine's no-fade default). Untouched (`undefined`) sends the engine default.
// `names`: value names shown in the tooltip of the sub parameter read-out.
type SubDef = { lab: string; id: string; def: number; f: (n: number) => number; steps?: number[]; always?: boolean; na?: string; names?: string[] };
const lin = (n: number) => (n - 1) / 8;
const HPF_S: SubDef = { lab: "HPF", id: "beat_fx_hpf", def: 1, f: lin };
const SPEED_S: SubDef = { lab: "SPEED", id: "beat_fx_rate", def: 5, f: lin };
/** FADER SYNTH scale 1…9: AUTO SCALE, MAJOR, MINOR, MINOR H, JAPANESE, CHINESE, HAWAIIAN, RYUKYU, 2OCT ANALOG → engine scale ids.
 *  AUTO SCALE plays MAJOR (no key detection in the engine); the four national scales are textbook note sets (the manual names only). */
const SYNTH_SCALES = ["AUTO SCALE", "MAJOR", "MINOR", "MINOR H", "JAPANESE", "CHINESE", "HAWAIIAN", "RYUKYU", "2OCT ANALOG"], SYNTH_SCALE_ID = [2, 2, 3, 4, 7, 8, 9, 10, 0];
const SYNTH_S: SubDef = { lab: "SCALE", id: "beat_fx_scale", def: 1, f: (n) => SYNTH_SCALE_ID[n - 1] ?? 2, always: true, names: SYNTH_SCALES };
const FINE_S: SubDef = { lab: "FINE", id: "beat_fx_fine", def: 1, f: lin };
const SUBP: Record<string, SubDef> = {
  ECHO: HPF_S, "DUCKING ECHO": HPF_S, "ECHO OUT": HPF_S, REVERB: HPF_S,
  "TIME SWEEP ECHO": { lab: "RATE", id: "beat_fx_rate", def: 5, f: lin },
  "FILL OUT": { lab: "BEATS", id: "beat_fx_time", def: 1, f: (n) => n, steps: [1, 2, 4] },
  DELAY: { lab: "SWING", id: "beat_fx_swing", def: 1, f: lin },
  SPIRAL: SPEED_S, HELIX: SPEED_S,
  "ONE-SHOT SPIN": { lab: "BRAKE", id: "beat_fx_param", def: 5, f: lin }, "ONE-SHOT BRAKE": { lab: "SPIN", id: "beat_fx_param", def: 5, f: lin },
  "HELIX OUT": { lab: "FADE", id: "beat_fx_param", def: 5, f: (n) => 0.94 * lin(n), always: true },
  "DUCK DOWN": { lab: "FADE", id: "beat_fx_param", def: 5, f: lin },
  FLANGER: { lab: "DEPTH", id: "beat_fx_mod_depth", def: 5, f: lin }, PHASER: { lab: "DEPTH", id: "beat_fx_mod_depth", def: 5, f: lin },
  "HP FILTER": FINE_S, "LP FILTER": FINE_S,
  TRANS: { lab: "DUTY", id: "beat_fx_param", def: 5, f: (n) => n / 10 },
  ROLL: { lab: "MUTE", id: "beat_fx_mute", def: 5, f: lin },
  "FADER SYNTH SINE": SYNTH_S, "FADER SYNTH SAW": SYNTH_S, "FADER SYNTH SQUARE": SYNTH_S,
};
/** Engine defaults of every sub-parameter control (sent for effects that do not use it). */
const SUB_DEF: Record<string, number> = { beat_fx_hpf: 0, beat_fx_swing: 0, beat_fx_rate: -1, beat_fx_mod_depth: -1, beat_fx_mute: -1, beat_fx_param: -1, beat_fx_shape: -1, beat_fx_fine: -1, beat_fx_scale: 0 };
const FX_NAMES = Object.keys(FXC);
const PRINT = ["ECHO", "ONE-SHOT SPIN", "FLANGER", "REVERB", "ONE-SHOT BRAKE", "DUCK DOWN"];
const SHORT: Record<string, string> = { "DUCK DOWN": "DUCK\nDOWN", "TIME SWEEP ECHO": "T.SWEEP", "DUCKING ECHO": "DUCKING", "HELIX OUT": "HELIX\nOUT", "HP FILTER": "HPF", "LP FILTER": "LPF", "ECHO OUT": "ECHO\nOUT", "FILL OUT": "FILL\nOUT",
  "ONE-SHOT SPIN": "SPIN", "ONE-SHOT BRAKE": "BRAKE", "FADER SYNTH SINE": "SYNTH\nSINE", "FADER SYNTH SAW": "SYNTH\nSAW", "FADER SYNTH SQUARE": "SYNTH\nSQUARE" };
const BEATS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];
const REV_PCT = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
// FILL OUT ◀/▶ = fill sound 1…7, R (8 = random) → `beat_fx_shape` (n − 1)/8. DUCK DOWN ◀/▶ = 1/16…2 beats, R (random): the
// list ends with 0 = R, which sends a length drawn at random from DUCK_LEN (re-drawn whenever the effect is released; the manual
// publishes only "R (random)").
const FILLS = [1, 2, 3, 4, 5, 6, 7, 8];
const fillTxt = (n: number) => (n >= 8 ? "R" : String(n));
const fxVals = (name: string | null) => { const d = name ? FXC[name] : null; return !d ? BEATS : d.fill ? FILLS : d.lv ?? (d.pct ? REV_PCT : [...BEATS.filter((b) => b >= d.min - 1e-9 && b <= d.max + 1e-9), ...(d.rnd ? [0] : [])]); };
const FX_TRIG = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 3 / 4, 1];
// FILTER knob effect types (Setting Utility FX BANK tab) → engine colour FX.
const FILTER_TYPES: [string, number][] = [["FILTER", 0], ["DUB ECHO", 5], ["NOISE", 2], ["PITCH", 7], ["WIDE FILTER", 8]];

// Pad modes.
type PMode = "hot" | "roll" | "saved" | "sampler" | "pitch" | "slicer" | "flip" | "scratch";
type DMode = "hot" | "scratch" | "saved" | "sampler";
const PMODE_NAME: Record<PMode, string> = { hot: "HOT CUE", roll: "ROLL", saved: "SAVED LOOP", sampler: "SAMPLER", pitch: "PITCH PLAY", slicer: "SLICER LOOP", flip: "SAVED FLIP", scratch: "SCRATCH BANK" };
const HOT_COL = ["#ff4a3a", "#ff8a2a", "#2a8cff", "#ffd030", "#34d86a", "#e070ff", "#20d8e8", "#8a7aff"];
const ROLL_RANGES = [[1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4], [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8], [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16], [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32]];
const PITCH_RANGES: Record<string, number[]> = { up: [4, 5, 6, 7, 0, 1, 2, 3], mid: [0, 1, 2, 3, -4, -3, -2, -1], down: [-3, -2, -1, 0, -7, -6, -5, -4] };
const PR_ORDER = ["down", "mid", "up"];
const DOMAINS = [2, 4, 8, 16, 32, 64];
const QUANTS = [1 / 8, 1 / 4, 1 / 2, 1];
const RANGES = [8, 16, 50];

/** Camelot / key name → tonic pitch class of the relative major (for KEY SYNC). */
function keyPc(s?: { key: string | null; camelot: string | null } | null): number | null {
  const c = s?.camelot?.match(/^(\d{1,2})([AB])$/i);
  if (c) { const n = Number(c[1]), maj = c[2].toUpperCase() === "B"; const tonic = (((n - 8) * 7) % 12 + 12 + (maj ? 0 : 9)) % 12; return maj ? tonic : (tonic + 3) % 12; }
  const k = s?.key?.match(/^([A-G])([#b♯♭]?)\s*(m|min|minor)?/i);
  if (!k) return null;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let pc = base[k[1].toUpperCase()] + (k[2] === "#" || k[2] === "♯" ? 1 : k[2] === "b" || k[2] === "♭" ? -1 : 0);
  if (k[3]) pc += 3;
  return ((pc % 12) + 12) % 12;
}
const wrap12 = (x: number) => { let v = ((x % 12) + 12) % 12; if (v > 6) v -= 12; return v; };

// Utility settings (hold BACK) + Setting Utility items reachable here because SUBMOTIF is the host application.
type Cfg = { seXf: number; seCh: number; seHot: number; seSilent: number; seLoad: number; seBeats: number; seTrig: number; seLevel: number;
  torque: number; jogBrt: number; ledBrt: number; slipFlash: number; slipLit: number; filterType: number;
  slots: string[]; banks: [string[], string[]]; bank: number | null };
const CFG0: Cfg = { seXf: 0, seCh: 0, seHot: 1, seSilent: 0, seLoad: 0, seBeats: 1, seTrig: 0, seLevel: 18, torque: 1, jogBrt: 4, ledBrt: 2, slipFlash: 1, slipLit: 0, filterType: 0,
  slots: [...PRINT], banks: [[...PRINT], [...PRINT]], bank: null };
const SE_BEATS = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8];
const SE_TRIG = [0, 1 / 2, 1, 2, 4];
type UItem = { name: string; vals?: string[]; key?: keyof Cfg; eng?: "phones" | "booth"; ctl?: { id: string; v: number[]; d?: number }; act?: "save" | "reset"; na?: string };
const ONOFF = ["ON", "OFF"];
const UTIL: UItem[] = [
  { name: "SMOOTH ECHO ▸ CROSSFADER", vals: ONOFF, key: "seXf" }, { name: "SMOOTH ECHO ▸ CH FADER", vals: ONOFF, key: "seCh" },
  { name: "SMOOTH ECHO ▸ HOT CUE", vals: ONOFF, key: "seHot" }, { name: "SMOOTH ECHO ▸ SILENT CUE", vals: ONOFF, key: "seSilent" },
  { name: "SMOOTH ECHO ▸ LOAD", vals: ONOFF, key: "seLoad" }, { name: "SMOOTH ECHO ▸ BEATS", vals: SE_BEATS.map(beatTxt), key: "seBeats" },
  { name: "SMOOTH ECHO ▸ BEATS TO TRIGGER (XF)", vals: SE_TRIG.map((b) => (b ? beatTxt(b) : "0")), key: "seTrig" },
  { name: "SMOOTH ECHO ▸ LEVEL", vals: Array.from({ length: 37 }, (_, i) => String(i)), key: "seLevel" },
  { name: "MIC ECHO BEATS", na: MIC_WHY }, { name: "POWER MANAGEMENT", na: "unit power management (hardware standby)" },
  { name: "DEMO/S.SAVER", na: "unit demo / screen saver (device menu)" }, { name: "MOTOR TORQUE", vals: ["LOW", "HI"], key: "torque" },
  { name: "TALKOVER MODE", na: MIC_WHY }, { name: "TALKOVER LEVEL", na: MIC_WHY }, { name: "MIC LOW CUT", na: MIC_WHY },
  { name: "PHONES OUT", vals: ["STEREO", "MONO SPLIT"], eng: "phones" }, { name: "MIC TO BOOTH", na: MIC_WHY },
  { name: "MIC LMT (MSTR)", na: MIC_WHY }, { name: "MIC LMT (BOOTH)", na: MIC_WHY },
  { name: "MASTER OUT", vals: ["STEREO", "MONO"], ctl: { id: "master_mono", v: [0, 1] } },
  { name: "MASTER ATT.", vals: ["0dB", "-6dB", "-12dB"], ctl: { id: "master_att", v: [0, -6, -12] } },
  { name: "MASTER LIMITER", vals: ["OFF", "ON"], ctl: { id: "master_limiter", v: [0, 1], d: 1 } },
  { name: "BOOTH OUT", vals: ["STEREO", "MONO"], eng: "booth" }, { name: "BOOTH ATT.", vals: ["0dB", "-6dB", "-12dB"], ctl: { id: "booth_att", v: [0, -6, -12] } },
  { name: "JOG DISP. BRT.", vals: ["1", "2", "3", "4", "5"], key: "jogBrt" }, { name: "LED BRIGHTNESS", vals: ["1", "2", "3"], key: "ledBrt" },
  { name: "SLIP FLASHING", vals: ["DISABLE", "ENABLE"], key: "slipFlash" }, { name: "SLIP LIT TYPE", vals: ["LIT", "BLINK"], key: "slipLit" },
  { name: "MIDI MODE", na: "MIDI mode (the unit's MIDI output to other software)" }, { name: "FACTORY RESET", vals: ["cancel", "reset"], act: "reset" },
  { name: "FILTER TYPE (FX BANK)", vals: FILTER_TYPES.map((f) => f[0]), key: "filterType" }, { name: "SAVE FX BANK", vals: ["—", "BANK A", "BANK B"], act: "save" },
];
const STORE = "rev7.cfg", LOOPS = "rev7.loops";
/** Saved-loop slot assignment (the loops themselves are memory loops in the library; `lib` = stored there). */
type Saved = { start: number; end: number; lib?: boolean } | null;
type SavedLoop = { start: number; end: number; id: string };

// ---------------------------------------------------------------------------------------------------------------
/** Platter top (aluminium ring, strobe dots, control vinyl), drawn over SJog and rotated with the motor. */
const PlatterBody = memo(function PlatterBody({ cx, cy }: { cx: number; cy: number }) {
  const rows: [number, number, number][] = [[100.5, 160, 0.78], [97.4, 136, 1.05], [94.4, 160, 0.7]];
  return (
    <g>
      <circle cx={cx} cy={cy} r={106.3} fill="none" stroke="url(#rev7-ring)" strokeWidth={3.6} />
      <circle cx={cx} cy={cy} r={104.2} fill="#0b0b0b" />
      <circle cx={cx} cy={cy} r={102.8} fill="#181818" stroke="#e6e6e6" strokeWidth={0.5} />
      {rows.map(([r, n, s]) => Array.from({ length: n }, (_, i) => {
        const a = (i * 2 * Math.PI) / n;
        return <circle key={`${r}-${i}`} cx={cx + r * Math.sin(a)} cy={cy - r * Math.cos(a)} r={i % 2 ? s * 0.8 : s} fill="#dcdcdc" />;
      }))}
      <circle cx={cx} cy={cy} r={92.6} fill="#202121" stroke="#e8e8e8" strokeWidth={1} />
      {Array.from({ length: 36 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={38 + i * 1.5} fill="none" stroke={i % 9 === 4 ? "#0c0c0c" : "#2e2e2e"} strokeWidth={i % 9 === 4 ? 0.9 : 0.25} />)}
      <circle cx={cx} cy={cy} r={91} fill="none" stroke="#111" strokeWidth={0.6} />
      <path d={`M${cx - 62} ${cy - 60}A86 86 0 0 1 ${cx + 30} ${cy - 82}`} fill="none" stroke="#fff" strokeOpacity={0.05} strokeWidth={10} />
    </g>
  );
});

/** Endless rotary encoder with push (rotary selector): drag/arrow/wheel to turn, click/Enter to press. */
function Encoder({ x, y, r, aria, text, onStep, onPress, title }: { x: number; y: number; r: number; aria: string; text: string; onStep: (d: number) => void; onPress: () => void; title: string }) {
  const drag = useRef<{ y: number; acc: number; moved: boolean } | null>(null);
  return (
    <g role="slider" aria-label={aria} aria-valuetext={text} tabIndex={0} className="s-knob" style={{ cursor: "ns-resize" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const g = drag.current; if (!g) return;
        g.acc += g.y - e.clientY; g.y = e.clientY;
        while (Math.abs(g.acc) >= 8) { const s = Math.sign(g.acc); onStep(-s); g.acc -= s * 8; g.moved = true; }
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) onPress(); drag.current = null; }} onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => onStep(Math.sign(e.deltaY))}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { onStep(1); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { onStep(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress(); e.preventDefault(); }
      }}>
      <title>{title}</title>
      <circle cx={x} cy={y} r={r} fill="url(#rev7-chrome)" stroke="#050505" strokeWidth={0.6} />
      <circle cx={x} cy={y} r={r * 0.9} fill="none" stroke="#2a2a2a" strokeWidth={r * 0.14} strokeDasharray=".7 .9" />
      <circle cx={x} cy={y} r={r * 0.72} fill="url(#rev7-knob)" stroke="#0a0a0a" strokeWidth={0.4} />
      <circle cx={x} cy={y} r={r * 0.45} fill="url(#rev7-cap)" />
    </g>
  );
}

/** Three-position slide switch (input selector, MIC OFF/ON/TALKOVER, AUX): drawn disabled with the reason. */
function Slide3({ x, y, w, h, pos, aria, names, why }: { x: number; y: number; w: number; h: number; pos: number; aria: string; names: string[]; why: string }) {
  const lx = x - w / 2 + 2.6 + pos * ((w - 5.2) / 2);
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled>
      <title>{NA(why)}</title>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1.2} fill="#1a1a1a" stroke="#5a5a5a" strokeWidth={0.5} />
      <rect x={lx - 2.6} y={y - h / 2 + 0.7} width={5.2} height={h - 1.4} rx={0.8} fill="#3a3a3a" stroke="#7a7a7a" strokeWidth={0.4} />
      <path d={`M${lx - 0.8} ${y - h / 2 + 1.6}v${h - 3.2}M${lx + 0.8} ${y - h / 2 + 1.6}v${h - 3.2}`} stroke="#d0d0d0" strokeWidth={0.4} />
      {names.map((nm, i) => <rect key={nm} role="radio" aria-label={`${aria}: ${nm}`} aria-checked={pos === i} aria-disabled x={x - w / 2 + (i * w) / 3} y={y - h / 2} width={w / 3} height={h} fill="transparent" />)}
    </g>
  );
}

/** Two-position vertical toggle (REVERSE ON/OFF on the front panel). */
function Toggle2({ x, y, on, aria, onToggle, title }: { x: number; y: number; on: boolean; aria: string; onToggle: () => void; title: string }) {
  return (
    <g role="switch" aria-label={aria} aria-checked={on} tabIndex={0} style={{ cursor: "pointer" }} onClick={onToggle}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}>
      <title>{title}</title>
      <rect x={x - 6.4} y={y - 9.6} width={12.8} height={19.2} rx={1.6} fill="#0a0a0a" stroke="#8a8a8a" strokeWidth={0.6} />
      <rect x={x - 3.4} y={y - 6.8} width={6.8} height={13.6} rx={0.8} fill="#1c1c1c" stroke="#4a4a4a" strokeWidth={0.4} />
      <rect x={x - 2.8} y={on ? y - 6.2 : y + 0.4} width={5.6} height={5.8} rx={0.6} fill="#5a5a5a" stroke="#9a9a9a" strokeWidth={0.4} />
    </g>
  );
}

type Lever = "off" | "lock" | "mom";
/** Effect lever: up = LOCK ON (stays), centre = off, down = ON while held (springs back). Blue LED in the cap. */
function Paddle({ hx, state, onSet, lit, aria, title }: { hx: number; state: Lever; onSet: (s: Lever) => void; lit: boolean; aria: string; title: string }) {
  const dy = state === "lock" ? -4.4 : state === "mom" ? 4.4 : 0;
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={state === "lock" ? "LOCK ON" : state === "mom" ? "ON" : "off"} aria-valuemin={-1} aria-valuemax={1}
      aria-valuenow={state === "lock" ? 1 : state === "mom" ? -1 : 0} style={{ cursor: "pointer", touchAction: "none" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") { onSet(state === "lock" ? "off" : "lock"); e.preventDefault(); }
        if (e.key === "ArrowDown" && !e.repeat) { onSet("mom"); e.preventDefault(); }
      }}
      onKeyUp={(e) => { if (e.key === "ArrowDown" && state === "mom") onSet("off"); }}>
      <title>{title}</title>
      <rect x={hx + 3.2} y={110.2 + dy} width={22.1} height={7.4} rx={1.2} fill="url(#rev7-lever)" stroke="#6a6a6a" strokeWidth={0.35} />
      <rect x={hx + 4.6} y={112.7 + dy} width={19.3} height={2.4} rx={1.1} fill={lit ? "#2a9cff" : "#0c3a6e"} filter={lit ? "url(#glow)" : undefined} />
      <rect x={hx} y={102} width={28.5} height={11.6} fill="transparent" onClick={() => onSet(state === "lock" ? "off" : "lock")} />
      <rect x={hx} y={113.6} width={28.5} height={12} fill="transparent"
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } onSet("mom"); }}
        onPointerUp={() => onSet("off")} onPointerCancel={() => onSet("off")} />
    </g>
  );
}

const loadJson = <X,>(k: string, d: X): X => { try { const s = localStorage.getItem(k); return s ? { ...d, ...JSON.parse(s) } : d; } catch { return d; } };

// ---------------------------------------------------------------------------------------------------------------
type Browse = { crate: number; focus: "crates" | "tracks"; cur: number; at: number; side: number };
type Settings = { side: number; cur: number; edit: number | null };

export function DdjRev7Unit({ n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = (useApp() as any) ?? {};
  const DK = [0, 1];
  const [shift, setShift] = useState(false);
  const [cfg, setCfgRaw] = useState<Cfg>(() => { const c = loadJson(STORE, CFG0), m = (x: string) => OLD_FX[x] ?? x; return { ...c, slots: c.slots.map(m), banks: c.banks.map((b) => b.map(m)) as [string[], string[]] }; });
  const setCfg = (f: (c: Cfg) => Cfg) => setCfgRaw((c) => { const x = f(c); try { localStorage.setItem(STORE, JSON.stringify(x)); } catch { /* */ } return x; });
  const [saved, setSavedRaw] = useState<Record<string, Saved[]>>(() => loadJson(LOOPS, {} as Record<string, Saved[]>));
  const setSaved = (f: (s: Record<string, Saved[]>) => Record<string, Saved[]>) => setSavedRaw((s) => { const x = f(s); try { localStorage.setItem(LOOPS, JSON.stringify(x)); } catch { /* */ } return x; });
  const [range, setRange] = useState([8, 8]);
  const [resetOn, setResetOn] = useState([false, false]);
  const [held, setHeld] = useState([0, 0]);
  const [local, setLocal] = useState<({ v: number; at: number } | null)[]>([null, null]);
  const [rpm45, setRpm45] = useState([false, false]);
  const [marker, setMarker] = useState([false, false]);
  const [disp, setDisp] = useState([0, 0]);
  const [zoom, setZoom] = useState([8, 8]);
  const [autoBeats, setAutoBeats] = useState([4, 4]);
  const [adjust, setAdjust] = useState<("in" | "out" | null)[]>([null, null]);
  const [loopIn, setLoopIn] = useState<(number | null)[]>([null, null]);
  const [slipRev, setSlipRev] = useState([false, false]);
  const [keySynced, setKeySynced] = useState([false, false]);
  const [instant, setInstant] = useState([false, false]);
  const [dmode, setDmode] = useState<DMode[]>(["hot", "hot"]);
  const [pmode, setPmode] = useState<PMode[]>(["hot", "hot"]);
  const [rollRg, setRollRg] = useState([2, 2]);
  const [rollHeld, setRollHeld] = useState<(number | null)[]>([null, null]);
  const [pitchRg, setPitchRg] = useState<{ r: string; off: number; cue: number | null }[]>([{ r: "mid", off: 0, cue: null }, { r: "mid", off: 0, cue: null }]);
  const [slicer, setSlicer] = useState<{ dom: number; q: number; start: number | null }[]>([{ dom: 2, q: 3, start: null }, { dom: 2, q: 3, start: null }]);
  const [silent, setSilent] = useState([false, false]);
  const [details, setDetails] = useState<(TrackDetail | null)[]>([null, null]);
  const [msg, setMsg] = useState<({ text: string; at: number } | null)[]>([null, null]);
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [browse, setBrowse] = useState<Browse>({ crate: 0, focus: "tracks", cur: 0, at: 0, side: 0 });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [fxSel, setFxSel] = useState<number | null>(null);
  const [fxBeat, setFxBeat] = useState<Record<string, number>>({});
  const [fxSub, setFxSub] = useState<Record<string, number>>({});   // Beat FX sub parameter 1–9 per effect (SUBP)
  const [levers, setLevers] = useState<[Lever, Lever]>(["off", "off"]);
  const [trig, setTrig] = useState<{ side: number; beats: number } | null>(null);
  const [smooth, setSmooth] = useState(false);
  const [se, setSe] = useState<{ ch: number; until: number } | null>(null);
  const [depth, setDepth] = useState(() => v("beat_fx_depth", 0, 0.5));
  const [hpCue, setHpCue] = useState(() => { const a = v("cue", 0, 0) > 0.5, b = v("cue", 1, 0) > 0.5; return a && !b ? -1 : b && !a ? 1 : 0; });
  const [chRev, setChRev] = useState([false, false]);
  const [chCurve, setChCurve] = useState([0.5, 0.5]);
  const [feel, setFeel] = useState(0.5);
  const [, bump] = useState(0);
  const fxTaps = useRef<number[]>([]);
  const fxHeld = useRef<number | null>(null);
  const timers = useRef<Record<string, number>>({});
  const downAt = useRef<Record<string, number>>({});
  const lastLoad = useRef<[number, number]>([0, 0]);
  const pendingDouble = useRef<({ asset: string; p0: number; t0: number; r: number } | null)[]>([null, null]);
  const pendingScratch = useRef<(boolean | null)[]>([null, null]);
  const prevTrack = useRef<(string | null)[]>([null, null]);
  const adjRef = useRef<{ dk: number; a: number; b: number } | null>(null);
  const slipWas = useRef<boolean[]>([false, false]);
  const slicePress = useRef<({ t0: number; pos0: number } | null)[]>([null, null]);
  const hotHeld = useRef<boolean[]>([false, false]);
  const phys = useRef<number[]>([v("fader", 0, 1), v("fader", 1, 1)]);
  const prevXf = useRef(v("xf_pos", 0, 0));
  const vRef = useRef(v); vRef.current = v;
  const decksRef = useRef(decks); decksRef.current = decks;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const flash = (side: number, text: string) => setMsg((m) => m.map((x, i) => (i === side ? { text, at: Date.now() } : x)));
  const D = (dk: number): DeckView | undefined => decks[dk];
  const upd = <X,>(arr: X[], i: number, x: X) => arr.map((y, k) => (k === i ? x : y));
  const sh = (e?: { shiftKey?: boolean }) => shift || !!e?.shiftKey;
  const unshift = () => setShift(false);

  // ---- track details -----------------------------------------------------------------------------------------
  const reload = (dk: number) => {
    const id = D(dk)?.asset_id;
    if (!id) { setDetails((x) => upd(x, dk, null)); return; }
    api.trackDetail(id).then((r) => setDetails((x) => upd(x, dk, r ?? null))).catch(() => setDetails((x) => upd(x, dk, null)));
  };
  const refreshLib = () => {
    api.listTracks("").then((x) => setLib(x ?? [])).catch(() => setLib([]));
    api.listCrates().then((x) => setCrates(x ?? [])).catch(() => setCrates([]));
  };
  useEffect(() => { refreshLib(); }, []);
  const assets = DK.map((dk) => D(dk)?.asset_id ?? "").join("|");
  const prevAssets = useRef<string[]>(["", ""]);
  useEffect(() => {
    for (const dk of DK) {
      const id = D(dk)?.asset_id ?? "";
      if (id === prevAssets.current[dk]) continue;
      const old = prevAssets.current[dk];
      prevAssets.current[dk] = id;
      if (old) prevTrack.current[dk] = old;
      reload(dk);
      setLoopIn((x) => upd(x, dk, null)); setAdjust((x) => upd(x, dk, null)); setKeySynced((x) => upd(x, dk, false));
      setSlicer((x) => upd(x, dk, { ...x[dk], start: null }));
      if (old && id && D(dk)?.slip) tr(dk, { action: "slip", on: false }); // loading a track turns Slip off
      if (old && id && cfg.seLoad === 0) smoothEcho(dk, "load");
      const pd = pendingDouble.current[dk];
      if (pd && pd.asset === id) {
        pendingDouble.current[dk] = null;
        window.setTimeout(() => {
          const rate = details[dk]?.sample_rate ?? 44100;
          tr(dk, { action: "seek", frame: (pd.p0 + ((Date.now() - pd.t0) / 1000) * pd.r) * rate });
          if (pd.r > 0) tr(dk, { action: "play", quantize: false });
        }, 150);
      }
      if (pendingScratch.current[dk] != null) {
        const play = pendingScratch.current[dk]; pendingScratch.current[dk] = null;
        window.setTimeout(() => {
          const d2 = decksRef.current[dk]; if (!d2?.has_track) return;
          tr(dk, { action: "loop_set", start: 0, end: Math.max(1, d2.duration_s * 44100 - 1) });
          if (play) tr(dk, { action: "play", quantize: false });
        }, 150);
      }
    }
  }, [assets]);
  useEffect(() => { const id = window.setInterval(() => setMsg((m) => m.map((x) => (x && Date.now() - x.at > 2500 ? null : x))), 500); return () => window.clearInterval(id); }, []);
  useEffect(() => { setAdjust((a) => a.map((x, dk) => (x && !D(dk)?.loop_active ? null : x))); }, [DK.map((dk) => D(dk)?.loop_active).join()]);

  // ---- channel fader: physical cap position → engine gain (per-channel CH CURVE, REVERSE, Silent Cue / FX ducking) --
  const shapeOf = (c: number, x: number) => {
    const p = chCurve[c], lin = chRev[c] ? 1 - x : x;
    return p < 0.5 ? (lin * lin) * (1 - p * 2) + lin * p * 2 : lin * (1 - (p - 0.5) * 2) + Math.min(1, lin * 6) * (p - 0.5) * 2;
  };
  const applyFader = (c: number) => {
    set("fader", c, shapeOf(c, phys.current[c]) * (silent[c] ? 0 : 1));
  };
  useEffect(() => { DK.forEach(applyFader); }, [silent.join(), chCurve.join(), chRev.join()]);
  useEffect(() => { if (v("fader_curve", 0, 0) !== 0) set("fader_curve", 0, 0); }, []);   // curves are shaped per channel here
  const moveFader = (c: number, x: number) => {
    const prev = phys.current[c]; phys.current[c] = x; applyFader(c); bump((y) => y + 1);
    const g0 = shapeOf(c, prev), g1 = shapeOf(c, x);
    if (g0 > 0.01 && g1 <= 0.01 && D(c)?.playing && cfg.seCh === 0) smoothEcho(c, "ch");
  };
  // REV7 has no crossfader assign switches: CH 1 is on the left (A) side and CH 2 on the right (B); REVERSE swaps them.
  const xfRev = Math.round(v("xf_assign", 0, 1)) === 2;
  useEffect(() => {
    const a0 = Math.round(v("xf_assign", 0, 0)), a1 = Math.round(v("xf_assign", 1, 0));
    if (a0 === 0 || a1 === 0 || a0 === a1) { set("xf_assign", 0, xfRev ? 2 : 1); set("xf_assign", 1, xfRev ? 1 : 2); }
  }, [v("xf_assign", 0, 0), v("xf_assign", 1, 0)]);
  const xfChange = (x: number) => {
    const prev = prevXf.current; prevXf.current = x;
    set("xf_pos", 0, x);
    if (cfg.seXf !== 0) return;
    // crossfader cut: moving fully to one side mutes the channel assigned to the other side
    const cutA = x >= 0.98 && prev < 0.98, cutB = x <= -0.98 && prev > -0.98;
    for (const c of DK) {
      const a = Math.round(v("xf_assign", c, c + 1));
      if (((a === 1 && cutA) || (a === 2 && cutB)) && D(c)?.playing) {
        const wait = SE_TRIG[cfg.seTrig] * (60000 / ((D(c)?.bpm || 120) * (D(c)?.rate || 1)));
        window.setTimeout(() => { const xp = vRef.current("xf_pos", 0, 0); if ((a === 1 && xp >= 0.98) || (a === 2 && xp <= -0.98)) smoothEcho(c, "xf"); }, wait);
      }
    }
  };

  // ---- Beat FX state (FX SELECT + levers, FX Trigger pads, Smooth Echo) ------------------------------------------
  const fxName = fxSel != null && FXC[cfg.slots[fxSel]] ? cfg.slots[fxSel] : null;
  const fxDef = fxName ? FXC[fxName] : null;
  const vals = fxVals(fxName);
  const bi = clampN(fxBeat[fxName ?? ""] ?? (fxDef?.pct ? 5 : Math.max(0, vals.indexOf(fxDef?.lv ? 0 : fxDef?.fill ? 1 : 1 / 2))), 0, vals.length - 1);
  const beatVal = vals[bi];
  const leverBits = levers.reduce((b, p, c) => (p !== "off" && c < n ? b | (1 << c) : b), 0);
  // DUCK DOWN "R": a length drawn at random from DUCK_LEN, re-drawn each time the effect is released so it is in place before the next engage
  const [duckRnd, setDuckRnd] = useState(1 / 4);
  const engagedNow = leverBits !== 0 || !!trig;
  useEffect(() => { if (!engagedNow) setDuckRnd(DUCK_LEN[Math.floor(Math.random() * DUCK_LEN.length)]); }, [engagedNow]);
  const fxTime = (val: number) => (fxDef?.pct ? val / 100 : fxDef?.fill ? 1 : fxDef?.rnd && val === 0 ? duckRnd : val);
  const master = decks.find((d, i) => i < n && d?.is_master && d.has_track);
  const fxBpmSet = v("beat_fx_bpm", 0, 0);
  const fxBpm = fxBpmSet > 0 ? fxBpmSet : master?.bpm ? master.bpm * (master.rate || 1) : 120;
  const engT = typeof fxDef?.t === "number" ? fxDef.t : null;
  const want: Record<string, number> = se
    ? { beat_fx_type: 1, beat_fx_time: SE_BEATS[cfg.seBeats], beat_fx_target: 1 << se.ch, beat_fx_depth: cfg.seLevel / 36, beat_fx_bands: 7, beat_fx_on: 1 }
    : trig && engT != null
      ? { beat_fx_type: engT, beat_fx_time: fxDef?.lv ? fxTime(beatVal) : trig.beats, beat_fx_target: 1 << trig.side, beat_fx_depth: depth, beat_fx_bands: 7, beat_fx_on: 1 }
      : engT != null && leverBits
        ? { beat_fx_type: engT, beat_fx_time: fxTime(beatVal), beat_fx_target: leverBits, beat_fx_depth: depth, beat_fx_bands: 7, beat_fx_on: 1 }
        : { ...(engT != null ? { beat_fx_type: engT, beat_fx_time: fxTime(beatVal) } : {}), beat_fx_depth: depth, beat_fx_on: 0 };
  // sub parameter (1–9 per effect, SUBP); every other sub-parameter control is held at its engine default
  const subDef = fxName ? SUBP[fxName] ?? null : null;
  const subOk = !!subDef && !subDef.na;
  const subMax = subDef?.steps ? subDef.steps.length : 9;
  const subVal = clampN(fxSub[fxName ?? ""] ?? subDef?.def ?? 5, 1, subMax);
  const subShow = subDef?.steps ? subDef.steps[subVal - 1] : subVal;
  Object.assign(want, SUB_DEF);
  if (!se && subOk && subDef!.id && (fxSub[fxName!] != null || subDef!.steps || subDef!.always) && !(trig && subDef!.steps)) want[subDef!.id] = subDef!.f(subShow);
  if (!se && fxDef?.fill) want.beat_fx_shape = (beatVal - 1) / 8;   // FILL OUT fill sound 1…7, R
  if (!se && fxDef?.shape != null) want.beat_fx_shape = fxDef.shape;   // FADER SYNTH SINE / SAW / SQUARE (BEAT ◀/▶ = level −3…+3 goes out as `beat_fx_time`)
  const wantKey = JSON.stringify(want);
  useEffect(() => { for (const [id, x] of Object.entries(want)) if (Math.abs(v(id, 0, -999) - x) > 1e-6) set(id, 0, x); }, [wantKey]);
  useEffect(() => { if (!se) return; const h = window.setTimeout(() => setSe(null), Math.max(0, se.until - Date.now())); return () => window.clearTimeout(h); }, [se]);
  function smoothEcho(c: number, why: string) {
    if (!smooth || instant[c]) return;
    const bpm = (D(c)?.bpm || 120) * (D(c)?.rate || 1);
    setSe({ ch: c, until: Date.now() + Math.max(1500, 8 * (60000 / bpm)) });
    flash(c, `SMOOTH ECHO (${why.toUpperCase()})`);
  }
  // ---- per-deck helpers -----------------------------------------------------------------------------------
  const srOf = (dk: number) => details[dk]?.sample_rate ?? 44100;
  const fpbOf = (dk: number) => details[dk]?.grid?.frames_per_beat ?? (srOf(dk) * 60) / Math.max(40, (D(dk)?.bpm || 120) / (D(dk)?.rate || 1));
  const posOf = (dk: number) => (D(dk)?.position_s ?? 0) * srOf(dk);
  const beatFloor = (dk: number, f: number) => { const b = details[dk]?.grid?.beats; if (!b?.length) return f; let best = b[0]; for (const x of b) if (x <= f + 1) best = x; return best; };
  const hot = (dk: number): (CueInfo | undefined)[] => Array.from({ length: 8 }, (_, i) => (details[dk]?.cues ?? []).find((c) => c.hotcue_slot === i));
  // Saved loops 1–8: memory loops stored with the track in the library (cue + loop end); this unit keeps only the
  // slot order locally. Library loops without a slot (saved on another unit) fill the free slots in time order.
  const savedSlots = (dk: number): (SavedLoop | null)[] => {
    const id = D(dk)?.asset_id, out: (SavedLoop | null)[] = Array(8).fill(null);
    if (!id || details[dk]?.summary.id !== id) return out;
    const lib = (details[dk]?.cues ?? []).filter((c) => c.role === "memory" && c.hotcue_slot == null && c.loop_end_frame != null).sort((a, b) => a.frame - b.frame);
    const used = new Set<string>();
    (saved[id] ?? []).forEach((s, i) => {
      if (!s || i > 7) return;
      const c = lib.find((x) => !used.has(x.id) && Math.abs(x.frame - s.start) < 64 && Math.abs(x.loop_end_frame! - s.end) < 64);
      if (c) { used.add(c.id); out[i] = { start: c.frame, end: c.loop_end_frame!, id: c.id }; }
    });
    for (const c of lib) { if (used.has(c.id)) continue; const j = out.findIndex((x) => !x); if (j < 0) break; out[j] = { start: c.frame, end: c.loop_end_frame!, id: c.id }; }
    return out;
  };
  const setSlot = (id: string, i: number, v: Saved) => setSaved((m) => { const arr = [...(m[id] ?? Array(8).fill(null))]; arr[i] = v; return { ...m, [id]: arr }; });
  /** Saved Loop pad: empty + loop playing = save; stored = call (loop playback from its in point when outside it) /
   *  press during that loop = loop off; SHIFT = from the loop start. */
  const savedLoopPress = (dk: number, i: number, shifted: boolean) => {
    const d = D(dk), id = d?.asset_id, sr = srOf(dk); if (!d || !id) return;
    const s = savedSlots(dk)[i];
    if (!s) {
      if (!d.loop_active || !(d.loop_end_s > d.loop_start_s)) { flash(dk, "SAVE: PLAY A LOOP FIRST"); return; }
      const a = d.loop_start_s * sr, b = d.loop_end_s * sr;
      api.addMemoryCue(id, a, b).then(() => { setSlot(id, i, { start: a, end: b, lib: true }); reload(dk); flash(dk, `LOOP SAVED TO SLOT ${i + 1}`); }).catch(fail);
      return;
    }
    const pos = posOf(dk), active = d.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 64 && Math.abs(d.loop_end_s * sr - s.end) < 64;
    if (shifted) { tr(dk, { action: "seek", frame: s.start }); tr(dk, { action: "loop_set", start: s.start, end: s.end }); if (!d.playing) tr(dk, { action: "play", quantize: false }); return; }
    if (active) { tr(dk, { action: "loop_exit" }); return; }
    if (pos < s.start || pos > s.end) tr(dk, { action: "seek", frame: s.start });
    tr(dk, { action: "loop_set", start: s.start, end: s.end });
  };
  /** The playing saved loop was moved / resized: store the new loop in its slot (replaces the library entry). */
  const overwriteSaved = (dk: number, a: number, b: number) => {
    const d = D(dk), id = d?.asset_id; if (!d || !id || !d.loop_active) return;
    const sr = srOf(dk), slots = savedSlots(dk);
    const j = slots.findIndex((x) => x && Math.abs(x.start - d.loop_start_s * sr) < 64 && Math.abs(x.end - d.loop_end_s * sr) < 64);
    if (j < 0) return;
    const old = slots[j]!;
    api.addMemoryCue(id, a, b).then(() => api.deleteCue(old.id)).then(() => { setSlot(id, j, { start: a, end: b, lib: true }); reload(dk); }).catch(fail);
  };
  // One-time move of saved loops kept only in this unit's local storage (earlier versions) into the library.
  useEffect(() => {
    for (const dk of DK) {
      const id = details[dk]?.summary.id; if (!id) continue;
      const legacy = (saved[id] ?? []).map((s, i) => [s, i] as const).filter(([s]) => s && !s.lib);
      if (!legacy.length) continue;
      legacy.forEach(([s, i]) => setSlot(id, i, { ...s!, lib: true }));
      Promise.allSettled(legacy.map(([s]) => api.addMemoryCue(id, s!.start, s!.end))).then(() => { if (D(dk)?.asset_id === id) reload(dk); });
    }
  }, [details[0]?.summary.id, details[1]?.summary.id]);
  const pitchOf = (dk: number) => {
    const d = D(dk), l = local[dk];
    const eng = l && Date.now() - l.at < 500 ? l.v : d ? (d.rate - 1) * 100 : 0;
    return resetOn[dk] ? held[dk] : eng;
  };
  const setPitch = (dk: number, x: number) => {
    if (resetOn[dk]) { setHeld((h) => upd(h, dk, x)); return; }
    setLocal((l) => upd(l, dk, { v: x, at: Date.now() }));
    tr(dk, { action: "rate", rate: Math.max(0.25, 1 + x / 100) });
  };
  const loopBeatsOf = (d?: DeckView) => (d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : null);
  // Motor: spin-up follows MOTOR TORQUE (HI: 0.7 s start time from the specifications; LOW: model value 1.2 s).
  const startTime = cfg.torque === 1 ? 0.7 : 1.2;
  useEffect(() => { for (const dk of DK) set("vinyl_start", dk, startTime); }, [startTime]);
  // Instant Scratch fixes: ±8 %, key lock / sync / slip / reverse off, original key, no Silent Cue.
  const instantOn = (dk: number, on: boolean) => {
    setInstant((x) => upd(x, dk, on));
    if (!on) { flash(dk, "INSTANT SCRATCH OFF"); return; }
    const d = D(dk);
    setRange((r) => upd(r, dk, 8)); setSilent((s) => upd(s, dk, false));
    if (d?.keylock) tr(dk, { action: "keylock", on: false });
    if (d?.sync) tr(dk, { action: "sync", on: false });
    if (d?.slip) tr(dk, { action: "slip", on: false });
    if (d?.reverse) tr(dk, { action: "reverse", on: false });
    set("key_shift", dk, 0);
    flash(dk, "INSTANT SCRATCH: SLOT 1–4 = SCRATCH BANK CRATE");
  };
  const scratchCrate = () => crates.find((c) => c.name.toLowerCase() === SCRATCH_CRATE.toLowerCase());
  const loadScratch = (dk: number, slot: number, loopIt: boolean) => {
    const c = scratchCrate(), id = c?.members[slot];
    if (!id) { flash(dk, `SLOT ${slot + 1} EMPTY (crate “${SCRATCH_CRATE}”)`); return; }
    if (loopIt) pendingScratch.current[dk] = !!D(dk)?.playing;
    api.loadDeck(dk, id).then(() => flash(dk, `SCRATCH BANK ${slot + 1}`)).catch((e) => { pendingScratch.current[dk] = null; fail(e); });
  };

  // ---- deck section ---------------------------------------------------------------------------------------
  function deckSection(dk: number) {
    const ox = dk ? DX : 0;
    const X = (x: number) => x + ox;
    const d = D(dk);
    const has = !!d?.has_track;
    const sr = srOf(dk), pos = posOf(dk);
    const deckNo = dk + 1;
    const dead = (why: string) => ({ disabled: true, title: NA(why) });
    const key = (x: number, y: number, w: number, h: number, label: ReactNode, col: string, extra: Record<string, any> = {}) =>
      <SPush x={X(x)} y={y} w={w} h={h} rx={1} label={label} size={3} fill="#2b2b2b" ring="#0e0e0e" ringWidth={0.6} textColor={col} color={col} litText="#0a0a0a" {...extra} />;
    // tempo
    const pitch = pitchOf(dk), rg = range[dk];
    const resetPress = () => {
      if (!d) return;
      if (!resetOn[dk]) { setHeld((h) => upd(h, dk, pitch)); setResetOn((r) => upd(r, dk, true)); tr(dk, { action: "rate", rate: 1 }); }
      else { setResetOn((r) => upd(r, dk, false)); setLocal((l) => upd(l, dk, { v: held[dk], at: Date.now() })); tr(dk, { action: "rate", rate: Math.max(0.25, 1 + held[dk] / 100) }); }
    };
    const rangePress = () => {
      if (instant[dk]) { flash(dk, "TEMPO RANGE FIXED ±8% (INSTANT SCRATCH)"); return; }
      const nr = RANGES[(RANGES.indexOf(rg) + 1) % RANGES.length]; setRange((r) => upd(r, dk, nr)); flash(dk, `TEMPO RANGE ±${nr}%`);
      const cur = pitchOf(dk); if (Math.abs(cur) > nr) setPitch(dk, Math.sign(cur) * nr);
    };
    // CENSOR (momentary slip reverse; SHIFT: reverse latch)
    const censorDown = (e?: { shiftKey?: boolean }) => {
      if (!has || instant[dk]) return;
      if (sh(e)) { unshift(); tr(dk, { action: "reverse", on: !d?.reverse }); return; }
      slipWas.current[dk] = !!d?.slip;
      if (!d?.slip) tr(dk, { action: "slip", on: true });
      tr(dk, { action: "reverse", on: true }); setSlipRev((x) => upd(x, dk, true));
    };
    const censorUp = () => {
      if (!slipRev[dk]) return;
      tr(dk, { action: "reverse", on: false });
      if (!slipWas.current[dk]) tr(dk, { action: "slip", on: false });
      setSlipRev((x) => upd(x, dk, false));
    };
    // KEY − / + (SHIFT: KEY SYNC / KEY RESET)
    const ks = v("key_shift", dk, 0);
    const keyPress = (dir: 1 | -1, e?: { shiftKey?: boolean }) => {
      if (!has) return;
      if (instant[dk]) { flash(dk, "KEY FIXED (INSTANT SCRATCH)"); return; }
      if (sh(e)) {
        unshift();
        if (dir > 0) { set("key_shift", dk, 0); setKeySynced((x) => upd(x, dk, false)); flash(dk, "KEY RESET"); return; }
        const o = 1 - dk, k0 = keyPc(details[dk]?.summary), k1 = keyPc(details[o]?.summary);
        if (k0 == null || k1 == null) { flash(dk, "KEY UNKNOWN"); return; }
        const tgt = k1 + Math.round(v("key_shift", o, 0));
        // least change among same key, dominant (+7) and subdominant (+5) — relative keys share the pitch class here
        const best = [tgt, tgt + 7, tgt + 5].map((k) => wrap12(k - k0)).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
        set("key_shift", dk, best); setKeySynced((x) => upd(x, dk, true)); flash(dk, `KEY SYNC ${best >= 0 ? "+" : ""}${best}`);
        return;
      }
      set("key_shift", dk, clampN(Math.round(ks) + dir, -12, 12)); setKeySynced((x) => upd(x, dk, false));
    };
    // loops
    const loopScale = (k: number) => {
      if (!d?.loop_active) return;
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
      if (len > sr * 0.005 && a + len < d.duration_s * sr) tr(dk, { action: "loop_set", start: a, end: a + len });
    };
    const autoLoop = (e?: { shiftKey?: boolean }) => {
      if (!has) return;
      if (sh(e)) { unshift(); if (d!.loop_active) tr(dk, { action: "loop_exit" }); else if (d!.loop_end_s > d!.loop_start_s) tr(dk, { action: "reloop" }); return; }
      if (d!.loop_active) tr(dk, { action: "loop_exit" }); else tr(dk, { action: "loop", beats: autoBeats[dk] });
    };
    const halfDouble = (k: 0.5 | 2, e?: { shiftKey?: boolean }) => {
      if (!has) return;
      if (sh(e)) {
        unshift();
        if (pmode[dk] === "saved" && d!.loop_active) { // SHIFT + 1/2X / 2X in Saved Loop mode: move the loop by its length
          const len = (d!.loop_end_s - d!.loop_start_s) * sr, a = d!.loop_start_s * sr + (k === 2 ? len : -len);
          if (a >= 0) { overwriteSaved(dk, a, a + len); tr(dk, { action: "loop_set", start: a, end: a + len }); }
          return;
        }
        if (d!.loop_active) { setAdjust((x) => upd(x, dk, x[dk] === (k === 0.5 ? "in" : "out") ? null : k === 0.5 ? "in" : "out")); adjRef.current = { dk, a: d!.loop_start_s * sr, b: d!.loop_end_s * sr }; flash(dk, `LOOP ${k === 0.5 ? "IN" : "OUT"} ADJUST: TURN THE PLATTER`); return; }
        if (k === 0.5) { setLoopIn((x) => upd(x, dk, pos)); flash(dk, "LOOP IN"); return; }
        const st = loopIn[dk]; if (st != null && pos > st + 16) { tr(dk, { action: "loop_set", start: st, end: pos }); setLoopIn((x) => upd(x, dk, null)); } else flash(dk, "SET LOOP IN FIRST");
        return;
      }
      if (adjust[dk]) { setAdjust((x) => upd(x, dk, null)); return; }
      if (rollHeld[dk] != null) { const nb = clampN(rollHeld[dk]! * k, 1 / 32, 32); setRollHeld((x) => upd(x, dk, nb)); tr(dk, { action: "loop", beats: nb }); return; }
      if (d!.loop_active) { loopScale(k); return; }
      const nb = clampN(autoBeats[dk] * k, 1 / 32, 32); setAutoBeats((x) => upd(x, dk, nb)); flash(dk, `AUTO LOOP ${beatTxt(nb)} BEAT`);
    };
    // deck pads (SLOT/PAD 1–4)
    const dm = dmode[dk];
    const slotDef = (i: number): { label: string; on: boolean; live: boolean; why?: string; col: string } => {
      if (instant[dk]) { const id = scratchCrate()?.members[i]; return { label: `scratch sound ${i + 1}${id ? "" : " (empty)"}`, on: !!id && d?.asset_id === id, live: true, col: BLUE }; }
      if (dm === "hot") { const c = hot(dk)[i]; return { label: `hot cue ${i + 1}${c ? ` ${fmtTime(c.frame / sr)}` : " (empty)"}`, on: !!c, live: has, why: "no track loaded", col: HOT_COL[i] }; }
      if (dm === "saved") { const s = savedSlots(dk)[i]; return { label: `saved loop ${i + 1}${s ? "" : " (empty)"}`, on: !!s, live: has, why: "no track loaded", col: "#2a6cff" }; }
      if (dm === "scratch") { const id = scratchCrate()?.members[i]; return { label: `scratch bank ${i + 1}${id ? "" : " (empty)"}`, on: !!id, live: true, col: RED }; }
      return { label: `sampler slot ${i + 1}`, on: false, live: false, why: SAMPLER_WHY, col: RED };
    };
    const slotDown = (i: number, e?: { shiftKey?: boolean }) => {
      if (instant[dk]) { loadScratch(dk, i, true); return; }
      if (dm === "hot") { hotDown(i, e); return; }
      if (dm === "saved") { const S = sh(e); if (S) unshift(); savedLoopPress(dk, i, S); return; }
      if (dm === "scratch") { if (sh(e)) { unshift(); loadLast(); return; } loadScratch(dk, i, false); }
    };
    const loadLast = () => { const id = prevTrack.current[dk]; if (!id) { flash(dk, "NO LAST LOADED TRACK"); return; } api.loadDeck(dk, id).then(() => flash(dk, "LAST LOADED TRACK")).catch(fail); };
    const deckModeKey = (k: "hot" | "scratch", e?: { shiftKey?: boolean }) => {
      if (instant[dk]) { flash(dk, "DECK PADS N/A (INSTANT SCRATCH)"); return; }
      if (sh(e)) { unshift(); if (k === "hot") setDmode((x) => upd(x, dk, "saved")); else { setDmode((x) => upd(x, dk, "sampler")); notify?.(NA(SAMPLER_WHY), "warn"); } return; }
      setDmode((x) => upd(x, dk, k));
    };
    // hot cues (shared by deck pads and performance pads)
    function hotDown(i: number, e?: { shiftKey?: boolean }) {
      if (!d?.asset_id) return;
      const c = hot(dk)[i];
      if (c && sh(e)) { unshift(); api.deleteCue(c.id).then(() => reload(dk)).catch(fail); return; }
      if (c) {
        if (silent[dk]) setSilent((s) => upd(s, dk, false));               // playing a hot cue cancels Silent Cue
        if (cfg.seHot === 0) smoothEcho(dk, "hot cue");
        if (c.loop_end_frame != null) { tr(dk, { action: "seek", frame: c.frame }); tr(dk, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); if (!d.playing) tr(dk, { action: "play", quantize: false }); return; } // hot loop stored on another unit
        if (d.slip && d.playing) { tr(dk, { action: "slip_jump", frame: c.frame, hold: true }); hotHeld.current[dk] = true; return; } // slip hot cue while held
        tr(dk, { action: "seek", frame: c.frame }); if (!d.playing) tr(dk, { action: "play", quantize: false });
        return;
      }
      api.setHotcue(d.asset_id, i, d.loop_active ? d.loop_start_s * sr : pos).then(() => reload(dk)).catch(fail);
    }
    const hotUp = () => { if (hotHeld.current[dk]) { hotHeld.current[dk] = false; tr(dk, { action: "slip_jump", frame: 0, hold: false }); } };
    // START/STOP
    const startStop = () => {
      if (!has) return;
      if (d!.playing) tr(dk, { action: "pause" }); else tr(dk, { action: "play", quantize: false });
    };
    // 33 / 45 (press twice: digital marker; SHIFT: display mode)
    const speedKey = (k45: boolean, e?: { shiftKey?: boolean }) => {
      if (sh(e)) { unshift(); setDisp((x) => upd(x, dk, (x[dk] + (k45 ? 1 : 3)) % 4)); return; }
      const now = Date.now(), kk = `sp${dk}`;
      if (now - (downAt.current[kk] ?? 0) < 400) { setMarker((x) => upd(x, dk, !x[dk])); downAt.current[kk] = 0; }
      else downAt.current[kk] = now;
      setRpm45((x) => upd(x, dk, k45));
    };
    // PITCH BEND (hold; SHIFT: waveform zoom)
    const bend = (dir: 1 | -1) => ({
      onDown: () => {
        if (shift) { unshift(); setZoom((z) => upd(z, dk, clampN(z[dk] * (dir > 0 ? 0.7 : 1.4), 2, 32))); flash(dk, `WAVEFORM ZOOM ${dir > 0 ? "+" : "−"}`); downAt.current[`pb${dk}`] = -1; return; }
        downAt.current[`pb${dk}`] = 1; if (has && d!.playing) tr(dk, { action: "nudge", amount: 0.04 * dir });
      },
      onUp: () => { if (downAt.current[`pb${dk}`] === 1 && has) tr(dk, { action: "nudge", amount: 0 }); downAt.current[`pb${dk}`] = 0; },
    });
    // browse
    const crateList = ["All tracks", ...crates.map((c) => c.name)];
    const tracks = browse.crate === 0 ? lib.map((x) => ({ id: x.id, title: x.title })) : (crates[browse.crate - 1]?.members ?? []).map((id) => ({ id, title: lib.find((x) => x.id === id)?.title ?? id }));
    const setBr = (b: Partial<Browse>) => setBrowse((x) => ({ ...x, ...b, at: Date.now(), side: dk }));
    const rotStep = (st: number) => {
      if (settings && settings.side === dk) { stepSettings(st); return; }
      if (fxHeld.current != null) { reassignFx(fxHeld.current, st); return; }
      if (Date.now() - browse.at > 5000 || browse.side !== dk) { setBr({}); refreshLib(); return; }
      if (browse.focus === "crates") setBr({ crate: clampN(browse.crate + st, 0, crateList.length - 1), cur: 0 });
      else setBr({ cur: clampN(browse.cur + st, 0, Math.max(0, tracks.length - 1)) });
    };
    const rotPress = () => {
      if (settings && settings.side === dk) { pressSettings(); return; }
      setBr({ focus: browse.focus === "crates" ? "tracks" : "crates" });
    };
    const instantDoubles = () => {
      const s = D(1 - dk);
      if (!s?.asset_id) { flash(dk, "NO TRACK ON THE OTHER DECK"); return; }
      const pd = { asset: s.asset_id, p0: s.position_s, t0: Date.now(), r: s.playing ? s.rate : 0 };
      if (s.asset_id === d?.asset_id) { tr(dk, { action: "seek", frame: s.position_s * sr }); if (s.playing && !d.playing) tr(dk, { action: "play", quantize: false }); flash(dk, "INSTANT DOUBLES"); return; }
      pendingDouble.current[dk] = pd;
      api.loadDeck(dk, s.asset_id).then(() => flash(dk, "INSTANT DOUBLES")).catch((er) => { pendingDouble.current[dk] = null; fail(er); });
    };
    const loadPress = (e?: { shiftKey?: boolean }) => {
      if (sh(e)) { unshift(); togglePrepare(); return; }
      const now = Date.now();
      if (now - lastLoad.current[dk] < 400) { lastLoad.current[dk] = 0; window.clearTimeout(timers.current[`ld${dk}`]); instantDoubles(); return; }
      lastLoad.current[dk] = now;
      timers.current[`ld${dk}`] = window.setTimeout(() => {
        const tk = browse.focus === "tracks" ? tracks[browse.cur] : undefined;
        if (!tk) { flash(dk, "SELECT A TRACK (ROTARY SELECTOR)"); return; }
        api.loadDeck(dk, tk.id).then(() => flash(dk, `LOADED: ${tk.title}`)).catch(fail);
      }, 400);
    };
    const togglePrepare = async () => {
      const id = browse.focus === "tracks" && Date.now() - browse.at < 5000 ? tracks[browse.cur]?.id : d?.asset_id;
      if (!id) return;
      try {
        let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Prepare");
        if (!c) c = { id: await api.createCrate("Prepare"), name: "Prepare", members: [] };
        const on = c.members.includes(id);
        await api.setCrateMembers(c.id, on ? c.members.filter((x) => x !== id) : [...c.members, id]);
        flash(dk, on ? "REMOVED FROM PREPARE" : "ADDED TO PREPARE"); refreshLib();
      } catch (er) { fail(er); }
    };
    const backKey = {
      onDown: () => { downAt.current[`bk${dk}`] = Date.now(); timers.current[`bk${dk}`] = window.setTimeout(() => { delete downAt.current[`bk${dk}`]; setSettings({ side: dk, cur: 0, edit: null }); }, 1000); },
      onUp: () => {
        window.clearTimeout(timers.current[`bk${dk}`]);
        if (!downAt.current[`bk${dk}`]) return; delete downAt.current[`bk${dk}`];
        if (settings && settings.side === dk) { if (settings.edit != null) setSettings({ ...settings, edit: null }); else setSettings(null); return; }
        if (shift) { unshift(); go?.("library"); return; }
        setBr({ focus: browse.focus === "crates" ? "tracks" : "crates" });
      },
    };
    const slipLed = !!d?.slip;
    const slipBlink = cfg.slipLit === 1 ? !!d?.slip : !!d?.slip_active && cfg.slipFlash === 1;
    const rotTxt = browse.focus === "crates" ? crateList[browse.crate] ?? "" : tracks[browse.cur]?.title ?? "—";
    return (
      <g key={`deck${dk}`}>
        {/* tempo */}
        <SFader x={X(27)} y={23} w={109} h={2} horizontal aria={`Deck ${deckNo} tempo (±${rg}%)`} value={clampN(pitch, -rg, rg)} min={-rg} max={rg} def={0} centerDetent
          capw={20.6} caph={18} capFill="url(#rev7-tcap)" capLine="#2a2a2a" slotFill="#000" tickSide="none" format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`}
          {...(d ? { onChange: (x: number) => setPitch(dk, x) } : {})} />
        <SPush cx={X(23.5)} cy={52} r={4.6} label="" fill="url(#rev7-chrome)" ring="#0a0a0a" ringWidth={1.2} color="#ffffff" aria={`Deck ${deckNo} tempo range (±${rg}%)`} onClick={rangePress}
          title="TEMPO RANGE: ±8 % → ±16 % → ±50 %" />
        <SPush cx={X(82)} cy={52.5} r={3.8} label="" fill="#1a1a1a" ring="#0a0a0a" ringWidth={1} color="#b8f040" lit={resetOn[dk]} aria={`Deck ${deckNo} tempo reset`} disabled={!d} onClick={resetPress}
          title="RESET: original speed regardless of the TEMPO slider (press again: back to the slider)" />
        <circle cx={X(82)} cy={52.5} r={1.5} fill={resetOn[dk] || Math.abs(pitch) < 0.005 ? "#c8f43a" : "#3a4a1a"} style={{ pointerEvents: "none" }} />
        <SPush cx={X(110)} cy={52.5} r={4.6} label="⊶" size={3.6} fill="#151515" ring={d?.keylock ? RED : "#7a2a2a"} ringWidth={1.3} textColor={d?.keylock ? RED : "#8a3a3a"} color={RED} litText="#200"
          aria={`Deck ${deckNo} key lock`} lit={!!d?.keylock} disabled={!has} onClick={() => { if (instant[dk]) { flash(dk, "KEY LOCK OFF (INSTANT SCRATCH)"); return; } tr(dk, { action: "keylock", on: !d?.keylock }); }} />
        <SPush cx={X(140)} cy={52.5} r={4.6} label="" fill="#151515" ring={d?.sync ? "#ffffff" : "#9a9a9a"} ringWidth={1.3} color="#ffffff" lit={!!d?.sync}
          aria={`Deck ${deckNo} sync (SHIFT: sync off)`} litText="#000" disabled={!has} onClick={(e) => { if (sh(e)) { unshift(); tr(dk, { action: "sync", on: false }); return; } if (instant[dk]) { flash(dk, "SYNC OFF (INSTANT SCRATCH)"); return; } tr(dk, { action: "sync", on: true }); }} />
        <circle cx={X(140)} cy={52.5} r={1.6} fill={d?.sync ? "#1a1a1a" : "#e8e8e8"} style={{ pointerEvents: "none" }} />
        {/* browse */}
        <Encoder x={X(206)} y={21} r={10} aria={`Deck ${deckNo} rotary selector`} text={rotTxt} onStep={rotStep} onPress={rotPress}
          title="Rotary selector: turn = move the cursor (crates / tracks); press = move between crates and track list. Hold an FX SELECT key and turn = assign an effect. In the settings screen: select / confirm." />
        {key(189.2, 45.6, 12.6, 9.9, "BACK", "#e8e8e8", { aria: `Deck ${deckNo} back (hold: utility; SHIFT: view)`, ...backKey, title: "BACK: cursor between crates and track list; hold 1 s: UTILITY settings on the jog display; SHIFT (VIEW): open the Library" })}
        {key(205, 42.5, 18, 15.5, "LOAD", "#e8e8e8", { size: 2.8, aria: `Deck ${deckNo} load (press twice: instant doubles; SHIFT: prepare)`, onClick: (e: React.MouseEvent) => loadPress(e) })}
        {/* loop row */}
        {key(19.5, 73.5, 34.5, 9.5, "AUTO LOOP", AMBER, { aria: `Deck ${deckNo} auto loop ${beatTxt(autoBeats[dk])} beats (SHIFT: loop on/off)`, lit: !!d?.loop_active, disabled: !has, onClick: (e: React.MouseEvent) => autoLoop(e) })}
        {key(72, 73.5, 14.5, 9.5, "1/2X", AMBER, { aria: `Deck ${deckNo} loop 1/2X (SHIFT: loop in)`, lit: adjust[dk] === "in", blink: adjust[dk] === "in", disabled: !has, onClick: (e: React.MouseEvent) => halfDouble(0.5, e) })}
        {key(91.5, 73.5, 14.5, 9.5, "2X", AMBER, { aria: `Deck ${deckNo} loop 2X (SHIFT: loop out)`, lit: adjust[dk] === "out", blink: adjust[dk] === "out", disabled: !has, onClick: (e: React.MouseEvent) => halfDouble(2, e) })}
        {key(136.5, 73.5, 14.5, 9.5, "—", RED, { size: 3.6, aria: `Deck ${deckNo} slip`, lit: slipLed, blink: slipBlink, disabled: !has,
          onClick: () => { if (instant[dk]) { flash(dk, "SLIP OFF (INSTANT SCRATCH)"); return; } tr(dk, { action: "slip", on: !d?.slip }); },
          title: `SLIP on/off (lit; flashes while slipping). WAKE UP: ${NA("unit power management (hardware standby)")}` })}
        {key(155.5, 73.5, 14.5, 9.5, "⊘", RED, { size: 3.6, aria: `Deck ${deckNo} censor (SHIFT: reverse)`, lit: slipRev[dk] || !!d?.reverse, disabled: !has, onDown: () => censorDown(), onUp: censorUp,
          title: "CENSOR: reverse playback while held (Slip Reverse); SHIFT + CENSOR: reverse on/off" })}
        {key(189, 73.5, 15, 9.5, "−", RED, { size: 3.6, aria: `Deck ${deckNo} key − (SHIFT: key sync)`, lit: keySynced[dk], disabled: !has, onClick: (e: React.MouseEvent) => keyPress(-1, e) })}
        {key(209, 73.5, 14.5, 9.5, "+", RED, { size: 3.6, aria: `Deck ${deckNo} key + (SHIFT: key reset)`, lit: Math.round(ks) !== 0 && !keySynced[dk], disabled: !has, onClick: (e: React.MouseEvent) => keyPress(1, e) })}
        {/* instant scratch / deck pads */}
        {key(19.5, 98.5, 34.5, 9.5, "INSTANT SCRATCH", BLUE, { size: 2.2, aria: `Deck ${deckNo} instant scratch`, lit: instant[dk], onClick: () => instantOn(dk, !instant[dk]),
          title: `INSTANT SCRATCH on/off: SLOT/PAD 1–4 load the first four tracks of the “${SCRATCH_CRATE}” crate as scratch sounds (loop playback); pads = FX Trigger mode` })}
        {[72, 98, 124, 150].map((x, i) => {
          const s = slotDef(i);
          return <g key={`slot${i}`}>
            {key(x, 98.5, i < 2 ? 21 : 20.5, 9.5, "", s.col, { aria: `Deck ${deckNo} slot/pad ${i + 1}: ${s.label}`, lit: s.on, ...(s.live ? { onDown: () => slotDown(i), onUp: hotUp } : dead(s.why ?? "slot not available")) })}
            <path d={`M${X(x + 0.6)} ${105.6}L${X(x + 8)} ${99.1}H${X(x + 0.6)}Z`} fill="#0a0a0a" opacity={0.85} style={{ pointerEvents: "none" }} />
            <text x={X(x + 1.4)} y={101.7} fontSize={1.6} fontWeight={700} fill={s.on ? "#0a0a0a" : s.col} style={{ pointerEvents: "none" }}>{`SLOT ${i + 1}`}</text>
            <text x={X(x + (i < 2 ? 20 : 19.5))} y={106.8} fontSize={1.6} fontWeight={700} fill={s.on ? "#0a0a0a" : s.col} textAnchor="end" style={{ pointerEvents: "none" }}>{`PAD ${i + 1}`}</text>
          </g>;
        })}
        {key(189, 98.5, 15, 9.5, "HOT CUE", BLUE, { size: 2.1, aria: `Deck ${deckNo} deck pads hot cue mode (SHIFT: saved loop)`, lit: !instant[dk] && (dm === "hot" || dm === "saved"), blink: dm === "saved" && !instant[dk], onClick: (e: React.MouseEvent) => deckModeKey("hot", e) })}
        {key(209, 98.5, 14.5, 9.5, <tspan><tspan x={X(216.25)} dy={-1.1}>SCRATCH</tspan><tspan x={X(216.25)} dy={2.4}>BANK</tspan></tspan>, BLUE, { size: 1.9, aria: `Deck ${deckNo} deck pads scratch bank mode (SHIFT: sampler)`, lit: !instant[dk] && (dm === "scratch" || dm === "sampler"), blink: dm === "sampler" && !instant[dk], onClick: (e: React.MouseEvent) => deckModeKey("scratch", e) })}
        {/* platter */}
        <SJog cx={X(JX)} cy={JY} r={108} innerR={34.6} n={dk} d={d} tr={jogTr(dk)} vinyl sensitivity={(rpm45[dk] ? 100 / 3 / 45 : 1) * (cfg.torque === 1 ? 0.9 : 1)} color={colors[dk] ?? "#fff"} />
        <g transform={`rotate(${platterRot(dk)} ${X(JX)} ${JY})`} style={{ pointerEvents: "none" }} aria-hidden><PlatterBody cx={X(JX)} cy={JY} /></g>
        {jogDisplay(dk)}
        {/* STOP TIME */}
        <SKnob x={X(206)} y={137.5} r={4.4} aria={`Deck ${deckNo} stop time`} value={v("vinyl_brake", dk, 0)} min={0} max={6} def={0} onChange={(x) => set("vinyl_brake", dk, x)}
          format={(x) => (x < 0.05 ? "instant stop" : `${x.toFixed(1)} s`)} tick="none" skirt="#0e0e0e" face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#f2f2f2" ring="#0a0a0a" />
        {/* pitch bend, 33 / 45, START/STOP */}
        {key(20, 340.5, 14, 6.5, "−", "#e8e8e8", { size: 3.2, aria: `Deck ${deckNo} pitch bend − (SHIFT: waveform zoom out)`, ...bend(-1) })}
        {key(39.5, 340.5, 13.5, 6.5, "+", "#e8e8e8", { size: 3.2, aria: `Deck ${deckNo} pitch bend + (SHIFT: waveform zoom in)`, ...bend(1) })}
        {key(154, 340.5, 14.5, 6.5, "33", BLUE, { size: 2.8, aria: `Deck ${deckNo} 33 rpm (press twice: digital marker; SHIFT: display mode ◀)`, lit: !rpm45[dk], onClick: (e: React.MouseEvent) => speedKey(false, e) })}
        {key(173.5, 340.5, 14.5, 6.5, "45", BLUE, { size: 2.8, aria: `Deck ${deckNo} 45 rpm (press twice: digital marker; SHIFT: display mode ▶)`, lit: rpm45[dk], onClick: (e: React.MouseEvent) => speedKey(true, e) })}
        <circle cx={X(210.5)} cy={333.5} r={17.4} fill="none" stroke={d?.playing ? "#1a6cff" : "#0a3a9a"} strokeWidth={2.2} filter={d?.playing ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <SPush cx={X(210.5)} cy={333.5} r={14.2} label="START / STOP" size={2.5} fill="url(#rev7-start)" ring="#0a0a0a" ringWidth={0.8} textColor="#f2f2f2" color="url(#rev7-start)" litText="#f2f2f2"
          aria={`Deck ${deckNo} start/stop`} disabled={!has} onClick={startStop} title={`START/STOP: play / pause; the platter and playback stop over the STOP TIME (${v("vinyl_brake", dk, 0).toFixed(1)} s)`} />
      </g>
    );
  }

  // Platter angle: the motor turns the platter at 33⅓ (200°/s) or 45 rpm (270°/s) of track time while playing.
  const platterRot = (dk: number) => (((D(dk)?.position_s ?? 0) * (rpm45[dk] ? 270 : 200)) % 360 + 360) % 360;
  // Jog wrapper: loop IN/OUT adjust, SHIFT = JOG SKIP (fast search).
  const jogTr = (dk: number) => (deck: number, c: TransportCmd) => {
    const adj = adjust[deck], ar = adjRef.current;
    if (adj && ar && ar.dk === deck && (c.action === "scratch" || c.action === "nudge")) {
      const sp = c.action === "scratch" ? c.speed : c.amount * 40;
      const df = sp * 0.015 * srOf(deck) * 0.05;
      if (adj === "in") { const na = Math.max(0, ar.a + df); if (na < ar.b - 64) { ar.a = na; tr(deck, { action: "loop_set", start: ar.a, end: ar.b }); } }
      else { const nb = ar.b + df; if (nb > ar.a + 64) { ar.b = nb; tr(deck, { action: "loop_set", start: ar.a, end: ar.b }); } }
      return;
    }
    if (shift && c.action === "scratch" && c.touch) { tr(deck, { ...c, speed: Math.max(-8, Math.min(8, c.speed * 12)) }); return; }
    void dk;
    tr(deck, c);
  };

  // ---- On Jog Display ------------------------------------------------------------------------------------
  function jogDisplay(dk: number) {
    const cx = JX + (dk ? DX : 0), cy = JY;
    const d = D(dk), det = details[dk], sr = srOf(dk), has = !!d?.has_track;
    const rem = Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0));
    const lb = loopBeatsOf(d);
    const pct = d ? (d.rate - 1) * 100 : 0, rg = range[dk];
    const ks = Math.round(v("key_shift", dk, 0));
    const pos = posOf(dk);
    const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
    const rot = platterRot(dk);
    const ms = msg[dk];
    const keyTxt = det?.summary?.key ?? det?.summary?.camelot ?? "—";
    const bpm = d?.bpm ?? 0;
    const bright = 0.45 + cfg.jogBrt * 0.1375;
    const top = (
      <g>
        <text x={cx - 1} y={cy - 28.6} fontSize={2.6} fill={lb ? "#3aa0ff" : "#666"} textAnchor="end">{lb ? `◇ ${beatTxt(Math.round(lb * 32) / 32)}` : ""}</text>
        <text x={cx + 1} y={cy - 28.6} fontSize={2.6} fill="#e8e8e8">{`${ks ? `${ks > 0 ? "+" : ""}${ks} ` : ""}${keyTxt}`}</text>
        <text x={cx - 17.5} y={cy - 22} fontSize={2.4} fill="#e8e8e8" textAnchor="middle">{`${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`}</text>
        <text x={cx} y={cy - 20.6} fontSize={6} fill="#fff" textAnchor="middle">{bpm ? Math.floor(bpm) : "--"}<tspan fontSize={3.4}>{bpm ? `.${(bpm % 1).toFixed(1).slice(2)}` : ""}</tspan></text>
        <text x={cx + 17.5} y={cy - 22} fontSize={2.4} fill="#e8e8e8" textAnchor="middle">{`±${rg}`}</text>
      </g>
    );
    const timeTxt = <text x={cx} y={cy + 31} fontSize={4.6} fill="#fff" textAnchor="middle">{has ? `-${fmtTime(rem)}` : "--:--"}</text>;
    let body: ReactNode;
    const vstrip = (key: string, x: number, w: number, y: number, h: number, node: ReactNode) => (
      <g key={key} transform={`rotate(-90 ${x + w / 2} ${y + h / 2})`}><SScreen x={x + w / 2 - h / 2} y={y + h / 2 - w / 2} w={h} h={w}>{node}</SScreen></g>
    );
    if (settings && settings.side === dk) {
      const it = UTIL[settings.cur];
      body = <g>
        <text x={cx} y={cy - 24} fontSize={2.6} fontWeight={700} fill="#3aa0ff" textAnchor="middle">UTILITY</text>
        {[-2, -1, 0, 1, 2].map((o) => {
          const u = UTIL[settings.cur + o]; if (!u) return null;
          return <g key={o}>
            {o === 0 && <rect x={cx - 27} y={cy - 4.2 + o * 5.4} width={54} height={4.8} rx={0.6} fill={settings.edit != null ? "#5a3a0a" : "#1f4a7a"} />}
            <text x={cx - 25.6} y={cy - 0.8 + o * 5.4} fontSize={2.3} fill={u.na ? "#7a7a7a" : o === 0 ? "#fff" : "#a8a8a8"}>{u.name.slice(0, 28)}</text>
          </g>;
        })}
        <text x={cx} y={cy + 19} fontSize={3} fontWeight={700} fill={it.na ? "#ff6a5a" : "#ffd27a"} textAnchor="middle">{it.na ? "N/A IN SUBMOTIF" : utilVal(it, settings.edit)}</text>
        <text x={cx} y={cy + 24} fontSize={1.9} fill="#8a8a8a" textAnchor="middle">{settings.edit != null ? "turn: value · press: set · BACK: cancel" : "turn: item · press: edit · BACK: close"}</text>
      </g>;
    } else if (ms) {
      body = <g>{top}<rect x={cx - 27} y={cy - 6} width={54} height={9} rx={1} fill="#101820" /><text x={cx} y={cy + 0.4} fontSize={2.7} fontWeight={700} fill="#ffe07a" textAnchor="middle">{ms.text.slice(0, 30)}</text>{timeTxt}</g>;
    } else if (Date.now() - browse.at < 5000 && browse.side === dk) {
      const crateList = ["All tracks", ...crates.map((c) => c.name)];
      const items = browse.focus === "crates" ? crateList : (browse.crate === 0 ? lib.map((x) => x.title) : (crates[browse.crate - 1]?.members ?? []).map((id) => lib.find((x) => x.id === id)?.title ?? id));
      const cur = browse.focus === "crates" ? browse.crate : browse.cur;
      body = <g>
        <text x={cx} y={cy - 24} fontSize={2.4} fontWeight={700} fill="#3aa0ff" textAnchor="middle">{browse.focus === "crates" ? "CRATES" : (crateList[browse.crate] ?? "").slice(0, 22)}</text>
        {items.length === 0 && <text x={cx} y={cy} fontSize={2.6} fill="#8a8a8a" textAnchor="middle">EMPTY</text>}
        {[-2, -1, 0, 1, 2].map((o) => {
          const it = items[cur + o];
          return it == null ? null : <g key={o}>
            {o === 0 && <rect x={cx - 27} y={cy - 4.4 + o * 5.6} width={54} height={5} rx={0.6} fill="#1f4a7a" />}
            <text x={cx - 25.6} y={cy - 0.8 + o * 5.6} fontSize={2.6} fill={o === 0 ? "#fff" : "#9aa0a6"}>{String(it).slice(0, 26)}</text>
          </g>;
        })}
      </g>;
    } else if (disp[dk] === 0) {
      // WAVEFORM MODE: overall waveform (left), detailed waveform (centre), other deck's detailed waveform (right)
      const od = D(1 - dk), odet = details[1 - dk], span = zoom[dk] * sr;
      const nodes: ReactNode[] = [];
      if (has && det?.waveform) {
        nodes.push(vstrip("ov", cx - 22, 7, cy - 18.5, 44, <Waveform wf={det.waveform} height={7} resolution={5} cues={det.cues} position={pos} frames={det.frames ?? undefined} label={`Deck ${dk + 1} overall waveform`} />));
        nodes.push(vstrip("dt", cx - 9, 19, cy - 18.5, 44, <Waveform wf={det.waveform} height={19} resolution={5} cues={det.cues} position={pos} frames={det.frames ?? undefined} view={[pos - span / 2, pos + span / 2]} label={`Deck ${dk + 1} detailed waveform`} />));
      }
      if (od?.has_track && odet?.waveform) {
        const op = (od.position_s ?? 0) * srOf(1 - dk), osp = zoom[dk] * srOf(1 - dk);
        nodes.push(vstrip("ot", cx + 14, 8, cy - 18.5, 44, <Waveform wf={odet.waveform} height={8} resolution={5} cues={odet.cues} position={op} frames={odet.frames ?? undefined} view={[op - osp / 2, op + osp / 2]} label={`Deck ${2 - dk} detailed waveform`} />));
      }
      body = <g>
        {top}
        <rect x={cx - 22} y={cy - 18.5} width={7} height={44} fill="#140c08" />
        <rect x={cx - 9} y={cy - 18.5} width={19} height={44} fill="#0a0a0a" />
        <rect x={cx + 14} y={cy - 18.5} width={8} height={44} fill="#140c08" />
        {nodes}
        {!(has && det?.waveform) && <text x={cx} y={cy + 1} fontSize={2.2} fill="#5a5a5a" textAnchor="middle">{has ? "NO WAVEFORM" : "NO TRACK"}</text>}
        <path d={`M${cx - 23.5} ${cy - 18.5 + 44 * (1 - frac)}h2`} stroke="#fff" strokeWidth={0.6} />
        <path d={`M${cx - 10} ${cy + 3.5}H${cx + 23}`} stroke="#fff" strokeWidth={0.5} />
        {timeTxt}
      </g>;
    } else if (disp[dk] === 1) {
      // VIRTUAL DECK MODE
      const el = d?.position_s ?? 0;
      const near = hot(dk).filter(Boolean).map((c) => c!).sort((a, b) => Math.abs(a.frame - pos) - Math.abs(b.frame - pos))[0];
      body = <g>
        {top}
        <circle cx={cx} cy={cy + 3} r={15.5} fill="none" stroke="#2a2a2a" strokeWidth={1.6} />
        <g transform={`rotate(${rot} ${cx} ${cy + 3})`}><circle cx={cx} cy={cy + 3 - 15.5} r={1.4} fill={colors[dk] ?? "#fff"} /></g>
        <circle cx={cx} cy={cy + 3} r={15.5} fill="none" stroke="#3aa0ff" strokeWidth={0.6} strokeDasharray={`${2 * Math.PI * 15.5 * frac} 999`} transform={`rotate(-90 ${cx} ${cy + 3})`} />
        <text x={cx} y={cy + 0.5} fontSize={3} fill="#e8e8e8" textAnchor="middle">{fmtTime(el)}</text>
        <text x={cx} y={cy + 5.6} fontSize={3} fill="#9a9a9a" textAnchor="middle">{`-${fmtTime(rem)}`}</text>
        <text x={cx - 25} y={cy + 12} fontSize={2.2} fontWeight={700} fill={d?.slip ? "#ff4a3a" : "#3a2020"}>SLIP</text>
        <text x={cx + 25} y={cy - 12} fontSize={2.2} fill="#e8e8e8" textAnchor="end">{ks ? `${ks > 0 ? "+" : ""}${ks}` : "±0"}</text>
        <text x={cx + 25} y={cy + 12} fontSize={2.2} fontWeight={700} fill={keySynced[dk] ? "#3aa0ff" : "#1a2a3a"} textAnchor="end">KEY SYNC</text>
        <text x={cx + 25} y={cy + 17} fontSize={2.2} fill={near ? HOT_COL[near.hotcue_slot ?? 0] : "#3a3a3a"} textAnchor="end">{near ? `HC ${(near.hotcue_slot ?? 0) + 1}` : "HC –"}</text>
        {timeTxt}
      </g>;
    } else {
      body = <g>
        {top}
        {disp[dk] === 2
          ? <><circle cx={cx} cy={cy + 3} r={17} fill={has ? "url(#rev7-art)" : "#111"} /><text x={cx} y={cy + 4} fontSize={2.5} fontWeight={700} fill="#fff" textAnchor="middle">{(d?.title ?? "NO ARTWORK").slice(0, 20)}</text></>
          : <text x={cx} y={cy + 5} fontSize={7} fontWeight={800} fill="#f2f2f2" textAnchor="middle">SUBMOTIF</text>}
        {timeTxt}
      </g>;
    }
    return (
      <g style={{ pointerEvents: "none" }} aria-label={`Deck ${dk + 1} on jog display`}>
        <circle cx={cx} cy={cy} r={34.6} fill="#0a0a0a" stroke="#4a4a4a" strokeWidth={0.8} />
        <circle cx={cx} cy={cy} r={RD * DS} fill="#000" />
        {[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={cx} cy={cy} r={26.4 + i * 1.05} fill="none" stroke="#3a3a3a" strokeWidth={0.22} />)}
        <g opacity={bright} transform={`translate(${cx} ${cy}) scale(${DS}) translate(${-cx} ${-cy})`}>
          {body}
          {marker[dk] && !settings && <g transform={`rotate(${rot} ${cx} ${cy})`}><rect x={cx - 1.1} y={cy - 30} width={2.2} height={26} rx={1.1} fill="#f4f4f4" /></g>}
        </g>
      </g>
    );
  }

  // ---- utility settings ------------------------------------------------------------------------------------
  const utilIdx = (it: UItem): number => {
    if (it.key) return Number(cfg[it.key] ?? 0);
    if (it.eng === "phones") return v("output_mode", 0, 0) === 3 ? 1 : 0;
    if (it.eng === "booth") return v("booth_mono", 0, 0) > 0.5 ? 1 : 0;
    if (it.ctl) { const x = v(it.ctl.id, 0, it.ctl.v[0]); let bi = 0; it.ctl.v.forEach((y, i) => { if (Math.abs(y - x) < Math.abs(it.ctl!.v[bi] - x)) bi = i; }); return bi; }
    if (it.act === "save") return cfg.bank == null ? 0 : cfg.bank + 1;
    return 0;
  };
  function utilVal(it: UItem, edit: number | null) { return it.vals?.[edit ?? utilIdx(it)] ?? ""; }
  function stepSettings(st: number) {
    setSettings((s) => {
      if (!s) return s;
      if (s.edit == null) return { ...s, cur: clampN(s.cur + st, 0, UTIL.length - 1) };
      const it = UTIL[s.cur]; return { ...s, edit: clampN(s.edit + st, 0, (it.vals?.length ?? 1) - 1) };
    });
  }
  function pressSettings() {
    const s = settings; if (!s) return;
    const it = UTIL[s.cur];
    if (it.na) { flash(s.side, "N/A IN SUBMOTIF"); return; }
    if (s.edit == null) { setSettings({ ...s, edit: utilIdx(it) }); return; }
    const x = s.edit;
    if (it.key) setCfg((c) => ({ ...c, [it.key!]: x }));
    if (it.eng === "phones") set("output_mode", 0, x ? 3 : 0);
    if (it.eng === "booth") set("booth_mono", 0, x);
    if (it.ctl) set(it.ctl.id, 0, it.ctl.v[x]);
    if (it.act === "reset" && x === 1) {
      setCfg(() => ({ ...CFG0, slots: [...PRINT], banks: [[...PRINT], [...PRINT]] })); set("output_mode", 0, 0); set("booth_mono", 0, 0);
      for (const u of UTIL) if (u.ctl) set(u.ctl.id, 0, u.ctl.v[u.ctl.d ?? 0]);   // factory defaults: stereo, 0 dB, limiter ON
    }
    if (it.act === "save" && x > 0) setCfg((c) => { const banks: [string[], string[]] = [[...c.banks[0]], [...c.banks[1]]]; banks[x - 1] = [...c.slots]; return { ...c, banks }; });
    setSettings({ ...s, edit: null });
  }
  // FILTER knob type follows the FX BANK setting
  const ftype = FILTER_TYPES[cfg.filterType] ?? FILTER_TYPES[0];
  useEffect(() => { if (v("color_fx", 0, 0) !== ftype[1]) set("color_fx", 0, ftype[1]); }, [cfg.filterType]);
  // BOOTH ATT. is the engine's booth output attenuator (`booth_att`) after the BOOTH LEVEL knob
  const boothAtt = v("booth_att", 0, 0);
  const boothKnobDb = Math.min(0, v("booth_db", 0, -60));
  const setBooth = (db: number) => set("booth_db", 0, db <= -59.9 ? -60 : Math.max(-60, db));

  // ---- FX SELECT ------------------------------------------------------------------------------------------
  function reassignFx(k: number, st: number) {
    const cur = FX_NAMES.indexOf(cfg.slots[k]), nx = FX_NAMES[(cur + st + FX_NAMES.length) % FX_NAMES.length];
    setCfg((c) => { const slots = [...c.slots]; slots[k] = nx; return { ...c, slots, bank: null }; });
    downAt.current[`fxr${k}`] = 1;
  }
  const fxDown = (k: number, e?: { shiftKey?: boolean }) => {
    fxHeld.current = k; downAt.current[`fxr${k}`] = 0;
    if (sh(e)) {
      unshift(); downAt.current[`fxr${k}`] = -1;
      if (k === 4 || k === 5) { const b = k - 4; setCfg((c) => ({ ...c, slots: [...c.banks[b]], bank: b })); setFxSel(null); notify?.(`FX BANK ${b ? "B" : "A"} loaded`, "info"); return; }
      if (k === 1) { notify?.(NA("software effects — Serato DJ Pro's own effect set (the manual: 1 internal Beat FX + up to 5 software effects at once), which SUBMOTIF does not have; its 20 Beat FX are the internal effect here (SHIFT + ECHO selects Beat FX)"), "warn"); return; }
      if (k === 0) { notify?.("FX SELECT: Beat FX", "info"); return; }
      return;
    }
  };
  const fxUp = (k: number) => {
    fxHeld.current = null;
    if (downAt.current[`fxr${k}`] === 1) { downAt.current[`fxr${k}`] = 0; setFxSel(k); return; } // reassigned while held: select it
    if (downAt.current[`fxr${k}`] === -1) return;
    const name = cfg.slots[k], def = FXC[name];
    if (!def || def.t == null) { notify?.(NA(def?.why ?? `"${name}" is not one of the 20 Beat FX of the manual`) + " — hold this key and turn a rotary selector to assign another effect", "warn"); return; }
    setFxSel((s) => (s === k ? null : k));
  };
  const beatStep = (dir: 1 | -1, e?: { shiftKey?: boolean }) => {
    if (sh(e)) {
      unshift();
      if (subOk) { setFxSub((x) => ({ ...x, [fxName!]: clampN(subVal + dir, 1, subMax) })); return; }
      if (subDef?.na) notify?.(NA(subDef.na), "warn");
      else if (fxName && !subDef) notify?.(`${fxName}: the manual lists no sub parameter for this effect`, "info");
      return;
    }
    if (!fxName) return;
    setFxBeat((b) => ({ ...b, [fxName]: clampN(bi + dir, 0, vals.length - 1) }));
  };
  const tapPress = (e?: { shiftKey?: boolean }) => {
    if (sh(e)) { unshift(); set("beat_fx_bpm", 0, 0); fxTaps.current = []; return; }
    const now = Date.now(), tp = fxTaps.current.filter((x) => now - x < 2000); tp.push(now); fxTaps.current = tp.slice(-8);
    if (tp.length >= 2) set("beat_fx_bpm", 0, clampN(Math.round((60000 / ((tp[tp.length - 1] - tp[0]) / (tp.length - 1))) * 10) / 10, 40, 300));
  };

  // ---- performance pads -----------------------------------------------------------------------------------
  function padSection(dk: number) {
    const x0 = dk ? 372 : 244.5;
    const d = D(dk), has = !!d?.has_track, sr = srOf(dk), fpb = fpbOf(dk), pos = posOf(dk);
    const m = pmode[dk];
    const hc = hot(dk);
    const sl = slicer[dk];
    const pr = pitchRg[dk];
    const S2 = shift ? " (SHIFT)" : "";
    const ledK = 0.55 + cfg.ledBrt * 0.15;
    const padDef = (i: number): { label: string; col: string; on: boolean; live: boolean; why?: string } => {
      if (instant[dk]) { const ok = engT != null; return { label: `FX TRIGGER ${fxName ?? "—"} ${beatTxt(FX_TRIG[i])}`, col: "#2a8cff", on: trig?.side === dk && Math.abs(trig.beats - FX_TRIG[i]) < 1e-6, live: ok, why: "select a Beat FX with FX SELECT first" }; }
      if (!has && m !== "scratch") return { label: "no track", col: "#3a3a3a", on: false, live: false, why: "no track loaded" };
      if (m === "hot") { const c = hc[i]; return { label: `HOT CUE ${i + 1}${c ? ` ${fmtTime(c.frame / sr)}` : " (empty)"}`, col: HOT_COL[i], on: !!c, live: true }; }
      if (m === "roll") { const b = ROLL_RANGES[rollRg[dk]][i]; return { label: `ROLL ${beatTxt(b)}`, col: "#2ad84a", on: rollHeld[dk] != null && Math.abs(rollHeld[dk]! - b) < 1e-6, live: !!d?.grid_valid || !!d?.bpm, why: "beat grid needed" }; }
      if (m === "saved") { const s = savedSlots(dk)[i]; const act = !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 64; return { label: `SAVED LOOP ${i + 1}${s ? "" : " (empty)"}`, col: "#2a6cff", on: !!s, live: true, ...(act ? { col: "#7ab8ff" } : {}) }; }
      if (m === "pitch") { const st = clampN(PITCH_RANGES[pr.r][i] + pr.off, -12, 12); return { label: `PITCH PLAY ${st >= 0 ? "+" : ""}${st}${pr.cue != null ? ` from hot cue ${pr.cue + 1}` : ""}`, col: "#e0d020", on: Math.round(v("key_shift", dk, 0)) === st, live: true }; }
      if (m === "slicer") return { label: `SLICER LOOP section ${i + 1}`, col: "#2ad84a", on: sl.start != null && d != null && Math.floor(((pos - sl.start) / fpb) / (DOMAINS[sl.dom] / 8)) === i, live: !!d?.grid_valid || !!d?.bpm, why: "beat grid needed" };
      if (m === "scratch") { const id = scratchCrate()?.members[i]; return { label: `SCRATCH BANK ${i + 1}${id ? "" : " (empty)"}`, col: "#ff3b36", on: !!id, live: true }; }
      if (m === "flip") return { label: `SAVED FLIP ${i + 1}`, col: "#2a6cff", on: false, live: false, why: FLIP_WHY };
      return { label: `SAMPLER ${i + 1}`, col: "#ff3b36", on: false, live: false, why: SAMPLER_WHY };
    };
    const padDown = (i: number, e?: { shiftKey?: boolean }) => {
      if (instant[dk]) { setTrig({ side: dk, beats: FX_TRIG[i] }); return; }
      if (m === "scratch") { if (sh(e)) { unshift(); const id = prevTrack.current[dk]; if (id) api.loadDeck(dk, id).catch(fail); else flash(dk, "NO LAST LOADED TRACK"); return; } loadScratch(dk, i, false); return; }
      if (!d?.asset_id) return;
      if (m === "hot") { hotDownP(i, e); return; }
      if (m === "saved") { const S = sh(e); if (S) unshift(); savedLoopPress(dk, i, S); return; }
      if (m === "roll") {
        const b = ROLL_RANGES[rollRg[dk]][i];
        if (rollHeld[dk] == null) { slipWas.current[dk] = !!d.slip; if (!d.slip) tr(dk, { action: "slip", on: true }); }
        setRollHeld((x) => upd(x, dk, b)); tr(dk, { action: "loop", beats: b }); return;
      }
      if (m === "pitch") {
        if (sh(e)) { unshift(); if (hc[i]) { setPitchRg((x) => upd(x, dk, { ...x[dk], cue: i })); flash(dk, `PITCH PLAY: HOT CUE ${i + 1}`); } else flash(dk, `HOT CUE ${i + 1} EMPTY`); return; }
        const st = clampN(PITCH_RANGES[pr.r][i] + pr.off, -12, 12);
        set("key_shift", dk, st);
        const c = pr.cue != null ? hc[pr.cue] : hc.find(Boolean);
        if (c) { tr(dk, { action: "seek", frame: c.frame }); if (!d.playing) tr(dk, { action: "play", quantize: false }); }
        return;
      }
      if (m === "slicer") {
        let start = sl.start;
        if (start == null) { start = beatFloor(dk, pos); setSlicer((x) => upd(x, dk, { ...x[dk], start })); }
        const dom = DOMAINS[sl.dom], sec = dom / 8, a = start + i * sec * fpb;
        slicePress.current[dk] = { t0: Date.now(), pos0: pos };
        tr(dk, { action: "loop_set", start: a, end: a + sec * QUANTS[sl.q] * fpb }); tr(dk, { action: "seek", frame: a });
      }
    };
    const padUp = () => {
      if (instant[dk]) { setTrig(null); return; }
      if (m === "hot") { if (hotHeld.current[dk]) { hotHeld.current[dk] = false; tr(dk, { action: "slip_jump", frame: 0, hold: false }); } return; }
      if (m === "roll" && rollHeld[dk] != null) { setRollHeld((x) => upd(x, dk, null)); tr(dk, { action: "loop_exit" }); if (!slipWas.current[dk]) tr(dk, { action: "slip", on: false }); return; }
      if (m === "slicer" && slicePress.current[dk] && sl.start != null && d) {
        // back to the domain loop at the point playback would have reached by now
        const p = slicePress.current[dk]!; slicePress.current[dk] = null;
        const dom = DOMAINS[sl.dom] * fpb, ahead = ((Date.now() - p.t0) / 1000) * (d.rate || 1) * sr;
        const tgt = sl.start + ((((p.pos0 - sl.start) + ahead) % dom) + dom) % dom;
        tr(dk, { action: "loop_set", start: sl.start, end: sl.start + dom }); tr(dk, { action: "seek", frame: tgt });
      }
    };
    function hotDownP(i: number, e?: { shiftKey?: boolean }) {
      const c = hc[i];
      if (c && sh(e)) { unshift(); api.deleteCue(c.id).then(() => reload(dk)).catch(fail); return; }
      if (c) {
        if (silent[dk]) setSilent((s) => upd(s, dk, false));
        if (cfg.seHot === 0) smoothEcho(dk, "hot cue");
        if (c.loop_end_frame != null) { tr(dk, { action: "seek", frame: c.frame }); tr(dk, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); if (!d!.playing) tr(dk, { action: "play", quantize: false }); return; } // hot loop stored on another unit
        if (d!.slip && d!.playing) { tr(dk, { action: "slip_jump", frame: c.frame, hold: true }); hotHeld.current[dk] = true; return; } // slip hot cue while held
        tr(dk, { action: "seek", frame: c.frame }); if (!d!.playing) tr(dk, { action: "play", quantize: false });
        return;
      }
      api.setHotcue(d!.asset_id!, i, d!.loop_active ? d!.loop_start_s * sr : pos).then(() => reload(dk)).catch(fail);
    }
    const modeKey = (normal: PMode, shifted: PMode, e?: { shiftKey?: boolean }) => {
      if (instant[dk]) { flash(dk, "PADS: FX TRIGGER (INSTANT SCRATCH)"); return; }
      const nm = sh(e) ? shifted : normal;
      if (sh(e)) unshift();
      if (m === "slicer" && nm !== "slicer" && d?.loop_active) tr(dk, { action: "loop_exit" });
      if (nm === "slicer" && d?.has_track) {
        const start = beatFloor(dk, pos), dom = DOMAINS[sl.dom] * fpb;
        setSlicer((x) => upd(x, dk, { ...x[dk], start })); tr(dk, { action: "loop_set", start, end: start + dom });
      }
      if (nm === "sampler") notify?.(NA(SAMPLER_WHY), "warn");
      if (nm === "flip") notify?.(NA(FLIP_WHY), "warn");
      setPmode((x) => upd(x, dk, nm));
    };
    const param = (dir: 1 | -1, e?: { shiftKey?: boolean }) => {
      const S = sh(e); if (S) unshift();
      if (m === "roll") { setRollRg((x) => upd(x, dk, clampN(x[dk] + dir, 0, 3))); const r = ROLL_RANGES[clampN(rollRg[dk] + dir, 0, 3)]; flash(dk, `ROLL ${beatTxt(r[0])} – ${beatTxt(r[7])}`); return; }
      if (m === "pitch") {
        if (S) { setPitchRg((x) => upd(x, dk, { ...x[dk], off: clampN(x[dk].off + dir, -5, 5) })); flash(dk, `PITCH RANGE ${pr.off + dir >= 0 ? "+" : ""}${pr.off + dir}`); return; }
        const ni = clampN(PR_ORDER.indexOf(pr.r) + dir, 0, 2); setPitchRg((x) => upd(x, dk, { ...x[dk], r: PR_ORDER[ni] })); flash(dk, `PITCH ${PR_ORDER[ni].toUpperCase()} RANGE`); return;
      }
      if (m === "slicer") {
        if (S) {
          const nd = clampN(sl.dom + dir, 0, DOMAINS.length - 1), start = beatFloor(dk, pos);
          setSlicer((x) => upd(x, dk, { ...x[dk], dom: nd, start })); if (d?.has_track) tr(dk, { action: "loop_set", start, end: start + DOMAINS[nd] * fpb }); flash(dk, `DOMAIN ${DOMAINS[nd]} BEATS`); return;
        }
        const nq = clampN(sl.q + dir, 0, 3); setSlicer((x) => upd(x, dk, { ...x[dk], q: nq })); flash(dk, `QUANTIZATION ${beatTxt(QUANTS[nq])}`); return;
      }
      if (m === "saved") {
        if (!d?.loop_active) { flash(dk, "SAVED LOOP: LOOP LENGTH (DURING A LOOP)"); return; }
        const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * (dir > 0 ? 2 : 0.5);
        if (len > 16) { overwriteSaved(dk, a, a + len); tr(dk, { action: "loop_set", start: a, end: a + len }); }
        return;
      }
      if (m === "sampler") { notify?.(NA(SAMPLER_WHY), "warn"); return; }
      flash(dk, `${PMODE_NAME[m]}: NO PARAMETER`);
    };
    const keys: [PMode, PMode, string, string, string][] = [["hot", "pitch", "HOT CUE", "#f4ec1a", "#6a6410"], ["roll", "slicer", "ROLL", "#22e040", "#145a20"], ["saved", "flip", "SAVED LOOP", "#2a7cff", "#163a78"], ["sampler", "scratch", "SAMPLER", "#ff3a40", "#6a1a1c"]];
    const pmX = (i: number) => x0 + i * 30;
    const pX = dk ? 732 - 268 : 244.5, nX = dk ? 732 - 253.5 : 258;
    return (
      <g key={`pads${dk}`}>
        {key2(pX, 133.5, dk ? 10 : 9, 8, "◀", AMBER, { aria: `Deck ${dk + 1} parameter 1 ◀ (SHIFT: parameter 2)`, onClick: (e: React.MouseEvent) => param(-1, e) })}
        {key2(nX, 133.5, dk ? 9 : 10, 8, "▶", AMBER, { aria: `Deck ${dk + 1} parameter 1 ▶ (SHIFT: parameter 2)`, onClick: (e: React.MouseEvent) => param(1, e) })}
        <SPush cx={dk ? 451.5 : 280.5} cy={138} r={3.6} label="" fill="#141414" ring={silent[dk] ? RED : "#8a2a2a"} ringWidth={1.1} color={RED} lit={silent[dk]}
          aria={`Deck ${dk + 1} silent cue`} title="SILENT CUE: mute the deck's sound (press again, or play a hot cue, to cancel)" disabled={dk >= n}
          onClick={() => { if (instant[dk]) { flash(dk, "SILENT CUE OFF (INSTANT SCRATCH)"); return; } const on = !silent[dk]; if (on && cfg.seSilent === 0) smoothEcho(dk, "silent cue"); setSilent((s) => upd(s, dk, on)); }} />
        {keys.map(([a, b, l, col, dim], i) => {
          const on = !instant[dk] && (m === a || m === b);
          return <SPush key={l} x={pmX(i)} y={155.2} w={25.5} h={7} rx={0.8} label={l} size={2.7} fill={dim} ring="#0a0a0a" ringWidth={0.5} textColor={col} color={col} litText="#0a0a0a"
            lit={on} blink={on && m === b} aria={`Deck ${dk + 1} ${l.toLowerCase()} mode (SHIFT: ${PMODE_NAME[b].toLowerCase()})`} onClick={(e) => modeKey(a, b, e)}
            title={a === "sampler" ? `SAMPLER: ${NA(SAMPLER_WHY)}; SHIFT: SCRATCH BANK (pads load the “${SCRATCH_CRATE}” crate)` : b === "flip" ? `SAVED LOOP; SHIFT: SAVED FLIP — ${NA(FLIP_WHY)}` : undefined} />;
        })}
        {Array.from({ length: 8 }, (_, i) => {
          const p = padDef(i), x = pmX(i % 4), y = i < 4 ? 172.6 : 198;
          return <SPush key={`p${i}`} x={x} y={y} w={25.5} h={21.4} rx={1.6} label="" fill={`${p.col}${p.on ? "88" : "26"}`} ring="#050505" ringWidth={0.9} color={p.col}
            lit={p.on && ledK > 0.9} aria={`Deck ${dk + 1} pad ${i + 1}: ${p.label}${p.on ? " (lit)" : ""}${S2}`}
            {...(p.live ? { onDown: () => padDown(i), onUp: padUp } : { disabled: true, title: NA(p.why ?? "pad not available") })} />;
        })}
      </g>
    );
  }
  const key2 = (x: number, y: number, w: number, h: number, label: ReactNode, col: string, extra: Record<string, any> = {}) =>
    <SPush x={x} y={y} w={w} h={h} rx={0.8} label={label} size={2.9} fill="#2b2b2b" ring="#0e0e0e" ringWidth={0.6} textColor={col} color={col} litText="#0a0a0a" {...extra} />;

  // ---- mixer section ---------------------------------------------------------------------------------------
  const peak = (c: number) => t?.decks?.[c]?.peak ?? 0;
  const mp = t?.master_peak ?? [0, 0];
  const clip = Math.max(mp[0], mp[1]) > 0.98;
  const knob = { tick: "none", skirt: "#0e0e0e", face: "url(#rev7-knob)", capFill: "url(#rev7-cap)", pointer: "#f2f2f2", ring: "#1a1a1a" } as const;
  const meterCols: [string, string, string] = ["#c8f028", "#ffa21a", "#ff2a2a"];
  const fxLit = (k: number) => fxSel === k;
  const xc = v("xf_curve", 0, 0);
  const xcPos = xc === 1 ? 0.85 : xc === 2 ? 0.5 : 0.15;
  const anyFx = leverBits !== 0 || !!trig || !!se;

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(e.clientX < (e.currentTarget as HTMLElement).getBoundingClientRect().left + (e.currentTarget as HTMLElement).clientWidth / 2 ? 0 : 1, id).catch(fail); }}>
      <Unit w={W} h={H} bg={BG} label="DDJ-REV7 controller" className="lic-unit">
        {deckSection(0)}
        {deckSection(1)}

        {/* channel strips */}
        {DK.map((c) => {
          const side = c, m = (x: number) => (side ? 732 - x : x), fx = m(263.5), ex = m(303.5), live = c < n, why = { disabled: true, title: NA("channel not in use") };
          return (
            <g key={`ch${c}`}>
              <Slide3 x={fx} y={21.8} w={17} h={7} pos={0} aria={`Channel ${c + 1} input selector`} names={["A (computer A)", "PHONO/LINE", "B (computer B)"]} why={INPUT_WHY} />
              <SKnob x={fx} y={45.5} r={6.8} aria={`Channel ${c + 1} trim`} value={db2c(v("trim", c, 0), -24, 9)} min={-1} max={1} def={0} format={(p) => (p <= -0.999 ? "−∞ dB (off)" : dbFmt(c2db(p, -24, 9)))} {...knob} face="url(#rev7-trim)" capFill="url(#rev7-trim)" pointer="#1a1a1a"
                {...(live ? { onChange: (p: number) => set("trim", c, c2db(p, -24, 9)) } : why)} />
              <SKnob x={fx} y={71} r={9.2} aria={`Channel ${c + 1} filter (${ftype[0]})`} value={v("color", c, 0)} min={-1} max={1} def={0} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a"
                format={(x) => (Math.abs(x) < 0.02 ? "off (centre)" : `${x < 0 ? "LPF" : "HPF"} ${Math.round(Math.abs(x) * 100)}%`)}
                {...(live ? { onChange: (x: number) => set("color", c, Math.abs(x) < 0.02 ? 0 : x) } : { disabled: true, title: NA("channel not in use") })} />
              {profile.bands.slice(0, 3).map((b, i) => {
                const y = [21, 46, 70.5][i], lo = b.kill ? -26 : b.min, hi = b.max;
                const val = v(b.control, c, 0), pv = b.kill && val <= -26 ? -1 : db2c(val, lo, hi);
                return <SKnob key={b.control} x={ex} y={y} r={7.6} aria={`Channel ${c + 1} ${["hi", "mid", "low"][i]} (${b.label})`} value={pv} min={-1} max={1} def={0}
                  format={(p) => (b.kill && p <= -0.995 ? "−∞ (kill)" : dbFmt(c2db(p, lo, hi)))} {...knob}
                  {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= -0.995 ? -80 : c2db(p, lo, hi)) } : why)} />;
              })}
              <SFader x={CHX[c] - 1} y={250.5} w={2} h={40} aria={`Channel ${c + 1} fader`} value={phys.current[c]} min={0} max={1} def={1} capw={20} caph={11} capFill="url(#rev7-fcap)" capLine="#2a2a2a" slotFill="#000" tickSide="none"
                format={(x) => `${Math.round(x * 100)}%${silent[c] ? " (silent cue)" : ""}${fxDef?.lv && ((leverBits | (trig ? 1 << trig.side : 0)) & (1 << c)) ? ` — ${fxName} on: the fader plays the synth, not the volume` : ""}`} {...(live ? { onChange: (x: number) => moveFader(c, x) } : {})} />
              <SMeter x={[356.3, 376.7][c] - 0.6} y={246.9} w={1.2} h={49.3} n={9} peak={live ? peak(c) : 0} label={`Channel ${c + 1} level`} off="#151515" colors={meterCols} />
            </g>
          );
        })}
        {padSection(0)}
        {padSection(1)}
        {/* master / booth */}
        <SKnob x={346.5} y={21} r={7.6} aria="Booth level" value={db2b(boothKnobDb)} min={0} max={1} def={0} onChange={(p) => setBooth(b2db(p))} format={(p) => dbFmt(b2db(p))} {...knob}
          title={`Booth level: ${dbFmt(boothKnobDb)}${boothAtt < -0.05 ? ` (BOOTH ATT. ${Math.round(boothAtt)} dB)` : ""}. Booth output: interface outputs 5/6`} />
        <SKnob x={385.5} y={21} r={7.6} aria="Master level" value={db2m(v("master_db", 0, 0))} min={0} max={1} def={0.72} onChange={(p) => set("master_db", 0, m2db(p))} format={(p) => dbFmt(m2db(p))} {...knob} />
        <SMeter x={363.9} y={246.9} w={1.2} h={49.3} n={9} peak={mp[0]} label="Master level L" off="#151515" colors={meterCols} />
        <SMeter x={367.5} y={246.9} w={1.2} h={49.3} n={9} peak={mp[1]} label="Master level R" off="#151515" colors={meterCols} />
        <text x={366} y={245.2} fontSize={2.2} fontWeight={700} fill={clip ? "#ff3030" : "#5a1414"} textAnchor="middle" style={{ pointerEvents: "none" }}>CLIP{clip && <animate attributeName="opacity" values="1;0.15;1" dur="0.6s" repeatCount="indefinite" />}</text>
        {/* effects section display */}
        <g style={{ pointerEvents: "none" }} aria-label="Effects section display" opacity={0.55 + cfg.ledBrt * 0.15}>
          <rect x={348.4} y={54.4} width={36.6} height={14.8} rx={1} fill="#120d15" />
          {cfg.bank != null && <><rect x={349.2} y={55.2} width={3.6} height={3} rx={0.4} fill="#e8e8e8" /><text x={351} y={57.6} fontSize={2.3} fontWeight={800} fill="#111" textAnchor="middle">{cfg.bank ? "B" : "A"}</text></>}
          <text x={366.8} y={59.6} fontSize={(fxName ?? "").length > 14 ? 2.4 : (fxName ?? "").length > 9 ? 3 : 3.8} fontWeight={700} fill="#f2f2f2" textAnchor="middle">{fxName ?? "— — —"}</text>
          <text x={352.6} y={63.8} fontSize={1.6} fontWeight={700} fill="#d8d8d8" textAnchor="middle">{fxBpmSet > 0 ? "TAP" : "AUTO"}</text>
          <text x={352.6} y={67.8} fontSize={2.8} fill="#f2f2f2" textAnchor="middle">{fxBpm.toFixed(1)}{fxBpmSet <= 0 && !master && <animate attributeName="opacity" values="1;0.2;1" dur="0.8s" repeatCount="indefinite" />}</text>
          <text x={367.6} y={67.6} fontSize={4} fill="#f2f2f2" textAnchor="middle">{fxName ? (fxDef?.pct ? `◀ ${beatVal}% ▶` : fxDef?.lv ? `◀ ${beatVal > 0 ? "+" : ""}${beatVal} ▶` : fxDef?.fill ? `◀ ${fillTxt(beatVal)} ▶` : fxDef?.rnd && beatVal === 0 ? "◀ R ▶" : `◀ ${beatTxt(beatVal)} ▶`) : ""}</text>
          <text x={381} y={67.2} fontSize={2.2} fill={subOk ? "#f2f2f2" : "#8a8a8a"} textAnchor="middle">{subOk ? `◁${subShow}▷` : "◁–▷"}<title>{subOk && subDef ? `${fxName} sub parameter — ${subDef.lab} ${subShow}${subDef.names ? ` = ${subDef.names[subShow - 1]}` : ""}${fxName === "HP FILTER" || fxName === "LP FILTER" ? " (fine fluctuation cycle; nothing is sent until you move it — the manual gives no factory value or off state)" : ""}${fxDef?.lv ? " (AUTO SCALE plays MAJOR: no key detection; JAPANESE / CHINESE / HAWAIIAN / RYUKYU are textbook note sets, the manual publishes only the names)" : ""}` : fxName ? `${fxName}: the manual lists no sub parameter` : "Sub parameter"}</title></text>
        </g>
        {key2(340.5, 77.5, 14.5, 8.5, "◀", "#e8e8e8", { aria: "Beat ◀ (SHIFT: parameter ◀)", onClick: (e: React.MouseEvent) => beatStep(-1, e) })}
        {key2(359.6, 77.5, 14.2, 8.5, "TAP", "#e8e8e8", { aria: "TAP (SHIFT: auto BPM)", lit: fxBpmSet > 0, onClick: (e: React.MouseEvent) => tapPress(e) })}
        {key2(378.6, 77.5, 14.5, 8.5, "▶", "#e8e8e8", { aria: "Beat ▶ (SHIFT: parameter ▶)", onClick: (e: React.MouseEvent) => beatStep(1, e) })}
        <SKnob x={366.5} y={114} r={7.6} aria="Beat FX level/depth" value={depth} min={0} max={1} def={0.5} onChange={(x) => setDepth(x)} format={(x) => `${Math.round(x * 100)}%`} {...knob}
          title={`LEVEL/DEPTH${fxName ? ` — ${fxName}: ${fxDef?.lv ? "synth volume" : fxName === "DUCK DOWN" ? "balance and mute amount" : fxName === "ONE-SHOT SPIN" || fxName === "ONE-SHOT BRAKE" ? "balance and playback speed" : "original / effect balance"}` : " — original / effect balance"}`} />
        <SPush x={359.6} y={135.8} w={15} h={8.6} rx={0.8} label="SHIFT" size={2.6} fill="#8a8a8a" ring="#2a2a2a" ringWidth={0.5} textColor="#1a1a1a" color="#ffffff" litText="#000"
          aria="Shift" lit={shift} onClick={() => setShift((s) => !s)} title="SHIFT: latched for the next control (or hold the keyboard Shift key while clicking)" />
        {/* FX SELECT keys (left ECHO SPIN FLANGER, right REVERB BRAKE DUCK DOWN) */}
        {[244, 258.5, 273, 449.5, 464, 479].map((x, k) => {
          const name = cfg.slots[k], def = FXC[name], lines = (SHORT[name] ?? name).split("\n");
          return <SPush key={`fx${k}`} x={x} y={100} w={10} h={9} rx={0.8} size={1.6} fill="#0e2a4a" ring="#0a0a0a" ringWidth={0.5} textColor="#5aa8ff" color="#2a8cff" litText="#001"
            label={lines.length > 1 ? <tspan><tspan x={x + 5} dy={-1.3}>{lines[0]}</tspan><tspan x={x + 5} dy={2.2}>{lines[1]}</tspan></tspan> : lines[0]}
            lit={fxLit(k)} blink={fxLit(k) && anyFx} aria={`FX select ${k + 1}: ${name}${def?.t == null ? " (not available)" : ""}`}
            onDown={() => fxDown(k)} onUp={() => fxUp(k)}
            title={`${name}${def?.t == null ? ` — ${NA(def?.why ?? "")}` : ""}${FX_NOTE[name] ? ` — ${FX_NOTE[name]}` : ""}. Hold + turn a rotary selector: assign another Beat FX. ${k === 0 ? "SHIFT: Beat FX mode" : k === 1 ? `SHIFT: ${NA("software FX — Serato DJ Pro's own effect set")}` : k === 4 ? "SHIFT: load FX BANK A" : k === 5 ? "SHIFT: load FX BANK B" : ""}`} />;
        })}
        <Paddle hx={302.5} state={levers[0]} onSet={(s) => setLevers((p) => [s, p[1]])} lit={levers[0] !== "off" && !!fxName} aria="Channel 1 effect lever"
          title={`Effect lever CH 1: up = LOCK ON, hold down = ON — applies ${fxName ?? "the selected Beat FX (none selected)"} to CH 1${fxDef?.lv ? `. While ${fxName} is on, the CH 1 fader plays the synth and no longer sets the volume (manual)` : ""}`} />
        <Paddle hx={401} state={levers[1]} onSet={(s) => setLevers((p) => [p[0], s])} lit={levers[1] !== "off" && !!fxName} aria="Channel 2 effect lever"
          title={`Effect lever CH 2: up = LOCK ON, hold down = ON — applies ${fxName ?? "the selected Beat FX (none selected)"} to CH 2${fxDef?.lv ? `. While ${fxName} is on, the CH 2 fader plays the synth and no longer sets the volume (manual)` : ""}`} />
        {/* sampler volume, smooth echo */}
        <SKnob x={254.6} y={239.5} r={5.6} aria="Sampler volume" value={0} min={0} max={1} def={0} disabled title={NA(SAMPLER_WHY)} {...knob} />
        <SPush x={249.1} y={260.6} w={11} h={8} rx={0.8} label="ON" size={2.6} fill="#0e2a4a" ring="#0a0a0a" ringWidth={0.5} textColor="#5aa8ff" color="#2a8cff" litText="#001"
          aria="Smooth echo on" lit={smooth} onClick={() => { if (instant[0] || instant[1]) { notify?.("Smooth Echo is off while Instant Scratch is on", "warn"); return; } setSmooth((s) => !s); }}
          title="SMOOTH ECHO ON: echo on the triggers set in the utility settings (crossfader cut, channel fader cut, silent cue, load, hot cue). SAMPLER FX (SHIFT): no sampler in SUBMOTIF" />
        {/* headphones */}
        <SKnob x={455.5} y={239.5} r={5.6} aria="Headphones level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} onChange={(x) => set("cue_db", 0, x)} format={dbFmt} {...knob} />
        <SKnob x={478.5} y={239.5} r={5.6} aria="Headphones mix" value={v("cue_mix", 0, 0.5)} min={0} max={1} def={0.5} onChange={(x) => set("cue_mix", 0, x)} format={(x) => `${Math.round((1 - x) * 100)}% cue / ${Math.round(x * 100)}% master`} {...knob} />
        <SFader x={467.6} y={259.5} w={21.8} h={2} horizontal aria="Headphones cue fader (CH 1 ↔ CH 2)" value={hpCue} min={-1} max={1} def={0} capw={3.6} caph={9} capFill="url(#rev7-xcap)" capLine="#2a2a2a" slotFill="#050505" tickSide="none"
          format={(x) => (x <= -0.9 ? "CH 1" : x >= 0.9 ? "CH 2" : "CH 1 + CH 2")}
          onChange={(x) => { setHpCue(x); set("cue", 0, x < 0.9 ? 1 : 0); set("cue", 1, x > -0.9 ? 1 : 0); }} />
        {/* crossfader */}
        <SFader x={339.6} y={332.6} w={52.8} h={2} horizontal aria="Crossfader" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} onChange={xfChange} capw={7.4} caph={20} capFill="url(#rev7-xcap)" capLine="#2a2a2a" slotFill="#000" tickSide="none" />

        {/* front panel: MIC (hardware input), CH CURVE, CROSSFADER, PHONES, AUX */}
        <Slide3 x={65} y={fy(35)} w={20} h={7.4} pos={0} aria="Mic off / on / talkover" names={["OFF", "ON", "TALKOVER"]} why={MIC_WHY} />
        <circle cx={77.9} cy={fy(22.6)} r={1.2} fill="#3a0e0e" stroke="#7a7a7a" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
        {([[95, "Mic 1 level"], [120.8, "Mic 2 level"], [146.6, "Mic EQ low"], [172.9, "Mic EQ hi"], [198.7, "Mic echo"]] as [number, string][]).map(([x, a]) =>
          <SKnob key={a} x={x} y={fy(35)} r={4.8} aria={a} value={a.includes("EQ") ? 0.5 : 0} min={0} max={1} def={0} disabled title={NA(MIC_WHY)} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a" />)}
        {DK.map((c) => {
          const x0 = c ? 439.8 : 291.8;
          return <g key={`cv${c}`}>
            <Toggle2 x={x0 - 13.3} y={fy(29)} on={chRev[c]} aria={`CH ${c + 1} fader reverse`} onToggle={() => setChRev((r) => upd(r, c, !r[c]))} title={`CH ${c + 1} REVERSE: ${chRev[c] ? "ON (fader works upside down)" : "OFF"}`} />
            <SKnob x={x0 + 13} y={fy(29)} r={4.8} aria={`CH ${c + 1} curve`} value={chCurve[c]} min={0} max={1} def={0.5} onChange={(x) => setChCurve((k) => upd(k, c, x))} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a"
              format={(x) => (x < 0.2 ? "steep near the top" : x > 0.8 ? "steep from the bottom" : x > 0.4 && x < 0.6 ? "gradual (linear)" : "blend")} />
          </g>;
        })}
        <Toggle2 x={339.3} y={fy(29)} on={xfRev} aria="Crossfader reverse" onToggle={() => { set("xf_assign", 0, xfRev ? 1 : 2); set("xf_assign", 1, xfRev ? 2 : 1); }} title={`Crossfader REVERSE: ${xfRev ? "ON (CH 1 on the right side)" : "OFF"}`} />
        <SKnob x={366} y={fy(29)} r={4.8} aria="Crossfader feeling adjust" value={feel} min={0} max={1} def={0.5} onChange={setFeel} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a"
          disabled title={NA("crossfader feeling adjust is the physical fader tension (hardware)")} />
        <SKnob x={391.4} y={fy(29)} r={4.8} aria="Crossfader curve" value={xcPos} min={0} max={1} def={0.15} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a"
          onChange={(u) => { const z = u < 1 / 3 ? 0 : u < 2 / 3 ? 2 : 1; if (z !== xc) set("xf_curve", 0, z); }} format={(u) => (u < 1 / 3 ? "gradual (smooth)" : u < 2 / 3 ? "constant power" : "steep (sharp cut)")} />
        <Slide3 x={597.6} y={fy(35)} w={20} h={7.4} pos={0} aria="AUX off / line / portable" names={["OFF", "LINE", "PORTABLE"]} why="AUX input (hardware input not available in SUBMOTIF)" />
        <SKnob x={626.6} y={fy(35)} r={4.8} aria="AUX level" value={0} min={0} max={1} def={0} disabled title={NA("AUX input (hardware input not available in SUBMOTIF)")} {...knob} face="url(#rev7-chrome)" capFill="url(#rev7-chrome)" pointer="#1a1a1a" />
      </Unit>
    </div>
  );
}
