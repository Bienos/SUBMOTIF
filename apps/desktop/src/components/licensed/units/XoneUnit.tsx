// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) replica of the XONE:96 top panel:
// light-grey panel, black legends and section lines, black knurled knobs with printed scales, round push buttons with
// illuminated rings, 3-position lever switches. Geometry measured from the top-down product photo (339 mm wide).
// Bound to the engine where SUBMOTIF has the function (channels 1–4, both VCF filters, crossfader, curves, MASTER 1,
// MONITOR, BOOTH level/EQ/mono/MUTE, POST EQ, SPLIT CUE); everything else is drawn but disabled with the reason, and
// every remaining reason is hardware (stereo channels A/B and returns C/D have no engine channel, external SEND 1/2
// and input selectors, MIDI/USB, MASTER 2 and PHONES 2 second outputs). The meters use the best engine telemetry
// (see the MIX/MONITOR meter block). No manufacturer logo artwork is reproduced.
import { ReactNode, useEffect, useRef, useState } from "react";
import { EqProfile, Telemetry } from "../../../api";
import { SFader, SKnob, SPush, Unit } from "../../rig/Svg";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);
const hzFmt = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`);

// ---------------------------------------------------------------- geometry (mm, panel origin top-left)
const W = 339, H = 393;
const INK = "#141414";
const CH = [133.4, 168.7, 204.0, 239.3];          // channel 1–4 EQ column centre
const AB = [26.6, 61.9];                            // stereo channels A, B
const F = [98.4, 277.4];                            // FILTER 1 / FILTER 2 column
const MC = 314.6;                                   // master column
const EQY = [117.5, 142.9, 168.3, 193.7];           // HI, HI MID, LO MID, LO
const EQ_CTL = ["eq_hi", "eq_himid", "eq_lomid", "eq_lo"];
const EQ_LBL = ["HI", "HI MID", "LO MID", "LOW"];
const RK = 7.0, RS = 5.3;                           // big / small knob body radius
const BTN = { y: [239.2, 262.6, 285.8], on: 348.3 };

// ---------------------------------------------------------------- static artwork helpers (SVG strings)
const f1 = (n: number) => Math.round(n * 100) / 100;
const pt = (x: number, y: number, r: number, deg: number): [number, number] => [f1(x + r * Math.sin((deg * Math.PI) / 180)), f1(y - r * Math.cos((deg * Math.PI) / 180))];
const T = (x: number, y: number, s: number, txt: string, o: { a?: "start" | "middle" | "end"; w?: number; f?: string; rot?: number; ls?: number } = {}) =>
  `<text x="${f1(x)}" y="${f1(y)}" font-size="${s}" font-weight="${o.w ?? 700}" fill="${o.f ?? INK}" text-anchor="${o.a ?? "middle"}"${o.ls != null ? ` letter-spacing="${o.ls}"` : ""}${o.rot ? ` transform="rotate(${o.rot} ${f1(x)} ${f1(y)})"` : ""}>${txt}</text>`;
const Pf = (d: string, c = INK) => `<path d="${d}" fill="${c}"/>`;
const P = (d: string, w = 0.55, c = INK) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const C = (x: number, y: number, r: number, fill: string, extra = "") => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${fill}"${extra}/>`;
const tick = (x: number, y: number, r0: number, r1: number, deg: number, w = 0.45) => { const [a, b] = pt(x, y, r0, deg), [c, d] = pt(x, y, r1, deg); return P(`M${a} ${b}L${c} ${d}`, w); };

/** Knob seat: soft shadow + knurled edge (the knob itself is a live SKnob drawn on top). */
const seat = (x: number, y: number, r: number) => C(x, y + 0.7, r + 0.5, "#000", ` opacity=".22"`) +
  `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r + 0.2)}" fill="#0c0c0c" stroke="#0c0c0c" stroke-width=".9" stroke-dasharray=".45 .4"/>`;

/** Printed scale around a knob. */
function scale(x: number, y: number, r: number, kind: "eq" | "lvl" | "num" | "mw" | "pan", lo = "", hi = "", n = 10) {
  let s = "";
  if (kind === "eq") {
    for (const a of [-90, 45, 90]) s += tick(x, y, r + 0.7, r + 2.6, a);
    for (let a = -132; a <= -96; a += 6) s += tick(x, y, r + 0.7, r + 1.9, a, 0.3);
    for (let a = 96; a <= 132; a += 6) s += tick(x, y, r + 0.7, r + 1.9, a, 0.3);
    s += C(x, y - r - 1.9, 0.75, INK) + P(`M${x} ${f1(y - r - 1.6)}V${f1(y - r - 0.6)}`, 0.5);
  }
  if (kind === "lvl" || kind === "pan") for (const a of kind === "pan" ? [-90, 0, 90] : [-90, 0, 90]) s += tick(x, y, r + 0.7, r + 2.2, a);
  if (kind === "mw") for (const a of [-90, -45, 0, 45, 90]) s += tick(x, y, r + 0.7, r + 2.4, a);
  if (kind === "eq" || kind === "lvl" || kind === "mw" || kind === "pan") {
    const [ax, ay] = pt(x, y, r + 0.7, -140), [bx, by] = pt(x, y, r + 3.4, -148), [cx2, cy2] = pt(x, y, r + 0.7, 140), [dx, dy] = pt(x, y, r + 3.4, 148);
    s += P(`M${ax} ${ay}L${bx} ${by}H${f1(bx - 1.2)}`, 0.45) + P(`M${cx2} ${cy2}L${dx} ${dy}H${f1(dx + 1.2)}`, 0.45);
    if (lo) s += T(bx - 1.5, by + 0.95, 2.8, lo, { a: "end", w: 600 });
    if (hi) s += T(dx + 1.5, dy + 0.95, 2.8, hi, { a: "start", w: 600 });
  }
  if (kind === "num") for (let i = 0; i <= n; i++) {
    const a = -135 + (270 * i) / n, [tx, ty] = pt(x, y, r + 2.3, a);
    s += T(tx, ty + 0.75, 2.2, String(i), { w: 600 });
  }
  return s;
}

/** Big round push button bezel/glow seat (the button itself is a live SPush). */
const btnSeat = (x: number, y: number, R: number) => C(x, y + 0.6, R + 0.3, "#000", ` opacity=".14"`);
/** LED (dot). */
const led = (x: number, y: number, on: string | null, r = 1.75) => C(x, y, r, on ?? "#121212", on ? ` filter="url(#glow)"` : "");
/** Fader end screw. */
const screw = (x: number, y: number, r = 2.9) => C(x, y, r, "url(#x96-screw)", ` stroke="#050505" stroke-width=".3"`);
const box = (x: number, y: number, ch: string) => `<rect x="${x}" y="${y}" width="4.6" height="4.8" rx=".7" fill="none" stroke="${INK}" stroke-width=".5"/>` + T(x + 2.3, y + 3.75, 3.4, ch, { w: 700 });
const tag = (x: number, y: number, txt: string, w: number) => `<rect x="${f1(x)}" y="${f1(y)}" width="${w}" height="3.4" rx=".4" fill="${INK}"/>` + T(x + w / 2, y + 2.7, 2.8, txt, { f: "#e8e8e8", w: 800 });

