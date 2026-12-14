// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale replica of the SEVENTY-TWO MKII two-channel
// battle mixer: top panel 285 × 414 mm (width from the spec sheet, 11.2" / 285 mm; depth measured on the official
// top-down product render, 638 × 927 px panel ⇒ 2.2386 px/mm), with the front panel's control band (contour
// knobs, reverse / deck-swap switches, MIC 2, headphones) drawn underneath at the same scale from the official front
// render (1334 px = 285 mm). Layout follows the original SEVENTY-TWO user guide's top/front panel descriptions.
// Behaviour follows the user guide (table: VALIDATION/RESULTS/skins/lic-rane72.md): deck LEVEL / HIGH / MID / LOW / LP-HP,
// CUE, faders with REVERSE and DECK SWAP, crossfader with contour and REVERSE, MAIN, BOOTH (interface outputs 5/6),
// CUE LEVEL / MIX, SPLIT CUE; pads in every buildable mode (hot cues, Pitch Play, auto / manual loops, roll, Pad FX,
// Fader FX 5–8, slicer, transport) through api.transport / api.setHotcue / api.deleteCue on the matching deck; FX banks
// (FX 1–3 / FLEX FX build each bank's chain FX1 > FX2 > FX3 > FLEX; bank A = engine beat-FX units 0–3, bank B = units 4–7,
// so up to eight effects chain at once; each bank is routed to deck 1 / 2 through the routing chips of the Effects view,
// default A -> deck 1, B -> deck 2; Sampler routing is not built), BANK parameter encoders, DEPTH, the paddles (latch /
// momentary), Touch FX and the FX tempo PER DECK (SHIFT + TAP taps the deck in focus; AUTO follows that deck's tempo) on the
// engine's beat FX; the BEAT BREAKER pattern number (the Time parameter) and its block editor (SHIFT + press of the BANK
// parameter encoder, turn = move, press = raise / lower a block; the three published example patterns plus default patterns
// in a 16-pattern list kept in the app's storage, only 11–16 survive a restart as the guide says); Pad FX with BACKSPIN
// (engine BACK SPIN fade-out) and the combinable ECHO; VIEW / BACK / LOAD-SCROLL / EFFECTS drive
// the touch screen's Waveform, Library, Effects, Touch FX and menu pages. Mic, session I/O, deck source, sampler,
// click-flare Fader FX and device menus are drawn but disabled with the reason.
// The crossfader on this mixer always acts on both channels (no THRU), so a channel left on THRU is put on its side.
// No manufacturer logos or wordmarks are reproduced; the model name is plain text.
import { ComponentProps, useEffect, useRef, useState } from "react";
import { api, CueInfo, errText, TrackDetail, TrackSummary } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt } from "./common";

const W = 285, HT = 414, FY = 418, H = 483;   // top panel depth, front band top, overall drawing height (mm)
const M = (x: number) => +(W - x).toFixed(2);  // mirror about the panel centre line
const DX = [58.6, M(58.6)];                    // deck column axis
const FADX = [91.5, M(91.5)];                  // channel fader slots
const INK = "#f1f4f5", DIM = "#b9c0c4", BLUE = "#21a3dc";
const FONT = "'Arial Narrow','Roboto Condensed','DIN Condensed',Inter,'Helvetica Neue',Arial,sans-serif";
// front render: px → mm
const fx = (px: number) => +((px - 84) / 4.681).toFixed(1), fy = (py: number) => +(FY + (py - 415) / 4.681).toFixed(1);

// ---------- static artwork ----------
const f = (n: number) => n.toFixed(2);
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
/** Printed scale dots round a knob (SKnob sweeps −135°…+135°). */
const dots = (x: number, y: number, r: number, n = 11, c = "#e8ecee") => Array.from({ length: n }, (_, i) => {
  const [a, b] = pt(x, y, r, -135 + (270 * i) / (n - 1));
  return `<circle cx="${f(a)}" cy="${f(b)}" r=".42" fill="${c}"/>`;
}).join("");
/** 0…10 numerals as printed round the level knobs. */
const nums = (x: number, y: number, r: number, c = "#d7dcdf") => [0, 2, 4, 6, 8, 10].map((v, i) => {
  const [a, b] = pt(x, y, r, -135 + 54 * i);
  return `<text x="${f(a)}" y="${f(b + 0.8)}" font-size="2.3" fill="${c}" text-anchor="middle" font-weight="700">${v}</text>`;
}).join("");
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#16171a" stroke="#4b4f53" stroke-width=".4"/><path d="M${x - 1.1} ${y - 0.5}l2.2 1M${x - 0.5} ${y + 1.1}l1-2.2" stroke="#585c60" stroke-width=".45"/>`;
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = "#3a3e42", rx = 2.2) =>
  `<rect x="${x0}" y="${y0}" width="${f(x1 - x0)}" height="${f(y1 - y0)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width=".5"/>`;
const BG = `<defs>
<linearGradient id="r72-top" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6d7378"/><stop offset=".46" stop-color="#5e6368"/><stop offset=".4715" stop-color="#3d4044"/><stop offset=".72" stop-color="#36393d"/><stop offset="1" stop-color="#323539"/></linearGradient>
<linearGradient id="r72-low" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e2e32"/><stop offset=".5" stop-color="#252528"/><stop offset="1" stop-color="#1d1d20"/></linearGradient>
<linearGradient id="r72-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#25282b"/><stop offset="1" stop-color="#1b1d20"/></linearGradient>
<radialGradient id="r72-knurl" cx="45%" cy="38%" r="70%"><stop stop-color="#3c3b40"/><stop offset=".6" stop-color="#1f1f22"/><stop offset="1" stop-color="#101012"/></radialGradient>
<radialGradient id="r72-white" cx="42%" cy="35%" r="70%"><stop stop-color="#ffffff"/><stop offset=".7" stop-color="#eef1f2"/><stop offset="1" stop-color="#c9cfd2"/></radialGradient>
<radialGradient id="r72-grey" cx="42%" cy="35%" r="70%"><stop stop-color="#aab3b7"/><stop offset=".7" stop-color="#899398"/><stop offset="1" stop-color="#6d767b"/></radialGradient>
<radialGradient id="r72-blue" cx="42%" cy="35%" r="70%"><stop stop-color="#5cc3ff"/><stop offset=".7" stop-color="#1c9cf0"/><stop offset="1" stop-color="#0c6fb5"/></radialGradient>
<radialGradient id="r72-fgrey" cx="42%" cy="35%" r="70%"><stop stop-color="#b5bec1"/><stop offset=".7" stop-color="#959fa2"/><stop offset="1" stop-color="#6f777a"/></radialGradient>
<linearGradient id="r72-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#151517"/><stop offset=".5" stop-color="#0b0b0d"/><stop offset=".52" stop-color="#1c1c1f"/><stop offset="1" stop-color="#050506"/></linearGradient>
<linearGradient id="r72-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3b3f"/><stop offset=".25" stop-color="#18181a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="r72-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0c0c0d"/><stop offset=".5" stop-color="#2a2a2e"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>
<linearGradient id="r72-paddle" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f4f6f7"/><stop offset=".45" stop-color="#b8bdc0"/><stop offset="1" stop-color="#7d8286"/></linearGradient>
<radialGradient id="r72-jack" cx="45%" cy="40%" r="60%"><stop stop-color="#e7e9ea"/><stop offset=".6" stop-color="#9ea3a6"/><stop offset="1" stop-color="#4c5053"/></radialGradient>
</defs>
<!-- top panel: grey steel upper section, darker pad section, black fader plate (T-shaped) -->
<rect x="0" y="0" width="${W}" height="${HT}" rx="2" fill="url(#r72-top)" stroke="#121315" stroke-width=".7"/>
<path d="M.4 195.2H${W - 0.4}" stroke="#2f3236" stroke-width=".8"/><path d="M.4 196H${W - 0.4}" stroke="#7a8085" stroke-width=".3" opacity=".5"/>
${box(0.9, 88.2, 44.4, 126.2, "#575c61", "#464b4f")}${box(0.9, 129.2, 44.4, 194.6, "#5d6267", "#4a4f53")}
${box(M(44.4), 88.2, M(0.9), 126.2, "#575c61", "#464b4f")}${box(M(44.4), 129.2, M(0.9), 194.6, "#5d6267", "#4a4f53")}
${box(75.7, 4.5, 102.5, 51.4, "#63686d", "#4f5458")}${box(75.7, 53.2, 102.5, 151.9, "#5b6065", "#4a4f53")}
${box(M(102.5), 4.5, M(75.7), 51.4, "#63686d", "#4f5458")}${box(M(102.5), 53.2, M(75.7), 151.9, "#5b6065", "#4a4f53")}
${[[45.7, 74.9], [M(74.9), M(45.7)]].map(([a, b]) => `<rect x="${a}" y="1.9" width="${f(b - a)}" height="192.5" rx="2.4" fill="#5f6469" stroke="${BLUE}" stroke-width=".9"/>
<path d="M${a} 6.2V4.3q0-2.4 2.4-2.4H${f(b - 2.4)}q2.4 0 2.4 2.4V6.2Z" fill="${BLUE}"/>`).join("")}
<rect x="75.8" y="154.2" width="132.8" height="40" rx="2" fill="#45464b" stroke="#2a2b2e" stroke-width=".6"/>
${[[88, 158, 121.5, 190.7], [163.5, 158, 197, 190.7]].map(([a, b, c, d]) => `<rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" rx="1.6" fill="#0b0b0c" stroke="#2c2d30" stroke-width=".5"/>
<rect x="${a + 3}" y="${b + 3}" width="${c - a - 6}" height="${d - b - 6}" rx="1.2" fill="#121214"/>`).join("")}
<rect x="103.6" y="10.9" width="77.5" height="137.9" rx="2.6" fill="url(#r72-glass)" stroke="#2c2d31" stroke-width=".6"/>
${[[14.3, 131.6], [153.4, 270.7]].map(([a, b]) => `<rect x="${a}" y="204.2" width="${f(b - a)}" height="5.6" rx=".6" fill="${BLUE}"/>`).join("")}
<path d="M0 295.7H64.5V273.8H220.5V295.7H${W}V${HT - 2}q0 2-2 2H2q-2 0-2-2Z" fill="url(#r72-low)" stroke="#111113" stroke-width=".6"/>
${FADX.map((x) => Array.from({ length: 9 }, (_, i) => `<path d="M${f(x - 12)} ${f(315.4 + i * 3.74)}h24" stroke="#56585d" stroke-width=".4"/>`).join("")).join("")}
${Array.from({ length: 13 }, (_, i) => `<path d="M${f(120.2 + i * 3.69)} 371.7V396.2" stroke="#56585d" stroke-width=".4"/>`).join("")}
${[[17, 6.3], [268, 6.3], [95.1, 7.1], [M(95.1), 7.1], [70.6, 132.7], [M(70.6), 132.7], [80.3, 173.6], [M(80.3), 173.6], [142.5, 224.3],
  [71.2, 281.2], [M(71.2), 281.2], [5.8, 289.5], [M(5.8), 289.5], [5.8, 301.3], [M(5.8), 301.3], [16.5, 406.3], [M(16.5), 406.3]].map(([x, y]) => screw(x, y)).join("")}
<!-- printed scales -->
${[[26.3, 20.2], [26.5, 99.9], [26.7, 140.1], [59, 50], [M(26.3), 22], [M(26.3), 60.4], [M(26.5), 99.9], [M(26.5), 140.1], [M(59), 50]]
  .map(([x, y]) => dots(x, y, 9.1) + nums(x, y, 11.6)).join("")}${[[26.3, 47.8], [M(26.5), 166.9]].map(([x, y]) => dots(x, y, 9.1)).join("")}
${DX.flatMap((x) => [81.3, 111.8, 143.1].map((y) => dots(x, y, 10.2) + `<path d="M${x} ${f(y - 9.5)}v-1.6" stroke="#eef1f2" stroke-width=".55"/>`)).join("")}
${[[26.7, 166.9], [DX[0], 173.6], [DX[1], 173.6]].map(([x, y]) => dots(x, y, 9.1) + `<path d="M${x} ${f(y - 8.5)}v-1.6" stroke="#eef1f2" stroke-width=".55"/>`).join("")}
${dots(91.8, 137.6, 8.4) + nums(91.8, 137.6, 10.7) + dots(M(91.8), 137.6, 8.4) + nums(M(91.8), 137.6, 10.7)}
<!-- front panel (control band, drawn below the top panel at the same scale) -->
<rect x="0" y="${HT + 0.6}" width="${W}" height="${FY - HT - 0.6}" fill="#0b0b0c"/>
<rect x="0" y="${FY}" width="${W}" height="${H - FY}" rx="1.5" fill="url(#r72-front)" stroke="#0c0d0e" stroke-width=".6"/>
${[8.5, 272.7].map((x) => `<rect x="${x}" y="${FY + 1}" width="3.8" height="57.5" rx="1.9" fill="#101113" stroke="#2c2f33" stroke-width=".4"/>`).join("")}
<path d="M49.5 ${fy(440)}H23.1V${fy(707)}H86.7V${fy(440)}H62.1M23.1 ${fy(567)}H56.2V${fy(707)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
<path d="M108 ${fy(575)}V${fy(595)}H125.4M160.4 ${fy(595)}H178.2V${fy(575)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
<path d="M${fx(1167)} ${fy(575)}V${fy(610)}H${fx(1180)}M${fx(1300)} ${fy(610)}H${fx(1312)}V${fy(545)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
${[[fx(1258), fy(535), 6.8], [fx(1048), fy(640), 6.4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#r72-jack)" stroke="#2a2c2e" stroke-width=".5"/><circle cx="${x}" cy="${y}" r="${f(r * 0.62)}" fill="#3d4043"/><circle cx="${x}" cy="${y}" r="${f(r * 0.4)}" fill="#050505"/>`).join("")}
<circle cx="${fx(1165)}" cy="${fy(553)}" r="2.6" fill="#2d3033" stroke="#64686b" stroke-width=".4"/><circle cx="${fx(1165)}" cy="${fy(553)}" r="1.2" fill="#050505"/>
${[[fx(222), fy(543)], [fx(668), fy(653)], [fx(1103), fy(543)]].map(([x, y]) => screw(x, y)).join("")}
${[[fx(420), fy(515)], [fx(420), fy(628)], [fx(270), fy(625)], [107.3, fy(515)], [142.7, fy(515)], [178.1, fy(515)]].map(([x, y]) => dots(x, y, 9.6)).join("")}
${[[fx(420), fy(515)], [fx(270), fy(625)]].map(([x, y]) => nums(x, y, 12)).join("")}`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
const CAP = { white: "url(#r72-white)", grey: "url(#r72-grey)", blue: "url(#r72-blue)", front: "url(#r72-fgrey)", none: "url(#r72-knurl)" };
/** Black knurled knob with a coloured cap and a white pointer tab; `ring` = the light-pipe ring of the EQ knobs. */
function RKnob({ c = "white", eq, ...p }: KP & { r: number; c?: keyof typeof CAP; eq?: boolean }) {
  const dim = p.disabled || !p.onChange;
  return (
    <>
      <circle cx={p.x + 0.4} cy={p.y + 0.7} r={p.r + (eq ? 1.4 : 0.3)} fill="#000" opacity={0.3} style={{ pointerEvents: "none" }} />
      {eq && <circle cx={p.x} cy={p.y} r={p.r + 0.75} fill="none" stroke="#cdd4d7" strokeWidth={1.3} style={{ pointerEvents: "none" }} />}
      <SKnob skirt="#111113" ring="#050506" tick="none" face="url(#r72-knurl)" capFill={CAP[c]} capScale={c === "none" ? 0.4 : 1.08}
        pointer={c === "none" ? "#3a3a3e" : "#f6f8f8"} {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.86} fill="none" stroke="#2c2c30" strokeWidth={p.r * 0.2} strokeDasharray=".5 .5"
        opacity={dim ? 0.5 : 0.9} style={{ pointerEvents: "none" }} />
    </>
  );
}
const Dead = ({ x, y, r = 7.3, c = "white", why, aria }: { x: number; y: number; r?: number; c?: keyof typeof CAP; why: string; aria: string }) =>
  <RKnob x={x} y={y} r={r} c={c} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;
/** Centre-detented pots (min / unity at 12 o'clock / max): knob position 0…1 ↔ dB, piecewise linear. */
const toDb = (p: number, lo: number, hi: number) => (p < 0.5 ? lo * (1 - p / 0.5) : hi * ((p - 0.5) / 0.5));
const toPos = (db: number, lo: number, hi: number) => (db <= lo ? 0 : db < 0 ? 0.5 * (1 - db / lo) : 0.5 + 0.5 * Math.min(1, db / hi));

/** Rubber key; `tint` is the colour it glows when lit (drawn dim when off). */
const mix = (hex: string, k: number, base = [44, 46, 50]) => {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return `#${c.map((v, i) => Math.round(base[i] + (v - base[i]) * k).toString(16).padStart(2, "0")).join("")}`;
};
/** Rubber key / RGB pad: `lit` = full colour, otherwise dim tint (`off` = barely tinted). `note` explains a key that has
 *  no function in the current state (as on the unit); `why` is a SUBMOTIF limitation (NA). */
