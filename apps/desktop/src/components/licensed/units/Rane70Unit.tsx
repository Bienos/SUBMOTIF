// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale replica of the SEVENTY two-channel battle mixer:
// top panel 285 × 414 mm (width from the user guide's spec sheet, 285 × 445 × 105 mm overall; panel depth measured on the
// user guide's vector top-panel drawing, 1328 × 1931 px ⇒ 4.66 px/mm, and confirmed on the official top-down render,
// 626 × 912 px), with the front panel's control band (MIC 2, contour knobs, reverse switches, split cue, headphones)
// drawn underneath at the same scale from the official front render (1328 px = 285 mm).
// Behaviour follows the SEVENTY User Guide v1.3 (table: scratchpad behaviour/lic-rane70.md): deck LEVEL / HIGH / MID / LOW
// (full kill) / LP-HP, the CUE slider (deck 1 / both / deck 2), faders with REVERSE, crossfader with contour and REVERSE,
// MAIN, BOOTH (interface outputs 5/6), CUE LEVEL / CUE MIX, SPLIT CUE; loop controls (LOOP ON/OFF, x1/2, x2, SHIFT =
// RELOOP / LOOP IN / LOOP OUT); pads in Hot Cue, Pitch Play, Saved Loop, Roll and Transport modes; INSTANT DOUBLES (normal /
// sync / silent cue); SCROLL-LOAD (double press = instant doubles), BACK, LOAD PREP ("Prepare" crate); the effects section
// (FX MODE flex / software, six FX keys, LOCK FX paddles latch / momentary, parameter knob = FX tempo, joystick = focus /
// beat division, DEPTH, TAP with 3-s hold = auto, SHIFT + TAP = main menu; MULTI FX / MIX FLEX FX stacking) on the engine's two beat-FX units; the display shows
// the Flex FX / Software FX pages, the secondary-parameter page, the browser line and the main menu.
// Mic, session I/O, deck source, sampler, Flip / custom pad sets and device-only menu settings are drawn but disabled.
// The crossfader on this mixer always acts on both channels (no THRU), so a channel left on THRU is put on its side.
// No manufacturer logos or wordmarks are reproduced; the model and fader names are plain text.
import { ComponentProps, useEffect, useRef, useState } from "react";
import { api, CueInfo, errText, TrackDetail, TrackSummary } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt } from "./common";

const W = 285, HT = 414, FY = 418, H = 499;   // top panel depth, front band top, overall drawing height (mm)
const M = (x: number) => +(W - x).toFixed(2);  // mirror about the panel centre line
const RO = 212.6;                              // the right-hand side columns are the left ones moved by this much
const PO = 139.8;                              // deck 2 pads / pad-mode keys offset
const SRCX = [70.7, M(70.7)], EQX = [100.7, M(100.7)], MTX = [87.3, M(87.3)];
const FADX = [93.5, M(93.5)];
const INK = "#eef1f2", DIM = "#9aa1a5", BLUE = "#34b0e6";
const FONT = "'Arial Narrow','Roboto Condensed','DIN Condensed',Inter,'Helvetica Neue',Arial,sans-serif";
// front render: px → mm (front face 88…1416 px = 285 mm, top of the face at 322 px)
const fx = (px: number) => +((px - 88) / 4.66).toFixed(1), fy = (py: number) => +(FY + (py - 322) / 4.66).toFixed(1);

// ---------- static artwork ----------
const f = (n: number) => n.toFixed(2);
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
const dots = (x: number, y: number, r: number, n = 11, c = "#e3e7e9") => Array.from({ length: n }, (_, i) => {
  const [a, b] = pt(x, y, r, -135 + (270 * i) / (n - 1));
  return `<circle cx="${f(a)}" cy="${f(b)}" r=".4" fill="${c}"/>`;
}).join("");
const nums = (x: number, y: number, r: number, c = "#d7dcdf") => [0, 2, 4, 6, 8, 10].map((v, i) => {
  const [a, b] = pt(x, y, r, -135 + 54 * i);
  return `<text x="${f(a)}" y="${f(b + 0.8)}" font-size="2.3" fill="${c}" text-anchor="middle" font-weight="700">${v}</text>`;
}).join("");
const top = (x: number, y: number, r: number) => `<path d="M${x} ${f(y - r)}v-1.5" stroke="#eef1f2" stroke-width=".5"/>`;
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#151618" stroke="#45494d" stroke-width=".4"/><path d="M${f(x - 1.1)} ${f(y - 0.5)}l2.2 1M${f(x - 0.5)} ${f(y + 1.1)}l1-2.2" stroke="#55595d" stroke-width=".45"/>`;
const blk = (x0: number, y0: number, x1: number, y1: number, fill: string, op: number, rx = 2.6) =>
  `<rect x="${x0}" y="${y0}" width="${f(x1 - x0)}" height="${f(y1 - y0)}" rx="${rx}" fill="${fill}" fill-opacity="${op}" stroke="#151618" stroke-opacity=".7" stroke-width=".5"/>`;
const BG = `<defs>
<linearGradient id="r70-top" x1="0" y1="0" x2=".55" y2="1"><stop stop-color="#56575b"/><stop offset=".42" stop-color="#3a3b3e"/><stop offset=".75" stop-color="#2a2b2e"/><stop offset="1" stop-color="#1f2023"/></linearGradient>
<linearGradient id="r70-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2b2b2d"/><stop offset="1" stop-color="#1f1f21"/></linearGradient>
<radialGradient id="r70-knurl" cx="45%" cy="38%" r="70%"><stop stop-color="#3a3a3e"/><stop offset=".6" stop-color="#1d1d20"/><stop offset="1" stop-color="#0e0e10"/></radialGradient>
<radialGradient id="r70-white" cx="42%" cy="35%" r="70%"><stop stop-color="#ffffff"/><stop offset=".7" stop-color="#eef1f2"/><stop offset="1" stop-color="#c9cfd2"/></radialGradient>
<radialGradient id="r70-grey" cx="42%" cy="35%" r="70%"><stop stop-color="#c3cacd"/><stop offset=".7" stop-color="#a5adb0"/><stop offset="1" stop-color="#7c8487"/></radialGradient>
<radialGradient id="r70-blue" cx="42%" cy="35%" r="70%"><stop stop-color="#62ccff"/><stop offset=".7" stop-color="#1cb2f5"/><stop offset="1" stop-color="#0c78bd"/></radialGradient>
<radialGradient id="r70-fgrey" cx="42%" cy="35%" r="70%"><stop stop-color="#b5babc"/><stop offset=".7" stop-color="#959b9e"/><stop offset="1" stop-color="#6f7477"/></radialGradient>
<linearGradient id="r70-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3b3f"/><stop offset=".25" stop-color="#18181a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="r70-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0c0c0d"/><stop offset=".5" stop-color="#2a2a2e"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>
<linearGradient id="r70-paddle" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f6f6fa"/><stop offset=".5" stop-color="#d6d5e0"/><stop offset="1" stop-color="#9c9ca6"/></linearGradient>
<radialGradient id="r70-jack" cx="45%" cy="40%" r="60%"><stop stop-color="#e7e9ea"/><stop offset=".6" stop-color="#9ea3a6"/><stop offset="1" stop-color="#4c5053"/></radialGradient>
</defs>
<rect x="0" y="0" width="${W}" height="${HT}" rx="2" fill="url(#r70-top)" stroke="#0f1012" stroke-width=".7"/>
<!-- raised / recessed plates -->
${blk(16.4, 1.6, 56.2, 44.6, "#ffffff", 0.05)}${blk(16.4 + RO, 1.6, 56.2 + RO, 44.6, "#ffffff", 0.05)}
${blk(115.7, 1.6, 169.3, 70.6, "#ffffff", 0.06)}
${blk(15.9, 114.2, 58.3, 164.7, "#ffffff", 0.12)}${blk(15.9 + RO + 1, 114.2, 58.3 + RO - 1, 164.7, "#ffffff", 0.12)}
${blk(58.6, 114.7, M(58.6), 196, "#000000", 0.16)}
<path d="M.5 164.9H15.9M58.3 164.9M.5 196.2H58.6M${M(58.6)} 196.2H${W - 0.5}M${M(15.9)} 164.9H${W - 0.5}" stroke="#1a1b1d" stroke-width=".5"/>
${[[58.3, 113.8], [M(113.8), M(58.3)]].map(([a, b]) => `<rect x="${a}" y="3.1" width="${f(b - a)}" height="105.7" rx="2.2" fill="#ffffff" fill-opacity=".05" stroke="${BLUE}" stroke-width=".85"/>
<path d="M${a} 7.6V5.3q0-2.2 2.2-2.2H${f(b - 2.2)}q2.2 0 2.2 2.2V7.6Z" fill="#5cc8f2"/>`).join("")}
<!-- display bezel -->
<path d="M118.5 77.4q0-2 2-2H164.5q2 0 2 2V106.8q0 2-2 2H120.5q-2 0-2-2Z" fill="#0d0e10" stroke="#2a2c2f" stroke-width=".5"/>
<path d="M118.9 75.9L129 75.9L124.2 80.6H118.9Z" fill="#202225"/>
<!-- lock FX housings -->
${[[69.7, 103.1], [M(103.1), M(69.7)]].map(([a, b]) => `<rect x="${a}" y="146.5" width="${f(b - a)}" height="33.9" rx="1.6" fill="#0b0c0e" stroke="#2c2e31" stroke-width=".5"/>
<rect x="${f(a + 3)}" y="149.5" width="${f(b - a - 6)}" height="27.9" rx="1.2" fill="#141518"/>`).join("")}
<!-- fader slots and scales -->
${FADX.map((x) => `<rect x="${f(x - 1.4)}" y="292" width="2.8" height="50" rx="1.1" fill="#060607" stroke="#2c2d30" stroke-width=".4"/>` +
  Array.from({ length: 10 }, (_, i) => `<path d="M${f(x - 12.6)} ${f(307.8 + i * 3.1)}h10.4M${f(x + 2.2)} ${f(307.8 + i * 3.1)}h10.4" stroke="#56585c" stroke-width=".45"/>`).join("")).join("")}
<rect x="119" y="383" width="47" height="2.6" rx="1.1" fill="#060607" stroke="#2c2d30" stroke-width=".4"/>
${Array.from({ length: 12 }, (_, i) => `<path d="M${f(123.5 + i * 3.45)} 372.3V381.6M${f(123.5 + i * 3.45)} 386.9V395.7" stroke="#56585c" stroke-width=".45"/>`).join("")}
<!-- cue slider slot -->
<rect x="240.6" y="286.6" width="25.4" height="1.8" rx=".8" fill="#060607" stroke="#3a3c3f" stroke-width=".3"/>
${[243.8, 253.8].map((x) => `<path d="M${x} 283.4v2.6M${x} 289v2.6" stroke="#d8dbdd" stroke-width=".5"/>`).join("")}
${[[17.5, 6.8], [M(17.5), 6.8], [120.4, 6.4], [164.6, 6.4], [66.8, 120.3], [M(66.8), 120.3], [66.8, 188.4], [M(66.8), 188.4], [5.7, 158.2], [50.8, 158.2], [5.7, 171.4], [50.8, 171.4],
  [M(5.7), 158.2], [M(50.8), 158.2], [M(5.7), 171.4], [M(50.8), 171.4], [142.3, 209.2], [6.3, 289.4], [M(6.3), 289.4], [17.6, 407.1], [M(17.6), 407.1]].map(([x, y]) => screw(x, y)).join("")}
<!-- printed scales -->
${[[35, 56.9], [SRCX[0], 54.6], [SRCX[1], 54.6], [142.5, 22.8], [142.5, 55.2], [M(35), 56.9], [M(35), 84.9], [125.2, 177.5], [159.8, 177.5], [29.2, 287.5], [259.7, 337.8]]
  .map(([x, y]) => dots(x, y, 9.4) + nums(x, y, 11.8)).join("")}
${[[35, 84.9], [SRCX[0], 87.7], [SRCX[1], 87.7], [259.7, 311.5]].map(([x, y]) => dots(x, y, 9.4) + top(x, y, 9.9)).join("")}
${EQX.flatMap((x) => [23.6, 54.6, 87.7].map((y) => dots(x, y, 10.6) + top(x, y, 11))).join("")}
${[156.5].map((x) => Array.from({ length: 8 }, (_, i) => { const [a, b] = pt(x, 148.6, 5.8, i * 45); const [c, d] = pt(x, 148.6, 7.2, i * 45); return `<path d="M${f(a)} ${f(b)}L${f(c)} ${f(d)}" stroke="#d6dadc" stroke-width=".45"/>`; }).join("")).join("")}
<!-- front panel (control band, drawn below the top panel at the same scale) -->
<rect x="0" y="${HT + 0.6}" width="${W}" height="${FY - HT - 0.6}" fill="#0b0b0c"/>
<rect x="0" y="${FY}" width="${W}" height="${H - FY}" rx="1.5" fill="url(#r70-front)" stroke="#0c0d0e" stroke-width=".6"/>
${[[fx(115), fx(150)], [fx(1352), fx(1388)]].map(([a, b]) => `<rect x="${a}" y="${fy(352)}" width="${f(b - a)}" height="${f(fy(665) - fy(352))}" rx="${f((b - a) / 2)}" fill="#111214" stroke="#34373a" stroke-width=".4"/>`).join("")}
<path d="M${fx(320)} ${fy(410)}H${fx(192)}V${fy(680)}H${fx(490)}V${fy(410)}H${fx(372)}M${fx(192)} ${fy(540)}H${fx(345)}V${fy(680)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
<path d="M${fx(588)} ${fy(545)}V${fy(560)}H${fx(668)}M${fx(838)} ${fy(560)}H${fx(918)}V${fy(545)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
<path d="M${fx(1167)} ${fy(560)}V${fy(582)}H${fx(1180)}M${fx(1300)} ${fy(582)}H${fx(1314)}V${fy(510)}H${fx(1295)}" fill="none" stroke="#d8dbdd" stroke-width=".45"/>
${[[fx(1256), fy(510), 5.6], [fx(1163), fy(525), 2.3]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#r70-jack)" stroke="#2a2c2e" stroke-width=".5"/><circle cx="${x}" cy="${y}" r="${f(r * 0.62)}" fill="#3d4043"/><circle cx="${x}" cy="${y}" r="${f(r * 0.4)}" fill="#050505"/>`).join("")}
<path d="M${fx(730)} ${fy(372)}q${f(fx(752) - fx(730))} -3.2 ${f(fx(774) - fx(730))} 0" fill="none" stroke="#d8dbdd" stroke-width=".4"/>
${[[fx(219), fy(515)], [fx(985), fy(625)], [fx(1102), fy(516)]].map(([x, y]) => screw(x, y)).join("")}
${[[fx(420), fy(487)], [fx(270), fy(600)], [fx(582), fy(487)], [fx(752), fy(487)], [fx(918), fy(487)], [fx(420), fy(600)]].map(([x, y]) => dots(x, y, 9.4)).join("")}
${[[fx(420), fy(487)], [fx(270), fy(600)]].map(([x, y]) => nums(x, y, 11.8)).join("")}${top(fx(420), fy(600), 9.9)}`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
const CAP = { white: "url(#r70-white)", grey: "url(#r70-grey)", blue: "url(#r70-blue)", front: "url(#r70-fgrey)", black: "url(#r70-knurl)" };
/** Black knurled knob with a coloured cap; `ring` = the white light-pipe ring (EQ, DEPTH, SAMPLER, CUE knobs). */
function RKnob({ c = "white", halo, ...p }: Omit<KP, "ring"> & { r: number; c?: keyof typeof CAP; halo?: boolean }) {
  const dim = p.disabled || !p.onChange;
  return (
    <>
      <circle cx={p.x + 0.4} cy={p.y + 0.7} r={p.r + (halo ? 1.6 : 0.3)} fill="#000" opacity={0.3} style={{ pointerEvents: "none" }} />
      {halo && <circle cx={p.x} cy={p.y} r={p.r + 0.9} fill="none" stroke="#d6dbdd" strokeWidth={1.4} style={{ pointerEvents: "none" }} />}
      <SKnob skirt="#111113" ring="#050506" tick="none" face="url(#r70-knurl)" capFill={CAP[c]} capScale={c === "black" ? 0.9 : 1.22}
        pointer={c === "white" || c === "grey" || c === "front" ? "#2a2c2e" : "#f6f8f8"} {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.86} fill="none" stroke="#2c2c30" strokeWidth={p.r * 0.2} strokeDasharray=".5 .5"
        opacity={dim ? 0.5 : 0.9} style={{ pointerEvents: "none" }} />
    </>
  );
}
const Dead = ({ x, y, r = 6.6, c = "white", why, aria, halo }: { x: number; y: number; r?: number; c?: keyof typeof CAP; why: string; aria: string; halo?: boolean }) =>
  <RKnob x={x} y={y} r={r} c={c} halo={halo} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;
/** Centre-detented pots (min / unity at 12 o'clock / max): knob position 0…1 ↔ dB, piecewise linear. */
const toDb = (p: number, lo: number, hi: number) => (p < 0.5 ? lo * (1 - p / 0.5) : hi * ((p - 0.5) / 0.5));
const toPos = (db: number, lo: number, hi: number) => (db <= lo ? 0 : db < 0 ? 0.5 * (1 - db / lo) : 0.5 + 0.5 * Math.min(1, db / hi));

const mix = (hex: string, k: number, base = [40, 42, 45]) => {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return `#${c.map((v, i) => Math.round(base[i] + (v - base[i]) * k).toString(16).padStart(2, "0")).join("")}`;
};
/** Rubber key / RGB pad: `lit` = full colour, otherwise dim tint (`off` = barely tinted). `note` explains the key; `why` is a
 *  SUBMOTIF limitation (NA). */