const DEFS = `<defs>
<linearGradient id="x96-panel" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#c6c6c6"/><stop offset=".5" stop-color="#b9b9b9"/><stop offset="1" stop-color="#c6c6c6"/></linearGradient>
<linearGradient id="x96-shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".07"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".03"/></linearGradient>
<radialGradient id="x96-knob" cx="50%" cy="50%" r="50%" fx="42%" fy="34%"><stop stop-color="#3d3d3d"/><stop offset=".6" stop-color="#232323"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient>
<radialGradient id="x96-cap" cx="50%" cy="50%" r="50%" fx="44%" fy="38%"><stop stop-color="#333"/><stop offset=".85" stop-color="#1c1c1c"/><stop offset="1" stop-color="#2c2c2c"/></radialGradient>
<radialGradient id="x96-btn" cx="50%" cy="50%" r="50%" fx="46%" fy="38%"><stop stop-color="#3a3a3a"/><stop offset=".4" stop-color="#232323"/><stop offset=".63" stop-color="#171717"/><stop offset=".66" stop-color="#030303"/><stop offset="1" stop-color="#070707"/></radialGradient>
<radialGradient id="x96-sbtn" cx="50%" cy="50%" r="50%" fx="42%" fy="36%"><stop stop-color="#3a3a3a"/><stop offset=".7" stop-color="#1c1c1c"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient>
<radialGradient id="x96-screw" cx="50%" cy="50%" r="50%" fx="40%" fy="35%"><stop stop-color="#3a3a3a"/><stop offset=".7" stop-color="#151515"/><stop offset="1" stop-color="#050505"/></radialGradient>
<radialGradient id="x96-chrome" cx="50%" cy="50%" r="50%" fx="40%" fy="35%"><stop stop-color="#ffffff"/><stop offset=".6" stop-color="#cfcfcf"/><stop offset="1" stop-color="#7d7d7d"/></radialGradient>
<linearGradient id="x96-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".18" stop-color="#1e1e1e"/><stop offset=".5" stop-color="#0d0d0d"/><stop offset=".82" stop-color="#1e1e1e"/><stop offset="1" stop-color="#3c3c3c"/></linearGradient>
<linearGradient id="x96-fcapv" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#3a3a3a"/><stop offset=".25" stop-color="#151515"/><stop offset=".75" stop-color="#151515"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="x96-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#5a5a5a"/><stop offset=".3" stop-color="#1a1a1a"/><stop offset=".7" stop-color="#1a1a1a"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
</defs>`;

