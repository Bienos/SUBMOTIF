// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) replica of the ONE two-deck DJ
// controller with motorised 7" platters: top panel 674 × 314 mm (width from the user guide's specifications, 674 × 345 ×
// 124.3 mm; the panel depth is measured on the official top-down render, 1583 px = 674 mm ⇒ 2.3487 px/mm — the remaining
// depth is the front knobs and rear jacks), with the rear connector strip drawn above and the front control face below at
// the same scale (official rear / front renders). The right deck is the left deck translated by 405.5 mm, as on the unit.
// Behaviour follows the ONE user guide v1.5 (Top / Front / Rear Panel, Pad Modes; no table file in
// VALIDATION/RESULTS/skins — see realapp_sweep.md): motorised platters that turn with playback (SHIFT + SLIP = motor off, MOTOR TORQUE high/low,
// STOP TIME brake), START/STOP, CUE, SYNC, RANGE/KEYLOCK, pitch fader and bend, SLIP, CENSOR/REVERSE, the needle-search
// strip with its position LEDs, SCROLL/LOAD with instant doubles, BACK and LOAD PREP, the 8 pad modes that SUBMOTIF can
// honour (hot cue, Pitch Play, saved loop, roll, auto loop, scratch bank, slicer, slicer loop), loops, the battle-mixer
// channel strip, MAIN / BOOTH (interface outputs 5/6), the FX section (FX 1–6 — one effect at a time, or several by pressing and
// holding — DEPTH, BEAT, TAP per channel and the two effect paddles) on the engine's beat-FX units (deck 1 units 0–2, deck 2 units 3–5;
// AUTO tempo follows the deck, TAP sets that deck's own tempo), and the front panel's contours, reverses, cue mix/split/level. Microphone / aux
// inputs, deck source selection, the sampler, USB ports and power are drawn but disabled with the reason.
// No manufacturer or software logos are reproduced; the model name is plain text.
import { memo, ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, TrackDetail, TrackSummary } from "../../../api";
import { useApp } from "../../../ctx";
import { SFader, SJog, SKnob, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { ControllerProps, dbFmt, NA, S, V } from "./common";

const W = 674, PH = 314, RY = 20, FY = RY + PH + 2, FH = 46, H = FY + FH;   // panel, rear strip above, front face below (mm)
const DX = 405.5, MX = 336.7, M = (x: number) => +(2 * MX - x).toFixed(2); // right deck offset, mixer centre line
const JX = 115, JY = 125, JR = 108;                                       // platter centre / radius (deck-local)
const FONT = "'Arial Narrow','Roboto Condensed','DIN Condensed',Inter,'Helvetica Neue',Arial,sans-serif";
const INK = "#eef2f5", SUB = "#a9b2b9", GREEN = "#4ee37f";
const WHITE = "#eef3f8", BLUE = "#9aa0ef", SYNC = "#8e93ef", RED = "#ff8c63", AMBER = "#ffc35a", LOOPC = "#ffb35c";
const PADX = [74, 101.5, 129, 156], PADY = [270.5, 296.5];
const MODEX = [69.5, 92.5, 115.5, 138.5, 161.5];
const HOT = ["#ff3b3b", "#ff8a1f", "#3b6bff", "#ffe23b", "#3bff5a", "#ff3bf0", "#3bf3ff", "#9b3bff"]; // cue colours 1–8
const RANGES = [8, 16, 50];                                     // Pitch Range: ±8 / ±16 / ±50 %
const ROLLS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32]; // the software's default roll set is 1/32 … 4
const AUTOS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32]; // guide: 1/4 … 32 beats (window starts at 1/4)
const PITCH: number[][] = [[-3, -2, -1, 0, -7, -6, -5, -4], [0, 1, 2, 3, -4, -3, -2, -1], [4, 5, 6, 7, 0, 1, 2, 3]]; // Down / Middle / Up
const PITCH_RANGE = ["DOWN", "MIDDLE", "UP"];
const SLICE_DOMAIN = [2, 4, 8, 16, 32], QUANT = [1 / 8, 1 / 4, 1 / 2, 1];
const FX_NAMES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL",
  "TRIPLET ROLL", "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS"];
// FX 1–3 (software FX unit 1, deck 1 paddle) and FX 4–6 (unit 2, deck 2 paddle). The DJ software lets the user pick the
// effect in each slot; SUBMOTIF's slots hold this fixed set of its own beat-FX types.
const BANKS = [[1, 4, 6], [2, 7, 8]];
const BEATS = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const XF_IDX = [0, 2, 1], CH_IDX = [1, 0, 2];                   // contour knob thirds → engine curves (slow / medium / fast)
const frac = (b: number) => (b >= 1 ? `${b}` : `1/${Math.round(1 / b)}`);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
// Knob tapers: EQ / LEVEL 0 dB (unity) at 12 o'clock; MAIN / BOOTH / CUE LEVEL audio taper with 0 dB at full (spec: "Off to 0 dB").
const dbToPos = (db: number, lo: number, hi: number) => (db <= 0 ? -Math.min(1, db / lo) : Math.min(1, db / hi));
const posToDb = (p: number, lo: number, hi: number) => (p <= 0 ? -p * lo : p * hi);
const lvlToPos = (db: number) => (db <= -59.5 ? 0 : Math.min(1, Math.pow(10, db / 40)));
const posToLvl = (p: number) => (p <= 0.0011 ? -60 : Math.max(-60, Math.min(0, 40 * Math.log10(p))));
const at = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
const srOf = (x?: DeckView) => (x && x.position_s > 0 && x.position_frames > 0 ? x.position_frames / x.position_s : 44100);
type Hud = (s: string) => void;
type Mode = "hot" | "pitch" | "saved" | "roll" | "auto" | "sampler" | "bank" | "slicer" | "sloop";
const MODE_KEYS: { label: string; a: Mode; b: Mode; col: string }[] = [
  { label: "HOT CUE", a: "hot", b: "pitch", col: "#c9dfe2" }, { label: "SAVED LOOP", a: "saved", b: "saved", col: "#5dde8c" },
  { label: "ROLL", a: "roll", b: "auto", col: "#53cae6" }, { label: "SAMPLER", a: "sampler", b: "bank", col: "#f28e90" },
  { label: "SLICER", a: "slicer", b: "sloop", col: "#f0eea4" }];
const MODE_NAME: Record<Mode, string> = { hot: "HOT CUE", pitch: "PITCH PLAY", saved: "SAVED LOOP", roll: "ROLL", auto: "AUTO LOOP", sampler: "SAMPLER",
  bank: "SCRATCH BANK", slicer: "SLICER", sloop: "SLICER LOOP" };

// Unit-specific paints (ids prefixed r1-).
const BG = `<defs>
<linearGradient id="r1-deck" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="#393a42"/><stop offset=".4" stop-color="#26272c"/><stop offset="1" stop-color="#18181b"/></linearGradient>
<linearGradient id="r1-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#26272b"/><stop offset="1" stop-color="#1b1c1f"/></linearGradient>
<linearGradient id="r1-col" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#56626c"/><stop offset=".5" stop-color="#46515a"/><stop offset="1" stop-color="#3a434b"/></linearGradient>
<linearGradient id="r1-mixp" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6c777f"/><stop offset="1" stop-color="#535d65"/></linearGradient>
<linearGradient id="r1-box" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#47505a"/><stop offset="1" stop-color="#363d45"/></linearGradient>
<radialGradient id="r1-knurl" cx="50%" cy="50%" r="50%"><stop offset=".7" stop-color="#1a1a1c"/><stop offset=".92" stop-color="#2e2f33"/><stop offset="1" stop-color="#0c0c0d"/></radialGradient>
<radialGradient id="r1-cap" cx="40%" cy="32%" r="75%"><stop stop-color="#ffffff"/><stop offset=".6" stop-color="#eceeee"/><stop offset="1" stop-color="#b9bcbd"/></radialGradient>
<radialGradient id="r1-blue" cx="40%" cy="32%" r="75%"><stop stop-color="#8fd6ff"/><stop offset=".6" stop-color="#4bb6ef"/><stop offset="1" stop-color="#2479b0"/></radialGradient>
<radialGradient id="r1-grey" cx="40%" cy="32%" r="75%"><stop stop-color="#c9ccd0"/><stop offset=".6" stop-color="#8d9196"/><stop offset="1" stop-color="#55595e"/></radialGradient>
<radialGradient id="r1-spin" cx="50%" cy="50%" r="50%"><stop stop-color="#1c1d20"/><stop offset=".7" stop-color="#0b0b0d"/><stop offset="1" stop-color="#050506"/></radialGradient>
<linearGradient id="r1-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0c0c0c"/><stop offset=".3" stop-color="#3a3d40"/><stop offset=".5" stop-color="#101112"/><stop offset=".7" stop-color="#3a3d40"/><stop offset="1" stop-color="#0c0c0c"/></linearGradient>
<radialGradient id="r1-rim" cx="50%" cy="50%" r="50%"><stop offset=".86" stop-color="#1a1b1f"/><stop offset=".93" stop-color="#26272c"/><stop offset="1" stop-color="#3b3c42"/></radialGradient>
<radialGradient id="r1-label" cx="42%" cy="36%" r="70%"><stop stop-color="#34353a"/><stop offset="1" stop-color="#16171a"/></radialGradient>
<radialGradient id="r1-spindle" cx="40%" cy="35%" r="70%"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#b8b8bb"/><stop offset="1" stop-color="#5a5a5d"/></radialGradient>
<linearGradient id="r1-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3d40"/><stop offset=".35" stop-color="#1c1d20"/><stop offset="1" stop-color="#0c0c0e"/></linearGradient>
<linearGradient id="r1-pcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fbfcfc"/><stop offset=".45" stop-color="#d9dcdd"/><stop offset=".55" stop-color="#b6babb"/><stop offset="1" stop-color="#e6e8e9"/></linearGradient>
<linearGradient id="r1-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#3a3b3e"/><stop offset=".5" stop-color="#151518"/><stop offset="1" stop-color="#2e2f32"/></linearGradient>
<linearGradient id="r1-paddle" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f4f6f7"/><stop offset=".45" stop-color="#b8bdc0"/><stop offset="1" stop-color="#7d8286"/></linearGradient>
<linearGradient id="r1-face" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1d1e21"/><stop offset="1" stop-color="#141517"/></linearGradient>
<filter id="r1-led" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation=".55" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

/** Printed legend centred on (x, yc) in the unit's condensed face. */
const T = (x: number, yc: number, s: ReactNode, size = 2.6, fill = INK, weight = 700, anchor: "start" | "middle" | "end" = "middle") =>
  <text x={x} y={yc + size * 0.36} fontSize={size} fill={fill} fontWeight={weight} textAnchor={anchor} fontFamily={FONT} letterSpacing={0.08}
    style={{ pointerEvents: "none", userSelect: "none" }}>{s}</text>;
/** LED blink (SVG animation). */
const Blink = ({ on, dur = "0.8s" }: { on?: boolean; dur?: string }) => (on ? <animate attributeName="opacity" values="1;1;0.12;0.12" keyTimes="0;0.5;0.5;1" dur={dur} repeatCount="indefinite" /> : null);
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), f = (s: number) => Math.round(((n >> s) & 255) * k + 24 * (1 - k));
  return `rgb(${f(16)},${f(8)},${f(0)})`;
};
/** Back-lit rubber key: dim (0), lit (1) or blinking (2). */
const keyArt = (x: number, y: number, w: number, h: number, col: string, st: 0 | 1 | 2, rx = 1, text?: string, tsize = 2.4, dimK = 0.4) => (
  <>
    <rect x={x - 0.7} y={y - 0.7} width={w + 1.4} height={h + 1.4} rx={rx + 0.5} fill="#08090a" />
    <rect x={x} y={y} width={w} height={h} rx={rx} fill={shade(col, dimK)} stroke="#2a2d31" strokeWidth={0.3} />
    {st > 0 && <g><Blink on={st === 2} /><rect x={x} y={y} width={w} height={h} rx={rx} fill={col} stroke={shade(col, 0.75)} strokeWidth={0.3} filter="url(#r1-led)" /></g>}
    <rect x={x + 0.8} y={y + 0.45} width={w - 1.6} height={Math.min(1.1, h * 0.16)} rx={0.5} fill="#fff" opacity={st ? 0.4 : 0.07} />
    {text && T(x + w / 2, y + h / 2, text, tsize, st ? "#1d1d1f" : "#d8dde0", 800)}
  </>
);
const tri = (cx: number, cy: number, s: number, dir: "l" | "r" | "u" | "d", fill = INK) => {
  const p = dir === "l" ? `${cx + s * 0.6},${cy - s * 0.7} ${cx + s * 0.6},${cy + s * 0.7} ${cx - s * 0.7},${cy}` : dir === "r" ? `${cx - s * 0.6},${cy - s * 0.7} ${cx - s * 0.6},${cy + s * 0.7} ${cx + s * 0.7},${cy}`
    : dir === "u" ? `${cx - s * 0.8},${cy + s * 0.5} ${cx + s * 0.8},${cy + s * 0.5} ${cx},${cy - s * 0.6}` : `${cx - s * 0.8},${cy - s * 0.5} ${cx + s * 0.8},${cy - s * 0.5} ${cx},${cy + s * 0.6}`;
  return <polygon points={p} fill={fill} />;
};
/** Printed scale dots round a knob (−135°…+135°). */
const dots = (x: number, y: number, r: number, n = 11, fill = "#c9d0d5") => Array.from({ length: n }, (_, i) => {
  const [px, py] = at(x, y, r, -135 + (270 * i) / (n - 1));
  return <circle key={i} cx={px} cy={py} r={0.32} fill={fill} />;
});
const knobFinish = (cap: "white" | "blue" | "grey") => ({ skirt: "#0a0a0b", face: "url(#r1-knurl)", capFill: `url(#r1-${cap === "white" ? "cap" : cap})`,
  pointer: cap === "blue" ? "#f4f8fb" : "#18191b", tick: "none", ring: "#2c2e32", capScale: 1.04 } as const);

