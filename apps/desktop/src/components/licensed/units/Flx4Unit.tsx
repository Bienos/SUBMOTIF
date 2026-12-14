// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) two-deck DJ controller top panel
// (DDJ-FLX4 class, 482 × 272.8 mm per the operating instructions' specifications).
// Geometry: measured on the manufacturer's official top-down product render (left deck + mixer + effects, 3.095 px/mm)
// and cross-checked against the operating instructions' "Top panel" drawing; the right deck is the left deck
// translated (as drawn in the manual). Colours sampled from the same render. No manufacturer or software logos.
// Behaviour follows the operating instructions (rekordbox for Mac/Windows functions, Serato extras where rekordbox has
// none). Everything the app can honour is bound; the rest stays drawn but disabled with the reason. Pad FX (one engine FX
// unit per deck: units 1 and 2), Release FX (unit 3) and the Smart Fader edge echo (unit 4) run on their own beat FX units
// beside the BEAT FX section (unit 0), so they no longer borrow and restore it and can sound together with it.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, TrackDetail, TrackSummary } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SJog, SKnob, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { ControllerProps, dbFmt, NA, S, V } from "./common";

const W = 482, H = 272.8, DX = 319.6;          // right deck = left deck translated by DX
const JX = 83.2, JY = 112.4, JR = 71;            // jog centre / radius (deck-local)
const OR = "#ff9a33", ORD = "#5a3519", LIME = "#d0f621", LEG = "#d2d2d2", SUB = "#9c9c9c";
const PADX = [49.4, 71.8, 94.2, 116.6];
const PAD_ROWS = [221, 243.5];
const RANGES = [6, 10, 16, 100];                  // ±6 / ±10 / ±16 / WIDE (rate clamps to the engine's 0.25…4)
// rekordbox Active Loop: the flag lives in the library (`cues[i].active`, written with `api.setCueActive`). Flags kept by
// older builds in local storage (`activeloops.<asset>`) are moved into the library once, when the track is loaded.
const migrateActive = async (asset: string, cues: CueInfo[]): Promise<boolean> => {
  let ids: string[] = [];
  try {
    const raw = localStorage.getItem(`activeloops.${asset}`);
    if (raw == null) return false;
    localStorage.removeItem(`activeloops.${asset}`);
    const j = JSON.parse(raw);
    if (Array.isArray(j)) ids = j.filter((x): x is string => typeof x === "string");
  } catch { return false; }
  const todo = cues.filter((c) => ids.includes(c.id) && c.loop_end_frame != null && c.loop_end_frame > c.frame && !c.active);
  for (const c of todo) await api.setCueActive(c.id, true).catch(() => undefined);
  if (todo.length) activeChanged(asset);
  return todo.length > 0;
};
/** Tell every open unit that a track's Active Loop flags changed (they reload its cues). */
const activeChanged = (asset: string) => window.dispatchEvent(new CustomEvent("submotif:active-loops", { detail: asset }));
const LOOPS = [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32]; // Beat Loop pads (manual p.64)
const JUMP = [-1, 1, -2, 2, -4, 4, -8, 8];        // Beat Jump pads, default set (manual p.59)
const KEYS = [4, 5, 6, 7, 0, 1, 2, 3];            // Keyboard / Key Shift pads, default (manual p.63/65)
const LET = "ABCDEFGH";
const FX_NAMES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL", "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS"];
const BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];
const SIZES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const PITCHES = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
const paramList = (type: number) => (type === 4 || type === 5 ? SIZES : type === 13 ? PITCHES : BEATS);
const frac = (b: number) => (b >= 1 ? `${b}` : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
const fxParam = (type: number, x: number) => (type === 4 || type === 5 ? `${Math.round(x * 100)}%` : type === 13 ? `${x > 0 ? "+" : ""}${Math.round(x * 100)}%` : `${frac(x)} beat`);
type PadFx = { name: string; type: number; time: number };
const pf = (name: string, type: number, time: number): PadFx => ({ name, type, time });
// Pad FX banks (A–H, I–P with SHIFT; Q–X, Y–AF with SHIFT in Pad FX mode 2). rekordbox lets the user assign these;
// this is SUBMOTIF's fixed default set built from the engine's beat FX types.
const PAD_FX: PadFx[][][] = [
  [[pf("ECHO 1/4", 1, 1 / 4), pf("ECHO 1/2", 1, 1 / 2), pf("ECHO 1", 1, 1), pf("DELAY 1/2", 0, 1 / 2), pf("ROLL 1/4", 11, 1 / 4), pf("ROLL 1/2", 11, 1 / 2), pf("ROLL 1", 11, 1), pf("TRANS 1/4", 10, 1 / 4)],
   [pf("FILTER 4", 8, 4), pf("FLANGER 8", 6, 8), pf("PHASER 8", 7, 8), pf("REVERB 60%", 4, 0.6), pf("SPIRAL 1/2", 3, 1 / 2), pf("PING PONG 1/2", 2, 1 / 2), pf("PITCH +50%", 13, 0.5), pf("VINYL BRAKE 1", 14, 1)]],
  [[pf("TRIPLET ROLL 1/2", 12, 1 / 2), pf("TRIPLET FILTER 2", 9, 2), pf("HELIX 1", 15, 1), pf("MOBIUS 4", 16, 4), pf("SHIMMER 70%", 5, 0.7), pf("ECHO 3/4", 1, 3 / 4), pf("ROLL 1/8", 11, 1 / 8), pf("TRANS 1/8", 10, 1 / 8)],
   [pf("DELAY 1", 0, 1), pf("ECHO 2", 1, 2), pf("PING PONG 1", 2, 1), pf("SPIRAL 1", 3, 1), pf("FILTER 1", 8, 1), pf("FLANGER 2", 6, 2), pf("PITCH −50%", 13, -0.5), pf("VINYL BRAKE 2", 14, 2)]],
];
// Smart CFX presets (SUBMOTIF equivalents: one knob drives the channel's sound-colour effect of the preset type).
const SMART_CFX = [{ name: "DUB ECHO", fx: 5, res: 0.6 }, { name: "SPACE", fx: 4, res: 0.6 }, { name: "SWEEP", fx: 3, res: 0.55 },
  { name: "CRUSH", fx: 1, res: 0.5 }, { name: "NOISE", fx: 2, res: 0.5 }, { name: "FILTER (RES)", fx: 0, res: 0.8 }];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
// Knob tapers: EQ/TRIM have 0 dB at 12 o'clock (−26…0…+6 and −∞…0…+9 as printed); level knobs are audio-taper.
const dbToPos = (db: number, lo: number, hi: number) => (db <= 0 ? -Math.min(1, db / lo) : Math.min(1, db / hi));
const posToDb = (p: number, lo: number, hi: number) => (p <= 0 ? -p * lo : p * hi);
const lvlToPos = (db: number) => (db <= -59.5 ? 0 : Math.min(1, Math.pow(10, db / 40)));
const posToLvl = (p: number) => (p <= 0.0011 ? -60 : Math.max(-60, 40 * Math.log10(p)));
type Mode = "hot" | "kb" | "fx1" | "fx2" | "jump" | "loop" | "sampler" | "key";
type Hud = (s: string) => void;
type FxCfg = { type: number; time: number; target: number; on: number };
type Override = (owner: string, cfg: FxCfg | null) => void;

// Unit-specific paints (ids prefixed flx4-).
const BG = `<defs>
<linearGradient id="flx4-deck" x1="0" y1="0" x2=".45" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".35" stop-color="#383838"/><stop offset="1" stop-color="#2b2b2b"/></linearGradient>
<linearGradient id="flx4-mix" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2d2d2d"/><stop offset="1" stop-color="#202020"/></linearGradient>
<radialGradient id="flx4-orange" cx="45%" cy="40%" r="60%"><stop stop-color="#ffc07e"/><stop offset=".6" stop-color="#ff9a3c"/><stop offset="1" stop-color="#e2740f"/></radialGradient>
<radialGradient id="flx4-orange-off" cx="45%" cy="40%" r="60%"><stop stop-color="#94592a"/><stop offset="1" stop-color="#5c3313"/></radialGradient>
<radialGradient id="flx4-dark" cx="40%" cy="35%" r="70%"><stop stop-color="#4a4a4a"/><stop offset="1" stop-color="#151515"/></radialGradient>
<radialGradient id="flx4-spin" cx="50%" cy="50%" r="50%"><stop stop-color="#1c2023"/><stop offset=".7" stop-color="#0b0d0f"/><stop offset="1" stop-color="#050607"/></radialGradient>
<linearGradient id="flx4-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0c0c0c"/><stop offset=".3" stop-color="#3a3d40"/><stop offset=".5" stop-color="#101112"/><stop offset=".7" stop-color="#3a3d40"/><stop offset="1" stop-color="#0c0c0c"/></linearGradient>
<radialGradient id="flx4-knurl" cx="50%" cy="50%" r="50%"><stop offset=".8" stop-color="#1b1b1b"/><stop offset=".92" stop-color="#2a2a2a"/><stop offset="1" stop-color="#0e0e0e"/></radialGradient>
<radialGradient id="flx4-kcap" cx="40%" cy="30%" r="75%"><stop stop-color="#3d3d3d"/><stop offset="1" stop-color="#121212"/></radialGradient>
<radialGradient id="flx4-platter" cx="45%" cy="40%" r="60%"><stop stop-color="#474747"/><stop offset="1" stop-color="#383838"/></radialGradient>
<linearGradient id="flx4-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3c3c"/><stop offset=".45" stop-color="#232323"/><stop offset=".55" stop-color="#1a1a1a"/><stop offset="1" stop-color="#303030"/></linearGradient>
<linearGradient id="flx4-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#3c3c3c"/><stop offset=".45" stop-color="#232323"/><stop offset=".55" stop-color="#1a1a1a"/><stop offset="1" stop-color="#303030"/></linearGradient>
<linearGradient id="flx4-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#343434"/><stop offset="1" stop-color="#1d1d1d"/></linearGradient>
</defs>`;

/** Printed legend centred on (x, yc). */
const T = (x: number, yc: number, s: ReactNode, size = 2.8, fill = LEG, weight = 600, anchor: "start" | "middle" | "end" = "middle") =>
  <Label x={x} y={yc + size * 0.36} size={size} fill={fill} weight={weight} anchor={anchor}>{s}</Label>;
/** Boxed second-function legend (filled = printed solid box). */
const Box = (x: number, yc: number, w: number, s: string, filled = false, size = 2.2) => (
  <g key={`${x}-${yc}-${s}`}>
    <rect x={x - w / 2} y={yc - 1.65} width={w} height={3.3} rx={0.5} fill={filled ? "#8e8e8e" : "none"} stroke={filled ? "none" : "#8a8a8a"} strokeWidth={0.3} />
    {T(x, yc, s, size, filled ? "#1c1c1c" : SUB, 700)}
  </g>
);
const at = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const [x0, y0] = at(cx, cy, r, a0), [x1, y1] = at(cx, cy, r, a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};
/** LED blink (SVG animation, so it works inside any paint). */
const Blink = ({ on }: { on?: boolean }) => (on ? <animate attributeName="opacity" values="1;1;0.15;0.15" keyTimes="0;0.5;0.5;1" dur="0.8s" repeatCount="indefinite" /> : null);

/** A hardware key: press/release semantics (pointer or Space/Enter), aria state, and its own artwork as children. */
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

/** Round orange LED key (IN / OUT / SMART CFX / SMART FADER / ON/OFF): translucent cap lit or dim, dark bezel. */
const orangeArt = (cx: number, cy: number, r: number, bezel: number, on: boolean, blink?: boolean, text?: string[]) => (
  <>
    <circle cx={cx} cy={cy} r={bezel} fill="#181818" stroke="#3c3c3c" strokeWidth={0.4} />
    <g><Blink on={blink} /><circle cx={cx} cy={cy} r={r} fill={on || blink ? "url(#flx4-orange)" : "url(#flx4-orange-off)"} stroke="#1a0d04" strokeWidth={0.3} /></g>
    {text && <>
      <circle cx={cx} cy={cy} r={r * 0.72} fill="#1b1714" />
      {text.map((t, i) => <Label key={t} x={cx} y={cy + (i - (text.length - 1) / 2) * 2 + 0.7} size={1.9} fill={on ? "#ffd2a6" : "#a07a5a"} weight={800}>{t}</Label>)}
    </>}
  </>
);
/** Rectangular key with orange LED outline + legend (mode keys, channel CUE). */
const ledRect = (x: number, y: number, w: number, h: number, text: string, on: boolean, blink?: boolean, size = 2.6) => (
  <>
    <rect x={x - 0.7} y={y - 0.7} width={w + 1.4} height={h + 1.4} rx={1.2} fill="#121212" stroke="#3a3a3a" strokeWidth={0.3} />
    <rect x={x} y={y} width={w} height={h} rx={0.8} fill="url(#flx4-key)" />
    <g><Blink on={blink} />
      <rect x={x + 0.3} y={y + 0.3} width={w - 0.6} height={h - 0.6} rx={0.6} fill="none" stroke={on || blink ? OR : ORD} strokeWidth={0.6} filter={on ? "url(#glow)" : undefined} />
      {T(x + w / 2, y + h / 2, text, size, on || blink ? "#ffc58c" : "#8a6a4c", 800)}
    </g>
  </>
);
/** Plain dark rubber key (LOAD, FX SELECT, BEAT ◀▶, SHIFT, CALL). */
const darkRect = (x: number, y: number, w: number, h: number, glyph?: ReactNode) => (
  <>
    <rect x={x - 0.8} y={y - 0.8} width={w + 1.6} height={h + 1.6} rx={1.2} fill="#0e0e0e" stroke="#3a3a3a" strokeWidth={0.3} />
    <rect x={x} y={y} width={w} height={h} rx={0.8} fill="url(#flx4-key)" stroke="#050505" strokeWidth={0.3} />
    {glyph}
  </>
);
const tri = (cx: number, cy: number, s: number, dir: "l" | "r" | "u" | "d", fill = "#e8e8e8") => {
  const p = dir === "l" ? `${cx + s * 0.6},${cy - s * 0.7} ${cx + s * 0.6},${cy + s * 0.7} ${cx - s * 0.7},${cy}` : dir === "r" ? `${cx - s * 0.6},${cy - s * 0.7} ${cx - s * 0.6},${cy + s * 0.7} ${cx + s * 0.7},${cy}`
    : dir === "u" ? `${cx - s * 0.8},${cy + s * 0.5} ${cx + s * 0.8},${cy + s * 0.5} ${cx},${cy - s * 0.6}` : `${cx - s * 0.8},${cy - s * 0.5} ${cx + s * 0.8},${cy - s * 0.5} ${cx},${cy + s * 0.6}`;
  return <polygon points={p} fill={fill} />;
};
/** Printed headphones glyph. */
const phones = (x: number, yc: number) => <path d={`M${x - 1.1} ${yc + 0.9}v-1a1.1 1.1 0 0 1 2.2 0v1M${x - 1.25} ${yc + 0.2}h0.5v1.1h-0.5zM${x + 0.75} ${yc + 0.2}h0.5v1.1h-0.5z`} stroke={LEG} strokeWidth={0.35} fill={LEG} fillOpacity={0} />;
/** FLX4 knob finish. */
const knob = { skirt: "#090909", face: "url(#flx4-knurl)", capFill: "url(#flx4-kcap)", pointer: "#f4f4f4", tick: "none", ring: "#3a3a3a", capScale: 1.18 } as const;

/** Static artwork (body, panels, printed legends, scales, housings). */
function Panel() {
  const deck = (ox: number) => (
    <g transform={`translate(${ox} 0)`}>
      {T(21.8, 15.3, "IN", 3)}{T(47.2, 15.3, "OUT", 3)}{T(73, 17.3, "4 BEAT/EXIT", 3.2)}
      {T(109.4, 17.3, "CUE/LOOP", 3.2)}{T(109.4, 22.4, "CALL", 3.2)}{T(144.6, 17.3, "− MASTER", 3.2)}
      <path d="M29.6 27.1H39.4M55 27.1H66.9M104.1 27.1H114.7" stroke="#0c0c0c" strokeWidth={0.9} />
      {Box(21.8, 40, 10, "IN ADJ", true)}{Box(47.2, 40, 13, "OUT ADJ", true)}{Box(73, 38, 11, "ACTIVE")}
      {T(98.9, 33.8, "1/2X", 2.2, SUB)}{T(119.9, 33.8, "2X", 2.2, SUB)}{Box(109.6, 33.2, 8.4, "LOOP", true)}
      {Box(98.9, 38, 9, "DEL")}{Box(119.9, 38, 11.6, "MEMORY")}{Box(144.6, 38, 17.6, "TEMPO RANGE")}
      {/* jog recess */}
      <circle cx={JX} cy={JY} r={JR + 1.2} fill="#161616" stroke="#4a4a4a" strokeWidth={0.4} />
      {/* SEARCH legend */}
      <g transform={`rotate(-45.8 ${at(JX, JY, 74.6, -45.8)[0]} ${at(JX, JY, 74.6, -45.8)[1]})`}>
        <rect x={at(JX, JY, 74.6, -45.8)[0] - 7.2} y={at(JX, JY, 74.6, -45.8)[1] - 1.65} width={14.4} height={3.3} rx={0.5} fill="none" stroke="#8a8a8a" strokeWidth={0.3} />
        {T(at(JX, JY, 74.6, -45.8)[0], at(JX, JY, 74.6, -45.8)[1], "− SEARCH +", 2, SUB, 700)}
      </g>
      {Box(21.8, 174, 9.6, "SHIFT")}
      {T(21.8, 254.8, "PLAY/PAUSE", 3.2)}
      {["KEYBOARD", "PAD FX 2", "BEAT LOOP", "KEY SHIFT"].map((s, i) => Box(PADX[i], 204.9, 16, s))}
      {PADX.flatMap((x) => PAD_ROWS.map((y) => <rect key={`${x}-${y}`} x={x - 10.2} y={y - 10.2} width={20.4} height={20.4} rx={1.6} fill="#151515" stroke="#6a6a6a" strokeWidth={0.45} />))}
      {/* tempo fader housing, scale */}
      {Array.from({ length: 13 }, (_, k) => 182.9 + k * (60.8 / 12)).map((y, k) => {
        const big = k === 0 || k === 6 || k === 12;
        return <path key={k} d={`M${big ? 134.8 : 136.2} ${y}H141.6M147 ${y}H${big ? 153.8 : 152.4}`} stroke={k === 6 ? "#e8e8e8" : "#8c8c8c"} strokeWidth={big ? 0.75 : 0.4} />;
      })}
      <rect x={142.7} y={179.7} width={3.2} height={67} rx={1.4} fill="#050505" stroke="#3a3a3a" strokeWidth={0.3} />
      {T(132, 182.9, "−", 3, LEG, 700)}{T(131.6, 213.3, "0", 2.6, LEG, 700)}{T(132, 243.7, "+", 3, LEG, 700)}
      {T(144.3, 254.8, "TEMPO", 3.2)}
    </g>
  );
  const strip = (x: number) => (
    <g key={x}>
      {T(x, 28.6, "TRIM", 3.2)}{T(x - 7.8, 46.5, "−∞", 2.7)}{T(x + 8, 46.5, "+9", 2.5)}
      {["HI", "MID", "LOW"].map((s, i) => <g key={s}>{T(x, 50.4 + i * 23.95, s, 3.2)}{T(x - 8.6, 71.9 + i * 23.95, "−26", 2.5)}{T(x + 8.8, 71.9 + i * 23.95, "+6", 2.5)}
        <path d={arc(x, 61.4 + i * 23.95, 9.5, -140, 140)} stroke="#b8b8b8" strokeWidth={0.55} fill="none" /></g>)}
      {T(x, 125.4, "CFX", 3.2)}{T(x - 8.2, 147.7, "LOW", 2.5)}{T(x + 8.6, 147.7, "HI", 2.5)}
      <path d={arc(x, 136.7, 9.5, -140, -8)} stroke="#b8b8b8" strokeWidth={0.55} fill="none" />
      <path d={arc(x, 136.7, 9.5, 8, 140)} stroke="#b8b8b8" strokeWidth={0.55} fill="none" />
      {/* channel fader scale + slot */}
      {Array.from({ length: 11 }, (_, k) => 182.9 + k * (39.6 / 10)).map((y, k) => <path key={k} d={`M${x - 11.6} ${y}H${x + 11.6}`} stroke={k === 0 ? "#bdbdbd" : "#7a7a7a"} strokeWidth={k === 0 ? 0.75 : 0.4} />)}
      <rect x={x - 1.4} y={180} width={2.8} height={45.7} rx={1.2} fill="#050505" stroke="#3a3a3a" strokeWidth={0.3} />
    </g>
  );
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* body: two deck plates, centre mixer plate, front lip */}
      <rect x={0} y={0} width={W} height={272.2} rx={7} fill="#121212" />
      <path d={`M0 7Q0 0 7 0H162.4V270H7Q0 270 0 263Z`} fill="url(#flx4-deck)" />
      <path d={`M${W} 7Q${W} 0 ${W - 7} 0H${DX}V270H${W - 7}Q${W} 270 ${W} 263Z`} fill="url(#flx4-deck)" />
      <rect x={162.4} y={0} width={DX - 162.4} height={270} fill="url(#flx4-mix)" />
      <path d={`M162.4 0V270M${DX} 0V270`} stroke="#151515" strokeWidth={0.6} />
      <path d={`M0.4 268.6H${W - 0.4}`} stroke="#5c5c5c" strokeWidth={0.5} opacity={0.7} />
      <rect x={6} y={270} width={W - 12} height={2.4} rx={0.8} fill="#0b0b0b" />
      {deck(0)}{deck(DX)}
      {/* browse */}
      {T(209.3, 10.7, "LOAD", 3.2)}{T(274.7, 10.7, "LOAD", 3.2)}
      <rect x={203.95} y={22.25} width={10.7} height={3.9} rx={0.5} fill="none" stroke="#8a8a8a" strokeWidth={0.3} />
      <path d="M206.5 25.2l2.4-2M211.9 23.3a1.6 1.6 0 1 1-.01 0M206.5 25.2h1.2" stroke={SUB} strokeWidth={0.35} fill="none" />
      <circle cx={210.8} cy={23.4} r={0.7} fill={SUB} />
      {Box(274.7, 24.2, 10.7, "VIEW")}{Box(241.1, 25.8, 10.2, "BACK")}
      <circle cx={241.1} cy={12.9} r={8.1} fill="#0b0b0b" stroke="#3c3c3c" strokeWidth={0.4} />
      {/* mixer section lines */}
      <path d="M203.3 31V233.8M280.8 31V233.8" stroke="#141414" strokeWidth={0.7} />
      <path d="M203.8 31V233.8M281.3 31V233.8" stroke="#3a3a3a" strokeWidth={0.3} />
      {T(183.9, 32.6, "PERFORMANCE", 2.5, "#b4b4b4")}{T(183.9, 36.3, "DJ CONTROLLER", 2.5, "#b4b4b4")}
      {T(183.9, 42, "DDJ-FLX4", 4.3, "#cfcfcf", 800)}
      {[[184.2, 86.6, 7.4], [184.2, 164.2, 7.2], [184.2, 192.6, 7.2], [221.4, 38, 7.4], [261.8, 38, 7.4]].map(([x, y, r]) => <path key={`${x}${y}`} d={`M${at(x, y, r + 0.3, -135)[0]} ${at(x, y, r + 0.3, -135)[1]}L${at(x, y, r + 2, -135)[0]} ${at(x, y, r + 2, -135)[1]}M${at(x, y, r + 0.3, 135)[0]} ${at(x, y, r + 0.3, 135)[1]}L${at(x, y, r + 2, 135)[0]} ${at(x, y, r + 2, 135)[1]}`} stroke="#bdbdbd" strokeWidth={0.45} />)}
      <path d="M184.2 155.4v1.2" stroke="#bdbdbd" strokeWidth={0.45} />
      {T(184.2, 74.6, "MIC LEVEL", 3.2)}{T(177.4, 96.8, "−∞", 2.7)}{T(190.8, 96.8, "0", 2.5)}
      {Box(184.2, 147.2, 14.2, "FX SELECT")}
      <path d="M192.3 136.7H200.4M201.8 136.7H210.9M230.6 136.7H252.6" stroke="#6a6a6a" strokeWidth={0.4} />
      {phones(179.9, 154.1)}{T(186.4, 154.1, "MIX", 3.2)}{T(177.3, 176.3, "CUE", 2)}{T(191.6, 176.3, "MST", 2)}
      {phones(177.6, 182.6)}{T(186, 182.6, "LEVEL", 3.2)}{T(177.4, 202.3, "−∞", 2.7)}{T(190.8, 202.3, "0", 2.5)}
      {strip(221.4)}{strip(261.8)}
      {T(221.9, 172.2, "1", 4.6, "#d0d0d0", 600)}{T(262.1, 172.2, "2", 4.6, "#d0d0d0", 600)}
      {/* bluetooth/MIDI */}
      <path d="M240.9 45.6l2 1.6-1 .9v-3.4l1 .9-2 1.6" stroke={SUB} strokeWidth={0.3} fill="none" />
      {T(241.9, 50.7, "MIDI", 1.9, SUB, 700)}
      {/* master / beat fx column */}
      {T(299.3, 25.8, "MASTER LEVEL", 3.2)}{T(291.6, 47.7, "−∞", 2.7)}{T(307, 47.7, "0", 2.5)}
      <path d={arc(299.3, 37.5, 10.4, -140, 140)} stroke="#b8b8b8" strokeWidth={0.55} fill="none" />
      <path d="M299.3 50V57.6" stroke="#5a5a5a" strokeWidth={0.6} />
      {T(299.3, 87.7, "BEAT FX", 3.4, "#d0d0d0", 600)}
      {T(295.2, 104, "1", 2.7)}{T(299.4, 104, "2", 2.7)}{T(304.4, 104, "1&2", 2.7)}
      {[295.2, 299.4, 304.4].map((x) => <circle key={x} cx={x} cy={106.8} r={0.45} fill={LEG} />)}
      {T(299.3, 130.6, "FX SELECT", 2.7)}
      <rect x={294.85} y={142.5} width={8.9} height={3.2} rx={0.5} fill="none" stroke="#8a8a8a" strokeWidth={0.3} />
      {tri(299.3, 144.1, 1.4, "u", SUB)}
      {T(299.3, 155.6, "BEAT", 3.2)}{Box(292, 168.7, 8.6, "AUTO")}{Box(306.7, 168.7, 7.2, "TAP")}
      {T(299.3, 181, "LEVEL/DEPTH", 3.2)}{T(291.6, 202.6, "MIN", 2.5)}{T(307.4, 202.6, "MAX", 2.5)}
      <path d={arc(299.3, 192.6, 10.4, -140, 140)} stroke="#b8b8b8" strokeWidth={0.55} fill="none" />
      {T(299.3, 210.9, "ON/OFF", 3.2)}{Box(299.3, 234.3, 19.4, "RELEASE FX")}
      {/* crossfader slot + scale */}
      <path d="M222.2 239.5V262M261.8 239.5V262" stroke="#b5b5b5" strokeWidth={0.75} />
      <rect x={218.5} y={249} width={46.5} height={2} rx={0.9} fill="#050505" stroke="#3a3a3a" strokeWidth={0.3} />
    </g>
  );
}