function Key({ x, y, w, h, tint, lit, off, blink, aria, onClick, onDown, onUp, why, note, rx = 1.2, glow = 0.5 }: { x: number; y: number; w: number; h: number; tint: string; lit?: boolean; off?: boolean;
  blink?: boolean; aria: string; onClick?: (e: React.MouseEvent) => void; onDown?: () => void; onUp?: () => void; why?: string; note?: string; rx?: number; glow?: number }) {
  const live = !why && !!(onClick || onDown);
  return <SPush x={x} y={y} w={w} h={h} rx={rx} label="" aria={aria} lit={lit} blink={blink} color={tint} fill={mix(tint, off ? glow * 0.4 : glow)} ring={mix(tint, off ? 0.3 : 0.62)} ringWidth={0.5}
    {...(live ? { onClick, onDown, onUp, title: note } : { disabled: true, title: why ? NA(why) : note })} />;
}
/** Endless encoder (SCROLL/LOAD, FX parameter): drag or arrow keys step it, a click / Enter presses it. */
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
      <circle cx={x} cy={y} r={r * 0.78} fill="url(#r70-knurl)" stroke="#08090a" strokeWidth={0.8} />
      <circle cx={x} cy={y} r={r * 0.9} fill="none" stroke="#2c2c30" strokeWidth={r * 0.18} strokeDasharray=".5 .5" opacity={0.9} />
    </g>
  );
}
/** 8-LED meter as printed (5 green, 2 yellow, 1 red), bottom-up; thresholds in dBFS. */
const MDB = [-30, -24, -18, -12, -8, -5, -2, -0.5];
function RMeter({ x, y0 = 24.5, peak, label }: { x: number; y0?: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const [c, o] = i === 7 ? ["#ff4646", "#4b2d30"] : i >= 5 ? ["#ffd94a", "#4b4733"] : ["#3ff05a", "#2f4530"];
        return <circle key={i} cx={x} cy={y0 + (7 - i) * 5.03} r={1.1} fill={db >= t ? c : o} stroke="#1b1c1e" strokeWidth={0.25}
          style={db >= t ? { filter: `drop-shadow(0 0 .8px ${c})` } : undefined} />;
      })}
    </g>
  );
}
/** Small slide switch (OFF left / ON right). */
function Slide({ x, y, on, aria, onToggle, title }: { x: number; y: number; on: boolean; aria: string; onToggle?: () => void; title?: string }) {
  const live = !!onToggle;
  return (
    <g role="switch" aria-label={aria} aria-checked={on} aria-disabled={!live} tabIndex={live ? 0 : -1} className={live ? "" : "dead"} style={{ cursor: live ? "pointer" : "not-allowed" }}
      onClick={live ? onToggle : undefined} onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onToggle!(); } } : undefined}>
      <title>{title ?? `${aria}: ${on ? "ON" : "OFF"}`}</title>
      <rect x={x - 4} y={y - 2.4} width={8} height={4.8} fill="transparent" />
      <rect x={x - 2.8} y={y - 1.2} width={5.6} height={2.4} rx={0.4} fill="#070708" stroke="#4a4d50" strokeWidth={0.35} />
      <rect x={x - 2.5 + (on ? 2.6 : 0)} y={y - 1} width={2.4} height={2} rx={0.3} fill="#c9cdcf" stroke="#6b6f72" strokeWidth={0.25} />
    </g>
  );
}
const midBand = <B extends { control: string }>(bands: B[]) => bands.find((b) => b.control === "eq_lomid") ?? bands.find((b) => b.control !== "eq_hi" && b.control !== "eq_lo");

// ---------- the unit's tables (user guide) ----------
const XF_IDX = [0, 2, 1], XF_NAMES = ["slow (smooth)", "medium (club)", "fast (sharp cut)"];      // CROSSFADER contour
const CH_IDX = [1, 0, 2], CH_NAMES = ["slow (slow start)", "medium (linear)", "fast (fast cut)"];  // DECK 1 / 2 contour
const MODE_X = [20.9, 43.7, 66.9, 90.0, 113.1], PAD_X = [20.6, 48.4, 76.1, 103.8];
// Pad Mode buttons: first press = primary mode (lit its primary colour), second press = secondary mode (lit red).
type Mode = "cue" | "pitch" | "saved" | "flip" | "roll" | "user1" | "sampler" | "transport" | "user2";
const MODE_KEYS: { name: string; a: Mode; b: Mode | null; idle: string; led: string }[] = [
  { name: "HOT CUE", a: "cue", b: "pitch", idle: "#eef2f4", led: "#f4f8fa" }, { name: "SAVED LOOP", a: "saved", b: "flip", idle: "#22e06a", led: "#2f4dff" },
  { name: "ROLL", a: "roll", b: "user1", idle: "#1fe6e0", led: "#45f0f0" }, { name: "SAMPLER", a: "sampler", b: null, idle: "#f27cf0", led: "#b45cff" },
  { name: "TRANSPORT", a: "transport", b: "user2", idle: "#e8c437", led: "#3cf06a" }];
const MODE_NAME: Record<Mode, string> = { cue: "HOT CUE", pitch: "PITCH PLAY", saved: "SAVED LOOP", flip: "FLIP", roll: "ROLL", user1: "CUSTOM 1", sampler: "SAMPLER", transport: "TRANSPORT", user2: "CUSTOM 2" };
const MODE_NA: Partial<Record<Mode, string>> = { flip: "Flip (Serato expansion pack)", user1: "custom MIDI-mapped pad sets", user2: "custom MIDI-mapped pad sets", sampler: "the software sampler (not built)" };
const HOT = ["#ff3b3b", "#ff8a1f", "#3b6bff", "#ffe23b", "#3bff5a", "#ff3bf0", "#3bf3ff", "#9b3bff"];
const SAVED = ["#ff5a3b", "#ffb43b", "#e6ff3b", "#3bff8a", "#3bd6ff", "#3b6bff", "#a63bff", "#ff3bc0"];
const LOOPS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
const frac = (b: number) => (b >= 1 ? `${b}` : `1/${Math.round(1 / b)}`);
const PITCH: number[][] = [[-3, -2, -1, 0, -7, -6, -5, -4], [0, 1, 2, 3, -4, -3, -2, -1], [4, 5, 6, 7, 0, 1, 2, 3]];
const PITCH_RANGE = ["DOWN", "MIDDLE", "UP"];
// Effects. Flex FX (internal): one effect, applied to the decks whose LOCK FX toggle is on.
const FLEX = [{ name: "ECHO", type: 1 }, { name: "REVERB", type: 4 }, { name: "BRAKE", type: 14 }, { name: "FLANGER", type: 6 }, { name: "PHASER", type: 7 }, { name: "DELAY", type: 0 }];
const FX_NAMES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL",
  "PITCH", "BRAKE", "HELIX", "MOBIUS",
  "TIME SWEEP ECHO", "DUCKING ECHO", "ECHO OUT", "FILL OUT", "HELIX OUT", "HP FILTER", "LP FILTER", "FADER SYNTH", "BACK SPIN",
  "TIMEWARP", "ENIGMA JET", "STRETCH", "BIT CRUSH", "REV ROLL", "BEAT BREAK"];