function artwork(): string {
  let s = DEFS;
  s += `<rect x="0" y="0" width="${W}" height="${H}" rx="2.2" fill="url(#x96-panel)" stroke="#8d8d8d" stroke-width=".5"/>`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" rx="2.2" fill="url(#x96-shade)"/>`;
  s += `<g font-family="Inter, 'Helvetica Neue', Arial, sans-serif">`;
  // panel screws
  for (const [x, y] of [[65.1, 5.6], [273.9, 5.8], [6.1, 75.5], [332.9, 75.5], [6.1, 317.3], [332.9, 317.3], [64.8, 387.2], [273.9, 387.2]]) s += screw(x, y, 2.9);

  // ---- stereo channels A / B
  AB.forEach((c, i) => {
    const L = c - 16.8, ch = "AB"[i];
    s += box(L, 20.2, ch) + P(`M${L} 25V127M${L + 1.6} 132.6Q${L} 132.6 ${L} 134.2V180.8Q${L} 182.4 ${L + 1.6} 182.4M${L} 187V255`);
    s += T(c - 6.4, 19.9, 2.8, "SEND") + T(c - 6.4, 23.6, 2.8, "1") + P(`M${c - 6.4} 25V36.4Q${c - 6.4} 37.9 ${c - 4.9} 37.9H${c - 2.6}`, 0.45);
    s += seat(c + 3.8, 25.7, RS) + scale(c + 3.8, 25.7, RS, "lvl", "∞", "+6");
    s += T(c + 4.4, 39.1, 2.8, "PRE", { a: "start" });
    s += T(c - 6.4, 45.3, 2.8, "SEND") + T(c - 6.4, 49.0, 2.8, "2");
    s += seat(c + 3.8, 51.2, RS) + scale(c + 3.8, 51.2, RS, "lvl", "∞", "+6");
    s += usb(c - 11.8, 72.3) + T(c - 10.9, 78.2, 2.8, i ? "11 - 12" : "9 - 10");
    ["USB 1", `MIC ${ch}`, `RTN ${ch}`, "USB 2"].forEach((l, k) => (s += T(c + 9.8, 69 + k * 4.1, 2.6, l, { a: "start", w: 700 })));
    s += T(c - 9.4, 88.9, 2.8, "PK!", { a: "start" }) + T(c + 8.4, 88.9, 2.9, "GAIN");
    s += seat(c, 96.3, RS) + scale(c, 96.3, RS, "lvl", "∞", "+10");
    s += T(c - 12.4, 111.1, 2.9, "HI", { a: "start" }) + seat(c, 118.6, RK) + scale(c, 118.6, RK, "eq", "∞", "+6");
    // parametric mid
    s += tag(c - 14.1, 134.6, "FREQ", 7.6) + T(c - 1.4, 133.7, 2.6, "650Hz", { w: 600 }) + seat(c, 143.8, RS) + scale(c, 143.8, RS, "pan");
    s += T(c - 12.0, 153.0, 2.6, "190Hz", { w: 600 }) + T(c + 8.2, 153.0, 2.6, "2.75k", { w: 600 });
    s += tag(c - 14.1, 159.6, "MID", 6.6) + seat(c, 169.8, RK) + scale(c, 169.8, RK, "eq", "-24", "+10");
    s += T(c - 12.4, 187.7, 2.9, "LO", { a: "start" }) + seat(c, 194.5, RK) + scale(c, 194.5, RK, "eq", "∞", "+6");
    // filter assign lever + CUE
    s += T(c - 3.4, 213.2, 2.6, "1", { w: 600 }) + T(c + 3.4, 213.2, 2.6, "2", { w: 600 }) + T(c, 218.4, 2.5, "OFF", { w: 600 });
    s += T(c - 8.6, 225.0, 2.9, "CUE") + btnSeat(c + 1.5, 234.3, 8.4);
    // fader + meter
    s += `<rect x="${f1(c + 1.6)}" y="254.6" width="3.2" height="73.4" rx="1.2" fill="#0a0a0a"/>` + screw(c + 3.2, 250.6) + screw(c + 3.2, 331.8);
    for (let k = 0; k < 16; k++) s += P(`M${f1(c - 6.9)} ${f1(259.3 + k * 4.4)}h${k % 5 === 0 ? 3.6 : 2.6}`, 0.5, "#2a2a2a");
    ["+10", "+6", "+3", "0", "-3", "-6", "-10", "-15", "-20"].forEach((l, k) => (s += T(c - 14.1, 263.1 + k * 5.58, 2.1, l, { a: "end", w: 600 })));
    s += T(c - 11.4, 322.2, 4.6, ch, { w: 600 }) + T(c - 5.6, 329.0, 3, "∞", { w: 600 });
  });
  s += T(45.4, 213.4, 2.9, "FILTER");
  s += T(8.7, 157.5, 2.7, "PARAMETRIC EQ", { rot: -90, ls: 0.1 });

  // ---- return channels C / D
  ([[0, 20.2], [1, 92.6]] as const).forEach(([i, y0]) => {
    const ch = "CD"[i], c = 97.2;
    s += box(81, y0, ch) + P(`M81 ${y0 + 4.8}V${y0 + 55}Q81 ${y0 + 57} 83 ${y0 + 57}H90.4`);
    s += T(c, y0 - 0.3, 2.7, "ON/OFF", { w: 700 }) + btnSeat(c, y0 + 10.0, 7.6);
    s += led(85.3, y0 + 21.2, null) + T(88, y0 + 22.1, 2.7, "SIG", { a: "start" }) + T(102.4, y0 + 22.1, 2.9, "LEVEL");
    s += seat(c, y0 + 32.4, RS) + scale(c, y0 + 32.4, RS, "lvl", "∞", "+10");
    s += T(84.2, y0 + 49.0, 2.9, "CUE", { a: "start" }) + btnSeat(98.6, y0 + 57, 8.4);
  });

  // ---- VCF filters 1 / 2 (CRUNCH, RES, type keys, FREQ, ON)
  F.forEach((c, i) => {
    const L = i ? 259.2 : 81;
    s += P(`M${L + 2.4} 169.2H${L + 0.8}Q${L} 169.2 ${L} 170.4V194` + `M${c - 1.8} 198.2H${L + 2.4}Q${L} 198.2 ${L} 200.6V312.4M${L} 322.6V359.6Q${L} 362 ${L + 2.4} 362H${L + 7.6}`);
    s += T(L + 7.0, 170.8, 3.3, "CRUNCH", { a: "start" });
    s += seat(c - 1.8 - i * 0.8, 183.4, 5.0) + scale(c - 1.8 - i * 0.8, 183.4, 5.0, "num");
    s += seat(c - 1.4, 209.8, RK) + scale(c - 1.4, 209.8, RK, "mw", "MILD", "WILD") + T(c + 10.3, 204.1, 2.8, "RES");
    s += T(L + 7.7, 228.6, 2.8, "HPF") + P(`M${L + 5.2} 232.4L${L + 6.6} 230.6H${L + 9.6}`, 0.4);
    s += T(L + 7.7, 252.0, 2.8, "BPF") + P(`M${L + 5.2} 256.4H${L + 6.2}Q${L + 7.6} 250.2 ${L + 9.0} 256.4H${L + 10}`, 0.4);
    s += T(L + 7.7, 275.4, 2.8, "LPF") + P(`M${L + 5.2} 277.6H${L + 8.0}L${L + 9.6} 279.6`, 0.4);
    BTN.y.forEach((y) => (s += btnSeat(c, y, 8.4)));
    s += P(`M${c} 248.5V252.5M${c} 271.9V275.9`, 0.9);
    s += T(L + 7.5, 304.5, 2.8, "FREQ");
    s += seat(c - 1.4, 317.3, RK);
    [0.55, 0.8, 1.1, 1.5, 2.0, 2.5, 3.1].forEach((rr, k) => { const [dx, dy] = pt(c - 1.4, 317.3, 9.0 + rr, -135 + k * 45); s += C(dx, dy, rr, INK); });
    s += btnSeat(c, BTN.on, 8.4) + T(L + 9.6, 363.2, 3.1, i ? "FILTER 2" : "FILTER 1", { a: "start" });
  });

  // ---- main channels 1–4
  CH.forEach((c, i) => {
    const L = c - 18.3;
    s += box(L, 20.2, String(i + 1));
    s += P(`M${L} 25V103.3M${L} 109.6V203.3` + (i === 1 ? `M${L} 210.3V265.2` : `M${L} 227V265.2`));
    s += T(c - 6.9, 19.9, 2.8, "SEND") + T(c - 6.9, 23.6, 2.8, "1") + P(`M${c - 6.9} 25V36.4Q${c - 6.9} 37.9 ${c - 5.4} 37.9H${c - 2.5}`, 0.45);
    s += seat(c + 3.4, 25.7, RS) + scale(c + 3.4, 25.7, RS, "lvl", "∞", "+6");
    s += T(c + 4.4, 39.1, 2.8, "PRE", { a: "start" });
    s += T(c - 6.9, 45.3, 2.8, "SEND") + T(c - 6.9, 49.0, 2.8, "2");
    s += seat(c + 3.4, 51.2, RS) + scale(c + 3.4, 51.2, RS, "lvl", "∞", "+6");
    s += usb(c - 11.0, 73.2) + T(c - 10.4, 79.0, 2.8, `${i * 2 + 1} - ${i * 2 + 2}`);
    ["USB 1", "PH", "LN", "USB 2"].forEach((l, k) => (s += T(c + 8.6, 69.0 + k * 4.1, 2.6, l, { a: "start", w: 700 })));
    s += T(c - 9.4, 88.9, 2.8, "PK!", { a: "start" }) + T(c + 9.0, 88.9, 2.9, "GAIN");
    s += seat(c, 96.3, RS) + scale(c, 96.3, RS, "lvl", "∞", "+10");
    s += T(c - 14.3, 111.1, 2.9, "HI", { a: "start" });
    s += T(c - 14.3, 134.8, 2.9, "HI", { a: "start" }) + T(c - 14.3, 138.4, 2.9, "MID", { a: "start" });
    s += T(c - 14.3, 160.2, 2.9, "LO", { a: "start" }) + T(c - 14.3, 163.8, 2.9, "MID", { a: "start" });
    s += T(c - 14.3, 187.0, 2.9, "LO", { a: "start" });
    EQY.forEach((y, k) => (s += seat(c, y, RK) + scale(c, y, RK, "eq", k === 1 || k === 2 ? "-27" : "∞", k === 1 || k === 2 ? "+10" : "+6")));
    s += T(c - 3.4, 213.0, 2.5, "1", { w: 600 }) + T(c + 3.6, 213.0, 2.5, "2", { w: 600 }) + T(c, 218.0, 2.2, "OFF", { w: 600 });
    s += T(c - 3.4, 223.8, 2.5, "X", { w: 600 }) + T(c + 3.6, 223.8, 2.5, "Y", { w: 600 }) + T(c, 228.8, 2.2, "OFF", { w: 600 });
    s += T(c - 8.3, 235.4, 2.9, "CUE") + btnSeat(c + 1.7, 244.4, 8.4);
    const fx = c + 3.4;
    s += `<rect x="${f1(fx - 1.8)}" y="264.4" width="3.6" height="73.6" rx="1.4" fill="#0a0a0a"/>` + screw(fx, 260.9) + screw(fx, 341.6);
    for (let k = 0; k < 16; k++) s += P(`M${f1(c - 6.6)} ${f1(269.2 + k * 4.33)}h${k === 0 || k === 15 ? 3.8 : 2.8}`, 0.5, "#2a2a2a");
    ["+10", "+6", "+3", "0", "-3", "-6", "-10", "-15", "-20"].forEach((l, k) => (s += T(c - 14.0, 273.6 + k * 5.5, 2.1, l, { a: "end", w: 600 })));
    s += T(c - 11.7, 332.4, 4.6, String(i + 1), { w: 600 }) + T(c - 4.6, 338.8, 3, "∞", { w: 600 });
  });
  for (const x of [150.6, 221.4]) s += T(x, 213.4, 2.7, "FILTER") + T(x, 225.2, 2.7, "XFADER");

  // ---- USB / MIDI block, model label, master meters
  s += T(264.3, 14.5, 2.6, "USB 1", { rot: -90 }) + T(283.7, 14.5, 2.6, "USB 2", { rot: -90 });
  s += Pf("M262.9 9.8L264.3 7.4L265.7 9.8ZM282.3 9.8L283.7 7.4L285.1 9.8Z");
  s += T(274, 23.6, 2.7, "ACTIVE") + P("M264.1 25.8V23.2Q264.1 22.4 264.9 22.4H267.6M280.4 22.4H283 Q283.8 22.4 283.8 23.2V25.8", 0.5);
  s += led(264.1, 28.3, null) + led(283.8, 28.3, null) + usb(272.0, 28.9);
  s += T(274, 35.1, 2.7, "MIDI") + P("M258.6 37.6V35.0Q258.6 34.2 259.4 34.2H269.4M278.6 34.2H288.6Q289.4 34.2 289.4 35.0V37.6", 0.5);
  s += btnSeat(263.8, 42.8, 7.6) + btnSeat(283.8, 42.8, 7.6);
  s += T(275.6, 74.4, 17, ":96", { w: 800, ls: -0.3 });
  ["PK!", "+6", "+3", "0", "-3", "-6", "-10", "-15", "-20", "-25", "-35"].forEach((l, k) => {
    const y = 87.4 + k * 5.55;
    s += T(274, y + 0.75, 2.1, l, { w: 700 }) + P(`M267.5 ${f1(y)}h2.4M278.1 ${f1(y)}h2.4`, 0.4, "#555");
  });
  s += T(264.2, 149.6, 2.6, "L", { w: 700 }) + T(274, 149.6, 2.1, "MIX", { w: 600, f: "#555" }) + T(283.7, 149.6, 2.6, "R", { w: 700 });
  s += T(264.2, 153.6, 2.6, "CUE", { w: 700 }) + T(274, 153.6, 2.1, "SPLIT", { w: 600, f: "#555" }) + T(283.7, 153.6, 2.6, "PRG", { w: 700 });

  // ---- master column
  s += P("M296.2 19.3V199");
  s += T(MC, 19.6, 3, "MASTER 1") + seat(314.4, 28.0, 5.0) + scale(314.4, 28.0, 5.0, "num");
  s += T(MC, 45.0, 3, "MASTER 2") + seat(314.4, 53.4, 5.0) + scale(314.4, 53.4, 5.0, "num");
  s += T(310.6, 68.8, 2.7, "USB") + T(310.6, 72.4, 2.7, "11/12");
  s += T(310.6, 83.6, 2.7, "MST/SEND2") + Pf("M306.6 87.2l.8-1.4l.8 1.4zM309.0 87.2l.8-1.4l.8 1.4z");
  s += T(310.6, 99.6, 2.7, "STEREO/MONO") + Pf("M306.6 103.0l.8-1.4l.8 1.4zM309.0 103.0l.8-1.4l.8 1.4z");
  s += P("M313.8 93.7H325.4Q326.6 93.7 326.6 94.9V136.4M326.6 151.6V191.9Q326.6 193.1 325.4 193.1H318.6");
  s += T(327.6, 144.1, 2.9, "BOOTH", { rot: 90 });
  [["HI", 112.2], ["MID", 131.0], ["LO", 148.6]].forEach(([l, y]) => (s += T(305.6, (y as number) - 6.2, 2.8, l as string) + seat(MC, y as number, 5.6) + scale(MC, y as number, 5.6, "pan", "-8", "+8")));
  s += seat(MC, 173.0, RS) + scale(MC, 173.0, RS, "num");
  s += btnSeat(311.2, 193.2, 7.8) + T(321.2, 198.8, 2.7, "MUTE", { a: "start" });
  // fader curve lever switches
  s += curve(305.0, 206.8, 0) + curve(311.4, 206.8, 1) + curve(318.0, 206.8, 2);
  s += T(311.2, 218.6, 2.7, "CHANNEL FADER");
  s += xcurve(304.6, 220.9, 0) + xcurve(311.4, 220.9, 1) + xcurve(318.2, 220.9, 2);
  s += T(311.2, 231.6, 2.7, "XFADER");
  // monitor
  s += P("M307.6 240.1H325.4Q326.6 240.1 326.6 241.3V280.6M326.6 296.4V337.4Q326.6 338.6 325.4 338.6H321.4M321.4 345.2H325.4Q326.6 345.2 326.6 346.4V357.2Q326.6 358.4 325.4 358.4H310.4");
  s += T(305.2, 245.6, 2.6, "ACTIVE");
  s += T(327.6, 288.6, 2.9, "MONITOR", { rot: 90 });
  s += T(314.6, 252.2, 2.7, "POST", { a: "start" }) + T(314.6, 255.4, 2.7, "EQ", { a: "start" });
  s += T(314.6, 265.4, 2.7, "SPLIT", { a: "start" }) + T(314.6, 268.6, 2.7, "CUE", { a: "start" });
  s += seat(MC, 283.4, RS) + scale(MC, 283.4, RS, "lvl", "CUE", "MST");
  s += seat(MC, 311.4, RS) + scale(MC, 311.4, RS, "num", "", "", 11);
  // headphone sockets
  s += `<polygon points="${[0, 60, 120, 180, 240, 300].map((a) => pt(313.2, 338.6, 7.0, a + 30).join(",")).join(" ")}" fill="url(#x96-chrome)" stroke="#555" stroke-width=".4"/>`;
  s += C(313.2, 338.6, 5.0, "#d9d9d9", ` stroke="#777" stroke-width=".5"`) + C(313.2, 338.6, 3.2, "#050505");
  s += C(307.2, 357.9, 2.6, "url(#x96-chrome)", ` stroke="#666" stroke-width=".4"`) + C(307.2, 357.9, 1.3, "#050505");
  s += phonesIcon(320.4, 352.4);

  // ---- crossfader
  s += screw(156.8, 368.0) + screw(222.4, 368.0) + T(151.0, 370.6, 4, "X", { w: 600 }) + T(228.4, 370.6, 4, "Y", { w: 600 });

  // ---- PHONES 2 (bottom left) and plain model label
  s += T(40.6, 355.4, 11.5, "XONE:96", { w: 800, ls: 0.5 });
  [["MST", 15.6, 379.5], ["1", 15.2, 374.2], ["2", 15.2, 369.2], ["3", 17.0, 364.4], ["4", 20.8, 362.0], ["A", 26.0, 362.0], ["B", 31.2, 364.4], ["C", 33.8, 369.2], ["D", 33.8, 374.2]]
    .forEach(([l, x, y]) => (s += T(x as number, y as number, 2.5, l as string, { w: 700 })));
  s += seat(46.9, 371.4, RS) + scale(46.9, 371.4, RS, "lvl", "", "") + T(41.0, 380.0, 2.6, "CUE") + T(52.8, 380.0, 2.6, "MST");
  s += seat(70.0, 371.4, RS) + scale(70.0, 371.4, RS, "num", "", "", 11);
  s += P("M24.4 380.8V382.2Q24.4 383.2 25.4 383.2H40.6M50.8 383.2H74Q75 383.2 75 382.2V380.8", 0.5);
  s += phonesIcon(45.7, 383.0, 0.7) + T(45.7, 388.2, 2.8, "PHONES 2") + Pf("M44.8 389.6h1.8l-.9 1.4z");
  s += `</g>`;
  return s;
}
function usb(x: number, y: number) {
  return C(x - 2.6, y, 0.55, INK) + P(`M${x - 2.4} ${y}H${x + 2.6}M${x - 0.4} ${y}L${x + 0.6} ${y - 1.1}H${x + 1.6}M${x + 0.2} ${y}L${x + 1.1} ${y + 1.1}H${x + 1.8}`, 0.35) +
    P(`M${x + 2.6} ${y - 0.5}L${x + 3.4} ${y}L${x + 2.6} ${y + 0.5}Z`, 0.3);
}
function phonesIcon(x: number, y: number, k = 1) {
  return P(`M${x - 2.4 * k} ${y + 0.8 * k}V${y}A${2.4 * k} ${2.4 * k} 0 0 1 ${x + 2.4 * k} ${y}V${y + 0.8 * k}`, 0.45) +
    `<rect x="${f1(x - 2.9 * k)}" y="${f1(y + 0.2 * k)}" width="${f1(1.2 * k)}" height="${f1(2.2 * k)}" rx=".3" fill="${INK}"/><rect x="${f1(x + 1.7 * k)}" y="${f1(y + 0.2 * k)}" width="${f1(1.2 * k)}" height="${f1(2.2 * k)}" rx=".3" fill="${INK}"/>`;
}
/** Channel-fader curve icons (constant power / dipped / fast cut). */
function curve(x: number, y: number, k: number) {
  const d = [`M${x - 1.8} ${y + 1.2}L${x + 1.8} ${y - 1.2}`, `M${x - 1.8} ${y + 1.2}Q${x + 1.2} ${y + 1.2} ${x + 1.8} ${y - 1.2}`, `M${x - 1.8} ${y + 1.2}H${x + 0.9}V${y - 1.2}H${x + 1.8}`][k];
  return P(d, 0.4);
}
/** Crossfader curve icons (constant power / transition / fast cut). */
function xcurve(x: number, y: number, k: number) {
  const d = [`M${x - 2} ${y - 1}L${x} ${y + 1}L${x + 2} ${y - 1}M${x - 2} ${y + 1}L${x} ${y - 1}`, `M${x - 2} ${y + 1}V${y - 1}H${x + 2}V${y + 1}M${x - 1} ${y - 1}V${y + 1}M${x + 1} ${y - 1}V${y + 1}`, `M${x - 2} ${y + 1}V${y - 1}H${x + 2}V${y + 1}`][k];
  return P(d, 0.4);
}
const ART = artwork();

// ---------------------------------------------------------------- live control helpers (local light-panel finish)
type KnobP = { x: number; y: number; b?: number; aria: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void; format?: (v: number) => string; floor?: number; title?: string; disabled?: boolean };
/** Black knurled knob with white pointer; `b` = visible body radius. Scale and knurl are printed in the artwork. */
const K = ({ b = RS, ...p }: KnobP) => <SKnob {...p} r={b / 0.73} skirt="transparent" ring="transparent" tick="none" face="url(#x96-knob)" capFill="url(#x96-cap)" capScale={1.26} pointer="#f4f4f4" />;
const DK = ({ x, y, b, aria, why, at = 0.5 }: { x: number; y: number; b?: number; aria: string; why: string; at?: number }) =>
  <K x={x} y={y} b={b} aria={aria} value={at} min={0} max={1} def={0.5} disabled title={NA(why)} />;

const RING = { red: ["#ff5a5a", "#3a0505"], amber: ["#ffd51a", "#6a1a06"], blue: ["#5ec7ff", "#0a2266"], green: ["#2fe02a", "#053a05"] } as const;
/** Big round push button with an illuminated ring (cap stays black, the ring lights). */
function RB({ cx, cy, R = 8.4, lit, hue = "red", aria, onClick, onDown, onUp, title, disabled, inner, innerBlink, children }: { cx: number; cy: number; R?: number; lit?: boolean; hue?: keyof typeof RING; aria: string; onClick?: () => void; onDown?: () => void; onUp?: () => void; title?: string; disabled?: boolean; inner?: string; innerBlink?: boolean; children?: ReactNode }) {
  const [hi, lo] = RING[hue];
  return <>
    <SPush cx={cx} cy={cy} r={R - 0.75} label="" aria={aria} lit={lit} fill="url(#x96-btn)" color="url(#x96-btn)" ring={lit ? hi : "#060606"} ringWidth={1.5}
      onClick={onClick} onDown={onDown} onUp={onUp} title={title} disabled={disabled ?? !(onClick || onDown)} />
    <g style={{ pointerEvents: "none" }}>
      {lit && <circle cx={cx} cy={cy} r={R - 1.75} fill="none" stroke={lo} strokeWidth={0.6} />}
      {lit && <circle cx={cx} cy={cy} r={R - 0.75} fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={0.35} />}
      {inner && <circle cx={cx} cy={cy} r={R * 0.38} fill="none" stroke={inner} strokeWidth={0.9} />}
      {innerBlink && <circle className="x96-blink" cx={cx} cy={cy} r={R * 0.38} fill="none" stroke="#2fe02a" strokeWidth={1.1} filter="url(#glow)" />}
      {children}
    </g>
  </>;
}
/** Small round latching button (PRE, USB 11/12, POST EQ, SPLIT CUE …). */
const SB = ({ cx, cy, lit, aria, onClick, title }: { cx: number; cy: number; lit?: boolean; aria: string; onClick?: () => void; title?: string }) =>
  <SPush cx={cx} cy={cy} r={2.9} label="" aria={aria} lit={lit} fill="url(#x96-sbtn)" color="url(#x96-sbtn)" ring={lit ? "#ffb02e" : "#101010"} ringWidth={lit ? 0.9 : 0.4}
    onClick={onClick} title={title} disabled={!onClick} />;

/** 3-position lever switch (left / centre / right) seen from above; each position is a radio. */
function Lever({ x, y, value, values, names, aria, onPick, title }: { x: number; y: number; value: number; values: [number, number, number]; names: [string, string, string]; aria: string; onPick?: (v: number) => void; title?: string }) {
  const pos = Math.max(0, values.indexOf(value));
  const tx = x + (pos - 1) * 1.9;
  const live = !!onPick;
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live} className={live ? "x96-lever" : "x96-lever dead"}>
      {title && <title>{title}</title>}
      <circle cx={x} cy={y} r={2.6} fill="url(#x96-chrome)" stroke="#3c3c3c" strokeWidth={0.35} />
      <circle cx={x} cy={y} r={1.35} fill="#8a8a8a" stroke="#4a4a4a" strokeWidth={0.25} />
      <path d={`M${x} ${y}L${tx} ${y - (pos === 1 ? 0 : 0.2)}`} stroke="#bdbdbd" strokeWidth={1.1} strokeLinecap="round" />
      <circle cx={tx} cy={y} r={1.05} fill="#fbfbfb" stroke="#666" strokeWidth={0.3} />
      {names.map((nm, k) => (
        <rect key={k} x={x - 5.4 + k * 3.6} y={y - 3.2} width={3.6} height={7.6} fill="transparent" role="radio" aria-checked={pos === k} aria-disabled={!live} aria-label={`${aria}: ${nm}`}
          tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }}
          onClick={live ? () => onPick!(values[k]) : undefined}
          onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(values[k]); } } : undefined} />
      ))}
    </g>
  );
}