/** A hardware key: press/release semantics (pointer or Space/Enter), aria state, its own artwork as children. */
function Key({ aria, title, disabled, on, onPress, onRelease, children }: { aria: string; title?: string; disabled?: boolean; on?: boolean;
  onPress?: (shiftKey: boolean) => void; onRelease?: () => void; children: ReactNode }) {
  const live = !disabled && !!(onPress || onRelease);
  const down = useRef(false);
  const up = () => { if (!down.current) return; down.current = false; onRelease?.(); };
  return (
    <g className={`s-push${live ? "" : " dead"}`} role="button" tabIndex={live ? 0 : -1} aria-label={aria} aria-pressed={!!on} aria-disabled={!live}
      style={{ cursor: live ? "pointer" : undefined }}
      onPointerDown={live ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } down.current = true; onPress?.(e.shiftKey); } : undefined}
      onPointerUp={live ? up : undefined} onPointerCancel={live ? up : undefined}
      onKeyDown={live ? (e) => { if (e.key !== " " && e.key !== "Enter") return; e.preventDefault(); if (e.repeat) return; down.current = true; onPress?.(e.shiftKey); } : undefined}
      onKeyUp={live ? (e) => { if (e.key === " " || e.key === "Enter") up(); } : undefined}>
      <title>{title ?? aria}</title>
      {children}
    </g>
  );
}

