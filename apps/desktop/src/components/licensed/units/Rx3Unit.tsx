// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale XDJ-RX3 all-in-one DJ system (2 decks + 2-channel
// mixer + 10.1" touch screen). Geometry: every position below is measured in pixels on the top-panel drawing of the official
// operating instructions (XDJ-RX3_DRI1702C, p. 19, rendered at 600 dpi: body spans x 32…3170, screen top y 62, front edge
// y 2058) and converted with X()/Y()/L() to the spec width of 728.1 mm (spec sheet: 728.1 × 118.4 × 469.5 mm; the drawn
// top view is 463 mm deep — the spec depth includes the rear terminals). Colours sampled from the official top-view
// product image. No manufacturer or third-party logos are drawn. Behaviour follows the same manual (behaviour table:
// scratchpad/behaviour/lic-xdjrx3.md). Hardware the app does not have (mic, AUX, USB media, Master Rec) is drawn but disabled.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { api, errText, fmtTime, type CueInfo, type DeckView, type TrackDetail, type TrackSummary, type TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { dbFmt, NA, type ControllerProps, type S, type V } from "./common";

// --- drawing-pixel → millimetre mapping ------------------------------------------------------------------------------
const K = 728.1 / 3138;
const X = (p: number) => (p - 32) * K;
const Y = (q: number) => (q - 62) * K;
const L = (p: number) => p * K;
const W = 728.1, H = +((2058 - 62) * K).toFixed(1);   // 463.1 mm
const DX = [0, 2015];                                  // deck 2 = deck 1 shifted right by 2015 px
const JX = 594, JY = 1268, JR = 331;                   // deck-1 jog centre and outer radius (px)
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const INK = "#dedede", DIM = "#9a9a9a", LINE = "#4c4c4c";
const ORANGE = "#ff9a1e", GREEN = "#2fe04e", BLUE = "#2e86ff", RED = "#ff2b3b";
const BOOTH = "Booth output: interface outputs 5/6";
const DEAD = (why: string) => ({ disabled: true, title: NA(why) });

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
/** Inverted legend (white box, dark text) as printed under IN/OUT and in the pad section. */
const tag = (x: number, y: number, w: number, s: string, size = 2.1) => box(x - w / 2, y - 8, x + w / 2, y + 8, "#2c2c2c", "none", 0.5) + tx(x, y, s, size, { c: "#f0f0f0", w: 700 });
/** Printed knob scale: 11 dots over ±135°, optional centre line. */
const dots = (x: number, y: number, R: number, top: "dot" | "line" = "dot") => {
  let s = "";
  for (let a = -135; a <= 135; a += 27) {
    const c = Math.cos(rad(a)), q = Math.sin(rad(a));
    if (a === 0 && top === "line") s += `<path d="M${f(X(x))} ${f(Y(y) - L(R) - 0.9)}v1.8" stroke="${INK}" stroke-width=".45"/>`;
    else s += `<circle cx="${f(X(x) + c * L(R))}" cy="${f(Y(y) + q * L(R))}" r=".32" fill="${INK}"/>`;
  }
  return s;
};

const DEFS = `<defs>
<linearGradient id="rx3-body" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1e1e1f"/><stop offset=".5" stop-color="#151516"/><stop offset="1" stop-color="#121213"/></linearGradient>
<linearGradient id="rx3-top" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1c1c1d"/><stop offset=".45" stop-color="#0b0b0c"/><stop offset="1" stop-color="#050505"/></linearGradient>
<linearGradient id="rx3-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#101011"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="rx3-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#38383a"/><stop offset=".1" stop-color="#2a2a2c"/><stop offset="1" stop-color="#1d1d1f"/></linearGradient>
<linearGradient id="rx3-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#141416"/><stop offset="1" stop-color="#050506"/></linearGradient>
<radialGradient id="rx3-kd" cx="40%" cy="32%" r="75%"><stop stop-color="#4a4a4b"/><stop offset=".55" stop-color="#232324"/><stop offset="1" stop-color="#0e0e0f"/></radialGradient>
<linearGradient id="rx3-spun" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0f0"/><stop offset=".25" stop-color="#7a7a7b"/><stop offset=".48" stop-color="#d4d4d4"/><stop offset=".62" stop-color="#5c5c5d"/><stop offset=".82" stop-color="#bdbdbd"/><stop offset="1" stop-color="#4a4a4b"/></linearGradient>
<linearGradient id="rx3-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e6e6e6"/><stop offset=".3" stop-color="#6e6e6e"/><stop offset=".5" stop-color="#c8c8c8"/><stop offset=".7" stop-color="#5a5a5a"/><stop offset="1" stop-color="#b0b0b0"/></linearGradient>
<radialGradient id="rx3-plat" cx="50%" cy="50%" r="50%"><stop stop-color="#1a1a1b"/><stop offset=".6" stop-color="#202021"/><stop offset=".97" stop-color="#2b2b2c"/><stop offset="1" stop-color="#3a3a3b"/></radialGradient>
<linearGradient id="rx3-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="rx3-ring" cx="50%" cy="50%" r="50%"><stop offset=".86" stop-color="#151516"/><stop offset=".93" stop-color="#232324"/><stop offset="1" stop-color="#111"/></radialGradient>
<radialGradient id="rx3-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff5fa8"/><stop offset=".5" stop-color="#c42a62"/><stop offset="1" stop-color="#4a0a22"/></radialGradient>
<linearGradient id="rx3-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e8e8e8"/><stop offset=".3" stop-color="#9a9a9a"/><stop offset=".5" stop-color="#5a5a5a"/><stop offset=".7" stop-color="#9a9a9a"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="rx3-tcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6a6a6a"/><stop offset=".2" stop-color="#454545"/><stop offset=".5" stop-color="#2e2e2e"/><stop offset=".8" stop-color="#454545"/><stop offset="1" stop-color="#202020"/></linearGradient>
<linearGradient id="rx3-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#151515"/><stop offset=".35" stop-color="#3a3a3a"/><stop offset=".48" stop-color="#cfcfcf"/><stop offset=".6" stop-color="#3a3a3a"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="rx3-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#2a2a2a"/><stop offset=".35" stop-color="#6a6a6a"/><stop offset=".7" stop-color="#4a4a4a"/><stop offset="1" stop-color="#1e1e1e"/></linearGradient>
<linearGradient id="rx3-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1c1c1d"/><stop offset="1" stop-color="#0f0f10"/></linearGradient>
<linearGradient id="rx3-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#38383a"/><stop offset="1" stop-color="#232325"/></linearGradient>
</defs>`;

function deckArt(k: number): string {
  const o = DX[k], s: string[] = [];
  const x = (p: number) => p + o;
  // top row: loop keys, cue/loop call, delete, memory
  s.push(tx(x(240), 748, "• IN / ━ 4BEAT", 2.3), tx(x(355), 748, "OUT", 2.5), tx(x(487), 758, "RELOOP/EXIT", 2.3));
  s.push(ln(x(278), 800, x(318), 800), ln(x(393), 800, x(462), 800), tx(x(427), 787, "LOOP", 2.3));
  s.push(tag(x(245), 856, 74, "IN ADJUST", 1.9), tag(x(357), 856, 82, "OUT ADJUST", 1.9));
  s.push(tx(x(722), 758, "CUE/LOOP", 2.3), tx(x(722), 787, "CALL", 2.3), ln(x(695), 800, x(747), 800));
  s.push(tx(x(675), 832, "1/2X", 1.9), tag(x(722), 830, 42, "LOOP", 1.9), tx(x(767), 832, "2X", 1.9));
  s.push(tx(x(867), 758, "DELETE", 2.3), tx(x(953), 758, "MEMORY", 2.3), ln(x(787), 800, x(839), 800), ln(x(895), 800, x(933), 800));
  // second row
  s.push(tx(x(155), 897, "SLIP", 2.4), tx(x(270), 897, "QUANTIZE", 2.3));
  s.push(tx(x(875), 878, "JOG ADJUST", 2.2), tx(x(842), 985, "LIGHT", 1.8, { c: DIM }), tx(x(905), 985, "HEAVY", 1.8, { c: DIM }), dots(x(875), 928, 42));
  s.push(tx(x(1030), 872, "VINYL SPEED ADJ.", 2.0), tx(x(1030), 897, "ON / OFF", 2.2));
  s.push(tx(x(155), 1007, "DIRECTION", 2.4), tx(x(1035), 1007, "JOG MODE", 2.4));
  s.push(box(x(108), 1020, x(202), 1082, "none", "#3c3c3c", 1.2, 0.4), box(x(988), 1020, x(1082), 1082, "none", "#3c3c3c", 1.2, 0.4));
  // left column
  s.push(tx(x(155), 1157, "TRACK SEARCH", 2.4), tx(x(155), 1285, "SEARCH", 2.4));
  for (const y of [1205, 1333]) s.push(`<rect x="${f(X(x(85)))}" y="${f(Y(y - 26))}" width="${f(L(140))}" height="${f(L(52))}" rx="${f(L(26))}" fill="#121213" stroke="#3a3a3a" stroke-width=".45"/>`);
  s.push(box(x(110), 1470, x(200), 1516, "none", "#3c3c3c", 1.2, 0.4));
  s.push(tx(x(183), 1818, "PLAY / PAUSE", 2.4));
  for (const cy of [1708, 1905]) s.push(circ(x(183), cy, 78, "#0c0c0d", "#333", 0.5));
  // jog surround legends
  s.push(tx(x(325), 1572, "−", 3.2), tx(x(340), 1598, "REV", 2.0), tx(x(865), 1572, "+", 3.0), tx(x(865), 1598, "FWD", 2.0));
  s.push(`<path d="M${f(X(x(330)))} ${f(Y(1550))}q${f(L(25))} ${f(L(15))} ${f(L(55))} ${f(L(36))}M${f(X(x(860)))} ${f(Y(1550))}q${f(-L(25))} ${f(L(15))} ${f(-L(55))} ${f(L(36))}" stroke="${DIM}" stroke-width=".4" fill="none"/>`);
  // sync / tempo column
  s.push(tx(x(1035), 1125, "BEAT SYNC", 2.3), box(x(972), 1142, x(1098), 1198, "none", "#3c3c3c", 1, 0.4));
  s.push(tx(x(1050), 1217, "━ INST.DOUBLES", 1.9));
  s.push(tx(x(1035), 1252, "TEMPO", 2.4), tx(x(1035), 1272, "±6/±10/±16/WIDE", 1.7));
  s.push(tx(x(1035), 1350, "MASTER", 2.3), tx(x(1035), 1368, "TEMPO", 2.3));
  s.push(box(x(980), 1447, x(1088), 1998, "#151516", "#3a3a3a", 2, 0.5), box(x(990), 1457, x(1078), 1988, "#0e0e0f", "#2a2a2a", 1.5, 0.3));
  for (let i = 0; i <= 24; i++) {
    const y = 1500 + i * (440 / 24), long = i % 6 === 0;
    s.push(ln(x(long ? 1000 : 1006), y, x(1016), y, "#9a9a9a", 0.3), ln(x(1054), y, x(long ? 1070 : 1064), y, "#9a9a9a", 0.3));
  }
  s.push(tx(x(1035), 1975, "TEMPO", 2.2), tx(x(1078), 1508, "−", 2.6), tx(x(1078), 1942, "+", 2.6));
  // pad section
  s.push(tx(x(595), 1655, "PAD MODE", 2.3), ln(x(340), 1655, x(548), 1655, DIM), ln(x(642), 1655, x(860), 1655, DIM));
  s.push(tx(x(400), 1673, "━ CALL", 2.0));
  [["GATE CUE", 402], ["BEAT LOOP 2", 530], ["RELEASE FX", 660], ["BEAT JUMP 2", 789]].forEach(([t, cx]) => s.push(tag(x(cx as number), 1730, 100, t as string, 1.9)));
  s.push(ln(x(340), 2020, x(525), 2020, DIM), ln(x(665), 2020, x(860), 2020, DIM), tx(x(560), 2020, "HOT CUE", 2.2), tag(x(628), 2020, 58, "DELETE", 1.9));
  // jog recess
  s.push(circ(x(JX), JY, JR + 6, "#0b0b0c", "#2e2e2e", 0.5));
  return s.join("");
}

function mixerArt(): string {
  const s: string[] = [];
  // panel frame and section lines
  s.push(box(1085, 800, 2117, 2040, "url(#rx3-mix)", "#2c2c2c", 1.5, 0.5));
  s.push(ln(1375, 812, 1375, 2030, LINE, 0.5), ln(1828, 812, 1828, 2030, LINE, 0.5));
  for (const [y0, y1] of [[905, 1195], [1290, 1565], [1580, 1915]]) s.push(box(1145, y0, 1357, y1, "none", "#363636", 1, 0.4));
  s.push(box(1848, 905, 2045, 1045, "none", "#363636", 1, 0.4), box(1858, 1062, 2034, 1935, "none", "#363636", 1, 0.4));
  // input selectors
  for (const [cx, lb] of [[1257, "DECK1"], [1947, "DECK2"]] as [number, string][]) {
    s.push(tx(cx - 50, 853, lb, 2.0), tx(cx + 5, 853, "LINE", 2.0), tx(cx + 55, 853, "PHONO", 2.0));
    s.push(`<circle cx="${f(X(cx - 20))}" cy="${f(Y(866))}" r=".3" fill="${INK}"/><circle cx="${f(X(cx))}" cy="${f(Y(866))}" r=".3" fill="${INK}"/><circle cx="${f(X(cx + 20))}" cy="${f(Y(866))}" r=".3" fill="${INK}"/>`);
  }
  // AUX
  s.push(tx(1257, 932, "AUX", 2.6), tx(1257, 952, "LINE", 2.0), tx(1205, 967, "OFF", 2.0), tx(1302, 967, "PORTABLE", 2.0));
  s.push(tx(1215, 1081, "SIGNAL", 1.9, { a: "start" }), tx(1257, 1068, "TRIM", 2.4), dots(1257, 1125, 46), tx(1222, 1170, "−∞", 2.2), tx(1292, 1170, "+9", 2.2));
  // channel strips
  for (const cx of [1450, 1752]) {
    s.push(tx(cx, 833, "TRIM", 2.4), dots(cx, 887, 46), tx(cx - 37, 932, "−∞", 2.2), tx(cx + 35, 932, "+9", 2.2));
    ([["HI", 1000], ["MID", 1115], ["LOW", 1230]] as [string, number][]).forEach(([lb, y]) => {
      s.push(tx(cx, y - 55, lb, 2.4), dots(cx, y, 46, "line"), tx(cx - 37, y + 45, "−26", 2.0), tx(cx + 35, y + 45, "+6", 2.0));
    });
    s.push(tx(cx, 1315, "COLOR", 2.4), `<path d="M${f(X(cx) + Math.cos(rad(-140)) * L(56))} ${f(Y(1375) + Math.sin(rad(-140)) * L(56))}A${f(L(56))} ${f(L(56))} 0 1 1 ${f(X(cx) + Math.cos(rad(140)) * L(56))} ${f(Y(1375) + Math.sin(rad(140)) * L(56))}" stroke="#bdbdbd" stroke-width=".6" fill="none"/>`);
    s.push(tx(cx - 45, 1432, "LOW", 2.0), tx(cx + 45, 1432, "HI", 2.0));
    for (let i = 0; i <= 10; i++) { const y = 1597 + i * 19.3; s.push(ln(cx - 55, y, cx - 14, y, "#9a9a9a", 0.35), ln(cx + 14, y, cx + 55, y, "#9a9a9a", 0.35)); }
    s.push(box(cx - 4, 1578, cx + 4, 1792, "#000", "#2a2a2a", 0.6, 0.3));
  }
  s.push(tx(1450, 1540, "1", 6.6, { w: 700 }), tx(1752, 1540, "2", 6.6, { w: 700 }), tx(1602, 1540, "MASTER", 2.6));
  s.push(ln(1400, 1960, 1408, 1960), tx(1420, 1960, "‹A", 3.0), tx(1782, 1960, "B›", 3.0));
  // master level, meters
  s.push(`<path d="M${f(X(1548))} ${f(Y(805))}H${f(X(1656))}L${f(X(1648))} ${f(Y(950))}H${f(X(1556))}Z" fill="#2c2c2d" stroke="#3a3a3a" stroke-width=".3"/>`, tx(1602, 818, "MASTER", 1.9));
  s.push(tx(1602, 833, "LEVEL", 2.4), dots(1602, 887, 46), tx(1567, 932, "−∞", 2.2), tx(1640, 932, "+5dB", 2.0), tx(1650, 862, "0dB", 1.8));
  s.push(box(1525, 960, 1680, 1372, "#060606", "#2a2a2a", 0.8, 0.35));
  s.push(tx(1545, 975, "CH1", 1.9), tx(1602, 975, "MASTER", 1.9), tx(1658, 975, "CH2", 1.9));
  ["15", "12", "9", "6", "3", "0", "−3", "−6", "−9", "−15", "−24"].forEach((lb, i) => { const y = 1025 + i * 29.5; s.push(tx(1570, y, lb, 1.8, { c: "#bdbdbd" }), tx(1634, y, lb, 1.8, { c: "#bdbdbd" })); });
  s.push(tx(1570, 1350, "dB", 1.8, { c: "#bdbdbd" }), tx(1634, 1350, "dB", 1.8, { c: "#bdbdbd" }));
  // crossfader
  s.push(tx(1602, 1645, "CROSSFADER CURVE", 2.1), tx(1560, 1745, "THRU", 1.8), tx(1606, 1745, "⤫", 2.2), tx(1644, 1745, "⊼", 2.2));
  s.push(box(1485, 1952, 1720, 1964, "#000", "#3a3a3a", 1, 0.35));
  for (let i = -5; i <= 5; i++) if (i) s.push(ln(1602 + i * 21, 1912, 1602 + i * 21, 1938, "#bdbdbd", 0.35), ln(1602 + i * 21, 1978, 1602 + i * 21, 2004, "#bdbdbd", 0.35));
  // sound colour FX + headphones
  s.push(tx(1257, 1378, "SOUND COLOR FX", 2.5), tx(1257, 1465, "PARAMETER", 2.3), dots(1257, 1515, 46, "line"));
  s.push(tx(1257, 1595, "HEADPHONES", 2.5), tx(1182, 1667, "LINK", 1.9), tx(1257, 1650, "MIXING", 2.3), dots(1257, 1700, 46, "line"), tx(1215, 1753, "CUE", 1.9), tx(1300, 1753, "MASTER", 1.9));
  s.push(tx(1257, 1773, "LEVEL", 2.3), dots(1257, 1815, 46), tx(1222, 1878, "−∞", 2.2), tx(1292, 1878, "0", 2.2));
  // booth
  s.push(tx(1945, 932, "BOOTH MONITOR", 2.4), dots(1945, 990, 46), tx(1910, 1032, "−∞", 2.2), tx(1980, 1032, "0", 2.2));
  // beat FX
  s.push(tx(1945, 1083, "BEAT", 2.3), tag(1945, 1247, 46, "AUTO", 1.8));
  const FL: [string, number, number, "start" | "end" | "middle"][] = [["FILTER", 1925, 1273, "middle"], ["TRANS", 1912, 1288, "end"], ["REVERB", 1907, 1302, "end"], ["SPIRAL", 1905, 1317, "end"],
    ["PING PONG", 1905, 1331, "end"], ["ECHO", 1908, 1346, "end"], ["DELAY", 1916, 1361, "end"], ["FLANGER", 1975, 1273, "middle"], ["PHASER", 1980, 1288, "start"],
    ["PITCH", 1984, 1302, "start"], ["SLIP ROLL", 1985, 1317, "start"], ["ROLL", 1985, 1331, "start"], ["VINYL BRAKE", 1982, 1346, "start"], ["HELIX", 1975, 1361, "start"]];
  for (const [t, x, y, a] of FL) s.push(tx(x, y, t, 1.75, { a, w: 600 }));
  s.push(tx(1895, 1458, "A", 1.9), tx(1895, 1435, "B", 1.9), tx(1898, 1410, "MIC", 1.8), tx(1922, 1393, "AUX", 1.8), tx(1958, 1391, "1", 1.9), tx(1983, 1410, "2", 1.9), tx(1993, 1436, "MASTER", 1.7, { a: "start" }));
  s.push(tx(1872, 1441, "CROSS", 1.4), tx(1872, 1451, "FADER", 1.4));
  s.push(tx(1945, 1530, "TIME", 2.4), tx(1945, 1665, "LEVEL / DEPTH", 2.3), dots(1945, 1710, 46, "line"), tx(1910, 1770, "MIN", 1.9), tx(1982, 1770, "MAX", 1.9), tx(1945, 1800, "ON / OFF", 2.3));
  s.push(tx(1945, 1977, "ALL-IN-ONE DJ SYSTEM", 1.8), tx(1945, 2003, "XDJ-RX3", 4.4, { w: 700, ls: 0.1 }));
  return s.join("");
}

