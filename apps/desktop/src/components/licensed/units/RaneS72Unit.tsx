// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale replica of the SEVENTY-TWO MKII two-channel
// battle mixer: top panel 285 × 414 mm (width from the spec sheet, 11.2" / 285 mm; depth measured on the official
// top-down product render, 638 × 927 px panel ⇒ 2.2386 px/mm), with the front panel's control band (contour
// knobs, reverse / deck-swap switches, MIC 2, headphones) drawn underneath at the same scale from the official front
// render (1334 px = 285 mm). Layout follows the original SEVENTY-TWO user guide's top/front panel descriptions.
// Bound to the engine: deck LEVEL (trim), HIGH / MID / LOW (active EQ profile), LP/HP (one-knob FILTER colour FX),
// CUE, channel faders with per-deck REVERSE and DECK SWAP, crossfader with CROSSFADER contour (curve) and REVERSE
// (swaps the crossfader A/B assignment), DECK 1 / 2 contour (the engine's single channel-fader curve), meters, MAIN,
// CUE LEVEL, CUE MIX and SPLIT CUE. The touch screen shows live SUBMOTIF mixer state only. Pads, pad modes, FX,
// paddles, Touch FX, sampler, library browsing, mic, session I/O and booth are drawn but disabled with the reason.
// The crossfader on this mixer always acts on both channels (no THRU), so a channel left on THRU is put on its side.
// No manufacturer logos or wordmarks are reproduced; the model name is plain text.
import { ComponentProps, useEffect, useState } from "react";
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
function Key({ x, y, w, h, tint, lit, aria, onClick, why, rx = 1.2 }: { x: number; y: number; w: number; h: number; tint: string; lit?: boolean; aria: string; onClick?: () => void; why?: string; rx?: number }) {
  return <SPush x={x} y={y} w={w} h={h} rx={rx} label="" aria={aria} lit={lit} color={tint} fill={mix(tint, 0.5)} ring={mix(tint, 0.62)} ringWidth={0.5}
    {...(onClick && !why ? { onClick } : { disabled: true, title: NA(why ?? "") })} />;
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
const MODES: [string, string, string][] = [["CUE", "PITCH PLAY", "#e9f2f4"], ["AUTO LOOP", "MAN LOOP", "#5ef08f"], ["ROLL", "PAD FX", "#62e3f8"],
  ["SAMPLER", "FADER FX", "#ff8f90"], ["SLICER", "TRANSPORT", "#fff6a6"]];
const PADS = ["#8eeefe", "#f0f6f9", "#9fb3ff", "#ff9fe4", "#9ab1ff", "#ffa2e3", "#8eeefe", "#ff9da0"];
const MODE_X = [26.8, 50, 73, 96, 119], PAD_X = [31.2, 59.1, 86.7, 114.4];

export function RaneS72Unit({ n, v, set, t, profile }: MixerProps) {
  const [rev, setRev] = useState([false, false]);  // DECK 1 / 2 fader REVERSE (fader polarity)
  const [swap, setSwap] = useState(false);          // DECK SWAP: left fader drives deck 2, right fader deck 1
  const live = (c: number) => c < n;
  const na = { disabled: true, title: NA("channel not in use") };

  // The crossfader always acts on both channels on this mixer: put a channel left on THRU on its side.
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
          title={NA("deck source select (USB A / PH-CD / AUX / USB B); each deck's input is set on the deck")} />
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
    const x = c === 0 ? 91.8 : M(91.8), why = "software effects (Serato DJ Pro) and Flex FX";
    return (
      <g key={`fx${c}`} role="group" aria-label={`Effects bank ${c === 0 ? "A" : "B"} (not available)`}>
        <Label x={x} y={13.6} size={2.5} fill={INK} weight={700}>BACK</Label>
        <Key x={x - 6.3} y={15.4} w={12.5} h={6.7} tint="#dfeaff" aria={`Back ${c + 1}`} why="library browsing (Serato DJ Pro)" />
        <Label x={x} y={28.2} size={2.5} fill={INK} weight={700}>LOAD</Label>
        <RKnob x={x} y={36.6} r={5.9} c="none" aria={`Load / scroll ${c + 1}`} value={0.5} min={0} max={1} def={0.5} disabled title={NA("library browsing and track load from the mixer")} />
        <Label x={x} y={46.6} size={2.5} fill={INK} weight={700}>SCROLL</Label>
        <RKnob x={x} y={61.6} r={5.9} c="none" aria={`FX bank ${c === 0 ? "A" : "B"} parameter`} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />
        <Label x={x} y={71.6} size={2.5} fill={INK} weight={700}>BANK {c === 0 ? "A" : "B"}</Label>
        {(["FX 1", "FX 2", "FX 3"] as const).map((l, i) => <g key={l}>
          <Key x={x - 6.3} y={[76.2, 88, 99.8][i]} w={12.5} h={6.9} tint="#ffb43c" aria={`${l} bank ${c === 0 ? "A" : "B"}`} why={why} />
          <Label x={x} y={[86.1, 97.9, 109.8][i]} size={2.5} fill={INK} weight={700}>{l}</Label>
        </g>)}
        <Key x={x - 6.3} y={112.1} w={12.5} h={7.2} tint="#7cc4ff" aria={`Flex FX ${c + 1}`} why="internal Flex FX" />
        <Label x={x} y={122.6} size={2.5} fill={INK} weight={700}>FLEX FX</Label>
        <Dead x={x} y={137.6} r={6.6} c="blue" aria={`Flex FX depth ${c + 1}`} why="internal Flex FX" />
        <Label x={x} y={150.9} size={2.5} fill={INK} weight={700}>DEPTH</Label>
      </g>
    );
  };

  const paddle = (c: number) => {
    const x = c === 0 ? 104.7 : M(104.7);
    return (
      <g key={`pdl${c}`} role="button" aria-label={`Effects paddle ${c + 1}`} aria-disabled tabIndex={-1} className="dead" style={{ cursor: "not-allowed" }}>
        <title>{NA("effect paddles (software / Flex FX)")}</title>
        <rect x={x - 6} y={164.1} width={12} height={19.2} fill="transparent" />
        <rect x={x - 1.3} y={164.7} width={2.6} height={0.9} rx={0.3} fill="#1f5c2c" />
        <rect x={x - 10.4} y={169.7} width={20.8} height={7.7} rx={1.6} fill="url(#r72-paddle)" stroke="#55595c" strokeWidth={0.4} />
        <rect x={x - 7.6} y={172.8} width={15.2} height={1.5} rx={0.7} fill="#2c6b3a" />
        <rect x={x - 0.9} y={183.6} width={1.8} height={1.1} rx={0.5} fill="#1f5c2c" />
      </g>
    );
  };

  const padSide = (c: number) => (
    <g key={`pads${c}`} role="group" aria-label={`Deck ${c + 1} pads (not available)`}>
      {MODES.map(([top, bot, tint], i) => {
        const x = c === 0 ? MODE_X[i] : MODE_X[i] + 139.2;
        return <g key={top}>
          <Label x={x} y={200.2} size={2.4} fill={INK} weight={700}>{top}</Label>
          <Label x={x - 9.7} y={208.1} size={2.4} fill="#ffffff" weight={800}>{i + 1}↑</Label>
          <Key x={x - 6.25} y={201.2} w={12.5} h={11.6} tint={tint} aria={`Deck ${c + 1} pad mode ${top} / ${bot}`} why="pad modes (Serato DJ Pro)" />
          <Label x={x} y={216.5} size={2.3} fill={DIM} weight={700}>{bot}</Label>
        </g>;
      })}
      {PAD_X.map((px, i) => [0, 1].map((r) => {
        const x = c === 0 ? px : M(PAD_X[3 - i]), k = r * 4 + i;
        return <Key key={`${i}${r}`} x={x - 10.75} y={[218, 244.4][r] - 0.1} w={21.5} h={21.5} rx={1.4} tint={PADS[k]} aria={`Deck ${c + 1} pad ${k + 1}`} why="performance pads (Serato DJ Pro pad modes)" />;
      }))}
      <Label x={c === 0 ? 38.7 : M(38.7)} y={279.3} size={2.4} fill={INK} weight={700}>◂ PARAMETER ▸</Label>
      {[0, 1].map((k) => <Key key={k} x={(c === 0 ? [20.6, 44.6] : [M(32.8), M(56.7)])[k]} y={281.4} w={12.2} h={7.2} tint="#e7efff"
        aria={`Deck ${c + 1} parameter ${k === 0 ? "left" : "right"}`} why="pad-mode parameters (Serato DJ Pro)" />)}
    </g>
  );

  const split = v("output_mode", 0, 0) === 3;
  const xfIdx = Math.max(0, XF_IDX.indexOf(v("xf_curve", 0, 0))), chIdx = Math.max(0, CH_IDX.indexOf(v("fader_curve", 0, 0)));
  const pk = (c: number) => (live(c) ? t?.decks?.[c]?.peak ?? 0 : 0);
  const bar = (p: number) => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(p, 1e-6)) + 48) / 48));
  const xp = v("xf_pos", 0, 0);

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
        <Dead x={26.5} y={99.9} c="grey" aria="Session in level" why="session in / out (external line I/O)" />
        <Label x={26.5} y={113.6} size={2.6} fill={INK} weight={700}>SESSION IN</Label>
        <Key x={20.6} y={116} w={12.3} h={7.4} tint="#ffad45" aria="Session in cue" why="session in / out (external line I/O)" />
        <Label x={35} y={121} size={2.5} fill={INK} anchor="start" weight={700}>CUE</Label>
        <Dead x={26.7} y={140.1} aria="Sampler level" why="software sampler (Serato DJ Pro)" />
        <Label x={26.7} y={154.7} size={2.6} fill={INK} weight={700}>SAMPLER LEVEL</Label>
        <RMeter x={38.6} y0={143.1} peak={0} label="Sampler level (not available)" />
        <Dead x={26.7} y={166.9} r={7.1} c="blue" aria="Sampler LP/HP" why="software sampler (Serato DJ Pro)" />
        <Label x={20.2} y={176.2} size={2.3} fill={DIM} weight={700}>LOW</Label><Label x={33.4} y={176.2} size={2.3} fill={DIM} weight={700}>HI</Label>
        <Label x={26.7} y={181} size={2.7} fill={INK} weight={700}>LP / HP</Label>
        <Key x={20.6} y={183} w={12.3} h={7.4} tint="#7cbcff" aria="Sampler effects" why="software sampler (Serato DJ Pro)" />
        <Label x={26.7} y={194.4} size={2.4} fill={INK} weight={700}>EFFECTS</Label>

        {/* ---- decks, FX banks, screen, paddles ---- */}
        {deck(0)}{deck(1)}
        {fxCol(0)}{fxCol(1)}
        <g role="group" aria-label="Touch screen">
          <Label x={130.2} y={26.6} size={2.3} fill={INK} weight={700}>MENU ↑</Label>
          <Key x={123.7} y={28.4} w={13} h={7.1} tint="#e6efff" aria="View / menu" why="touchscreen library and menus (Serato DJ Pro)" />
          <Label x={130.2} y={39.1} size={2.3} fill={INK} weight={700}>VIEW</Label>
          <Label x={154.8} y={26.6} size={2.3} fill={INK} weight={700}>TAP ↑</Label>
          <Key x={148.3} y={28.4} w={13} h={7.1} tint="#e6efff" aria="Effects / tap" why="touchscreen effects view and tap tempo (Serato DJ Pro)" />
          <Label x={154.8} y={39.1} size={2.3} fill={INK} weight={700}>EFFECTS</Label>
          <SScreen x={114.8} y={46.7} w={55.2} h={96}>
            <div style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: "1.6px 1.8px", background: "#050608", color: "#e9eef0", fontFamily: FONT,
              fontSize: 2.6, lineHeight: 1.25, display: "flex", flexDirection: "column", gap: 1.4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: "#38c2f2", fontWeight: 800, fontSize: 3.2 }}>
                <span>DECK 1</span><span style={{ color: "#8e989d", fontSize: 2.6, alignSelf: "center" }}>MIXER</span><span>DECK 2</span>
              </div>
              <div style={{ display: "flex", gap: 1.6, flex: 1 }}>
                {[0, 1].map((c) => {
                  const col = v("color", c, 0), on = live(c);
                  const rows: [string, string][] = on ? [
                    ["LEVEL", dbFmt(v("trim", c, 0)).replace(" dB", "")],
                    ...(["eq_hi", "eq_lomid", "eq_lo"] as const).map((id, i): [string, string] => {
                      const b = id === "eq_lomid" ? midBand(profile.bands) : profile.bands.find((q) => q.control === id);
                      const db = b ? v(b.control, c, 0) : 0;
                      return [["HIGH", "MID", "LOW"][i], !b ? "—" : b.kill && db <= -26 ? "KILL" : `${db > 0 ? "+" : ""}${db.toFixed(1)}`];
                    }),
                    ["LP/HP", Math.abs(col) < 0.02 ? "OFF" : `${col < 0 ? "LP" : "HP"} ${Math.round(Math.abs(col) * 100)}`],
                    ["FADER", `${Math.round(v("fader", c, 1) * 100)}%`],
                    ["CUE", v("cue", c, 0) > 0.5 ? "ON" : "—"],
                  ] : [["", "not in use"]];
                  return (
                    <div key={c} style={{ flex: 1, display: "flex", flexDirection: c === 0 ? "row" : "row-reverse", gap: 1.2 }}>
                      <div style={{ width: 2.6, background: "#15181b", position: "relative", borderRadius: 0.5 }}>
                        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${bar(pk(c)) * 100}%`, borderRadius: 0.5,
                          background: "linear-gradient(to top,#5fd34a 0%,#c9e83a 70%,#ffd94a 85%,#ff4646 100%)" }} />
                      </div>
                      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.9 }}>
                        {rows.map(([k, val]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: "0.2px solid #1d2226", paddingBottom: 0.4 }}>
                          <span style={{ color: "#8e989d" }}>{k}</span><span style={{ fontWeight: 700 }}>{val}</span></div>)}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 0.8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#8e989d" }}><span>{xfRev ? "B" : "A"}</span><span>CROSSFADER{xfRev ? " · REV" : ""}</span><span>{xfRev ? "A" : "B"}</span></div>
                <div style={{ height: 2.4, background: "#15181b", position: "relative", borderRadius: 0.6 }}>
                  <div style={{ position: "absolute", top: -0.4, bottom: -0.4, width: 1.6, left: `calc(${((xp + 1) / 2) * 100}% - 0.8px)`, background: "#f1f4f5", borderRadius: 0.4 }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 2.4 }}>
                  <span>XF {["SLOW", "MED", "FAST"][xfIdx]}</span><span>CH {["SLOW", "MED", "FAST"][chIdx]}</span><span>{swap ? "SWAP" : ""}{rev[0] || rev[1] ? ` REV ${rev[0] ? "1" : ""}${rev[1] ? "2" : ""}` : ""}</span>
                </div>
              </div>
              <div style={{ color: "#6f797e", fontSize: 2.3, lineHeight: 1.2 }}>Library, waveforms, FX and sampler apps are not available in SUBMOTIF.</div>
            </div>
          </SScreen>
        </g>
        <Label x={129.7} y={161.2} size={2.4} fill={DIM} weight={700}>EFFECTS</Label><Label x={155.3} y={161.2} size={2.4} fill={DIM} weight={700}>EFFECTS</Label>
        {paddle(0)}{paddle(1)}
        <Key x={136.25} y={168.1} w={12.5} h={12.5} tint="#78f08a" aria="Touch FX" why="Touch FX X-Y pad (Serato DJ Pro)" />
        <Label x={142.5} y={185} size={2.5} fill={INK} weight={700}>TOUCH FX</Label>

        {/* ---- MIX column (right) ---- */}
        <Label x={M(26.3)} y={5.9} size={3} fill={INK} weight={800}>MIX</Label>
        <RMeter x={241.4} peak={t?.master_peak?.[0] ?? 0} label="Main level left" />
        <RMeter x={246.3} peak={t?.master_peak?.[1] ?? 0} label="Main level right" />
        <RKnob x={M(26.3)} y={22} r={7.3} c="grey" aria="Main level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Label x={M(26.3)} y={35.4} size={2.7} fill={INK} weight={700}>MAIN</Label>
        <Dead x={M(26.3)} y={60.4} c="grey" aria="Booth level" why="booth output" />
        <Label x={M(26.3)} y={74.2} size={2.7} fill={INK} weight={700}>BOOTH</Label>
        <Dead x={M(26.5)} y={99.9} c="grey" aria="Session out level" why="session in / out (external line I/O)" />
        <Label x={M(26.5)} y={113.4} size={2.6} fill={INK} weight={700}>SESSION OUT</Label>
        <RKnob x={M(26.5)} y={140.1} r={7.3} aria="Cue level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        <Label x={M(26.5)} y={154.4} size={2.7} fill={INK} weight={700}>CUE LEVEL</Label>
        <RKnob x={M(26.5)} y={166.9} r={7.3} c="grey" aria="Cue mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
          format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MAIN" : `${Math.round(x * 100)}% main`)} onChange={(x) => set("cue_mix", 0, x)} />
        <Label x={M(33)} y={176.2} size={2.3} fill={DIM} weight={700}>CUE</Label><Label x={M(19.6)} y={176.2} size={2.3} fill={DIM} weight={700}>MAIN</Label>
        <Label x={M(26.5)} y={181} size={2.7} fill={INK} weight={700}>CUE MIX</Label>
        <Key x={M(32.8)} y={183} w={12.3} h={7.4} tint="#ffad45" lit={split} aria="Split cue" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
        <Label x={M(26.5)} y={194.4} size={2.4} fill={INK} weight={700}>SPLIT CUE</Label>

        {/* ---- pads ---- */}
        {padSide(0)}{padSide(1)}
        <Key x={136.7} y={236.1} w={11.6} h={11.6} tint="#d5e3e8" aria="Shift" why="Shift functions (Serato DJ Pro)" />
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
