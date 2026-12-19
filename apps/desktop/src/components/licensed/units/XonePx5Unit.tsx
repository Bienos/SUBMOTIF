// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (320 × 358 mm) replica of the 4+1 channel
// analogue club mixer with the internal FX engine, measured from the technical datasheet's top-panel drawing and coloured
// from the quick-start guide's top-down photo: CH A (MIC/AUX/USB) and channels 1–4 (INT/DUAL/EXT FX mode, FX SEND,
// PHONO/USB/LINE, GAIN, three-band total-kill EQ, X-FADE assign, FILTER, CUE, 12-LED meter, 60 mm fader), the headphone
// box under CH A, MASTER / BOOTH, MIX meters, EXT RTN and the VCF column (RESONANCE, HPF / BPF / LPF, FREQ, ON), and the
// FX column (PRE/POST, FX ASSIGN, FX X-FADE, TFT screen, FX SELECT, BEAT ◀ ▶, MODE, TAP, INTERVAL, DECAY, FOCUS, LEVEL,
// ON, CUE) with the CH FADER / XFADER curve switches. Behaviour follows the quick-start guide (AP10316_2) and the FX notes
// (V1.00): the sixteen FX run on the engine's beat FX (insert) or send/return bus (SEND) as the nearest honest equivalent
// (named in each control's title); RESO GATE, PITCH VERB and DISTORTION run on the engine's own PX5 types 38 / 39 / 40 (ADR-092). Controls needing hardware SUBMOTIF does not have (CH A inputs, input selectors, the
// external FX loop, MIDI clock out, the CONFIG menu) are drawn but disabled with the reason. No manufacturer logos or
// wordmarks are reproduced; the model name is plain text.
import { ComponentProps, ReactNode, useEffect, useRef, useState } from "react";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 320, H = 358;
const CX = [26.6, 70.0, 113.5, 157.0, 200.5];   // CH A, CH 1–4 axes (mm)
const DV = [48.4, 91.9, 135.5, 179.0, 222.5];   // channel divider lines
const MX = 241.6, FXX = 283.6;                  // master / filter column, FX column
const EQY = [101.5, 128.5, 155.3];              // HF / MF / LF
const INK = "#eef0ef", DIM = "#c6c9c7";
const FONT = "'DIN Condensed','Arial Narrow','Roboto Condensed','Helvetica Neue',Arial,sans-serif";
const CHA = "CH A microphone / AUX / USB input (no such input in SUBMOTIF)";

// ---------- static panel artwork (mm) ----------
const f = (n: number) => n.toFixed(2);
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
const txt = (x: number, y: number, s: string, size = 2.6, anchor = "middle", w = 700, fill = INK, extra = "") =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" font-family="${FONT}"${extra}>${s}</text>`;
const ticks = (x: number, y: number, r0: number, r1: number, n = 11, a0 = -135, a1 = 135, w = 0.45) =>
  Array.from({ length: n }, (_, i) => { const a = n === 1 ? a0 : a0 + ((a1 - a0) * i) / (n - 1); const [x0, y0] = pt(x, y, r0, a), [x1, y1] = pt(x, y, r1, a);
    return `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`; }).join("");
/** EQ scale: small dots round the knob, a ▼ at 12 o'clock, ∞ / +6 at the ends. */
const eqScale = (x: number, y: number) => Array.from({ length: 11 }, (_, i) => { const a = -135 + 27 * i; if (i === 5) return "";
  const [a1, b1] = pt(x, y, 10.4, a); return `<circle cx="${f(a1)}" cy="${f(b1)}" r=".42" fill="${INK}"/>`; }).join("")
  + `<path d="M${f(x - 1)} ${f(y - 11.4)}h2l-1 1.6z" fill="${INK}"/>`
  + `<path d="M${f(x - 7.2)} ${f(y + 8.4)}l-1 1.3h-1.6M${f(x + 7.2)} ${f(y + 8.4)}l1 1.3h1.6" fill="none" stroke="${INK}" stroke-width=".4"/>`
  + txt(x - 11.6, y + 10.6, "∞", 2.6) + txt(x + 11.8, y + 10.6, "+6", 2.4);
const nums = (x: number, y: number, r: number, labels: string[], size = 2.2, a0 = -135, a1 = 135) =>
  labels.map((l, i) => { const [a, b] = pt(x, y, r, a0 + ((a1 - a0) * i) / (labels.length - 1)); return txt(a, b + size * 0.36, l, size); }).join("");
