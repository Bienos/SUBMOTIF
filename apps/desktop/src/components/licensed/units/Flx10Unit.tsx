// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) DDJ-FLX10 four-channel controller.
// Geometry: measured from the official top-down product render (pioneerdj.com product page: left deck, mixer and
// effects section), scaled to the published 716 mm (W) width; the right deck is placed with the offset measured on the
// operating instructions' "Top panel" drawing (identical layout, +469 mm). Depth 392 mm (panel; the spec's 400.3 mm
// includes the rear jacks). Colours sampled from the render. No manufacturer logos are drawn. Every control follows the
// operating instructions (rekordbox mode); controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
// Beat FX (ADR-092): MOBIUS (SAW / TRI) takes negative beats (−64 … −1/16 = falling sweep) as signed `beat_fx_time`; RELEASE FX
// (SHIFT + ON/OFF) is one brake (ONE-SHOT BRAKE) because VINYL BRAKE is cyclic now. The DDJ-FLX10 manual could not be fetched
// while writing this, so the signed MOBIUS list follows the ENIGMA JET convention: implemented, not verified against the manual.
import { memo, ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, fmtTime, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { SFader, SJog, SKnob, SMeter, SPush, SScreen, Unit } from "../../rig/Svg";
import { dbFmt, NA, type ControllerProps } from "./common";

const W = 716, H = 392;
const DX = 469.0;                 // right deck = left deck + DX (measured on the manual's top-panel drawing)
const JX = 123.2, JY = 176.8;     // left jog centre
const CX = [304, 340, 376, 412];  // mixer strips, printed 3 1 2 4
const STRIP_CH = [2, 0, 1, 3];    // engine channel / deck of each strip
// rekordbox Active Loop: the flag lives in the library (`cues[i].active`, written with `api.setCueActive`). Flags kept by
// older builds in local storage (`activeloops.<asset>`) are moved into the library once, when the track is loaded.
const migrateActive = async (asset: string, cues: CueInfo[]): Promise<boolean> => {
  let ids: string[] = [];
  try {
    const raw = localStorage.getItem(`activeloops.${asset}`);
    if (raw == null) return false;
    localStorage.removeItem(`activeloops.${asset}`);
    const j = JSON.parse(raw);
    if (Array.isArray(j)) ids = j.filter((x): x is string => typeof x === "string");
  } catch { return false; }
  const todo = cues.filter((c) => ids.includes(c.id) && c.loop_end_frame != null && c.loop_end_frame > c.frame && !c.active);
  for (const c of todo) await api.setCueActive(c.id, true).catch(() => undefined);
  if (todo.length) activeChanged(asset);
  return todo.length > 0;
};
/** Tell every open unit that a track's Active Loop flags changed (they reload its cues). */
const activeChanged = (asset: string) => window.dispatchEvent(new CustomEvent("submotif:active-loops", { detail: asset }));
const LEG = "#e6e6e6", SUBF = "#4e4e4e", SUBT = "#c4c4c4";
const ORANGE = "#ffb02e", RED = "#ef4a3c", LIME = "#b9e43a", BLUE = "#2f7cf6", WHITE = "#eeeeee";
const PART_WHY = "track separation (stems: Active Part, Part ISO, FX Part Select) needs a source-separation model that is not in SUBMOTIF builds";
const SAMPLER_WHY = "the laptop DJ software's sampler (SUBMOTIF has no sampler)";
const MIC_WHY = "microphone inputs (hardware input not available in SUBMOTIF)";
const INPUT_WHY = "input selector (each channel plays its deck; PHONO/LINE inputs and a second computer are hardware inputs)";

// ---------------------------------------------------------------------------------------------------------------
// Static artwork (mm). Text helpers build SVG markup for the panel string.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x: number, y: number, s: string, size = 2.6, fill = LEG, w = 600, anchor = "middle") =>
  `<text x="${x}" y="${y}" font-size="${(size >= 2.2 ? size * 1.12 : size).toFixed(2)}" fill="${fill}" font-weight="${size >= 2.2 && w === 600 ? 700 : w}" text-anchor="${anchor}">${esc(s)}</text>`;
/** Centre-detent pot: position p ∈ [−1, 1] with 0 dB at 12 o'clock (TRIM −∞…+9, EQ −26…+6 as printed). */
const c2db = (p: number, lo: number, hi: number) => (p < 0 ? p * -lo : p * hi);
const db2c = (db: number, lo: number, hi: number) => Math.max(-1, Math.min(1, db < 0 ? db / -lo : db / hi));
/** MASTER LEVEL: −∞ … 0 dB (printed dot, ~2 o'clock) … +5 dB; BOOTH LEVEL −∞ … 0 dB (audio taper). */
const m2db = (p: number) => (p >= 0.72 ? (5 * (p - 0.72)) / 0.28 : p <= 0.002 ? -60 : Math.max(-60, 40 * Math.log10(p / 0.72)));
const db2m = (db: number) => (db >= 0 ? 0.72 + (db / 5) * 0.28 : db <= -59.9 ? 0 : 0.72 * Math.pow(10, db / 40));
const b2db = (p: number) => (p <= 0.002 ? -60 : Math.max(-60, Math.min(0, 40 * Math.log10(p))));
const db2b = (db: number) => (db <= -59.9 ? 0 : Math.min(1, Math.pow(10, db / 40)));
const SUB = (x: number, y: number, w: number, s: string, size = 1.9) =>
  `<rect x="${x - w / 2}" y="${y - 2.15}" width="${w}" height="2.9" rx=".3" fill="${SUBF}"/>${T(x, y, s, size, SUBT, 700)}`;
const LINE = (x1: number, y1: number, x2: number, y2: number, c = "#9a9a9a", w = 0.45) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}"/>`;
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const DOTS = (cx: number, cy: number, r: number, n = 11, a0 = -135, a1 = 135, c = "#d0d0d0", s = 0.42) =>
  Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); return `<circle cx="${(cx + r * Math.cos(rad(a))).toFixed(2)}" cy="${(cy + r * Math.sin(rad(a))).toFixed(2)}" r="${s}" fill="${c}"/>`; }).join("");
const ARC = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => `${(cx + r * Math.cos(rad(a))).toFixed(2)} ${(cy + r * Math.sin(rad(a))).toFixed(2)}`;
  return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};

const DEFS = `<defs>
<linearGradient id="flx-deck" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="#5e5e5e"/><stop offset=".18" stop-color="#404040"/><stop offset=".45" stop-color="#2c2c2c"/><stop offset="1" stop-color="#181818"/></linearGradient>
<linearGradient id="flx-deckr" x1="1" y1="0" x2=".65" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".2" stop-color="#363636"/><stop offset=".5" stop-color="#282828"/><stop offset="1" stop-color="#171717"/></linearGradient>
<pattern id="flx-grain" width="1.2" height="1.2" patternUnits="userSpaceOnUse"><rect width="1.2" height="1.2" fill="none"/><circle cx=".3" cy=".4" r=".18" fill="#fff" fill-opacity=".05"/><circle cx=".9" cy="1" r=".15" fill="#000" fill-opacity=".12"/></pattern>
<linearGradient id="flx-mixtop" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="#6a6a6a"/><stop offset=".45" stop-color="#4a4a4a"/><stop offset="1" stop-color="#333"/></linearGradient>
<linearGradient id="flx-mixlow" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0e0e0e"/><stop offset=".5" stop-color="#060606"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<linearGradient id="flx-gloss" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="flx-knob" cx="40%" cy="32%" r="75%"><stop stop-color="#4a4a4c"/><stop offset=".5" stop-color="#232325"/><stop offset="1" stop-color="#0c0c0d"/></radialGradient>
<radialGradient id="flx-cap" cx="40%" cy="35%" r="70%"><stop stop-color="#3a3a3c"/><stop offset="1" stop-color="#151516"/></radialGradient>
<radialGradient id="flx-orange" cx="40%" cy="35%" r="70%"><stop stop-color="#ffe08a"/><stop offset=".5" stop-color="#ffb83e"/><stop offset="1" stop-color="#f08a12"/></radialGradient>
<radialGradient id="flx-orangedim" cx="40%" cy="35%" r="70%"><stop stop-color="#9a7440"/><stop offset="1" stop-color="#5e3c12"/></radialGradient>
<radialGradient id="flx-silver" cx="40%" cy="35%" r="70%"><stop stop-color="#f0f0f0"/><stop offset=".55" stop-color="#a9a9a9"/><stop offset="1" stop-color="#5a5a5a"/></radialGradient>
<linearGradient id="flx-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1a1a1a"/><stop offset=".3" stop-color="#5a5a5a"/><stop offset=".5" stop-color="#202020"/><stop offset=".7" stop-color="#4e4e4e"/><stop offset="1" stop-color="#161616"/></linearGradient>
<radialGradient id="flx-platter" cx="45%" cy="40%" r="60%"><stop stop-color="#262626"/><stop offset=".7" stop-color="#191919"/><stop offset="1" stop-color="#121212"/></radialGradient>
<linearGradient id="flx-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".3" stop-color="#6a6a6a"/><stop offset=".55" stop-color="#e8e8e8"/><stop offset=".8" stop-color="#5a5a5a"/><stop offset="1" stop-color="#d0d0d0"/></linearGradient>
<radialGradient id="flx-bump" cx="50%" cy="30%" r="80%"><stop stop-color="#3c3c3e"/><stop offset=".7" stop-color="#262628"/><stop offset="1" stop-color="#1a1a1b"/></radialGradient>
<linearGradient id="flx-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8a8a8a"/><stop offset=".45" stop-color="#4a4a4a"/><stop offset="1" stop-color="#2a2a2a"/></linearGradient>
<linearGradient id="flx-tcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".3" stop-color="#333"/><stop offset=".5" stop-color="#4a4a4a"/><stop offset=".7" stop-color="#2a2a2a"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<radialGradient id="flx-fxon" cx="45%" cy="40%" r="65%"><stop stop-color="#cfe3ff"/><stop offset=".55" stop-color="#7fb0ff"/><stop offset="1" stop-color="#3a6ee0"/></radialGradient>
<radialGradient id="flx-fxoff" cx="45%" cy="40%" r="65%"><stop stop-color="#4a5468"/><stop offset="1" stop-color="#1c2230"/></radialGradient>
</defs>`;

function deckArt(ox: number, right: boolean): string {
  const x = (v: number) => v + ox;
  const s: string[] = [];
  // jog bezel with the GRID ADJUST / SLIDE legend
  s.push(`<circle cx="${x(JX)}" cy="${JY}" r="118" fill="#3a3a3b" fill-opacity=".25" stroke="#454546" stroke-width=".4"/>`);
  s.push(`<path id="flx-arc${right ? 1 : 0}" d="${ARC(x(JX), JY, 112.6, -46, -14)}" fill="none"/>`);
  s.push(`<text font-size="2.8" fill="#c8c8c8" font-weight="700"><textPath href="#flx-arc${right ? 1 : 0}">• GRID ADJUST / •• SLIDE</textPath></text>`);
  // ACTIVE PART row
  s.push(LINE(x(27.4), 22.7, x(33.4), 22.7, "#bdbdbd", 0.5), LINE(x(52.7), 22.7, x(58.7), 22.7, "#bdbdbd", 0.5), LINE(x(77.9), 22.7, x(88.5), 22.7, "#bdbdbd", 0.5));
  s.push(T(x(90.1), 23.7, "ACTIVE PART", 2.6, LEG, 600, "start"));
  s.push(`<rect x="${x(9.2)}" y="27.6" width="69.7" height="2.7" rx=".3" fill="${SUBF}"/>`, T(x(44), 29.6, "• • PART INSTANT DOUBLES", 1.9, SUBT, 700));
  // loop row
  s.push(T(x(16.7), 39.4, "IN · 1/2X", 2.5), T(x(42.5), 39.4, "OUT · 2X", 2.5), T(x(68.3), 39.4, "4 BEAT / EXIT", 2.5));
  s.push(LINE(x(25.5), 50.1, x(33.7), 50.1, "#9a9a9a", 0.6), LINE(x(51.3), 50.1, x(59.5), 50.1, "#9a9a9a", 0.6), LINE(x(77.1), 50.1, x(88.5), 50.1, "#9a9a9a", 0.6));
  s.push(T(x(90.1), 51.1, "LOOP", 2.6, LEG, 600, "start"));
  for (const [cx] of [[16.7], [42.5], [68.3]]) s.push(`<circle cx="${x(cx)}" cy="50.1" r="8.9" fill="#0b0b0b" stroke="#3c3c3c" stroke-width=".5"/>`);
  s.push(SUB(x(16.7), 62.2, 15.5, "IN ADJUST"), SUB(x(42.5), 62.2, 21, "OUT ADJUST / RELOOP"), SUB(x(68.3), 62.2, 15.5, "ACTIVE"));
  // SLIP REVERSE / DECK SELECT
  s.push(SUB(x(20.7), 83.3, 25.3, "REVERSE"));
  s.push(T(x(17.3), 94.6, "DECK", 2.5), T(x(17.3), 98.4, "SELECT", 2.5));
  s.push(`<circle cx="${x(17.3)}" cy="108.2" r="7.6" fill="#0c0c0c" stroke="#444" stroke-width=".5"/>`);
  s.push(SUB(x(17.3), 120.1, 9, "DUAL"));
  // CALL / MIX POINT / LINK
  s.push(T(x(158), 19.3, "CALL", 2.5), LINE(x(152.4), 23.3, x(163.8), 23.3, "#c8c8c8", 0.6), LINE(x(173.2), 23.3, x(177), 23.3, "#c8c8c8", 0.6));
  s.push(T(x(178.2), 24.3, "CUE/LOOP", 2.5, LEG, 600, "start"));
  s.push(SUB(x(147.7), 31.9, 10.5, "MEMORY", 1.7), SUB(x(168.5), 31.9, 10.5, "DELETE", 1.7));
  s.push(T(x(160.5), 41.9, "MIX POINT", 2.5), T(x(160.5), 46.1, "SELECT", 2.4));
  s.push(LINE(x(152.4), 50.6, x(163.8), 50.6, "#c8c8c8", 0.6), LINE(x(173.2), 50.6, x(184.9), 50.6, "#c8c8c8", 0.6));
  s.push(SUB(x(147.7), 59.4, 9.5, "EXIT", 1.7), SUB(x(168.5), 59.4, 9.5, "DECK", 1.7), SUB(x(190.2), 59.4, 10.5, "SILENT", 1.7));
  // browse section
  s.push(`<circle cx="${x(219)}" cy="24.3" r="12" fill="#121213" stroke="#3a3a3a" stroke-width=".6"/>`);
  s.push(T(x(220), 38.9, "• LOAD / •• INST. DOUBLES", 1.95, LEG, 600), T(x(228.4), 42.6, "— TAG TRACK", 1.95, LEG, 600));
  s.push(`<rect x="${x(205.4)}" y="55.6" width="13.4" height="5.4" rx=".3" fill="${SUBF}"/>`, T(x(212.1), 57.8, "PLAYLIST", 1.7, SUBT, 700), T(x(212.1), 60.2, "PALETTE", 1.7, SUBT, 700));
  s.push(`<rect x="${x(225.6)}" y="55.6" width="13.4" height="5.4" rx=".3" fill="${SUBF}"/>`, T(x(232.3), 57.8, "RELATED", 1.7, SUBT, 700), T(x(232.3), 60.2, "TRACKS", 1.7, SUBT, 700));
  s.push(SUB(x(212), 83.9, 13, "WAKE UP", 1.7), SUB(x(231.2), 83.9, 10, "VINYL", 1.7));
  s.push(T(x(228.6), 94.7, "JOG FEEL", 2.5), DOTS(x(228.6), 108.2, 7.4, 7, -140, 140), T(x(221.2), 118.6, "LIGHT", 1.8), T(x(236.2), 118.6, "HEAVY", 1.8));
  // SHIFT / 4 BEAT JUMP
  s.push(T(x(21.5), 244.6, "• • DIGI MARKER ON/OFF", 1.8, LEG, 600));
  s.push(T(x(30.4), 268.3, "• 4 BEAT JUMP / •• SEARCH", 2.1, LEG, 600));
  s.push(`<rect x="${x(15.2)}" y="271.1" width="30.4" height="13.1" rx="1.4" fill="#0c0c0c" stroke="#3a3a3a" stroke-width=".5"/>`);
  s.push(SUB(x(30.4), 288.3, 19, "16 BEAT JUMP", 1.8));
  // CUE / PLAY rings
  s.push(`<circle cx="${x(30.9)}" cy="313" r="18.4" fill="#0b0b0b"/>`, `<circle cx="${x(30.9)}" cy="359.6" r="18.4" fill="#0b0b0b"/>`);
  s.push(T(x(30.9), 339.4, "PLAY / PAUSE", 2.5));
  // pad mode / page
  s.push(LINE(x(62.3), 294.3, x(88), 294.3, "#bdbdbd", 0.5), LINE(x(110), 294.3, x(152.8), 294.3, "#bdbdbd", 0.5), T(x(99), 295.3, "PAD MODE", 2.6));
  s.push(LINE(x(158.9), 294.3, x(166), 294.3, "#bdbdbd", 0.5), LINE(x(180.5), 294.3, x(187.2), 294.3, "#bdbdbd", 0.5), T(x(173.2), 295.3, "PAGE", 2.6));
  s.push(SUB(x(70.4), 309.8, 17, "KEYBOARD", 1.8), SUB(x(94.6), 309.8, 17, "PAD FX 2", 1.8), SUB(x(118.9), 309.8, 17, "BEAT LOOP", 1.8), SUB(x(143.7), 309.8, 17, "KEY SHIFT", 1.8));
  s.push(SUB(x(173.1), 309.8, 28, "◀ DISPLAY MODE ▶", 1.8), T(x(173.6), 314.2, "— PAD INFO", 1.9));
  // tempo column
  s.push(T(x(200.8), 278.7, "— SYNC RATE", 1.9), SUB(x(200.8), 292.7, 12, "MASTER", 1.7));
  s.push(T(x(201.3), 299.6, "TEMPO", 2.5), T(x(201.3), 303.6, "RESET", 2.5));
  s.push(`<circle cx="${x(201.3)}" cy="315.6" r="6.7" fill="#0b0b0b" stroke="#444" stroke-width=".4"/>`);
  s.push(`<rect x="${x(195.3)}" y="324.4" width="12" height="5.4" rx=".3" fill="${SUBF}"/>`, T(x(201.3), 326.6, "TEMPO", 1.7, SUBT, 700), T(x(201.3), 329.1, "RANGE", 1.7, SUBT, 700));
  s.push(T(x(201.3), 337.2, "— MASTER", 2.1), T(x(201.3), 341.2, "TEMPO", 2.1));
  s.push(SUB(x(200.8), 356.4, 13, "KEY RESET", 1.7));
  // tempo fader housing and scale
  s.push(`<rect x="${x(212)}" y="252.4" width="23.7" height="126.9" rx="2.6" fill="#0c0c0c" stroke="#3a3a3a" stroke-width=".6"/>`);
  s.push(`<rect x="${x(213.6)}" y="254" width="20.5" height="123.7" rx="1.8" fill="#151515" stroke="#2a2a2a" stroke-width=".4"/>`);
  for (let i = 0; i <= 40; i++) {
    const y = 266 + i * 2.45; const long = i % 5 === 0;
    s.push(LINE(x(long ? 215.3 : 216.3), y, x(221.7), y, "#bdbdbd", long ? 0.55 : 0.4), LINE(x(226.1), y, x(long ? 232.5 : 231.5), y, "#bdbdbd", long ? 0.55 : 0.4));
  }
  s.push(T(x(224.1), 373.6, "TEMPO", 2.5));
  // deck number print on the jog-display bezel
  return s.join("");
}

