// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale OPUS-QUAD four-channel all-in-one DJ system
// (two deck sections with DECK 1/3 and 2/4 layers, 10.1" touch screen, deck displays, jog displays, 4-channel mixer).
// Geometry: every position below is measured in pixels on the top-panel drawing of the official instruction manual
// (OPUS-QUAD_DRI1795D, p. 28, rendered at 600 dpi and cropped: body front corners x 20…3140, screen module top y 22,
// mixer front lip y 1690) and converted with X()/Y()/L() to the spec width of 925.7 mm (spec: 925.7 × 499.7 × 142 mm;
// the drawn top view is 494.9 mm deep). Colours sampled from the official top-view product image. No manufacturer or
// third-party logos are drawn. Behaviour follows the same manual (behaviour table: scratchpad/behaviour/lic-opusquad.md).
// Hardware the app does not have (mic inputs, ZONE output, USB media, Master Rec, LINE/PHONO/Bluetooth inputs) is drawn
// but disabled with the reason.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api, errText, fmtTime, type CueInfo, type DeckView, type TrackDetail, type TrackSummary, type TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { dbFmt, NA, type ControllerProps, type S, type V } from "./common";

// --- drawing-pixel → millimetre mapping ------------------------------------------------------------------------------
const K = 925.7 / 3120;
const X = (p: number) => (p - 20) * K;
const Y = (q: number) => (q - 22) * K;
const L = (p: number) => p * K;
const W = 925.7, H = +((1690 - 22) * K).toFixed(1);   // 494.9 mm
const DX = 1871;                                       // right deck section = left deck section + 1871 px
const JX = 644, JY = 1140, JR = 340;                   // left jog centre and outer radius (px)
const CX = [1381, 1514, 1644, 1773];                   // mixer strips, printed 3 1 2 4
const STRIP_CH = [2, 0, 1, 3];
const METER_X = [1328, 1453, 1586, 1719];
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const INK = "#e2e2e2", DIM = "#9a9a9a";
const GOLD = "#f2b452", GOLD_D = "#7a5a2c", GREEN = "#2fe04e", RED = "#ff3b3b", ORANGE = "#ff9a1e";
const BOOTH = "Booth output: interface outputs 5/6";
const MIC_WHY = "microphone inputs (hardware input not available in SUBMOTIF)";
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });

// --- static artwork helpers (drawing-px coordinates) -------------------------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
const tx = (x: number, y: number, s: string, size = 2.4, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y) + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 600}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.35) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.8, sw = 0.4) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.4) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const poly = (pts: [number, number][], fill: string, stroke = "none", sw = 0.4) =>
  `<path d="M${pts.map(([x, y]) => `${f(X(x))} ${f(Y(y))}`).join("L")}Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** Boxed legend (outlined, as printed under QUANTIZE / BEAT LOOP / BEAT JUMP). */
const tag = (x: number, y: number, w: number, s: string, size = 1.8) => box(x - w / 2, y - 8, x + w / 2, y + 8, "none", "#bdbdbd", 0.5, 0.3) + tx(x, y, s, size, { c: "#d8d8d8" });
/** Printed knob scale: 11 dots over ±135°, optional centre line. */
const dots = (x: number, y: number, R: number, top: "dot" | "line" = "dot") => {
  let s = "";
  for (let a = -135; a <= 135; a += 27) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && top === "line") s += `<path d="M${f(X(x))} ${f(Y(y) - L(R) - 0.8)}v1.6" stroke="${INK}" stroke-width=".4"/>`;
    else s += `<circle cx="${f(X(x) + c * L(R))}" cy="${f(Y(y) + q * L(R))}" r=".28" fill="${INK}"/>`;
  }
  return s;
};

const DEFS = `<defs>
<linearGradient id="oq-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e2e2f"/><stop offset=".5" stop-color="#2a2a2b"/><stop offset="1" stop-color="#252526"/></linearGradient>
<linearGradient id="oq-skirt" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1c1c1d"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>
<linearGradient id="oq-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#252526"/><stop offset="1" stop-color="#1f1f20"/></linearGradient>
<linearGradient id="oq-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3b"/><stop offset=".08" stop-color="#303031"/><stop offset="1" stop-color="#29292a"/></linearGradient>
<linearGradient id="oq-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1a1a1b"/><stop offset=".5" stop-color="#0b0b0c"/><stop offset="1" stop-color="#060606"/></linearGradient>
<radialGradient id="oq-kn" cx="40%" cy="32%" r="75%"><stop stop-color="#3c3c3d"/><stop offset=".55" stop-color="#1c1c1d"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient>
<radialGradient id="oq-plat" cx="50%" cy="50%" r="50%"><stop stop-color="#1e1e1f"/><stop offset=".6" stop-color="#242425"/><stop offset=".97" stop-color="#2c2c2d"/><stop offset="1" stop-color="#3a3a3b"/></radialGradient>
<linearGradient id="oq-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="oq-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff7ab8"/><stop offset=".5" stop-color="#c42a62"/><stop offset="1" stop-color="#3a0a22"/></radialGradient>
<linearGradient id="oq-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".3" stop-color="#3a3a3a"/><stop offset=".5" stop-color="#262626"/><stop offset=".7" stop-color="#3a3a3a"/><stop offset="1" stop-color="#1a1a1a"/></linearGradient>
<linearGradient id="oq-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#151515"/><stop offset=".35" stop-color="#3a3a3a"/><stop offset=".48" stop-color="#d8d8d8"/><stop offset=".6" stop-color="#3a3a3a"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="oq-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3c"/><stop offset="1" stop-color="#262627"/></linearGradient>
<linearGradient id="oq-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4b"/><stop offset="1" stop-color="#353536"/></linearGradient>
<linearGradient id="oq-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2a2a2a"/><stop offset=".35" stop-color="#6a6a6a"/><stop offset=".7" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
</defs>`;

function deckArt(k: number): string {
  const o = k ? DX : 0, s: string[] = [];
  const x = (p: number) => p + o;
  // top glass panel with deck display, TRACK SEARCH and DECK keys
  const g0 = k ? 2176 : 330, g1 = k ? 2830 : 984;
  s.push(box(g0, 367, g1, 590, "url(#oq-glass)", "#3a3a3a", 1.2, 0.35));
  s.push(box(x(476), 383, x(809), 576, "#000", "#2a2a2a", 0.8, 0.4));
  s.push(tx(x(370), 509, "TRACK SEARCH", 2.0), tag(x(397), 573, 118, "CUE / LOOP CALL", 1.6));
  s.push(tx(x(875), 413, "DECK", 2.0));
  // left column
  s.push(tx(x(210), 623, "QUANTIZE", 2.0), tag(x(210), 638, 56, "WAKE UP", 1.5), tag(x(210), 699, 40, "CALL", 1.5));
  s.push(tx(x(650), 625, "HOT CUE", 2.1), ln(x(283), 625, x(610), 625, DIM, 0.3), ln(x(690), 625, x(1003), 625, DIM, 0.3));
  s.push(tx(x(210), 730, "BEAT LOOP", 2.0), tag(x(210), 830, 60, "RELOOP", 1.5));
  s.push(tx(x(210), 972, "BEAT JUMP", 2.0), tag(x(208), 1037, 52, "VALUE", 1.5));
  for (const cy of [1340, 1492]) s.push(circ(x(210), cy, 62, "none", "#4a4a4a", 0.35));
  // right column
  s.push(tx(x(1090), 627, "VINYL SPEED", 1.9), dots(x(1090), 670, 34), tx(x(1062), 707, "↶", 2.0), tx(x(1118), 707, "↷", 2.0));
  s.push(tx(x(990), 860, "JOG FEEL", 1.9), dots(x(990), 900, 30), tx(x(966), 938, "LIGHT", 1.4, { c: DIM }), tx(x(1016), 938, "HEAVY", 1.4, { c: DIM }));
  s.push(tx(x(1090), 963, "TEMPO", 2.0), tx(x(1090), 1050, "MASTER", 2.0), tx(x(1090), 1062, "TEMPO", 2.0));
  s.push(tx(x(1013), 1310, "RESET", 1.9));
  s.push(box(x(1050), 1130, x(1135), 1560, "#1a1a1b", "#4a4a4a", 2, 0.4), box(x(1084), 1160, x(1096), 1523, "#050505", "#2a2a2a", 1, 0.3));
  for (let i = 0; i <= 16; i++) { const y = 1168 + i * (347 / 16), lg = i % 4 === 0; s.push(ln(x(lg ? 1060 : 1066), y, x(1076), y, "#8a8a8a", 0.25), ln(x(1104), y, x(lg ? 1120 : 1114), y, "#8a8a8a", 0.25)); }
  s.push(tx(x(1040), 1168, "−", 2.6), tx(x(1040), 1515, "+", 2.6));
  // jog recess
  s.push(circ(x(JX), JY, JR + 8, "#161617", "#3a3a3a", 0.4));
  return s.join("");
}

function centreArt(): string {
  const s: string[] = [];
  // screen module
  s.push(box(1000, 22, 2160, 600, "url(#oq-bezel)", "#111", 2.5, 0.5), box(1163, 54, 1989, 590, "#080808", "#3a3a3a", 1.5, 0.4));
  s.push(tx(1094, 300, "-UTILITY", 1.6), tx(1093, 384, "SMOOTH ECHO", 2.0), dots(1093, 420, 34), tx(1070, 459, "−∞", 1.8), tx(1118, 459, "0", 1.8), tx(1094, 545, "-SETTING", 1.6));
  s.push(tx(2040, 229, "BACK", 1.9), tx(2113, 229, "TAG TRACK", 1.7));
  s.push(circ(2078, 347, 84, "none", "#4a4a4a", 0.35), tx(2078, 256, "▲", 1.6, { c: DIM }), tx(2078, 437, "▼", 1.6, { c: DIM }), tx(1987, 347, "◀", 1.6, { c: DIM }), tx(2169, 347, "▶", 1.6, { c: DIM }));
  s.push(tx(2078, 484, "LOAD", 2.0), tx(2078, 545, "━ INST.DOUBLES", 1.6));
  // mixer panel
  s.push(box(1160, 600, 2000, 1648, "url(#oq-mix)", "#151515", 0.6, 0.4), ln(1160, 600, 1160, 1648, "#0c0c0c", 0.5), ln(2000, 600, 2000, 1648, "#0c0c0c", 0.5));
  // MIC 1
  s.push(tx(1241, 622, "MIC 1", 2.0), tx(1241, 634, "LEVEL", 1.8), dots(1241, 666, 28), tx(1222, 696, "−∞", 1.5), tx(1262, 696, "0", 1.5));
  ([["HI", 721, 740], ["MID", 777, 810], ["LOW", 844, 878]] as [string, number, number][]).forEach(([lb, ly, y]) => s.push(tx(1241, ly, lb, 1.8), dots(1241, y, 28, "line"), tx(1219, y + 23, "−12", 1.4), tx(1264, y + 23, "+12", 1.4)));
  s.push(tx(1222, 927, "OFF", 1.5), tx(1244, 927, "ON", 1.5), tx(1266, 927, "TALKOVER", 1.3, { a: "start" }));
  // channel strips
  CX.forEach((cx, i) => {
    s.push(tx(cx, 629, "TRIM", 1.9), dots(cx, 665, 29), tx(cx - 22, 699, "−∞", 1.5), tx(cx + 22, 699, "+9", 1.5));
    ([["HI", 711, 754], ["MID", 804, 847], ["LOW", 899, 940]] as [string, number, number][]).forEach(([lb, ly, y]) => s.push(tx(cx, ly, lb, 1.9), dots(cx, y, 31, "line"), tx(cx - 22, y + 38, "−26", 1.4), tx(cx + 22, y + 38, "+6", 1.4)));
    s.push(`<path d="M${f(X(cx) + Math.cos(rad(-140)) * L(40))} ${f(Y(1057) + Math.sin(rad(-140)) * L(40))}A${f(L(40))} ${f(L(40))} 0 1 1 ${f(X(cx) + Math.cos(rad(140)) * L(40))} ${f(Y(1057) + Math.sin(rad(140)) * L(40))}" stroke="#cfcfcf" stroke-width=".55" fill="none"/>`);
    s.push(tx(cx - 30, 1098, "LOW", 1.5), tx(cx + 32, 1098, "HI", 1.5));
    s.push(tx(cx, 1192, String(STRIP_CH[i] + 1), 3.2, { w: 700 }));
    s.push(box(cx - 4, 1229, cx + 4, 1392, "#000", "#2c2c2c", 0.6, 0.3));
    s.push(box(METER_X[i] - 5, 719, METER_X[i] + 5, 978, "#0a0a0a", "#2a2a2a", 0.4, 0.3));
  });
  for (const mx of [1449, 1579, 1709]) for (let j = 0; j <= 10; j++) s.push(circ(mx, 1245 + j * 14.5, j % 5 === 0 ? 2.6 : 1.5, "#cfcfcf"));
  s.push(tx(1580, 1005, "SOUND COLOR FX", 2.0));
  ([["0", 1388], ["0", 1517], ["0", 1650]] as [string, number][]).forEach(([t0, x0]) => s.push(tx(x0 - 57, 826, t0, 1.4, { c: DIM })));
  // master
  s.push(tx(1912, 629, "MASTER", 1.9), dots(1912, 665, 29), tx(1890, 699, "−∞", 1.5), tx(1938, 699, "+5", 1.5), tx(1949, 637, "0 dB", 1.3));
  s.push(box(1882, 731, 1892, 970, "#0a0a0a", "#2a2a2a", 0.4, 0.3), box(1936, 731, 1946, 970, "#0a0a0a", "#2a2a2a", 0.4, 0.3));
  ["9", "6", "3", "0", "−3", "−6", "−9", "−12", "−15", "−18", "−24"].forEach((lb, i) => s.push(tx(1914, 740 + i * 21.8, lb, 1.3, { c: "#cfcfcf" })));
  // sound colour FX / headphones
  s.push(tx(1242, 1192, "PARAMETER", 1.9), dots(1242, 1234, 31, "line"), tx(1222, 1266, "MIN", 1.3), tx(1262, 1266, "MAX", 1.3));
  s.push(tx(1242, 1310, "🎧 MIX", 1.9), dots(1242, 1348, 31, "line"), tx(1220, 1391, "CUE", 1.4), tx(1266, 1391, "MASTER", 1.4));
  s.push(tx(1242, 1409, "🎧 LEVEL", 1.9), dots(1242, 1453, 31), tx(1220, 1485, "−∞", 1.5), tx(1264, 1485, "0", 1.5));
  // beat FX
  s.push(tx(1913, 1007, "BEAT FX", 2.1), tx(1913, 1024, "FX SELECT", 1.8), tag(1913, 1181, 34, "AUTO", 1.4), ln(1905, 1214, 1921, 1214, INK, 0.3));
  s.push(tx(1913, 1259, "TIME", 1.9), tx(1913, 1371, "LEVEL/DEPTH", 1.8), dots(1913, 1414, 31, "line"), tx(1888, 1451, "MIN", 1.3), tx(1940, 1451, "MAX", 1.3), tx(1913, 1474, "ON/OFF", 1.8));
  // crossfader
  s.push(tx(1447, 1522, "A", 2.4), tx(1709, 1522, "B", 2.4), box(1495, 1516, 1661, 1526, "#000", "#3a3a3a", 1, 0.3));
  for (const xx of [1505, 1578, 1651]) s.push(ln(xx, 1480, xx, 1562, "#cfcfcf", xx === 1578 ? 0.4 : 0.3));
  s.push(tx(1578, 1612, "OPUS-QUAD", 2.4, { c: "#bdbdbd", w: 500, ls: 0.6 }));
  // ZONE / BOOTH (left wing) and USB (right wing)
  s.push(tx(208, 348, "ZONE", 2.0), dots(208, 390, 32), tx(180, 425, "−∞", 1.5), tx(240, 425, "+5 dB", 1.3), circ(244, 364, 3, INK), tx(256, 362, "0 dB", 1.3, { a: "start" }));
  s.push(tx(208, 466, "BOOTH", 2.0), dots(208, 503, 32), tx(180, 540, "−∞", 1.5), tx(236, 540, "0", 1.5));
  for (const [cx, nn] of [[2870, 1], [2960, 2]] as [number, number][]) {
    s.push(tx(cx, 305, `USB ${nn}`, 1.8), box(cx - 33, 322, cx + 33, 378, "#050505", "#5a5a5a", 0.8, 0.4), box(cx - 24, 330, cx + 24, 352, "#1a1a1b", "#000", 0.4, 0.3), tx(cx, 393, "5 V ⎓ 1 A", 1.3, { c: DIM }));
  }
  return s.join("");
}

function buildBg(): string {
  const s: string[] = [DEFS];
  s.push(poly([[20, 1600], [1160, 1648], [2000, 1648], [3140, 1600], [3140, 1614], [2000, 1690], [1160, 1690], [20, 1614]], "url(#oq-skirt)", "#050505", 0.4));
  s.push(poly([[126, 266], [3034, 266], [3040, 270], [3140, 1600], [2000, 1648], [1160, 1648], [20, 1600], [120, 270]], "url(#oq-body)", "#0a0a0a", 0.5));
  s.push(poly([[126, 266], [3034, 266], [3040, 270], [3140, 1600], [2000, 1648], [1160, 1648], [20, 1600], [120, 270]], "url(#oq-sheen)"));
  s.push(deckArt(0), deckArt(1), centreArt());
  return s.join("");
}
const BG = buildBg();

// --- live control helpers --------------------------------------------------------------------------------------------
type KnobP = { x: number; y: number; r: number; gold?: boolean; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string; centre?: number };
/** Knob at drawing-px (x, y): black knurled rubber with a white pointer line (as photographed); `gold` = COLOR knob cap ring. */
function Kn({ x, y, r, gold, centre, ...p }: KnobP) {
  let q: Omit<KnobP, "x" | "y" | "r" | "gold" | "centre"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? (v - c) / (c - lo) : (v - c) / (hi - c));
    const inv = (u: number) => (u < 0 ? c + u * (c - lo) : c + u * (hi - c));
    q = { ...p, value: m(p.value), min: m(p.min), max: 1, def: m(p.def), floor: p.floor != null ? -1 : undefined, format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  const R = L(r);
  return (
    <>
      <SKnob x={X(x)} y={Y(y)} r={R} {...q} tick="none" skirt="#0a0a0a" ring="#1a1a1a" face="url(#oq-kn)" capFill={gold ? "#151515" : "url(#oq-kn)"} capScale={gold ? 1.05 : 0.02} pointer="#f2f2f2" />
      {gold && <circle cx={X(x)} cy={Y(y)} r={R * 0.42} fill="none" stroke={GOLD} strokeWidth={R * 0.12} style={{ pointerEvents: "none" }} />}
      <circle cx={X(x)} cy={Y(y)} r={R * 0.86} fill="none" stroke="#000" strokeWidth={R * 0.14} strokeDasharray={`${f((2 * Math.PI * R * 0.86) / 36)} ${f((2 * Math.PI * R * 0.86) / 36)}`}
        opacity={0.5} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Endless rotary encoder (drawing px) with optional push: drag / wheel / arrows turn, click or Enter presses, hold ≥ 0.8 s. */
function Enc({ x, y, r, aria, onTurn, onPress, onHold, ring, text, title }: { x: number; y: number; r: number; aria: string; onTurn: (d: number) => void; onPress?: () => void; onHold?: () => void;
  ring?: string; text?: string; title?: string }) {
  const cx = X(x), cy = Y(y), R = L(r);
  const st = useRef<{ y: number; acc: number; moved: boolean; timer: number | null; held: boolean } | null>(null);
  const [ang, setAng] = useState(0);
  const turn = (d: number) => { setAng((a) => a + d * 15); onTurn(d); };
  const end = () => {
    const s = st.current;
    if (!s) return;
    if (s.timer) window.clearTimeout(s.timer);
    if (!s.moved && !s.held) onPress?.();
    st.current = null;
  };
  return (
    <g className="s-knob" role="slider" tabIndex={0} aria-label={aria} aria-valuetext={text ?? "endless encoder"} style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => {
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ }
        const s = { y: e.clientY, acc: 0, moved: false, timer: null as number | null, held: false };
        if (onHold) s.timer = window.setTimeout(() => { if (!s.moved) { s.held = true; onHold(); } }, 800);
        st.current = s;
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        const d = (s.y - e.clientY) / 10 - s.acc;
        if (Math.abs(d) >= 1) { const n = Math.trunc(d); s.acc += n; s.moved = true; turn(n); }
      }}
      onPointerUp={end} onPointerCancel={end}
      onWheel={(e) => { turn(e.deltaY > 0 ? -1 : 1); }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { turn(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && (onPress || onHold)) { (e.shiftKey && onHold ? onHold : onPress ?? (() => {}))(); e.preventDefault(); }
      }}>
      <title>{title ?? `${aria}: turn${onPress ? ", press" : ""}${onHold ? ", press and hold (Shift+Enter)" : ""}`}</title>
      <circle cx={cx} cy={cy} r={R} fill="#0a0a0a" stroke={ring ?? "#1a1a1a"} strokeWidth={ring ? R * 0.16 : 0.4} />
      <circle cx={cx} cy={cy} r={R * (ring ? 0.8 : 0.9)} fill="url(#oq-kn)" />
      <g transform={`rotate(${ang} ${cx} ${cy})`}>
        {Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12; return <path key={i} d={`M${cx + Math.cos(a) * R * 0.6} ${cy + Math.sin(a) * R * 0.6}L${cx + Math.cos(a) * R * 0.78} ${cy + Math.sin(a) * R * 0.78}`} stroke="#3a3a3a" strokeWidth={0.35} />; })}
      </g>
      <circle cx={cx} cy={cy} r={R * 0.5} fill="#121212" stroke="#2a2a2a" strokeWidth={0.3} />
    </g>
  );
}
/** Slide switch (drawing px). */
function Slide({ x0, y0, x1, y1, labels, value, aria, title }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; value: number; aria: string; title: string }) {
  const x = X(x0), y = Y(y0), w = L(x1 - x0), h = L(y1 - y0), n = labels.length, lw = w / n;
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled className="dead">
      <title>{title}</title>
      <rect x={x} y={y} width={w} height={h} rx={0.8} fill="#050505" stroke="#5a5a5a" strokeWidth={0.4} />
      <rect x={x + value * lw + 0.4} y={y + 0.4} width={lw - 0.8} height={h - 0.8} rx={0.4} fill="url(#oq-lever)" />
      {labels.map((lb, k) => <rect key={k} role="radio" aria-checked={k === value} aria-label={`${aria}: ${lb}`} aria-disabled x={x + k * lw} y={y} width={lw} height={h} fill="transparent" style={{ cursor: "not-allowed" }} />)}
    </g>
  );
}
const Led = ({ x, y, r, on, color, off, title, blink }: { x: number; y: number; r: number; on?: boolean; color: string; off: string; title: string; blink?: boolean }) => (
  <circle cx={X(x)} cy={Y(y)} r={L(r)} fill={on ? color : off} role="img" aria-label={title}>
    <title>{title}</title>
    {on && blink && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur="0.8s" repeatCount="indefinite" />}
  </circle>
);

// --- tables from the instruction manual -----------------------------------------------------------------------------
const BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const RANGES = [6, 10, 16, 100];
const RANGE_STEP: Record<number, number> = { 6: 0.02, 10: 0.05, 16: 0.05, 100: 0.5 };
const bt = (b: number) => (b < 1 ? `1/${Math.round(1 / Math.abs(b))}` : `${Math.abs(b)}`);
type FxUnit = "beat" | "rev" | "pitch";
/** Beat FX (FX SELECT order, manual p. 111–115): [engine type, name, TIME ms range, unit]. SLIP ROLL uses the engine's ROLL. */
const SEL: [number, string, number, number, FxUnit][] = [
  [0, "DELAY", 1, 4000, "beat"], [1, "ECHO", 1, 4000, "beat"], [2, "PING PONG", 10, 4000, "beat"], [3, "SPIRAL", 10, 4000, "beat"],
  [4, "REVERB", 1, 100, "rev"], [10, "TRANS", 10, 16000, "beat"], [8, "FILTER", 10, 32000, "beat"], [6, "FLANGER", 10, 32000, "beat"],
  [7, "PHASER", 10, 32000, "beat"], [13, "PITCH", -50, 100, "pitch"], [11, "SLIP ROLL", 10, 4000, "beat"], [11, "ROLL", 10, 4000, "beat"],
  [14, "VINYL BRAKE", 10, 4000, "beat"], [15, "HELIX", 10, 4000, "beat"],
];
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_LONG = [...B_STD, 32, 64];
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
const fbt = (b: number) => (Math.abs(b - 0.75) < 1e-6 ? "3/4" : bt(b));
/** Beat FX channel selector (mixer information display) → engine target bits. */
const CHS: [string, number | null][] = [["MIC", null], ["CH 1", 1], ["CH 2", 2], ["CH 3", 4], ["CH 4", 8], ["MASTER", 64]];
const SCFX: [string, number, number, number][] = [["SPACE", 4, 1219, 1031], ["DUB ECHO", 5, 1276, 1031], ["CRUSH", 1, 1219, 1093], ["SWEEP", 3, 1276, 1093], ["NOISE", 2, 1219, 1156], ["FILTER", 0, 1276, 1156]];
const DECK_COLS: [string, string][] = [["ORANGE", GOLD], ["WHITE", "#f2f2f2"], ["RED", "#ff3a3a"], ["BLUE", "#3a8bff"], ["GREEN", "#2fe04e"], ["PINK", "#ff5ab8"], ["AQUA", "#3ae0e0"]];
const SE_TRIG = ["HOT CUE", "CUE", "PAUSE", "LOAD", "CHANNEL FADER", "CROSSFADER"] as const;
type SeTrig = typeof SE_TRIG[number];

type Cfg = { remain: boolean; autoCue: boolean; loadLock: boolean; qBeat: number; hcColor: boolean; overwrite: boolean; playMode: "CONTINUE" | "SINGLE";
  onAir: boolean; vsaMode: "TOUCH&RELEASE" | "TOUCH" | "RELEASE"; quantFx: boolean; hold: boolean; lcd: number; deckLcd: number; ringBright: number; ringInd: boolean;
  wfLeft: boolean; phrase: boolean; four: boolean; deckCol: number[]; wfCol: "BLUE" | "RGB" | "3BAND" };
const CFG0: Cfg = { remain: true, autoCue: false, loadLock: false, qBeat: 1, hcColor: false, overwrite: false, playMode: "SINGLE", onAir: true, vsaMode: "TOUCH", quantFx: false,
  hold: false, lcd: 3, deckLcd: 3, ringBright: 2, ringInd: true, wfLeft: true, phrase: true, four: false, deckCol: [0, 0, 1, 1], wfCol: "3BAND" };
type DeckUi = { quant: boolean; vinyl: boolean; range: number; jogW: number; vspeed: number; reset: boolean; held: number; loopB: number; jumpB: number; ks: boolean };
const UI0: DeckUi = { quant: true, vinyl: true, range: 10, jogW: 0.5, vspeed: 0.5, reset: false, held: 0, loopB: 4, jumpB: 4, ks: false };
type Dbl = { asset: string; p0: number; t0: number; r: number };
type Pend = { play: (string | null)[]; dbl: (Dbl | null)[] };
/** VINYL SPEED knob (0 = fully counter-clockwise = fast … 1 = slow) → stop / start time in seconds. */
const vsTime = (u: number) => +(0.05 + 2.95 * u * u).toFixed(2);
/** First audible bin of the analysed peak envelope — Auto Cue sets the cue just before it. */
const firstSound = (det: TrackDetail | null) => {
  const w = det?.waveform;
  if (!w) return 0;
  try { const b = atob(w.peak); for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > 4) return Math.max(0, i - 1) * w.frames_per_bin; } catch { /* */ }
  return 0;
};
/** Camelot → [number, letter]; letter A = minor, B = major. */
const cam = (s: string | null | undefined): [number, string] | null => { const m = /^(\d{1,2})([AB])$/i.exec(s ?? ""); return m ? [Number(m[1]), m[2].toUpperCase()] : null; };
const camRel = (a: string | null | undefined, b: string | null | undefined) => {
  const m = cam(a), q = cam(b);
  if (!m || !q) return false;
  const dn = Math.abs(m[0] - q[0]);
  return (m[1] === q[1] && (dn === 0 || dn === 1 || dn === 11)) || m[0] === q[0];
};
/** KEY SYNC (manual p. 89): the semitone shift with the least change that brings this key to the master's key, its dominant,
 *  subdominant, relative, or the relative of the dominant / subdominant. Moving one step on the Camelot wheel = 7 semitones. */
const keySyncShift = (mine: string | null | undefined, master: string | null | undefined): number | null => {
  const a = cam(mine), m = cam(master);
  if (!a || !m) return null;
  let best: number | null = null;
  for (const dn of [0, 1, -1]) {
    let s = ((7 * (m[0] + dn - a[0])) % 12 + 12) % 12;
    if (s > 6) s -= 12;
    if (best == null || Math.abs(s) < Math.abs(best)) best = s;
  }
  return best;
};

function useDetails(ids: (string | null | undefined)[]): [(TrackDetail | null)[], (k: number) => void] {
  const [dets, setDets] = useState<(TrackDetail | null)[]>([null, null, null, null]);
  const load = (k: number) => {
    const id = ids[k];
    if (!id) { setDets((x) => x.map((y, i) => (i === k ? null : y))); return; }
    api.trackDetail(id).then((r) => setDets((x) => x.map((y, i) => (i === k ? r ?? null : y)))).catch(() => setDets((x) => x.map((y, i) => (i === k ? null : y))));
  };
  const key = ids.map((x) => x ?? "").join("|");
  const prev = useRef<string[]>(["", "", "", ""]);
  useEffect(() => { ids.forEach((id, k) => { if ((id ?? "") !== prev.current[k]) { prev.current[k] = id ?? ""; load(k); } }); }, [key]);
  return [dets, load];
}

// ACTIVE LOOP (rekordbox): a memory / hot loop flagged "active" engages by itself when playback reaches it. The flag
// is set on the library side (this player only reads it): `cues[i].active` in the track detail (written with api.setCueActive).
// Older builds kept the flags in localStorage (`activeloops.<asset>`): migrated once when the track detail loads (ids that
// are still saved loops get the library flag, then the key is removed). A change is announced with the window event
// ACTIVE_EVT (detail = asset id) so every unit showing that track reloads its detail.
const ACTIVE_EVT = "submotif:active-loops";
const legacyActiveKey = (asset: string) => `activeloops.${asset}`;
async function migrateActiveLoops(det: TrackDetail): Promise<boolean> {
  const asset = det.summary?.id;
  if (!asset) return false;
  let raw: string | null = null;
  try { raw = localStorage.getItem(legacyActiveKey(asset)); } catch { return false; }
  if (raw == null) return false;
  let ids: string[] = [];
  try { const j = JSON.parse(raw); if (Array.isArray(j)) ids = j.filter((x): x is string => typeof x === "string"); } catch { /* unreadable: dropped */ }
  const loops = new Set((det.cues ?? []).filter((c) => c.loop_end_frame != null && !c.active).map((c) => c.id));
  let changed = false;
  for (const id of ids) if (loops.has(id)) { try { await api.setCueActive(id, true); changed = true; } catch { /* no longer a saved loop */ } }
  try { localStorage.removeItem(legacyActiveKey(asset)); } catch { /* storage unavailable */ }
  return changed;
}
/** Ids of the loaded track's active loops (library flag); runs the one-time migration and reloads the detail when a flag
 *  of this track changes (ACTIVE_EVT). */
function useActiveIds(det: TrackDetail | null, reload: () => void): Set<string> {
  const rl = useRef(reload);
  rl.current = reload;
  const asset = det?.summary?.id ?? null;
  useEffect(() => {
    if (det) migrateActiveLoops(det).then((c) => { if (c) window.dispatchEvent(new CustomEvent(ACTIVE_EVT, { detail: det.summary.id })); });
  }, [det]);
  useEffect(() => {
    if (!asset) return;
    const on = (e: Event) => { if ((e as CustomEvent).detail === asset) rl.current(); };
    window.addEventListener(ACTIVE_EVT, on);
    return () => window.removeEventListener(ACTIVE_EVT, on);
  }, [asset]);
  return new Set((det?.cues ?? []).filter((c) => c.active && c.loop_end_frame != null).map((c) => c.id));
}
/** Arms (transport `loop_arm`) the first active loop ahead of the playhead — on load and after each one engages / exits;
 *  the engine engages it sample-accurately when forward playback reaches its start. */
function useActiveLoopArm(d: DeckView | null | undefined, loops: { start: number; end: number }[], send: (c: TransportCmd) => void) {
  const armed = useRef({ key: "", start: 0, end: 0 });
  const pos = d?.position_frames ?? 0;
  const next = d?.has_track ? loops.filter((l) => l.end > l.start + 16 && l.start > pos + 1).sort((a, b) => a.start - b.start)[0] : undefined;
  const key = next ? `${d?.asset_id}:${Math.round(next.start)}:${Math.round(next.end)}` : "";
  useEffect(() => {
    if (!d?.has_track || d.loop_active) return;
    const a = armed.current;
    if (d.loop_armed && a.key && pos >= a.start && pos < a.end) return;  // reached: the engine engages it on its next tick
    if (key === a.key && (key === "" || d.loop_armed)) return;
    armed.current = next ? { key, start: next.start, end: next.end } : { key: "", start: 0, end: 0 };
    send(next ? { action: "loop_arm", start: next.start, end: next.end } : { action: "loop_arm", start: 0, end: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d?.asset_id, d?.has_track, d?.loop_active, d?.loop_armed]);
}

// --- per-deck background behaviour (runs for all four decks, shown or not) -------------------------------------------------
function DeckBrain({ k, d, tr, detail, reload, cfg, ui, set, pend, trackStep }: { k: number; d?: DeckView; tr: Tr; detail: TrackDetail | null; reload: () => void; cfg: Cfg; ui: DeckUi; set: S;
  pend: { current: Pend }; trackStep: (k: number, dir: 1 | -1, play: boolean) => void }) {
  const autoDone = useRef<string | null>(null);
  const endDone = useRef<string | null>(null);
  const prevAsset = useRef<string | null | undefined>(undefined);
  const sr = detail?.sample_rate ?? 44100;
  // ACTIVE LOOP: the active memory / hot loops of this track; the first one ahead of the playhead is armed in the engine
  const activeIds = useActiveIds(detail, reload);
  useActiveLoopArm(d, (detail?.cues ?? []).filter((c) => activeIds.has(c.id) && c.loop_end_frame != null).map((c) => ({ start: c.frame, end: c.loop_end_frame! })), (c) => tr(k, c));
  // loading a track cancels slip
  useEffect(() => {
    const id = d?.asset_id ?? null;
    if (prevAsset.current !== undefined && prevAsset.current !== id && d?.slip) tr(k, { action: "slip", on: false });
    prevAsset.current = id;
  }, [d?.asset_id]);
  // a newly loaded track: Instant Doubles, Auto Cue, LOAD TO DECK playback
  useEffect(() => {
    if (!detail || !d?.asset_id || detail.summary?.id !== d.asset_id || autoDone.current === d.asset_id) return;
    autoDone.current = d.asset_id;
    const dbl = pend.current.dbl[k];
    if (dbl && dbl.asset === d.asset_id) {
      pend.current.dbl[k] = null;
      tr(k, { action: "seek", frame: (dbl.p0 + ((Date.now() - dbl.t0) / 1000) * dbl.r) * sr });
      tr(k, { action: "sync", on: true });
      if (dbl.r > 0) tr(k, { action: "play", quantize: false });
      return;
    }
    if (cfg.autoCue) { const fr = firstSound(detail); tr(k, { action: "set_cue", frame: fr }); if (!d.playing) tr(k, { action: "seek", frame: fr }); }
    if (pend.current.play[k] === d.asset_id) { pend.current.play[k] = null; tr(k, { action: "play", quantize: false }); }
  }, [detail]);
  // PLAY MODE: CONTINUE loads and plays the next track at the end of a track
  useEffect(() => {
    if (!d?.end_reached || !d.asset_id || endDone.current === d.asset_id) return;
    endDone.current = d.asset_id;
    if (cfg.playMode === "CONTINUE") trackStep(k, 1, true);
  }, [d?.end_reached]);
  // VINYL SPEED knob (Vinyl mode only): stop / start time per [Vinyl Speed Adjust]
  useEffect(() => {
    const tm = ui.vinyl ? vsTime(ui.vspeed) : 0;
    set("vinyl_brake", k, ui.vinyl && cfg.vsaMode !== "RELEASE" ? tm : 0);
    set("vinyl_start", k, ui.vinyl && cfg.vsaMode !== "TOUCH" ? tm : 0);
  }, [ui.vinyl, ui.vspeed, cfg.vsaMode]);
  return null;
}

// --- one deck section (side 0 = DECK 1/3 at x+0, side 1 = DECK 2/4 at x+1871) --------------------------------------------
type DeckProps = { side: number; k: number; layer: number; four: boolean; pickDeck: (k: number) => void; d?: DeckView; tr: Tr; detail: TrackDetail | null; reload: () => void;
  ui: DeckUi; upd: (p: Partial<DeckUi>) => void; cfg: Cfg; v: V; set: S; flash: (k: number, s: string) => void; shift: boolean; setShift: (b: boolean) => void;
  instDoubles: (k: number) => void; trackStep: (k: number, dir: 1 | -1, play: boolean) => void; masterKey: string | null | undefined; echo: (k: number, why: SeTrig) => void;
  deckCol: (k: number) => string; hcCall: boolean; setHcCall: (b: boolean) => void };

function DeckSection({ side, k, four, pickDeck, d, tr, detail, reload, ui, upd, cfg, v, set, flash, shift, setShift, instDoubles, trackStep, masterKey, echo, deckCol, hcCall, setHcCall }: DeckProps) {
  const { notify } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const ox = side ? DX : 0;
  const P = (p: number) => X(p + ox);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [adjust, setAdjust] = useState<{ which: "in" | "out"; at: number } | null>(null);
  const [heldPad, setHeldPad] = useState<number | null>(null);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const [srev, setSrev] = useState(false);
  const downAt = useRef<Record<string, number>>({});
  const lastBack = useRef(0);
  const tsHeld = useRef<{ acc: number } | null>(null);
  const srevOwn = useRef(false);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const HALF = sr / 150;   // ½ frame (1/75 s), the unit's fine-adjust step
  const col = deckCol(k);

  useEffect(() => { setLoopIn(null); setAdjust(null); }, [d?.asset_id]);
  useEffect(() => { if (!adjust) return; const h = window.setTimeout(() => setAdjust(null), 10000 - (Date.now() - adjust.at)); return () => window.clearTimeout(h); }, [adjust]);
  useEffect(() => { if (adjust && !d?.loop_active) setAdjust(null); }, [d?.loop_active]);

  const snap = (fr: number) => {
    if (!ui.quant || !g?.beats?.length) return fr;
    let best = g.beats[0];
    for (const b of g.beats) if (Math.abs(b - fr) < Math.abs(best - fr)) best = b;
    if (cfg.qBeat >= 1) return best;
    const step = fpb * cfg.qBeat;
    return best + Math.round((fr - best) / step) * step;
  };
  const press = (key: string, short: () => void, long?: () => void, ms = 1000) => ({
    onDown: () => { downAt.current[key] = Date.now(); },
    onUp: () => { const t0 = downAt.current[key]; if (!t0) return; delete downAt.current[key]; (long && Date.now() - t0 >= ms ? long : short)(); },
  });
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const mems = cues.filter((c) => c.role === "memory" && c.hotcue_slot == null).sort((a, b) => a.frame - b.frame);
  const loopLen = d && d.loop_end_s > d.loop_start_s ? (d.loop_end_s - d.loop_start_s) * sr : 0;
  const memAt = mems.find((c) => Math.abs(c.frame - pos) <= Math.max(HALF * 2, sr * 0.02));

  // ---- transport handlers
  const callMem = (dir: 1 | -1) => {
    const c = dir > 0 ? mems.find((m) => m.frame > pos + HALF) : [...mems].reverse().find((m) => m.frame < pos - HALF);
    if (!c) { flash(k, dir > 0 ? "NO NEXT CUE/LOOP" : "NO PREVIOUS CUE/LOOP"); return; }
    if (d?.playing) tr(k, { action: "pause" });
    tr(k, { action: "seek", frame: c.frame });
    tr(k, { action: "set_cue", frame: c.frame });
    if (c.loop_end_frame != null) { tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); flash(k, "LOOP CALLED"); } // PLAY starts loop playback
  };
  /** SHIFT + CUE: save the cue point (or the loop); at a saved point in cue standby it deletes it instead. */
  const memory = async () => {
    if (!d?.asset_id) return;
    try {
      if (!d.playing && memAt) { await api.deleteCue(memAt.id); flash(k, "SAVED POINT DELETED"); reload(); return; }
      const lp = d.loop_active && loopLen > 0;   // during a loop the loop (in + out point) is saved
      await api.addMemoryCue(d.asset_id, lp ? d.loop_start_s * sr : d.cue_s * sr, lp ? d.loop_start_s * sr + loopLen : undefined); flash(k, lp ? "LOOP SAVED" : "CUE POINT SAVED"); reload();
    } catch (e) { fail(e); }
  };
  const loopScale = (m: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = loopLen * m;
    if (len > sr * 0.005 && a + len < d.duration_s * sr) { tr(k, { action: "loop_set", start: a, end: a + len }); flash(k, `LOOP ${bt(Math.round((len / fpb) * 64) / 64)} BEAT`); }
  };
  const inBtn = press("in", () => {
    if (!d) return;
    if (d.loop_active) {
      if (shift) { tr(k, { action: "seek", frame: d.loop_start_s * sr }); return; }   // SHIFT + LOOP IN = Retrigger
      setAdjust((x) => (x?.which === "in" ? null : { which: "in", at: Date.now() }));
      return;
    }
    const fr = snap(pos);
    setLoopIn(fr);
    if (d.playing) tr(k, { action: "set_cue", frame: fr });
  }, () => { if (d && !d.loop_active) tr(k, { action: "loop", beats: 4 }); });
  const outBtn = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((x) => (x?.which === "out" ? null : { which: "out", at: Date.now() })); return; }
    const end = snap(pos), st = loopIn ?? d.cue_s * sr;
    if (end > st + 16) { tr(k, { action: "loop_set", start: st, end }); setLoopIn(null); }
  };
  const loopTurn = (dd: number) => {
    if (shift) { const i = BEATS.indexOf(ui.jumpB); upd({ jumpB: BEATS[Math.max(0, Math.min(BEATS.length - 1, i + dd))] }); return; }
    if (d?.loop_active) { loopScale(dd > 0 ? 2 : 0.5); return; }
    const i = BEATS.indexOf(ui.loopB);
    const nb = BEATS[Math.max(0, Math.min(BEATS.length - 1, i + dd))];
    upd({ loopB: nb });
  };
  const loopPush = () => {
    if (!d) return;
    if (shift) { tr(k, { action: "reloop" }); return; }   // SHIFT + BEAT LOOP = loop playback from the loop-in point
    if (d.loop_active) tr(k, { action: "loop_exit" }); else tr(k, { action: "loop", beats: ui.loopB });
  };
  const jump = (dir: 1 | -1) => {
    if (!d) return;
    if (shift) { const i = BEATS.indexOf(ui.jumpB); upd({ jumpB: BEATS[Math.max(0, Math.min(BEATS.length - 1, i + dir))] }); return; }
    const b = dir * ui.jumpB;
    if (d.loop_active) { const a = d.loop_start_s * sr + b * fpb; if (a >= 0) tr(k, { action: "loop_set", start: a, end: a + loopLen }); }
    else tr(k, { action: "beat_jump", beats: b });
  };
  const trackBack = () => {
    const now = Date.now(), twice = now - lastBack.current < 1500;
    lastBack.current = now;
    if (twice) { lastBack.current = 0; trackStep(k, -1, !!d?.playing); } else tr(k, { action: "seek", frame: cfg.autoCue ? firstSound(detail) : 0 });
  };
  const tsDown = (dir: 1 | -1) => {
    tsHeld.current = { acc: 0 };
    if (shift) { callMem(dir); return; }
    if (dir < 0) trackBack(); else trackStep(k, 1, !!d?.playing);
  };
  const syncBtn = press("sync", () => tr(k, { action: "sync", on: !d?.sync }), () => instDoubles(k));
  const engine = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const pitch = ui.reset ? ui.held : Math.max(-ui.range, Math.min(ui.range, engine));
  const setPitch = (x: number) => {
    const st = RANGE_STEP[ui.range] ?? 0.05, q = Math.round(x / st) * st;
    if (ui.reset) { upd({ held: q }); return; }
    setLocal({ v: q, at: Date.now() }); tr(k, { action: "rate", rate: Math.max(0.25, 1 + q / 100) });
  };
  const resetBtn = () => {
    if (!ui.reset) { upd({ reset: true, held: engine }); tr(k, { action: "rate", rate: 1 }); return; }
    upd({ reset: false }); tr(k, { action: "rate", rate: Math.max(0.25, 1 + ui.held / 100) });
  };
  const keySync = () => {
    if (!has) return;
    if (ui.ks || Math.round(v("key_shift", k, 0)) !== 0) { set("key_shift", k, 0); upd({ ks: false }); flash(k, "KEY RESET"); return; }
    const s0 = keySyncShift(detail?.summary?.camelot, masterKey);
    if (s0 == null) { flash(k, masterKey ? "KEY NOT ANALYSED" : "NO SYNC MASTER KEY"); return; }
    set("key_shift", k, s0); upd({ ks: true }); flash(k, `KEY SYNC ${s0 > 0 ? "+" : ""}${s0}`);
  };
  const srevDown = () => {
    if (!d) return;
    if (shift) { tr(k, { action: "reverse", on: !d.reverse }); return; }   // SHIFT + SLIP REV = reverse (latched)
    setSrev(true);
    srevOwn.current = !d.slip;
    if (!d.slip) tr(k, { action: "slip", on: true });
    tr(k, { action: "reverse", on: true });
  };
  const srevUp = () => {
    if (!srev) return;
    setSrev(false);
    tr(k, { action: "reverse", on: false });
    if (srevOwn.current) tr(k, { action: "slip", on: false });
    srevOwn.current = false;
  };

  // ---- hot cues
  const padDown = async (i: number) => {
    if (!d?.asset_id) return;
    setHeldPad(i);
    const c = hot[i];
    try {
      if (shift && c) { await api.deleteCue(c.id); reload(); flash(k, `HOT CUE ${"ABCDEFGH"[i]} DELETED`); return; }
      if (hcCall) { if (c) flash(k, `HOT CUE ${"ABCDEFGH"[i]} CALLED`); if (hot.every((h, j) => !h || j === i)) setHcCall(false); return; }
      if (!c) {
        if (d.loop_active && loopLen > 0) { await api.setHotcue(d.asset_id, i, d.loop_start_s * sr, d.loop_start_s * sr + loopLen); reload(); flash(k, `HOT LOOP ${"ABCDEFGH"[i]}`); return; }
        const fr = snap(pos); await api.setHotcue(d.asset_id, i, fr); reload();
        if (cfg.overwrite) tr(k, { action: "set_cue", frame: fr });
        return;
      }
      if (d.playing) echo(k, "HOT CUE");
      tr(k, { action: "seek", frame: c.frame });
      if (c.loop_end_frame != null) tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame });   // hot loop: loop playback (BEAT LOOP press cancels)
      if (cfg.overwrite) tr(k, { action: "set_cue", frame: c.frame });
      if (!d.playing) tr(k, { action: "play", quantize: false });
    } catch (e) { fail(e); }
  };

  // ---- jog: loop adjust, SHIFT = fast search, TRACK SEARCH held = super fast track search
  const jogTr: Tr = (n, c) => {
    if (c.action === "scratch" || c.action === "nudge") {
      const sp = c.action === "scratch" ? c.speed : c.amount * 40;
      if (adjust && d?.loop_active) {
        if (c.action === "scratch" && !c.touch) return;
        const dfr = sp * sr * 0.015, a = d.loop_start_s * sr, b = d.loop_end_s * sr;
        if (Math.abs(dfr) < 1) return;
        if (adjust.which === "in") { const na = a + dfr; if (na >= 0 && na < b - 16) tr(n, { action: "loop_set", start: na, end: b }); }
        else { const nb = b + dfr; if (nb > a + 16) tr(n, { action: "loop_set", start: a, end: nb }); }
        setAdjust({ ...adjust, at: Date.now() });
        return;
      }
      if (tsHeld.current) {
        tsHeld.current.acc += sp * 0.015;
        if (Math.abs(tsHeld.current.acc) >= 0.6) { const dir = tsHeld.current.acc > 0 ? 1 : -1; tsHeld.current.acc = 0; trackStep(n, dir, !!d?.playing); }
        if (c.action === "scratch" && c.touch) return;
      }
      if (shift && c.action === "scratch") { tr(n, { ...c, speed: c.speed * 4 }); return; }
    }
    tr(n, c);
  };

  // ---- rendering helpers
  const rnd = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={P(cx)} cy={Y(cy)} r={L(r)} label={label} size={L(r) * 0.6} fill="url(#oq-key)" ring="#0a0a0a" ringWidth={0.5} textColor="#e0e0e0" color="#f2f2f2" {...extra} />;
  const sq = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, { key, ...extra }: Record<string, any> = {}) =>
    <SPush key={key ?? `${x0},${y0}`} x={P(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.7} label={label} size={1.9} fill="url(#oq-key)" ring="#0a0a0a" ringWidth={0.4} textColor="#e6e6e6" {...extra} />;
  const two = (cx: number, a: string, b: string, size: number) => [<tspan key="a" x={P(cx)} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={P(cx)} dy={size * 1.1}>{b}</tspan>];
  const atCue = has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const decks2 = side ? [1, 3] : [0, 2];
  const padCol = (i: number) => (hot[i] ? (hot[i]!.loop_end_frame != null ? "#ff9a1e" : cfg.hcColor ? ["#e5413c", "#26a7d5", "#e6c82a", "#8a4fe0", "#27d34a", "#ff8a1e", "#2a5fe0", "#c3cf33"][i] : GREEN) : null);

  return (
    <g role="group" aria-label={`Deck section ${side ? "2/4" : "1/3"} (deck ${k + 1})`}>
      {/* deck buttons: the lit one is the deck this section controls */}
      {decks2.map((dk, j) => {
        const on = dk === k;
        return sq(850, j ? 497 : 430, 901, j ? 528 : 461, String(dk + 1), { key: `deck${dk}`, size: 2.6, fill: "#0e0e0e", ring: on ? deckCol(dk) : "#6a6a6a", ringWidth: on ? 0.8 : 0.4,
          textColor: on ? deckCol(dk) : "#d8d8d8", aria: `Deck ${dk + 1} select${on ? " (active)" : ""}`, lit: false,
          ...(dk < 2 || four ? { onClick: () => pickDeck(dk) } : DEAD("decks 3 and 4 (the Booth runs this controller with two decks)")),
          title: `DECK ${dk + 1}: this deck section controls deck ${dk + 1} (lights in the deck colour)` });
      })}
      {/* track search */}
      {sq(342, 522, 398, 557, "|◀◀", { aria: `Deck ${k + 1} track search back (SHIFT: cue/loop call back)`, size: 2.0, disabled: !has && !shift, onDown: () => tsDown(-1), onUp: () => { tsHeld.current = null; },
        title: "TRACK SEARCH ◀◀: start of the track; twice = previous track; SHIFT = CUE/LOOP CALL ◀; hold + turn the jog = super fast track search" })}
      {sq(405, 522, 457, 557, "▶▶|", { aria: `Deck ${k + 1} track search forward (SHIFT: cue/loop call forward)`, size: 2.0, onDown: () => tsDown(1), onUp: () => { tsHeld.current = null; },
        title: "TRACK SEARCH ▶▶: next track (Library order); SHIFT = CUE/LOOP CALL ▶; hold + turn the jog = super fast track search" })}
      {/* quantize / shift */}
      {rnd(210, 665, 12, "", { aria: `Deck ${k + 1} quantize (SHIFT: hot cue call)`, fill: ui.quant ? RED : "#3a1214", ring: "#0a0a0a", color: RED, lit: ui.quant,
        onClick: () => { if (shift) { setHcCall(!hcCall); flash(k, hcCall ? "HOT CUE CALL OFF" : "HOT CUE CALL: hot cues are loaded automatically (Hot Cue Auto Load On)"); return; } upd({ quant: !ui.quant }); },
        title: `QUANTIZE ${ui.quant ? "on" : "off"}: cue, loop and hot cue points snap to ${bt(cfg.qBeat)} beat; SHIFT + QUANTIZE = Hot Cue call` })}
      {sq(292, 765, 358, 797, "SHIFT", { aria: `Deck ${k + 1} shift`, size: 1.8, fill: "#7a7a7a", textColor: "#111", lit: shift, color: "#e8e8e8", onDown: () => setShift(true), onUp: () => setShift(false) })}
      {/* hot cues A–H */}
      {Array.from({ length: 8 }, (_, i) => {
        const x0 = 283 + i * 92.1, c = padCol(i), blink = hcCall && !!hot[i];
        return (
          <g key={`hc${i}`}>
            <SPush x={P(x0)} y={Y(638)} w={L(75)} h={L(55)} rx={0.8} label="" fill="url(#oq-pad)" ring="#0c0c0c" ringWidth={0.5} disabled={!has}
              aria={`Deck ${k + 1} hot cue ${"ABCDEFGH"[i]}${hot[i] ? "" : " (empty)"}`} onDown={() => padDown(i)} onUp={() => setHeldPad((h) => (h === i ? null : h))}
              title={`HOT CUE ${"ABCDEFGH"[i]}: empty = set (a loop while looping); set = play from the point; SHIFT = delete`} />
            <text x={P(x0 + 10)} y={Y(652)} fontSize={1.8} fill="#e8e8e8" fontWeight={700} style={{ pointerEvents: "none" }}>{"ABCDEFGH"[i]}</text>
            <rect x={P(x0 + 10)} y={Y(668)} width={L(55)} height={L(7)} rx={0.3} fill={c ?? "#bdbdbd"} opacity={c ? (heldPad === i ? 1 : 0.9) : 0.35} style={{ pointerEvents: "none" }}>
              {blink && <animate attributeName="opacity" values="1;1;0.1;0.1" keyTimes="0;0.5;0.5;1" dur="0.6s" repeatCount="indefinite" />}
            </rect>
          </g>
        );
      })}
      {/* beat loop / loop in-out / beat jump / slip rev */}
      <Enc x={210 + ox} y={785} r={33} ring={GOLD} aria={`Deck ${k + 1} beat loop`} onTurn={loopTurn} onPress={loopPush} text={d?.loop_active ? `loop on, ${bt(Math.round((loopLen / fpb) * 64) / 64)} beats` : `${bt(ui.loopB)} beats`}
        title={`BEAT LOOP: turn = loop length (${bt(ui.loopB)} beats; halves / doubles a playing loop); press = beat loop / cancel; SHIFT + press = loop from the loop-in point; SHIFT + turn = beat jump value`} />
      {rnd(170, 870, 20, "IN", { aria: `Deck ${k + 1} loop in (hold: 4 beat loop)`, size: 1.9, fill: "#1a1a1a", ring: has ? GOLD : GOLD_D, ringWidth: 0.9, textColor: GOLD, color: GOLD, litText: "#2a1400",
        lit: (loopIn != null && !d?.loop_active) || adjust?.which === "in", blink: adjust?.which === "in", disabled: !has, ...inBtn,
        title: "LOOP IN: press = loop-in point (and cue point while playing); hold = 4-beat loop; during a loop = in adjust with the jog; SHIFT during a loop = retrigger" })}
      {rnd(247, 870, 20, "OUT", { aria: `Deck ${k + 1} loop out`, size: 1.7, fill: "#1a1a1a", ring: has ? GOLD : GOLD_D, ringWidth: 0.9, textColor: GOLD, color: GOLD, litText: "#2a1400",
        lit: !!d?.loop_active || adjust?.which === "out", blink: adjust?.which === "out", disabled: !has, onClick: outBtn, title: "LOOP OUT: loop-out point; during a loop = out adjust with the jog" })}
      {sq(150, 987, 208, 1020, "◀", { aria: `Deck ${k + 1} beat jump back (SHIFT: value)`, size: 2.2, disabled: !has && !shift, onClick: () => jump(-1), title: `BEAT JUMP ◀ ${bt(ui.jumpB)} beats (moves a playing loop); SHIFT = smaller value` })}
      {sq(215, 987, 270, 1020, "▶", { aria: `Deck ${k + 1} beat jump forward (SHIFT: value)`, size: 2.2, disabled: !has && !shift, onClick: () => jump(1), title: `BEAT JUMP ▶ ${bt(ui.jumpB)} beats (moves a playing loop); SHIFT = larger value` })}
      {sq(175, 1115, 245, 1148, "SLIP REV", { aria: `Deck ${k + 1} slip reverse (SHIFT: reverse)`, size: 1.6, fill: "#1a1a1a", color: RED, litText: "#fff", lit: srev || !!d?.reverse, disabled: !has,
        onDown: srevDown, onUp: srevUp, title: "SLIP REV: hold = reverse while normal playback continues in the background; SHIFT + press = reverse playback on/off" })}
      {/* CUE / PLAY */}
      <SPush cx={P(210)} cy={Y(1340)} r={L(56)} label="CUE" size={3} fill="#1c1c1d" ring={atCue || (has && !d?.playing) ? "#f4f4f4" : "#9a9a9a"} ringWidth={1.3} color="#1c1c1d" textColor="#e8e8e8" litText="#ffffff"
        aria={`Deck ${k + 1} cue (SHIFT: save / delete cue)`} disabled={!has} lit={false} blink={has && !d?.playing && !atCue}
        onDown={() => { if (shift) { memory(); return; } if (d?.playing) echo(k, "CUE"); tr(k, { action: "cue_down" }); }} onUp={() => { if (!shift) tr(k, { action: "cue_up" }); }}
        title="CUE: paused = set the cue point; playing = back cue (pause at the cue point); hold at the cue point = cue point sampler; SHIFT + CUE = save the cue/loop (or delete the saved point)" />
      <SPush cx={P(210)} cy={Y(1492)} r={L(56)} label="▶/❚❚" size={2.8} fill="#1c1c1d" ring={d?.playing ? "#f4f4f4" : "#9a9a9a"} ringWidth={1.3} color="#1c1c1d" textColor="#e8e8e8"
        aria={d?.playing ? `Deck ${k + 1} pause` : `Deck ${k + 1} play`} disabled={!has} blink={has && !d?.playing}
        onClick={() => { if (d?.playing) { echo(k, "PAUSE"); tr(k, { action: "pause" }); } else tr(k, { action: "play", quantize: ui.quant }); }} />
      {/* jog */}
      <SJog cx={P(JX)} cy={Y(JY)} r={L(JR)} innerR={L(140)} n={k} d={d} tr={jogTr} vinyl={ui.vinyl} sensitivity={1.5 - ui.jogW} color={col} />
      <JogFace k={k} side={side} d={d} vinyl={ui.vinyl} cfg={cfg} detail={detail} col={col} />
      {/* vinyl speed / vinyl / jog feel */}
      <Kn x={1090 + ox} y={670} r={24} aria={`Deck ${k + 1} vinyl speed`} value={ui.vspeed} min={0} max={1} def={0.5} onChange={(x) => upd({ vspeed: x })}
        format={(x) => `${vsTime(x)} s (${cfg.vsaMode})${ui.vinyl ? "" : " — Normal mode: no effect"}`}
        title={`VINYL SPEED: stop/start speed in Vinyl mode (counter-clockwise = faster) — ${vsTime(ui.vspeed)} s, [Vinyl Speed Adjust] ${cfg.vsaMode}`} />
      {sq(928, 765, 992, 795, "VINYL", { aria: `Deck ${k + 1} vinyl mode`, size: 1.7, fill: "#1a1a1a", color: "#f2f2f2", litText: "#111", lit: ui.vinyl, onClick: () => upd({ vinyl: !ui.vinyl }),
        title: `VINYL: ${ui.vinyl ? "Vinyl" : "Normal"} mode (Vinyl: touching the top scratches)` })}
      <Kn x={990 + ox} y={900} r={20} aria={`Deck ${k + 1} jog feel`} value={ui.jogW} min={0} max={1} def={0.5} onChange={(x) => upd({ jogW: x })}
        format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")} title="JOG FEEL: the jog's 'weight' (heavier = less movement per turn)" />
      {/* sync / master / key sync / tempo */}
      {sq(1032, 762, 1080, 795, two(1056, "BEAT", "SYNC", 1.5), { aria: `Deck ${k + 1} beat sync (hold: instant doubles)`, size: 1.5, fill: "#1a1a1a", color: "#f2f2f2", litText: "#111", lit: d?.sync, disabled: !has && !shift, ...syncBtn,
        title: "BEAT SYNC: press = sync on/off; press and hold = INSTANT DOUBLES (duplicate the other deck section's track and position)" })}
      {sq(1095, 762, 1145, 795, "MASTER", { aria: `Deck ${k + 1} master`, size: 1.4, fill: "#1a1a1a", ring: GOLD_D, color: GOLD, litText: "#2a1400", lit: d?.is_master, disabled: !has, onClick: () => tr(k, { action: "master" }) })}
      {rnd(1090, 873, 17, two(1090, "KEY", "SYNC", 1.3), { aria: `Deck ${k + 1} key sync`, size: 1.3, fill: "#111", color: "#f2f2f2", litText: "#111", lit: ui.ks || Math.round(v("key_shift", k, 0)) !== 0, disabled: !has, onClick: keySync,
        title: `KEY SYNC: match the key to the sync master's (same / dominant / subdominant / relative); press again = original key. Shift now ${Math.round(v("key_shift", k, 0))}` })}
      {rnd(1090, 995, 13, "", { aria: `Deck ${k + 1} tempo range ±${ui.range === 100 ? "WIDE" : ui.range}`, onClick: () => upd({ range: RANGES[(RANGES.indexOf(ui.range) + 1) % RANGES.length] }),
        title: "TEMPO: tempo slider range ±6 (0.02 %) → ±10 (0.05 %) → ±16 (0.05 %) → WIDE ±100 % (0.5 %; the engine's slowest rate is 25 %)" })}
      {rnd(1090, 1090, 13, "", { aria: `Deck ${k + 1} master tempo`, fill: d?.keylock ? RED : "#2a1214", color: RED, lit: d?.keylock, disabled: !has,
        onClick: () => { tr(k, { action: "keylock", on: !d?.keylock }); if (Math.round(v("key_shift", k, 0)) !== 0) { set("key_shift", k, 0); upd({ ks: false }); } },
        title: "MASTER TEMPO: tempo changes keep the pitch (also resets Key Sync)" })}
      {rnd(1007, 1347, 16, "", { aria: `Deck ${k + 1} tempo reset`, lit: ui.reset, color: "#f2f2f2", disabled: !has, onClick: resetBtn,
        title: `RESET: original speed regardless of the TEMPO slider (indicator ${ui.reset ? "lit" : "off"})` })}
      <Led x={1043 + ox} y={1347} r={4} on={ui.reset} color="#ffffff" off="#3a3a3a" title={`Tempo Reset indicator: ${ui.reset ? "on" : "off"}`} />
      <SFader x={P(1086)} y={Y(1168)} w={L(8)} h={L(347)} aria={`Deck ${k + 1} tempo (±${ui.range === 100 ? "WIDE" : ui.range}%)`} value={pitch} min={-ui.range} max={ui.range} def={0} invert centerDetent
        onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} %${ui.reset ? " (tempo reset on)" : ""}`} capw={L(60)} caph={L(63)} tickSide="none"
        capFill="url(#oq-fcap)" capLine="#eaeaea" slotFill="#050505" />
    </g>
  );
}

/** Jog ring illumination, platter and the jog display (playback point, touch indicator, cue point and colour). */
function JogFace({ k, side, d, vinyl, cfg, detail, col }: { k: number; side: number; d?: DeckView; vinyl: boolean; cfg: Cfg; detail: TrackDetail | null; col: string }) {
  const cx = X(JX + (side ? DX : 0)), cy = Y(JY), R = L(JR);
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const at = (r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const remain = (d?.duration_s ?? 0) - (d?.position_s ?? 0);
  const endBlink = cfg.ringInd && !!d?.playing && d.has_track && remain < 30;
  const ring = cfg.ringBright === 0 ? 0 : cfg.ringBright === 1 ? 0.5 : 1;
  const cues = detail?.cues ?? [];
  const sr = detail?.sample_rate ?? 44100;
  const lcd = 0.45 + cfg.deckLcd * 0.11;
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={cx} cy={cy} r={R - L(6)} fill="none" stroke="#161617" strokeWidth={L(12)} />
      {ring > 0 && <circle cx={cx} cy={cy} r={R - L(15)} fill="none" stroke={col} strokeWidth={L(7)} opacity={ring}>
        {endBlink && <animate attributeName="opacity" values={`${ring};${ring};0.1;0.1`} keyTimes="0;0.5;0.5;1" dur={remain < 15 ? "0.4s" : "0.8s"} repeatCount="indefinite" />}
      </circle>}
      <circle cx={cx} cy={cy} r={R - L(20)} fill="url(#oq-plat)" stroke="#0a0a0a" strokeWidth={0.6} />
      {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={L(160 + i * 12)} fill="none" stroke="#1a1a1a" strokeWidth={0.25} />)}
      <circle cx={cx} cy={cy} r={R - L(20)} fill="url(#oq-sheen)" />
      {/* jog display */}
      <g opacity={lcd}>
        <circle cx={cx} cy={cy} r={L(135)} fill="#070707" stroke="#2a2a2a" strokeWidth={0.4} />
        {Array.from({ length: 60 }, (_, i) => { const [x0, y0] = at(L(96), i * 6), [x1, y1] = at(L(122), i * 6); return <path key={i} d={`M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`} stroke="#3a3a3a" strokeWidth={0.5} />; })}
        <g transform={`rotate(${rot} ${cx} ${cy})`}>{[0, 6, 12, -6, -12].map((a) => { const [x0, y0] = at(L(96), a), [x1, y1] = at(L(122), a); return <path key={a} d={`M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`} stroke="#ffffff" strokeWidth={a ? 0.5 : 1} opacity={a ? 0.5 : 1} />; })}</g>
        {d?.has_track && <g transform={`rotate(${((d.cue_s - d.position_s) * 200 + rot) % 360} ${cx} ${cy})`}><path d={`M${cx - 1} ${cy - L(128)}h2l-1 1.6z`} fill={ORANGE} /></g>}
        {d?.has_track && cues.filter((c) => c.hotcue_slot != null).slice(0, 8).map((c) => {
          const a = (((c.frame / sr) - d.position_s) * 200 + rot) % 360;
          return <g key={c.id} transform={`rotate(${a} ${cx} ${cy})`}><circle cx={cx} cy={cy - L(128)} r={0.6} fill={GREEN} /></g>;
        })}
        <circle cx={cx} cy={cy} r={L(66)} fill="none" stroke={vinyl ? "#f2f2f2" : "#3a3a3a"} strokeWidth={L(10)} />
        <circle cx={cx} cy={cy} r={L(44)} fill="#000" />
        <text x={cx + L(80)} y={cy + 0.6} fontSize={1.8} fill="#cfcfcf" fontWeight={700}>{k + 1}</text>
      </g>
    </g>
  );
}

// --- the unit ------------------------------------------------------------------------------------------------------------
type Item = { label: string; right?: string; track?: TrackSummary; open?: () => Promise<Level> | Level };
type Level = { title: string; items: Item[]; cursor: number; tracks?: boolean };
type Page = "wave" | "browse" | "tag" | "playlist" | "search" | "source" | "shortcut" | "utility" | "filter" | "beatfx" | "smooth";
type Menu = { title: string; items: [string, () => void][]; cursor: number } | null;

export function OpusQuadUnit({ n, v, set, t, profile, decks, tr }: ControllerProps) {
  const { notify } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const four = n >= 4;
  const [dets, reloadDet] = useDetails([0, 1, 2, 3].map((k) => decks[k]?.asset_id));
  const [layer, setLayer] = useState<[number, number]>([0, 1]);
  const [ui, setUi] = useState<DeckUi[]>([UI0, UI0, UI0, UI0]);
  const upd = (k: number) => (p: Partial<DeckUi>) => setUi((u) => u.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const [cfg, setCfg] = useState<Cfg>(CFG0);
  const [shift, setShift] = useState([false, false]);
  const [hcCall, setHcCall] = useState([false, false, false, false]);
  const [msg, setMsg] = useState<({ text: string; at: number } | null)[]>([null, null, null, null]);
  const flash = (k: number, text: string) => setMsg((m) => m.map((x, i) => (i === k ? { text, at: Date.now() } : x)));
  useEffect(() => { if (!msg.some(Boolean)) return; const h = window.setTimeout(() => setMsg((m) => m.map((x) => (x && Date.now() - x.at > 2500 ? null : x))), 2600); return () => window.clearTimeout(h); }, [msg]);
  const pend = useRef<Pend>({ play: [null, null, null, null], dbl: [null, null, null, null] });
  const libCache = useRef<TrackSummary[]>([]);
  const libIds = async () => { const ts = (await api.listTracks("")) ?? []; libCache.current = ts; return ts.map((x) => x.id); };
  useEffect(() => { libIds().catch(() => {}); }, []);
  const deckCol = (k: number) => DECK_COLS[cfg.deckCol[k]]?.[1] ?? GOLD;
  const sideOf = (k: number) => k % 2;
  const pickDeck = (k: number) => setLayer((l) => (sideOf(k) ? [l[0], k] : [k, l[1]]));
  useEffect(() => { if (!four) setLayer([0, 1]); }, [four]);

  // ---- loading
  const loadTo = async (k: number, id: string, play = false) => {
    setMenu(null);
    if (cfg.loadLock && decks[k]?.playing) { flash(k, "LOAD LOCK — pause the deck first"); return; }
    if (decks[k]?.playing) echo(k, "LOAD");
    pend.current.play[k] = play ? id : null;
    try { await api.loadDeck(k, id); } catch (e) { pend.current.play[k] = null; fail(e); }
  };
  const trackStep = async (k: number, dir: 1 | -1, play: boolean) => {
    if (cfg.loadLock && decks[k]?.playing && !play) { flash(k, "LOAD LOCK"); return; }
    try {
      const ids = await libIds();
      const i = ids.indexOf(decks[k]?.asset_id ?? ""), j = i < 0 ? (dir > 0 ? 0 : ids.length - 1) : i + dir;
      if (j < 0 || j >= ids.length) { flash(k, dir > 0 ? "LAST TRACK" : "FIRST TRACK"); return; }
      pend.current.play[k] = play ? ids[j] : null;
      await api.loadDeck(k, ids[j]);
    } catch (e) { fail(e); }
  };
  // Instant Doubles: duplicate the other deck section's track and position on deck k
  const instDoubles = async (k: number) => {
    const src = layer[1 - sideOf(k)], o = decks[src];
    if (!o?.asset_id) { flash(k, "NO TRACK ON THE OTHER DECK"); return; }
    const dbl = { asset: o.asset_id, p0: o.position_s, t0: Date.now(), r: o.playing ? o.rate : 0 };
    if (o.asset_id === decks[k]?.asset_id) {
      const sr = dets[k]?.sample_rate ?? 44100;
      tr(k, { action: "seek", frame: (dbl.p0 + ((Date.now() - dbl.t0) / 1000) * dbl.r) * sr });
      tr(k, { action: "sync", on: true });
      if (dbl.r > 0 && !decks[k]?.playing) tr(k, { action: "play", quantize: false });
      flash(k, "INSTANT DOUBLES");
      return;
    }
    pend.current.dbl[k] = dbl;
    try { await api.loadDeck(k, o.asset_id); flash(k, "INSTANT DOUBLES"); } catch (e) { pend.current.dbl[k] = null; fail(e); }
  };

  // ---- History: tracks played for about 1 minute
  const [history, setHistory] = useState<TrackSummary[]>([]);
  const played = useRef<Record<string, number>>({});
  const lastTick = useRef(performance.now());
  useEffect(() => {
    const now = performance.now(), dt = (now - lastTick.current) / 1000;
    lastTick.current = now;
    for (const dk of decks.slice(0, 4)) {
      if (!dk?.asset_id || !dk.playing || dt > 2) continue;
      const tot = (played.current[dk.asset_id] = (played.current[dk.asset_id] ?? 0) + dt);
      if (tot >= 60 && tot - dt < 60) {
        const tsum = libCache.current.find((x) => x.id === dk.asset_id);
        if (tsum) setHistory((h) => [tsum, ...h.filter((x) => x.id !== tsum.id)].slice(0, 999));
      }
    }
  }, [decks.map((x) => x?.position_s ?? 0).join()]);

  // ---- SMOOTH ECHO (manual p. 117): an echo on the triggering channel via the engine's send/return delay
  const [seOn, setSeOn] = useState(false);
  const [seLevel, setSeLevel] = useState(0.7);
  const [seTrig, setSeTrig] = useState<SeTrig>("PAUSE");
  const [seBeats, setSeBeats] = useState(4);
  const [seXfBeats, setSeXfBeats] = useState(2);
  const seRun = useRef<{ timer: number; ch: number } | null>(null);
  const vRef = useRef(v); vRef.current = v;
  const decksRef = useRef(decks); decksRef.current = decks;
  const masterBpmNow = () => { const m = decksRef.current.find((x) => x?.is_master && x.bpm > 0); return m ? m.bpm * (m.rate || 1) : 120; };
  // while ON, every channel that is on air feeds the delay so the echo holds the sound from just before the trigger
  const feed = () => { if (seRun.current) return; for (let c = 0; c < 4; c++) set("send", c, seOn && c < n && !!decksRef.current[c]?.playing && vRef.current("fader", c, 1) > 0.01 ? 1 : 0); };
  useEffect(() => {
    if (!seOn) { if (seRun.current) { window.clearInterval(seRun.current.timer); seRun.current = null; } for (let c = 0; c < 4; c++) set("send", c, 0); set("send_return", 0, 0); return; }
    const beat = 60 / masterBpmNow();
    set("send_type", 0, 1); set("send_size", 0, 0.55); set("send_tone", 0, 0); set("send_return", 0, 0);
    set("send_time", 0, Math.max(0, Math.min(1, (Math.min(1, Math.max(0.2, beat)) - 0.2) / 0.8)));
    feed();
  }, [seOn]);
  useEffect(() => { if (seOn) feed(); }, [seOn, decks.map((x) => (x?.playing ? 1 : 0)).join(), [0, 1, 2, 3].map((c) => (v("fader", c, 1) > 0.01 ? 1 : 0)).join()]);
  const echo = (k: number, why: SeTrig) => {
    if (!seOn || why !== seTrig || k >= n) return;
    if (seRun.current) window.clearInterval(seRun.current.timer);
    for (let c = 0; c < 4; c++) if (c !== k) set("send", c, 0);
    set("send", k, 1);
    const beatMs = 60000 / masterBpmNow(), dur = seBeats * beatMs, t0 = performance.now();
    set("send_return", 0, seLevel);
    const timer = window.setInterval(() => {
      const u = (performance.now() - t0) / dur;
      if (u >= 1) { window.clearInterval(timer); seRun.current = null; set("send_return", 0, 0); feed(); return; }
      set("send_return", 0, seLevel * (1 - u));
      if (u > 0.1) set("send", k, 0);   // the tail keeps repeating from the delay's feedback
    }, 40);
    seRun.current = { timer, ch: k };
  };
  useEffect(() => () => { if (seRun.current) window.clearInterval(seRun.current.timer); }, []);
  const prevFader = useRef([1, 1, 1, 1]);
  const xfLeft = useRef<{ side: -1 | 1; at: number } | null>(null);

  // ---- screen state
  const [page, setPage] = useState<Page>("wave");
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(16);
  const [grid, setGrid] = useState(false);
  const gridPend = useRef<{ frames: number; timer: number | null }>({ frames: 0, timer: null });
  const [gridShown, setGridShown] = useState(0);
  const [stack, setStack] = useState<Level[]>([]);
  const [menu, setMenu] = useState<Menu>(null);
  const [info, setInfo] = useState(false);
  const [sortBy, setSortBy] = useState<"TITLE" | "ARTIST" | "BPM" | "KEY">("TITLE");
  const [filterOn, setFilterOn] = useState(false);
  const [filterCond, setFilterCond] = useState({ bpm: true, key: true });
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [setCursor, setSetCursor] = useState(0);
  const [jumpMode, setJumpMode] = useState(false);
  const [chPop, setChPop] = useState<number | null>(null);
  const [keyPop, setKeyPop] = useState<number | null>(null);
  const [fxChPop, setFxChPop] = useState(false);
  const inputSel = [2, 3];   // CH 3 / CH 4 input selector: DECK 3 / DECK 4 (LINE, PHONO, Bluetooth are hardware inputs)
  const loadDown = useRef<number[]>([0, 0]);
  const tagCrate = async () => {
    let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list");
    if (!c) c = { id: await api.createCrate("Tag list"), name: "Tag list", members: [] };
    return c;
  };
  useEffect(() => { api.listCrates().then((cs) => setTagIds((cs ?? []).find((c) => c.name === "Tag list")?.members ?? [])).catch(() => {}); }, []);

  const masterIdx = decks.slice(0, n).findIndex((x) => x?.is_master && x.has_track);
  const masterDet = masterIdx >= 0 ? dets[masterIdx] : null;
  const sortTracks = (ts: TrackSummary[], by = sortBy) => [...ts].sort((a, b) =>
    by === "ARTIST" ? (a.artist ?? "").localeCompare(b.artist ?? "") : by === "BPM" ? (a.bpm ?? 0) - (b.bpm ?? 0) : by === "KEY" ? (a.camelot ?? "").localeCompare(b.camelot ?? "", undefined, { numeric: true }) : a.title.localeCompare(b.title));
  const applyFilter = (ts: TrackSummary[]) => {
    if (!filterOn || masterIdx < 0) return ts;
    const md = decks[masterIdx]!, mb = (md.bpm || 0) * (md.rate || 1), mk = masterDet?.summary?.camelot;
    return ts.filter((x) => (!filterCond.bpm || !x.bpm || !mb || Math.abs(x.bpm / mb - 1) <= 0.06) && (!filterCond.key || !mk || camRel(x.camelot, mk)));
  };
  const trackLevel = (title: string, ts: TrackSummary[]): Level => ({ title, cursor: 0, tracks: true, items: ts.map((x) => ({ label: x.title, right: x.artist ?? "", track: x })) });
  const groupLevel = (title: string, ts: TrackSummary[], keyOf: (x: TrackSummary) => string): Level => {
    const groups = new Map<string, TrackSummary[]>();
    for (const x of ts) { const kk = keyOf(x); groups.set(kk, [...(groups.get(kk) ?? []), x]); }
    return { title, cursor: 0, items: [...groups.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((kk) => ({ label: kk, right: String(groups.get(kk)!.length), open: () => trackLevel(kk, groups.get(kk)!) })) };
  };
  const playlistRoot = async (): Promise<Level> => {
    const [cs, ts] = await Promise.all([api.listCrates(), api.listTracks("")]);
    const byId = new Map((ts ?? []).map((x) => [x.id, x]));
    return { title: "PLAYLIST", cursor: 0, items: (cs ?? []).map((c) => ({ label: c.name, right: String(c.members.length),
      open: () => trackLevel(c.name, c.members.map((id) => byId.get(id)).filter(Boolean) as TrackSummary[]) })) };
  };
  const rootBrowse = async (): Promise<Level> => {
    const ts = (await api.listTracks("")) ?? [];
    libCache.current = ts;
    return { title: "SUBMOTIF LIBRARY", cursor: 0, items: [
      { label: "TRACK", right: String(ts.length), open: () => trackLevel("TRACK", ts) },
      { label: "ARTIST", open: () => groupLevel("ARTIST", ts, (x) => x.artist ?? "(unknown)") },
      { label: "BPM", open: () => groupLevel("BPM", ts, (x) => (x.bpm ? String(Math.round(x.bpm)) : "—")) },
      { label: "KEY", open: () => groupLevel("KEY", ts, (x) => x.camelot ?? "—") },
      { label: "PLAYLIST", open: playlistRoot },
      { label: "HISTORY", right: String(history.length), open: () => trackLevel("HISTORY", history) },
    ] };
  };
  const tagLevel = async (): Promise<Level> => {
    const [c, ts] = await Promise.all([tagCrate(), api.listTracks("")]);
    const byId = new Map((ts ?? []).map((x) => [x.id, x]));
    setTagIds(c.members);
    return trackLevel("TAG LIST", c.members.map((id) => byId.get(id)).filter(Boolean) as TrackSummary[]);
  };
  const openPage = async (p: Page) => {
    setMenu(null); setInfo(false); setChPop(null); setFxChPop(false);
    if (page === p) { setPage("wave"); return; }   // pressing the key again returns to the waveform screen
    setPage(p);
    try {
      if (p === "browse") setStack([await rootBrowse()]);
      else if (p === "playlist") setStack([await playlistRoot()]);
      else if (p === "tag") setStack([await tagLevel()]);
      else if (p === "search") setStack([trackLevel("SEARCH", query ? (await api.listTracks(query)) ?? [] : [])]);
      else setSetCursor(0);
    } catch (e) { fail(e); }
  };
  const runSearch = async (q: string) => { setQuery(q); try { setStack([trackLevel("SEARCH", q ? (await api.listTracks(q)) ?? [] : [])]); } catch (e) { fail(e); } };
  const listPage = page === "browse" || page === "tag" || page === "playlist" || page === "search";
  const top = stack[stack.length - 1];
  const items = top?.tracks ? applyFilter(sortTracks(top.items.map((i) => i.track!))).map((x) => ({ label: x.title, right: x.artist ?? "", track: x } as Item)) : top?.items ?? [];
  const cur = top ? Math.min(top.cursor, Math.max(0, items.length - 1)) : 0;
  const setCur = (c: number) => setStack((s) => s.map((lv, i) => (i === s.length - 1 ? { ...lv, cursor: Math.max(0, Math.min(items.length - 1, c)) } : lv)));
  const hiTrack = listPage ? items[cur]?.track : undefined;
  const openItem = async (it: Item) => {
    if (it.track) {
      setMenu({ title: it.track.title, cursor: 1, items: [["✕ CANCEL", () => setMenu(null)], ...[0, 1, 2, 3].filter((k) => k < n).map((k) => [`LOAD TO DECK ${k + 1}`, () => loadTo(k, it.track!.id, true)] as [string, () => void])] });
      return;
    }
    if (it.open) { try { const lv = await it.open(); setStack((s) => [...s, lv]); } catch (e) { fail(e); } }
  };
  const loadKey = (side: number) => {
    const k = layer[side];
    const now = Date.now(), twice = now - loadDown.current[side] < 700;
    loadDown.current[side] = now;
    if (twice) { loadDown.current[side] = 0; instDoubles(k); return; }   // LOAD twice = Instant Doubles
    if (hiTrack) loadTo(k, hiTrack.id); else flash(k, "SELECT A TRACK (BROWSE)");
  };
  const toggleTag = async (id: string | null | undefined, removeOnly = false) => {
    if (!id) return;
    try {
      const c = await tagCrate();
      const on = c.members.includes(id);
      if (!on && removeOnly) return;
      if (!on && c.members.length >= 100) { notify?.("Tag list is full (100 tracks)", "warn"); return; }
      const next = on ? c.members.filter((x) => x !== id) : [...c.members, id];
      await api.setCrateMembers(c.id, next);
      setTagIds(next);
      if (page === "tag") setStack([await tagLevel()]);
    } catch (e) { fail(e); }
  };

  // ---- settings (SHORTCUT screen / UTILITY)
  const eqIso = profile.id === 1;
  const cycle = <T,>(list: T[], x: T) => list[(list.indexOf(x) + 1) % list.length];
  type Setting = [string, string, (() => void) | null];
  const fcIdx = ({ 1: 1, 0: 2, 2: 3 } as Record<number, number>)[v("fader_curve", 0, 0)] ?? 2;
  const xcIdx = ({ 1: 1, 2: 2, 0: 3 } as Record<number, number>)[v("xf_curve", 0, 0)] ?? 3;
  const deckSet: Setting[] = [
    ["TIME MODE", cfg.remain ? "REMAIN" : "TIME", () => setCfg((c) => ({ ...c, remain: !c.remain }))],
    ["AUTO CUE", cfg.autoCue ? "ON" : "OFF", () => setCfg((c) => ({ ...c, autoCue: !c.autoCue }))],
    ["QUANTIZE BEAT VALUE", bt(cfg.qBeat), () => setCfg((c) => ({ ...c, qBeat: cycle([1 / 8, 1 / 4, 1 / 2, 1], c.qBeat) }))],
    ["HOT CUE AUTO LOAD", "ON", null],
    ...[0, 1, 2, 3].filter((k) => k < n).map((k) => [`DECK COLOR ${k + 1}`, DECK_COLS[cfg.deckCol[k]][0], () => setCfg((c) => ({ ...c, deckCol: c.deckCol.map((x, i) => (i === k ? (x + 1) % DECK_COLS.length : x)) }))] as Setting),
    ["WAVEFORM COLOR", cfg.wfCol, () => setCfg((c) => ({ ...c, wfCol: cycle(["BLUE", "RGB", "3BAND"], c.wfCol) as Cfg["wfCol"] }))],
    ["OVERALL WAVEFORM DISPLAY", cfg.four ? "4DECK" : "2DECK", () => setCfg((c) => ({ ...c, four: !c.four }))],
    ["LCD BRIGHTNESS (MAIN DISPLAY)", String(cfg.lcd), () => setCfg((c) => ({ ...c, lcd: (c.lcd % 5) + 1 }))],
    ["LCD BRIGHTNESS (DECK DISPLAY)", String(cfg.deckLcd), () => setCfg((c) => ({ ...c, deckLcd: (c.deckLcd % 5) + 1 }))],
    ["MY SETTINGS", "—", null],
  ];
  const mixSet: Setting[] = [
    ["EQ/ISO", eqIso ? "ISO" : "EQ", () => set("eq_profile", 0, eqIso ? 2 : 1)],
    ["CHANNEL FADER CURVE", `CURVE${fcIdx}`, () => set("fader_curve", 0, ({ 1: 0, 2: 2, 3: 1 } as Record<number, number>)[fcIdx] ?? 0)],
    ["CROSSFADER CURVE", `CURVE${xcIdx}`, () => set("xf_curve", 0, ({ 1: 2, 2: 0, 3: 1 } as Record<number, number>)[xcIdx] ?? 1)],
    ["HEADPHONES MONO SPLIT/STEREO", v("output_mode", 0, 0) === 3 ? "MONO SPLIT" : "STEREO", () => set("output_mode", 0, v("output_mode", 0, 0) === 3 ? 0 : 3)],
    ["ZONE", "OFF", null], ["ZONE ASSIGN", "—", null], ["REC", "—", null], ["TRACK MARK", "—", null],
  ];
  // Output attenuators / peak limiter (engine `master_att` / `booth_att` −24…0 dB, `master_limiter`): unit settings 0/−6/−12 dB
  const attSet = (name: string, id: string): Setting => {
    const x = v(id, 0, 0), cur = [0, -6, -12].reduce((b, y) => (Math.abs(y - x) < Math.abs(b - x) ? y : b), 0);
    return [name, `${cur}dB`, () => set(id, 0, cur === 0 ? -6 : cur === -6 ? -12 : 0)];
  };
  const limSet = (name: string, on: string, off: string): Setting => [name, v("master_limiter", 0, 0) > 0.5 ? on : off, () => set("master_limiter", 0, v("master_limiter", 0, 0) > 0.5 ? 0 : 1)];
  const utilSet: Setting[] = [
    ["LOAD LOCK", cfg.loadLock ? "LOCK" : "UNLOCK", () => setCfg((c) => ({ ...c, loadLock: !c.loadLock }))],
    ["QUANTIZE BEAT VALUE (DECK)", bt(cfg.qBeat), () => setCfg((c) => ({ ...c, qBeat: cycle([1 / 8, 1 / 4, 1 / 2, 1], c.qBeat) }))],
    ["HOT CUE AUTO LOAD", "ON", null],
    ["HOT CUE COLOR", cfg.hcColor ? "ON" : "OFF", () => setCfg((c) => ({ ...c, hcColor: !c.hcColor }))],
    ["OVERWRITE CURRENT CUE WITH HOT CUE", cfg.overwrite ? "ON" : "OFF", () => setCfg((c) => ({ ...c, overwrite: !c.overwrite }))],
    ["VINYL SPEED ADJUST", cfg.vsaMode, () => setCfg((c) => ({ ...c, vsaMode: cycle(["TOUCH&RELEASE", "TOUCH", "RELEASE"], c.vsaMode) as Cfg["vsaMode"] }))],
    ["PLAY MODE", cfg.playMode, () => setCfg((c) => ({ ...c, playMode: c.playMode === "SINGLE" ? "CONTINUE" : "SINGLE" }))],
    ["JOG RING BRIGHTNESS", cfg.ringBright ? String(cfg.ringBright) : "OFF", () => setCfg((c) => ({ ...c, ringBright: (c.ringBright + 1) % 3 }))],
    ["JOG RING INDICATOR", cfg.ringInd ? "ON" : "OFF", () => setCfg((c) => ({ ...c, ringInd: !c.ringInd }))],
    ...mixSet.slice(0, 4),
    ["ON AIR DISPLAY", cfg.onAir ? "ON" : "OFF", () => setCfg((c) => ({ ...c, onAir: !c.onAir }))],
    ["WAVEFORM CURRENT POSITION", cfg.wfLeft ? "LEFT" : "CENTER", () => setCfg((c) => ({ ...c, wfLeft: !c.wfLeft }))],
    ["WAVEFORM DIVISIONS", cfg.phrase ? "PHRASE" : "TIME SCALE", () => setCfg((c) => ({ ...c, phrase: !c.phrase }))],
    ...deckSet.slice(-4, -1),
    ["CHANNEL INPUT SELECT MEMORY", "—", null], ["USB OUTPUT LEVEL", "—", null], ["MIC OUTPUT TO BOOTH", "—", null], ["TALKOVER MODE", "—", null], ["TALKOVER LEVEL", "—", null],
    attSet("MASTER ATTENUATOR", "master_att"), limSet("MASTER PEAK LIMITER", "ON", "OFF"), attSet("BOOTH MONITOR ATTENUATOR", "booth_att"), ["ZONE ATTENUATOR", "—", null],
    ["WI-FI SETTING", "—", null], ["BLUETOOTH SETTING", "—", null], ["LANGUAGE", "—", null], ["SCREEN SAVER", "—", null], ["POWER MANAGEMENT", "—", null],
  ];
  const filterSet: Setting[] = [
    ["TRACK FILTER", filterOn ? "ON" : "OFF", () => setFilterOn((x) => !x)],
    ["BPM (MASTER DECK ±6 %)", filterCond.bpm ? "✓" : "—", () => setFilterCond((c) => ({ ...c, bpm: !c.bpm }))],
    ["KEY (RELATED TO MASTER DECK)", filterCond.key ? "✓" : "—", () => setFilterCond((c) => ({ ...c, key: !c.key }))],
  ];
  const smoothSet: Setting[] = [
    ["SELECT TRIGGER", seTrig, () => setSeTrig((x) => cycle([...SE_TRIG], x))],
    ["BEATS", bt(seBeats), () => setSeBeats((x) => cycle([1, 2, 4, 8, 16], x))],
    ["NUMBER OF BEATS TO TRIGGER (BY CROSSFADER)", bt(seXfBeats), () => setSeXfBeats((x) => cycle([1, 2, 4, 8], x))],
  ];
  const settings = page === "utility" ? utilSet : page === "filter" ? filterSet : page === "smooth" ? smoothSet : [...deckSet, ...mixSet];
  const setPage2 = page === "shortcut" || page === "utility" || page === "filter" || page === "smooth";

  // ---- grid adjust (Grid Adjust mode on the waveform screen) on the active deck
  const gridOp = async (op: { op: "shift"; frames: number } | { op: "set_downbeat"; frame: number }) => {
    const k = layer[active], det = dets[k], id = decks[k]?.asset_id;
    if (!det?.grid || !id) { flash(k, "NO BEATGRID"); return; }
    try { await api.correctGrid(id, det.grid.id, op); reloadDet(k); } catch (e) { fail(e); }
  };
  const gridTurn = (dd: number) => {
    const sr = dets[layer[active]]?.sample_rate ?? 44100, p = gridPend.current;
    p.frames += dd * Math.round(sr / 1000);
    setGridShown(p.frames);
    if (p.timer) window.clearTimeout(p.timer);
    p.timer = window.setTimeout(() => { const fr = p.frames; p.frames = 0; p.timer = null; setGridShown(0); if (fr) gridOp({ op: "shift", frames: fr }); }, 700);
  };

  // ---- smart rotary selector / BACK
  const onTurn = (dd: number) => {
    if (menu) { setMenu({ ...menu, cursor: Math.max(0, Math.min(menu.items.length - 1, menu.cursor + dd)) }); return; }
    if (setPage2) { setSetCursor((c) => Math.max(0, Math.min(settings.length - 1, c + dd))); return; }
    if (listPage && top) {
      if (jumpMode) {
        if (top.tracks && sortBy !== "BPM") {
          const ch = (s: string) => (s[0] ?? "").toUpperCase(), here = ch(items[cur]?.label ?? "");
          const idx = dd > 0 ? items.findIndex((it, i) => i > cur && ch(it.label) !== here) : (() => { let i = cur - 1; while (i > 0 && ch(items[i - 1].label) === ch(items[i].label)) i--; return Math.max(0, i === cur ? cur - 1 : i); })();
          setCur(idx < 0 ? items.length - 1 : idx);
        } else setCur(cur + dd * 10);
        return;
      }
      setCur(cur + dd);
      return;
    }
    if (page === "beatfx") { pickType((sIdx + dd + SEL.length) % SEL.length); return; }
    if (grid) gridTurn(dd); else setZoom((z) => Math.max(2, Math.min(64, dd > 0 ? z * 1.25 : z / 1.25)));
  };
  const onPress = () => {
    if (menu) { menu.items[menu.cursor]?.[1](); return; }
    if (setPage2) { settings[setCursor]?.[2]?.(); return; }
    if (listPage && items[cur]) openItem(items[cur]);
  };
  const onHold = () => {
    if (page === "wave") { setGrid((g) => !g); return; }
    if (listPage) setJumpMode((j) => !j);
  };
  const back = () => {
    if (menu) { setMenu(null); return; }
    if (info) { setInfo(false); return; }
    if (stack.length > 1 && listPage) { setStack((s) => s.slice(0, -1)); return; }
    setPage("wave");
  };
  const backHold = () => { setMenu(null); if (stack.length > 1) setStack((s) => [{ ...s[0], cursor: 0 }]); };
  const menuTouch = () => {
    if (page === "tag") {
      setMenu({ title: "MENU", cursor: 0, items: [["✕ CANCEL", () => setMenu(null)],
        ["REMOVE ALL TRACKS", async () => { setMenu(null); try { const c = await tagCrate(); await api.setCrateMembers(c.id, []); setStack([await tagLevel()]); } catch (e) { fail(e); } }],
        ["CREATE PLAYLIST", async () => { setMenu(null); try { const c = await tagCrate(); const cs = (await api.listCrates()) ?? []; let i = 1; while (cs.some((x) => x.name === `TAG LIST ${String(i).padStart(3, "0")}`)) i++;
          const id = await api.createCrate(`TAG LIST ${String(i).padStart(3, "0")}`); await api.setCrateMembers(id, c.members); notify?.(`Playlist TAG LIST ${String(i).padStart(3, "0")} created`, "ok"); } catch (e) { fail(e); } }]] });
      return;
    }
    if (listPage && top?.tracks) {
      setMenu({ title: "SORT", cursor: Math.max(0, ["TITLE", "ARTIST", "BPM", "KEY"].indexOf(sortBy) + 1), items: [["✕ CANCEL", () => setMenu(null)],
        ...(["TITLE", "ARTIST", "BPM", "KEY"] as const).map((s) => [s, () => { setSortBy(s); setMenu(null); setCur(0); }] as [string, () => void])] });
    }
  };
  const press = useRef<Record<string, number>>({});
  const hold = (key: string, short: () => void, long: () => void, ms = 800) => ({
    onDown: () => { press.current[key] = Date.now(); },
    onUp: () => { const t0 = press.current[key]; if (!t0) return; delete press.current[key]; (Date.now() - t0 >= ms ? long : short)(); },
  });

  // ---- mixer: SOUND COLOR FX (the selected key blinks; pressing it again turns the effect off)
  const fx = v("color_fx", 0, 0);
  const [scOn, setScOn] = useState(() => [0, 1, 2, 3].some((c) => Math.abs(v("color", c, 0)) > 0.001));   // no SOUND COLOR FX key selected until pressed
  const [stash, setStash] = useState([0, 0, 0, 0]);
  const colorOf = (c: number) => (scOn ? v("color", c, 0) : stash[c]);
  const pickColorFx = (id: number) => {
    if (scOn && fx === id) { setStash([0, 1, 2, 3].map((c) => v("color", c, 0))); [0, 1, 2, 3].forEach((c) => set("color", c, 0)); setScOn(false); return; }
    set("color_fx", 0, id);
    if (!scOn) { stash.forEach((x, c) => set("color", c, x)); setScOn(true); }
  };
  const turnColor = (c: number, x: number) => (scOn ? set("color", c, x) : setStash((s) => s.map((y, k) => (k === c ? x : y))));

  // ---- mixer: faders / crossfader (Smooth Echo triggers)
  const moveFader = (c: number, x: number) => {
    const was = prevFader.current[c];
    prevFader.current[c] = x;
    set("fader", c, x);
    if (x <= 0.01 && was > 0.01 && decks[c]?.playing) echo(c, "CHANNEL FADER");
  };
  const moveXf = (x: number) => {
    const was = v("xf_pos", 0, 0);
    set("xf_pos", 0, x);
    if (Math.abs(was) > 0.97 && Math.abs(x) <= 0.97) xfLeft.current = { side: was < 0 ? -1 : 1, at: performance.now() };
    if (Math.abs(x) > 0.97 && xfLeft.current && Math.sign(x) !== xfLeft.current.side) {
      const within = performance.now() - xfLeft.current.at <= seXfBeats * (60000 / masterBpmNow());
      const muted = xfLeft.current.side < 0 ? 1 : 2;
      xfLeft.current = null;
      if (within) for (let c = 0; c < n; c++) if (Math.round(v("xf_assign", c, 0)) === muted && decks[c]?.playing) { echo(c, "CROSSFADER"); break; }
    }
  };

  // ---- mixer: BEAT FX
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 1);
  const bTime = v("beat_fx_time", 0, 1);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBpmSet = v("beat_fx_bpm", 0, 0);
  const [selIdx, setSelIdx] = useState(() => Math.max(0, SEL.findIndex((e) => e[0] === bType)));
  const sIdx = SEL[selIdx][0] === bType ? selIdx : Math.max(0, SEL.findIndex((e) => e[0] === bType));
  const [, fxName, msMin, msMax, unit] = SEL[sIdx];
  const list = unit === "rev" ? B_REV : unit === "pitch" ? B_PIT : sIdx >= 6 && sIdx <= 8 ? B_LONG : B_STD;
  const master = t?.decks?.find((x) => x.is_master && x.playing && x.bpm > 0);
  const lastBpm = useRef(120);
  if (master) lastBpm.current = master.bpm * (master.rate || 1);
  const tap = bBpmSet > 0;
  const bpm = tap ? bBpmSet : lastBpm.current;
  const beatMs = 60000 / bpm;
  const tRef = useRef(t); tRef.current = t;
  const gridOk = !!t?.decks?.find((x) => x.is_master && x.playing && x.grid_valid && x.bpm > 0);
  const pending = useRef<number | null>(null);
  useEffect(() => () => { if (pending.current) window.clearTimeout(pending.current); }, []);
  const cancelPending = () => { if (pending.current) { window.clearTimeout(pending.current); pending.current = null; } };
  const engage = () => {
    cancelPending();
    const m = tRef.current?.decks?.find((x) => x.is_master && x.playing && x.grid_valid && x.bpm > 0);
    if (cfg.quantFx && m) {
      const wait = (Math.ceil(m.beat) - m.beat) * (60000 / (m.bpm * (m.rate || 1)));
      pending.current = window.setTimeout(() => { pending.current = null; set("beat_fx_on", 0, 1); }, wait);
    } else set("beat_fx_on", 0, 1);
  };
  const disengage = () => { cancelPending(); set("beat_fx_on", 0, 0); };
  const timeMem = useRef<Record<number, number>>({});
  function pickType(kk: number) {
    setSelIdx(kk);
    const [id, , , , u] = SEL[kk];
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    set("beat_fx_param", 0, -1); set("beat_fx_hpf", 0, 0); set("beat_fx_lpf", 0, 0);
    set("beat_fx_type", 0, id);
    set("beat_fx_time", 0, timeMem.current[id] ?? (u === "rev" ? 0.5 : u === "pitch" ? 0 : 1));
  }
  const [tapHeld, setTapHeld] = useState(false);
  const taps = useRef<number[]>([]);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  const anyShift = shift[0] || shift[1];
  const onTap = () => {
    if (anyShift) { set("beat_fx_bpm", 0, 0); return; }   // SHIFT + TAP = AUTO
    setTapHeld(true);
    const now = performance.now();
    taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
    if (taps.current.length >= 3) {
      const dd = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (dd.reduce((a, b) => a + b, 0) / dd.length));
      if (unit === "beat") set("beat_fx_time", 0, 1);
    }
  };
  const step = (dir: 1 | -1) => {
    if (tapHeld) { setBpm(bpm + dir * 0.1); return; }
    const nx = dir > 0 ? list.find((b) => b > bTime + 1e-6) : [...list].reverse().find((b) => b < bTime - 1e-6);
    if (nx != null) set("beat_fx_time", 0, nx);
  };
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, 64 * beatMs));
  const msNow = bTime * beatMs;
  const timeU = tapHeld ? (bpm - 40) / 260 : unit === "rev" ? bTime : unit === "pitch" ? (pct(bTime) + 50) / 150 : Math.log(Math.min(hi, Math.max(lo, msNow)) / lo) / Math.log(hi / lo);
  const onTime = (u: number) => {
    if (tapHeld) { setBpm(Math.round(40 + u * 260)); return; }   // TAP held + TIME: BPM in steps of 1
    if (unit === "rev") { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (unit === "pitch") { const p = Math.round(-50 + u * 150); set("beat_fx_time", 0, p < 0 ? p / 50 : p / 100); return; }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const valTxt = (b: number) => (unit === "rev" ? `${Math.round(b * 100)}%` : unit === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}` : fbt(b));
  // XY-PAD: touch engages; X = beat value; Y = high-pass / low-pass (the manual: "Y: High-pass filter, low-pass filter"; which
  // half is which is not stated, top = HPF / bottom = LPF is this app's orientation): on the wet signal of the delays /
  // echoes / reverbs / HELIX the upper half is the engine's wet high-pass (`beat_fx_hpf`) and the lower half its wet low-pass
  // (`beat_fx_lpf`), growing away from the centre; the other effects (TRANS, FILTER, FLANGER, PHASER, PITCH, ROLLs, VINYL
  // BRAKE) have no wet filter in the engine, so Y selects their FX frequency band instead; release turns off (unless HOLD)
  const [xy, setXy] = useState<{ x: number; y: number } | null>(null);
  const padHold = useRef<{ time: number; bands: number; param: number; hpf: number; lpf: number; wasOn: boolean } | null>(null);
  const WET_HP = [0, 1, 2, 3, 4, 5, 15];   // DELAY, ECHO, PING PONG, SPIRAL, REVERB, SHIMMER, HELIX: the types the wet high-/low-pass act on
  const xyAt = (x: number, y: number) => {
    setXy({ x, y });
    const zi = Math.max(0, Math.min(list.length - 1, Math.floor(x * list.length)));
    if (unit !== "rev") set("beat_fx_time", 0, list[zi]);
    else set("beat_fx_param", 0, Math.max(0, Math.min(1, x)));   // REVERB: X = cut-off frequency of the filter → reverb tone (dark … bright)
    if (WET_HP.includes(Math.round(bType))) {
      set("beat_fx_hpf", 0, y < 0.5 ? Math.min(1, (0.5 - y) * 2) : 0);
      set("beat_fx_lpf", 0, y > 0.5 ? Math.min(1, (y - 0.5) * 2) : 0);
      set("beat_fx_bands", 0, 7);
    } else { set("beat_fx_hpf", 0, 0); set("beat_fx_lpf", 0, 0); set("beat_fx_bands", 0, y < 0.33 ? 6 : y > 0.67 ? 3 : 7); }
  };
  const xyDown = (x: number, y: number) => { padHold.current = { time: bTime, bands: v("beat_fx_bands", 0, 7), param: v("beat_fx_param", 0, -1), hpf: v("beat_fx_hpf", 0, 0), lpf: v("beat_fx_lpf", 0, 0), wasOn: bOn }; xyAt(x, y); if (!bOn) engage(); };
  const xyUp = () => {
    const h = padHold.current;
    if (!h) return;
    padHold.current = null; setXy(null);
    if (cfg.hold) return;
    set("beat_fx_time", 0, h.time); set("beat_fx_bands", 0, h.bands); set("beat_fx_param", 0, h.param); set("beat_fx_hpf", 0, h.hpf); set("beat_fx_lpf", 0, h.lpf);
    if (!h.wasOn) disengage();
  };
  const onOff = () => { if (bOn) disengage(); else engage(); };
  const chsIdx = Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  const [bank, setBank] = useState<(number | null)[]>(() => { try { const b = JSON.parse(localStorage.getItem("opusquad.fxbank") ?? "null"); return Array.isArray(b) && b.length === 4 ? b : [null, null, null, null]; } catch { return [null, null, null, null]; } });
  const [bankDel, setBankDel] = useState(false);
  const saveBank = (b: (number | null)[]) => { setBank(b); try { localStorage.setItem("opusquad.fxbank", JSON.stringify(b)); } catch { /* */ } };
  const bankTouch = (i: number) => {
    if (bankDel) { if (bank[i] != null) saveBank(bank.map((x, j) => (j === i ? null : x))); setBankDel(false); return; }
    if (bank[i] == null) saveBank(bank.map((x, j) => (j === i ? sIdx : x))); else pickType(bank[i]!);
  };

  // ---- meters
  const mPeak = t?.master_peak ?? [0, 0];
  const clip = Math.max(...mPeak) >= 0.999;
  const meter = (x: number, y0: number, step: number, peak: number, label: string, rows = 11) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    const th = [9, 6, 3, 0, -3, -6, -9, -12, -15, -18, -24];
    return (
      <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
        {th.slice(0, rows).map((v0, i) => {
          const on = db >= v0 - 15 - 0.5, c = i === 0 ? ["#ff3030", "#3a0a0e"] : i < 4 ? ["#f4f4f4", "#3a3a3a"] : ["#ffb43a", "#3a2a0a"];
          return <rect key={i} x={X(x - 3)} y={Y(y0 + i * step - step * 0.32)} width={L(6)} height={L(step * 0.64)} rx={0.2} fill={on ? c[0] : c[1]} />;
        })}
      </g>
    );
  };

  // ---- screen helpers
  const sec = (s: number) => { const tt = Math.max(0, s), m = Math.floor(tt / 60), x = tt - m * 60; return [String(m).padStart(2, "0"), String(Math.floor(x)).padStart(2, "0"), String(Math.floor((x % 1) * 1000)).padStart(3, "0")]; };
  const onAir = (k: number) => cfg.onAir && !!decks[k]?.playing && v("fader", k, 1) > 0.02 && (t?.decks?.[k]?.peak ?? 0) > 0.001;
  const lcdF = (lv: number): CSSProperties => ({ filter: `brightness(${0.55 + lv * 0.12})` });
  const btn = (on: boolean, extra: CSSProperties = {}): CSSProperties => ({ border: "1px solid #5a5a5a", background: on ? "#d8d8d8" : "#1a1a1a", color: on ? "#111" : "#e8e8e8", padding: "0 10px", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", ...extra });
  const keyName = (k: number) => { const s = dets[k]?.summary; const ks = Math.round(v("key_shift", k, 0)); return `${s?.key ?? s?.camelot ?? "—"}${ks ? ` ${ks > 0 ? "+" : ""}${ks}` : ""}`; };
  const fpbOf = (k: number) => { const det = dets[k], dk = decks[k], sr = det?.sample_rate ?? 44100; return det?.grid?.frames_per_beat ?? (dk?.bpm ? (sr * 60) / dk.bpm : sr / 2); };
  const barsToCue = (k: number) => {
    const dk = decks[k], det = dets[k];
    if (!dk?.has_track || !det) return "—";
    const sr = det.sample_rate ?? 44100;
    const pts = [...det.cues.map((c) => c.frame), dk.cue_s * sr].filter((x) => x > dk.position_frames + 1);
    if (!pts.length) return "—";
    const beats = (Math.min(...pts) - dk.position_frames) / fpbOf(k);
    return `${String(Math.floor(beats / 4)).padStart(2, "0")}.${Math.floor(beats % 4) + 1} Bars`;
  };
  const xyOf = (e: React.PointerEvent<HTMLDivElement>) => { const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); return [Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  const overall = (k: number, h: number) => {
    const dk = decks[k], det = dets[k], has = !!dk?.has_track;
    const remainS = (dk?.duration_s ?? 0) - (dk?.position_s ?? 0), frac = Math.min(1, (dk?.position_s ?? 0) / Math.max(1, dk?.duration_s ?? 1));
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <Waveform label={`Deck ${k + 1} overall waveform`} placeholder={has ? undefined : " "} wf={det?.waveform ?? null} height={h} resolution={0.6} cues={det?.cues}
          frames={det?.frames ?? undefined} position={dk?.position_frames ?? 0}
          onSeek={(fr) => { if (dk?.playing && !(ui[k].vinyl && false)) { flash(k, "TOUCH CUE — headphones preview not available; pause to move the playback point"); return; } tr(k, { action: "seek", frame: fr }); }} />
        <div style={{ height: 5, background: "#222", position: "relative" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${frac * 100}%`, background: cfg.remain ? "#222" : "#d8d8d8" }} />
          <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: `${100 - frac * 100}%`, background: cfg.remain ? "#d8d8d8" : "#222" }}>
            {cfg.remain && has && remainS < 30 && <span style={{ position: "absolute", inset: 0, background: "#000", animation: `hw-blink-flag ${remainS < 15 ? 0.4 : 0.8}s steps(2,start) infinite` }} />}
          </div>
        </div>
      </div>
    );
  };
  const waveRow = (k: number, h: number) => {
    const dk = decks[k], det = dets[k];
    const pos = dk?.position_frames ?? 0, span = fpbOf(k) * zoom, lead = cfg.wfLeft ? 0.25 : 0.5;
    return (
      <div style={{ position: "relative", height: h }}>
        <Waveform label={`Deck ${k + 1} enlarged waveform`} placeholder={dk?.has_track ? undefined : " "} wf={det?.waveform ?? null} height={h} resolution={0.6}
          beats={det?.grid?.beats} beatInBar={det?.grid?.beat_in_bar} cues={det?.cues} frames={det?.frames ?? undefined} position={pos} view={[pos - span * lead, pos + span * (1 - lead)]} />
        <div style={{ position: "absolute", left: `${lead * 100}%`, top: 0, bottom: 0, width: 2, background: "#ff2a2a" }} />
        <div style={{ position: "absolute", left: 6, top: 4, fontSize: 16, color: "#ddd", background: "#000a", padding: "0 6px" }}>{barsToCue(k)}</div>
      </div>
    );
  };
  const deckInfo = (side: number) => {
    const k = layer[side], dk = decks[k], has = !!dk?.has_track;
    const [mm, ss, ms] = sec(cfg.remain ? (dk?.duration_s ?? 0) - (dk?.position_s ?? 0) : dk?.position_s ?? 0);
    const m = msg[k];
    return (
      <div key={side} role="button" aria-label={`Deck ${k + 1} track information (select active deck)`} onClick={() => setActive(side)}
        style={{ flex: 1, border: `2px solid ${active === side ? deckCol(k) : "#2a2a2a"}`, background: "#0a0a0a", padding: "2px 8px", boxSizing: "border-box", cursor: "pointer", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, height: 34 }}>
          <span style={{ background: deckCol(k), color: "#000", fontSize: 16, padding: "0 6px", fontWeight: 700 }}>{onAir(k) ? "ON AIR " : ""}DECK {k + 1}</span>
          <span style={{ flex: 1, fontSize: 21, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: m ? "#ffd24a" : "#f2f2f2" }}>{m ? m.text : has ? `♪ ${dk?.title ?? ""}` : "No track loaded"}</span>
          <span style={{ fontSize: 26, color: "#fff" }}>{has ? `${mm}:${ss}` : "--:--"}<span style={{ fontSize: 15 }}>.{has ? ms.slice(0, 2) : "--"}</span></span>
        </div>
        {overall(k, 46)}
      </div>
    );
  };
  const mixerInfo = () => (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 92, display: "flex", gap: 3, background: "#111", padding: 3, boxSizing: "border-box" }}>
      <div title={NA(MIC_WHY)} style={{ width: 110, background: "#1a1a1a", color: "#555", fontSize: 17, padding: 6 }}>MIC 1<br />MIC 2</div>
      {STRIP_CH.map((c) => {
        const xa = Math.round(v("xf_assign", c, 0)), live = c < n;
        return (
          <div key={c} role="button" aria-label={`Channel ${c + 1} settings: input and crossfader assign`} onClick={() => live && setChPop(chPop === c ? null : c)}
            style={{ flex: 1, background: chPop === c ? "#2a3a5a" : "#1a1a1a", cursor: live ? "pointer" : "not-allowed", padding: "4px 8px", color: live ? "#eee" : "#555", position: "relative" }}>
            <div style={{ fontSize: 19 }}>{c >= 2 ? `DECK ${inputSel[c - 2] + 1}` : `DECK ${c + 1}`} <span style={{ fontSize: 14, color: "#999" }}>≡</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, marginTop: 6, color: "#bbb" }}>
              <span>CH {c + 1}</span><span style={{ color: xa ? "#7fb2ff" : "#888" }}>{xa === 1 ? "A" : xa === 2 ? "B" : "THRU"}</span>
              {onAir(c) && <span style={{ color: "#ff4a3a" }}>ON AIR</span>}
            </div>
          </div>
        );
      })}
      <div role="button" aria-label="Beat FX channel selector" onClick={() => setFxChPop((x) => !x)} style={{ width: 230, background: fxChPop ? "#2a3a5a" : "#1a1a1a", cursor: "pointer", padding: "4px 8px", lineHeight: 1.2 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17 }}><span style={{ color: bOn ? "#7fd4ff" : "#ffb43a" }}>{fxName}</span><span style={{ color: tap ? GREEN : "#fff" }}>{bpm.toFixed(1)}{tap ? " TAP" : ""}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, color: "#ddd" }}><span>{unit === "beat" ? `${fbt(bTime)} · ${fmtMs(msNow)} ms` : valTxt(bTime)}</span>
          <span style={{ color: cfg.quantFx ? (gridOk ? "#fff" : "#666") : "transparent" }}>Q</span></div>
        <div style={{ fontSize: 16, color: "#7fb2ff" }}>▸ {CHS[chsIdx][0]}</div>
      </div>
    </div>
  );

  // ---- the main screen (virtual 1280 × 780 px)
  const SW = 1280, SH = 779;
  const lk = layer;
  const screen = (
    <div style={{ width: SW, height: SH, transform: `scale(${L(731) / SW})`, transformOrigin: "0 0", position: "relative", background: "#000", color: "#eee", fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif", ...lcdF(cfg.lcd) }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 40, display: "flex", alignItems: "center", gap: 14, padding: "0 12px", background: "#141414", fontSize: 18 }}>
        <span style={{ color: "#fff" }}>{page === "wave" ? "WAVEFORM" : page === "beatfx" ? "BEAT FX" : page === "smooth" ? "SMOOTH ECHO SETTING" : page.toUpperCase()}</span>
        {grid && page === "wave" && <span style={{ color: "#ffd24a" }}>GRID ADJUST</span>}
        <span style={{ flex: 1 }} />
        {listPage && <span role="button" aria-label="Search" onClick={() => openPage("search")} style={{ cursor: "pointer" }}>🔍</span>}
        {listPage && <span role="button" aria-label="Track filter (hold: edit)" onClick={() => setFilterOn((x) => !x)} onDoubleClick={() => openPage("filter")} style={{ cursor: "pointer", color: filterOn ? GREEN : "#aaa" }}>FILTER</span>}
        {listPage && <span role="button" aria-label="Menu" onClick={menuTouch} style={{ cursor: "pointer" }}>MENU</span>}
        <span style={{ color: "#555" }} title={NA("Master Rec records to a USB device")}>● 00:00</span>
        <span role="button" aria-label="Information" onClick={() => setInfo((x) => !x)} style={{ cursor: "pointer", color: info ? "#7fb2ff" : "#fff" }}>ⓘ</span>
      </div>

      {page === "wave" && <>
        {[0, 1].map((side) => {
          const k = lk[side];
          return (
            <div key={side} style={{ position: "absolute", left: 0, top: 44 + side * 200, width: 150, height: 194, background: "#151515", borderLeft: `4px solid ${active === side ? deckCol(k) : "#333"}`, boxSizing: "border-box", fontSize: 19, padding: "4px 8px" }}
              onClick={() => setActive(side)} role="button" aria-label={`Deck ${k + 1} information`}>
              <div style={{ color: deckCol(k), fontWeight: 700 }}>DECK {k + 1}</div>
              <div style={{ color: "#aaa", fontSize: 16 }}>▣ LIBRARY</div>
              <div style={{ fontSize: 26, marginTop: 4 }}>{decks[k]?.bpm ? (decks[k]!.bpm * (decks[k]!.rate || 1)).toFixed(1) : "--.-"}</div>
              <div role="button" aria-label={`Deck ${k + 1} key shift`} onClick={(e) => { e.stopPropagation(); setKeyPop(keyPop === k ? null : k); }} style={{ fontSize: 21, marginTop: 4, cursor: "pointer", color: Math.round(v("key_shift", k, 0)) ? "#2fe04e" : "#fff" }}>♯♭ {keyName(k)}</div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 152, top: 44, right: 0, height: 394, overflow: "hidden" }}>
          {waveRow(lk[0], 194)}<div style={{ height: 6 }} />{waveRow(lk[1], 194)}
          {grid && <div style={{ position: "absolute", left: 8, top: active ? 204 : 4, background: "#000c", border: "1px solid #ffd24a", padding: "4px 10px", fontSize: 18, color: "#ffd24a", display: "flex", gap: 10, alignItems: "center" }}>
            GRID ADJUST DECK {lk[active] + 1} {gridShown ? `${gridShown > 0 ? "+" : ""}${gridShown} fr` : ""}
            <span role="button" onClick={() => gridOp({ op: "shift", frames: -Math.round(fpbOf(lk[active]) / 2) })} style={btn(false, { fontSize: 16 })}>&lt;1/2</span>
            <span role="button" onClick={() => gridOp({ op: "shift", frames: Math.round(fpbOf(lk[active]) / 2) })} style={btn(false, { fontSize: 16 })}>1/2&gt;</span>
            <span role="button" onClick={() => { const dk = decks[lk[active]]; if (dk) gridOp({ op: "set_downbeat", frame: dk.cue_s * (dets[lk[active]]?.sample_rate ?? 44100) }); }} style={btn(false, { fontSize: 16 })}>SNAP GRID(CUE)</span>
          </div>}
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 444, height: cfg.four && four ? 238 : 238, display: "flex", flexWrap: "wrap", gap: 4 }}>
          {cfg.four && four
            ? [0, 1, 2, 3].map((k) => <div key={k} style={{ width: "calc(50% - 2px)", height: 117, overflow: "hidden" }}><div style={{ fontSize: 15, color: deckCol(k) }}>DECK {k + 1} {decks[k]?.title ?? ""}</div>{overall(k, 82)}</div>)
            : <div style={{ display: "flex", gap: 4, width: "100%" }}>{deckInfo(0)}{deckInfo(1)}</div>}
        </div>
      </>}
      {page === "beatfx" && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 44, height: 640, display: "flex", gap: 10, padding: 8, boxSizing: "border-box" }}>
          <div style={{ width: 330, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ background: "#151515", padding: 12, fontSize: 34, textAlign: "center", color: bOn ? "#7fd4ff" : "#fff" }}>{fxName}</div>
            <div style={{ fontSize: 15, color: "#888" }}>BEAT FX BANK</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {bank.map((b, i) => <span key={i} role="button" aria-label={`Beat FX bank ${i + 1}: ${b == null ? "empty" : SEL[b][1]}`} onClick={() => bankTouch(i)}
                style={btn(b != null && b === sIdx, { height: 54, border: `1px solid ${bankDel && b != null ? "#ff3a2a" : b == null ? "#444" : "#ddd"}`, fontSize: 18, color: b == null ? "#666" : undefined })}>{b == null ? "—" : SEL[b][1]}</span>)}
            </div>
            <span role="button" aria-label="Beat FX bank: deregister" onClick={() => setBankDel((x) => !x)} style={btn(bankDel, { height: 40, fontSize: 17 })}>✕ DEREGISTER</span>
            <span role="button" aria-label="Beat FX hold" aria-pressed={cfg.hold} onClick={() => setCfg((c) => ({ ...c, hold: !c.hold }))} style={btn(cfg.hold, { height: 54, fontSize: 20 })}>HOLD</span>
            <span role="button" aria-label="Beat FX quantize" aria-pressed={cfg.quantFx} onClick={() => setCfg((c) => ({ ...c, quantFx: !c.quantFx }))} style={btn(cfg.quantFx, { height: 54, fontSize: 20 })}>QUANTIZE</span>
          </div>
          <div role="slider" aria-label="Beat FX XY-PAD" aria-valuetext={xy ? `touched ${unit === "rev" ? `filter cut-off ${Math.round(xy.x * 100)}%` : valTxt(list[Math.floor(xy.x * list.length)])}, ${xy.y < 0.5 ? `high-pass ${Math.round((0.5 - xy.y) * 200)}%` : `low-pass ${Math.round((xy.y - 0.5) * 200)}%`}` : "released"} tabIndex={0}
            title="Beat FX XY-PAD: X = beat value (REVERB: filter cut-off); Y = high-pass (upper half, beat_fx_hpf) / low-pass (lower half, beat_fx_lpf) on the wet signal of DELAY / ECHO / PING PONG / SPIRAL / REVERB / HELIX. TRANS, FILTER, FLANGER, PHASER, PITCH, ROLLs and VINYL BRAKE have no wet filter in the engine: for them Y selects the FX frequency band instead. The manual only says Y = high-pass filter, low-pass filter, not which half is which: top = HPF is this app's orientation."
            style={{ flex: 1, position: "relative", border: "1px solid #666", background: "repeating-linear-gradient(90deg,#111 0 1px,transparent 1px 10%),#070707", touchAction: "none", cursor: "crosshair" }}
            onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ } const [x, y] = xyOf(e); xyDown(x, y); }}
            onPointerMove={(e) => { if (padHold.current) { const [x, y] = xyOf(e); xyAt(x, y); } }}
            onPointerUp={xyUp} onPointerCancel={xyUp}>
            <div style={{ position: "absolute", left: 8, top: 6, fontSize: 16, color: "#888" }}>X: {unit === "rev" ? "SIZE" : "BEAT"} · Y: HPF (top) / LPF (bottom)</div>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 4, display: "flex", fontSize: 15, color: "#aaa" }}>{list.map((b, i) => <span key={i} style={{ flex: 1, textAlign: "center" }}>{unit === "rev" ? "" : valTxt(b)}</span>)}</div>
            {xy && <div style={{ position: "absolute", left: `${xy.x * 100}%`, top: `${xy.y * 100}%`, width: 40, height: 40, marginLeft: -20, marginTop: -20, borderRadius: 20, background: "#7fd4ffaa" }} />}
          </div>
        </div>
      )}
      {listPage && (() => {
        const rows = 13, start = Math.max(0, Math.min(cur - 6, items.length - rows));
        return (
          <div style={{ position: "absolute", left: 0, right: 0, top: 44, height: 640, background: "#0a0a0a" }}>
            <div style={{ display: "flex", height: 34, alignItems: "center", gap: 14, padding: "0 10px", background: "#161616", fontSize: 18, color: "#ddd" }}>
              <span role="button" onClick={back} style={{ cursor: "pointer" }}>◀</span>
              <span style={{ color: "#999" }}>{stack.map((s) => s.title).join(" › ")}</span>
              <span style={{ flex: 1 }} />
              {top?.tracks && <span style={{ color: "#999" }}>SORT: {sortBy}</span>}
              {filterOn && <span style={{ color: GREEN }}>TRACK FILTER</span>}
              {jumpMode && <span style={{ color: ORANGE }}>{top?.tracks && sortBy !== "BPM" ? "ALPHABET JUMP" : "PAGE JUMP"}</span>}
            </div>
            {page === "search" && <div style={{ padding: "6px 10px" }}><input aria-label="Search keyword" value={query} placeholder="Type a keyword (title / artist)" onChange={(e) => runSearch(e.target.value)}
              style={{ width: "100%", fontSize: 22, height: 34, background: "#111", color: "#fff", border: "1px solid #555", padding: "0 8px", boxSizing: "border-box" }} /></div>}
            <div role="listbox" aria-label="Track list">
              {items.slice(start, start + (page === "search" ? rows - 1 : rows)).map((it, i) => {
                const idx = start + i, sel = idx === cur, tk = it.track;
                const onDeck = tk ? [0, 1, 2, 3].filter((k) => decks[k]?.asset_id === tk.id) : [];
                return (
                  <div key={idx} role="option" aria-selected={sel} onClick={() => { if (sel) openItem(it); else setCur(idx); }}
                    style={{ display: "flex", alignItems: "center", gap: 12, height: 44, padding: "0 10px", fontSize: 21, cursor: "pointer", background: sel ? "#1f6fd6" : idx % 2 ? "#0e0e0e" : "#121212", color: history.some((h) => h.id === tk?.id) ? "#7fe08a" : "#f0f0f0" }}>
                    {tk && <span style={{ width: 20, color: "#ffd24a" }}>{tagIds.includes(tk.id) ? "✓" : ""}</span>}
                    <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tk ? "♪ " : "▸ "}{it.label}</span>
                    {onDeck.map((k) => <span key={k} style={{ background: deckCol(k), color: "#000", padding: "0 6px", fontSize: 16 }}>{k + 1}</span>)}
                    <span style={{ width: 260, color: "#bbb", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.right}</span>
                    {tk && <span style={{ width: 70, textAlign: "right" }}>{tk.bpm ? tk.bpm.toFixed(1) : "—"}</span>}
                    {tk && <span style={{ width: 54, textAlign: "right", color: masterDet?.summary?.camelot && camRel(tk.camelot, masterDet.summary.camelot) ? GREEN : "#ddd" }}>{tk.camelot ?? "—"}</span>}
                  </div>
                );
              })}
              {!items.length && <div style={{ padding: 20, fontSize: 22, color: "#888" }}>{page === "search" ? "Enter a keyword" : filterOn ? "No tracks match the track filter" : "No items"}</div>}
            </div>
          </div>
        );
      })()}
      {page === "source" && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 44, height: 640, padding: 20, boxSizing: "border-box", fontSize: 24 }}>
          <div role="button" onClick={() => openPage("browse")} style={{ background: "#1f6fd6", padding: "10px 16px", cursor: "pointer", marginBottom: 10 }}>▣ SUBMOTIF LIBRARY</div>
          {["USB1", "USB2", "USB3", "rekordbox (LINK)", "CloudDirectPlay", "SOFTWARE CONTROL"].map((s) => <div key={s} style={{ background: "#151515", color: "#555", padding: "10px 16px", marginBottom: 10 }} title={NA("USB media, PC links, cloud and DJ-software control — tracks come from the Library")}>{s} — not available</div>)}
        </div>
      )}
      {setPage2 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 44, height: 640, overflow: "hidden", padding: "6px 10px", boxSizing: "border-box", columnCount: 2, columnGap: 14 }}>
          {settings.slice(Math.max(0, setCursor - 22), Math.max(0, setCursor - 22) + 28).map(([name, val, act], i) => {
            const idx = Math.max(0, setCursor - 22) + i;
            return (
              <div key={name} role="button" aria-label={`${name}: ${val}`} aria-disabled={!act} title={act ? undefined : NA("device setting with no SUBMOTIF equivalent (or hardware the app does not have)")}
                onClick={() => { setSetCursor(idx); act?.(); }}
                style={{ display: "flex", justifyContent: "space-between", height: 40, alignItems: "center", padding: "0 10px", fontSize: 18, cursor: act ? "pointer" : "not-allowed", breakInside: "avoid",
                  background: idx === setCursor ? "#1f6fd6" : "#141414", color: act ? "#eee" : "#555", marginBottom: 4 }}>
                <span>{name}</span><span style={{ color: act ? "#ffd24a" : "#555" }}>{val}</span>
              </div>
            );
          })}
        </div>
      )}
      {info && (() => {
        const k = lk[active], sm = dets[k]?.summary;
        const rows: [string, string][] = sm ? [["TITLE", sm.title], ["ARTIST", sm.artist ?? "—"], ["BPM", sm.bpm ? sm.bpm.toFixed(2) : "—"], ["KEY", `${sm.key ?? "—"} ${sm.camelot ? `(${sm.camelot})` : ""}`],
          ["TIME", fmtTime(sm.duration_s)], ["FORMAT", sm.format ?? "—"], ["LOUDNESS", sm.lufs != null ? `${sm.lufs.toFixed(1)} LUFS` : "—"]] : [];
        return <div style={{ position: "absolute", left: 240, top: 60, width: 800, background: "#0b0b0b", border: "1px solid #555", padding: 12, zIndex: 2 }}>
          <div style={{ fontSize: 20, color: "#9ab" }}>DECK {k + 1} — INFO</div>
          {rows.length ? rows.map(([a, b]) => <div key={a} style={{ display: "flex", fontSize: 22, height: 42, alignItems: "center", borderBottom: "1px solid #222" }}><span style={{ width: 160, color: "#888" }}>{a}</span>{b}</div>) : <div style={{ fontSize: 22, color: "#888" }}>No track loaded</div>}
        </div>;
      })()}
      {keyPop != null && (
        <div role="dialog" aria-label={`Key shift deck ${keyPop + 1}`} style={{ position: "absolute", left: 160, top: 120, background: "#111", border: "2px solid #888", padding: 14, display: "flex", gap: 10, alignItems: "center", zIndex: 3, fontSize: 22 }}>
          <span>DECK {keyPop + 1} KEY {keyName(keyPop)}</span>
          <span role="button" aria-label="Key shift down" onClick={() => set("key_shift", keyPop, Math.max(-12, Math.round(v("key_shift", keyPop, 0)) - 1))} style={btn(false, { width: 50, height: 44, fontSize: 26 })}>−</span>
          <span role="button" aria-label="Key shift up" onClick={() => set("key_shift", keyPop, Math.min(12, Math.round(v("key_shift", keyPop, 0)) + 1))} style={btn(false, { width: 50, height: 44, fontSize: 26 })}>+</span>
          <span role="button" aria-label="Key shift reset" onClick={() => { set("key_shift", keyPop, 0); upd(keyPop)({ ks: false }); }} style={btn(false, { height: 44 })}>RESET</span>
          <span role="button" onClick={() => setKeyPop(null)} style={btn(false, { height: 44 })}>✕</span>
        </div>
      )}
      {menu && (
        <div role="menu" aria-label={menu.title} style={{ position: "absolute", left: 420, top: 100, width: 440, background: "#111", border: "2px solid #888", zIndex: 3 }}>
          <div style={{ fontSize: 18, padding: "6px 12px", color: "#aaa", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{menu.title}</div>
          {menu.items.map(([lb, act], i) => <div key={lb} role="menuitem" onClick={act} style={{ fontSize: 22, padding: "8px 14px", cursor: "pointer", background: i === menu.cursor ? "#1f6fd6" : "transparent" }}>{lb}</div>)}
        </div>
      )}
      {chPop != null && (
        <div role="dialog" aria-label={`Channel ${chPop + 1} settings`} style={{ position: "absolute", left: 300, top: 470, background: "#111", border: "2px solid #888", padding: 12, zIndex: 3, fontSize: 19, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>INPUT
            {(chPop >= 2 ? [`DECK ${chPop + 1}`, "LINE", "PHONO", "Bluetooth"] : [`DECK ${chPop + 1}`]).map((s, i) => (
              <span key={s} role="button" aria-label={`Channel ${chPop + 1} input ${s}`} aria-disabled={i > 0} title={i ? NA("LINE / PHONO / Bluetooth inputs (hardware inputs) — each channel plays its deck") : undefined}
                style={btn(i === 0, { height: 36, fontSize: 17, opacity: i ? 0.4 : 1, cursor: i ? "not-allowed" : "pointer" })}>{s}</span>))}
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }} role="radiogroup" aria-label={`Channel ${chPop + 1} crossfader assign`}>CROSSFADER ASSIGN
            {([["A", 1], ["THRU", 0], ["B", 2]] as [string, number][]).map(([s, val]) => (
              <span key={s} role="radio" aria-checked={Math.round(v("xf_assign", chPop, 0)) === val} aria-label={`Channel ${chPop + 1} crossfader assign: ${s}`} onClick={() => set("xf_assign", chPop, val)}
                style={btn(Math.round(v("xf_assign", chPop, 0)) === val, { height: 36, fontSize: 17, width: 70 })}>{s}</span>))}
            <span role="button" onClick={() => setChPop(null)} style={btn(false, { height: 36 })}>✕</span>
          </div>
        </div>
      )}
      {fxChPop && (
        <div role="radiogroup" aria-label="Beat FX channel" style={{ position: "absolute", right: 8, top: 560, background: "#111", border: "2px solid #888", padding: 10, zIndex: 3, display: "flex", gap: 6 }}>
          {CHS.map(([lb, bit]) => {
            const ok = bit != null && (bit === 64 || [1, 2, 4, 8].indexOf(bit) < n);
            return <span key={lb} role="radio" aria-checked={bit === bTarget} aria-label={`Beat FX channel ${lb}`} aria-disabled={!ok} title={bit == null ? NA(MIC_WHY) : ok ? undefined : NA("channel not in use")}
              onClick={() => { if (ok) { set("beat_fx_target", 0, bit!); setFxChPop(false); } }} style={btn(bit === bTarget, { height: 40, fontSize: 18, opacity: ok ? 1 : 0.4, cursor: ok ? "pointer" : "not-allowed" })}>{lb}</span>;
          })}
        </div>
      )}
      {mixerInfo()}
    </div>
  );

  /** Deck display (virtual 480 × 273 px) above each deck section. */
  const deckLcd = (side: number) => {
    const k = layer[side], dk = decks[k], det = dets[k], has = !!dk?.has_track, u = ui[k];
    const [mm, ss, ms] = sec(cfg.remain ? (dk?.duration_s ?? 0) - (dk?.position_s ?? 0) : dk?.position_s ?? 0);
    const pitch = dk ? (dk.rate - 1) * 100 : 0;
    const loopB = dk?.loop_active ? Math.round((((dk.loop_end_s - dk.loop_start_s) * (det?.sample_rate ?? 44100)) / fpbOf(k)) * 64) / 64 : u.loopB;
    const trkNo = dk?.asset_id ? libCache.current.findIndex((x) => x.id === dk.asset_id) + 1 : 0;
    const m = msg[k];
    return (
      <div style={{ width: 480, height: 273, transform: `scale(${L(325) / 480})`, transformOrigin: "0 0", background: "#000", color: "#eee", fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif", position: "relative", ...lcdF(cfg.deckLcd) }}>
        <div style={{ position: "absolute", left: 6, top: 6, width: 72, fontSize: 14, lineHeight: 1.15, color: "#bbb" }}>
          <div>{dk?.loop_active ? <span style={{ color: ORANGE }}>LOOP</span> : "BEAT LOOP"}</div><div style={{ fontSize: 28, color: dk?.loop_active ? ORANGE : "#fff" }}>{bt(loopB)}</div>
          <div>BEAT JUMP</div><div style={{ fontSize: 28, color: "#fff" }}>{bt(u.jumpB)}</div>
          <div style={{ color: u.quant ? (dk?.grid_valid ? RED : "#777") : "#333", fontSize: 18, marginTop: 4 }}>Q {bt(cfg.qBeat)}</div>
        </div>
        <div style={{ position: "absolute", left: 86, top: 6, right: 6, height: 26, display: "flex", gap: 8, fontSize: 14, alignItems: "center" }}>
          <span style={{ border: `1px solid ${cfg.autoCue ? "#fff" : "#333"}`, color: cfg.autoCue ? "#fff" : "#333", padding: "0 4px" }}>A.CUE</span>
          <span style={{ color: "#bbb" }}>TRACK <span style={{ color: "#fff", fontSize: 18 }}>{trkNo ? String(trkNo).padStart(2, "0") : "--"}</span></span>
          <span style={{ color: "#bbb" }}>{cfg.playMode}</span>
          <span style={{ flex: 1 }} />
          <span style={{ background: deckCol(k), color: "#000", padding: "0 6px", fontWeight: 700 }}>{k + 1}</span>
        </div>
        <div style={{ position: "absolute", left: 86, top: 38, width: 80, height: 80, background: has ? "linear-gradient(135deg,#ff7ab8,#c42a62 50%,#3a0a22)" : "#151515" }} />
        <div style={{ position: "absolute", left: 176, top: 36, width: 196, lineHeight: 1 }}>
          <div style={{ fontSize: 14, color: "#bbb" }}>{cfg.remain ? "REMAIN" : "TIME"}</div>
          <div style={{ fontSize: 46, color: cfg.remain && has && (dk?.duration_s ?? 0) - (dk?.position_s ?? 0) < 30 ? "#ff4a3a" : "#fff" }}>{has ? `${mm}:${ss}` : "--:--"}<span style={{ fontSize: 20 }}>.{has ? ms.slice(0, 2) : "--"}</span></div>
          <div style={{ fontSize: 18, marginTop: 6, color: "#ddd" }}>KEY {keyName(k)} <span style={{ color: dk?.keylock ? RED : "#333", marginLeft: 6 }}>MT</span></div>
        </div>
        <div style={{ position: "absolute", right: 6, top: 38, width: 96, textAlign: "right", lineHeight: 1.1 }}>
          <div style={{ fontSize: 13 }}><span style={{ background: "#e83a2a", color: "#fff", padding: "0 4px" }}>{u.range === 100 ? "WIDE" : `±${u.range}`}</span></div>
          <div style={{ fontSize: 20, marginTop: 2 }}>{u.reset ? "0.00" : `${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}`}%</div>
          <div style={{ fontSize: 13, marginTop: 4, background: dk?.is_master ? ORANGE : "transparent", color: "#000", textAlign: "center" }}>{dk?.is_master ? "MASTER" : ""}</div>
          <div style={{ fontSize: 30, color: dk?.is_master ? ORANGE : "#fff", border: "1px solid #666", padding: "0 3px" }}>{dk?.bpm ? (dk.bpm * (dk.rate || 1)).toFixed(1) : "--.-"}</div>
        </div>
        {m && <div style={{ position: "absolute", left: 86, right: 6, top: 124, fontSize: 17, color: "#ffd24a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.text}</div>}
        <div style={{ position: "absolute", left: 86, right: 6, bottom: 8 }}>{overall(k, 64)}</div>
      </div>
    );
  };

  // ---- render
  const live = (c: number) => c < n;
  const sh = (side: number) => (b: boolean) => setShift((s) => s.map((x, i) => (i === side ? b : x)));
  const sqm = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, { key, ...extra }: Record<string, any> = {}) =>
    <SPush key={key ?? `${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.7} label={label} size={1.8} fill="url(#oq-key)" ring="#0a0a0a" ringWidth={0.4} textColor="#e6e6e6" {...extra} />;
  const two = (cx: number, a: string, b: string, size: number) => [<tspan key="a" x={X(cx)} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={X(cx)} dy={size * 1.1}>{b}</tspan>];

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      const id = e.dataTransfer.getData("text/submotif-asset");
      if (!id) return;
      const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
      loadTo(layer[e.clientX - r.left < r.width / 2 ? 0 : 1], id);
    }}>
      {[0, 1, 2, 3].map((k) => <DeckBrain key={k} k={k} d={decks[k]} tr={tr} detail={dets[k]} reload={() => reloadDet(k)} cfg={cfg} ui={ui[k]} set={set} pend={pend} trackStep={trackStep} />)}
      <Unit w={W} h={H} bg={BG} label="OPUS-QUAD all-in-one DJ system" className="lic-unit">
        {/* ---- screen module */}
        {sqm(1054, 88, 1134, 114, "WAVEFORM", { size: 1.7, aria: "Waveform", lit: page === "wave", color: "#d8d8d8", onClick: () => { setMenu(null); setPage("wave"); } })}
        {sqm(1054, 170, 1134, 197, "BEAT FX", { size: 1.8, aria: "Beat FX screen", lit: page === "beatfx", color: "#d8d8d8", onClick: () => openPage("beatfx") })}
        {sqm(1054, 254, 1134, 282, "SHORTCUT", { size: 1.6, aria: "Shortcut (hold: utility)", lit: page === "shortcut" || page === "utility", color: "#d8d8d8",
          ...hold("sc", () => openPage(page === "utility" ? "utility" : "shortcut"), () => openPage("utility")), title: "SHORTCUT: shortcut settings; press and hold = UTILITY" })}
        <Kn x={1093} y={420} r={24} aria="Smooth echo level" value={seLevel} min={0} max={1} def={0.7} format={(x) => (x < 0.01 ? "−∞" : `${Math.round(x * 100)}%`)} onChange={setSeLevel}
          title={`SMOOTH ECHO level ${Math.round(seLevel * 100)}% (echo via the send/return delay)`} />
        {sqm(1063, 497, 1125, 529, "ON", { size: 2.2, fill: "#0e0e0e", aria: "Smooth echo on (hold: setting)", lit: seOn, color: "#f2f2f2", ...hold("se", () => setSeOn((x) => !x), () => openPage("smooth"), 1000),
          title: `SMOOTH ECHO ON (${seOn ? "lit" : "off"}): echo when the trigger (${seTrig}) happens, fading over ${seBeats} beats; press and hold (1 s) = settings` })}
        <SScreen x={X(1213)} y={Y(100)} w={L(731)} h={L(445)}>{screen}</SScreen>
        {sqm(2011, 88, 2072, 120, "SOURCE", { size: 1.6, aria: "Source", lit: page === "source", color: "#d8d8d8", onClick: () => openPage("source") })}
        {sqm(2084, 88, 2142, 120, "BROWSE", { size: 1.6, aria: "Browse", lit: page === "browse", color: "#d8d8d8", onClick: () => openPage("browse") })}
        {sqm(2011, 165, 2072, 197, "PLAYLIST", { size: 1.5, aria: "Playlist", lit: page === "playlist", color: "#d8d8d8", onClick: () => openPage("playlist") })}
        {sqm(2084, 165, 2142, 197, "TAG LIST", { size: 1.5, aria: "Tag list", lit: page === "tag", color: "#d8d8d8", onClick: () => openPage("tag") })}
        {sqm(2010, 243, 2071, 284, "", { aria: "Back (hold: top level)", ...hold("back", back, backHold), title: "BACK: next level up; press and hold = top level" })}
        {sqm(2084, 243, 2142, 284, "", { aria: "Tag track", ...hold("tag",
          () => (listPage ? (hiTrack ? toggleTag(hiTrack.id) : undefined) : toggleTag(decks[layer[active]]?.asset_id)),
          () => (page === "tag" && hiTrack ? toggleTag(hiTrack.id, true) : listPage && hiTrack ? toggleTag(hiTrack.id) : undefined)),
          title: "TAG TRACK: add / remove the highlighted track (or the active deck's track) to/from the Tag list; on the Tag List screen press and hold removes" })}
        <Enc x={2078} y={347} r={47} ring="#e8a878" aria="Smart rotary selector" onTurn={onTurn} onPress={onPress} onHold={onHold}
          title="Smart rotary selector: turn = move the cursor (waveform: zoom, Grid Adjust: beatgrid; Beat FX screen: effect); press = select; press and hold = Alphabet/Page Jump or Grid Adjust" />
        {[0, 1].map((side) => sqm(side ? 2085 : 2012, 497, side ? 2142 : 2069, 531, side ? "2/4" : "1/3", { key: `load${side}`, size: 2.0, fill: "#0a0a0a", ring: deckCol(layer[side]), ringWidth: 0.6, textColor: deckCol(layer[side]),
          aria: `Load ${side ? "2/4" : "1/3"} (deck ${layer[side] + 1})`, onClick: () => loadKey(side), title: `LOAD ${side ? "2/4" : "1/3"}: load the highlighted track to deck ${layer[side] + 1}; press twice = INSTANT DOUBLES` }))}

        {/* ---- ZONE / BOOTH, USB */}
        <Kn x={208} y={390} r={24} aria="Zone level" value={0} min={0} max={1} def={0} {...DEAD("ZONE output (a separate hardware output SUBMOTIF does not have)")} />
        <Kn x={208} y={503} r={24} aria="Booth level" value={v("booth_db", 0, -60)} min={-60} max={0} def={-60} format={dbFmt} onChange={(x) => set("booth_db", 0, x)} title={`${BOOTH} — BOOTH level ${dbFmt(v("booth_db", 0, -60))}`} />
        {[2870, 2960].map((cx, i) => <rect key={cx} x={X(cx - 33)} y={Y(322)} width={L(66)} height={L(56)} fill="transparent"><title>{NA(`USB ${i + 1} storage port — tracks come from the Library`)}</title></rect>)}
        {/* ---- deck displays */}
        {[0, 1].map((side) => <SScreen key={`lcd${side}`} x={X(476 + (side ? DX : 0))} y={Y(383)} w={L(325)} h={L(185)}>{deckLcd(side)}</SScreen>)}
        {/* ---- deck sections */}
        {[0, 1].map((side) => {
          const k = layer[side];
          return <DeckSection key={`${side}-${k}`} side={side} k={k} layer={k} four={four} pickDeck={pickDeck} d={decks[k]} tr={tr} detail={dets[k]} reload={() => reloadDet(k)} ui={ui[k]} upd={upd(k)} cfg={cfg}
            v={v} set={set} flash={flash} shift={shift[side]} setShift={sh(side)} instDoubles={instDoubles} trackStep={trackStep} masterKey={masterDet?.summary?.camelot} echo={echo}
            deckCol={deckCol} hcCall={hcCall[k]} setHcCall={(b) => setHcCall((x) => x.map((y, i) => (i === k ? b : y)))} />;
        })}

        {/* ---- MIC (no microphone input in the app) */}
        {([["Mic 1 level", 666], ["Mic EQ hi", 740], ["Mic EQ mid", 810], ["Mic EQ low", 878]] as [string, number][]).map(([a, y]) => <Kn key={a} x={1241} y={y} r={20} aria={a} value={0.5} min={0} max={1} def={0.5} {...DEAD(MIC_WHY)} />)}
        <Slide x0={1216} y0={944} x1={1273} y1={967} labels={["OFF", "ON", "TALKOVER"]} value={0} aria="Mic off/on/talkover" title={NA(MIC_WHY)} />
        <Led x={1269} y={920} r={4} color="#ff2020" off="#3a0a0c" title={`MIC indicator — ${NA(MIC_WHY)}`} />
        {/* ---- channel strips (3 1 2 4) */}
        {CX.map((cx, i) => {
          const c = STRIP_CH[i], ok = live(c), off = DEAD("channel not in use");
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              <Kn x={cx} y={665} r={21} centre={0} aria={`Channel ${c + 1} trim`} value={Math.max(-24, v("trim", c, 0))} min={-24} max={9} def={0} format={(x: number) => (x <= -23.95 ? "−∞ dB (off)" : dbFmt(x))} {...(ok ? { onChange: (x: number) => set("trim", c, x) } : off)} />
              {profile.bands.slice(0, 3).map((b, j) => {
                const floor = b.kill ? -26 : b.min;
                return <Kn key={b.control} x={cx} y={[754, 847, 940][j]} r={23} centre={0} aria={b.control === "eq_lo" ? `Channel ${c + 1} low` : `Channel ${c + 1} ${b.label}`}
                  value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                  format={(x) => (b.kill && x <= floor ? (eqIso ? "−∞ (isolator kill)" : "−26 dB") : dbFmt(x))}
                  {...(ok ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? (eqIso ? -80 : -26) : x) } : off)} />;
              })}
              <Kn x={cx} y={1057} r={24} gold centre={0} aria={`Channel ${c + 1} color`} value={colorOf(c)} min={-1} max={1} def={0}
                format={(x) => (Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(x) * 100)}`)} {...(ok ? { onChange: (x: number) => turnColor(c, x) } : off)} />
              {meter(METER_X[i], 731, 22.8, ok ? t?.decks?.[c]?.peak ?? 0 : 0, `Channel ${c + 1} level`)}
              <SPush x={X(cx - 37)} y={Y(1137)} w={L(74)} h={L(27)} rx={0.6} label="" fill="#3a3a3a" ring="#0a0a0a" ringWidth={0.4} color="#ffffff"
                lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`} {...(ok ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)}
                title={`CUE: monitor channel ${c + 1} in the headphones (${v("cue", c, 0) > 0.5 ? "lit" : "off"})`} />
              <SFader x={X(cx) - L(4)} y={Y(1229)} w={L(8)} h={L(163)} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={L(66)} caph={L(29)}
                tickSide="none" capFill="url(#oq-fcap)" capLine="#eaeaea" slotFill="#000" format={(x) => `${Math.round(x * 100)}%`} onChange={ok ? (x) => moveFader(c, x) : undefined} />
            </g>
          );
        })}
        {/* ---- master */}
        <Kn x={1912} y={665} r={21} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={5} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <rect x={X(1900)} y={Y(714)} width={L(28)} height={L(14)} rx={0.3} fill={clip ? "#ff2030" : "#3a0a0e"} role="img" aria-label={`Master clip${clip ? " (blinking)" : ""}`}>
          {clip && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur="0.5s" repeatCount="indefinite" />}
        </rect>
        <text x={X(1914)} y={Y(721) + 0.5} fontSize={1.3} fill="#fff" textAnchor="middle" style={{ pointerEvents: "none" }}>CLIP</text>
        {meter(1887, 740, 21.8, mPeak[0] ?? 0, "Master level left")}
        {meter(1941, 740, 21.8, mPeak[1] ?? 0, "Master level right")}
        {/* ---- crossfader */}
        <SFader x={X(1505)} y={Y(1516)} w={L(146)} h={L(10)} horizontal capw={L(41)} caph={L(72)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
          centerDetent tickSide="none" capFill="url(#oq-xcap)" capLine="#f4f4f4" slotFill="#000"
          format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={moveXf} />
        {/* ---- SOUND COLOR FX */}
        {SCFX.map(([nm, id, cx, cy]) => {
          const sel = scOn && fx === id;
          return <SPush key={nm} x={X(cx - 25)} y={Y(cy - 12)} w={L(50)} h={L(24)} rx={0.5} label={nm === "DUB ECHO" ? two(cx, "DUB", "ECHO", 1.2) : nm} size={1.3} fill="#141414" ring="#cfd6ff" ringWidth={0.4}
            textColor="#f0f0f0" color="#f4f4f4" litText="#111" lit={sel} blink={sel} aria={`Sound color FX ${nm}`} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (blinking) — press again to turn SOUND COLOR FX off` : `Select ${nm} (applies to CH 1–4 with the COLOR knobs)`} />;
        })}
        <Kn x={1242} y={1234} r={22} aria="Sound color FX parameter" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />
        {/* ---- HEADPHONES */}
        <Kn x={1242} y={1348} r={22} aria="Headphones mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} centre={0.5} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}% master`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Kn x={1242} y={1453} r={22} aria="Headphones level" value={v("cue_db", 0, -10)} min={-60} max={0} def={-10} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        {/* ---- BEAT FX */}
        <Enc x={1913} y={1057} r={24} aria="Beat FX select" onTurn={(dd) => pickType((sIdx + dd + SEL.length) % SEL.length)} text={fxName} title={`FX SELECT: ${fxName} (turn to select a Beat FX)`} />
        <SPush cx={X(1913)} cy={Y(1146)} r={L(21)} label="TAP" size={1.7} fill="#141414" ring="#cfcfcf" ringWidth={0.5} textColor="#e8e8e8" color="#f2f2f2" litText="#111" lit={tapHeld} aria="Beat FX tap (SHIFT: auto)"
          onDown={onTap} onUp={() => setTapHeld(false)} title={`TAP: tap 3+ times to set the BPM (beat → 1/1); hold + TIME = BPM ±1, hold + BEAT ◀▶ = ±0.1; SHIFT + TAP = AUTO. Now ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM`} />
        {sqm(1853, 1199, 1901, 1229, "◀", { size: 2.0, aria: "Beat left", onClick: () => step(-1), title: tapHeld ? "BPM −0.1" : "Shorter beat value" })}
        {sqm(1924, 1199, 1969, 1229, "▶", { size: 2.0, aria: "Beat right", onClick: () => step(1), title: tapHeld ? "BPM +0.1" : "Longer beat value" })}
        <Kn x={1913} y={1294} r={22} aria="Beat FX time" value={timeU} min={0} max={1} def={unit === "beat" ? Math.log(Math.min(hi, Math.max(lo, beatMs)) / lo) / Math.log(hi / lo) : 0.5}
          format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : unit === "beat" ? `${fmtMs(msNow)} ms` : `${valTxt(bTime)}`)} onChange={onTime} />
        <Kn x={1913} y={1414} r={22} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
          format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
        <SPush cx={X(1913)} cy={Y(1524)} r={L(36)} label="" fill="#141414" ring={bOn ? GOLD : GOLD_D} ringWidth={2.2} color="#141414" lit={false} blink={bOn} aria={`Beat FX on/off${bOn ? " (on)" : ""}`} onClick={onOff}
          title={`Beat FX ${bOn ? "on (blinking)" : "off"} — ${fxName} → ${CHS[chsIdx][0]}`} />
      </Unit>
    </div>
  );
}