/** Endless encoder (SCROLL/LOAD, BEAT): drag / wheel / arrows turn it in detents, click or Enter presses it. */
function Encoder({ cx, cy, r, aria, valueText, onTurn, onPress }: { cx: number; cy: number; r: number; aria: string; valueText: string; onTurn: (steps: number) => void; onPress?: () => void }) {
  const [rot, setRot] = useState(0);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const turn = (s: number) => { if (!s) return; setRot((x) => x + s * 18); onTurn(s); };
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={valueText} style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, moved: false }; }}
      onPointerMove={(e) => { const g = drag.current; if (!g) return; const st = Math.trunc((g.y - e.clientY) / 7); if (st) { g.y -= st * 7; g.moved = true; turn(st); } }}
      onPointerUp={() => { const g = drag.current; drag.current = null; if (g && !g.moved) onPress?.(); }}
      onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => turn(e.deltaY > 0 ? -1 : 1)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { turn(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && onPress) { onPress(); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${valueText}`}</title>
      <circle cx={cx} cy={cy} r={r} fill="url(#r1-spin)" stroke="#2c2c2e" strokeWidth={0.4} />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {Array.from({ length: 24 }, (_, i) => { const [x0, y0] = at(cx, cy, r * 0.74, i * 15), [x1, y1] = at(cx, cy, r * 0.98, i * 15); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#34373b" strokeWidth={0.45} />; })}
        <circle cx={cx} cy={cy} r={r * 0.64} fill="url(#r1-cone)" />
      </g>
      <circle cx={cx - r * 0.18} cy={cy - r * 0.22} r={r * 0.2} fill="#ffffff" opacity={0.09} />
    </g>
  );
}

/** Small slide switch (front / rear panel): 2 or 3 positions; click or Space cycles. */
function Toggle({ x, y, pos, labels, aria, title, onPick }: { x: number; y: number; pos: number; labels: string[]; aria: string; title: string; onPick?: (i: number) => void }) {
  const n = labels.length, w = n === 2 ? 5.4 : 7.6, live = !!onPick;
  const kx = x - w / 2 + 1.3 + (pos * (w - 2.6)) / (n - 1);
  return (
    <g role="button" tabIndex={live ? 0 : -1} aria-label={aria} aria-pressed={n === 2 ? pos === 1 : undefined} aria-disabled={!live} aria-valuetext={labels[pos]}
      className={`s-push${live ? "" : " dead"}`} style={{ cursor: live ? "pointer" : undefined }}
      onClick={live ? () => onPick!((pos + 1) % n) : undefined}
      onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!((pos + 1) % n); } } : undefined}>
      <title>{title}</title>
      <rect x={x - w / 2 - 1.5} y={y - 3} width={w + 3} height={6} fill="transparent" />
      <rect x={x - w / 2} y={y - 1.5} width={w} height={3} rx={0.5} fill="#050506" stroke="#44474c" strokeWidth={0.3} />
      <rect x={kx - 1.2} y={y - 1.2} width={2.4} height={2.4} rx={0.35} fill="#dfe3e6" stroke="#6d7277" strokeWidth={0.2} />
    </g>
  );
}

/** Rotating strobe-dot rim of a platter (static artwork; drawn once, rotated by the parent group). */
const RimDots = memo(function RimDots() {
  const rows = [{ r: 97.4, n: 92, s: [0.85, 1.3] }, { r: 101.2, n: 100, s: [1.4, 0.95] }, { r: 104.9, n: 108, s: [1.05, 1.55] }];
  return (
    <g>
      {rows.flatMap((row, j) => Array.from({ length: row.n }, (_, i) => {
        const [x, y] = at(JX, JY, row.r, (i * 360) / row.n + j * 1.3);
        return <circle key={`${j}-${i}`} cx={x} cy={y} r={row.s[i % 2]} fill="#9ea6ad" opacity={0.75} />;
      }))}
    </g>
  );
});

/** Platter artwork over SJog (pointer-transparent): rim with strobe dots, slipmat edge, control disc with grooves and
 *  its white position marker, quick-release adapter and spindle. `rot` follows the platter's motor (33⅓ rpm). */
function Platter({ rot, touch }: { rot: number; touch: boolean }) {
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={JX} cy={JY} r={JR} fill="#0d0d0f" stroke={touch ? "#cfe7ff" : "#3a3b40"} strokeWidth={touch ? 0.8 : 0.5} />
      <g transform={`rotate(${rot} ${JX} ${JY})`}>
        <circle cx={JX} cy={JY} r={JR - 0.6} fill="url(#r1-rim)" />
        <RimDots />
        <circle cx={JX} cy={JY} r={94.6} fill="none" stroke="#b9c6cb" strokeWidth={1.3} />
        <circle cx={JX} cy={JY} r={93.8} fill="#040405" />
        {Array.from({ length: 24 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={30 + i * 2.6} fill="none" stroke="#202227" strokeWidth={0.4} />)}
        <rect x={JX + 46} y={JY - 2.8} width={46} height={5.6} rx={2.8} fill="#eef1f3" />
      </g>
      <circle cx={JX} cy={JY} r={22.5} fill="url(#r1-label)" stroke="#3e3f44" strokeWidth={0.5} />
      <circle cx={JX} cy={JY} r={17.5} fill="none" stroke="#2a2b2f" strokeWidth={0.5} />
      <circle cx={JX} cy={JY} r={3.3} fill="url(#r1-spindle)" stroke="#2a2a2c" strokeWidth={0.3} />
    </g>
  );
}

/** 8-LED meter column (bottom green → orange → red at the top). */
function Meter({ x, peak, label }: { x: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const th = [-30, -21, -15, -9, -6, -3, -1, 0], col = ["#62e36a", "#62e36a", "#62e36a", "#62e36a", "#62e36a", "#ffb43a", "#ffb43a", "#ff4040"];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {th.map((t, i) => {
        const y = 69.7 - i * 5.07, on = db >= t;
        return <circle key={i} cx={x} cy={y} r={1.05} fill={on ? col[i] : shade(col[i], 0.32)} stroke="#0a0a0a" strokeWidth={0.2} filter={on ? "url(#r1-led)" : undefined} />;
      })}
    </g>
  );
}

// ───────────────────────────────────────────── static artwork ─────────────────────────────────────────────
const deckArt = (ox: number, left: boolean) => (
  <g key={ox} transform={`translate(${ox} 0)`}>
    {/* browse box */}
    <rect x={6.5} y={3.5} width={24} height={44} rx={2.4} fill="url(#r1-box)" stroke="#565f69" strokeWidth={0.3} />
    {T(18.6, 7.4, "SCROLL / LOAD", 2.3)}
    {T(18.6, 29.8, "INST. DOUBLES", 2.3, SUB)}{T(18.6, 33.9, "BACK", 2.3)}{T(18.6, 46.2, "LOAD PREP", 2.3, SUB)}
    {left && T(70.6, 12.2, "ONE", 8.4, "#e6eaee", 800)}
    {/* needle-search strip */}
    <rect x={171.7} y={9.6} width={91.3} height={15.4} rx={1} fill="#0c0d0f" stroke="#4a4e53" strokeWidth={0.5} />
    <rect x={173.4} y={11.2} width={87.9} height={12.2} rx={0.5} fill="#2d2f33" stroke="#151618" strokeWidth={0.3} />
    {T(217.3, 29.6, "SEARCH", 2.3)}
    {/* stop time, slip, censor */}
    {dots(247.2, 47, 8.6)}
    {T(240.6, 55.4, "−", 2.6)}{T(253.8, 55.4, "+", 2.6)}{T(247.2, 58.6, "STOP TIME", 2.3)}
    {T(247.2, 65.1, "SLIP", 2.3)}{T(247.2, 84.4, "MOTOR OFF", 2.3, SUB)}
    {T(247.2, 93.1, "CENSOR", 2.3)}{T(247.2, 112.3, "REVERSE", 2.3, SUB)}
    {/* platter well */}
    <circle cx={JX} cy={JY} r={JR + 1.4} fill="#0a0a0c" stroke="#45474d" strokeWidth={0.5} />
    {/* shift, range, cue, sync, pad mode legends */}
    {T(20.5, 209.5, "SHIFT", 2.3)}{T(209, 209.5, "RANGE", 2.3)}{T(209, 231.6, "KEYLOCK", 2.3, SUB)}
    {T(20.5, 239.6, "CUE", 2.3)}{T(40.5, 239.6, "SYNC", 2.3)}{T(40.5, 253.9, "SYNC OFF", 2.3, SUB)}
    <path d="M17.6 252.6v2.4M18.2 253.8l1.4-1.2v2.4zM19.8 253.8l1.4-1.2v2.4z" stroke={SUB} strokeWidth={0.3} fill={SUB} />
    {MODE_KEYS.map((m, i) => <g key={m.label}>{T(MODEX[i], 239.6, m.label, 2.3)}</g>)}
    {T(200.5, 239.6, "PARAMETER", 2.3)}{tri(186.2, 239.6, 1.3, "l")}{tri(214.8, 239.6, 1.3, "r")}
    {/* pads wells */}
    {PADX.flatMap((x) => PADY.map((y) => <rect key={`${x}-${y}`} x={x - 11.6} y={y - 11.6} width={23.2} height={23.2} rx={2} fill="#0b0c0e" />))}
    {/* loop box */}
    <rect x={179.5} y={261.5} width={41} height={46.5} rx={2.5} fill="#212c35" stroke="#34404a" strokeWidth={0.3} />
    {T(200, 265.3, "LOOP ON/OFF", 2.3)}{T(200, 284.1, "RELOOP", 2.3, SUB)}
    {T(190, 287.3, "x1/2", 2.3)}{T(210, 287.3, "x2", 2.3)}{T(190, 304.4, "LOOP IN", 2.3, SUB)}{T(210, 304.4, "LOOP OUT", 2.3, SUB)}
    {/* pitch fader scale */}
    {Array.from({ length: 21 }, (_, k) => 162.3 + k * 5.03).map((y, k) => <path key={k} d={`M235 ${y}H243.6M250.8 ${y}H259.6`} stroke={k === 10 ? "#e8eef2" : "#a3abb1"} strokeWidth={k % 5 === 0 ? 0.6 : 0.4} />)}
    <rect x={246.1} y={157} width={2.2} height={116} rx={1} fill="#040405" stroke="#2b2d31" strokeWidth={0.3} />
    {T(229.2, 155.6, "−", 2.6)}{tri(229.2, 164.2, 2.2, "u", "#5e6c7a")}{tri(229.2, 263.2, 2.2, "d", "#5e6c7a")}{T(229.2, 271.2, "+", 2.6)}
    {T(224.2, 212.2, "0", 2.4)}
    {T(247.2, 289.2, "PITCH BEND", 2.3)}{T(233.6, 289.2, "−", 2.6)}{T(260.8, 289.2, "+", 2.6)}
  </g>
);

const Panel = memo(function Panel() {
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* rear connector strip (seen from above; right-hand jacks = inputs) */}
      <rect x={4} y={2} width={W - 8} height={RY - 2} rx={1.2} fill="#121315" stroke="#2c2e32" strokeWidth={0.4} />
      {T(30.5, 17.2, "POWER", 2.3, SUB)}{T(76.4, 17.2, "AC INPUT", 2.3, SUB)}
      <rect x={70} y={6} width={12.8} height={7.4} rx={1} fill="#060607" stroke="#3a3d42" strokeWidth={0.3} />
      <circle cx={127.5} cy={10.4} r={6.6} fill="#060607" stroke="#3a3d42" strokeWidth={0.4} />
      {[2.2, 4.4].map((r) => <circle key={r} cx={127.5} cy={10.4} r={r} fill="none" stroke="#2a2c30" strokeWidth={0.4} />)}
      {T(319, 4.6, "HIGH   LOW", 2.3, SUB)}{T(319, 17.2, "MOTOR TORQUE", 2.3, SUB)}
      {T(349.7, 17.2, "USB A", 2.3, SUB)}{T(369, 17.2, "USB B", 2.3, SUB)}
      {T(418.6, 4.6, "BOOTH OUT", 2.3, SUB)}{T(479.2, 4.6, "MAIN OUT", 2.3, SUB)}{T(515.7, 4.6, "MASTER", 2.3, SUB)}
      {[404.8, 432.4, 464.6, 493.7].map((x) => <g key={x}><circle cx={x} cy={10.6} r={4.6} fill="#0a0a0b" stroke="#55585d" strokeWidth={0.4} />
        {[0, 120, 240].map((a) => { const [px, py] = at(x, 10.6, 2, a); return <circle key={a} cx={px} cy={py} r={0.6} fill="#8a8d91" />; })}</g>)}
      {[[515.7, 8, "#e9e2cf"], [515.7, 13.4, "#e05a4a"], [551.6, 8, "#e9e2cf"], [551.6, 13.4, "#e05a4a"], [566.9, 8, "#e9e2cf"], [566.9, 13.4, "#e05a4a"], [597.4, 8, "#e9e2cf"], [597.4, 13.4, "#e05a4a"]]
        .map(([x, y, c], i) => <g key={i}><circle cx={x as number} cy={y as number} r={2.1} fill="#c9a24a" /><circle cx={x as number} cy={y as number} r={1.2} fill={c as string} /></g>)}
      <circle cx={525.9} cy={8.4} r={1.6} fill="#9a9da1" />{T(525.9, 14.6, "GND", 2.3, SUB)}
      {T(559.2, 17.6, "DECK 1   DECK 2", 2.3, SUB)}{T(597.4, 17.6, "AUX", 2.3, SUB)}
      {[617.8, 646.9].map((x, i) => <g key={x}><circle cx={x} cy={10} r={5.6} fill="#0a0a0b" stroke="#55585d" strokeWidth={0.4} /><circle cx={x} cy={10} r={2.1} fill="#1d1e21" stroke="#6a6d72" strokeWidth={0.3} />
        {T(x, 17.6, `MIC ${i + 1}`, 2.3, SUB)}</g>)}

      <g transform={`translate(0 ${RY})`}>
        {/* body: deck plates, mixer plate */}
        <rect x={0} y={0} width={W} height={PH} rx={4} fill="#0e0e10" />
        <path d={`M0 4Q0 0 4 0H268.5V${PH}H4Q0 ${PH} 0 ${PH - 4}Z`} fill="url(#r1-deck)" />
        <path d={`M${W} 4Q${W} 0 ${W - 4} 0H${DX}V${PH}H${W - 4}Q${W} ${PH} ${W} ${PH - 4}Z`} fill="url(#r1-deck)" />
        <rect x={268.5} y={0} width={DX - 268.5} height={PH} fill="url(#r1-mix)" />
        <path d={`M268.5 0V${PH}M${DX} 0V${PH}`} stroke="#050506" strokeWidth={1.2} />
        <path d={`M269.4 0V${PH}M${DX - 0.9} 0V${PH}`} stroke="#3b3d42" strokeWidth={0.3} />
        {deckArt(0, true)}{deckArt(DX, false)}

        {/* mixer: deck columns */}
        {[287.7, M(287.7)].map((x, c) => (
          <g key={x}>
            <rect x={x - 16.5} y={1.2} width={33.8} height={151} rx={3} fill="url(#r1-col)" stroke="#6c7882" strokeWidth={0.3} opacity={0.92} />
            {T(x, 5, `DECK ${c + 1}`, 2.6)}
            {dots(x, 17.7, 9.4)}{T(x - 6.4, 27.2, "0", 2.2, SUB)}{T(x + 6.8, 27.2, "10", 2.2, SUB)}
            {T(x - 9.6, 18, "2", 2.2, SUB)}{T(x - 4.6, 8.8, "4", 2.2, SUB)}{T(x + 4.6, 8.8, "6", 2.2, SUB)}{T(x + 9.6, 18, "8", 2.2, SUB)}
            {T(x, 31.3, "LEVEL", 2.4)}
            {[45.8, 73.1, 100.8].map((y, i) => <g key={y}>{dots(y === 45.8 ? x : x, y, 9.4)}{T(x - 7, y + 8.6, "OFF", 2.2, SUB)}{T(x + 7.2, y + 8.6, "+6", 2.2, SUB)}
              {T(x, y + 13.6, ["HIGH", "MID", "LOW"][i], 2.4)}</g>)}
            {dots(x, 135.7, 9.4)}{T(x - 7.2, 145.6, "LOW", 2.2, SUB)}{T(x + 7.4, 145.6, "HI", 2.2, SUB)}{T(x, 149.8, "LP/HP", 2.4)}
          </g>
        ))}
        {/* deck source selectors */}
        {[319.1, M(319.1)].map((x, c) => <g key={x}>
          {T(x - 6.4, 4.4, "A", 2.2, "#7fb7e8")}{T(x, 4.4, "LINE", 2.2, SUB)}{T(x + 6.4, 4.4, "B", 2.2, "#ff9a5a")}
          <rect x={x - 8.9} y={8} width={17.8} height={6.2} rx={3.1} fill="#060607" stroke="#3a3d42" strokeWidth={0.3} />
          {T(x, 17.6, `DECK ${c + 1}`, 2.3)}
        </g>)}
        {/* meter + MIX panels */}
        <rect x={312} y={21.3} width={7.4} height={57.7} rx={1.5} fill="url(#r1-mixp)" opacity={0.75} />
        <rect x={M(319.4)} y={21.3} width={7.4} height={57.7} rx={1.5} fill="url(#r1-mixp)" opacity={0.75} />
        <rect x={320.9} y={21.3} width={31.6} height={57.7} rx={1.5} fill="url(#r1-mixp)" opacity={0.75} />
        {T(315.7, 25.4, "1", 2.6)}{T(M(315.7), 25.4, "2", 2.6)}{T(MX, 24.3, "MIX", 2.4)}
        {[37.3, 64.75].map((y, i) => <g key={y}>{dots(MX, y, 9.2)}{T(MX - 6.2, y + 9.3, "0", 2.2, SUB)}{T(MX + 6.6, y + 9.3, "10", 2.2, SUB)}
          {T(MX, y + 13, ["MAIN", "BOOTH"][i], 2.4)}</g>)}
        {/* FX section */}
        {dots(319.5, 92.2, 9.2)}{T(319.5, 106.3, "DEPTH", 2.4)}{T(313.5, 101.6, "0", 2.2, SUB)}{T(325.9, 101.6, "10", 2.2, SUB)}
        {T(336.8, 97.4, "TAP", 2.4)}{T(354.6, 104.7, "BEAT", 2.4)}
        {T(313.6, 115.1, "1", 2.4)}<path d="M316.4 115.1H360.6" stroke="#cfd6db" strokeWidth={0.4} />
        <path d="M312.8 132.7H357.2" stroke="#cfd6db" strokeWidth={0.4} />{T(360.2, 132.7, "2", 2.4)}
        {T(MX, 150.8, "EFFECTS", 2.4)}
        {/* paddle plate */}
        <path d={`M269.4 173H291.3V197H${M(291.3)}V173H${DX - 0.9}`} fill="none" stroke="#3a3c41" strokeWidth={0.5} />
        {[313.65, M(313.65)].map((x) => <g key={x}>
          {T(x, 155.4, "LOCK", 2.3)}
          <rect x={x - 16.65} y={157.1} width={33.3} height={32.9} rx={1.2} fill="#030304" stroke="#2c2e32" strokeWidth={0.4} />
          {T(x, 193.5, "ON", 2.3)}
        </g>)}
        {[[275, 179.5], [M(275), 179.5], [275, 309.5], [M(275), 309.5]].map(([x, y]) => <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={2.3} fill="#141517" stroke="#45484d" strokeWidth={0.4} /><path d={`M${x - 1.3} ${y}H${x + 1.3}M${x} ${y - 1.3}V${y + 1.3}`} stroke="#55585d" strokeWidth={0.4} />
        </g>)}
        {T(322.85, 201, "CUE", 2.3)}{T(M(322.85), 201, "CUE", 2.3)}
        {/* channel fader scales + slots */}
        {[288, M(288)].map((x) => <g key={x}>
          {Array.from({ length: 10 }, (_, k) => 214.7 + k * 4.55).map((y) => <path key={y} d={`M${x - 12.4} ${y}H${x - 3}M${x + 3} ${y}H${x + 12.4}`} stroke="#a3abb1" strokeWidth={0.45} />)}
          <rect x={x - 1.2} y={210.3} width={2.4} height={48.8} rx={1} fill="#040405" stroke="#2b2d31" strokeWidth={0.3} />
        </g>)}
        <text x={MX} y={269.4} fontSize={3.6} fill="#e6ecf0" fontWeight={800} fontStyle="italic" textAnchor="middle" fontFamily={FONT} style={{ pointerEvents: "none" }}>MAG FOUR</text>
        {T(MX, 273.4, "TENSION ADJUSTABLE", 2.3, SUB, 600)}
        {/* crossfader slot + scale */}
        {[317.2, 321.4, 325.6, 329.8, 343.6, 347.8, 352, 356.2].map((x) => <path key={x} d={`M${x} 283.4V305.6`} stroke="#8e969c" strokeWidth={0.45} />)}
        <rect x={311} y={293.5} width={51.6} height={2.2} rx={1} fill="#040405" stroke="#2b2d31" strokeWidth={0.3} />
      </g>

      {/* front control face */}
      <rect x={4} y={FY} width={W - 8} height={FH} rx={1.5} fill="url(#r1-face)" stroke="#2c2e32" strokeWidth={0.4} />
      {[[40, 104.4, "MIC 1"], [131, 195.9, "MIC 2 / AUX"], [267.4, 310, "DECK CONTOUR"]].map(([a, b, s]) => <g key={s as string}>
        <path d={`M${(a as number) + 4} ${FY + 8.6}V${FY + 6.8}H${(b as number) + 2}V${FY + 8.6}`} stroke={SUB} strokeWidth={0.35} fill="none" />
        {T(((a as number) + (b as number) + 6) / 2, FY + 4.4, s as string, 2.3)}</g>)}
      {T(386.6, FY + 4.4, "CROSSFADER", 2.3)}{T(386.6, FY + 8.2, "CONTOUR", 2.3)}
      {[[55.5, "LEVEL", "0", "10"], [80.2, "LOW", "OFF", "+6"], [104.4, "HIGH", "OFF", "+6"], [147.6, "LEVEL", "0", "10"], [172.2, "LOW", "OFF", "+6"], [195.9, "HIGH", "OFF", "+6"],
        [288, "", "SLOW", "FAST"], [386.6, "", "SLOW", "FAST"], [483.8, "CUE MIX", "CUE", "PGM"], [537.3, "CUE LEVEL", "0", "10"]].map(([x, s, a, b]) => <g key={`${x}`}>
        {s && T(x as number, FY + 13, s as string, 2.3)}{dots(x as number, FY + 27, 7.4, 11, "#9aa1a6")}
        {T((x as number) - 6.2, FY + 37.6, a as string, 2.2, SUB)}{T((x as number) + 6.4, FY + 37.6, b as string, 2.2, SUB)}</g>)}
      {T(40, FY + 22.2, "MIC 1", 2.3)}{T(40, FY + 40.6, "OFF  ON", 2.2, SUB)}
      {T(131, FY + 22.2, "MIC 2", 2.3)}{T(131, FY + 40.6, "AUX OFF MIC2", 2.2, SUB)}
      {[[267.4, "DECK 1"], [310, "DECK 2"]].map(([x, s]) => <g key={s as string}>{T(x as number, FY + 18.6, s as string, 2.3)}{T(x as number, FY + 22.2, "REVERSE", 2.3)}{T(x as number, FY + 40.6, "OFF  ON", 2.2, SUB)}</g>)}
      {T(407.7, FY + 22.2, "REVERSE", 2.3)}{T(407.7, FY + 40.6, "OFF  ON", 2.2, SUB)}
      {T(510, FY + 22.2, "SPLIT", 2.3)}{T(510, FY + 40.6, "OFF  ON", 2.2, SUB)}
      <rect x={559} y={FY + 11} width={41} height={22} rx={1} fill="none" stroke={SUB} strokeWidth={0.35} />{T(579.5, FY + 8.6, "HEADPHONES", 2.3)}
      <circle cx={566.5} cy={FY + 26} r={2.4} fill="#c9a24a" /><circle cx={566.5} cy={FY + 26} r={1.2} fill="#050505" />
      <circle cx={584.4} cy={FY + 26} r={4.4} fill="#c9a24a" /><circle cx={584.4} cy={FY + 26} r={2.6} fill="#050505" />
      {T(566.5, FY + 19, "1/8\"", 2.2, SUB)}{T(584.4, FY + 19, "1/4\"", 2.2, SUB)}
    </g>
  );
});

// ───────────────────────────────────────────── deck ─────────────────────────────────────────────
type Browse = { text: string; turn: (steps: number) => void; press: (deck: number) => void; back: (shift: boolean) => void };
type DeckProps = { n: number; ox: number; d?: DeckView; tr: Tr; color: string; v: V; set: S; hud: Hud; kbd: boolean; torque: "high" | "low"; sel?: TrackSummary; browse: Browse };
/** A saved loop pad: a memory loop stored with the track (cue id, source frames). */
type Saved = { id: string; s: number; e: number } | null;

function Deck({ n, ox, d, tr, color, v, set, hud, kbd, torque, sel, browse }: DeckProps) {
  const { notify } = useApp();
  const fail = (e: unknown) => notify(errText(e), "err");
  // SHIFT (each deck has its own): hold, or tap to latch for the next control; the computer's Shift key works too.
  const [held, setHeld] = useState(false), [latch, setLatch] = useState(false);
  const shDown = useRef<{ t: number; used: boolean } | null>(null);
  const shift = held || latch || kbd;
  const used = () => { if (shDown.current) shDown.current.used = true; setLatch(false); };
  const sh = (k: boolean) => { const s = k || shift; if (s) used(); return s; };

  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? srOf(d);
  const pos = d?.position_frames ?? 0;
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));

  const [mode, setMode] = useState<Mode>("hot");
  const [range, setRange] = useState(8);
  const [tp, setTp] = useState<number | null>(null);          // physical pitch fader −1…1 (+ = faster, towards the user)
  const [motor, setMotor] = useState(true);
  const [loopLen, setLoopLen] = useState(4);                  // auto-loop length "set in the software"
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [pitchRange, setPitchRange] = useState(1);
  const [pitchCue, setPitchCue] = useState<number | null>(null);
  const [rollWin, setRollWin] = useState(0), [autoWin, setAutoWin] = useState(3), [autoLen, setAutoLen] = useState<number | null>(null);
  const [domain, setDomain] = useState(2), [quant, setQuant] = useState(3);
  const [phrase, setPhrase] = useState<{ s: number; e: number } | null>(null);
  const [slotMap, setSlotMap] = useState<Record<string, (string | null)[]>>({});   // asset → memory-loop cue id per pad (this session)
  const [bank, setBank] = useState<(TrackSummary | null)[]>(Array(8).fill(null));
  const [pressed, setPressed] = useState<number | null>(null);
  const [touch, setTouch] = useState(false);
  const hold = useRef<{ k: number; kind: Mode; own: boolean } | null>(null);
  const censor = useRef<{ own: boolean } | null>(null);
  // loading another track leaves Slicer mode (guide, Slicer)
  useEffect(() => { reload(); setLoopIn(null); setPitchCue(null); setPhrase(null); if (mode === "slicer" || mode === "sloop") setMode("hot"); }, [d?.asset_id]);
  // saved loops live in the library as the track's memory loops; pads keep the slot they were saved on this session,
  // the others fill the free pads in track order
  const slots: Saved[] = (() => {
    const mem = cues.filter((c) => c.role === "memory" && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16).sort((a, b) => a.frame - b.frame);
    const map = (d?.asset_id && slotMap[d.asset_id]) || [];
    const placed: (CueInfo | null)[] = Array.from({ length: 8 }, (_, i) => mem.find((c) => c.id === map[i]) ?? null);
    const rest = mem.filter((c) => !placed.includes(c));
    for (let i = 0; i < 8 && rest.length; i++) if (!placed[i]) placed[i] = rest.shift()!;
    return placed.map((c) => (c ? { id: c.id, s: c.frame, e: c.loop_end_frame! } : null));
  })();

  // ── motorised platter ──
  // 33⅓ rpm = 200°/s of track time. Motor on: the platter follows the playhead; motor off while playing: it stands still.
  const posAng = (d?.position_s ?? 0) * 200;
  const plat = useRef({ last: posAng, off: 0 });
  if (!motor && d?.playing) plat.current.off += posAng - plat.current.last;
  plat.current.last = posAng;
  const rot = (((posAng - plat.current.off) % 360) + 360) % 360;
  // Spin-up on START (vinyl_start): the rear MOTOR TORQUE switch sets how hard the motor pulls (model values: high 0.2 s,
  // low 0.45 s — the guide gives no times); with the motor off playback starts at once.
  const startTime = motor ? (torque === "high" ? 0.2 : 0.45) : 0;
  useEffect(() => { set("vinyl_start", n, startTime); }, [n, startTime]);
  const brake = v("vinyl_brake", n, 0);

  // ── transport ──
  const cueSh = useRef(false);
  const cueDown = (k: boolean) => { if (!has) return; if (sh(k)) { cueSh.current = true; tr(n, { action: "seek", frame: 0 }); tr(n, { action: "play", quantize: false }); return; } tr(n, { action: "cue_down" }); };
  const cueUp = () => { if (cueSh.current) { cueSh.current = false; return; } if (has) tr(n, { action: "cue_up" }); };
  const startStop = () => { if (has) tr(n, d!.playing ? { action: "pause" } : { action: "play", quantize: false }); };
  const sync = (k: boolean) => { if (!has) return; if (sh(k)) { tr(n, { action: "sync", on: false }); hud(`DECK ${n + 1} SYNC OFF`); } else tr(n, { action: "sync", on: true }); };
  const rangeKey = (k: boolean) => {
    if (sh(k)) { if (has) { tr(n, { action: "keylock", on: !d!.keylock }); hud(`DECK ${n + 1} KEYLOCK ${d!.keylock ? "OFF" : "ON"}`); } return; }
    const r = RANGES[(RANGES.indexOf(range) + 1) % RANGES.length]; setRange(r);
    if (tp != null && has) tr(n, { action: "rate", rate: clamp(1 + (tp * r) / 100, 0.25, 3) });
    hud(`DECK ${n + 1} PITCH RANGE ±${r}%`);
  };
  const slipKey = (k: boolean) => {
    if (sh(k)) { setMotor((m) => !m); hud(`DECK ${n + 1} MOTOR ${motor ? "OFF" : "ON"}`); return; }
    if (has) tr(n, { action: "slip", on: !d!.slip });
  };
  const censorDown = (k: boolean) => {
    if (!has) return;
    if (sh(k)) { tr(n, { action: "reverse", on: !d!.reverse }); hud(`DECK ${n + 1} REVERSE ${d!.reverse ? "OFF" : "ON"}`); return; }
    const own = !d!.slip; if (own) tr(n, { action: "slip", on: true });
    tr(n, { action: "reverse", on: true }); censor.current = { own };
  };
  const censorUp = () => { const c = censor.current; censor.current = null; if (!c) return; tr(n, { action: "reverse", on: false }); if (c.own) tr(n, { action: "slip", on: false }); };
  const bend = (dir: number) => { if (has) tr(n, { action: "nudge", amount: 0.04 * dir }); };
  const ratePct = tp != null ? tp * range : clamp(((d?.rate ?? 1) - 1) * 100, -range, range);

  // ── loops ──
  const loopSet = (s: number, e: number) => { if (d && e > s + sr * 0.005 && s >= 0 && e <= d.duration_s * sr) tr(n, { action: "loop_set", start: Math.round(s), end: Math.round(e) }); };
  const loopScale = (k: number) => { if (!d?.loop_active) return; const a = d.loop_start_s * sr; loopSet(a, a + (d.loop_end_s - d.loop_start_s) * sr * k); };
  const loopOnOff = (k: boolean) => {
    if (!has) return;
    if (sh(k)) { tr(n, { action: "reloop" }); hud(`DECK ${n + 1} RELOOP`); return; }
    if (d!.loop_active) tr(n, { action: "loop_exit" }); else { tr(n, { action: "loop", beats: loopLen }); hud(`DECK ${n + 1} LOOP ${frac(loopLen)} BEATS`); }
  };
  const halfDouble = (dir: -1 | 1, k: boolean) => {
    if (sh(k)) { // LOOP IN / LOOP OUT
      if (!has) return;
      if (dir < 0) { setLoopIn(pos); hud(`DECK ${n + 1} LOOP IN`); return; }
      if (loopIn == null || pos <= loopIn) { hud("SET LOOP IN FIRST"); return; }
      loopSet(loopIn, pos); setLoopIn(null); hud(`DECK ${n + 1} LOOP OUT`); return;
    }
    if (d?.loop_active) { loopScale(dir < 0 ? 0.5 : 2); hud(`LOOP ${dir < 0 ? "x1/2" : "x2"}`); return; }
    const l = clamp(dir < 0 ? loopLen / 2 : loopLen * 2, 1 / 32, 32); setLoopLen(l); hud(`DECK ${n + 1} AUTO LOOP ${frac(l)} BEATS`);
  };

  // ── pads ──
  const pickMode = (i: number) => {
    const m = MODE_KEYS[i];
    const next: Mode = mode === m.a && m.b !== m.a ? m.b : m.a;
    if (hold.current) padUp(hold.current.k);
    if ((mode === "sloop") && next !== "sloop" && d?.loop_active) tr(n, { action: "loop_exit" });
    setMode(next); setPhrase(null);
    if (next === "sloop") { const s = slices(); if (s && s.start + SLICE_DOMAIN[domain] < s.beats.length) { const p = { s: s.beats[s.start], e: s.beats[s.start + SLICE_DOMAIN[domain]] }; setPhrase(p); loopSet(p.s, p.e); } }
    hud(`DECK ${n + 1}: ${MODE_NAME[next]}`);
  };
  const slices = () => {
    const beats = detail?.grid?.beats ?? [];
    if (!d?.grid_valid || beats.length < 2) return null;
    const dom = SLICE_DOMAIN[domain];
    let bi = 0; while (bi + 1 < beats.length && beats[bi + 1] <= pos) bi++;
    const start = phrase ? Math.max(0, beats.findIndex((b) => b >= phrase.s - 1)) : bi - (bi % dom), per = dom / 8;
    return { start, per, beats, cur: clamp(Math.floor((bi - start) / per), 0, 7) };
  };
  const saveSlot = async (k: number, s0: number, e0: number) => {
    const id = d?.asset_id; if (!id) return;
    const c = await api.addMemoryCue(id, s0, e0);
    setSlotMap((a) => ({ ...a, [id]: (a[id] ?? Array(8).fill(null)).map((x, j) => (j === k ? c.id : x)) }));
    reload();
  };
  const padDown = async (k: number, kk: boolean) => {
    setPressed(k);
    const s = kk || shift, asset = d?.asset_id;
    try {
      switch (mode) {
        case "hot": {
          if (!asset) return;
          const c = hot[k];
          if (s) { used(); if (c) { await api.deleteCue(c.id); hud(`HOT CUE ${k + 1} DELETED`); reload(); } return; }
          if (c && c.loop_end_frame != null && c.loop_end_frame > c.frame + 16) { loopSet(c.frame, c.loop_end_frame); tr(n, { action: "seek", frame: Math.round(c.frame) }); }
          // SLIP on: playback jumps to the cue while the pad is held and returns to where the track would be on release
          else if (c) { tr(n, { action: "slip_jump", frame: c.frame, hold: true }); hold.current = { k, kind: "hot", own: false }; }
          else { await api.setHotcue(asset, k, Math.round(pos)); hud(`HOT CUE ${k + 1} SET`); reload(); }
          return;
        }
        case "pitch": {
          if (s) { used(); if (hot[k]) { setPitchCue(k); hud(`PITCH PLAY: HOT CUE ${k + 1}`); } return; }
          const slot = pitchCue != null && hot[pitchCue] ? pitchCue : hot.findIndex(Boolean), c = slot >= 0 ? hot[slot] : undefined;
          if (!c) { hud("PITCH PLAY: SET A HOT CUE FIRST"); return; }
          set("key_shift", n, PITCH[pitchRange][k]);
          tr(n, { action: "seek", frame: c.frame }); if (!d?.playing) tr(n, { action: "play", quantize: false });
          return;
        }
        case "saved": {
          if (!asset) return;
          const lp = slots[k];
          if (s) { used(); if (lp) { await api.deleteCue(lp.id); reload(); hud(`SAVED LOOP ${k + 1} CLEARED`); } return; }
          if (lp) { const on = d?.loop_active && Math.abs(d.loop_start_s * sr - lp.s) < sr * 0.01; if (on) tr(n, { action: "loop_exit" }); else { loopSet(lp.s, lp.e); tr(n, { action: "seek", frame: Math.round(lp.s) }); } }
          else if (d?.loop_active) { await saveSlot(k, d.loop_start_s * sr, d.loop_end_s * sr); hud(`LOOP SAVED TO PAD ${k + 1}`); }
          else hud("NO ACTIVE LOOP TO SAVE");
          return;
        }
        case "roll": {
          if (!has) return;
          const own = !d!.slip, b = ROLLS[rollWin + k];
          if (own) tr(n, { action: "slip", on: true });
          tr(n, { action: "loop", beats: b }); setLoopLen(b);
          hold.current = { k, kind: mode, own };
          return;
        }
        case "auto": {
          if (!has) return;
          const b = AUTOS[autoWin + k];
          if (d!.loop_active && autoLen === b) { tr(n, { action: "loop_exit" }); setAutoLen(null); } else { tr(n, { action: "loop", beats: b }); setAutoLen(b); setLoopLen(b); }
          return;
        }
        case "bank": {
          const t = bank[k];
          if (s) { used(); if (t) { setBank((a) => a.map((x, j) => (j === k ? null : x))); hud(`SCRATCH BANK ${k + 1} CLEARED`); } return; }
          if (!t) { if (!sel) { hud("SELECT A TRACK IN THE BROWSER FIRST"); return; } setBank((a) => a.map((x, j) => (j === k ? sel : x))); hud(`SCRATCH BANK ${k + 1} ◂ ${sel.title}`); return; }
          await api.loadDeck(n, t.id); hud(`DECK ${n + 1} ◂ ${t.title}`);
          return;
        }
        case "slicer": case "sloop": {
          const sl = slices();
          if (!sl) { hud("SLICER NEEDS A BEAT GRID"); return; }
          const a = sl.start + k * sl.per, b = a + sl.per;
          if (Math.ceil(b) >= sl.beats.length) return;
          const fa = sl.beats[Math.floor(a)] + (a % 1) * (sl.beats[Math.floor(a) + 1] - sl.beats[Math.floor(a)]);
          const fb = sl.beats[Math.floor(b)] + (b % 1) * ((sl.beats[Math.floor(b) + 1] ?? sl.beats[Math.floor(b)]) - sl.beats[Math.floor(b)]);
          const own = !d!.slip; if (own) tr(n, { action: "slip", on: true });
          loopSet(fa, fa + (fb - fa) * QUANT[quant]);
          tr(n, { action: "seek", frame: Math.round(fa) });
          hold.current = { k, kind: mode, own };
          return;
        }
        default: return;
      }
    } catch (e) { fail(e); }
  };
  function padUp(k: number) {
    setPressed(null);
    const h = hold.current; if (!h || h.k !== k) return; hold.current = null;
    if (h.kind === "hot") tr(n, { action: "slip_jump", frame: 0, hold: false });
    if (h.kind === "roll" || h.kind === "slicer") { tr(n, { action: "loop_exit" }); if (h.own) tr(n, { action: "slip", on: false }); }
    if (h.kind === "sloop") { if (h.own) tr(n, { action: "slip", on: false }); if (phrase) loopSet(phrase.s, phrase.e); else tr(n, { action: "loop_exit" }); }
  }
  const param = (dir: -1 | 1, kk: boolean) => {
    const s = sh(kk);
    switch (mode) {
      case "pitch":
        if (s) { const x = clamp(v("key_shift", n, 0) + dir, -12, 12); set("key_shift", n, x); hud(`DECK ${n + 1} KEY ${x > 0 ? "+" : ""}${x}`); }
        else { const r = clamp(pitchRange + dir, 0, 2); setPitchRange(r); hud(`PITCH PLAY RANGE ${PITCH_RANGE[r]}`); }
        return;
      case "roll":
        if (s) { if (d?.loop_active) { const len = (d.loop_end_s - d.loop_start_s) * sr; loopSet(d.loop_start_s * sr + dir * len, d.loop_end_s * sr + dir * len); hud(`ROLL ${dir < 0 ? "BACK" : "FORWARD"}`); } }
        else { const w = clamp(rollWin + dir, 0, ROLLS.length - 8); setRollWin(w); hud(`ROLL ${frac(ROLLS[w])} … ${frac(ROLLS[w + 7])}`); }
        return;
      case "auto": { const w = clamp(autoWin + dir, 0, AUTOS.length - 8); setAutoWin(w); hud(`AUTO LOOP ${frac(AUTOS[w])} … ${frac(AUTOS[w + 7])}`); return; }
      case "slicer": case "sloop":
        if (s) { const x = clamp(domain + dir, 0, SLICE_DOMAIN.length - 1); setDomain(x); hud(`SLICE SIZE: ${SLICE_DOMAIN[x]}-BEAT DOMAIN`); }
        else { const q = clamp(quant + dir, 0, QUANT.length - 1); setQuant(q); hud(`SLICER QUANTIZE ${frac(QUANT[q])}`); }
        return;
      default: hud(`PARAMETER: no function in ${MODE_NAME[mode]} mode`);
    }
  };
  const sl = mode === "slicer" || mode === "sloop" ? slices() : null;
  const padInfo = (k: number): { col: string; st: 0 | 1 | 2; aria: string; dead?: string } => {
    const pr = pressed === k;
    switch (mode) {
      case "hot": return { col: HOT[k], st: hot[k] ? 1 : 0, aria: hot[k] ? `hot cue ${k + 1} (SHIFT: delete)` : `set hot cue ${k + 1}` };
      case "pitch": { const semi = PITCH[pitchRange][k], cur = v("key_shift", n, 0); const c = pitchCue ?? hot.findIndex(Boolean);
        if (shift) return { col: c >= 0 && c === k ? WHITE : HOT[k], st: hot[k] ? (k === c ? 2 : 1) : 0, aria: `select hot cue ${k + 1} for Pitch Play` };
        return { col: semi === 0 ? WHITE : c >= 0 ? HOT[c] : "#6b7178", st: c >= 0 ? (semi === cur ? 2 : 1) : 0, aria: `Pitch Play ${semi > 0 ? "+" : ""}${semi} semitones` }; }
      case "saved": { const lp = slots[k], on = !!lp && !!d?.loop_active && Math.abs(d.loop_start_s * sr - lp.s) < sr * 0.01;
        return { col: "#5dde8c", st: lp ? (on ? 2 : 1) : 0, aria: lp ? `saved loop ${k + 1} (SHIFT: clear)` : `save the active loop to pad ${k + 1}` }; }
      case "roll": return { col: "#53cae6", st: pr ? 2 : 1, aria: `loop roll ${frac(ROLLS[rollWin + k])} beats (hold)` };
      case "auto": return { col: "#3b6bff", st: d?.loop_active && autoLen === AUTOS[autoWin + k] ? 2 : 1, aria: `auto loop ${frac(AUTOS[autoWin + k])} beats` };
      case "sampler": return { col: "#f28e90", st: 0, aria: `sampler slot ${k + 1}`, dead: "the sampler (SUBMOTIF has no sample player)" };
      case "bank": return { col: "#f28e90", st: bank[k] ? 1 : 0, aria: bank[k] ? `scratch bank ${k + 1}: load ${bank[k]!.title} (SHIFT: clear)` : `scratch bank ${k + 1}: assign the selected track` };
      default: return { col: mode === "sloop" ? "#f0eea4" : "#ff5a4a", st: sl ? (pr || sl.cur === k ? 2 : 1) : 0, aria: `slice ${k + 1} (hold)` };
    }
  };

  // ── search strip ──
  const stripRef = useRef<SVGRectElement>(null);
  const seekFrac = (f: number) => { if (has) tr(n, { action: "seek", frame: Math.round(clamp(f, 0, 0.999) * d!.duration_s * sr) }); };
  const stripAt = (e: React.PointerEvent) => { const b = stripRef.current!.getBoundingClientRect(); seekFrac((e.clientX - b.left) / b.width); };
  const prog = has && d!.duration_s > 0 ? d!.position_s / d!.duration_s : 0;
  const lit = Math.ceil(prog * 8 - 1e-6);
  const nearEnd = has && !!d?.playing && d!.duration_s - d!.position_s < 30;
  const modeIdx = MODE_KEYS.findIndex((m) => m.a === mode || m.b === mode);
  const dead = (why: string) => ({ disabled: true, title: NA(why) });

  return (
    <g transform={`translate(${ox} 0)`}>
      {/* browser */}
      <Encoder cx={18.6} cy={19.7} r={6.2} aria={`Deck ${n + 1} scroll / load (press: load, twice: instant doubles)`} valueText={browse.text}
        onTurn={(s) => browse.turn(s)} onPress={() => browse.press(n)} />
      <Key aria={`Deck ${n + 1} back (SHIFT: load prep)`} onPress={(k) => browse.back(sh(k))}>{keyArt(12.1, 37.2, 13, 6, WHITE, 1, 0.8)}</Key>
      {/* search strip + position LEDs */}
      {Array.from({ length: 8 }, (_, i) => <rect key={i} x={175.7 + i * 10.7} y={3.3} width={7.3} height={1.6} rx={0.4} fill={i < lit ? "#ff5a5a" : "#3a3c40"} filter={i < lit ? "url(#r1-led)" : undefined} />)}
      <g role="slider" tabIndex={has ? 0 : -1} aria-label={`Deck ${n + 1} search strip`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(prog * 100)}
        aria-disabled={!has} style={{ cursor: has ? "pointer" : undefined, touchAction: "none" }}
        onPointerDown={has ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } stripAt(e); } : undefined}
        onPointerMove={has ? (e) => { if (e.buttons & 1) stripAt(e); } : undefined}
        onKeyDown={has ? (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { seekFrac(prog + (e.key === "ArrowRight" ? 1 : -1) / 32); e.preventDefault(); } } : undefined}>
        <title>{`Deck ${n + 1} search: touch a point to jump there (${Math.round(prog * 100)} %)`}</title>
        <rect ref={stripRef} x={173.4} y={11.2} width={87.9} height={12.2} fill="transparent" />
      </g>
      {/* stop time, slip / motor off, censor / reverse */}
      <SKnob x={247.2} y={47} r={7.2} aria={`Deck ${n + 1} stop time`} value={Math.sqrt(brake / 6)} min={0} max={1} def={Math.sqrt(0.5 / 6)}
        format={(p) => (p < 0.02 ? "instant" : `${(6 * p * p).toFixed(2)} s`)} {...knobFinish("grey")} onChange={(p) => set("vinyl_brake", n, p < 0.02 ? 0 : 6 * p * p)} />
      <Key aria={`Deck ${n + 1} slip (SHIFT: motor ${motor ? "off" : "on"})`} on={!!d?.slip} title={`SLIP ${d?.slip ? "on" : "off"} · platter motor ${motor ? "on" : "OFF"}`} onPress={slipKey}>
        {keyArt(240.6, 68.3, 13.1, 12.9, BLUE, d?.slip ? 1 : 0, 1.2)}</Key>
      <Key aria={`Deck ${n + 1} censor (hold; SHIFT: reverse)`} on={!!d?.reverse} disabled={!has} onPress={censorDown} onRelease={censorUp}>
        {keyArt(240.6, 96.3, 13.1, 12.8, RED, d?.reverse ? (censor.current ? 1 : 2) : 0, 1.2)}</Key>

      {/* platter */}
      <g onPointerDown={() => has && setTouch(true)} onPointerUp={() => setTouch(false)} onPointerCancel={() => setTouch(false)}>
        <SJog cx={JX} cy={JY} r={JR} innerR={22.5} n={n} d={d} tr={tr} vinyl={motor || !d?.playing} sensitivity={torque === "high" ? 0.85 : 1} color={color} />
      </g>
      <Platter rot={rot} touch={touch} />

      {/* SHIFT, RANGE, pitch fader, bend */}
      <Key aria={`Deck ${n + 1} shift`} on={shift} title="SHIFT: hold, or tap to latch for the next control (the computer's Shift key works too)"
        onPress={() => { shDown.current = { t: Date.now(), used: false }; setHeld(true); }}
        onRelease={() => { const s = shDown.current; shDown.current = null; setHeld(false); if (s && !s.used && Date.now() - s.t < 400) setLatch((l) => !l); }}>
        {keyArt(14, 214, 13, 12.2, WHITE, shift ? 1 : 0, 1)}</Key>
      <Key aria={`Deck ${n + 1} pitch range ±${range}% (SHIFT: keylock ${d?.keylock ? "on" : "off"})`} on={!!d?.keylock} onPress={rangeKey}>
        {keyArt(202, 214, 14, 12.2, BLUE, d?.keylock ? 1 : 0, 1)}</Key>
      <rect x={227} y={211.2} width={4.2} height={1.8} rx={0.4} fill={Math.abs(ratePct) < 0.05 ? "#f4f8fb" : "#3a3c40"} style={{ pointerEvents: "none" }} />
      <SFader x={246.1} y={166} w={2.2} h={92} aria={`Deck ${n + 1} pitch`} value={ratePct} min={-range} max={range} def={0} invert centerDetent tickSide="none"
        capw={17.7} caph={19.5} capFill="url(#r1-pcap)" capLine="#7e8488" slotFill="transparent"
        format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} % (±${range}%)`}
        onChange={(x) => { setTp(x / range); if (has) tr(n, { action: "rate", rate: clamp(1 + x / 100, 0.25, 3) }); }} />
      {([-1, 1] as const).map((dir) => (
        <Key key={dir} aria={`Deck ${n + 1} pitch bend ${dir < 0 ? "−" : "+"}`} disabled={!has} onPress={() => bend(dir)} onRelease={() => has && tr(n, { action: "nudge", amount: 0 })}>
          {keyArt(dir < 0 ? 232 : 250.2, 292.7, 12, 7.1, WHITE, 1, 0.8)}</Key>
      ))}

      {/* CUE, SYNC, START/STOP */}
      <Key aria={`Deck ${n + 1} cue (SHIFT: play from the track start)`} on={has && !d!.playing && Math.abs(d!.position_s - d!.cue_s) < 0.03} disabled={!has} onPress={cueDown} onRelease={cueUp}>
        {keyArt(14, 243, 13, 6.2, WHITE, has ? 1 : 0, 0.8)}</Key>
      <Key aria={`Deck ${n + 1} sync (SHIFT: sync off)`} on={!!d?.sync} disabled={!has} onPress={sync}>{keyArt(34, 243, 13, 6.2, SYNC, d?.sync ? 1 : 0, 0.8)}</Key>
      <Key aria={`Deck ${n + 1} start / stop`} on={!!d?.playing} disabled={!has} title={`START/STOP: ${d?.playing ? "playing" : "stopped"}${nearEnd ? " · track ending" : ""}`} onPress={startStop}>
        <rect x={13.2} y={265.2} width={35.6} height={35.6} rx={2} fill="#08090a" />
        <rect x={14.4} y={266.4} width={33.2} height={33.2} rx={1.4} fill="#141518" stroke={nearEnd ? "#ff3b3b" : d?.playing ? "#5ecd80" : "#2f5a3c"} strokeWidth={1.4}
          filter={nearEnd || d?.playing ? "url(#r1-led)" : undefined}>{nearEnd && <animate attributeName="opacity" values="1;1;0.2;0.2" keyTimes="0;0.5;0.5;1" dur="0.6s" repeatCount="indefinite" />}</rect>
        {T(31, 283, "START·STOP", 2.6, "#e9eef2", 800)}
      </Key>

      {/* pad modes, pads, parameter */}
      {MODE_KEYS.map((m, i) => (
        <Key key={m.label} aria={`Deck ${n + 1} ${m.label} mode${m.b !== m.a ? ` (again: ${MODE_NAME[m.b]})` : ""}`} on={modeIdx === i} onPress={() => pickMode(i)}>
          {keyArt(MODEX[i] - 6.4, 243, 12.8, 10, m.col, modeIdx === i ? (mode === m.b && m.b !== m.a ? 2 : 1) : 0, 0.9)}</Key>
      ))}
      <g role="group" aria-label={`Deck ${n + 1} pads: ${MODE_NAME[mode]}`}>
        {PADY.flatMap((y, r) => PADX.map((x, c) => {
          const k = r * 4 + c, p = padInfo(k);
          return (
            <Key key={k} aria={`Deck ${n + 1} pad ${k + 1}: ${p.aria}`} on={p.st > 0} {...(p.dead ? dead(p.dead) : { onPress: (s: boolean) => padDown(k, s), onRelease: () => padUp(k) })}>
              {keyArt(x - 10.75, y - 10.75, 21.5, 21.5, p.col, pressed === k && p.st === 0 ? 1 : p.st, 1.6, undefined, 2.4, 0.16)}
            </Key>
          );
        }))}
      </g>
      {([-1, 1] as const).map((dir) => (
        <Key key={dir} aria={`Deck ${n + 1} parameter ${dir < 0 ? "left" : "right"}`} onPress={(k) => param(dir, k)}>{keyArt(dir < 0 ? 183 : 205, 244, 13, 6.5, WHITE, 1, 0.8)}</Key>
      ))}

      {/* loop section */}
      <Key aria={`Deck ${n + 1} loop on/off ${frac(loopLen)} beats (SHIFT: reloop)`} on={!!d?.loop_active} disabled={!has} onPress={loopOnOff}>
        {keyArt(184, 268, 32, 12, LOOPC, d?.loop_active ? 1 : 0, 1.2)}</Key>
      <Key aria={`Deck ${n + 1} loop x1/2 (SHIFT: loop in)`} on={loopIn != null} onPress={(k) => halfDouble(-1, k)}>{keyArt(184, 290, 12, 8, LOOPC, loopIn != null ? 2 : d?.loop_active ? 1 : 0, 0.8)}</Key>
      <Key aria={`Deck ${n + 1} loop x2 (SHIFT: loop out)`} onPress={(k) => halfDouble(1, k)}>{keyArt(204, 290, 12, 8, LOOPC, d?.loop_active ? 1 : 0, 0.8)}</Key>
    </g>
  );
}