const BEATS_MODES = ["SIMPLE", "EXTENDED", "NO DOTTED", "NO TRIPLET"];
const BASE = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
/** Beat-division list: Flex FX per the Beats setting (1/32T … 32D), software effects 1/16 … 8. */
const divList = (bm: number, soft: boolean): { b: number; t: string }[] => soft ? [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8].map((b) => ({ b, t: frac(b) }))
  : BASE.flatMap((b) => [...(bm === 1 || bm === 2 ? [{ b: (b * 2) / 3, t: `${frac(b)}T` }] : []), { b, t: frac(b) }, ...(bm === 1 || bm === 3 ? [{ b: b * 1.5, t: `${frac(b)}D` }] : [])]);
const nearest = (l: { b: number }[], b: number) => l.reduce((bi, x, i) => (Math.abs(Math.log(x.b / b)) < Math.abs(Math.log(l[bi].b / b)) ? i : bi), 0);
/** Secondary HPF (guide: "frequencies below the cut-off are bypassed by the effect") → the engine's wet high-pass
 *  `beat_fx_hpf` (0 off, 20 Hz → 8 kHz log). The guide gives no value list: the cut-off steps are the app's choice. */
const HPF = ["OFF", "100 Hz", "200 Hz", "400 Hz", "800 Hz", "1.6 kHz"], HPF_HZ = [0, 100, 200, 400, 800, 1600];
const hpfVal = (k: number) => (HPF_HZ[k] ? Math.log(HPF_HZ[k] / 20) / Math.log(400) : 0);
/** Echo TYPE: SIMPLE = ECHO; DUCK = the engine's DUCKING ECHO (the echo hides under the deck's audio, heard once the
 *  fader / crossfader takes the deck away); HOLD = ECHO with extra feedback (FEEDBACK 0…100 % → 0.4…1 of the engine's). */
const ECHO_TYPES = ["SIMPLE", "DUCK", "HOLD"];
type FxDeck = { div: number; bpm: number; depth: number; decay: number };
const FXD0: FxDeck = { div: 1 / 2, bpm: 0, depth: 0.5, decay: 0.5 };
type Page = "fx" | "flexparam" | "menu" | "browse";
const IDBL = ["NORMAL", "SYNC", "SILENT CUE"];

