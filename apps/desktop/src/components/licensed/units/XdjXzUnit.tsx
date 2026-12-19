// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale XDJ-XZ professional all-in-one DJ system (2 decks with
// large jog wheels and on-jog displays, 7" touch screen, 4-channel mixer whose channels 3/4 are external inputs). Geometry: every
// position below is measured in pixels on the top-panel drawing of the official operating instructions (XDJ-XZ_DRI1625B, p. 29
// "Part names and functions", rendered at 600 dpi: body spans x 779…3504, screen-module top y 1076, front edge y 2524) and
// converted with X()/Y()/L() to the spec width of 878 mm (spec: 878 × 466.1 × 118.4 mm W × D × H). Colours sampled from the
// official top-view product image. No manufacturer or third-party logos are drawn. Behaviour follows the same manual (behaviour
// table: scratchpad/behaviour/lic-xdjxz.md). SUBMOTIF decks 1/2 play channels 1/2; channels 3/4 (external LINE/PHONO/USB inputs),
// microphones, AUX, USB media, PRO DJ LINK and Master Rec are drawn but disabled.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { api, errText, fmtTime, type CueInfo, type DeckView, type TrackDetail, type TrackSummary, type TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { dbFmt, NA, type ControllerProps, type S } from "./common";

// --- drawing-pixel → millimetre mapping ------------------------------------------------------------------------------
const K = 878 / 2725;
const X = (p: number) => (p - 779) * K;
const Y = (q: number) => (q - 1076) * K;
const L = (p: number) => p * K;
const W = 878, H = +((2524 - 1076) * K).toFixed(1);   // 466.6 mm
const DX = [0, 1791];                                  // deck 2 = deck 1 shifted right by 1791 px
const JX = 1246, JY = 1849, JR = 338;                  // deck-1 jog centre and outer radius (px)
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const INK = "#e2e2e2", DIM = "#9a9a9a", LINE = "#3c4044";
const ORANGE = "#ff9a1e", GREEN = "#2fe04e", BLUE = "#2e86ff", RED = "#ff2b3b";
const BOOTH = "Booth output: interface outputs 5/6";
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });
const EXT = (c: number) => `channel ${c} is the unit's external CH${c} input (LINE / PHONO / USB) — SUBMOTIF's decks 1/2 play channels 1/2`;

// --- static artwork helpers (drawing-px coordinates) -------------------------------------------------------------------
type TO = { a?: "start" | "middle" | "end"; w?: number; c?: string; ls?: number };
const tx = (x: number, y: number, s: string, size = 2.6, o: TO = {}) =>
  `<text x="${f(X(x))}" y="${f(Y(y) + size * 0.36)}" font-size="${size}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 600}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, c = INK, w = 0.35) =>
  `<path d="M${f(X(x1))} ${f(Y(y1))}L${f(X(x2))} ${f(Y(y2))}" stroke="${c}" stroke-width="${w}" fill="none"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "none", rx = 0.8, sw = 0.4) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", sw = 0.4) =>
  `<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(L(r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
/** Inverted legend (light box, dark text) as printed under IN/OUT, LOOP CUTTER, CALL, DELETE, WAKE UP. */
const tag = (x: number, y: number, w: number, s: string, size = 2.0) => box(x - w / 2, y - 7, x + w / 2, y + 7, "#d8d8d8", "none", 0.5) + tx(x, y, s, size, { c: "#111", w: 700 });
/** Printed knob scale: 11 dots over ±135°, optional centre line. */
const dots = (x: number, y: number, R: number, top: "dot" | "line" = "dot") => {
  let s = "";
  for (let a = -135; a <= 135; a += 27) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && top === "line") s += `<path d="M${f(X(x))} ${f(Y(y) - L(R) - 0.9)}v1.8" stroke="${INK}" stroke-width=".45"/>`;
    else s += `<circle cx="${f(X(x) + c * L(R))}" cy="${f(Y(y) + q * L(R))}" r=".3" fill="${INK}"/>`;
  }
  return s;
};
/** Rounded "pill" frame around a pair of round keys (TRACK SEARCH / SEARCH / BEAT SYNC). */
const pill = (x0: number, y0: number, x1: number, y1: number) =>
  `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" rx="${f(L(y1 - y0) / 2)}" fill="#0d0f10" stroke="#3a3e42" stroke-width=".45"/>`;

const DEFS = `<defs>
<linearGradient id="xz-body" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1b1e21"/><stop offset=".5" stop-color="#131517"/><stop offset="1" stop-color="#0f1113"/></linearGradient>
<linearGradient id="xz-deck" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#181c1f"/><stop offset=".5" stop-color="#111417"/><stop offset="1" stop-color="#0c0e10"/></linearGradient>
<linearGradient id="xz-top" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1a1d1f"/><stop offset=".45" stop-color="#0a0b0c"/><stop offset="1" stop-color="#050606"/></linearGradient>
<linearGradient id="xz-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#121518"/><stop offset="1" stop-color="#0d0f11"/></linearGradient>
<linearGradient id="xz-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#34373a"/><stop offset=".08" stop-color="#232628"/><stop offset="1" stop-color="#16181a"/></linearGradient>
<linearGradient id="xz-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#141618"/><stop offset="1" stop-color="#050506"/></linearGradient>
<radialGradient id="xz-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#4a4c4e"/><stop offset=".55" stop-color="#232425"/><stop offset="1" stop-color="#0e0f10"/></radialGradient>
<linearGradient id="xz-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".25" stop-color="#7a7a7b"/><stop offset=".48" stop-color="#d4d4d4"/><stop offset=".62" stop-color="#5c5c5d"/><stop offset=".82" stop-color="#bdbdbd"/><stop offset="1" stop-color="#4a4a4b"/></linearGradient>
<linearGradient id="xz-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e6e6e6"/><stop offset=".3" stop-color="#6e6e6e"/><stop offset=".5" stop-color="#c8c8c8"/><stop offset=".7" stop-color="#5a5a5a"/><stop offset="1" stop-color="#b0b0b0"/></linearGradient>
<radialGradient id="xz-plat" cx="50%" cy="50%" r="50%"><stop stop-color="#1c1f21"/><stop offset=".6" stop-color="#22262a"/><stop offset=".97" stop-color="#2d3236"/><stop offset="1" stop-color="#3c4146"/></radialGradient>
<linearGradient id="xz-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="xz-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9aa0a6"/><stop offset=".35" stop-color="#4a4f54"/><stop offset=".55" stop-color="#8c9298"/><stop offset=".8" stop-color="#3a3e42"/><stop offset="1" stop-color="#7d838d"/></linearGradient>
<radialGradient id="xz-art" cx="40%" cy="35%" r="75%"><stop stop-color="#5fb4ff"/><stop offset=".5" stop-color="#2a5fc4"/><stop offset="1" stop-color="#0a1a4a"/></radialGradient>
<linearGradient id="xz-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5d60"/><stop offset=".3" stop-color="#2e3134"/><stop offset=".5" stop-color="#1a1c1e"/><stop offset=".7" stop-color="#2e3134"/><stop offset="1" stop-color="#121314"/></linearGradient>
<linearGradient id="xz-tcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6a6a6a"/><stop offset=".2" stop-color="#454545"/><stop offset=".5" stop-color="#2e2e2e"/><stop offset=".8" stop-color="#454545"/><stop offset="1" stop-color="#202020"/></linearGradient>
<linearGradient id="xz-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#151515"/><stop offset=".35" stop-color="#3a3a3a"/><stop offset=".48" stop-color="#cfcfcf"/><stop offset=".6" stop-color="#3a3a3a"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="xz-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2a2a2a"/><stop offset=".35" stop-color="#6a6a6a"/><stop offset=".7" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
<linearGradient id="xz-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1e2124"/><stop offset="1" stop-color="#111315"/></linearGradient>
<linearGradient id="xz-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3d40"/><stop offset="1" stop-color="#232628"/></linearGradient>
<pattern id="xz-dots" width="1.2" height="1.2" patternUnits="userSpaceOnUse"><rect width="1.2" height="1.2" fill="#15181b"/><circle cx=".6" cy=".6" r=".22" fill="#2a2e32"/></pattern>
</defs>`;

function deckArt(k: number): string {
  const o = DX[k], s: string[] = [];
  const x = (p: number) => p + o;
  // panel
  s.push(box(x(797), 1400, x(1685), 2507, "url(#xz-deck)", "#2a2e32", 2, 0.4));
  // loop row
  s.push(tx(x(858), 1420, "IN/CUE", 2.6), tx(x(937), 1420, "OUT", 2.6), tx(x(1031), 1428, "RELOOP/EXIT", 2.3));
  s.push(ln(x(889), 1467, x(907), 1467), ln(x(968), 1467, x(1011), 1467), ln(x(1052), 1467, x(1095), 1467), tx(x(1100), 1467, "LOOP", 2.3, { a: "start" }));
  s.push(tag(x(858), 1512, 66, "IN ADJUST", 1.8), tag(x(937), 1512, 74, "OUT ADJUST", 1.8));
  s.push(tx(x(1265), 1467, "CUE/LOOP", 2.4), ln(x(1300), 1467, x(1315), 1467), tx(x(1365), 1433, "CALL", 2.4), ln(x(1343), 1467, x(1384), 1467));
  s.push(tx(x(1322), 1495, "1/2X", 1.9), tag(x(1363), 1495, 34, "LOOP", 1.7), tx(x(1402), 1495, "2X", 1.9));
  s.push(tx(x(1473), 1433, "DELETE", 2.3), tx(x(1533), 1433, "MEMORY", 2.3), ln(x(1412), 1467, x(1451), 1467), ln(x(1495), 1467, x(1518), 1467));
  s.push(tx(x(1637), 1414, "VINYL", 2.1), tx(x(1637), 1428, "SPEED ADJUST", 2.1), dots(x(1637), 1467, 27));
  s.push(tx(x(1612), 1503, "L", 1.9, { c: DIM }), tx(x(1662), 1503, "S", 1.9, { c: DIM }));
  s.push(tx(x(1638), 1527, "JOG MODE", 2.3), box(x(1602), 1535, x(1674), 1581, "none", "#3c4044", 1.2, 0.4));
  // 4/8 beat, slip, direction
  s.push(ln(x(878), 1558, x(898), 1558), tx(x(903), 1549, "• 4 / ━ 8BEAT", 2.1, { a: "start" }), tag(x(946), 1567, 86, "LOOP CUTTER", 1.8));
  s.push(tx(x(884), 1654, "SLIP", 2.4, { a: "start" }));
  s.push(tx(x(860), 1750, "DIRECTION", 2.3), box(x(822), 1761, x(898), 1810, "none", "#3c4044", 1.2, 0.4));
  // jog adjust, beat sync, tempo
  s.push(tx(x(1571), 1601, "JOG ADJUST", 2.3), dots(x(1571), 1638, 30), tx(x(1545), 1675, "LIGHT", 1.7, { c: DIM }), tx(x(1600), 1675, "HEAVY", 1.7, { c: DIM }));
  s.push(tx(x(1640), 1735, "BEAT SYNC", 2.3), pill(x(1592), 1752, x(1694), 1798));
  s.push(ln(x(1596), 1802, x(1596), 1815), ln(x(1596), 1815, x(1606), 1815), tx(x(1610), 1815, "▬ INST. DOUBLES", 1.8, { a: "start" }));
  s.push(tx(x(1631), 1921, "TEMPO", 2.3), tx(x(1631), 1936, "±6/±10/±16/WIDE", 1.7));
  s.push(tx(x(1629), 1988, "MASTER", 2.2), tx(x(1629), 2001, "TEMPO", 2.2));
  // shift, track search, search, cue, play
  s.push(box(x(822), 1980, x(898), 2028, "none", "#3c4044", 1.2, 0.4));
  s.push(tx(x(899), 2058, "TRACK SEARCH", 2.3), pill(x(846), 2070, x(952), 2120), tx(x(899), 2134, "SEARCH", 2.3), pill(x(846), 2144, x(952), 2194));
  s.push(circ(x(898), 2283, 60, "#0b0c0d", "#3a3e42", 0.5), tx(x(898), 2357, "PLAY / PAUSE", 2.3), circ(x(898), 2426, 60, "#0b0c0d", "#3a3e42", 0.5));
  // jog surround legends
  s.push(tx(x(1050), 2140, "−", 3.0), tx(x(1045), 2162, "REV", 2.1), tx(x(1442), 2140, "+", 3.0), tx(x(1448), 2162, "FWD", 2.1));
  s.push(`<path d="M${f(X(x(1075)))} ${f(Y(2138))}q${f(L(30))} ${f(L(22))} ${f(L(66))} ${f(L(34))}M${f(X(x(1417)))} ${f(Y(2138))}q${f(-L(30))} ${f(L(22))} ${f(-L(66))} ${f(L(34))}" stroke="${DIM}" stroke-width=".4" fill="none"/>`);
  // pad section
  s.push(tx(x(1246), 2210, "PAD MODE", 2.3), ln(x(1058), 2210, x(1200), 2210, DIM), ln(x(1292), 2210, x(1435), 2210, DIM));
  s.push(tag(x(1097), 2260, 40, "CALL", 1.7));
  s.push(ln(x(1058), 2483, x(1207), 2483, DIM), ln(x(1312), 2483, x(1435), 2483, DIM), tx(x(1232), 2483, "HOT CUE", 2.2), tag(x(1286), 2483, 44, "DELETE", 1.7));
  s.push(ln(x(1058), 2476, x(1058), 2483, DIM), ln(x(1435), 2476, x(1435), 2483, DIM));
  s.push(tx(x(1524), 2229, "TEMPO", 2.1), tx(x(1524), 2242, "RESET", 2.1));
  // tempo slider frame and scale
  s.push(box(x(1592), 2074, x(1672), 2474, "#121416", "#3a3e42", 2, 0.5), box(x(1602), 2084, x(1662), 2464, "#0c0d0e", "#2a2d30", 1.5, 0.3));
  for (let i = 0; i <= 32; i++) {
    const y = 2112 + i * (320 / 32), long = i % 8 === 0;
    s.push(ln(x(long ? 1606 : 1610), y, x(1616), y, "#8a8e92", 0.25), ln(x(1644), y, x(long ? 1654 : 1650), y, "#8a8e92", 0.25));
  }
  s.push(tx(x(1584), 2112, "−", 2.6), tx(x(1584), 2432, "+", 2.6), tx(x(1584), 2274, "0", 1.9), tx(x(1632), 2462, "TEMPO", 2.0));
  s.push(circ(x(JX), JY, JR + 7, "#0a0b0c", "#2e3236", 0.5));
  return s.join("");
}

function mixerArt(): string {
  const s: string[] = [];
  s.push(box(1703, 1490, 2585, 2507, "url(#xz-mix)", "#2a2e32", 1.5, 0.5));
  s.push(ln(1872, 1590, 1872, 2470, LINE, 0.5), ln(2408, 1590, 2408, 2470, LINE, 0.5));
  for (const xx of [2008, 2142, 2275]) s.push(ln(xx, 1590, xx, 2250, LINE, 0.45));
  // CH3 / CH4 input selectors
  for (const [cx, n] of [[1795, 3], [2492, 4]] as [number, number][]) {
    s.push(tx(cx, 1506, `CH ${n} INPUT`, 2.1), tx(cx - 24, 1523, "USB", 1.6), tx(cx + 2, 1523, "LINE", 1.7), tx(cx + 30, 1523, "PHONO", 1.7));
  }
  s.push(ln(1824, 1549, 1918, 1549, DIM, 0.35), ln(2366, 1549, 2462, 1549, DIM, 0.35));
  // AUX
  s.push(box(1722, 1598, 1866, 1616, "#2c3034", "none", 0.4), tx(1794, 1607, "AUX", 2.3));
  s.push(tx(1795, 1650, "LINE", 1.8), tx(1760, 1662, "OFF", 1.8), tx(1838, 1662, "PORTABLE", 1.8));
  s.push(tx(1792, 1738, "TRIM", 2.3), dots(1792, 1778, 31), tx(1768, 1814, "−∞", 2.0), tx(1817, 1814, "+9", 2.0));
  // sound colour FX + parameter (shaded field)
  s.push(box(1722, 1868, 1866, 2096, "url(#xz-dots)", "none", 0.6));
  s.push(tx(1794, 1927, "SOUND COLOR FX", 2.2), tx(1794, 2009, "PARAMETER", 2.2), dots(1792, 2047, 29), tx(1770, 2084, "MIN", 1.8), tx(1815, 2084, "MAX", 1.8));
  // headphones
  s.push(box(1722, 2120, 1866, 2140, "#2c3034", "none", 0.4), tx(1794, 2130, "HEADPHONES", 2.2));
  s.push(tx(1792, 2158, "MIX", 2.2), dots(1792, 2192, 30, "line"), tx(1766, 2231, "CUE", 1.8), tx(1824, 2231, "MASTER", 1.8));
  s.push(tx(1792, 2265, "LEVEL", 2.2), dots(1792, 2302, 30), tx(1770, 2339, "−∞", 2.0), tx(1815, 2339, "0", 2.0));
  s.push(tx(1790, 2428, "ALL-IN-ONE DJ SYSTEM", 1.7), tx(1790, 2452, "XDJ-XZ", 5.2, { w: 700, ls: 0.1 }));
  // channel strips (order 3, 1, 2, 4)
  ([[1942, "3"], [2075, "1"], [2208, "2"], [2341, "4"]] as [number, string][]).forEach(([cx, nm]) => {
    s.push(tx(cx, 1513, "TRIM", 2.3), dots(cx, 1545, 30), tx(cx - 24, 1576, "−∞", 1.9), tx(cx + 24, 1576, "+9", 1.9));
    ([["HI", 1642], ["MID", 1732], ["LOW", 1820]] as [string, number][]).forEach(([lb, y]) => {
      s.push(tx(cx, y - 32, lb, 2.2), dots(cx, y, 29, "line"), tx(cx - 22, y + 27, "−26/−∞", 1.6), tx(cx + 26, y + 27, "+6", 1.7));
    });
    s.push(tx(cx + 50, 1720, "EQ/", 1.9), tx(cx + 50, 1734, "ISO", 1.9), ln(cx + 36, 1630, cx + 40, 1630, DIM), ln(cx + 40, 1630, cx + 40, 1830, DIM), ln(cx + 36, 1830, cx + 40, 1830, DIM));
    // level meter scale
    s.push(box(cx - 66, 1610, cx - 50, 1846, "#050606", "#2a2d30", 0.4, 0.3));
    ["15", "12", "9", "6", "3", "0", "−3", "−6", "−9", "−15", "−24"].forEach((lb, i) => s.push(tx(cx - 38, 1617 + i * 21.5, lb, 1.4, { c: "#bdbdbd" })));
    s.push(tx(cx - 38, 1846, "dB", 1.4, { c: "#bdbdbd" }));
    s.push(box(cx - 66, 1870, cx + 62, 1980, "url(#xz-dots)", "none", 0.6), tx(cx, 1879, "COLOR", 2.2), tx(cx - 32, 1966, "LOW", 1.7), tx(cx + 32, 1966, "HI", 1.7));
    s.push(tx(cx, 2050, nm, 5.6, { w: 700 }));
    for (let i = 0; i <= 10; i++) { const y = 2098 + i * 13.4; s.push(ln(cx - 42, y, cx - 10, y, "#8a8e92", 0.3), ln(cx + 10, y, cx + 42, y, "#8a8e92", 0.3), tx(cx + 60, y, String(10 - i), 1.6, { c: "#bdbdbd" })); }
    s.push(box(cx - 3, 2085, cx + 3, 2240, "#000", "#2a2a2a", 0.6, 0.3));
    s.push(tx(cx - 22, 2285, "A", 1.8), tx(cx, 2285, "THRU", 1.8), tx(cx + 22, 2285, "B", 1.8));
  });
  s.push(ln(1905, 2360, 1905, 2367, DIM), ln(1905, 2367, 2080, 2367, DIM), tx(2142, 2367, "CROSSFADER ASSIGN", 2.0), ln(2204, 2367, 2380, 2367, DIM), ln(2380, 2360, 2380, 2367, DIM));
  // crossfader
  s.push(tx(2015, 2442, "‹A", 3.0), tx(2268, 2442, "B›", 3.0), box(2058, 2434, 2226, 2446, "#000", "#3a3a3a", 1, 0.35));
  for (let i = -6; i <= 6; i++) if (i) s.push(ln(2142 + i * 13, 2414, 2142 + i * 13, 2428, "#8a8e92", 0.3), ln(2142 + i * 13, 2452, 2142 + i * 13, 2466, "#8a8e92", 0.3));
  // beat fx
  s.push(box(2412, 1598, 2570, 1616, "#2c3034", "none", 0.4), tx(2491, 1607, "BEAT FX", 2.3), tx(2491, 1624, "X-PAD", 1.9));
  s.push(box(2412, 1632, 2575, 1732, "#0b0c0d", "#4a4e52", 1.4, 0.5));
  s.push(`<path d="M${f(X(2428))} ${f(Y(1686))}h${f(L(132))}" stroke="${DIM}" stroke-width="1.1"/><path d="M${f(X(2424))} ${f(Y(1686))}l1.2 -.9v1.8zM${f(X(2564))} ${f(Y(1686))}l-1.2 -.9v1.8z" fill="${DIM}"/>`);
  s.push(tx(2490, 1777, "BEAT", 2.2), tx(2436, 1812, "AUTO", 1.8), tx(2436, 1823, "/TAP", 1.8), tx(2546, 1812, "FX QUAN-", 1.7), tx(2546, 1823, "TIZE", 1.7));
  s.push(tx(2490, 1895, "FX FREQUENCY", 2.1));
  const FL: [string, number, number, "start" | "end" | "middle"][] = [["FILTER", 2474, 1962, "end"], ["FLANGER", 2498, 1962, "start"], ["TRANS", 2458, 1973, "end"], ["PHASER", 2516, 1973, "start"],
    ["REVERB", 2450, 1985, "end"], ["PITCH", 2524, 1985, "start"], ["SPIRAL", 2448, 1997, "end"], ["SLIP ROLL", 2526, 1997, "start"], ["PING PONG", 2448, 2009, "end"],
    ["ROLL", 2528, 2009, "start"], ["ECHO", 2452, 2021, "end"], ["VINYL BRAKE", 2524, 2021, "start"], ["DELAY", 2462, 2033, "end"], ["HELIX", 2514, 2033, "start"]];
  for (const [t, x, y, a] of FL) s.push(tx(x, y, t, 1.6, { a, w: 600 }));
  const CL: [string, number, number, "start" | "end" | "middle"][] = [["MIC 1/2", 2482, 2054, "end"], ["AUX", 2500, 2054, "start"], ["MIC 2", 2462, 2066, "end"], ["3", 2520, 2064, "start"],
    ["MIC 1", 2456, 2078, "end"], ["1", 2528, 2076, "start"], ["CROSS B", 2454, 2090, "end"], ["2", 2531, 2090, "start"], ["FADER A", 2454, 2102, "end"], ["4", 2528, 2104, "start"], ["MASTER", 2520, 2118, "start"]];
  for (const [t, x, y, a] of CL) s.push(tx(x, y, t, 1.6, { a, w: 600 }));
  s.push(tx(2490, 2160, "TIME", 2.2), tx(2490, 2265, "LEVEL / DEPTH", 2.2), dots(2490, 2302, 30, "line"), tx(2466, 2339, "MIN", 1.8), tx(2514, 2339, "MAX", 1.8));
  s.push(tx(2490, 2378, "ON / OFF", 2.2), circ(2490, 2430, 44, "#0b0c0d", "#3a3e42", 0.5));
  return s.join("");
}

