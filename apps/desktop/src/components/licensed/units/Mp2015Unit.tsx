// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale four-channel rotary mixer with a submix strip,
// laid out after the top-panel drawing on the cover of its operator's manual (positions measured in mm on a 300 dpi render;
// 333 mm wide incl. the wooden side cheeks × 355 mm deep, the spec sheet's W × H) and coloured after the official top-view
// product photo: black panel, walnut cheeks, machined aluminium knobs on black knurled bodies, white-grey key caps that
// light blue (SUB), green (FILTER / FX ON / ISO), amber (CUE / SPLIT / DUCK); 16-segment green/amber/red meters.
// Top: 3-band master ISOLATOR (LOW / MID / HIGH + two CROSSOVER knobs + ISO ACTIVE), L/R meter, MAIN, BOOTH.
// Four deck strips: SOURCE + SUB, GAIN, HIGH / MID / LOW, meter, HP / L-H / LP filter switch + FILTER knob + on key, MIX + CUE.
// SUBMIX strip (shared RESONANCE), FX LOOP, SESSION IN / OUT, MIC, PHONES (SPLIT, PAN, LEVEL). No crossfader.
// Behaviour follows the operator's manual (table: scratchpad/behaviour/lic-mp2015.md):
//  · MIX = channel `fader`; GAIN = `trim`; EQ = active profile bands (profile 1: full-kill 3-band isolator).
//  · Channel FILTER = the channel's one-knob `color` filter (type FILTER), shaped by the HP / L-H / LP switch: HP sweeps up
//    from flat (full CCW), LP sweeps down from flat (full CW), L-H is flat at the centre. The key switches it in / out.
//    RESONANCE is shared by all five sweep filters (`color_res` + filter 0 `filter_res`).
//  · SUB routes a deck to the submix: the submix's own EQ, FILTER, MIX and CUE act on every assigned deck. In the engine an
//    assigned deck runs through shared filter 0 (`filter_assign` = 1, the submix FILTER), its EQ bands carry channel + submix
//    gain (cascaded isolators multiply band gains), its fader carries channel MIX × submix MIX (linear law) and its cue is
//    channel CUE or submix CUE. `filter_assign` = 1 is the persistent SUB flag.
//  · ISOLATOR = master_iso_* (+ ISO ACTIVE = master_iso_on); MAIN = master_db; BOOTH = booth_db (outputs 5/6);
//    PHONES: SPLIT = output_mode 3, PAN = cue_mix, LEVEL = cue_db. Multiple CUE keys may be on together.
// Hardware-only parts (source selectors, FX loop, session in/out, mic) and the isolator crossover knobs (the engine's
// master isolator crossovers are fixed) are drawn but disabled with the reason.
import { useReducer, useRef } from "react";
import type { EqProfile } from "../../../api";
import { SKnob, SPush, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 333, H = 355;
const LG = "#f1f1ef", LN = "#7d7d7b", SCL = "#9b9b98";
const f = (n: number) => +n.toFixed(2);
const CX = (c: number) => 44.8 + c * 47.4;   // deck strip knob column (47.4 mm pitch)
const SX = 239.5;                             // submix knob column
const EQY = [150.8, 186.3, 221.9];            // HIGH / MID / LOW rows
const MLEG = ["OL", "+10", "+7", "+5", "+3", "+2", "+1", "0", "-1", "-2", "-3", "-5", "-7", "-10", "-15", "-24"];
const ROMAN = ["I", "II", "III", "IV"];

// ---------- static artwork (panel print) ----------
type TO = { a?: "start" | "middle" | "end"; w?: number; fill?: string; serif?: boolean; ls?: number };
/** Legend centred vertically on y (baseline = y + 0.36·size). */
const tx = (x: number, y: number, s: number, str: string, o: TO = {}) =>
  `<text x="${f(x)}" y="${f(y + s * 0.36)}" font-size="${s}" fill="${o.fill ?? LG}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.serif ? ` font-family="'Times New Roman',Georgia,serif"` : ""}${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${str}</text>`;
const lab = (x: number, y: number, str: string, s = 2.6) => tx(x, y, s * 1.1, str, { w: 800, ls: 0.12 });
const sc = (x: number, y: number, str: string, s = 2.1, a: TO["a"] = "middle") => tx(x, y, s, str, { fill: SCL, w: 600, a });
const line = (d: string, w = 0.4) => `<path d="${d}" fill="none" stroke="${LN}" stroke-width="${w}" stroke-linecap="round"/>`;
const pol = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
/** Scale dots at the given angles (deg clockwise from 12 o'clock). */
const dts = (x: number, y: number, r: number, angs: number[], rr = 0.42) =>
  angs.map((a) => { const [px, py] = pol(x, y, r, a); return `<circle cx="${f(px)}" cy="${f(py)}" r="${rr}" fill="${SCL}"/>`; }).join("");
const tick = (x: number, y: number, r: number) => `<path d="M${f(x)} ${f(y - r - 1)}V${f(y - r + 0.7)}" stroke="${SCL}" stroke-width=".38"/>`;
/** Printed 0 … 10 scale (−140° … +140°). */
const nums = (x: number, y: number, r: number, s = 2.2) =>
  Array.from({ length: 11 }, (_, i) => { const [px, py] = pol(x, y, r, -140 + 28 * i); return tx(px, py, s, String(i), { fill: SCL, w: 600 }); }).join("");
const SIDE = [30, 60, 90, 120, -30, -60, -90, -120];
const RING = [...SIDE, 150, -150];
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.3" fill="#151515" stroke="#3c3c3a" stroke-width=".45"/><circle cx="${x}" cy="${y}" r="1.7" fill="url(#mp15-screw)"/>`
  + `<path d="M${f(x - 1.05)} ${y}h2.1M${x} ${f(y - 1.05)}v2.1" stroke="#0b0b0b" stroke-width=".42"/>`;
/** USB trident, 3.6 mm wide, centred on (x, y). */
const usb = (x: number, y: number) => `<g stroke="${LG}" stroke-width=".36" fill="none"><path d="M${f(x - 1.8)} ${y}H${f(x + 1.4)}M${f(x - 0.7)} ${y}l.7-.8h.8M${f(x - 0.1)} ${y}l.6.7h.6"/>`
  + `<path d="M${f(x + 1.4)} ${f(y - 0.45)}l.5.45-.5.45z" fill="${LG}"/><circle cx="${f(x - 2.05)}" cy="${y}" r=".3" fill="${LG}"/></g>`;
/** Static toggle switch (disabled ones): chrome nut + bat lever up / down. */
const toggleArt = (x: number, y: number, up: boolean) => `<circle cx="${x}" cy="${y}" r="3" fill="url(#mp15-nut)" stroke="#111" stroke-width=".35"/><circle cx="${x}" cy="${y}" r="1.7" fill="#2a2a2a"/>`
  + `<path d="M${x} ${y}V${f(y + (up ? -2.3 : 2.3))}" stroke="url(#mp15-bat)" stroke-width="1.5" stroke-linecap="round"/><circle cx="${x}" cy="${f(y + (up ? -2.4 : 2.4))}" r="1.05" fill="#e2e2e0" stroke="#666" stroke-width=".2"/>`;
const ledOff = (x: number, y: number) => `<rect x="${f(x - 2.45)}" y="${f(y - 1.15)}" width="4.9" height="2.3" rx=".35" fill="#363636" stroke="#0d0d0d" stroke-width=".3"/><path d="M${f(x - 2.1)} ${f(y - 0.75)}h4.2" stroke="#4c4c4c" stroke-width=".3"/>`;
/** Little X of the crossover curves (low-pass falling, high-pass rising) above a CROSSOVER knob. */
const xcurves = (x: number) => line(`M${f(x - 10)} 10.3C${f(x - 4.3)} 10.3 ${f(x + 0.7)} 22 ${f(x + 7.2)} 30.5M${f(x - 7.5)} 30.5C${f(x - 1.3)} 22 ${f(x + 3.7)} 10.3 ${f(x + 10)} 10.3`);

const DEFS = `<defs>
<linearGradient id="mp15-panel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#232323"/><stop offset=".55" stop-color="#1e1e1e"/><stop offset="1" stop-color="#191919"/></linearGradient>
<linearGradient id="mp15-wood" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#5c290d"/><stop offset=".2" stop-color="#6c3012"/><stop offset=".75" stop-color="#6a2f10"/><stop offset="1" stop-color="#55250b"/></linearGradient>
<radialGradient id="mp15-cap" cx="42%" cy="36%" r="70%"><stop stop-color="#f3f3f2"/><stop offset=".45" stop-color="#cfcfce"/><stop offset=".85" stop-color="#9c9c9b"/><stop offset="1" stop-color="#7b7b7a"/></radialGradient>
<radialGradient id="mp15-knurl" cx="50%" cy="50%" r="50%"><stop offset=".8" stop-color="#2a2a2a"/><stop offset=".93" stop-color="#151515"/><stop offset="1" stop-color="#050505"/></radialGradient>
<linearGradient id="mp15-key" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0f0ee"/><stop offset=".55" stop-color="#d2d2d0"/><stop offset="1" stop-color="#a9a9a7"/></linearGradient>
<radialGradient id="mp15-nut" cx="40%" cy="35%" r="70%"><stop stop-color="#9a9a98"/><stop offset=".55" stop-color="#4a4a48"/><stop offset="1" stop-color="#1c1c1b"/></radialGradient>
<linearGradient id="mp15-bat" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8d8d8b"/><stop offset=".5" stop-color="#f4f4f2"/><stop offset="1" stop-color="#8d8d8b"/></linearGradient>
<radialGradient id="mp15-screw" cx="40%" cy="35%" r="70%"><stop stop-color="#4a4a48"/><stop offset="1" stop-color="#171716"/></radialGradient>
<radialGradient id="mp15-jack" cx="40%" cy="35%" r="70%"><stop stop-color="#efefed"/><stop offset=".6" stop-color="#aaaaa8"/><stop offset="1" stop-color="#666664"/></radialGradient>
</defs>`;

function stripArt(x: number, n: string | null) {
  let s = "";
  // EQ: HIGH / MID / LOW, OFF … +6, unity tick at the top
  (["HIGH", "MID", "LOW"]).forEach((t, i) => {
    const y = EQY[i];
    s += tick(x, y, 11.3) + dts(x, y, 12.5, SIDE) + sc(x - 7.6, y + 10.7, "OFF") + sc(x + 7.2, y + 10.7, "+6") + lab(x, y + 13.8, t, 2.8);
  });
  // meter LEDs and legends
  MLEG.forEach((m, i) => { const y = 150.7 + i * 5.08; s += ledOff(x + 17.8, y) + sc(x + 25.9, y, m, 2.1, "end"); });
  // filter type switch legends, link line, scale, FILTER legend and its line to the key
  const tx0 = x - 16.7;
  s += ["HP", "L-H", "LP"].map((t, i) => lab(x - 23.4, 244.6 + i * 5.15, t, 2.5)).join("");
  s += line(`M${f(tx0 + 3.2)} 249.9H${f(x - 1.6)}Q${x} 249.9 ${x} 251.5V255.6`);
  s += dts(x, 266.2, 12.3, RING) + line(`M${x} 275.6V280.7`) + lab(x, 283.7, "FILTER") + line(`M${f(x + 6.6)} 283.7H${f(x + 14.6)}`);
  // MIX
  s += nums(x, 311.8, 14.6, 2.3) + lab(x, 329.3, "MIX") + line(`M${f(x + 4.6)} 329.3H${f(x + 14.6)}`) + lab(x + 20.3, 337, "CUE", 2.5);
  if (n) s += tx(x, 342.4, 4.4, n, { serif: true, w: 800 });
  return s;
}

function panelArt() {
  let s = DEFS + `<g style="user-select:none;pointer-events:none">`;
  // wooden side cheeks and the black top plate
  s += `<rect x="0" y="0" width="12.8" height="${H}" fill="url(#mp15-wood)"/><rect x="320.2" y="0" width="12.8" height="${H}" fill="url(#mp15-wood)"/>`;
  s += `<g stroke="#3d1a05" stroke-width=".3" fill="none" opacity=".35">${[2.2, 4.6, 7.1, 9.8, 322.6, 325.4, 328.1, 330.7].map((x, i) =>
    `<path d="M${x} 0C${f(x + 0.9)} 60 ${f(x - 0.8)} 120 ${f(x + 0.5)} 180S${f(x - 0.6)} 300 ${f(x + (i % 2 ? 0.4 : -0.4))} 355"/>`).join("")}</g>`;
  s += `<rect x="12.8" y="0" width="307.4" height="${H}" fill="url(#mp15-panel)" stroke="#0c0c0c" stroke-width=".5"/>`;
  s += [[48.4, 4.9], [163.5, 4.9], [279, 4.9], [18.2, 75.8], [65, 72], [207.5, 72], [314.4, 75.8], [82.6, 168.1], [231.4, 168.1], [18.2, 190], [314.4, 190],
    [18.4, 304.7], [65, 307.7], [259.5, 307.7], [314.4, 304.5], [48.4, 347.8], [163.5, 347.8], [279, 347.8]].map(([x, y]) => screw(x, y)).join("");
  // section lines: isolator box running into the main-meter box, FX loop, session, mic, submix rules
  s += line(`M23 52.5V12.8Q23 10.3 25.5 10.3H70.3M90.3 10.3H141.4M161.4 10.3H228.6M261 10.3H306.8Q309.3 10.3 309.3 12.8V93.2Q309.3 95.7 306.8 95.7H236.2`);
  s += line(`M23 52.5Q23 55 25.5 55H217.1Q219.6 55 219.6 57.5V93.2Q219.6 95.7 222.1 95.7H224.4`);
  s += xcurves(80.3) + xcurves(151.4);
  s += line(`M219.6 109.5V128.9Q219.6 131.4 222.1 131.4H266.5Q269 131.4 269 128.9V109.5`);
  s += line(`M281.3 97.6H277.5Q275 97.6 275 100.1V128.9Q275 131.4 277.5 131.4H279.6`);
  s += line(`M269 145.3V164.9Q269 167.4 271.5 167.4H306.8Q309.3 167.4 309.3 164.9V160.5`);
  s += line(`M269 180V236.1Q269 238.6 271.5 238.6H306.8Q309.3 238.6 309.3 236.1V231.5`);
  s += line(`M219.6 145V240.8M219.6 258.6V351.6M268.7 260.8V349.2M309.6 252V349.2`);
  // ISOLATOR
  ([[44.9, "LOW"], [115.9, "MID"], [187.0, "HIGH"]] as [number, string][]).forEach(([x, t]) => {
    s += dts(x, 27.9, 15.6, SIDE) + sc(x, 12.4, "0 dB", 2.2) + tx(x - 7.9, 40.4, 3.2, "∞", { fill: SCL, w: 600 }) + sc(x + 8.1, 40.4, "+10", 2.2) + lab(x, 45.5, t, 3.3);
  });
  s += sc(80.3, 29.3, "225", 2) + sc(69.3, 36.5, "135", 2) + sc(91.4, 36.5, "380", 2) + sc(73.8, 47.4, "80", 2) + sc(86.6, 47.4, "640", 2) + lab(80.3, 51.6, "CROSSOVER", 2);
  s += sc(151.4, 29.3, "2.8k", 2) + sc(140.3, 36.5, "1.7k", 2) + sc(163, 36.5, "4.75k", 2) + sc(144.4, 47.4, "1.0k", 2) + sc(158.4, 47.4, "8.0k", 2) + lab(151.4, 51.6, "CROSSOVER", 2);
  s += lab(212.4, 31.6, "ISO", 3) + lab(212.4, 46.6, "ACTIVE", 2.4);
  // main meter, MAIN, BOOTH
  s += lab(235.6, 7.8, "LEFT", 2.4) + lab(252.8, 7.8, "RIGHT", 2.4);
  MLEG.forEach((m, i) => { const y = 13.7 + i * 5.07; s += ledOff(235.1, y) + ledOff(252.5, y) + sc(243.8, y, m, 2.1); });
  s += nums(284.3, 27.9, 15.4, 2.3) + lab(284.3, 45.4, "MAIN", 3.2) + nums(284.3, 67.2, 13, 2.2) + lab(284.3, 81.3, "BOOTH", 2.8);
  // FX LOOP
  s += lab(230, 95.7, "MAIN", 2.6) + toggleArt(230.2, 103.7, true) + lab(230.2, 111.3, "SUB", 2.5) + lab(244, 103.7, "FX LOOP", 2.6) + lab(257.3, 111.3, "FX ON", 2.5);
  s += dts(244, 119.2, 9.3, [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150]) + tick(244, 119.2, 7.6) + sc(237.5, 127.8, "DRY") + sc(250.5, 127.8, "WET");
  // SESSION IN / OUT
  s += toggleArt(274.8, 103.7, true) + usb(284.3, 103.7) + lab(291.6, 103.7, "AUX", 2.5) + lab(303.3, 111.3, "SUB", 2.5);
  s += nums(289.4, 119.2, 10.8, 2) + lab(289.4, 131.4, "SESSION IN", 2.6) + nums(289.4, 150.9, 10.8, 2) + lab(289.4, 163.2, "SESSION OUT", 2.6);
  // MIC
  s += lab(289.4, 174, "MIC", 3) + toggleArt(274.8, 174.3, true) + lab(274.8, 182.3, "OFF", 2.5) + lab(303.3, 182.3, "DUCK", 2.5);
  s += nums(289.4, 191.4, 10.8, 2) + lab(289.4, 203.7, "GAIN", 2.6);
  s += tick(289.4, 220.6, 8) + dts(289.4, 220.6, 9.3, [-120, -90, -60, -30, 30, 60, 90, 120]) + sc(281, 229.2, "BASS") + sc(299.3, 229.2, "TREBLE") + lab(289.4, 233, "TONE", 2.6);
  // PHONES
  s += lab(303.3, 253.4, "SPLIT", 2.5) + dts(289.4, 261.1, 9.3, [-120, -90, -60, -30, 0, 30, 60, 90, 120]) + sc(281.8, 269.7, "CUE") + sc(296.8, 269.7, "MIX") + lab(289.4, 273.4, "PAN", 2.6);
  s += nums(289.5, 296.6, 12.7, 2.3) + lab(289.5, 310.3, "LEVEL", 2.6) + lab(289.3, 343.4, "PHONES", 2.9);
  s += `<path d="M${[0, 60, 120, 180, 240, 300].map((a) => pol(286.5, 330.6, 7.1, a + 30).map(f).join(" ")).join("L")}Z" fill="url(#mp15-jack)" stroke="#3a3a38" stroke-width=".35"/>`
    + `<circle cx="286.5" cy="330.6" r="5" fill="none" stroke="#e8e8e6" stroke-width=".6"/><circle cx="286.5" cy="330.6" r="3.6" fill="#0b0b0b" stroke="#555" stroke-width=".4"/>`;
  // deck strips: source + SUB legends, GAIN scale
  for (let c = 0; c < 4; c++) {
    const x = CX(c);
    s += lab(x - 7.3, 63.8, `PH/CD ${c + 1}`, 2.3) + lab(x + 5.6, 63.8, "AUX", 2.3);
    s += usb(x - 13.6, 68) + lab(x - 9.3, 68, `${c + 1}A`, 2.3) + usb(x + 8.4, 68) + lab(x + 12.7, 68, `${c + 1}B`, 2.3);
    s += dts(x, 76.1, 9.8, [-22, 22], 0.38) + lab(x, 87.3, "SOURCE", 2.6) + tx(x, 95.4, 4.4, ROMAN[c], { serif: true, w: 800 }) + lab(x + 20.3, 92.6, "SUB", 2.5);
    s += nums(x, 114.1, 12, 2.3) + lab(x, 127.8, "GAIN", 2.6);
    s += stripArt(x, ROMAN[c]);
  }
  // SUBMIX strip and the shared RESONANCE
  s += stripArt(SX, null) + lab(SX, 343.4, "SUBMIX", 2.9);
  s += dts(257.4, 243.3, 9, RING) + sc(249.6, 252.2, "LOW", 2) + sc(265.4, 252.2, "HIGH", 2) + lab(257.4, 255.9, "RESONANCE", 2.5);
  return s + "</g>";
}
const BG = panelArt();

// ---------- tapers ----------
/** Piecewise taper between printed scale points: knob position p∈[0,1] ↔ engine value (log segments for Hz). */
function taper(ps: number[], vs: number[], log = false) {
  const g = (v: number) => (log ? Math.log10(v) : v), ig = (y: number) => (log ? 10 ** y : y);
  return {
    v(p: number) {
      let i = 0;
      while (i < ps.length - 2 && p > ps[i + 1]) i++;
      const t = (p - ps[i]) / (ps[i + 1] - ps[i]);
      return ig(g(vs[i]) + t * (g(vs[i + 1]) - g(vs[i])));
    },
    p(v: number) {
      const y = g(Math.min(Math.max(v, vs[0]), vs[vs.length - 1]));
      for (let i = 0; i < vs.length - 1; i++) if (y <= g(vs[i + 1])) return ps[i] + ((y - g(vs[i])) / (g(vs[i + 1]) - g(vs[i]))) * (ps[i + 1] - ps[i]);
      return 1;
    },
  };
}
const EQ = taper([0, 0.04, 0.2, 0.5, 1], [-80, -40, -15, 0, 6]);        // OFF (full cut) … unity at 12 o'clock … +6
const ISO = taper([0, 0.04, 0.2, 0.5, 1], [-80, -40, -15, 0, 9]);       // ∞ … 0 dB at 12 o'clock … +10 printed (engine +9)
const GAIN = taper([0, 0.5, 1], [-24, 0, 12]);                          // printed off … unity at 12 … +15 (engine −24 … +12)
const OUT = taper([0, 0.02, 0.3, 0.7, 1], [-60, -50, -25, -8, 0]);      // MAIN / BOOTH: off … 0 dB at 10
const PH = taper([0, 0.02, 0.3, 0.8, 1], [-60, -50, -22, 0, 6]);        // PHONES level
const FHZ = (t: number) => 20 * 1000 ** Math.min(1, Math.max(0, t));   // sweep filter 20 Hz … 20 kHz
const FT = (hz: number) => Math.log(Math.min(20000, Math.max(20, hz)) / 20) / Math.log(1000);
const KILL = -79.5;
const BOOTH = "Booth output: interface outputs 5/6";
const pct = (p: number) => `${Math.round(p * 100)}%`;

// ---------- panel memory (submix + per-strip filter switches: no engine control of their own) ----------
type Strip = { eq: number[]; mix: number; cue: boolean; fMode: number; fPos: number; fOn: boolean; seen: boolean };
const strip = (): Strip => ({ eq: [0, 0, 0], mix: 1, cue: false, fMode: 1, fPos: 0.5, fOn: false, seen: false });
/** Module-level so the panel keeps its state when the Booth remounts the unit. fMode: 0 HP, 1 L-H, 2 LP. */
const MEM = { ch: [strip(), strip(), strip(), strip()], sub: strip() };
const MODES = ["HP", "L-H", "LP"];
/** Channel sweep filter → the channel's one-knob colour filter (−1 LPF … +1 HPF). */
const colorOf = (m: Strip) => (!m.fOn ? 0 : m.fMode === 0 ? m.fPos : m.fMode === 2 ? -(1 - m.fPos) : (m.fPos - 0.5) * 2);
/** Submix sweep filter → shared filter 0 (mask 1 LP / 4 HP, cutoff Hz). */
function subFilter(m: Strip): [number, number] {
  if (!m.fOn) return [0, 0];
  if (m.fMode === 0) return m.fPos < 0.01 ? [0, 0] : [4, FHZ(m.fPos)];
  if (m.fMode === 2) return m.fPos > 0.99 ? [0, 0] : [1, FHZ(m.fPos)];
  if (Math.abs(m.fPos - 0.5) < 0.015) return [0, 0];
  return m.fPos < 0.5 ? [1, FHZ(m.fPos / 0.5)] : [4, FHZ((m.fPos - 0.5) / 0.5)];
}
const fltFmt = (m: Strip) => (p: number) => {
  const q = { ...m, fPos: p, fOn: true };
  if (m.fMode === 0) return p < 0.01 ? "flat" : `HP ${hzFmt(FHZ(p))}`;
  if (m.fMode === 2) return p > 0.99 ? "flat" : `LP ${hzFmt(FHZ(p))}`;
  const [mask, hz] = subFilter(q);
  return mask === 0 ? "flat" : `${mask === 1 ? "LP" : "HP"} ${hzFmt(hz)}`;
};

// ---------- controls ----------
/** Machined aluminium knob on a black knurled body; `fr` = aluminium cap radius (mm), position p∈[0,1]. */
function K({ x, y, fr, aria, p = 0.5, def = 0.5, fmt, on, why, note }: { x: number; y: number; fr: number; aria: string; p?: number; def?: number; fmt?: (p: number) => string; on?: (p: number) => void; why?: string; note?: string }) {
  const r = (fr + 0.95) / 0.73;
  const a = -135 + 270 * Math.min(1, Math.max(0, p));
  const live = !!on && !why;
  const [ex, ey] = pol(x, y, fr * 0.97, a);
  return <>
    <circle cx={f(x + 0.5)} cy={f(y + 0.9)} r={f(fr + 1.5)} fill="#000" opacity={0.55} style={{ pointerEvents: "none" }} />
    <SKnob x={x} y={y} r={r} aria={aria} value={p} min={0} max={1} def={def} format={fmt} skirt="transparent" ring="transparent" tick="none"
      face="url(#mp15-knurl)" capFill="url(#mp15-cap)" capScale={fr / (r * 0.55)} pointer="transparent"
      {...(live ? { onChange: on, title: note ? `${aria}: ${(fmt ?? pct)(p)} — ${note}` : undefined } : { disabled: true, title: NA(why ?? "not in use") })} />
    <g style={{ pointerEvents: "none" }}>
      <circle cx={x} cy={y} r={fr + 0.95} fill="none" stroke="#3a3a3a" strokeWidth={0.5} strokeDasharray="0.35 0.35" />
      <path d={`M${x} ${y}L${f(x - fr * 0.42)} ${f(y - fr * 0.9)}A${fr} ${fr} 0 0 1 ${f(x + fr * 0.42)} ${f(y - fr * 0.9)}Z`} fill="#ffffff" opacity={0.28} />
      <path d={`M${x} ${y}L${f(x - fr * 0.42)} ${f(y + fr * 0.9)}A${fr} ${fr} 0 0 0 ${f(x + fr * 0.42)} ${f(y + fr * 0.9)}Z`} fill="#ffffff" opacity={0.16} />
      <path d={`M${x} ${y}L${f(x - fr * 0.9)} ${f(y + fr * 0.42)}A${fr} ${fr} 0 0 1 ${f(x - fr * 0.9)} ${f(y - fr * 0.42)}Z`} fill="#000" opacity={0.08} />
      <path d={`M${x} ${y}L${f(ex)} ${f(ey)}`} stroke="#0a0a0a" strokeWidth={Math.max(0.55, fr * 0.085)} strokeLinecap="round" />
    </g>
  </>;
}
/** Square backlit key (8.4 mm) centred on (cx, cy). */
function Key({ cx, cy, aria, lit = false, color, onClick, why }: { cx: number; cy: number; aria: string; lit?: boolean; color: string; onClick?: () => void; why?: string }) {
  return <SPush x={cx - 4.2} y={cy - 4.2} w={8.4} h={8.4} rx={0.8} label="" aria={aria} lit={lit} color={color} ring="#0c0c0c" ringWidth={0.55}
    fill="url(#mp15-key)" {...(onClick && !why ? { onClick } : { disabled: true, title: NA(why ?? "not in use") })} />;
}
/** Three-position bat toggle (HP / L-H / LP): the lever points up, sits centred, or points down. Each legend row picks it. */
function Toggle3({ x, y, lx, pos, aria, onPick, why }: { x: number; y: number; lx: number; pos: number; aria: string; onPick?: (k: number) => void; why?: string }) {
  const live = !!onPick && !why;
  const dy = pos === 0 ? -2.4 : pos === 2 ? 2.4 : 0;
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live}>
      {!live && <title>{NA(why ?? "not in use")}</title>}
      <circle cx={x} cy={y} r={3} fill="url(#mp15-nut)" stroke="#111" strokeWidth={0.35} style={{ pointerEvents: "none" }} />
      <circle cx={x} cy={y} r={1.7} fill="#2a2a2a" style={{ pointerEvents: "none" }} />
      {dy !== 0 && <path d={`M${x} ${y}V${f(y + dy * 0.95)}`} stroke="url(#mp15-bat)" strokeWidth={1.5} strokeLinecap="round" style={{ pointerEvents: "none" }} />}
      <circle cx={x} cy={f(y + dy)} r={dy ? 1.05 : 1.2} fill="#e2e2e0" stroke="#666" strokeWidth={0.2} style={{ pointerEvents: "none" }} data-pos={MODES[pos]} />
      {MODES.map((m, k) => (
        <rect key={m} x={lx - 3.6} y={f(y - 7.6 + k * 5.15)} width={x + 3.3 - (lx - 3.6)} height={5.1} fill="transparent" role="radio" aria-checked={pos === k} aria-disabled={!live}
          aria-label={`${aria}: ${m}`} tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "default" }}
          onClick={live ? () => onPick!(k) : undefined}
          onKeyDown={live ? (e) => {
            if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(k); }
            if (e.key === "ArrowUp" && pos > 0) { e.preventDefault(); onPick!(pos - 1); }
            if (e.key === "ArrowDown" && pos < 2) { e.preventDefault(); onPick!(pos + 1); }
          } : undefined}>
          <title>{live ? `${aria}: ${m}` : NA(why ?? "not in use")}</title>
        </rect>
      ))}
    </g>
  );
}
/** Socket / static part with its reason (not a control in SUBMOTIF). */
const Dead = ({ x, y, w, h, label, why }: { x: number; y: number; w: number; h: number; label: string; why: string }) =>
  <rect x={x - w / 2} y={y - h / 2} width={w} height={h} fill="transparent" role="img" aria-label={label} aria-disabled><title>{NA(why)}</title></rect>;