function mixerArt(): string {
  const s: string[] = [];
  // panels: upper grey (mic + channel EQ + master), lower gloss black
  s.push(`<rect x="245.3" y="0" width="225.6" height="${H}" rx="2" fill="url(#flx-mixlow)"/>`);
  s.push(`<path d="M245.3 2Q245.3 0 247.3 0H468.9Q470.9 0 470.9 2V42L358 156H245.3Z" fill="url(#flx-mixtop)"/>`);
  s.push(`<path d="M358 156L470.9 42" fill="none" stroke="#000" stroke-opacity=".3" stroke-width=".6"/>`);
  s.push(`<rect x="245.3" y="0" width="225.6" height="${H}" fill="url(#flx-gloss)"/>`);
  s.push(LINE(245.1, 0, 245.1, H, "#000", 0.8), LINE(471.1, 0, 471.1, H, "#000", 0.8));
  // MIC column
  s.push(T(265.5, 6.4, "i", 1.9), T(265.5, 9.4, "DMX OUT", 2.2));
  s.push(T(266, 27.8, "MIC", 3.4), T(266, 38, "MIC 1", 2.5), DOTS(266, 48.5, 8.1, 7, -140, 140), T(257.5, 58.4, "−∞", 2), T(274.5, 58.4, "0", 2));
  s.push(T(266, 60.4, "MIC 2", 2.5), DOTS(266, 70.5, 8.1, 7, -140, 140), T(257.5, 80.4, "−∞", 2), T(274.5, 80.4, "0", 2));
  s.push(`<path d="M276 48.5h2.2v27.5H276" fill="none" stroke="#9a9a9a" stroke-width=".45"/>`, T(279.4, 63.2, "LEVEL", 2.3, LEG, 600, "start"));
  s.push(T(266, 82.4, "HI", 2.5), DOTS(266, 92.6, 8.1, 7, -140, 140), T(257.5, 102.4, "−12", 1.9), T(275, 102.4, "+12", 1.9));
  s.push(T(266, 104.7, "LOW", 2.5), DOTS(266, 115, 8.1, 7, -140, 140), T(257.5, 124.8, "−12", 1.9), T(275, 124.8, "+12", 1.9));
  s.push(`<path d="M276 92.6h2.2v22.4H276" fill="none" stroke="#9a9a9a" stroke-width=".45"/>`, T(279.4, 105.7, "EQ", 2.3, LEG, 600, "start"));
  s.push(T(257, 136.4, "OFF", 1.9), T(266, 136.4, "ON", 1.9), T(277.2, 136.4, "TALKOVER", 1.9));
  s.push(`<path d="M257 137.6v1h20.2v-1" fill="none" stroke="#bdbdbd" stroke-width=".35"/>`);
  // SOUND COLOR FX box
  s.push(`<path d="M246.6 154.2H283Q285.2 154.2 285.2 156.4V206.6H246.6" fill="none" stroke="#7a7a7a" stroke-width=".45"/>`);
  s.push(T(266, 160.6, "SOUND COLOR FX", 2.6));
  // SAMPLER / HEADPHONES
  s.push(LINE(285.4, 208, 285.4, 352, "#6a6a6a", 0.5));
  s.push(T(266, 215, "SAMPLER", 2.9), T(266, 238.8, "SAMPLER VOL", 2.4));
  s.push(`<path d="${ARC(266, 250.6, 8.6, -140, 140)}" fill="none" stroke="#d8d8d8" stroke-width=".9"/>`);
  s.push(T(259.5, 262.8, "−∞", 2), T(280.5, 262.8, "0", 2));
  s.push(T(266, 279.6, "HEADPHONES", 2.9), T(266, 285.6, "MIX", 2.3), DOTS(266, 296.6, 8.4, 7, -140, 140), T(258.4, 309.6, "CUE", 1.9), T(281.5, 309.6, "MASTER", 1.9));
  s.push(T(266, 316.6, "LEVEL", 2.5), DOTS(266, 328.6, 8.4, 7, -140, 140), T(258.6, 341.2, "−∞", 2), T(281.5, 341.2, "0", 2));
  s.push(T(256, 362.3, "PERFORMANCE", 2.3, "#cfcfcf", 500, "start"), T(256, 366.2, "DJ CONTROLLER", 2.3, "#cfcfcf", 500, "start"), T(256, 373.8, "DDJ-FLX10", 5.4, "#f2f2f2", 700, "start"));
  // channel strips
  CX.forEach((cx, k) => {
    const outer = k === 0 || k === 3;
    if (outer) s.push(T(cx, 21.2, "PHONO/", 2.1), T(cx, 25.2, "LINE", 2.1)); else s.push(T(cx, 25.2, "LINE", 2.1));
    s.push(T(cx - 11, 25.2, "▭ A", 2.0), T(cx + 11, 25.2, "▭ B", 2.0));
    s.push(`<path d="M${cx - 7.5} 26.4v1h15v-1" fill="none" stroke="#bdbdbd" stroke-width=".35"/>`);
    s.push(T(cx, 43.6, "TRIM", 2.6), DOTS(cx, 55, 9.6), T(cx - 8.6, 66.8, "−∞", 2.2), T(cx + 9, 66.8, "+9", 2.2));
    for (const [lab, y] of [["HI", 85], ["MID", 115.5], ["LOW", 145.5]] as [string, number][]) {
      s.push(T(cx, y - 11.6, lab, 2.6), DOTS(cx, y, 9.6), T(cx - 8.6, y + 11.8, "−26", 2.1), T(cx + 9, y + 11.8, "+6", 2.1));
    }
    if (k < 3) s.push(LINE(cx + 18.5, 19, cx + 18.5, 152, "#8a8a8a", 0.5));
    s.push(T(cx, 169.6, "COLOR", 2.6), `<path d="${ARC(cx, 181, 9.4, -140, 140)}" fill="none" stroke="#f0f0f0" stroke-width=".9"/>`);
    s.push(`<path d="M${cx - 6.6} 188.6l-1.2 1.4h2.2z M${cx + 6.6} 188.6l1.2 1.4h-2.2z" fill="#f0f0f0"/>`);
    s.push(T(cx - 10.5, 194.6, "LOW", 2.1), T(cx + 10.5, 194.6, "HI", 2.1));
    s.push(T(cx, 210.4, ["3", "1", "2", "4"][k], 5, "#f2f2f2", 500));
    s.push(SUB(cx, 231.2, 17, "PART ISO", 1.8));
    s.push(T(cx + 3, 240.1, "BEAT FX", 2.2, LEG, 600));
    // fader scale
    for (let i = 0; i <= 10; i++) {
      const y = 258 + i * 4.45;
      s.push(LINE(cx - 10.5, y, cx - 6.5, y, "#d8d8d8", 0.55), LINE(cx + 6.5, y, cx + 10.5, y, "#d8d8d8", 0.55), T(cx + 14.6, y + 0.8, String(10 - i), 2.1, "#d8d8d8", 500));
    }
    s.push(`<rect x="${cx - 1.6}" y="252.5" width="3.2" height="56" rx="1" fill="#000"/>`);
    s.push(T(cx - 7.6, 321.4, "A", 2.1), T(cx, 321.4, "THRU", 2.1), T(cx + 7.6, 321.4, "B", 2.1));
    s.push(`<path d="M${cx - 7.6} 322.4v1h15.2v-1" fill="none" stroke="#bdbdbd" stroke-width=".35"/>`);
    s.push(`<rect x="${cx - 9.4}" y="323.6" width="18.8" height="11.4" rx="2" fill="#0a0a0a" stroke="#3a3a3a" stroke-width=".5"/>`);
    if (k < 3) s.push(LINE(cx + 18.5, 212, cx + 18.5, 338, "#3a3a3a", 0.5));
  });
  // colour row box, strip frame
  s.push(`<path d="M287 160Q287 157.6 289.4 157.6H430.2" fill="none" stroke="#6a6a6a" stroke-width=".5"/>`);
  s.push(`<path d="M287 206H429Q431.4 206 431.4 203.6V157.6" fill="none" stroke="#5a5a5a" stroke-width=".5"/>`);
  s.push(LINE(287, 157.6, 287, 352, "#3a3a3a", 0.5));
  s.push(LINE(290, 344, 330, 344, "#6a6a6a", 0.5), LINE(386, 344, 426, 344, "#6a6a6a", 0.5), T(358, 345.1, "CROSSFADER ASSIGN", 2.5));
  // crossfader scale
  for (let i = 0; i <= 8; i++) {
    const x = 340 + i * 4.5;
    if (i === 4) continue;
    s.push(LINE(x, 359.5, x, 365.5, "#d8d8d8", 0.6), LINE(x, 374.5, x, 380.5, "#d8d8d8", 0.6));
  }
  s.push(T(323.6, 372, "A", 3), T(393, 372, "B", 3));
  // master column
  s.push(T(452, 7.6, "MASTER", 3.2), T(452, 12, "LEVEL", 2.6), DOTS(452, 23.6, 9.4), T(443, 34, "−∞", 2.2), T(462.6, 34, "+5dB", 1.9), T(463.6, 18.4, "0dB", 1.8));
  s.push(`<circle cx="459.2" cy="17.6" r=".9" fill="#f0f0f0"/>`);
  s.push(T(452, 38.4, "BOOTH LEVEL", 2.5), DOTS(452, 49.2, 9.4), T(443.4, 60.8, "−∞", 2.2), T(461.4, 60.8, "0", 2.2));
  s.push(T(452, 65.3, "CLIP", 2.1, "#ff2d2d", 700));
  ["12", "9", "6", "3", "0", "−3", "−6", "−15", "−24"].forEach((l, i) => s.push(T(452, 71.2 + i * 7.6, l, 2, "#d8d8d8", 500)));
  s.push(T(443.6, 138.8, "L", 2, "#9a9a9a"), T(452, 138.8, "dB", 2, "#9a9a9a"), T(460.6, 138.8, "R", 2, "#9a9a9a"));
  s.push(LINE(434, 154.6, 468.5, 154.6, "#6a6a6a", 0.5), T(452, 160.8, "FX PART SELECT", 2.6));
  s.push(`<circle cx="452.5" cy="183" r="15.2" fill="none" stroke="#e8e8e8" stroke-width=".5"/>`, `<circle cx="452.5" cy="183" r="9.6" fill="none" stroke="#e8e8e8" stroke-width=".5"/>`);
  s.push(`<path d="M452.5 179.4l3.1 1.8v3.6l-3.1 1.8-3.1-1.8v-3.6z" fill="none" stroke="#e8e8e8" stroke-width=".8"/><circle cx="452.5" cy="183" r="1.2" fill="#e8e8e8"/>`);
  s.push(LINE(434, 209.2, 468.5, 209.2, "#6a6a6a", 0.5), T(452, 216, "BEAT FX", 2.8));
  s.push(T(452, 243.4, "BEAT", 2.5), LINE(448.4, 251, 455.6, 251, "#9a9a9a", 0.5));
  s.push(SUB(442.5, 258.6, 9, "AUTO", 1.8), SUB(461.5, 258.6, 8, "TAP", 1.8));
  s.push(LINE(432.2, 152.5, 432.2, 350, "#3a3a3a", 0.5));
  s.push(T(452, 321.8, "LEVEL / DEPTH", 2.4), DOTS(452, 331.6, 8.6, 7, -140, 140), T(444, 345, "MIN", 2), T(460.6, 345, "MAX", 2));
  s.push(T(452, 353.4, "ON/OFF", 2.4), `<circle cx="452" cy="367.6" r="11.2" fill="#0a0a0a" stroke="#2a2a2a" stroke-width=".5"/>`);
  s.push(SUB(452, 385, 15, "RELEASE FX", 1.8));
  return s.join("");
}