const hatch = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#px5-hatch)"/>`;
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.3" fill="url(#px5-screw)" stroke="#55585a" stroke-width=".3"/><circle cx="${x}" cy="${y}" r="1" fill="#3b3e40"/>`;
const nut = (x: number, y: number, r = 3.4) => `<path d="M${f(x + r)} ${y}l${f(-r / 2)} ${f(r * 0.866)}h${f(-r)}l${f(-r / 2)} ${f(-r * 0.866)}l${f(r / 2)} ${f(-r * 0.866)}h${f(r)}z" fill="#2a2c2b" stroke="#6b6e6d" stroke-width=".35"/><circle cx="${x}" cy="${y}" r="${f(r * 0.66)}" fill="#0b0c0b" stroke="#3c3f3e" stroke-width=".3"/>`;
const line = (x0: number, y0: number, x1: number, y1: number, w = 0.45, c = DIM) => `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const MLAB = ["!", "+9", "+6", "+3", "0", "-3", "-6", "-9", "-12", "-16", "-20", "-25"];
const meterFrame = (x: number, y0: number, y1: number) => `<rect x="${f(x - 4.3)}" y="${y0}" width="8.6" height="${f(y1 - y0)}" rx="1.6" fill="#0c0d0c" stroke="${DIM}" stroke-width=".5"/>`;
const meterScale = (x: number, y: number, anchor = "end") => MLAB.map((l, i) => txt(x, y + i * 4 + 0.8, l, 2.1, anchor, 700)).join("");

const BG = `<defs>
<linearGradient id="px5-pan" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#161815"/><stop offset=".5" stop-color="#141613"/><stop offset="1" stop-color="#121311"/></linearGradient>
<pattern id="px5-hatch" width="1.3" height="1.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.3" height="1.3" fill="#191b18"/><rect x=".25" y=".25" width=".8" height=".8" fill="#20221f"/></pattern>
<radialGradient id="px5-knob" cx="42%" cy="36%" r="72%"><stop stop-color="#3a3b3a"/><stop offset=".6" stop-color="#1b1c1b"/><stop offset="1" stop-color="#0b0b0b"/></radialGradient>
<radialGradient id="px5-screw" cx="40%" cy="35%" r="70%"><stop stop-color="#d7d9da"/><stop offset="1" stop-color="#7a7d80"/></radialGradient>
<linearGradient id="px5-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3b3c"/><stop offset=".45" stop-color="#151616"/><stop offset="1" stop-color="#060606"/></linearGradient>
<linearGradient id="px5-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#070707"/><stop offset=".5" stop-color="#303132"/><stop offset="1" stop-color="#070707"/></linearGradient>
</defs>
<rect x="0" y="0" width="${W}" height="${H}" rx="3.5" fill="url(#px5-pan)" stroke="#2e302e" stroke-width=".8"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="none" stroke="#1f211f" stroke-width=".5"/>
${CX.map((x) => hatch(x - 20, 15.6, 40, 36.8)).join("")}${hatch(10.5, 223.5, 32.3, 117.5)}
${[[15.6, 78.6], [79.6, 151.8], [152.8, 181.4], [182.4, 236.6], [237.6, 309.8]].map(([a, b]) => hatch(257.6, a, 52.6, b - a)).join("")}
${DV.map((x) => line(x, 16, x, 303, 0.5, "#d3d6d4")).join("")}
${[[70, 6.2], [250, 6.2], [6.2, 70.2], [314, 70.2], [6.2, 288], [314, 288], [91, 337.5], [193, 337.5], [70, 352.7], [250, 352.7]].map(([x, y]) => screw(x, y)).join("")}
${[91.9, 135.5, 179.0].map((x) => nut(x, 208.7)).join("")}${CX.slice(1).map((x) => nut(x - 11.7, 287.2, 3.2)).join("")}${nut(264.6, 341.6, 3.4)}
${CX.map((x, i) => `<circle cx="${f(x + 17.3)}" cy="19.3" r="2.9" fill="#a3a5a4"/>${txt(x + 17.3, 20.5, i ? String(i) : "A", 3.2, "middle", 800, "#151715")}
${txt(x, 21.2, "DUAL", 2.6)}${txt(x - 11.6, 27.6, "INT", 2.6)}${txt(x + 10.3, 27.6, "EXT", 2.6, "start")}
${txt(x - 15.8, 44.8, "FX", 3.8, "middle", 800)}${txt(x + 8.2, 38, "SEND", 2.6, "start")}${ticks(x, 42.8, 6.2, 7.6)}
<path d="M${f(x - 5.2)} ${f(48.3)}l-1 1.3h-1.4M${f(x + 5.2)} ${f(48.3)}l1 1.3h1.4" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(x - 8.8, 51.2, "∞", 2.4)}${txt(x + 9.4, 51.2, "+6", 2)}
${txt(x, 55, "USB", 2.6)}${txt(x - 12.9, 61, i ? "PHONO" : "MIC", 2.6)}${txt(x + 11.4, 61, "LINE", 2.6)}
${txt(x, 68.4, "0", 2.2)}${txt(x + 7.2, 71.7, "GAIN", 2.6, "start")}${ticks(x, 75.7, 6.2, 7.6)}
<path d="M${f(x - 5.2)} ${f(81.2)}l-1 1.3h-1.4M${f(x + 5.2)} ${f(81.2)}l1 1.3h1.4" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(x - 8.8, 84.1, "∞", 2.4)}${txt(x + 10, 84.1, "+10", 2)}
${EQY.map((y, k) => eqScale(x, y) + txt(x + 16.2, y - 6.2, ["HF", "MF", "LF"][k], 3.2, "middle", 800)).join("")}`).join("")}
${txt(26.6, 170.8, "CH", 2.6)}${txt(15.1, 177.2, "ON", 2.6)}${txt(38.2, 177.2, "OFF", 2.6)}<circle cx="40.3" cy="80.9" r="1.1" fill="#160a0a" stroke="${INK}" stroke-width=".35"/>${txt(40.3, 78.6, "PK!", 1.9)}
${CX.slice(1).map((x) => txt(x, 170.8, "OFF", 2.6) + txt(x - 11.5, 177.4, "X", 2.8) + txt(x + 11.5, 177.4, "Y", 2.8) + txt(x, 184.6, "X-FADE", 2.6)
  + meterFrame(x - 11.7, 227, 278) + meterScale(x - 16.9, 230.8)
  + `<rect x="${f(x + 5.2)}" y="231" width="2.6" height="70" rx="1" fill="#070707" stroke="#4a4d4c" stroke-width=".4"/>`
  + Array.from({ length: 15 }, (_, i) => { const y = 235.5 + i * 4.357, thick = i === 0 || i === 14; return line(x - 0.2, y, x + 3.8, y, thick ? 0.8 : 0.4, INK); }).join("")
  + screw(x + 6.5, 225.7) + screw(x + 6.5, 305.9)).join("")}
${txt(26.6, 230, "SPLIT", 2.6)}${txt(15, 235.9, "ON", 2.6)}${txt(38.3, 235.9, "OFF", 2.6)}${ticks(26.6, 262.2, 5.6, 7, 9, -120, 120)}${txt(20.2, 268.7, "CUE", 2.5)}${txt(34.2, 268.7, "MIX", 2.5)}
${nums(26.6, 288.3, 8.4, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"], 2.1)}${txt(26.6, 299.3, "PHONES", 2.6)}
<g transform="translate(26.6 314.8)"><path d="M7.2 0L3.6 6.2H-3.6L-7.2 0L-3.6-6.2H3.6Z" fill="url(#px5-screw)" stroke="#5e6163" stroke-width=".4"/><circle r="5.2" fill="#2b2c2d"/><circle r="3.1" fill="#050505"/></g>
<circle cx="21.2" cy="334.6" r="3.2" fill="url(#px5-screw)" stroke="#5e6163" stroke-width=".3"/><circle cx="21.2" cy="334.6" r="1.7" fill="#050505"/>
<path d="M24.6 334.6H32.6M33.6 316.7H37.2V330.4" fill="none" stroke="${DIM}" stroke-width=".45"/>
<g transform="translate(37.2 334.3)" fill="none" stroke="${INK}" stroke-width=".6"><path d="M-2.2 1.2V0a2.2 2.2 0 0 1 4.4 0V1.2"/><rect x="-2.7" y=".6" width="1.1" height="2" rx=".4" fill="${INK}"/><rect x="1.6" y=".6" width="1.1" height="2" rx=".4" fill="${INK}"/></g>
${nums(MX, 43.3, 9, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], 2.1)}${ticks(MX, 43.3, 5.8, 6.8)}${txt(MX, 53.9, "MASTER", 2.7)}
${nums(MX, 68.5, 9, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], 2.1)}${ticks(MX, 68.5, 5.8, 6.8)}${txt(MX, 79.1, "BOOTH", 2.7)}
${txt(MX, 88.1, "L &#8211;MIX&#8211; R", 2.4)}${meterFrame(235.1, 91, 142)}${meterFrame(248.2, 91, 142)}${meterScale(MX, 94.3, "middle")}${txt(MX, 147.4, "CUE &#8211; SPLIT &#8211; PRG", 2.1)}
${ticks(MX, 164.5, 6.2, 7.6)}<path d="M${f(MX - 5.2)} 170l-1 1.3h-1.4M${f(MX + 5.2)} 170l1 1.3h1.4" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(MX - 8.8, 172.9, "∞", 2.4)}${txt(MX + 9.4, 172.9, "+6", 2)}
${txt(MX, 176.6, "EXT", 2.7)}${txt(MX, 180.3, "RTN", 2.7)}${line(MX, 182.2, MX, 186.2, 0.5, INK)}${line(MX, 198.6, MX, 202.6, 0.5, INK)}
${txt(MX, 206.4, "RESONANCE", 2.7)}${ticks(MX, 218.5, 8.6, 10.2)}<path d="M${f(MX - 6.6)} 225.2l-1 1.3h-1.4M${f(MX + 6.6)} 225.2l1 1.3h1.4" fill="none" stroke="${INK}" stroke-width=".4"/>
${txt(MX - 11, 228.6, "MILD", 2.5)}${txt(MX + 11.6, 228.6, "WILD", 2.5)}
${txt(MX - 6.5, 302.2, "FREQ", 2.7)}${[[-90, 0.9], [-50, 1.1], [0, 1.45], [45, 1.95], [90, 2.4], [135, 2.75]].map(([a, r]) => { const [p, q] = pt(MX, 315.2, a === 0 ? 11.6 : 11.2 + r * 0.6, a); return `<circle cx="${f(p)}" cy="${f(q)}" r="${r}" fill="#eef0ef"/>`; }).join("")}
${txt(MX - 7.4, 326.8, "20Hz", 2.2)}${txt(MX + 8.2, 330, "20kHz", 2.2)}
${txt(FXX, 21.6, "X O N E : F X", 2.6)}${txt(272.5, 35.4, "PRE", 2.6)}${txt(272.5, 56.4, "POST", 2.6)}${txt(0, 0, "SEND", 2.4, "middle", 700, INK, ` transform="translate(265.4 43.3) rotate(-90)"`)}
<path d="M${f(pt(294.3, 43.4, 9.1, -60)[0])} ${f(pt(294.3, 43.4, 9.1, -60)[1])}A9.1 9.1 0 0 1 ${f(pt(294.3, 43.4, 9.1, 60)[0])} ${f(pt(294.3, 43.4, 9.1, 60)[1])}" fill="none" stroke="${INK}" stroke-width=".45"/>
${[-90, -60, -30, 0, 30, 60, 90].map((a) => ticks(294.3, 43.4, 8.3, 9.8, 1, a, a)).join("")}
${txt(282.8, 45.2, "A", 2.6)}${txt(284.6, 38.4, "1", 2.4)}${txt(288.7, 34, "2", 2.4)}${txt(294.3, 32.4, "3", 2.4)}${txt(300.2, 34, "4", 2.4)}${txt(304.6, 39.4, "MASTER", 1.9, "start")}${txt(304.9, 44.6, "SEND", 1.9, "start")}
${txt(294.3, 56.4, "FX ASSIGN", 2.6)}${txt(FXX, 61.4, "OFF", 2.6)}${txt(272.4, 68.3, "X", 2.8)}${txt(294.8, 68.3, "Y", 2.8)}${txt(FXX, 74.5, "FX X-FADE", 2.6)}
<rect x="260.4" y="81.4" width="27.7" height="27.6" rx="1.4" fill="#060706" stroke="#3a3c3b" stroke-width=".5"/>
${txt(301.3, 107.6, "FX SELECT", 2.6)}${txt(301.3, 110.6, "(HOLD) CONFIG ▼", 1.7)}
<path d="M272.5 120.6V118.6H280M287.2 118.6H294.6V120.6" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(FXX, 119.6, "BEAT", 2.3)}
${txt(294.6, 149.9, "(HOLD) AUTO", 1.7)}${txt(FXX, 177.6, "INTERVAL", 2.7)}
${ticks(FXX, 192.4, 6, 7.4)}${txt(FXX, 202.8, "DECAY", 2.7)}${ticks(FXX, 221.6, 6, 7.4)}<path d="M${FXX - 0.9} 212.2h1.8l-.9 1.4z" fill="${INK}"/>${txt(FXX, 232.3, "FOCUS", 2.7)}
${ticks(FXX, 251.6, 7.6, 9.2)}<path d="M${f(FXX - 6.2)} 258.2l-1.2 1.4h-1.6M${f(FXX + 6.2)} 258.2l1.2 1.4h1.6" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(FXX, 264.9, "LEVEL", 2.7)}
<g fill="none" stroke="${INK}" stroke-width=".5" stroke-linecap="round"><path d="M274.2 316.4l4.6-1.6M282.6 316.4l2.3-.9l1.7-1.6M291.4 316.4l2.5-.3l.4-1.9"/>
<path d="M276.4 318l2.1 1.5M283.6 317.8v2M290.8 318l-2.1 1.5"/>
<path d="M273.6 330.4l4.4 1.6M273.6 332l4.4-1.6M280.8 332.4l1.2-2.4h3.2l1.2 2.4M290.1 332.4v-2.6h4.3v2.6"/>
<path d="M276.4 333.2l2.1 1.5M283.6 333v2M290.8 333.2l-2.1 1.5"/></g>
${txt(292.4, 325.3, "CH FADER", 2.6, "start")}${txt(292.4, 340.4, "XFADER", 2.6, "start")}
${txt(105, 342.2, "X", 5.8, "middle", 800)}${txt(181.3, 342.2, "Y", 5.8, "middle", 800)}
<rect x="115.5" y="336.3" width="53" height="2.6" rx="1" fill="#060606" stroke="#4a4d4c" stroke-width=".4"/>`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
/** Black rubber knob with a white (or illuminated) pointer line; `r` = body radius. */
function PKnob(p: KP & { r: number; glow?: string }) {
  return (
    <>
      <SKnob skirt="#090909" ring="#000" tick="none" face="url(#px5-knob)" capFill="url(#px5-knob)" capScale={1.25} pointer={p.glow ?? "#f2f3f2"} {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.86} fill="none" stroke="#262726" strokeWidth={p.r * 0.18} strokeDasharray=".45 .45"
        opacity={p.disabled || !p.onChange ? 0.5 : 1} style={{ pointerEvents: "none" }} />
    </>
  );
}
const Dead = ({ x, y, r, why, aria }: { x: number; y: number; r: number; why: string; aria: string }) =>
  <PKnob x={x} y={y} r={r} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;
/** Centre-detented pot: position 0…1 ↔ dB, piecewise linear through 0 dB at `at`. */
const toDb = (p: number, lo: number, hi: number, at = 0.5) => (p < at ? lo * (1 - p / at) : hi * ((p - at) / (1 - at)));
const toPos = (db: number, lo: number, hi: number, at = 0.5) => (db <= lo ? 0 : db < 0 ? at * (1 - db / lo) : at + (1 - at) * Math.min(1, db / hi));

/** Soft silicone key, backlit in its colour: tone = [unlit face, lit face]. */
const TONES: Record<string, [string, string]> = {
  filter: ["#8a93c9", "#5d78ff"], cue: ["#b48796", "#ff5577"], on: ["#86a690", "#55f07e"], type: ["#9a9ca6", "#ff9a5c"],
  beat: ["#a19eba", "#e9e7ff"], tap: ["#a3949b", "#ff4e4e"], white: ["#a19eba", "#dcdaf4"], cyan: ["#a19eba", "#53e8ff"], green: ["#a19eba", "#62f58a"],
};
function PKey({ cx, cy, label, tone, lit, blink, w = 16, h = 9, size = 3.2, ...rest }: { cx: number; cy: number; label: ReactNode; tone: keyof typeof TONES; lit?: boolean; blink?: boolean; w?: number; h?: number; size?: number;
  aria: string; onClick?: () => void; onDown?: () => void; onUp?: () => void; disabled?: boolean; title?: string }) {
  const [off, on] = TONES[tone];
  return <SPush x={cx - w / 2} y={cy - h / 2} w={w} h={h} rx={1.6} label={label} size={size} lit={lit} blink={blink} color={on} fill={off} ring="#0d0e0d" ringWidth={0.55}
    textColor="#161716" litText="#161716" {...rest} />;
}

/** Black slide switch with the two white stripes on its lever; `names` left → right (or top → bottom). */
function Sw({ x, y, w = 12.8, h = 7.4, vertical, names, values, value, onPick, aria, title }: { x: number; y: number; w?: number; h?: number; vertical?: boolean; names: string[]; values: number[]; value: number;
  onPick?: (v: number) => void; aria: string; title?: string }) {
  const k = Math.max(0, values.indexOf(value)), live = !!onPick, n = names.length;
  const L = vertical ? h : w, lv = L * (n === 3 ? 0.36 : 0.46), p0 = -L / 2 + 0.6 + ((L - 1.2 - lv) * k) / (n - 1);
  const lx = vertical ? x - w / 2 + 0.6 : x + p0, ly = vertical ? y + p0 : y - h / 2 + 0.6, lw = vertical ? w - 1.2 : lv, lh = vertical ? lv : h - 1.2;
  return (
    <g role="radiogroup" aria-label={aria} className={live ? "" : "dead"}>
      {title && <title>{title}</title>}
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1} fill="#080808" stroke="#3c3e3d" strokeWidth={0.4} />
      <rect x={lx} y={ly} width={lw} height={lh} rx={0.6} fill="#1d1e1e" stroke="#000" strokeWidth={0.3} />
      {[0.33, 0.67].map((q) => vertical
        ? <rect key={q} x={lx + 0.8} y={ly + lh * q - 0.35} width={lw - 1.6} height={0.7} rx={0.3} fill="#d9dbda" />
        : <rect key={q} x={lx + lw * q - 0.35} y={ly + 0.8} width={0.7} height={lh - 1.6} rx={0.3} fill="#d9dbda" />)}
      {names.map((nm, i) => (
        <rect key={i} x={vertical ? x - w / 2 - 1 : x - w / 2 + (i * w) / n} y={vertical ? y - h / 2 + (i * h) / n : y - h / 2 - 1} width={vertical ? w + 2 : w / n} height={vertical ? h / n : h + 2} fill="transparent"
          role="radio" aria-label={`${aria}: ${nm}`} aria-checked={i === k} aria-disabled={!live} tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }}
          onClick={live ? () => onPick!(values[i]) : undefined}
          onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(values[i]); } } : undefined} />
      ))}
    </g>
  );
}

/** 12-LED bar meter (−25 … +9, !); 0 = −12 dBFS. */
const MDB = [-37, -32, -28, -24, -21, -18, -15, -12, -9, -6, -3, -1];
function PMeter({ x, y, peak, label }: { x: number; y: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const on = db >= t, c = i >= 10 ? "#ff3d33" : i >= 7 ? "#ffb02e" : "#3dff5e", off = i >= 10 ? "#2e2928" : i >= 7 ? "#2d2b27" : "#272a27";
        return <rect key={i} x={x - 2.5} y={y - i * 4 - 1.15} width={5} height={2.3} rx={0.4} fill={on ? c : off} stroke="#5c5f5d" strokeWidth={0.2}
          style={on ? { filter: `drop-shadow(0 0 .8px ${c})` } : undefined} />;
      })}
    </g>
  );
}

/** Detented rotary selector (FX ASSIGN); positions below `min` cannot be reached. */
function Rot({ x, y, r, angles, names, value, min, onPick, aria, title }: { x: number; y: number; r: number; angles: number[]; names: string[]; value: number; min: number; onPick: (i: number) => void; aria: string; title: string }) {
  const drag = useRef<{ y: number; i: number } | null>(null);
  const pick = (i: number) => { const j = Math.max(min, Math.min(names.length - 1, i)); if (j !== value) onPick(j); };
  const a = angles[value];
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuemin={min} aria-valuemax={names.length - 1} aria-valuenow={value} aria-valuetext={names[value]} style={{ cursor: "ns-resize" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { pick(value + 1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { pick(value - 1); e.preventDefault(); }
        if (e.key === "Home") pick(min); if (e.key === "End") pick(names.length - 1);
      }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, i: value }; }}
      onPointerMove={(e) => { if (drag.current) pick(drag.current.i + Math.round((drag.current.y - e.clientY) / 14)); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
      <title>{title}</title>
      <circle cx={x} cy={y} r={r} fill="#090909" stroke="#000" strokeWidth={0.6} />
      <circle cx={x} cy={y} r={r * 0.78} fill="url(#px5-knob)" stroke="#2a2b2a" strokeWidth={0.6} />
      <line x1={pt(x, y, r * 0.15, a)[0]} y1={pt(x, y, r * 0.15, a)[1]} x2={pt(x, y, r * 0.78, a)[0]} y2={pt(x, y, r * 0.78, a)[1]} stroke="#f2f3f2" strokeWidth={1.2} strokeLinecap="round" />
    </g>
  );
}

/** Push encoder (FX SELECT): turn = scroll, push = select, push + hold = CONFIG. */
function Enc({ x, y, r, aria, valuetext, index, count, onStep, onPush, onHold, title }: { x: number; y: number; r: number; aria: string; valuetext: string; index: number; count: number;
  onStep: (d: number) => void; onPush: () => void; onHold: () => void; title: string }) {
  const st = useRef<{ y: number; moved: boolean; held: boolean; t: number | null } | null>(null);
  const kt = useRef<{ held: boolean; t: number | null } | null>(null);
  const begin = (ref: typeof kt) => { const o = { held: false, t: null as number | null }; o.t = window.setTimeout(() => { o.held = true; onHold(); }, 1000); ref.current = o as any; };
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={index} aria-valuetext={valuetext} style={{ cursor: "pointer" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { onStep(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { onStep(-1); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); begin(kt); }
      }}
      onKeyUp={(e) => { if ((e.key === "Enter" || e.key === " ") && kt.current) { const k = kt.current; kt.current = null; if (k.t) window.clearTimeout(k.t); if (!k.held) onPush(); } }}
      onWheel={(e) => { onStep(e.deltaY > 0 ? -1 : 1); }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } const o = { y: e.clientY, moved: false, held: false, t: null as number | null };
        o.t = window.setTimeout(() => { if (!o.moved) { o.held = true; onHold(); } }, 1000); st.current = o; }}
      onPointerMove={(e) => { const o = st.current; if (!o) return; const d = Math.trunc((o.y - e.clientY) / 10); if (d) { o.moved = true; o.y -= d * 10; onStep(d); } }}
      onPointerUp={() => { const o = st.current; st.current = null; if (!o) return; if (o.t) window.clearTimeout(o.t); if (!o.moved && !o.held) onPush(); }}
      onPointerCancel={() => { const o = st.current; st.current = null; if (o?.t) window.clearTimeout(o.t); }}>
      <title>{title}</title>
      <circle cx={x} cy={y} r={r + 0.9} fill="none" stroke="#3a3c3b" strokeWidth={0.5} />
      <circle cx={x} cy={y} r={r} fill="#0a0a0a" stroke="#000" strokeWidth={0.5} />
      <circle cx={x} cy={y} r={r * 0.82} fill="url(#px5-knob)" />
      {Array.from({ length: 24 }, (_, i) => { const [a, b] = pt(x, y, r * 0.9, i * 15); return <circle key={i} cx={a} cy={b} r={0.28} fill="#2c2d2c" />; })}
    </g>
  );
}

// ---------- the XONE:FX library (FX notes V1.00) and its engine equivalents ----------
type Fam = "delay" | "mod" | "tape" | "reverb" | "agate" | "rgate" | "flanger" | "pverb" | "twarp" | "dist";
const FXL: [string, Fam][] = [["MASIF-Q DELAY", "delay"], ["PCM DELAY", "delay"], ["FILTER DELAY", "delay"], ["DLY & RVB", "delay"], ["MOD DELAY", "mod"], ["TAPE ECHO", "tape"],
  ["CLEAN PLATE", "reverb"], ["SWELL VERB", "reverb"], ["CONCRT HALL", "reverb"], ["TILED ROOM", "reverb"], ["ATTACK GATE", "agate"], ["RESO GATE", "rgate"],
  ["FLANGER", "flanger"], ["PITCH VERB", "pverb"], ["TIMEWARP", "twarp"], ["DISTORTION", "dist"]];
const B10 = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 3 / 2, 2, 4], B9 = B10.slice(0, 9), BF = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 3 / 2, 2, 4, 8, 16, 32];
type Spec = { beats: number[] | null; ms: [number, number] | null; iv: string; decay: string; focus: string; blue: boolean };
const SPEC: Record<Fam, Spec> = {
  delay: { beats: B10, ms: [7, 2730], iv: "TIME", decay: "REGEN", focus: "FILTER", blue: false },
  mod: { beats: B9, ms: [7, 2730], iv: "TIME", decay: "REGEN", focus: "LFO SPEED", blue: true },
  tape: { beats: null, ms: [60, 1000], iv: "REPEAT RATE", decay: "INTENSITY", focus: "TONE", blue: false },
  reverb: { beats: null, ms: null, iv: "DIFFUSION", decay: "DECAY TIME", focus: "FILTER", blue: false },
  agate: { beats: B10, ms: [7, 2730], iv: "TIME", decay: "ATTACK", focus: "FILTER", blue: false },
  rgate: { beats: B10, ms: [7, 2730], iv: "TIME", decay: "RELEASE", focus: "FREQUENCY", blue: true },
  flanger: { beats: BF, ms: [30, 19200], iv: "TIME", decay: "RESONANCE", focus: "DEPTH", blue: true },
  pverb: { beats: null, ms: null, iv: "HF SLOPE", decay: "DECAY TIME", focus: "SEMITONES", blue: true },
  twarp: { beats: B9, ms: [7, 2730], iv: "TIME", decay: "FEEDBACK", focus: "SEMITONES", blue: true },
  dist: { beats: null, ms: null, iv: "", decay: "DRIVE", focus: "LPF", blue: true },
};
/** Engine equivalent (beat FX type id and name) used when the FX is inserted on a channel / master. */
const BEAT_NAMES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL", "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS",
  "TIME SWEEP ECHO", "DUCKING ECHO", "ECHO OUT", "FILL OUT", "HELIX OUT", "HP FILTER", "LP FILTER", "FADER SYNTH", "BACK SPIN", "TIMEWARP",
  "ENIGMA JET", "STRETCH", "BIT CRUSH", "REV ROLL", "BEAT BREAK", "SCRATCH", "PUMPER", "ONE-SHOT SPIN", "ONE-SHOT BRAKE", "KILL", "FADER PITCH", "RESO GATE", "PITCH VERB", "DISTORTION"];
const beatType = (fam: Fam, decay: number) => fam === "delay" || fam === "tape" ? (decay < 0.02 ? 0 : 1)
  : fam === "mod" ? 3 : fam === "reverb" || fam === "agate" ? 4 : fam === "rgate" ? 38 : fam === "flanger" ? 6 : fam === "pverb" ? 39 : fam === "twarp" ? 26 : 40;
const SEND_BUS: Fam[] = ["delay", "mod", "tape", "reverb", "agate"];  // families the engine's send/return bus can run in SEND mode
const fracTxt = (b: number) => (b >= 1 ? `${b}/1` : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
/** → engine beat_fx_param (−1 = the type's default): DECAY = REGEN / INTENSITY = ECHO feedback, MOD DELAY regen = SPIRAL
 *  feedback, FLANGER resonance = flanger feedback, RESO GATE release = the resonator's decay (Q), TIMEWARP feedback amount =
 *  TIMEWARP feedback (the pitch-shifted repeats), DISTORTION drive; PITCH VERB's INTERVAL = the reverb's HF slope. */
const decayParam = (fam: Fam, decay: number, iv: number) => (fam === "pverb" ? iv : fam === "delay" || fam === "tape" || fam === "mod" || fam === "flanger" || fam === "rgate" || fam === "twarp" || fam === "dist" ? decay : -1);
/** RESO GATE FOCUS → resonator frequency: beat_fx_focus 0 … 1 = 80 Hz … 5.1 kHz (80 · 2^(6·focus), centre ≈ 640 Hz). */
const rgFocus = (y: number) => (y + 1) / 2;
const rgHz = (y: number) => 80 * 2 ** (6 * rgFocus(y));
/** DISTORTION FOCUS = low-pass frequency (the FX notes give no range): fully clockwise = open (filter off), turning back
 *  lowers the cut-off on a log taper to 200 Hz (engine beat_fx_lpf 0 … 1 = off … 200 Hz; centre = 2 kHz). */
const distLpf = (y: number) => 1 - (y + 1) / 2;
const distHz = (y: number) => 20000 * 0.01 ** Math.min(1, Math.max(0, distLpf(y)));
/** FOCUS (LPF ← OFF → HPF) on the beat FX: which bands carry the effect (the rest stay dry). */
const focusBands = (x: number) => (x < -0.66 ? 1 : x < -0.08 ? 3 : x <= 0.08 ? 7 : x <= 0.66 ? 6 : 4);
const ASSIGN = ["A", "1", "2", "3", "4", "MASTER", "SEND"], ASSIGN_ANG = [-90, -60, -30, 0, 30, 60, 90];

export function XonePx5Unit({ n, v, set, t, profile }: MixerProps) {
  // ---- VCF (one filter, combinable types; LPF selected at power-up)
  const [sel, setSel] = useState(1);
  const mask = v("filter_mode", 0, 0), types = mask || sel;
  const pick = (m: number) => { const nm = (types ^ m) || types; setSel(nm); if (mask) set("filter_mode", 0, nm); };
  const split = v("output_mode", 0, 0) === 3;

  // The unit's fixed signal path: post-EQ cue, one VCF without LFO / crunch / extra LPF. Applied once when shown.
  useEffect(() => {
    const fix = (id: string, tg: number, def: number, want: number) => { if (Math.abs(v(id, tg, def) - want) > 1e-6) set(id, tg, want); };
    fix("cue_pre_eq", 0, 0, 0); fix("filter_lfo_depth", 0, 0, 0); fix("filter_crunch", 0, 0, 0); fix("filter_lp", 0, 20000, 20000);
    for (let c = 0; c < 4; c++) { if (v("filter_assign", c, 0) === 2) set("filter_assign", c, 1); fix("color", c, 0, 0); fix("comp", c, 0, 0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- XONE:FX state (the unit's own settings; the engine is driven from them below)
  const [fxI, setFxI] = useState(0);                       // selected effect
  const [menu, setMenu] = useState<number | null>(null);  // FX menu open: highlighted entry
  const [config, setConfig] = useState(false);            // (HOLD) CONFIG page
  const [assign, setAssign] = useState(() => { const tg = v("beat_fx_target", 0, 64); const i = [1, 2, 4, 8].indexOf(tg); return i >= 0 ? i + 1 : 5; });
  const [pre, setPre] = useState(false);                  // FX SEND PRE / POST
  const [fxXf, setFxXf] = useState(0);                    // FX X-FADE: 0 OFF, 1 X, 2 Y
  const [modeSw, setModeSw] = useState([0, 0, 0, 0, 0]);  // per channel INT 0 / DUAL 1 / EXT 2
  const [sends, setSends] = useState(() => [0, 1, 2, 3].map((c) => v("send", c, 0)));
  const [beat, setBeat] = useState(1 / 2);
  const [ivU, setIvU] = useState(0.5);                    // INTERVAL position (saved globally for FX recall)
  const [ivOn, setIvOn] = useState(false);                // INTERVAL in use (lit white) instead of the BEAT fraction
  const [decay, setDecay] = useState(0.5);
  const [focus, setFocus] = useState(0);
  const [level, setLevel] = useState(() => v("beat_fx_depth", 0, 0.5));
  const [fxOn, setFxOn] = useState(() => v("beat_fx_on", 0, 0) > 0.5);
  const [fxCue, setFxCue] = useState(() => v("beat_fx_cue", 0, 0) > 0.5 || v("master_cue", 0, 0) > 0.5);
  const [mode, setMode] = useState(0);                    // 0 BEAT (white) · 1 BEND (cyan) · 2 MIDI CLOCK (green)
  const [name, fam] = FXL[fxI];
  const spec = SPEC[fam];
  const sendMode = assign === 6;
  const bus = sendMode && SEND_BUS.includes(fam);         // runs on the send/return bus

  // BPM clock (one clock for the whole unit, as in the FX notes): AUTO = the master deck's tempo, TAP = tapped tempo (beat_fx_bpm > 0)
  const master = t?.decks?.find((d) => d?.is_master && d.bpm > 0);
  const lastBpm = useRef(120);
  if (master) lastBpm.current = master.bpm * (master.rate || 1);   // the tempo the engine follows = track BPM × the deck's tempo rate
  const bpmSet = v("beat_fx_bpm", 0, 0);
  const baseBpm = useRef(0);
  const [bend, setBend] = useState(0);
  const tapMode = bend ? baseBpm.current > 0 : bpmSet > 0;
  const bpm = bpmSet > 0 ? bpmSet : lastBpm.current;
  const beatMs = 60000 / bpm;
  const ms = spec.ms ? spec.ms[0] * (spec.ms[1] / spec.ms[0]) ** ivU : 0;
  const useMs = spec.ms != null && (ivOn || !spec.beats);
  const beats = spec.beats ? spec.beats.reduce((a, b) => (Math.abs(b - beat) < Math.abs(a - beat) ? b : a), spec.beats[0]) : 0;
  const timeBeats = useMs ? ms / beatMs : beats;
  const taps = useRef<number[]>([]);
  const tapHold = useRef<number | null>(null);
  const onTapDown = () => {
    const now = performance.now(), last = taps.current[taps.current.length - 1];
    taps.current = (last != null && now - last < 2000 ? [...taps.current, now] : [now]).slice(-6);
    if (taps.current.length >= 2) {
      const d = taps.current.slice(1).map((p, i) => p - taps.current[i]);
      set("beat_fx_bpm", 0, Math.round(Math.min(300, Math.max(40, 60000 / (d.reduce((a, b) => a + b, 0) / d.length))) * 10) / 10);
    }
    tapHold.current = window.setTimeout(() => { tapHold.current = null; taps.current = []; set("beat_fx_bpm", 0, 0); }, 1000);  // (HOLD) AUTO
  };
  const onTapUp = () => { if (tapHold.current) { window.clearTimeout(tapHold.current); tapHold.current = null; } };
  const bendDown = (dir: number) => { baseBpm.current = bpmSet; setBend(dir); set("beat_fx_bpm", 0, Math.round(bpm * (1 + 0.03 * dir) * 10) / 10); };
  const bendUp = () => { if (bend) { set("beat_fx_bpm", 0, baseBpm.current); setBend(0); } };
  const stepBeat = (dir: number) => {
    if (!spec.beats) return;
    const i = spec.beats.indexOf(beats), j = Math.max(0, Math.min(spec.beats.length - 1, i + dir));
    setBeat(spec.beats[j]); setIvOn(false);
  };
  useEffect(() => () => { if (tapHold.current) window.clearTimeout(tapHold.current); }, []);

  // crossfader side gains (engine curves), for FX X-FADE
  const xp = v("xf_pos", 0, 0), xc = v("xf_curve", 0, 0), tt = (xp + 1) / 2;
  const gA = xc === 1 ? (tt <= 0.96 ? 1 : (1 - tt) / 0.04) : xc === 2 ? Math.min(1, 2 * (1 - tt)) : Math.cos((tt * Math.PI) / 2);
  const gB = xc === 1 ? (tt >= 0.04 ? 1 : tt / 0.04) : xc === 2 ? Math.min(1, 2 * tt) : Math.sin((tt * Math.PI) / 2);
  const xfK = fxXf === 1 ? gA : fxXf === 2 ? gB : 1;
  const fc = v("fader_curve", 0, 0);
  const fgain = (x: number) => (fc === 1 ? x * x : fc === 2 ? Math.min(1, x * 6) : x);
  // what each channel sends to the internal FX (INT / DUAL; EXT goes to the external loop only); PRE = pre-fader level
  const intSend = [0, 1, 2, 3].map((c) => (c < n && modeSw[c + 1] !== 2 ? sends[c] : 0));
  const effSend = intSend.map((s, c) => (pre ? Math.min(1, s / Math.max(1e-3, fgain(v("fader", c, 1)))) : s));

  // ---- the engine values this unit's settings call for (written below; only changed values are sent)
  const want: [string, number, number][] = [];
  {
    const w = (id: string, tg: number, x: number) => want.push([id, tg, x]);
    const bt = beatType(fam, decay);
    const targetBits = sendMode ? effSend.reduce((m, s, c) => (s > 0.001 ? m | (1 << c) : m), 0) : assign === 5 ? 64 : assign >= 1 && assign <= 4 ? 1 << (assign - 1) : 0;
    const beatOn = fxOn && !bus && targetBits !== 0;
    if (bt >= 0) w("beat_fx_type", 0, bt);
    w("beat_fx_param", 0, decayParam(fam, decay, ivU));
    const sizeLike = fam === "reverb" || fam === "agate" || fam === "pverb";
    w("beat_fx_time", 0, sizeLike ? Math.max(0.02, decay) : Math.min(64, Math.max(1 / 64, timeBeats)));
    // TIMEWARP / PITCH VERB FOCUS = vocal shifter semitones: −12 … +12 semitones (centre = 0); TIMEWARP shifts the delay loop,
    // PITCH VERB shifts the reverb's own feedback so the tail climbs or falls
    w("beat_fx_pitch", 0, (fam === "twarp" || fam === "pverb") && Math.abs(focus) >= 0.06 ? Math.round(focus * 12) : 0);
    // RESO GATE FOCUS = resonator frequency (beat_fx_focus 0 … 1); DISTORTION FOCUS = low-pass (beat_fx_lpf 0 = off … 1 = 200 Hz)
    w("beat_fx_focus", 0, fam === "rgate" ? rgFocus(focus) : 0.5);
    w("beat_fx_lpf", 0, fam === "dist" ? distLpf(focus) : 0);
    w("beat_fx_bands", 0, spec.blue ? 7 : focusBands(focus));
    // blue FOCUS: MOD DELAY LFO speed = SPIRAL speed (×0.25 … ×1 at the centre … ×4), FLANGER depth = modulation depth
    w("beat_fx_rate", 0, fam === "mod" ? (focus + 1) / 2 : -1);
    w("beat_fx_mod_depth", 0, fam === "flanger" ? (focus + 1) / 2 : -1);
    const sendAmt = sendMode ? Math.max(...effSend) : 1;
    w("beat_fx_depth", 0, Math.max(0, Math.min(1, level * xfK * sendAmt)));
    w("beat_fx_target", 0, targetBits || 64);
    w("beat_fx_on", 0, beatOn ? 1 : 0);
    // send / return bus (SEND mode with a delay / echo / reverb)
    const secs = useMs ? ms / 1000 : (beats * beatMs) / 1000;
    const st = fam === "delay" || fam === "agate" ? (secs <= 0.2 ? 0 : 1) : fam === "mod" || fam === "tape" ? 2 : 3;
    if (bus) {
      w("send_type", 0, st);
      w("send_time", 0, Math.max(0, Math.min(1, st === 0 ? (secs - 0.03) / 0.17 : st === 1 ? (secs - 0.2) / 0.8 : (secs - 0.25) / 0.75)));
      w("send_size", 0, decay);
      w("send_tone", 0, spec.blue ? 0 : focus);
    }
    w("send_return", 0, bus && fxOn ? level * xfK : 0);
    for (let c = 0; c < 4; c++) {
      w("send", c, bus ? effSend[c] : 0);
      w("drive", c, 0);   // earlier builds ran DISTORTION on the channel drive stage; it is the engine's DISTORTION type now (40)
    }
    // FX CUE: the insert FX goes to the phones' cue bus (with FX ON off it is heard in the phones only, like a channel CUE
    // with the channel off); the send/return bus FX goes to the phones through `send_cue` (after the return LEVEL).
    w("beat_fx_cue", 0, fxCue && !bus ? 1 : 0);
    w("send_cue", 0, fxCue && bus ? 1 : 0);
    w("master_cue", 0, 0);
  }
  const wrote = useRef<Record<string, number>>({});
  useEffect(() => {
    for (const [id, tg, x] of want) {
      const k = `${id}:${tg}`, last = wrote.current[k];
      if (last !== undefined ? Math.abs(last - x) > 1e-6 : Math.abs(v(id, tg, x) - x) > 1e-6) set(id, tg, x);
      wrote.current[k] = x;
    }
  });
  const engineTxt = want.map(([id, tg, x]) => `${id}${tg ? `[${tg}]` : ""}=${Math.round(x * 1000) / 1000}`).join(" ");

  // ---- cue logic: no CUE pressed → phones hear the mix; CUE pressed → CUE/MIX blends cue and mix
  const anyCue = [0, 1, 2, 3].some((c) => v("cue", c, 0) > 0.5) || fxCue;
  const eng = v("cue_mix", 0, 0);
  const [cm, setCm] = useState(eng);
  const wasCue = useRef(anyCue);
  useEffect(() => {
    if (!anyCue) { if (Math.abs(eng - 1) > 1e-3) set("cue_mix", 0, 1); }
    else if (!wasCue.current) set("cue_mix", 0, cm);
    else if (Math.abs(eng - cm) > 1e-3) setCm(eng);
    wasCue.current = anyCue;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyCue, eng, cm]);
  // MIX meters: pre-master level; with a CUE pressed they show the cue (split: L = cue, R = mix)
  const mdb = Math.max(-80, Math.min(6, v("master_db", 0, 0)));
  const pre0 = (i: number) => (t?.master_peak?.[i] ?? 0) / 10 ** (mdb / 20);
  const cueG = 10 ** (Math.max(-80, Math.min(6, v("cue_db", 0, 0))) / 20);
  const fxCuePk = !fxCue ? 0 : Math.max(t?.cue_peak?.[0] ?? 0, t?.cue_peak?.[1] ?? 0) / Math.max(1e-3, cueG);
  const cuePk = Math.max(0, fxCuePk, ...[0, 1, 2, 3].map((c) => (c < n && v("cue", c, 0) > 0.5 ? t?.decks?.[c]?.peak ?? 0 : 0)));
  const meterL = anyCue ? cuePk : pre0(0), meterR = anyCue && !split ? cuePk : pre0(1);

  // ---- screen
  const bpmTxt = bpm.toFixed(1);
  const ivTxt = !spec.iv ? "—" : spec.ms ? `${Math.round(ms)} ms` : `${Math.round(ivU * 100)}%`;
  const valTxt = spec.beats && !useMs ? fracTxt(beats) : spec.ms ? `${Math.round(ms)} ms` : spec.iv ? `${spec.iv} ${Math.round(ivU * 100)}%` : "";
  const eq = bt2name();
  function bt2name() { const bt = beatType(fam, decay); return bus ? ["SHORT DELAY", "LONG DELAY", "DUB ECHO", "REVERB"][fam === "delay" || fam === "agate" ? (((useMs ? ms : beats * beatMs) / 1000) <= 0.2 ? 0 : 1) : fam === "mod" || fam === "tape" ? 2 : 3] + " (send bus)" : BEAT_NAMES[bt]; }
  const modeName = ["BEAT", "BEND", "MIDI CLOCK"][mode];
  const status = config ? "CONFIG: mixer settings menu (not available in SUBMOTIF)"
    : menu != null ? `FX menu: ${FXL[menu][0]}`
    : `${name}, ${tapMode ? "TAP" : "AUTO"} ${bpmTxt} BPM, ${modeName}${mode === 1 && bend ? ` ${bend > 0 ? "+" : "−"}3%` : ""}, ${valTxt}, FX ${fxOn ? "on" : "off"}, ${ASSIGN[assign]}`;
  const flash = (beatMs / 1000).toFixed(3);
  const assignTitle = `FX ASSIGN: ${["CH A", "CH 1 insert", "CH 2 insert", "CH 3 insert", "CH 4 insert", "MASTER insert", "SEND / RETURN to the LR MIX"][assign]} — position A not reachable: ${NA(CHA)}`;
  const timeTitle = (w: string) => `${w} — ${name}: ${eq}`;
  const focusCol = spec.blue ? "#3aa0ff" : Math.abs(focus) < 0.06 ? "#3dff6a" : "#ff3030";

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit px5u">
      <style>{".px5u .dead{opacity:.85}@keyframes px5f{0%{opacity:1}30%{opacity:.08}100%{opacity:.08}}@keyframes px5t{0%{opacity:.6}25%{opacity:0}100%{opacity:0}}"}</style>
      <g style={{ fontFamily: FONT }}>
        {/* model name (plain text, not the maker's artwork) */}
        <text x={147} y={324.6} fontSize={12.6} fontStyle="italic" fontWeight={500} fill="#f1f2f1" textAnchor="middle" letterSpacing={0.9}
          style={{ pointerEvents: "none", userSelect: "none" }}>XONE:PX5</text>

        {/* CH A — microphone / AUX / USB channel (no such input in SUBMOTIF) */}
        <g role="group" aria-label="CH A (not available)">
          <Sw x={CX[0]} y={26.6} names={["INT", "DUAL", "EXT"]} values={[0, 1, 2]} value={0} aria="CH A FX mode" title={NA(CHA)} />
          <Dead x={CX[0]} y={42.8} r={5.4} aria="CH A FX send" why={CHA} />
          <Sw x={CX[0]} y={60} names={["MIC", "USB", "LINE"]} values={[0, 1, 2]} value={0} aria="CH A input select" title={NA(CHA)} />
          <Dead x={CX[0]} y={75.7} r={5.4} aria="CH A gain" why={CHA} />
          {EQY.map((y, k) => <Dead key={k} x={CX[0]} y={y} r={7.4} aria={`CH A ${["HF", "MF", "LF"][k]}`} why={CHA} />)}
          <Sw x={CX[0]} y={176.2} names={["ON", "OFF"]} values={[1, 0]} value={0} aria="CH A on / off" title={NA(CHA)} />
          <PKey cx={CX[0]} cy={192.4} label="FILTER" tone="filter" aria="CH A filter" disabled title={NA(CHA)} />
          <PKey cx={CX[0]} cy={210.3} label="CUE" tone="cue" aria="CH A cue" disabled title={NA(CHA)} />
        </g>

        {/* headphones */}
        <Sw x={CX[0]} y={235} names={["ON", "OFF"]} values={[3, 0]} value={split ? 3 : 0} aria="Split cue" onPick={(m) => set("output_mode", 0, m)}
          title="SPLIT ON: cued channels in the left ear, the mix in the right (L meter = cue, R meter = mix)" />
        <PKnob x={CX[0]} y={262.2} r={5} aria="Cue/mix" value={anyCue ? eng : cm} min={0} max={1} def={0}
          format={(x) => `${x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : `${Math.round(x * 100)}% mix`}${anyCue ? "" : " (no CUE pressed: phones hear the mix)"}`}
          onChange={(x) => { setCm(x); if (anyCue) set("cue_mix", 0, x); }} />
        <PKnob x={CX[0]} y={288.3} r={5} aria="Headphone level" value={toPos(v("cue_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} onChange={(p) => set("cue_db", 0, toDb(p, -60, 6, 0.75))} />

        {/* channels 1–4 */}
        {CX.slice(1).map((x, c) => {
          const live = c < n, fa = v("filter_assign", c, 0) === 1, cue = v("cue", c, 0) > 0.5;
          const na = { disabled: true, title: NA("channel not in use") };
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              <Sw x={x} y={26.6} names={["INT", "DUAL", "EXT"]} values={[0, 1, 2]} value={modeSw[c + 1]} aria={`Channel ${c + 1} FX mode`}
                onPick={live ? (m) => setModeSw((a) => a.map((b, i) => (i === c + 1 ? m : b))) : undefined}
                title={live ? "FX SEND routing: INT = internal XONE:FX · DUAL = internal + external · EXT = external FX loop only (external FX SEND / EXT RTN hardware is not available in SUBMOTIF, so EXT removes the channel from the internal FX)" : NA("channel not in use")} />
              <PKnob x={x} y={42.8} r={5.4} aria={`Channel ${c + 1} FX send`} value={sends[c]} min={0} max={1} def={0}
                format={(y) => `${y < 0.005 ? "off" : `${Math.round(y * 100)}%`}${sendMode ? (modeSw[c + 1] === 2 ? " (EXT only)" : "") : " (FX ASSIGN not on SEND)"}`}
                {...(live ? { onChange: (y: number) => setSends((a) => a.map((b, i) => (i === c ? y : b))) } : na)} />
              <Sw x={x} y={60} names={["PHONO", "USB", "LINE"]} values={[0, 1, 2]} value={2} aria={`Channel ${c + 1} input select`} title={NA("input selector (each channel plays its deck)")} />
              <PKnob x={x} y={75.7} r={5.4} aria={`Channel ${c + 1} gain`} value={toPos(v("trim", c, 0), -24, 10)} min={0} max={1} def={0.5}
                format={(p) => (p <= 0.002 ? "−∞ (off)" : dbFmt(toDb(p, -24, 10)))} {...(live ? { onChange: (p: number) => set("trim", c, toDb(p, -24, 10)) } : na)} />
              {profile.bands.slice(0, 3).map((b, i) => {
                const lo = b.kill ? -26 : b.min;  // fully anticlockwise on a kill band = total kill
                return <PKnob key={b.control} x={x} y={EQY[i]} r={7.4} aria={`Channel ${c + 1} ${["HF", "MF", "LF"][i]}`} value={toPos(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
                  format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
                  {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max)) } : na)} />;
              })}
              <Sw x={x} y={176.2} names={["X", "OFF", "Y"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
                onPick={live ? (val) => set("xf_assign", c, val) : undefined} title={live ? "X-FADE assign: X · OFF (direct to the mix) · Y" : NA("channel not in use")} />
              <PKey cx={x} cy={192.4} label="FILTER" tone="filter" lit={fa} aria={`Channel ${c + 1} filter`}
                {...(live ? { onClick: () => set("filter_assign", c, fa ? 0 : 1), title: "Routes the channel through the XONE:VCF filter (lit while routed)" } : na)} />
              <PKey cx={x} cy={210.3} label="CUE" tone="cue" lit={cue} aria={`Channel ${c + 1} cue`}
                {...(live ? { onClick: () => set("cue", c, cue ? 0 : 1), title: "CUE: channel pre-fade (post-EQ) to the phones and the MIX meters" } : na)} />
              <PMeter x={x - 11.7} y={274.8} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
              <SFader x={x + 5.2} y={236} w={2.6} h={60} ticks={10} tickSide="none" aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={20} caph={9.4}
                capFill="url(#px5-fcap)" capLine="#eceeed" slotFill="#070707"
                format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
            </g>
          );
        })}

        {/* MASTER / BOOTH, MIX meters */}
        <PKnob x={MX} y={43.3} r={5.4} aria="Master level" value={toPos(v("master_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} onChange={(p) => set("master_db", 0, toDb(p, -60, 6, 0.75))} />
        <PKnob x={MX} y={68.5} r={5.4} aria="Booth level" value={toPos(v("booth_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} title={`Booth output: interface outputs 5/6 — ${dbFmt(v("booth_db", 0, 0))} (not affected by MASTER or PHONES)`}
          onChange={(p) => set("booth_db", 0, toDb(p, -60, 6, 0.75))} />
        <PMeter x={235.1} y={138.3} peak={meterL} label={anyCue ? "Mix meter left: cue level" : "Mix meter left: mix level"} />
        <PMeter x={248.2} y={138.3} peak={meterR} label={anyCue && !split ? "Mix meter right: cue level" : "Mix meter right: mix level"} />

        {/* EXT RTN and the XONE:VCF */}
        <Dead x={MX} y={164.5} r={5.4} aria="EXT RTN level" why="external FX return input (EXT RTN hardware)" />
        <PKey cx={MX} cy={192.6} label="FILTER" tone="filter" aria="EXT RTN filter" disabled title={NA("external FX return input (EXT RTN hardware)")} />
        <g role="group" aria-label="Filter">
          <PKnob x={MX} y={218.5} r={7.4} aria="Filter resonance" value={v("filter_res", 0, 0.5)} min={0} max={1} def={0.5}
            format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("filter_res", 0, y)} />
          {([[4, "HPF", 244.3], [2, "BPF", 266.8], [1, "LPF", 289.5]] as const).map(([m, l, y]) => (
            <g key={l}>
              <PKey cx={MX} cy={y} label="" tone="type" lit={(types & m) !== 0} aria={`Filter ${l}`} onClick={() => pick(m)}
                title="Filter type keys can be combined (HPF + LPF = notch, all three = all-pass); one stays selected" />
              <Label x={MX} y={y - 0.2} size={2.9} fill="#161716" weight={800}>{l}</Label>
              <path d={m === 4 ? `M${MX - 2.4} ${y + 3.3}l1.2-2.4h3.6` : m === 2 ? `M${MX - 2.8} ${y + 3.3}h1.6q.6-2.6 1.2-2.6t1.2 2.6h1.6` : `M${MX - 2.4} ${y + 0.9}h3.6l1.2 2.4`}
                fill="none" stroke="#161716" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
            </g>
          ))}
          <PKnob x={MX} y={315.2} r={7.2} aria="Filter frequency" value={Math.log10(v("filter_cutoff", 0, 1000))}
            min={Math.log10(20)} max={Math.log10(20000)} def={3} format={(y) => hzFmt(10 ** y)} onChange={(y) => set("filter_cutoff", 0, 10 ** y)} />
          <PKey cx={MX} cy={338.2} label="ON" tone="on" lit={mask !== 0} aria="Filter on"
            onClick={() => { if (mask) setSel(mask); set("filter_mode", 0, mask ? 0 : types); }} title="FILTER ON: switches the XONE:VCF in for the channels routed to it (type selection is kept)" />
        </g>

        {/* XONE:FX */}
        <g role="group" aria-label="XONE:FX" data-engine={engineTxt}>
          <Sw x={272.5} y={43.3} w={7} h={12.6} vertical names={["PRE", "POST"]} values={[1, 0]} value={pre ? 1 : 0} aria="FX send pre / post"
            onPick={(x) => setPre(x === 1)} title={`FX SEND ${pre ? "PRE" : "POST"}-fader (SEND mode). PRE is approximated on the engine's post-fader send: exact while the fader is at or above the send level, lower below it`} />
          <Rot x={294.3} y={43.4} r={6.6} angles={ASSIGN_ANG} names={ASSIGN} value={assign} min={1} onPick={setAssign} aria="FX assign" title={assignTitle} />
          <Sw x={FXX} y={66.7} names={["X", "OFF", "Y"]} values={[1, 0, 2]} value={fxXf} aria="FX crossfader assign" onPick={setFxXf}
            title="FX X-FADE: X / Y puts the FX on that side of the crossfader (fades between wet and dry); OFF = not on the crossfader" />
          <g role="status" aria-label={`FX display: ${status}`}>
            <SScreen x={261.2} y={82.2} w={26.1} h={26}>
              <div style={{ width: 26.1, height: 26, background: "#020302", color: "#ff7a2a", fontFamily: "'Arial Narrow',Arial,sans-serif", fontSize: 2.6, lineHeight: 1.1, padding: 1, boxSizing: "border-box", overflow: "hidden" }}>
                {config ? <div style={{ color: "#e8e8e8" }}><div style={{ background: "#ff7a2a", color: "#111", padding: "0.2px 0.6px", fontWeight: 700 }}>CONFIG</div>
                  <div style={{ marginTop: 1.5, fontSize: 2.2 }}>Mixer settings: not available in SUBMOTIF.</div><div style={{ marginTop: 1, fontSize: 2.1, color: "#aaa" }}>Press FX SELECT to exit</div></div>
                : menu != null ? <div>{[-2, -1, 0, 1, 2].map((d) => { const i = (menu + d + 16) % 16; return (
                    <div key={d} style={{ padding: "0.25px 0.6px", whiteSpace: "nowrap", fontSize: 2.5, fontWeight: d === 0 ? 700 : 400, background: d === 0 ? "#ff7a2a" : "transparent", color: d === 0 ? "#111" : i === fxI ? "#ffb27a" : "#9a6a4a" }}>{FXL[i][0]}</div>); })}</div>
                : <>
                  <div style={{ background: "#ff7a2a", color: "#111", padding: "0.2px 0.6px", fontWeight: 700, whiteSpace: "nowrap", fontSize: 2.5 }}>{name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 1, marginTop: 0.6, fontSize: 2.3 }}>
                    <span>{mode === 2 ? "MIDI" : tapMode ? "TAP" : "AUTO"}</span>
                    <span key={flash} style={{ width: 1.8, height: 1.8, background: "#ff3a1a", animation: `px5f ${flash}s linear infinite` }} />
                    <span style={{ width: 1.6, height: 1.6, borderRadius: 1, background: fxOn ? "#ff2a10" : "#4a1a10" }} />
                    <span style={{ marginLeft: "auto", color: mode === 1 ? "#53e8ff" : mode === 2 ? "#62f58a" : "#ff7a2a" }}>{modeName}</span>
                  </div>
                  <div style={{ fontSize: 4.6, marginTop: 0.4, whiteSpace: "nowrap" }}>{bpmTxt}<span style={{ fontSize: 2, verticalAlign: "top" }}> BPM</span>
                    {mode === 1 && bend ? <span style={{ fontSize: 2, color: "#53e8ff" }}> {bend > 0 ? "+" : "−"}3%</span> : null}</div>
                  <div style={{ fontSize: 2.2, color: "#ddd", whiteSpace: "nowrap" }}>{mode === 2 ? "MIDI out: n/a" : valTxt}</div>
                  <svg width={24} height={5} viewBox="0 0 24 5" style={{ display: "block", marginTop: 0.4 }}>
                    <path d="M0 5L24 0V5Z" fill="#3a3a3a" /><path d={`M0 5L${(24 * (spec.beats && !useMs ? (spec.beats.indexOf(beats) + 1) / spec.beats.length : ivU)).toFixed(2)} ${(5 - 5 * (spec.beats && !useMs ? (spec.beats.indexOf(beats) + 1) / spec.beats.length : ivU)).toFixed(2)}V5Z`} fill="#f2f2f2" />
                  </svg>
                </>}
              </div>
            </SScreen>
          </g>
          <Enc x={301.3} y={94.6} r={6.9} aria="FX select" index={menu ?? fxI} count={16} valuetext={config ? "CONFIG" : menu != null ? `menu: ${FXL[menu][0]}` : name}
            title="FX SELECT: push once for the FX menu, turn to scroll, push to select; push + hold = CONFIG (mixer settings, not available in SUBMOTIF)"
            onStep={(d) => { if (config) return; setMenu((m) => (((m ?? fxI) + d) % 16 + 16) % 16); }}
            onPush={() => { if (config) { setConfig(false); return; } if (menu == null) setMenu(fxI); else { setFxI(menu); setMenu(null); } }}
            onHold={() => { setMenu(null); setConfig(true); }} />
          {([[-1, 272.5, "Beat left"], [1, 294.6, "Beat right"]] as const).map(([dir, x, aria]) => (
            <g key={aria}>
              <PKey cx={x} cy={126.3} label={dir < 0 ? "◀" : "▶"} size={4} tone="beat" lit={mode === 1 && bend === dir} aria={aria}
                {...(mode === 2 ? { disabled: true, title: NA(`MIDI clock output (${dir < 0 ? "STOP" : "START / CONTINUE"} to MIDI SYNC / OUT and USB)`) }
                  : mode === 1 ? { onDown: () => bendDown(dir), onUp: bendUp, title: `BEND: hold to ${dir < 0 ? "slow down" : "speed up"} the BPM clock by 3 %` }
                  : { onClick: () => stepBeat(dir), title: spec.beats ? `BEAT ${dir < 0 ? "◀" : "▶"}: time fraction ${fracTxt(beats)} (${spec.beats.map(fracTxt).join(", ")})` : `BEAT: not used for ${name}` })} />
              <Label x={x + (dir < 0 ? 5.4 : 4.3)} y={124.2} size={dir < 0 ? 2.2 : 1.9} fill="#161716" weight={800}>{dir < 0 ? "■" : "II▶"}</Label>
            </g>
          ))}
          <PKey cx={272.5} cy={141.6} label="MODE" tone={(["white", "cyan", "green"] as const)[mode]} lit aria="FX mode" onClick={() => { bendUp(); setMode((m) => (m + 1) % 3); }}
            title={`MODE: ${modeName} (push: BEAT white → BEND cyan → MIDI CLOCK green)`} />
          <g>
            <PKey cx={294.6} cy={141.6} label="TAP" tone="tap" aria="Tap tempo" onDown={onTapDown} onUp={onTapUp}
              title={`TAP: tap the beat to set the BPM clock (${tapMode ? `TAP ${bpmTxt}` : `AUTO ${bpmTxt}`} BPM); hold = back to AUTO`} />
            <rect key={flash} x={286.6} y={137.1} width={16} height={9} rx={1.6} fill="#ff4e4e" opacity={0} data-flash-ms={Math.round(beatMs)} style={{ pointerEvents: "none", animation: `px5t ${flash}s linear infinite`, mixBlendMode: "screen" }} />
          </g>
          <PKnob x={FXX} y={164.6} r={6.9} aria="FX interval" value={ivU} min={0} max={1} def={0.5} glow={spec.iv && (ivOn || !spec.beats) ? "#ffffff" : "#5c5d5c"}
            format={() => `${spec.iv || "not used"}${spec.iv ? `: ${ivTxt}` : ""}`}
            onChange={(u) => { setIvU(u); if (spec.ms) setIvOn(true); }}
            title={timeTitle(spec.iv ? `INTERVAL (${spec.iv}${spec.ms ? "" : fam === "pverb" ? " — the reverb's high-frequency slope (beat_fx_param)" : ", shown on the screen; the engine reverb has no diffusion control"}): ${ivTxt}` : `INTERVAL: not used for ${name}`)} />
          <PKnob x={FXX} y={192.4} r={5.4} aria="FX decay" value={decay} min={0} max={1} def={0.5} glow="#ff3030" format={(y) => `${spec.decay} ${Math.round(y * 100)}%`} onChange={setDecay}
            title={timeTitle(`DECAY (${spec.decay}) ${Math.round(decay * 100)}%${bus ? "" : fam === "delay" || fam === "tape" || fam === "mod" ? " — echo feedback (fully anticlockwise = single repeat)" : fam === "flanger" ? " — flanger feedback" : fam === "rgate" ? " — release of the gated resonator (its decay)" : fam === "twarp" ? " — feedback of the pitch-shifted delay" : fam === "pverb" ? " — reverb decay time" : fam === "dist" ? " — drive amount" : ""}`)} />
          <PKnob x={FXX} y={221.6} r={5.4} aria="FX focus" value={focus} min={-1} max={1} def={0} glow={focusCol}
            format={(y) => `${spec.focus} ${fam === "rgate" ? hzFmt(rgHz(y)) : fam === "dist" ? (distLpf(y) <= 0.001 ? "open (filter off)" : hzFmt(distHz(y))) : Math.abs(y) < 0.06 ? (spec.blue ? "centre" : "OFF") : spec.blue ? `${y > 0 ? "+" : ""}${Math.round(y * (fam === "pverb" || fam === "twarp" ? 12 : 100))}${fam === "pverb" || fam === "twarp" ? " st" : "%"}` : y < 0 ? `LPF ${Math.round(-y * 100)}%` : `HPF ${Math.round(y * 100)}%`}`}
            onChange={(y) => setFocus(Math.abs(y) < 0.04 ? 0 : y)}
            title={timeTitle(`FOCUS (${spec.focus}; centre detent)${spec.blue ? (fam === "twarp" ? " — pitch shifter in the delay loop, −12 … +12 semitones" : fam === "pverb" ? " — pitch shift of the reverb tail, −12 … +12 semitones (up to an octave either way)" : fam === "rgate" ? " — resonator frequency 80 Hz … 5.1 kHz (centre ≈ 640 Hz; the FX notes give no range)" : fam === "dist" ? " — low-pass: fully clockwise = open, anticlockwise lowers the cut-off to 200 Hz (centre = 2 kHz; the FX notes give no range)" : fam === "mod" ? " — SPIRAL modulation speed ×0.25 … ×1 (centre) … ×4" : fam === "flanger" ? " — flanger modulation depth (centre = half)" : " — fixed in the engine equivalent") : " — LPF ← OFF → HPF"}`)} />
          <PKnob x={FXX} y={251.6} r={7} aria="FX level" value={level} min={0} max={1} def={0.5} glow={sendMode ? "#ff3030" : "#39e6ff"} format={(y) => `${Math.round(y * 100)}%`} onChange={setLevel}
            title={sendMode ? "LEVEL (red): XONE:FX output level to the LR MIX" : "LEVEL (cyan): blend between the channel / master audio and the XONE:FX"} />
          <PKey cx={FXX} cy={280.8} label="ON" tone="on" lit={fxOn} aria="FX on" onClick={() => setFxOn(!fxOn)} title={`FX ON: ${name} (engine: ${eq})`} />
          <PKey cx={FXX} cy={302} label="CUE" tone="cue" lit={fxCue} aria="FX cue" onClick={() => setFxCue(!fxCue)}
            title={`FX CUE ${fxCue ? "on" : "off"}: ${bus ? "the send/return XONE:FX goes to the phones and MIX meters (after LEVEL; silent while FX ON is off)" : "the XONE:FX goes to the phones and MIX meters; with FX ON off it is heard in the phones only"}`} />
        </g>

        {/* curve switches, crossfader */}
        <Sw x={FXX} y={323.2} w={12.8} h={7} names={["linear", "slow start", "fast cut"]} values={[0, 1, 2]} value={v("fader_curve", 0, 0)} aria="Channel fader curve"
          onPick={(y) => set("fader_curve", 0, y)} title="CH FADER curve (channels 1–4)" />
        <Sw x={FXX} y={338.4} w={12.8} h={7} names={["dipped", "constant", "sharp cut"]} values={[0, 2, 1]} value={v("xf_curve", 0, 0)} aria="Crossfader curve"
          onPick={(y) => set("xf_curve", 0, y)} title="XFADER curve" />
        <SFader x={115.5} y={336.3} w={53} h={2.6} horizontal capw={8.5} caph={19} aria="Crossfader position" value={xp} min={-1} max={1} def={0} centerDetent tickSide="none"
          capFill="url(#px5-xcap)" capLine="#eef0ef" slotFill="#060606"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `X ${Math.round(-y * 100)}%` : `Y ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />
      </g>
    </Unit>
  );
}
