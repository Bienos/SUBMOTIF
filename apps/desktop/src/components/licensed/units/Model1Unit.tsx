// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale six-channel rotary mixer, laid out after the
// "Front Panel Overview" drawing of its user guide (positions measured in mm on the drawing, panel 320 × 360 mm top face;
// the spec sheet's 320 × 370 mm is the overall chassis) and coloured after the product photo: matte black panel, white
// legends, black knobs (white stripe / red stripe / white top / white-ring styles), white and clear key caps.
// Left: RETURN 1/2, MASTER FILTER, CUE B. Six channels: AUX, TRIM + DRIVE, CONTOUR LPF, SCULPT, CONTOUR HPF, FILTER,
// CUE A/B, meter + fader. Right: MASTER (meters, 1, 2, EQ), BOOTH, CUE A. No crossfader on this unit.
// Behaviour follows the user guide (table: VALIDATION/RESULTS/skins/lic-model1.md). Live: per channel trim, DRIVE (with the
// clip-indicating shaft LED), CONTOUR LPF/HPF, SCULPT FREQ / CUT-BOOST (centre detent), FILTER (→ master filter 0),
// CUE A (auto-cancel), fader, meter; MASTER FILTER (HPF 30 Hz…1 kHz with RES auto-reduced at low HPF settings, LPF
// 500 Hz…flat, ON); MASTER 1, L/R meters, master EQ HF/MF/LF + EQ ON; BOOTH EQ HF/LF + LEVEL (interface outputs 5/6);
// CUE A section SPLIT CUE / SOURCE / LEVEL; cue_pre_eq is forced to post-EQ when the face is shown (manual: CUE A is pre-fader,
// post-EQ). Hardware-only parts (returns, AUX sends, CUE B = second headphone system, MIX 2, record out, input select) and
// channels 5–6 (the engine has four decks) are drawn but disabled with the reason.
import { useEffect } from "react";
import type { ReactElement } from "react";
import { SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 320, H = 360;
const PANEL = "#1b1b19", LG = "#e9ebe7", LN = "#d2d4d0", DIM = "#8f928c";
const L = (c: number) => 52.6 + c * 36;  // left edge of channel c's strip (36 mm pitch)
const f = (n: number) => +n.toFixed(2);

// ---------- static artwork (panel print) ----------
type TO = { a?: "start" | "middle" | "end"; w?: number; i?: boolean; fill?: string; rot?: number };
/** Legend centred vertically on y (baseline = y + 0.36·size). */
const tx = (x: number, y: number, s: number, str: string, o: TO = {}) =>
  `<text x="${f(x)}" y="${f(y + s * 0.36)}" font-size="${s}" fill="${o.fill ?? LG}" text-anchor="${o.a ?? "middle"}" font-weight="${o.w ?? 700}"${o.i ? ` font-style="italic"` : ""}${o.rot ? ` transform="rotate(${o.rot} ${f(x)} ${f(y)})"` : ""}>${str}</text>`;
const bi = (x: number, y: number, str: string, s = 3, a: TO["a"] = "middle") => tx(x, y, s, str, { i: true, a, w: 800 });
const sc = (x: number, y: number, str: string, a: TO["a"] = "middle") => tx(x, y, 2.6, str, { a });
/** Section box with its title set into the top rule. */
const box = (x: number, y: number, w: number, h: number, title?: string, ts = 3.2) => {
  let s = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="2.2" fill="none" stroke="${LN}" stroke-width=".45"/>`;
  if (title) {
    const tw = title.length * ts * 0.66 + 2.4;
    s += `<rect x="${f(x + w / 2 - tw / 2)}" y="${f(y - 1)}" width="${f(tw)}" height="2" fill="${PANEL}"/>` + tx(x + w / 2, y, ts, title, { w: 800 });
  }
  return s;
};
const dots = (d: string) => `<path d="${d}" fill="none" stroke="${LN}" stroke-width=".75" stroke-linecap="round" stroke-dasharray="0 1.55"/>`;
const line = (d: string, w = 0.45) => `<path d="${d}" fill="none" stroke="${LN}" stroke-width="${w}"/>`;
const badge = (x: number, y: number, str: string, w = 7) =>
  `<rect x="${f(x - w / 2)}" y="${f(y - 1.3)}" width="${f(w)}" height="2.6" rx=".7" fill="${LG}"/>` + tx(x, y, 2.3, str, { fill: PANEL, w: 800 });
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#121211" stroke="#55574f" stroke-width=".5"/><circle cx="${x}" cy="${y}" r="1.5" fill="url(#m1-screw)"/>`;
const led = (x: number, y: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="1.5" fill="#232321" stroke="#4a4b46" stroke-width=".3"/>`;
const jack = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#0b0b0a" stroke="#8a8c86" stroke-width=".6"/><circle cx="${x}" cy="${y}" r="${f(r * 0.62)}" fill="#000" stroke="#3a3b37" stroke-width=".3"/>`;
/** Arc on the knob scale (deg clockwise from 12 o'clock), e.g. the DRIVE sector of a return trim. */
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, w: number) => {
  const p = (a: number) => `${f(cx + r * Math.sin((a * Math.PI) / 180))} ${f(cy - r * Math.cos((a * Math.PI) / 180))}`;
  return `<path d="M${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}" fill="none" stroke="${LG}" stroke-width="${w}"/>`;
};
const MLEDS = ["PK", "+9", "+6", "+3", "0", "-3", "-6", "-9", "-12", "-25"];

const DEFS = `<defs>
<radialGradient id="m1-knob" cx="38%" cy="30%" r="75%"><stop stop-color="#4b4b48"/><stop offset=".55" stop-color="#232321"/><stop offset="1" stop-color="#0c0c0b"/></radialGradient>
<radialGradient id="m1-cap" cx="40%" cy="32%" r="75%"><stop stop-color="#3b3b38"/><stop offset="1" stop-color="#141413"/></radialGradient>
<radialGradient id="m1-wcap" cx="38%" cy="32%" r="72%"><stop stop-color="#ffffff"/><stop offset=".6" stop-color="#e4e6e2"/><stop offset="1" stop-color="#a3a5a0"/></radialGradient>
<radialGradient id="m1-rcap" cx="50%" cy="50%" r="50%"><stop stop-color="#2c2c2a"/><stop offset=".76" stop-color="#1a1a19"/><stop offset=".78" stop-color="#f3f4f0"/><stop offset=".93" stop-color="#e8e9e5"/><stop offset=".95" stop-color="#1a1a19"/></radialGradient>
<radialGradient id="m1-clear" cx="40%" cy="32%" r="75%"><stop stop-color="#c9d0cf" stop-opacity=".9"/><stop offset=".55" stop-color="#7d8584" stop-opacity=".85"/><stop offset="1" stop-color="#3b4141"/></radialGradient>
<radialGradient id="m1-wkey" cx="40%" cy="32%" r="75%"><stop stop-color="#ffffff"/><stop offset=".7" stop-color="#e9ebe6"/><stop offset="1" stop-color="#b8bab4"/></radialGradient>
<linearGradient id="m1-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3e3e3b"/><stop offset=".5" stop-color="#1f1f1d"/><stop offset="1" stop-color="#0d0d0c"/></linearGradient>
<radialGradient id="m1-screw" cx="40%" cy="35%" r="70%"><stop stop-color="#5a5b56"/><stop offset="1" stop-color="#1c1c1a"/></radialGradient>
</defs>`;

function channelArt(c: number) {
  const l = L(c), X = (d: number) => l + d;
  let s = box(l, 13.3, 34.9, 51.2, "AUX");
  s += bi(X(5.7), 17.8, "1") + sc(X(17.5), 18.6, "0") + sc(X(8.5), 32.4, "OFF") + sc(X(18.6), 32.4, "+12");
  s += bi(X(5.7), 47.8, "2") + sc(X(17.5), 47.8, "0") + sc(X(8.5), 61.1, "OFF") + sc(X(18.6), 61.1, "+12");
  s += bi(X(26), 39.7, "PRE", 2.6) + bi(X(26), 42.5, "FADE", 2.6);
  if (c === 5) s += `<g stroke="${LG}" stroke-width=".35">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const r = (a * Math.PI) / 180; return `<path d="M${f(X(26) + Math.cos(r) * 0.9)} ${f(27.6 + Math.sin(r) * 0.9)}L${f(X(26) + Math.cos(r) * 1.6)} ${f(27.6 + Math.sin(r) * 1.6)}"/>`;
  }).join("")}</g><circle cx="${f(X(26))}" cy="27.6" r=".55" fill="${LG}"/>`;
  if (c >= 2 && c <= 4) s += tx(X(17.5), 67.3, 2.5, "RED = RIAA", { w: 700 });
  s += bi(X(6.7), 73.3, "TRIM") + sc(X(12.9), 75.5, "-6") + sc(X(7.9), 89.9, "OFF") + sc(X(18.3), 89.9, "+10");
  s += c >= 2 && c <= 4 ? bi(X(26.2), 81.4, "LINE/", 2.5) + bi(X(26.2), 84, "PHONO/", 2.5) + bi(X(26.2), 86.6, "DSUB", 2.5)
    : bi(X(26.2), 82.2, "LINE/", 2.6) + bi(X(26.2), 84.9, "DSUB", 2.6);
  s += bi(X(18.2), 94, "DRIVE", 2.7);
  s += tx(X(7.7), 100.1, 2.8, "CONTOUR", { w: 800 }) + bi(X(26.7), 103.6, "LPF") + sc(X(5.6), 123.6, "500Hz") + badge(X(23.9), 123.3, "FLAT");
  s += box(l, 128.1, 34.9, 58.4, "SCULPT", 2.9);
  s += sc(X(13.9), 131.2, "1kHz") + bi(X(27.3), 132.5, "FREQ") + tx(X(2.4), 142.5, 2.4, "150Hz", { rot: -90 }) + sc(X(29.4), 142.7, "3.5kHz")
    + sc(X(5.4), 153.5, "70Hz") + sc(X(22.3), 153.5, "7kHz");
  s += badge(X(13.8), 160.3, "0", 2.4) + bi(X(26.2), 160.6, "CUT /") + bi(X(26.2), 163.6, "BOOST") + sc(X(6.7), 183.8, "-20") + sc(X(20.4), 183.8, "+8");
  s += tx(X(7.7), 190.3, 2.8, "CONTOUR", { w: 800 }) + bi(X(26.7), 193.8, "HPF") + badge(X(3.8), 214.1, "FLAT") + sc(X(22), 214.1, "1kHz");
  // FILTER legend, CUE A / CUE B legends (the round keys sit beside them)
  s += `<rect x="${f(X(16.4))}" y="221.9" width="15.3" height="5.4" rx="2.7" fill="${PANEL}" stroke="${LN}" stroke-width=".45"/>` + tx(X(24), 224.6, 3, "FILTER", { w: 800 });
  s += `<rect x="${f(X(4.8))}" y="233.1" width="9.1" height="10" rx="1.6" fill="${PANEL}" stroke="${LN}" stroke-width=".45"/>` + tx(X(9.35), 235, 1.9, "CUE", { w: 800 }) + tx(X(9.35), 240.4, 6.6, "A", { w: 900 });
  s += `<rect x="${f(X(18.65))}" y="246.6" width="9" height="12.3" rx="1.6" fill="${PANEL}" stroke="${LN}" stroke-width=".45"/>` + tx(X(23.15), 248.7, 1.9, "CUE", { w: 800 }) + tx(X(23.15), 254.4, 6.6, "B", { w: 900 });
  s += tx(X(9.4), 262.9, 3.2, `CH.${c + 1}`, { w: 800 });
  MLEDS.forEach((m, i) => { s += led(X(8.3), 269.5 + i * 5) + tx(X(10.6), 269.5 + i * 5, 2.7, m, { a: "start", w: 800 }); });
  // fader: rings, slot, scale
  s += [262.6, 342.5].map((y) => `<circle cx="${f(X(23.5))}" cy="${y}" r="2.25" fill="none" stroke="${LN}" stroke-width=".45"/><circle cx="${f(X(23.5))}" cy="${y}" r="1.35" fill="#2a2a28" stroke="${LN}" stroke-width=".3"/>`).join("");
  s += `<rect x="${f(X(22))}" y="266.6" width="3" height="71.9" rx="1" fill="#050505" stroke="${LN}" stroke-width=".4"/>`;
  s += `<g stroke="${LN}" stroke-width=".35">${Array.from({ length: 29 }, (_, i) => `<path d="M${f(X(28.4))} ${f(267.2 + i * 2.53)}h${i % 4 === 0 ? 2.9 : 2.1}"/>`).join("")}</g>`;
  // strip separator (solid / dashed around the cue rows / solid)
  const sx = f(X(35.5));
  if (c < 5) s += line(`M${sx} 66V127M${sx} 187.5V221`, 0.55) + `<path d="M${sx} 228V253" stroke="${LN}" stroke-width=".55" stroke-dasharray="3 1.6 .6 1.6"/>` + line(`M${sx} 255V345.4`, 0.55);
  return s;
}

function panelArt() {
  let s = DEFS + `<g style="user-select:none;pointer-events:none">`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" rx="3" fill="${PANEL}" stroke="#3b3c37" stroke-width=".8"/>`;
  s += [[7.25, 7.5], [75, 6], [260, 6], [312.25, 7.5], [6, 60], [313.5, 60.6], [6.25, 179.5], [313.5, 180.6], [6.25, 299.9], [313.5, 299.6], [7.25, 351.75], [60, 352.9], [260, 352.9], [312, 352]]
    .map(([x, y]) => screw(x, y)).join("");
  s += tx(167.5, 6.8, 3.4, "MODEL 1", { w: 800, fill: DIM });
  // master-filter bus line and cue dotted links, under the legends
  s += line(`M44.4 224.6H${f(L(5) + 31.7)}`, 0.6);
  s += dots(`M${f(L(0) + 13.9)} 239.4H267.2V300.5H272.25`);
  s += dots(`M44.4 313H51V251.6H${f(L(5) + 27.65)}`);
  for (let c = 0; c < 6; c++) s += channelArt(c);
  // RETURN 1 / RETURN 2
  ([[12.9, "RETURN 1"], [102.5, "RETURN 2"]] as [number, string][]).forEach(([y0, t], k) => {
    const o = y0 - 12.9;
    s += box(11.25, y0, 33.5, k ? 70.1 : 74, t, 3.1);
    s += bi(18.5, 20.4 + o, "TRIM") + sc(30, 17.4 + o, "0") + sc(25, 32.25 + o, "OFF") + sc(38.9, 32.25 + o, "DRIVE") + arc(30, 25 + o, 6.9, 100, 158, 1.1);
    s += bi(17.25, 40.2 + o, "CUE");
    const ly = k ? [138, 143, 148, 153.25] : [50, 55, 60, 65];
    ["PK", "+6", "0", "-15"].forEach((m, i) => { s += led(25.25, ly[i]) + tx(28.3, ly[i], 2.7, m, { a: "start", w: 800 }); });
    const lv = k ? 164.5 : 76.9;
    s += bi(18.1, lv - 4.4, "LEVEL") + sc(25, lv + 7.1, "OFF") + sc(34.3, lv + 7.1, "0");
  });
  s += bi(30.4, 91, "RETURN", 2.6, "start") + bi(30.4, 93.9, "1-2 LOW", 2.6, "start") + bi(30.4, 96.8, "CUT", 2.6, "start")
    + line(`M36.6 97.7h1.6l2.2-2.4h2.4`, 0.4) + line(`M44.75 88.5V100`, 0.55);
  s += ["RETURN", "1-2 TO", "MASTER", "FILTER"].map((t, i) => bi(32.1, 175.3 + i * 2.9, t, 2.6, "start")).join("") + line(`M44.75 172.6V186H40`, 0.55);
  // MASTER FILTER
  s += box(11.25, 189.6, 33.15, 103, "MASTER FILTER", 2.9);
  s += bi(16.9, 195.3, "HPF", 2.8) + bi(16.9, 198.5, "RES", 2.8) + sc(22.75, 214, "MIN") + sc(38.6, 214, "MAX");
  s += line(`M19.2 203H13.75V263H16.5`, 0.45);
  s += bi(18.5, 223.9, "LPF") + sc(21.4, 243.6, "500Hz") + badge(39.4, 243.6, "FLAT");
  s += bi(18.5, 254.3, "HPF") + badge(20, 274, "FLAT") + sc(38.6, 273.6, "1kHz");
  s += ["MASTER", "FILTER", "ON"].map((t, i) => bi(32.1, 282 + i * 2.9, t, 2.6, "start")).join("");
  // CUE B
  s += dots(`M11.9 354V297.2Q11.9 295.25 13.9 295.25H42.4Q44.4 295.25 44.4 297.2V337L13 354`);
  s += bi(19.4, 298.9, "LEVEL") + sc(25, 314.5, "OFF") + sc(35, 314.5, "0");
  s += `<rect x="6.25" y="314.9" width="10.65" height="15" rx="2" fill="${PANEL}"/>` + dots(`M8.25 314.9H14.9Q16.9 314.9 16.9 316.9V327.9Q16.9 329.9 14.9 329.9H8.25Q6.25 329.9 6.25 327.9V316.9Q6.25 314.9 8.25 314.9`);
  s += tx(11.6, 318.4, 2.1, "CUE", { w: 800 }) + tx(11.6, 324.7, 7.2, "B", { w: 900 });
  s += jack(26.25, 326.75, 5.2) + bi(23.1, 334.9, "CUE B", 2.8) + jack(22.9, 341.75, 2.5);
  // MASTER
  s += box(271.6, 5.6, 34.65, 194.65, "MASTER", 3.1);
  s += jack(278.5, 16.9, 2.75) + bi(286.8, 11.9, "RECORD", 2.7) + bi(286.8, 15.1, "OUT", 2.7);
  s += bi(280.75, 22.1, "LEFT", 2.7) + bi(297.3, 22.1, "RIGHT", 2.7);
  MLEDS.forEach((m, i) => { const y = 25.25 + i * 5.07; s += led(281, y) + led(297.5, y) + tx(289.1, y, 2.7, m, { w: 800 }); });
  s += bi(296, 76.9, "1") + sc(279.1, 91.9, "OFF") + sc(291.2, 91.3, "+6");
  s += sc(290.75, 93.9, "0") + bi(296.3, 96.3, "2") + sc(279.1, 110.6, "OFF") + sc(292.2, 110.6, "+12");
  ([[124.5, "EQ HF"], [149.9, "EQ MF"], [174.9, "EQ LF"]] as [number, string][]).forEach(([y, t]) => {
    s += badge(285.9, y - 12.25, "0", 2.4) + bi(298.3, y - 8.9, t) + sc(279.1, y + 11, "-20") + sc(292.9, y + 11, "+6");
  });
  s += line(`M298.5 125.25H304V174.25H298.5`, 0.45);
  s += bi(295, 194, "EQ ON");
  // BOOTH
  s += box(271.6, 203, 34.65, 59, "BOOTH", 3.1);
  s += bi(298.2, 207.4, "EQ HF") + sc(280, 222.4, "-10") + sc(291.6, 222.4, "+10");
  s += bi(298.2, 226.5, "EQ LF") + sc(280, 241.5, "-10") + sc(291.6, 241.5, "+10");
  s += bi(296.3, 244.9, "LEVEL") + sc(280.4, 260.5, "OFF") + sc(290.6, 260.5, "10");
  s += line(`M296 214.25H303.5V253H296`, 0.45);
  // CUE A
  s += dots(`M272.25 354V266.9Q272.25 264.9 274.25 264.9H304.25Q306.25 264.9 306.25 266.9V303`) + dots(`M306.25 319.5L273.5 354`);
  s += bi(286.4, 269, "SPLIT", 2.8, "start") + bi(286.4, 272.4, "CUE", 2.8, "start");
  s += bi(296.6, 277.8, "SOURCE") + sc(279.1, 295.5, "CUE") + sc(292.8, 295.5, "MIX");
  s += bi(296.6, 299.6, "LEVEL") + sc(280.75, 313, "OFF") + sc(290.2, 313, "0");
  s += dots(`M302.75 304.25H309Q311 304.25 311 306.25V317.25Q311 319.25 309 319.25H302.75Q300.75 319.25 300.75 317.25V306.25Q300.75 304.25 302.75 304.25`);
  s += tx(305.9, 307.9, 2.1, "CUE", { w: 800 }) + tx(305.9, 314.3, 7.2, "A", { w: 900 });
  s += jack(282.25, 326.75, 5.2) + bi(282.9, 334.9, "CUE A", 2.8) + jack(279.1, 341.75, 2.5);
  return s + "</g>";
}
const BG = panelArt();
const AUX = "AUX sends feed the external AUX outputs (hardware)";

// ---------- controls ----------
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
const TRIM = taper([0, 0.5, 1], [-24, -6, 10]);                                   // OFF (bottom stop: the Booth maps −24 dB to off) … −6 at top … +10
const SC_HZ = taper([0, 1 / 6, 0.5, 5 / 6, 1], [70, 150, 1000, 3500, 7000], true); // 70 Hz · 150 Hz (9 o'clock) · 1 kHz (top) · 3.5 kHz · 7 kHz
const SC_DB = taper([0, 0.5, 1], [-20, 0, 8]);                                     // asymmetric, 0 at the top detent
const C_LP = taper([0, 1], [500, 20000], true);                                    // 500 Hz … FLAT
const C_HP = taper([0, 1], [20, 1000], true);                                      // FLAT … 1 kHz
const M_HP = taper([0, 1], [30, 1000], true);                                      // flat down to 30 Hz … 1 kHz (manual p. 4)
const M_LP = taper([0, 1], [500, 20000], true);
const MASTER = taper([0, 0.8, 1], [-60, 0, 6]);                                    // OFF … +6
const LEVEL = taper([0, 0.85, 1], [-60, 0, 6]);                                    // OFF … 0 (+6 at the end stop)
const MEQ = taper([0, 0.5, 1], [-20, 0, 6]);                                       // master EQ: asymmetric −20 … 0 (top) … +6
const BEQ = taper([0, 0.5, 1], [-10, 0, 10]);                                      // booth EQ: printed ±10 dB
/** HPF RES: "high Q settings are automatically reduced as the HPF control is turned counter clockwise" (manual p. 4).
 *  Effective resonance = knob × this factor of the HPF position (0 = 30 Hz … 1 = 1 kHz). */
const resScale = (hp: number) => 0.15 + 0.85 * Math.min(1, Math.max(0, hp));
const BOOTH = "Booth output: interface outputs 5/6";

type Kind = "stripe" | "red" | "white" | "ring" | "clear";
/** Printed scale around a knob, as on the panel: thin ticks, or the heavier marks of the filter / boost ends. */
type Scale = "thin" | "lpf" | "hpf" | "freq" | "boost" | "res" | "center" | "none";
function ScaleMarks({ x, y, fr, kind }: { x: number; y: number; fr: number; kind: Scale }) {
  if (kind === "none") return null;
  const angs = kind === "freq" ? Array.from({ length: 13 }, (_, i) => -135 + i * 22.5) : Array.from({ length: 11 }, (_, i) => -135 + i * 27);
  const out: ReactElement[] = [];
  angs.forEach((a, i) => {
    let r0 = fr + 0.7, r1 = fr + 2, w = 0.38;
    if (kind === "lpf" && i >= 8) { w = i === 10 ? 1.2 : 0.95; r1 = fr + (i === 10 ? 2.9 : 2.2); }
    if (kind === "hpf" && i <= 2) { w = i === 0 ? 1.2 : 0.95; r1 = fr + (i === 0 ? 2.9 : 2.2); }
    if (kind === "freq") { r1 = fr + 2.9; w = a === 0 ? 0.8 : 0.42; if (a === 90) r1 = fr + 3.4; }
    if (kind === "boost" && i >= 5) { w = 0.5 + (i - 5) * 0.22; r1 = fr + 2.2 + (i - 5) * 0.12; }
    if (kind === "res") { w = 0.35 + i * 0.1; r1 = fr + 2 + i * 0.05; }
    if (kind === "center" && Math.abs(a) < 30) { w = 0.9; r1 = fr + 2.2; }
    const rad = (a * Math.PI) / 180, s = Math.sin(rad), c = -Math.cos(rad);
    if (kind === "freq" && a === -90) { out.push(<circle key={i} cx={f(x + s * (fr + 1.6))} cy={f(y + c * (fr + 1.6))} r={0.85} fill="none" stroke={TICK} strokeWidth={0.38} />); return; }
    out.push(<path key={i} d={`M${f(x + s * r0)} ${f(y + c * r0)}L${f(x + s * r1)} ${f(y + c * r1)}`} stroke={TICK} strokeWidth={w} strokeLinecap={w > 0.6 ? "round" : "butt"} />);
  });
  return <g style={{ pointerEvents: "none" }}>{out}<circle cx={x} cy={y} r={fr + 0.25} fill="none" stroke="#5b5c56" strokeWidth={0.35} /></g>;
}
const TICK = "#d9dbd6";
/** A knob in one of the unit's cap styles with its printed scale; `fr` = knob body radius (mm), position p∈[0,1].
 *  Disabled when `why` is given or there is no `on`. */
function K({ kind, x, y, fr, scale = "thin", aria, p = 0.5, def = 0.5, fmt, on, why, note }: { kind: Kind; x: number; y: number; fr: number; scale?: Scale; aria: string; p?: number; def?: number; fmt?: (p: number) => string; on?: (p: number) => void; why?: string; note?: string }) {
  const finish = {
    stripe: { face: "url(#m1-knob)", capFill: "url(#m1-cap)", pointer: "#f4f5f1", capScale: 1 },
    red: { face: "url(#m1-knob)", capFill: "url(#m1-cap)", pointer: "#d8403a", capScale: 1 },
    white: { face: "url(#m1-knob)", capFill: "url(#m1-wcap)", pointer: "#1b1b19", capScale: 0.92 },
    ring: { face: "url(#m1-knob)", capFill: "url(#m1-rcap)", pointer: "#f4f5f1", capScale: 1.12 },
    clear: { face: "url(#m1-clear)", capFill: "url(#m1-clear)", pointer: "#e9ece9", capScale: 0.7 },
  }[kind];
  return <>
    <ScaleMarks x={x} y={y} fr={fr} kind={kind === "clear" ? "none" : scale} />
    <SKnob x={x} y={y} r={fr / 0.73} aria={aria} value={p} min={0} max={1} def={def} format={fmt} skirt="transparent" ring="none" tick="none"
      {...finish} {...(on && !why ? { onChange: on, title: note ? `${aria}: ${(fmt ?? ((q: number) => q.toFixed(2)))(p)} — ${note}` : undefined } : { disabled: true, title: NA(why ?? "not in use") })} />
  </>;
}
/** Round key cap (white or clear), lit = LED on. */
function Key({ cx, cy, r, aria, kind = "white", lit = false, color = "#ffb21c", onClick, why }: { cx: number; cy: number; r: number; aria: string; kind?: "white" | "clear"; lit?: boolean; color?: string; onClick?: () => void; why?: string }) {
  return <SPush cx={cx} cy={cy} r={r} label="" aria={aria} lit={lit} color={color} ring={lit ? color : "#6d6f6a"} ringWidth={0.5}
    fill={kind === "white" ? "url(#m1-wkey)" : "url(#m1-clear)"} {...(onClick && !why ? { onClick } : { disabled: true, title: NA(why ?? "not in use") })} />;
}
/** Ten round LEDs as printed (PK, +9 … −25). Display calibration: legend 0 = −18 dBFS, PK = −3 dBFS and above. */
const THR = [-3, -9, -12, -15, -18, -21, -24, -27, -30, -43];
const LEDC = ["#f4f6ff", "#ff3b30", "#ff3b30", "#ff9a1f", "#ff9a1f", "#3fd65e", "#3fd65e", "#3fd65e", "#3fd65e", "#3fd65e"];
function Meter({ x, y, peak, label, step = 5 }: { x: number; y: number; peak: number; label: string; step?: number }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))} style={{ pointerEvents: "none" }}>
      {THR.map((t, i) => db >= t && <circle key={i} cx={x} cy={f(y + i * step)} r={1.3} fill={LEDC[i]} />)}
    </g>
  );
}
/** Socket with its reason (not a control in SUBMOTIF). */
const Socket = ({ x, y, r, label, why }: { x: number; y: number; r: number; label: string; why: string }) =>
  <g role="img" aria-label={label} aria-disabled><title>{NA(why)}</title><circle cx={x} cy={y} r={r} fill="transparent" /></g>;