function buildBg(): string {
  const s: string[] = [DEFS];
  // encoder pod (behind the screen module) and body
  s.push(box(2100, 205, 2300, 705, "url(#rx3-bezel)", "#060606", 3, 0.5));
  s.push(box(32, 427, 3170, 2058, "url(#rx3-body)", "#050505", 3, 0.6));
  s.push(box(36, 431, 1077, 705, "url(#rx3-top)", "#2a2a2a", 2.2, 0.4), box(2125, 431, 3166, 705, "url(#rx3-top)", "#2a2a2a", 2.2, 0.4));
  s.push(box(32, 2040, 3170, 2058, "#0d0d0e", "none", 1.5), ln(32, 2040, 3170, 2040, "#333", 0.4));
  s.push(`<rect x="${f(X(36))}" y="${f(Y(708))}" width="${f(L(3130))}" height="${f(L(1330))}" fill="url(#rx3-sheen)" style="pointer-events:none"/>`);
  // MIC section
  s.push(tx(555, 495, "MIC", 2.6), ln(195, 495, 520, 495), ln(590, 495, 905, 495));
  s.push(tx(218, 541, "OFF", 2.0), tx(262, 541, "ON", 2.0), tx(300, 533, "TALK", 1.8), tx(300, 546, "OVER", 1.8));
  s.push(tx(530, 524, "EQ", 2.3), ln(415, 524, 415, 534), ln(415, 524, 512, 524), ln(548, 524, 645, 524), ln(645, 524, 645, 534));
  s.push(tx(788, 524, "LEVEL", 2.3), tx(465, 541, "LOW", 2.1), tx(595, 541, "HI", 2.1), tx(722, 541, "MIC 1", 2.1), tx(850, 541, "MIC 2", 2.1));
  for (const x of [465, 595]) s.push(dots(x, 597, 45, "line"), tx(x - 32, 641, "−12", 1.8), tx(x + 30, 641, "+12", 1.8));
  for (const x of [722, 850]) s.push(dots(x, 597, 45), tx(x - 32, 641, "−∞", 2.0), tx(x + 30, 641, "0", 1.9));
  // USB section
  for (const [cx, n] of [[2700, 1], [2887, 2]] as [number, number][]) {
    s.push(tx(cx, 470, `USB ${n}`, 2.5), tx(cx, 488, "5 V ⎓ 1 A", 1.7, { c: DIM }));
    s.push(box(cx - 46, 500, cx + 46, 586, "#050505", "#4a4a4a", 1.2, 0.5), box(cx - 37, 508, cx + 37, 560, "#1e1e1f", "#000", 0.8, 0.3), box(cx - 24, 524, cx + 24, 548, "none", "#5a5a5a", 0.4, 0.3));
    s.push(tx(cx, 628, "━ USB STOP", 2.1));
  }
  s.push(tx(3048, 505, "MASTER REC", 2.2), tag(3048, 576, 50, "WAKE UP", 1.6), ln(2935, 542, 3020, 542), tx(3048, 628, "TRACK MARK", 2.1), ln(3048, 588, 3048, 610));
  s.push(tx(2482, 633, "MP3/AAC/WAV/AIFF/FLAC", 2.0, { c: DIM, w: 600 }));
  // screen module
  s.push(box(1077, 62, 2125, 800, "url(#rx3-bezel)", "#060606", 2.2, 0.5), ln(1080, 64, 2122, 64, "#4a4a4c", 0.5));
  s.push(tx(1990, 83, "━ UTILITY", 1.9));
  s.push(box(1087, 150, 2115, 772, "url(#rx3-glass)", "#050505", 1.2, 0.4));
  s.push(`<path d="M${f(X(1087))} ${f(Y(150))}L${f(X(1135))} ${f(Y(180))}M${f(X(2115))} ${f(Y(150))}L${f(X(2066))} ${f(Y(180))}M${f(X(1087))} ${f(Y(772))}L${f(X(1135))} ${f(Y(762))}M${f(X(2115))} ${f(Y(772))}L${f(X(2066))} ${f(Y(762))}" stroke="#1d1d1f" stroke-width=".5"/>`);
  s.push(box(1135, 180, 2066, 762, "#000", "#000", 0.2, 0.2));
  // encoder pod details
  s.push(`<rect x="${f(X(2129))}" y="${f(Y(237))}" width="${f(L(147))}" height="${f(L(350))}" rx="${f(L(70))}" fill="#151516" stroke="#3c3c3c" stroke-width=".45"/>`);
  s.push(ln(2203, 240, 2203, 312, "#3c3c3c", 0.45), ln(2203, 520, 2203, 584, "#3c3c3c", 0.45), circ(2203, 416, 100, "#0b0b0c", "#3a3a3a", 0.5));
  s.push(tx(2200, 605, "LOAD", 2.1), tx(2200, 670, "•• INST.DOUBLES", 1.6));
  s.push(deckArt(0), deckArt(1), mixerArt());
  return s.join("");
}
const BG = buildBg();

// --- live control helpers --------------------------------------------------------------------------------------------
type KnobP = { x: number; y: number; r: number; silver?: boolean; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; disabled?: boolean; title?: string; pointer?: boolean; centre?: number };
/** Knob at drawing-px (x, y): dark knurled skirt with a spun-aluminium top (as photographed). `centre` = value at 12 o'clock. */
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
      <SKnob x={X(x)} y={Y(y)} r={R} {...q} tick="none" skirt="#0a0a0a" ring="#2a2a2a" face="url(#rx3-kd)" capFill={silver ? "url(#rx3-spun)" : "url(#rx3-kd)"}
        capScale={silver ? 1.2 : 0.02} pointer={pointer ? (silver ? "#1a1a1a" : "#f2f2f2") : "none"} />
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
      <circle cx={cx} cy={cy} r={R * 0.86} fill="url(#rx3-kd)" />
      <g transform={`rotate(${angles[idx] ?? 0} ${cx} ${cy})`}>
        <rect x={cx - R * 0.34} y={cy - R * 0.95} width={R * 0.68} height={R * 1.9} rx={R * 0.17} fill="#2e2e2e" stroke="#050505" strokeWidth={0.3} />
        <path d={`M${cx} ${cy - R * 0.98}v${R * 0.6}`} stroke="#ececec" strokeWidth={Math.max(0.8, R * 0.13)} strokeLinecap="round" />
      </g>
    </g>
  );
}
/** Slide switch at drawing-px box; each position is a radio. */
function Slide({ x0, y0, x1, y1, labels, values, value, onPick, aria, title, lever = 26 }: { x0: number; y0: number; x1: number; y1: number; labels: string[]; values: number[];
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
        <rect x={lx - lw / 2} y={ly - lh / 2} width={lw} height={lh} rx={0.5} fill="url(#rx3-lever)" stroke="#000" strokeWidth={0.3} />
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
/** Endless rotary encoder with push (browse rotary selector): drag / wheel / arrows turn, click or Enter presses, hold ≥ 0.8 s. */
function Encoder({ cx, cy, r, aria, onTurn, onPress, onHold }: { cx: number; cy: number; r: number; aria: string; onTurn: (d: number) => void; onPress: () => void; onHold: () => void }) {
  const st = useRef<{ y: number; acc: number; moved: boolean; t: number; timer: number | null; held: boolean } | null>(null);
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
        const s = { y: e.clientY, acc: 0, moved: false, t: Date.now(), timer: null as number | null, held: false };
        s.timer = window.setTimeout(() => { if (!s.moved) { s.held = true; onHold(); } }, 800);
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
      <title>{`${aria}: turn to move the cursor, press to select, press and hold (or Shift+Enter) for the second function`}</title>
      <circle cx={cx} cy={cy} r={r} fill="#111" stroke="#3a3a3a" strokeWidth={0.4} />
      <circle cx={cx} cy={cy} r={r * 0.82} fill="url(#rx3-chrome)" />
      <g transform={`rotate(${ang} ${cx} ${cy})`}>
        {Array.from({ length: 18 }, (_, i) => { const a = (i * Math.PI) / 9; return <path key={i} d={`M${cx + Math.cos(a) * r * 0.62} ${cy + Math.sin(a) * r * 0.62}L${cx + Math.cos(a) * r * 0.8} ${cy + Math.sin(a) * r * 0.8}`} stroke="#3a3a3a" strokeWidth={0.45} />; })}
      </g>
      <circle cx={cx} cy={cy} r={r * 0.55} fill="url(#rx3-chrome)" stroke="#2a2a2a" strokeWidth={0.3} />
    </g>
  );
}
/** Small LED / indicator (drawing-px box). */
const Led = ({ x0, y0, x1, y1, on, color, off, title, blink }: { x0: number; y0: number; x1: number; y1: number; on?: boolean; color: string; off: string; title: string; blink?: boolean }) => (
  <rect x={X(x0)} y={Y(y0)} width={L(x1 - x0)} height={L(y1 - y0)} rx={0.4} fill={on ? color : off} role="img" aria-label={title}>
    <title>{title}</title>
    {on && blink && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur="0.8s" repeatCount="indefinite" />}
  </rect>
);

// --- tables from the operating instructions -----------------------------------------------------------------------------
type PadMode = "hot" | "gate" | "loop" | "loop2" | "slip" | "rfx" | "jump" | "jump2";
const MODE_NAME: Record<PadMode, string> = { hot: "HOT CUE", gate: "GATE CUE", loop: "BEAT LOOP", loop2: "BEAT LOOP 2", slip: "SLIP LOOP", rfx: "RELEASE FX", jump: "BEAT JUMP", jump2: "BEAT JUMP 2" };
const LOOP1 = [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
const LOOP2 = [3 / 4, 1, 3 / 2, 3, 5, 6, 7, 9];
const SLIPL = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 1 / 3, 3 / 4];  // manual p. 82 (as printed)
const JUMP1 = [-1, 1, -2, 2, -4, 4, -8, 8];
const JUMP2 = [-1 / 2, 1 / 2, -2, 2, -4, 4, -16, 16];
const RFX = ["V.BRAKE SHORT", "B.SPIN SHORT", "ECHO OUT", "MUTE", "V.BRAKE LONG", "B.SPIN LONG", "BUILD UP", "DUCKING"];
const RANGES = [6, 10, 16, 100];
const HC_COL = ["#e5413c", "#26a7d5", "#e6c82a", "#8a4fe0", "#27d34a", "#ff8a1e", "#2a5fe0", "#c3cf33"];  // HOT CUE COLOR ON (rekordbox defaults as photographed)
const MODE_COL: Record<PadMode, string> = { hot: GREEN, gate: GREEN, loop: ORANGE, loop2: ORANGE, slip: BLUE, rfx: "#b46bff", jump: "#ff4a6a", jump2: "#ff4a6a" };
const bt = (b: number) => (b === 1 / 3 ? "1/3" : b < 1 ? `${Math.abs(b) === 0.75 ? "3/4" : `1/${Math.round(1 / Math.abs(b))}`}` : b === 1.5 ? "3/2" : `${Math.abs(b)}`);
/** Beat FX selector (DELAY … HELIX clockwise): [engine type, display name, TIME range, unit]. SLIP ROLL uses the engine's ROLL. */
type FxUnit = "beat" | "rev" | "pitch";
const SEL: [number, string, number, number, FxUnit][] = [
  [0, "DELAY", 1, 4000, "beat"], [1, "ECHO", 1, 4000, "beat"], [2, "PING PONG", 10, 4000, "beat"], [3, "SPIRAL", 10, 4000, "beat"],
  [4, "REVERB", 1, 100, "rev"], [10, "TRANS", 10, 16000, "beat"], [8, "FILTER", 10, 32000, "beat"], [6, "FLANGER", 10, 32000, "beat"],
  [7, "PHASER", 10, 32000, "beat"], [13, "PITCH", -50, 100, "pitch"], [11, "SLIP ROLL", 10, 4000, "beat"], [11, "ROLL", 10, 4000, "beat"],
  [14, "VINYL BRAKE", 10, 4000, "beat"], [15, "HELIX", 10, 4000, "beat"],
];
const SEL_ANG = Array.from({ length: 14 }, (_, i) => -150 + (i * 300) / 13);
const B_STD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const B_LONG = [...B_STD, 32, 64];   // FILTER / FLANGER / PHASER: 1/16 … 64 beats
const B_REV = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const B_PIT = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => (p < 0 ? p / 50 : p / 100));
const XPAD = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4];
const XPAD_PITCH = [-50, -30, -10, 10, 25, 50, 75, 100].map((p) => (p < 0 ? p / 50 : p / 100));
const pct = (x: number) => Math.round(x < 0 ? x * 50 : x * 100);
/** Beat FX channel selector positions (clockwise) → engine target bits (MIC / AUX inputs do not exist in the app). */
const CHS: [string, number | null, number][] = [["CROSS FADER A", 16, -115], ["CROSS FADER B", 32, -90], ["MIC", null, -62], ["AUX", null, -29], ["1", 1, 17], ["2", 2, 57], ["MASTER", 64, 88]];
const SCFX: [string, number, number, number][] = [["SPACE", 4, 1180, 1335], ["DUB ECHO", 5, 1257, 1335], ["SWEEP", 3, 1331, 1335], ["NOISE", 2, 1180, 1420], ["CRUSH", 1, 1257, 1420], ["FILTER", 0, 1331, 1420]];