/** Endless browse encoder: drag / wheel / arrows turn it (detented steps), click or Enter presses it. */
function Encoder({ cx, cy, r, aria, valueText, onTurn, onPress }: { cx: number; cy: number; r: number; aria: string; valueText: string; onTurn: (steps: number, shift: boolean) => void; onPress: (shift: boolean) => void }) {
  const [rot, setRot] = useState(0);
  const drag = useRef<{ y: number; acc: number; moved: boolean } | null>(null);
  const turn = (s: number, sh: boolean) => { if (!s) return; setRot((x) => x + s * 18); onTurn(s, sh); };
  return (
    <g role="slider" tabIndex={0} aria-label={aria} aria-valuetext={valueText} style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const g = drag.current; if (!g) return;
        const dy = g.y - e.clientY; const st = Math.trunc(dy / 7);
        if (st) { g.y -= st * 7; g.moved = true; turn(-st, e.shiftKey); }
      }}
      onPointerUp={(e) => { const g = drag.current; drag.current = null; if (g && !g.moved) onPress(e.shiftKey); }}
      onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => turn(e.deltaY > 0 ? 1 : -1, e.shiftKey)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { turn(1, e.shiftKey); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { turn(-1, e.shiftKey); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress(e.shiftKey); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${valueText}`}</title>
      <circle cx={cx} cy={cy} r={r} fill="url(#flx4-spin)" stroke="#2c2c2c" strokeWidth={0.4} />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {Array.from({ length: 20 }, (_, i) => { const [x0, y0] = at(cx, cy, r * 0.72, i * 18), [x1, y1] = at(cx, cy, r * 0.98, i * 18); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#2e3236" strokeWidth={0.5} />; })}
        <circle cx={cx} cy={cy} r={r * 0.62} fill="url(#flx4-cone)" />
      </g>
      <circle cx={cx - r * 0.18} cy={cy - r * 0.22} r={r * 0.18} fill="#ffffff" opacity={0.08} />
    </g>
  );
}

/** 5-LED channel level indicator (pre-fader), bottom lime → red. */
function Meter({ x, peak, label }: { x: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const th = [-24, -15, -9, -3, 0], col = [LIME, LIME, OR, OR, "#ff4a4a"];
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {th.map((t, i) => {
        const y = 104.3 - i * 8.5, on = db >= t;
        return <rect key={i} x={x - 0.95} y={y - 2.75} width={1.9} height={5.5} rx={0.8} fill={on ? col[i] : "#2a2620"} stroke="#0a0a0a" strokeWidth={0.25} filter={on ? "url(#glow)" : undefined} />;
      })}
    </g>
  );
}

// ───────────────────────────────────────────── deck ─────────────────────────────────────────────
type DeckProps = { n: number; ox: number; d?: DeckView; tr: Tr; color: string; shift: boolean; consume: () => void;
  v: V; set: S; hud: Hud; override: Override; syncLocked: boolean };

function Deck({ n, ox, d, tr, color, shift, consume, v, set, hud, override, syncLocked }: DeckProps) {
  const { notify } = useApp();
  const fail = (e: unknown) => notify(errText(e), "err");
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [mode, setMode] = useState<Mode>("hot");
  const [range, setRange] = useState(10);
  const [tp, setTp] = useState<number | null>(null);       // physical tempo slider position −1…1 (+ = faster)
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [adjust, setAdjust] = useState<"in" | "out" | null>(null);
  const [vinyl, setVinyl] = useState(true);
  const [jumpMul, setJumpMul] = useState(1);
  const [kbCue, setKbCue] = useState<number | null>(null);
  const [kbOff, setKbOff] = useState(0);
  const [keyOff, setKeyOff] = useState(0);
  const [lastLoop, setLastLoop] = useState<number | null>(null);
  const [pressed, setPressed] = useState<number | null>(null);
  const syncT = useRef<{ t: number; long: boolean; timer: number | null; shifted: boolean } | null>(null);
  const cueShifted = useRef(false);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? (d && d.position_s > 0 ? d.position_frames / d.position_s : 44100);
  const pos = d?.position_frames ?? 0;
  const baseBpm = d && d.rate > 0 && d.bpm > 0 ? d.bpm / d.rate : 0;
  const fpb = detail?.grid?.frames_per_beat ?? (baseBpm ? (sr * 60) / baseBpm : sr / 2);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); setAdjust(null); setKbCue(null); setLastLoop(null); }, [d?.asset_id]);
  useEffect(() => { if (!d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const mems = cues.filter((c) => c.role === "memory" && c.hotcue_slot == null).sort((a, b) => a.frame - b.frame);
  const sh = (k: boolean) => { const s = k || shift; if (s) consume(); return s; };
  const playFrom = (frame: number) => { tr(n, { action: "seek", frame }); if (!d?.playing) tr(n, { action: "play", quantize: false }); };
  // saved loop (hot loop / memory loop): start the stored loop at its in point
  const startLoop = (a: number, b: number) => { tr(n, { action: "seek", frame: a }); tr(n, { action: "loop_set", start: a, end: b }); };
  const loopNow = (): [number, number] | null => (d?.loop_active && d.loop_end_s > d.loop_start_s ? [d.loop_start_s * sr, d.loop_end_s * sr] : null);
  const keyShift = v("key_shift", n, 0);
  // Active Loop: flagged saved loops (hot/memory loops); the first one ahead of the playhead is armed (`loop_arm`) and
  // engages when playback reaches it; re-armed on load and after each loop engages / exits.
  useEffect(() => { const a = d?.asset_id; if (a && detail && detail.summary.id === a) migrateActive(a, detail.cues); }, [detail]);
  useEffect(() => {   // Active Loop flags changed here or on another unit: reload this deck's cues
    const on = (e: Event) => { if (d?.asset_id && (e as CustomEvent).detail === d.asset_id) reload(); };
    window.addEventListener("submotif:active-loops", on); return () => window.removeEventListener("submotif:active-loops", on);
  }, [d?.asset_id]);
  const loopCues = cues.filter((c) => c.loop_end_frame != null && c.loop_end_frame > c.frame).sort((a, b) => a.frame - b.frame);
  const nextActive = has && !d?.loop_active ? loopCues.find((c) => c.active && c.frame > pos + 32) ?? null : null;
  const armed = useRef("");
  const armKey = nextActive ? `${nextActive.id}@${nextActive.frame}-${nextActive.loop_end_frame}` : "";
  useEffect(() => {
    if (d?.loop_active || armKey === armed.current) return;
    armed.current = armKey;
    if (has) tr(n, nextActive ? { action: "loop_arm", start: nextActive.frame, end: nextActive.loop_end_frame! } : { action: "loop_arm", start: 0, end: 0 });
  }, [armKey, d?.loop_active, d?.asset_id]);

  // ── loop section ──
  const loopScale = (k: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
    if (len > sr * 0.01 && a + len < d.duration_s * sr) { tr(n, { action: "loop_set", start: a, end: a + len }); hud(`LOOP ${k < 1 ? "1/2X" : "2X"}`); }
  };
  const inPress = () => {
    if (!has) return;
    if (d!.loop_active) { setAdjust((a) => (a === "in" ? null : "in")); return; }
    setLoopIn(pos); hud(`DECK ${n + 1} LOOP IN`);
  };
  const outPress = (k: boolean) => {
    if (sh(k)) { setVinyl((x) => !x); hud(`DECK ${n + 1} VINYL MODE ${vinyl ? "OFF" : "ON"}`); return; }
    if (!has) return;
    if (d!.loop_active) { setAdjust((a) => (a === "out" ? null : "out")); return; }
    if (loopIn == null || pos <= loopIn + sr * 0.01) { hud("SET LOOP IN FIRST"); return; }
    tr(n, { action: "loop_set", start: loopIn, end: pos }); setLoopIn(null);
  };
  const fourBeat = (k: boolean) => {
    if (!has) return;
    if (sh(k)) { // ACTIVE: set/cancel the playing saved loop, else the saved loop nearest the playback position, as Active Loop
      if (!d!.asset_id) return;
      const c = d!.loop_active ? loopCues.find((x) => Math.abs(x.frame - d!.loop_start_s * sr) < sr * 0.02) : [...loopCues].sort((a, b) => Math.abs(a.frame - pos) - Math.abs(b.frame - pos))[0];
      if (!c) { hud("NO SAVED LOOP"); return; }
      const on = !c.active;
      const asset = d!.asset_id;
      api.setCueActive(c.id, on).then(() => { armed.current = ""; activeChanged(asset); hud(`ACTIVE LOOP ${on ? "ON" : "OFF"}`); }).catch(fail);
      return;
    }
    if (d!.loop_active) { tr(n, { action: "loop_exit" }); setLoopIn(null); setAdjust(null); } else { tr(n, { action: "loop", beats: 4 }); setLastLoop(4); }
  };
  const call = async (dir: 1 | -1, k: boolean) => {
    if (!has || !d?.asset_id) return;
    if (sh(k)) {
      if (dir < 0) { // DEL: delete the called-up memory cue
        const m = mems.find((c) => Math.abs(c.frame - d.cue_s * sr) <= sr * 0.02) ?? mems.find((c) => Math.abs(c.frame - pos) <= sr * 0.02);
        if (!m) { hud("NO CALLED CUE TO DELETE"); return; }
        try { await api.deleteCue(m.id); hud("MEMORY CUE DELETED"); reload(); } catch (e) { fail(e); }
      } else { // MEMORY: save the cue point (cue standby) or the loop (loop playback → memory loop)
        const lp = loopNow();
        try {
          if (lp) { await api.addMemoryCue(d.asset_id, lp[0], lp[1]); hud("MEMORY LOOP SAVED"); }
          else { await api.addMemoryCue(d.asset_id, d.playing ? pos : d.cue_s * sr); hud("MEMORY CUE SAVED"); }
          reload();
        } catch (e) { fail(e); }
      }
      return;
    }
    if (d.loop_active) { loopScale(dir < 0 ? 0.5 : 2); return; }
    const ref = d.playing ? pos : d.cue_s * sr;
    const t = dir > 0 ? mems.find((c) => c.frame > ref + sr * 0.01) : [...mems].reverse().find((c) => c.frame < ref - sr * 0.01);
    if (!t) { hud("NO MEMORY CUE"); return; }
    if (d.playing) tr(n, { action: "pause" });
    tr(n, { action: "seek", frame: t.frame }); tr(n, { action: "set_cue", frame: t.frame });
    if (t.loop_end_frame != null) { tr(n, { action: "loop_set", start: t.frame, end: t.loop_end_frame }); hud("MEMORY LOOP CALLED"); }
  };
  // ── sync / tempo ──
  const syncDown = (k: boolean) => {
    if (sh(k)) { const r = RANGES[(RANGES.indexOf(range) + 1) % RANGES.length]; setRange(r); if (tp != null) tr(n, { action: "rate", rate: clamp(1 + (tp * r) / 100, 0.25, 4) }); hud(`TEMPO RANGE ${r === 100 ? "WIDE" : `±${r}%`}`); syncT.current = { t: Date.now(), long: false, timer: null, shifted: true }; return; }
    const s = { t: Date.now(), long: false, timer: null as number | null, shifted: false };
    s.timer = window.setTimeout(() => { s.long = true; if (has) { tr(n, { action: "master" }); hud(`DECK ${n + 1} MASTER`); } }, 1000);
    syncT.current = s;
  };
  const syncUp = () => {
    const s = syncT.current; syncT.current = null;
    if (!s || s.shifted) return;
    if (s.timer) window.clearTimeout(s.timer);
    if (s.long || !has) return;
    if (syncLocked) { hud("SMART FADER: BEAT SYNC STAYS ON"); return; }
    tr(n, { action: "sync", on: !d?.sync });
  };
  const ratePct = tp != null ? tp * range : clamp(((d?.rate ?? 1) - 1) * 100, -range, range);
  // ── transport ──
  const cueDown = (k: boolean) => { if (!has) return; if (sh(k)) { cueShifted.current = true; tr(n, { action: "seek", frame: 0 }); return; } tr(n, { action: "cue_down" }); };
  const cueUp = () => { if (cueShifted.current) { cueShifted.current = false; return; } if (has) tr(n, { action: "cue_up" }); };
  const play = (k: boolean) => {
    if (!has) return;
    if (sh(k)) { playFrom(d!.cue_s * sr); return; } // stutter: back to the cue and play
    tr(n, d!.playing ? { action: "pause" } : { action: "play", quantize: false });
  };
  // ── pads ──
  const modeKey = (i: number, k: boolean) => {
    const s = sh(k);
    const m: Mode = [s ? "kb" : "hot", s ? "fx2" : "fx1", s ? "loop" : "jump", s ? "key" : "sampler"][i] as Mode;
    if (m === "kb" && mode === "kb") setKbCue(null); // SHIFT + HOT CUE again: reselect the keyboard hot cue
    setMode(m);
    hud(`DECK ${n + 1}: ${{ hot: "HOT CUE", kb: "KEYBOARD", fx1: "PAD FX 1", fx2: "PAD FX 2", jump: "BEAT JUMP", loop: "BEAT LOOP", sampler: "SAMPLER", key: "KEY SHIFT" }[m]}`);
  };
  const padDown = async (i: number, k: boolean) => {
    setPressed(i);
    const s = k || shift;
    const asset = d?.asset_id;
    try {
      switch (mode) {
        case "hot": {
          if (!asset) return;
          const c = hot[i];
          if (s) { consume(); if (c) { await api.deleteCue(c.id); hud(`HOT CUE ${LET[i]} CLEARED`); reload(); } return; }
          if (c) { if (c.loop_end_frame != null) { startLoop(c.frame, c.loop_end_frame); if (!d?.playing) tr(n, { action: "play", quantize: false }); } else playFrom(c.frame); }
          else { // during loop playback the loop is stored (hot loop)
            const lp = loopNow();
            if (lp) { await api.setHotcue(asset, i, lp[0], lp[1]); hud(`HOT LOOP ${LET[i]} SET`); } else { await api.setHotcue(asset, i, pos); hud(`HOT CUE ${LET[i]} SET`); }
            reload();
          }
          return;
        }
        case "kb": {
          if (!asset) return;
          if (s) {
            consume();
            if (i === 6 || i === 7) { setKbOff((o) => clamp(o + (i === 6 ? 1 : -1), -11, 5)); return; }
            if (i < 6 && kbCue != null && hot[kbCue]) { await api.deleteCue(hot[kbCue]!.id); setKbCue(null); hud("KEYBOARD HOT CUE DELETED"); reload(); }
            return;
          }
          if (kbCue == null || !hot[kbCue]) {
            if (!hot[i]) { await api.setHotcue(asset, i, pos); reload(); }
            setKbCue(i); hud(`KEYBOARD: HOT CUE ${LET[i]}`); return;
          }
          const semi = clamp(KEYS[i] + kbOff, -12, 12);
          set("key_shift", n, semi); playFrom(hot[kbCue]!.frame);
          return;
        }
        case "fx1": case "fx2": {
          if (s) consume();
          const fx = PAD_FX[mode === "fx1" ? 0 : 1][s ? 1 : 0][i];
          override(`pad${n}`, { type: fx.type, time: fx.time, target: 1 << n, on: 1 }); hud(`PAD FX ${LET[i]}${s ? "′" : ""}: ${fx.name}`);
          return;
        }
        case "jump": {
          if (s && (i === 6 || i === 7)) { consume(); setJumpMul((m) => { const x = clamp(i === 6 ? m / 2 : m * 2, 1 / 8, 16); hud(`BEAT JUMP ${frac(x)}–${frac(8 * x)} BEATS`); return x; }); return; }
          if (has) tr(n, { action: "beat_jump", beats: JUMP[i] * jumpMul });
          return;
        }
        case "loop": {
          if (!has) return;
          const b = LOOPS[i];
          if (d!.loop_active && lastLoop === b) { tr(n, { action: "loop_exit" }); setLastLoop(null); } else { tr(n, { action: "loop", beats: b }); setLastLoop(b); }
          return;
        }
        case "key": {
          if (s && (i === 6 || i === 7)) { consume(); setKeyOff((o) => clamp(o + (i === 6 ? 1 : -1), -11, 5)); return; }
          set("key_shift", n, clamp(KEYS[i] + keyOff, -12, 12));
          return;
        }
      }
    } catch (e) { fail(e); }
  };
  const padUp = () => { setPressed(null); if (mode === "fx1" || mode === "fx2") override(`pad${n}`, null); };
  const padLit = (i: number): boolean => {
    switch (mode) {
      case "hot": return !!hot[i];
      case "kb": return kbCue == null ? !!hot[i] : clamp(KEYS[i] + kbOff, -12, 12) === keyShift;
      case "key": return clamp(KEYS[i] + keyOff, -12, 12) === keyShift;
      case "loop": return !!d?.loop_active && lastLoop === LOOPS[i];
      case "jump": case "fx1": case "fx2": return true;
      default: return false;
    }
  };
  const padLabel = (i: number): string => {
    switch (mode) {
      case "hot": return hot[i] ? `Hot ${hot[i]!.loop_end_frame != null ? "loop" : "cue"} ${LET[i]} (call; SHIFT clears)` : `Set hot cue ${LET[i]} (during a loop: hot loop)`;
      case "kb": return kbCue == null ? `Keyboard: select hot cue ${LET[i]}` : `Keyboard: play hot cue ${LET[kbCue]} at ${clamp(KEYS[i] + kbOff, -12, 12)} semitones`;
      case "fx1": case "fx2": return `Pad FX ${PAD_FX[mode === "fx1" ? 0 : 1][shift ? 1 : 0][i].name} (hold)`;
      case "jump": return `Beat jump ${JUMP[i] < 0 ? "back" : "forward"} ${frac(Math.abs(JUMP[i]) * jumpMul)} beats`;
      case "loop": return `Beat loop ${frac(LOOPS[i])} beats`;
      case "key": return `Key shift ${clamp(KEYS[i] + keyOff, -12, 12)} semitones`;
      default: return `Sampler slot ${i + 1}`;
    }
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.03;
  const modeOn = (i: number) => [["hot", "kb"], ["fx1", "fx2"], ["jump", "loop"], ["sampler", "key"]][i].includes(mode);
  const modeBlink = (i: number) => ["kb", "fx2", "loop", "key"][i] === mode;
  const dead = (why: string) => ({ disabled: true, title: NA(why) });

  return (
    <g transform={`translate(${ox} 0)`}>
      {/* loop / call / sync row */}
      <Key aria={`Deck ${n + 1} loop in${d?.loop_active ? " (press: IN ADJUST with the jog)" : ""}`} on={!!d?.loop_active} disabled={!has} onPress={() => inPress()}>
        {orangeArt(21.8, 27.1, 7.3, 8.4, !!d?.loop_active, loopIn != null || adjust === "in")}</Key>
      <Key aria={`Deck ${n + 1} loop out${d?.loop_active ? " (press: OUT ADJUST with the jog)" : ""} (SHIFT: vinyl mode ${vinyl ? "on" : "off"})`} on={!!d?.loop_active} onPress={outPress}>
        {orangeArt(47.2, 27.1, 7.3, 8.4, !!d?.loop_active, adjust === "out")}</Key>
      <Key aria={`Deck ${n + 1} 4 beat loop / exit (SHIFT: active loop)`} disabled={!has} onPress={fourBeat}>
        <circle cx={73} cy={27.1} r={6.1} fill="#151515" stroke="#3c3c3c" strokeWidth={0.4} /><circle cx={73} cy={27.1} r={4.8} fill="url(#flx4-dark)" /></Key>
      {([-1, 1] as const).map((dir) => (
        <Key key={dir} aria={dir < 0 ? `Deck ${n + 1} cue/loop call back (loop: 1/2X, SHIFT: delete)` : `Deck ${n + 1} cue/loop call forward (loop: 2X, SHIFT: memory)`} disabled={!has} onPress={(k) => call(dir, k)}>
          <circle cx={dir < 0 ? 98.9 : 119.9} cy={27.1} r={5.2} fill="#151515" stroke="#3c3c3c" strokeWidth={0.4} />
          <circle cx={dir < 0 ? 98.9 : 119.9} cy={27.1} r={4.3} fill="url(#flx4-dark)" />
          {tri(dir < 0 ? 98.9 : 119.9, 27.1, 1.4, dir < 0 ? "l" : "r")}
        </Key>
      ))}
      <Key aria={`Deck ${n + 1} beat sync (hold 1 s: master; SHIFT: tempo range ${range === 100 ? "WIDE" : `±${range}%`})`} on={!!d?.sync}
        title={`BEAT SYNC: ${d?.sync ? "on" : "off"}${d?.is_master ? " · MASTER" : ""} · tempo range ${range === 100 ? "WIDE" : `±${range}%`}`}
        onPress={syncDown} onRelease={syncUp}>
        <circle cx={144.6} cy={27.1} r={7.3} fill="#0f0f0f" stroke="#3c3c3c" strokeWidth={0.4} />
        <circle cx={144.6} cy={27.1} r={6.1} fill={d?.sync ? "url(#flx4-orange)" : "url(#flx4-orange-off)"} filter={d?.sync ? "url(#glow)" : undefined} />
        <circle cx={144.6} cy={27.1} r={4.8} fill="#141210" />
        {T(144.6, 25.9, "BEAT", 1.9, d?.sync ? "#ffc58c" : "#a07a5a", 800)}{T(144.6, 28.3, "SYNC", 1.9, d?.sync ? "#ffc58c" : "#a07a5a", 800)}
      </Key>

      {/* jog */}
      <SJog cx={JX} cy={JY} r={JR} n={n} d={d} tr={tr} vinyl={vinyl} sensitivity={shift ? 6 : 1} color={color} innerR={12} />
      <JogArt />
      {adjust && d?.loop_active && <AdjustJog which={adjust} n={n} d={d} tr={tr} sr={sr} fpb={fpb} />}

      {/* SHIFT, CUE, PLAY */}
      <Key aria={`Shift (deck ${n + 1} side)`} on={shift} title="SHIFT: hold (multi-touch) or tap to latch for the next control; the keyboard Shift key works too"
        onPress={() => window.dispatchEvent(new CustomEvent("flx4-shift", { detail: true }))} onRelease={() => window.dispatchEvent(new CustomEvent("flx4-shift", { detail: false }))}>
        {darkRect(16.95, 178.35, 9.7, 9.7)}
        {shift && <rect x={17.4} y={178.8} width={8.8} height={8.8} rx={0.6} fill="none" stroke="#cfcfcf" strokeWidth={0.4} />}
      </Key>
      <Key aria={`Deck ${n + 1} cue (SHIFT: back to the track start)`} on={atCue && !d?.playing} disabled={!has} onPress={cueDown} onRelease={cueUp}>
        <circle cx={21.8} cy={210.1} r={13.2} fill="#0d0d0d" stroke="#8a8a8a" strokeWidth={0.8} />
        <circle cx={21.8} cy={210.1} r={11.3} fill="url(#flx4-spin)" />
        <circle cx={21.8} cy={210.1} r={11.3} fill="url(#flx4-cone)" opacity={0.35} />
        <g><Blink on={has && !d?.playing && !atCue} />{T(21.8, 210.1, "CUE", 3, has && !d?.playing ? OR : "#6a4a2c", 800)}</g>
      </Key>
      <Key aria={`Deck ${n + 1} play/pause (SHIFT: stutter from the cue)`} on={!!d?.playing} disabled={!has} onPress={play}>
        <circle cx={21.8} cy={238.5} r={13.2} fill="#0d0d0d" stroke="#8a8a8a" strokeWidth={0.8} />
        <circle cx={21.8} cy={238.5} r={11.3} fill="url(#flx4-spin)" />
        <circle cx={21.8} cy={238.5} r={11.3} fill="url(#flx4-cone)" opacity={0.35} />
        <g><Blink on={has && !d?.playing} />{T(21.8, 238.5, "▶/❚❚", 3, d?.playing || has ? LIME : "#4c5a1c", 800)}</g>
      </Key>

      {/* pad mode keys + pads */}
      {["HOT CUE", "PAD FX1", "BEAT JUMP", "SAMPLER"].map((s, i) => (
        <Key key={s} aria={`Deck ${n + 1} ${s} mode (SHIFT: ${["KEYBOARD", "PAD FX 2", "BEAT LOOP", "KEY SHIFT"][i]})`} on={modeOn(i)} onPress={(k) => modeKey(i, k)}>
          {ledRect(PADX[i] - 8.9, 195.25, 17.8, 6.1, s, modeOn(i) && !modeBlink(i), modeBlink(i), 2.5)}</Key>
      ))}
      {PADX.flatMap((x, c) => PAD_ROWS.map((y, r) => {
        const i = r * 4 + c, lit = padLit(i), pr = pressed === i;
        const sampler = mode === "sampler";
        return (
          <Key key={i} aria={`Deck ${n + 1} pad ${i + 1}: ${padLabel(i)}`} on={lit}
            {...(sampler ? dead("sampler slots (the engine has no sample playback and the app no sample library — SAMPLER mode is software-only in the manual)") : { onPress: (k: boolean) => padDown(i, k), onRelease: padUp })}>
            <rect x={x - 9.05} y={y - 9.05} width={18.1} height={18.1} rx={1.3} fill="#101010" stroke={pr ? "#ffd2a0" : lit ? OR : ORD} strokeWidth={0.9} filter={lit || pr ? "url(#glow)" : undefined} />
            <rect x={x - 8.1} y={y - 8.1} width={16.2} height={16.2} rx={0.8} fill={pr ? "#2a221b" : "#1a1a1a"} />
          </Key>
        );
      }))}

      {/* tempo slider */}
      <SFader x={142.7} y={182.9} w={3.2} h={60.8} aria={`Deck ${n + 1} tempo`} value={ratePct} min={-range} max={range} def={0} invert centerDetent tickSide="none"
        capw={17.8} caph={18.6} capFill="url(#flx4-fcap)" capLine="#e8e8e8" slotFill="transparent"
        format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(range === 100 ? 0 : 2)} % (${range === 100 ? "WIDE" : `±${range}%`})`}
        onChange={(x) => { setTp(x / range); if (has) tr(n, { action: "rate", rate: clamp(1 + x / 100, 0.25, 4) }); }} />
    </g>
  );
}