/** Chicken-head rotary selector (input select / PHONES 2 source) — always unavailable here. */
const Selector = ({ x, y, rot, aria, why }: { x: number; y: number; rot: number; aria: string; why: string }) => (
  <g className="s-knob dead" role="slider" aria-label={aria} aria-disabled aria-valuetext="not available" tabIndex={-1}>
    <title>{NA(why)}</title>
    <g transform={`rotate(${rot} ${x} ${y})`}>
      <ellipse cx={x + 0.4} cy={y + 0.7} rx={7.2} ry={5.4} fill="#000" opacity={0.22} />
      <path d={`M${x - 6} ${y}C${x - 6} ${y - 4.2} ${x - 2.4} ${y - 5} ${x} ${y - 5}C${x + 4.2} ${y - 5} ${x + 7} ${y - 2} ${x + 7} ${y}C${x + 7} ${y + 2} ${x + 4.2} ${y + 5} ${x} ${y + 5}C${x - 2.4} ${y + 5} ${x - 6} ${y + 4.2} ${x - 6} ${y}Z`}
        fill="url(#x96-knob)" stroke="#060606" strokeWidth={0.5} />
      <path d={`M${x + 1.8} ${y}H${x + 6.0}`} stroke="#e8262a" strokeWidth={1.2} strokeLinecap="round" />
    </g>
  </g>
);