/** 16-segment Q-peak meter with peak hold. Display calibration: legend L lights at L − 11 dBFS (+10 = −1 dBFS);
 *  OL lights at −0.2 dBFS and above (clipping). */
const THR = MLEG.map((m) => (m === "OL" ? -0.2 : Number(m) - 11));
const LEDC = MLEG.map((_, i) => (i <= 1 ? "#ff3426" : i <= 6 ? "#ffb21c" : "#5fe03c"));
function Meter({ x, y, step, peak, label, hold }: { x: number; y: number; step: number; peak: number; label: string; hold: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))} style={{ pointerEvents: "none" }}>
      {THR.map((t, i) => (db >= t || i === hold) && <rect key={i} x={f(x - 2.45)} y={f(y + i * step - 1.15)} width={4.9} height={2.3} rx={0.35} fill={LEDC[i]} data-led={i === hold && db < t ? "hold" : "on"} />)}
    </g>
  );
}
/** Highest-lit segment index held for 1.5 s (Q-peak "peak hold"). */
function useHold() {
  const m = useRef(new Map<string, { i: number; t: number }>());
  return (key: string, peak: number) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    const i = THR.findIndex((t) => db >= t);
    const now = performance.now(), h = m.current.get(key);
    if (i >= 0 && (!h || h.i < 0 || i <= h.i || now - h.t > 1500)) { m.current.set(key, { i, t: now }); return i; }
    if (h && now - h.t <= 1500) return h.i;
    m.current.set(key, { i, t: now });
    return i;
  };
}