/** Jog top artwork drawn over SJog (pointer-transparent): dimpled rubber ring, flat platter, centre ring. */
function JogArt() {
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={JX} cy={JY} r={JR} fill="#0e0e0e" />
      <circle cx={JX} cy={JY} r={61.6} fill="none" stroke="#323232" strokeWidth={9.6} />
      <circle cx={JX} cy={JY} r={66.4} fill="none" stroke="#1a1a1a" strokeWidth={0.5} />
      {Array.from({ length: 18 }, (_, i) => {
        const a = i * 20, [x, y] = at(JX, JY, 61.8, a);
        return (
          <g key={i} transform={`rotate(${a} ${x} ${y})`}>
            <ellipse cx={x} cy={y + 0.35} rx={5.6} ry={2.5} fill="#1e1e1e" />
            <ellipse cx={x} cy={y - 0.1} rx={5.3} ry={2.15} fill="#464646" />
            <ellipse cx={x} cy={y - 0.5} rx={4} ry={1.1} fill="#5a5a5a" opacity={0.55} />
          </g>
        );
      })}
      <circle cx={JX} cy={JY} r={56.8} fill="none" stroke="#575757" strokeWidth={0.6} />
      <circle cx={JX} cy={JY} r={56.4} fill="url(#flx4-platter)" />
      <circle cx={JX} cy={JY} r={28.3} fill="#272727" />
      <circle cx={JX} cy={JY} r={24.2} fill="none" stroke="#c8c8c8" strokeWidth={1.7} strokeDasharray="0.45 0.55" />
      <circle cx={JX} cy={JY} r={17.5} fill="none" stroke="#a8a8a8" strokeWidth={2.5} />
      <circle cx={JX} cy={JY} r={16.2} fill="#323232" />
    </g>
  );
}