export function Rane70Unit({ n, v, set, t, profile }: MixerProps) {
  const { notify, go } = useApp();
  const [rev, setRev] = useState([false, false]);  // DECK 1 / 2 fader REVERSE (fader polarity)
  const live = (c: number) => c < n;
  const na = { disabled: true, title: NA("channel not in use") };
  const tr = (c: number, cmd: Parameters<typeof api.transport>[1]) => { api.transport(c, cmd).catch((e) => notify(errText(e), "err")); };
  const upd = <T,>(f: (a: [T, T]) => void, c: number, val: T) => f(((a: T[]) => a.map((x, i) => (i === c ? val : x))) as any);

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

  // ---- decks (telemetry) and their track details (hot cues, sample rate) ----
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

  // ---- crossfader always acts on both channels: a channel left on THRU goes to its side ----
  const xa = v("xf_assign", 0, 0), xb = v("xf_assign", 1, 0);
  useEffect(() => {
    if (!t) return;
    if (xa === 0 && xb === 0) { set("xf_assign", 0, 1); set("xf_assign", 1, 2); }
    else if (xa === 0) set("xf_assign", 0, 3 - xb);
    else if (xb === 0) set("xf_assign", 1, 3 - xa);
  }, [xa, xb, !!t]);
  const xfRev = xa === 2 && xb === 1;

  // ---- CUE slider: deck 1 (left) / both (centre) / deck 2 (right) ----
  const cueOn = [v("cue", 0, 0) > 0.5, v("cue", 1, 0) > 0.5];
  const cuePos = cueOn[0] && !cueOn[1] ? 0 : !cueOn[0] && cueOn[1] ? 2 : 1;
  const setCue = (p: number) => { if (live(0)) set("cue", 0, p <= 1 ? 1 : 0); if (live(1)) set("cue", 1, p >= 1 ? 1 : 0); };
  useEffect(() => { if (t && !cueOn[0] && !cueOn[1]) setCue(1); }, [!!t]);

  // physical fader k ↔ channel polarity (REVERSE); toggling keeps the caps where they are
  const phys = (c: number) => { const fv = v("fader", c, 1); return rev[c] ? 1 - fv : fv; };
  const setPhys = (c: number, p: number, rv = rev) => { if (live(c)) set("fader", c, rv[c] ? 1 - p : p); };
  const toggleRev = (c: number) => { const p = phys(c), r = rev.map((b, i) => (i === c ? !b : b)); setRev(r); setPhys(c, p, r); };

  // ---- menu settings (SHIFT + TAP) that have an app equivalent ----
  const [daytime, setDaytime] = useState(false);
  const [idblMode, setIdblMode] = useState(0);
  const [beatsMode, setBeatsMode] = useState(0);
  const [echoHpf, setEchoHpf] = useState(0);
  const [revRoom, setRevRoom] = useState(1);         // 0 SMALL, 1 LARGE
  const [revHpf, setRevHpf] = useState(0);
  const [echoType, setEchoType] = useState(0);       // 0 SIMPLE, 1 DUCK, 2 HOLD
  const [flPol, setFlPol] = useState(0);             // flanger POLARITY: 0 POS, 1 NEG → beat_fx_polarity
  // Flex FX secondary FEEDBACK (ECHO 1, FLANGER 6, PHASER 7 by engine type) → beat_fx_param; −1 = the effect's default
  const [flexFb, setFlexFb] = useState<Record<number, number>>({ 1: -1, 6: -1, 7: -1 });
  const fbRow = (type: number): MItem => ({
    l: "FEEDBACK", val: () => (flexFb[type] < 0 ? "DEFAULT" : `${Math.round(flexFb[type] * 100)}%`),
    step: (d) => setFlexFb((m) => ({ ...m, [type]: Math.max(0, Math.min(1, Math.round(((m[type] < 0 ? 0.5 : m[type]) + d * 0.05) * 20) / 20)) })),
  });

  // ---- library browsing (SCROLL / LOAD, BACK, LOAD PREP) ----
  const [page, setPage] = useState<Page>("fx");
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const browseAt = useRef(0);
  const fetchTracks = () => api.listTracks("").then((l) => setTracks(Array.isArray(l) ? l : [])).catch((e) => notify(errText(e), "err"));
  useEffect(() => { fetchTracks(); }, []);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (page !== "browse") return; const id = window.setTimeout(() => { if (Date.now() - browseAt.current >= 4900) setPage("fx"); else setTick((x) => x + 1); }, 5000); return () => window.clearTimeout(id); }, [page, tick]);
  const browse = () => { browseAt.current = Date.now(); if (page !== "browse") { fetchTracks(); setPage("browse"); } else setTick((x) => x + 1); };
  const scroll = (d: number) => { browse(); setSel((s) => Math.max(0, Math.min(Math.max(0, tracks.length - 1), s + d * (sh() ? 10 : 1)))); if (sh()) used(); };
  const lastLoad = useRef<{ c: number; at: number; id: string } | null>(null);
  const load = (c: number, id: string, title: string) => {
    if (!live(c)) return;
    if (dk(c)?.playing) { notify(`Deck ${c + 1} is playing — pause it before loading`, "warn"); return; }
    api.loadDeck(c, id).then(() => notify(`Loaded “${title}” on deck ${c + 1}`, "ok")).catch((e) => notify(errText(e), "err"));
  };
  /** Instant doubles: the track on deck `c` is loaded to the other deck at the same playhead position (and play state). */
  const doubles = (c: number) => {
    const o = 1 - c, d = dk(c);
    if (!live(o) || !d?.asset_id) return;
    const frame = d.position_frames, playing = d.playing, rate = d.rate;
    api.loadDeck(o, d.asset_id).then(() => { tr(o, { action: "rate", rate }); tr(o, { action: "seek", frame }); if (playing) tr(o, { action: "play", quantize: false }); notify(`Instant doubles: deck ${c + 1} → deck ${o + 1}`, "ok"); })
      .catch((e) => notify(errText(e), "err"));
  };
  const loadPress = (c: number) => {
    const tk = tracks[sel];
    browse();
    if (!tk) { notify("No track selected — import music in the Library screen", "warn"); return; }
    const now = Date.now(), prev = lastLoad.current;
    if (prev && prev.c === c && prev.id === tk.id && now - prev.at < 450) { lastLoad.current = null; load(1 - c, tk.id, tk.title); return; }  // double press
    lastLoad.current = { c, at: now, id: tk.id };
    load(c, tk.id, tk.title);
  };
  const loadPrep = () => {
    if (sh()) { used(); go("library"); return; }
    const tk = tracks[sel];
    if (!tk) { notify("No track selected", "warn"); return; }
    api.listCrates().then(async (cs) => {
      let cr = (cs ?? []).find((x) => x.name === "Prepare");
      const id = cr ? cr.id : await api.createCrate("Prepare");
      const mem = cr?.members ?? [], has = mem.includes(tk.id);
      await api.setCrateMembers(id, has ? mem.filter((x) => x !== tk.id) : [...mem, tk.id]);
      notify(`${has ? "Removed from" : "Added to"} Prepare: “${tk.title}”`, "ok");
    }).catch((e) => notify(errText(e), "err"));
  };

  // ---- INSTANT DOUBLES keys (modes from the main menu: normal / sync / silent cue) ----
  // Silent Cue: the deck is muted with the engine's channel mute (post cue tap, so it can still be cued in the phones)
  const muted = [0, 1].map((c) => v("mute", c, 0) > 0.5);
  const silence = (c: number, on: boolean) => { if (on !== muted[c]) set("mute", c, on ? 1 : 0); };
  const idbl = (c: number) => {
    const s = sh(); if (s) used();
    if (idblMode === 0) doubles(c);
    else if (idblMode === 1) tr(c, { action: "sync", on: !s });
    else silence(c, !s);
  };

  // ---- loop controls (LOOP ON/OFF, x1/2, x2; SHIFT = RELOOP / LOOP IN / LOOP OUT) ----
  const [loopIdx, setLoopIdx] = useState([7, 7]);   // autoloop size: 4 beats
  const [manIn, setManIn] = useState<(number | null)[]>([null, null]);
  const loopSet = (c: number, s: number, e: number) => { const d = dk(c); if (d && e > s && s >= 0 && (!d.duration_s || e <= d.duration_s * sr(c))) tr(c, { action: "loop_set", start: Math.round(s), end: Math.round(e) }); };
  const resize = (c: number, k: number) => { const d = dk(c); if (d?.loop_active) { const r = sr(c), s = d.loop_start_s * r; loopSet(c, s, s + (d.loop_end_s - d.loop_start_s) * r * k); } };
  const loopKey = (c: number, k: number) => {
    const d = dk(c), s = sh();
    if (s) used();
    if (k === 0) { if (d?.loop_active) tr(c, { action: "loop_exit" }); else tr(c, s ? { action: "reloop" } : { action: "loop", beats: LOOPS[loopIdx[c]] }); }
    else if (k === 1) { if (s) upd(setManIn, c, pos(c)); else { upd(setLoopIdx, c, Math.max(0, loopIdx[c] - 1)); resize(c, 0.5); } }
    else if (s) { const a = manIn[c]; if (a != null && pos(c) > a) { loopSet(c, a, pos(c)); upd(setManIn, c, null); } }
    else { upd(setLoopIdx, c, Math.min(LOOPS.length - 1, loopIdx[c] + 1)); resize(c, 2); }
  };

  // ---- pad modes ----
  const [mode, setMode] = useState<Mode[]>(["cue", "cue"]);
  const [pitchRange, setPitchRange] = useState([1, 1]);
  const [pitchCue, setPitchCue] = useState<(number | null)[]>([null, null]);
  const [rollWin, setRollWin] = useState([0, 0]);
  // saved loops live in the library as the track's memory loops; pads keep the slot they were saved on this session,
  // the others fill the free pads in track order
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
  const [held, setHeld] = useState<{ c: number; k: number; own?: boolean } | null>(null);

  const pickMode = (c: number, i: number) => {
    const m = MODE_KEYS[i], cur = mode[c];
    const next = cur === m.a && m.b ? m.b : m.a;
    if (held?.c === c) padUp(c, held.k);
    upd(setMode, c, next);
  };
  const padLabel = (c: number, k: number): string => {
    switch (mode[c]) {
      case "cue": return `HOT CUE ${k + 1}`;
      case "pitch": { const s = PITCH[pitchRange[c]][k]; return `${s > 0 ? "+" : ""}${s} ST`; }
      case "saved": return `SAVED LOOP ${k + 1}`;
      case "roll": return `ROLL ${frac(LOOPS[rollWin[c] + k])}`;
      case "transport": return ["PITCH BEND −", "PITCH BEND +", "PITCH FADER −", "PITCH FADER +", "KEYLOCK", "SYNC", "CUE", "PLAY / PAUSE"][k];
      default: return "—";
    }
  };
  const padDown = (c: number, k: number) => {
    const d = dk(c), asset = d?.asset_id;
    switch (mode[c]) {
      case "cue": {
        if (!asset) return;
        const hc = hot(c)[k];
        if (hc && sh()) { used(); api.deleteCue(hc.id).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err")); }
        else if (hc && hc.loop_end_frame != null && hc.loop_end_frame > hc.frame + 16) { loopSet(c, hc.frame, hc.loop_end_frame); tr(c, { action: "seek", frame: Math.round(hc.frame) }); if (muted[c]) silence(c, false); }
        // SLIP on (Serato): playback jumps to the cue while the pad is held and returns to where the track would be on release
        else if (hc) { tr(c, { action: "slip_jump", frame: hc.frame, hold: true }); setHeld({ c, k }); if (muted[c]) silence(c, false); }  // silent cue unmutes as the cue plays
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
      case "saved": {
        const r = sr(c), lp = saved[c][k];
        if (lp && sh()) { used(); loopSet(c, lp.s, lp.e); tr(c, { action: "seek", frame: Math.round(lp.s) }); }   // restart the loop
        else if (lp) { const on = d?.loop_active && Math.abs(d.loop_start_s * r - lp.s) < r * 0.01; if (on) tr(c, { action: "loop_exit" }); else loopSet(c, lp.s, lp.e); }
        else if (d?.loop_active) saveSlot(c, k, d.loop_start_s * r, d.loop_end_s * r);
        return;
      }
      case "roll": {
        const own = !d?.slip;
        if (own) tr(c, { action: "slip", on: true });
        tr(c, { action: "loop", beats: LOOPS[rollWin[c] + k] });
        setHeld({ c, k, own });
        return;
      }
      case "transport": {
        if (k === 0 || k === 1) { tr(c, { action: "nudge", amount: k === 0 ? -0.04 : 0.04 }); setHeld({ c, k }); }
        else if (k === 2 || k === 3) { if (!d?.sync) tr(c, { action: "rate", rate: Math.max(0.5, Math.min(1.5, (d?.rate ?? 1) + (k === 2 ? -0.001 : 0.001))) }); }
        else if (k === 4) { if (sh()) { used(); notify(NA("INT / REL control-vinyl modes (no DVS)"), "warn"); } else tr(c, { action: "keylock", on: !d?.keylock }); }
        else if (k === 5) { tr(c, { action: "sync", on: !sh() }); if (sh()) used(); }
        else if (k === 6) tr(c, { action: "seek", frame: Math.round((d?.cue_s ?? 0) * sr(c)) });
        else tr(c, d?.playing ? { action: "pause" } : { action: "play", quantize: false });
        return;
      }
    }
  };
  function padUp(c: number, k: number) {
    if (!held || held.c !== c || held.k !== k) return;
    if (mode[c] === "roll") { tr(c, { action: "loop_exit" }); if (held.own) tr(c, { action: "slip", on: false }); }
    if (mode[c] === "cue") tr(c, { action: "slip_jump", frame: 0, hold: false });
    if (mode[c] === "transport") tr(c, { action: "nudge", amount: 0 });
    setHeld(null);
  }
  const param = (c: number, dir: -1 | 1) => {
    const d = dk(c), r = sr(c), s = sh();
    if (s) used();
    const shiftLoop = () => { if (d?.loop_active) { const len = (d.loop_end_s - d.loop_start_s) * r; loopSet(c, d.loop_start_s * r + dir * len, d.loop_end_s * r + dir * len); } };
    switch (mode[c]) {
      case "pitch": if (s) set("key_shift", c, Math.max(-12, Math.min(12, v("key_shift", c, 0) + dir))); else upd(setPitchRange, c, Math.max(0, Math.min(2, pitchRange[c] + dir))); break;
      case "saved": if (s) shiftLoop(); else resize(c, dir > 0 ? 2 : 0.5); break;
      case "roll": if (s) shiftLoop(); else upd(setRollWin, c, Math.max(0, Math.min(LOOPS.length - 8, rollWin[c] + dir))); break;
    }
  };
  const paramNote = (m: Mode) => (m === "cue" || m === "transport" ? `PARAMETER has no function in ${MODE_NAME[m]} mode` : undefined);

  // ---- effects ----
  const [fxMode, setFxMode] = useState<"flex" | "soft">("flex");
  const [flexSel, setFlexSel] = useState(-1);
  const [softTypes, setSoftTypes] = useState<number[][]>([[1, 4, 6], [7, 0, 8]]);
  const [softSel, setSoftSel] = useState<number[][]>([[], []]);   // selected slots per bank, in selection order
  const [multiFx, setMultiFx] = useState(false);     // SOFTWARE FX > MULTI FX: up to three stacked effects per bank
  const [mixFlex, setMixFlex] = useState(false);     // SOFTWARE FX > MIX FLEX FX: software effects + a Flex effect together
  const [picking, setPicking] = useState<{ b: number; s: number } | null>(null);   // SHIFT + FX (software): choose the effect
  const [flexParam, setFlexParam] = useState({ fx: 0, row: 0 });
  const [fxd, setFxd] = useState<FxDeck[]>([FXD0, FXD0]);
  const fxUpd = (c: number, p: Partial<FxDeck>) => setFxd((a) => a.map((x, i) => (i === c ? { ...x, ...p } : x)));
  const [focus, setFocus] = useState(0);
  const [paddle, setPaddle] = useState([0, 0]);          // 0 centre, 1 latched (pushed away), 2 momentary (pulled)
  const [paddleAt, setPaddleAt] = useState([0, 0]);
  const setPad = (c: number, p: number) => { upd(setPaddle, c, p); upd(setPaddleAt, c, Date.now()); };
  const soft = fxMode === "soft";
  const effOf = (c: number) => (soft ? (softSel[c].length ? softTypes[c][softSel[c][softSel[c].length - 1]] : null) : flexSel >= 0 ? FLEX[flexSel].type : null);
  /** Every effect a deck's LOCK FX toggle engages, in signal order: the software (bank) effects first, then the Flex
   *  effect (the mixer's internal effect sits after the software's deck audio). Without MIX FLEX FX only one mode holds
   *  selections (switching the mode clears the other). */
  const chainOf = (c: number): { type: number; soft: boolean }[] => [...softSel[c].map((s) => ({ type: softTypes[c][s], soft: true })), ...(flexSel >= 0 ? [{ type: FLEX[flexSel].type, soft: false }] : [])];
  const autoBpm = (c: number) => { const d = dk(c); return d?.bpm ? d.bpm * (d.rate || 1) : 0; };
  const fxBpm = (c: number) => fxd[c].bpm || autoBpm(c);
  const dl = divList(beatsMode, soft);
  const divText = (c: number) => dl[nearest(dl, fxd[c].div)].t;
  const fxTime = (type: number, c: number, sft = soft) => {
    const x = fxd[c], l = divList(beatsMode, sft);
    if (type === 4 || type === 5) return Math.max(0.05, x.decay * (sft || revRoom ? 1 : 0.6));     // reverb: DECAY (and ROOM)
    if (type === 13) return x.decay * 2 - 1;
    if (type === 14) return 2 ** (-2 + x.depth * 6);                                                  // brake: LENGTH 1/4 … 16 beats
    return l[nearest(l, x.div)].b;
  };
  // Two engine beat-FX units (FX 1, FX 2). Each engaged deck asks for its chain; identical effects (same type and
  // settings) on both decks share one unit (target bits OR-ed), otherwise each needs its own. Units are filled newest
  // toggle first; within a deck FX 1 comes before FX 2 (stacked: FX 1's output runs through FX 2). More than two
  // different effects at once: the newest two sound. The FX tempo is one engine value: the newest deck's tempo.
  type Req = { c: number; at: number; vals: { type: number; time: number; depth: number; param: number; hpf: number; pol: number } };
  const reqs: Req[] = [];
  for (const c of [0, 1]) {
    if (!live(c) || !paddle[c]) continue;
    chainOf(c).forEach((e, k) => {
      const flexEcho = !e.soft && e.type === 1, fb = e.soft ? -1 : flexFb[e.type] ?? -1;
      reqs.push({ c, at: paddleAt[c] * 4 + k, vals: {
        type: flexEcho && echoType === 1 ? 18 : e.type, time: fxTime(e.type, c, e.soft), depth: e.type === 14 ? 1 : fxd[c].depth,
        param: flexEcho && echoType === 2 ? 0.4 + 0.6 * (fb < 0 ? 0.5 : fb) : fb,
        hpf: e.soft ? 0 : e.type === 1 ? hpfVal(echoHpf) : e.type === 4 ? hpfVal(revHpf) : 0, pol: !e.soft && e.type === 6 ? flPol : 0 } });
    });
  }
  const newestDeck = reqs.length ? [...reqs].sort((a, b) => b.at - a.at)[0].c : 0;
  const units: { key: string; vals: Req["vals"]; target: number; at: number }[] = [];
  for (const r of [...reqs].sort((a, b) => (a.c === newestDeck ? 0 : 1) - (b.c === newestDeck ? 0 : 1) || a.at - b.at)) {
    const key = JSON.stringify(r.vals), u = units.find((x) => x.key === key);
    if (u) u.target |= 1 << r.c; else if (units.length < 2) units.push({ key, vals: r.vals, target: 1 << r.c, at: r.at });
  }
  units.sort((a, b) => a.at % 4 - b.at % 4);                 // a deck's earlier chain position goes to FX 1
  const fxBpmNow = reqs.length ? Math.round(fxBpm(newestDeck) * 10) / 10 : 0;
  const lastKey = useRef(["off", "off"]);
  const sendUnit = (u: number) => {
    const x = units[u], key = x ? `${x.key}|${x.target}|${fxBpmNow}` : "off";
    if (key === lastKey.current[u]) return;
    if (!x) { set("beat_fx_on", u, 0); lastKey.current[u] = "off"; return; }
    const e = x.vals;
    set("beat_fx_type", u, e.type); set("beat_fx_time", u, e.time); set("beat_fx_depth", u, e.depth); set("beat_fx_bpm", 0, fxBpmNow); set("beat_fx_param", u, e.param);
    set("beat_fx_bands", u, 7); set("beat_fx_hpf", u, e.hpf); set("beat_fx_polarity", u, e.pol); set("beat_fx_target", u, x.target); set("beat_fx_on", u, 1);
    lastKey.current[u] = key;
  };
  const unitsKey = `${units.map((x) => `${x.key}|${x.target}`).join("/")}|${fxBpmNow}`;
  useEffect(() => { sendUnit(0); sendUnit(1); }, [unitsKey]);
  const soundsOn = (c: number) => units.filter((x) => x.target & (1 << c)).map((x) => FX_NAMES[x.vals.type]);

  const fxKey = (i: number) => {
    const s = sh(); if (s) used();
    if (!soft) {
      if (s) { if (i !== 2 && i !== 5) { setFlexParam({ fx: i, row: 0 }); setPage("flexparam"); } else notify("BRAKE and DELAY have no secondary parameters", "warn"); return; }
      if (page === "flexparam") setPage("fx");
      setFlexSel((x) => (x === i ? -1 : i));
      return;
    }
    const b = i < 3 ? 0 : 1, slot = i % 3;
    if (s) { setPicking({ b, s: slot }); setPage("fx"); return; }
    const cur = softSel[b];
    upd(setSoftSel, b, cur.includes(slot) ? cur.filter((x) => x !== slot) : multiFx ? [...cur, slot] : [slot]);
  };
  // MIX FLEX FX off: switching the mode deselects the previous mode's effect(s); on: they stay active.
  const toggleMode = () => {
    const to = fxMode === "flex" ? "soft" : "flex";
    setFxMode(to); setPicking(null); if (page === "flexparam") setPage("fx");
    if (!mixFlex) { if (to === "soft") setFlexSel(-1); else setSoftSel([[], []]); }
  };

  // ---- TAP (taps the focused deck's FX tempo; hold 3 s = back to auto; SHIFT + TAP = main menu) ----
  const taps = useRef<number[]>([]);
  const tapHold = useRef<number | null>(null);
  const tapDown = () => {
    if (sh()) { used(); setPage(page === "menu" ? "fx" : "menu"); setMenu({ pg: -1, sel: 0 }); return; }
    const now = performance.now(), a = taps.current.filter((x) => now - x < 2500);
    a.push(now); taps.current = a.slice(-5);
    if (a.length >= 2) { const iv = (a[a.length - 1] - a[0]) / (a.length - 1); if (iv > 150 && iv < 2000) fxUpd(focus, { bpm: Math.round((60000 / iv) * 10) / 10 }); }
    const c = focus;
    tapHold.current = window.setTimeout(() => { fxUpd(c, { bpm: 0 }); taps.current = []; notify(`Deck ${c + 1} FX tempo: AUTO`, "ok"); }, 3000);
  };
  const tapUp = () => { if (tapHold.current != null) window.clearTimeout(tapHold.current); tapHold.current = null; };

  // ---- main menu ----
  const [menu, setMenu] = useState({ pg: -1, sel: 0 });
  type MItem = { l: string; val?: () => string; step?: (d: number) => void; na?: string; press?: () => void };
  const cyc = (k: number, d: number, nn: number) => (k + d + nn) % nn;
  const NAV = "device setting with no SUBMOTIF equivalent";
  const MENU: { l: string; items: MItem[] }[] = [
    { l: "SETTINGS", items: [
      { l: "MIX PAN", val: () => { const b = v("master_balance", 0, 0); return Math.abs(b) < 0.01 ? "C" : `${b < 0 ? "L" : "R"}${Math.round(Math.abs(b) * 100)}`; }, step: (d) => set("master_balance", 0, Math.max(-1, Math.min(1, Math.round((v("master_balance", 0, 0) + d * 0.05) * 100) / 100))) },
      { l: "FILTER RES", val: () => `${Math.round(v("color_res", 0, 0.3) * 100)}%`, step: (d) => set("color_res", 0, Math.max(0, Math.min(1, Math.round((v("color_res", 0, 0.3) + d * 0.05) * 100) / 100))) },
      { l: "DAYTIME MODE", val: () => (daytime ? "ON" : "OFF"), step: () => setDaytime((x) => !x) },
      { l: "INSTANT DBLS", val: () => IDBL[idblMode], step: (d) => setIdblMode((k) => cyc(k, d, 3)) },
      { l: "MAIN OUT", val: () => (v("master_mono", 0, 0) > 0.5 ? "MONO" : "STEREO"), step: () => set("master_mono", 0, v("master_mono", 0, 0) > 0.5 ? 0 : 1) }, { l: "PH SENS", na: "phono input" }, { l: "TONE XOVER", na: NAV }, { l: "DECK PAN", na: NAV }, { l: "DVS INPUT", na: "DVS / turntable inputs" },
      { l: "LPF MIN / HPF MAX", na: NAV }, { l: "PAD SENS", na: "velocity-sensitive pads" }, { l: "USER MODES", na: "custom MIDI-mapped pad sets" }, { l: "HP TONE", na: NAV }, { l: "MIC 1", na: "microphone input" },
    ] },
    { l: "CUT-IN ADJUST", items: [{ l: "DECK 1", na: NAV }, { l: "DECK 2", na: NAV }, { l: "XFADER L", na: NAV }, { l: "XFADER R", na: NAV }] },
    { l: "FLEX FX", items: [
      { l: "BEATS", val: () => BEATS_MODES[beatsMode], step: (d) => setBeatsMode((k) => cyc(k, d, 4)) },
      { l: "ECHO HPF", val: () => HPF[echoHpf], step: (d) => setEchoHpf((k) => cyc(k, d, HPF.length)) },
      { l: "REVERB ROOM", val: () => (revRoom ? "LARGE" : "SMALL"), step: () => setRevRoom((k) => 1 - k) },
      { l: "REVERB HPF", val: () => HPF[revHpf], step: (d) => setRevHpf((k) => cyc(k, d, HPF.length)) },
      { l: "DEFAULTS", press: () => { setBeatsMode(0); setEchoHpf(0); setRevRoom(1); setRevHpf(0); setEchoType(0); setFlPol(0); notify("Flex FX settings restored", "ok"); } },
    ] },
    { l: "SOFTWARE FX", items: [
      { l: "MULTI FX", val: () => (multiFx ? "ON" : "OFF"), step: () => { if (multiFx) setSoftSel((a) => a.map((x) => x.slice(-1))); setMultiFx(!multiFx); } },
      { l: "MIX FLEX FX", val: () => (mixFlex ? "ON" : "OFF"), step: () => { if (mixFlex) { if (soft) setFlexSel(-1); else setSoftSel([[], []]); } setMixFlex(!mixFlex); } },
      { l: "USB INSERT", na: NAV }] },
    { l: "VERSION", items: [{ l: "SUBMOTIF REPLICA" }] },
    { l: "FACTORY RESET", items: [{ l: "PRESS TO RESET", press: () => { setDaytime(false); setIdblMode(0); setBeatsMode(0); setEchoHpf(0); setRevRoom(1); setRevHpf(0); setEchoType(0); setFlPol(0); setMultiFx(false); setMixFlex(false); setSoftSel((a) => a.map((x) => x.slice(-1))); set("master_balance", 0, 0); set("master_mono", 0, 0); set("color_res", 0, 0.3); notify("Settings reset to defaults", "ok"); } }] },
  ];
  const menuRows = menu.pg < 0 ? MENU.map((m) => ({ l: m.l } as MItem)) : MENU[menu.pg].items;
  const [saved1, setSaved1] = useState(0);

  // ---- joystick / parameter knob routing ----
  const joy = (d: "up" | "down" | "left" | "right") => {
    if (page === "menu") {
      if (d === "left") { if (menu.pg >= 0) setMenu({ pg: -1, sel: menu.pg }); else setPage("fx"); }
      else if (d === "up" || d === "down") setMenu((m) => ({ ...m, sel: Math.max(0, Math.min(menuRows.length - 1, m.sel + (d === "down" ? 1 : -1))) }));
      else if (menu.pg < 0) setMenu({ pg: menu.sel, sel: 0 });
      return;
    }
    if (page === "flexparam") {
      if (d === "left") setPage("fx");
      else if (d === "up" || d === "down") setFlexParam((p) => ({ ...p, row: Math.max(0, Math.min(flexRows().length - 1, p.row + (d === "down" ? 1 : -1))) }));
      return;
    }
    if (page !== "fx") setPage("fx");
    if (d === "left" || d === "right") { setFocus(d === "left" ? 0 : 1); return; }
    const c = focus, ty = effOf(c) ?? (soft ? null : -1), k = d === "up" ? 1 : -1;
    if (ty === 4 || ty === 5 || ty === 13) fxUpd(c, { decay: Math.max(0, Math.min(1, Math.round((fxd[c].decay + k * 0.1) * 10) / 10)) });
    else { const i = nearest(dl, fxd[c].div); fxUpd(c, { div: dl[Math.max(0, Math.min(dl.length - 1, i + k))].b }); }
  };
  const flexRows = (): MItem[] => {
    const i = flexParam.fx;
    if (i === 0) return [{ l: "TYPE", val: () => ECHO_TYPES[echoType], step: (d) => setEchoType((k) => cyc(k, d, 3)) }, { l: "HPF", val: () => HPF[echoHpf], step: (d) => setEchoHpf((k) => cyc(k, d, HPF.length)) }, fbRow(1)];
    if (i === 1) return [{ l: "ROOM", val: () => (revRoom ? "LARGE" : "SMALL"), step: () => setRevRoom((k) => 1 - k) }, { l: "HPF", val: () => HPF[revHpf], step: (d) => setRevHpf((k) => cyc(k, d, HPF.length)) }];
    if (i === 3) return [fbRow(6), { l: "POLARITY", val: () => (flPol ? "NEG" : "POS"), step: () => setFlPol((k) => 1 - k) }];
    return [fbRow(7)];
  };
  const paramTurn = (d: number) => {
    if (page === "menu") { const it = menuRows[menu.sel]; if (menu.pg >= 0 && it?.step) it.step(d); else if (menu.pg < 0) setMenu((m) => ({ ...m, sel: Math.max(0, Math.min(menuRows.length - 1, m.sel + d)) })); return; }
    if (page === "flexparam") { flexRows()[flexParam.row]?.step?.(d); return; }
    if (page !== "fx") setPage("fx");
    if (picking) { const { b, s } = picking; setSoftTypes((a) => a.map((x, i) => (i === b ? x.map((y, j) => (j === s ? (y + d + FX_NAMES.length) % FX_NAMES.length : y)) : x))); return; }
    const c = focus, base = fxBpm(c) || 120, step = sh() ? 1 : 0.1;
    fxUpd(c, { bpm: Math.max(40, Math.min(300, Math.round((base + d * step) * 10) / 10)) });
  };
  const paramPress = () => {
    if (page === "menu") {
      if (menu.pg < 0) { setMenu({ pg: menu.sel, sel: 0 }); return; }
      const it = menuRows[menu.sel];
      if (it?.press) it.press(); else if (it?.na) notify(NA(it.na), "warn"); else setSaved1(Date.now());
      return;
    }
    if (page === "flexparam") { const it = flexRows()[flexParam.row]; if (it?.na) notify(NA(it.na), "warn"); else setSaved1(Date.now()); return; }
    if (picking) { setPicking(null); return; }
    if (page !== "fx") setPage("fx");
  };

  // ---- drawing helpers ----
  const filterKnob = (c: number) => {
    const col = v("color", c, 0);
    return <RKnob x={SRCX[c]} y={87.7} r={6.8} c="blue" aria={`Channel ${c + 1} LP/HP filter`} value={col} min={-1} max={1} def={0}
      format={(y) => (Math.abs(y) < 0.02 ? "off" : y < 0 ? `LP ${Math.round(-y * 100)}%` : `HP ${Math.round(y * 100)}%`)}
      {...(live(c) ? { onChange: (y: number) => { if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0); set("color", c, Math.abs(y) < 0.02 ? 0 : y); } } : na)} />;
  };
  const eqKnobs = (c: number) => {
    const x = EQX[c], by = (id: string) => profile.bands.find((b) => b.control === id);
    const bs = [by("eq_hi"), midBand(profile.bands), by("eq_lo")];
    return ["HIGH", "MID", "LOW"].map((l, i) => {
      const y = [23.6, 54.6, 87.7][i], b = bs[i];
      const lab = <><Label x={x - 8.6} y={y + 10.4} size={2.3} fill={DIM} weight={700}>OFF</Label><Label x={x + 8.9} y={y + 10.4} size={2.3} fill={DIM} weight={700}>+6</Label>
        <Label x={x} y={y + 14.4} size={2.8} fill={INK} weight={700}>{l}</Label></>;
      if (!b) return <g key={l}><Dead x={x} y={y} r={7.3} halo aria={`Channel ${c + 1} ${l}`} why="this EQ band in the active EQ profile" />{lab}</g>;
      const lo = b.kill ? -26 : b.min;
      const shown = v(b.control, c, 0);
      return (
        <g key={l}>
          <RKnob x={x} y={y} r={7.3} halo aria={`Channel ${c + 1} ${l === "LOW" ? "Low" : b.label}`} value={toPos(shown, lo, b.max)} min={0} max={1} def={0.5}
            format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
            {...(live(c) ? { onChange: (p: number) => { const db = b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max); set(b.control, c, db); } } : na)} />
          {lab}
        </g>
      );
    });
  };

  const deck = (c: number) => {
    const x = SRCX[c], fx0 = c === 0 ? 58.3 : M(113.8);
    return (
      <g key={`deck${c}`} role="group" aria-label={`Deck ${c + 1}`}>
        <Label x={fx0 + 27.75} y={6.6} size={3} fill="#ffffff" weight={800}>DECK {c + 1}</Label>
        {/* deck source: USB A · PH/CD · AUX · USB B */}
        <path d={`M${x - 9.2} 15.6v-4M${x - 10.3} 12.7l1.1 1M${x - 8.1} 12.2l-1.1 1`} stroke="#7ddc5a" strokeWidth={0.4} fill="none" style={{ pointerEvents: "none" }} />
        <path d={`M${x + 10.7} 15.6v-4M${x + 9.6} 12.7l1.1 1M${x + 11.8} 12.2l-1.1 1`} stroke="#ff8a4a" strokeWidth={0.4} fill="none" style={{ pointerEvents: "none" }} />
        <Label x={x - 7.6} y={18.2} size={2.3} fill="#7ddc5a" weight={800}>A</Label><Label x={x + 6.8} y={18.2} size={2.3} fill="#ff8a4a" weight={800}>B</Label>
        <Label x={x - 4.6} y={11.2} size={2.3} fill={INK} weight={700}>PH/</Label><Label x={x - 4.6} y={13.6} size={2.3} fill={INK} weight={700}>CD</Label>
        <Label x={x + 2.8} y={13} size={2.3} fill={INK} weight={700}>AUX</Label>
        <RKnob x={x} y={23.6} r={6.8} c="black" aria={`Deck ${c + 1} source`} value={0.15} min={0} max={1} def={0.15} disabled
          title={NA("deck source select (USB A / PH-CD / AUX / USB B): each channel plays its SUBMOTIF deck")} />
        <Label x={x} y={37.6} size={2.8} fill={INK} weight={700}>SOURCE</Label>
        <RMeter x={MTX[c]} peak={live(c) ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
        <RKnob x={x} y={54.6} r={6.8} aria={`Channel ${c + 1} level`} value={toPos(v("trim", c, 0), -24, 12)} min={0} max={1} def={0.5}
          format={(p) => dbFmt(toDb(p, -24, 12))} {...(live(c) ? { onChange: (p: number) => set("trim", c, toDb(p, -24, 12)) } : na)} />
        <Label x={x} y={70} size={2.8} fill={INK} weight={700}>LEVEL</Label>
        {eqKnobs(c)}
        {filterKnob(c)}
        <Label x={x - 8.4} y={98.2} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={x + 8.6} y={98.2} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={x} y={102.4} size={2.8} fill={INK} weight={700}>LP / HP</Label>
      </g>
    );
  };

  const sideCol = (c: number) => {
    const o = c === 0 ? 0 : RO;
    const d = dk(c), loopOn = !!d?.loop_active;
    return (
      <g key={`side${c}`} role="group" aria-label={`Deck ${c + 1} library and loop controls`}>
        <Label x={36.4 + o} y={6.9} size={2.5} fill={INK} weight={700}>SCROLL / LOAD</Label>
        <Encoder x={36.6 + o} y={17} r={5.2} aria={`Scroll / load (deck ${c + 1})`} text={tracks[sel]?.title ?? "library empty"} onStep={scroll} onPress={() => loadPress(c)} />
        <Label x={27.2 + o} y={31.6} size={2.5} fill={INK} weight={700}>BACK</Label>
        <Key x={21.4 + o} y={33.4} w={11.6} h={7.2} tint="#ff4b55" glow={0.72} lit={page !== "fx"} aria={`Back (${c + 1})`} note="BACK: previous screen; SHIFT + BACK: open the Library"
          onClick={() => { if (sh()) { used(); go("library"); } else { setPage("fx"); setPicking(null); } }} />
        <Label x={46.6 + o} y={31.6} size={2.5} fill={INK} weight={700}>LOAD PREP</Label>
        <Key x={40.8 + o} y={33.4} w={11.6} h={7.2} tint="#25e07a" glow={0.72} aria={`Load prep (${c + 1})`} note="LOAD PREP: add / remove the highlighted track in the Prepare crate; SHIFT: open the Library"
          onClick={loadPrep} />
        {/* loop controls */}
        <Label x={36.9 + o} y={119.1} size={2.5} fill={INK} weight={700}>LOOP ON/OFF</Label>
        <Key x={21.1 + o} y={121.4} w={31.5} h={9.5} tint="#ffa53a" lit={loopOn} glow={0.72} aria={`Deck ${c + 1} loop on/off`}
          note={`LOOP ON/OFF: ${frac(LOOPS[loopIdx[c]])}-beat autoloop on / off; SHIFT: RELOOP`} why={live(c) ? undefined : "channel not in use"} onClick={() => loopKey(c, 0)} />
        <Label x={36.9 + o} y={134.6} size={2.3} fill={DIM} weight={700}>RELOOP</Label>
        {[0, 1].map((k) => <g key={k}>
          <Label x={[27.1, 46.6][k] + o} y={139.6} size={2.5} fill={INK} weight={700}>{["x1/2", "x2"][k]}</Label>
          <Key x={[21.1, 40.6][k] + o} y={141.7} w={12} h={7.1} tint="#ffa53a" glow={0.72} lit={k === 0 && manIn[c] != null} aria={`Deck ${c + 1} ${["x1/2 (loop in)", "x2 (loop out)"][k]}`}
            note={k === 0 ? "x1/2: halve the loop size; SHIFT: LOOP IN" : "x2: double the loop size; SHIFT: LOOP OUT"} why={live(c) ? undefined : "channel not in use"} onClick={() => loopKey(c, k + 1)} />
          <Label x={[27.1, 46.6][k] + o} y={152.5} size={2.3} fill={DIM} weight={700}>{["LOOP IN", "LOOP OUT"][k]}</Label>
        </g>)}
      </g>
    );
  };

  const paddleEl = (c: number) => {
    const x = c === 0 ? 86.4 : M(86.4), p = paddle[c], ok = live(c), fxs = p > 0 ? soundsOn(c) : [], sounding = fxs.length > 0;
    const off = p === 1 ? -2.6 : p === 2 ? 2.6 : 0, on = "#3dff6e", dim = "#1c4d28";
    const keyDown = (e: React.KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === " " || e.key === "Enter") { e.preventDefault(); setPad(c, p === 1 ? 0 : 1); }
      if (e.key === "ArrowDown" && !e.repeat) { e.preventDefault(); setPad(c, p === 1 ? 0 : 2); }
    };
    return (
      <g key={`pdl${c}`} role="slider" aria-label={`Lock FX toggle deck ${c + 1}`} aria-valuetext={`${["centre (off)", "latched on", "momentary on"][p]}${sounding ? ` — ${fxs.join(" + ")} on` : ""}`} aria-disabled={!ok}
        tabIndex={ok ? 0 : -1} className={ok ? "" : "dead"} onKeyDown={ok ? keyDown : undefined}
        onKeyUp={ok ? (e) => { if (e.key === "ArrowDown" && p === 2) setPad(c, 0); } : undefined}>
        <title>{ok ? `LOCK FX toggle deck ${c + 1}: push away (upper half) to latch, pull and hold (lower half) for momentary — applies the selected effect to deck ${c + 1}` : NA("channel not in use")}</title>
        <rect x={x - 1.5} y={153.9} width={3} height={0.9} rx={0.3} fill={p === 1 ? on : dim} />
        <rect x={x - 10.85} y={159.8 + off} width={21.7} height={7.1} rx={1.4} fill="url(#r70-paddle)" stroke="#55595c" strokeWidth={0.4} />
        <rect x={x - 7.8} y={162.6 + off} width={15.6} height={1.5} rx={0.7} fill={sounding ? on : "#2c6b3a"} style={sounding ? { filter: `drop-shadow(0 0 1px ${on})` } : undefined} />
        <circle cx={x} cy={173.7} r={0.7} fill={p === 2 ? on : dim} />
        {ok && <>
          <rect x={x - 11} y={148} width={22} height={15.4} fill="transparent" style={{ cursor: "pointer" }} onClick={() => setPad(c, p === 1 ? 0 : 1)} />
          <rect x={x - 11} y={163.4} width={22} height={15.6} fill="transparent" style={{ cursor: "pointer" }}
            onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } setPad(c, p === 1 ? 0 : 2); }}
            onPointerUp={() => { if (paddle[c] === 2 || p !== 1) setPad(c, 0); }} onPointerCancel={() => setPad(c, 0)} />
        </>}
      </g>
    );
  };

  const Joystick = ({ x, y }: { x: number; y: number }) => {
    const dirs: { d: "up" | "down" | "left" | "right"; dx: number; dy: number }[] = [{ d: "up", dx: 0, dy: -1 }, { d: "down", dx: 0, dy: 1 }, { d: "left", dx: -1, dy: 0 }, { d: "right", dx: 1, dy: 0 }];
    return (
      <g role="group" aria-label="FX joystick">
        <circle cx={x + 0.3} cy={y + 0.6} r={4.3} fill="#000" opacity={0.35} />
        <circle cx={x} cy={y} r={4} fill="url(#r70-knurl)" stroke="#060607" strokeWidth={0.5} />
        <circle cx={x - 1.1} cy={y - 1.2} r={1.1} fill="#5b5c60" opacity={0.6} />
        {dirs.map(({ d, dx, dy }) => <g key={d} role="button" tabIndex={0} aria-label={`FX joystick ${d}`} style={{ cursor: "pointer" }} onClick={() => joy(d)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); joy(d); } }}>
          <title>{`Joystick ${d}: ${d === "left" || d === "right" ? "deck focus (menu: left = back)" : "beat division / decay of the focused deck (menu: highlight)"}`}</title>
          <rect x={x - 3.5 + dx * 4.4 - (dx ? 0 : 0)} y={y - 3.5 + dy * 4.4} width={7} height={7} fill="transparent" />
        </g>)}
      </g>
    );
  };

  const padLit = (c: number, k: number): { tint: string; lit?: boolean; off?: boolean; blink?: boolean; why?: string; note?: string } => {
    const d = dk(c), m = mode[c];
    if (MODE_NA[m]) return { tint: m === "sampler" ? "#b45cff" : "#ff3b3b", off: true, why: MODE_NA[m] };
    switch (m) {
      case "cue": { const h = hot(c)[k]; return h ? { tint: HOT[k], lit: true } : { tint: HOT[k], off: true }; }
      case "pitch": {
        const hs = hot(c), slot = pitchCue[c] ?? hs.findIndex(Boolean), s = PITCH[pitchRange[c]][k];
        if (slot < 0 || !hs[slot]) return { tint: "#6b7cff", off: true, note: "Pitch Play needs a hot cue (set one in HOT CUE mode)" };
        return { tint: s === 0 ? "#f4f8fa" : s > 0 ? "#6b7cff" : "#b26bff", lit: v("key_shift", c, 0) === s };
      }
      case "saved": {
        const lp = saved[c][k], on = !!lp && !!d?.loop_active && Math.abs(d.loop_start_s * sr(c) - lp.s) < sr(c) * 0.01;
        return lp ? { tint: SAVED[k], lit: on, blink: on } : { tint: SAVED[k], off: true, note: "Empty saved loop: press while a loop plays to save it here" };
      }
      case "roll": return { tint: "#45f0f0", lit: held?.c === c && held.k === k };
      case "transport": return { tint: "#3cf06a", lit: (k === 4 && !!d?.keylock) || (k === 5 && !!d?.sync) || (k === 7 && !!d?.playing) || (held?.c === c && held.k === k) };
      default: return { tint: "#444", off: true };
    }
  };

  const padSide = (c: number) => (
    <g key={`pads${c}`} role="group" aria-label={`Deck ${c + 1} pads, ${MODE_NAME[mode[c]]} mode`}>
      {MODE_KEYS.map((mk, i) => {
        const x = MODE_X[i] + (c === 0 ? 0 : PO), m = mode[c], prim = m === mk.a, sec = m === mk.b;
        return <g key={mk.name}>
          <Label x={x + 6.35} y={199.9} size={2.4} fill={INK} weight={700}>{mk.name}</Label>
          <Key x={x} y={202.1} w={12.7} h={12.5} tint={sec ? "#ff3030" : prim ? mk.led : mk.idle} lit={prim || sec} glow={0.75} aria={`Deck ${c + 1} pad mode ${mk.name}`}
            note={`${mk.name}${mk.b ? ` / ${MODE_NAME[mk.b]}` : ""}: press to ${mk.b ? "alternate (secondary mode lights red)" : "select"}`}
            onClick={live(c) ? () => pickMode(c, i) : undefined} why={live(c) ? undefined : "channel not in use"} />
        </g>;
      })}
      {PAD_X.map((px, i) => [0, 1].map((r) => {
        const k = r * 4 + i, st = padLit(c, k);
        return <Key key={`${i}${r}`} x={px + (c === 0 ? 0 : PO)} y={[219.5, 245.1][r]} w={22.2} h={22} rx={1.4} tint={st.tint} lit={st.lit} off={st.off} blink={st.blink}
          glow={daytime ? 0.75 : 0.5} aria={`Deck ${c + 1} pad ${k + 1}: ${padLabel(c, k)}`} why={live(c) ? st.why : "channel not in use"}
          note={st.note ?? `${MODE_NAME[mode[c]]}: ${padLabel(c, k)}`} onDown={() => padDown(c, k)} onUp={() => padUp(c, k)} />;
      }))}
      <Label x={36.8 + (c === 0 ? 0 : RO)} y={179.6} size={2.4} fill={INK} weight={700}>◂ PARAMETER ▸</Label>
      {[0, 1].map((k) => {
        const m = mode[c], pn = paramNote(m), why = !live(c) ? "channel not in use" : MODE_NA[m];
        return <Key key={k} x={[20.9, 40.6][k] + (c === 0 ? 0 : RO)} y={182.2} w={12.2} h={7} tint="#eef2ff" glow={0.7}
          aria={`Deck ${c + 1} parameter ${k === 0 ? "left" : "right"}`} why={why}
          note={pn ?? `PARAMETER ${k === 0 ? "◀" : "▶"} (${MODE_NAME[m]}${m === "pitch" ? ` · range ${PITCH_RANGE[pitchRange[c]]}` : ""}; SHIFT for the second function)`}
          onClick={pn ? undefined : () => param(c, k === 0 ? -1 : 1)} />;
      })}
    </g>
  );

  const split = v("output_mode", 0, 0) === 3;
  const xfIdx = Math.max(0, XF_IDX.indexOf(v("xf_curve", 0, 0))), chIdx = Math.max(0, CH_IDX.indexOf(v("fader_curve", 0, 0)));
  const xp = v("xf_pos", 0, 0);

  // ---- display pages (monochrome OLED) ----
  const S = { lab: { color: "#9aa3a8" }, inv: { background: "#eef3f5", color: "#050608" } };
  const meter = (x: number, l: string) => <div style={{ display: "flex", alignItems: "center", gap: 0.6, flex: 1 }}>
    <span style={{ fontSize: 2.3 }}>{l}</span>
    <div style={{ flex: 1, height: 1.5, border: "0.25px solid #c9d0d3", position: "relative" }}><div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${x * 100}%`, background: "#eef3f5" }} /></div>
  </div>;
  const bpmCell = (c: number) => <span style={{ padding: "0 0.6px", border: `0.3px solid ${focus === c ? "#eef3f5" : "transparent"}`, fontWeight: 800 }}>
    {focus === c && c === 0 ? "▸" : ""}{fxBpm(c) ? fxBpm(c).toFixed(1) : "---"}{fxd[c].bpm ? "*" : ""}{focus === c && c === 1 ? "◂" : ""}</span>;
  const secLabel = (c: number) => { const ty = effOf(c); return ty === 14 ? "LENGTH" : "DEPTH"; };
  const divCell = (c: number) => { const ty = effOf(c); return ty === 4 || ty === 5 ? `DEC ${Math.round(fxd[c].decay * 100)}` : ty === 13 ? `${fxd[c].decay * 2 - 1 > 0 ? "+" : ""}${Math.round((fxd[c].decay * 2 - 1) * 100)}%` : ty === 14 ? "—" : divText(c); };
  const fxPage = () => (
    <>
      {!soft ? <div style={{ textAlign: "center", fontWeight: 800, fontSize: 3.1, letterSpacing: 0.2 }}>{flexSel >= 0 ? FLEX[flexSel].name : "FLEX FX"}</div>
        : <div style={{ display: "flex", gap: 1.2 }}>{[0, 1].map((b) => <div key={b} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.15, fontSize: 2.3, textAlign: b ? "right" : "left" }}>
          {softTypes[b].map((ty, s) => { const pk = picking?.b === b && picking.s === s; return <span key={s} style={{ whiteSpace: "nowrap", overflow: "hidden", padding: "0 0.4px", ...(softSel[b].includes(s) ? S.inv : {}), ...(pk ? { textDecoration: "underline" } : {}) }}>{pk ? "▸" : ""}{FX_NAMES[ty]}</span>; })}
        </div>)}</div>}
      <div style={{ display: "flex", gap: 2 }}>{meter(fxd[0].depth, secLabel(0))}{meter(fxd[1].depth, secLabel(1))}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 2.6 }}><b>{divCell(0)}</b><span style={{ ...S.lab, fontSize: 2.3 }}>BEATS</span><b>{divCell(1)}</b></div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 2.6 }}>{bpmCell(0)}<span style={{ ...S.lab, fontSize: 2.3 }}>BPM</span>{bpmCell(1)}</div>
    </>
  );
  const flexPage = () => {
    const rows = flexRows();
    return (
      <>
        <div style={{ textAlign: "center", fontWeight: 800, fontSize: 3 }}>{FLEX[flexParam.fx].name}</div>
        {rows.map((r, i) => <div key={r.l} style={{ display: "flex", justifyContent: "space-between", fontSize: 2.5, padding: "0 0.5px", ...(flexParam.row === i ? S.inv : {}) }}>
          <span>{r.l}</span><span>{r.na ? "N/A" : r.val?.()}</span></div>)}
        <div style={{ ...S.lab, fontSize: 2.3, marginTop: "auto" }}>{Date.now() - saved1 < 1500 ? "SAVED" : "◂ BACK · KNOB: EDIT / SAVE"}</div>
      </>
    );
  };
  const menuPage = () => {
    const from = Math.max(0, Math.min(menu.sel - 2, menuRows.length - 4));
    return (
      <>
        <div style={{ textAlign: "center", fontWeight: 800, fontSize: 2.8 }}>{menu.pg < 0 ? "MAIN MENU" : MENU[menu.pg].l}</div>
        {menuRows.slice(from, from + 4).map((r, i) => <div key={r.l} style={{ display: "flex", justifyContent: "space-between", fontSize: 2.4, padding: "0 0.5px", whiteSpace: "nowrap", ...(menu.sel === from + i ? S.inv : {}) }}>
          <span>{r.l}</span><span>{menu.pg < 0 ? "" : r.na ? "N/A" : r.val?.() ?? ""}</span></div>)}
        {menu.pg >= 0 && Date.now() - saved1 < 1500 && <div style={{ ...S.lab, fontSize: 2.3 }}>SAVED</div>}
      </>
    );
  };
  const browsePage = () => {
    const tk = tracks[sel];
    return (
      <>
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 2.6 }}><span>BROWSE</span><span style={S.lab}>{tracks.length ? `${sel + 1}/${tracks.length}` : ""}</span></div>
        <div style={{ ...S.inv, padding: "0 0.5px", fontWeight: 800, fontSize: 2.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tk?.title ?? "No tracks"}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.3 }}><span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "65%" }}>{tk?.artist ?? ""}</span><span>{tk?.bpm ? tk.bpm.toFixed(1) : ""} {tk?.camelot ?? ""}</span></div>
        <div style={{ ...S.lab, fontSize: 2.3 }}>{tracks[sel + 1]?.title ?? ""}</div>
      </>
    );
  };

  const fxKeyX = [78.2, 97.9, 117.5, 156.6, 175.8, 195.5];

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {/* ---- MIC 1 column (left) ---- */}
        <Label x={21.3} y={55} size={2.8} fill={INK} weight={800}>MIC</Label>
        <Dead x={35} y={56.9} aria="Mic 1 level" why="microphone input" />
        <Label x={35} y={71} size={2.7} fill={INK} weight={700}>LEVEL</Label>
        <Dead x={35} y={84.9} r={6.4} c="grey" aria="Mic 1 tone" why="microphone input" />
        <Label x={27.4} y={94} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={42.8} y={94} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={35} y={98} size={2.7} fill={INK} weight={700}>TONE</Label>
        <Label x={27.2} y={100.7} size={2.5} fill={INK} weight={700}>ON</Label>
        <Key x={21.2} y={102.6} w={12} h={6.9} tint="#2ef07a" aria="Mic 1 on / duck" why="microphone input" />
        <Label x={46.6} y={100.7} size={2.5} fill={INK} weight={700}>ECHO</Label>
        <Key x={40.6} y={102.6} w={12} h={6.9} tint="#8aa2ff" aria="Mic 1 echo" why="microphone input" />

        {/* ---- SESSION column (right) ---- */}
        <Label x={260.6} y={55} size={2.7} fill={INK} weight={800} anchor="start">SESSION</Label>
        <Dead x={M(35)} y={56.9} r={6.4} c="grey" aria="Session in level" why="session line input" />
        <Label x={M(35)} y={71} size={2.7} fill={INK} weight={700}>IN</Label>
        <Dead x={M(35)} y={84.9} r={6.4} c="grey" aria="Session out level" why="session line output (record out)" />
        <Label x={M(35)} y={98} size={2.7} fill={INK} weight={700}>OUT</Label>
        <Label x={259.4} y={100.7} size={2.5} fill={INK} weight={700}>CUE</Label>
        <Key x={253.4} y={102.6} w={12} h={6.9} tint="#ff9f3a" aria="Session in cue" why="session line input" />

        {sideCol(0)}{sideCol(1)}
        {deck(0)}{deck(1)}

        {/* ---- MIX ---- */}
        <Label x={142.5} y={6.9} size={2.9} fill={INK} weight={800}>MIX</Label>
        <RMeter x={129.3} peak={t?.master_peak?.[0] ?? 0} label="Main level left" />
        <RMeter x={155.7} peak={t?.master_peak?.[1] ?? 0} label="Main level right" />
        <RKnob x={142.5} y={22.8} r={6.6} c="grey" aria="Main level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Label x={142.5} y={37.6} size={2.8} fill={INK} weight={700}>MAIN</Label>
        <RKnob x={142.5} y={55.2} r={6.6} c="grey" aria="Booth level" value={v("booth_db", 0, 0)} min={-60} max={6} def={0}
          title={`Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`} format={dbFmt} onChange={(x) => set("booth_db", 0, x)} />
        <Label x={142.5} y={70} size={2.8} fill={INK} weight={700}>BOOTH</Label>

        {/* ---- display ---- */}
        <SScreen x={123.4} y={79.2} w={38.4} h={24.6}>
          <div role="status" aria-label="Display" style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: "0.9px 1.2px", background: "#030405", color: "#eef3f5", fontFamily: FONT,
            fontSize: 2.5, lineHeight: 1.2, display: "flex", flexDirection: "column", gap: 0.9 }}>
            {page === "fx" ? fxPage() : page === "flexparam" ? flexPage() : page === "menu" ? menuPage() : browsePage()}
          </div>
        </SScreen>

        {/* ---- effects ---- */}
        <g role="group" aria-label="Effects">
          {FLEX.map((fxn, i) => {
            const soft_ = soft, b = i < 3 ? 0 : 1, s = i % 3;
            const name = soft_ ? FX_NAMES[softTypes[b][s]] : fxn.name;
            const lit = soft_ ? softSel[b].includes(s) : flexSel === i, blink = soft_ && picking?.b === b && picking.s === s;
            return <g key={i}>
              <Label x={fxKeyX[i] + 6.3} y={118.7} size={2.4} fill={INK} weight={700}>{fxn.name}</Label>
              <Key x={fxKeyX[i]} y={120.4} w={12.6} h={7.4} tint={soft_ ? "#ffb43c" : "#8fb0ff"} lit={lit} blink={blink} glow={0.72} aria={`FX ${i + 1}: ${name}`}
                note={soft_ ? `Software FX bank ${b ? "B (deck 2)" : "A (deck 1)"}: ${name} — press to select; SHIFT + press, turn the parameter knob, press it to choose the effect`
                  : `Flex FX ${fxn.name}: press to select for the LOCK FX toggles${i === 2 || i === 5 ? "" : "; SHIFT + press: secondary parameters"}`} onClick={() => fxKey(i)} />
            </g>;
          })}
          <Label x={142.5} y={118.7} size={2.4} fill={INK} weight={700}>FLEX FX</Label>
          <Key x={136.8} y={119.9} w={11.4} h={12.6} tint={soft ? "#ffae2e" : "#4f7dff"} lit glow={0.6} aria={`FX mode: ${soft ? "software effects" : "Flex FX"}`}
            note="FX MODE: Flex FX (blue) / software effects (amber)" onClick={toggleMode} />
          <Label x={142.5} y={136} size={2.3} fill={DIM} weight={700}>SOFTWARE FX</Label>
          <Label x={86.4} y={144.4} size={2.5} fill={INK} weight={700}>LOCK FX</Label><Label x={M(86.4)} y={144.4} size={2.5} fill={INK} weight={700}>LOCK FX</Label>
          {paddleEl(0)}{paddleEl(1)}
          <Label x={86.4} y={185} size={2.5} fill={INK} weight={700}>ON</Label><Label x={M(86.4)} y={185} size={2.5} fill={INK} weight={700}>ON</Label>
          <Encoder x={128.5} y={148.4} r={5.4} aria="FX parameter" text={page === "menu" ? "menu" : picking ? FX_NAMES[softTypes[picking.b][picking.s]] : `deck ${focus + 1} FX tempo ${(fxBpm(focus) || 0).toFixed(1)} BPM`}
            onStep={paramTurn} onPress={paramPress} />
          <Label x={128.5} y={161} size={2.5} fill={INK} weight={700}>TIME</Label>
          <Joystick x={156.5} y={148.6} />
          <Label x={156.5} y={161} size={2.5} fill={INK} weight={700}>BEAT</Label>
          {[0, 1].map((c) => <g key={c}>
            <RKnob x={[125.2, 159.8][c]} y={177.5} r={6.9} c="blue" halo aria={`Deck ${c + 1} FX depth`} value={fxd[c].depth} min={0} max={1} def={0.5}
              format={(y) => (effOf(c) === 14 ? `length ${frac(2 ** Math.round(-2 + y * 6))} beat` : `${Math.round(y * 100)}% wet`)} onChange={(y) => fxUpd(c, { depth: y })} />
            <Label x={[125.2, 159.8][c]} y={191.3} size={2.5} fill={INK} weight={700}>DEPTH</Label>
          </g>)}
        </g>

        {/* ---- pads ---- */}
        {padSide(0)}{padSide(1)}
        <Label x={142.5} y={222} size={2.4} fill={INK} weight={700}>TAP</Label>
        <Key x={136.6} y={224.2} w={11.8} h={12.5} tint="#eef2f4" glow={0.7} lit={fxd[focus].bpm > 0} aria="Tap" note="TAP: tap the focused deck's FX tempo; hold 3 s: back to AUTO; SHIFT + TAP: main menu"
          onDown={tapDown} onUp={tapUp} />
        <Label x={142.5} y={248} size={2.4} fill={INK} weight={700}>SHIFT ↑</Label>
        <Key x={136.6} y={250.2} w={11.8} h={12.4} tint="#eef2f4" glow={0.7} lit={shift} aria="Shift" note="SHIFT: press, then the next control uses its second function (or hold the computer's Shift key)"
          onClick={() => setShift((s) => !s)} />

        {/* ---- instant doubles, sampler, cue section ---- */}
        {[0, 1].map((c) => <Key key={c} x={[118.8, M(131.6)][c]} y={282} w={12.8} h={7.5} tint="#2ef07a" glow={0.6}
          lit={idblMode === 1 ? !!dk(c)?.sync : idblMode === 2 ? !!muted[c] : false} blink={idblMode === 2 && !!muted[c]}
          aria={`Deck ${c + 1} instant doubles`} why={live(c) ? undefined : "channel not in use"}
          note={idblMode === 0 ? `INSTANT DOUBLES: load deck ${c + 1}'s track to deck ${2 - c} at the same position` : idblMode === 1 ? "SYNC mode: sync on; SHIFT: sync off" : "SILENT CUE mode: mute the deck (unmutes when a hot cue plays); SHIFT: unmute"}
          onClick={() => idbl(c)} />)}
        <Label x={142.5} y={284.7} size={2.3} fill={INK} weight={700}>INSTANT</Label><Label x={142.5} y={288.9} size={2.3} fill={INK} weight={700}>DOUBLES</Label>
        <Dead x={29.2} y={287.5} r={6.6} c="black" halo aria="Sampler level" why="the software sampler (not built)" />
        <Label x={29.2} y={301.6} size={2.4} fill={INK} weight={700}>SAMPLER</Label><Label x={29.2} y={305.4} size={2.4} fill={INK} weight={700}>LEVEL</Label>
        <Label x={243.8} y={277.8} size={2.4} fill={INK} weight={700}>DECK 1</Label><Label x={263.8} y={277.8} size={2.4} fill={INK} weight={700}>DECK 2</Label>
        <g role="slider" aria-label="Cue select" aria-valuemin={0} aria-valuemax={2} aria-valuenow={cuePos} aria-valuetext={["deck 1", "both decks", "deck 2"][cuePos]} tabIndex={0} style={{ cursor: "pointer" }}
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setCue(Math.max(0, cuePos - 1)); } if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setCue(Math.min(2, cuePos + 1)); } }}>
          <title>{`CUE slider: ${["deck 1", "both decks", "deck 2"][cuePos]} to the cue channel`}</title>
          {[0, 1, 2].map((p) => <rect key={p} x={240 + p * 9} y={281} width={9} height={13} fill="transparent" onClick={() => setCue(p)} />)}
          <g transform={`translate(${243.8 + cuePos * 10 - 2.8} 282.6)`} style={{ pointerEvents: "none" }}>
            <rect width={5.6} height={9.8} rx={1} fill="url(#r70-xcap)" stroke="#050506" strokeWidth={0.5} />
            <path d="M2.8 1.6v6.6" stroke="#f4f5f5" strokeWidth={0.9} strokeLinecap="round" />
          </g>
        </g>
        <RKnob x={259.7} y={311.5} r={6.6} c="black" halo aria="Cue mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
          format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MAIN" : `${Math.round(x * 100)}% main`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Label x={251.6} y={321.2} size={2.3} fill={DIM} weight={700}>CUE</Label><Label x={268.2} y={321.2} size={2.3} fill={DIM} weight={700}>MAIN</Label>
        <Label x={259.7} y={324.6} size={2.5} fill={INK} weight={700}>CUE MIX</Label>
        <RKnob x={259.7} y={337.8} r={6.6} c="black" halo aria="Cue level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        <Label x={259.7} y={352} size={2.5} fill={INK} weight={700}>CUE</Label><Label x={259.7} y={355.8} size={2.5} fill={INK} weight={700}>LEVEL</Label>

        {/* ---- faders and crossfader ---- */}
        {[0, 1].map((c) => (
          <SFader key={c} x={FADX[c] - 1.4} y={299.5} w={2.8} h={40} tickSide="none" aria={`Fader ${c + 1}${rev[c] ? " (reversed)" : ""}`}
            value={phys(c)} min={0} max={1} def={rev[c] ? 0 : 1} capw={24.4} caph={10.4} capFill="url(#r70-fcap)" capLine="#f2f4f5" slotFill="#060607"
            format={() => `${Math.round(v("fader", c, 1) * 100)}%`} onChange={live(c) ? (p) => setPhys(c, p) : undefined} />
        ))}
        <text x={142.8} y={354} fontSize={3.4} fontWeight={800} fontStyle="italic" fill="#eef1f2" textAnchor="middle" style={{ pointerEvents: "none", userSelect: "none" }}>MAG FOUR <tspan fill="#2aa6e0">X3</tspan></text>
        <Label x={142.8} y={358.6} size={2.3} fill="#9aa2a6" weight={600}>TENSION ADJUSTABLE</Label>
        <SFader x={122.5} y={383} w={40} h={2.6} horizontal tickSide="none" capw={6.2} caph={21.6} aria={`Crossfader position${xfRev ? " (reversed)" : ""}`}
          value={xp} min={-1} max={1} def={0} centerDetent capFill="url(#r70-xcap)" capLine="#f4f5f5" slotFill="#060607"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `left ${Math.round(-y * 100)}%` : `right ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />
        <text x={61.4} y={387.4} fontSize={4.6} fontWeight={700} fill="#e6e9eb" textAnchor="middle" textLength={20} lengthAdjust="spacingAndGlyphs"
          style={{ pointerEvents: "none", userSelect: "none" }}>SEVENTY</text>

        {/* ---- front panel control band ---- */}
        <g role="group" aria-label="Front panel">
          <Label x={fx(346)} y={fy(411) + 1} size={2.7} fill={INK} weight={700}>MIC 2</Label>
          <Label x={fx(271)} y={fy(466) + 1} size={2.6} fill={INK} weight={700}>MIC ON</Label>
          <g role="switch" aria-label="Mic 2 on" aria-checked={false} aria-disabled className="dead"><title>{NA("microphone input")}</title>
            <circle cx={fx(268)} cy={fy(512)} r={1.6} fill="#1a1b1d" stroke="#6b6f72" strokeWidth={0.3} /><rect x={fx(268) - 0.6} y={fy(512) - 3.6} width={1.2} height={3.6} rx={0.6} fill="#c9cdcf" /></g>
          <Label x={fx(421)} y={fy(431) + 1} size={2.6} fill={INK} weight={700}>LEVEL</Label>
          <Dead x={fx(420)} y={fy(487)} r={6.6} c="front" aria="Mic 2 level" why="microphone input" />
          <Dead x={fx(420)} y={fy(600)} r={6.6} c="front" aria="Mic 2 tone" why="microphone input" />
          <Label x={fx(387)} y={fy(642) + 1} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={fx(456)} y={fy(642) + 1} size={2.3} fill={DIM} weight={700}>HI</Label>
          <Label x={fx(421)} y={fy(664) + 1} size={2.6} fill={INK} weight={700}>TONE</Label>
          <Dead x={fx(270)} y={fy(600)} r={6.6} c="blue" aria="Mic 1 echo amount" why="microphone input" />
          <Label x={fx(270)} y={fy(664) + 1} size={2.6} fill={INK} weight={700}>MIC 1 ECHO</Label>
          <Label x={fx(752)} y={fy(343) + 1} size={2.6} fill={INK} weight={700}>TENSION</Label>
          <Label x={fx(718)} y={fy(374) + 1} size={2.6} fill={INK} weight={700}>−</Label><Label x={fx(786)} y={fy(374) + 1} size={2.6} fill={INK} weight={700}>+</Label>
          <g role="slider" aria-label="Crossfader tension" aria-disabled className="dead"><title>{NA("mechanical crossfader tension (physical feel only)")}</title>
            <circle cx={fx(752)} cy={fy(380)} r={3.2} fill="url(#r70-fgrey)" stroke="#2a2c2e" strokeWidth={0.4} /><path d={`M${fx(752)} ${fy(380) - 2.4}v4.8`} stroke="#3a3c3e" strokeWidth={0.6} /></g>
          {(["DECK 1", "CROSSFADER", "DECK 2"] as const).map((l, i) => {
            const x = [fx(582), fx(752), fx(918)][i], xf = i === 1, c = i === 0 ? 0 : 1;
            const idx = xf ? xfIdx : chIdx, names = xf ? XF_NAMES : CH_NAMES;
            return (
              <g key={l}>
                <Label x={x} y={fy(431) + 1} size={2.7} fill={INK} weight={700}>{l}</Label>
                <RKnob x={x} y={fy(487)} r={6.8} c="front" aria={xf ? "Crossfader contour" : `Deck ${c + 1} fader contour`} value={idx} min={0} max={2} def={1}
                  format={(y) => names[Math.round(y)]}
                  title={xf ? undefined : `Channel fader contour: ${names[idx]} — SUBMOTIF applies one channel-fader curve to both decks`}
                  onChange={(y) => (xf ? set("xf_curve", 0, XF_IDX[Math.round(y)]) : set("fader_curve", 0, CH_IDX[Math.round(y)]))} />
                <Label x={x - 7.2} y={fy(535) + 1} size={2.4} fill={INK} weight={700}>SLOW</Label><Label x={x + 7.4} y={fy(535) + 1} size={2.4} fill={INK} weight={700}>FAST</Label>
                <Label x={x + 1} y={fy(606) + 1} size={2.6} fill={INK} weight={700}>REVERSE</Label>
                <Label x={x - 6.8} y={fy(631) + 1} size={2.3} fill={INK} weight={700}>OFF</Label><Label x={x + 7.6} y={fy(631) + 1} size={2.3} fill={INK} weight={700}>ON</Label>
                {xf
                  ? <Slide x={x + 0.6} y={fy(631)} on={xfRev} aria="Crossfader reverse" title={`Crossfader reverse (swaps the crossfader sides of deck 1 and deck 2): ${xfRev ? "ON" : "OFF"}`}
                    onToggle={() => { set("xf_assign", 0, xfRev ? 1 : 2); set("xf_assign", 1, xfRev ? 2 : 1); }} />
                  : <Slide x={x + 0.6} y={fy(631)} on={rev[c]} aria={`Deck ${c + 1} fader reverse`} onToggle={live(c) ? () => toggleRev(c) : undefined}
                    title={live(c) ? `Deck ${c + 1} fader reverse: ${rev[c] ? "ON" : "OFF"}` : NA("channel not in use")} />}
              </g>
            );
          })}
          <Label x={fx(752)} y={fy(568) + 1} size={2.6} fill={INK} weight={700}>CONTOUR CONTROLS</Label>
          <Label x={fx(1048)} y={fy(496) + 1} size={2.6} fill={INK} weight={700}>SPLIT CUE</Label>
          <Slide x={fx(1046)} y={fy(521)} on={split} aria="Split cue" onToggle={() => set("output_mode", 0, split ? 0 : 3)}
            title={`Split cue (cue mono left, program mono right): ${split ? "ON" : "OFF"}`} />
          <Label x={fx(1240)} y={fy(582) + 1} size={2.6} fill={INK} weight={700}>HEADPHONES</Label>
        </g>
      </g>
    </Unit>
  );
}