export function Model1Unit({ n, v, set, t }: MixerProps) {
  const mask = v("filter_mode", 0, 0);
  const hp = M_HP.p(v("filter_cutoff", 0, 1000));                  // engine default cutoff is 1 kHz
  const res = v("filter_res", 0, 0.2);
  const resKnob = Math.min(1, res / resScale(hp));                   // knob position the effective resonance came from
  const eqOn = v("master_eq_on", 0, 0) > 0.5;
  const split = v("output_mode", 0, 0) === 3;
  // Fixed signal path (no switch for it on the panel): CUE A sends the channel pre-fader, post-EQ signal (user guide p. 5). Applied
  // as soon as the shared engine state is known and while this face is shown (another face may have left pre-EQ cue on; the first
  // telemetry frame after mounting can arrive after the effect's first run, so it follows the value).
  const preEqCue = v("cue_pre_eq", 0, 0);
  useEffect(() => { if (preEqCue > 0.5) set("cue_pre_eq", 0, 0); }, [preEqCue]);  // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (p: number) => `${Math.round(p * 100)}%`;
  // L/R meters show the mix buss (user guide p. 7: "mix buss level"; MASTER 1/2 only set the output levels and RECORD OUT is
  // the pre-fader mix): the engine's mix_peak, the mix bus before MASTER level / attenuator / balance / limiter / mono
  // (implemented, not fully verified).
  const mixPk = (side: number) => t?.mix_peak?.[side] ?? 0;
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      {/* ---- six channel strips ---- */}
      {[0, 1, 2, 3, 4, 5].map((c) => {
        const l = L(c), X = (d: number) => l + d, live = c < n;
        const why = live ? undefined : c >= 4 ? "channels 5–6 (the engine has four decks)" : "channel not in use";
        const fa = v("filter_assign", c, 0) === 1;
        const cue = v("cue", c, 0) > 0.5;
        const drive = v("drive", c, 0);
        // clip threshold: > +20 dBu clean at minimum … ≈ −4 dBu at maximum (manual p. 5); meter calibration 0 dBu = −18 dBFS
        const peakDb = 20 * Math.log10(Math.max(live ? t?.decks?.[c]?.peak ?? 0 : 0, 1e-6));
        const over = peakDb - (20 - 24 * drive - 18);
        const clip = drive > 0.01 && over >= 0 ? Math.min(1, 0.35 + over / 12) * (0.4 + 0.6 * v("fader", c, 1)) : 0;
        const on = (fn: (p: number) => void) => (live ? fn : undefined);
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <K kind="stripe" x={X(13.6)} y={25.5} fr={4.75} aria={`Channel ${c + 1} aux 1`} why={why ?? AUX} />
            <K kind="stripe" x={X(13.6)} y={54.3} fr={4.75} aria={`Channel ${c + 1} aux 2`} why={why ?? AUX} />
            <Key cx={X(26)} cy={34.5} r={3.4} aria={`Channel ${c + 1} aux 1 pre fade`} why={why ?? AUX} />
            {c === 5 && <Key cx={X(26.1)} cy={21.3} r={3.4} kind="clear" aria="Lamp key" why="lamp key (hardware; not described in the user guide)" />}
            <K kind="red" x={X(13.5)} y={82.4} fr={4.38} aria={`Channel ${c + 1} trim`} p={TRIM.p(v("trim", c, 0))} def={TRIM.p(0)} why={why}
              fmt={(p) => (p <= 0.002 ? "OFF" : dbFmt(TRIM.v(p)))} on={on((p) => set("trim", c, TRIM.v(p)))} />
            <Key cx={X(25.8)} cy={76.8} r={3.25} aria={`Channel ${c + 1} input select`} why={why ?? "input selector LINE/PHONO/DSUB (each channel plays its deck)"} />
            {/* DRIVE: a separate small rotary with a clear shaft (manual p. 5/9), bound 1:1 to the engine's `drive` (0 = clean …
                1 = clip above ≈ −4 dBu). Its LED lights when the clip threshold is reached; post-fader level sets the brightness. */}
            <K kind="clear" x={X(26.7)} y={93.6} fr={3.5} aria={`Channel ${c + 1} drive`} p={drive} def={0} why={why}
              fmt={(p) => (p < 0.01 ? "clean" : pct(p))} on={on((p) => set("drive", c, p))} />
            {clip > 0 && <circle cx={X(26.7)} cy={93.6} r={3.4} fill="#ff3a2a" opacity={clip} style={{ pointerEvents: "none" }} data-drive-led />}
            <K kind="ring" x={X(13.5)} y={112.4} fr={8.76} scale="lpf" aria={`Channel ${c + 1} contour low-pass`} p={C_LP.p(v("contour_lp", c, 20000))} def={1} why={why}
              fmt={(p) => (p > 0.995 ? "flat" : hzFmt(C_LP.v(p)))} on={on((p) => set("contour_lp", c, p > 0.995 ? 20000 : C_LP.v(p)))} />
            <K kind="white" x={X(13.9)} y={142.5} fr={7.74} scale="freq" aria={`Channel ${c + 1} sculpt frequency`} p={SC_HZ.p(v("sculpt_hz", c, 1000))} def={0.5} why={why}
              fmt={(p) => hzFmt(SC_HZ.v(p))} on={on((p) => set("sculpt_hz", c, SC_HZ.v(p)))} />
            <K kind="white" x={X(13.9)} y={172.5} fr={7.74} scale="boost" aria={`Channel ${c + 1} sculpt cut/boost`} p={SC_DB.p(v("sculpt_db", c, 0))} def={0.5} why={why}
              fmt={(p) => dbFmt(SC_DB.v(p))} on={on((p) => set("sculpt_db", c, Math.abs(p - 0.5) < 0.012 ? 0 : SC_DB.v(p)))} />
            <K kind="ring" x={X(13.5)} y={203.5} fr={8.76} scale="hpf" aria={`Channel ${c + 1} contour high-pass`} p={C_HP.p(v("contour_hp", c, 20))} def={0} why={why}
              fmt={(p) => (p < 0.005 ? "flat" : hzFmt(C_HP.v(p)))} on={on((p) => set("contour_hp", c, p < 0.005 ? 20 : C_HP.v(p)))} />
            <Key cx={X(9.15)} cy={224.6} r={5.25} kind="clear" color="#5ec8f2" lit={fa} aria={`Channel ${c + 1} to master filter`} why={why}
              onClick={live ? () => set("filter_assign", c, fa ? 0 : 1) : undefined} />
            {/* CUE A auto-cancel: selecting one channel's cue turns off the previous selection (manual p. 8) */}
            <Key cx={X(23.15)} cy={239.4} r={5.25} lit={cue} aria={`Channel ${c + 1} cue`} why={why}
              onClick={live ? () => { if (cue) set("cue", c, 0); else { for (let o = 0; o < n; o++) if (o !== c && v("cue", o, 0) > 0.5) set("cue", o, 0); set("cue", c, 1); } } : undefined} />
            <Key cx={X(9.15)} cy={251.6} r={5.25} aria={`Channel ${c + 1} cue B`} why={why ?? "second headphone output (CUE B)"} />
            <Meter x={X(8.3)} y={269.5} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <SFader x={X(22)} y={278.5} w={3} h={46.6} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={12} caph={23}
              tickSide="none" capFill="url(#m1-fcap)" capLine="#f2f3ef" slotFill="#050505"
              format={pct} onChange={live ? (y) => set("fader", c, y) : undefined} />
          </g>
        );
      })}

      {/* ---- left column: returns, master filter, CUE B ---- */}
      <g role="group" aria-label="Returns">
        {[0, 1].map((k) => {
          const o = k * 89.6, lv = k ? 164.5 : 76.9;
          return <g key={k}>
            <K kind="red" x={30} y={25 + o} fr={4.96} aria={`Return ${k + 1} trim`} why="return inputs (hardware)" />
            <Key cx={26} cy={k ? 127.75 : 40} r={3.4} aria={`Return ${k + 1} cue`} why="return inputs (hardware)" />
            <K kind="red" x={30} y={lv} fr={5.26} aria={`Return ${k + 1} level`} why="return inputs (hardware)" />
          </g>;
        })}
        <Key cx={26} cy={95} r={3.4} kind="clear" aria="Return 1-2 low cut" why="return inputs (hardware)" />
        <Key cx={25.9} cy={178.9} r={5.4} kind="clear" aria="Return 1-2 to master filter" why="return inputs (hardware)" />
      </g>
      <g role="group" aria-label="Master filter">
        <K kind="white" x={30} y={203} fr={7.74} scale="res" aria="Master filter resonance" p={resKnob} def={0.2}
          fmt={(p) => `${pct(p)} (effective ${pct(p * resScale(hp))})`} on={(p) => set("filter_res", 0, p * resScale(hp))} />
        <K kind="ring" x={30.5} y={233} fr={8.39} scale="lpf" aria="Master filter low-pass" p={M_LP.p(v("filter_lp", 0, 20000))} def={1}
          fmt={(p) => (p > 0.995 ? "flat" : hzFmt(M_LP.v(p)))} on={(p) => set("filter_lp", 0, p > 0.995 ? 20000 : M_LP.v(p))} />
        <K kind="ring" x={30} y={263} fr={7.67} scale="hpf" aria="Master filter high-pass" p={hp} def={0}
          fmt={(p) => (p < 0.005 ? "flat" : hzFmt(M_HP.v(p)))}
          on={(p) => {
            set("filter_cutoff", 0, M_HP.v(p));
            set("filter_res", 0, resKnob * resScale(p));             // keep the RES knob, re-apply the HPF-dependent reduction
            if (mask !== 4 && mask !== 0) set("filter_mode", 0, 4);
          }} />
        <Key cx={25.6} cy={284.5} r={5.25} kind="clear" color="#5ec8f2" lit={mask !== 0} aria="Master filter on" onClick={() => set("filter_mode", 0, mask ? 0 : 4)} />
      </g>
      <g role="group" aria-label="Cue B">
        <K kind="red" x={30} y={305.5} fr={5.26} aria="Cue B level" why="second headphone output (CUE B)" />
        <Socket x={26.25} y={326.75} r={5.2} label="Cue B headphones" why="second headphone output (CUE B)" />
      </g>

      {/* ---- right column: master, booth, CUE A ---- */}
      <g role="group" aria-label="Master">
        <Socket x={278.5} y={16.9} r={2.75} label="Record out" why="record out (hardware)" />
        <Meter x={281} y={25.25} step={5.07} peak={mixPk(0)} label="Master level left" />
        <Meter x={297.5} y={25.25} step={5.07} peak={mixPk(1)} label="Master level right" />
        <K kind="red" x={286} y={83.1} fr={5.99} aria="Master level" p={MASTER.p(v("master_db", 0, 0))} def={MASTER.p(0)}
          fmt={(p) => dbFmt(MASTER.v(p))} on={(p) => set("master_db", 0, MASTER.v(p))} />
        <K kind="red" x={286} y={101.9} fr={5.62} aria="Master 2 level" why="MIX 2 feeds the second (TRS) mix output (hardware)" />
        {[["HF", 124.5], ["MF", 149.9], ["LF", 174.9]].map(([b, y]) =>
          <K key={b} kind="white" x={285.75} y={y as number} fr={7.74} scale="boost" aria={`Master EQ ${b}`}
            p={MEQ.p(v(`master_eq_${(b as string).toLowerCase()}`, 0, 0))} def={0.5} fmt={(p) => dbFmt(MEQ.v(p))}
            on={(p) => set(`master_eq_${(b as string).toLowerCase()}`, 0, Math.abs(p - 0.5) < 0.012 ? 0 : MEQ.v(p))} />)}
        {/* EQ ON: the master EQ (all mix outputs incl. booth and record) is only in circuit while this is on (manual p. 7) */}
        <Key cx={281.6} cy={194} r={5.25} kind="clear" color="#5ec8f2" lit={eqOn} aria="Master EQ on" onClick={() => set("master_eq_on", 0, eqOn ? 0 : 1)} />
      </g>
      <g role="group" aria-label="Booth">
        {([["HF", "hi", 213.6], ["LF", "lo", 231.1]] as [string, string, number][]).map(([b, id, y]) =>
          <K key={b} kind="stripe" x={286} y={y} fr={5.84} scale="center" aria={`Booth EQ ${b}`} note={BOOTH} p={BEQ.p(v(`booth_eq_${id}`, 0, 0))} def={0.5}
            fmt={(p) => dbFmt(BEQ.v(p))} on={(p) => set(`booth_eq_${id}`, 0, Math.abs(p - 0.5) < 0.012 ? 0 : BEQ.v(p))} />)}
        <K kind="red" x={286} y={253} fr={5.26} aria="Booth level" note={BOOTH} p={LEVEL.p(v("booth_db", 0, 0))} def={LEVEL.p(0)}
          fmt={(p) => dbFmt(LEVEL.v(p))} on={(p) => set("booth_db", 0, LEVEL.v(p))} />
      </g>
      <g role="group" aria-label="Cue A">
        {/* SPLIT CUE up: SOURCE balances Cue ↔ Mix; down: cue in the left ear, mix in the right (manual p. 8). The engine's
            split puts the (SOURCE-blended) cue bus left and the master right on a two-channel output. */}
        <Key cx={282.25} cy={270.75} r={3.75} lit={split} aria="Split cue" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
        <K kind="red" x={286} y={286.75} fr={5.84} aria="Cue/master mix" p={v("cue_mix", 0, 0)} def={0}
          fmt={(p) => (p < 0.02 ? "CUE" : p > 0.98 ? "MIX" : pct(p))} on={(p) => set("cue_mix", 0, p)} />
        <K kind="red" x={286} y={306.1} fr={5.26} aria="Headphone level" p={LEVEL.p(v("cue_db", 0, 0))} def={LEVEL.p(0)}
          fmt={(p) => dbFmt(LEVEL.v(p))} on={(p) => set("cue_db", 0, LEVEL.v(p))} />
      </g>
    </Unit>
  );
}