/** IN/OUT ADJUST: while active the jog moves the selected loop point (one turn = one beat). */
function AdjustJog({ which, n, d, tr, sr, fpb }: { which: "in" | "out"; n: number; d: DeckView; tr: Tr; sr: number; fpb: number }) {
  const ref = useRef<SVGCircleElement>(null);
  const g = useRef<{ a: number; acc: number; a0: number; b0: number } | null>(null);
  const ang = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return (Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180) / Math.PI; };
  const send = (a0: number, b0: number, df: number) => {
    const a = which === "in" ? clamp(a0 + df, 0, b0 - sr * 0.01) : a0;
    const b = which === "out" ? clamp(b0 + df, a0 + sr * 0.01, d.duration_s * sr) : b0;
    tr(n, { action: "loop_set", start: a, end: b });
  };
  return (
    <circle ref={ref} cx={JX} cy={JY} r={JR} fill="transparent" stroke="#ff9a33" strokeWidth={0.8} strokeDasharray="2 2" role="slider" tabIndex={0}
      aria-label={`Deck ${n + 1} jog: loop ${which.toUpperCase()} ADJUST`} aria-valuenow={Number((which === "in" ? d.loop_start_s : d.loop_end_s).toFixed(3))}
      style={{ cursor: "grab", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } g.current = { a: ang(e), acc: 0, a0: d.loop_start_s * sr, b0: d.loop_end_s * sr }; }}
      onPointerMove={(e) => {
        const s = g.current; if (!s) return;
        const a = ang(e); let da = a - s.a; if (da > 180) da -= 360; if (da < -180) da += 360;
        s.a = a; s.acc += da;
        if (Math.abs(da) > 0.01) send(s.a0, s.b0, (s.acc / 360) * fpb);
      }}
      onPointerUp={() => (g.current = null)} onPointerCancel={() => (g.current = null)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        send(d.loop_start_s * sr, d.loop_end_s * sr, ((e.key === "ArrowRight" ? 1 : -1) * fpb) / 32); e.preventDefault();
      }} />
  );
}