// Beat FX select positions (printed around the selector) mapped to the engine's beat FX types. Positions the engine
// cannot reproduce are reachable (as on the unit) but the effect stays off with the reason on the display.
type FxDef = { name: string; label: string; t: number | null; bands?: number; size?: boolean; long?: boolean; jet?: boolean; mobius?: boolean; why?: string };
const FX: FxDef[] = [
  { name: "LOW CUT ECHO", label: "LOW CUT ECHO", t: 1, bands: 6 }, { name: "ECHO", label: "ECHO", t: 1 }, { name: "MT DELAY", label: "MT DELAY", t: 0 },
  { name: "SPIRAL", label: "SPIRAL", t: 3 }, { name: "REVERB", label: "REVERB", t: 4, size: true }, { name: "TRANS", label: "TRANS", t: 10 },
  { name: "ENIGMA JET", label: "ENIGMA JET", t: 27, jet: true },
  { name: "FLANGER", label: "FLANGER", t: 6, long: true }, { name: "PHASER", label: "PHASER", t: 7, long: true },
  { name: "STRETCH", label: "STRETCH", t: 28 },
  { name: "SLIP ROLL", label: "SLIP ROLL", t: 11 }, { name: "ROLL", label: "ROLL", t: 11 },
  { name: "MOBIUS (SAW)", label: "MOBIUS ⩘", t: 16, mobius: true }, { name: "MOBIUS (TRI)", label: "MOBIUS △", t: 16, mobius: true },
];
const FX_ANG = FX.map((_, i) => -150 + (i * 300) / 13);
const BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const BEATS_LONG = [...BEATS, 32, 64];
// ENIGMA JET: +1/16 … +64 beats = rising pitch, −64 … −1/16 = falling pitch (engine: time = |beats|, shape ≥ 0.5 = falling).
// MOBIUS: the same signed list; the engine takes the sign itself (`beat_fx_time` < 0 = the sweep runs downwards, min −64). The DDJ-FLX10
// manual could not be read while writing this: the signed list follows the ENIGMA JET convention already in this unit and the engine's
// MOBIUS note ("the DDJ-FLX10 beat list shows negative values") — implemented, not verified against the manual.
const BEATS_JET = [...BEATS_LONG.map((b) => -b).reverse(), ...BEATS_LONG];
const SIZES = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const beatTxt = (b: number): string => (b < 0 ? `−${beatTxt(-b)}` : b >= 1 ? String(b) : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
const fxList = (f: FxDef) => (f.size ? SIZES : f.jet || f.mobius ? BEATS_JET : f.long ? BEATS_LONG : BEATS);
const defBeat = (f: FxDef) => (f.jet || f.mobius ? BEATS_JET.indexOf(1) : 5);
// BEAT FX CH select: SP MIC 3 1 2 4 MST (target bits; SP/MIC are not channels SUBMOTIF has)
const CHSEL = [{ l: "SP", bit: 0, a: -114 }, { l: "MIC", bit: 0, a: -87 }, { l: "3", bit: 4, a: -45 }, { l: "1", bit: 1, a: -17 }, { l: "2", bit: 2, a: 20 }, { l: "4", bit: 8, a: 51 }, { l: "MST", bit: 64, a: 88 }];
// SOUND COLOR FX keys → engine colour FX type
const SCFX: { l: string; t: number | null; x: number; y: number }[] = [
  { l: "SPACE", t: 4, x: 257, y: 167.5 }, { l: "D.ECHO", t: 5, x: 277, y: 167.5 }, { l: "CRUSH", t: 1, x: 257, y: 184 },
  { l: "PITCH", t: 7, x: 277, y: 184 }, { l: "NOISE", t: 2, x: 257, y: 200.4 }, { l: "FILTER", t: 0, x: 277, y: 200.4 },
];
const BG = DEFS + `<rect x="0" y="0" width="245" height="${H}" rx="3" fill="url(#flx-deck)"/><rect x="0" y="0" width="245" height="${H}" rx="3" fill="url(#flx-grain)"/>`
  + `<rect x="471" y="0" width="245" height="${H}" rx="3" fill="url(#flx-deckr)"/><rect x="471" y="0" width="245" height="${H}" rx="3" fill="url(#flx-grain)"/>`
  + `<rect x=".3" y=".3" width="${W - 0.6}" height="${H - 0.6}" rx="3" fill="none" stroke="#0a0a0a" stroke-width=".8"/>`
  + deckArt(0, false) + deckArt(DX, true) + mixerArt()
  + FX.map((f, i) => {
    const left = i < 7, y = left ? 281.3 - (i - 1) * 3.3 : 264.5 + (i - 7) * 3.3;
    return f.label === "LOW CUT ECHO" ? T(446.4, 284.6, "LOW CUT", 1.7, LEG, 600, "end") + T(446.4, 286.8, "ECHO", 1.7, LEG, 600, "end")
      : T(left ? 446.4 : 458.6, y, f.label, 1.7, LEG, 600, left ? "end" : "start");
  }).join("")
  + CHSEL.map((c) => { const r = 9.2; return T(452 + r * Math.cos(rad(c.a)), 303.3 + r * Math.sin(rad(c.a)), c.l, 2.1, LEG, 600); }).join("");

// ---------------------------------------------------------------------------------------------------------------
// Pad modes and page layouts (operating instructions, rekordbox defaults).
type Mode = "hot" | "kbd" | "fx1" | "fx2" | "jump" | "bloop" | "kshift";
const PAGES: Record<Mode, [number, number]> = { hot: [0, 0], kbd: [-1, 1], fx1: [0, 1], fx2: [0, 1], jump: [-1, 1], bloop: [0, 1], kshift: [-1, 1] };
const MODE_NAME: Record<Mode, string> = { hot: "HOT CUE", kbd: "KEYBOARD", fx1: "PAD FX 1", fx2: "PAD FX 2", jump: "BEAT JUMP", bloop: "BEAT LOOP", kshift: "KEY SHIFT" };
const HOT_COL = ["#1589e9", "#2bd61a", "#9470cc", "#38c8e5", "#3fdcf4", "#6a4ae0", "#30c8c0", "#1f5ae8"];
const SEMI = [4, 5, 6, 7, 0, 1, 2, 3];
type PadFx = { l: string; t: number; time: number };
const PADFX: Record<"fx1" | "fx2", PadFx[][]> = {
  fx1: [[{ l: "ECHO 1/2", t: 1, time: 0.5 }, { l: "ECHO 1", t: 1, time: 1 }, { l: "ROLL 1/4", t: 11, time: 0.25 }, { l: "ROLL 1/2", t: 11, time: 0.5 },
    { l: "TRANS 1/4", t: 10, time: 0.25 }, { l: "TRANS 1/2", t: 10, time: 0.5 }, { l: "FLANGER 4", t: 6, time: 4 }, { l: "VINYL BRAKE", t: 14, time: 1 }],
  [{ l: "REVERB 50%", t: 4, time: 0.5 }, { l: "SPIRAL 1/2", t: 3, time: 0.5 }, { l: "PHASER 4", t: 7, time: 4 }, { l: "FILTER 4", t: 8, time: 4 },
    { l: "PING PONG 1/2", t: 2, time: 0.5 }, { l: "T.ROLL 1/4", t: 12, time: 0.25 }, { l: "HELIX 1", t: 15, time: 1 }, { l: "PITCH +", t: 13, time: 0.5 }]],
  fx2: [[{ l: "DELAY 1/2", t: 0, time: 0.5 }, { l: "DELAY 3/4", t: 0, time: 0.75 }, { l: "ROLL 1/8", t: 11, time: 0.125 }, { l: "ROLL 1", t: 11, time: 1 },
    { l: "T.FILTER 1", t: 9, time: 1 }, { l: "SHIMMER", t: 5, time: 0.6 }, { l: "MOBIUS 8", t: 16, time: 8 }, { l: "PITCH −", t: 13, time: -0.5 }],
  [{ l: "ECHO 1/4", t: 1, time: 0.25 }, { l: "ECHO 2", t: 1, time: 2 }, { l: "ROLL 1/16", t: 11, time: 1 / 16 }, { l: "ROLL 2", t: 11, time: 2 },
    { l: "TRANS 1/8", t: 10, time: 0.125 }, { l: "FLANGER 16", t: 6, time: 16 }, { l: "PHASER 16", t: 7, time: 16 }, { l: "REVERB 90%", t: 4, time: 0.9 }]],
};
const JUMP_BASE = [1, 2, 4, 8];
const LOOP_PAGES = [[1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2], [4, 8, 16, 32, 64, 128, 256, 512]];
const RANGES = [6, 10, 16, 100]; // WIDE = ±100 % (engine rate 0.25…4)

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

// ---------------------------------------------------------------------------------------------------------------
/** Jog side ring (dimples), chrome edge and platter, drawn above SJog and pointer-transparent. */
const JogTop = memo(function JogTop({ cx, cy }: { cx: number; cy: number }) {
  const n = 26;
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={cx} cy={cy} r={108.6} fill="#121212" />
      <circle cx={cx} cy={cy} r={97} fill="none" stroke="#2a2a2b" strokeWidth={21.5} />
      <circle cx={cx} cy={cy} r={107.6} fill="none" stroke="#3c3c3d" strokeWidth={0.6} />
      {Array.from({ length: n }, (_, i) => {
        const a = (i * 360) / n;
        return <rect key={i} x={cx - 5.6} y={cy - 104.2} width={11.2} height={13.2} rx={3.2} fill="url(#flx-bump)" stroke="#1a1a1b" strokeWidth={0.4} transform={`rotate(${a} ${cx} ${cy})`} />;
      })}
      <circle cx={cx} cy={cy} r={86.1} fill="none" stroke="#0a0a0a" strokeWidth={1.4} />
      <circle cx={cx} cy={cy} r={85.2} fill="none" stroke="url(#flx-chrome)" strokeWidth={1.3} />
      <circle cx={cx} cy={cy} r={84.4} fill="url(#flx-platter)" />
      {Array.from({ length: 16 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={38 + i * 2.9} fill="none" stroke="#0f0f0f" strokeWidth={0.3} opacity={0.6} />)}
      <circle cx={cx} cy={cy} r={84.4} fill="url(#flx-gloss)" />
      <circle cx={cx} cy={cy} r={34.4} fill="#0b0b0b" stroke="#2a2a2a" strokeWidth={0.6} />
      <circle cx={cx} cy={cy} r={30.6} fill="#000" />
    </g>
  );
});

/** Endless rotary encoder with push (rotary selector): drag/arrow to turn, click/Enter to press. */
function Encoder({ x, y, r, aria, text, onStep, onPress, title }: { x: number; y: number; r: number; aria: string; text: string; onStep: (d: number, shift: boolean) => void; onPress: () => void; title: string }) {
  const drag = useRef<{ y: number; acc: number; moved: boolean } | null>(null);
  return (
    <g role="slider" aria-label={aria} aria-valuetext={text} tabIndex={0} className="s-knob" style={{ cursor: "ns-resize" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const g = drag.current; if (!g) return;
        g.acc += g.y - e.clientY; g.y = e.clientY;
        while (Math.abs(g.acc) >= 8) { const s = Math.sign(g.acc); onStep(-s, e.shiftKey); g.acc -= s * 8; g.moved = true; }
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) onPress(); drag.current = null; }} onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => onStep(Math.sign(e.deltaY), e.shiftKey)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { onStep(1, e.shiftKey); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { onStep(-1, e.shiftKey); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress(); e.preventDefault(); }
      }}>
      <title>{title}</title>
      <circle cx={x} cy={y} r={r} fill="url(#flx-knob)" stroke="#050505" strokeWidth={0.8} />
      <circle cx={x} cy={y} r={r * 0.82} fill="none" stroke="#3a3a3c" strokeWidth={r * 0.18} strokeDasharray=".6 .6" />
      <circle cx={x} cy={y} r={r * 0.6} fill="url(#flx-cone)" stroke="#0a0a0a" strokeWidth={0.4} />
      <path d={`M${x - r * 0.42} ${y - r * 0.42}L${x + r * 0.42} ${y + r * 0.42}M${x + r * 0.42} ${y - r * 0.42}L${x - r * 0.42} ${y + r * 0.42}`} stroke="#8a8a8a" strokeWidth={0.5} opacity={0.6} />
    </g>
  );
}