/** LED meter with the printed legend: one dot per LED, lit when the level reaches that LED's threshold (dBFS).
 *  Alignment model: printed 0 = −18 dBFS (0 dBu ↔ −18 dBFS); PK! = −1 dBFS. */
const REF = -18;
function LedMeter({ x, y0, step, th, col, peak, label }: { x: number; y0: number; step: number; th: number[]; col: string[]; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))} style={{ pointerEvents: "none" }}>
      {th.map((t, i) => { const on = db >= t; return <circle key={i} cx={x} cy={y0 + i * step} r={1.75} fill={on ? col[i] : "#111"} filter={on ? "url(#glow)" : undefined} />; })}
    </g>
  );
}
const CH_LEDS = [10, 6, 3, 0, -3, -6, -10, -15, -20];
const CH_TH = CH_LEDS.map((d) => d + REF), CH_COL = CH_LEDS.map((d) => (d >= 6 ? "#ff3b30" : d >= 0 ? "#14b0ff" : "#9cff9f"));
const MS_LEDS = [6, 3, 0, -3, -6, -10, -15, -20, -25, -35];
const MS_TH = [-1, ...MS_LEDS.map((d) => d + REF)], MS_COL = ["#ff3b30", ...MS_LEDS.map((d) => (d >= 6 ? "#ff3b30" : d >= 0 ? "#14b0ff" : "#b4ffbf"))];
const PK_LIN = 10 ** (-1 / 20);
const gain = (db: number) => (db <= -59.5 ? 0 : 10 ** (db / 20));
const LS_LATCH = "submotif.x96.latchingCue", LS_TYPE = "submotif.x96.vcfType";
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, val: string) => { try { localStorage.setItem(k, val); } catch { /* private mode */ } } };
const BOOTH = "Booth output: interface outputs 5/6";
const SEND_WHY = "SEND 1/2 feed external FX hardware via the rear SND 1/2 outputs and USB 9–12 (hardware the app does not have)";