// ───────────────────────────────────────────── unit ─────────────────────────────────────────────
export function RaneOneUnit({ n: _n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify } = useApp();
  const fail = (e: unknown) => notify(errText(e), "err");
  const [kbd, setKbd] = useState(false);
  useEffect(() => {
    const kd = (e: KeyboardEvent) => { if (e.key === "Shift") setKbd(true); };
    const ku = (e: KeyboardEvent) => { if (e.key === "Shift") setKbd(false); };
    const blur = () => setKbd(false);
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); };
  }, []);
  // software read-out (the laptop screen's role)
  const [msg, setMsg] = useState<{ text: string; at: number } | null>(null);
  const hud: Hud = (text) => setMsg({ text, at: Date.now() });
  useEffect(() => { if (!msg) return; const id = window.setTimeout(() => setMsg(null), 2600); return () => window.clearTimeout(id); }, [msg]);
  const [torque, setTorque] = useState<"high" | "low">("high");

  // Fixed hardware routing: deck 1 left of the crossfader, deck 2 right (front-panel REVERSE swaps them).
  const xa0 = v("xf_assign", 0, 0), xa1 = v("xf_assign", 1, 0);
  const xfRev = xa0 === 2 && xa1 === 1;
  useEffect(() => { if (!(xa0 === 1 && xa1 === 2) && !xfRev) { set("xf_assign", 0, 1); set("xf_assign", 1, 2); } }, [xa0, xa1]);

  // ── browser: SCROLL/LOAD, BACK (focus crates ↔ tracks), LOAD PREP, instant doubles ──
  const [lib, setLib] = useState<TrackSummary[]>([]), [all, setAll] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]), [crateIdx, setCrateIdx] = useState(0), [idx, setIdx] = useState(0);
  const [focus, setFocus] = useState<"tracks" | "crates">("tracks");
  const refresh = async () => {
    try { const ts = (await api.listTracks("")) ?? []; setAll(ts); setLib(ts); setIdx(0); } catch (e) { fail(e); }
    try { setCrates((await api.listCrates()) ?? []); } catch { setCrates([]); }
  };
  useEffect(() => { refresh(); }, []);
  const srcName = crateIdx === 0 ? "All tracks" : crates[crateIdx - 1]?.name ?? "All tracks";
  const cur = lib[clamp(idx, 0, Math.max(0, lib.length - 1))];
  const browseText = focus === "crates" ? `crates ▸ ${srcName}` : cur ? `${srcName} ${idx + 1}/${lib.length}: ${cur.title}${cur.artist ? ` – ${cur.artist}` : ""}` : `${srcName}: empty`;
  const turn = (s: number) => {
    if (focus === "crates") { const j = clamp(crateIdx + s, 0, crates.length); setCrateIdx(j); hud(`CRATES ▸ ${j === 0 ? "All tracks" : crates[j - 1].name}`); return; }
    if (!lib.length) { hud(`${srcName.toUpperCase()}: EMPTY`); return; }
    const j = clamp(idx + s, 0, lib.length - 1); setIdx(j); const c = lib[j];
    hud(`▸ ${j + 1}/${lib.length} ${c.title}${c.artist ? ` – ${c.artist}` : ""}${c.bpm ? ` · ${c.bpm.toFixed(1)}` : ""}`);
  };
  const lastLoad = useRef<[number, number]>([0, 0]);
  const pendingDbl = useRef<{ deck: number; asset: string; p0: number; t0: number; r: number } | null>(null);
  useEffect(() => {
    const p = pendingDbl.current; if (!p) return;
    const x = decks[p.deck]; if (x?.asset_id !== p.asset || !x.has_track) return;
    pendingDbl.current = null;
    tr(p.deck, { action: "seek", frame: Math.round((p.p0 + ((Date.now() - p.t0) / 1000) * p.r) * srOf(x)) });
    if (p.r > 0) tr(p.deck, { action: "play", quantize: false });
  }, [decks[0]?.asset_id, decks[1]?.asset_id, decks[0]?.has_track, decks[1]?.has_track]);
  const press = async (c: number) => {
    if (focus === "crates") {
      let pool = all; try { pool = (await api.listTracks("")) ?? all; setAll(pool); } catch { /* keep the last list */ }
      const ts = crateIdx === 0 ? pool : pool.filter((x) => crates[crateIdx - 1]?.members.includes(x.id));
      setLib(ts); setIdx(0); setFocus("tracks"); hud(`${srcName.toUpperCase()} · ${ts.length} TRACKS`); return;
    }
    const now = Date.now(), twice = now - lastLoad.current[c] < 450; lastLoad.current[c] = now;
    if (twice) { // Instant Doubles: the other deck's track, at its position, playing if it plays
      const o = decks[1 - c]; if (!o?.asset_id) return;
      const p = { deck: c, asset: o.asset_id, p0: o.position_s, t0: Date.now(), r: o.playing ? o.rate : 0 };
      try {
        if (decks[c]?.asset_id === o.asset_id) { tr(c, { action: "seek", frame: Math.round((p.p0 + ((Date.now() - p.t0) / 1000) * p.r) * srOf(o)) }); if (p.r > 0 && !decks[c]?.playing) tr(c, { action: "play", quantize: false }); }
        else { pendingDbl.current = p; await api.loadDeck(c, o.asset_id); }
        hud(`DECK ${c + 1}: INSTANT DOUBLES`);
      } catch (e) { pendingDbl.current = null; fail(e); }
      return;
    }
    if (!cur) { hud("NO TRACK SELECTED"); return; }
    if (decks[c]?.playing) { hud(`DECK ${c + 1} IS PLAYING`); return; }
    try { await api.loadDeck(c, cur.id); hud(`DECK ${c + 1} ◂ ${cur.title}`); } catch (e) { fail(e); }
  };
  const back = async (shift: boolean) => {
    if (!shift) {
      if (focus === "tracks") { try { setCrates((await api.listCrates()) ?? []); } catch { /* keep the last list */ } }
      setFocus((f) => (f === "tracks" ? "crates" : "tracks")); hud(focus === "tracks" ? `CRATES ▸ ${srcName}` : `TRACKS · ${srcName}`); return;
    }
    if (!cur) { hud("NO TRACK SELECTED"); return; }
    try { // LOAD PREP: add the selected track to the Prepare crate
      let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Prepare");
      if (!c) { const id = await api.createCrate("Prepare"); c = { id, name: "Prepare", members: [] }; }
      if (!c.members.includes(cur.id)) await api.setCrateMembers(c.id, [...c.members, cur.id]);
      hud(`PREPARE ◂ ${cur.title}`);
      setCrates((await api.listCrates()) ?? []);
    } catch (e) { fail(e); }
  };
  const browse: Browse = { text: browseText, turn, press, back };

  // ── FX: FX 1–3 (software FX unit 1, deck 1) / FX 4–6 (unit 2, deck 2) arm effects; the paddle routes them to its channel. The guide:
  // pressing a button activates one effect at a time, pressing and holding buttons activates several at once → a plain press
  // selects only that effect (or clears it), pressing while another key of the unit is held, or holding the key ≥ 0.45 s, adds /
  // removes it (up to 3 per unit). Engine: deck c's k-th selected effect runs on beat-FX unit 3c + k (beat_fx_target = the deck's
  // channel bit; unit order = chain order). The FX tempo is per channel (guide): AUTO follows that deck (beat_fx_tempo_deck), TAP
  // sets the unit's own tempo (beat_fx_unit_bpm) for the deck whose paddle was engaged last. DEPTH and BEAT apply to all effects. ──
  const [active, setActive] = useState<[number[], number[]]>([[], []]);   // armed slots per software unit, in selection order
  const [paddle, setPaddle] = useState<[number, number]>([0, 0]);   // 0 centre, 1 latched (LOCK), 2 momentary (ON)
  const [paddleAt, setPaddleAt] = useState<[number, number]>([0, 0]);
  const [beatIdx, setBeatIdx] = useState(3);
  const [fxDepth, setFxDepth] = useState(0.5);
  const [tapBpm, setTapBpm] = useState<[number, number]>([0, 0]);   // manual FX tempo per deck (0 = AUTO)
  const setPad = (c: number, p: number) => { setPaddle((a) => (c ? [a[0], p] : [p, a[1]])); setPaddleAt((a) => (c ? [a[0], Date.now()] : [Date.now(), a[1]])); };
  const fxTime = (type: number) => (type === 4 || type === 5 ? beatIdx / (BEATS.length - 1) : BEATS[beatIdx]);
  const fxTimeText = (type: number) => (type === 4 || type === 5 ? `SIZE ${Math.round(fxTime(type) * 100)}%` : `${frac(BEATS[beatIdx])} BEAT`);
  const tapDeck = paddleAt[1] > paddleAt[0] ? 1 : 0;              // the channel TAP works on: the deck whose paddle was used last
  const autoBpm = (c: number) => { const x = decks[c]; return x?.bpm ? x.bpm * (x.rate || 1) : 0; };
  const deckFxBpm = (c: number) => tapBpm[c] || autoBpm(c);
  type Eng = { c: number; k: number; type: number; at: number };
  const eng: Eng[] = [0, 1].filter((c) => paddle[c]).flatMap((c) => active[c].slice(0, 3).map((i, k) => ({ c, k, type: BANKS[c][i], at: paddleAt[c] })));
  const top = [...eng].sort((a, b) => b.at - a.at)[0];
  const unitKey = (u: number) => { const e = eng.find((x) => x.c * 3 + x.k === u); return e ? `${e.type}|${fxTime(e.type)}|${fxDepth}|${tapBpm[e.c]}` : "off"; };
  const lastKey = useRef<string[]>(Array(6).fill("off"));
  const engKey = [0, 1, 2, 3, 4, 5].map(unitKey).join("/");
  useEffect(() => {
    for (let u = 0; u < 6; u++) {
      const e = eng.find((x) => x.c * 3 + x.k === u), key = unitKey(u);
      if (key === lastKey.current[u]) continue;
      lastKey.current[u] = key;
      if (!e) { set("beat_fx_on", u, 0); continue; }
      set("beat_fx_type", u, e.type); set("beat_fx_time", u, fxTime(e.type)); set("beat_fx_depth", u, fxDepth); set("beat_fx_bands", u, 7);
      if (tapBpm[e.c] > 0) { set("beat_fx_unit_bpm", u, tapBpm[e.c]); set("beat_fx_tempo_deck", u, -1); } else { set("beat_fx_unit_bpm", u, 0); set("beat_fx_tempo_deck", u, e.c); }
      set("beat_fx_target", u, 1 << e.c); set("beat_fx_on", u, 1);
    }
  }, [engKey]);
  const fxHeld = useRef<[Set<number>, Set<number>]>([new Set(), new Set()]);   // FX keys currently down per unit (chord = several effects)
  const fxDown = useRef<Record<string, { at: number; added: boolean; multi: boolean }>>({});
  /** single: only this effect (or none when it was the only one); add: toggle it in the selection; ensure: make sure it is selected. */
  const fxToggle = (c: number, i: number, how: "single" | "add" | "ensure") => {
    const cur = active[c], has = cur.includes(i);
    const next = how === "single" ? (has && cur.length === 1 ? [] : [i]) : how === "ensure" ? (has ? cur : [...cur, i].slice(-3)) : has ? cur.filter((x) => x !== i) : [...cur, i].slice(-3);
    setActive((a) => (c ? [a[0], next] : [next, a[1]]));
    hud(next.length === 0 ? `FX UNIT ${c + 1} OFF` : `FX ${next.map((x) => c * 3 + x + 1).join(" + ")}: ${next.map((x) => FX_NAMES[BANKS[c][x]]).join(" > ")} ${fxTimeText(BANKS[c][next[next.length - 1]])} → DECK ${c + 1}${paddle[c] ? "" : " (paddle off)"}`);
  };
  const fxPress = (c: number, i: number) => {
    const others = [...fxHeld.current[c]].filter((x) => x !== i);
    fxHeld.current[c].add(i);
    fxDown.current[`${c}${i}`] = { at: Date.now(), added: others.length > 0, multi: others.length > 0 };
    if (others.length) { others.forEach((o) => { const q = fxDown.current[`${c}${o}`]; if (q) q.multi = true; }); fxToggle(c, i, "add"); }   // pressed while another key of the unit is held
  };
  const fxRelease = (c: number, i: number) => {
    fxHeld.current[c].delete(i);
    const d = fxDown.current[`${c}${i}`]; delete fxDown.current[`${c}${i}`];
    if (!d || d.added) return;
    fxToggle(c, i, d.multi ? "ensure" : Date.now() - d.at >= 450 ? "add" : "single");   // held ≥ 0.45 s adds to the selection, a plain press selects only this effect
  };
  const taps = useRef<number[]>([]);
  const tapT = useRef<{ t: number; timer: number } | null>(null);
  const tapDown = () => {
    const c = tapDeck, now = performance.now(), a = [...taps.current.filter((x) => now - x < 2500), now].slice(-5); taps.current = a;
    if (a.length >= 2) { const iv = (a[a.length - 1] - a[0]) / (a.length - 1); if (iv > 150 && iv < 2000) { const b = Math.round((60000 / iv) * 10) / 10; setTapBpm((q) => (c ? [q[0], b] : [b, q[1]])); hud(`DECK ${c + 1} FX TAP ${b.toFixed(1)} BPM`); } }
    else hud(`DECK ${c + 1} TAP: keep tapping (hold 1 s: AUTO)`);
    const timer = window.setTimeout(() => { setTapBpm((q) => (c ? [q[0], 0] : [0, q[1]])); taps.current = []; hud(`DECK ${c + 1} FX TEMPO AUTO`); }, 1000);
    tapT.current = { t: now, timer };
  };
  const tapUp = () => { if (tapT.current) window.clearTimeout(tapT.current.timer); tapT.current = null; };

  const paddleEl = (c: number) => {
    const x = c === 0 ? 313.65 : M(313.65), p = paddle[c], sounding = p > 0 && active[c].length > 0;
    const off = p === 1 ? -3 : p === 2 ? 3 : 0;
    const keyDown = (e: React.KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === " " || e.key === "Enter") { e.preventDefault(); setPad(c, p === 1 ? 0 : 1); }
      if (e.key === "ArrowDown" && !e.repeat) { e.preventDefault(); setPad(c, p === 1 ? 0 : 2); }
    };
    return (
      <g key={`pdl${c}`} role="slider" aria-label={`Effects paddle deck ${c + 1}`} aria-valuetext={["centre (off)", "latched on", "momentary on"][p]} tabIndex={0}
        onKeyDown={keyDown} onKeyUp={(e) => { if (e.key === "ArrowDown" && paddle[c] === 2) setPad(c, 0); }}>
        <title>{`Effects toggle deck ${c + 1}: push away (upper half) to latch, pull (hold the lower half) for momentary — sends FX ${c ? "4–6" : "1–3"} to deck ${c + 1}`}</title>
        <rect x={x - 1.3} y={164} width={2.6} height={1} rx={0.3} fill={p === 1 ? GREEN : "#1f5c2c"} style={{ pointerEvents: "none" }} />
        <rect x={x - 11} y={169.9 + off} width={22} height={8.1} rx={1.6} fill="url(#r1-paddle)" stroke="#55595c" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
        <rect x={x - 8} y={173.2 + off} width={16} height={1.5} rx={0.7} fill={sounding ? GREEN : "#2c6b3a"} filter={sounding ? "url(#r1-led)" : undefined} style={{ pointerEvents: "none" }} />
        <circle cx={x} cy={183.9} r={0.8} fill={p === 2 ? GREEN : "#1f5c2c"} style={{ pointerEvents: "none" }} />
        <rect x={x - 16} y={157.4} width={32} height={16.2} fill="transparent" style={{ cursor: "pointer" }} onClick={() => setPad(c, p === 1 ? 0 : 1)} />
        <rect x={x - 16} y={173.6} width={32} height={16.2} fill="transparent" style={{ cursor: "pointer" }}
          onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } setPad(c, p === 1 ? 0 : 2); }}
          onPointerUp={() => { if (p !== 1) setPad(c, 0); }} onPointerCancel={() => setPad(c, 0)} />
      </g>
    );
  };

  // ── mixer channel ──
  const [rev, setRev] = useState<[boolean, boolean]>([false, false]);   // front DECK 1 / 2 REVERSE (fader direction)
  const phys = (c: number) => { const f = v("fader", c, 1); return rev[c] ? 1 - f : f; };
  const toggleRev = (c: number) => { const p = phys(c), r = !rev[c]; set("fader", c, r ? 1 - p : p); setRev((a) => (c ? [a[0], r] : [r, a[1]])); };
  const nb = profile.bands.length, bands = nb ? [profile.bands[0], profile.bands[Math.floor((nb - 1) / 2)], profile.bands[nb - 1]] : []; // HIGH / MID / LOW of the active profile
  const strip = (c: number) => {
    const x = c === 0 ? 287.7 : M(287.7), fx = c === 0 ? 288 : M(288), cx = c === 0 ? 322.85 : M(322.85);
    const col = v("color", c, 0);
    return (
      <g key={c}>
        <SKnob x={x} y={17.7} r={7.6} aria={`Channel ${c + 1} level`} value={dbToPos(v("trim", c, 0), -24, 12) * 0.5 + 0.5} min={0} max={1} def={0.5} {...knobFinish("white")}
          format={(p) => (p <= 0.001 ? "−24.0 dB (min)" : dbFmt(posToDb(p * 2 - 1, -24, 12)))} onChange={(p) => set("trim", c, posToDb(p * 2 - 1, -24, 12))} />
        {bands.map((b, i) => {
          if (!b) return null;
          const lo = b.kill ? -26 : b.min, val = Math.max(v(b.control, c, 0), b.min);
          return <SKnob key={b.control} x={x} y={[45.8, 73.1, 100.8][i]} r={7.6} aria={`Channel ${c + 1} ${["High", "Mid", "Low"][i]}`} value={dbToPos(val, lo, b.max)} min={-1} max={1} def={0}
            format={(p) => (b.kill && p <= -0.999 ? "kill (OFF)" : dbFmt(posToDb(p, lo, b.max)))} {...knobFinish("white")}
            onChange={(p) => set(b.control, c, b.kill && p <= -0.999 ? -80 : posToDb(p, lo, b.max))} />;
        })}
        <SKnob x={x} y={135.7} r={7.6} aria={`Channel ${c + 1} LP/HP filter`} value={col} min={-1} max={1} def={0} {...knobFinish("blue")}
          format={(y) => (Math.abs(y) < 0.02 ? "off" : y < 0 ? `LP ${Math.round(-y * 100)}%` : `HP ${Math.round(y * 100)}%`)}
          onChange={(y) => { if (v("color_fx", 0, 0) !== 0) set("color_fx", 0, 0); set("color", c, Math.abs(y) < 0.02 ? 0 : y); }} />
        <Meter x={c === 0 ? 315.6 : M(315.6)} peak={t?.decks?.[c]?.peak ?? 0} label={`Channel ${c + 1} level meter`} />
        <Key aria={`Channel ${c + 1} cue`} on={v("cue", c, 0) > 0.5} onPress={() => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1)}>
          {keyArt(cx - 6.05, 204.1, 12.1, 7.1, AMBER, v("cue", c, 0) > 0.5 ? 1 : 0, 0.8)}</Key>
        <SFader x={fx - 1.2} y={209} w={2.4} h={47} aria={`Fader ${c + 1}${rev[c] ? " (reversed)" : ""}`} value={phys(c)} min={0} max={1} def={rev[c] ? 0 : 1} tickSide="none"
          capw={22} caph={9} capFill="url(#r1-fcap)" capLine="#f2f4f5" slotFill="transparent" format={(p) => `${Math.round(p * 100)}%${rev[c] ? " (reversed)" : ""}`}
          onChange={(p) => set("fader", c, rev[c] ? 1 - p : p)} />
      </g>
    );
  };
  const split = v("output_mode", 0, 0) === 3;
  const xfIdx = Math.max(0, XF_IDX.indexOf(v("xf_curve", 0, 0))), chIdx = Math.max(0, CH_IDX.indexOf(v("fader_curve", 0, 0)));
  const fknob = { skirt: "#0a0a0b", face: "url(#r1-knurl)", capFill: "url(#r1-grey)", pointer: "#f2f4f5", tick: "none", ring: "#2c2e32", capScale: 1 } as const;
  const deadF = (x: number, aria: string, why: string) => <SKnob key={aria} x={x} y={FY + 27} r={5.6} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} {...fknob} />;
  const fxOn = !!top;

  return (
    <Unit w={W} h={H} bg={BG} label="ONE two-deck motorised DJ controller" className="lic-unit">
      <Panel />
      {/* rear strip controls */}
      <Key aria="Power" disabled title={NA("power switch (the controller's power)")}><circle cx={30.5} cy={10} r={3.6} fill="#2a2c30" stroke="#55585d" strokeWidth={0.4} /><circle cx={30.5} cy={10} r={1.6} fill="none" stroke="#8a8d91" strokeWidth={0.4} /></Key>
      <Toggle x={319} y={10.4} pos={torque === "high" ? 0 : 1} labels={["HIGH", "LOW"]} aria={`Motor torque ${torque}`}
        title={`MOTOR TORQUE: ${torque === "high" ? "HIGH — heavier, stronger \"modern\" feel" : "LOW — lighter, \"classic\" feel"} (platter spin-up and scratch feel)`}
        onPick={(i) => { const x = i === 0 ? "high" : "low"; setTorque(x); hud(`MOTOR TORQUE ${x.toUpperCase()}`); }} />
      {[349.7, 369].map((x, i) => <g key={x}><title>{NA(`USB port ${i ? "B" : "A"} (computer connection; SUBMOTIF is the software)`)}</title>
        <rect x={x - 3.2} y={6.8} width={6.4} height={6} rx={0.8} fill="#0a0a0b" stroke="#55585d" strokeWidth={0.4} /><rect x={x - 1.8} y={8.2} width={3.6} height={2.6} fill="#c9a24a" /></g>)}
      {[536, 582].map((x, i) => <Toggle key={x} x={x} y={10.4} pos={0} labels={["LINE", "PHONO"]} aria={`Deck ${i + 1} line/phono selector`} title={NA("phono / line inputs (each channel plays its SUBMOTIF deck)")} />)}

      <g transform={`translate(0 ${RY})`}>
        {[0, 1].map((i) => (
          <Deck key={i} n={i} ox={i ? DX : 0} d={decks[i]} tr={tr} color={colors[i]} v={v} set={set} hud={hud} kbd={kbd} torque={torque} sel={cur} browse={browse} />
        ))}

        {/* mixer */}
        {strip(0)}{strip(1)}
        {[319.1, M(319.1)].map((x, c) => <g key={x}><title>{NA("deck source selector — each channel plays its SUBMOTIF deck (USB B / LINE inputs not available)")}</title>
          <g className="s-push dead" role="button" aria-label={`Deck ${c + 1} source (USB A)`} aria-disabled>
            <rect x={x - 8.2} y={8.6} width={7.4} height={5} rx={2.5} fill="#cfd4d8" stroke="#6c7176" strokeWidth={0.3} /></g></g>)}
        <Meter x={323.5} peak={t?.master_peak?.[0] ?? 0} label="Main level meter L" />
        <Meter x={M(323.5)} peak={t?.master_peak?.[1] ?? 0} label="Main level meter R" />
        <SKnob x={MX} y={37.3} r={7.4} aria="Main level" value={lvlToPos(v("master_db", 0, 0))} min={0} max={1} def={1} {...knobFinish("white")}
          format={(p) => dbFmt(posToLvl(p))} onChange={(p) => set("master_db", 0, posToLvl(p))} />
        <SKnob x={MX} y={64.75} r={7.4} aria="Booth level" value={lvlToPos(v("booth_db", 0, 0))} min={0} max={1} def={1} {...knobFinish("white")}
          title={`Booth level: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`} format={(p) => dbFmt(posToLvl(p))} onChange={(p) => set("booth_db", 0, posToLvl(p))} />
        <SKnob x={319.5} y={92.2} r={7.4} aria="FX depth" value={fxDepth} min={0} max={1} def={0.5} {...knobFinish("blue")}
          format={(y) => `${Math.round(y * 100)}% wet`} onChange={setFxDepth} />
        <Key aria={`FX tap (deck ${tapDeck + 1}: ${tapBpm[tapDeck] > 0 ? `TAP ${tapBpm[tapDeck].toFixed(1)}` : `AUTO ${deckFxBpm(tapDeck).toFixed(1)}`} BPM; hold 1 s: AUTO)`} on={tapBpm[tapDeck] > 0} onPress={tapDown} onRelease={tapUp}>
          {keyArt(330.6, 100.8, 12.4, 7.1, WHITE, 1, 0.8)}</Key>
        <Encoder cx={354.6} cy={93.1} r={6} aria="FX beat" valueText={`${frac(BEATS[beatIdx])} beat`}
          onTurn={(s) => { const j = clamp(beatIdx + s, 0, BEATS.length - 1); setBeatIdx(j); hud(`FX BEAT ${frac(BEATS[j])}`); }} />
        {[0, 1].map((c) => [0, 1, 2].map((i) => {
          const x = [318.8, MX, 355.1][i], y = c ? 136.6 : 118.5, on = active[c].includes(i);
          return (
            <Key key={`${c}${i}`} aria={`FX ${c * 3 + i + 1} ${FX_NAMES[BANKS[c][i]]}`} on={on} title={`FX ${c * 3 + i + 1}: ${FX_NAMES[BANKS[c][i]]} (software FX unit ${c + 1} → deck ${c + 1} paddle; press = this effect only, press and hold or press while another FX key of the unit is held = several effects at once, up to 3)`}
              onPress={() => fxPress(c, i)} onRelease={() => fxRelease(c, i)}>
              {keyArt(x - 6.2, y, 12.4, 7.5, AMBER, on ? (paddle[c] ? 1 : 2) : 0, 0.8)}</Key>
          );
        }))}
        {paddleEl(0)}{paddleEl(1)}
        <SFader x={314} y={293.5} w={45.6} h={2.2} horizontal aria={`Crossfader${xfRev ? " (reversed)" : ""}`} value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} tickSide="none"
          capw={7} caph={24} capFill="url(#r1-xcap)" capLine="#ffffff" slotFill="transparent" onChange={(x) => set("xf_pos", 0, x)} />

        {/* software read-out (what the laptop screen shows) */}
        {(msg || fxOn) && (
          <g style={{ pointerEvents: "none" }} aria-live="polite">
            <rect x={292} y={258.2} width={89.4} height={7.4} rx={1.2} fill="#000" opacity={0.85} stroke="#4bb6ef" strokeWidth={0.3} />
            <text x={MX} y={263} fontSize={2.6} fill="#d7ecff" fontWeight={700} textAnchor="middle" fontFamily={FONT}>
              {(() => { const s = msg?.text ?? (top ? `FX ${eng.map((e) => `${FX_NAMES[e.type]} → CH ${e.c + 1}`).join(" · ")} · ${fxTimeText(top.type)} · ${deckFxBpm(top.c).toFixed(1)} BPM` : ""); return s.length > 52 ? s.slice(0, 51) + "…" : s; })()}
            </text>
          </g>
        )}
      </g>

      {/* front face */}
      <Toggle x={40} y={FY + 36.6} pos={0} labels={["OFF", "ON"]} aria="Mic 1 on/off" title={NA("microphone input")} />
      {deadF(55.5, "Mic 1 level", "microphone input")}{deadF(80.2, "Mic 1 low", "microphone input")}{deadF(104.4, "Mic 1 high", "microphone input")}
      <Toggle x={131} y={FY + 36.6} pos={1} labels={["AUX", "OFF", "MIC 2"]} aria="Mic 2 / aux selector" title={NA("microphone / AUX input")} />
      {deadF(147.6, "Mic 2 / aux level", "microphone / AUX input")}{deadF(172.2, "Mic 2 / aux low", "microphone / AUX input")}{deadF(195.9, "Mic 2 / aux high", "microphone / AUX input")}
      {[0, 1].map((c) => <Toggle key={c} x={c ? 310 : 267.4} y={FY + 36.6} pos={rev[c] ? 1 : 0} labels={["OFF", "ON"]} aria={`Deck ${c + 1} fader reverse`}
        title={`Deck ${c + 1} fader reverse: ${rev[c] ? "ON" : "OFF"}`} onPick={() => toggleRev(c)} />)}
      <SKnob x={288} y={FY + 27} r={5.6} aria="Deck contour" value={chIdx} min={0} max={2} def={1} {...fknob} format={(y) => ["slow (smooth)", "medium", "fast (sharp cut)"][Math.round(y)]}
        onChange={(y) => set("fader_curve", 0, CH_IDX[Math.round(y)])} />
      <SKnob x={386.6} y={FY + 27} r={5.6} aria="Crossfader contour" value={xfIdx} min={0} max={2} def={1} {...fknob} format={(y) => ["slow (smooth fade)", "medium", "fast (sharp cut)"][Math.round(y)]}
        onChange={(y) => set("xf_curve", 0, XF_IDX[Math.round(y)])} />
      <Toggle x={407.7} y={FY + 36.6} pos={xfRev ? 1 : 0} labels={["OFF", "ON"]} aria="Crossfader reverse" title={`Crossfader reverse (deck 1 on the right, deck 2 on the left): ${xfRev ? "ON" : "OFF"}`}
        onPick={() => { set("xf_assign", 0, xfRev ? 1 : 2); set("xf_assign", 1, xfRev ? 2 : 1); }} />
      <SKnob x={483.8} y={FY + 27} r={5.6} aria="Cue mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5} {...fknob}
        format={(y) => (y < 0.02 ? "CUE" : y > 0.98 ? "PGM" : `${Math.round((1 - y) * 100)}% cue / ${Math.round(y * 100)}% program`)} onChange={(y) => set("cue_mix", 0, y)} />
      <Toggle x={510} y={FY + 36.6} pos={split ? 1 : 0} labels={["OFF", "ON"]} aria="Cue split" title={`Cue split (cue left / program right, mono): ${split ? "ON" : "OFF"}`} onPick={() => set("output_mode", 0, split ? 0 : 3)} />
      <SKnob x={537.3} y={FY + 27} r={5.6} aria="Cue level" value={lvlToPos(v("cue_db", 0, 0))} min={0} max={1} def={lvlToPos(-12)} {...fknob}
        format={(p) => dbFmt(posToLvl(p))} onChange={(p) => set("cue_db", 0, posToLvl(p))} />
    </Unit>
  );
}