/** Rotary selector switch with printed positions (BEAT FX select, CH select). */
function Selector({ x, y, r, angles, idx, names, aria, onPick, enabled }: { x: number; y: number; r: number; angles: number[]; idx: number; names: string[]; aria: string; onPick: (i: number) => void; enabled?: (i: number) => boolean }) {
  const drag = useRef<{ y: number; acc: number } | null>(null);
  const ok = (i: number) => i >= 0 && i < angles.length && (!enabled || enabled(i));
  const step = (d: number) => { let i = idx + d; while (i >= 0 && i < angles.length && !ok(i)) i += d; if (ok(i)) onPick(i); };
  return (
    <g role="slider" aria-label={aria} aria-valuemin={0} aria-valuemax={angles.length - 1} aria-valuenow={idx} aria-valuetext={names[idx]} tabIndex={0} className="s-knob" style={{ cursor: "ns-resize" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0 }; }}
      onPointerMove={(e) => { const g = drag.current; if (!g) return; g.acc += g.y - e.clientY; g.y = e.clientY; if (Math.abs(g.acc) >= 10) { step(Math.sign(g.acc)); g.acc = 0; } }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { step(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${names[idx]}`}</title>
      <circle cx={x} cy={y} r={r} fill="url(#flx-knob)" stroke="#050505" strokeWidth={0.8} />
      <circle cx={x} cy={y} r={r * 0.62} fill="url(#flx-cap)" />
      <g transform={`rotate(${angles[idx]} ${x} ${y})`}><path d={`M${x} ${y - r * 0.92}v${r * 0.7}`} stroke="#f2f2f2" strokeWidth={1.1} strokeLinecap="round" /></g>
    </g>
  );
}

/** Three-position slide switch (input selector, crossfader assign, MIC OFF/ON/TALKOVER). */
function Slide3({ x, y, w, h, pos, aria, names, onPick, why }: { x: number; y: number; w: number; h: number; pos: number; aria: string; names: string[]; onPick?: (p: number) => void; why?: string }) {
  const live = !!onPick && !why;
  const lx = x - w / 2 + 2.6 + pos * ((w - 5.2) / 2);
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live}>
      <title>{why ? NA(why) : `${aria}: ${names[pos]}`}</title>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1.2} fill="#1a1a1a" stroke="#4a4a4a" strokeWidth={0.5} />
      <rect x={lx - 2.6} y={y - h / 2 + 0.7} width={5.2} height={h - 1.4} rx={0.8} fill="#3a3a3a" stroke="#6a6a6a" strokeWidth={0.4} />
      <path d={`M${lx} ${y - h / 2 + 1.6}v${h - 3.2}`} stroke="#e0e0e0" strokeWidth={0.8} />
      {names.map((nm, i) => (
        <rect key={nm} role="radio" aria-label={`${aria}: ${nm}`} aria-checked={pos === i} aria-disabled={!live} tabIndex={live ? 0 : -1} x={x - w / 2 + (i * w) / 3} y={y - h / 2} width={w / 3} height={h}
          fill="transparent" style={{ cursor: live ? "pointer" : "default" }} onClick={live ? () => onPick!(i) : undefined}
          onKeyDown={live ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick!(i); } } : undefined} />
      ))}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
type Browse = { tree: number; focus: "tree" | "tracks"; cur: number; at: number; related: { id: string; title: string }[] | null };
type Link = { from: number; to: number; fromF: number; toF: number; silentF?: number };   // silentF: SILENT — muted from the track start to this frame

export function Flx10Unit({ n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = useApp() as any;
  const four = n >= 4;
  const [layer, setLayer] = useState<[number, number]>([0, 1]);
  const [dual, setDual] = useState([false, false]);
  const [shift, setShift] = useState([false, false]);
  const shiftAt = useRef([0, 0]);
  const [quantize, setQuantize] = useState(true);
  const [vinyl, setVinyl] = useState([true, true, true, true]);
  const [range, setRange] = useState([10, 10, 10, 10]);
  const [resetOn, setResetOn] = useState([false, false, false, false]);
  const [held, setHeld] = useState([0, 0, 0, 0]);
  const [local, setLocal] = useState<({ v: number; at: number } | null)[]>([null, null, null, null]);
  const [mode, setMode] = useState<Mode[]>(["hot", "hot", "hot", "hot"]);
  const [page, setPage] = useState<Record<string, number>>({});
  const [kbCue, setKbCue] = useState<(number | null)[]>([null, null, null, null]);
  const [marker, setMarker] = useState([false, false, false, false]);
  const [disp, setDisp] = useState([0, 0, 0, 0]);
  const [padInfo, setPadInfo] = useState([false, false]);
  const [details, setDetails] = useState<(TrackDetail | null)[]>([null, null, null, null]);
  const [loopIn, setLoopIn] = useState<(number | null)[]>([null, null, null, null]);
  const [adjust, setAdjust] = useState<("in" | "out" | null)[]>([null, null, null, null]);
  const [feel, setFeel] = useState([0.5, 0.5]);
  const [msg, setMsg] = useState<({ text: string; at: number } | null)[]>([null, null]);
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [browse, setBrowse] = useState<Browse[]>([{ tree: 0, focus: "tracks", cur: 0, at: 0, related: null }, { tree: 0, focus: "tracks", cur: 0, at: 0, related: null }]);
  const [zoom, setZoom] = useState([8, 8]);
  const [mpIdx, setMpIdx] = useState<(number | null)[]>([null, null, null, null]);
  const [mixWith, setMixWith] = useState<(number | null)[]>([null, null, null, null]);
  const [link, setLink] = useState<Link | null>(null);
  const [silentRun, setSilentRun] = useState<({ f: number; at: number; seen?: boolean } | null)[]>([null, null, null, null]);   // SILENT pre-roll running: unmute at this frame
  const syncHold = useRef([{ t: 0, fired: false, pend: 0 }, { t: 0, fired: false, pend: 0 }]);
  const [fxSel, setFxSel] = useState(() => Math.max(0, FX.findIndex((f) => f.t === Math.round(v("beat_fx_type", 0, 1)))));
  const [fxBeat, setFxBeat] = useState<Record<number, number>>({});
  const [tapMode, setTapMode] = useState(() => v("beat_fx_bpm", 0, 0) > 0);
  const [release, setRelease] = useState<Record<string, number> | null>(null);
  const [scfx, setScfx] = useState<number | null>(() => (CX.some((_, k) => Math.abs(v("color", STRIP_CH[k], 0)) > 0.001) ? Math.max(0, SCFX.findIndex((s) => s.t === Math.round(v("color_fx", 0, 0)))) : null));
  const [colorKnob, setColorKnob] = useState(() => [0, 1, 2, 3].map((c) => v("color", c, 0)));
  const [slipRev, setSlipRev] = useState([false, false, false, false]);
  const [bjHeld, setBjHeld] = useState([false, false]);
  const fxTaps = useRef<number[]>([]);
  const deckTaps = useRef<number[][]>([[], [], [], []]);
  const padFxSnap = useRef<Record<string, number> | null>(null);
  const timers = useRef<Record<string, number>>({});
  const downAt = useRef<Record<string, number>>({});
  const scanning = useRef<Record<string, boolean>>({});
  const rotPress = useRef<[number, number]>([0, 0]);
  const pendingDouble = useRef<({ asset: string; p0: number; t0: number; r: number } | null)[]>([null, null, null, null]);
  const adjRef = useRef<{ dk: number; a: number; b: number } | null>(null);
  const gridAcc = useRef<{ dk: number; slide: number; stretch: number } | null>(null);
  const prevFader = useRef<number[]>([0, 0, 0, 0]);
  const prevXf = useRef(0);
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const flash = (side: number, text: string) => setMsg((m) => m.map((x, i) => (i === side ? { text, at: Date.now() } : x)));
  const D = (dk: number): DeckView | undefined => decks[dk];
  const partner = (dk: number) => (dk + 2) % 4;
  const sideOf = (dk: number) => dk % 2;
  const upd = <X,>(arr: X[], i: number, x: X) => arr.map((y, k) => (k === i ? x : y));

  // Track details for all four decks (hot cues, memory cues, grid, waveform, key).
  const assets = decks.map((d) => d?.asset_id ?? "").join("|");
  const reload = (dk: number) => {
    const id = D(dk)?.asset_id;
    if (!id) { setDetails((x) => upd(x, dk, null)); return; }
    api.trackDetail(id).then((r) => {
      setDetails((x) => upd(x, dk, r ?? null));
      if (r) migrateActive(id, r.cues);   // one-time move of old local Active Loop flags (announces the change → reload)
    }).catch(() => setDetails((x) => upd(x, dk, null)));
  };
  const reloadRef = useRef<(id: string) => void>(() => undefined);
  reloadRef.current = (id: string) => { for (let k = 0; k < 4; k++) if (D(k)?.asset_id === id) reload(k); };
  useEffect(() => {   // Active Loop flags changed here or on another unit: reload the decks holding that track
    const on = (e: Event) => { const id = (e as CustomEvent).detail; if (typeof id === "string") reloadRef.current(id); };
    window.addEventListener("submotif:active-loops", on); return () => window.removeEventListener("submotif:active-loops", on);
  }, []);
  const prevAssets = useRef<string[]>(["", "", "", ""]);
  useEffect(() => {
    for (let dk = 0; dk < 4; dk++) {
      const id = D(dk)?.asset_id ?? "";
      if (id === prevAssets.current[dk]) continue;
      prevAssets.current[dk] = id;
      reload(dk);
      setLoopIn((x) => upd(x, dk, null)); setAdjust((x) => upd(x, dk, null)); setKbCue((x) => upd(x, dk, null)); setMpIdx((x) => upd(x, dk, null));
      const pd = pendingDouble.current[dk];
      if (pd && pd.asset === id) {
        pendingDouble.current[dk] = null;
        const sr = 44100;
        window.setTimeout(() => {
          const det = details[dk]; const rate = det?.sample_rate ?? sr;
          tr(dk, { action: "seek", frame: (pd.p0 + ((Date.now() - pd.t0) / 1000) * pd.r) * rate });
          if (pd.r > 0) tr(dk, { action: "play", quantize: false });
        }, 150);
      }
    }
  }, [assets]);
  useEffect(() => { refreshLib(); }, []);
  const refreshLib = () => {
    api.listTracks("").then((x) => setLib(x ?? [])).catch(() => setLib([]));
    api.listCrates().then((x) => setCrates(x ?? [])).catch(() => setCrates([]));
  };
  // Messages and overlays time out.
  useEffect(() => { const id = window.setInterval(() => setMsg((m) => m.map((x) => (x && Date.now() - x.at > 2500 ? null : x))), 500); return () => window.clearInterval(id); }, []);
  // IN/OUT adjust ends when the loop ends.
  useEffect(() => { setAdjust((a) => a.map((x, dk) => (x && !D(dk)?.loop_active ? null : x))); }, [decks.map((d) => d?.loop_active).join()]);
  // Mix Point Link: when the On Air deck reaches its mix point, the linked deck starts from its mix point.
  useEffect(() => {
    if (!link) return;
    const f = D(link.from), sr = details[link.from]?.sample_rate ?? 44100;
    if (!f?.playing) return;
    if (f.position_s * sr >= link.fromF) {
      if (link.silentF != null) {   // SILENT: start from the beginning, muted until the silent point
        set("mute", link.to, 1); setSilentRun((x) => upd(x, link.to, { f: link.silentF!, at: Date.now() }));
        tr(link.to, { action: "seek", frame: 0 });
      } else tr(link.to, { action: "seek", frame: link.toF });
      tr(link.to, { action: "play", quantize: false });
      flash(sideOf(link.to), "MIX POINT LINK: START");
      setLink(null);
    }
  });
  // SILENT pre-roll ends (unmute) at the silent point, or when the track changes / the deck stops.
  useEffect(() => {
    silentRun.forEach((r, dk) => {
      if (r == null) return;
      const d = D(dk), sr = details[dk]?.sample_rate ?? 44100, settled = Date.now() - r.at > 1000;   // telemetry catches up with seek + play
      if (d && d.position_s * sr < r.f) r.seen = true;   // the restart from the track beginning has reached the telemetry
      if (!d?.has_track || (settled && !d.playing) || (r.seen && d.position_s * sr >= r.f)) { set("mute", dk, 0); setSilentRun((x) => upd(x, dk, null)); }
    });
  });
  // Active Loop: arm the first active loop ahead of the playhead (engaged by the engine when playback reaches it).
  const loopCues = (dk: number) => (details[dk]?.cues ?? []).filter((c) => c.loop_end_frame != null && c.loop_end_frame > c.frame).sort((a, b) => a.frame - b.frame);
  const nextActive = (dk: number) => {
    const d = D(dk); if (!d?.asset_id || d.loop_active) return null;
    const pos = d.position_s * (details[dk]?.sample_rate ?? 44100);
    return loopCues(dk).find((c) => c.active && c.frame > pos + 32) ?? null;
  };
  const armKey = [0, 1, 2, 3].map((dk) => `${D(dk)?.asset_id ?? ""}:${D(dk)?.loop_active ? 1 : 0}:${nextActive(dk)?.id ?? ""}`).join("|");
  const armed = useRef<string[]>(["", "", "", ""]);
  useEffect(() => {
    for (let dk = 0; dk < Math.min(4, n); dk++) {
      const c = nextActive(dk), k = c ? `${c.id}@${c.frame}-${c.loop_end_frame}` : "";
      if (k === armed.current[dk] || D(dk)?.loop_active) continue;
      armed.current[dk] = k;
      if (D(dk)?.has_track) tr(dk, c ? { action: "loop_arm", start: c.frame, end: c.loop_end_frame! } : { action: "loop_arm", start: 0, end: 0 });
    }
  }, [armKey]);

  // ---- per-deck helpers ------------------------------------------------------------------------------------
  const srOf = (dk: number) => details[dk]?.sample_rate ?? 44100;
  const fpbOf = (dk: number) => details[dk]?.grid?.frames_per_beat ?? srOf(dk) / 2;
  const posOf = (dk: number) => (D(dk)?.position_s ?? 0) * srOf(dk);
  const snap = (dk: number, f: number) => {
    const b = details[dk]?.grid?.beats;
    if (!quantize || !b?.length) return f;
    let best = b[0]; for (const x of b) if (Math.abs(x - f) < Math.abs(best - f)) best = x;
    return best;
  };
  const tx = (side: number, c: TransportCmd) => { const dk = layer[side]; tr(dk, c); if (dual[side] && four) tr(partner(dk), c); };
  const sh = (side: number, e?: { shiftKey?: boolean }) => shift[side] || !!e?.shiftKey;
  const anyShift = shift[0] || shift[1];
  const used = (side: number) => { if (shift[side]) setShift((s) => upd(s, side, false)); };
  const hot = (dk: number): (CueInfo | undefined)[] => Array.from({ length: 8 }, (_, i) => (details[dk]?.cues ?? []).find((c) => c.hotcue_slot === i));
  const mems = (dk: number) => (details[dk]?.cues ?? []).filter((c) => c.role === "memory" && c.hotcue_slot == null).sort((a, b) => a.frame - b.frame);
  const pg = (dk: number, m: Mode) => page[`${dk}:${m}`] ?? 0;
  const pitchOf = (dk: number) => {
    const d = D(dk), l = local[dk];
    const eng = l && Date.now() - l.at < 500 ? l.v : d ? (d.rate - 1) * 100 : 0;
    return resetOn[dk] ? held[dk] : eng;
  };
  const setPitch = (side: number, x: number) => {
    const dks = dual[side] && four ? [layer[side], partner(layer[side])] : [layer[side]];
    for (const dk of dks) {
      if (resetOn[dk]) { setHeld((h) => upd(h, dk, x)); continue; }
      setLocal((l) => upd(l, dk, { v: x, at: Date.now() }));
      tr(dk, { action: "rate", rate: Math.max(0.25, 1 + x / 100) });
    }
  };
  // Beat FX engine state
  const fxDef = FX[fxSel];
  const beatList = fxList(fxDef);
  const beatIdx = Math.min(beatList.length - 1, fxBeat[fxSel] ?? defBeat(fxDef));
  const fxOn = v("beat_fx_on", 0, 0) > 0.5;
  const fxTarget = Math.round(v("beat_fx_target", 0, 64));
  const chIdx = CHSEL.findIndex((c) => c.bit === fxTarget) < 0 ? 6 : CHSEL.findIndex((c) => c.bit === fxTarget);
  const masterBpm = (decks.find((d) => d?.is_master)?.bpm) || 120;
  const fxBpm = v("beat_fx_bpm", 0, 0) > 0 ? v("beat_fx_bpm", 0, 0) : masterBpm;
  const pushFx = (i: number, bi: number) => {
    const f = FX[i], list = fxList(f), b = list[Math.min(list.length - 1, bi)];
    if (f.t == null) { set("beat_fx_on", 0, 0); return; }
    set("beat_fx_type", 0, f.t); set("beat_fx_bands", 0, f.bands ?? 7); set("beat_fx_time", 0, f.mobius ? b : Math.abs(b));
    // MOBIUS (SAW) / (TRI) waveform (negative beats go to the engine signed: falling sweep); ENIGMA JET rising (+ beats) / falling (− beats) via shape
    set("beat_fx_shape", 0, f.t === 16 ? (f.name.includes("TRI") ? 0.5 : 0) : f.jet ? (b < 0 ? 1 : 0) : -1);
  };

  // ---- deck section ---------------------------------------------------------------------------------------
  function deckSection(side: number) {
    const ox = side ? DX : 0;
    const X = (x: number) => x + ox;
    const dk = layer[side];
    const d = D(dk);
    const has = !!d?.has_track;
    const det = details[dk];
    const sr = srOf(dk), pos = posOf(dk);
    const m = mode[dk];
    const pgN = pg(dk, m);
    const color = colors[dk] ?? "#fff";
    const S = shift[side];
    const dead = (why: string) => ({ disabled: true, title: NA(why) });
    const key = (x: number, y: number, w: number, h: number, label: ReactNode, col: string, extra: Record<string, any> = {}) =>
      <SPush x={X(x)} y={y} w={w} h={h} rx={1} label={label} size={2.9} fill="#121212" ring={col} ringWidth={0.6} textColor={col} color={col} litText="#0a0a0a" {...extra} />;
    const round = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
      <SPush cx={X(cx)} cy={cy} r={r} label={label} size={r * 0.7} fill="url(#flx-silver)" ring="#1a1a1a" ringWidth={0.9} textColor="#1a1a1a" color="#ffffff" {...extra} />;

    // loops
    const loopScale = (k: number) => {
      if (!d?.loop_active) return;
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
      if (len > sr * 0.005 && a + len < d.duration_s * sr) tx(side, { action: "loop_set", start: a, end: a + len });
    };
    const loopInPress = (e?: React.MouseEvent) => {
      if (!d || !has) return;
      if (sh(side, e) && d.loop_active) { setAdjust((x) => upd(x, dk, x[dk] === "in" ? null : "in")); adjRef.current = { dk, a: d.loop_start_s * sr, b: d.loop_end_s * sr }; used(side); flash(side, "LOOP IN ADJUST: turn the jog"); return; }
      used(side);
      if (d.loop_active) { if (!(!d.playing && Math.abs(d.position_s - d.loop_start_s) < 0.01)) loopScale(0.5); return; }
      const f = snap(dk, pos); setLoopIn((x) => upd(x, dk, f));
      if (d.playing) tr(dk, { action: "set_cue", frame: f });
    };
    const loopOutPress = (e?: React.MouseEvent) => {
      if (!d || !has) return;
      if (sh(side, e)) {
        used(side);
        if (d.loop_active) { setAdjust((x) => upd(x, dk, x[dk] === "out" ? null : "out")); adjRef.current = { dk, a: d.loop_start_s * sr, b: d.loop_end_s * sr }; flash(side, "LOOP OUT ADJUST: turn the jog"); return; }
        // RELOOP: back to the previous loop in point, loop playback resumes
        if (d.loop_end_s > d.loop_start_s) tx(side, { action: "reloop" });
        return;
      }
      if (d.loop_active) { loopScale(2); return; }
      const st = loopIn[dk] ?? d.cue_s * sr, end = snap(dk, pos);
      if (end > st + 16) tx(side, { action: "loop_set", start: st, end });
    };
    const beat4 = (e?: React.MouseEvent) => {
      if (!d || !has) return;
      if (sh(side, e)) { // Active Loop: toggle the loop being played, else the loop nearest the playback position
        used(side);
        const ls = loopCues(dk), id = d.asset_id; if (!id) return;
        const c = d.loop_active ? ls.find((x) => Math.abs(x.frame - d.loop_start_s * sr) < sr * 0.02) : [...ls].sort((a, b) => Math.abs(a.frame - pos) - Math.abs(b.frame - pos))[0];
        if (!c) { flash(side, "NO SAVED LOOP"); return; }
        const on = !c.active;
        api.setCueActive(c.id, on).then(() => { armed.current[dk] = ""; activeChanged(id); flash(side, `ACTIVE LOOP ${on ? "ON" : "OFF"} ${fmtTime(c.frame / sr)}`); }).catch(fail);
        return;
      }
      if (d.loop_active) tx(side, { action: "loop_exit" }); else if (d.grid_valid) tx(side, { action: "loop", beats: 4 });
    };
    // CUE/LOOP CALL ◀ ▶ (SHIFT: MEMORY / DELETE)
    const call = async (dir: 1 | -1, e?: React.MouseEvent) => {
      if (!d?.asset_id) return;
      const ms = mems(dk), HALF = sr / 150;
      if (sh(side, e)) {
        used(side);
        try {
          if (dir < 0) { // MEMORY: the cue point, or the playing loop as a memory loop
            if (d.loop_active && d.loop_end_s > d.loop_start_s) { await api.addMemoryCue(d.asset_id, d.loop_start_s * sr, d.loop_end_s * sr); flash(side, "MEMORY LOOP"); }
            else { await api.addMemoryCue(d.asset_id, d.cue_s * sr); flash(side, "MEMORY"); }
          }
          else { const c = ms.find((x) => Math.abs(x.frame - pos) <= Math.max(HALF * 2, sr * 0.02)) ?? ms.find((x) => Math.abs(x.frame - d.cue_s * sr) <= sr * 0.02); if (!c) { flash(side, "NO CUE HERE"); return; } await api.deleteCue(c.id); flash(side, "DELETE"); }
          reload(dk);
        } catch (er) { fail(er); }
        return;
      }
      const tg = dir > 0 ? ms.find((c) => c.frame > pos + HALF) : [...ms].reverse().find((c) => c.frame < pos - HALF);
      if (!tg) return;
      if (d.playing) tr(dk, { action: "pause" });
      tr(dk, { action: "seek", frame: tg.frame }); tr(dk, { action: "set_cue", frame: tg.frame });
      if (tg.loop_end_frame != null) { tr(dk, { action: "loop_set", start: tg.frame, end: tg.loop_end_frame }); flash(side, "MEMORY LOOP"); }
    };
    // MIX POINT SELECT / LINK
    const points = (k: number) => {
      const dd = D(k), s2 = srOf(k);
      const p = hot(k).filter(Boolean).map((c) => ({ f: c!.frame, l: `HOT CUE ${"ABCDEFGH"[c!.hotcue_slot ?? 0]}` }));
      if (dd?.has_track) p.push({ f: dd.cue_s * s2, l: "CUE" });
      return p.sort((a, b) => a.f - b.f);
    };
    const linkPartner = (k: number) => mixWith[k] ?? layer[1 - sideOf(k)];
    const mpSelect = (dir: 1 | -1, e?: React.MouseEvent) => {
      if (sh(side, e)) {
        used(side);
        if (dir < 0) { setLink((l) => (l && (l.to === dk || l.from === dk) ? null : l)); setMpIdx((x) => upd(x, dk, null)); flash(side, "MIX POINT LINK: EXIT"); return; }
        const cand = [0, 1, 2, 3].filter((k) => k !== dk && k < n && D(k)?.has_track);
        if (!cand.length) { flash(side, "NO OTHER DECK"); return; }
        const cur = linkPartner(dk), nx = cand[(cand.indexOf(cur) + 1) % cand.length];
        setMixWith((x) => upd(x, dk, nx)); flash(side, `ON AIR DECK: ${nx + 1}`);
        return;
      }
      const ps = points(dk);
      if (!ps.length) { flash(side, "NO HOT CUE / CUE"); return; }
      const cur = mpIdx[dk];
      const ni = cur == null ? (dir > 0 ? 0 : ps.length - 1) : Math.max(0, Math.min(ps.length - 1, cur + dir));
      setMpIdx((x) => upd(x, dk, ni)); flash(side, `MIX POINT: ${ps[ni].l} ${fmtTime(ps[ni].f / sr)}`);
    };
    const linkPress = (e?: React.MouseEvent) => {
      if (sh(side, e)) { // SILENT: mute this deck from the track start to the called-up point when the link starts it
        used(side);
        if (!link || link.to !== dk) { flash(side, "SET MIX POINT LINK FIRST"); return; }
        if (link.silentF != null) { setLink({ ...link, silentF: undefined }); flash(side, "SILENT OFF"); return; }
        const pt = mpIdx[dk] != null ? points(dk)[mpIdx[dk]!]?.f : undefined;
        const f = pt ?? (pos > 16 ? pos : link.toF);
        if (f <= 16) { flash(side, "CALL UP A POINT FIRST"); return; }
        setLink({ ...link, silentF: f }); flash(side, `SILENT TO ${fmtTime(f / sr)}`);
        return;
      }
      if (link && link.to === dk) { setLink(null); flash(side, "MIX POINT LINK OFF"); return; }
      const from = linkPartner(dk), fd = D(from);
      if (!fd?.has_track || !has) { flash(side, "LOAD BOTH DECKS"); return; }
      const fp = points(from).filter((p) => p.f > posOf(from) + 10);
      const fromSel = mpIdx[from] != null ? points(from)[mpIdx[from]!] : fp[0];
      const toSel = mpIdx[dk] != null ? points(dk)[mpIdx[dk]!] : { f: d!.cue_s * sr, l: "CUE" };
      if (!fromSel || fromSel.f <= posOf(from)) { flash(side, `DECK ${from + 1}: NO MIX POINT AHEAD`); return; }
      setLink({ from, to: dk, fromF: fromSel.f, toF: toSel.f }); flash(side, `LINK ${from + 1}→${dk + 1}`);
    };
    // SLIP REVERSE (momentary; SHIFT: reverse latch)
    const srDown = () => {
      if (!has) return;
      if (S) { used(side); tx(side, { action: "reverse", on: !d?.reverse }); return; }
      slipWasOn.current[dk] = !!d?.slip; slipRevRef.current[dk] = true;
      if (!d?.slip) tx(side, { action: "slip", on: true });
      tx(side, { action: "reverse", on: true }); setSlipRev((x) => upd(x, dk, true));
      window.clearTimeout(timers.current[`sr${dk}`]);
      timers.current[`sr${dk}`] = window.setTimeout(() => srUp(), (8 * 60000) / Math.max(40, d?.bpm || 120));
    };
    const srUp = () => {
      window.clearTimeout(timers.current[`sr${dk}`]);
      if (!slipRevRef.current[dk]) return;
      slipRevRef.current[dk] = false;
      tx(side, { action: "reverse", on: false });
      if (!slipWasOn.current[dk]) tx(side, { action: "slip", on: false });
      setSlipRev((x) => upd(x, dk, false));
    };
    // 4 BEAT JUMP ◀ ▶: press 4 beats (SHIFT 16), hold = search
    const bj = (dir: 1 | -1) => ({
      onDown: () => {
        setBjHeld((b) => upd(b, side, true));
        downAt.current[`bj${side}`] = Date.now();
        timers.current[`bj${side}`] = window.setTimeout(() => { scanning.current[`bj${side}`] = true; tx(side, { action: "scratch", touch: true, speed: 4 * dir }); }, 450);
      },
      onUp: () => {
        setBjHeld((b) => upd(b, side, false));
        window.clearTimeout(timers.current[`bj${side}`]);
        if (scanning.current[`bj${side}`]) { scanning.current[`bj${side}`] = false; tx(side, { action: "scratch", touch: false, speed: 0 }); return; }
        if (!has) return;
        tx(side, { action: "beat_jump", beats: (S ? 16 : 4) * dir }); used(side);
      },
    });
    // TEMPO
    const pitch = pitchOf(dk);
    const rg = range[dk];
    const toggleReset = () => {
      if (S) { const i = RANGES.indexOf(rg); setRange((r) => upd(r, dk, RANGES[(i + 1) % RANGES.length])); used(side); flash(side, `TEMPO RANGE ${RANGES[(i + 1) % 4] === 100 ? "WIDE" : `±${RANGES[(i + 1) % 4]}%`}`); return; }
      if (!d) return;
      if (!resetOn[dk]) { setHeld((h) => upd(h, dk, pitch)); setResetOn((r) => upd(r, dk, true)); tr(dk, { action: "rate", rate: 1 }); }
      else { setResetOn((r) => upd(r, dk, false)); setLocal((l) => upd(l, dk, { v: held[dk], at: Date.now() })); tr(dk, { action: "rate", rate: Math.max(0.25, 1 + held[dk] / 100) }); }
    };
    // KEY SYNC (SHIFT: KEY RESET)
    const keySync = (e?: React.MouseEvent) => {
      if (sh(side, e)) { used(side); set("key_shift", dk, 0); flash(side, "KEY RESET"); return; }
      const other = decks.findIndex((x, i) => i !== dk && i < n && x?.is_master);
      const o = other >= 0 ? other : layer[1 - side];
      const k0 = keyPc(det?.summary), k1 = keyPc(details[o]?.summary);
      if (k0 == null || k1 == null) { flash(side, "KEY UNKNOWN"); return; }
      const s = wrap12(k1 + v("key_shift", o, 0) - k0);
      set("key_shift", dk, s); flash(side, `KEY SYNC ${s >= 0 ? "+" : ""}${s}`);
    };
    // QUANTIZE (SHIFT: TAP tempo of this deck)
    const quant = (e?: React.MouseEvent) => {
      if (sh(side, e)) {
        const now = Date.now(), tp = deckTaps.current[dk].filter((x) => now - x < 2000); tp.push(now); deckTaps.current[dk] = tp.slice(-8);
        if (tp.length >= 2 && d?.bpm) {
          const iv = (tp[tp.length - 1] - tp[0]) / (tp.length - 1), bpm = 60000 / iv, orig = d.bpm / (d.rate || 1);
          const rate = Math.max(0.25, Math.min(3, bpm / orig));
          setLocal((l) => upd(l, dk, { v: (rate - 1) * 100, at: Date.now() })); tr(dk, { action: "rate", rate }); flash(side, `TAP ${bpm.toFixed(1)} BPM`);
        }
        return;
      }
      setQuantize((q) => !q);
    };
    // BEAT SYNC: press toggles; SHIFT: master
    const syncDks = dual[side] && four ? [dk, partner(dk)] : [dk];
    const syncPress = (e?: React.MouseEvent) => {
      if (!has) return;
      if (sh(side, e)) { used(side); tx(side, { action: "master" }); return; }
      if (d?.sync) for (const k of syncDks) if (v("sync_ratio", k, 1) !== 1) set("sync_ratio", k, 1);
      tx(side, { action: "sync", on: !d?.sync });
    };
    // Hold BEAT SYNC during sync: Sync Rate — original → double → half (`sync_ratio`)
    const sh0 = syncHold.current[side];
    const syncDown = () => {
      sh0.fired = false; window.clearTimeout(sh0.t);
      if (!has || !d?.sync || shift[side]) return;
      sh0.t = window.setTimeout(() => {
        sh0.fired = true;
        const r = v("sync_ratio", dk, 1), nx = r > 1.5 ? 0.5 : r < 0.75 ? 1 : 2;
        for (const k of syncDks) set("sync_ratio", k, nx);
        flash(side, `SYNC RATE ${nx === 1 ? "ORIGINAL" : nx === 2 ? "×2" : "×1/2"}`);
      }, 600);
    };
    const syncUp = () => { window.clearTimeout(sh0.t); if (!sh0.fired) sh0.pend = window.setTimeout(() => syncPress(), 0); };
    const syncClick = (e: React.MouseEvent) => { window.clearTimeout(sh0.pend); if (sh0.fired) { sh0.fired = false; return; } syncPress(e); };
    // pad mode keys
    const modeKey = (normal: Mode | "sampler", shifted: Mode, e?: React.MouseEvent) => {
      if (sh(side, e)) { setMode((x) => upd(x, dk, shifted)); used(side); if (shifted === "kbd") setKbCue((k) => upd(k, dk, null)); return; }
      if (normal === "sampler") { flash(side, "SAMPLER: N/A"); return; }
      setMode((x) => upd(x, dk, normal));
    };
    const pageStep = (dir: 1 | -1) => {
      if (S) { setDisp((x) => upd(x, dk, (x[dk] + dir + 4) % 4)); used(side); return; }
      if (m === "hot") { flash(side, "HOT CUE A–H (8 per track)"); return; }
      const [lo, hi] = PAGES[m]; const np = Math.max(lo, Math.min(hi, pgN + dir));
      setPage((p) => ({ ...p, [`${dk}:${m}`]: np }));
    };
    const pageKey = (dir: 1 | -1) => ({
      onDown: () => { downAt.current[`pg${side}`] = Date.now(); timers.current[`pg${side}`] = window.setTimeout(() => setPadInfo((x) => upd(x, side, true)), 500); },
      onUp: () => {
        window.clearTimeout(timers.current[`pg${side}`]);
        const long = padInfo[side]; setPadInfo((x) => upd(x, side, false));
        if (!long) pageStep(dir);
      },
    });
    // performance pads
    const hc = hot(dk);
    const padDef = (i: number): { label: string; col: string; on: boolean; live: boolean; why?: string } => {
      if (!has) return { label: "", col: "#3a3a3a", on: false, live: false, why: "no track loaded" };
      if (m === "hot") { const c = hc[i]; return { label: `HOT ${c?.loop_end_frame != null ? "LOOP" : "CUE"} ${"ABCDEFGH"[i]}${c ? ` ${fmtTime(c.frame / sr)}` : " (empty)"}`, col: HOT_COL[i], on: !!c, live: true }; }
      if (m === "kbd") {
        const sel = kbCue[dk];
        if (sel == null) { const c = hc[i]; return { label: `select hot cue ${"ABCDEFGH"[i]} for KEYBOARD`, col: HOT_COL[i], on: !!c, live: true }; }
        const st = SEMI[i] + pgN * 8;
        return { label: `KEYBOARD ${st >= 0 ? "+" : ""}${st}`, col: "#b070ff", on: Math.round(v("key_shift", dk, 0)) === st, live: Math.abs(st) <= 12, why: "beyond ±12 semitones" };
      }
      if (m === "fx1" || m === "fx2") { const f = PADFX[m][pgN][i]; return { label: `PAD FX ${f.l}`, col: "#ff4a8a", on: false, live: true }; }
      if (m === "jump") { const b = JUMP_BASE[i >> 1] * Math.pow(16, pgN); return { label: `BEAT JUMP ${i % 2 ? "▶" : "◀"} ${beatTxt(b)}`, col: "#2bd61a", on: false, live: !!d?.grid_valid, why: "beat grid needed" }; }
      if (m === "bloop") { const b = LOOP_PAGES[pgN][i]; const cur = d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : 0; return { label: `BEAT LOOP ${beatTxt(b)}`, col: "#ff9a2a", on: !!d?.loop_active && Math.abs(cur - b) / b < 0.03, live: !!d?.grid_valid, why: "beat grid needed" }; }
      const st = SEMI[i] + pgN * 8;
      return { label: `KEY SHIFT ${st >= 0 ? "+" : ""}${st}`, col: "#9470cc", on: Math.round(v("key_shift", dk, 0)) === st, live: Math.abs(st) <= 12, why: "beyond ±12 semitones" };
    };
    const padDown = async (i: number) => {
      if (!d?.asset_id) return;
      const def = padDef(i); if (!def.live) return;
      if (m === "hot" || (m === "kbd" && kbCue[dk] == null)) {
        const c = hc[i];
        try {
          if (c && S) { await api.deleteCue(c.id); used(side); reload(dk); return; }
          if (c) {
            if (m === "kbd") { setKbCue((k) => upd(k, dk, i)); return; }
            if (c.loop_end_frame != null) { // hot loop: loop playback starts from its in point (SLIP: background play continues)
              tr(dk, { action: "seek", frame: c.frame }); tr(dk, { action: "loop_set", start: c.frame, end: c.loop_end_frame });
              if (!d.playing) tr(dk, { action: "play", quantize: false });
              return;
            }
            if (d.slip && d.playing) { tr(dk, { action: "slip_jump", frame: c.frame, hold: true }); timers.current[`hs${dk}`] = 1; return; } // slip hot cue while held
            tr(dk, { action: "seek", frame: c.frame }); if (!d.playing) tr(dk, { action: "play", quantize: false });
            return;
          }
          // during loop playback the loop is stored with the pad (hot loop)
          if (d.loop_active && d.loop_end_s > d.loop_start_s) await api.setHotcue(d.asset_id, i, d.loop_start_s * sr, d.loop_end_s * sr);
          else await api.setHotcue(d.asset_id, i, snap(dk, pos));
          reload(dk);
          if (m === "kbd") setKbCue((k) => upd(k, dk, i));
        } catch (er) { fail(er); }
        return;
      }
      if (m === "kbd") {
        const c = hc[kbCue[dk]!]; const st = SEMI[i] + pgN * 8;
        set("key_shift", dk, st);
        if (c) { tr(dk, { action: "seek", frame: c.frame }); if (!d.playing) tr(dk, { action: "play", quantize: false }); }
        return;
      }
      if (m === "kshift") { set("key_shift", dk, SEMI[i] + pgN * 8); return; }
      if (m === "jump") { const b = JUMP_BASE[i >> 1] * Math.pow(16, pgN); tx(side, { action: "beat_jump", beats: i % 2 ? b : -b }); return; }
      if (m === "bloop") {
        const b = LOOP_PAGES[pgN][i]; const cur = d.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : 0;
        if (d.loop_active && Math.abs(cur - b) / b < 0.03) tx(side, { action: "loop_exit" }); else tx(side, { action: "loop", beats: b });
        return;
      }
      // PAD FX: momentary effect on this deck's channel. rekordbox runs Pad FX independently of the BEAT FX section
      // (which drives FX1), so the pads use the engine's second beat FX unit (FX 2) and both can run together.
      const f = PADFX[m as "fx1" | "fx2"][pgN][i];
      padFxSnap.current = { dk };
      set("beat_fx_type", 1, f.t); set("beat_fx_time", 1, f.time); set("beat_fx_target", 1, 1 << dk); set("beat_fx_bands", 1, 7);
      for (const k of ["beat_fx_param", "beat_fx_shape", "beat_fx_rate", "beat_fx_mute"]) set(k, 1, -1);
      set("beat_fx_hpf", 1, 0);
      set("beat_fx_cue", 1, 0); set("beat_fx_depth", 1, v("beat_fx_depth", 0, 0.5)); set("beat_fx_on", 1, 1);
    };
    const padUp = () => {
      if (timers.current[`hs${dk}`]) { delete timers.current[`hs${dk}`]; tr(dk, { action: "slip_jump", frame: 0, hold: false }); }
      const s0 = padFxSnap.current;
      if (s0 && s0.dk === dk && (m === "fx1" || m === "fx2")) { padFxSnap.current = null; set("beat_fx_on", 1, 0); }
    };
    // browse section
    const br = browse[side];
    const tree = ["Collection", ...crates.map((c) => c.name), ...(br.related ? ["Related Tracks"] : [])];
    const listOf = (ti: number): { id: string; title: string }[] => {
      if (ti === 0) return lib.map((x) => ({ id: x.id, title: x.title }));
      if (br.related && ti === tree.length - 1) return br.related;
      const c = crates[ti - 1]; if (!c) return [];
      return c.members.map((id) => ({ id, title: lib.find((x) => x.id === id)?.title ?? id }));
    };
    const tracks = listOf(br.tree);
    const setBr = (b: Partial<Browse>) => setBrowse((x) => upd(x, side, { ...x[side], ...b, at: Date.now() }));
    const rotStep = (st: number, shiftKey: boolean) => {
      if (S || shiftKey) { setZoom((z) => upd(z, side, Math.max(2, Math.min(32, z[side] * (st > 0 ? 0.8 : 1.25))))); setDisp((x) => upd(x, dk, 1)); return; }
      if (br.focus === "tree") setBr({ tree: Math.max(0, Math.min(tree.length - 1, br.tree + st)) });
      else setBr({ cur: Math.max(0, Math.min(Math.max(0, tracks.length - 1), br.cur + st)) });
    };
    const instantDoubles = () => {
      const src = [0, 1, 2, 3].find((k) => k !== dk && k < n && D(k)?.playing && D(k)?.asset_id) ?? [0, 1, 2, 3].find((k) => k !== dk && k < n && D(k)?.asset_id);
      const s = src != null ? D(src) : undefined;
      if (!s?.asset_id) { flash(side, "NO PLAYING DECK"); return; }
      const pd = { asset: s.asset_id, p0: s.position_s, t0: Date.now(), r: s.playing ? s.rate : 0 };
      if (s.asset_id === d?.asset_id) { tr(dk, { action: "seek", frame: s.position_s * sr }); if (s.playing && !d.playing) tr(dk, { action: "play", quantize: false }); flash(side, "INSTANT DOUBLES"); return; }
      pendingDouble.current[dk] = pd;
      api.loadDeck(dk, s.asset_id).then(() => flash(side, "INSTANT DOUBLES")).catch((er) => { pendingDouble.current[dk] = null; fail(er); });
    };
    const rotPressed = () => {
      const now = Date.now();
      if (now - rotPress.current[side] < 400) { rotPress.current[side] = 0; window.clearTimeout(timers.current[`rot${side}`]); instantDoubles(); return; }
      rotPress.current[side] = now;
      if (Date.now() - br.at > 5000) { setBr({}); refreshLib(); return; } // first touch wakes the browser view
      timers.current[`rot${side}`] = window.setTimeout(() => {
        if (br.focus === "tree") { setBr({ focus: "tracks", cur: 0 }); return; }
        const tk = tracks[br.cur]; if (!tk) return;
        if (d?.playing) { flash(side, "DECK PLAYING: LOAD LOCKED"); return; }
        api.loadDeck(dk, tk.id).then(() => flash(side, `LOADED: ${tk.title}`)).catch(fail);
      }, 400);
    };
    const backPress = (e?: React.MouseEvent) => {
      if (sh(side, e)) { used(side); go?.("library"); return; }
      setBr({ focus: br.focus === "tree" ? "tracks" : "tree" });
    };
    const tagTrack = async () => {
      const id = Date.now() - br.at < 5000 && br.focus === "tracks" ? tracks[br.cur]?.id : d?.asset_id;
      if (!id) return;
      try {
        let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list");
        if (!c) c = { id: await api.createCrate("Tag list"), name: "Tag list", members: [] };
        const on = c.members.includes(id);
        await api.setCrateMembers(c.id, on ? c.members.filter((x) => x !== id) : [...c.members, id]);
        flash(side, on ? "REMOVED FROM TAG LIST" : "ADDED TO TAG LIST"); refreshLib();
      } catch (er) { fail(er); }
    };
    const viewKey = {
      onDown: () => { downAt.current[`vw${side}`] = Date.now(); timers.current[`vw${side}`] = window.setTimeout(() => { delete downAt.current[`vw${side}`]; tagTrack(); }, 1000); },
      onUp: () => {
        window.clearTimeout(timers.current[`vw${side}`]);
        if (!downAt.current[`vw${side}`]) return; delete downAt.current[`vw${side}`];
        if (S) {
          used(side);
          if (!d?.asset_id) return;
          api.similar(d.asset_id, 20).then((r) => { const rel = (r ?? []).map((x) => ({ id: x.id, title: x.title })); setBrowse((x) => upd(x, side, { ...x[side], related: rel, tree: crates.length + 1, focus: "tracks", cur: 0, at: Date.now() })); }).catch(fail);
          return;
        }
        go?.("library");
      },
    };
    const deckNo = dk + 1;
    const blue34 = dk >= 2;
    const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.03;
    const loopOn = !!d?.loop_active;
    const S2 = S ? " (SHIFT)" : "";
    return (
      <g key={`deck${side}`}>
        {/* ACTIVE PART (stems) */}
        {[["DRUMS", "#1a86d9", 8.1], ["VOCAL", "#14ba9b", 33.4], ["INST", "#e0463d", 58.7]].map(([l, c, x]) =>
          <SPush key={l as string} x={X(x as number)} y={19.2} w={19.3} h={7.1} rx={1} label={l as string} size={3.1} fill={`${c}`} ring="#0a0a0a" ringWidth={0.5} textColor="#08121c"
            aria={`Deck ${deckNo} active part ${(l as string).toLowerCase()}`} {...dead(PART_WHY)} />)}
        {/* loop keys */}
        <g>
          <SPush cx={X(16.7)} cy={50.1} r={7} label="" fill={has ? "url(#flx-orange)" : "url(#flx-orangedim)"} ring="#151515" ringWidth={0.8} color={ORANGE}
            aria={`Deck ${deckNo} loop in / ½X (SHIFT: in adjust)`} disabled={!has} onClick={(e) => loopInPress(e)} blink={adjust[dk] === "in" || loopOn} />
          <SPush cx={X(42.5)} cy={50.1} r={7} label="" fill={has ? "url(#flx-orange)" : "url(#flx-orangedim)"} ring="#151515" ringWidth={0.8} color={ORANGE}
            aria={`Deck ${deckNo} loop out / 2X (SHIFT: reloop / out adjust)`} disabled={!has} onClick={(e) => loopOutPress(e)} blink={adjust[dk] === "out" || loopOn} />
          <SPush cx={X(68.3)} cy={50.1} r={7} label="4" size={4.6} fill="#121212" ring={loopOn ? ORANGE : "#8a5a14"} ringWidth={1.2} textColor={loopOn ? ORANGE : "#c88a2a"} color={ORANGE}
            aria={`Deck ${deckNo} 4 beat loop / exit`} disabled={!has} onClick={(e) => beat4(e)} />
        </g>
        {key(8.1, 73.8, 25.3, 5.6, "SLIP REVERSE", RED, { aria: `Deck ${deckNo} slip reverse (SHIFT: reverse)`, lit: slipRev[dk] || !!d?.reverse, disabled: !has, onDown: srDown, onUp: () => { if (!S) srUp(); } })}
        <SPush cx={X(17.3)} cy={108.2} r={6.4} label={side ? "2/4" : "3/1"} size={3.2} fill="#151515" ring={blue34 ? BLUE : "#3a3a3a"} ringWidth={1} textColor={blue34 ? "#7fb0ff" : "#f2f2f2"} color={blue34 ? BLUE : WHITE}
          aria={`Deck select: deck ${deckNo} (SHIFT: dual deck ${dual[side] ? "on" : "off"})`} blink={dual[side]}
          {...(four ? { onClick: (e: React.MouseEvent) => { if (sh(side, e)) { setDual((x) => upd(x, side, !x[side])); used(side); return; } setLayer((l) => (side ? [l[0], l[1] === 1 ? 3 : 1] : [l[0] === 0 ? 2 : 0, l[1]])); } } : dead("decks 3 and 4 (the Booth runs this controller with two decks)"))} />
        {/* CUE/LOOP CALL, MIX POINT */}
        {round(147.7, 23.3, 4.4, "◀", { fill: "url(#flx-cone)", textColor: "#d8d8d8",  aria: `Deck ${deckNo} cue/loop call back (SHIFT: memory)`, disabled: !has, onClick: (e: React.MouseEvent) => call(-1, e) })}
        {round(168.5, 23.3, 4.4, "▶", { fill: "url(#flx-cone)", textColor: "#d8d8d8",  aria: `Deck ${deckNo} cue/loop call forward (SHIFT: delete)`, disabled: !has, onClick: (e: React.MouseEvent) => call(1, e) })}
        {round(147.7, 50.6, 4.4, "◀", { aria: `Deck ${deckNo} mix point select back (SHIFT: exit)`, onClick: (e: React.MouseEvent) => mpSelect(-1, e) })}
        {round(168.5, 50.6, 4.4, "▶", { aria: `Deck ${deckNo} mix point select forward (SHIFT: deck)`, onClick: (e: React.MouseEvent) => mpSelect(1, e) })}
        <SPush cx={X(190.2)} cy={50.6} r={4.6} label="LINK" size={2.1} fill="#151515" ring={LIME} ringWidth={1.1} textColor={LIME} color={LIME} litText="#0a0a0a"
          aria={`Deck ${deckNo} mix point link (SHIFT: silent)`} lit={!!link && link.to === dk} blink={!!link && link.to === dk} onClick={(e) => linkPress(e)}
          title={`MIX POINT LINK: start this deck from its mix point when the On Air deck reaches its mix point. SHIFT (SILENT): start from the track beginning muted until the called-up point${link?.to === dk && link.silentF != null ? ` (set: ${fmtTime(link.silentF / srOf(dk))})` : ""}`} />
        {/* browse */}
        <Encoder x={X(219)} y={24.3} r={9.4} aria={`Deck ${deckNo} rotary selector`} text={br.focus === "tree" ? tree[br.tree] ?? "" : tracks[br.cur]?.title ?? "—"}
          onStep={rotStep} onPress={rotPressed} title="Rotary selector: turn = move the cursor (SHIFT: waveform zoom); press = load / open; press twice = INSTANT DOUBLES" />
        {key(204.4, 46.5, 15.1, 7.6, "BACK", "#d8d8d8", { aria: `Deck ${deckNo} back (SHIFT: playlist palette)`, onClick: (e: React.MouseEvent) => backPress(e), title: "BACK: cursor between tree (crates) and track list; SHIFT: open the Library" })}
        {key(224.6, 46.5, 15.2, 7.6, "VIEW", "#d8d8d8", { aria: `Deck ${deckNo} view (hold: tag track; SHIFT: related tracks)`, ...viewKey, title: "VIEW: open the Library; hold 1 s: add/remove the selected track to/from the Tag list; SHIFT: Related Tracks" })}
        {key(204.4, 73.8, 15.1, 6.1, "QUANTIZE", RED, { size: 2.1, aria: `Quantize (SHIFT: tap tempo deck ${deckNo})`, lit: quantize, onClick: (e: React.MouseEvent) => quant(e) })}
        {key(223.6, 73.8, 15.2, 6.1, "SLIP", RED, { aria: `Deck ${deckNo} slip (SHIFT: vinyl ${vinyl[dk] ? "on" : "off"})`, lit: !!d?.slip, blink: !!d?.slip_active, disabled: !has,
          onClick: (e: React.MouseEvent) => { if (sh(side, e)) { setVinyl((x) => upd(x, dk, !x[dk])); used(side); flash(side, vinyl[dk] ? "VINYL OFF" : "VINYL ON"); return; } tx(side, { action: "slip", on: !d?.slip }); } })}
        <SKnob x={X(228.6)} y={108.2} r={5.4} aria={`Deck ${deckNo} jog feel`} value={feel[side]} min={0} max={1} def={0.5} onChange={(x) => setFeel((f) => upd(f, side, x))}
          format={(x) => (x < 0.34 ? "light" : x > 0.66 ? "heavy" : "medium")} tick="none" skirt="#0d0d0d" face="url(#flx-knob)" capFill="url(#flx-cap)" pointer="#f2f2f2" />
        {/* jog wheel */}
        <SJog cx={X(JX)} cy={JY} r={107} innerR={34} n={dk} d={d} tr={jogTr(side)} vinyl={vinyl[dk]} sensitivity={1.4 - feel[side] * 0.9} color={color} />
        <JogTop cx={X(JX)} cy={JY} />
        {jogDisplay(side)}
        {/* SHIFT, 4 BEAT JUMP */}
        <SPush x={X(13.2)} y={247.8} w={13.2} h={5.1} rx={0.6} label="SHIFT" size={2.6} fill="#1a1a1a" ring="#c8c8c8" ringWidth={0.5} textColor="#e8e8e8" color="#ffffff" litText="#000"
          aria={`Deck ${deckNo} shift (press twice: digital marker)`} lit={S}
          onClick={() => {
            const now = Date.now();
            if (now - shiftAt.current[side] < 400) { setMarker((x) => upd(x, dk, !x[dk])); setShift((s) => upd(s, side, false)); shiftAt.current[side] = 0; return; }
            shiftAt.current[side] = now; setShift((s) => upd(s, side, !s[side]));
          }} title="SHIFT: latched for the next control (or hold the keyboard Shift key while clicking); press twice: digital marker on/off" />
        {key(16.7, 272.5, 12.2, 10.3, "◀", "#d8d8d8", { size: 3, aria: `Deck ${deckNo} 4 beat jump back (hold: search; SHIFT: 16 beats)`, disabled: !has, ...bj(-1) })}
        {key(32.4, 272.5, 12.2, 10.3, "▶", "#d8d8d8", { size: 3, aria: `Deck ${deckNo} 4 beat jump forward (hold: search; SHIFT: 16 beats)`, disabled: !has, ...bj(1) })}
        {/* CUE / PLAY */}
        <SPush cx={X(30.9)} cy={313} r={16.2} label="CUE" size={3.4} fill="url(#flx-cone)" ring={ORANGE} ringWidth={2} textColor="#f2f2f2" color="url(#flx-cone)" litText="#f2f2f2"
          aria={`Deck ${deckNo} cue (SHIFT: back to start)`} blink={has && !d?.playing && !atCue} disabled={!has}
          onDown={() => { if (S) { used(side); tx(side, { action: "seek", frame: 0 }); return; } tx(side, { action: "cue_down" }); }} onUp={() => { if (!S) tx(side, { action: "cue_up" }); }} />
        <SPush cx={X(30.9)} cy={359.6} r={16.2} label="▶/❚❚" size={3.4} fill="url(#flx-cone)" ring={has && (d?.playing) ? "#14e03c" : "#0b7a22"} ringWidth={2} textColor="#f2f2f2" color="url(#flx-cone)" litText="#f2f2f2"
          aria={`Deck ${deckNo} play/pause`} blink={has && !d?.playing} disabled={!has} onClick={() => tx(side, d?.playing ? { action: "pause" } : { action: "play", quantize })} />
        {/* pad mode, page */}
        {([["hot", "kbd", "HOT CUE", 61.8], ["fx1", "fx2", "PAD FX1", 86], ["jump", "bloop", "BEAT JUMP", 110.3], ["sampler", "kshift", "SAMPLER", 134.6]] as [Mode | "sampler", Mode, string, number][]).map(([a, b, l, x]) =>
          <g key={l}>{key(x, 298.4, 17.2, 7.1, l, ORANGE, { size: 2.6, lit: m === a || m === b, blink: m === b, aria: `Deck ${deckNo} ${l.toLowerCase()} mode (SHIFT: ${MODE_NAME[b].toLowerCase()})`,
            onClick: (e: React.MouseEvent) => modeKey(a, b, e), ...(a === "sampler" ? { title: `SAMPLER: ${NA(SAMPLER_WHY)}; SHIFT: KEY SHIFT mode` } : {}) })}</g>)}
        {key(158.9, 298.4, 12.5, 7.1, "◀", RED, { size: 2.8, aria: `Deck ${deckNo} page back (hold: pad info; SHIFT: display mode)`, ...pageKey(-1) })}
        {key(174.4, 298.4, 12.5, 7.1, "▶", RED, { size: 2.8, aria: `Deck ${deckNo} page forward (hold: pad info; SHIFT: display mode)`, ...pageKey(1) })}
        {Array.from({ length: 8 }, (_, i) => {
          const p = padDef(i); const x = [62.3, 94.1, 126.5, 158.3][i % 4], y = i < 4 ? 317.6 : 349.5;
          return <SPush key={`p${i}`} x={X(x)} y={y} w={26.5} h={26.8} rx={1.6} label="" fill="#0c0c0c" ring={p.on ? p.col : `${p.col}66`} ringWidth={p.on ? 1.5 : 1.1} color={p.col}
            aria={`Deck ${deckNo} pad ${i + 1}: ${p.label}${p.on ? " (lit)" : ""}${S2}`} {...(p.live && has ? { onDown: () => padDown(i), onUp: padUp } : { disabled: true, title: NA(p.why ?? "pad not available") })} />;
        })}
        {/* tempo column */}
        {key(194.3, 281.2, 13.1, 7.1, "BEAT SYNC", "#e8e8ff", { size: 1.9, aria: `Deck ${deckNo} beat sync (SHIFT: master; hold: sync rate)`, lit: !!d?.sync, disabled: !has, onDown: syncDown, onUp: syncUp, onClick: syncClick,
          title: `BEAT SYNC on/off; SHIFT: set as master. Hold during sync: SYNC RATE original → ×2 → ×½ (now ${(() => { const r = v("sync_ratio", dk, 1); return r > 1.5 ? "×2" : r < 0.75 ? "×½" : "original"; })()})` })}
        <SPush cx={X(201.3)} cy={315.6} r={4.6} label="" fill="#151515" ring={LIME} ringWidth={1.2} color={LIME} lit={resetOn[dk]} aria={`Deck ${deckNo} tempo reset (SHIFT: tempo range ${rg === 100 ? "WIDE" : `±${rg}%`})`}
          disabled={!d} onClick={() => toggleReset()} />
        <circle cx={X(201.3)} cy={315.6} r={1.5} fill={resetOn[dk] || Math.abs(pitch) < 0.005 ? "#f6f27a" : "#3a3a1a"} style={{ pointerEvents: "none" }} />
        {key(194.3, 343.9, 13.1, 8.1, "KEY SYNC", BLUE, { size: 1.9, aria: `Deck ${deckNo} key sync (SHIFT: key reset)`, lit: Math.abs(v("key_shift", dk, 0)) > 0.01, disabled: !has, onClick: (e: React.MouseEvent) => keySync(e) })}
        <SFader x={X(223.9) - 1} y={268} w={2} h={96} aria={`Deck ${deckNo} tempo (${rg === 100 ? "WIDE" : `±${rg}%`})`} value={Math.max(-rg, Math.min(rg, pitch))} min={-rg} max={rg} def={0} invert centerDetent
          capw={18} caph={9} capFill="url(#flx-tcap)" capLine="#f2f2f2" slotFill="#000" tickSide="none" format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`}
          {...(d ? { onChange: (x: number) => setPitch(side, x) } : {})} />
      </g>
    );
  }
  const slipWasOn = useRef([false, false, false, false]);
  const slipRevRef = useRef([false, false, false, false]);

  // Jog wrapper: loop IN/OUT adjust, SHIFT grid edit, 4 BEAT JUMP + jog fast search, dual deck.
  const jogTr = (side: number) => (deck: number, c: TransportCmd) => {
    const adj = adjust[deck], ar = adjRef.current;
    if (adj && ar && ar.dk === deck && (c.action === "scratch" || c.action === "nudge")) {
      const sp = c.action === "scratch" ? c.speed : c.amount * 40;
      const df = sp * 0.015 * srOf(deck) * 0.05;
      if (adj === "in") { const na = Math.max(0, ar.a + df); if (na < ar.b - 64) { ar.a = na; tr(deck, { action: "loop_set", start: ar.a, end: ar.b }); } }
      else { const nb = ar.b + df; if (nb > ar.a + 64) { ar.b = nb; tr(deck, { action: "loop_set", start: ar.a, end: ar.b }); } }
      return;
    }
    if (shift[side] && (c.action === "scratch" || c.action === "nudge")) {
      const g = gridAcc.current && gridAcc.current.dk === deck ? gridAcc.current : (gridAcc.current = { dk: deck, slide: 0, stretch: 0 });
      const done = (c.action === "scratch" && !c.touch) || (c.action === "nudge" && c.amount === 0 && g.slide !== 0);
      if (c.action === "scratch" && c.touch) g.stretch += c.speed * 0.00015;
      if (c.action === "nudge") g.slide += c.amount * srOf(deck) * 0.02;
      if (done) {
        const det = details[deck], gid = det?.grid?.id, id = D(deck)?.asset_id, bpm = det?.grid?.bpm;
        gridAcc.current = null; setShift((s) => upd(s, side, false));
        if (!gid || !id) return;
        const op = Math.abs(g.slide) > 1 ? { op: "shift" as const, frames: Math.round(g.slide) } : bpm && Math.abs(g.stretch) > 1e-4 ? { op: "set_bpm" as const, bpm: Math.round(bpm * (1 + g.stretch) * 100) / 100 } : null;
        if (op) api.correctGrid(id, gid, op).then(() => { reload(deck); flash(side, op.op === "shift" ? "GRID SLIDE" : `GRID ${op.op === "set_bpm" ? op.bpm.toFixed(2) : ""} BPM`); }).catch(fail);
      }
      return;
    }
    const cc = bjHeld[side] && c.action === "scratch" ? { ...c, speed: c.speed * 4 } : c;
    tr(deck, cc);
    if (dual[side] && four) tr(partner(deck), cc);
  };

  // ---- On Jog Display ------------------------------------------------------------------------------------
  function jogDisplay(side: number) {
    const ox = side ? DX : 0, cx = JX + ox, cy = JY;
    const dk = layer[side], d = D(dk), det = details[dk], sr = srOf(dk), has = !!d?.has_track;
    const blue34 = dk >= 2;
    const ch = dk;
    const fader = v("fader", ch, 1), xa = Math.round(v("xf_assign", ch, 0)), xp = v("xf_pos", 0, 0);
    const onAir = !!d?.playing && fader > 0.01 && (xa === 0 || (xa === 1 ? xp < 0.99 : xp > -0.99));
    const rem = Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0));
    const loopBeats = d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : null;
    const pct = d ? (d.rate - 1) * 100 : 0, rg = range[dk];
    const ks = Math.round(v("key_shift", dk, 0));
    const fpb = fpbOf(dk), pos = posOf(dk);
    const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
    const rot = ((d?.position_s ?? 0) * 200) % 360;
    const cueRot = has && d ? (((d.cue_s - d.position_s) * 200) % 360) + rot : null;
    const at = (r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
    const arcP = (r: number, a0: number, a1: number) => { const [x0, y0] = at(r, a0), [x1, y1] = at(r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
    const br = browse[side];
    const browsing = Date.now() - br.at < 5000;
    const ms = msg[side];
    const mixDk = link && link.to === dk ? link.from : mixWith[dk] ?? layer[1 - side];
    const md = D(mixDk), mdet = details[mixDk];
    const span = zoom[side] * sr;
    const mode2 = disp[dk];
    const ring = (
      <g>
        <path d={arcP(28.4, -42, -14)} stroke="#6a6a6a" strokeWidth={0.35} fill="none" />
        <path d={arcP(28.4, 14, 42)} stroke="#6a6a6a" strokeWidth={0.35} fill="none" />
        <text x={cx} y={cy - 26.6} fontSize={2.3} fill="#9a9a9a" textAnchor="middle" fontWeight={600}>DECK</text>
        <text x={cx + 16.6} y={cy - 19.2} fontSize={4} fill={blue34 ? "#5aa0ff" : "#fff"} textAnchor="middle" fontWeight={700}>{dk + 1}</text>
        {/* On Air: white for deck 1/2, blue for deck 3/4 */}
        <path d={arcP(28.6, -112, -68)} stroke={onAir ? (blue34 ? "#3a8bff" : "#f2f2f2") : "#262626"} strokeWidth={1.2} fill="none" />
        <path d={arcP(28.6, 68, 112)} stroke={onAir ? (blue34 ? "#3a8bff" : "#f2f2f2") : "#262626"} strokeWidth={1.2} fill="none" />
        <text x={at(25, -135)[0]} y={at(25, -135)[1]} fontSize={2.3} fontWeight={700} fill={d?.sync ? "#f2f2f2" : "#4a4a4a"} textAnchor="middle" transform={`rotate(45 ${at(25, -135)[0]} ${at(25, -135)[1]})`}>SYNC</text>
        <text x={at(25, 135)[0]} y={at(25, 135)[1]} fontSize={2.3} fontWeight={700} fill={d?.is_master ? "#ff9a2a" : "#4a4a4a"} textAnchor="middle" transform={`rotate(-45 ${at(25, 135)[0]} ${at(25, 135)[1]})`}>MASTER</text>
        <text x={cx} y={cy + 27.4} fontSize={2.2} fontWeight={600} fill={d?.sync ? "#c8c8c8" : "#4a4a4a"} textAnchor="middle">BEAT SYNC</text>
        {marker[dk] && <g transform={`rotate(${rot} ${cx} ${cy})`}><circle cx={cx} cy={cy - 29.4} r={0.9} fill="#ff3030" /></g>}
        {cueRot != null && <g transform={`rotate(${cueRot} ${cx} ${cy})`}><path d={`M${cx - 0.9} ${cy - 30.4}h1.8l-.9 1.4z`} fill="#ff9a2a" /></g>}
      </g>
    );
    let body: ReactNode;
    if (ms) {
      body = <text x={cx} y={cy + 1} fontSize={3} fontWeight={700} fill="#ffe07a" textAnchor="middle">{ms.text.slice(0, 28)}</text>;
    } else if (padInfo[side]) {
      const m = mode[dk];
      body = <g>
        <text x={cx} y={cy - 13} fontSize={2.8} fontWeight={700} fill="#ff9a2a" textAnchor="middle">{MODE_NAME[m]}</text>
        {Array.from({ length: 8 }, (_, i) => {
          const pg2 = pg(dk, m);
          const l = m === "hot" ? `${"ABCDEFGH"[i]}` : m === "fx1" || m === "fx2" ? PADFX[m][pg2][i].l : m === "jump" ? `${i % 2 ? "▶" : "◀"}${beatTxt(JUMP_BASE[i >> 1] * Math.pow(16, pg2))}` : m === "bloop" ? beatTxt(LOOP_PAGES[pg2][i]) : `${SEMI[i] + pg2 * 8 >= 0 ? "+" : ""}${SEMI[i] + pg2 * 8}`;
          return <text key={i} x={cx - 19.5 + (i % 4) * 13} y={cy - 4 + (i >> 2) * 7} fontSize={2.2} fill="#e8e8e8" textAnchor="middle">{l}</text>;
        })}
        <text x={cx} y={cy + 13} fontSize={3.2} fill="#fff" textAnchor="middle">{`-${fmtTime(rem)}`}</text>
      </g>;
    } else if (browsing) {
      const tree = ["Collection", ...crates.map((c) => c.name), ...(br.related ? ["Related Tracks"] : [])];
      const items = br.focus === "tree" ? tree : (br.tree === 0 ? lib.map((x) => x.title) : br.related && br.tree === tree.length - 1 ? br.related.map((x) => x.title) : (crates[br.tree - 1]?.members ?? []).map((id) => lib.find((x) => x.id === id)?.title ?? id));
      const cur = br.focus === "tree" ? br.tree : br.cur;
      body = <g>
        <text x={cx} y={cy - 17} fontSize={2.3} fontWeight={700} fill="#5aa0ff" textAnchor="middle">{br.focus === "tree" ? "TREE" : (tree[br.tree] ?? "").slice(0, 22)}</text>
        {[-2, -1, 0, 1, 2].map((o) => {
          const it = items[cur + o];
          return it == null ? null : <g key={o}>
            {o === 0 && <rect x={cx - 26} y={cy - 4.4 + o * 5.6} width={52} height={5} rx={0.6} fill="#2a4a7a" />}
            <text x={cx - 24.5} y={cy - 0.8 + o * 5.6} fontSize={2.7} fill={o === 0 ? "#fff" : "#9aa0a6"}>{String(it).slice(0, 26)}</text>
          </g>;
        })}
      </g>;
    } else if (link && (link.to === dk || link.from === dk)) {
      const fd = D(link.from), fsr = srOf(link.from);
      const toGo = fd ? Math.max(0, link.fromF / fsr - fd.position_s) / Math.max(0.25, fd.rate) : 0;
      body = <g>
        <text x={cx} y={cy - 12} fontSize={2.6} fontWeight={700} fill={LIME} textAnchor="middle">MIX POINT LINK</text>
        <text x={cx} y={cy - 5} fontSize={2.4} fill="#e8e8e8" textAnchor="middle">{`DECK ${link.from + 1} ${fmtTime(fd?.position_s)} → ${fmtTime(link.fromF / fsr)}`}</text>
        <text x={cx} y={cy + 1} fontSize={2.4} fill="#e8e8e8" textAnchor="middle">{link.silentF != null ? `DECK ${link.to + 1} SILENT to ${fmtTime(link.silentF / srOf(link.to))}` : `DECK ${link.to + 1} from ${fmtTime(link.toF / srOf(link.to))}`}</text>
        <text x={cx} y={cy + 11} fontSize={6} fill="#fff" textAnchor="middle">{fmtTime(toGo)}<animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" /></text>
      </g>;
    } else if (mode2 === 2 || mode2 === 3) {
      body = <g>
        {mode2 === 2 ? <>
          <circle cx={cx} cy={cy - 2} r={17} fill={has ? "url(#flx-art)" : "#111"} />
          <text x={cx} y={cy - 2} fontSize={2.6} fontWeight={700} fill="#fff" textAnchor="middle">{(d?.title ?? "").slice(0, 20)}</text>
        </> : <text x={cx} y={cy + 1} fontSize={5} fontWeight={800} fill="#f2f2f2" textAnchor="middle">SUBMOTIF</text>}
        <text x={cx} y={cy + 20} fontSize={3.2} fill="#fff" textAnchor="middle">{loopBeats ? `${beatTxt(Math.round(loopBeats * 64) / 64)} BEAT` : `-${fmtTime(rem)}`}</text>
      </g>;
    } else {
      const keyTxt = det?.summary?.key ?? det?.summary?.camelot ?? "—";
      const bpm = d?.bpm ?? 0;
      body = <g>
        <rect x={cx - 7.5} y={cy - 22.4} width={15} height={8} rx={0.5} fill={has ? "url(#flx-art)" : "#151515"} />
        <text x={cx - 12.5} y={cy - 10.2} fontSize={2.4} fontWeight={700} fill={d?.keylock ? "#ff5a3a" : "#3a1a14"} textAnchor="middle">MT</text>
        <text x={cx - 26.5} y={cy - 5.6} fontSize={2.8} fill="#fff">{`${ks ? `${ks > 0 ? "+" : ""}${ks} ` : ""}${keyTxt}`}</text>
        <text x={cx + 3.6} y={cy - 4.8} fontSize={6.4} fill="#fff" textAnchor="middle">{bpm ? Math.floor(bpm) : "--"}<tspan fontSize={3.4}>{bpm ? `.${(bpm % 1).toFixed(2).slice(2)}` : ""}</tspan></text>
        <rect x={cx + 12.4} y={cy - 12.6} width={7.6} height={3} rx={0.3} fill="none" stroke="#ff4a3a" strokeWidth={0.3} />
        <text x={cx + 16.2} y={cy - 10.3} fontSize={2.1} fontWeight={700} fill="#ff4a3a" textAnchor="middle">{rg === 100 ? "WIDE" : `±${rg}`}</text>
        <text x={cx + 27.4} y={cy - 5.6} fontSize={2.8} fill="#fff" textAnchor="end">{`${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`}</text>
        {mode2 === 1 && md?.has_track && <text x={cx - 27} y={cy + 4.6} fontSize={1.8} fill="#5aa0ff">{`DECK ${mixDk + 1}`}</text>}
        <text x={cx} y={cy + 17.6} fontSize={6.4} fill="#fff" textAnchor="middle">{loopBeats ? `${beatTxt(Math.round(loopBeats * 64) / 64)} BEAT` : `-${fmtTime(rem)}`}</text>
        {mode2 === 0 && <g>
          <path d={`M${cx - 28} ${cy + 5.2}H${cx + 28}`} stroke="#5a5a5a" strokeWidth={0.3} />
          {[-4, 0, 4, 8, 12, 16].map((b) => { const x = cx - 24 + ((b + 4) / 20) * 48; return <text key={b} x={x} y={cy + 8.4} fontSize={1.9} fill="#bdbdbd" textAnchor="middle">{b}</text>; })}
          <rect x={cx + 0.5} y={cy - 2.9} width={22} height={1.2} rx={0.6} fill="#3a3a3a" /><rect x={cx + 0.5} y={cy - 2.9} width={22 * frac} height={1.2} rx={0.6} fill="#e8e8e8" />
        </g>}
        {has && det?.waveform ? null : <text x={cx - 14} y={cy + 1.2} fontSize={2.2} fill="#5a5a5a" textAnchor="middle">{has ? "NO WAVEFORM" : "NO TRACK"}</text>}
        {/* playback position line */}
        <path d={`M${mode2 === 0 ? cx - 14.4 : cx} ${cy - 3.8}v${mode2 === 1 ? 8.6 : 7.6}`} stroke="#ffffff" strokeWidth={0.4} />
      </g>;
    }
    // waveform canvases (Deck Info: cue scope −4…+16 bars; Waveform mode: this deck + deck for mixing)
    const wfs: ReactNode[] = [];
    if (!ms && !padInfo[side] && !browsing && !(link && (link.to === dk || link.from === dk)) && (mode2 === 0 || mode2 === 1) && det?.waveform) {
      if (mode2 === 0) wfs.push(<SScreen key="a" x={cx - 28.5} y={cy - 3.8} w={57} h={7.6}><Waveform wf={det.waveform} height={7.6} resolution={5} cues={det.cues} position={pos} frames={det.frames ?? undefined} view={[pos - 23.5 * fpb, pos + 71.5 * fpb]} label={`Deck ${dk + 1} cue scope`} /></SScreen>);
      else {
        wfs.push(<SScreen key="a" x={cx - 28.5} y={cy - 3.8} w={57} h={4.2}><Waveform wf={det.waveform} height={4.2} resolution={5} cues={det.cues} position={pos} frames={det.frames ?? undefined} view={[pos - span / 2, pos + span / 2]} label={`Deck ${dk + 1} enlarged waveform`} /></SScreen>);
        if (mdet?.waveform && md?.has_track) { const mp = (md.position_s ?? 0) * srOf(mixDk), msp = zoom[side] * srOf(mixDk); wfs.push(<SScreen key="b" x={cx - 28.5} y={cy + 0.6} w={57} h={4.2}><Waveform wf={mdet.waveform} height={4.2} resolution={5} cues={mdet.cues} position={mp} frames={mdet.frames ?? undefined} view={[mp - msp / 2, mp + msp / 2]} label={`Deck ${mixDk + 1} enlarged waveform`} /></SScreen>); }
      }
    }
    return (
      <g style={{ pointerEvents: "none" }} aria-label={`Deck ${dk + 1} on jog display`}>
        {ring}
        {wfs}
        {body}
        <circle cx={cx} cy={cy} r={30.6} fill="none" stroke="#000" strokeWidth={0.8} />
      </g>
    );
  }

  // ---- mixer section ---------------------------------------------------------------------------------------
  const peak = (c: number) => t?.decks?.[c]?.peak ?? 0;
  const mp = t?.master_peak ?? [0, 0];
  const clip = Math.max(mp[0], mp[1]) > 0.98;
  const knob = { tick: "none", skirt: "#0b0b0b", face: "url(#flx-knob)", capFill: "url(#flx-cap)", pointer: "#f2f2f2", labelSize: 2.4, ring: "#1a1a1a" } as const;
  const setColor = (c: number, x: number) => { setColorKnob((k) => upd(k, c, x)); if (scfx != null && SCFX[scfx].t != null) set("color", c, x); };
  const pickScfx = (i: number) => {
    const s = SCFX[i];
    if (s.t == null) return;
    if (scfx === i) { setScfx(null); for (let c = 0; c < 4; c++) set("color", c, 0); return; }
    setScfx(i); set("color_fx", 0, s.t); for (let c = 0; c < 4; c++) set("color", c, colorKnob[c]);
  };
  const faderChange = (c: number, x: number) => {
    const prev = prevFader.current[c]; prevFader.current[c] = x;
    set("fader", c, x);
    const d = D(c);
    if (!anyShift || !d?.has_track) return;
    // Channel Fader Start / Back Cue with SHIFT held
    if (prev <= 0.001 && x > 0.001 && !d.playing) { tr(c, { action: "seek", frame: d.cue_s * srOf(c) }); tr(c, { action: "play", quantize: false }); }
    if (x <= 0.001 && prev > 0.001 && d.playing) { tr(c, { action: "pause" }); tr(c, { action: "seek", frame: d.cue_s * srOf(c) }); }
  };
  const xfChange = (x: number) => {
    const prev = prevXf.current; prevXf.current = x;
    set("xf_pos", 0, x);
    if (!anyShift) return;
    for (let c = 0; c < n; c++) {
      const a = Math.round(v("xf_assign", c, 0)), d = D(c);
      if (!d?.has_track || a === 0) continue;
      const startB = a === 2 && prev <= -0.99 && x > -0.99, startA = a === 1 && prev >= 0.99 && x < 0.99;
      const backB = a === 2 && x <= -0.99 && prev > -0.99, backA = a === 1 && x >= 0.99 && prev < 0.99;
      if ((startA || startB) && !d.playing) { tr(c, { action: "seek", frame: d.cue_s * srOf(c) }); tr(c, { action: "play", quantize: false }); }
      if ((backA || backB) && d.playing) { tr(c, { action: "pause" }); tr(c, { action: "seek", frame: d.cue_s * srOf(c) }); }
    }
  };
  useEffect(() => { for (let c = 0; c < 4; c++) prevFader.current[c] = v("fader", c, 1); prevXf.current = v("xf_pos", 0, 0); }, []);
  const beatStep = (dir: 1 | -1, e?: React.MouseEvent) => {
    if (anyShift || e?.shiftKey) {
      if (dir < 0) { setTapMode(false); set("beat_fx_bpm", 0, 0); fxTaps.current = []; }
      else {
        setTapMode(true);
        const now = Date.now(), tp = fxTaps.current.filter((x) => now - x < 2000); tp.push(now); fxTaps.current = tp.slice(-8);
        if (tp.length >= 2) set("beat_fx_bpm", 0, Math.max(40, Math.min(300, Math.round((60000 / ((tp[tp.length - 1] - tp[0]) / (tp.length - 1))) * 10) / 10)));
      }
      return;
    }
    const ni = Math.max(0, Math.min(beatList.length - 1, beatIdx + dir));
    setFxBeat((b) => ({ ...b, [fxSel]: ni })); pushFx(fxSel, ni);
  };
  const fxOnOff = (e?: React.MouseEvent) => {
    if (anyShift || e?.shiftKey) {
      if (release) { for (const [k, x] of Object.entries(release)) set(k, 0, x); setRelease(null); }
      else { setRelease({ beat_fx_on: v("beat_fx_on", 0, 0), beat_fx_type: v("beat_fx_type", 0, 1), beat_fx_time: v("beat_fx_time", 0, 1), beat_fx_bands: v("beat_fx_bands", 0, 7) }); set("beat_fx_type", 0, 35); set("beat_fx_time", 0, 1); set("beat_fx_bands", 0, 7); set("beat_fx_on", 0, 1); }   // RELEASE FX = one brake (ONE-SHOT BRAKE 35: VINYL BRAKE 14 is cyclic now)
      setShift([false, false]);
      return;
    }
    if (fxDef.t == null) return;
    if (!fxOn) pushFx(fxSel, beatIdx);
    set("beat_fx_on", 0, fxOn ? 0 : 1);
  };
  const chLabel = CHSEL[chIdx]?.l ?? "MST";
  const meterCols: [string, string, string] = ["#c8e83a", "#ffa21a", "#ff2a2a"];

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(layer[e.clientX < (e.currentTarget as HTMLElement).getBoundingClientRect().left + (e.currentTarget as HTMLElement).clientWidth / 2 ? 0 : 1], id).catch(fail); }}>
      <Unit w={W} h={H} bg={BG + `<defs><radialGradient id="flx-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff5a7a"/><stop offset=".55" stop-color="#b8204a"/><stop offset="1" stop-color="#3a0a1a"/></radialGradient></defs>`} label="DDJ-FLX10 controller" className="lic-unit">
        {deckSection(0)}
        {deckSection(1)}

        {/* MIC section (hardware inputs) */}
        {[48.5, 70.5].map((y, i) => <SKnob key={`mic${i}`} x={266} y={y} r={5.8} aria={`Mic ${i + 1} level`} value={0} min={0} max={1} def={0} disabled title={NA(MIC_WHY)} {...knob} />)}
        {[92.6, 115].map((y, i) => <SKnob key={`miceq${i}`} x={266} y={y} r={5.8} aria={`Mic EQ ${i ? "low" : "hi"}`} value={0.5} min={0} max={1} def={0.5} disabled title={NA(MIC_WHY)} {...knob} />)}
        <rect x={263.8} y={130.4} width={4.4} height={1.3} rx={0.4} fill="#4a0e0e" style={{ pointerEvents: "none" }} />
        <Slide3 x={266} y={146} w={17} h={6.5} pos={0} aria="Mic off / on / talkover" names={["OFF", "ON", "TALKOVER"]} why={MIC_WHY} />
        {/* SOUND COLOR FX */}
        {SCFX.map((s, i) => (
          <SPush key={s.l} x={s.x - 5} y={s.y - 2.8} w={10} h={5.6} rx={0.8} label={s.l} size={1.7} fill="#2a2a2c" ring="#e8e8f0" ringWidth={0.5} textColor="#e8e8f0" color="#e8e8ff" litText="#111"
            aria={`Sound color FX ${s.l}`} lit={scfx === i} blink={scfx === i}
            onClick={() => pickScfx(i)} />
        ))}
        {/* SAMPLER / HEADPHONES */}
        <SPush x={257} y={220.5} w={18} h={6} rx={0.8} label="CUE" size={2.6} fill="#2a2414" ring={ORANGE} ringWidth={0.6} textColor={ORANGE} color={ORANGE} aria="Sampler cue" disabled title={NA(SAMPLER_WHY)} />
        <SKnob x={266} y={250.6} r={6} aria="Sampler volume" value={0} min={0} max={1} def={0} disabled title={NA(SAMPLER_WHY)} {...knob} />
        <SKnob x={266} y={296.6} r={6} aria="Headphones mix" value={v("cue_mix", 0, 0.5)} min={0} max={1} def={0.5} onChange={(x) => set("cue_mix", 0, x)} format={(x) => `${Math.round((1 - x) * 100)}% cue / ${Math.round(x * 100)}% master`} {...knob} />
        <SKnob x={266} y={328.6} r={6} aria="Headphones level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} onChange={(x) => set("cue_db", 0, x)} format={dbFmt} {...knob} />

        {/* channel strips (printed 3 1 2 4) */}
        {CX.map((cx, k) => {
          const c = STRIP_CH[k], live = c < n, why = { disabled: true, title: NA("channel not in use") };
          const fxLit = live && ((fxTarget & (1 << c)) !== 0 || fxTarget === 64);
          return (
            <g key={`ch${c}`}>
              <Slide3 x={cx} y={33.6} w={17} h={7} pos={0} aria={`Channel ${c + 1} input`} names={["A (computer A)", k === 0 || k === 3 ? "PHONO/LINE" : "LINE", "B (computer B)"]} why={INPUT_WHY} />
              <SKnob x={cx} y={55} r={7.3} aria={`Channel ${c + 1} trim`} value={db2c(v("trim", c, 0), -24, 9)} min={-1} max={1} def={0} format={(p) => (p <= -0.999 ? "−∞ dB (off)" : dbFmt(c2db(p, -24, 9)))} {...knob} {...(live ? { onChange: (p: number) => set("trim", c, c2db(p, -24, 9)) } : why)} />
              <SMeter x={cx - 14} y={66.6} w={2} h={67} n={15} peak={live ? peak(c) : 0} label={`Channel ${c + 1} level`} off="#202020" colors={meterCols} />
              {profile.bands.slice(0, 3).map((b, i) => {
                const y = [85, 115.5, 145.5][i], lo = b.kill ? -26 : b.min, hi = b.max;
                const val = v(b.control, c, 0), pv = b.kill && val <= -26 ? -1 : db2c(val, lo, hi);
                return <SKnob key={b.control} x={cx} y={y} r={7.3} aria={`Channel ${c + 1} ${["hi", "mid", "low"][i]} (${b.label})`} value={pv} min={-1} max={1} def={0}
                  format={(p) => (b.kill && p <= -0.995 ? "kill" : dbFmt(c2db(p, lo, hi)))} {...knob}
                  {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= -0.995 ? -80 : c2db(p, lo, hi)) } : why)} />;
              })}
              <SKnob x={cx} y={181} r={6.4} aria={`Channel ${c + 1} color`} value={colorKnob[c]} min={-1} max={1} def={0} {...knob}
                format={(x) => (Math.abs(x) < 0.02 ? "centre" : `${x < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(x) * 100)}%${scfx == null ? " (no SOUND COLOR FX selected)" : ""}`)}
                {...(live ? { onChange: (x: number) => setColor(c, Math.abs(x) < 0.02 ? 0 : x) } : why)} />
              <SPush x={cx - 8.5} y={220.5} w={17} h={6} rx={0.8} label="CUE" size={2.6} fill="#2a2414" ring={ORANGE} ringWidth={0.6} textColor={ORANGE} color={ORANGE} litText="#1a1000"
                aria={`Channel ${c + 1} cue (SHIFT: part ISO)`} lit={v("cue", c, 0) > 0.5}
                {...(live ? { onClick: (e: React.MouseEvent) => { if (anyShift || e.shiftKey) { setShift([false, false]); notify?.(NA(PART_WHY), "warn"); return; } set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1); } } : why)} />
              <rect x={cx - 9.5} y={237.8} width={3.2} height={1.6} rx={0.4} fill={fxLit ? "#2a6aff" : "#0a1a3a"} style={{ pointerEvents: "none" }}>{fxLit && fxOn && <animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" />}</rect>
              <SFader x={cx - 1} y={258} w={2} h={44.5} aria={`Channel ${c + 1} fader`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={21} caph={8.5} capFill="url(#flx-fcap)" capLine="#ffffff" slotFill="#000" tickSide="none"
                {...(live ? { onChange: (x: number) => faderChange(c, x) } : {})} />
              <Slide3 x={cx} y={329.3} w={16} h={8} pos={[1, 0, 2].indexOf(Math.round(v("xf_assign", c, 0)))} aria={`Channel ${c + 1} crossfader assign`} names={["A", "THRU", "B"]}
                {...(live ? { onPick: (p: number) => set("xf_assign", c, [1, 0, 2][p]) } : { why: "channel not in use" })} />
            </g>
          );
        })}
        <SFader x={336} y={369} w={44} h={2} horizontal aria="Crossfader" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} onChange={xfChange} capw={8} caph={19} capFill="url(#flx-fcap)" capLine="#ffffff" slotFill="#000" tickSide="none" />

        {/* master section */}
        <SKnob x={452} y={23.6} r={7.3} aria="Master level" value={db2m(v("master_db", 0, 0))} min={0} max={1} def={0.72} onChange={(p) => set("master_db", 0, m2db(p))} format={(p) => dbFmt(m2db(p))} {...knob} />
        <SKnob x={452} y={49.2} r={7.3} aria="Booth level" value={db2b(v("booth_db", 0, -60))} min={0} max={1} def={0} onChange={(p) => set("booth_db", 0, b2db(p))} format={(p) => dbFmt(b2db(p))} {...knob}
          title={`Booth level: ${dbFmt(v("booth_db", 0, -60))}. Booth output: interface outputs 5/6`} />
        {clip && <text x={452} y={65.3} fontSize={2.1} fontWeight={700} fill="#ff6a5a" textAnchor="middle" style={{ pointerEvents: "none" }}>CLIP<animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" /></text>}
        <SMeter x={442.6} y={67.6} w={2} h={67} n={15} peak={mp[0]} label="Master level L" off="#202020" colors={meterCols} />
        <SMeter x={459.6} y={67.6} w={2} h={67} n={15} peak={mp[1]} label="Master level R" off="#202020" colors={meterCols} />
        <SPush x={443} y={145.6} w={19} h={6} rx={0.8} label="CUE" size={2.6} fill="#2a2414" ring={ORANGE} ringWidth={0.6} textColor={ORANGE} color={ORANGE} litText="#1a1000"
          aria="Master cue" lit={v("master_cue", 0, 0) > 0.5} onClick={() => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1)} />
        {/* FX PART SELECT (stems) */}
        {([["VOCAL", "#15ab92", -38, 38], ["INST", "#d84a66", 102, 158], ["DRUMS", "#1c98ca", 202, 258]] as [string, string, number, number][]).map(([l, c, a0, a1]) => {
          const P = (a: number, r: number): [number, number] => [452.5 + r * Math.sin((a * Math.PI) / 180), 183 - r * Math.cos((a * Math.PI) / 180)];
          const am = (a0 + a1) / 2, [tx0, ty0] = P(am, 12.7), flip = am > 90 && am < 270;
          return <g key={l} role="button" aria-label={`FX part select ${l.toLowerCase()}`} aria-disabled>
            <title>{NA(PART_WHY)}</title>
            <path d={`M${P(a0, 15).join(" ")}A15 15 0 0 1 ${P(a1, 15).join(" ")}L${P(a1, 10.4).join(" ")}A10.4 10.4 0 0 0 ${P(a0, 10.4).join(" ")}Z`} fill={c} opacity={0.85} />
            <text x={tx0} y={ty0 + 0.7} fontSize={2} fontWeight={700} fill="#f2f2f2" textAnchor="middle" transform={`rotate(${flip ? am - 180 : am} ${tx0} ${ty0})`}>{l}</text>
          </g>;
        })}
        {/* BEAT FX */}
        <rect x={435} y={221.6} width={34} height={16.6} rx={0.8} fill="#0d0a12" stroke="#2a2a2a" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
        <g style={{ pointerEvents: "none" }} aria-label="Effects section display">
          <text x={452} y={228} fontSize={fxDef.name.length > 9 ? 2.9 : 3.6} fontWeight={600} fill={fxDef.t == null ? "#ff6a5a" : "#f2f2f2"} textAnchor="middle">{release ? "RELEASE FX" : fxDef.name}</text>
          <rect x={436.4} y={230.2} width={4.6} height={2} rx={0.3} fill="#e8e8e8" /><text x={438.7} y={231.7} fontSize={1.5} fontWeight={800} fill="#111" textAnchor="middle">{tapMode ? "TAP" : "AUTO"}</text>
          <text x={438.7} y={236.4} fontSize={2.6} fill="#e8e8e8" textAnchor="middle">{fxBpm.toFixed(0)}</text>
          <text x={452.5} y={236} fontSize={fxDef.t == null ? 2 : 4} fill="#f2f2f2" textAnchor="middle">{fxDef.t == null ? "NOT AVAILABLE" : fxDef.size ? `${Math.round(beatList[beatIdx] * 100)}%` : beatTxt(beatList[beatIdx])}</text>
          <text x={466.8} y={235.6} fontSize={2.1} fontWeight={700} fill="#e8e8e8" textAnchor="end">{chLabel === "MST" ? "MST" : `CH ${chLabel}`}</text>
        </g>
        <SPush x={437.5} y={248.2} w={10} h={5.6} rx={0.6} label="◀" size={2.6} fill="#2a2a2c" ring="#8a8a8a" ringWidth={0.5} textColor="#e8e8e8" color="#e8e8e8" aria="Beat FX beat down (SHIFT: AUTO)" onClick={(e) => beatStep(-1, e)} />
        <SPush x={456.5} y={248.2} w={10} h={5.6} rx={0.6} label="▶" size={2.6} fill="#2a2a2c" ring="#8a8a8a" ringWidth={0.5} textColor="#e8e8e8" color="#e8e8e8" aria="Beat FX beat up (SHIFT: TAP)" onClick={(e) => beatStep(1, e)} />
        <Selector x={453} y={276.4} r={5.4} angles={FX_ANG} idx={fxSel} names={FX.map((f) => f.name)} aria="Beat FX select"
          onPick={(i) => { setFxSel(i); setRelease(null); const bi = fxBeat[i] ?? defBeat(FX[i]); if (FX[i].t == null) set("beat_fx_on", 0, 0); else pushFx(i, bi); }} />
        <Selector x={452} y={303.3} r={5.4} angles={CHSEL.map((c) => c.a)} idx={chIdx} names={CHSEL.map((c) => c.l)} aria="Beat FX channel select (SP, MIC: not available)"
          enabled={(i) => CHSEL[i].bit > 0 && (CHSEL[i].bit === 64 || Math.log2(CHSEL[i].bit) < n)} onPick={(i) => set("beat_fx_target", 0, CHSEL[i].bit)} />
        <SKnob x={452} y={331.6} r={6} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5} onChange={(x) => set("beat_fx_depth", 0, x)} format={(x) => (fxDef.t === 28 ? `stretch ×${(1 + 3 * x).toFixed(1)}` : `${Math.round(x * 100)}%`)} {...knob} />
        <SPush cx={452} cy={367.6} r={8.6} label="" fill={fxOn ? "url(#flx-fxon)" : "url(#flx-fxoff)"} ring="#1a1a1a" ringWidth={1} color="url(#flx-fxon)"
          aria={`Beat FX on/off (SHIFT: release FX ${release ? "on" : "off"})`} lit={fxOn} blink={fxOn} onClick={(e) => fxOnOff(e)}
          title={fxDef.t == null ? `${fxDef.name}: ${NA(fxDef.why ?? "")}` : "BEAT FX ON/OFF (flashes while on); SHIFT: Release FX (one 1-beat brake, ONE-SHOT BRAKE) on/off"} />
      </Unit>
    </div>
  );
}