type Cfg = { remain: boolean; autoCue: boolean; loadLock: boolean; needleLock: boolean; qBeat: number; hcColor: boolean; playMode: "CONTINUE" | "SINGLE" | "REPEAT";
  onAir: boolean; vsaMode: "TOUCH&RELEASE" | "TOUCH" | "RELEASE"; vsaSpeed: number; quantFx: boolean; lcd: number; jogLcd: number };
const CFG0: Cfg = { remain: true, autoCue: false, loadLock: false, needleLock: true, qBeat: 1, hcColor: false, playMode: "SINGLE", onAir: true, vsaMode: "TOUCH&RELEASE", vsaSpeed: 5, quantFx: false, lcd: 3, jogLcd: 3 };
type DeckUi = { mode: PadMode; quant: boolean; vinyl: boolean; vsa: boolean; range: number; jogW: number };
const UI0: DeckUi = { mode: "hot", quant: true, vinyl: true, vsa: false, range: 10, jogW: 0.5 };
type Dbl = { asset: string; p0: number; t0: number; r: number };
type Pend = { play: (string | null)[]; dbl: (Dbl | null)[] };
/** VINYL SPEED ADJUST level 1 (slow) … 10 (fast) → stop / start time in seconds. */
const vsaTime = (lv: number) => +(0.12 * (11 - lv) ** 1.25).toFixed(2);
/** First audible bin of the analysed peak envelope — Auto Cue sets the cue just before it. */
const firstSound = (det: TrackDetail | null) => {
  const w = det?.waveform;
  if (!w) return 0;
  try { const b = atob(w.peak); for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > 4) return Math.max(0, i - 1) * w.frames_per_bin; } catch { /* */ }
  return 0;
};

function useDetail(id: string | null | undefined): [TrackDetail | null, () => void] {
  const [det, setDet] = useState<TrackDetail | null>(null);
  const load = () => { if (id) api.trackDetail(id).then((x) => setDet(x ?? null)).catch(() => setDet(null)); else setDet(null); };
  useEffect(() => { load(); }, [id]);
  return [det, load];
}

// ACTIVE LOOP (rekordbox): a memory / hot loop flagged "active" engages by itself when playback reaches it. DISPLAY: the
// XDJ-RX3 manual (p.67, "Using Active Loop") describes only the function: "Load a track that has an Active Loop set. After
// the playback point passes the set point, loop playback automatically starts." It does not describe how an active loop is
// marked on the waveform / overview, so no marker is drawn here (nothing invented); the loop shows as a normal loop once it plays.
// The flag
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

// --- one deck section (deck 1 at x+0, deck 2 at x+2015) -------------------------------------------------------------------
type DeckProps = { k: number; d?: DeckView; tr: Tr; color: string; detail: TrackDetail | null; reload: () => void; ui: DeckUi; upd: (p: Partial<DeckUi>) => void;
  cfg: Cfg; v: V; set: S; flash: (k: number, s: string) => void; shift: boolean; setShift: (b: boolean) => void; pend: { current: Pend };
  instDoubles: (k: number) => void; libIds: () => Promise<string[]>; duck: (k: number, level: number | null) => void; onLoopInfo: (k: number, s: string | null) => void };

function DeckSection({ k, d, tr, color, detail, reload, ui, upd, cfg, set, flash, shift, setShift, pend, instDoubles, libIds, duck, onLoopInfo }: DeckProps) {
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
  const gate = useRef<{ frame: number; keep: boolean; loop: boolean } | null>(null);
  const slipHc = useRef<number | null>(null);   // Slip Hot Cue held: auto-cancel timer (4 beats)
  const slipOwn = useRef(false);
  const rfx = useRef<{ undo: () => void; timers: number[]; latched: boolean } | null>(null);
  const prevAsset = useRef<string | null | undefined>(undefined);
  const autoDone = useRef<string | null>(null);
  const endDone = useRef<string | null>(null);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const HALF = sr / 150;   // ½ frame (1/75 s CD frame), the unit's fine-adjust step

  // track loaded: loop/adjust cleared, slip cancelled (manual: loading a track turns Slip off)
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
    if (cfg.autoCue) { const fr = firstSound(detail); tr(k, { action: "set_cue", frame: fr }); if (!d.playing) tr(k, { action: "seek", frame: fr }); }
    if (pend.current.play[k] === d.asset_id) { pend.current.play[k] = null; tr(k, { action: "play", quantize: false }); }
  }, [detail]);
  // PLAY MODE at the end of a track: CONTINUE loads and plays the next track, REPEAT plays it again
  useEffect(() => {
    if (!d?.end_reached || !d.asset_id || endDone.current === d.asset_id) return;
    endDone.current = d.asset_id;
    if (cfg.playMode === "CONTINUE") trackStep(1, true);
    else if (cfg.playMode === "REPEAT") { tr(k, { action: "seek", frame: 0 }); tr(k, { action: "play", quantize: false }); endDone.current = null; }
  }, [d?.end_reached]);
  // VINYL SPEED ADJ. (Vinyl mode only): stop / start time per the Utility mode
  useEffect(() => {
    const on = ui.vinyl && ui.vsa, tm = on ? vsaTime(cfg.vsaSpeed) : 0;
    set("vinyl_brake", k, on && cfg.vsaMode !== "RELEASE" ? tm : 0);
    set("vinyl_start", k, on && cfg.vsaMode !== "TOUCH" ? tm : 0);
  }, [ui.vinyl, ui.vsa, cfg.vsaSpeed, cfg.vsaMode]);
  // loop adjust mode ends after 10 s without operation or when the loop ends
  useEffect(() => { if (!adjust) return; const h = window.setTimeout(() => setAdjust(null), 10000 - (Date.now() - adjust.at)); return () => window.clearTimeout(h); }, [adjust]);
  useEffect(() => { if (adjust && !d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  // Slip Reverse: reverse playback is cancelled automatically 8 beats after DIRECTION (REV) was pressed
  useEffect(() => {
    if (!d?.slip || !d.reverse || !d.playing || !d.bpm) return;
    const h = window.setTimeout(() => tr(k, { action: "reverse", on: false }), (8 * 60000) / (d.bpm * (d.rate || 1)));
    return () => window.clearTimeout(h);
  }, [d?.reverse, d?.slip]);
  useEffect(() => { onLoopInfo(k, adjust ? `${adjust.which === "in" ? "IN" : "OUT"} ADJUST` : null); }, [adjust]);
  useEffect(() => () => { rfx.current?.timers.forEach((h) => window.clearTimeout(h)); }, []);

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

  // ---- transport handlers
  const callMem = (dir: 1 | -1) => {
    const c = dir > 0 ? mems.find((m) => m.frame > pos + HALF) : [...mems].reverse().find((m) => m.frame < pos - HALF);
    if (!c) { flash(k, dir > 0 ? "NO NEXT MEMORY" : "NO PREVIOUS MEMORY"); return; }
    if (d?.playing) tr(k, { action: "pause" });
    tr(k, { action: "seek", frame: c.frame });
    tr(k, { action: "set_cue", frame: c.frame });
    if (c.loop_end_frame != null) { tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); flash(k, "LOOP CALLED"); }
  };
  const loopScale = (m: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = loopLen * m;
    if (len > sr * 0.005 && a + len < d.duration_s * sr) { tr(k, { action: "loop_set", start: a, end: a + len }); flash(k, `LOOP ${bt(len / fpb)} BEAT`); }
  };
  const memory = async () => {
    if (!d?.asset_id) return;
    const lp = d.loop_active && loopLen > 0;   // during a loop the loop (in + out point) is saved
    try { await api.addMemoryCue(d.asset_id, lp ? d.loop_start_s * sr : d.cue_s * sr, lp ? d.loop_start_s * sr + loopLen : undefined); flash(k, lp ? "LOOP MEMORY" : "CUE MEMORY"); reload(); } catch (e) { fail(e); }
  };
  const memAt = mems.find((c) => Math.abs(c.frame - pos) <= Math.max(HALF * 2, sr * 0.02));
  const delMem = async () => {
    if (!memAt) { flash(k, "CALL A SAVED POINT FIRST"); return; }
    try { await api.deleteCue(memAt.id); flash(k, "DELETED"); reload(); } catch (e) { fail(e); }
  };
  const stepAdjust = (dir: 1 | -1) => {
    if (!adjust || !d) return;
    const a = d.loop_start_s * sr, b = d.loop_end_s * sr, lim = (30 * sr) / 75;
    const cl = (x: number) => Math.max(adjust.origin - lim, Math.min(adjust.origin + lim, x));
    if (adjust.which === "in") { const na = cl(a + dir * HALF); if (na >= 0 && na < b - 16) tr(k, { action: "loop_set", start: na, end: b }); }
    else { const nb = cl(b + dir * HALF); if (nb > a + 16) tr(k, { action: "loop_set", start: a, end: nb }); }
    setAdjust({ ...adjust, at: Date.now() });
  };
  const inBtn = press("in", () => {
    if (!d) return;
    if (d.loop_active) {
      if (shift) { tr(k, { action: "seek", frame: d.loop_start_s * sr }); return; }   // SHIFT + IN = Retrigger
      setAdjust((x) => (x?.which === "in" ? null : { which: "in", origin: d.loop_start_s * sr, at: Date.now() }));
      return;
    }
    const fr = snap(pos);
    setLoopIn(fr);
    if (d.playing) tr(k, { action: "set_cue", frame: fr });
  }, () => { if (d && !d.loop_active) tr(k, { action: "loop", beats: 4 }); });
  const outBtn = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((x) => (x?.which === "out" ? null : { which: "out", origin: d.loop_end_s * sr, at: Date.now() })); return; }
    const end = snap(pos), st = loopIn ?? d.cue_s * sr;
    if (end > st + 16) { tr(k, { action: "loop_set", start: st, end }); setLoopIn(null); }
  };
  const searchDown = (dir: 1 | -1) => {
    if (adjust) { stepAdjust(dir); return; }
    const scan = () => { scanning.current = true; tr(k, { action: "scratch", touch: true, speed: 4 * dir }); };
    if (d?.playing) { scan(); return; }
    tr(k, { action: "seek", frame: Math.max(0, pos + dir * HALF) });
    scanT.current = window.setTimeout(scan, 450);
  };
  // Super Fast Search (manual p.59: "Turn the jog wheel while pressing the [SEARCH] button ... with extra speed"): while a SEARCH button is held, the jog's speed is tripled.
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
    if (twice) { lastBack.current = 0; trackStep(-1); } else tr(k, { action: "seek", frame: cfg.autoCue ? firstSound(detail) : 0 });
  };
  const syncBtn = press("sync", () => tr(k, { action: "sync", on: !d?.sync }), () => instDoubles(k));
  const engine = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  // WIDE (manual p.55: "The track stops when it's set to -100%"): the engine's minimum rate is 0.25, so -100 % is mapped to pause.
  const setPitch = (x: number) => {
    setLocal({ v: x, at: Date.now() });
    if (ui.range === 100 && x <= -99.5) { tr(k, { action: "pause" }); return; }
    tr(k, { action: "rate", rate: Math.max(0.25, 1 + x / 100) });
  };

  // ---- performance pads
  const beatMs = () => 60000 / Math.max(40, (d?.bpm || 120) * (d?.rate || 1));
  const rfxEnd = () => {
    const r = rfx.current;
    if (!r) return;
    rfx.current = null;
    r.timers.forEach((h) => { window.clearTimeout(h); window.clearInterval(h); });
    r.undo();
  };
  const rfxStart = (i: number) => {
    if (!d) return;
    const bm = beatMs(), timers: number[] = [];
    let undo = () => {};
    const wasPlaying = d.playing;
    if (i === 0 || i === 4) {          // V.BRAKE SHORT / LONG: slow down and stop
      set("vinyl_brake", k, i === 0 ? 0.6 : 2.4);
      tr(k, { action: "pause" });
      undo = () => { const on = ui.vinyl && ui.vsa; set("vinyl_brake", k, on && cfg.vsaMode !== "RELEASE" ? vsaTime(cfg.vsaSpeed) : 0); if (wasPlaying) tr(k, { action: "play", quantize: false }); };
    } else if (i === 1 || i === 5) {   // B.SPIN SHORT / LONG: fast reverse that winds down, then stop
      const dur = i === 1 ? 500 : 1500, t0 = performance.now();
      tr(k, { action: "scratch", touch: true, speed: -3 });
      timers.push(window.setInterval(() => { const u = Math.min(1, (performance.now() - t0) / dur); tr(k, { action: "scratch", touch: true, speed: -3 * (1 - u) }); }, 40));
      undo = () => tr(k, { action: "scratch", touch: false, speed: 0 });
    } else if (i === 2) {              // ECHO OUT: 1-beat loop fading out over 4 beats
      tr(k, { action: "loop", beats: 1 });
      const t0 = performance.now();
      timers.push(window.setInterval(() => duck(k, Math.max(0, 1 - (performance.now() - t0) / (4 * bm))), 40));
      undo = () => { tr(k, { action: "loop_exit" }); duck(k, null); };
    } else if (i === 3) {              // MUTE
      duck(k, 0);
      undo = () => duck(k, null);
    } else if (i === 6) {              // BUILD UP: the loop length halves every pass (4 → 1/16 beat)
      let len = 4, at = 0;
      tr(k, { action: "loop", beats: len });
      while (len > 1 / 16) { at += len * bm; len /= 2; const l = len; timers.push(window.setTimeout(() => { const dd = rfxD.current; if (dd?.loop_active) tr(k, { action: "loop_set", start: dd.loop_start_s * sr, end: dd.loop_start_s * sr + l * fpb }); }, at)); }
      undo = () => tr(k, { action: "loop_exit" });
    } else if (i === 7) {              // DUCKING: level dips on every beat and fades out over 8 beats
      const t0 = performance.now();
      timers.push(window.setInterval(() => { const el = performance.now() - t0, ph = (el % bm) / bm; duck(k, (0.2 + 0.8 * Math.min(1, ph * 2.5)) * Math.max(0, 1 - el / (8 * bm))); }, 30));
      undo = () => duck(k, null);
    }
    rfx.current = { undo, timers, latched: false };
  };
  const rfxD = useRef(d); rfxD.current = d;
  const padDown = async (i: number) => {
    if (!d?.asset_id) return;
    setHeldPad(i);
    const c = hot[i];
    try {
      switch (ui.mode) {
        case "hot":
        case "gate":
          if (shift && c) { await api.deleteCue(c.id); reload(); flash(k, `HOT CUE ${"ABCDEFGH"[i]} DELETED`); return; }
          if (!c) { // during loop playback a loop is set instead (hot loop)
            if (d.loop_active && loopLen > 0) await api.setHotcue(d.asset_id, i, d.loop_start_s * sr, d.loop_start_s * sr + loopLen);
            else await api.setHotcue(d.asset_id, i, snap(pos));
            reload(); return;
          }
          if (c.loop_end_frame != null) { // hot loop: loop playback starts
            tr(k, { action: "seek", frame: c.frame }); tr(k, { action: "loop_set", start: c.frame, end: c.loop_end_frame });
            if (ui.mode === "gate") gate.current = { frame: c.frame, keep: false, loop: true };
            if (!d.playing) tr(k, { action: "play", quantize: false });
            return;
          }
          if (ui.mode === "hot" && d.slip && d.playing) { // Slip Hot Cue: plays from the cue while held, at most 4 beats
            tr(k, { action: "slip_jump", frame: c.frame, hold: true });
            if (slipHc.current) window.clearTimeout(slipHc.current);
            slipHc.current = window.setTimeout(() => { slipHc.current = null; tr(k, { action: "slip_jump", frame: 0, hold: false }); }, 4 * beatMs());
            return;
          }
          tr(k, { action: "seek", frame: c.frame });
          if (ui.mode === "gate") { gate.current = { frame: c.frame, keep: false, loop: false }; if (!d.playing) tr(k, { action: "play", quantize: false }); }
          else if (!d.playing) tr(k, { action: "play", quantize: false });
          return;
        case "loop":
        case "loop2": {
          const b = (ui.mode === "loop" ? LOOP1 : LOOP2)[i];
          if (d.loop_active && Math.abs(loopLen - b * fpb) < fpb * 0.02 + 2) tr(k, { action: "loop_exit" }); else tr(k, { action: "loop", beats: b });
          return;
        }
        case "slip":
          slipOwn.current = !d.slip;
          if (!d.slip) tr(k, { action: "slip", on: true });
          tr(k, { action: "loop", beats: SLIPL[i] });
          return;
        case "rfx":
          if (rfx.current) { rfxEnd(); if (shift) return; }
          rfxStart(i);
          if (shift && rfx.current) rfx.current.latched = true;   // SHIFT + pad: continues after release
          return;
        case "jump":
        case "jump2": {
          const b = (ui.mode === "jump" ? JUMP1 : JUMP2)[i];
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
    if (ui.mode === "gate" && gate.current) {
      const gt = gate.current; gate.current = null;
      if (!gt.keep) { if (gt.loop) tr(k, { action: "loop_exit" }); tr(k, { action: "pause" }); tr(k, { action: "seek", frame: gt.frame }); }
    }
    if (slipHc.current) { window.clearTimeout(slipHc.current); slipHc.current = null; tr(k, { action: "slip_jump", frame: 0, hold: false }); }
    if (ui.mode === "slip") { tr(k, { action: "loop_exit" }); if (slipOwn.current) tr(k, { action: "slip", on: false }); slipOwn.current = false; }
    if (ui.mode === "rfx" && rfx.current && !rfx.current.latched) rfxEnd();
  };
  const pickMode = (m: PadMode, alt: PadMode) => {
    if (rfx.current) rfxEnd();
    upd({ mode: ui.mode === m ? alt : ui.mode === alt ? m : m });
  };
  const hcHold = press("hc", () => pickMode("hot", "gate"), () => flash(k, "HOT CUE AUTO LOAD: ON — all hot cues are loaded"), 800);

  // ---- rendering helpers
  const rnd = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={P(cx)} cy={Y(cy)} r={L(r)} label={label} size={L(r) * 0.62} fill="url(#rx3-key)" ring="#060606" ringWidth={0.6} textColor="#e0e0e0" color="#f2f2f2" {...extra} />;
  const sq = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x0},${y0}`} x={P(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.9} label={label} size={2.3} fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  const pitch = Math.max(-ui.range, Math.min(ui.range, engine));
  const padCol = (i: number) => {
    if (ui.mode === "hot" || ui.mode === "gate") { const c = hot[i]; return c ? (c.loop_end_frame != null ? ORANGE : cfg.hcColor ? HC_COL[i] : GREEN) : null; }
    return MODE_COL[ui.mode];
  };
  const padBlink = (i: number) => {
    if ((ui.mode === "loop" || ui.mode === "loop2") && d?.loop_active) return Math.abs(loopLen - (ui.mode === "loop" ? LOOP1 : LOOP2)[i] * fpb) < fpb * 0.02 + 2;
    return false;
  };
  const vinylAdj = ui.vinyl;

  return (
    <g role="group" aria-label={`Deck ${k + 1}`}>
      {/* loop row */}
      {rnd(240, 800, 38, "", { aria: "Loop in / 4 beat (in adjust)", fill: "#8a5410", ring: ORANGE, ringWidth: 1.6, color: ORANGE, disabled: !has,
        lit: (loopIn != null && !d?.loop_active) || adjust?.which === "in", blink: adjust?.which === "in", ...inBtn,
        title: "LOOP IN / 4 BEAT: press = loop-in (and cue point while playing); hold = 4-beat loop; during a loop = IN ADJUST; SHIFT + press during a loop = retrigger" })}
      {rnd(355, 800, 38, "", { aria: "Loop out (out adjust)", fill: "#8a5410", ring: ORANGE, ringWidth: 1.6, color: ORANGE, disabled: !has, lit: !!d?.loop_active || adjust?.which === "out",
        blink: adjust?.which === "out", onClick: outBtn, title: "LOOP OUT: sets the loop-out point; during a loop = OUT ADJUST" })}
      {rnd(487, 800, 24, "●", { aria: "Reloop / exit", size: 3, textColor: "#ffb24a", disabled: !has || !loopLen, lit: d?.loop_active, color: ORANGE,
        onClick: () => tr(k, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }) })}
      {rnd(675, 800, 20, "◀", { aria: "Cue/loop call previous (loop 1/2X)", size: 2.6, disabled: !has, onClick: () => (d?.loop_active ? loopScale(0.5) : callMem(-1)) })}
      {rnd(767, 800, 20, "▶", { aria: "Cue/loop call next (loop 2X)", size: 2.6, disabled: !has, onClick: () => (d?.loop_active ? loopScale(2) : callMem(1)) })}
      {rnd(867, 800, 28, "", { aria: "Delete saved cue/loop", disabled: !has, onClick: delMem, title: "DELETE: deletes the saved cue/loop point that was called up" })}
      {rnd(953, 800, 20, "", { aria: "Memory", disabled: !has, onClick: memory, title: "MEMORY: saves the cue point (or the loop) to the track" })}
      {/* slip / quantize / jog adjust / vinyl speed adj */}
      {rnd(155, 935, 24, "●", { aria: "Slip", size: 2.6, textColor: "#7a1a20", litText: "#ffffff", color: RED, lit: d?.slip, blink: d?.slip_active, disabled: !has, onClick: () => tr(k, { action: "slip", on: !d?.slip }) })}
      {rnd(270, 935, 24, "●", { aria: "Quantize", size: 2.6, textColor: "#7a1a20", litText: "#ffffff", color: RED, lit: ui.quant, onClick: () => upd({ quant: !ui.quant }),
        title: `QUANTIZE (deck) ${ui.quant ? "on" : "off"}: cue, loop and hot cue points snap to ${bt(cfg.qBeat)} beat` })}
      <Kn x={875 + ox} y={928} r={30} aria={`Deck ${k + 1} jog adjust`} value={ui.jogW} min={0} max={1} def={0.5} onChange={(x) => upd({ jogW: x })}
        format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")} title="JOG ADJUST: jog 'weight' (heavier = less movement per turn)" />
      {rnd(1030, 935, 24, "●", { aria: "Vinyl speed adjust on/off", size: 2.6, textColor: "#5a5a5a", litText: "#ffffff", color: "#f2f2f2", lit: ui.vsa,
        onClick: () => upd({ vsa: !ui.vsa }), title: `VINYL SPEED ADJ. ${ui.vsa ? "on" : "off"}: stop/start speed ${cfg.vsaSpeed} (${vsaTime(cfg.vsaSpeed)} s, ${cfg.vsaMode}) in Vinyl mode${vinylAdj ? "" : " — Normal mode: no effect"}` })}
      {sq(118, 1028, 192, 1074, "REV", { aria: "Direction reverse", size: 2.6, fill: "#3a1212", textColor: "#ff5a5a", color: RED, litText: "#fff", lit: d?.reverse, disabled: !has,
        onClick: () => tr(k, { action: "reverse", on: !d?.reverse }), title: "DIRECTION (REV): reverse playback; with SLIP on, cancelled automatically after 8 beats" })}
      {sq(998, 1028, 1072, 1074, "VINYL", { aria: "Jog mode vinyl", size: 2.5, fill: "#0e1a3a", textColor: "#6a9aff", color: BLUE, litText: "#fff", lit: ui.vinyl,
        onClick: () => upd({ vinyl: !ui.vinyl }), title: `JOG MODE: ${ui.vinyl ? "Vinyl" : "Normal"} mode` })}
      {/* track search / search / shift */}
      {rnd(120, 1205, 22, "|◀◀", { aria: "Track search back", size: 2.4, fill: "url(#rx3-chrome)", textColor: "#111", disabled: !has, onClick: trackBack, title: "TRACK SEARCH: start of the track; twice = previous track" })}
      {rnd(190, 1205, 22, "▶▶|", { aria: "Track search forward", size: 2.4, fill: "url(#rx3-chrome)", textColor: "#111", onClick: () => trackStep(1), title: "TRACK SEARCH: next track (Library order)" })}
      {rnd(120, 1333, 22, "◀◀", { aria: "Search back", size: 2.4, fill: "url(#rx3-chrome)", textColor: "#111", disabled: !has, onDown: () => searchDown(-1), onUp: searchUp })}
      {rnd(190, 1333, 22, "▶▶", { aria: "Search forward", size: 2.4, fill: "url(#rx3-chrome)", textColor: "#111", disabled: !has, onDown: () => searchDown(1), onUp: searchUp })}
      {sq(120, 1478, 190, 1508, "SHIFT", { aria: `Deck ${k + 1} shift`, size: 2.3, fill: "#9a9a9a", textColor: "#111", lit: shift, color: "#e8e8e8", onDown: () => setShift(true), onUp: () => setShift(false) })}
      {/* CUE / PLAY */}
      <SPush cx={P(183)} cy={Y(1708)} r={L(68)} label="CUE" size={4} fill="url(#rx3-chrome)" ring={ORANGE} ringWidth={2} color="url(#rx3-chrome)" textColor="#1a1a1a" litText="#000"
        aria={`Deck ${k + 1} cue`} disabled={!has} lit={has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02} blink={has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) >= 0.02}
        onDown={() => tr(k, { action: "cue_down" })} onUp={() => tr(k, { action: "cue_up" })} />
      <SPush cx={P(183)} cy={Y(1905)} r={L(68)} label="▶/❚❚" size={3.8} fill="url(#rx3-chrome)" ring={GREEN} ringWidth={2} color="url(#rx3-chrome)" textColor="#1a1a1a" litText="#000"
        aria={d?.playing ? `Deck ${k + 1} pause` : `Deck ${k + 1} play`} disabled={!has} lit={d?.playing} blink={has && !d?.playing}
        onClick={() => { if (gate.current) gate.current.keep = true; tr(k, d?.playing ? { action: "pause" } : { action: "play", quantize: ui.quant }); }} />
      {/* jog */}
      <SJog cx={P(JX)} cy={Y(JY)} r={L(JR)} innerR={L(144)} n={k} d={d} tr={jogTr} vinyl={ui.vinyl} sensitivity={1.5 - ui.jogW} color={color} />
      <JogFace k={k} d={d} vinyl={ui.vinyl} cfg={cfg} detail={detail} />
      {/* sync / tempo */}
      {sq(978, 1150, 1023, 1190, "SYNC", { aria: `Deck ${k + 1} beat sync / instant doubles`, size: 2.2, fill: "#2a2a2a", color: ORANGE, litText: "#2a1400", lit: d?.sync, disabled: !has && !shift, ...syncBtn,
        title: "BEAT SYNC: press = sync on/off; press and hold = INSTANT DOUBLES (copy the other deck's track and position)" })}
      {sq(1046, 1150, 1091, 1190, "MASTER", { aria: `Deck ${k + 1} master`, size: 1.9, fill: "#2a2a2a", color: ORANGE, litText: "#2a1400", lit: d?.is_master, disabled: !has, onClick: () => tr(k, { action: "master" }) })}
      {rnd(1035, 1300, 18, "", { aria: `Tempo range ±${ui.range === 100 ? "WIDE" : ui.range}`, onClick: () => upd({ range: RANGES[(RANGES.indexOf(ui.range) + 1) % RANGES.length] }),
        title: "TEMPO ±6/±10/±16/WIDE: tempo slider range (WIDE = ±100 %: −100 % stops the deck (pause); −75…−99.5 % plays at the engine's slowest rate, 25 %)" })}
      {rnd(1035, 1398, 18, "●", { aria: `Deck ${k + 1} master tempo`, size: 2.4, textColor: "#5a1a1a", litText: "#fff", color: RED, lit: d?.keylock, disabled: !has, onClick: () => tr(k, { action: "keylock", on: !d?.keylock }) })}
      <SFader x={P(1031)} y={Y(1500)} w={L(8)} h={L(440)} aria={`Deck ${k + 1} tempo`} value={pitch} min={-ui.range} max={ui.range} def={0} invert centerDetent
        onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} %`} capw={L(80)} caph={L(84)} tickSide="none"
        capFill="url(#rx3-tcap)" capLine="#eaeaea" slotFill="#050505" />
      {/* pad mode keys */}
      {([["hot", "gate", "HOT CUE", "#e8e8e8", 402], ["loop", "loop2", "BEAT LOOP", ORANGE, 530], ["slip", "rfx", "SLIP LOOP", BLUE, 660], ["jump", "jump2", "BEAT JUMP", "#ff4a6a", 789]] as [PadMode, PadMode, string, string, number][]).map(([m, alt, lb, col, cx]) => {
        const on = ui.mode === m || ui.mode === alt;
        return <SPush key={m} x={P(cx - 52)} y={Y(1684)} w={L(104)} h={L(28)} rx={0.6} label={lb} size={2.0} fill="#141414" ring={col} ringWidth={0.7} textColor={col} color={col} litText="#111"
          lit={on} aria={`Pad mode ${lb} (${MODE_NAME[alt]})`} {...(m === "hot" ? hcHold : { onClick: () => pickMode(m, alt) })}
          title={`${lb}: press = ${MODE_NAME[m]}; press again = ${MODE_NAME[alt]}${m === "hot" ? "; hold = hot cue call (auto load is always on)" : ""}`} />;
      })}
      {/* performance pads */}
      {Array.from({ length: 8 }, (_, i) => {
        const cx = [401, 530, 659, 789][i % 4], cy = i < 4 ? 1818 : 1943, col = padCol(i), held = heldPad === i, blink = padBlink(i);
        const lbl = ui.mode === "hot" || ui.mode === "gate" ? `Hot cue ${"ABCDEFGH"[i]}${hot[i] ? "" : " (empty)"}` : ui.mode === "rfx" ? RFX[i]
          : ui.mode === "jump" || ui.mode === "jump2" ? `Beat jump ${bt((ui.mode === "jump" ? JUMP1 : JUMP2)[i])} ${(ui.mode === "jump" ? JUMP1 : JUMP2)[i] < 0 ? "back" : "forward"}`
          : `${MODE_NAME[ui.mode]} ${bt((ui.mode === "loop" ? LOOP1 : ui.mode === "loop2" ? LOOP2 : SLIPL)[i])} beat`;
        return (
          <g key={i}>
            <SPush x={P(cx - 53)} y={Y(cy - 53)} w={L(106)} h={L(106)} rx={1.4} label="" fill="url(#rx3-pad)" ring={col ?? "#3a3a3a"} ringWidth={col ? 1.1 : 0.5} disabled={!has}
              aria={`Deck ${k + 1} pad ${i + 1}: ${lbl}`} onDown={() => padDown(i)} onUp={() => padUp(i)} />
            {col && <rect x={P(cx - 47)} y={Y(cy - 47)} width={L(94)} height={L(94)} rx={1} fill={col} opacity={held ? 0.55 : 0.16} style={{ pointerEvents: "none" }}>
              {blink && <animate attributeName="opacity" values="0.5;0.5;0.08;0.08" keyTimes="0;0.5;0.5;1" dur="0.6s" repeatCount="indefinite" />}
            </rect>}
          </g>
        );
      })}
    </g>
  );
}