function buildBg(): string {
  const s: string[] = [DEFS];
  // body, rear strips, screen module
  s.push(box(779, 1148, 3504, 2524, "url(#xz-body)", "#050505", 3, 0.6));
  s.push(box(785, 1154, 1690, 1394, "url(#xz-top)", "#2a2e32", 2, 0.4), box(2598, 1154, 3498, 1394, "url(#xz-top)", "#2a2e32", 2, 0.4));
  s.push(box(779, 2507, 3504, 2524, "#0c0d0e", "none", 1.5), ln(779, 2507, 3504, 2507, "#33373b", 0.4));
  s.push(box(1700, 1076, 2585, 1490, "url(#xz-bezel)", "#060606", 2.4, 0.5), ln(1704, 1079, 2581, 1079, "#4a4d50", 0.5));
  s.push(box(1712, 1096, 2573, 1484, "#101214", "#2a2e32", 1.6, 0.4));
  s.push(`<rect x="${f(X(785))}" y="${f(Y(1400))}" width="${f(L(2713))}" height="${f(L(1105))}" fill="url(#xz-sheen)" style="pointer-events:none"/>`);
  // power switch on the rear edge
  s.push(box(872, 1136, 932, 1150, "#1a1c1e", "#3a3e42", 0.6, 0.35), tx(902, 1172, "⏻", 2.6, { c: DIM }));
  // MIC section
  s.push(tx(1310, 1170, "MIC", 2.6), ln(1000, 1170, 1288, 1170), ln(1332, 1170, 1545, 1170));
  for (const [y, n] of [[1240, "1"], [1341, "2"]] as [number, string][]) {
    s.push(tx(1035, y - 30, "OFF", 1.8), tx(1068, y - 30, "ON", 1.8), tx(1117, y, n, 5.4, { w: 700 }), tx(1145, y - 12, "CLIP", 1.6, { a: "start" }), tx(1145, y + 12, "SIGNAL", 1.5, { a: "start" }));
    s.push(ln(1145, y, 1192, y, DIM), ln(1244, y, 1286, y, DIM), ln(1338, y, 1378, y, DIM), ln(1430, y, 1472, y, DIM));
    s.push(tx(1218, y - 44, "LEVEL", 2.3), dots(1218, y, 29), tx(1196, y + 32, "−∞", 1.9), tx(1240, y + 32, "0", 1.9));
    s.push(tx(1403, y - 55, "EQ", 2.2), ln(1312, y - 55, 1388, y - 55), ln(1418, y - 55, 1497, y - 55), ln(1312, y - 55, 1312, y - 48), ln(1497, y - 55, 1497, y - 48));
    ([["LOW", 1312], ["MID", 1403], ["HI", 1497]] as [string, number][]).forEach(([lb, x]) => s.push(tx(x, y - 38, lb, 2.0), dots(x, y, 29, "line"), tx(x - 22, y + 32, "−12", 1.7), tx(x + 22, y + 32, "+12", 1.7)));
  }
  s.push(tx(1140, 1284, "TALK", 1.9, { a: "start" }), tx(1140, 1297, "OVER", 1.9, { a: "start" }));
  s.push(box(1557, 1187, 1655, 1381, "none", "#3a3e42", 1.4, 0.4), tx(1606, 1205, "FEEDBACK", 2.0), tx(1606, 1219, "REDUCER", 2.0), tx(1588, 1250, "LIGHT", 1.7), tx(1626, 1250, "HEAVY", 1.7));
  // MASTER section
  s.push(box(2640, 1160, 3122, 1390, "none", "#2a2e32", 1.2, 0.35), tx(2795, 1186, "MASTER", 2.4), ln(2725, 1186, 2768, 1186), ln(2822, 1186, 2985, 1186), tx(2700, 1166, "⎚", 2.2, { c: DIM }));
  s.push(tx(2675, 1209, "LEVEL", 2.3), dots(2675, 1254, 33), tx(2654, 1294, "−∞", 1.9), tx(2698, 1294, "0", 1.9));
  s.push(tx(2738, 1229, "L", 1.8), tx(2738, 1249, "dB", 1.5), tx(2738, 1268, "R", 1.8));
  ["−24", "−15", "−9", "−6", "−3", "0", "3", "6", "9", "12", "15", "CLIP"].forEach((lb, i) => s.push(tx(2760 + i * 21, 1249, lb, 1.35, { c: "#bdbdbd" })));
  s.push(tx(2858, 1302, "EQ", 2.2), ln(2767, 1302, 2840, 1302), ln(2876, 1302, 2954, 1302), ln(2767, 1302, 2767, 1309), ln(2954, 1302, 2954, 1309));
  ([["LOW", 2767], ["MID", 2858], ["HI", 2954]] as [string, number][]).forEach(([lb, x]) => s.push(tx(x, 1316, lb, 2.0), dots(x, 1347, 32, "line"), tx(x - 22, 1382, "−26", 1.7), tx(x + 22, 1382, "+6", 1.7)));
  s.push(ln(3010, 1200, 3010, 1385, LINE, 0.45), tx(3060, 1292, "BOOTH", 2.2), tx(3060, 1305, "LEVEL", 2.2), dots(3060, 1347, 31), tx(3040, 1382, "−∞", 1.9), tx(3082, 1382, "0", 1.9));
  // USB section
  s.push(box(3135, 1160, 3490, 1390, "none", "#2a2e32", 1.2, 0.35));
  for (const [cx, n] of [[3195, 1], [3328, 2]] as [number, number][]) {
    s.push(tx(cx + 5, 1205, `USB ${n}`, 2.3), tx(cx + 2, 1219, "5 V ⎓ 1 A", 1.5, { c: DIM }));
    s.push(box(cx - 38, 1226, cx + 38, 1288, "#050505", "#4a4e52", 1.2, 0.5), box(cx - 30, 1234, cx + 30, 1270, "#1c1e20", "#000", 0.8, 0.3));
    s.push(tx(cx, 1321, "▬ USB STOP", 2.0));
  }
  s.push(tx(3429, 1225, "MASTER REC", 2.0), tag(3429, 1283, 46, "WAKE UP", 1.5), ln(3375, 1256, 3410, 1256), tx(3429, 1321, "TRACK MARK", 2.0), ln(3429, 1291, 3429, 1310));
  s.push(tx(3413, 1381, "MP3/AAC/WAV/AIFF", 1.6, { c: DIM, w: 600 }));
  // browse section (screen module)
  s.push(tx(1979, 1128, "▬ SEARCH", 1.9), tx(2309, 1128, "▬ UTILITY", 1.9));
  s.push(box(1885, 1178, 2395, 1470, "url(#xz-bezel)", "#060606", 1.2, 0.45), box(1897, 1190, 2387, 1465, "url(#xz-glass)", "#050505", 0.8, 0.3));
  s.push(`<rect x="${f(X(2440))}" y="${f(Y(1176))}" width="${f(L(108))}" height="${f(L(218))}" rx="${f(L(50))}" fill="#141618" stroke="#3a3e42" stroke-width=".45"/>`);
  s.push(ln(2494, 1178, 2494, 1222, "#3a3e42", 0.45), ln(2494, 1348, 2494, 1392, "#3a3e42", 0.45), circ(2492, 1285, 64, "#0b0c0d", "#3a3e42", 0.5));
  s.push(tx(2466, 1158, "⮌", 2.0), tx(2466, 1168, "BACK", 1.8), tx(2522, 1156, "TAG TRACK", 1.7), tx(2522, 1168, "/ REMOVE", 1.7));
  s.push(tx(2464, 1404, "▪TRACK FILTER", 1.6), tx(2466, 1415, "▬ EDIT", 1.6), tx(2525, 1404, "SHORT", 1.7), tx(2525, 1415, "CUT", 1.7));
  s.push(tx(2488, 1424, "LOAD", 1.9));
  s.push(tx(1768, 1385, "▪", 1.6), tx(1768, 1396, "TIME", 1.7), tx(1768, 1407, "MODE", 1.7), tx(1822, 1385, "▬", 1.6), tx(1822, 1396, "AUTO", 1.7), tx(1822, 1407, "CUE", 1.7));
  s.push(tx(1795, 1434, "DECK QUANTIZE", 1.8));
  s.push(deckArt(0), deckArt(1), mixerArt());
  return s.join("");
}
const BG = buildBg();