type EqBand = EqProfile["bands"][number];
const DEF_BANDS: EqBand[] = [["eq_hi", "High", 4000], ["eq_lomid", "Mid", 1100], ["eq_lo", "Low", 300]].map(([c, l, hz]) => ({ control: c as string, label: l as string, min: -80, max: 6, kill: true, hz: hz as number }));

export function Mp2015Unit({ n, v, set, t, profile }: MixerProps) {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const hold = useHold();
  // HIGH / MID / LOW → the active profile's bands (profile 1: eq_hi / eq_lomid / eq_lo)
  const find = (ids: string[], d: EqBand) => profile.bands.find((b) => ids.includes(b.control)) ?? d;
  const bands = [find(["eq_hi"], DEF_BANDS[0]), find(["eq_lomid", "eq_mid", "eq_himid"], DEF_BANDS[1]), find(["eq_lo"], DEF_BANDS[2])];
  const floor = (b: EqBand) => (b.kill ? -80 : b.min);
  const comb = (own: number, sub: number, b: EqBand) => (own <= KILL || sub <= KILL ? floor(b) : Math.min(b.max, Math.max(b.min, own + sub)));
  const S = MEM.sub;
  const isSub = (c: number) => c < n && v("filter_assign", c, 0) === 1;

  // own (panel) values of a deck strip: the engine is the truth for an unassigned deck; an assigned deck's engine values
  // also carry the submix, so its own knob positions live in the panel memory.
  const own = (c: number): Strip => {
    const m = MEM.ch[c];
    if (!isSub(c)) { m.eq = bands.map((b) => v(b.control, c, 0)); m.mix = v("fader", c, 1); m.cue = v("cue", c, 0) > 0.5; }
    // channel filter: follow the engine's colour value if it was changed elsewhere (MIDI, another skin)
    const col = v("color", c, 0);
    if (!m.seen || Math.abs(col - colorOf(m)) > 0.02) { if (col === 0) m.fOn = false; else { m.fOn = true; m.fMode = 1; m.fPos = (col + 1) / 2; } }
    m.seen = true;
    return m;
  };
  // submix filter: follow filter 0 if it was changed elsewhere
  {
    const mask = v("filter_mode", 0, 0), cut = v("filter_cutoff", 0, 1000);
    const [em, ec] = subFilter(S);
    if (!S.seen || em !== mask || (mask && Math.abs(Math.log(ec / cut)) > 0.02)) {
      if (!mask) { if (em) S.fOn = false; } else {
        const q = FT(cut);
        S.fOn = true;
        if (mask === 1) { if (S.fMode === 0) S.fMode = 1; S.fPos = S.fMode === 2 ? q : q * 0.5; }
        else if (mask === 4) { if (S.fMode === 2) S.fMode = 1; S.fPos = S.fMode === 0 ? q : 0.5 + q * 0.5; }
        else { S.fMode = 1; S.fPos = 0.5; }
      }
      S.seen = true;
    }
  }
  /** Write an assigned deck's composite values (channel ∘ submix) to the engine. */
  const writeSub = (c: number) => {
    const m = MEM.ch[c];
    bands.forEach((b, i) => set(b.control, c, comb(m.eq[i], S.eq[i], b)));
    set("fader", c, m.mix * S.mix);
    set("cue", c, m.cue || S.cue ? 1 : 0);
  };
  const subs = Array.from({ length: Math.min(n, 4) }, (_, c) => c).filter(isSub);
  const forSubs = () => subs.forEach(writeSub);
  const colorType = () => { if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0); };   // the sweep filters are the FILTER type
  const res = v("color_res", 0, 0.3);
  const setRes = (p: number) => { set("color_res", 0, p); set("filter_res", 0, p); colorType(); };
  const iso = v("master_iso_on", 0, 0) > 0.5;
  const split = v("output_mode", 0, 0) === 3;
  const mdb = v("master_db", 0, 0);
  const mg = mdb <= -59.9 ? 0 : 10 ** (mdb / 20);
  // the main meter reads the mix before the MAIN level (manual: "the mixer will not clip at any output level setting")
  const mainPk = (k: number) => (mg > 0 ? (t?.master_peak?.[k] ?? 0) / mg : 0);

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- master isolator ---- */}
      <g role="group" aria-label="Isolator">
        {([["LOW", "lo", 44.9], ["MID", "mid", 115.9], ["HIGH", "hi", 187.0]] as [string, string, number][]).map(([b, id, x]) =>
          <K key={id} x={x} y={27.9} fr={10.6} aria={`Isolator ${b}`} p={ISO.p(v(`master_iso_${id}`, 0, 0))} def={0.5}
            note={iso ? "isolator active (main mix only, not in the headphones)" : "isolator bypassed: press ISO ACTIVE"}
            fmt={(p) => (ISO.v(p) <= KILL ? "∞ (full cut)" : dbFmt(ISO.v(p)))} on={(p) => set(`master_iso_${id}`, 0, Math.abs(p - 0.5) < 0.012 ? 0 : ISO.v(p) <= KILL ? -80 : ISO.v(p))} />)}
        <K x={80.3} y={39.3} fr={5.6} aria="Isolator low/mid crossover" p={0.4} why="isolator crossover (the engine's master isolator crossovers are fixed at 300 Hz and 4 kHz)" />
        <K x={151.4} y={39.3} fr={5.6} aria="Isolator mid/high crossover" p={0.55} why="isolator crossover (the engine's master isolator crossovers are fixed at 300 Hz and 4 kHz)" />
        <Key cx={212.4} cy={39.2} aria="Isolator active" color="#7ef05e" lit={iso} onClick={() => set("master_iso_on", 0, iso ? 0 : 1)} />
      </g>
      {/* ---- main meter, MAIN, BOOTH ---- */}
      <g role="group" aria-label="Main">
        <Meter x={235.1} y={13.7} step={5.07} peak={mainPk(0)} hold={hold("L", mainPk(0))} label="Main level left" />
        <Meter x={252.5} y={13.7} step={5.07} peak={mainPk(1)} hold={hold("R", mainPk(1))} label="Main level right" />
        <K x={284.3} y={27.9} fr={10.6} aria="Main level" p={OUT.p(mdb)} def={1} fmt={(p) => dbFmt(OUT.v(p))} on={(p) => set("master_db", 0, p < 0.005 ? -60 : OUT.v(p))} />
        <K x={284.3} y={67.2} fr={7.95} aria="Booth level" note={BOOTH} p={OUT.p(v("booth_db", 0, 0))} def={1} fmt={(p) => dbFmt(OUT.v(p))}
          on={(p) => set("booth_db", 0, p < 0.005 ? -60 : OUT.v(p))} />
      </g>
      {/* ---- FX loop, session, mic: external hardware ---- */}
      <g role="group" aria-label="FX loop">
        <Dead x={230.2} y={103.7} w={6.5} h={6.5} label="FX loop main/sub assign" why="external FX loop send/return (hardware)" />
        <Key cx={257.3} cy={103.8} aria="FX loop on" color="#7ef05e" why="external FX loop send/return (hardware)" />
        <K x={244} y={119.2} fr={5.6} aria="FX loop dry/wet" p={0} why="external FX loop send/return (hardware)" />
      </g>
      <g role="group" aria-label="Session">
        <Dead x={274.8} y={103.7} w={6.5} h={6.5} label="Session input source USB AUX / session in" why="session input (RCA / S/PDIF / USB AUX hardware input)" />
        <Key cx={303.3} cy={103.8} aria="Session input to submix" color="#6fd3ff" why="session input (RCA / S/PDIF / USB AUX hardware input)" />
        <K x={289.4} y={119.2} fr={5.6} aria="Session input level" p={0} why="session input (RCA / S/PDIF / USB AUX hardware input)" />
        <K x={289.4} y={150.9} fr={5.6} aria="Session output level" p={0} why="session output (RCA / S/PDIF record output, hardware)" />
      </g>
      <g role="group" aria-label="Microphone">
        <Dead x={274.8} y={174.3} w={6.5} h={6.5} label="Microphone on/off" why="microphone input (hardware)" />
        <Key cx={303.3} cy={174.5} aria="Microphone duck" color="#ffc42a" why="microphone input (hardware)" />
        <K x={289.4} y={191.4} fr={5.6} aria="Microphone gain" p={0} why="microphone input (hardware)" />
        <K x={289.4} y={220.6} fr={5.6} aria="Microphone tone" p={0.5} why="microphone input (hardware)" />
      </g>

      {/* ---- four deck strips ---- */}
      {[0, 1, 2, 3].map((c) => {
        const x = CX(c), live = c < n, why = live ? undefined : "channel not in use";
        const m = own(c), sub = isSub(c);
        const on = (fn: (p: number) => void) => (live ? fn : undefined);
        const upd = (fn: (m: Strip) => void) => { fn(m); if (sub) writeSub(c); bump(); };
        const filt = () => { set("color", c, colorOf(m)); if (m.fOn) colorType(); bump(); };
        const peak = live ? t?.decks?.[c]?.peak ?? 0 : 0;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            {/* SOURCE: USB A / PH-CD / AUX / USB B — each channel plays its deck */}
            <K x={x} y={76.1} fr={6.6} aria={`Channel ${c + 1} source`} p={(-52 + 135) / 270} why="input selector USB A / PH-CD / AUX / USB B (each channel plays its deck)" />
            {/* SUB: deck → submix (lit blue); off = deck → main mix (manual p. 9–10) */}
            <Key cx={x + 20.3} cy={84.8} aria={`Channel ${c + 1} to submix`} color="#6fd3ff" lit={sub} why={why}
              onClick={live ? () => {
                if (!sub) {   // capture the channel's own values, then route through the submix
                  m.eq = bands.map((b) => v(b.control, c, 0)); m.mix = v("fader", c, 1); m.cue = v("cue", c, 0) > 0.5;
                  set("filter_assign", c, 1); writeSub(c);
                } else {      // back to the main mix with the channel's own settings
                  set("filter_assign", c, 0);
                  bands.forEach((b, i) => set(b.control, c, m.eq[i]));
                  set("fader", c, m.mix); set("cue", c, m.cue ? 1 : 0);
                }
                bump();
              } : undefined} />
            <K x={x} y={114.1} fr={7.85} aria={`Channel ${c + 1} gain`} p={GAIN.p(v("trim", c, 0))} def={0.5} why={why}
              fmt={(p) => dbFmt(GAIN.v(p))} on={on((p) => set("trim", c, Math.abs(p - 0.5) < 0.012 ? 0 : GAIN.v(p)))} />
            {bands.map((b, i) => (
              <K key={b.control} x={x} y={EQY[i]} fr={7.85} aria={`Channel ${c + 1} ${["high", "mid", "low"][i]}`} p={EQ.p(Math.max(m.eq[i], floor(b)))} def={0.5} why={why}
                note={sub ? "routed through the submix" : undefined}
                fmt={(p) => (EQ.v(p) <= KILL ? "OFF (full cut)" : dbFmt(Math.max(b.min, Math.min(b.max, EQ.v(p)))))}
                on={on((p) => {
                  const d = Math.abs(p - 0.5) < 0.012 ? 0 : EQ.v(p) <= KILL ? floor(b) : Math.max(b.min, Math.min(b.max, EQ.v(p)));
                  if (sub) upd((mm) => { mm.eq[i] = d; }); else set(b.control, c, d);
                })} />
            ))}
            <Meter x={x + 17.8} y={150.7} step={5.08} peak={peak} hold={hold(`c${c}`, peak)} label={`Channel ${c + 1} level`} />
            <Toggle3 x={x - 16.7} y={249.6} lx={x - 23.4} pos={m.fMode} aria={`Channel ${c + 1} filter type`} why={why}
              onPick={live ? (k) => { if (k !== m.fMode) { m.fMode = k; m.fPos = k === 0 ? 0 : k === 2 ? 1 : 0.5; filt(); } } : undefined} />
            <K x={x} y={266.2} fr={7.85} aria={`Channel ${c + 1} filter`} p={m.fPos} def={m.fMode === 0 ? 0 : m.fMode === 2 ? 1 : 0.5} why={why}
              note={m.fOn ? undefined : "filter off: press FILTER"} fmt={fltFmt(m)}
              on={on((p) => { m.fPos = m.fMode === 1 && Math.abs(p - 0.5) < 0.015 ? 0.5 : p; filt(); })} />
            <Key cx={x + 20.3} cy={283.8} aria={`Channel ${c + 1} filter on`} color="#7ef05e" lit={m.fOn} why={why}
              onClick={live ? () => { m.fOn = !m.fOn; filt(); } : undefined} />
            <K x={x} y={311.8} fr={10.6} aria={`Fader ${c + 1}`} p={m.mix} def={1} why={why} fmt={pct} note={sub ? "routed through the submix" : undefined}
              on={on((p) => { if (sub) upd((mm) => { mm.mix = p; }); else set("fader", c, p); })} />
            {/* CUE: several channels may be cued at once (manual p. 13) */}
            <Key cx={x + 20.3} cy={329.4} aria={`Channel ${c + 1} cue`} color="#ffc42a" lit={m.cue} why={why}
              onClick={live ? () => { if (sub) upd((mm) => { mm.cue = !mm.cue; }); else set("cue", c, m.cue ? 0 : 1); } : undefined} />
          </g>
        );
      })}

      {/* ---- submix strip ---- */}
      <g role="group" aria-label="Submix">
        {bands.map((b, i) => (
          <K key={b.control} x={SX} y={EQY[i]} fr={7.85} aria={`Submix ${["high", "mid", "low"][i]}`} p={EQ.p(Math.max(S.eq[i], floor(b)))} def={0.5}
            note={subs.length ? `acts on channel ${subs.map((c) => c + 1).join(", ")}` : "no channel assigned: press a channel's SUB"}
            fmt={(p) => (EQ.v(p) <= KILL ? "OFF (full cut)" : dbFmt(Math.max(b.min, Math.min(b.max, EQ.v(p)))))}
            on={(p) => { S.eq[i] = Math.abs(p - 0.5) < 0.012 ? 0 : EQ.v(p) <= KILL ? floor(b) : Math.max(b.min, Math.min(b.max, EQ.v(p))); forSubs(); bump(); }} />
        ))}
        {(() => { const pk = subs.reduce((a, c) => Math.max(a, (t?.decks?.[c]?.peak ?? 0) * MEM.ch[c].mix), 0);
          return <Meter x={SX + 17.8} y={150.7} step={5.08} peak={pk} hold={hold("sub", pk)} label="Submix meter" />; })()}
        <K x={257.4} y={243.3} fr={5.6} aria="Filter resonance" p={res} def={0.3} fmt={pct} note="all five sweep filters" on={setRes} />
        <Toggle3 x={222.8} y={249.6} lx={216.1} pos={S.fMode} aria="Submix filter type"
          onPick={(k) => { if (k !== S.fMode) { S.fMode = k; S.fPos = k === 0 ? 0 : k === 2 ? 1 : 0.5; const [mk, hz] = subFilter(S); set("filter_mode", 0, mk); if (mk) set("filter_cutoff", 0, hz); bump(); } }} />
        <K x={SX} y={266.2} fr={7.85} aria="Submix filter" p={S.fPos} def={S.fMode === 0 ? 0 : S.fMode === 2 ? 1 : 0.5} fmt={fltFmt(S)}
          note={S.fOn ? undefined : "filter off: press FILTER"}
          on={(p) => { S.fPos = S.fMode === 1 && Math.abs(p - 0.5) < 0.015 ? 0.5 : p; const [mk, hz] = subFilter(S); set("filter_mode", 0, mk); if (mk) set("filter_cutoff", 0, hz); bump(); }} />
        <Key cx={259.8} cy={283.8} aria="Submix filter on" color="#7ef05e" lit={S.fOn}
          onClick={() => { S.fOn = !S.fOn; const [mk, hz] = subFilter(S); set("filter_mode", 0, mk); if (mk) set("filter_cutoff", 0, hz); set("filter_res", 0, res); bump(); }} />
        <K x={SX} y={311.8} fr={10.6} aria="Submix level" p={S.mix} def={1} fmt={pct}
          note={subs.length ? `acts on channel ${subs.map((c) => c + 1).join(", ")}` : "no channel assigned: press a channel's SUB"}
          on={(p) => { S.mix = p; forSubs(); bump(); }} />
        <Key cx={259.8} cy={329.4} aria="Submix cue" color="#ffc42a" lit={S.cue} onClick={() => { S.cue = !S.cue; forSubs(); bump(); }} />
      </g>

      {/* ---- phones ---- */}
      <g role="group" aria-label="Phones">
        {/* SPLIT off: PAN blends stereo cue ↔ stereo main; on: mono cue left, mono main right (manual p. 13) */}
        <Key cx={303.3} cy={245.8} aria="Split cue" color="#ffc42a" lit={split} onClick={() => set("output_mode", 0, split ? 0 : 3)} />
        <K x={289.4} y={261.1} fr={5.6} aria="Cue/main pan" p={v("cue_mix", 0, 0)} def={0}
          fmt={(p) => (p < 0.02 ? "CUE" : p > 0.98 ? "MIX" : pct(p))} on={(p) => set("cue_mix", 0, p)} />
        <K x={289.5} y={296.6} fr={7.85} aria="Headphone level" p={PH.p(v("cue_db", 0, 0))} def={PH.p(0)}
          fmt={(p) => dbFmt(PH.v(p))} on={(p) => set("cue_db", 0, p < 0.005 ? -60 : PH.v(p))} />
        <Dead x={286.5} y={330.6} w={14} h={13} label="Headphone jack" why="the headphone output is the app's cue output (no socket on screen)" />
      </g>
    </Unit>
  );
}