// ───────────────────────────────────────────── unit ─────────────────────────────────────────────
export function Flx4Unit({ n: _n, v, set, t, profile, decks, tr, colors }: ControllerProps) {
  const { notify, go } = useApp();
  const fail = (e: unknown) => notify(errText(e), "err");
  // SHIFT: held (pointer / multi-touch), tap-latched for the next control, or the keyboard Shift key.
  const [held, setHeld] = useState(false), [latch, setLatch] = useState(false), [kbd, setKbd] = useState(false);
  const shDown = useRef<{ t: number; used: boolean } | null>(null);
  const shift = held || latch || kbd;
  const consume = () => { if (shDown.current) shDown.current.used = true; setLatch(false); };
  useEffect(() => {
    const onShift = (e: Event) => {
      const down = (e as CustomEvent).detail as boolean;
      if (down) { shDown.current = { t: Date.now(), used: false }; setHeld(true); return; }
      const s = shDown.current; shDown.current = null; setHeld(false);
      if (s && !s.used && Date.now() - s.t < 400) setLatch((l) => !l);
    };
    const kd = (e: KeyboardEvent) => { if (e.key === "Shift") setKbd(true); };
    const ku = (e: KeyboardEvent) => { if (e.key === "Shift") setKbd(false); };
    const blur = () => setKbd(false);
    window.addEventListener("flx4-shift", onShift); window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("flx4-shift", onShift); window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); };
  }, []);
  // software read-out (the laptop screen's role): browse cursor, FX type/beat, mode changes
  const [msg, setMsg] = useState<{ text: string; at: number } | null>(null);
  const hud: Hud = (text) => setMsg({ text, at: Date.now() });
  useEffect(() => { if (!msg) return; const id = window.setTimeout(() => setMsg(null), 2600); return () => window.clearTimeout(id); }, [msg]);

  // Fixed hardware routing: channel 1 on the crossfader's left, channel 2 on its right; FX CH SELECT has 1 / 2 / 1&2 only.
  const xa0 = v("xf_assign", 0, 0), xa1 = v("xf_assign", 1, 0);
  useEffect(() => { if (xa0 !== 1) set("xf_assign", 0, 1); if (xa1 !== 2) set("xf_assign", 1, 2); }, [xa0, xa1]);
  const tgt = v("beat_fx_target", 0, 64);
  const chSel = tgt === 1 || tgt === 2 || tgt === 3 ? tgt : 3;
  useEffect(() => { if (tgt !== chSel) set("beat_fx_target", 0, chSel); }, [tgt]);

  // ── beat FX: the BEAT FX section drives unit 0; Pad FX (decks 1 / 2 → units 1 / 2), Release FX (unit 3) and the Smart Fader
  //    echo (unit 4) use their own engine FX units (ADR-068, eight chainable units) and stay independent of it ──
  const fxOn = v("beat_fx_on", 0, 0) > 0.5, fxType = Math.round(v("beat_fx_type", 0, 1)), fxTime = v("beat_fx_time", 0, 0.5);
  const fxDepth = v("beat_fx_depth", 0, 0.5), fxBpm = v("beat_fx_bpm", 0, 0);
  const fxEngaged = useRef(new Set<number>());   // engine FX units this skin switched on (released on unmount)
  const unitOf = (owner: string) => (owner === "release" ? 3 : owner === "smart" ? 4 : 1 + Number(owner.slice(3)));
  const override: Override = (owner, cfg) => {
    const u = unitOf(owner);
    if (cfg) {
      set("beat_fx_type", u, cfg.type); set("beat_fx_time", u, cfg.time); set("beat_fx_bands", u, 7);
      set("beat_fx_depth", u, fxDepth); set("beat_fx_target", u, cfg.target); set("beat_fx_on", u, cfg.on);
      fxEngaged.current.add(u);
    } else {   // unit off and un-routed again
      set("beat_fx_on", u, 0); set("beat_fx_target", u, 0); fxEngaged.current.delete(u);
    }
  };
  useEffect(() => () => { fxEngaged.current.forEach((u) => { set("beat_fx_on", u, 0); set("beat_fx_target", u, 0); }); }, []);
  const masterBpm = fxBpm > 0 ? fxBpm : (decks.find((x) => x?.is_master)?.bpm || 120);
  const fxInfo = (type = fxType, time = fxTime, bpm = masterBpm, auto = fxBpm <= 0) =>
    `BEAT FX ${FX_NAMES[type] ?? type} · ${fxParam(type, time)} · ${auto ? "AUTO" : "TAP"} ${bpm.toFixed(1)} BPM · CH ${chSel === 3 ? "1&2" : chSel}`;
  const fxSelect = (k: boolean) => {
    const s = k || shift; if (s) consume();
    const nt = (fxType + (s ? -1 : 1) + FX_NAMES.length) % FX_NAMES.length;
    const list = paramList(nt), keep = list.includes(fxTime) ? fxTime : 0.5;
    set("beat_fx_type", 0, nt); if (keep !== fxTime) set("beat_fx_time", 0, keep);
    hud(fxInfo(nt, keep));
  };
  const taps = useRef<number[]>([]);
  const beatKey = (dir: 1 | -1, k: boolean) => {
    const s = k || shift;
    if (s) {
      consume();
      if (dir < 0) { set("beat_fx_bpm", 0, 0); taps.current = []; hud(fxInfo(fxType, fxTime, decks.find((x) => x?.is_master)?.bpm || 120, true)); return; }
      const now = Date.now(); taps.current = [...taps.current.filter((x) => now - x < 2500), now].slice(-5);
      if (taps.current.length >= 2) {
        const iv = (taps.current[taps.current.length - 1] - taps.current[0]) / (taps.current.length - 1);
        const bpm = clamp(60000 / iv, 40, 300); set("beat_fx_bpm", 0, Math.round(bpm * 10) / 10); hud(fxInfo(fxType, fxTime, bpm, false));
      } else hud("TAP: keep tapping SHIFT + BEAT ▶");
      return;
    }
    const list = paramList(fxType);
    let i = list.findIndex((x) => Math.abs(x - fxTime) < 1e-6); if (i < 0) i = Math.floor(list.length / 2);
    const nv = list[clamp(i + dir, 0, list.length - 1)];
    set("beat_fx_time", 0, nv); hud(fxInfo(fxType, nv));
  };
  const releaseT = useRef<number | null>(null);
  const onOff = (k: boolean) => {
    const s = k || shift;
    if (s) { // Release FX: Beat FX off and a short vinyl-brake release applied to the selected channel(s)
      consume();
      const beat = 60 / masterBpm;
      set("beat_fx_on", 0, 0);   // manual: "Beat FX is turned off, and Release FX is applied"
      override("release", { type: 14, time: 1, target: chSel, on: 1 });
      if (releaseT.current) window.clearTimeout(releaseT.current);
      releaseT.current = window.setTimeout(() => { override("release", null); releaseT.current = null; }, beat * 2000);
      hud("RELEASE FX: VINYL BRAKE"); return;
    }
    set("beat_fx_on", 0, fxOn ? 0 : 1); if (!fxOn) hud(fxInfo());
  };

  // ── Smart CFX ──
  const [smartCfx, setSmartCfx] = useState(false), [preset, setPreset] = useState(0);
  const colorBase = useRef<{ fx: number; res: number } | null>(null);
  const applyPreset = (p: number) => { set("color_fx", 0, SMART_CFX[p].fx); set("color_res", 0, SMART_CFX[p].res); };
  const smartCfxKey = (k: boolean) => {
    const s = k || shift;
    if (s) { consume(); const p = (preset + 1) % SMART_CFX.length; setPreset(p); if (smartCfx) applyPreset(p); hud(`SMART CFX PRESET ${p + 1}: ${SMART_CFX[p].name}`); return; }
    if (!smartCfx) { colorBase.current = { fx: v("color_fx", 0, 0), res: v("color_res", 0, 0.3) }; applyPreset(preset); hud(`SMART CFX ON: ${SMART_CFX[preset].name}`); }
    else { const b = colorBase.current ?? { fx: 0, res: 0.3 }; set("color_fx", 0, b.fx); set("color_res", 0, b.res); hud("SMART CFX OFF"); }
    setSmartCfx(!smartCfx);
  };

  // ── Smart Fader: tempo blend, automatic EQ LOW exchange and edge echo driven by the faders (manual p.71–73) ──
  const [smartFader, setSmartFader] = useState(false);
  const lowBand = profile.bands[profile.bands.length - 1]?.control ?? "eq_lo";
  const lowMin = profile.bands[profile.bands.length - 1]?.min ?? -26;
  const userLow = useRef<[number, number]>([0, 0]);
  const sentLow = useRef<[number, number]>([NaN, NaN]);
  const prevXf = useRef(v("xf_pos", 0, 0));
  const echoT = useRef<number | null>(null);
  const smart = (f0: number, f1: number, xf: number) => {
    // channel gains through the crossfader (channel 1 left, channel 2 right)
    const g0 = f0 * (xf <= 0 ? 1 : 1 - xf), g1 = f1 * (xf >= 0 ? 1 : 1 + xf);
    const b = [0, 1].map((i) => { const x = decks[i]; return x && x.rate > 0 && x.bpm > 0 ? x.bpm / x.rate : 0; });
    if (b[0] > 0 && b[1] > 0 && g0 + g1 > 1e-3) {
      const target = (b[0] * g0 + b[1] * g1) / (g0 + g1);
      const m = decks[1]?.is_master ? 1 : 0;
      tr(m, { action: "rate", rate: clamp(target / b[m], 0.25, 4) });
    }
    const u = (xf + 1) / 2, k = clamp((u - 1 / 3) * 3, 0, 1);
    const lows: [number, number] = [userLow.current[0] + (lowMin - userLow.current[0]) * k, lowMin + (userLow.current[1] - lowMin) * k];
    lows.forEach((x, c) => { if (!(Math.abs(x - sentLow.current[c]) < 0.05)) { sentLow.current[c] = x; set(lowBand, c, x); } });
    const p = prevXf.current; prevXf.current = xf;
    const edge = xf >= 0.98 && p < 0.98 ? 0 : xf <= -0.98 && p > -0.98 ? 1 : -1; // moved all the way to an edge → echo on the deck being cut
    if (edge >= 0) {
      override("smart", { type: 1, time: 0.5, target: 1 << edge, on: 1 });
      if (echoT.current) window.clearTimeout(echoT.current);
      echoT.current = window.setTimeout(() => { override("smart", null); echoT.current = null; }, (4 * 60000) / masterBpm);
    }
  };
  const smartKey = () => {
    if (!smartFader) {
      const b = [0, 1].map((i) => decks[i]?.has_track && (decks[i]?.bpm ?? 0) > 0);
      userLow.current = [v(lowBand, 0, 0), v(lowBand, 1, 0)]; sentLow.current = [NaN, NaN];
      if (b[0] && b[1]) {
        const m = decks[1]?.is_master ? 1 : 0;
        if (!decks[m]?.is_master) tr(m, { action: "master" });
        tr(1 - m, { action: "sync", on: true });
        hud("SMART FADER ON");
      } else hud("SMART FADER ON · tempo blend needs two analysed tracks");
      setSmartFader(true);
      smart(v("fader", 0, 1), v("fader", 1, 1), v("xf_pos", 0, 0));
    } else {
      userLow.current.forEach((x, c) => set(lowBand, c, x));
      if (echoT.current) { window.clearTimeout(echoT.current); echoT.current = null; override("smart", null); }
      setSmartFader(false); hud("SMART FADER OFF");
    }
  };

  // ── fader start (SHIFT + channel fader / crossfader, manual p.67) ──
  const startDeck = (c: number) => { const x = decks[c]; if (!x?.has_track) return; const sr = x.position_s > 0 ? x.position_frames / x.position_s : 44100; tr(c, { action: "seek", frame: x.cue_s * sr }); tr(c, { action: "play", quantize: false }); };
  const backCue = (c: number) => { const x = decks[c]; if (!x?.has_track || !x.playing) return; const sr = x.position_s > 0 ? x.position_frames / x.position_s : 44100; tr(c, { action: "pause" }); tr(c, { action: "seek", frame: x.cue_s * sr }); };
  const fader = (c: number, x: number) => {
    const prev = v("fader", c, 1);
    if (shift) { if (prev <= 0.02 && x > 0.02) { consume(); startDeck(c); } else if (prev > 0.02 && x <= 0.02) { consume(); backCue(c); } }
    set("fader", c, x);
    if (smartFader) smart(c === 0 ? x : v("fader", 0, 1), c === 1 ? x : v("fader", 1, 1), v("xf_pos", 0, 0));
  };
  const crossfader = (x: number) => {
    const prev = v("xf_pos", 0, 0);
    if (shift) {
      if (prev <= -0.98 && x > -0.98) { consume(); startDeck(1); } else if (prev > -0.98 && x <= -0.98) { consume(); backCue(1); }
      if (prev >= 0.98 && x < 0.98) { consume(); startDeck(0); } else if (prev < 0.98 && x >= 0.98) { consume(); backCue(0); }
    }
    set("xf_pos", 0, x);
    if (smartFader) smart(v("fader", 0, 1), v("fader", 1, 1), x); else prevXf.current = x;
  };

  // ── headphone CUE + SHIFT tap tempo ──
  const tapCh = useRef<[number[], number[]]>([[], []]);
  const chCue = (c: number, k: boolean) => {
    const s = k || shift;
    if (!s) { set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1); return; }
    consume();
    const x = decks[c]; const base = x && x.rate > 0 && x.bpm > 0 ? x.bpm / x.rate : 0;
    const now = Date.now(); const list = [...tapCh.current[c].filter((q) => now - q < 2500), now].slice(-5); tapCh.current[c] = list;
    if (!base) { hud(`DECK ${c + 1}: TAP needs an analysed track`); return; }
    if (list.length < 2) { hud(`DECK ${c + 1} TAP…`); return; }
    const bpm = 60000 / ((list[list.length - 1] - list[0]) / (list.length - 1));
    tr(c, { action: "rate", rate: clamp(bpm / base, 0.25, 4) }); hud(`DECK ${c + 1} TAP ${bpm.toFixed(1)} BPM`);
  };

  // ── browse ──
  const [lib, setLib] = useState<TrackSummary[]>([]), [src, setSrc] = useState("All tracks"), [idx, setIdx] = useState(0);
  const loadAll = async (show = false) => { try { const ts = (await api.listTracks("")) ?? []; setLib(ts); setSrc("All tracks"); setIdx(0); if (show) hud(`ALL TRACKS · ${ts.length}`); } catch (e) { fail(e); } };
  useEffect(() => { loadAll(); }, []);
  const cur = lib[clamp(idx, 0, Math.max(0, lib.length - 1))];
  const curText = cur ? `${idx + 1}/${lib.length} · ${cur.title}${cur.artist ? ` – ${cur.artist}` : ""}${cur.bpm ? ` · ${cur.bpm.toFixed(1)} BPM` : ""}${cur.key ? ` · ${cur.key}` : ""}` : `${src}: empty`;
  const browseTurn = (s: number) => { if (!lib.length) { hud(`${src.toUpperCase()}: EMPTY`); return; } const j = clamp(idx + s, 0, lib.length - 1); setIdx(j); const c = lib[j]; hud(`▸ ${j + 1}/${lib.length} ${c.title}${c.artist ? ` – ${c.artist}` : ""}${c.bpm ? ` · ${c.bpm.toFixed(1)}` : ""}`); };
  const crateStep = useRef(0);
  const browsePress = async (k: boolean) => {
    const s = k || shift;
    if (s) { consume(); loadAll(true); return; } // BACK: up to the whole collection
    try { // tree view ↔ track list: step through the crates, then back to the whole collection
      const cs = (await api.listCrates()) ?? [];
      const all = (await api.listTracks("")) ?? [];
      crateStep.current = (crateStep.current + 1) % (cs.length + 1);
      if (crateStep.current === 0) { setLib(all); setSrc("All tracks"); setIdx(0); hud(`ALL TRACKS · ${all.length}`); return; }
      const c = cs[crateStep.current - 1]; const ts = all.filter((x) => c.members.includes(x.id));
      setLib(ts); setSrc(c.name); setIdx(0); hud(`CRATE ${c.name} · ${ts.length}`);
    } catch (e) { fail(e); }
  };
  const lastLoad = useRef<[number, number]>([0, 0]);
  const pendingDbl = useRef<{ deck: number; asset: string; p0: number; t0: number; r: number } | null>(null);
  useEffect(() => {
    const p = pendingDbl.current; if (!p) return;
    const x = decks[p.deck]; if (x?.asset_id !== p.asset || !x.has_track) return;
    pendingDbl.current = null;
    const sr = x.position_s > 0 ? x.position_frames / x.position_s : 44100;
    tr(p.deck, { action: "seek", frame: (p.p0 + ((Date.now() - p.t0) / 1000) * p.r) * sr });
    if (p.r > 0) tr(p.deck, { action: "play", quantize: false });
  }, [decks[0]?.asset_id, decks[1]?.asset_id, decks[0]?.has_track, decks[1]?.has_track]);
  const load = async (c: number, k: boolean) => {
    const s = k || shift;
    if (s) {
      consume();
      if (c === 1) { go("library"); return; } // VIEW: the enlarged browser
      const id = decks[0]?.asset_id; if (!id) { hud("RELATED TRACKS: load deck 1 first"); return; }
      try { // Related Tracks
        const sim = (await api.similar(id, 30)) ?? []; const all = (await api.listTracks("")) ?? [];
        const ts = sim.map((m) => all.find((x) => x.id === m.id)).filter((x): x is TrackSummary => !!x);
        setLib(ts); setSrc("Related tracks"); setIdx(0); hud(`RELATED TRACKS · ${ts.length}`);
      } catch (e) { fail(e); }
      return;
    }
    const now = Date.now(), twice = now - lastLoad.current[c] < 450; lastLoad.current[c] = now;
    if (twice) { // Instant Doubles: the other deck's track, at its position, playing if it plays
      const o = decks[1 - c]; if (!o?.asset_id) return;
      pendingDbl.current = { deck: c, asset: o.asset_id, p0: o.position_s, t0: Date.now(), r: o.playing ? o.rate : 0 };
      try { if (decks[c]?.asset_id === o.asset_id) { const p = pendingDbl.current; pendingDbl.current = null; const sr = o.position_s > 0 ? o.position_frames / o.position_s : 44100; tr(c, { action: "seek", frame: (p.p0 + ((Date.now() - p.t0) / 1000) * p.r) * sr }); if (p.r > 0 && !decks[c]?.playing) tr(c, { action: "play", quantize: false }); } else await api.loadDeck(c, o.asset_id); hud(`DECK ${c + 1}: INSTANT DOUBLES`); } catch (e) { pendingDbl.current = null; fail(e); }
      return;
    }
    if (!cur) { hud("NO TRACK SELECTED"); return; }
    if (decks[c]?.playing) { hud(`DECK ${c + 1} IS PLAYING`); return; }
    try { await api.loadDeck(c, cur.id); hud(`DECK ${c + 1} ◂ ${cur.title}`); } catch (e) { fail(e); }
  };

  // ── mixer strip ──
  const bands = profile.bands.slice(0, 3);
  const strip = (c: number, x: number) => {
    const fx = c === 0 ? 221.9 : 262.1;
    return (
      <g key={c}>
        <SKnob x={x} y={38} r={7.4} aria={`Channel ${c + 1} trim`} value={dbToPos(v("trim", c, 0), -24, 9)} min={-1} max={1} def={0} format={(p) => (p <= -0.999 ? "−∞ dB (off)" : dbFmt(posToDb(p, -24, 9)))} {...knob} onChange={(p) => set("trim", c, posToDb(p, -24, 9))} />
        {bands.map((b, i) => {
          const isLow = i === bands.length - 1 && smartFader;
          const val = isLow ? userLow.current[c] : Math.max(v(b.control, c, 0), b.min);
          const lo = b.kill ? -26 : b.min;
          return <SKnob key={b.control} x={x} y={61.4 + i * 23.95} r={8.4} aria={`Channel ${c + 1} ${["Hi", "Mid", "Low"][i] ?? b.label}`} value={dbToPos(val, lo, b.max)} min={-1} max={1} def={0}
            format={(p) => (b.kill && p <= -0.999 ? "kill" : dbFmt(posToDb(p, lo, b.max)))} {...knob}
            onChange={(p) => { const y = b.kill && p <= -0.999 ? -80 : posToDb(p, lo, b.max); if (isLow) { userLow.current[c] = y; smart(v("fader", 0, 1), v("fader", 1, 1), v("xf_pos", 0, 0)); } else set(b.control, c, y); }} />;
        })}
        <SKnob x={x} y={136.7} r={8.4} aria={`Channel ${c + 1} CFX`} value={v("color", c, 0)} min={-1} max={1} def={0} {...knob}
          format={(y) => (Math.abs(y) < 0.02 ? "off" : `${smartCfx ? SMART_CFX[preset].name : "FILTER/COLOUR"} ${y < 0 ? "LOW" : "HI"} ${Math.round(Math.abs(y) * 100)}%`)}
          onChange={(y) => set("color", c, Math.abs(y) < 0.02 ? 0 : y)} />
        <Meter x={c === 0 ? 237.2 : 246.4} peak={t?.decks?.[c]?.peak ?? 0} label={`Channel ${c + 1} level`} />
        <Key aria={`Channel ${c + 1} headphones cue (SHIFT: tap tempo)`} on={v("cue", c, 0) > 0.5} onPress={(k) => chCue(c, k)}>
          {ledRect(fx - 7.25, 158.85, 14.5, 6.1, "CUE", v("cue", c, 0) > 0.5)}</Key>
        <SFader x={fx - 1.4} y={182.9} w={2.8} h={39.6} aria={`Channel ${c + 1} fader`} value={v("fader", c, 1)} min={0} max={1} def={1} tickSide="none"
          capw={21.8} caph={8} capFill="url(#flx4-fcap)" capLine="#e5e5e5" slotFill="transparent" onChange={(y) => fader(c, y)} />
      </g>
    );
  };

  return (
    <Unit w={W} h={H} bg={BG} label="DDJ-FLX4 two-deck DJ controller" className="lic-unit">
      <Panel />
      {[0, 1].map((i) => (
        <Deck key={i} n={i} ox={i ? DX : 0} d={decks[i]} tr={tr} color={colors[i]} shift={shift} consume={consume} v={v} set={set} hud={hud} override={override} syncLocked={smartFader} />
      ))}

      {/* browse */}
      <Encoder cx={241.1} cy={12.9} r={6.4} aria="Rotary selector (browse)" valueText={`${src}: ${curText}`} onTurn={(s) => { if (shift) consume(); browseTurn(s); }} onPress={browsePress} />
      {[0, 1].map((c) => (
        <Key key={c} aria={c ? "Load deck 2 (twice: instant doubles; SHIFT: view)" : "Load deck 1 (twice: instant doubles; SHIFT: related tracks)"} title={`LOAD ${c + 1}: ${cur ? cur.title : "no track selected"}`} onPress={(k) => load(c, k)}>
          {darkRect(c ? 267.05 : 201.65, 12.8, 15.3, 6.8)}</Key>
      ))}

      {strip(0, 221.4)}{strip(1, 261.8)}
      {/* Bluetooth MIDI indicator: off = the unit is connected to the DJ application over USB (manual p.25) */}
      <g><title>{NA("Bluetooth MIDI (indicator off: connected to the app over USB)")}</title>
        <rect x={239.5} y={53.5} width={4.8} height={1.6} rx={0.8} fill="#3a4214" stroke="#0a0a0a" strokeWidth={0.3} /></g>

      {/* left column: MIC, SMART CFX, headphones, SMART FADER */}
      <SKnob x={184.2} y={86.6} r={7.4} aria="Mic level" value={0} min={0} max={1} def={0} disabled title={NA("microphone input (the app has no mic input)")} {...knob} />
      <Key aria={`Smart CFX ${smartCfx ? "on" : "off"} (SHIFT: preset ${preset + 1} ${SMART_CFX[preset].name})`} on={smartCfx} onPress={smartCfxKey}>
        {orangeArt(184.2, 136.7, 5.3, 6.8, smartCfx, false, ["SMART", "CFX"])}</Key>
      <SKnob x={184.2} y={164.2} r={7.2} aria="Headphones mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0.5} {...knob}
        format={(y) => (y < 0.02 ? "CUE" : y > 0.98 ? "MASTER" : `${Math.round((1 - y) * 100)}% cue / ${Math.round(y * 100)}% master`)} onChange={(y) => set("cue_mix", 0, y)} />
      <SKnob x={184.2} y={192.6} r={7.2} aria="Headphones level" value={lvlToPos(v("cue_db", 0, 0))} min={0} max={1} def={lvlToPos(-12)} format={(p) => dbFmt(posToLvl(p))} {...knob} onChange={(p) => set("cue_db", 0, posToLvl(p))} />
      <Key aria={`Smart Fader ${smartFader ? "on" : "off"}`} on={smartFader} onPress={smartKey}>
        {orangeArt(184.2, 222, 5.3, 6.8, smartFader, false, ["SMART", "FADER"])}</Key>

      {/* master */}
      <SKnob x={299.3} y={37.5} r={9.4} aria="Master level" value={lvlToPos(v("master_db", 0, 0))} min={0} max={1} def={1} format={(p) => dbFmt(posToLvl(p))} {...knob} onChange={(p) => set("master_db", 0, posToLvl(p))} />
      <Key aria="Master headphones cue" on={v("master_cue", 0, 0) > 0.5} onPress={() => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1)}>
        {ledRect(292.05, 59.8, 14.5, 5.8, "CUE", v("master_cue", 0, 0) > 0.5)}</Key>

      {/* beat FX */}
      <g role="radiogroup" aria-label="Beat FX channel select">
        <rect x={290.8} y={108.45} width={17} height={7.3} rx={1} fill="#0c0c0c" stroke="#3c3c3c" strokeWidth={0.4} />
        <rect x={292} y={110.6} width={14.6} height={3} rx={0.6} fill="#050505" />
        {[1, 2, 3].map((k, i) => {
          const x = [295.2, 299.4, 304.4][i];
          return (
            <Key key={k} aria={`Beat FX channel ${k === 3 ? "1&2" : k}`} on={chSel === k} onPress={() => { set("beat_fx_target", 0, k); hud(`BEAT FX CH ${k === 3 ? "1&2" : k}`); }}>
              <rect x={x - 2.2} y={108.6} width={4.4} height={7} fill="transparent" />
              {chSel === k && <><rect x={x - 2} y={109.3} width={4} height={5.6} rx={0.6} fill="#3a3a3a" stroke="#0a0a0a" strokeWidth={0.3} /><path d={`M${x} 110.1V114.1`} stroke="#9a9a9a" strokeWidth={0.4} /></>}
            </Key>
          );
        })}
      </g>
      <Key aria={`Beat FX select: ${FX_NAMES[fxType]} (SHIFT: reverse)`} onPress={fxSelect}>{darkRect(291.85, 133.6, 14.9, 6.8, tri(299.3, 137, 1.6, "d"))}</Key>
      <Key aria="Beat FX beat back (SHIFT: BPM AUTO)" onPress={(k) => beatKey(-1, k)}>{darkRect(287, 158.8, 10, 6.8, tri(292, 162.2, 1.5, "l"))}</Key>
      <Key aria="Beat FX beat forward (SHIFT: BPM TAP)" onPress={(k) => beatKey(1, k)}>{darkRect(301.7, 158.8, 10, 6.8, tri(306.7, 162.2, 1.5, "r"))}</Key>
      <SKnob x={299.3} y={192.6} r={9.4} aria="Beat FX level/depth" value={fxDepth} min={0} max={1} def={0.5} {...knob} format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("beat_fx_depth", 0, y)} />
      <Key aria={`Beat FX ${fxOn ? "on" : "off"} (SHIFT: release FX)`} on={fxOn} title={fxInfo()} onPress={onOff}>
        {orangeArt(299.3, 222, 6.8, 8.4, false, fxOn)}</Key>

      {/* crossfader */}
      <SFader x={222.2} y={248.9} w={39.6} h={2.2} horizontal aria="Crossfader" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        capw={8} caph={22.6} capFill="url(#flx4-xcap)" capLine="#e0e0e0" slotFill="transparent" onChange={crossfader} />

      {/* software read-out (what the DJ application's screen shows) */}
      {msg && (
        <g style={{ pointerEvents: "none" }} aria-live="polite">
          <rect x={205.5} y={227.6} width={73} height={8.2} rx={1.2} fill="#000" opacity={0.82} stroke="#ff9a33" strokeWidth={0.3} />
          <Label x={242} y={232.9} size={2.6} fill="#ffd9b3" weight={700}>{msg.text.length > 46 ? msg.text.slice(0, 45) + "…" : msg.text}</Label>
        </g>
      )}
    </Unit>
  );
}