function Key({ x, y, w, h, tint, lit, off, blink, aria, onClick, onDown, onUp, why, note, rx = 1.2 }: { x: number; y: number; w: number; h: number; tint: string; lit?: boolean; off?: boolean;
  blink?: boolean; aria: string; onClick?: (e: React.MouseEvent) => void; onDown?: () => void; onUp?: () => void; why?: string; note?: string; rx?: number }) {
  const live = !why && !!(onClick || onDown);
  return <SPush x={x} y={y} w={w} h={h} rx={rx} label="" aria={aria} lit={lit} blink={blink} color={tint} fill={mix(tint, off ? 0.2 : 0.5)} ring={mix(tint, off ? 0.3 : 0.62)} ringWidth={0.5}
    {...(live ? { onClick, onDown, onUp, title: note } : { disabled: true, title: why ? NA(why) : note })} />;
}
/** Endless encoder (LOAD/SCROLL, BANK parameter): drag or arrow keys step it, a click / Enter presses it. */
function Encoder({ x, y, r, aria, text, onStep, onPress }: { x: number; y: number; r: number; aria: string; text: string; onStep: (d: number) => void; onPress: () => void }) {
  const drag = useRef<{ y: number; acc: number; moved: boolean } | null>(null);
  return (
    <g role="slider" aria-label={aria} aria-valuetext={text} tabIndex={0} className="s-knob" style={{ cursor: "ns-resize" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const g = drag.current; if (!g) return;
        g.acc += g.y - e.clientY; g.y = e.clientY;
        while (Math.abs(g.acc) >= 7) { const s = Math.sign(g.acc); onStep(s); g.acc -= s * 7; g.moved = true; }
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) onPress(); drag.current = null; }} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { onStep(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { onStep(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress(); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${text} (turn to step, press to select)`}</title>
      <circle cx={x + 0.4} cy={y + 0.7} r={r + 0.3} fill="#000" opacity={0.3} />
      <circle cx={x} cy={y} r={r} fill="#111113" stroke="#050506" strokeWidth={0.7} />
      <circle cx={x} cy={y} r={r * 0.73} fill="url(#r72-knurl)" stroke="#08090a" strokeWidth={1} />
      <circle cx={x} cy={y} r={r * 0.86} fill="none" stroke="#2c2c30" strokeWidth={r * 0.2} strokeDasharray=".5 .5" opacity={0.9} />
      <circle cx={x} cy={y} r={r * 0.24} fill="url(#r72-knurl)" stroke="#5b5e61" strokeWidth={0.3} />
    </g>
  );
}
/** 8-LED meter as printed (5 green, 2 yellow, 1 red), bottom-up; thresholds in dBFS. */
const MDB = [-30, -24, -18, -12, -8, -5, -2, -0.5];
function RMeter({ x, y0 = 24, peak, label }: { x: number; y0?: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const [c, o] = i === 7 ? ["#ff4646", "#4b2d30"] : i >= 5 ? ["#ffd94a", "#4b4733"] : ["#a6ec3c", "#36452f"];
        return <circle key={i} cx={x} cy={y0 + (7 - i) * 5.06} r={1.15} fill={db >= t ? c : o} stroke="#1b1c1e" strokeWidth={0.25}
          style={db >= t ? { filter: `drop-shadow(0 0 .8px ${c})` } : undefined} />;
      })}
    </g>
  );
}
/** Small slide switch (OFF left / ON right). */
function Slide({ x, y, on, aria, onToggle, title, vertical }: { x: number; y: number; on: boolean; aria: string; onToggle?: () => void; title?: string; vertical?: boolean }) {
  const live = !!onToggle;
  const [w, h] = vertical ? [2.4, 5.6] : [5.6, 2.4];
  return (
    <g role="switch" aria-label={aria} aria-checked={on} aria-disabled={!live} tabIndex={live ? 0 : -1} className={live ? "" : "dead"} style={{ cursor: live ? "pointer" : "not-allowed" }}
      onClick={live ? onToggle : undefined} onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onToggle!(); } } : undefined}>
      <title>{title ?? `${aria}: ${on ? "ON" : "OFF"}`}</title>
      <rect x={x - w / 2 - 1.2} y={y - h / 2 - 1.2} width={w + 2.4} height={h + 2.4} fill="transparent" />
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={0.4} fill="#070708" stroke="#4a4d50" strokeWidth={0.35} />
      <rect x={vertical ? x - 1 : x - 2.5 + (on ? 2.6 : 0)} y={vertical ? y - 2.5 + (on ? 0 : 2.6) : y - 1} width={vertical ? 2 : 2.4} height={vertical ? 2.4 : 2}
        rx={0.3} fill="#c9cdcf" stroke="#6b6f72" strokeWidth={0.25} />
    </g>
  );
}

/** The MID knob: the profile's low-mid band, else its first band that is neither HIGH nor LOW. */
const midBand = <B extends { control: string }>(bands: B[]) => bands.find((b) => b.control === "eq_lomid") ?? bands.find((b) => b.control !== "eq_hi" && b.control !== "eq_lo");

// ---------- the unit ----------
const XF_IDX = [0, 2, 1], XF_NAMES = ["slow (smooth)", "medium (full-centre)", "fast (sharp cut)"];      // CROSSFADER contour
const CH_IDX = [1, 0, 2], CH_NAMES = ["slow (slow start)", "medium (linear)", "fast (fast cut)"];       // DECK 1 / 2 contour
const MODE_X = [26.8, 50, 73, 96, 119], PAD_X = [31.2, 59.1, 86.7, 114.4];

// Pad modes (guide, "Pad Modes"): each mode button alternates between its two modes; SHIFT + AUTO LOOP = MANUAL LOOP 2.
type Mode = "cue" | "pitch" | "auto" | "man" | "man2" | "roll" | "padfx" | "sampler" | "faderfx" | "slicer" | "transport";
const MODE_KEYS: { top: string; bot: string; a: Mode; b: Mode; tint: string }[] = [
  { top: "CUE", bot: "PITCH PLAY", a: "cue", b: "pitch", tint: "#e9f2f4" }, { top: "AUTO LOOP", bot: "MAN LOOP", a: "auto", b: "man", tint: "#5ef08f" },
  { top: "ROLL", bot: "PAD FX", a: "roll", b: "padfx", tint: "#62e3f8" }, { top: "SAMPLER", bot: "FADER FX", a: "sampler", b: "faderfx", tint: "#ff8f90" },
  { top: "SLICER", bot: "TRANSPORT", a: "slicer", b: "transport", tint: "#fff6a6" }];
// LED colour of each mode as the guide gives it (lights white / green / dark blue / aqua / yellow / purple / red …)
const MODE_LED: Record<Mode, string> = { cue: "#f4f8fa", pitch: "#46f07a", auto: "#3b62ff", man: "#46f07a", man2: "#ffe94a", roll: "#55e6ff", padfx: "#ffe94a",
  sampler: "#b26bff", faderfx: "#46f07a", slicer: "#ff4a4a", transport: "#46f07a" };
const MODE_NAME: Record<Mode, string> = { cue: "CUE", pitch: "PITCH PLAY", auto: "AUTO LOOP", man: "MANUAL LOOP", man2: "MANUAL LOOP 2", roll: "ROLL", padfx: "PAD FX",
  sampler: "SAMPLER", faderfx: "FADER FX", slicer: "SLICER", transport: "TRANSPORT" };
const HOT = ["#ff3b3b", "#ff8a1f", "#3b6bff", "#ffe23b", "#3bff5a", "#ff3bf0", "#3bf3ff", "#9b3bff"];   // hot-cue colours 1–8
const LOOPS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
const frac = (b: number) => (b >= 1 ? `${b}` : `1/${Math.round(1 / b)}`);
// PITCH PLAY layouts (pads 1–8, semitones) for the Up / Middle / Down ranges of the guide's diagrams
const PITCH: number[][] = [[-3, -2, -1, 0, -7, -6, -5, -4], [0, 1, 2, 3, -4, -3, -2, -1], [4, 5, 6, 7, 0, 1, 2, 3]];
const PITCH_RANGE = ["DOWN", "MIDDLE", "UP"];
// PAD FX (top row selects, bottom row triggers sizes 1–4, shortest → longest; the guide gives no beat values for the sizes:
// 1 / 2 / 4 / 8 beats for the two stopping effects). VINYL BRAKE ("slows as if a platter has stopped, fading out to silence
// after the time selected") = the engine's ONE-SHOT BRAKE (35: slows once and ends silent; the cyclic VINYL BRAKE 14 would
// restart while the pad is held); BACKSPIN ("plays backwards and speeds up ... fading out to silence after the time
// selected") = the engine's BACK SPIN fade-out variant (42). ECHO can be combined with the other effect ("All other effects
// are exclusive").
const PADFX: { name: string; type: number | null; sizes: number[] }[] = [
  { name: "VINYL BRAKE", type: 35, sizes: [1, 2, 4, 8] }, { name: "BACKSPIN", type: 42, sizes: [1, 2, 4, 8] },
  { name: "GATE", type: 10, sizes: [1 / 8, 1 / 4, 1 / 2, 1] }, { name: "ECHO", type: 1, sizes: [1 / 4, 1 / 2, 3 / 4, 1] }];
const isEchoFx = (sel: number) => PADFX[sel].type === 1;
// FADER FX pads 5–8: rhythmic gates (TRANS) at the pattern's rate; the click-flare pads 1–4 need a fader-pattern sequencer
const FADERFX = [{ name: "TRANSFORMERS", beats: 1 / 4 }, { name: "2-TO-1 ALTERNATOR", beats: 1 / 2 }, { name: "TRI-FORMS", beats: 1 / 3 }, { name: "UZI", beats: 1 / 16 }];
const SLICE_DOMAIN = [2, 4, 8, 16, 32];
// Beat FX: each bank's FX 1–3 / FLEX FX toggle slots in its chain (FX1 > FX2 > FX3 > FLEX FX). Bank A runs on engine beat-FX
// units 0–3 and bank B on units 4–7 (unit order = chain order), so up to the guide's eight effects sound at once; Pad FX /
// Fader FX take a free unit (from the top) while held.
const FX_NAMES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL",
  "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS",
  "TIME SWEEP ECHO", "DUCKING ECHO", "ECHO OUT", "FILL OUT", "HELIX OUT", "HP FILTER", "LP FILTER", "FADER SYNTH", "BACK SPIN",
  "TIMEWARP", "ENIGMA JET", "STRETCH", "BIT CRUSH", "REV ROLL", "BEAT BREAK"];
const FX_BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16];
const fxTime = (type: number, i: number) => (type === 4 || type === 5 ? i / (FX_BEATS.length - 1) : type === 13 ? -1 + (2 * i) / (FX_BEATS.length - 1) : FX_BEATS[i]);
const fxTimeText = (type: number, i: number) => (type === 29 || type === 31 ? "—" : type === 4 || type === 5 ? `SIZE ${Math.round(fxTime(type, i) * 100)}%` : type === 13 ? `PITCH ${fxTime(type, i) > 0 ? "+" : ""}${Math.round(fxTime(type, i) * 100)}%`
  : `${frac(FX_BEATS[i])} BEAT`);
const SLOT_NAMES = ["FX 1", "FX 2", "FX 3", "FLEX FX"];
const BEAT_BREAK = 31;
// BEAT BREAKER pattern list (guide: the pattern NUMBER is the Time parameter; SHIFT + press of the parameter knob edits it by
// raising / lowering blocks; only patterns 11–16 are saved at power-off). The factory patterns are NOT published anywhere we
// could find, so none are invented: the list starts with the three published examples (every beat, every 8th, every 16th) in
// 1–3 and the default (every beat) everywhere else. Bit k = re-strike on 16th k of the bar; the engine always re-strikes the
// four main beats (bits 0, 4, 8, 12), so those blocks are fixed.
const BB_MAIN = 0x1111;
const BB_INIT = [0x1111, 0x5555, 0xffff, ...Array(13).fill(0x1111)] as number[];
const BB_EDIT = Array.from({ length: 16 }, (_, k) => k).filter((k) => k % 4);   // the 12 editable blocks
const BB_STORE = "submotif.lic.rane72.beatbreaker";
const loadBB = (): number[] => {
  const pats = [...BB_INIT];
  try {
    const j = JSON.parse(localStorage.getItem(BB_STORE) ?? "{}");   // only patterns 11–16 are ever stored
    if (Array.isArray(j.saved) && j.saved.length === 6) j.saved.forEach((m: unknown, i: number) => { if (Number.isInteger(m) && (m as number) >= 0 && (m as number) <= 0xffff) pats[10 + i] = (m as number) | BB_MAIN; });
  } catch { /* storage unavailable: defaults */ }
  return pats;
};
const saveBB = (pats: number[]) => { try { localStorage.setItem(BB_STORE, JSON.stringify({ saved: pats.slice(10) })); } catch { /* storage unavailable */ } };
type Bank = { types: number[]; beats: number[]; pat: number[]; on: boolean[]; focus: number; depth: number; select: boolean; route: boolean[] };
/** Default banks: A routed to deck 1, B to deck 2 (the guide: "by default, effects are routed to Deck 1 and Deck 2"). */
const bank0 = (c: number): Bank => ({ types: [1, 4, 6, 7], beats: [5, 5, 5, 5], pat: [0, 0, 0, 0], on: [false, false, false, false], focus: 0, depth: 0.5, select: false, route: [c === 0, c === 1] });
/** The slot Touch FX's X axis times: the Flex FX when it is on, else the first active slot (−1 = none). */
const touchSlot = (b: Bank) => (b.on[3] ? 3 : b.on.indexOf(true));
type Page = "deck" | "library" | "effects" | "touch" | "menu";

export function RaneS72Unit({ n, v, set, t, profile }: MixerProps) {
  const { notify } = useApp();
  const [rev, setRev] = useState([false, false]);  // DECK 1 / 2 fader REVERSE (fader polarity)
  const [swap, setSwap] = useState(false);          // DECK SWAP: left fader drives deck 2, right fader deck 1
  const live = (c: number) => c < n;
  const na = { disabled: true, title: NA("channel not in use") };
  const tr = (c: number, cmd: Parameters<typeof api.transport>[1]) => { api.transport(c, cmd).catch((e) => notify(errText(e), "err")); };

  // ---- SHIFT: the key latches for the next action; the computer's Shift key works as a held SHIFT too ----
  const [shift, setShift] = useState(false);
  const shiftKey = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Shift") shiftKey.current = e.type === "keydown"; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const sh = () => shift || shiftKey.current;
  const used = () => setShift(false);

  // ---- decks (telemetry) and their track details (hot cues, grid, sample rate) ----
  const dk = (c: number) => t?.decks?.[c];
  const [details, setDetails] = useState<(TrackDetail | null)[]>([null, null]);
  const loadDetail = (c: number) => {
    const id = dk(c)?.asset_id;
    if (!id) { setDetails((a) => a.map((x, i) => (i === c ? null : x))); return; }
    api.trackDetail(id).then((d) => setDetails((a) => a.map((x, i) => (i === c ? (d && (d as TrackDetail).cues ? d : null) : x)))).catch(() => {});
  };
  const ids = [dk(0)?.asset_id ?? null, dk(1)?.asset_id ?? null];
  useEffect(() => loadDetail(0), [ids[0]]);
  useEffect(() => loadDetail(1), [ids[1]]);
  const sr = (c: number) => details[c]?.sample_rate ?? 44100;
  const pos = (c: number) => dk(c)?.position_frames ?? 0;
  const hot = (c: number): (CueInfo | undefined)[] => Array.from({ length: 8 }, (_, i) => details[c]?.cues?.find((q) => q.hotcue_slot === i));

  // ---- The crossfader always acts on both channels on this mixer: a channel left on THRU goes to its side ----
  const xa = v("xf_assign", 0, 0), xb = v("xf_assign", 1, 0);
  useEffect(() => {
    if (!t) return;
    if (xa === 0 && xb === 0) { set("xf_assign", 0, 1); set("xf_assign", 1, 2); }
    else if (xa === 0) set("xf_assign", 0, 3 - xb);
    else if (xb === 0) set("xf_assign", 1, 3 - xa);
  }, [xa, xb, !!t]);
  const xfRev = xa === 2 && xb === 1;

  // physical fader k ↔ channel (DECK SWAP) and polarity (REVERSE); toggling keeps the caps where they are
  const chOf = (k: number, sw = swap) => (sw ? 1 - k : k);
  const phys = (k: number) => { const c = chOf(k), fv = v("fader", c, 1); return rev[c] ? 1 - fv : fv; };
  const setPhys = (k: number, p: number, sw = swap, rv = rev) => { const c = chOf(k, sw); if (live(c)) set("fader", c, rv[c] ? 1 - p : p); };
  const toggleSwap = () => { const p = [phys(0), phys(1)], s = !swap; setSwap(s); setPhys(0, p[0], s); setPhys(1, p[1], s); };
  const toggleRev = (c: number) => { const p = [phys(0), phys(1)], r = rev.map((b, i) => (i === c ? !b : b)); setRev(r); setPhys(0, p[0], swap, r); setPhys(1, p[1], swap, r); };

  // ---- touchscreen pages: Waveform (deck) view, Library, Effects, Touch FX, Main menu ----
  const [page, setPageRaw] = useState<Page>("deck");
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const fetchTracks = () => api.listTracks("").then((l) => setTracks(Array.isArray(l) ? l : [])).catch((e) => notify(errText(e), "err"));
  useEffect(() => { fetchTracks(); }, []);
  const setPage = (p: Page) => { if (p === "library") fetchTracks(); setPageRaw(p); };
  const scroll = (d: number) => { if (page !== "library") setPage("library"); setSel((s) => Math.max(0, Math.min(Math.max(0, tracks.length - 1), s + d * (sh() ? 10 : 1)))); if (sh()) used(); };
  const loadPress = (c: number) => {
    if (page !== "library") { setPage("library"); return; }
    const tk = tracks[sel];
    if (!tk || !live(c)) return;
    if (dk(c)?.playing) { notify(`Deck ${c + 1} is playing — pause it before loading`, "warn"); return; }
    api.loadDeck(c, tk.id).then(() => notify(`Loaded “${tk.title}” on deck ${c + 1}`, "ok")).catch((e) => notify(errText(e), "err"));
    if (sh()) used();
  };
  const [overlay, setOverlay] = useState<{ c: number; at: number } | null>(null);
  useEffect(() => { if (!overlay) return; const id = window.setTimeout(() => setOverlay(null), 5000); return () => window.clearTimeout(id); }, [overlay]);

  // ---- pad modes and their state per deck ----
  const [mode, setMode] = useState<Mode[]>(["cue", "cue"]);
  const upd = <T,>(f: (a: [T, T]) => void, c: number, val: T) => f(((a: T[]) => a.map((x, i) => (i === c ? val : x))) as any);
  const [pitchRange, setPitchRange] = useState([1, 1]);
  const [pitchCue, setPitchCue] = useState<(number | null)[]>([null, null]);
  const [autoWin, setAutoWin] = useState([2, 2]);        // first of the 8 visible auto-loop lengths (1/8 … 16)
  const [rollWin, setRollWin] = useState([0, 0]);        // first of the 8 visible roll lengths (1/32 … 4)
  const [autoLen, setAutoLen] = useState<(number | null)[]>([null, null]);
  // saved loops live in the library as the track's memory loops; pads keep the slot they were saved on this session,
  // the others fill the free slots in track order
  const [slotMap, setSlotMap] = useState<Record<string, (string | null)[]>>({});
  const saved: ({ id: string; s: number; e: number } | null)[][] = [0, 1].map((c) => {
    const mem = (details[c]?.cues ?? []).filter((q) => q.role === "memory" && q.loop_end_frame != null && q.loop_end_frame > q.frame + 16).sort((a, b) => a.frame - b.frame);
    const map = (ids[c] && slotMap[ids[c]!]) || [];
    const placed: (CueInfo | null)[] = Array.from({ length: 8 }, (_, i) => mem.find((q) => q.id === map[i]) ?? null);
    const rest = mem.filter((q) => !placed.includes(q));
    for (let i = 0; i < 8 && rest.length; i++) if (!placed[i]) placed[i] = rest.shift()!;
    return placed.map((q) => (q ? { id: q.id, s: q.frame, e: q.loop_end_frame! } : null));
  });
  const saveSlot = (c: number, k: number, s0: number, e0: number) => {
    const id = ids[c]; if (!id) return;
    api.addMemoryCue(id, s0, e0).then((q) => { setSlotMap((a) => ({ ...a, [id]: (a[id] ?? Array(8).fill(null)).map((x, j) => (j === k ? q.id : x)) })); loadDetail(c); })
      .catch((e) => notify(errText(e), "err"));
  };
  const [manIn, setManIn] = useState<(number | null)[]>([null, null]);
  const [padFxSel, setPadFxSel] = useState([0, 0]);
  const [domain, setDomain] = useState([2, 2]);           // slicer domain index (8 beats)
  const [held, setHeld] = useState<{ c: number; k: number; kind: Mode; own?: boolean; at: number } | null>(null);
  useEffect(() => { setManIn((a) => [null, a[1]]); }, [ids[0]]);
  useEffect(() => { setManIn((a) => [a[0], null]); }, [ids[1]]);

  const pickMode = (c: number, i: number) => {
    const m = MODE_KEYS[i], cur = mode[c];
    let next: Mode;
    if (sh()) {
      used();
      if (i !== 1) { notify(i === 3 ? NA("Flip (Serato expansion pack)") : NA("custom pad modes"), "warn"); return; }
      next = "man2";
    } else next = cur === m.a ? m.b : m.a;
    if (held?.c === c) padUp(c, held.k);   // a new pad mode disables any active pad FX / roll on that deck
    setPfx((a) => a.filter((x) => x.c !== c));
    upd(setMode, c, next);
    setOverlay({ c, at: Date.now() });
  };

  const padLabel = (c: number, k: number): string => {
    const m = mode[c];
    switch (m) {
      case "cue": return `HOT CUE ${k + 1}`;
      case "pitch": { const s = PITCH[pitchRange[c]][k]; return `${s > 0 ? "+" : ""}${s} ST`; }
      case "auto": return `LOOP ${frac(LOOPS[autoWin[c] + k])}`;
      case "man": case "man2": return k < 4 ? `LOOP ${k + 1 + (m === "man2" ? 4 : 0)}` : ["LOOP IN", "LOOP OUT", "LOOP ON/OFF", "RELOOP"][k - 4];
      case "roll": return `ROLL ${frac(LOOPS[rollWin[c] + k])}`;
      case "padfx": return k < 4 ? PADFX[k].name : `SIZE ${k - 3}`;
      case "sampler": return "—";
      case "faderfx": return k < 4 ? `${k + 1}-CLICK FLARE` : FADERFX[k - 4].name;
      case "slicer": return `SLICE ${k + 1}`;
      case "transport": return ["BEND −", "BEND +", "PITCH −", "PITCH +", "KEYLOCK", "SYNC", "CUE", "PLAY"][k];
    }
  };

  const loopSet = (c: number, s: number, e: number) => { const d = dk(c); if (d && e > s && s >= 0 && e <= d.duration_s * sr(c)) tr(c, { action: "loop_set", start: Math.round(s), end: Math.round(e) }); };
  const slices = (c: number) => {
    const g = details[c]?.grid, beats = g?.beats ?? [];
    if (!dk(c)?.grid_valid || beats.length < 2) return null;
    const p = pos(c), dom = SLICE_DOMAIN[domain[c]];
    let bi = 0;
    while (bi + 1 < beats.length && beats[bi + 1] <= p) bi++;
    const start = bi - (bi % dom), per = dom / 8;
    return { start, per, beats, cur: Math.floor((bi - start) / per) };
  };

  const padDown = (c: number, k: number) => {
    const d = dk(c), m = mode[c], asset = d?.asset_id;
    switch (m) {
      case "cue": {
        if (!asset) return;
        const hc = hot(c)[k];
        if (hc && sh()) { used(); api.deleteCue(hc.id).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err")); }
        else if (hc && hc.loop_end_frame != null && hc.loop_end_frame > hc.frame + 16) { loopSet(c, hc.frame, hc.loop_end_frame); tr(c, { action: "seek", frame: Math.round(hc.frame) }); }
        // SLIP on (Serato): playback jumps to the cue while the pad is held and returns to where the track would be on release
        else if (hc) { tr(c, { action: "slip_jump", frame: hc.frame, hold: true }); setHeld({ c, k, kind: m, at: Date.now() }); }
        else api.setHotcue(asset, k, Math.round(pos(c))).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err"));
        return;
      }
      case "pitch": {
        const hs = hot(c);
        if (sh()) { used(); if (hs[k]) upd(setPitchCue, c, k); return; }
        const slot = pitchCue[c] ?? hs.findIndex(Boolean), hc = slot >= 0 ? hs[slot] : undefined;
        if (!hc) return;
        set("key_shift", c, PITCH[pitchRange[c]][k]);
        tr(c, { action: "seek", frame: hc.frame });
        if (!d?.playing) tr(c, { action: "play", quantize: false });
        return;
      }
      case "auto": {
        const len = LOOPS[autoWin[c] + k];
        if (d?.loop_active && autoLen[c] === len) { tr(c, { action: "loop_exit" }); upd(setAutoLen, c, null); }
        else { tr(c, { action: "loop", beats: len }); upd(setAutoLen, c, len); }
        return;
      }
      case "man": case "man2": {
        const r = sr(c);
        if (k < 4) {
          const slot = k + (m === "man2" ? 4 : 0), lp = saved[c][slot];
          if (lp && sh()) { used(); api.deleteCue(lp.id).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err")); }
          else if (lp) { const on = d?.loop_active && Math.abs(d.loop_start_s * r - lp.s) < r * 0.01; if (on) tr(c, { action: "loop_exit" }); else loopSet(c, lp.s, lp.e); }
          else if (d?.loop_active) saveSlot(c, slot, d.loop_start_s * r, d.loop_end_s * r);
        } else if (k === 4) upd(setManIn, c, pos(c));
        else if (k === 5) { const a = manIn[c]; if (a != null && pos(c) > a) loopSet(c, a, pos(c)); }
        else if (k === 6) tr(c, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" });
        else tr(c, { action: "reloop" });
        return;
      }
      case "roll": {
        const own = !d?.slip;
        if (own) tr(c, { action: "slip", on: true });
        tr(c, { action: "loop", beats: LOOPS[rollWin[c] + k] });
        setHeld({ c, k, kind: m, own, at: Date.now() });
        return;
      }
      case "padfx": {
        if (k < 4) { if (PADFX[k].type != null) upd(setPadFxSel, c, k); return; }
        // ECHO combines with one other effect; the others are exclusive (a new one replaces the previous non-echo effect)
        const sel = padFxSel[c], echo = isEchoFx(sel);
        setPfx((a) => [...a.filter((x) => x.c !== c || isEchoFx(x.sel) !== echo), { c, k, sel, at: Date.now() }]);
        return;
      }
      case "faderfx":
        if (k >= 4) setHeld({ c, k, kind: m, at: Date.now() });
        return;
      case "slicer": {
        const s = slices(c);
        if (!s) return;
        const a = s.start + k * s.per, b = a + s.per;
        if (b >= s.beats.length) return;
        const own = !d?.slip;
        if (own) tr(c, { action: "slip", on: true });
        loopSet(c, s.beats[a], s.beats[b]);
        setHeld({ c, k, kind: m, own, at: Date.now() });
        return;
      }
      case "transport": {
        if (k === 0 || k === 1) { tr(c, { action: "nudge", amount: k === 0 ? -0.04 : 0.04 }); setHeld({ c, k, kind: m, at: Date.now() }); }
        else if (k === 2 || k === 3) { if (!d?.sync) tr(c, { action: "rate", rate: Math.max(0.5, Math.min(1.5, (d?.rate ?? 1) + (k === 2 ? -0.001 : 0.001))) }); }
        else if (k === 4) { if (sh()) { used(); notify(NA("INT / REL control-vinyl modes"), "warn"); } else tr(c, { action: "keylock", on: !d?.keylock }); }
        else if (k === 5) { tr(c, { action: "sync", on: !sh() }); if (sh()) used(); }
        else if (k === 6) tr(c, { action: "seek", frame: Math.round((d?.cue_s ?? 0) * sr(c)) });
        else tr(c, d?.playing ? { action: "pause" } : { action: "play", quantize: false });
        return;
      }
    }
  };
  function padUp(c: number, k: number) {
    setPfx((a) => (a.some((x) => x.c === c && x.k === k) ? a.filter((x) => !(x.c === c && x.k === k)) : a));
    if (!held || held.c !== c || held.k !== k) return;
    if (held.kind === "roll" || held.kind === "slicer") { tr(c, { action: "loop_exit" }); if (held.own) tr(c, { action: "slip", on: false }); }
    if (held.kind === "transport") tr(c, { action: "nudge", amount: 0 });
    if (held.kind === "cue") tr(c, { action: "slip_jump", frame: 0, hold: false });
    setHeld(null);
  }

  const param = (c: number, dir: -1 | 1) => {
    const d = dk(c), m = mode[c], r = sr(c), s = sh();
    if (s) used();
    const shiftLoop = () => { if (d?.loop_active) { const len = (d.loop_end_s - d.loop_start_s) * r; loopSet(c, d.loop_start_s * r + dir * len, d.loop_end_s * r + dir * len); } };
    switch (m) {
      case "pitch": if (s) set("key_shift", c, Math.max(-12, Math.min(12, v("key_shift", c, 0) + dir))); else upd(setPitchRange, c, Math.max(0, Math.min(2, pitchRange[c] + dir))); break;
      case "auto": if (s) shiftLoop(); else upd(setAutoWin, c, Math.max(0, Math.min(LOOPS.length - 8, autoWin[c] + dir))); break;
      case "man": case "man2":
        if (s) shiftLoop();
        else if (d?.loop_active) loopSet(c, d.loop_start_s * r, d.loop_start_s * r + (d.loop_end_s - d.loop_start_s) * r * (dir > 0 ? 2 : 0.5));
        break;
      case "roll": upd(setRollWin, c, Math.max(0, Math.min(LOOPS.length - 8, rollWin[c] + dir))); break;
      case "slicer": upd(setDomain, c, Math.max(0, Math.min(SLICE_DOMAIN.length - 1, domain[c] + dir))); break;
    }
    setOverlay({ c, at: Date.now() });
  };
  const paramNote = (m: Mode) => (["cue", "padfx", "faderfx", "transport"].includes(m) ? `PARAMETER has no function in ${MODE_NAME[m]} mode` : undefined);

  // ---- effects: banks A/B, paddles, Touch FX, Pad FX / Fader FX → the engine's eight beat-FX units ----
  const [banks, setBanks] = useState<Bank[]>([bank0(0), bank0(1)]);
  const bankUpd = (c: number, f: (b: Bank) => Bank) => setBanks((a) => a.map((b, i) => (i === c ? f(b) : b)));
  const [paddle, setPaddle] = useState([0, 0]);          // 0 centre, 1 latched (pushed away), 2 momentary (pulled)
  const [paddleAt, setPaddleAt] = useState([0, 0]);
  const setPad = (c: number, p: number) => { upd(setPaddle, c, p); upd(setPaddleAt, c, Date.now()); };
  const [touch, setTouch] = useState<{ c: number; on: boolean; x: number; y: number; at: number; col: number }>({ c: 0, on: false, x: 0.5, y: 0.5, at: 0, col: 0 });
  const [pfx, setPfx] = useState<{ c: number; k: number; sel: number; at: number }[]>([]);   // Pad FX pads held (ECHO combines with one other)
  // BEAT BREAKER: the 16-pattern list (11–16 persist) and the block editor (bank, slot, cursor over the 12 editable blocks)
  const [bbPats, setBbPats] = useState<number[]>(loadBB);
  const [bbEdit, setBbEdit] = useState<{ c: number; slot: number; cur: number } | null>(null);
  const editing = !!bbEdit && banks[bbEdit.c].focus === bbEdit.slot && banks[bbEdit.c].types[bbEdit.slot] === BEAT_BREAK;
  const bbToggle = (p: number, k: number) => { const m = bbPats.slice(); m[p] = (m[p] ^ (1 << k)) | BB_MAIN; setBbPats(m); saveBB(m); };
  // FX tempo per deck (guide: "per channel"): SHIFT + TAP taps the deck in focus; 0 = AUTO = follow that deck's tempo
  const [tapBpm, setTapBpm] = useState([0, 0]);
  const [fxDeck, setFxDeck] = useState(0);               // deck in focus for TAP (Touch FX deck arrows, Effects view tempo fields)
  const taps = useRef<number[]>([]);
  const focusDeck = (c: number) => { if (c !== fxDeck) taps.current = []; setFxDeck(c); };
  const tap = () => {
    const c = fxDeck, now = performance.now(), a = taps.current.filter((x) => now - x < 2500);
    a.push(now); taps.current = a.slice(-5);
    if (a.length >= 2) { const iv = (a[a.length - 1] - a[0]) / (a.length - 1); if (iv > 150 && iv < 2000) { const b = Math.round(60000 / iv * 10) / 10; upd(setTapBpm, c, b); } }
  };
  const autoBpm = (c: number) => { const d = dk(c); return d?.bpm ? d.bpm * (d.rate || 1) : 0; };
  const deckBpm = (c: number) => tapBpm[c] || autoBpm(c);
  /** One slot's engine settings: Beat Breaker = pattern number (the Time parameter; Touch FX X sweeps 1…16), otherwise the beat value. */
  const slotCfg = (b: Bank, i: number, tx?: number) => {
    const type = b.types[i];
    if (type === BEAT_BREAK) { const p = tx != null ? Math.round(tx / (FX_BEATS.length - 1) * 15) : b.pat[i]; return { type, time: 1, pattern: bbPats[p] | BB_MAIN, text: `PATTERN ${p + 1}` }; }
    const bi = tx ?? b.beats[i];
    return { type, time: fxTime(type, bi), pattern: BB_MAIN, text: fxTimeText(type, bi) };
  };
  // Requests. A deck is engaged by its paddle (latched / momentary) or Touch FX. A slot that is on and whose bank is routed to an
  // engaged deck takes engine unit 4·bank + slot with beat_fx_target = the channel bits of those decks, so the engine chains
  // FX1 > FX2 > FX3 > FLEX FX of bank A, then of bank B. Pad FX / Fader FX (single effects) take the highest free unit; with all
  // eight units busy the newest one takes unit 7. The tempo of a unit follows the newest engaged deck it serves.
  type Slot = { type: number; time: number; pattern: number; depth: number; target: number; deck: number; name: string };
  const touchOn = page === "touch" && touch.on && live(touch.c);
  const engaged = (c: number) => live(c) && (paddle[c] > 0 || (touchOn && touch.c === c));
  const engAt = (c: number) => Math.max(paddle[c] ? paddleAt[c] : 0, touchOn && touch.c === c ? touch.at : 0);
  const slots: (Slot | null)[] = Array(8).fill(null);
  banks.forEach((bk, bi) => bk.on.forEach((on, i) => {
    const ds = [0, 1].filter((c) => engaged(c) && bk.route[c]);
    if (!on || !ds.length) return;
    const tdeck = ds.includes(touch.c) && touchOn && i === touchSlot(bk);
    const cfg = slotCfg(bk, i, tdeck ? Math.round(touch.x * (FX_BEATS.length - 1)) : undefined);
    slots[bi * 4 + i] = { type: cfg.type, time: cfg.time, pattern: cfg.pattern, depth: bk.depth, target: ds.reduce((m, c) => m | (1 << c), 0),
      deck: ds.reduce((a, c) => (engAt(c) > engAt(a) ? c : a), ds[0]), name: FX_NAMES[cfg.type] };
  }));
  const singles: { c: number; type: number; time: number; name: string; at: number }[] = pfx.map((h) => { const f = PADFX[h.sel]; return { c: h.c, type: f.type ?? 1, time: f.sizes[h.k - 4], name: f.name, at: h.at }; });
  if (held?.kind === "faderfx") { const f = FADERFX[held.k - 4]; singles.push({ c: held.c, type: 10, time: f.beats, name: f.name, at: held.at }); }
  const free = [7, 6, 5, 4, 3, 2, 1, 0].filter((u) => !slots[u]);
  for (const sg of singles.sort((x, y) => y.at - x.at)) slots[free.length ? free.shift()! : 7] = { type: sg.type, time: sg.time, pattern: BB_MAIN, depth: 1, target: 1 << sg.c, deck: sg.c, name: sg.name };
  const slotKey = (x: Slot | null) => (x ? `${x.type}|${x.time}|${x.pattern}|${x.depth}|${x.target}|${tapBpm[x.deck]}|${x.deck}` : "off");
  const lastKey = useRef<string[]>(Array(8).fill("off"));
  const slotsKey = slots.map(slotKey).join("/");
  useEffect(() => {
    slots.forEach((x, u) => {
      const key = slotKey(x);
      if (key === lastKey.current[u]) return;
      lastKey.current[u] = key;
      if (!x) { set("beat_fx_on", u, 0); return; }
      set("beat_fx_type", u, x.type); set("beat_fx_time", u, x.time); set("beat_fx_depth", u, x.depth); set("beat_fx_bands", u, 7);
      if (x.type === BEAT_BREAK) set("beat_fx_pattern", u, x.pattern);
      // per-deck tempo: a tapped tempo is the unit's own (beat_fx_unit_bpm), AUTO follows the deck (beat_fx_tempo_deck)
      if (tapBpm[x.deck] > 0) { set("beat_fx_unit_bpm", u, tapBpm[x.deck]); set("beat_fx_tempo_deck", u, -1); }
      else { set("beat_fx_unit_bpm", u, 0); set("beat_fx_tempo_deck", u, x.deck); }
      set("beat_fx_target", u, x.target); set("beat_fx_on", u, 1);
    });
  }, [slotsKey]);
  const soundsOn = (c: number) => slots.filter((x): x is Slot => !!x && !!(x.target & (1 << c)));
  const chainText = [0, 1].map((c) => ({ c, l: soundsOn(c).map((x) => x.name) })).filter((x) => x.l.length).map((x) => `CH ${x.c + 1}: ${x.l.join(" > ")}`).join(" · ");
  // Touch FX Y axis: high-pass (up) / low-pass (down) on the deck in focus, released → back to the knob's setting
  const touchMove = (x: number, y: number, start: boolean) => {
    const c = touch.c;
    if (!live(c)) return;
    const col = start ? v("color", c, 0) : touch.col;
    if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0);
    const f = y < 0.5 ? (0.5 - y) * 2 : -(y - 0.5) * 2;
    set("color", c, Math.abs(f) < 0.04 ? 0 : Math.max(-1, Math.min(1, f)));
    setTouch((s) => ({ ...s, on: true, x, y, at: start ? Date.now() : s.at, col }));
  };
  const touchEnd = () => { if (!touch.on) return; set("color", touch.c, touch.col); setTouch((s) => ({ ...s, on: false })); };

  const filterKnob = (c: number, x: number) => {
    const col = v("color", c, 0);
    return <RKnob x={x} y={173.6} r={7.1} c="blue" aria={`Channel ${c + 1} LP/HP filter`} value={col} min={-1} max={1} def={0}
      format={(y) => (Math.abs(y) < 0.02 ? "off" : y < 0 ? `LP ${Math.round(-y * 100)}%` : `HP ${Math.round(y * 100)}%`)}
      {...(live(c) ? { onChange: (y: number) => { if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0); set("color", c, Math.abs(y) < 0.02 ? 0 : y); } } : na)} />;
  };
  const eqKnobs = (c: number, x: number) => {
    const by = (id: string) => profile.bands.find((b) => b.control === id);
    const bands = [by("eq_hi"), midBand(profile.bands), by("eq_lo")];
    return ["HIGH", "MID", "LOW"].map((l, i) => {
      const y = [81.3, 111.8, 143.1][i], b = bands[i];
      if (!b) return <g key={l}><Dead x={x} y={y} r={7.3} aria={`Channel ${c + 1} ${l}`} why="this EQ band in the active EQ profile" /><Label x={x} y={y + 13.5} size={2.7} fill={INK} weight={700}>{l}</Label></g>;
      const lo = b.kill ? -26 : b.min;
      return (
        <g key={l}>
          <RKnob x={x} y={y} r={7.3} eq aria={`Channel ${c + 1} ${l === "LOW" ? "Low" : b.label}`} value={toPos(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
            format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
            {...(live(c) ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max)) } : na)} />
          <Label x={x - 7.6} y={y + 9.7} size={2.3} fill={DIM} weight={700}>{b.kill ? "OFF" : `${b.min}`}</Label>
          <Label x={x + 7.8} y={y + 9.7} size={2.3} fill={DIM} weight={700}>+{b.max}</Label>
          <Label x={x} y={y + 13.5} size={2.7} fill={INK} weight={700}>{l}</Label>
        </g>
      );
    });
  };

  const deck = (c: number) => {
    const x = DX[c], cue = v("cue", c, 0) > 0.5, mx = c === 0 ? 70.9 : M(70.9);
    return (
      <g key={`deck${c}`} role="group" aria-label={`Deck ${c + 1}`}>
        <Label x={c === 0 ? 60.3 : M(60.3)} y={5.4} size={3} fill="#ffffff" weight={800}>DECK {c + 1}</Label>
        {/* deck source: USB A · PH/CD · AUX · USB B */}
        <Label x={x - 4} y={10.4} size={2.3} fill={INK} weight={700}>PH/</Label><Label x={x - 4} y={12.6} size={2.3} fill={INK} weight={700}>CD</Label>
        <Label x={x + 4.6} y={11.2} size={2.3} fill={INK} weight={700}>AUX</Label>
        <Label x={x - 9.8} y={17.6} size={2.6} fill="#77d65a" weight={800}>A</Label><Label x={x + 9.8} y={17.6} size={2.6} fill="#ff9a4a" weight={800}>B</Label>
        <path d={`M${x - 9.8} 14.8v-3.8M${x - 11} 12.6l1.2 1.1M${x - 8.6} 12l-1.2 1.1`} stroke="#77d65a" strokeWidth={0.4} fill="none" style={{ pointerEvents: "none" }} />
        <path d={`M${x + 9.8} 14.8v-3.8M${x + 8.6} 12.6l1.2 1.1M${x + 11} 12l-1.2 1.1`} stroke="#ff9a4a" strokeWidth={0.4} fill="none" style={{ pointerEvents: "none" }} />
        <RKnob x={x + 0.4} y={21} r={7.4} c="none" pointer="#f6f8f8" aria={`Deck ${c + 1} source`} value={0.574} min={0} max={1} def={0.75} disabled
          title={NA("deck source select (USB A / PH-CD / AUX / USB B): each channel plays its SUBMOTIF deck")} />
        <RMeter x={mx} peak={live(c) ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
        <RKnob x={x + 0.4} y={50} r={7.1} aria={`Channel ${c + 1} level`} value={toPos(v("trim", c, 0), -24, 12)} min={0} max={1} def={0.5}
          format={(p) => dbFmt(toDb(p, -24, 12))} {...(live(c) ? { onChange: (p: number) => set("trim", c, toDb(p, -24, 12)) } : na)} />
        <Label x={x + 0.4} y={64.4} size={2.7} fill={INK} weight={700}>LEVEL</Label>
        {eqKnobs(c, x)}
        {filterKnob(c, x)}
        <Label x={x - 7} y={182.4} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={x + 7.4} y={182.4} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={x} y={188.4} size={2.7} fill={INK} weight={700}>LP / HP</Label>
        {/* CUE above the faders */}
        <Label x={[132.6, 152.4][c]} y={279.5} size={2.6} fill={INK} weight={700}>CUE</Label>
        <Key x={[126.5, 146.3][c]} y={281.9} w={12.2} h={6.7} tint="#ffad45" lit={cue} aria={`Channel ${c + 1} cue`} onClick={live(c) ? () => set("cue", c, cue ? 0 : 1) : undefined}
          why={live(c) ? undefined : "channel not in use"} />
      </g>
    );
  };

  const fxCol = (c: number) => {
    const x = c === 0 ? 91.8 : M(91.8), b = banks[c], bn = c === 0 ? "A" : "B";
    return (
      <g key={`fx${c}`} role="group" aria-label={`Library and effects bank ${bn}`}>
        <Label x={x} y={13.6} size={2.5} fill={INK} weight={700}>BACK</Label>
        <Key x={x - 6.3} y={15.4} w={12.5} h={6.7} tint="#dfeaff" lit={page !== "deck"} aria={`Back (${c + 1})`} onClick={() => { if (sh()) used(); setPage("deck"); }}
          note="Back: return to the previous screen" />
        <Label x={x} y={28.2} size={2.5} fill={INK} weight={700}>LOAD</Label>
        <Encoder x={x} y={36.6} r={5.9} aria={`Load / scroll (deck ${c + 1})`} text={tracks[sel]?.title ?? "library empty"} onStep={scroll} onPress={() => loadPress(c)} />
        <Label x={x} y={46.6} size={2.5} fill={INK} weight={700}>SCROLL</Label>
        <Encoder x={x} y={61.6} r={5.9} aria={`Bank ${bn} parameter`}
          text={`${SLOT_NAMES[b.focus]} ${FX_NAMES[b.types[b.focus]]} ${slotCfg(b, b.focus).text}${b.select ? " (FX select)" : ""}${editing && bbEdit!.c === c ? " (pattern edit)" : ""}`}
          onStep={(d) => {
            if (page !== "touch") setPage("effects");
            const f = b.focus;
            if (editing && bbEdit!.c === c) { setBbEdit((e) => (e ? { ...e, cur: (e.cur + d + BB_EDIT.length) % BB_EDIT.length } : e)); return; }
            if (b.select || sh()) bankUpd(c, (q) => ({ ...q, types: q.types.map((y, i) => (i === f ? (y + d + FX_NAMES.length) % FX_NAMES.length : y)) }));
            else if (b.types[f] === BEAT_BREAK) bankUpd(c, (q) => ({ ...q, pat: q.pat.map((y, i) => (i === f ? Math.max(0, Math.min(15, y + d)) : y)) }));   // the Time parameter = pattern number 1…16
            else bankUpd(c, (q) => ({ ...q, beats: q.beats.map((y, i) => (i === f ? Math.max(0, Math.min(FX_BEATS.length - 1, y + d)) : y)) }));
          }}
          onPress={() => {
            if (page !== "touch") setPage("effects");
            // SHIFT + press on a Beat Breaker slot: enter / leave the pattern editor; in the editor a press raises / lowers the block
            if (sh() && (b.types[b.focus] === BEAT_BREAK || (editing && bbEdit!.c === c))) { used(); setBbEdit((e) => (e && e.c === c ? null : { c, slot: b.focus, cur: 0 })); return; }
            if (editing && bbEdit!.c === c) { bbToggle(b.pat[bbEdit!.slot], BB_EDIT[bbEdit!.cur]); return; }
            bankUpd(c, (q) => ({ ...q, select: !q.select }));
          }} />
        <Label x={x} y={71.6} size={2.5} fill={INK} weight={700}>BANK {bn}</Label>
        {[0, 1, 2, 3].map((i) => <g key={i}>
          <Key x={x - 6.3} y={[76.2, 88, 99.8, 112.1][i]} w={12.5} h={i === 3 ? 7.2 : 6.9} tint={i === 3 ? "#7cc4ff" : "#ffb43c"} lit={b.on[i]}
            aria={`${SLOT_NAMES[i]} bank ${bn}`} note={`${SLOT_NAMES[i]}: ${FX_NAMES[b.types[i]]} — press to add to / remove from bank ${bn}'s chain (FX1 > FX2 > FX3 > FLEX FX on engine units ${c * 4}–${c * 4 + 3})`}
            onClick={() => { bankUpd(c, (q) => ({ ...q, on: q.on.map((o, j) => (j === i ? !o : o)), focus: i })); if (page !== "touch") setPage("effects"); }} />
          <Label x={x} y={[86.1, 97.9, 109.8, 122.6][i]} size={2.5} fill={INK} weight={700}>{SLOT_NAMES[i]}</Label>
        </g>)}
        <RKnob x={x} y={137.6} r={6.6} c="blue" aria={`Bank ${bn} depth`} value={b.depth} min={0} max={1} def={0.5} format={(y) => `${Math.round(y * 100)}% wet`}
          onChange={(y) => bankUpd(c, (q) => ({ ...q, depth: y }))} />
        <Label x={x} y={150.9} size={2.5} fill={INK} weight={700}>DEPTH</Label>
      </g>
    );
  };

  const paddleEl = (c: number) => {
    const x = c === 0 ? 104.7 : M(104.7), p = paddle[c], ok = live(c), sounding = p > 0 && soundsOn(c).length > 0;
    const off = p === 1 ? -2.4 : p === 2 ? 2.4 : 0, on = "#3dff6e", dim = "#1f5c2c";
    const keyDown = (e: React.KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === " " || e.key === "Enter") { e.preventDefault(); setPad(c, p === 1 ? 0 : 1); }
      if (e.key === "ArrowDown" && !e.repeat) { e.preventDefault(); setPad(c, p === 1 ? 0 : 2); }
    };
    return (
      <g key={`pdl${c}`} role="slider" aria-label={`Effects paddle deck ${c + 1}`} aria-valuetext={["centre (off)", "latched on", "momentary on"][p]} aria-disabled={!ok}
        tabIndex={ok ? 0 : -1} className={ok ? "" : "dead"} onKeyDown={ok ? keyDown : undefined}
        onKeyUp={ok ? (e) => { if (e.key === "ArrowDown" && p === 2) setPad(c, 0); } : undefined}>
        <title>{ok ? `Effects paddle deck ${c + 1}: push away (upper half) to latch, pull (hold the lower half) for momentary — routes bank ${c === 0 ? "A" : "B"}'s armed effect to channel ${c + 1}` : NA("channel not in use")}</title>
        <rect x={x - 1.3} y={164.7} width={2.6} height={0.9} rx={0.3} fill={p === 1 ? on : dim} />
        <rect x={x - 10.4} y={169.7 + off} width={20.8} height={7.7} rx={1.6} fill="url(#r72-paddle)" stroke="#55595c" strokeWidth={0.4} />
        <rect x={x - 7.6} y={172.8 + off} width={15.2} height={1.5} rx={0.7} fill={sounding ? on : "#2c6b3a"} style={sounding ? { filter: `drop-shadow(0 0 1px ${on})` } : undefined} />
        <rect x={x - 0.9} y={183.6} width={1.8} height={1.1} rx={0.5} fill={p === 2 ? on : dim} />
        {ok && <>
          <rect x={x - 10.5} y={158.5} width={21} height={15.8} fill="transparent" style={{ cursor: "pointer" }} onClick={() => setPad(c, p === 1 ? 0 : 1)} />
          <rect x={x - 10.5} y={174.3} width={21} height={15.8} fill="transparent" style={{ cursor: "pointer" }}
            onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } setPad(c, p === 1 ? 0 : 2); }}
            onPointerUp={() => { if (paddle[c] === 2 || p !== 1) setPad(c, 0); }} onPointerCancel={() => setPad(c, 0)} />
        </>}
      </g>
    );
  };

  const padLit = (c: number, k: number): { tint: string; lit?: boolean; off?: boolean; blink?: boolean; why?: string; note?: string } => {
    const d = dk(c), m = mode[c], isHeld = held?.c === c && held.k === k;
    switch (m) {
      case "cue": { const h = hot(c)[k]; return h ? { tint: HOT[k], lit: true } : { tint: HOT[k], off: true }; }
      case "pitch": {
        const hs = hot(c), slot = pitchCue[c] ?? hs.findIndex(Boolean), s = PITCH[pitchRange[c]][k];
        if (slot < 0 || !hs[slot]) return { tint: "#6b7cff", off: true, note: "Pitch Play needs a hot cue (set one in CUE mode)" };
        return { tint: s === 0 ? "#f4f8fa" : s > 0 ? "#6b7cff" : "#b26bff", lit: v("key_shift", c, 0) === s };
      }
      case "auto": return { tint: MODE_LED.auto, lit: !!d?.loop_active && autoLen[c] === LOOPS[autoWin[c] + k] };
      case "man": case "man2": {
        if (k < 4) { const lp = saved[c][k + (m === "man2" ? 4 : 0)]; return { tint: MODE_LED[m], lit: !!lp && !!d?.loop_active && Math.abs(d.loop_start_s * sr(c) - lp.s) < sr(c) * 0.01, off: !lp }; }
        return { tint: MODE_LED[m], lit: (k === 4 && manIn[c] != null) || (k === 6 && !!d?.loop_active) };
      }
      case "roll": return { tint: MODE_LED.roll, lit: isHeld };
      case "padfx":
        { const on = pfx.some((x) => x.c === c && x.k === k); return k < 4 ? { tint: "#ffe94a", lit: padFxSel[c] === k } : { tint: "#ff9a4a", lit: on, blink: on }; }
      case "sampler": return { tint: MODE_LED.sampler, off: true, why: "the software sampler (not built)" };
      case "faderfx": return k < 4 ? { tint: MODE_LED.faderfx, off: true, why: "click-flare fader patterns (no fader-pattern sequencer)" } : { tint: MODE_LED.faderfx, lit: isHeld };
      case "slicer": { const s = slices(c); return s ? { tint: MODE_LED.slicer, lit: isHeld || s.cur === k } : { tint: MODE_LED.slicer, off: true, note: "Slicer needs a track with a beat grid" }; }
      case "transport": return { tint: MODE_LED.transport, lit: (k === 4 && !!d?.keylock) || (k === 5 && !!d?.sync) || (k === 7 && !!d?.playing) || isHeld };
    }
  };

  const padSide = (c: number) => (
    <g key={`pads${c}`} role="group" aria-label={`Deck ${c + 1} pads, ${MODE_NAME[mode[c]]} mode`}>
      {MODE_KEYS.map((mk, i) => {
        const x = c === 0 ? MODE_X[i] : MODE_X[i] + 139.2, m = mode[c], mine = m === mk.a || m === mk.b || (i === 1 && m === "man2");
        return <g key={mk.top}>
          <Label x={x} y={200.2} size={2.4} fill={INK} weight={700}>{mk.top}</Label>
          <Label x={x - 9.7} y={208.1} size={2.4} fill="#ffffff" weight={800}>{i + 1}↑</Label>
          <Key x={x - 6.25} y={201.2} w={12.5} h={11.6} tint={mine ? MODE_LED[m] : mk.tint} lit={mine} aria={`Deck ${c + 1} pad mode ${mk.top} / ${mk.bot}`}
            note={`${mk.top} / ${mk.bot}: press to alternate${i === 1 ? "; SHIFT + press = MANUAL LOOP 2" : ""}`} onClick={live(c) ? () => pickMode(c, i) : undefined}
            why={live(c) ? undefined : "channel not in use"} />
          <Label x={x} y={216.5} size={2.3} fill={DIM} weight={700}>{mk.bot}</Label>
        </g>;
      })}
      {PAD_X.map((px, i) => [0, 1].map((r) => {
        const x = c === 0 ? px : M(PAD_X[3 - i]), k = r * 4 + i, st = padLit(c, k);
        return <Key key={`${i}${r}`} x={x - 10.75} y={[218, 244.4][r] - 0.1} w={21.5} h={21.5} rx={1.4} tint={st.tint} lit={st.lit} off={st.off} blink={st.blink}
          aria={`Deck ${c + 1} pad ${k + 1}: ${padLabel(c, k)}`} why={live(c) ? st.why : "channel not in use"} note={st.note ?? `${MODE_NAME[mode[c]]}: ${padLabel(c, k)}`}
          onDown={() => padDown(c, k)} onUp={() => padUp(c, k)} />;
      }))}
      <Label x={c === 0 ? 38.7 : M(38.7)} y={279.3} size={2.4} fill={INK} weight={700}>◂ PARAMETER ▸</Label>
      {[0, 1].map((k) => {
        const m = mode[c], pn = paramNote(m), why = !live(c) ? "channel not in use" : m === "sampler" ? "the software sampler (not built)" : undefined;
        return <Key key={k} x={(c === 0 ? [20.6, 44.6] : [M(32.8), M(56.7)])[k]} y={281.4} w={12.2} h={7.2} tint="#e7efff"
          aria={`Deck ${c + 1} parameter ${k === 0 ? "left" : "right"}`} why={why} note={pn ?? `PARAMETER ${k === 0 ? "◀" : "▶"} (${MODE_NAME[m]}; SHIFT for the second function)`}
          onClick={pn ? undefined : () => param(c, k === 0 ? -1 : 1)} />;
      })}
    </g>
  );

  const split = v("output_mode", 0, 0) === 3;
  const xfIdx = Math.max(0, XF_IDX.indexOf(v("xf_curve", 0, 0))), chIdx = Math.max(0, CH_IDX.indexOf(v("fader_curve", 0, 0)));
  const pk = (c: number) => (live(c) ? t?.decks?.[c]?.peak ?? 0 : 0);
  const bar = (p: number) => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(p, 1e-6)) + 48) / 48));
  const xp = v("xf_pos", 0, 0);

  // ---- screen pages ----
  const S = { lab: { color: "#8e989d" }, row: { display: "flex", justifyContent: "space-between", borderBottom: "0.2px solid #1d2226", paddingBottom: 0.3 } as const };
  const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const deckPage = () => (
    <>
      <div style={{ display: "flex", gap: 1.6, flex: 1, minHeight: 0 }}>
        {[0, 1].map((c) => {
          const d = dk(c), on = live(c), col = v("color", c, 0), det = details[c], hs = hot(c);
          const remain = d?.has_track ? fmtT(Math.max(0, d.duration_s - d.position_s)) : "--:--";
          return (
            <div key={c} style={{ flex: 1, display: "flex", flexDirection: c === 0 ? "row" : "row-reverse", gap: 1.2, minWidth: 0 }}>
              <div style={{ width: 2.6, background: "#15181b", position: "relative", borderRadius: 0.5 }} title="Track position">
                <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${d?.has_track ? (d.position_s / Math.max(1, d.duration_s)) * 100 : 0}%`, background: "#2c86b8", borderRadius: 0.5 }} />
                {hs.map((h, i) => h && det?.frames ? <div key={i} style={{ position: "absolute", left: -0.5, right: -0.5, height: 0.8, top: `${(h.frame / det.frames) * 100}%`, background: HOT[i] }} /> : null)}
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.7, minWidth: 0 }}>
                {!on ? <span style={S.lab}>not in use</span> : <>
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
                    <span style={{ color: "#38c2f2" }}>{det?.summary?.camelot ?? det?.summary?.key ?? "—"}</span><span>{remain}</span></div>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: 2.4 }}>{d?.title ?? "No track"}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span role="button" tabIndex={0} title="SHIFT + tap: sync on/off" style={{ cursor: "pointer", padding: "0 0.6px", background: d?.sync ? "#1f4fd8" : "transparent", fontWeight: 800 }}
                      onClick={() => { if (sh()) { used(); tr(c, { action: "sync", on: !d?.sync }); } }}>SYNC</span>
                    <b style={{ fontSize: 3.4, color: d?.sync ? "#5aa0ff" : "#e9eef0" }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</b></div>
                  <div style={{ display: "flex", gap: 0.5 }}>{hs.map((h, i) => <span key={i} style={{ flex: 1, height: 1.4, background: h ? HOT[i] : "#1b1f22", borderRadius: 0.2 }} />)}</div>
                  <div style={{ display: "flex", gap: 0.8, fontSize: 2.3, flexWrap: "wrap" }}>
                    <span role="button" tabIndex={0} title="Tap: key lock on/off" style={{ cursor: "pointer", color: d?.keylock ? "#ff5a4a" : "#5d676c" }} onClick={() => tr(c, { action: "keylock", on: !d?.keylock })}>KEYLOCK</span>
                    {d?.loop_active && <span style={{ color: "#46f07a" }}>LOOP</span>}{d?.slip && <span style={{ color: "#ff5a4a" }}>SLIP</span>}
                    {v("key_shift", c, 0) !== 0 && <span>{v("key_shift", c, 0) > 0 ? "+" : ""}{v("key_shift", c, 0)} ST</span>}
                  </div>
                  <div style={{ ...S.row, color: MODE_LED[mode[c]], fontWeight: 700, fontSize: 2.3 }}>{MODE_NAME[mode[c]]}</div>
                  <div style={S.row}><span style={S.lab}>LEVEL</span><b>{dbFmt(v("trim", c, 0)).replace(" dB", "")}</b></div>
                  <div style={S.row}><span style={S.lab}>LP/HP</span><b>{Math.abs(col) < 0.02 ? "OFF" : `${col < 0 ? "LP" : "HP"} ${Math.round(Math.abs(col) * 100)}`}</b></div>
                  <div style={S.row}><span style={S.lab}>FADER</span><b>{Math.round(v("fader", c, 1) * 100)}%</b></div>
                  <div style={{ height: 2.2, background: "#15181b", position: "relative", borderRadius: 0.5 }}>
                    <div style={{ position: "absolute", left: 0, bottom: 0, top: 0, width: `${bar(pk(c)) * 100}%`, borderRadius: 0.5, background: "linear-gradient(to right,#5fd34a 0%,#c9e83a 70%,#ffd94a 85%,#ff4646 100%)" }} />
                  </div>
                </>}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 0.7 }}>
        <div style={{ display: "flex", justifyContent: "space-between", ...S.lab }}><span>{xfRev ? "B" : "A"}</span><span>CROSSFADER{xfRev ? " · REV" : ""}</span><span>{xfRev ? "A" : "B"}</span></div>
        <div style={{ height: 2.2, background: "#15181b", position: "relative", borderRadius: 0.6 }}>
          <div style={{ position: "absolute", top: -0.4, bottom: -0.4, width: 1.6, left: `calc(${((xp + 1) / 2) * 100}% - 0.8px)`, background: "#f1f4f5", borderRadius: 0.4 }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.3 }}>
          <span>XF {["SLOW", "MED", "FAST"][xfIdx]}</span><span>CH {["SLOW", "MED", "FAST"][chIdx]}</span><span>{swap ? "SWAP" : ""}{rev[0] || rev[1] ? ` REV ${rev[0] ? "1" : ""}${rev[1] ? "2" : ""}` : ""}</span>
        </div>
      </div>
    </>
  );
  const libPage = () => {
    const from = Math.max(0, Math.min(sel - 6, tracks.length - 13));
    return (
      <>
        <div style={{ display: "flex", justifyContent: "space-between", color: "#38c2f2", fontWeight: 800 }}><span>LIBRARY</span><span style={S.lab}>{tracks.length ? `${sel + 1} / ${tracks.length}` : ""}</span></div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.3, minHeight: 0, overflow: "hidden" }}>
          {!tracks.length && <span style={S.lab}>No tracks in the library. Import music in the Library screen.</span>}
          {tracks.slice(from, from + 13).map((tk, i) => {
            const j = from + i, me = j === sel;
            return <div key={tk.id} role="option" aria-selected={me} onClick={() => setSel(j)} style={{ cursor: "pointer", padding: "0.3px 0.6px", borderRadius: 0.4, background: me ? "#1f4fd8" : "transparent" }}>
              <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: me ? 800 : 500 }}>{tk.title}</div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.3, color: me ? "#dfe9ff" : "#8e989d" }}>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "70%" }}>{tk.artist ?? ""}</span><span>{tk.bpm ? tk.bpm.toFixed(1) : ""} {tk.camelot ?? ""}</span></div>
            </div>;
          })}
        </div>
        <div style={{ ...S.lab, fontSize: 2.3 }}>SCROLL: browse (SHIFT = fast) · LOAD: press to load · BACK / VIEW: waveform</div>
      </>
    );
  };
  const bankChips = (c: number) => {
    const b = banks[c], bn = c === 0 ? "A" : "B";
    return <span style={{ display: "inline-flex", gap: 0.5 }}>
      {[0, 1].map((d) => <span key={d} role="button" tabIndex={0} aria-label={`Bank ${bn} routed to deck ${d + 1}`} aria-pressed={b.route[d]} title={`Route bank ${bn}'s effects to deck ${d + 1}${b.route[d] ? " (on)" : " (off)"}`}
        style={{ cursor: "pointer", padding: "0 0.5px", borderRadius: 0.4, background: b.route[d] ? "#1f4fd8" : "#15181b", color: b.route[d] ? "#fff" : "#8e989d" }}
        onClick={() => bankUpd(c, (q) => ({ ...q, route: q.route.map((r, j) => (j === d ? !r : r)) }))}>{d + 1}</span>)}
      <span role="button" aria-label={`Bank ${bn} routed to sampler`} aria-disabled title={NA("the software sampler (not built)")} style={{ padding: "0 0.5px", borderRadius: 0.4, background: "#15181b", color: "#4a5358", cursor: "not-allowed" }}>S</span>
    </span>;
  };
  const bbEditor = () => {
    if (!editing) return null;
    const { c, slot, cur } = bbEdit!, p = banks[c].pat[slot], mask = bbPats[p] | BB_MAIN;
    return (
      <div role="group" aria-label="Beat Breaker pattern editor" style={{ position: "absolute", left: 1, right: 1, bottom: 1, zIndex: 2, background: "#101418", border: "0.3px solid #ffb43c", borderRadius: 0.6, padding: 0.8 }}>
        <div style={{ fontWeight: 800, color: "#ffb43c", fontSize: 2.4 }}>BEAT BREAKER · BANK {c === 0 ? "A" : "B"} · PATTERN {p + 1}{p >= 10 ? " (saved)" : " (until restart)"}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(16,1fr)", gap: 0.3, height: 4, alignItems: "end", margin: "0.6px 0" }}>
          {Array.from({ length: 16 }, (_, k) => {
            const main = k % 4 === 0, on = main || ((mask >> k) & 1) === 1, here = !main && BB_EDIT[cur] === k;
            return <span key={k} role="button" aria-label={`Pattern ${p + 1} block ${k + 1}`} aria-pressed={on} title={main ? "main beat: the engine always re-strikes it" : `block ${k + 1}: ${on ? "raised" : "lowered"} (click to ${on ? "lower" : "raise"})`}
              onClick={() => { if (!main) { setBbEdit({ c, slot, cur: BB_EDIT.indexOf(k) }); bbToggle(p, k); } }}
              style={{ height: on ? 3.6 : 1.2, background: main ? "#8e989d" : on ? "#ffb43c" : "#2a3136", outline: here ? "0.3px solid #f1f4f5" : "none", cursor: main ? "default" : "pointer" }} />;
          })}
        </div>
        <div style={{ ...S.lab, fontSize: 2.2 }}>turn: move · press: raise / lower · SHIFT + press: exit</div>
      </div>
    );
  };
  const tempoFields = () => [0, 1].map((c) => (
    <span key={c} role="button" tabIndex={0} aria-label={`Deck ${c + 1} FX tempo`} title={`Deck ${c + 1} FX tempo: ${tapBpm[c] ? "tapped" : "AUTO (follows the deck)"}. Click: focus this deck for TAP; click the focused deck again: back to AUTO`}
      style={{ cursor: "pointer", color: tapBpm[c] ? "#ffb43c" : "#8e989d", outline: fxDeck === c ? "0.3px solid #f1f4f5" : "none", padding: "0 0.5px" }}
      onClick={() => { if (fxDeck === c) upd(setTapBpm, c, 0); else focusDeck(c); }}>D{c + 1} {tapBpm[c] ? "TAP" : "AUTO"} {deckBpm(c) ? deckBpm(c).toFixed(1) : "—"}</span>));
  const fxPage = () => (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#38c2f2", fontWeight: 800 }}><span>EFFECTS</span><span style={{ display: "flex", gap: 1 }}>{tempoFields()}</span></div>
      <div style={{ flex: 1, display: "flex", gap: 1.6, minHeight: 0 }}>
        {[0, 1].map((c) => {
          const b = banks[c];
          return <div key={c} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.9, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}><span>BANK {c === 0 ? "A" : "B"}</span><span style={{ ...S.lab, display: "flex", gap: 0.5 }}>→ {bankChips(c)}</span></div>
            {[0, 1, 2, 3].map((i) => {
              const act = b.on[i], foc = b.focus === i;
              return <div key={i} role="button" tabIndex={0} onClick={() => bankUpd(c, (q) => ({ ...q, focus: i }))}
                style={{ cursor: "pointer", border: `0.3px solid ${foc ? "#f1f4f5" : "#1d2226"}`, borderRadius: 0.5, padding: "0.4px 0.7px", background: act ? (i === 3 ? "#174a7a" : "#6a4512") : "transparent" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.3, ...S.lab }}><span>{foc ? "▸ " : ""}{SLOT_NAMES[i]}</span><span>{act ? "ON" : ""}</span></div>
                <div style={{ fontWeight: 800, whiteSpace: "nowrap", color: foc && b.select ? "#ffb43c" : "#e9eef0" }}>{FX_NAMES[b.types[i]]}</div>
                <div style={{ fontSize: 2.3 }}>{slotCfg(b, i).text}</div>
              </div>;
            })}
            <div style={S.row}><span style={S.lab}>DEPTH</span><b>{Math.round(b.depth * 100)}%</b></div>
            <div style={S.row}><span style={S.lab}>PADDLE</span><b style={{ color: paddle[c] ? "#3dff6e" : "#e9eef0" }}>{["—", "LATCH", "MOMENT"][paddle[c]]}</b></div>
          </div>;
        })}
      </div>
      <div style={{ fontSize: 2.3, color: chainText ? "#3dff6e" : "#8e989d" }}>{chainText || "FX OFF — use the paddles"}</div>
    </>
  );
  const touchPage = () => {
    const c = touch.c, i = Math.round(touch.x * (FX_BEATS.length - 1));
    const bi = banks.findIndex((q) => q.route[c] && touchSlot(q) >= 0), b = bi >= 0 ? banks[bi] : null, ts = b ? touchSlot(b) : -1;
    const at = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
    return (
      <>
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
          {[0, 1].map((k) => <span key={k} role="button" tabIndex={0} onClick={() => { touchEnd(); setTouch((q) => ({ ...q, c: k })); focusDeck(k); }}
            style={{ cursor: "pointer", padding: "0 0.8px", borderRadius: 0.4, background: c === k ? "#1f4fd8" : "transparent" }}>{k === 0 ? "◀ DECK 1" : "DECK 2 ▶"}</span>)}
        </div>
        <div role="application" aria-label={`Touch FX pad, deck ${c + 1}`} style={{ flex: 1, position: "relative", border: "0.3px solid #2a3136", borderRadius: 0.8, touchAction: "none", cursor: "crosshair",
          background: "linear-gradient(to bottom,#0d2a3a,#070a0c 50%,#2a1a0d)" }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = at(e); touchMove(x, y, true); }}
          onPointerMove={(e) => { if (touch.on) { const [x, y] = at(e); touchMove(x, y, false); } }} onPointerUp={touchEnd} onPointerCancel={touchEnd}>
          <span style={{ position: "absolute", top: 0.8, left: 1, ...S.lab }}>HP</span><span style={{ position: "absolute", bottom: 0.8, left: 1, ...S.lab }}>LP</span>
          {touch.on && <div style={{ position: "absolute", width: 4, height: 4, borderRadius: 2, border: "0.4px solid #f1f4f5", left: `calc(${touch.x * 100}% - 2px)`, top: `calc(${touch.y * 100}% - 2px)` }} />}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.4 }}>
          <span>{b ? FX_NAMES[b.types[ts]] : "FILTER ONLY"}</span>
          <span role="button" tabIndex={0} aria-label="Touch FX parameter (tap to give the bank's parameter knob focus)" style={{ cursor: b ? "pointer" : "default" }}
            title={b ? "Tap: give this bank's PARAMETER knob focus on this effect (Beat Breaker: then SHIFT + press edits the pattern)" : undefined}
            onClick={() => { if (b) bankUpd(bi, (q) => ({ ...q, focus: ts })); }}>{b ? slotCfg(b, ts, touch.on ? i : undefined).text : "arm FX 1–3 / FLEX"}</span></div>
      </>
    );
  };
  const menuPage = () => (
    <>
      <div style={{ color: "#38c2f2", fontWeight: 800 }}>MAIN MENU</div>
      <div style={{ flex: 1, ...S.lab, fontSize: 2.4, lineHeight: 1.35 }}>
        {["Mixer settings", "Flex FX", "Cut-in adjust", "Footswitch", "Display"].map((x) => <div key={x} style={S.row}>{x}</div>)}
        <p style={{ marginTop: 2 }}>{NA("the mixer's own device settings")}. Press BACK.</p>
      </div>
    </>
  );
  const ov = overlay && live(overlay.c) ? overlay.c : null;

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {/* ---- MIC 1 / SESSION IN / SAMPLER column (left) ---- */}
        <Label x={26.5} y={5.9} size={3} fill={INK} weight={800}>MIC 1</Label>
        <Dead x={26.3} y={20.2} aria="Mic 1 level" why="microphone input" />
        <Label x={26.3} y={35.6} size={2.7} fill={INK} weight={700}>LEVEL</Label>
        <RMeter x={38.6} peak={0} label="Mic 1 level (not available)" />
        <Dead x={26.3} y={47.8} c="grey" aria="Mic 1 tone" why="microphone input" />
        <Label x={19.6} y={57.4} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={33} y={57.4} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={26.3} y={61.2} size={2.7} fill={INK} weight={700}>TONE</Label>
        <Key x={20.2} y={63} w={12.7} h={7.6} tint="#6ff59a" aria="Mic 1 on / duck" why="microphone input" />
        <Label x={33.8} y={67.9} size={2.5} fill={INK} anchor="start" weight={700}>–DUCK</Label>
        <Label x={26.5} y={73.9} size={2.5} fill={INK} weight={700}>ON</Label>
        <Key x={20.4} y={75} w={12.5} h={7.3} tint="#7cbcff" aria="Mic 1 echo" why="microphone input" />
        <Label x={26.5} y={86} size={2.5} fill={INK} weight={700}>ECHO</Label>
        <Dead x={26.5} y={99.9} c="grey" aria="Session in level" why="session line input" />
        <Label x={26.5} y={113.6} size={2.6} fill={INK} weight={700}>SESSION IN</Label>
        <Key x={20.6} y={116} w={12.3} h={7.4} tint="#ffad45" aria="Session in cue" why="session line input" />
        <Label x={35} y={121} size={2.5} fill={INK} anchor="start" weight={700}>CUE</Label>
        <Dead x={26.7} y={140.1} aria="Sampler level" why="the software sampler (not built)" />
        <Label x={26.7} y={154.7} size={2.6} fill={INK} weight={700}>SAMPLER LEVEL</Label>
        <RMeter x={38.6} y0={143.1} peak={0} label="Sampler level (not available)" />
        <Dead x={26.7} y={166.9} r={7.1} c="blue" aria="Sampler LP/HP" why="the software sampler (not built)" />
        <Label x={20.2} y={176.2} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={33.4} y={176.2} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={26.7} y={181} size={2.7} fill={INK} weight={700}>LP / HP</Label>
        <Key x={20.6} y={183} w={12.3} h={7.4} tint="#7cbcff" aria="Sampler effects" why="the software sampler (not built)" />
        <Label x={26.7} y={194.4} size={2.4} fill={INK} weight={700}>EFFECTS</Label>

        {/* ---- decks, FX banks, screen, paddles ---- */}
        {deck(0)}{deck(1)}
        {fxCol(0)}{fxCol(1)}
        <g role="group" aria-label="Touch screen">
          <Label x={130.2} y={26.6} size={2.3} fill={INK} weight={700}>MENU ↑</Label>
          <Key x={123.7} y={28.4} w={13} h={7.1} tint="#e6efff" lit={page === "library" || page === "menu"} aria="View / menu"
            note="VIEW: toggle Waveform / Library view; SHIFT + VIEW: main menu"
            onClick={() => { if (sh()) { used(); setPage("menu"); } else setPage(page === "library" ? "deck" : "library"); }} />
          <Label x={130.2} y={39.1} size={2.3} fill={INK} weight={700}>VIEW</Label>
          <Label x={154.8} y={26.6} size={2.3} fill={INK} weight={700}>TAP ↑</Label>
          <Key x={148.3} y={28.4} w={13} h={7.1} tint="#e6efff" lit={page === "effects"} aria="Effects / tap"
            note={`EFFECTS: show the Effects view; SHIFT + press repeatedly: tap the FX tempo of the deck in focus (deck ${fxDeck + 1}; Touch FX deck arrows / the tempo fields of the Effects view change the focus)`}
            onClick={() => { if (sh()) tap(); else setPage(page === "effects" ? "deck" : "effects"); }} />
          <Label x={154.8} y={39.1} size={2.3} fill={INK} weight={700}>EFFECTS</Label>
          <SScreen x={114.8} y={46.7} w={55.2} h={96}>
            <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: "1.6px 1.8px", background: "#050608", color: "#e9eef0", fontFamily: FONT,
              fontSize: 2.6, lineHeight: 1.25, display: "flex", flexDirection: "column", gap: 1.2, position: "relative" }}>
              {page === "deck" && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "#38c2f2", fontWeight: 800, fontSize: 3.2 }}>
                  <span>DECK 1</span><span style={{ ...S.lab, fontSize: 2.4, alignSelf: "center" }}>{shift ? "SHIFT" : ""}</span><span>DECK 2</span>
                </div>)}
              {page === "deck" ? deckPage() : page === "library" ? libPage() : page === "effects" ? fxPage() : page === "touch" ? touchPage() : menuPage()}
              {editing && bbEditor()}
              {ov != null && !editing && <div role="status" style={{ position: "absolute", left: 1, right: 1, bottom: 1, background: "#101418", border: `0.3px solid ${MODE_LED[mode[ov]]}`, borderRadius: 0.6, padding: 0.8 }}
                onClick={() => setOverlay(null)}>
                <div style={{ fontWeight: 800, color: MODE_LED[mode[ov]], fontSize: 2.4 }}>DECK {ov + 1} · {MODE_NAME[mode[ov]]}
                  {mode[ov] === "pitch" ? ` · ${PITCH_RANGE[pitchRange[ov]]}` : mode[ov] === "slicer" ? ` · ${SLICE_DOMAIN[domain[ov]]} BEATS` : ""}</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 0.4, fontSize: 2.3 }}>
                  {Array.from({ length: 8 }, (_, k) => <span key={k} style={{ whiteSpace: "nowrap", overflow: "hidden" }}>{padLabel(ov, k)}</span>)}
                </div>
              </div>}
            </div>
          </SScreen>
        </g>
        <Label x={129.7} y={161.2} size={2.4} fill={DIM} weight={700}>EFFECTS</Label><Label x={155.3} y={161.2} size={2.4} fill={DIM} weight={700}>EFFECTS</Label>
        {paddleEl(0)}{paddleEl(1)}
        <Key x={136.25} y={168.1} w={12.5} h={12.5} tint="#78f08a" lit={page === "touch"} aria="Touch FX" note="TOUCH FX: open / close the Touch FX screen (X = FX time, Y = high-pass / low-pass)"
          onClick={() => { touchEnd(); setPage(page === "touch" ? "deck" : "touch"); }} />
        <Label x={142.5} y={185} size={2.5} fill={INK} weight={700}>TOUCH FX</Label>

        {/* ---- MIX column (right) ---- */}
        <Label x={M(26.3)} y={5.9} size={3} fill={INK} weight={800}>MIX</Label>
        <RMeter x={241.4} peak={t?.master_peak?.[0] ?? 0} label="Main level left" />
        <RMeter x={246.3} peak={t?.master_peak?.[1] ?? 0} label="Main level right" />
        <RKnob x={M(26.3)} y={22} r={7.3} c="grey" aria="Main level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Label x={M(26.3)} y={35.4} size={2.7} fill={INK} weight={700}>MAIN</Label>
        <RKnob x={M(26.3)} y={60.4} r={7.3} c="grey" aria="Booth level" value={v("booth_db", 0, 0)} min={-60} max={6} def={0}
          title={`Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`} format={dbFmt} onChange={(x) => set("booth_db", 0, x)} />
        <Label x={M(26.3)} y={74.2} size={2.7} fill={INK} weight={700}>BOOTH</Label>
        <Dead x={M(26.5)} y={99.9} c="grey" aria="Session out level" why="session line output (record out)" />
        <Label x={M(26.5)} y={113.4} size={2.6} fill={INK} weight={700}>SESSION OUT</Label>
        <RKnob x={M(26.5)} y={140.1} r={7.3} aria="Cue level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        <Label x={M(26.5)} y={154.4} size={2.7} fill={INK} weight={700}>CUE LEVEL</Label>
        <RKnob x={M(26.5)} y={166.9} r={7.3} c="grey" aria="Cue mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
          format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MAIN" : `${Math.round(x * 100)}% main`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Label x={M(33)} y={176.2} size={2.3} fill={DIM} weight={700}>CUE</Label><Label x={M(19.6)} y={176.2} size={2.3} fill={DIM} weight={700}>MAIN</Label>
        <Label x={M(26.5)} y={181} size={2.7} fill={INK} weight={700}>CUE MIX</Label>
        <Key x={M(32.8)} y={183} w={12.3} h={7.4} tint="#ffad45" lit={split} aria="Split cue" note="SPLIT CUE: cue (mono) left, program (mono) right"
          onClick={() => set("output_mode", 0, split ? 0 : 3)} />
        <Label x={M(26.5)} y={194.4} size={2.4} fill={INK} weight={700}>SPLIT CUE</Label>

        {/* ---- pads ---- */}
        {padSide(0)}{padSide(1)}
        <Key x={136.7} y={236.1} w={11.6} h={11.6} tint="#d5e3e8" lit={shift} aria="Shift" note="SHIFT: press, then the next control uses its second function (or hold the computer's Shift key)"
          onClick={() => setShift((s) => !s)} />
        <Label x={142.5} y={252.6} size={2.4} fill={INK} weight={700}>SHIFT ↑</Label>

        {/* ---- faders and crossfader ---- */}
        {[0, 1].map((k) => {
          const c = chOf(k);
          return (
            <SFader key={k} x={FADX[k] - 1.3} y={306.5} w={2.6} h={43.5} tickSide="none" aria={`Fader ${c + 1}${swap ? " (deck swap)" : ""}${rev[c] ? " (reversed)" : ""}`}
              value={phys(k)} min={0} max={1} def={rev[c] ? 0 : 1} capw={23} caph={12} capFill="url(#r72-fcap)" capLine="#f2f4f5" slotFill="#060607"
              format={() => `${Math.round(v("fader", c, 1) * 100)}%`} onChange={live(c) ? (p) => setPhys(k, p) : undefined} />
          );
        })}
        <Label x={143} y={347} size={3} fill="#e8ecee" weight={800}>MAG FOUR X3</Label>
        <Label x={143} y={351.6} size={2.3} fill="#9aa2a6" weight={600}>TENSION ADJUSTABLE</Label>
        <SFader x={118.8} y={382.55} w={47.4} h={2.7} horizontal tickSide="none" capw={9.5} caph={24.6} aria={`Crossfader position${xfRev ? " (reversed)" : ""}`}
          value={xp} min={-1} max={1} def={0} centerDetent capFill="url(#r72-xcap)" capLine="#f4f5f5" slotFill="#020203"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `left ${Math.round(-y * 100)}%` : `right ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />
        <text x={70.9} y={390.1} fontSize={6.4} fontWeight={700} fill="#e6e9eb" textAnchor="middle" textLength={44} lengthAdjust="spacingAndGlyphs"
          style={{ pointerEvents: "none", userSelect: "none" }}>SEVENTY-TWO MKII</text>

        {/* ---- front panel control band ---- */}
        <g role="group" aria-label="Front panel">
          <Label x={fx(345)} y={fy(438) + 1} size={2.7} fill={INK} weight={700}>MIC 2</Label>
          <Label x={fx(272)} y={fy(493) + 1} size={2.6} fill={INK} weight={700}>MIC ON</Label>
          <Slide x={fx(268)} y={fy(537)} vertical on={false} aria="Mic 2 on" title={NA("microphone input")} />
          <Label x={fx(421)} y={fy(458) + 1} size={2.6} fill={INK} weight={700}>LEVEL</Label>
          <Dead x={fx(420)} y={fy(515)} r={7.6} c="front" aria="Mic 2 level" why="microphone input" />
          <Dead x={fx(420)} y={fy(628)} r={7.6} c="front" aria="Mic 2 tone" why="microphone input" />
          <Label x={fx(388)} y={fy(668) + 1} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={fx(457)} y={fy(668) + 1} size={2.3} fill={DIM} weight={700}>HI</Label>
          <Label x={fx(423)} y={fy(690) + 1} size={2.6} fill={INK} weight={700}>TONE</Label>
          <Dead x={fx(270)} y={fy(625)} r={7.6} c="blue" aria="Mic 1 echo amount" why="microphone input" />
          <Label x={fx(272)} y={fy(690) + 1} size={2.6} fill={INK} weight={700}>MIC 1 ECHO</Label>

          {(["DECK 1", "CROSSFADER", "DECK 2"] as const).map((l, i) => {
            const x = [107.3, 142.7, 178.1][i], xf = i === 1, c = i === 0 ? 0 : 1;
            const idx = xf ? xfIdx : chIdx, names = xf ? XF_NAMES : CH_NAMES;
            return (
              <g key={l}>
                <Label x={x} y={fy(458) + 1} size={2.7} fill={INK} weight={700}>{l}</Label>
                <RKnob x={x} y={fy(515)} r={7.6} c="front" aria={xf ? "Crossfader contour" : `Deck ${c + 1} fader contour`} value={idx} min={0} max={2} def={1}
                  format={(y) => names[Math.round(y)]}
                  title={xf ? undefined : `Channel fader contour: ${names[idx]} — SUBMOTIF applies one channel-fader curve to both decks`}
                  onChange={(y) => (xf ? set("xf_curve", 0, XF_IDX[Math.round(y)]) : set("fader_curve", 0, CH_IDX[Math.round(y)]))} />
                <Label x={x - 7.2} y={fy(562) + 1} size={2.4} fill={INK} weight={700}>SLOW</Label><Label x={x + 7.4} y={fy(562) + 1} size={2.4} fill={INK} weight={700}>FAST</Label>
                <Label x={x} y={fy(633) + 1} size={2.6} fill={INK} weight={700}>REVERSE</Label>
                <Label x={x - 7} y={fy(657) + 1} size={2.3} fill={INK} weight={700}>OFF</Label><Label x={x + 6.8} y={fy(657) + 1} size={2.3} fill={INK} weight={700}>ON</Label>
                {xf
                  ? <Slide x={x} y={fy(657)} on={xfRev} aria="Crossfader reverse" title={`Crossfader reverse (swaps the crossfader sides of deck 1 and deck 2): ${xfRev ? "ON" : "OFF"}`}
                    onToggle={() => { set("xf_assign", 0, xfRev ? 1 : 2); set("xf_assign", 1, xfRev ? 2 : 1); }} />
                  : <Slide x={x} y={fy(657)} on={rev[c]} aria={`Deck ${c + 1} fader reverse`} onToggle={live(c) ? () => toggleRev(c) : undefined}
                    title={live(c) ? `Deck ${c + 1} fader reverse: ${rev[c] ? "ON" : "OFF"}` : NA("channel not in use")} />}
              </g>
            );
          })}
          <Label x={142.9} y={fy(595) + 1} size={2.6} fill={INK} weight={700}>CONTOUR CONTROLS</Label>
          <Label x={fx(1048)} y={fy(523) + 1} size={2.6} fill={INK} weight={700}>DECK SWAP</Label>
          <Label x={fx(1048) - 7} y={fy(548) + 1} size={2.3} fill={INK} weight={700}>OFF</Label><Label x={fx(1048) + 6.8} y={fy(548) + 1} size={2.3} fill={INK} weight={700}>ON</Label>
          <Slide x={fx(1046)} y={fy(547)} on={swap} aria="Deck swap" onToggle={toggleSwap} title={`Deck swap (left fader drives deck 2, right fader deck 1): ${swap ? "ON" : "OFF"}`} />
          <Label x={fx(1048)} y={fy(594) + 1} size={2.6} fill={INK} weight={700}>FOOTSWITCH</Label>
          <Label x={fx(1240)} y={fy(610) + 1} size={2.6} fill={INK} weight={700}>HEADPHONES</Label>
        </g>
      </g>
    </Unit>
  );
}