// --- live control helpers --------------------------------------------------------------------------------------------
type KnobP = { x: number; y: number; r: number; silver?: boolean; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string; pointer?: boolean; centre?: number };
/** Knob at drawing-px (x, y): black knurled skirt with a spun-aluminium top (as photographed). `centre` = value at 12 o'clock. */
function Kn({ x, y, r, silver = true, pointer = true, centre, ...p }: KnobP) {
  let q: Omit<KnobP, "x" | "y" | "r" | "silver" | "pointer" | "centre"> = p;
  if (centre != null) {
    const lo = p.floor ?? p.min, c = centre, hi = p.max, fmt = p.format ?? ((v: number) => v.toFixed(1)), cb = p.onChange;
    const m = (v: number) => (v < c ? (v - c) / (c - lo) : (v - c) / (hi - c));
    const inv = (u: number) => (u < 0 ? c + u * (c - lo) : c + u * (hi - c));
    q = { ...p, value: m(p.value), min: m(p.min), max: 1, def: m(p.def), floor: p.floor != null ? -1 : undefined, format: (u) => fmt(inv(u)), onChange: cb && ((u) => cb(inv(u))) };
  }
  const R = L(r);
  return (
    <>
      <SKnob x={X(x)} y={Y(y)} r={R} {...q} tick="none" skirt="#0a0a0a" ring="#2a2a2a" face="url(#xz-kd)" capFill={silver ? "url(#xz-spun)" : "url(#xz-kd)"}
        capScale={silver ? 1.15 : 0.02} pointer={pointer ? (silver ? "#1a1a1a" : "#f2f2f2") : "none"} />
      <circle cx={X(x)} cy={Y(y)} r={R * 0.86} fill="none" stroke="#000" strokeWidth={R * 0.16} strokeDasharray={`${f((2 * Math.PI * R * 0.86) / 40)} ${f((2 * Math.PI * R * 0.86) / 40)}`}
        opacity={0.55} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Rotary selector with a bar pointer stepping through `angles` (Beat FX type / channel selectors). */
function Sel({ x, y, r, angles, idx, labels, aria, onPick }: { x: number; y: number; r: number; angles: number[]; idx: number; labels: string[]; aria: string; onPick: (i: number) => void }) {
  const cx = X(x), cy = Y(y), R = L(r);
  const drag = useRef<{ y: number; i: number } | null>(null);
  const go = (i: number) => onPick(Math.max(0, Math.min(angles.length - 1, i)));
  return (
    <g className="s-knob" role="slider" aria-label={aria} tabIndex={0} aria-valuemin={0} aria-valuemax={angles.length - 1} aria-valuenow={idx} aria-valuetext={labels[idx]}
      style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, i: idx }; }}
      onPointerMove={(e) => { const d = drag.current; if (d) go(d.i + Math.round((d.y - e.clientY) / 12)); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        const st = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
        if (st) { go(idx + st); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${labels[idx]}`}</title>
      <circle cx={cx} cy={cy} r={R} fill="#0a0a0a" stroke="#2a2a2a" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={R * 0.86} fill="url(#xz-kd)" />
      <g transform={`rotate(${angles[idx] ?? 0} ${cx} ${cy})`}>
        <rect x={cx - R * 0.34} y={cy - R * 0.95} width={R * 0.68} height={R * 1.9} rx={R * 0.17} fill="#2e2e2e" stroke="#050505" strokeWidth={0.3} />
        <path d={`M${cx} ${cy - R * 0.98}v${R * 0.6}`} stroke="#ececec" strokeWidth={Math.max(0.8, R * 0.13)} strokeLinecap="round" />
      </g>
    </g>
  );
}
/** Slide switch at drawing-px box; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, lever = 22 }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
  value: number; onPick?: (v: number) => void; aria: string; title?: string; lever?: number }) {
  const x = X(x0), y = Y(y0), w = L(x1 - x0), h = L(y1 - y0), n = values.length;
  const idx = Math.max(0, values.indexOf(value));
  const lw = L(lever), lh = h - 1.6, pad = 1;
  const lx = x + pad + lw / 2 + (idx * (w - 2 * pad - lw)) / (n - 1), ly = y + h / 2;
  const live = !!onPick;
  const kd = (e: KeyboardEvent, k: number) => {
    if (!onPick) return;
    const nx = e.key === "ArrowRight" ? Math.min(n - 1, idx + 1) : e.key === "ArrowLeft" ? Math.max(0, idx - 1) : e.key === " " || e.key === "Enter" ? k : -1;
    if (nx >= 0) { onPick(values[nx]); e.preventDefault(); }
  };
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live} className={live ? "" : "dead"}>
      {title && <title>{title}</title>}
      <rect x={x} y={y} width={w} height={h} rx={1} fill="#050505" stroke="#4a4a4a" strokeWidth={0.45} />
      <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx={0.7} fill="#161616" />
      <g style={{ pointerEvents: "none" }}>
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.5} fill="url(#xz-lever)" stroke="#000" strokeWidth={0.3} />
        <rect x={lx - 0.35} y={ly - lh * 0.32} width={0.7} height={lh * 0.64} rx={0.3} fill="#d8d8d8" />
      </g>
      {values.map((v, k) => (
        <rect key={k} role="radio" aria-checked={k === idx} aria-label={`${aria}: ${labels[k]}`} aria-disabled={!live} tabIndex={live ? 0 : -1}
          x={x + (k * w) / n} y={y} width={w / n} height={h} fill="transparent" style={{ cursor: live ? "pointer" : "not-allowed", outline: "none" }}
          onClick={live ? () => onPick!(v) : undefined} onKeyDown={(e) => kd(e, k)} />
      ))}
    </g>
  );
}
/** Endless rotary encoder with push (browse rotary selector): drag / wheel / arrows turn, click or Enter presses, hold ≥ 1 s. */
function Encoder({ cx, cy, r, aria, onTurn, onPress, onHold }: { cx: number; cy: number; r: number; aria: string; onTurn: (d: number) => void; onPress: () => void; onHold: () => void }) {
  const st = useRef<{ y: number; acc: number; moved: boolean; timer: number | null; held: boolean } | null>(null);
  const [ang, setAng] = useState(0);
  const turn = (d: number) => { setAng((a) => a + d * 15); onTurn(d); };
  const end = () => {
    const s = st.current;
    if (!s) return;
    if (s.timer) window.clearTimeout(s.timer);
    if (!s.moved && !s.held) onPress();
    st.current = null;
  };
  return (
    <g className="s-knob" role="slider" tabIndex={0} aria-label={aria} aria-valuetext="endless encoder: turn to move, press to select, hold for the second function"
      style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => {
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ }
        const s = { y: e.clientY, acc: 0, moved: false, timer: null as number | null, held: false };
        s.timer = window.setTimeout(() => { if (!s.moved) { s.held = true; onHold(); } }, 1000);
        st.current = s;
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        const d = (s.y - e.clientY) / 10 - s.acc;
        if (Math.abs(d) >= 1) { const n = Math.trunc(d); s.acc += n; s.moved = true; turn(-n); }
      }}
      onPointerUp={end} onPointerCancel={end}
      onWheel={(e) => { turn(e.deltaY > 0 ? 1 : -1); }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { turn(1); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { (e.shiftKey ? onHold : onPress)(); e.preventDefault(); }
      }}>
      <title>{`${aria}: turn to move the cursor, press to select, press and hold 1 s (or Shift+Enter) for the second function`}</title>
      <circle cx={cx} cy={cy} r={r} fill="#111" stroke="#3a3a3a" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={r * 0.82} fill="url(#xz-chrome)" />
      <g transform={`rotate(${ang} ${cx} ${cy})`}>
        {Array.from({ length: 18 }, (_, i) => { const a = (i * Math.PI) / 9; return <path key={i} d={`M${cx + Math.cos(a) * r * 0.62} ${cy + Math.sin(a) * r * 0.62}L${cx + Math.cos(a) * r * 0.8} ${cy + Math.sin(a) * r * 0.8}`} stroke="#3a3a3a" strokeWidth={0.45} />; })}
      </g>
      <circle cx={cx} cy={cy} r={r * 0.55} fill="url(#xz-chrome)" stroke="#2a2a2a" strokeWidth={0.3} />
    </g>
  );
}
/** Small LED / indicator (drawing-px box). */
const Led = ({ x0, y0, x1, y1, on, color, off, title, blink, fast }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; color: string; off: string; title: string; blink?: boolean; fast?: boolean }) => (
  <rect x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={0.4} fill={on ? color : off} role="img" aria-label={title}>
    <title>{title}</title>
    {on && blink && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur={fast ? "0.3s" : "0.8s"} repeatCount="indefinite" />}
  </rect>
);

// --- tables from the operating instructions -----------------------------------------------------------------------------
type PadMode = "hot" | "loop" | "slip" | "jump";
const MODE_NAME: Record<PadMode, string> = { hot: "HOT CUE", loop: "BEAT LOOP", slip: "SLIP LOOP", jump: "BEAT JUMP" };
const LOOP1 = [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];                       // p. 56
const SLIPL = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 1 / 3, 3 / 4];         // p. 62 (as printed)
const JUMP1 = [-1, 1, -2, 2, -4, 4, -8, 8];                              // p. 56: 1, 2, 4, 8 beats
const RANGES = [6, 10, 16, 100];
const HC_COL = ["#e5413c", "#ff8a1e", "#e6c82a", "#27d34a", "#26a7d5", "#2a5fe0", "#8a4fe0", "#e04fb0"];  // HOT CUE COLOR ON: fixed colour of pads A…H
const MODE_COL: Record<PadMode, string> = { hot: GREEN, loop: ORANGE, slip: "#b46bff", jump: "#ff4a6a" };
const bt = (b: number) => (Math.abs(b) === 1 / 3 ? "1/3" : Math.abs(b) < 1 ? `${Math.abs(b) === 0.75 ? "3/4" : `1/${Math.round(1 / Math.abs(b))}`}` : `${Math.abs(b)}`);
/** Beat FX selector (DELAY … HELIX clockwise): [engine type, display name, TIME range ms/%, unit]. SLIP ROLL uses the engine's ROLL. */
type FxUnit = "beat" | "rev" | "pitch";
const SEL: [number, string, number, number, FxUnit][] = [
  [0, "DELAY", 1, 4000, "beat"], [1, "ECHO", 1, 4000, "beat"], [2, "PING PONG", 1, 4000, "beat"], [3, "SPIRAL", 1, 4000, "beat"],
  [4, "REVERB", 1, 100, "rev"], [10, "TRANS", 10, 16000, "beat"], [8, "FILTER", 10, 32000, "beat"], [6, "FLANGER", 10, 32000, "beat"],
  [7, "PHASER", 10, 32000, "beat"], [13, "PITCH", -50, 100, "pitch"], [11, "SLIP ROLL", 10, 4000, "beat"], [11, "ROLL", 10, 4000, "beat"],
  [14, "VINYL BRAKE", 10, 4000, "beat"], [15, "HELIX", 10, 4000, "beat"],
];
const SEL_ANG = Array.from({ length: 14 }, (_, i) => -143 + i * 22);
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_LONG = [...B_STD, 32, 64];   // FILTER / FLANGER / PHASER: 1/16 … 64 beats
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
const XPAD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4];
const XPAD_PITCH = [-50, -30, -10, 10, 25, 50, 75, 100].map((p) => (p < 0 ? p / 50 : p / 100));
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
/** Beat FX channel selector positions (clockwise) → engine target bits (MIC / AUX / CH3 / CH4 are external inputs the app does not have). */
const CHS: [string, number | null][] = [["CROSS FADER A", 16], ["CROSS FADER B", 32], ["MIC 1", null], ["MIC 2", null], ["MIC 1/2", null], ["AUX", null], ["3", null], ["1", 1], ["2", 2], ["4", null], ["MASTER", 64]];
const CHS_ANG = CHS.map((_, i) => -125 + i * 25);
const SCFX: [string, number, number, number][] = [["SPACE", 4, 1743, 1896], ["DUB ECHO", 5, 1798, 1896], ["SWEEP", 3, 1849, 1896], ["NOISE", 2, 1743, 1958], ["CRUSH", 1, 1798, 1958], ["FILTER", 0, 1849, 1958]];
const ACUE_LV: (number | "MEMORY")[] = [-36, -42, -48, -54, -60, -66, -72, -78, "MEMORY"];

type JogMode = "AUTO" | "INFO" | "SIMPLE" | "ARTWORK";
type Cfg = { remain: boolean[]; autoCue: boolean[]; acueLevel: number | "MEMORY"; loadLock: boolean; needleLock: boolean; qBeat: number; hcColor: boolean; autoPlay: boolean;
  onAir: boolean; vsaMode: "TOUCH&RELEASE" | "TOUCH" | "RELEASE"; quantFx: boolean; lcd: number; jogLcd: number; jogMode: JogMode; ringBright: number; ringInd: boolean;
  slipFlash: boolean; padBright: number };
const CFG0: Cfg = { remain: [true, true], autoCue: [true, true], acueLevel: "MEMORY", loadLock: false, needleLock: true, qBeat: 1, hcColor: false, autoPlay: false, onAir: true,
  vsaMode: "TOUCH&RELEASE", quantFx: false, lcd: 3, jogLcd: 3, jogMode: "AUTO", ringBright: 2, ringInd: true, slipFlash: true, padBright: 3 };
type DeckUi = { mode: PadMode; call: boolean; quant: boolean; vinyl: boolean; vsa: number; range: number; jogW: number; reset: boolean; sl: number };
const UI0: DeckUi = { mode: "hot", call: false, quant: true, vinyl: true, vsa: 0, range: 10, jogW: 0.5, reset: false, sl: 0 };
type Dbl = { asset: string; p0: number; t0: number; r: number };
type Pend = { play: (string | null)[]; dbl: (Dbl | null)[] };
/** VINYL SPEED ADJUST knob (0 = fully counter-clockwise = fastest) → stop / start time in seconds (clockwise = slower). */
const vsaTime = (u: number) => (u < 0.02 ? 0 : +(0.1 * 40 ** u).toFixed(2));
/** Auto Cue point: first bin of the analysed 8-bit peak envelope above the AUTO CUE LEVEL, or the first memory cue (MEMORY). */
const autoCuePoint = (det: TrackDetail | null, level: number | "MEMORY") => {
  if (level === "MEMORY") {
    const m = (det?.cues ?? []).filter((c) => c.role === "memory" && c.hotcue_slot == null).sort((a, b) => a.frame - b.frame)[0];
    if (m) return m.frame;
  }
  const w = det?.waveform;
  if (!w) return 0;
  const thr = Math.max(0.5, 255 * 10 ** ((level === "MEMORY" ? -60 : level) / 20));
  try { const b = atob(w.peak); for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > thr) return Math.max(0, i - 1) * w.frames_per_bin; } catch { /* */ }
  return 0;
};

function useDetail(id: string | null | undefined): [TrackDetail | null, () => void] {
  const [det, setDet] = useState<TrackDetail | null>(null);
  const load = () => { if (id) api.trackDetail(id).then((x) => setDet(x ?? null)).catch(() => setDet(null)); else setDet(null); };
  useEffect(() => { load(); }, [id]);
  return [det, load];
}

// ACTIVE LOOP (rekordbox): a memory / hot loop flagged "active" engages by itself when playback reaches it. The flag
// is set on the library side (this player only reads it): `cues[i].active` in the track detail (written with api.setCueActive).
// Older builds kept the flags in localStorage (`activeloops.<asset>`): migrated once when the track detail loads (ids that
// are still saved loops get the library flag, then the key is removed). A change is announced with the window event
// ACTIVE_EVT (detail = asset id) so every unit showing that track reloads its detail.
// DISPLAY (XDJ-XZ Operating Instructions p.50, "Using an active loop"): "The set active loop point is displayed in the waveform, as
// indicated by [1] shown below." The figure's callout [1] points at a thin red vertical line (#ee2a26 in the figure) with a small red
// ▼ above it, in the deck display's waveform (item 19, the overall waveform), ahead of the white playing-address line. The text gives
// no further description; <ActiveLoopMarks> draws exactly that (at the loop-in point of every active loop) on the overall waveform.
const ACTIVE_EVT = "submotif:active-loops";
const ACTIVE_RED = "#ee2a26";
/** Active-loop point markers over an overall <Waveform> (position = frame / track length). */
function ActiveLoopMarks({ det }: { det: TrackDetail | null | undefined }) {
  const total = det?.frames ?? (det?.waveform ? det.waveform.bins * det.waveform.frames_per_bin : 0);
  if (!det || !(total > 0)) return null;
  const marks = det.cues.filter((c) => c.active && c.loop_end_frame != null && c.loop_end_frame > c.frame);
  if (!marks.length) return null;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {marks.map((c) => (
        <div key={c.id} data-active-loop-mark={c.id} style={{ position: "absolute", left: `${Math.min(100, Math.max(0, (c.frame / total) * 100))}%`, top: 0, bottom: 0, width: 0 }}>
          <i style={{ position: "absolute", left: -5, top: 0, width: 0, height: 0, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: `8px solid ${ACTIVE_RED}` }} />
          <i style={{ position: "absolute", left: -1, top: 12, bottom: 0, width: 2, background: ACTIVE_RED }} />
        </div>
      ))}
    </div>
  );
}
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

// --- one deck section (deck 1 at x+0, deck 2 at x+1791) -------------------------------------------------------------------
type DeckProps = { k: number; d?: DeckView; tr: Tr; color: string; detail: TrackDetail | null; reload: () => void; ui: DeckUi; upd: (p: Partial<DeckUi>) => void;
  cfg: Cfg; set: S; flash: (k: number, s: string) => void; shift: boolean; setShift: (b: boolean) => void; pend: { current: Pend };
  instDoubles: (k: number) => void; libIds: () => Promise<string[]>; onLoopInfo: (k: number, s: string | null) => void; browsing: boolean };

function DeckSection({ k, d, tr, color, detail, reload, ui, upd, cfg, set, flash, shift, setShift, pend, instDoubles, libIds, onLoopInfo, browsing }: DeckProps) {
  const { notify } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const ox = DX[k];
  const P = (p: number) => X(p + ox);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [adjust, setAdjust] = useState<{ which: "in" | "out"; origin: number; at: number } | null>(null);
  const [heldPad, setHeldPad] = useState<number | null>(null);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const downAt = useRef<Record<string, number>>({});
  const scanT = useRef<number | null>(null);
  const scanning = useRef(false);
  const lastBack = useRef(0);
  const slipOwn = useRef(false);
  const slipHc = useRef<number | null>(null);   // Slip Hot Cue held: auto-cancel timer (4 beats)
  const slipRev = useRef(false);
  const prevAsset = useRef<string | null | undefined>(undefined);
  const autoDone = useRef<string | null>(null);
  const endDone = useRef<string | null>(null);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const HALF = sr / 150;   // ½ frame (1/75 s CD frame), the unit's fine-adjust step

  // track loaded: loop/adjust cleared, slip cancelled (manual p. 60: Slip mode is also canceled when a track is loaded)
  useEffect(() => {
    setLoopIn(null); setAdjust(null);
    const id = d?.asset_id ?? null;
    if (prevAsset.current !== undefined && prevAsset.current !== id && d?.slip) tr(k, { action: "slip", on: false });
    prevAsset.current = id;
  }, [d?.asset_id]);
  // detail of a newly loaded track: Instant Doubles, Auto Cue, "LOAD TO DECK" / track-search playback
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
    if (cfg.autoCue[k] && !cfg.autoPlay) { const fr = autoCuePoint(detail, cfg.acueLevel); tr(k, { action: "set_cue", frame: fr }); if (!d.playing) tr(k, { action: "seek", frame: fr }); }
    if (pend.current.play[k] === d.asset_id) { pend.current.play[k] = null; tr(k, { action: "play", quantize: false }); }
  }, [detail]);
  // AUTO PLAY MODE: at the end of a track the next track (library order) is loaded and played; OFF = playback stops
  useEffect(() => {
    if (!d?.end_reached || !d.asset_id || endDone.current === d.asset_id) return;
    endDone.current = d.asset_id;
    if (cfg.autoPlay) trackStep(1, true);
  }, [d?.end_reached]);
  // VINYL SPEED ADJUST (Vinyl mode only): deceleration on touch / pause, acceleration on release / play, per the Utility mode
  useEffect(() => {
    const tm = ui.vinyl ? vsaTime(ui.vsa) : 0;
    set("vinyl_brake", k, cfg.vsaMode !== "RELEASE" ? tm : 0);
    set("vinyl_start", k, cfg.vsaMode !== "TOUCH" ? tm : 0);
  }, [ui.vinyl, ui.vsa, cfg.vsaMode]);
  // loop adjust mode ends after 10 s without operation or when the loop ends
  useEffect(() => { if (!adjust) return; const h = window.setTimeout(() => setAdjust(null), 10000 - (Date.now() - adjust.at)); return () => window.clearTimeout(h); }, [adjust]);
  useEffect(() => { if (adjust && !d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  // Slip Reverse: reverse playback is cancelled automatically 8 beats after DIRECTION (REV) was pressed
  useEffect(() => {
    if (!d?.slip || !d.reverse || !d.playing || !d.bpm) return;
    const h = window.setTimeout(() => { slipRev.current = false; tr(k, { action: "reverse", on: false }); }, (8 * 60000) / (d.bpm * (d.rate || 1)));
    return () => window.clearTimeout(h);
  }, [d?.reverse, d?.slip]);
  useEffect(() => { onLoopInfo(k, adjust ? `${adjust.which === "in" ? "IN" : "OUT"} ADJUST` : null); }, [adjust]);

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
  // ACTIVE LOOP: the active memory / hot loops of this track; the first one ahead of the playhead is armed in the engine
  const activeIds = useActiveIds(detail, reload);
  useActiveLoopArm(d, (detail?.cues ?? []).filter((c) => activeIds.has(c.id) && c.loop_end_frame != null).map((c) => ({ start: c.frame, end: c.loop_end_frame! })), (c) => tr(k, c));
  const loopLen = d && d.loop_end_s > d.loop_start_s ? (d.loop_end_s - d.loop_start_s) * sr : 0;
  const slipLong = (beats: number) => !!d?.slip && (beats * fpb) / sr > 8;   // p. 61: in Slip mode loops over 8 s can't be set

  // ---- transport handlers
  const callMem = (dir: 1 | -1) => {
    const c = dir > 0 ? mems.find((m) => m.frame > pos + HALF) : [...mems].reverse().find((m) => m.frame < pos - HALF);
    if (!c) { flash(k, dir > 0 ? "NO NEXT MEMORY" : "NO PREVIOUS MEMORY"); return; }
    if (d?.playing) tr(k, { action: "pause" });
    tr(k, { action: "seek", frame: c.frame });
    tr(k, { action: "set_cue", frame: c.frame });
    if (c.loop_end_frame != null) { tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); flash(k, "◆ LOOP CALLED"); } // PLAY starts loop playback
  };
  const loopScale = (m: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = loopLen * m;
    if (len > sr * 0.005 && a + len < d.duration_s * sr) { tr(k, { action: "loop_set", start: a, end: a + len }); flash(k, `LOOP ${bt(Math.round((len / fpb) * 64) / 64)} BEAT`); }
  };
  const memory = async () => {
    if (!d?.asset_id) return;
    const lp = d.loop_active && loopLen > 0;   // during loop playback the loop points are stored
    try { await api.addMemoryCue(d.asset_id, lp ? d.loop_start_s * sr : d.cue_s * sr, lp ? d.loop_start_s * sr + loopLen : undefined); flash(k, lp ? "◆ LOOP MEMORY" : "◆ MEMORY"); reload(); } catch (e) { fail(e); }
  };
  const memAt = mems.find((c) => Math.abs(c.frame - pos) <= Math.max(HALF * 2, sr * 0.02));
  const delMem = async () => {
    if (!memAt) { flash(k, "CALL A STORED POINT FIRST"); return; }
    try { await api.deleteCue(memAt.id); flash(k, "◆ DELETED"); reload(); } catch (e) { fail(e); }
  };
  const stepAdjust = (dir: 1 | -1) => {
    if (!adjust || !d) return;
    const a = d.loop_start_s * sr, b = d.loop_end_s * sr, lim = (30 * sr) / 75;
    const cl = (x: number) => Math.max(adjust.origin - lim, Math.min(adjust.origin + lim, x));
    if (adjust.which === "in") { const na = cl(a + dir * HALF); if (na >= 0 && na < b - 16) tr(k, { action: "loop_set", start: na, end: b }); }
    else { const nb = cl(b + dir * HALF); if (nb > a + 16) tr(k, { action: "loop_set", start: a, end: nb }); }
    setAdjust({ ...adjust, at: Date.now() });
  };
  const beatLoop = (beats: number) => { if (slipLong(beats)) { flash(k, "SLIP LOOP OVER 8 s"); return; } tr(k, { action: "loop", beats }); };
  const inBtn = press("in", () => {
    if (!d) return;
    if (d.loop_active) {
      if (shift) { tr(k, { action: "seek", frame: d.loop_start_s * sr }); return; }   // SHIFT + IN = Re-trigger loop
      setAdjust((x) => (x?.which === "in" ? null : { which: "in", origin: d.loop_start_s * sr, at: Date.now() }));
      return;
    }
    const fr = snap(pos);
    setLoopIn(fr);
    if (d.playing) tr(k, { action: "set_cue", frame: fr });   // Real Time Cue
  }, () => { if (d && !d.loop_active) beatLoop(4); });
  const outBtn = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((x) => (x?.which === "out" ? null : { which: "out", origin: d.loop_end_s * sr, at: Date.now() })); return; }
    const end = snap(pos), st = loopIn ?? d.cue_s * sr;
    if (d.slip && (end - st) / sr > 8) { flash(k, "SLIP LOOP OVER 8 s"); return; }
    if (end > st + 16) { tr(k, { action: "loop_set", start: st, end }); setLoopIn(null); }
  };
  const beat48 = press("b48", () => { if (!d) return; if (d.loop_active) loopScale(shift ? 2 : 0.5); else beatLoop(4); }, () => { if (d && !d.loop_active) beatLoop(8); });
  const searchDown = (dir: 1 | -1) => {
    if (adjust) { stepAdjust(dir); return; }
    const scan = () => { scanning.current = true; tr(k, { action: "scratch", touch: true, speed: 4 * dir }); };
    if (d?.playing) { scan(); return; }
    tr(k, { action: "seek", frame: Math.max(0, pos + dir * HALF) });
    scanT.current = window.setTimeout(scan, 450);
  };
  // Super Fast Search (manual p.41): turning the jog while a SEARCH button is held scans faster, following the jog's speed and direction.
  const jogTr: Tr = (deck, c) => { if (c.action === "scratch" && c.touch && scanning.current) tr(deck, { ...c, speed: Math.max(-8, Math.min(8, c.speed * 3)) }); else tr(deck, c); };
  const searchUp = () => {
    if (scanT.current) { window.clearTimeout(scanT.current); scanT.current = null; }
    if (scanning.current) { scanning.current = false; tr(k, { action: "scratch", touch: false, speed: 0 }); }
  };
  const trackStep = async (dir: 1 | -1, play = !!d?.playing) => {
    if (cfg.loadLock && d?.playing && !play) { flash(k, "LOAD LOCK"); return; }
    try {
      const ids = await libIds();
      const i = ids.indexOf(d?.asset_id ?? ""), j = i < 0 ? (dir > 0 ? 0 : ids.length - 1) : i + dir;
      if (j < 0 || j >= ids.length) { flash(k, dir > 0 ? "LAST TRACK" : "FIRST TRACK"); return; }
      pend.current.play[k] = play ? ids[j] : null;
      autoDone.current = null;
      await api.loadDeck(k, ids[j]);
    } catch (e) { fail(e); }
  };
  const trackBack = () => {
    const now = Date.now(), twice = now - lastBack.current < 1500;
    lastBack.current = now;
    if (twice) { lastBack.current = 0; trackStep(-1); } else tr(k, { action: "seek", frame: cfg.autoCue[k] ? autoCuePoint(detail, cfg.acueLevel) : 0 });
  };
  const syncBtn = press("sync", () => tr(k, { action: "sync", on: !d?.sync }), () => instDoubles(k));
  const engine = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const slider = ui.reset ? ui.sl : engine;
  const setPitch = (x: number) => {
    if (ui.reset) { upd({ sl: x }); return; }   // TEMPO RESET on: the slider position is kept, the track plays at its original speed
    setLocal({ v: x, at: Date.now() });
    if (ui.range === 100 && x <= -99.5) { tr(k, { action: "pause" }); return; }   // WIDE −100 %: "playback stops" (manual p.42)
    tr(k, { action: "rate", rate: Math.max(0.25, 1 + x / 100) });                 // engine minimum 0.25× for −75 … −99.5 %
  };
  const tempoReset = () => {
    if (!ui.reset) { upd({ reset: true, sl: engine }); tr(k, { action: "rate", rate: 1 }); return; }
    upd({ reset: false }); tr(k, { action: "rate", rate: Math.max(0.25, 1 + ui.sl / 100) }); setLocal({ v: ui.sl, at: Date.now() });
  };
  const revDown = () => {
    if (!d) return;
    if (d.slip && d.playing && !d.reverse) { slipRev.current = true; tr(k, { action: "reverse", on: true }); return; }   // Slip Reverse while held
    tr(k, { action: "reverse", on: !d.reverse });
  };
  const revUp = () => { if (slipRev.current) { slipRev.current = false; tr(k, { action: "reverse", on: false }); } };

  // ---- performance pads
  const padDown = async (i: number) => {
    if (!d?.asset_id) return;
    setHeldPad(i);
    const c = hot[i];
    try {
      switch (ui.mode) {
        case "hot":
          if (ui.call) { upd({ call: false }); if (c) flash(k, `HOT CUE ${"ABCDEFGH"[i]} CALLED`); return; }
          if (shift) { if (c) { await api.deleteCue(c.id); reload(); flash(k, `HOT CUE ${"ABCDEFGH"[i]} DELETED`); } return; }
          if (!c) { // during loop playback the loop is registered as the hot cue
            if (d.loop_active && loopLen > 0) await api.setHotcue(d.asset_id, i, d.loop_start_s * sr, d.loop_start_s * sr + loopLen);
            else await api.setHotcue(d.asset_id, i, snap(pos));
            reload(); return;
          }
          if (c.loop_end_frame != null) { tr(k, { action: "seek", frame: c.frame }); tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); }
          else if (d.slip && d.playing) { // Slip Hot Cue: plays from the cue while held, cancelled after 4 beats
            tr(k, { action: "slip_jump", frame: c.frame, hold: true });
            if (slipHc.current) window.clearTimeout(slipHc.current);
            slipHc.current = window.setTimeout(() => { slipHc.current = null; tr(k, { action: "slip_jump", frame: 0, hold: false }); }, (4000 * fpb) / sr / Math.max(0.25, d.rate || 1));
            return;
          } else tr(k, { action: "seek", frame: c.frame });
          if (!d.playing) tr(k, { action: "play", quantize: false });
          return;
        case "loop": {
          const b = LOOP1[i];
          if (d.loop_active && Math.abs(loopLen - b * fpb) < fpb * 0.02 + 2) tr(k, { action: "loop_exit" }); else beatLoop(b);
          return;
        }
        case "slip":
          if ((SLIPL[i] * fpb) / sr > 8) { flash(k, "SLIP LOOP OVER 8 s"); return; }
          slipOwn.current = !d.slip;
          if (!d.slip) tr(k, { action: "slip", on: true });
          tr(k, { action: "loop", beats: SLIPL[i] });
          return;
        case "jump": {
          const b = JUMP1[i];
          if (d.loop_active) { const a = d.loop_start_s * sr + b * fpb; if (a >= 0) tr(k, { action: "loop_set", start: a, end: a + loopLen }); }
          else tr(k, { action: "beat_jump", beats: b });
          flash(k, `${b < 0 ? "◀" : "▶"} ${bt(b)} BEAT${d.loop_active ? " (LOOP MOVE)" : ""}`);
          return;
        }
      }
    } catch (e) { fail(e); }
  };
  const padUp = (i: number) => {
    setHeldPad((h) => (h === i ? null : h));
    if (slipHc.current) { window.clearTimeout(slipHc.current); slipHc.current = null; tr(k, { action: "slip_jump", frame: 0, hold: false }); }
    if (ui.mode === "slip") { tr(k, { action: "loop_exit" }); if (slipOwn.current) tr(k, { action: "slip", on: false }); slipOwn.current = false; }
  };
  const pickMode = (m: PadMode) => {
    if (m === "hot" && ui.mode === "hot") { upd({ call: !ui.call }); return; }   // HOT CUE in Hot Cue mode = call-up mode (press again = cancel)
    upd({ mode: m, call: false });
  };

  // ---- rendering helpers
  const rnd = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={P(cx)} cy={Y(cy)} r={L(r)} label={label} size={L(r) * 0.62} fill="url(#xz-key)" ring="#060606" ringWidth={0.6} textColor="#e0e0e0" color="#f2f2f2" {...extra} />;
  const sq = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x0},${y0}`} x={P(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.9} label={label} size={2.3} fill="url(#xz-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  const pitch = Math.max(-ui.range, Math.min(ui.range, slider));
  const padCol = (i: number) => {
    if (ui.mode === "hot") { const c = hot[i]; return c ? (c.loop_end_frame != null ? ORANGE : cfg.hcColor ? HC_COL[i] : GREEN) : null; }
    return MODE_COL[ui.mode];
  };
  const padBlink = (i: number) => {
    if (ui.mode === "hot") return ui.call && !!hot[i];
    if (ui.mode === "loop" && d?.loop_active) return Math.abs(loopLen - LOOP1[i] * fpb) < fpb * 0.02 + 2;
    return false;
  };
  const bright = 0.4 + cfg.padBright * 0.15;

  return (
    <g role="group" aria-label={`Deck ${k + 1}`}>
      {/* loop row */}
      {rnd(858, 1467, 30, "", { aria: "Loop in / cue (in adjust)", fill: "#8a5410", ring: ORANGE, ringWidth: 1.5, color: ORANGE, disabled: !has,
        lit: (loopIn != null && !d?.loop_active) || adjust?.which === "in" || !!d?.loop_active, blink: adjust?.which === "in", ...inBtn,
        title: "LOOP IN/CUE: press = loop-in point (sets the cue point while playing — Real Time Cue); hold 1 s = 4-beat loop; during a loop = IN ADJUST; SHIFT + press during a loop = re-trigger" })}
      {rnd(937, 1467, 30, "", { aria: "Loop out (out adjust)", fill: "#8a5410", ring: ORANGE, ringWidth: 1.5, color: ORANGE, disabled: !has, lit: !!d?.loop_active && adjust?.which !== "in",
        blink: adjust?.which === "out", onClick: outBtn, title: "LOOP OUT: sets the loop-out point and starts the loop; during a loop = OUT ADJUST" })}
      {rnd(1031, 1467, 20, "●", { aria: "Reloop / exit", size: 2.6, textColor: "#ffb24a", disabled: !has || !loopLen, lit: d?.loop_active, color: ORANGE,
        onClick: () => tr(k, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }) })}
      {rnd(1329, 1467, 14, "◀", { aria: "Cue/loop call previous (loop 1/2X)", size: 2.4, disabled: !has, onClick: () => (d?.loop_active ? loopScale(0.5) : callMem(-1)) })}
      {rnd(1398, 1467, 14, "▶", { aria: "Cue/loop call next (loop 2X)", size: 2.4, disabled: !has, onClick: () => (d?.loop_active ? loopScale(2) : callMem(1)) })}
      {rnd(1473, 1467, 22, "", { aria: "Delete stored cue/loop", disabled: !has, onClick: delMem, title: "DELETE: deletes the stored cue/loop point that was called up" })}
      {rnd(1533, 1467, 15, "", { aria: "Memory", disabled: !has, onClick: memory, title: "MEMORY: stores the cue point (or the loop during loop playback) with the track" })}
      <Kn x={1637 + ox} y={1467} r={20} aria={`Deck ${k + 1} vinyl speed adjust`} value={ui.vsa} min={0} max={1} def={0} onChange={(x) => upd({ vsa: x })}
        format={(x) => (vsaTime(x) ? `${vsaTime(x)} s${ui.vinyl ? "" : " (Vinyl mode only)"}` : "instant")}
        title={`VINYL SPEED ADJUST: stop/start speed in Vinyl mode (clockwise = slower), ${cfg.vsaMode}`} />
      {sq(1610, 1543, 1666, 1573, "VINYL", { aria: "Jog mode vinyl", size: 2.2, fill: "#0e1a3a", textColor: "#6a9aff", color: BLUE, litText: "#fff", lit: ui.vinyl,
        onClick: () => upd({ vinyl: !ui.vinyl }), title: `JOG MODE: ${ui.vinyl ? "VINYL" : "normal"} mode` })}
      {/* 4/8 beat, slip, direction, jog adjust */}
      {rnd(858, 1558, 18, "", { aria: "4/8 beat (loop cutter)", disabled: !has, lit: !!d?.loop_active, color: ORANGE, ...beat48,
        title: "4/8BEAT: press = 4-beat loop, hold 1 s = 8-beat loop; during a loop: press = LOOP CUTTER (½), SHIFT + press = loop ×2" })}
      {rnd(858, 1654, 18, "●", { aria: "Slip", size: 2.4, textColor: "#7a1a20", litText: "#ffffff", color: RED, lit: d?.slip, blink: cfg.slipFlash && d?.slip_active, disabled: !has, onClick: () => tr(k, { action: "slip", on: !d?.slip }) })}
      {sq(834, 1772, 886, 1799, "REV", { aria: "Direction reverse", size: 2.4, fill: "#3a1212", textColor: "#ff5a5a", color: RED, litText: "#fff", lit: d?.reverse, disabled: !has,
        onDown: revDown, onUp: revUp, title: "DIRECTION, REV: reverse playback on/off; with SLIP on, press and hold = Slip Reverse (cancelled on release or after 8 beats)" })}
      <Kn x={1571 + ox} y={1638} r={22} aria={`Deck ${k + 1} jog adjust`} value={ui.jogW} min={0} max={1} def={0.5} onChange={(x) => upd({ jogW: x })}
        format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")} title="JOG ADJUST: jog load (heavier = less movement per turn)" />
      {/* track search / search / shift */}
      {rnd(873, 2095, 20, "|◀◀", { aria: "Track search back", size: 2.2, disabled: !has, onClick: trackBack, title: "TRACK SEARCH: start of the track; twice quickly = previous track" })}
      {rnd(925, 2095, 20, "▶▶|", { aria: "Track search forward", size: 2.2, onClick: () => trackStep(1), title: "TRACK SEARCH: next track (Library order)" })}
      {rnd(873, 2169, 20, "◀◀", { aria: "Search back", size: 2.2, disabled: !has, onDown: () => searchDown(-1), onUp: searchUp })}
      {rnd(925, 2169, 20, "▶▶", { aria: "Search forward", size: 2.2, disabled: !has, onDown: () => searchDown(1), onUp: searchUp })}
      {sq(834, 1992, 886, 2016, "SHIFT", { aria: `Deck ${k + 1} shift`, size: 2.1, fill: "#2a2d30", textColor: "#e8e8e8", lit: shift, color: "#e8e8e8", litText: "#111", onDown: () => setShift(true), onUp: () => setShift(false) })}
      {/* CUE / PLAY */}
      <SPush cx={P(898)} cy={Y(2283)} r={L(52)} label="CUE" size={4} fill="#17191b" ring={ORANGE} ringWidth={1.6} color="#2a1a08" textColor="#f0f0f0" litText="#ffb24a"
        aria={`Deck ${k + 1} cue`} disabled={!has} lit={has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02} blink={has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) >= 0.02}
        onDown={() => tr(k, { action: "cue_down" })} onUp={() => tr(k, { action: "cue_up" })} />
      <SPush cx={P(898)} cy={Y(2426)} r={L(52)} label="▶/❚❚" size={3.6} fill="#17191b" ring={GREEN} ringWidth={1.6} color="#0c2a10" textColor="#f0f0f0" litText="#7dff8e"
        aria={d?.playing ? `Deck ${k + 1} pause` : `Deck ${k + 1} play`} disabled={!has} lit={d?.playing} blink={has && !d?.playing}
        onClick={() => tr(k, d?.playing ? { action: "pause" } : { action: "play", quantize: ui.quant })} />
      {/* jog */}
      <SJog cx={P(JX)} cy={Y(JY)} r={L(JR)} innerR={L(257)} n={k} d={d} tr={jogTr} vinyl={ui.vinyl} sensitivity={1.5 - ui.jogW} color={color} />
      <JogFace k={k} d={d} vinyl={ui.vinyl} cfg={cfg} detail={detail} range={ui.range} browsing={browsing} />
      {/* sync / tempo */}
      {rnd(1617, 1775, 17, "SYNC", { aria: `Deck ${k + 1} beat sync / instant doubles`, size: 1.8, fill: "#202326", color: "#ffffff", litText: "#111", lit: d?.sync, disabled: !has && !shift, ...syncBtn,
        title: "BEAT SYNC: press = sync on/off; press 1 s or more = INSTANT DOUBLES (the other deck's track at the same position)" })}
      {rnd(1669, 1775, 17, "MASTER", { aria: `Deck ${k + 1} master`, size: 1.4, fill: "#202326", color: ORANGE, litText: "#2a1400", lit: d?.is_master, disabled: !has, onClick: () => tr(k, { action: "master" }) })}
      {rnd(1631, 1959, 15, "", { aria: `Tempo range ±${ui.range === 100 ? "WIDE" : ui.range}`, onClick: () => upd({ range: RANGES[(RANGES.indexOf(ui.range) + 1) % RANGES.length] }),
        title: "TEMPO ±6/±10/±16/WIDE: tempo slider range (WIDE = ±100 %: −100 % stops the deck (pause); −75…−99.5 % plays at the engine's slowest rate, 25 %)" })}
      {rnd(1629, 2028, 15, "●", { aria: `Deck ${k + 1} master tempo`, size: 2.2, textColor: "#5a1a1a", litText: "#fff", color: RED, lit: d?.keylock, disabled: !has, onClick: () => tr(k, { action: "keylock", on: !d?.keylock }) })}
      <SFader x={P(1628)} y={Y(2112)} w={L(8)} h={L(320)} aria={`Deck ${k + 1} tempo`} value={pitch} min={-ui.range} max={ui.range} def={0} invert centerDetent
        onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} %${ui.reset ? " (TEMPO RESET: original speed)" : ""}`} capw={L(58)} caph={L(58)} tickSide="none"
        capFill="url(#xz-tcap)" capLine="#eaeaea" slotFill="#050505" />
      {rnd(1524, 2274, 20, "", { aria: `Deck ${k + 1} tempo reset`, lit: ui.reset, color: "#f2f2f2", disabled: !has, onClick: tempoReset,
        title: "TEMPO RESET: plays the track at its original speed regardless of the TEMPO slider; press again = back to the slider speed" })}
      <Led x0={1556 + ox} y0={2270} x1={1574 + ox} y1={2279} on={ui.reset} color="#ffffff" off="#2a2d30" title={`Deck ${k + 1} tempo reset indicator`} />
      {/* pad mode keys */}
      {([["hot", "HOT CUE", "#f2f2f2", 1097], ["loop", "BEAT LOOP", ORANGE, 1196], ["slip", "SLIP LOOP", "#b46bff", 1295], ["jump", "BEAT JUMP", "#ff4a6a", 1395]] as [PadMode, string, string, number][]).map(([m, lb, col, cx]) =>
        <SPush key={m} x={P(cx - 42)} y={Y(2224)} w={L(84)} h={L(24)} rx={0.6} label={lb} size={1.9} fill="#141618" ring={col} ringWidth={0.6} textColor={col} color={col} litText="#111"
          lit={ui.mode === m} blink={m === "hot" && ui.call} aria={`Pad mode ${lb}`} onClick={() => pickMode(m)}
          title={`${lb}${m === "hot" ? " (CALL): press = Hot Cue mode; press again in Hot Cue mode = call-up mode (SUBMOTIF loads every hot cue, so calling only confirms it)" : ""}`} />)}
      {/* performance pads */}
      {Array.from({ length: 8 }, (_, i) => {
        const cx = [1097.5, 1196.5, 1295.5, 1394.5][i % 4], cy = i < 4 ? 2326 : 2425, col = padCol(i), held = heldPad === i, blink = padBlink(i);
        const lbl = ui.mode === "hot" ? `Hot cue ${"ABCDEFGH"[i]}${hot[i] ? "" : " (empty)"}`
          : ui.mode === "jump" ? `Beat jump ${bt(JUMP1[i])} ${JUMP1[i] < 0 ? "back" : "forward"}`
          : `${MODE_NAME[ui.mode]} ${bt((ui.mode === "loop" ? LOOP1 : SLIPL)[i])} beat`;
        return (
          <g key={i}>
            <SPush x={P(cx - 43)} y={Y(cy - 43)} w={L(86)} h={L(86)} rx={1.2} label="" fill="url(#xz-pad)" ring={col ?? "#3a3e42"} ringWidth={col ? 1.0 : 0.5} disabled={!has}
              aria={`Deck ${k + 1} pad ${i + 1}: ${lbl}`} onDown={() => padDown(i)} onUp={() => padUp(i)} />
            {col && <rect x={P(cx - 37)} y={Y(cy - 37)} width={L(74)} height={L(74)} rx={0.9} fill={col} opacity={(held ? 0.6 : 0.2) * bright} style={{ pointerEvents: "none" }}>
              {blink && <animate attributeName="opacity" values="0.5;0.5;0.06;0.06" keyTimes="0;0.5;0.5;1" dur="0.6s" repeatCount="indefinite" />}
            </rect>}
          </g>
        );
      })}
    </g>
  );
}

/** Jog ring illumination, platter and the on-jog display (SIMPLE / INFO / ARTWORK; AUTO = INFO while the browse screen is shown). */
function JogFace({ k, d, vinyl, cfg, detail, range, browsing }: { k: number; d?: DeckView; vinyl: boolean; cfg: Cfg; detail: TrackDetail | null; range: number; browsing: boolean }) {
  const cx = X(JX + DX[k]), cy = Y(JY);
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const at = (r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = at(r, a0), [x1, y1] = at(r, a1); return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`; };
  const sr = detail?.sample_rate ?? 44100;
  const fpb = detail?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const loopBeats = d?.loop_active ? ((d.loop_end_s - d.loop_start_s) * sr) / fpb : null;
  const lcd = 0.45 + cfg.jogLcd * 0.11;
  const mode = cfg.jogMode === "AUTO" ? (browsing ? "INFO" : "SIMPLE") : cfg.jogMode;
  const remain = (d?.duration_s ?? 0) - (d?.position_s ?? 0);
  const ringOn = cfg.ringBright > 0;
  const ringFlash = cfg.ringInd && !!d?.playing && !!d?.has_track && remain < 30;
  const ind = (t: string, a: number, on: boolean, col: string) => {
    const [x, y] = at(L(113), a); const ra = a > 90 && a < 270 ? a - 180 : a < -90 ? a + 180 : a;
    return <text key={t} x={x} y={y + 0.8} fontSize={2.3} fontWeight={800} fill={on ? col : "#5a5e62"} textAnchor="middle" transform={`rotate(${ra} ${x} ${y})`}>{t}</text>;
  };
  const durS = Math.max(1, d?.duration_s ?? 1), frac = Math.min(1, (d?.position_s ?? 0) / durS);
  const pitch = d ? (d.rate - 1) * 100 : 0;
  const key = detail?.summary?.key ?? detail?.summary?.camelot ?? "—";
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* outer ring with the illuminated holes */}
      <circle cx={cx} cy={cy} r={L(328)} fill="none" stroke="url(#xz-ring)" strokeWidth={L(20)} />
      <circle cx={cx} cy={cy} r={L(288)} fill="none" stroke="#14171a" strokeWidth={L(62)} />
      <g opacity={ringOn ? 0.5 + cfg.ringBright * 0.25 : 0.35}>
        {ringFlash && <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur={remain < 15 ? "0.4s" : "0.8s"} repeatCount="indefinite" />}
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i * 360) / 24, [ex, ey] = at(L(296), a);
          return <g key={i}><ellipse cx={ex} cy={ey} rx={L(28)} ry={L(19)} transform={`rotate(${a} ${ex} ${ey})`} fill={ringOn ? "#4a5259" : "#24282c"} stroke="#3c4248" strokeWidth={0.3} />
            {[279, 296, 313].map((r, j) => { const [sx, sy] = at(L(r), a + 7.5 + (j - 1) * 1.2); return <circle key={j} cx={sx} cy={sy} r={L(5)} fill={ringOn ? "#4a5259" : "#24282c"} stroke="#3c4248" strokeWidth={0.2} />; })}</g>;
        })}
      </g>
      <circle cx={cx} cy={cy} r={L(338)} fill="none" stroke="#4a4f54" strokeWidth={0.5} />
      <circle cx={cx} cy={cy} r={L(257)} fill="url(#xz-plat)" stroke="#060606" strokeWidth={0.7} />
      {[0.6, 0.75, 0.9].map((q) => <circle key={q} cx={cx} cy={cy} r={L(257) * q} fill="none" stroke="#2c3034" strokeWidth={0.3} />)}
      <circle cx={cx} cy={cy} r={L(257)} fill="url(#xz-sheen)" />
      {/* on-jog display */}
      <g opacity={lcd}>
        <circle cx={cx} cy={cy} r={L(124)} fill="#050505" stroke="#2a2a2a" strokeWidth={0.4} />
        {ind("MODE", 0, true, "#d6d6d6")}
        {ind("SLIP", -50, !!d?.slip, RED)}
        {ind("VINYL", 50, vinyl, BLUE)}
        {ind("SYNC", -130, !!d?.sync, "#ffffff")}
        {ind("MASTER", 130, !!d?.is_master, ORANGE)}
        {ind("BEAT SYNC", 180, !!d?.sync, "#d6d6d6")}
        <circle cx={cx} cy={cy} r={L(103)} fill="#0a0a0a" stroke="#3a3a3a" strokeWidth={0.4} />
        {/* operation status: rotates during playback, stops when paused */}
        <circle cx={cx} cy={cy} r={L(96)} fill="none" stroke="#1c2a44" strokeWidth={L(10)} />
        <g transform={`rotate(${rot} ${cx} ${cy})`}><path d={arc(L(96), -7, 7)} stroke="#ffffff" strokeWidth={L(10)} fill="none" /></g>
        {d?.has_track && <g transform={`rotate(${((d.cue_s ?? 0) * 200) % 360} ${cx} ${cy})`}><path d={arc(L(96), -3, 3)} stroke={ORANGE} strokeWidth={L(10)} fill="none" /></g>}
        {mode === "INFO" ? (
          <g>
            <circle cx={cx} cy={cy - L(62)} r={L(18)} fill={d?.has_track ? "url(#xz-art)" : "#151515"} />
            <text x={cx - L(60)} y={cy - L(36)} fontSize={2.1} fill="#d0d0d0" textAnchor="middle">{key}</text>
            <text x={cx + L(60)} y={cy - L(36)} fontSize={2.1} fill="#fff" textAnchor="middle">{range === 100 ? "WIDE" : `±${range}`}</text>
            <text x={cx} y={cy - L(22)} fontSize={2.6} fill="#fff" textAnchor="middle">{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}%`}</text>
            <text x={cx} y={cy + L(8)} fontSize={5} fontWeight={700} fill={d?.is_master ? ORANGE : "#fff"} textAnchor="middle">{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "--.-"}</text>
            {/* playback position bar with memory / hot cue marks */}
            <rect x={cx - L(70)} y={cy + L(20)} width={L(140)} height={L(9)} fill="#222" />
            <rect x={cx - L(70)} y={cy + L(20)} width={L(140) * frac} height={L(9)} fill="#9ab4d8" />
            {(detail?.cues ?? []).map((c) => <rect key={c.id} x={cx - L(70) + L(140) * Math.min(1, c.frame / sr / durS) - 0.2} y={cy + L(15)} width={0.4} height={L(5)} fill={c.hotcue_slot != null ? GREEN : RED} />)}
            <text x={cx} y={cy + L(52)} fontSize={3} fill={loopBeats != null ? "#ffd26a" : cfg.remain[k] && d?.has_track && remain < 30 ? "#ff4a3a" : "#fff"} textAnchor="middle">
              {loopBeats != null ? `LOOP ${bt(Math.round(loopBeats * 16) / 16)}` : d?.has_track ? `${cfg.remain[k] ? "−" : ""}${fmtTime(cfg.remain[k] ? remain : d.position_s)}` : "--:--"}</text>
          </g>
        ) : (
          <g>
            <circle cx={cx} cy={cy} r={L(mode === "ARTWORK" ? 86 : 58)} fill={d?.has_track ? "url(#xz-art)" : "#0b0b0b"} stroke="#d8d8d8" strokeWidth={0.5} />
            {mode === "SIMPLE" && (loopBeats != null
              ? <><text x={cx} y={cy - 1} fontSize={2.6} fontWeight={800} fill="#ffd26a" textAnchor="middle">LOOP</text><text x={cx} y={cy + 5} fontSize={5.4} fontWeight={800} fill="#fff" textAnchor="middle">{bt(Math.round(loopBeats * 16) / 16)}</text></>
              : <text x={cx} y={cy + 1.6} fontSize={4.4} fontWeight={800} fill="#fff" textAnchor="middle">{d?.has_track ? fmtTime(d.position_s) : ""}</text>)}
          </g>
        )}
      </g>
    </g>
  );
}

// --- the unit ------------------------------------------------------------------------------------------------------------
type Item = { label: string; right?: string; track?: TrackSummary; open?: () => Promise<Level> | Level };
type Level = { title: string; items: Item[]; cursor: number; tracks?: boolean };
type Page = "wave" | "browse" | "tag" | "search" | "shortcut" | "utility" | "filter";
type Menu = { title: string; items: [string, () => void][]; cursor: number } | null;
const camRel = (a: string | null | undefined, b: string | null | undefined) => {
  const m = /^(\d{1,2})([AB])$/.exec(a ?? ""), q = /^(\d{1,2})([AB])$/.exec(b ?? "");
  if (!m || !q) return false;
  const dn = Math.abs(Number(m[1]) - Number(q[1]));
  return (m[2] === q[2] && (dn === 0 || dn === 1 || dn === 11)) || (m[1] === q[1]);
};
const SW = 1280, SH = 707;   // screen canvas (7" 16:9 panel, 154.7 × 85.4 mm on the drawing)

export function XdjXzUnit({ n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify } = useApp() as any;
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const d0 = decks[0], d1 = decks[1];
  const [det0, rel0] = useDetail(d0?.asset_id);
  const [det1, rel1] = useDetail(d1?.asset_id);
  const dets = [det0, det1], rels = [rel0, rel1];
  const [ui, setUi] = useState<DeckUi[]>([UI0, UI0]);
  const upd = (k: number) => (p: Partial<DeckUi>) => setUi((u) => u.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const [cfg, setCfg] = useState<Cfg>(CFG0);
  const [shift, setShift] = useState([false, false]);
  const shiftDeck = shift[0] ? 0 : shift[1] ? 1 : null;
  const [msg, setMsg] = useState<({ text: string; at: number } | null)[]>([null, null]);
  const flash = (k: number, text: string) => setMsg((m) => m.map((x, i) => (i === k ? { text, at: Date.now() } : x)));
  useEffect(() => { if (!msg[0] && !msg[1]) return; const h = window.setTimeout(() => setMsg((m) => m.map((x) => (x && Date.now() - x.at > 2500 ? null : x))), 2600); return () => window.clearTimeout(h); }, [msg]);
  const [loopInfo, setLoopInfo] = useState<(string | null)[]>([null, null]);
  const pend = useRef<Pend>({ play: [null, null], dbl: [null, null] });
  const libCache = useRef<TrackSummary[]>([]);
  const libIds = async () => { const ts = (await api.listTracks("")) ?? []; libCache.current = ts; return ts.map((x) => x.id); };
  useEffect(() => { libIds().catch(() => {}); set("master_eq_on", 0, 1); }, []);

  // ---- Instant Doubles: the other deck's track at the same position (SYNC held 1 s, or LOAD pressed twice)
  const instDoubles = async (k: number) => {
    const o = decks[1 - k];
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

  // ---- HISTORY: tracks played for about 1 minute
  const [history, setHistory] = useState<TrackSummary[]>([]);
  const played = useRef<Record<string, number>>({});
  const lastTick = useRef(performance.now());
  useEffect(() => {
    const now = performance.now(), dt = (now - lastTick.current) / 1000;
    lastTick.current = now;
    for (const dk of [d0, d1]) {
      if (!dk?.asset_id || !dk.playing || dt > 2) continue;
      const tot = (played.current[dk.asset_id] = (played.current[dk.asset_id] ?? 0) + dt);
      if (tot >= 60 && tot - dt < 60) {
        const tsum = libCache.current.find((x) => x.id === dk.asset_id);
        if (tsum) setHistory((h) => [tsum, ...h.filter((x) => x.id !== tsum.id)].slice(0, 999));
      }
    }
  }, [d0?.position_s, d1?.position_s]);

  // ---- screen state
  const [page, setPage] = useState<Page>("wave");
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(16);
  const [grid, setGrid] = useState(false);
  const gridPend = useRef<{ frames: number; timer: number | null }>({ frames: 0, timer: null });
  const [gridShown, setGridShown] = useState(0);
  const [stack, setStack] = useState<Level[]>([]);
  const [lastBrowse, setLastBrowse] = useState<Level[]>([]);
  const [menu, setMenu] = useState<Menu>(null);
  const [info, setInfo] = useState(false);
  const [sortBy, setSortBy] = useState<"TITLE" | "ARTIST" | "BPM" | "KEY">("TITLE");
  const [filterOn, setFilterOn] = useState(false);
  const [filterCond, setFilterCond] = useState({ bpm: true, key: true });
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [setCursor, setSetCursor] = useState(0);
  const [jumpMode, setJumpMode] = useState(false);
  const loadDown = useRef<number[]>([0, 0]);
  const tagCrate = async () => {
    let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list");
    if (!c) c = { id: await api.createCrate("Tag list"), name: "Tag list", members: [] };
    return c;
  };
  useEffect(() => { api.listCrates().then((cs) => setTagIds((cs ?? []).find((c) => c.name === "Tag list")?.members ?? [])).catch(() => {}); }, []);

  const masterDeck = decks.slice(0, 2).find((x) => x?.is_master && x.has_track);
  const masterDet = masterDeck === d0 ? det0 : masterDeck === d1 ? det1 : null;
  const sortTracks = (ts: TrackSummary[], by = sortBy) => [...ts].sort((a, b) =>
    by === "ARTIST" ? (a.artist ?? "").localeCompare(b.artist ?? "") : by === "BPM" ? (a.bpm ?? 0) - (b.bpm ?? 0) : by === "KEY" ? (a.camelot ?? "").localeCompare(b.camelot ?? "", undefined, { numeric: true }) : a.title.localeCompare(b.title));
  const applyFilter = (ts: TrackSummary[]) => {
    if (!filterOn || !masterDeck) return ts;
    const mb = (masterDeck.bpm || 0) * (masterDeck.rate || 1), mk = masterDet?.summary?.camelot;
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
      { label: "SEARCH", open: () => { setPage("search"); return trackLevel("SEARCH", []); } },
    ] };
  };
  const tagLevel = async (): Promise<Level> => {
    const [c, ts] = await Promise.all([tagCrate(), api.listTracks("")]);
    const byId = new Map((ts ?? []).map((x) => [x.id, x]));
    setTagIds(c.members);
    return trackLevel("TAG LIST", c.members.map((id) => byId.get(id)).filter(Boolean) as TrackSummary[]);
  };
  const closeToWave = () => { if (page === "browse") setLastBrowse(stack); setPage("wave"); };
  const openPage = async (p: Page, fresh = false) => {
    setMenu(null); setInfo(false);
    if (page === p && !fresh) { closeToWave(); return; }   // pressing the key again returns to the normal playback screen
    if (page === "browse") setLastBrowse(stack);
    setPage(p);
    try {
      if (p === "browse") setStack(!fresh && lastBrowse.length ? lastBrowse : [await rootBrowse()]);
      else if (p === "tag") setStack([await tagLevel()]);
      else if (p === "search") setStack([trackLevel("SEARCH", query ? (await api.listTracks(query)) ?? [] : [])]);
      else if (p === "shortcut" || p === "utility" || p === "filter") setSetCursor(0);
    } catch (e) { fail(e); }
  };
  const openCategory = async (name: "TRACK" | "PLAYLIST") => {
    setMenu(null); setInfo(false); setPage("browse");
    try { const r = await rootBrowse(); const it = r.items.find((i) => i.label === name); setStack([r, ...(it?.open ? [await it.open()] : [])]); } catch (e) { fail(e); }
  };
  const runSearch = async (q: string) => { setQuery(q); try { setStack([trackLevel("SEARCH", q ? (await api.listTracks(q)) ?? [] : [])]); } catch (e) { fail(e); } };
  const top = stack[stack.length - 1];
  const listPage = page === "browse" || page === "tag" || page === "search";
  const shownItems = (lv?: Level) => (lv?.tracks ? applyFilter(sortTracks(lv.items.map((i) => i.track!))).map((x) => ({ label: x.title, right: x.artist ?? "", track: x })) : lv?.items ?? []);
  const items: Item[] = listPage ? shownItems(top) : [];
  const cur = top ? Math.min(top.cursor, Math.max(0, items.length - 1)) : 0;
  const setCur = (c: number) => setStack((s) => s.map((lv, i) => (i === s.length - 1 ? { ...lv, cursor: Math.max(0, Math.min(items.length - 1, c)) } : lv)));
  const hiTrack = listPage ? items[cur]?.track : undefined;
  const openItem = async (it: Item) => {
    if (it.track) {
      setMenu({ title: it.track.title, cursor: 1, items: [["CANCEL", () => setMenu(null)], ["LOAD TO DECK1", () => loadTo(0, it.track!.id, true)], ["LOAD TO DECK2", () => loadTo(1, it.track!.id, true)]] });
      return;
    }
    if (it.open) { try { const lv = await it.open(); setStack((s) => [...s, lv]); } catch (e) { fail(e); } }
  };
  const loadTo = async (k: number, id: string, play = false) => {
    setMenu(null);
    if (cfg.loadLock && decks[k]?.playing) { flash(k, "LOAD LOCK — pause the deck first"); return; }
    pend.current.play[k] = play ? id : null;
    try { await api.loadDeck(k, id); if (listPage) closeToWave(); } catch (e) { pend.current.play[k] = null; fail(e); }
  };
  const loadKey = (k: number) => {
    const now = Date.now(), twice = now - loadDown.current[k] < 700;
    loadDown.current[k] = now;
    if (twice) { loadDown.current[k] = 0; instDoubles(k); return; }   // LOAD twice = Instant Doubles
    if (hiTrack) loadTo(k, hiTrack.id);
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
  const fc = v("fader_curve", 0, 0), xc = v("xf_curve", 0, 2);
  type Setting = [string, string, () => void];
  const sQBeat: Setting = ["QUANTIZE BEAT VALUE", bt(cfg.qBeat), () => setCfg((c) => ({ ...c, qBeat: cycle([1 / 8, 1 / 4, 1 / 2, 1], c.qBeat) }))];
  const sHcAuto: Setting = ["HOT CUE AUTO LOAD", "ON", () => notify?.("SUBMOTIF always loads every hot cue with the track (HOT CUE AUTO LOAD: ON)", "info")];
  const sJogMode: Setting = ["JOG DISPLAY MODE", cfg.jogMode, () => setCfg((c) => ({ ...c, jogMode: cycle<JogMode>(["AUTO", "INFO", "SIMPLE", "ARTWORK"], c.jogMode) }))];
  const sEq: Setting = ["EQUALIZER CURVE", eqIso ? "ISOLATOR" : "EQUALIZER", () => set("eq_profile", 0, eqIso ? 2 : 1)];
  const sFader: Setting = ["CHANNEL FADER CURVE", `CURVE${({ 1: 1, 0: 2, 2: 3 } as Record<number, number>)[fc] ?? 2}`, () => set("fader_curve", 0, ({ 1: 0, 0: 2, 2: 1 } as Record<number, number>)[fc] ?? 0)];
  const sXf: Setting = ["CROSSFADER CURVE", `CURVE${({ 1: 1, 2: 2, 0: 3 } as Record<number, number>)[xc] ?? 2}`, () => set("xf_curve", 0, ({ 1: 2, 2: 0, 0: 1 } as Record<number, number>)[xc] ?? 2)];
  const sPhones: Setting = ["HEADPHONES MONO SPLIT/STEREO", v("output_mode", 0, 0) === 3 ? "MONO SPLIT" : "STEREO", () => set("output_mode", 0, v("output_mode", 0, 0) === 3 ? 0 : 3)];
  const sLcd: Setting = ["LCD BRIGHTNESS", String(cfg.lcd), () => setCfg((c) => ({ ...c, lcd: (c.lcd % 5) + 1 }))];
  const sJogLcd: Setting = ["JOG LCD BRIGHTNESS", String(cfg.jogLcd), () => setCfg((c) => ({ ...c, jogLcd: (c.jogLcd % 5) + 1 }))];
  const shortcutSet: Setting[] = [
    ["TRACK", "▶", () => openCategory("TRACK")], ["PLAYLIST", "▶", () => openCategory("PLAYLIST")], ["SEARCH", "▶", () => openPage("search", true)],
    ["ACTIVE DECK", `DECK${active + 1}`, () => setActive((a) => 1 - a)], sQBeat, sHcAuto, sJogMode, sEq, sFader, sXf, sPhones, sLcd, sJogLcd];
  // Output attenuators / peak limiter (engine `master_att` / `booth_att` −24…0 dB, `master_limiter`): unit settings 0/−6/−12 dB
  const attSet = (name: string, id: string): Setting => {
    const x = v(id, 0, 0), cur = [0, -6, -12].reduce((b, y) => (Math.abs(y - x) < Math.abs(b - x) ? y : b), 0);
    return [name, `${cur}dB`, () => set(id, 0, cur === 0 ? -6 : cur === -6 ? -12 : 0)];
  };
  const limSet = (name: string, on: string, off: string): Setting => [name, v("master_limiter", 0, 0) > 0.5 ? on : off, () => set("master_limiter", 0, v("master_limiter", 0, 0) > 0.5 ? 0 : 1)];
  const utilSet: Setting[] = [
    ["LOAD LOCK", cfg.loadLock ? "LOCK" : "UNLOCK", () => setCfg((c) => ({ ...c, loadLock: !c.loadLock }))],
    ["NEEDLE LOCK", cfg.needleLock ? "LOCK" : "UNLOCK", () => setCfg((c) => ({ ...c, needleLock: !c.needleLock }))],
    sQBeat, sHcAuto,
    ["HOT CUE COLOR", cfg.hcColor ? "ON" : "OFF", () => setCfg((c) => ({ ...c, hcColor: !c.hcColor }))],
    ["AUTO CUE LEVEL", typeof cfg.acueLevel === "number" ? `${cfg.acueLevel} dB` : "MEMORY", () => setCfg((c) => ({ ...c, acueLevel: cycle(ACUE_LV, c.acueLevel) }))],
    ["SLIP FLASHING", cfg.slipFlash ? "ON" : "OFF", () => setCfg((c) => ({ ...c, slipFlash: !c.slipFlash }))],
    ["ON AIR DISPLAY", cfg.onAir ? "ON" : "OFF", () => setCfg((c) => ({ ...c, onAir: !c.onAir }))],
    sJogMode,
    ["JOG RING BRIGHTNESS", cfg.ringBright ? String(cfg.ringBright) : "OFF", () => setCfg((c) => ({ ...c, ringBright: (c.ringBright + 1) % 3 }))],
    ["JOG RING INDICATOR", cfg.ringInd ? "ON" : "OFF", () => setCfg((c) => ({ ...c, ringInd: !c.ringInd }))],
    ["VINYL SPEED ADJUST", cfg.vsaMode, () => setCfg((c) => ({ ...c, vsaMode: cycle(["TOUCH&RELEASE", "TOUCH", "RELEASE"], c.vsaMode) as Cfg["vsaMode"] }))],
    ["AUTO PLAY MODE", cfg.autoPlay ? "ON" : "OFF", () => setCfg((c) => ({ ...c, autoPlay: !c.autoPlay }))],
    sEq, sFader, sXf,
    ["MASTER EQUALIZER", "MASTER AND BOOTH OUT", () => notify?.("SUBMOTIF's booth output is fed after the master EQ, so the master EQ always applies to MASTER and BOOTH", "info")],
    attSet("MASTER ATTENUATOR", "master_att"), attSet("BOOTH MONITOR ATTENUATOR", "booth_att"), limSet("PEAK LIMITER", "ON", "OFF"),
    sPhones,
    ["PAD/BUTTON BRIGHTNESS", String(cfg.padBright), () => setCfg((c) => ({ ...c, padBright: (c.padBright % 4) + 1 }))],
    sLcd, sJogLcd];
  const filterSet: Setting[] = [
    ["TRACK FILTER", filterOn ? "ON" : "OFF", () => setFilterOn((x) => !x)],
    ["BPM (MASTER DECK ±6 %)", filterCond.bpm ? "✓" : "—", () => setFilterCond((c) => ({ ...c, bpm: !c.bpm }))],
    ["KEY (MATCHING THE MASTER DECK)", filterCond.key ? "✓" : "—", () => setFilterCond((c) => ({ ...c, key: !c.key }))],
  ];
  const settings = page === "utility" ? utilSet : page === "filter" ? filterSet : shortcutSet;

  // ---- GRID ADJUST mode on the normal playback screen: shifts the active deck's beatgrid as a new grid revision
  type GOp = { op: "shift"; frames: number } | { op: "set_downbeat"; frame: number };
  const gridLog = useRef<GOp[][]>([[], []]);        // inverse operations of this Grid Adjust session, per deck (for RESET)
  useEffect(() => { gridLog.current[0] = []; }, [d0?.asset_id]);
  useEffect(() => { gridLog.current[1] = []; }, [d1?.asset_id]);
  useEffect(() => { if (!grid) gridLog.current = [[], []]; }, [grid]);
  const gridOp = async (op: GOp) => {
    const det = dets[active], id = decks[active]?.asset_id;
    if (!det?.grid || !id) { flash(active, "NO BEATGRID"); return; }
    const bib = det.grid.beat_in_bar, bi = bib.findIndex((x) => x === 0);
    const inverse: GOp = op.op === "shift" ? { op: "shift", frames: -op.frames } : { op: "set_downbeat", frame: det.grid.beats[bi >= 0 ? bi : 0] ?? 0 };
    try { await api.correctGrid(id, det.grid.id, op); gridLog.current[active].push(inverse); rels[active](); } catch (e) { fail(e); }
  };
  // RESET (manual p.72: "Resets the adjusted beatgrid"): the inverse operations of this session are applied as new grid revisions.
  const gridReset = async () => {
    const det = dets[active], id = decks[active]?.asset_id, ops = gridLog.current[active].splice(0).reverse();
    if (!det?.grid || !id || !ops.length) { flash(active, "NOTHING TO RESET"); return; }
    let base = det.grid.id;
    try { for (const op of ops) base = (await api.correctGrid(id, base, op)).id; rels[active](); } catch (e) { fail(e); }
  };
  // SHIFT GRID (manual p.72: "Reflects the results adjusted by using pitch bend during SYNC on the beatgrid"): the beat offset to the sync master.
  const gridShiftToMaster = () => {
    const dk = decks[active], m = decks.slice(0, 2).find((x, i) => i !== active && x?.is_master && x.has_track), fpbG = dets[active]?.grid?.frames_per_beat;
    if (!dk || !m || !fpbG) { flash(active, "SHIFT GRID: NO SYNC MASTER"); return; }
    let dl = (((dk.beat - m.beat) % 1) + 1) % 1; if (dl >= 0.5) dl -= 1;
    if (Math.abs(dl) > 0.001) gridOp({ op: "shift", frames: dl * fpbG });
  };
  const gridTurn = (dd: number) => {
    const sr = dets[active]?.sample_rate ?? 44100, p = gridPend.current;
    p.frames += dd * Math.round(sr / 1000);   // 1 ms per detent
    setGridShown(p.frames);
    if (p.timer) window.clearTimeout(p.timer);
    p.timer = window.setTimeout(() => { const fr = p.frames; p.frames = 0; p.timer = null; setGridShown(0); if (fr) gridOp({ op: "shift", frames: fr }); }, 700);
  };

  // ---- rotary selector / BACK / MENU
  const onTurn = (dd: number) => {
    if (menu) { setMenu({ ...menu, cursor: Math.max(0, Math.min(menu.items.length - 1, menu.cursor + dd)) }); return; }
    if (page === "shortcut" || page === "utility" || page === "filter") { setSetCursor((c) => Math.max(0, Math.min(settings.length - 1, c + dd))); return; }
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
    if (grid) gridTurn(dd); else setZoom((z) => Math.max(2, Math.min(64, dd > 0 ? z * 1.25 : z / 1.25)));
  };
  const onPress = () => {
    if (menu) { menu.items[menu.cursor]?.[1](); return; }
    if (page === "shortcut" || page === "utility" || page === "filter") { settings[setCursor]?.[2](); return; }
    if (listPage && items[cur]) openItem(items[cur]);
  };
  const onHold = () => {
    if (page === "wave") { setGrid((g) => !g); return; }   // rotary selector 1 s: ZOOM ↔ GRID ADJUST
    if (listPage) setJumpMode((j) => !j);                   // Letter / Page Jump
  };
  const back = () => {
    if (menu) { setMenu(null); return; }
    if (info) { setInfo(false); return; }
    if (stack.length > 1 && listPage) { setStack((s) => s.slice(0, -1)); return; }
    closeToWave();
  };
  const backHold = () => { setMenu(null); if (stack.length > 1) setStack((s) => [{ ...s[0], cursor: 0 }]); };
  const menuKey = () => {
    if (page === "utility") { setPage("wave"); return; }
    if (page === "tag") {
      setMenu({ title: "TAGLIST MENU", cursor: 0, items: [["CANCEL", () => setMenu(null)],
        ["REMOVE ALL TRACKS", async () => { setMenu(null); try { const c = await tagCrate(); await api.setCrateMembers(c.id, []); setStack([await tagLevel()]); } catch (e) { fail(e); } }],
        ["CREATE PLAYLIST", async () => { setMenu(null); try { const c = await tagCrate(); const cs = (await api.listCrates()) ?? []; let i = 1; while (cs.some((x) => x.name === `TAG LIST ${String(i).padStart(3, "0")}`)) i++;
          const id = await api.createCrate(`TAG LIST ${String(i).padStart(3, "0")}`); await api.setCrateMembers(id, c.members); notify?.(`Playlist TAG LIST ${String(i).padStart(3, "0")} created`, "ok"); } catch (e) { fail(e); } }]] });
      return;
    }
    if (listPage && top?.tracks) {
      setMenu({ title: "SORT", cursor: Math.max(0, ["TITLE", "ARTIST", "BPM", "KEY"].indexOf(sortBy) + 1), items: [["CANCEL", () => setMenu(null)],
        ...(["TITLE", "ARTIST", "BPM", "KEY"] as const).map((s) => [s, () => { setSortBy(s); setMenu(null); setCur(0); }] as [string, () => void])] });
      return;
    }
    if (page === "wave" && grid) {
      setMenu({ title: `GRID ADJUST — DECK${active + 1}`, cursor: 2, items: [["CANCEL", () => setMenu(null)],
        ["RESET", () => { setMenu(null); gridReset(); }],
        ["SNAP GRID (CUE)", () => { setMenu(null); const dk = decks[active]; if (dk) gridOp({ op: "set_downbeat", frame: dk.cue_s * (dets[active]?.sample_rate ?? 44100) }); }],
        ["SHIFT GRID", () => { setMenu(null); gridShiftToMaster(); }]] });
    }
  };
  const pressT = useRef<Record<string, number>>({});
  const hold = (key: string, short: () => void, long: () => void, ms = 1000) => ({
    onDown: () => { pressT.current[key] = Date.now(); },
    onUp: () => { const t0 = pressT.current[key]; if (!t0) return; delete pressT.current[key]; (Date.now() - t0 >= ms ? long : short)(); },
  });
  // TIME MODE (AUTO CUE) and DECK QUANTIZE act on both decks, or only on the deck whose SHIFT is held
  const perDeck = <T,>(arr: T[], f2: (x: T) => T) => arr.map((x, i) => (shiftDeck == null || shiftDeck === i ? f2(x) : x));
  const timeMode = hold("time", () => setCfg((c) => ({ ...c, remain: perDeck(c.remain, (x) => !x) })), () => setCfg((c) => ({ ...c, autoCue: perDeck(c.autoCue, (x) => !x) })));
  const deckQuant = () => { const on = !(shiftDeck != null ? ui[shiftDeck].quant : ui[0].quant || ui[1].quant); setUi((u) => u.map((x, i) => (shiftDeck == null || shiftDeck === i ? { ...x, quant: on } : x))); };

  // ---- mixer: SOUND COLOR FX (pressed key blinks; pressing it again turns the effect off)
  const fx = v("color_fx", 0, 0);
  const [scOn, setScOn] = useState(true);
  const [stash, setStash] = useState([0, 0]);
  const colorOf = (c: number) => (scOn ? v("color", c, 0) : stash[c]);
  const pickColorFx = (id: number) => {
    if (scOn && fx === id) { setStash([0, 1].map((c) => v("color", c, 0))); [0, 1].forEach((c) => set("color", c, 0)); setScOn(false); return; }
    set("color_fx", 0, id);
    if (!scOn) { stash.forEach((x, c) => set("color", c, x)); setScOn(true); }
  };
  const turnColor = (c: number, x: number) => (scOn ? set("color", c, x) : setStash((s) => s.map((y, k) => (k === c ? x : y))));

  // ---- mixer: BEAT FX
  const bOn = v("beat_fx_on", 0, 0) > 0.5;
  const bType = v("beat_fx_type", 0, 1);
  const bTime = v("beat_fx_time", 0, 1);
  const bTarget = v("beat_fx_target", 0, 64);
  const bBpmSet = v("beat_fx_bpm", 0, 0);
  const bands = Math.round(v("beat_fx_bands", 0, 7));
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
  const pickType = (kk: number) => {
    setSelIdx(kk);
    const [id, , , , u] = SEL[kk];
    if (id === bType) return;
    timeMem.current[bType] = bTime;
    set("beat_fx_param", 0, -1);
    set("beat_fx_type", 0, id);
    set("beat_fx_time", 0, timeMem.current[id] ?? (u === "rev" ? 0.5 : u === "pitch" ? 0 : 1));
  };
  const [tapHeld, setTapHeld] = useState(false);
  const taps = useRef<number[]>([]);
  const setBpm = (x: number) => set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, x)) * 10) / 10);
  const autoTap = () => { if (tap) set("beat_fx_bpm", 0, 0); else setBpm(lastBpm.current); taps.current = []; };
  const onTap = () => {
    setTapHeld(true);
    if (!tap) return;   // the TAP button enters the BPM only in TAP mode (AUTO/TAP selects the mode)
    const now = performance.now();
    taps.current = [...taps.current, now].filter((p, i, a) => i === a.length - 1 || a[i + 1] - p < 2000).slice(-8);
    if (taps.current.length >= 3) {
      const dd = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      setBpm(60000 / (dd.reduce((a, b) => a + b, 0) / dd.length));
      if (unit === "beat") set("beat_fx_time", 0, 1);   // beat → 1/1
    }
  };
  const step = (dir: 1 | -1) => {
    const nx = dir > 0 ? list.find((b) => b > bTime + 1e-6) : [...list].reverse().find((b) => b < bTime - 1e-6);
    if (nx != null) set("beat_fx_time", 0, nx);
  };
  const lo = Math.max(msMin, 1), hi = Math.max(lo * 1.01, Math.min(msMax, 64 * beatMs));
  const msNow = bTime * beatMs;
  const timeU = tapHeld && tap ? (bpm - 40) / 260 : unit === "rev" ? bTime : unit === "pitch" ? (pct(bTime) + 50) / 150 : Math.log(Math.min(hi, Math.max(lo, msNow)) / lo) / Math.log(hi / lo);
  const onTime = (u: number) => {
    if (tapHeld && tap) { setBpm(Math.round(40 + u * 260)); return; }   // TAP held + TIME: BPM manually
    if (unit === "rev") { set("beat_fx_time", 0, Math.max(0.01, u)); return; }
    if (unit === "pitch") { const p = Math.round(-50 + u * 150); set("beat_fx_time", 0, p < 0 ? p / 50 : p / 100); return; }
    set("beat_fx_time", 0, (lo * (hi / lo) ** u) / beatMs);
  };
  const fmtMs = (ms: number) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1));
  const valTxt = (b: number) => (unit === "rev" ? `${Math.round(b * 100)}%` : unit === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}%` : bt(b));
  // X-PAD (touch strip on the mixer): touching engages the effect at that beat; sliding changes it; release turns it off and restores
  const [xpad, setXpad] = useState<number | null>(null);
  const padHold = useRef<{ time: number; param: number; wasOn: boolean; keep: boolean } | null>(null);
  const padParam = unit !== "rev";   // REVERB: X-PAD = cut-off frequency of the filter → beat_fx_param (reverb tone, dark … bright)
  const xpadAt = (z: number) => { setXpad(z); if (padParam) set("beat_fx_time", 0, unit === "pitch" ? XPAD_PITCH[z] : XPAD[z]); else set("beat_fx_param", 0, (z + 0.5) / 8); };
  const xpadDown = (z: number) => { padHold.current = { time: bTime, param: v("beat_fx_param", 0, -1), wasOn: bOn, keep: false }; xpadAt(z); if (!bOn) engage(); };
  const xpadUp = () => {
    const h = padHold.current;
    if (!h) return;
    padHold.current = null; setXpad(null);
    if (h.keep) return;
    if (padParam) set("beat_fx_time", 0, h.time); else set("beat_fx_param", 0, h.param);
    if (!h.wasOn) disengage();
  };
  useEffect(() => { const up = () => xpadUp(); window.addEventListener("pointerup", up); return () => window.removeEventListener("pointerup", up); });
  const onOff = () => { if (padHold.current) { padHold.current.keep = true; set("beat_fx_on", 0, 1); return; } if (bOn) disengage(); else engage(); };
  // the selector also rests on MIC / AUX / CH3 / CH4 positions; with no such input in the app the effect then has no source (target 0)
  const [chsPos, setChsPos] = useState<number | null>(null);
  const chsIdx = chsPos != null && (CHS[chsPos][1] ?? 0) === bTarget ? chsPos : Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  const pickChs = (i: number) => { setChsPos(i); set("beat_fx_target", 0, CHS[i][1] ?? 0); };

  const mPeak = t?.master_peak ?? [0, 0];
  const mMax = Math.max(...mPeak);
  const clip = mMax >= 0.999, nearClip = mMax >= 0.89;
  const chMeter = (cx: number, peak: number, label: string) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    const th = [15, 12, 9, 6, 3, 0, -3, -6, -9, -15, -24];
    return (
      <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
        {th.map((v0, i) => {
          const on = db >= v0 - 15 - 0.5, col = i === 0 ? ["#ff2030", "#3a0a0e"] : i < 5 ? ["#ff9a2a", "#3a240a"] : ["#38e04a", "#0c2a10"];
          return <rect key={i} x={X(cx - 63)} y={Y(1617 + i * 21.5 - 8)} width={L(10)} height={L(16)} rx={0.3} fill={on ? col[0] : col[1]} />;
        })}
      </g>
    );
  };
  const mstMeter = (y: number, peak: number, label: string) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    const th = [-24, -15, -9, -6, -3, 0, 3, 6, 9, 12, 15];
    return (
      <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
        {th.map((v0, i) => { const on = db >= v0 - 15 - 0.5, col = i >= 9 ? ["#ff9a2a", "#3a240a"] : ["#38e04a", "#0c2a10"];
          return <rect key={i} x={X(2760 + i * 21 - 8)} y={Y(y - 4)} width={L(16)} height={L(8)} rx={0.2} fill={on ? col[0] : col[1]} />; })}
      </g>
    );
  };

  // ---- screen helpers
  const sec = (s: number) => { const tt = Math.max(0, s), m = Math.floor(tt / 60), x = tt - m * 60; return [String(m).padStart(2, "0"), String(Math.floor(x)).padStart(2, "0"), String(Math.floor((x % 1) * 1000)).padStart(3, "0")]; };
  const onAir = (k: number) => cfg.onAir && !!decks[k]?.playing && v("fader", k, 1) > 0.02 && (t?.decks?.[k]?.peak ?? 0) > 0.001;
  const lcdF: CSSProperties = { filter: `brightness(${0.55 + cfg.lcd * 0.12})` };
  const btn = (on: boolean, extra: CSSProperties = {}): CSSProperties => ({ border: "1px solid #5a5a5a", background: on ? "#d8d8d8" : "#1a1a1a", color: on ? "#111" : "#e8e8e8", padding: "0 10px", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", ...extra });
  const keyName = (det: TrackDetail | null) => det?.summary?.key ?? det?.summary?.camelot ?? "—";
  const barsToCue = (k: number) => {
    const dk = decks[k], det = dets[k];
    if (!dk?.has_track || !det) return "—";
    const sr = det.sample_rate ?? 44100, fpbk = det.grid?.frames_per_beat ?? (dk.bpm ? (sr * 60) / dk.bpm : 0);
    const pts = det.cues.filter((c) => c.role === "memory" || c.hotcue_slot != null).map((c) => c.frame).filter((x) => x > dk.position_frames + 1);
    if (!pts.length || !fpbk) return "—";
    const beats = (Math.min(...pts) - dk.position_frames) / fpbk;
    return `${String(Math.floor(beats / 4)).padStart(2, "0")}.${Math.floor(beats % 4) + 1}`;
  };
  const holdT = [useRef(0), useRef(0)];
  const deckPanel = (k: number) => {
    const dk = decks[k], det = dets[k], has = !!dk?.has_track;
    const rem = cfg.remain[k];
    const [mm, ss, ms] = sec(rem ? (dk?.duration_s ?? 0) - (dk?.position_s ?? 0) : dk?.position_s ?? 0);
    const pitch = dk ? (dk.rate - 1) * 100 : 0;
    const trkNo = dk?.asset_id ? libCache.current.findIndex((x) => x.id === dk.asset_id) + 1 : 0;
    const remainS = (dk?.duration_s ?? 0) - (dk?.position_s ?? 0);
    const sr = det?.sample_rate ?? 44100, fpbk = det?.grid?.frames_per_beat ?? (dk?.bpm ? (sr * 60) / dk.bpm : sr / 2);
    const loopB = dk?.loop_active ? Math.round((((dk.loop_end_s - dk.loop_start_s) * sr) / fpbk) * 16) / 16 : null;
    const m = msg[k];
    const fr = Math.min(100, ((dk?.position_s ?? 0) / Math.max(1, dk?.duration_s ?? 1)) * 100);
    return (
      <div key={k} onClick={() => setActive(k)} style={{ position: "absolute", left: k ? 646 : 8, top: 404, width: 626, height: 296, border: `2px solid ${active === k ? "#7fb2ff" : "#2a2a2a"}`, background: "#050505", boxSizing: "border-box" }}>
        <div style={{ display: "flex", height: 56, background: "#141414", alignItems: "center" }}>
          <div style={{ width: 92, textAlign: "center", lineHeight: 1 }}>
            <div style={{ fontSize: 14, color: "#ddd" }}>DECK</div>
            <div style={{ fontSize: 30, color: "#fff" }}><span style={{ color: onAir(k) ? "#ff3a2a" : "transparent", fontSize: 22 }}>((</span>{k + 1}<span style={{ color: onAir(k) ? "#ff3a2a" : "transparent", fontSize: 22 }}>))</span></div>
          </div>
          <div style={{ flex: 1, fontSize: 28, color: "#f4f4f4", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingLeft: 10 }}>
            {m ? <span style={{ color: "#ffd24a" }}>{m.text}</span> : loopInfo[k] ? <span style={{ color: ORANGE }}>{loopInfo[k]}</span> : has ? `♪ ${dk?.title ?? ""}` : "No track loaded"}
          </div>
        </div>
        <div style={{ display: "flex", height: 116, padding: "6px 8px 0", gap: 10 }}>
          <div style={{ width: 84, textAlign: "center", lineHeight: 1.2, fontSize: 14, color: "#cfcfcf" }}>
            <div>TRACK</div><div style={{ fontSize: 28, color: "#fff" }}>{trkNo ? String(trkNo).padStart(2, "0") : "--"}</div>
            <div style={{ color: ui[k].quant ? (dk?.grid_valid ? "#ff3a2a" : "#777") : "#333" }}>QUANTIZE</div>
            <div style={{ color: ui[k].quant ? "#ddd" : "#333" }}>{bt(cfg.qBeat)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 4 }}>
            <span role="button" aria-label={`Deck ${k + 1} auto cue`} onClick={(e) => { e.stopPropagation(); setCfg((c) => ({ ...c, autoCue: c.autoCue.map((x, i) => (i === k ? !x : x)) })); }}
              style={{ border: `1px solid ${cfg.autoCue[k] && !cfg.autoPlay ? (cfg.acueLevel === "MEMORY" ? "#fff" : "#ff3a2a") : "#444"}`, color: cfg.autoCue[k] && !cfg.autoPlay ? (cfg.acueLevel === "MEMORY" ? "#fff" : "#ff3a2a") : "#444", fontSize: 14, padding: "1px 6px", cursor: "pointer" }}>A. CUE</span>
            <span style={{ border: "1px solid #ff3a2a", color: "#ff3a2a", fontSize: 14, padding: "1px 6px" }} title="HOT CUE AUTO LOAD: ON (SUBMOTIF loads every hot cue)">A. HOT CUE</span>
            <span style={{ border: `1px solid ${cfg.autoPlay ? "#fff" : "#333"}`, color: cfg.autoPlay ? "#fff" : "#333", fontSize: 14, padding: "1px 6px" }}>AUTO PLAY</span>
          </div>
          <div role="button" aria-label={`Deck ${k + 1} time display`} title="Touch: REMAIN / elapsed time"
            onPointerDown={(e) => { e.stopPropagation(); holdT[k].current = Date.now(); }}
            onPointerUp={(e) => { e.stopPropagation(); if (!holdT[k].current) return; holdT[k].current = 0; setCfg((c) => ({ ...c, remain: c.remain.map((x, i) => (i === k ? !x : x)) })); }}
            style={{ cursor: "pointer", lineHeight: 1, minWidth: 220 }}>
            <div style={{ fontSize: 14, color: rem ? "#fff" : "#444" }}>REMAIN</div>
            <div style={{ fontSize: 58, color: rem && has && remainS < 30 ? "#ff4a3a" : "#fff", fontWeight: 300, letterSpacing: -1 }}>{has ? `${mm}:${ss}` : "--:--"}<span style={{ fontSize: 24 }}>.{has ? ms : "---"}</span></div>
          </div>
          <div style={{ flex: 1, textAlign: "right", lineHeight: 1.15 }}>
            <div style={{ fontSize: 14, color: "#ddd" }}>TEMPO <span style={{ background: "#e83a2a", color: "#fff", padding: "0 4px" }}>{ui[k].range === 100 ? "WIDE" : `±${ui[k].range}`}</span></div>
            <div style={{ fontSize: 30, color: ui[k].reset ? "#7fb2ff" : "#fff", fontWeight: 300, marginTop: 6 }}>{`${pitch >= 0 ? "" : "−"}${Math.abs(pitch).toFixed(2)}%`}</div>
            <div style={{ fontSize: 16, color: loopB != null ? ORANGE : "#333" }}>LOOP {loopB != null ? bt(loopB) : ""}</div>
          </div>
          <div style={{ width: 100, border: `2px solid ${dk?.is_master ? ORANGE : "#ddd"}`, lineHeight: 1, alignSelf: "flex-start", marginTop: 2 }}>
            <div style={{ display: "flex", fontSize: 13 }}><span style={{ color: "#fff", padding: "1px 4px" }}>BPM</span>{dk?.is_master && <span style={{ background: ORANGE, color: "#000", flex: 1, textAlign: "center" }}>MASTER</span>}</div>
            <div style={{ fontSize: 36, color: dk?.is_master ? ORANGE : "#fff", textAlign: "right", padding: "2px 4px" }}>{dk?.bpm ? (dk.bpm * (dk.rate || 1)).toFixed(1) : "--.-"}</div>
          </div>
        </div>
        <div style={{ padding: "0 8px" }} onClick={(e) => e.stopPropagation()}>
          <div style={{ position: "relative" }}>
            <Waveform label={`Deck ${k + 1} overall waveform`} placeholder={has ? undefined : " "} wf={det?.waveform ?? null} height={76} resolution={0.6} cues={det?.cues}
              frames={det?.frames ?? undefined} position={dk?.position_frames ?? 0}
              onSeek={(f2) => { if (cfg.needleLock && dk?.playing) { flash(k, "NEEDLE LOCK"); return; } tr(k, { action: "seek", frame: f2 }); }} />
            {det?.waveform && <ActiveLoopMarks det={det} />}
          </div>
          <div style={{ height: 10, background: "#222", position: "relative", marginTop: 4 }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${fr}%`, background: rem ? "#222" : "#d8d8d8" }} />
            <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: `${100 - fr}%`, background: rem ? "#d8d8d8" : "#222" }}>
              {has && remainS < 30 && <span style={{ position: "absolute", inset: 0, background: "#000", animation: `hw-blink-flag ${remainS < 15 ? 0.4 : 0.8}s steps(2,start) infinite` }} />}
            </div>
            <div style={{ position: "absolute", left: `${fr}%`, top: -2, bottom: -2, width: 2, background: "#fff" }} />
          </div>
        </div>
      </div>
    );
  };
  const waveRow = (k: number) => {
    const dk = decks[k], det = dets[k];
    const sr = det?.sample_rate ?? 44100, fpbk = det?.grid?.frames_per_beat ?? (dk?.bpm ? (sr * 60) / dk.bpm : sr / 2);
    const pos = dk?.position_frames ?? 0, span = fpbk * zoom;
    return (
      <div style={{ position: "relative", height: 190 }}>
        <Waveform label={`Deck ${k + 1} enlarged waveform`} placeholder={dk?.has_track ? undefined : " "} wf={det?.waveform ?? null} height={190} resolution={0.6}
          beats={det?.grid?.beats} beatInBar={det?.grid?.beat_in_bar} cues={det?.cues} frames={det?.frames ?? undefined} position={pos} view={[pos - span * 0.5, pos + span * 0.5]} />
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: dk?.slip_active ? "#ffd23a" : "#ff2a2a" }} />
      </div>
    );
  };
  const listView = () => {
    const rows = 16, start = Math.max(0, Math.min(cur - 7, items.length - rows));
    return (
      <div style={{ position: "absolute", left: 8, top: 8, width: 1264, height: 692, background: "#0a0a0a", border: "1px solid #2a2a2a" }}>
        <div style={{ display: "flex", height: 40, alignItems: "center", gap: 14, padding: "0 10px", background: "#161616", fontSize: 20, color: "#ddd" }}>
          <span style={{ background: "#2a5fe0", color: "#fff", padding: "1px 8px" }}>{page === "tag" ? "TAG LIST" : page === "search" ? "SEARCH" : "BROWSE"}</span>
          <span style={{ color: "#999" }}>{stack.map((s) => s.title).join(" › ")}</span>
          <span style={{ flex: 1 }} />
          {top?.tracks && <span style={{ color: "#999" }}>SORT: {sortBy}</span>}
          {filterOn && <span style={{ color: "#2fe04e" }}>TRACK FILTER</span>}
          {jumpMode && <span style={{ color: ORANGE }}>{top?.tracks && sortBy !== "BPM" ? "LETTER JUMP" : "PAGE JUMP"}</span>}
        </div>
        {page === "search" && (
          <div style={{ padding: "6px 10px" }} onClick={(e) => e.stopPropagation()}>
            <input aria-label="Search keyword" value={query} placeholder="Type a keyword (title / artist)" onChange={(e) => runSearch(e.target.value)}
              style={{ width: "100%", fontSize: 22, height: 34, background: "#111", color: "#fff", border: "1px solid #555", padding: "0 8px", boxSizing: "border-box" }} />
          </div>
        )}
        <div role="listbox" aria-label="Track list">
          {items.slice(start, start + (page === "search" ? rows - 1 : rows)).map((it, i) => {
            const idx = start + i, sel = idx === cur, tk = it.track;
            const onDeck = tk ? [0, 1].filter((k) => decks[k]?.asset_id === tk.id) : [];
            return (
              <div key={idx} role="option" aria-selected={sel} onClick={() => { if (sel) openItem(it); else setCur(idx); }}
                style={{ display: "flex", alignItems: "center", gap: 12, height: 39, padding: "0 10px", fontSize: 21, cursor: "pointer", background: sel ? "#1f6fd6" : idx % 2 ? "#0e0e0e" : "#121212", color: history.some((h) => h.id === tk?.id) ? "#7fe08a" : "#f0f0f0" }}>
                {tk && <span style={{ width: 20, color: "#ffd24a" }}>{tagIds.includes(tk.id) ? "●" : ""}</span>}
                {tk && <span style={{ width: 46, color: "#aaa" }}>{String(idx + 1).padStart(3, "0")}</span>}
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tk ? "♪ " : "▸ "}{it.label}</span>
                {onDeck.map((k) => <span key={k} style={{ background: colors[k], color: "#000", padding: "0 6px", fontSize: 16 }}>{k + 1}</span>)}
                <span style={{ width: 260, color: "#bbb", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.right}</span>
                {tk && <span style={{ width: 70, textAlign: "right", color: "#ddd" }}>{tk.bpm ? tk.bpm.toFixed(1) : "—"}</span>}
                {tk && <span style={{ width: 54, textAlign: "right", color: masterDet?.summary?.camelot && camRel(tk.camelot, masterDet.summary.camelot) ? "#2fe04e" : "#ddd" }}>{tk.camelot ?? "—"}</span>}
              </div>
            );
          })}
          {!items.length && <div style={{ padding: 20, fontSize: 22, color: "#888" }}>{page === "search" ? "Enter a keyword" : filterOn ? "No tracks match the track filter" : "No items"}</div>}
        </div>
      </div>
    );
  };
  const settingsView = () => (
    <div style={{ position: "absolute", left: 8, top: 8, width: 1264, height: 692, background: "#0a0a0a", border: "1px solid #2a2a2a", overflow: "hidden" }}>
      <div style={{ height: 40, display: "flex", alignItems: "center", padding: "0 12px", background: "#161616", fontSize: 21, color: "#fff" }}>
        {page === "utility" ? "UTILITY" : page === "filter" ? "TRACK FILTER — EDIT" : "SHORTCUT"}<span style={{ flex: 1 }} /><span style={{ fontSize: 15, color: "#888" }}>touch, or turn / press the rotary selector</span>
      </div>
      <div style={{ columnCount: 2, columnGap: 16, padding: "6px 12px" }}>
        {settings.map(([name, val, act], idx) => (
          <div key={name} role="button" aria-label={`${name}: ${val}`} onClick={() => { setSetCursor(idx); act(); }}
            style={{ display: "flex", justifyContent: "space-between", height: 40, alignItems: "center", padding: "0 10px", fontSize: 18, cursor: "pointer", breakInside: "avoid",
              background: idx === setCursor ? "#1f6fd6" : "#141414", color: "#eee", marginBottom: 3 }}>
            <span>{name}</span><span style={{ color: "#ffd24a" }}>{val}</span>
          </div>
        ))}
      </div>
    </div>
  );
  const infoView = () => {
    const det = dets[active], sm = det?.summary;
    const jump = async (lb: string, pred: (x: TrackSummary) => boolean) => { const ts = (await api.listTracks("")) ?? []; setInfo(false); setPage("browse"); setStack([await rootBrowse(), trackLevel(lb, ts.filter(pred))]); };
    const rows: [string, string, (() => void) | null][] = sm ? [["TITLE", sm.title, null], ["ARTIST", sm.artist ?? "—", sm.artist ? () => jump(sm.artist!, (x) => x.artist === sm.artist) : null],
      ["BPM", sm.bpm ? sm.bpm.toFixed(2) : "—", sm.bpm ? () => jump(`BPM ${Math.round(sm.bpm!)}`, (x) => !!x.bpm && Math.round(x.bpm) === Math.round(sm.bpm!)) : null],
      ["KEY", `${sm.key ?? "—"} ${sm.camelot ? `(${sm.camelot})` : ""}`, sm.camelot ? () => jump(`KEY ${sm.camelot}`, (x) => x.camelot === sm.camelot) : null],
      ["TIME", fmtTime(sm.duration_s), null], ["FORMAT", sm.format ?? "—", null], ["LOUDNESS", sm.lufs != null ? `${sm.lufs.toFixed(1)} LUFS` : "—", null]] : [];
    return (
      <div style={{ position: "absolute", left: 8, top: 8, width: 1264, height: 388, background: "#0b0b0b", border: "1px solid #444", padding: 12, boxSizing: "border-box", zIndex: 2 }}>
        <div style={{ display: "flex", gap: 10, fontSize: 20, color: "#9ab" }}>
          {[0, 1].map((k) => <span key={k} role="button" aria-label={`Info deck ${k + 1}`} onClick={() => setActive(k)} style={btn(active === k, { fontSize: 18 })}>DECK{k + 1}</span>)}
          <span>INFO</span>
        </div>
        {rows.length ? rows.map(([a, b, go2]) => (
          <div key={a} role={go2 ? "button" : undefined} onClick={go2 ?? undefined} style={{ display: "flex", fontSize: 22, height: 44, alignItems: "center", borderBottom: "1px solid #222", cursor: go2 ? "pointer" : "default" }}>
            <span style={{ width: 160, color: "#888" }}>{a}</span><span style={{ color: go2 ? "#7fb2ff" : "#eee" }}>{b}</span>
          </div>)) : <div style={{ fontSize: 22, color: "#888", marginTop: 20 }}>No track loaded</div>}
      </div>
    );
  };

  // ---- the screen (normal playback screen: deck info, enlarged waveforms, Beat FX information, DECK1 / DECK2 information)
  const screen = (
    <div style={{ width: SW, height: SH, transform: `scale(${L(480) / SW})`, transformOrigin: "0 0", position: "relative", background: "#000", color: "#eee", fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif", ...lcdF }}>
      {page === "wave" && <>
        {[0, 1].map((k) => (
          <div key={k} role="button" aria-label={`Deck ${k + 1} information (select active deck)`} onClick={() => setActive(k)}
            style={{ position: "absolute", left: 8, top: k ? 206 : 8, width: 150, height: 190, border: `1px solid ${active === k ? "#bbb" : "#333"}`, background: "#161616", cursor: "pointer" }}>
            <div style={{ fontSize: 16, padding: "4px 10px", color: "#ccc", borderBottom: `3px solid ${active === k ? "#3a8ad8" : "#333"}` }}>DECK{k + 1}</div>
            <div style={{ fontSize: 20, padding: "8px 10px", borderBottom: "1px solid #333" }}>▣ LIBRARY</div>
            <div style={{ fontSize: 22, padding: "8px 10px", borderBottom: "1px solid #333" }}>♭♯ {keyName(dets[k])}</div>
            <div style={{ fontSize: 22, padding: "8px 10px", color: "#ff8a3a" }}>{barsToCue(k)} <span style={{ fontSize: 13 }}>Bars</span></div>
          </div>
        ))}
        <div style={{ position: "absolute", left: 166, top: 8, width: 930, height: 388, overflow: "hidden" }}>
          {waveRow(0)}<div style={{ height: 8 }} />{waveRow(1)}
          {grid && <div style={{ position: "absolute", left: 8, top: active ? 206 : 8, background: "#000c", border: "1px solid #ffd24a", padding: "4px 10px", fontSize: 18, color: "#ffd24a" }}>
            GRID ADJUST DECK{active + 1} {gridShown ? `${gridShown > 0 ? "+" : ""}${gridShown} fr` : ""}</div>}
        </div>
        <div style={{ position: "absolute", left: 1104, top: 8, width: 168, height: 330, background: "#161616" }}>
          <div style={{ textAlign: "center", fontSize: 15, color: "#ccc", padding: "6px 0" }}>BEAT FX</div>
          <div style={{ margin: "0 8px", background: "#000", textAlign: "center", fontSize: 22, padding: "6px 0", color: bOn ? "#7fd4ff" : "#fff" }}>{fxName}</div>
          <div style={{ margin: "6px 8px 0", background: CHS[chsIdx][1] == null ? "#333" : BLUE, textAlign: "center", fontSize: 20, padding: "4px 0", color: "#fff" }}>{CHS[chsIdx][0].replace("CROSS FADER", "CF.")}</div>
          <div style={{ margin: "8px 8px", background: "#000", padding: "6px 10px", textAlign: "right", lineHeight: 1.25 }}>
            <div style={{ fontSize: 13, textAlign: "center", color: cfg.quantFx ? (gridOk ? "#fff" : "#666") : "#222" }}>QUANTIZE</div>
            <div style={{ fontSize: 28, color: tap ? "#2fe04e" : "#fff" }}>{bpm.toFixed(1)}<span style={{ fontSize: 12 }}> {tap ? "TAP" : "BPM"}</span></div>
            <div style={{ fontSize: 22 }}>{unit === "beat" ? fmtMs(msNow) : valTxt(bTime)}<span style={{ fontSize: 12 }}> {unit === "beat" ? "msec" : ""}</span></div>
            <div style={{ fontSize: 22 }}>{unit === "beat" ? bt(bTime) : ""}<span style={{ fontSize: 12 }}>{unit === "beat" ? " BEAT" : ""}</span></div>
          </div>
        </div>
        <div style={{ position: "absolute", left: 1112, top: 348, display: "flex", gap: 6, alignItems: "center", fontSize: 16 }}>
          <span role="button" onClick={() => setGrid(false)} style={btn(false, { border: `1px solid ${grid ? "#444" : "#3a8ad8"}`, color: grid ? "#888" : "#3a8ad8", background: "none" })}>ZOOM</span>
          <span role="button" onClick={() => setGrid(true)} style={btn(false, { border: `1px solid ${grid ? "#ffd24a" : "#444"}`, color: grid ? "#ffd24a" : "#888", background: "none" })}>GRID</span>
        </div>
        {deckPanel(0)}{deckPanel(1)}
      </>}
      {listPage && listView()}
      {(page === "shortcut" || page === "utility" || page === "filter") && settingsView()}
      {info && infoView()}
      {menu && (
        <div role="menu" aria-label={menu.title} style={{ position: "absolute", left: 420, top: 120, width: 440, background: "#111", border: "2px solid #888", zIndex: 3 }}>
          <div style={{ fontSize: 18, padding: "6px 12px", color: "#aaa", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{menu.title}</div>
          {menu.items.map(([lb, act], i) => <div key={lb} role="menuitem" onClick={act} style={{ fontSize: 22, padding: "8px 14px", cursor: "pointer", background: i === menu.cursor ? "#1f6fd6" : "transparent" }}>{lb}</div>)}
        </div>
      )}
    </div>
  );

  // ---- render
  const live = (c: number) => c < Math.min(2, n);
  const sh = (k: number) => (b: boolean) => setShift((s) => s.map((x, i) => (i === k ? b : x)));
  const sqm = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.8} label={label} size={2.2} fill="url(#xz-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  const knob = (x: number, y: number, r: number, aria: string, why: string) => <Kn key={aria} x={x} y={y} r={r} aria={aria} value={0.5} min={0} max={1} def={0.5} {...DEAD(why)} />;
  const STRIPS: [number, number][] = [[1942, 2], [2075, 0], [2208, 1], [2341, 3]];
  const bandOn = (b: number) => (bands & b) !== 0;

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      const id = e.dataTransfer.getData("text/submotif-asset");
      if (!id) return;
      const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(), k = e.clientX - r.left < r.width / 2 ? 0 : 1;
      loadTo(k, id);
    }}>
      <Unit w={W} h={H} bg={BG} label="XDJ-XZ all-in-one DJ system" className="lic-unit">
        {/* ---- browse section: screen keys */}
        {sqm(1932, 1140, 2026, 1162, "BROWSE", { size: 2.0, aria: "Browse (search)", lit: listPage && page !== "tag", color: "#d8d8d8",
          ...hold("browse", () => openPage(page === "search" ? "browse" : "browse"), () => openPage("search", true)), title: "BROWSE: browse screen (press again = normal playback screen); press 1 s or more = SEARCH" })}
        {sqm(2042, 1140, 2136, 1162, "TAG LIST", { size: 2.0, aria: "Tag list", lit: page === "tag", color: "#d8d8d8", onClick: () => openPage("tag") })}
        {sqm(2152, 1140, 2246, 1162, "INFO", { size: 2.0, aria: "Info", lit: info, color: "#d8d8d8", onClick: () => setInfo((x) => !x), title: "INFO: detailed information of the loaded track (touch DECK1 / DECK2)" })}
        {sqm(2262, 1140, 2356, 1162, "MENU", { size: 2.0, aria: "Menu / utility", lit: page === "utility", color: "#d8d8d8", ...hold("menu", menuKey, () => openPage("utility")),
          title: "MENU: menu of the current screen (sort / tag list menu / grid adjust); press 1 s or more = UTILITY" })}
        {sqm(1764, 1180, 1828, 1206, "rekordbox", { size: 1.7, aria: "Library (rekordbox key)", fill: "#0a0a0a", onClick: () => openPage("browse", true),
          title: "Media key: shows the SUBMOTIF Library (the equivalent of the rekordbox library) at the top level" })}
        {([["LINK", 1230, "PRO DJ LINK / DJ software control mode (network link to other players or a computer)"], ["USB 1", 1277, "USB storage — tracks come from the Library"], ["USB 2", 1325, "USB storage — tracks come from the Library"]] as [string, number, string][]).map(([lb, y, why]) =>
          sqm(1764, y, 1828, y + 26, lb, { size: 1.8, aria: `${lb} media`, fill: "#0a0a0a", ...DEAD(why) }))}
        {sqm(1784, 1389, 1806, 1411, "", { aria: "Time mode (auto cue)", rx: 2.5, ...timeMode,
          title: "TIME MODE: remaining / elapsed time (SHIFT + press: only that deck); press 1 s or more = AUTO CUE on/off (SHIFT: only that deck)" })}
        <SPush cx={X(1795)} cy={Y(1453)} r={L(11)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} color={RED} aria="Deck quantize" lit={ui[0].quant || ui[1].quant} onClick={deckQuant}
          title={`DECK QUANTIZE: quantize on/off for both decks (SHIFT + press: only that deck) — deck 1 ${ui[0].quant ? "on" : "off"}, deck 2 ${ui[1].quant ? "on" : "off"}`} />
        <SScreen x={X(1902)} y={Y(1195)} w={L(480)} h={L(265)}>{screen}</SScreen>
        {/* encoder pod */}
        {sqm(2446, 1184, 2490, 1226, "", { aria: "Back", ...hold("back", back, backHold), title: "BACK: layer above; press 1 s or more = top layer" })}
        {sqm(2498, 1184, 2542, 1226, "", { aria: "Tag track / remove", ...hold("tag",
          () => (page === "wave" || info ? toggleTag(decks[active]?.asset_id) : page === "tag" ? flash(active, "HOLD TO REMOVE FROM TAG LIST") : hiTrack ? toggleTag(hiTrack.id) : undefined),
          () => (page === "tag" && hiTrack ? toggleTag(hiTrack.id, true) : page === "wave" ? toggleTag(decks[active]?.asset_id) : hiTrack ? toggleTag(hiTrack.id) : undefined)),
          title: "TAG TRACK/REMOVE: add/remove the highlighted (or the active deck's loaded) track to/from the Tag list; on the Tag List screen press 1 s or more to remove" })}
        <Encoder cx={X(2492)} cy={Y(1285)} r={L(52)} aria="Rotary selector" onTurn={onTurn} onPress={onPress} onHold={onHold} />
        {sqm(2446, 1344, 2490, 1386, "", { aria: "Track filter / edit", lit: filterOn, color: "#2fe04e", ...hold("filter", () => setFilterOn((x) => !x), () => openPage("filter")),
          title: "TRACK FILTER: only tracks matching the master deck's BPM / key; press 1 s or more = EDIT the conditions" })}
        {sqm(2498, 1344, 2542, 1386, "", { aria: "Shortcut", lit: page === "shortcut", color: "#d8d8d8", onClick: () => openPage("shortcut") })}
        {[0, 1].map((k) => sqm(k ? 2500 : 2427, 1430, k ? 2548 : 2475, 1458, String(k + 1), { size: 2.6, aria: `Load to deck ${k + 1}`, fill: "#0a0a0a", textColor: "#ffffff", onClick: () => loadKey(k),
          title: `LOAD ${k + 1}: load the highlighted track to deck ${k + 1}; press twice = INSTANT DOUBLES` }))}

        {/* ---- MIC section (no microphone input in the app) */}
        {[1240, 1347].map((y, i) => <Slide key={y} x0={1019} y0={y - 18} x1={1083} y1={y + 18} labels={["OFF", "ON"]} values={[0, 1]} value={0} aria={`Mic ${i + 1} off/on`} title={NA("microphone input")} lever={30} />)}
        {[1214, 1321].map((y, i) => <Led key={y} x0={1056} y0={y - 3} x1={1070} y1={y + 3} color="#ff2020" off="#3a0a0c" title={`MIC ${i + 1} indicator — ${NA("microphone input")}`} />)}
        <SPush cx={X(1117)} cy={Y(1290)} r={L(17)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} aria="Mic talk over" {...DEAD("microphone input")} />
        {[0, 1].flatMap((i) => [knob(1218, 1240 + i * 101, 20, `Mic ${i + 1} level`, "microphone input"),
          ...([["low", 1312], ["mid", 1403], ["hi", 1497]] as [string, number][]).map(([b, x]) => knob(x, 1240 + i * 101, 20, `Mic ${i + 1} EQ ${b}`, "microphone input"))])}
        <Slide x0={1573} y0={1260} x1={1639} y1={1294} labels={["LIGHT", "HEAVY"]} values={[0, 1]} value={0} aria="Feedback reducer light/heavy" title={NA("microphone input")} lever={30} />
        {sqm(1573, 1330, 1639, 1361, "ON", { aria: "Feedback reducer on", ...DEAD("microphone input") })}
        {/* ---- MASTER section */}
        <Kn x={2675} y={1254} r={23} aria="Master level" value={Math.min(0, v("master_db", 0, 0))} min={-60} max={0} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        {mstMeter(1229, mPeak[0] ?? 0, "Master level left")}
        {mstMeter(1267, mPeak[1] ?? 0, "Master level right")}
        <Led x0={3003} y0={1225} x1={3021} y1={1271} on={nearClip} blink fast={clip} color="#ff2030" off="#3a0a0e" title={`Master CLIP${clip ? " (fast flashing: distorted)" : nearClip ? " (slow flashing: just before distortion)" : ""}`} />
        {sqm(2647, 1331, 2709, 1363, "CUE", { size: 2.2, fill: "#2a1a08", textColor: ORANGE, color: ORANGE, litText: "#2a1400", lit: v("master_cue", 0, 0) > 0.5, aria: "Master cue",
          onClick: () => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1), title: "Master CUE: monitor the master output in the headphones" })}
        {([["master_eq_lf", "low", 2767], ["master_eq_mf", "mid", 2858], ["master_eq_hf", "hi", 2954]] as [string, string, number][]).map(([id, b, x]) =>
          <Kn key={id} x={x} y={1347} r={23} centre={0} aria={`Master EQ ${b}`} value={v(id, 0, 0)} min={-20} max={6} def={0} format={dbFmt} onChange={(y) => set(id, 0, y)}
            title={`Master EQ ${b.toUpperCase()} (applies to master and booth; engine range −20…+6 dB)`} />)}
        <Kn x={3060} y={1347} r={22} aria="Booth level" value={Math.min(0, v("booth_db", 0, -60))} min={-60} max={0} def={-60} format={dbFmt} onChange={(x) => set("booth_db", 0, x)}
          title={`${BOOTH} — level ${dbFmt(v("booth_db", 0, -60))}`} />
        {/* ---- USB section */}
        {[3195, 3328].map((cx, i) => <rect key={cx} x={X(cx - 38)} y={Y(1226)} width={L(76)} height={L(62)} fill="transparent"><title>{NA(`USB ${i + 1} storage slot — tracks come from the Library`)}</title></rect>)}
        {[3195, 3328].map((cx, i) => <Led key={`l${cx}`} x0={cx - 25} y0={1298} x1={cx + 25} y1={1305} color="#ffffff" off="#2a2a2a" title={`USB ${i + 1} indicator — ${NA("USB storage")}`} />)}
        {[3195, 3328].map((cx, i) => <SPush key={`s${cx}`} cx={X(cx)} cy={Y(1346)} r={L(15)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} aria={`USB ${i + 1} stop`} {...DEAD("USB storage — tracks come from the Library")} />)}
        <SPush cx={X(3429)} cy={Y(1256)} r={L(15)} label="●" size={2.2} fill="url(#xz-key)" ring="#060606" ringWidth={0.5} textColor="#ff3a3a" aria="Master rec (wake up)" {...DEAD("Master Rec records the master output to a USB device")} />
        <SPush cx={X(3429)} cy={Y(1346)} r={L(15)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} aria="Track mark" {...DEAD("Master Rec records the master output to a USB device")} />

        {/* ---- decks */}
        {[0, 1].map((k) => (
          <DeckSection key={k} k={k} d={decks[k]} tr={tr} color={colors[k]} detail={dets[k]} reload={rels[k]} ui={ui[k]} upd={upd(k)} cfg={cfg} set={set} flash={flash}
            shift={shift[k]} setShift={sh(k)} pend={pend} instDoubles={instDoubles} libIds={libIds} browsing={page !== "wave"}
            onLoopInfo={(kk, s) => setLoopInfo((x) => x.map((y, i) => (i === kk ? s : y)))} />
        ))}

        {/* ---- mixer: CH3 / CH4 input selectors, AUX */}
        <Slide x0={1768} y0={1538} x1={1822} y1={1560} labels={["USB", "LINE", "PHONO"]} values={[0, 1, 2]} value={1} aria="Channel 3 input selector" title={NA(EXT(3))} lever={18} />
        <Slide x0={2466} y0={1538} x1={2520} y1={1560} labels={["USB", "LINE", "PHONO"]} values={[0, 1, 2]} value={1} aria="Channel 4 input selector" title={NA(EXT(4))} lever={18} />
        <Slide x0={1768} y0={1670} x1={1822} y1={1694} labels={["OFF", "LINE", "PORTABLE"]} values={[0, 1, 2]} value={0} aria="AUX off/line/portable" title={NA("AUX input")} lever={18} />
        {knob(1792, 1778, 22, "AUX trim", "AUX input")}
        {/* ---- channel strips (3, 1, 2, 4) */}
        {STRIPS.map(([cx, c]) => {
          const ok = c < 2 && live(c), off = DEAD(c >= 2 ? EXT(c + 1) : "channel not in use");
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              <Kn x={cx} y={1545} r={22} aria={`Channel ${c + 1} trim`} value={ok ? Math.max(-24, v("trim", c, 0)) : 0} min={-24} max={9} def={0} format={(x: number) => (x <= -23.95 ? "−∞ dB (off)" : dbFmt(x))} {...(ok ? { onChange: (x: number) => set("trim", c, x) } : off)} />
              {profile.bands.slice(0, 3).map((b, i) => {
                const floor = b.kill ? -26 : b.min;
                return <Kn key={b.control} x={cx} y={[1642, 1732, 1820][i]} r={20} centre={0} aria={b.control === "eq_lo" ? `Channel ${c + 1} low` : `Channel ${c + 1} ${b.label}`}
                  value={ok ? Math.max(v(b.control, c, 0), b.min) : 0} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                  format={(x) => (b.kill && x <= floor ? (eqIso ? "−∞ (isolator kill)" : "−26 dB") : dbFmt(x))}
                  {...(ok ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? (eqIso ? -80 : -26) : x) } : off)} />;
              })}
              {chMeter(cx, ok ? t?.decks?.[c]?.peak ?? 0 : 0, `Channel ${c + 1} level`)}
              <Kn x={cx} y={1920} r={31} centre={0} aria={`Channel ${c + 1} color`} value={ok ? colorOf(c) : 0} min={-1} max={1} def={0}
                format={(x) => (Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(x) * 100)}`)} {...(ok ? { onChange: (x: number) => turnColor(c, x) } : off)} />
              <SPush x={X(cx - 32)} y={Y(1992)} w={L(64)} h={L(26)} rx={0.7} label="CUE" size={2.1} fill="#3a3d40" ring="#8a8e92" ringWidth={0.5} textColor="#e8e8e8" color={ORANGE} litText="#2a1400"
                lit={ok && v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`} {...(ok ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
              <SFader x={X(cx) - L(3)} y={Y(2098)} w={L(6)} h={L(134)} aria={`Fader ${c + 1}`} value={ok ? v("fader", c, 1) : 0} min={0} max={1} def={1} capw={L(68)} caph={L(24)}
                tickSide="none" capFill="url(#xz-fcap)" capLine="#e8e8e8" slotFill="#000" format={(x) => `${Math.round(x * 100)}%`} onChange={ok ? (x) => set("fader", c, x) : undefined} />
              <Slide x0={cx - 38} y0={2312} x1={cx + 38} y1={2342} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={ok ? v("xf_assign", c, 0) : 0} aria={`Channel ${c + 1} crossfader assign`}
                {...(ok ? { onPick: (x: number) => set("xf_assign", c, x), title: `CROSSFADER ASSIGN ${c + 1}: A (left) / THRU (not through the crossfader) / B (right)` } : { title: off.title })} lever={20} />
            </g>
          );
        })}
        <SFader x={X(2060)} y={Y(2434)} w={L(164)} h={L(12)} horizontal capw={L(38)} caph={L(66)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
          centerDetent tickSide="none" capFill="url(#xz-xcap)" capLine="#f4f4f4" slotFill="#000"
          format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
        {/* ---- SOUND COLOR FX */}
        {SCFX.map(([nm, id, cx, cy]) => {
          const sel = scOn && fx === id;
          return <SPush key={nm} x={X(cx - 20)} y={Y(cy - 14)} w={L(40)} h={L(28)} rx={0.5} label={nm === "DUB ECHO" ? [<tspan key="a" x={X(cx)} dy={-0.7}>DUB</tspan>, <tspan key="b" x={X(cx)} dy={1.5}>ECHO</tspan>] : nm} size={1.35}
            fill="#121212" ring="#d0d0d0" ringWidth={0.5} textColor="#f0f0f0" color="#f4f4f4" litText="#111" lit={sel} blink={sel} aria={`Sound color FX ${nm}`} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (flashing) — press again to turn SOUND COLOR FX off` : `Select ${nm}`} />;
        })}
        <Kn x={1792} y={2047} r={20} aria="Sound color FX parameter" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />
        {/* ---- HEADPHONES */}
        <Kn x={1792} y={2192} r={22} aria="Headphones mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} centre={0.5} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}% master`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Kn x={1792} y={2302} r={22} aria="Headphones level" value={Math.min(0, v("cue_db", 0, -10))} min={-60} max={0} def={-10} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        {/* ---- BEAT FX: X-PAD */}
        <g role="group" aria-label="X-PAD" style={{ touchAction: "none" }}>
          {XPAD.map((b, i) => {
            const cx = [2442, 2477, 2512, 2547][i % 4], cy = i < 4 ? 1663 : 1710, cur2 = padParam && Math.abs((unit === "pitch" ? XPAD_PITCH[i] : b) - bTime) < 1e-4;
            return (
              <g key={i} role="button" aria-label={`X-PAD ${unit === "pitch" ? `${pct(XPAD_PITCH[i])}%` : unit === "rev" ? `filter cut-off ${i + 1}/8` : bt(b)}`} aria-pressed={xpad === i} tabIndex={0} style={{ cursor: "pointer" }}
                onPointerDown={(e) => { e.preventDefault(); xpadDown(i); }} onPointerEnter={() => { if (padHold.current) xpadAt(i); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); xpadDown(i); window.setTimeout(xpadUp, 300); } }}>
                <rect x={X(cx - 16)} y={Y(cy - 15)} width={L(32)} height={L(30)} rx={0.5} fill={xpad === i ? "#9aa6b2" : cur2 ? "#3a4046" : "#16191c"} stroke="#5a5e62" strokeWidth={0.3} />
                <text x={X(cx)} y={Y(cy) + 0.7} fontSize={1.9} fontWeight={700} fill={xpad === i ? "#111" : "#e8e8e8"} textAnchor="middle" style={{ pointerEvents: "none" }}>{unit === "pitch" ? pct(XPAD_PITCH[i]) : bt(b)}</text>
              </g>
            );
          })}
        </g>
        {sqm(2424, 1764, 2466, 1790, "◀", { size: 2.2, aria: "Beat left", onClick: () => step(-1), title: "BEAT ◀: shorter effect beat" })}
        {sqm(2512, 1764, 2556, 1790, "▶", { size: 2.2, aria: "Beat right", onClick: () => step(1), title: "BEAT ▶: longer effect beat" })}
        <SPush cx={X(2436)} cy={Y(1843)} r={L(11)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} color="#2fe04e" lit={tap} aria="Auto / tap" onClick={autoTap}
          title={`AUTO/TAP: BPM measurement mode — now ${tap ? "TAP (manual)" : "AUTO (master deck)"}`} />
        <SPush cx={X(2490)} cy={Y(1836)} r={L(26)} label="TAP" size={2.4} fill="#0c160e" ring={GREEN} ringWidth={1} textColor={GREEN} color={GREEN} litText="#002a08" lit={tapHeld} aria="Beat FX tap"
          onDown={onTap} onUp={() => setTapHeld(false)} title={`TAP: in TAP mode tap 3+ times to enter the BPM (beat → 1/1); hold + TIME = BPM. Now ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM`} />
        <SPush cx={X(2546)} cy={Y(1843)} r={L(9)} label="" fill="url(#xz-key)" ring="#060606" ringWidth={0.5} color="#f2f2f2" lit={cfg.quantFx} aria="FX quantize"
          onClick={() => setCfg((c) => ({ ...c, quantFx: !c.quantFx }))} title={`FX QUANTIZE ${cfg.quantFx ? "on" : "off"}: Beat FX engage on the master deck's next beat`} />
        {([["LOW", 1, 2437], ["MID", 2, 2491], ["HI", 4, 2543]] as [string, number, number][]).map(([lb, b, cx]) =>
          sqm(cx - 19, 1912, cx + 19, 1940, lb, { size: 1.9, aria: `FX frequency ${lb}`, lit: bandOn(b), color: "#f2f2f2", litText: "#111",
            onClick: () => set("beat_fx_bands", 0, bandOn(b) ? bands & ~b : bands | b), title: `FX FREQUENCY ${lb}: the effect is applied to the lit bands` }))}
        <Sel x={2485} y={2005} r={20} angles={SEL_ANG} idx={sIdx} labels={SEL.map((e) => e[1])} aria="Beat FX selector" onPick={pickType} />
        <Sel x={2490} y={2090} r={19} angles={CHS_ANG} idx={chsIdx} labels={CHS.map((c) => (c[1] == null ? `${c[0]} (${NA(c[0] === "AUX" ? "AUX input" : c[0].startsWith("MIC") ? "microphone input" : EXT(Number(c[0])))})` : c[0]))}
          aria="Beat FX channel selector" onPick={pickChs} />
        <Kn x={2490} y={2192} r={22} silver={false} aria="Beat FX time" value={timeU} min={0} max={1} def={unit === "beat" ? Math.log(Math.min(hi, Math.max(lo, beatMs)) / lo) / Math.log(hi / lo) : 0.5}
          format={() => (tapHeld && tap ? `${bpm.toFixed(1)} BPM` : unit === "beat" ? `${fmtMs(msNow)} ms` : `${valTxt(bTime)}`)} onChange={onTime} />
        <Kn x={2490} y={2302} r={22} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
          format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
        <SPush cx={X(2490)} cy={Y(2430)} r={L(34)} label="" fill="#1a2a4a" ring="#5a8ae8" ringWidth={0.9} color="#6aa8ff" lit={bOn} blink={bOn} aria="Beat FX on/off" onClick={onOff}
          title={`Beat FX ${bOn ? "on (flashing)" : "off"} — ${fxName} → ${CHS[chsIdx][0]}`} />
        <Label x={X(840)} y={Y(2516) + 0.6} size={1.8} fill={DIM}>PHONES ━</Label>
      </Unit>
    </div>
  );
}