// ---------------------------------------------------------------- the unit
export function XoneUnit({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const band = (ctl: string) => profile.bands.find((b) => b.control === ctl);
  const els: ReactNode[] = [];
  const add = (e: ReactNode) => els.push(e);
  const anyCue = CH.some((_, ch) => ch < n && v("cue", ch, 0) > 0.5);

  // CUE mode: AUTO-CUE (default, selecting a CUE releases the others) or LATCHING-CUE. Toggled like the hardware:
  // hold a filter type key on FILTER 1 and FILTER 2 together for 3 s (MIDI 1/2 blink), then press any channel CUE.
  // The setting persists (the unit stores it at power-off).
  const [latch, setLatch] = useState(() => store.get(LS_LATCH) === "1");
  const [setup, setSetup] = useState(false);
  const held = useRef<[Set<number>, Set<number>]>([new Set(), new Set()]);
  const holdT = useRef<number | null>(null);
  const [splitMix, setSplitMix] = useState(0);   // CUE/MST knob position kept while SPLIT CUE overrides the engine mix (user guide)
  useEffect(() => { if (!setup) return; const id = window.setTimeout(() => setSetup(false), 3000); return () => window.clearTimeout(id); }, [setup]);
  useEffect(() => {
    // a key release lands on whichever element has focus: release keyboard-held type keys globally (and on blur)
    const clear = (e?: KeyboardEvent) => { if (e && e.key !== " " && e.key !== "Enter") return; held.current[0].clear(); held.current[1].clear(); checkHold(); };
    const ku = (e: KeyboardEvent) => clear(e), bl = () => clear();
    window.addEventListener("keyup", ku); window.addEventListener("blur", bl);
    return () => { window.removeEventListener("keyup", ku); window.removeEventListener("blur", bl); if (holdT.current != null) window.clearTimeout(holdT.current); };
  }, []);
  const checkHold = () => {
    const both = held.current[0].size > 0 && held.current[1].size > 0;
    if (both && holdT.current == null) holdT.current = window.setTimeout(() => { holdT.current = null; setSetup(true); }, 3000);
    if (!both && holdT.current != null) { window.clearTimeout(holdT.current); holdT.current = null; }
  };
  const pressCue = (ch: number) => {
    if (setup) { const l = !latch; setLatch(l); store.set(LS_LATCH, l ? "1" : "0"); setSetup(false); return; }
    const on = v("cue", ch, 0) > 0.5;
    if (on) return set("cue", ch, 0);
    if (!latch) CH.forEach((_, o) => { if (o !== ch && o < n && v("cue", o, 0) > 0.5) set("cue", o, 0); });
    set("cue", ch, 1);
  };

  // VCF: the type selection (HPF/BPF/LPF, combinable by pressing together) is remembered independently of FILTER ON.
  const [ftype, setFtype] = useState<[number, number]>(() => {
    const saved = (store.get(LS_TYPE) ?? "4,4").split(",").map(Number);
    return [0, 1].map((f) => v("filter_mode", f, 0) || (saved[f] > 0 && saved[f] < 8 ? saved[f] : 4)) as [number, number];
  });
  const effType = (f: number) => v("filter_mode", f, 0) || ftype[f];
  const setType = (f: number, m: number) => {
    const nt: [number, number] = [...ftype] as [number, number]; nt[f] = m; setFtype(nt); store.set(LS_TYPE, nt.join(","));
    if (v("filter_mode", f, 0) !== 0) set("filter_mode", f, m);
  };
  const pressType = (f: number, bit: number) => { const h = held.current[f]; setType(f, h.size ? effType(f) | bit : bit); h.add(bit); checkHold(); };
  const releaseType = (f: number, bit: number) => { held.current[f].delete(bit); checkHold(); };

  // BOOTH MUTE: the engine has a booth level only, so MUTE parks booth_db at −∞ and restores the set level.
  const [boothMute, setBoothMute] = useState(false);
  const boothLvl = useRef(v("booth_db", 0, 0));
  if (!boothMute) boothLvl.current = v("booth_db", 0, 0);

  // ---- stereo channels A / B: drawn, not mapped to a SUBMOTIF deck
  AB.forEach((c, i) => {
    const ch = "AB"[i], why = `stereo channel ${ch} (SUBMOTIF maps its decks to channels 1–4)`;
    add(<DK key={`s1${ch}`} x={c + 3.8} y={25.7} aria={`Channel ${ch} send 1`} why={SEND_WHY} at={0.15} />);
    add(<SB key={`pre${ch}`} cx={c} cy={37.9} aria={`Channel ${ch} send 1 pre`} title={NA(SEND_WHY)} />);
    add(<DK key={`s2${ch}`} x={c + 3.8} y={51.2} aria={`Channel ${ch} send 2`} why={SEND_WHY} at={0.15} />);
    add(<Selector key={`in${ch}`} x={c + 0.6} y={72.2} rot={24} aria={`Channel ${ch} input select`} why="input source select — SUBMOTIF channels play their decks" />);
    add(<DK key={`g${ch}`} x={c} y={96.3} aria={`Channel ${ch} gain`} why={why} at={0.35} />);
    add(<DK key={`hi${ch}`} x={c} y={118.6} b={RK} aria={`Channel ${ch} HI`} why={why} />);
    add(<DK key={`fq${ch}`} x={c} y={143.8} aria={`Channel ${ch} parametric frequency`} why={`parametric mid on ${why}`} />);
    add(<DK key={`md${ch}`} x={c} y={169.8} b={RK} aria={`Channel ${ch} MID`} why={`parametric mid on ${why}`} />);
    add(<DK key={`lo${ch}`} x={c} y={194.5} b={RK} aria={`Channel ${ch} LO`} why={why} />);
    add(<Lever key={`fa${ch}`} x={c - 1.5} y={212.6} value={0} values={[1, 0, 2]} names={["FILTER 1", "OFF", "FILTER 2"]} aria={`Channel ${ch} filter assign`} title={NA(why)} />);
    add(<RB key={`cue${ch}`} cx={c + 1.5} cy={234.3} aria={`Channel ${ch} cue`} title={NA(why)} disabled />);
    add(<SFader key={`f${ch}`} x={c + 1.6} y={268.7} w={3.2} h={45} capw={12.4} caph={24} aria={`Channel ${ch} fader`} value={0} min={0} max={1} def={0} tickSide="none"
      capFill="url(#x96-fcapv)" capLine="#f2f2f2" slotFill="#0a0a0a" />);
    add(<LedMeter key={`m${ch}`} x={c - 11.8} y0={262.3} step={5.58} th={CH_TH} col={CH_COL} peak={0} label={`Channel ${ch} level`} />);
    add(<circle key={`pk${ch}`} cx={c - 11.8} cy={87.4} r={1.75} fill="#111" />);
  });

  // ---- returns C / D
  (["C", "D"] as const).forEach((ch, i) => {
    const y0 = i ? 92.6 : 20.2, why = `return channel ${ch}: RTN ${ch} input (hardware input the app does not have)`;
    add(<RB key={`on${ch}`} cx={97.2} cy={y0 + 10.0} R={7.6} aria={`Return ${ch} on`} title={NA(why)} disabled inner="#3a3a3a" />);
    add(<DK key={`lv${ch}`} x={97.2} y={y0 + 32.4} aria={`Return ${ch} level`} why={why} at={0.3} />);
    add(<RB key={`rc${ch}`} cx={98.6} cy={y0 + 57} aria={`Return ${ch} cue`} title={NA(why)} disabled />);
  });

  // ---- channels 1–4
  CH.forEach((c, ch) => {
    const live = ch < n, off = NA("channel not in use");
    add(<DK key={`s1${ch}`} x={c + 3.4} y={25.7} aria={`Channel ${ch + 1} send 1`} why={SEND_WHY} at={0.15} />);
    add(<SB key={`pre${ch}`} cx={c + 0.2} cy={37.9} aria={`Channel ${ch + 1} send 1 pre`} title={NA(SEND_WHY)} />);
    add(<DK key={`s2${ch}`} x={c + 3.4} y={51.2} aria={`Channel ${ch + 1} send 2`} why={SEND_WHY} at={0.15} />);
    add(<Selector key={`in${ch}`} x={c + 1.1} y={73.2} rot={24} aria={`Channel ${ch + 1} input select`} why="input select — the channel plays its deck" />);
    const pk = live && (t?.decks?.[ch]?.peak ?? 0) >= PK_LIN;
    add(<circle key={`pk${ch}`} cx={c - 11.6} cy={87.4} r={1.75} fill={pk ? "#ff2a1a" : "#111"} filter={pk ? "url(#glow)" : undefined}><title>{`Channel ${ch + 1} PK! (lights at −1 dBFS post-GAIN/EQ: turn GAIN down)`}</title></circle>);
    add(live
      ? <K key={`g${ch}`} x={c} y={96.3} aria={`Channel ${ch + 1} gain`} value={v("trim", ch, 0)} min={-24} max={10} def={0} format={(x) => (x <= -23.95 ? "−∞" : dbFmt(x))} onChange={(x) => set("trim", ch, x)} title={`GAIN ${dbFmt(v("trim", ch, 0))} (−∞ … +10 dB; fully anticlockwise = off)`} />
      : <K key={`g${ch}`} x={c} y={96.3} aria={`Channel ${ch + 1} gain`} value={0} min={-24} max={10} def={0} disabled title={off} />);
    EQY.forEach((y, k) => {
      const b = band(EQ_CTL[k]), aria = k === 3 ? "Low" : `Channel ${ch + 1} ${EQ_LBL[k]}`;
      if (!b) return add(<DK key={`eq${ch}${k}`} x={c} y={y} b={RK} aria={aria} why="EQ band not in the active EQ profile" />);
      // Printed scale has 0 dB at 12 o'clock: drive the knob in a centred display space (−1 = floor/kill, 0 = 0 dB, +1 = max).
      const floor = b.kill ? -26 : b.min;
      const toD = (x: number) => (x >= 0 ? x / b.max : x / -floor), fromD = (d: number) => (d >= 0 ? d * b.max : -d * floor);
      add(<K key={`eq${ch}${k}`} x={c} y={y} b={RK} aria={aria} value={toD(Math.max(v(b.control, ch, 0), floor))} min={-1} max={1} def={0}
        format={(d) => (b.kill && d <= -0.999 ? "kill" : dbFmt(fromD(d)))}
        {...(live ? { onChange: (d: number) => set(b.control, ch, b.kill && d <= -0.999 ? -80 : fromD(d)) } : { disabled: true, title: off })} />);
    });
    add(<Lever key={`fa${ch}`} x={c - 0.5} y={212.1} value={v("filter_assign", ch, 0)} values={[1, 0, 2]} names={["FILTER 1", "OFF", "FILTER 2"]} aria={`Channel ${ch + 1} filter assign`}
      onPick={live ? (x) => set("filter_assign", ch, x) : undefined} title={live ? "Route to FILTER 1, OFF or FILTER 2" : off} />);
    add(<Lever key={`xa${ch}`} x={c - 0.5} y={222.9} value={v("xf_assign", ch, 0)} values={[1, 0, 2]} names={["X", "THRU", "Y"]} aria={`Channel ${ch + 1} crossfader assign`}
      onPick={live ? (x) => set("xf_assign", ch, x) : undefined} title={live ? "Crossfader side X, OFF (thru) or Y" : off} />);
    const cue = v("cue", ch, 0) > 0.5;
    add(<RB key={`cue${ch}`} cx={c + 1.7} cy={244.4} aria={`Channel ${ch + 1} cue`} lit={live && cue} onClick={live ? () => pressCue(ch) : undefined}
      title={live ? (setup ? "CUE setup: press to toggle AUTO-CUE / LATCHING-CUE" : `CUE (${latch ? "LATCHING-CUE" : "AUTO-CUE"}): pre-fader listen, lights red`) : off} />);
    add(live
      ? <SFader key={`f${ch}`} x={c + 1.6} y={271.2} w={3.6} h={60} capw={20.2} caph={8.2} aria={`Fader ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} format={(x) => `${Math.round(x * 100)}%`}
        onChange={(x) => set("fader", ch, x)} tickSide="none" capFill="url(#x96-fcap)" capLine="#f2f2f2" slotFill="#0a0a0a" />
      : <SFader key={`f${ch}`} x={c + 1.6} y={271.2} w={3.6} h={60} capw={20.2} caph={8.2} aria={`Fader ${ch + 1}`} value={0} min={0} max={1} def={0} tickSide="none" capFill="url(#x96-fcap)" capLine="#f2f2f2" slotFill="#0a0a0a" />);
    add(<LedMeter key={`m${ch}`} x={c - 11.6} y0={272.65} step={5.5} th={CH_TH} col={CH_COL} peak={live ? t?.decks?.[ch]?.peak ?? 0 : 0} label={`Channel ${ch + 1} level`} />);
  });

  // ---- VCF filters 1 / 2
  F.forEach((c, f) => {
    const mask = v("filter_mode", f, 0), crunch = v("filter_crunch", f, 0), type = effType(f), lx = (f ? 259.2 : 81) + 4.3;
    // CRUNCH LED: unlit at 0, brightening to full red at 10.
    add(<g key={`cl${f}`}><circle cx={lx} cy={169.2} r={1.75} fill="#2a1010" />
      {crunch > 0.005 && <circle cx={lx} cy={169.2} r={1.75} fill="#ff1a10" opacity={0.2 + 0.8 * crunch} filter={crunch > 0.5 ? "url(#glow)" : undefined} />}
      <title>{`CRUNCH ${(crunch * 10).toFixed(1)}`}</title></g>);
    add(<K key={`cr${f}`} x={c - 1.8 - f * 0.8} y={183.4} b={5.0} aria={`Filter ${f + 1} crunch`} value={crunch} min={0} max={1} def={0} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_crunch", f, x)} />);
    add(<K key={`rs${f}`} x={c - 1.4} y={209.8} b={RK} aria={`Filter ${f + 1} resonance`} value={v("filter_res", f, 0.2)} min={0} max={1} def={0.2}
      format={(x) => (x < 0.15 ? "MILD" : x > 0.85 ? "WILD" : `${Math.round(x * 100)}%`)} onChange={(x) => set("filter_res", f, x)} />);
    ([["HPF", 4], ["BPF", 2], ["LPF", 1]] as const).forEach(([l, m], k) =>
      add(<RB key={`ft${f}${l}`} cx={c} cy={BTN.y[k]} hue="amber" aria={`Filter ${f + 1} ${l}`} lit={(type & m) !== 0} onDown={() => pressType(f, m)} onUp={() => releaseType(f, m)}
        title={`${l}: press to select (deselects the others); press with another type key held to combine (notch / all-pass)`} />));
    add(<K key={`fq${f}`} x={c - 1.4} y={317.3} b={RK} aria={`Filter ${f + 1} frequency`} value={Math.log10(v("filter_cutoff", f, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3}
      format={(x) => hzFmt(10 ** x)} onChange={(x) => set("filter_cutoff", f, 10 ** x)} />);
    add(<RB key={`fo${f}`} cx={c} cy={BTN.on} hue="blue" aria={`Filter ${f + 1} on`} lit={mask !== 0} onClick={() => set("filter_mode", f, mask ? 0 : type)} title={`FILTER ${f + 1} ON/OFF (lights blue when ON; OFF = signal unaffected)`} />);
  });

  // ---- USB / MIDI and master meters
  ([263.8, 283.8] as const).forEach((x, k) => add(
    <RB key={`midi${k}`} cx={x} cy={42.8} R={7.6} aria={`MIDI ${k + 1}`} title={setup ? "CUE setup mode: press a channel CUE to toggle AUTO-CUE / LATCHING-CUE" : NA("MIDI output to USB 1/2")} disabled inner="#2c2c2c" innerBlink={setup}>
      <text x={x} y={44.1} fontSize={3.6} fontWeight={800} fill="#7fd07c" textAnchor="middle">{k + 1}</text>
    </RB>));
  // MIX/MONITOR meters: LR MIX at pre-MASTER 1 level; CUE level when any CUE is on; SPLIT CUE: L = CUE, R = PRG (both mono).
  // Telemetry (implemented, not fully verified): the engine only exposes the post-master peak, so the pre-MASTER mix level
  // is master_peak divided by the master gain (master_db + master_att; approximation: reads 0 with MASTER at −∞, balance /
  // limiter / mono are not compensated). The CUE level is the engine headphone-bus peak divided by the headphone level
  // while CUE/MST is fully at CUE (then the bus is the stereo cue bus: channel CUEs, beat-FX/send cue, preview); with the
  // CUE/MST knob mixed in it falls back to the sum of the cued channels' own peaks.
  const split = v("output_mode", 0, 0) === 3;
  const mg = gain(v("master_db", 0, 0)) * 10 ** (v("master_att", 0, 0) / 20), cg = gain(v("cue_db", 0, 0));
  const pre = (side: number) => (mg > 0 ? (t?.master_peak?.[side] ?? 0) / mg : 0);
  const cueSum = CH.reduce((a, _, ch) => a + (ch < n && v("cue", ch, 0) > 0.5 ? t?.decks?.[ch]?.peak ?? 0 : 0), 0);
  const cueLvl = (side: number) => (v("cue_mix", 0, 0) < 0.02 && cg > 0 && t?.cue_peak ? t.cue_peak[side] / cg : cueSum);
  const meterL = split ? Math.max(cueLvl(0), cueLvl(1)) : anyCue ? cueLvl(0) : pre(0), meterR = split ? Math.max(pre(0), pre(1)) : anyCue ? cueLvl(1) : pre(1);
  [meterL, meterR].forEach((pk, side) => add(<LedMeter key={`mm${side}`} x={side ? 283.8 : 264.1} y0={87.4} step={5.55} th={MS_TH} col={MS_COL} peak={pk}
    label={side ? "Master level right" : "Master level"} />));

  // ---- master column
  add(<K key="mst1" x={314.4} y={28.0} b={5.0} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />);
  add(<DK key="mst2" x={314.4} y={53.4} b={5.0} aria="Master 2 level" why="second master output MST 2 (¼″ jack output the app does not have)" at={0.8} />);
  add(<SB key="usb1112" cx={310.9} cy={77.5} aria="USB 11/12 source" title={NA("USB audio interface routing (USB 11/12 = MST or SEND 2)")} />);
  const mono = v("booth_mono", 0, 0) > 0.5;
  add(<SB key="mono" cx={310.9} cy={93.7} aria="Booth stereo/mono" lit={mono} onClick={() => set("booth_mono", 0, mono ? 0 : 1)}
    title={`STEREO/MONO: booth output ${mono ? "MONO (L+R summed)" : "STEREO"}; MST, MONITOR and PHONES 2 unaffected — ${BOOTH}`} />);
  ([["HI", 112.2, "booth_eq_hi"], ["MID", 131.0, "booth_eq_mid"], ["LO", 148.6, "booth_eq_lo"]] as const).forEach(([l, y, id]) => {
    // printed −8 / centre / +8 dB (engine booth bands −12 … +10 dB), 0 dB at 12 o'clock
    add(<K key={`b${l}`} x={MC} y={y} b={5.6} aria={`Booth ${l}`} value={Math.max(-8, Math.min(8, v(id, 0, 0)))} min={-8} max={8} def={0} format={dbFmt}
      onChange={(x) => set(id, 0, x)} title={`BOOTH ${l} EQ ${dbFmt(v(id, 0, 0))} — ${BOOTH}`} />);
  });
  add(<K key="blvl" x={MC} y={173.0} aria="Booth level" value={boothLvl.current} min={-60} max={6} def={0} format={dbFmt}
    onChange={(x) => { boothLvl.current = x; if (!boothMute) set("booth_db", 0, x); else set("booth_db", 0, -60); }} title={`BOOTH level ${dbFmt(boothLvl.current)}${boothMute ? " (muted)" : ""} — ${BOOTH}`} />);
  add(<RB key="mute" cx={311.2} cy={193.2} R={7.8} aria="Booth mute" lit={boothMute} hue="red" inner={boothMute ? undefined : "#e6e6e6"}
    onClick={() => { if (boothMute) { setBoothMute(false); set("booth_db", 0, boothLvl.current); } else { boothLvl.current = v("booth_db", 0, 0); setBoothMute(true); set("booth_db", 0, -60); } }}
    title={`BOOTH MUTE (lights red when active; MST and MONITOR unaffected) — ${BOOTH}`} />);
  add(<Lever key="cfc" x={311.2} y={212.4} value={v("fader_curve", 0, 0)} values={[0, 1, 2]} names={["1", "2", "3"]} aria="Channel fader curve" onPick={(x) => set("fader_curve", 0, x)}
    title="CHANNEL FADER curve: constant power / dipped / fast-cut" />);
  add(<Lever key="xfc" x={311.2} y={225.7} value={v("xf_curve", 0, 0)} values={[2, 0, 1]} names={["1", "2", "3"]} aria="Crossfader curve" onPick={(x) => set("xf_curve", 0, x)}
    title="XFADER curve: constant power / transition / fast-cut" />);
  add(<circle key="act" cx={305.2} cy={240.1} r={1.9} fill={anyCue ? "#ff2a1a" : "#3a1414"} stroke="#5a2020" strokeWidth={0.5} filter={anyCue ? "url(#glow)" : undefined}><title>Cue ACTIVE: lights red when one or more CUE is on</title></circle>);
  const postEq = v("cue_pre_eq", 0, 0) < 0.5;
  add(<SB key="posteq" cx={310.9} cy={252.8} aria="Cue post EQ" lit={postEq} onClick={() => set("cue_pre_eq", 0, postEq ? 1 : 0)} title={`POST EQ: channel CUE source is ${postEq ? "post-EQ" : "pre-EQ"}`} />);
  // SPLIT CUE overrides CUE/MST: the engine mix is held at 0 (pure cue bus, cue left / LR MIX right) while split is on and the
  // knob position is restored when it goes off.
  add(<SB key="split" cx={310.9} cy={266.1} aria="Split cue" lit={split} onClick={() => {
    if (split) { set("output_mode", 0, 0); set("cue_mix", 0, splitMix); } else { setSplitMix(v("cue_mix", 0, 0)); set("output_mode", 0, 3); set("cue_mix", 0, 0); }
  }} title="SPLIT CUE: CUE to the left headphone side, LR MIX to the right; overrides CUE/MST" />);
  add(<K key="cmix" x={MC} y={283.4} aria="Cue/master mix" value={split ? splitMix : v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (split ? "SPLIT CUE" : x < 0.02 ? "CUE" : x > 0.98 ? "MST" : `${Math.round(x * 100)}%`)}
    onChange={(x) => (split ? setSplitMix(x) : set("cue_mix", 0, x))}
    title={split ? "CUE/MST mix (overridden while SPLIT CUE is on; the position is kept and applies again when SPLIT CUE goes off)" : undefined} />);
  add(<K key="clvl" x={MC} y={311.4} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />);

  // ---- crossfader
  add(<SFader key="xf" x={161.0} y={366.9} w={57.0} h={2.6} horizontal capw={6.6} caph={20} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
    capFill="url(#x96-xcap)" capLine="#f2f2f2" slotFill="#0a0a0a"
    format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `X ${Math.round(-x * 100)}%` : `Y ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />);

  // ---- PHONES 2
  add(<Selector key="p2src" x={24.8} y={371.4} rot={-60} aria="Phones 2 source" why="second headphone output (PHONES 2)" />);
  add(<DK key="p2mix" x={46.9} y={371.4} aria="Phones 2 cue/master mix" why="second headphone output (PHONES 2)" />);
  add(<DK key="p2lvl" x={70.0} y={371.4} aria="Phones 2 level" why="second headphone output (PHONES 2)" at={0.35} />);

  return (
    <Unit w={W} h={H} bg={ART} label="Mixer" className="lic-unit x96u">
      <style>{".x96u .dead{opacity:.82}.x96u .x96-lever [role=radio]:focus-visible{stroke:#c9fa36;stroke-width:.5}@keyframes x96b{50%{opacity:.1}}.x96u .x96-blink{animation:x96b .3s steps(2,start) infinite}"}</style>
      {els}
    </Unit>
  );
}