/** Jog ring, platter and the on-jog display (SLIP / VINYL / SYNC / MASTER indicators, artwork, loop / beat-jump beats, playback and cue point). */
function JogFace({ k, d, vinyl, cfg, detail }: { k: number; d?: DeckView; vinyl: boolean; cfg: Cfg; detail: TrackDetail | null }) {
  const cx = X(JX + DX[k]), cy = Y(JY), R = L(JR);
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const at = (r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = at(r, a0), [x1, y1] = at(r, a1); return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`; };
  const sr = detail?.sample_rate ?? 44100;
  const fpb = detail?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const loopBeats = d?.loop_active ? ((d.loop_end_s - d.loop_start_s) * sr) / fpb : null;
  const lcd = 0.45 + cfg.jogLcd * 0.11;
  const ind = (t: string, a: number, on: boolean, col: string) => {
    const [x, y] = at(L(131), a); const ra = a > 90 && a < 270 ? a - 180 : a;
    return <text key={t} x={x} y={y + 0.8} fontSize={2.3} fontWeight={800} fill={on ? col : "#4a4a4a"} textAnchor="middle" transform={`rotate(${ra} ${x} ${y})`}>{t}</text>;
  };
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={cx} cy={cy} r={R - L(20)} fill="none" stroke="url(#rx3-ring)" strokeWidth={L(42)} />
      {Array.from({ length: 20 }, (_, i) => {
        const a = (i * 360) / 20, [ex, ey] = at(L(311), a), [sx, sy] = at(L(311), a + 9);
        return <g key={i}><ellipse cx={ex} cy={ey} rx={L(26)} ry={L(15)} transform={`rotate(${a} ${ex} ${ey})`} fill="#19191a" stroke="#2e2e2f" strokeWidth={0.3} />
          <circle cx={sx} cy={sy} r={L(5)} fill="#101011" stroke="#2e2e2f" strokeWidth={0.25} /></g>;
      })}
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="#3a3a3b" strokeWidth={0.5} />
      <circle cx={cx} cy={cy} r={L(288)} fill="url(#rx3-plat)" stroke="#060606" strokeWidth={0.8} />
      {[0.55, 0.7, 0.85].map((q) => <circle key={q} cx={cx} cy={cy} r={L(288) * q} fill="none" stroke="#2a2a2b" strokeWidth={0.3} />)}
      <circle cx={cx} cy={cy} r={L(288)} fill="url(#rx3-sheen)" />
      <g transform={`rotate(${rot} ${cx} ${cy})`}><rect x={cx - 0.5} y={cy - L(285)} width={1} height={L(26)} fill="#5a5a5a" /></g>
      {/* on-jog display */}
      <g opacity={lcd}>
        <circle cx={cx} cy={cy} r={L(146)} fill="#070707" stroke="#2a2a2a" strokeWidth={0.4} />
        <path d={arc(L(131), -32, 32)} stroke="#cfcfcf" strokeWidth={0.3} fill="none" />
        {ind("MODE", 0, true, "#d6d6d6")}
        {ind("SLIP", -50, !!d?.slip, RED)}
        {ind("VINYL", 50, vinyl, BLUE)}
        {ind("SYNC", -130, !!d?.sync, "#ffffff")}
        {ind("MASTER", 130, !!d?.is_master, ORANGE)}
        {ind("BEAT SYNC", 180, !!d?.sync, "#d6d6d6")}
        <path d={arc(L(90), 200, 340)} stroke={vinyl ? BLUE : "#1a2a4a"} strokeWidth={L(18)} fill="none" />
        <path d={arc(L(90), 20, 160)} stroke={vinyl ? BLUE : "#1a2a4a"} strokeWidth={L(18)} fill="none" />
        <g transform={`rotate(${rot} ${cx} ${cy})`}><path d={arc(L(90), -6, 6)} stroke="#ffffff" strokeWidth={L(20)} fill="none" /></g>
        {d?.has_track && (d.cue_s ?? 0) >= 0 && <g transform={`rotate(${((d.cue_s ?? 0) * 200) % 360} ${cx} ${cy})`}><path d={arc(L(108), -5, 5)} stroke={ORANGE} strokeWidth={L(9)} fill="none" /></g>}
        <circle cx={cx} cy={cy} r={L(76)} fill={d?.has_track ? "url(#rx3-art)" : "#0b0b0b"} stroke="#ececec" strokeWidth={0.7} />
        {loopBeats != null
          ? <><text x={cx} y={cy - 1} fontSize={2.6} fontWeight={800} fill="#ffd26a" textAnchor="middle">LOOP</text><text x={cx} y={cy + 4.2} fontSize={5} fontWeight={800} fill="#fff" textAnchor="middle">{bt(Math.round(loopBeats * 16) / 16)}</text></>
          : <text x={cx} y={cy + 1.6} fontSize={4.2} fontWeight={800} fill="#fff" textAnchor="middle">{d?.has_track ? fmtTime(d.position_s) : ""}</text>}
      </g>
    </g>
  );
}

// --- the unit ------------------------------------------------------------------------------------------------------------
type Item = { label: string; right?: string; track?: TrackSummary; open?: () => Promise<Level> | Level };
type Level = { title: string; items: Item[]; cursor: number; tracks?: boolean };
type Page = "wave" | "browse" | "tag" | "playlist" | "search" | "source" | "shortcut" | "utility" | "filter";
type Menu = { title: string; items: [string, () => void][]; cursor: number } | null;
const camRel = (a: string | null | undefined, b: string | null | undefined) => {
  const m = /^(\d{1,2})([AB])$/.exec(a ?? ""), q = /^(\d{1,2})([AB])$/.exec(b ?? "");
  if (!m || !q) return false;
  const dn = Math.abs(Number(m[1]) - Number(q[1]));
  return (m[2] === q[2] && (dn === 0 || dn === 1 || dn === 11)) || (m[1] === q[1]);
};

export function Rx3Unit({ n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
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
  const [msg, setMsg] = useState<({ text: string; at: number } | null)[]>([null, null]);
  const flash = (k: number, text: string) => setMsg((m) => m.map((x, i) => (i === k ? { text, at: Date.now() } : x)));
  useEffect(() => { if (!msg[0] && !msg[1]) return; const h = window.setTimeout(() => setMsg((m) => m.map((x) => (x && Date.now() - x.at > 2500 ? null : x))), 2600); return () => window.clearTimeout(h); }, [msg]);
  const [loopInfo, setLoopInfo] = useState<(string | null)[]>([null, null]);
  const pend = useRef<Pend>({ play: [null, null], dbl: [null, null] });
  const libCache = useRef<TrackSummary[]>([]);
  const libIds = async () => { const ts = (await api.listTracks("")) ?? []; libCache.current = ts; return ts.map((x) => x.id); };
  useEffect(() => { libIds().catch(() => {}); }, []);

  // ---- fader ducking for RELEASE FX (MUTE / ECHO OUT / DUCKING): the fader cap stays where the hand left it
  const duckRef = useRef<(number | null)[]>([null, null]);
  const phys = useRef<number[]>([1, 1]);
  const vRef = useRef(v); vRef.current = v;
  const [, bump] = useState(0);
  const duck = (k: number, level: number | null) => {
    if (level == null) { if (duckRef.current[k] != null) set("fader", k, phys.current[k]); duckRef.current[k] = null; bump((x) => x + 1); return; }
    const was = duckRef.current[k];
    if (was == null) phys.current[k] = vRef.current("fader", k, 1);
    duckRef.current[k] = level;
    set("fader", k, phys.current[k] * level);
    if (was == null) bump((x) => x + 1);
  };
  const ducked = duckRef.current;
  const faderVal = (k: number) => (ducked[k] != null ? phys.current[k] : v("fader", k, 1));
  const moveFader = (k: number, x: number) => { const lv = duckRef.current[k]; if (lv != null) { phys.current[k] = x; set("fader", k, x * lv); bump((y) => y + 1); } else set("fader", k, x); };

  // ---- Instant Doubles: duplicate the other deck's track and position on deck k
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

  // ---- History: tracks played for about 1 minute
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
  const [tab, setTab] = useState<"status" | "fx">("status");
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
  const [timer, setTimer] = useState<{ min: number; start: number } | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => { if (!timer) return; const h = window.setInterval(() => setTick((x) => x + 1), 500); return () => window.clearInterval(h); }, [timer]);
  const loadDown = useRef<number[]>([0, 0]);
  const tagCrate = async () => {
    let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list");
    if (!c) c = { id: await api.createCrate("Tag list"), name: "Tag list", members: [] };
    return c;
  };
  const refreshTags = () => api.listCrates().then((cs) => setTagIds((cs ?? []).find((c) => c.name === "Tag list")?.members ?? [])).catch(() => {});
  useEffect(() => { refreshTags(); }, []);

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
  const playlistRoot = async (): Promise<Level> => {
    const [cs, ts] = await Promise.all([api.listCrates(), api.listTracks("")]);
    const byId = new Map((ts ?? []).map((x) => [x.id, x]));
    return { title: "PLAYLIST", cursor: 0, items: (cs ?? []).map((c) => ({ label: c.name, right: String(c.members.length),
      open: () => trackLevel(c.name, c.members.map((id) => byId.get(id)).filter(Boolean) as TrackSummary[]) })) };
  };
  const tagLevel = async (): Promise<Level> => {
    const [c, ts] = await Promise.all([tagCrate(), api.listTracks("")]);
    const byId = new Map((ts ?? []).map((x) => [x.id, x]));
    setTagIds(c.members);
    return trackLevel("TAG LIST", c.members.map((id) => byId.get(id)).filter(Boolean) as TrackSummary[]);
  };
  const openPage = async (p: Page) => {
    setMenu(null); setInfo(false);
    if (page === p) { setPage("wave"); return; }   // pressing the screen key again returns to the waveform screen
    setPage(p);
    try {
      if (p === "browse") setStack([await rootBrowse()]);
      else if (p === "playlist") setStack([await playlistRoot()]);
      else if (p === "tag") setStack([await tagLevel()]);
      else if (p === "search") setStack([trackLevel("SEARCH", query ? (await api.listTracks(query)) ?? [] : [])]);
      else if (p === "shortcut" || p === "utility" || p === "filter") setSetCursor(0);
    } catch (e) { fail(e); }
  };
  const runSearch = async (q: string) => { setQuery(q); try { setStack([trackLevel("SEARCH", q ? (await api.listTracks(q)) ?? [] : [])]); } catch (e) { fail(e); } };
  const top = stack[stack.length - 1];
  const shownItems = (lv?: Level) => (lv?.tracks ? (() => { const ts = applyFilter(sortTracks(lv.items.map((i) => i.track!))); return ts.map((x) => ({ label: x.title, right: x.artist ?? "", track: x })); })() : lv?.items ?? []);
  const items = shownItems(top);
  const cur = top ? Math.min(top.cursor, Math.max(0, items.length - 1)) : 0;
  const setCur = (c: number) => setStack((s) => s.map((lv, i) => (i === s.length - 1 ? { ...lv, cursor: Math.max(0, Math.min(items.length - 1, c)) } : lv)));
  const hiTrack = page !== "wave" && items[cur]?.track;
  const openItem = async (it: Item) => {
    if (it.track) {
      setMenu({ title: it.track.title, cursor: 1, items: [["CANCEL", () => setMenu(null)], ["LOAD TO DECK 1", () => loadTo(0, it.track!.id, true)], ["LOAD TO DECK 2", () => loadTo(1, it.track!.id, true)]] });
      return;
    }
    if (it.open) { try { const lv = await it.open(); setStack((s) => [...s, lv]); } catch (e) { fail(e); } }
  };
  const loadTo = async (k: number, id: string, play = false) => {
    setMenu(null);
    if (cfg.loadLock && decks[k]?.playing) { flash(k, "LOAD LOCK — pause the deck first"); return; }
    pend.current.play[k] = play ? id : null;
    try { await api.loadDeck(k, id); } catch (e) { pend.current.play[k] = null; fail(e); }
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
  type Setting = [string, string, () => void];
  const deckSet: Setting[] = [
    ["TIME", cfg.remain ? "REMAIN" : "TIME", () => setCfg((c) => ({ ...c, remain: !c.remain }))],
    ["AUTO CUE", cfg.autoCue ? "ON" : "OFF", () => setCfg((c) => ({ ...c, autoCue: !c.autoCue }))],
    ["LOAD LOCK", cfg.loadLock ? "LOCK" : "UNLOCK", () => setCfg((c) => ({ ...c, loadLock: !c.loadLock }))],
    ["QUANTIZE BEAT VALUE", bt(cfg.qBeat), () => setCfg((c) => ({ ...c, qBeat: cycle([1 / 8, 1 / 4, 1 / 2, 1], c.qBeat) }))],
    ["VINYL SPEED ADJUST DECK 1", ui[0].vsa ? "ON" : "OFF", () => upd(0)({ vsa: !ui[0].vsa })],
    ["VINYL SPEED ADJUST DECK 2", ui[1].vsa ? "ON" : "OFF", () => upd(1)({ vsa: !ui[1].vsa })],
    ["VINYL SPEED ADJUST SPEED", `◀ ${cfg.vsaSpeed} ▶`, () => setCfg((c) => ({ ...c, vsaSpeed: c.vsaSpeed >= 10 ? 1 : c.vsaSpeed + 1 }))],
    ["LCD BRIGHTNESS", String(cfg.lcd), () => setCfg((c) => ({ ...c, lcd: (c.lcd % 5) + 1 }))],
    ["JOG LCD BRIGHTNESS", String(cfg.jogLcd), () => setCfg((c) => ({ ...c, jogLcd: (c.jogLcd % 5) + 1 }))],
  ];
  const mixSet: Setting[] = [
    ["EQUALIZER CURVE", eqIso ? "ISOLATOR" : "EQUALIZER", () => set("eq_profile", 0, eqIso ? 2 : 1)],
    ["QUANTIZE (EFFECT)", cfg.quantFx ? "ON" : "OFF", () => setCfg((c) => ({ ...c, quantFx: !c.quantFx }))],
    ["HEADPHONES MONO SPLIT/STEREO", v("output_mode", 0, 0) === 3 ? "MONO SPLIT" : "STEREO", () => set("output_mode", 0, v("output_mode", 0, 0) === 3 ? 0 : 3)],
    ["CHANNEL FADER CURVE", `CURVE${({ 1: 1, 0: 2, 2: 3 } as Record<number, number>)[v("fader_curve", 0, 0)] ?? 2}`, () => set("fader_curve", 0, ({ 1: 0, 0: 2, 2: 1 } as Record<number, number>)[v("fader_curve", 0, 0)] ?? 0)],
  ];
  // Output attenuators (engine `master_att` / `booth_att` −24…0 dB): MIXER settings 0/−6/−12 dB
  const attSet = (name: string, id: string): Setting => {
    const x = v(id, 0, 0), cur = [0, -6, -12].reduce((b, y) => (Math.abs(y - x) < Math.abs(b - x) ? y : b), 0);
    return [name, `${cur}dB`, () => set(id, 0, cur === 0 ? -6 : cur === -6 ? -12 : 0)];
  };
  const utilSet: Setting[] = [...deckSet,
    ["NEEDLE LOCK", cfg.needleLock ? "LOCK" : "UNLOCK", () => setCfg((c) => ({ ...c, needleLock: !c.needleLock }))],
    ["HOT CUE COLOR", cfg.hcColor ? "ON" : "OFF", () => setCfg((c) => ({ ...c, hcColor: !c.hcColor }))],
    ["PLAY MODE", cfg.playMode, () => setCfg((c) => ({ ...c, playMode: cycle(["CONTINUE", "SINGLE", "REPEAT"], c.playMode) as Cfg["playMode"] }))],
    ["ON AIR DISPLAY", cfg.onAir ? "ON" : "OFF", () => setCfg((c) => ({ ...c, onAir: !c.onAir }))],
    ["VINYL SPEED ADJUST", cfg.vsaMode, () => setCfg((c) => ({ ...c, vsaMode: cycle(["TOUCH&RELEASE", "TOUCH", "RELEASE"], c.vsaMode) as Cfg["vsaMode"] }))],
    ...mixSet, attSet("MASTER ATTENUATOR", "master_att"), attSet("BOOTH MONITOR ATTENUATOR", "booth_att")];
  const filterSet: Setting[] = [
    ["TRACK FILTER", filterOn ? "ON" : "OFF", () => setFilterOn((x) => !x)],
    ["BPM (MASTER DECK ±6 %)", filterCond.bpm ? "✓" : "—", () => setFilterCond((c) => ({ ...c, bpm: !c.bpm }))],
    ["KEY (RELATED TO MASTER DECK)", filterCond.key ? "✓" : "—", () => setFilterCond((c) => ({ ...c, key: !c.key }))],
  ];
  const settings = page === "utility" ? utilSet : page === "filter" ? filterSet : [...deckSet, ...mixSet];

  // ---- grid adjust (Grid Adjust mode on the waveform screen): shifts the active deck's beatgrid as a new grid revision
  type GOp = { op: "shift"; frames: number } | { op: "set_downbeat"; frame: number };
  const gridLog = useRef<GOp[][]>([[], []]);        // inverse operations of this Grid Adjust session, per deck (for RESET)
  useEffect(() => { gridLog.current[0] = []; }, [decks[0]?.asset_id]);
  useEffect(() => { gridLog.current[1] = []; }, [decks[1]?.asset_id]);
  useEffect(() => { if (!grid) gridLog.current = [[], []]; }, [grid]);
  const gridOp = async (op: GOp) => {
    const det = dets[active], id = decks[active]?.asset_id;
    if (!det?.grid || !id) { flash(active, "NO BEATGRID"); return; }
    const bib = det.grid.beat_in_bar, bi = bib.findIndex((x) => x === 0);
    const inverse: GOp = op.op === "shift" ? { op: "shift", frames: -op.frames } : { op: "set_downbeat", frame: det.grid.beats[bi >= 0 ? bi : 0] ?? 0 };
    try { await api.correctGrid(id, det.grid.id, op); gridLog.current[active].push(inverse); rels[active](); } catch (e) { fail(e); }
  };
  // [RESET] (manual p.75: "Touch [RESET] to reset to the original beatgrid"): the inverse operations of this session are applied as new grid revisions.
  const gridReset = async () => {
    const det = dets[active], id = decks[active]?.asset_id, ops = gridLog.current[active].splice(0).reverse();
    if (!det?.grid || !id || !ops.length) { flash(active, "NOTHING TO RESET"); return; }
    let base = det.grid.id;
    try { for (const op of ops) base = (await api.correctGrid(id, base, op)).id; rels[active](); } catch (e) { fail(e); }
  };
  // [SHIFT GRID] (manual p.75: "Applies the settings (Pitch Bend, etc.) adjusted during synchronization"): the beat offset to the sync master.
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
    if (page !== "wave" && top) {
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
    if (page !== "wave" && items[cur]) openItem(items[cur]);
  };
  const onHold = () => {
    if (page === "wave") { setGrid((g) => !g); return; }
    if (page !== "shortcut" && page !== "utility") setJumpMode((j) => !j);
  };
  const back = () => {
    if (menu) { setMenu(null); return; }
    if (info) { setInfo(false); return; }
    if (stack.length > 1 && page !== "wave") { setStack((s) => s.slice(0, -1)); return; }
    setPage("wave");
  };
  const backHold = () => { setMenu(null); if (stack.length > 1) setStack((s) => [{ ...s[0], cursor: 0 }]); };
  const menuKey = () => {
    if (page === "tag") {
      setMenu({ title: "TAGLIST MENU", cursor: 0, items: [["CANCEL", () => setMenu(null)],
        ["REMOVE ALL TRACKS", async () => { setMenu(null); try { const c = await tagCrate(); await api.setCrateMembers(c.id, []); setStack([await tagLevel()]); } catch (e) { fail(e); } }],
        ["CREATE PLAYLIST", async () => { setMenu(null); try { const c = await tagCrate(); const cs = (await api.listCrates()) ?? []; let i = 1; while (cs.some((x) => x.name === `TAG LIST ${String(i).padStart(3, "0")}`)) i++;
          const id = await api.createCrate(`TAG LIST ${String(i).padStart(3, "0")}`); await api.setCrateMembers(id, c.members); notify?.(`Playlist TAG LIST ${String(i).padStart(3, "0")} created`, "ok"); } catch (e) { fail(e); } }]] });
      return;
    }
    if (page !== "wave" && top?.tracks) {
      setMenu({ title: "SORT", cursor: Math.max(0, ["TITLE", "ARTIST", "BPM", "KEY"].indexOf(sortBy) + 1), items: [["CANCEL", () => setMenu(null)],
        ...(["TITLE", "ARTIST", "BPM", "KEY"] as const).map((s) => [s, () => { setSortBy(s); setMenu(null); setCur(0); }] as [string, () => void])] });
    }
  };
  const press = useRef<Record<string, number>>({});
  const hold = (key: string, short: () => void, long: () => void, ms = 800) => ({
    onDown: () => { press.current[key] = Date.now(); },
    onUp: () => { const t0 = press.current[key]; if (!t0) return; delete press.current[key]; (Date.now() - t0 >= ms ? long : short)(); },
  });

  // ---- mixer: SOUND COLOR FX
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

  // ---- mixer: CROSSFADER CURVE (THRU = channels not assigned to the crossfader)
  const thru = v("xf_assign", 0, 1) === 0 && v("xf_assign", 1, 2) === 0;
  const xfCurve = thru ? -1 : v("xf_curve", 0, 0) === 1 ? 1 : 0;
  const pickXf = (x: number) => {
    if (x < 0) { set("xf_assign", 0, 0); set("xf_assign", 1, 0); return; }
    set("xf_assign", 0, 1); set("xf_assign", 1, 2); set("xf_curve", 0, x);
  };
  useEffect(() => { if (!thru) { set("xf_assign", 0, 1); set("xf_assign", 1, 2); } }, []);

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
  const valTxt = (b: number) => (unit === "rev" ? `${Math.round(b * 100)}%` : unit === "pitch" ? `${pct(b) > 0 ? "+" : ""}${pct(b)}` : bt(b));
  // X-PAD (screen): touch engages at that beat value; slide changes it; release turns off and restores
  const [xpad, setXpad] = useState<number | null>(null);
  const padHold = useRef<{ time: number; param: number; wasOn: boolean; keep: boolean } | null>(null);
  const padParam = unit !== "rev";   // REVERB: X-PAD = cut-off frequency of the filter → beat_fx_param (reverb tone, dark … bright)
  const xpadAt = (z: number) => {
    const kk = Math.max(0, Math.min(7, z)); setXpad(kk);
    if (padParam) set("beat_fx_time", 0, unit === "pitch" ? XPAD_PITCH[kk] : XPAD[kk]); else set("beat_fx_param", 0, (kk + 0.5) / 8);
  };
  const xpadDown = (z: number) => { padHold.current = { time: bTime, param: v("beat_fx_param", 0, -1), wasOn: bOn, keep: false }; xpadAt(z); if (!bOn) engage(); };
  const xpadUp = () => {
    const h = padHold.current;
    if (!h) return;
    padHold.current = null; setXpad(null);
    if (h.keep) return;
    if (padParam) set("beat_fx_time", 0, h.time); else set("beat_fx_param", 0, h.param);
    if (!h.wasOn) disengage();
  };
  const onOff = () => { if (padHold.current) { padHold.current.keep = true; set("beat_fx_on", 0, 1); return; } if (bOn) disengage(); else engage(); };
  const chsIdx = Math.max(0, CHS.findIndex((c) => c[1] === bTarget));
  // Beat FX Bank (4 slots, kept across sessions like the unit's memory)
  const [bank, setBank] = useState<(number | null)[]>(() => { try { const b = JSON.parse(localStorage.getItem("rx3.fxbank") ?? "null"); return Array.isArray(b) && b.length === 4 ? b : [null, null, null, null]; } catch { return [null, null, null, null]; } });
  const [bankDel, setBankDel] = useState(false);
  const saveBank = (b: (number | null)[]) => { setBank(b); try { localStorage.setItem("rx3.fxbank", JSON.stringify(b)); } catch { /* */ } };
  const bankTouch = (i: number) => {
    if (bankDel) { if (bank[i] != null) saveBank(bank.map((x, j) => (j === i ? null : x))); setBankDel(false); return; }
    if (bank[i] == null) saveBank(bank.map((x, j) => (j === i ? sIdx : x))); else pickType(bank[i]!);
  };

  const mPeak = t?.master_peak ?? [0, 0];
  const clip = Math.max(...mPeak) >= 0.999;
  const meter = (x: number, peak: number, label: string) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    const th = [15, 12, 9, 6, 3, 0, -3, -6, -9, -15, -24];
    return (
      <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
        {th.map((v0, i) => {
          const on = db >= v0 - 15 - 0.5, col = i === 0 ? ["#ff2030", "#3a0a0e"] : i < 3 ? ["#ff9a2a", "#3a240a"] : i < 6 ? ["#ffd23a", "#3a300a"] : ["#38e04a", "#0c2a10"];
          return <rect key={i} x={X(x - 5)} y={Y(1025 + i * 29.5 - 9)} width={L(10)} height={L(18)} rx={0.3} fill={on ? col[0] : col[1]} />;
        })}
      </g>
    );
  };

  // ---- screen helpers
  const sec = (s: number) => { const tt = Math.max(0, s), m = Math.floor(tt / 60), x = tt - m * 60; return [String(m).padStart(2, "0"), String(Math.floor(x)).padStart(2, "0"), String(Math.floor((x % 1) * 1000)).padStart(3, "0")]; };
  const timerLeft = timer ? timer.min * 60 - (Date.now() - timer.start) / 1000 : 0;
  const onAir = (k: number) => cfg.onAir && !!decks[k]?.playing && v("fader", k, 1) > 0.02 && (t?.decks?.[k]?.peak ?? 0) > 0.001;
  const lcdF: CSSProperties = { filter: `brightness(${0.55 + cfg.lcd * 0.12})` };
  const btn = (on: boolean, extra: CSSProperties = {}): CSSProperties => ({ border: "1px solid #5a5a5a", background: on ? "#d8d8d8" : "#1a1a1a", color: on ? "#111" : "#e8e8e8", padding: "0 10px", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", ...extra });
  const keyName = (det: TrackDetail | null) => det?.summary?.key ?? det?.summary?.camelot ?? "—";
  const barsToCue = (k: number) => {
    const dk = decks[k], det = dets[k];
    if (!dk?.has_track || !det) return "—";
    const sr = det.sample_rate ?? 44100, fpbk = det.grid?.frames_per_beat ?? (dk.bpm ? (sr * 60) / dk.bpm : 0);
    const pts = [...det.cues.map((c) => c.frame), dk.cue_s * sr].filter((x) => x > dk.position_frames + 1);
    if (!pts.length || !fpbk) return "—";
    const beats = (Math.min(...pts) - dk.position_frames) / fpbk;
    return `${String(Math.floor(beats / 4)).padStart(2, "0")}.${Math.floor(beats % 4) + 1}`;
  };
  const padStatus = (k: number) => {
    const m = ui[k].mode;
    const vals = m === "hot" || m === "gate" ? Array.from({ length: 8 }, (_, i) => (dets[k]?.cues.some((c) => c.hotcue_slot === i) ? "ABCDEFGH"[i] : "—"))
      : m === "rfx" ? RFX : (m === "loop" ? LOOP1 : m === "loop2" ? LOOP2 : m === "slip" ? SLIPL : m === "jump" ? JUMP1 : JUMP2).map((b) => `${m.startsWith("jump") ? (b < 0 ? "◀" : "▶") : ""}${bt(b)}`);
    return { name: MODE_NAME[m], vals };
  };
  const zoneOf = (e: React.PointerEvent<HTMLDivElement>) => { const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); return Math.floor(((e.clientX - r.left) / r.width) * 8); };

  const deckPanel = (k: number) => {
    const dk = decks[k], det = dets[k], has = !!dk?.has_track;
    const [mm, ss, ms] = sec(cfg.remain ? (dk?.duration_s ?? 0) - (dk?.position_s ?? 0) : dk?.position_s ?? 0);
    const pitch = dk ? (dk.rate - 1) * 100 : 0;
    const trkNo = dk?.asset_id ? libCache.current.findIndex((x) => x.id === dk.asset_id) + 1 : 0;
    const remainS = (dk?.duration_s ?? 0) - (dk?.position_s ?? 0);
    const m = msg[k];
    const holdT = useRefT[k];
    return (
      <div key={k} onClick={() => setActive(k)} style={{ position: "absolute", left: k ? 650 : 10, top: 582, width: 620, height: 210, border: `2px solid ${active === k ? "#7fb2ff" : "#2a2a2a"}`, background: "#050505", boxSizing: "border-box" }}>
        <div style={{ display: "flex", height: 52, background: "#141414", alignItems: "center" }}>
          <div style={{ width: 92, textAlign: "center", lineHeight: 1 }}>
            <div style={{ fontSize: 14, color: "#ddd" }}>DECK</div>
            <div style={{ fontSize: 30, color: "#fff" }}><span style={{ color: onAir(k) ? "#ff3a2a" : "transparent", fontSize: 22 }}>((</span>{k + 1}<span style={{ color: onAir(k) ? "#ff3a2a" : "transparent", fontSize: 22 }}>))</span></div>
          </div>
          <div style={{ flex: 1, fontSize: 28, color: "#f4f4f4", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingLeft: 10 }}>
            {m ? <span style={{ color: "#ffd24a" }}>{m.text}</span> : loopInfo[k] ? <span style={{ color: ORANGE }}>{loopInfo[k]}</span> : has ? `♪ ${dk?.title ?? ""}` : "No track loaded"}
          </div>
        </div>
        <div style={{ display: "flex", height: 92, padding: "4px 6px 0", gap: 8 }}>
          <div style={{ width: 80, textAlign: "center", lineHeight: 1.15, fontSize: 14, color: "#cfcfcf" }}>
            <div>TRACK</div><div style={{ fontSize: 26, color: "#fff" }}>{trkNo ? String(trkNo).padStart(2, "0") : "--"}</div>
            <div>{cfg.playMode}</div>
            <div style={{ color: ui[k].quant ? (dk?.grid_valid ? "#ff3a2a" : "#777") : "#333" }}>QUANTIZE</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 6 }}>
            <span style={{ border: "1px solid #ff3a2a", color: "#ff3a2a", fontSize: 14, padding: "1px 6px" }} title="HOT CUE AUTO LOAD (hot cues are always loaded in SUBMOTIF)">A.HOT CUE</span>
            <span role="button" onClick={(e) => { e.stopPropagation(); setCfg((c) => ({ ...c, autoCue: !c.autoCue })); }} style={{ border: `1px solid ${cfg.autoCue ? "#fff" : "#444"}`, color: cfg.autoCue ? "#fff" : "#444", fontSize: 14, padding: "1px 6px", cursor: "pointer" }}>AUTO CUE</span>
          </div>
          <div role="button" aria-label={`Deck ${k + 1} time display`} title="Touch: REMAIN / TIME; touch and hold: Auto Cue on/off"
            onPointerDown={(e) => { e.stopPropagation(); holdT.current = Date.now(); }}
            onPointerUp={(e) => { e.stopPropagation(); const t0 = holdT.current; holdT.current = 0; if (!t0) return; if (Date.now() - t0 > 800) setCfg((c) => ({ ...c, autoCue: !c.autoCue })); else setCfg((c) => ({ ...c, remain: !c.remain })); }}
            style={{ cursor: "pointer", lineHeight: 1, minWidth: 210 }}>
            <div style={{ fontSize: 13, color: "#ddd" }}>• <span style={{ color: cfg.remain ? "#fff" : "#666" }}>REMAIN</span> / <span style={{ color: cfg.remain ? "#666" : "#fff" }}>TIME</span></div>
            <div style={{ fontSize: 56, color: cfg.remain && has && remainS < 30 ? "#ff4a3a" : "#fff", fontWeight: 300, letterSpacing: -1 }}>{has ? `${mm}:${ss}` : "--:--"}<span style={{ fontSize: 22 }}>.{has ? ms : "---"}</span></div>
          </div>
          <div style={{ flex: 1, textAlign: "right", lineHeight: 1.1 }}>
            <div style={{ fontSize: 13, color: "#ddd" }}>TEMPO <span style={{ background: "#e83a2a", color: "#fff", padding: "0 4px" }}>{ui[k].range === 100 ? "WIDE" : `${ui[k].range}%`}</span></div>
            <div style={{ fontSize: 30, color: "#fff", fontWeight: 300, marginTop: 8 }}>{`${pitch >= 0 ? "" : "−"}${Math.abs(pitch).toFixed(2)}%`}</div>
          </div>
          <div style={{ width: 98, border: `2px solid ${dk?.is_master ? ORANGE : "#ddd"}`, lineHeight: 1, alignSelf: "flex-start", marginTop: 2 }}>
            <div style={{ display: "flex", fontSize: 13 }}><span style={{ color: "#fff", padding: "1px 4px" }}>BPM</span>{dk?.is_master && <span style={{ background: ORANGE, color: "#000", flex: 1, textAlign: "center" }}>MASTER</span>}</div>
            <div style={{ fontSize: 36, color: dk?.is_master ? ORANGE : "#fff", textAlign: "right", padding: "2px 4px" }}>{dk?.bpm ? (dk.bpm * (dk.rate || 1)).toFixed(1) : "--.-"}</div>
          </div>
        </div>
        <div style={{ padding: "0 8px" }} onClick={(e) => e.stopPropagation()}>
          <Waveform label={`Deck ${k + 1} overall waveform`} placeholder={has ? undefined : " "} wf={det?.waveform ?? null} height={52} resolution={0.6} cues={det?.cues}
            frames={det?.frames ?? undefined} position={dk?.position_frames ?? 0}
            onSeek={(fr) => { if (cfg.needleLock && dk?.playing && !(ui[k].vinyl && false)) { flash(k, "NEEDLE LOCK"); return; } tr(k, { action: "seek", frame: fr }); }} />
          <div style={{ height: 6, background: "#222", position: "relative" }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(100, ((dk?.position_s ?? 0) / Math.max(1, dk?.duration_s ?? 1)) * 100)}%`, background: cfg.remain ? "#222" : "#d8d8d8" }} />
            <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: `${100 - Math.min(100, ((dk?.position_s ?? 0) / Math.max(1, dk?.duration_s ?? 1)) * 100)}%`, background: cfg.remain ? "#d8d8d8" : "#222" }}>
              {cfg.remain && has && remainS < 30 && <span style={{ position: "absolute", inset: 0, background: "#000", animation: `hw-blink-flag ${remainS < 15 ? 0.4 : 0.8}s steps(2,start) infinite` }} />}
            </div>
          </div>
        </div>
      </div>
    );
  };
  const useRefT = [useRef(0), useRef(0)];
  const waveRow = (k: number) => {
    const dk = decks[k], det = dets[k];
    const sr = det?.sample_rate ?? 44100, fpbk = det?.grid?.frames_per_beat ?? (dk?.bpm ? (sr * 60) / dk.bpm : sr / 2);
    const pos = dk?.position_frames ?? 0, span = fpbk * zoom;
    return (
      <div style={{ position: "relative", height: 206 }}>
        <Waveform label={`Deck ${k + 1} enlarged waveform`} placeholder={dk?.has_track ? undefined : " "} wf={det?.waveform ?? null} height={206} resolution={0.6}
          beats={det?.grid?.beats} beatInBar={det?.grid?.beat_in_bar} cues={det?.cues} frames={det?.frames ?? undefined} position={pos} view={[pos - span * 0.25, pos + span * 0.75]} />
        <div style={{ position: "absolute", left: "25%", top: 0, bottom: 0, width: 2, background: "#ff2a2a" }} />
      </div>
    );
  };
  const listView = () => {
    const rows = 11, start = Math.max(0, Math.min(cur - 5, items.length - rows));
    return (
      <div style={{ position: "absolute", left: 10, top: 52, width: 1260, height: 438, background: "#0a0a0a", border: "1px solid #2a2a2a" }}>
        <div style={{ display: "flex", height: 38, alignItems: "center", gap: 14, padding: "0 10px", background: "#161616", fontSize: 20, color: "#ddd" }}>
          <span style={{ background: "#2a5fe0", color: "#fff", padding: "1px 8px" }}>{page === "tag" ? "TAG LIST" : page === "playlist" ? "PLAYLIST" : page === "search" ? "SEARCH" : "BROWSE"}</span>
          <span style={{ color: "#999" }}>{stack.map((s) => s.title).join(" › ")}</span>
          <span style={{ flex: 1 }} />
          {top?.tracks && <span style={{ color: "#999" }}>SORT: {sortBy}</span>}
          {filterOn && <span style={{ color: "#2fe04e" }}>TRACK FILTER</span>}
          {jumpMode && <span style={{ color: ORANGE }}>{top?.tracks && sortBy !== "BPM" ? "ALPHABET JUMP" : "PAGE JUMP"}</span>}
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
                style={{ display: "flex", alignItems: "center", gap: 12, height: 35, padding: "0 10px", fontSize: 21, cursor: "pointer", background: sel ? "#1f6fd6" : idx % 2 ? "#0e0e0e" : "#121212", color: history.some((h) => h.id === tk?.id) ? "#7fe08a" : "#f0f0f0" }}>
                {tk && <span style={{ width: 20, color: "#ffd24a" }}>{tagIds.includes(tk.id) ? "✓" : ""}</span>}
                {tk && <span style={{ width: 46, color: "#aaa" }}>{String(idx + 1).padStart(3, "0")}</span>}
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tk ? "♪ " : "▸ "}{it.label}</span>
                {onDeck.map((k) => <span key={k} style={{ background: colors[k], color: "#000", padding: "0 6px", fontSize: 16 }}>{k + 1}</span>)}
                <span style={{ width: 240, color: "#bbb", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.right}</span>
                {tk && <span style={{ width: 70, textAlign: "right", color: "#ddd" }}>{tk.bpm ? tk.bpm.toFixed(1) : "—"}</span>}
                {tk && <span style={{ width: 54, textAlign: "right", color: masterDet?.summary?.camelot && camRel(tk.camelot, masterDet.summary.camelot) ? "#2fe04e" : "#ddd" }}>{tk.camelot ?? "—"}</span>}
                {sel && tk && <span role="button" onClick={(e) => { e.stopPropagation(); loadTo(active, tk.id); }} style={{ background: "#fff", color: "#000", padding: "0 10px", fontSize: 17 }}>LOAD</span>}
              </div>
            );
          })}
          {!items.length && <div style={{ padding: 20, fontSize: 22, color: "#888" }}>{page === "search" ? "Enter a keyword" : filterOn ? "No tracks match the track filter" : "No items"}</div>}
        </div>
      </div>
    );
  };
  const settingsView = () => (
    <div style={{ position: "absolute", left: 10, top: 52, width: 1260, height: 520, background: "#0a0a0a", border: "1px solid #2a2a2a", overflow: "hidden" }}>
      <div style={{ height: 38, display: "flex", alignItems: "center", padding: "0 12px", background: "#161616", fontSize: 21, color: "#fff" }}>
        {page === "utility" ? "UTILITY" : page === "filter" ? "TRACK FILTER — EDIT" : "SHORTCUT"}<span style={{ flex: 1 }} /><span style={{ fontSize: 15, color: "#888" }}>touch or turn / press the rotary selector</span>
      </div>
      <div style={{ columnCount: 2, columnGap: 16, padding: "6px 12px" }}>
        {settings.slice(Math.max(0, setCursor - 18), Math.max(0, setCursor - 18) + 24).map(([name, val, act], i) => {
          const idx = Math.max(0, setCursor - 18) + i;
          return (
            <div key={name} role="button" aria-label={`${name}: ${val}`} onClick={() => { setSetCursor(idx); act(); }}
              style={{ display: "flex", justifyContent: "space-between", height: 38, alignItems: "center", padding: "0 10px", fontSize: 19, cursor: "pointer", breakInside: "avoid",
                background: idx === setCursor ? "#1f6fd6" : "#141414", color: "#eee", marginBottom: 3 }}>
              <span>{name}</span><span style={{ color: "#ffd24a" }}>{val}</span>
            </div>
          );
        })}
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
      <div style={{ position: "absolute", left: 190, top: 52, width: 892, height: 438, background: "#0b0b0b", border: "1px solid #444", padding: 12, boxSizing: "border-box" }}>
        <div style={{ fontSize: 20, color: "#9ab" }}>DECK {active + 1} — INFO</div>
        {rows.length ? rows.map(([a, b, go2]) => (
          <div key={a} role={go2 ? "button" : undefined} onClick={go2 ?? undefined} style={{ display: "flex", fontSize: 22, height: 44, alignItems: "center", borderBottom: "1px solid #222", cursor: go2 ? "pointer" : "default" }}>
            <span style={{ width: 160, color: "#888" }}>{a}</span><span style={{ color: go2 ? "#7fb2ff" : "#eee" }}>{b}</span>
          </div>)) : <div style={{ fontSize: 22, color: "#888", marginTop: 20 }}>No track loaded</div>}
      </div>
    );
  };

  // ---- the screen
  const ps = [padStatus(0), padStatus(1)];
  const screen = (
    <div style={{ width: 1280, height: 800, transform: `scale(${L(931) / 1280})`, transformOrigin: "0 0", position: "relative", background: "#000", color: "#eee", fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif", ...lcdF }}>
      {/* top bar: countdown timer, Master Rec timer, INFO */}
      <div role="button" aria-label="Countdown timer" title="Countdown timer: touch to set 15/30/45/60/90/120 min (touch again to change, after 120 = off)"
        onClick={() => setTimer((tm) => { const opts = [0, 15, 30, 45, 60, 90, 120]; const nx = opts[(opts.indexOf(tm?.min ?? 0) + 1) % opts.length]; return nx ? { min: nx, start: Date.now() } : null; })}
        style={{ position: "absolute", left: 8, top: 6, width: 632, height: 36, background: "#161616", display: "flex", alignItems: "center", gap: 14, padding: "0 12px", fontSize: 18, cursor: "pointer" }}>
        <span>⏱ REMAIN</span><span style={{ color: timer && timerLeft < 300 ? "#ff3a2a" : "#fff" }}>{timer ? (() => { const s0 = Math.max(0, timerLeft); return `${String(Math.floor(s0 / 3600)).padStart(2, "0")}:${String(Math.floor((s0 % 3600) / 60)).padStart(2, "0")}:${String(Math.floor(s0 % 60)).padStart(2, "0")}`; })() : "00:00:00"}</span>
        <span style={{ flex: 1, height: 3, background: "#333", position: "relative" }}>{timer && <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(0, timerLeft / (timer.min * 60)) * 100}%`, background: timerLeft < 300 ? "#ff3a2a" : "#ddd" }} />}</span>
      </div>
      <div style={{ position: "absolute", left: 1080, top: 12, fontSize: 18, color: "#555" }} title={NA("Master Rec (recording to a USB device)")}>● 00:00:00</div>
      <div role="button" aria-label="Info" onClick={() => setInfo((x) => !x)} style={{ position: "absolute", left: 1185, top: 8, fontSize: 20, cursor: "pointer", color: info ? "#7fb2ff" : "#fff" }}>◀ INFO</div>

      {page === "wave" && <>
        {[0, 1].map((k) => (
          <div key={k} role="button" aria-label={`Deck ${k + 1} information (select active deck)`} onClick={() => setActive(k)}
            style={{ position: "absolute", left: 10, top: k ? 278 : 58, width: 170, height: 204, border: `1px solid ${active === k ? "#bbb" : "#333"}`, background: "#161616", cursor: "pointer" }}>
            <div style={{ fontSize: 16, padding: "4px 10px", color: "#ccc", borderBottom: `3px solid ${active === k ? "#3a8ad8" : "#333"}` }}>DECK {k + 1}</div>
            <div style={{ fontSize: 22, padding: "8px 10px", borderBottom: "1px solid #333" }}>▣ LIBRARY</div>
            <div style={{ fontSize: 24, padding: "8px 10px", borderBottom: "1px solid #333" }}>♭♯ {keyName(dets[k])}</div>
            <div style={{ fontSize: 24, padding: "8px 10px", color: decks[k]?.loop_active ? ORANGE : "#ff8a3a" }}>
              {decks[k]?.loop_active ? `↻ ${bt(Math.round((((decks[k]!.loop_end_s - decks[k]!.loop_start_s) * (dets[k]?.sample_rate ?? 44100)) / (dets[k]?.grid?.frames_per_beat ?? 22050)) * 16) / 16)}` : barsToCue(k)} <span style={{ fontSize: 14 }}>{decks[k]?.loop_active ? "Beats" : "Bars"}</span>
            </div>
          </div>
        ))}
        <div style={{ position: "absolute", left: 190, top: 58, width: 892, height: 430, overflow: "hidden" }}>
          {waveRow(0)}<div style={{ height: 18 }} />{waveRow(1)}
          {grid && <div style={{ position: "absolute", left: 8, top: active ? 232 : 8, background: "#000c", border: "1px solid #ffd24a", padding: "4px 10px", fontSize: 18, color: "#ffd24a", display: "flex", gap: 10, alignItems: "center" }}>
            GRID ADJUST DECK {active + 1} {gridShown ? `${gridShown > 0 ? "+" : ""}${gridShown} fr` : ""}
            <span role="button" onClick={() => gridOp({ op: "shift", frames: -Math.round((dets[active]?.grid?.frames_per_beat ?? 22050) / 2) })} style={btn(false, { fontSize: 16 })}>&lt;1/2</span>
            <span role="button" onClick={() => gridOp({ op: "shift", frames: Math.round((dets[active]?.grid?.frames_per_beat ?? 22050) / 2) })} style={btn(false, { fontSize: 16 })}>1/2&gt;</span>
            <span role="button" onClick={() => { const dk = decks[active]; if (dk) gridOp({ op: "set_downbeat", frame: dk.cue_s * (dets[active]?.sample_rate ?? 44100) }); }} style={btn(false, { fontSize: 16 })}>SNAP GRID(CUE)</span>
            <span role="button" onClick={gridShiftToMaster} style={btn(false, { fontSize: 16 })}>SHIFT GRID</span>
            <span role="button" onClick={gridReset} style={btn(false, { fontSize: 16 })}>RESET</span>
          </div>}
        </div>
        {/* Beat FX panel */}
        <div style={{ position: "absolute", left: 1090, top: 58, width: 180, height: 304, background: "#161616" }}>
          <div style={{ textAlign: "center", fontSize: 15, color: "#ccc", padding: "6px 0" }}>BEAT FX</div>
          <div style={{ margin: "0 10px", background: "#000", textAlign: "center", fontSize: 24, padding: "6px 0", color: bOn ? "#7fd4ff" : "#fff" }}>{fxName}</div>
          <div style={{ textAlign: "center", fontSize: 13, color: "#aaa", marginTop: 6 }}>CH SELECT</div>
          <div style={{ margin: "2px 10px", background: CHS[chsIdx][1] == null ? "#333" : BLUE, textAlign: "center", fontSize: 21, padding: "4px 0", color: "#fff" }}>{CHS[chsIdx][0].replace("CROSS FADER", "CF.")}</div>
          <div style={{ margin: "8px 10px", background: "#000", padding: "6px 10px", textAlign: "right", lineHeight: 1.25 }}>
            <div style={{ fontSize: 28, color: tap ? "#2fe04e" : "#fff" }}>{bpm.toFixed(1)}<span style={{ fontSize: 12 }}> {tap ? "TAP" : "BPM"}</span></div>
            <div style={{ fontSize: 22 }}>{unit === "beat" ? fmtMs(msNow) : valTxt(bTime)}<span style={{ fontSize: 12 }}> {unit === "beat" ? "msec" : "%"}</span></div>
            <div style={{ fontSize: 22 }}>{unit === "beat" ? bt(bTime) : ""}<span style={{ fontSize: 12 }}>{unit === "beat" ? "BEAT" : ""}</span></div>
            <div style={{ fontSize: 13, textAlign: "center", color: cfg.quantFx ? (gridOk ? "#fff" : "#666") : "#222" }}>QUANTIZE</div>
          </div>
        </div>
        <div style={{ position: "absolute", left: 1100, top: 380, display: "flex", gap: 6, alignItems: "center", fontSize: 16 }}>
          <span role="button" onClick={() => setGrid(false)} style={btn(false, { border: `1px solid ${grid ? "#444" : "#3a8ad8"}`, color: grid ? "#888" : "#3a8ad8", background: "none" })}>ZOOM</span>
          <span role="button" onClick={() => setGrid(true)} style={btn(false, { border: `1px solid ${grid ? "#ffd24a" : "#444"}`, color: grid ? "#ffd24a" : "#888", background: "none" })}>GRID</span>
        </div>
        <div style={{ position: "absolute", left: 1092, top: 432, width: 176, height: 48, display: "flex", border: "1px solid #555" }}>
          <span role="button" onClick={() => setTab("status")} style={btn(tab === "status", { flex: 1, fontSize: 16, padding: 0 })}>STATUS</span>
          <span role="button" onClick={() => setTab("fx")} style={btn(tab === "fx", { flex: 1, fontSize: 16, padding: 0 })}>BEAT FX</span>
        </div>
      </>}
      {(page === "browse" || page === "tag" || page === "playlist" || page === "search") && listView()}
      {page === "source" && (
        <div style={{ position: "absolute", left: 10, top: 52, width: 1260, height: 438, background: "#0a0a0a", border: "1px solid #2a2a2a", padding: 20, boxSizing: "border-box", fontSize: 24 }}>
          <div style={{ color: "#aaa", marginBottom: 16 }}>SOURCE</div>
          <div role="button" onClick={() => openPage("browse")} style={{ background: "#1f6fd6", padding: "10px 16px", cursor: "pointer", marginBottom: 10 }}>▣ SUBMOTIF LIBRARY</div>
          {["USB1", "USB2", "rekordbox (LINK)"].map((s) => <div key={s} style={{ background: "#151515", color: "#555", padding: "10px 16px", marginBottom: 10 }} title={NA("USB/SD media and PC links — tracks come from the Library")}>{s} — not available</div>)}
        </div>
      )}
      {(page === "shortcut" || page === "utility" || page === "filter") && settingsView()}
      {info && infoView()}
      {menu && (
        <div role="menu" aria-label={menu.title} style={{ position: "absolute", left: 420, top: 120, width: 440, background: "#111", border: "2px solid #888", zIndex: 3 }}>
          <div style={{ fontSize: 18, padding: "6px 12px", color: "#aaa", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{menu.title}</div>
          {menu.items.map(([lb, act], i) => <div key={lb} role="menuitem" onClick={act} style={{ fontSize: 22, padding: "8px 14px", cursor: "pointer", background: i === menu.cursor ? "#1f6fd6" : "transparent" }}>{lb}</div>)}
        </div>
      )}
      {/* pad status / Beat FX bank + X-PAD */}
      {page !== "shortcut" && page !== "utility" && page !== "filter" && (
        <div style={{ position: "absolute", left: 10, top: 494, width: 1260, height: 80, background: "#151515" }}>
          {tab === "status" || page !== "wave" ? (
            <div style={{ display: "flex", height: "100%" }}>
              {[0, 1].map((k) => (
                <div key={k} style={{ flex: 1, padding: "4px 10px", borderRight: k ? "none" : "1px solid #333" }}>
                  <div style={{ fontSize: 14, color: "#aaa" }}>DECK {k + 1} — PAD MODE <span style={{ color: MODE_COL[ui[k].mode] }}>{ps[k].name}</span>{shift[k] ? <span style={{ color: "#fff" }}> · SHIFT</span> : null}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 3, marginTop: 6 }}>
                    {ps[k].vals.map((x, i) => <span key={i} style={{ fontSize: ui[k].mode === "rfx" ? 11 : 17, textAlign: "center", border: "1px solid #333", padding: "6px 0", whiteSpace: "nowrap", overflow: "hidden", color: x === "—" ? "#555" : "#eee" }}>{x}</span>)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", height: "100%", alignItems: "center", gap: 8, padding: "0 8px" }}>
              <div style={{ width: 600 }}>
                <div style={{ fontSize: 13, color: "#888", textAlign: "center" }}>BEAT FX SELECT</div>
                <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                  {bank.map((b, i) => <span key={i} role="button" aria-label={`Beat FX bank ${i + 1}: ${b == null ? "empty" : SEL[b][1]}`} onClick={() => bankTouch(i)}
                    style={btn(b != null && b === sIdx, { width: 130, height: 38, border: `1px solid ${bankDel && b != null ? "#ff3a2a" : "#666"}`, fontSize: 17 })}>{b == null ? "—" : SEL[b][1]}</span>)}
                  <span role="button" aria-label="Beat FX bank: delete" onClick={() => setBankDel((x) => !x)} style={btn(bankDel, { width: 40, height: 38, fontSize: 18 })}>🗑</span>
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, color: "#888", textAlign: "center" }}>X-PAD</div>
                <div role="slider" aria-label={padParam ? "X-PAD" : "X-PAD (REVERB: filter cut-off)"} aria-valuetext={xpad != null ? (padParam ? `touched ${bt(XPAD[xpad])}` : `cut-off ${xpad + 1}/8`) : "released"} tabIndex={0}
                  style={{ display: "flex", height: 40, marginTop: 4, border: "1px solid #555", touchAction: "none", cursor: "pointer" }}
                  onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ } xpadDown(zoneOf(e)); }}
                  onPointerMove={(e) => { if (padHold.current) xpadAt(zoneOf(e)); }}
                  onPointerUp={xpadUp} onPointerCancel={xpadUp}>
                  {XPAD.map((b, i) => <span key={i} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, borderRight: i < 7 ? "1px solid #333" : "none",
                    background: xpad === i ? "#7a7a7a" : padParam && Math.abs((unit === "pitch" ? XPAD_PITCH[i] : b) - bTime) < 1e-4 ? "#3a3a3a" : "transparent" }}>{unit === "pitch" ? `${pct(XPAD_PITCH[i])}` : unit === "rev" ? (i === 0 ? "LOW" : i === 7 ? "HIGH" : "·") : bt(b)}</span>)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {deckPanel(0)}{deckPanel(1)}
    </div>
  );

  // ---- render
  const live = (c: number) => c < Math.min(2, n);
  const sh = (k: number) => (b: boolean) => setShift((s) => s.map((x, i) => (i === k ? b : x)));
  const sqm = (x0: number, y0: number, x1: number, y1: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x0},${y0}`} x={X(x0)} y={Y(y0)} w={L(x1 - x0)} h={L(y1 - y0)} rx={0.8} label={label} size={2.2} fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  const two = (cx: number, a: string, b: string, size: number) => [<tspan key="a" x={X(cx)} dy={-size * 0.55}>{a}</tspan>, <tspan key="b" x={X(cx)} dy={size * 1.1}>{b}</tspan>];

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      const id = e.dataTransfer.getData("text/submotif-asset");
      if (!id) return;
      const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(), k = e.clientX - r.left < r.width / 2 ? 0 : 1;
      loadTo(k, id);
    }}>
      <Unit w={W} h={H} bg={BG} label="XDJ-RX3 all-in-one DJ system" className="lic-unit">
        {/* ---- screen keys */}
        {([["SOURCE", 1213, "source"], ["BROWSE", 1368, "browse"], ["TAG LIST", 1523, "tag"], ["PLAYLIST", 1678, "playlist"], ["SEARCH", 1833, "search"]] as [string, number, Page][]).map(([lb, cx, p]) =>
          sqm(cx - 66, 98, cx + 66, 137, lb, { size: 2.3, lit: page === p, color: "#d8d8d8", aria: lb, onClick: () => openPage(p) }))}
        {sqm(1922, 98, 2054, 137, "MENU", { size: 2.3, aria: "Menu / utility", lit: page === "utility", color: "#d8d8d8", ...hold("menu", () => (page === "utility" ? setPage("wave") : menuKey()), () => openPage("utility")),
          title: "MENU: menu for the current list (sort / tag list menu); press and hold = UTILITY" })}
        <SScreen x={X(1135)} y={Y(180)} w={L(931)} h={L(582)}>{screen}</SScreen>

        {/* ---- encoder pod */}
        {sqm(2138, 255, 2196, 302, "BACK", { size: 2.0, aria: "Back", ...hold("back", back, backHold), title: "BACK: previous level; press and hold = top level" })}
        {sqm(2210, 255, 2268, 302, two(2239, "TAG TRACK", "/REMOVE", 1.7), { size: 1.7, aria: "Tag track / remove", ...hold("tag",
          () => (page === "wave" ? toggleTag(decks[active]?.asset_id) : page === "tag" ? flash(active, "HOLD TO REMOVE FROM TAG LIST") : hiTrack ? toggleTag(hiTrack.id) : undefined),
          () => (page === "tag" && hiTrack ? toggleTag(hiTrack.id, true) : page === "wave" ? toggleTag(decks[active]?.asset_id) : hiTrack ? toggleTag(hiTrack.id) : undefined)),
          title: "TAG TRACK/REMOVE: add/remove the highlighted (or the active deck's loaded) track to/from the Tag list; on the Tag List screen press and hold removes" })}
        <Encoder cx={X(2203)} cy={Y(416)} r={L(62)} aria="Rotary selector" onTurn={onTurn} onPress={onPress} onHold={onHold} />
        {sqm(2138, 530, 2196, 578, two(2167, "TRACK", "FILTER", 1.7), { size: 1.7, aria: "Track filter / edit", lit: filterOn, color: "#2fe04e", ...hold("filter", () => setFilterOn((x) => !x), () => openPage("filter")),
          title: "TRACK FILTER: narrow the lists to tracks matching the master deck's BPM/key; press and hold = edit the conditions" })}
        {sqm(2210, 530, 2268, 578, two(2239, "SHORT", "CUT", 1.8), { size: 1.8, aria: "Shortcut", lit: page === "shortcut", color: "#d8d8d8", onClick: () => openPage("shortcut") })}
        {[0, 1].map((k) => sqm(k ? 2212 : 2147, 616, k ? 2256 : 2191, 660, String(k + 1), { size: 3, aria: `Load to deck ${k + 1}`, fill: "#0a0a0a", textColor: "#ffffff", onClick: () => loadKey(k),
          title: `LOAD ${k + 1}: load the highlighted track to deck ${k + 1}; press twice = INSTANT DOUBLES` }))}

        {/* ---- MIC section (no microphone input in the app) */}
        <Slide x0={207} y0={568} x1={317} y1={622} labels={["OFF", "ON", "TALK OVER"]} values={[0, 1, 2]} value={0} aria="Mic off/on/talk over" title={NA("microphone input")} lever={34} />
        <Led x0={318} y0={528} x1={326} y1={546} color="#ff2020" off="#3a0a0c" title={`MIC indicator — ${NA("microphone input")}`} />
        {([["Mic EQ low", 465], ["Mic EQ hi", 595], ["Mic 1 level", 722], ["Mic 2 level", 850]] as [string, number][]).map(([a, x]) =>
          <Kn key={a} x={x} y={597} r={31} aria={a} value={0.5} min={0} max={1} def={0.5} {...DEAD("microphone input")} />)}
        {/* ---- USB section */}
        {[2700, 2887].map((cx, i) => <rect key={cx} x={X(cx - 46)} y={Y(500)} width={L(92)} height={L(86)} fill="transparent"><title>{NA(`USB ${i + 1} storage port — tracks come from the Library`)}</title></rect>)}
        {[2700, 2887].map((cx, i) => <Led key={`l${cx}`} x0={cx - 25} y0={601} x1={cx + 25} y1={608} color="#ffffff" off="#2a2a2a" title={`USB ${i + 1} indicator — ${NA("USB storage")}`} />)}
        {[2700, 2887].map((cx, i) => <SPush key={`s${cx}`} cx={X(cx)} cy={Y(663)} r={L(20)} label="" fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} aria={`USB ${i + 1} stop`} {...DEAD("USB storage — tracks come from the Library")} />)}
        <SPush cx={X(3048)} cy={Y(542)} r={L(22)} label="●" size={2.4} fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} textColor="#ff3a3a" aria="Master rec (wake up)" {...DEAD("Master Rec records the master output to a USB device")} />
        <SPush cx={X(3048)} cy={Y(663)} r={L(20)} label="" fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} aria="Track mark" {...DEAD("Master Rec records the master output to a USB device")} />

        {/* ---- decks */}
        {[0, 1].map((k) => (
          <DeckSection key={k} k={k} d={decks[k]} tr={tr} color={colors[k]} detail={dets[k]} reload={rels[k]} ui={ui[k]} upd={upd(k)} cfg={cfg} v={v} set={set} flash={flash}
            shift={shift[k]} setShift={sh(k)} pend={pend} instDoubles={instDoubles} libIds={libIds} duck={duck}
            onLoopInfo={(kk, s) => setLoopInfo((x) => x.map((y, i) => (i === kk ? s : y)))} />
        ))}
        {/* PHONES legend */}
        <Label x={X(250)} y={Y(2031) + 0.8} size={2.0} fill={INK}>PHONES ━</Label>

        {/* ---- mixer: input selectors, AUX */}
        <Slide x0={1220} y0={873} x1={1295} y1={898} labels={["DECK1", "LINE", "PHONO"]} values={[0, 1, 2]} value={0} aria="Channel 1 input selector" title={NA("input selector — channel 1 plays deck 1")} lever={22} />
        <Slide x0={1910} y0={873} x1={1985} y1={898} labels={["DECK2", "LINE", "PHONO"]} values={[0, 1, 2]} value={0} aria="Channel 2 input selector" title={NA("input selector — channel 2 plays deck 2")} lever={22} />
        <Slide x0={1222} y0={988} x1={1295} y1={1013} labels={["OFF", "LINE", "PORTABLE"]} values={[0, 1, 2]} value={0} aria="AUX off/line/portable" title={NA("AUX input")} lever={22} />
        <Led x0={1165} y0={1076} x1={1205} y1={1086} color="#ffd23a" off="#3a300a" title={`AUX signal — ${NA("AUX input")}`} />
        <Kn x={1257} y={1125} r={30} aria="AUX trim" value={0.5} min={0} max={1} def={0.5} {...DEAD("AUX input")} />
        {/* ---- channels */}
        {[0, 1].map((c) => {
          const cx = c ? 1752 : 1450, ok = live(c), off = DEAD("channel not in use");
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              <Kn x={cx} y={887} r={30} aria={`Channel ${c + 1} trim`} value={Math.max(-24, v("trim", c, 0))} min={-24} max={9} def={0} format={(x: number) => (x <= -23.95 ? "−∞ dB (off)" : dbFmt(x))} {...(ok ? { onChange: (x: number) => set("trim", c, x) } : off)} />
              {profile.bands.slice(0, 3).map((b, i) => {
                const floor = b.kill ? -26 : b.min;
                return <Kn key={b.control} x={cx} y={[1000, 1115, 1230][i]} r={30} centre={0} aria={b.control === "eq_lo" ? `Channel ${c + 1} low` : `Channel ${c + 1} ${b.label}`}
                  value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                  format={(x) => (b.kill && x <= floor ? (eqIso ? "−∞ (isolator kill)" : "−26 dB") : dbFmt(x))}
                  {...(ok ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? (eqIso ? -80 : -26) : x) } : off)} />;
              })}
              <Kn x={cx} y={1375} r={42} centre={0} aria={`Channel ${c + 1} color`} value={colorOf(c)} min={-1} max={1} def={0}
                format={(x) => (Math.abs(x) < 0.03 ? "centre (off)" : `${x < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(x) * 100)}`)} {...(ok ? { onChange: (x: number) => turnColor(c, x) } : off)} />
              {meter(c ? 1658 : 1545, ok ? t?.decks?.[c]?.peak ?? 0 : 0, `Channel ${c + 1} level`)}
              <SPush x={X(cx - 44)} y={Y(1458)} w={L(88)} h={L(40)} rx={0.8} label="CUE" size={2.5} fill="#2a1a08" ring={ORANGE} ringWidth={0.8} textColor={ORANGE} color={ORANGE} litText="#2a1400"
                lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`} {...(ok ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
              <SFader x={X(cx) - L(4)} y={Y(1597)} w={L(8)} h={L(193)} aria={`Fader ${c + 1}`} value={faderVal(c)} min={0} max={1} def={1} capw={L(92)} caph={L(38)}
                tickSide="none" capFill="url(#rx3-fcap)" capLine="#1a1a1a" slotFill="#000" format={(x) => `${Math.round(x * 100)}%${ducked[c] != null ? " (Release FX active)" : ""}`}
                onChange={ok ? (x) => moveFader(c, x) : undefined} />
            </g>
          );
        })}
        {/* ---- master */}
        <Kn x={1602} y={887} r={30} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={5} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Led x0={1578} y0={990} x1={1626} y1={1004} on={clip} blink color="#ff2030" off="#3a0a0e" title={`Master clip${clip ? " (blinking)" : ""}`} />
        <Label x={X(1602)} y={Y(997) + 0.6} size={1.6} fill={clip ? "#fff" : "#ff4050"}>CLIP</Label>
        {meter(1595, mPeak[0] ?? 0, "Master level left")}
        {meter(1609, mPeak[1] ?? 0, "Master level right")}
        <SPush x={X(1558)} y={Y(1458)} w={L(88)} h={L(40)} rx={0.8} label="CUE" size={2.5} fill="#2a1a08" ring={ORANGE} ringWidth={0.8} textColor={ORANGE} color={ORANGE} litText="#2a1400"
          lit={v("master_cue", 0, 0) > 0.5} aria="Master cue" onClick={() => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1)} title="Master CUE: monitor the master mix in the headphones" />
        <Slide x0={1550} y0={1665} x1={1655} y1={1718} labels={["THRU", "smooth", "sharp"]} values={[-1, 0, 1]} value={xfCurve} aria="Crossfader curve" lever={30} onPick={pickXf}
          title="CROSSFADER CURVE: THRU (crossfader not used) / gradual / steep" />
        <SFader x={X(1485)} y={Y(1952)} w={L(235)} h={L(12)} horizontal capw={L(50)} caph={L(92)} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0}
          centerDetent tickSide="none" capFill="url(#rx3-xcap)" capLine="#f4f4f4" slotFill="#000"
          format={(x) => `${Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`}${thru ? " (THRU: not used)" : ""}`} onChange={(x) => set("xf_pos", 0, x)} />
        {/* ---- SOUND COLOR FX */}
        {SCFX.map(([nm, id, cx, cy]) => {
          const sel = scOn && fx === id;
          return <SPush key={nm} x={X(cx - 25)} y={Y(cy - 18)} w={L(50)} h={L(36)} rx={0.6} label={nm === "DUB ECHO" ? two(cx, "DUB", "ECHO", 1.5) : nm} size={1.6} fill="#121212" ring="#d0d0d0" ringWidth={0.6}
            textColor="#f0f0f0" color="#f4f4f4" litText="#111" lit={sel} blink={sel} aria={`Sound color FX ${nm}`} onClick={() => pickColorFx(id)}
            title={sel ? `${nm} selected (blinking) — press again to turn SOUND COLOR FX off` : `Select ${nm}`} />;
        })}
        <Kn x={1257} y={1515} r={30} aria="Sound color FX parameter" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />
        {/* ---- HEADPHONES */}
        <SPush x={X(1163)} y={Y(1620)} w={L(40)} h={L(30)} rx={0.6} label="CUE" size={1.7} fill="#2a1a08" ring={ORANGE} ringWidth={0.6} textColor={ORANGE} aria="Cue (link)"
          {...DEAD("touch preview / link cue (manual p.42) — needs a host command that plays a library track on the cue bus; audition() plays only rendered transition previews")} />
        <Kn x={1257} y={1700} r={30} aria="Headphones mixing" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} centre={0.5} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}% master`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Kn x={1257} y={1815} r={30} aria="Headphones level" value={v("cue_db", 0, -10)} min={-60} max={6} def={-10} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        {/* ---- BOOTH */}
        <Kn x={1945} y={990} r={30} aria="Booth monitor level" value={v("booth_db", 0, -60)} min={-60} max={6} def={-60} format={dbFmt} onChange={(x) => set("booth_db", 0, x)} title={`${BOOTH} — level ${dbFmt(v("booth_db", 0, -60))}`} />
        {/* ---- BEAT FX */}
        <SPush x={X(1882)} y={Y(1098)} w={L(56)} h={L(30)} rx={0.6} label="◀" size={2.2} fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" aria="Beat left" onClick={() => step(-1)}
          title={tapHeld ? "BPM −0.1" : "Shorter beat value"} />
        <SPush x={X(1952)} y={Y(1098)} w={L(56)} h={L(30)} rx={0.6} label="▶" size={2.2} fill="url(#rx3-key)" ring="#060606" ringWidth={0.5} textColor="#e6e6e6" aria="Beat right" onClick={() => step(1)}
          title={tapHeld ? "BPM +0.1" : "Longer beat value"} />
        <SPush cx={X(1945)} cy={Y(1195)} r={L(34)} label="TAP" size={2.6} fill="#0c160e" ring={GREEN} ringWidth={1.2} textColor={GREEN} color={GREEN} litText="#002a08" lit={tapHeld} aria="Beat FX tap (auto)"
          onDown={onTap} onUp={() => setTapHeld(false)} title={`TAP (AUTO): tap 3+ times to set the BPM (beat → 1/1); hold + TIME = BPM ±1, hold + BEAT ◀▶ = ±0.1; SHIFT + TAP = AUTO. Now ${tap ? "TAP" : "AUTO"} ${bpm.toFixed(1)} BPM`} />
        <Sel x={1945} y={1318} r={26} angles={SEL_ANG} idx={sIdx} labels={SEL.map((e) => e[1])} aria="Beat FX selector" onPick={pickType} />
        <Sel x={1945} y={1435} r={26} angles={CHS.map((c) => c[2])} idx={chsIdx} labels={CHS.map((c) => (c[1] == null ? `${c[0]} (${NA(`${c[0] === "MIC" ? "microphone" : "AUX"} input`)})` : c[0]))}
          aria="Beat FX channel selector" onPick={(i) => { const b = CHS[i][1]; if (b != null) set("beat_fx_target", 0, b); }} />
        <Kn x={1945} y={1570} r={30} silver={false} pointer={false} aria="Beat FX time" value={timeU} min={0} max={1} def={unit === "beat" ? Math.log(Math.min(hi, Math.max(lo, beatMs)) / lo) / Math.log(hi / lo) : 0.5}
          format={() => (tapHeld ? `${bpm.toFixed(1)} BPM` : unit === "beat" ? `${fmtMs(msNow)} ms` : `${valTxt(bTime)}`)} onChange={onTime} />
        <Kn x={1945} y={1710} r={30} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
          format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
        <SPush cx={X(1945)} cy={Y(1860)} r={L(46)} label="" fill="#2a4a9a" ring="#5a8ae8" ringWidth={1} color="#6aa8ff" lit={bOn} blink={bOn} aria="Beat FX on/off" onClick={onOff}
          title={`Beat FX ${bOn ? "on (blinking)" : "off"} — ${fxName} → ${CHS[chsIdx][0]}`} />
      </Unit>
    </div>
  );
}
