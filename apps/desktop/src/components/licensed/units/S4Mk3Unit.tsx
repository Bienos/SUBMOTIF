// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) four-channel all-in-one controller
// (KONTROL S4 MK3 layout). Geometry measured from the official manual's top-panel drawing (5. Overview, 2235 px wide)
// scaled to the 542 × 339 mm spec footprint; colours sampled from a press top-view photo. No manufacturer logos or
// wordmarks are drawn. Every enabled control drives SUBMOTIF; software-only parts with no honest equivalent
// (Remix Deck sampler, STEM decks, pattern recorder, preview player) and hardware the app lacks (external inputs,
// microphone, second headphone jack, haptic motor) stay drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail, TrackSummary, Crate } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SKnob, SMeter, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { ControllerProps, dbFmt, NA, S, V } from "./common";

// ---- geometry: drawing px → mm (panel 2232 px = 542 mm) ----
const SC = 542 / 2232;
const X = (px: number) => (px - 2) * SC;
const Y = (py: number) => (py - 137) * SC;
const L = (px: number) => px * SC;
const W = 542, TOP = 339, H = 358;
const OFF = 1485; // right deck = left deck + 1485 px

// ---- colours (sampled) and manual LED semantics ----
const BLUE = "#2f7dff", ORANGE = "#ff8a1c", RED = "#ff3a32", LEG = "#c9cacb";
const deckLed = (deck: number) => (deck < 2 ? BLUE : ORANGE); // Decks A/B blue, C/D orange (manual 7.16)
const LETTER = ["A", "B", "C", "D"];
const MFX = [ // FX SELECT: FILTER + four preselected slots → engine sound-colour FX
  { key: "FILTER", fx: 0, col: "#f3a531", name: "FILTER" },
  { key: "1", fx: 4, col: "#e8402e", name: "REVERB (SPACE)" },
  { key: "2", fx: 5, col: "#3ec84a", name: "DUAL DELAY (DUB ECHO)" },
  { key: "3", fx: 2, col: "#3f8fe8", name: "NOISE" },
  { key: "4", fx: 1, col: "#f0d030", name: "CRUSH" },
];
/** Engine beat FX second parameter per type: name, engine control, the type's default position (the engine's −1 /
 *  0 default) and whether the control is a speed (0..1 = ×0.25 … ×4, centre ×1). */
type FxP = { name: string; id: string; def: number; speed?: boolean };
const P = (name: string, def: number, id = "beat_fx_param", speed = false): FxP => ({ name, id, def, speed });
const FX_PARAM: Record<number, FxP> = { 0: P("SWING", 0, "beat_fx_swing"), 1: P("FEEDBACK", 0.43), 2: P("FEEDBACK", 0.67), 3: P("FEEDBACK", 0.58), 4: P("TONE", 0.7),
  5: P("TONE", 0.7), 6: P("FEEDBACK", 0.67), 7: P("FEEDBACK", 0.56), 8: P("RESONANCE", 0.5), 9: P("RESONANCE", 0.5), 10: P("GATE", 0.5),
  11: P("MUTE", 0, "beat_fx_mute"), 12: P("MUTE", 0, "beat_fx_mute"), 14: P("SPEED", 0.5, "beat_fx_rate", true), 15: P("SPEED", 0.5, "beat_fx_rate", true),
  16: P("RESONANCE", 0.5), 17: P("FEEDBACK", 0.6), 18: P("FEEDBACK", 0.6), 19: P("FEEDBACK", 0.6), 22: P("RESONANCE", 0.3), 23: P("RESONANCE", 0.3),
  24: P("PITCH", 0.5), 25: P("SPEED", 0.5, "beat_fx_rate", true) };
/** Controls reset to the engine default when the effect changes (the new effect loads its default parameter). */
const FX_P_RESET: [string, number][] = [["beat_fx_param", -1], ["beat_fx_swing", 0], ["beat_fx_mute", -1], ["beat_fx_rate", -1]];
const FX_TYPES = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL", "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS",
  "TIME SWEEP ECHO", "DUCKING ECHO", "ECHO OUT", "FILL OUT", "HELIX OUT", "HP FILTER", "LP FILTER", "FADER SYNTH", "BACK SPIN"];
const FX_BEATS = [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];
const LOOPS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
const SEND_TYPES = ["SHORT DELAY", "LONG DELAY", "DUB ECHO", "REVERB"];
const beatTxt = (b: number) => (b < 1 ? (b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`) : `${b}`);
const RANGE = 0.08; // TEMPO fader ±8 % (TRAKTOR default range)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const PREP = "Preparation list";
/** MASTER / BOOTH level knobs: centre = 0 dB, fully clockwise +6 dB, fully anticlockwise silent (−60 dB). */
const toDb = (x: number) => (x >= 0 ? x * 6 : x <= -0.99 ? -60 : -60 * Math.pow(-x, 2.2));
const toKnob = (db: number) => (db >= 0 ? db / 6 : db <= -60 ? -1 : -Math.pow(-db / 60, 1 / 2.2));

const BG = `<defs>
<linearGradient id="s4-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1d1e20"/><stop offset=".5" stop-color="#161719"/><stop offset="1" stop-color="#111213"/></linearGradient>
<linearGradient id="s4-fxbox" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#35342f"/><stop offset="1" stop-color="#2a2a27"/></linearGradient>
<linearGradient id="s4-mfx" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#42413d"/><stop offset="1" stop-color="#353431"/></linearGradient>
<radialGradient id="s4-knob" cx="40%" cy="30%" r="75%"><stop stop-color="#3a3b3d"/><stop offset=".6" stop-color="#151617"/><stop offset="1" stop-color="#070708"/></radialGradient>
<radialGradient id="s4-plat" cx="50%" cy="50%" r="50%"><stop stop-color="#9c9a98"/><stop offset=".55" stop-color="#7a7774"/><stop offset=".9" stop-color="#5a5754"/><stop offset="1" stop-color="#3c3a38"/></radialGradient>
<linearGradient id="s4-brush" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity=".18"/><stop offset=".35" stop-color="#ffffff" stop-opacity="0"/><stop offset=".55" stop-color="#ffffff" stop-opacity=".14"/><stop offset=".8" stop-color="#000000" stop-opacity=".12"/><stop offset="1" stop-color="#ffffff" stop-opacity=".08"/></linearGradient>
<linearGradient id="s4-cap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5d5e60"/><stop offset=".45" stop-color="#2c2d2f"/><stop offset="1" stop-color="#161718"/></linearGradient>
<linearGradient id="s4-capv" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#5d5e60"/><stop offset=".45" stop-color="#2c2d2f"/><stop offset="1" stop-color="#161718"/></linearGradient>
</defs>`;

// ---------------------------------------------------------------------------------------------------------------
// Endless push encoder (BROWSE, MOVE, LOOP): drag/wheel/arrow keys turn in detents, click/Enter presses.
function Enc({ x, y, r, aria, text, onTurn, onPress, disabled, title }: { x: number; y: number; r: number; aria: string; text: string; onTurn?: (dir: 1 | -1) => void; onPress?: () => void; disabled?: boolean; title?: string }) {
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const [ang, setAng] = useState(0);
  const live = !disabled && !!(onTurn || onPress);
  const turn = (dir: 1 | -1) => { setAng((a) => a + dir * 18); onTurn?.(dir); };
  return (
    <g className={`s-knob${live ? "" : " dead"}`} role="slider" tabIndex={live ? 0 : -1} aria-label={aria} aria-valuetext={text} aria-disabled={!live}
      style={{ cursor: live ? "ns-resize" : "default", touchAction: "none" }}
      onPointerDown={(e) => { if (!live) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, moved: false }; }}
      onPointerMove={(e) => {
        const s = drag.current; if (!s) return;
        const dy = s.y - e.clientY;
        if (Math.abs(dy) >= 10) { turn(dy > 0 ? 1 : -1); s.y = e.clientY; s.moved = true; }
      }}
      onPointerUp={() => { const s = drag.current; drag.current = null; if (s && !s.moved) onPress?.(); }}
      onPointerCancel={() => (drag.current = null)}
      onWheel={(e) => { if (live && onTurn) turn(e.deltaY < 0 ? 1 : -1); }}
      onKeyDown={(e) => {
        if (!live) return;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { turn(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress?.(); e.preventDefault(); }
      }}>
      <title>{title ?? `${aria}: ${text}`}</title>
      <circle cx={x} cy={y} r={r} fill="#060607" stroke="#3a3b3d" strokeWidth={0.5} />
      <circle cx={x} cy={y} r={r * 0.86} fill="url(#s4-knob)" stroke="#000" strokeWidth={0.6} />
      <g transform={`rotate(${ang} ${x} ${y})`}>
        {Array.from({ length: 24 }, (_, i) => { const a = (i * 15 * Math.PI) / 180; return <line key={i} x1={x + Math.cos(a) * r * 0.74} y1={y + Math.sin(a) * r * 0.74} x2={x + Math.cos(a) * r * 0.84} y2={y + Math.sin(a) * r * 0.84} stroke="#2c2d2f" strokeWidth={0.4} />; })}
      </g>
      <circle cx={x} cy={y} r={r * 0.6} fill="#101112" stroke="#2a2b2d" strokeWidth={0.3} />
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Jog wheel (scratch/bend copied from SJog; S4 look). Top plate = inside the platter, rim = outer ring.
// JOG mode: touch top plate scratches/holds; rim bends. Touch-sensitivity off (JOG lit red): top plate bends too.
// TT mode: same, platter marker turns at 33⅓ rpm. SHIFT + turn = fast seek. GRID held + turn = move the Beatgrid.
const RPM = 200;
function S4Jog({ cx, cy, r, pr, deck, d, tr, color, tt, touchOff, shift, grid, onGrid, fps }: {
  cx: number; cy: number; r: number; pr: number; deck: number; d?: DeckView; tr: Tr; color: string; tt: boolean; touchOff: boolean; shift: boolean; grid: boolean;
  onGrid: (frames: number) => void; fps: number;
}) {
  const ref = useRef<SVGCircleElement>(null);
  const st = useRef<{ mode: "scratch" | "bend" | "seek" | "grid"; a: number; t: number; idle: number | null; sent: number; acc: number; f0: number } | null>(null);
  const [touch, setTouch] = useState<string | null>(null);
  const has = !!d?.has_track;
  const angleOf = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    const x = e.clientX - (b.left + b.width / 2), y = e.clientY - (b.top + b.height / 2);
    return { a: (Math.atan2(y, x) * 180) / Math.PI, rr: Math.hypot(x, y) / (b.width / 2) };
  };
  const send = (mode: "scratch" | "bend", degPerS: number) => {
    if (mode === "scratch") tr(deck, { action: "scratch", touch: true, speed: clamp(degPerS / RPM, -8, 8) });
    else tr(deck, { action: "nudge", amount: clamp(degPerS / 4000, -0.1, 0.1) });
  };
  const up = () => {
    const s = st.current;
    if (!s) return;
    if (s.idle) window.clearTimeout(s.idle);
    if (s.mode === "scratch") tr(deck, { action: "scratch", touch: false, speed: 0 });
    else if (s.mode === "bend") tr(deck, { action: "nudge", amount: 0 });
    else if (s.mode === "grid" && Math.abs(s.acc) >= 0.5) onGrid(Math.round(s.acc * fps * 0.001)); // 1° = 1 ms of grid shift
    st.current = null; setTouch(null);
  };
  const rot = ((d?.position_s ?? 0) * RPM) % 360;
  const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
  const endWarn = has && !!d?.playing && (d?.duration_s ?? 0) - (d?.position_s ?? 0) < 30;
  const at = (rad: number, a: number) => [cx + rad * Math.sin((a * Math.PI) / 180), cy - rad * Math.cos((a * Math.PI) / 180)];
  const arc = (rad: number, a0: number, a1: number) => { const [x0, y0] = at(rad, a0), [x1, y1] = at(rad, a1); return `M${x0} ${y0}A${rad} ${rad} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  return (
    <g className="s-jog">
      {/* outer ring (rim) and LED ring: a lit segment shows the playback position (turns with playback), flashes in the last 30 s */}
      <g style={{ pointerEvents: "none" }}>
        <circle cx={cx} cy={cy} r={r} fill="#0b0b0c" stroke="#2a2b2d" strokeWidth={0.6} />
        {Array.from({ length: 90 }, (_, i) => { const [x0, y0] = at(r - 1.2, i * 4), [x1, y1] = at(r - 5, i * 4); return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#1a1b1d" strokeWidth={0.6} />; })}
        <circle cx={cx} cy={cy} r={pr + 3.2} fill="none" stroke="#0e1828" strokeWidth={2.6} />
        {has && <g>
          {endWarn && <animate attributeName="opacity" values="1;0.15;1" dur="0.6s" repeatCount="indefinite" />}
          <circle cx={cx} cy={cy} r={pr + 3.2} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={2.6} strokeDasharray={`${2 * Math.PI * (pr + 3.2) * frac} 999`} transform={`rotate(-90 ${cx} ${cy})`} />
          <path d={arc(pr + 3.2, rot - 14, rot + 14)} stroke={color} strokeWidth={2.8} fill="none" filter="url(#glow)" />
        </g>}
        <circle cx={cx} cy={cy} r={pr + 1.2} fill="#050505" />
        {/* brushed aluminium top plate; turns in TT mode */}
        <circle cx={cx} cy={cy} r={pr} fill="url(#s4-plat)" stroke={touch ? color : "#2b2a29"} strokeWidth={touch ? 1.4 : 0.6} />
        {Array.from({ length: 16 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={pr * (0.32 + i * 0.042)} fill="none" stroke="#ffffff" strokeOpacity={0.05} strokeWidth={0.5} />)}
        <circle cx={cx} cy={cy} r={pr} fill="url(#s4-brush)" />
        <g transform={`rotate(${tt ? rot : 0} ${cx} ${cy})`}>
          <circle cx={cx} cy={cy} r={pr * 0.37} fill="none" stroke="#5f5c59" strokeWidth={2.6} />
          <circle cx={cx} cy={cy} r={pr * 0.25} fill="#6a6764" stroke="#4d4a48" strokeWidth={0.6} />
          <rect x={cx - 0.9} y={cy - pr * 0.36 - 1.3} width={1.8} height={2.6} rx={0.4} fill="#3d3b39" />
        </g>
        {touch && <Label x={cx} y={cy + pr * 0.62} size={2.6} fill="#1d1d1d" weight={700}>{touch}</Label>}
      </g>
      <circle ref={ref} cx={cx} cy={cy} r={r} fill="transparent" role="slider" tabIndex={0}
        aria-label={`Deck ${LETTER[deck]} jog wheel${grid ? " (GRID: move beatgrid)" : shift ? " (SHIFT: fast seek)" : ""}`}
        aria-valuenow={Number((d?.position_s ?? 0).toFixed(1))} aria-valuetext={fmtTime(d?.position_s)} style={{ cursor: has ? "grab" : "default", touchAction: "none" }}
        onPointerDown={(e) => {
          if (!has) return;
          try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ }
          const { a, rr } = angleOf(e);
          const top = rr < pr / r;
          const mode = grid ? "grid" : shift ? "seek" : !d?.playing || (top && !touchOff) ? "scratch" : "bend";
          st.current = { mode, a, t: performance.now(), idle: null, sent: 0, acc: 0, f0: d?.position_frames ?? 0 };
          setTouch(mode === "grid" ? "GRID" : mode === "seek" ? "SEEK" : mode === "scratch" ? "SCRATCH" : "BEND");
          if (mode === "scratch") tr(deck, { action: "scratch", touch: true, speed: 0 });
        }}
        onPointerMove={(e) => {
          const s = st.current;
          if (!s) return;
          const { a } = angleOf(e), now = performance.now();
          let da = a - s.a; if (da > 180) da -= 360; if (da < -180) da += 360;
          if (s.mode === "grid") { s.acc += da; s.a = a; return; }
          if (s.mode === "seek") { // fast seek: one turn ≈ 30 s
            s.acc += da; s.a = a;
            if (now - s.sent >= 30) { tr(deck, { action: "seek", frame: Math.max(0, s.f0 + (s.acc / 360) * 30 * fps) }); s.sent = now; }
            return;
          }
          if (now - s.sent >= 15) { send(s.mode, (da / Math.max(1, now - s.t)) * 1000); s.sent = now; s.a = a; s.t = now; }
          if (s.idle) window.clearTimeout(s.idle);
          s.idle = window.setTimeout(() => { const c = st.current; if (c && (c.mode === "scratch" || c.mode === "bend")) send(c.mode, 0); }, 60);
        }}
        onPointerUp={up} onPointerCancel={up}
        onKeyDown={(e) => {
          if (!has || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
          const sgn = e.key === "ArrowRight" ? 1 : -1;
          if (grid) onGrid(sgn * Math.round(fps * 0.005));
          else if (shift) tr(deck, { action: "seek", frame: Math.max(0, (d?.position_frames ?? 0) + sgn * fps * 2) });
          else if (d?.playing) tr(deck, { action: "nudge", amount: 0.04 * sgn }); else tr(deck, { action: "seek", frame: Math.max(0, (d?.position_frames ?? 0) + sgn * 441) });
          e.preventDefault();
        }}
        onKeyUp={(e) => { if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && d?.playing && !grid && !shift) tr(deck, { action: "nudge", amount: 0 }); }}>
        <title>{`Deck ${LETTER[deck]} jog: top plate ${touchOff ? "bends (touch-sensitivity off)" : "scratches/holds"}, rim bends; SHIFT + turn fast-seeks; hold GRID + turn moves the beatgrid. Haptic Drive feedback (ticks, haptic hotcues, tension): ${NA("no force-feedback motor in a screen jog")}`}</title>
      </circle>
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
type DeckState = { lock: boolean; tt: boolean; touchOff: boolean; loopIdx: number };
const DEF: DeckState = { lock: false, tt: false, touchOff: false, loopIdx: 7 };

/** One deck side (left: A/C, right: B/D): FX unit, browse column, jog, transport, pads, display, tempo. */
function DeckSide({ side, n, decks, tr, v, set, ds, setDs, quant, snap, lib, crates, reloadCrates, shift, setShift }: {
  side: 0 | 1; shift: boolean; setShift: (on: boolean) => void; n: number; decks: (DeckView | undefined)[]; tr: Tr; v: V; set: S; ds: DeckState[]; setDs: (deck: number, p: Partial<DeckState>) => void;
  quant: boolean; snap: boolean; lib: TrackSummary[]; crates: Crate[]; reloadCrates: () => void;
}) {
  const { notify, go } = useApp() as any;
  const ox = side ? OFF : 0;
  const XX = (px: number) => X(px + ox);
  const [focus, setFocus] = useState(0); // 0 = A/B, 1 = C/D
  const deck = side + 2 * focus;
  const live = deck < n;
  const d = live ? decks[deck] : undefined;
  const st = ds[deck] ?? DEF;
  const col = deckLed(deck);
  const [grid, setGrid] = useState(false);
  const [star, setStar] = useState(false);
  const [crateIdx, setCrateIdx] = useState(-1);
  const [sel, setSel] = useState(0);
  const [browseAt, setBrowseAt] = useState(0);
  const [msg, setMsg] = useState<{ text: string; at: number } | null>(null);
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [fader, setFader] = useState(0); // physical TEMPO fader (relative mode), −1 … +1
  const held = useRef<Record<number, { p0: number; t0: number; r: number } | null>>({});
  const revSlip = useRef(false);
  const prevAsset = useRef<string | null | undefined>(undefined);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const flash = (text: string) => setMsg({ text, at: Date.now() });
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then((x) => setDetail(x?.summary ? x : null)).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => {
    reload();
    // Relative TEMPO mode (manual default): a newly loaded track starts at its original tempo.
    const id = d?.asset_id ?? null;
    if (prevAsset.current !== undefined && prevAsset.current !== id && id && !d?.sync) tr(deck, { action: "rate", rate: 1 });
    prevAsset.current = id;
  }, [d?.asset_id, deck]);
  useEffect(() => { prevAsset.current = undefined; }, [deck]);
  useEffect(() => { if (!msg) return; const t = window.setTimeout(() => setMsg(null), 2500); return () => window.clearTimeout(t); }, [msg]);
  useEffect(() => { if (!browseAt) return; const t = window.setTimeout(() => setBrowseAt(0), 4000); return () => window.clearTimeout(t); }, [browseAt]);

  const crate = crateIdx >= 0 ? crates[crateIdx] : undefined;
  const list = crate ? lib.filter((t) => crate.members.includes(t.id)) : lib;
  const selT = list[clamp(sel, 0, Math.max(0, list.length - 1))];
  const prep = crates.find((c) => c.name === PREP);
  const prepTarget = (browseAt ? selT?.id : null) ?? d?.asset_id ?? selT?.id;
  const inPrep = !!prepTarget && !!prep?.members.includes(prepTarget);
  const cues: CueInfo[] = detail?.cues ?? [];
  const hot = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const snapF = (f: number) => {
    if (!snap || !g?.beats?.length) return f;
    let best = g.beats[0];
    for (const b of g.beats) if (Math.abs(b - f) < Math.abs(best - f)) best = b;
    return best;
  };
  const loopBeats = LOOPS[st.loopIdx];

  // ---- browse ----
  const browseTurn = (dir: 1 | -1) => {
    if (star) { const k = clamp(crateIdx + dir, -1, crates.length - 1); setCrateIdx(k); setSel(0); flash(k < 0 ? "ALL TRACKS" : crates[k].name.toUpperCase()); setBrowseAt(Date.now()); return; }
    setSel((s) => clamp(s + dir, 0, Math.max(0, list.length - 1))); setBrowseAt(Date.now());
  };
  const browsePress = () => {
    if (!live) return;
    if (!selT) { flash("NO TRACKS"); return; }
    api.loadDeck(deck, selT.id).then(() => { setBrowseAt(0); flash(`LOADED ${LETTER[deck]}`); }).catch(fail);
  };
  const togglePrep = async () => {
    if (!prepTarget) return;
    try {
      let c = crates.find((x) => x.name === PREP);
      if (!c) { const id = await api.createCrate(PREP); c = { id, name: PREP, members: [] }; }
      const on = c.members.includes(prepTarget);
      await api.setCrateMembers(c.id, on ? c.members.filter((x) => x !== prepTarget) : [...c.members, prepTarget]);
      flash(on ? "REMOVED FROM PREP LIST" : "ADDED TO PREP LIST"); reloadCrates();
    } catch (e) { fail(e); }
  };

  // ---- tempo (relative mode, lock, reset) ----
  const moveFader = (x: number) => {
    const delta = x - fader;
    setFader(x);
    if (!d || !has || st.lock) return;
    if (d.sync && !d.is_master) return; // synced deck: the TEMPO fader has no effect (manual 7.7)
    tr(deck, { action: "rate", rate: clamp(d.rate + delta * RANGE, 0.25, 3) });
  };
  const masterPress = () => {
    if (!has) return;
    if (shift) { tr(deck, { action: "rate", rate: clamp(1 + fader * RANGE, 0.25, 3) }); flash("TEMPO RESET TO FADER"); return; }
    tr(deck, { action: "master" });
  };
  const syncPress = () => {
    if (!live) return;
    if (shift) { setDs(deck, { lock: !st.lock }); flash(st.lock ? "TEMPO UNLOCKED" : "TEMPO LOCKED"); if (st.lock) tr(deck, { action: "rate", rate: clamp(d!.rate, 0.25, 3) }); return; }
    if (has) tr(deck, { action: "sync", on: !d?.sync });
  };
  const tempoLed = st.lock ? RED : has && Math.abs((d?.rate ?? 1) - 1) < 0.0005 ? BLUE : null;

  // ---- loops / move / key ----
  const loopTurn = (dir: 1 | -1) => {
    if (shift) { // SHIFT + LOOP turn: key shift in semitones
      const k = clamp(Math.round(v("key_shift", deck, 0)) + dir, -12, 12);
      set("key_shift", deck, k); flash(`KEY ${k > 0 ? "+" : ""}${k}`); return;
    }
    const i = clamp(st.loopIdx + dir, 0, LOOPS.length - 1);
    setDs(deck, { loopIdx: i });
    if (d?.loop_active) { const a = d.loop_start_s * sr; tr(deck, { action: "loop_set", start: a, end: a + LOOPS[i] * fpb }); }
  };
  const loopPress = () => {
    if (!has) return;
    if (shift) { tr(deck, { action: "keylock", on: !d?.keylock }); flash(d?.keylock ? "KEYLOCK OFF" : "KEYLOCK ON"); return; }
    tr(deck, d?.loop_active ? { action: "loop_exit" } : { action: "loop", beats: loopBeats });
  };
  const moveTurn = (dir: 1 | -1) => {
    if (!has || shift) return;
    if (d?.loop_active) {
      const a = d.loop_start_s * sr + dir * loopBeats * fpb, b = d.loop_end_s * sr + dir * loopBeats * fpb;
      if (a >= 0) { tr(deck, { action: "beat_jump", beats: dir * loopBeats }); tr(deck, { action: "loop_set", start: a, end: b }); }
      return;
    }
    tr(deck, { action: "beat_jump", beats: dir * loopBeats });
  };

  // ---- hot cues (HOTCUES mode) ----
  const padDown = async (i: number) => {
    if (!d?.asset_id || !has) return;
    const c = hot[i];
    try {
      if (c && shift) { await api.deleteCue(c.id); reload(); return; }
      if (!c) {
        // during an active loop the pad stores a loop hot cue (loop in + loop length, green), otherwise a cue point
        const a = Math.round(d.loop_start_s * sr), b = Math.round(d.loop_end_s * sr);
        if (d.loop_active && b > a + 16) await api.setHotcue(d.asset_id, i, a, b); else await api.setHotcue(d.asset_id, i, snapF(pos));
        reload(); return;
      }
      if (c.loop_end_frame != null) { tr(deck, { action: "seek", frame: c.frame }); tr(deck, { action: "loop_set", start: c.frame, end: c.loop_end_frame }); return; }  // loop hot cue: jump + loop
      if (d.slip && d.playing) { held.current[i] = { p0: d.position_s, t0: Date.now(), r: d.rate }; tr(deck, { action: "slip_jump", frame: c.frame, hold: true }); return; }
      if (d.playing) { tr(deck, { action: "seek", frame: c.frame }); return; }
      held.current[i] = { p0: -1, t0: Date.now(), r: 0 }; // stopped deck: preview from the cue while held
      tr(deck, { action: "seek", frame: c.frame }); tr(deck, { action: "play", quantize: false });
    } catch (e) { fail(e); }
  };
  const padUp = (i: number) => {
    const h = held.current[i]; held.current[i] = null;
    const c = hot[i];
    if (!h || !c) return;
    if (h.p0 >= 0) tr(deck, { action: "slip_jump", frame: 0, hold: false }); // FLUX: the engine resumes on the virtual (flux) playhead
    else if (d?.playing) { tr(deck, { action: "pause" }); tr(deck, { action: "seek", frame: c.frame }); }
  };
  const revDown = () => { if (!has) return; revSlip.current = !d?.slip; if (!d?.slip) tr(deck, { action: "slip", on: true }); tr(deck, { action: "reverse", on: true }); };
  const revUp = () => { if (!has) return; tr(deck, { action: "reverse", on: false }); if (revSlip.current) { window.setTimeout(() => tr(deck, { action: "slip", on: false }), 30); revSlip.current = false; } };
  const gridShift = (frames: number) => {
    if (!d?.asset_id || !g?.id) { flash("NO BEATGRID"); return; }
    api.correctGrid(d.asset_id, g.id, { op: "shift", frames }).then(() => { flash(`GRID ${frames > 0 ? "+" : ""}${(frames / sr * 1000).toFixed(0)} ms`); reload(); }).catch(fail);
  };

  // ---- FX unit (left: FX 1 → engine BEAT FX; right: FX 2 → engine SEND FX) ----
  const fxKnob = (k: number, kx: number) => {
    const common = { x: XX(kx), y: Y(238), r: 7.6, labelSize: 0.01, skirt: "#0a0a0b", face: "url(#s4-knob)", capFill: "#141516", pointer: "#f1f1f1", tick: "#8d8d8d" } as const;
    if (side === 0) {
      const type = Math.round(v("beat_fx_type", 0, 1));
      const time = v("beat_fx_time", 0, 0.5);
      if (k === 0) return <SKnob key={k} {...common} aria="FX 1 knob 1 DRY/WET" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `D/W ${Math.round(x * 100)} %`} onChange={(x) => { set("beat_fx_depth", 0, x); flash(`FX1 D/W ${Math.round(x * 100)}%`); }} />;
      if (k === 1) {
        const sizeT = type === 4 || type === 5, pitchT = type === 13;
        const idx = FX_BEATS.reduce((b, x, i) => (Math.abs(x - time) < Math.abs(FX_BEATS[b] - time) ? i : b), 0);
        const q = idx / (FX_BEATS.length - 1);
        const val = sizeT ? clamp(time, 0, 1) : pitchT ? (clamp(time, -1, 1) + 1) / 2 : Math.round(acc.time * (FX_BEATS.length - 1)) === idx ? acc.time : q;
        const txt = (x: number) => (sizeT ? `SIZE ${Math.round(x * 100)} %` : pitchT ? `PITCH ${Math.round((x * 2 - 1) * 100)}` : `${beatTxt(FX_BEATS[Math.round(x * (FX_BEATS.length - 1))])} BEAT`);
        return <SKnob key={k} {...common} aria="FX 1 knob 2 time" value={val} min={0} max={1} def={0.5} format={txt}
          onChange={(x) => { setAcc((a) => ({ ...a, time: x })); set("beat_fx_time", 0, sizeT ? x : pitchT ? x * 2 - 1 : FX_BEATS[Math.round(x * (FX_BEATS.length - 1))]); flash(`FX1 ${txt(x)}`); }} />;
      }
      if (k === 2) return <SKnob key={k} {...common} aria="FX 1 knob 3 effect select" value={Math.round(acc.type) === type ? acc.type : type} min={0} max={FX_TYPES.length - 1} def={1} format={(x) => FX_TYPES[Math.round(x)]}
        onChange={(x) => { setAcc((a) => ({ ...a, type: x })); const t = Math.round(x); if (t !== type) { set("beat_fx_type", 0, t); FX_P_RESET.forEach(([id, d]) => set(id, 0, d)); flash(`FX1 ${FX_TYPES[t]}`); } }} />;
      const fp = FX_PARAM[type];
      if (!shift) {  // knob 4 = the effect's second parameter (loaded at its default when the effect changes); SHIFT + knob 4 = FX tempo
        if (!fp) return <SKnob key={k} {...common} aria="FX 1 knob 4 parameter" value={0} min={0} max={1} def={0} disabled title={`${FX_TYPES[type]} has no second parameter (SHIFT + knob 4 = FX tempo)`} />;
        const pv = v(fp.id, 0, -1), val = pv < 0 ? fp.def : pv;
        const ft = (x: number) => (fp.speed ? `${fp.name} ×${(0.25 * 16 ** x).toFixed(2)}` : `${fp.name} ${Math.round(x * 100)} %`);
        return <SKnob key={k} {...common} aria={`FX 1 knob 4 ${fp.name.toLowerCase()}`} value={val} min={0} max={1} def={fp.def} format={ft}
          title={`${FX_TYPES[type]} ${ft(val)} (SHIFT + knob 4 = FX tempo)`} onChange={(x) => { set(fp.id, 0, x); flash(`FX1 ${ft(x)}`); }} />;
      }
      const bpm = v("beat_fx_bpm", 0, 0);
      const bv = bpm <= 0 ? 0 : clamp((bpm - 60) / 140, 0.02, 1);
      const bt = (x: number) => (x < 0.02 ? "TEMPO AUTO" : `${Math.round(60 + x * 140)} BPM`);
      return <SKnob key={k} {...common} aria="FX 1 SHIFT + knob 4 tempo" value={bv} min={0} max={1} def={0} format={bt} onChange={(x) => { set("beat_fx_bpm", 0, x < 0.02 ? 0 : Math.round(60 + x * 140)); flash(`FX1 ${bt(x)}`); }} />;
    }
    if (k === 0) {
      const on = v("send_return", 0, 0) > 0;
      return <SKnob key={k} {...common} aria="FX 2 knob 1 DRY/WET (return level)" value={on ? v("send_return", 0, 0) : sendLevel.current} min={0} max={1} def={0.6} format={(x) => `D/W ${Math.round(x * 100)} %`}
        onChange={(x) => { sendLevel.current = Math.max(0.01, x); if (on) set("send_return", 0, Math.max(0.01, x)); flash(`FX2 D/W ${Math.round(x * 100)}%`); }} />;
    }
    if (k === 1) return <SKnob key={k} {...common} aria="FX 2 knob 2 size/feedback" value={v("send_size", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `SIZE ${Math.round(x * 100)} %`} onChange={(x) => { set("send_size", 0, x); flash(`FX2 SIZE ${Math.round(x * 100)}%`); }} />;
    if (k === 2) return <SKnob key={k} {...common} aria="FX 2 knob 3 time" value={v("send_time", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `TIME ${Math.round(x * 100)} %`} onChange={(x) => { set("send_time", 0, x); flash(`FX2 TIME ${Math.round(x * 100)}%`); }} />;
    return <SKnob key={k} {...common} aria="FX 2 knob 4 tone" value={v("send_tone", 0, 0)} min={-1} max={1} def={0} format={(x) => (Math.abs(x) < 0.02 ? "TONE FLAT" : x < 0 ? `TONE LPF ${Math.round(-x * 100)}` : `TONE HPF ${Math.round(x * 100)}`)} onChange={(x) => { set("send_tone", 0, x); flash(`FX2 TONE ${x.toFixed(2)}`); }} />;
  };
  const sendLevel = useRef(0.6);
  const [acc, setAcc] = useState({ type: 1, time: 0.3 }); // fractional positions of the stepped FX knobs (keyboard steps smaller than one detent)
  const fxOn = (k: number) => {
    const bx = [52, 176, 300, 424][k];
    const p = { x: XX(bx), y: Y(296), w: L(90), h: L(34), rx: 1, label: "", fill: "#1b1b1c", ring: "#3b3b3c", color: side ? "#f2b84a" : "#f2b84a" };
    let lit = false, aria = "", onClick: () => void = () => {};
    if (side === 0) {
      const bands = Math.round(v("beat_fx_bands", 0, 7));
      if (k === 0) { lit = v("beat_fx_on", 0, 0) > 0.5; aria = "FX 1 ON (effect on)"; onClick = () => { set("beat_fx_on", 0, lit ? 0 : 1); flash(lit ? "FX1 OFF" : `FX1 ${FX_TYPES[Math.round(v("beat_fx_type", 0, 1))]} ON`); }; }
      else { const bit = [0, 1, 2, 4][k]; lit = !!(bands & bit); aria = `FX 1 button ${k + 1}: ${["", "LOW", "MID", "HI"][k]} band`; onClick = () => { let b = bands ^ bit; if (!b) b = bit; set("beat_fx_bands", 0, b); flash(`FX1 BANDS ${[b & 1 ? "L" : "-", b & 2 ? "M" : "-", b & 4 ? "H" : "-"].join("")}`); }; }
    } else {
      const ty = Math.round(v("send_type", 0, 0));
      if (k === 0) { lit = v("send_return", 0, 0) > 0; aria = "FX 2 ON (unit on)"; onClick = () => { set("send_return", 0, lit ? 0 : sendLevel.current); flash(lit ? "FX2 OFF" : `FX2 ${SEND_TYPES[ty]} ON`); }; }
      else {
        const types = k === 1 ? [0, 1] : k === 2 ? [2] : [3];
        lit = types.includes(ty); aria = `FX 2 button ${k + 1}: ${k === 1 ? "DELAY (short/long)" : k === 2 ? "DUB ECHO" : "REVERB"}`;
        onClick = () => { const t = k === 1 ? (ty === 0 ? 1 : 0) : types[0]; set("send_type", 0, t); flash(`FX2 ${SEND_TYPES[t]}`); };
      }
    }
    return <g key={k}><SPush {...p} lit={lit} aria={aria} onClick={onClick} />
      <rect x={XX(bx) + 1.4} y={Y(296) + 1.6} width={1.6} height={1.6} fill={lit ? "#1b1b1c" : "#bdbdbd"} style={{ pointerEvents: "none" }} />
      <Label x={XX(bx) + 3.6} y={Y(296) + 3.2} size={2.2} anchor="start" fill={lit ? "#1b1b1c" : LEG} weight={700}>ON</Label></g>;
  };

  // ---- display ----
  const key = detail?.summary?.camelot ?? detail?.summary?.key ?? "—";
  const ks = Math.round(v("key_shift", deck, 0));
  const remain = has ? (d!.duration_s - d!.position_s) : null;
  const bpmNow = d?.bpm ? d.bpm * (d.rate || 1) : null;
  const browsing = !!browseAt;
  const screen: ReactNode = (
    <div style={{ width: "100%", height: "100%", background: "#050607", padding: 1, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 0.6, position: "relative", fontSize: 2.4 }}>
      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: 700, fontSize: 2.6, color: "#fff" }}>{live ? (d?.title ?? "No track loaded") : "—"}</div>
      <div style={{ display: "flex", gap: 1, alignItems: "center" }}>
        <span style={{ flex: 1, background: "#26292d", padding: "0 0.8px", fontWeight: 700 }}>{bpmNow ? bpmNow.toFixed(2) : "—"}</span>
        <span style={{ flex: 1, background: "#c83e86", color: "#fff", padding: "0 0.8px", fontWeight: 700, textAlign: "right" }}>{key}{ks ? ` ${ks > 0 ? "+" : ""}${ks}` : ""}{d?.keylock ? <span style={{ color: "#4da3ff" }}> ●</span> : null}</span>
      </div>
      <div style={{ display: "flex", gap: 1, alignItems: "stretch" }}>
        <span style={{ flex: 2.2, background: "#2a2e33", fontSize: 5.4, fontWeight: 800, textAlign: "center", lineHeight: "6.6px", color: remain != null && remain < 30 ? "#ff5a4f" : "#fff" }}>{remain != null ? `-${fmtTime(remain)}` : "--:--"}</span>
        <span style={{ flex: 1, background: d?.loop_active ? "#2fbf5a" : "#3a3e44", color: d?.loop_active ? "#04140a" : "#fff", fontSize: 5.4, fontWeight: 800, textAlign: "center", lineHeight: "6.6px" }}>{beatTxt(loopBeats)}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <Waveform label={`Deck ${LETTER[deck]} overview`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={7} resolution={4}
          frames={detail?.frames ?? undefined} position={pos} cues={cues} onSeek={(f) => has && tr(deck, { action: "seek", frame: f })} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 1.9, color: "#9aa0a6" }}>
        <span>{LETTER[deck]}{d?.is_master ? " MASTER" : ""}{d?.sync ? " SYNC" : ""}</span><span>{d?.slip ? "FLUX " : ""}{quant ? "Q" : ""}{st.lock ? " LOCK" : ""}</span>
      </div>
      {(browsing || msg) && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(5,6,7,0.94)", padding: 1, boxSizing: "border-box", fontSize: 2.3, display: "flex", flexDirection: "column", gap: 0.4 }}>
          {msg && <div style={{ fontWeight: 800, color: "#ffd36a", fontSize: 2.6 }}>{msg.text}</div>}
          {browsing && <>
            <div style={{ color: "#9aa0a6", fontSize: 1.9 }}>{crate ? crate.name.toUpperCase() : "ALL TRACKS"} · {list.length}</div>
            {list.slice(Math.max(0, sel - 2), Math.max(0, sel - 2) + 5).map((t) => (
              <div key={t.id} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", background: t.id === selT?.id ? col : "transparent", color: t.id === selT?.id ? "#000" : "#e6e8ea", padding: "0 0.6px" }}>
                {prep?.members.includes(t.id) ? "◆ " : ""}{t.title}</div>))}
          </>}
        </div>
      )}
    </div>
  );

  // ---- shorthand for the round rubber buttons ----
  const round = (cx: number, cy: number, label: string, o: { aria: string; lit?: boolean; color: string; onClick?: () => void; onDown?: () => void; onUp?: () => void; disabled?: boolean; title?: string }) =>
    <SPush cx={XX(cx)} cy={Y(cy)} r={L(22)} label={label} size={2.3} fill="#121314" ring={o.lit ? o.color : "#3b3c3e"} ringWidth={0.7} textColor="#a9abad" litText="#0b0c0d" {...o} />;
  const pad = (i: number) => {
    const c = hot[i];
    const px = [202, 301, 400, 499][i % 4], py = i < 4 ? 1285 : 1376;
    return (
      <g key={i}>
        <SPush x={XX(px)} y={Y(py)} w={L(80)} h={L(73)} rx={1} label="" fill="#9aa3ae" ring="#2a2c2f" color={c ? (shift ? "#ff6a5a" : c.loop_end_frame != null ? "#3fe07a" : "#4aa6ff") : "#9aa3ae"} lit={!!c}
          aria={`Deck ${LETTER[deck]} pad ${i + 1}: ${c ? (shift ? "delete hot cue" : c.loop_end_frame != null ? "call loop hot cue" : "call hot cue") : d?.loop_active ? "store loop hot cue" : "store hot cue"}`} disabled={!has}
          title={!live ? NA("deck not in use (two-deck setup)") : undefined} onDown={() => padDown(i)} onUp={() => padUp(i)} />
        <Label x={XX(px) + 1.2} y={Y(py) + 2.8} size={2.2} anchor="start" fill="#1a1b1c" weight={700}>{i + 1}</Label>
      </g>
    );
  };
  const tx = (px: number, py: number, t: string, size = 2.4, anchor: "start" | "middle" | "end" = "middle", fill = LEG) => <Label x={XX(px)} y={Y(py)} size={size} anchor={anchor} fill={fill} weight={600}>{t}</Label>;

  return (
    <g>
      {/* FX unit */}
      {[0, 1, 2, 3].map((k) => fxKnob(k, [97, 221, 344, 468][k]))}
      {[0, 1, 2, 3].map(fxOn)}

      {/* browse column */}
      <SPush x={XX(564)} y={Y(186)} w={L(32)} h={L(32)} rx={0.8} label="▶" size={2.4} fill="#1b1c1d" ring="#3a3b3d" color="#4aa6ff" aria={`Deck ${LETTER[deck]} preview player`} disabled
        title={NA("the laptop DJ software's browser preview player (no separate preview deck for library tracks)")} />
      <SPush x={XX(564)} y={Y(242)} w={L(32)} h={L(32)} rx={0.8} label="★" size={2.6} fill="#1b1c1d" ring="#3a3b3d" color="#4aa6ff" lit={star} aria={`Deck ${LETTER[deck]} favorites (hold + turn BROWSE: crates)`}
        onDown={() => { setStar(true); setBrowseAt(Date.now()); }} onUp={() => setStar(false)} />
      <SPush x={XX(564)} y={Y(299)} w={L(32)} h={L(32)} rx={0.8} label="≡+" size={2.2} fill="#1b1c1d" ring="#3a3b3d" color="#4aa6ff" lit={inPrep} aria={`Deck ${LETTER[deck]} preparation list (add/remove ${prepTarget ? "track" : "—"})`}
        disabled={!prepTarget} onClick={togglePrep} />
      <Enc x={XX(664)} y={Y(230)} r={L(42)} aria={`Deck ${LETTER[deck]} browse encoder`} text={star ? (crate?.name ?? "All tracks") : selT ? selT.title : "no tracks"}
        onTurn={browseTurn} onPress={browsePress} disabled={!live} title={!live ? NA("deck not in use (two-deck setup)") : `Browse: turn to select (★ held: crate), press to load into deck ${LETTER[deck]} — ${selT?.title ?? "no tracks"}`} />
      <SPush x={XX(625)} y={Y(296)} w={L(80)} h={L(34)} rx={1} label="" fill="#1b1c1d" ring="#3a3b3d" color="#4aa6ff" aria="VIEW (open the Library)" onClick={() => go?.("library")} />
      <Label x={XX(629)} y={Y(296) + 3.2} size={2.2} anchor="start" fill={LEG} weight={700}>VIEW</Label>

      {/* transport mode / jog modes */}
      {round(125, 403, "FLX", { aria: `Deck ${LETTER[deck]} FLX (Flux mode)`, lit: !!d?.slip, color: RED, disabled: !has, onClick: () => { tr(deck, { action: "slip", on: !d?.slip }); flash(d?.slip ? "FLUX OFF" : "FLUX ON"); } })}
      {round(73, 463, "REV", { aria: `Deck ${LETTER[deck]} REV (hold: reverse with Flux)`, lit: !!d?.reverse, color: RED, disabled: !has, onDown: revDown, onUp: revUp })}
      {round(52, 829, "GRID", { aria: `Deck ${LETTER[deck]} GRID (hold + turn jog: move beatgrid)`, lit: grid, color: "#e8eef5", disabled: !has, onDown: () => { setGrid(true); flash("GRID: TURN JOG"); }, onUp: () => setGrid(false) })}
      {round(95, 895, "TT", { aria: `Deck ${LETTER[deck]} TT (turntable mode)`, lit: st.tt, color: col, disabled: !live, onClick: () => { setDs(deck, { tt: true, touchOff: false }); flash("TT MODE"); } })}
      {round(151, 950, "JOG", {
        aria: `Deck ${LETTER[deck]} JOG (jog mode; again: top-plate touch on/off)`, lit: !st.tt, color: st.touchOff ? RED : col, disabled: !live,
        onClick: () => { if (st.tt) { setDs(deck, { tt: false }); flash("JOG MODE"); } else { setDs(deck, { touchOff: !st.touchOff }); flash(st.touchOff ? "TOUCH ON" : "TOUCH OFF"); } },
      })}
      <S4Jog cx={XX(375)} cy={Y(665)} r={L(318)} pr={L(243)} deck={deck} d={d} tr={tr} color={col} tt={st.tt} touchOff={st.touchOff} shift={shift} grid={grid} onGrid={gridShift} fps={sr} />

      {/* deck select / shift / encoders / display */}
      {[0, 1].map((f) => {
        const dk = side + 2 * f, ok = dk < n;
        return <SPush key={f} x={XX(f ? 110 : 52)} y={Y(1041)} w={L(40)} h={L(40)} rx={0.8} label={LETTER[dk]} size={2.6} fill="#c8ccd2" textColor="#2a2b2d" ring="#2a2b2d" color={deckLed(dk)}
          lit={focus === f} aria={`Deck select ${LETTER[dk]}`} disabled={!ok} title={ok ? undefined : NA("channels beyond the app's decks (two-deck setup)")} onClick={() => setFocus(f)} />;
      })}
      <SPush x={XX(52)} y={Y(1110)} w={L(98)} h={L(40)} rx={1} label="" fill="#1b1c1d" ring="#3a3b3d" color="#e8eef5" lit={shift} aria={`Deck ${LETTER[deck]} SHIFT (hold)`} onDown={() => setShift(true)} onUp={() => setShift(false)} />
      <Label x={XX(56)} y={Y(1110) + 3.2} size={2.2} anchor="start" fill={shift ? "#111" : LEG} weight={700}>SHIFT</Label>
      <Enc x={XX(243)} y={Y(1096)} r={L(42)} aria={`Deck ${LETTER[deck]} MOVE encoder`} text={`${d?.loop_active ? "move loop" : "beat jump"} ${beatTxt(loopBeats)} beats`} onTurn={moveTurn} disabled={!has}
        title={has ? `MOVE: turn to jump ${beatTxt(loopBeats)} beats (moves the loop while looping). SHIFT + MOVE: Remix/STEM volume — ${NA("Remix/STEM decks")}` : NA("no track loaded")} />
      <Enc x={XX(536)} y={Y(1096)} r={L(42)} aria={`Deck ${LETTER[deck]} LOOP encoder`} text={`loop ${beatTxt(loopBeats)} beats${d?.loop_active ? " (active)" : ""}`} onTurn={loopTurn} onPress={loopPress} disabled={!live}
        title="LOOP: turn = loop size, press = loop on/off; SHIFT + press = KEYLOCK, SHIFT + turn = key shift" />
      <SScreen x={XX(307)} y={Y(1035)} w={L(167)} h={L(120)}>{screen}</SScreen>

      {/* CUE / PLAY */}
      <SPush x={XX(48)} y={Y(1215)} w={L(107)} h={L(105)} rx={1.4} label="CUE" size={3.6} fill="#141516" ring="#c8ccd2" ringWidth={0.9} color={col} textColor="#6b6e72"
        lit={has && !d?.playing && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? 0)) < 0.05} aria={`Deck ${LETTER[deck]} CUE`} disabled={!has}
        onDown={() => tr(deck, { action: "cue_down" })} onUp={() => tr(deck, { action: "cue_up" })} />
      <SPush x={XX(48)} y={Y(1347)} w={L(107)} h={L(105)} rx={1.4} label="▶/II" size={3.6} fill="#141516" ring="#c8ccd2" ringWidth={0.9} color="#35e06a" textColor="#6b6e72"
        lit={!!d?.playing} aria={`Deck ${LETTER[deck]} play/pause`} disabled={!has} onClick={() => tr(deck, d?.playing ? { action: "pause" } : { action: "play", quantize: quant })} />

      {/* pad mode + pads */}
      <SPush x={XX(200)} y={Y(1218)} w={L(83)} h={L(32)} rx={0.8} label="HOTCUES" size={2.1} fill="#1b1c1d" ring="#3a3b3d" color={col} textColor="#8a8c8e" lit={live} aria={`Deck ${LETTER[deck]} HOTCUES pad mode`} disabled={!live} onClick={() => flash("HOTCUES")} />
      <SPush x={XX(300)} y={Y(1218)} w={L(33)} h={L(32)} rx={0.8} label="●" size={2.4} fill="#1b1c1d" ring="#3a3b3d" textColor="#8a8c8e" aria="Pattern recorder" disabled title={NA("Remix Deck pattern recorder (requires the laptop DJ software's Remix Decks)")} />
      <SPush x={XX(347)} y={Y(1218)} w={L(84)} h={L(32)} rx={0.8} label="SAMPLES" size={2.1} fill="#1b1c1d" ring="#3a3b3d" textColor="#8a8c8e" aria="SAMPLES pad mode" disabled title={NA("Remix Deck sampler (requires the laptop DJ software)")} />
      <SPush x={XX(447)} y={Y(1218)} w={L(34)} h={L(32)} rx={0.8} label="◀×" size={2.2} fill="#1b1c1d" ring="#3a3b3d" textColor="#8a8c8e" aria="Mute (samples / stem parts)" disabled title={NA("Remix Deck / STEM part mute (requires Remix or STEM decks)")} />
      <SPush x={XX(497)} y={Y(1218)} w={L(83)} h={L(32)} rx={0.8} label="STEMS" size={2.1} fill="#1b1c1d" ring="#3a3b3d" textColor="#8a8c8e" aria="STEMS pad mode" disabled title={NA("STEM Decks (stem files are a research-build feature, not playable as deck parts)")} />
      {Array.from({ length: 8 }, (_, i) => pad(i))}

      {/* tempo */}
      <SPush x={XX(622)} y={Y(908)} w={L(85)} h={L(35)} rx={0.8} label="" fill="#1b1c1d" ring="#3a3b3d" color={ORANGE} lit={!!d?.is_master} aria={`Deck ${LETTER[deck]} MASTER (SHIFT: tempo reset)`} disabled={!has} onClick={masterPress} />
      <SPush x={XX(622)} y={Y(960)} w={L(85)} h={L(35)} rx={0.8} label="" fill="#1b1c1d" ring="#3a3b3d" color={BLUE} lit={!!d?.sync} aria={`Deck ${LETTER[deck]} SYNC (SHIFT: lock tempo)`} disabled={!live} onClick={syncPress} />
      {tx(626, 920, "MASTER", 2.1, "start", d?.is_master ? "#111" : LEG)}{tx(626, 931, "Reset", 1.9, "start", d?.is_master ? "#222" : "#7d7f82")}
      {tx(626, 972, "SYNC", 2.1, "start", d?.sync ? "#111" : LEG)}{tx(626, 983, "Lock", 1.9, "start", d?.sync ? "#222" : st.lock ? RED : "#7d7f82")}
      <SFader x={XX(659)} y={Y(1063)} w={L(10)} h={L(357)} capw={L(66)} caph={L(58)} aria={`Deck ${LETTER[deck]} tempo fader`} value={fader} min={-1} max={1} def={0} invert centerDetent tickSide="none"
        capFill="url(#s4-cap)" capLine="#e8e8e8" slotFill="#050505" format={(x) => `${x > 0 ? "+" : ""}${(x * RANGE * 100).toFixed(2)} %${st.lock ? " (locked)" : d?.sync && !d.is_master ? " (synced: no effect)" : ""}`} onChange={moveFader} />
      <circle cx={XX(608)} cy={Y(1240)} r={0.9} fill={tempoLed ?? "#2a2b2d"} filter={tempoLed ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
/** Static printed panel (pointer-transparent). */
function Panel() {
  const t = (px: number, py: number, s: string, size = 2.4, anchor: "start" | "middle" | "end" = "middle", fill = LEG, weight = 600) => <Label key={`${px}-${py}-${s}`} x={X(px)} y={Y(py)} size={size} anchor={anchor} fill={fill} weight={weight}>{s}</Label>;
  const sideArt = (ox: number, fx: string) => (
    <g key={ox}>
      <rect x={X(8 + ox)} y={Y(140)} width={L(527)} height={L(205)} rx={1} fill="#191a1c" stroke="#2c2d30" strokeWidth={0.4} />
      <rect x={X(45 + ox)} y={Y(185)} width={L(475)} height={L(150)} rx={1} fill="url(#s4-fxbox)" stroke="#3c3b37" strokeWidth={0.3} />
      {t(283 + ox, 201, fx, 2.3)}
      {[97, 221, 344, 468].map((k) => Array.from({ length: 11 }, (_, i) => { const a = ((-135 + i * 27) * Math.PI) / 180; return <circle key={`${k}-${i}`} cx={X(k + ox) + Math.sin(a) * 9.3} cy={Y(238) - Math.cos(a) * 9.3} r={0.28} fill="#bdbdbd" />; }))}
      {/* deck lower panel with the lighter diagonal plate */}
      <rect x={X(8 + ox)} y={Y(995)} width={L(590)} height={L(200)} fill="#0f1011" />
      <path d={`M${X(290 + ox)} ${Y(1195)}L${X(497 + ox)} ${Y(995)}H${X(598 + ox)}V${Y(1195)}Z`} fill="#202123" />
      <rect x={X(617 + ox)} y={Y(905)} width={L(95)} height={L(560)} rx={0.8} fill="#18191b" stroke="#2a2b2d" strokeWidth={0.3} />
      {t(55 + ox, 398, "TRANSPORT", 2.1, "middle")}{t(55 + ox, 409, "MODE", 2.1, "middle")}
      {t(675 + ox, 397, "HAPTIC DRIVE™", 2.1)}{t(675 + ox, 408, "JOG WHEEL", 2.1)}
      <path d={`M${X(595 + ox)} ${Y(388)}Q${X(660 + ox)} ${Y(430)} ${X(688 + ox)} ${Y(495)}`} stroke="#bdbdbd" strokeWidth={0.35} fill="none" />
      {t(588 + ox, 384, "−", 2.4)}{t(690 + ox, 505, "+", 2.4)}
      <circle cx={X(692 + ox)} cy={Y(435)} r={L(12)} fill="#e9e9e9" stroke="#555" strokeWidth={0.3} />
      <circle cx={X(692 + ox)} cy={Y(435)} r={L(6)} fill="#8a8a8a" />
      {t(65 + ox, 946, "HAPTIC DRIVE™", 2.1)}{t(65 + ox, 957, "MODE", 2.1)}
      <path d={`M${X(96 + ox)} ${Y(856)}l${L(-10)} ${L(-8)}M${X(124 + ox)} ${Y(925)}l${L(-8)} ${L(-8)}M${X(105 + ox)} ${Y(422)}l${L(-6)} ${L(10)}`} stroke="#8a8a8a" strokeWidth={0.35} />
      {t(100 + ox, 1023, "DECK SELECT", 2.2)}
      {t(243 + ox, 1158, "MOVE", 2.2)}{t(536 + ox, 1158, "LOOP", 2.2)}
      <rect x={X(200 + ox)} y={Y(1258)} width={L(380)} height={L(18)} fill="#2a2b2d" />
      {t(390 + ox, 1271, "PAD MODE", 2.2)}
      {t(664 + ox, 1013, "TEMPO", 2.2)}
      {t(630 + ox, 1038, "−", 2.6)}{t(630 + ox, 1450, "+", 2.6)}
      {[1034, 1446].map((y) => <g key={y}><circle cx={X(664 + ox)} cy={Y(y)} r={L(11)} fill="#0b0b0b" stroke="#5a5b5d" strokeWidth={0.3} /><path d={`M${X(664 + ox) - 1.6} ${Y(y)}h3.2M${X(664 + ox)} ${Y(y) - 1.6}v3.2`} stroke="#5a5b5d" strokeWidth={0.4} /></g>)}
      {Array.from({ length: 27 }, (_, i) => { const y = Y(1075 + i * 13.3); return <g key={i}><path d={`M${X(630 + ox)} ${y}h${L(22)}M${X(676 + ox)} ${y}h${L(22)}`} stroke={i === 13 ? "#d8d8d8" : "#8c8c8c"} strokeWidth={i === 13 ? 0.5 : 0.3} /></g>; })}
    </g>
  );
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={0} y={0} width={W} height={TOP} rx={4} fill="url(#s4-body)" stroke="#050505" strokeWidth={0.6} />
      <path d={`M${X(752)} 1V${TOP - 1}M${X(1487)} 1V${TOP - 1}`} stroke="#070707" strokeWidth={0.8} />
      {sideArt(0, "FX1")}{sideArt(OFF, "FX2")}
      <Label x={X(60)} y={Y(168)} size={5} anchor="start" fill="#d9d9d9" weight={300}>KONTROL S4</Label>
      {/* mixer: channel legends, dividers, meter frames */}
      {[828, 968, 1108, 1249].map((cx, i) => (
        <g key={cx}>
          <circle cx={X(cx - 57)} cy={Y(187)} r={0.5} fill="#6f7072" />
          {t(cx - 33, 191, "LINE", 2.1, "middle")}
          {t(cx - 33, 259, i === 0 ? "MIC C" : i === 3 ? "MIC D" : "PHONO", 2.1)}
          <circle cx={X(cx - 57)} cy={Y(255)} r={0.5} fill="#6f7072" />
          {t(cx + 33, 259, "GAIN", 2.1)}
          {t(cx, 449, "HI", 2.2)}{t(cx, 573, "MID", 2.2)}{t(cx, 697, "LOW", 2.2)}
          <rect x={X(cx - 57)} y={Y(281)} width={L(113)} height={L(40)} rx={0.8} fill="#202123" />
          {t(cx, 301, "FX", 2.1)}
          {[-1, 1].map((sd) => Array.from({ length: 15 }, (_, k) => <path key={`${sd}-${k}`} d={`M${X(cx + sd * 15)} ${Y(1084 + k * 13)}h${sd * L(30)}`} stroke="#9a9a9a" strokeWidth={0.32} />))}
          <path d={`M${X(cx - 45)} ${Y(1034)}h${L(28)}M${X(cx + 17)} ${Y(1034)}h${L(28)}`} stroke="#e6e6e6" strokeWidth={1.4} />
          {t(cx, 1040, ["C", "A", "B", "D"][i], 4.2, "middle", "#e8e8e8", 700)}
          {i < 3 && <path d={`M${X(cx + 70)} ${Y(270)}V${Y(700)}M${X(cx + 70)} ${Y(960)}V${Y(1275)}`} stroke="#d0d0d0" strokeWidth={0.4} />}
        </g>
      ))}
      <rect x={X(755)} y={Y(727)} width={L(575)} height={L(211)} fill="url(#s4-mfx)" />
      <rect x={X(1333)} y={Y(727)} width={L(152)} height={L(211)} fill="#24231f" />
      {t(1038, 747, "MIXER FX", 2.2)}{t(1408, 747, "FX SELECT", 2.2)}
      {[828, 968, 1108, 1249].map((cx) => Array.from({ length: 11 }, (_, i) => { const a = ((-135 + i * 27) * Math.PI) / 180; return <circle key={`${cx}-${i}`} cx={X(cx) + Math.sin(a) * 11.6} cy={Y(803) - Math.cos(a) * 11.6} r={0.3} fill="#cfcfcf" />; }))}
      {t(1408, 265, "MASTER", 2.2)}{t(1408, 697, "BOOTH", 2.2)}
      {t(1408, 379, "CLIP", 2.1)}
      {["6", "3", "0", "-3", "-6", "-9", "-12", "-15"].map((s, i) => t(1408, 399 + i * 20.6, s, 1.9))}
      {t(1408, 1081, "∩ MIX", 2.1)}{t(1408, 1219, "∩ VOL", 2.1)}
      {t(1038, 1334, "CARBON PROTECT FADERS", 2.2)}
      {Array.from({ length: 14 }, (_, i) => { const x = 950 + i * 13.6; return Math.abs(x - 1038) < 12 ? null : <path key={i} d={`M${X(x)} ${Y(1360)}V${Y(1392)}M${X(x)} ${Y(1418)}V${Y(1450)}`} stroke="#9a9a9a" strokeWidth={0.32} />; })}
      {t(865, 1410, "◀", 2.4)}{t(1212, 1410, "▶", 2.4)}
      {[903, 1173].map((x) => <circle key={x} cx={X(x)} cy={Y(1405)} r={L(11)} fill="#0b0b0b" stroke="#5a5b5d" strokeWidth={0.3} />)}
      {/* front panel (drawn as a strip below the top panel) */}
      <rect x={0} y={TOP + 2} width={W} height={H - TOP - 2} rx={2} fill="#0e0f10" stroke="#050505" strokeWidth={0.5} />
      <Label x={6} y={TOP + 6} size={2} anchor="start" fill="#8d8f91">FRONT PANEL</Label>
      <Label x={X(925)} y={TOP + 6} size={2} fill="#8d8f91">CROSSFADER CURVE</Label>
      <Label x={X(1150)} y={TOP + 6} size={2} fill="#8d8f91">CROSSFADER ASSIGN</Label>
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
export function S4Mk3Unit({ n, v, set, t, profile, decks, tr, colors: _colors }: ControllerProps) {
  const { notify } = useApp() as any;
  const [ds, setDsAll] = useState<DeckState[]>([DEF, DEF, DEF, DEF]);
  const setDs = (deck: number, p: Partial<DeckState>) => setDsAll((s) => s.map((x, i) => (i === deck ? { ...x, ...p } : x)));
  const [quant, setQuant] = useState(true);
  const [snap, setSnap] = useState(true);
  const [mfxSel, setMfxSel] = useState<number | null>(null); // FX SELECT held
  const mfxAssigned = useRef(false); // a channel ON was pressed while FX SELECT was held (per-channel assignment)
  const [mfxOn, setMfxOn] = useState([true, true, true, true]);
  const mfxStore = useRef([0, 0, 0, 0]);
  const [shifts, setShifts] = useState([false, false]);
  const shiftQ = shifts[0] || shifts[1];
  const [lib, setLib] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const reloadCrates = () => api.listCrates().then((c) => setCrates(c ?? [])).catch(() => setCrates([]));
  useEffect(() => { api.listTracks("").then((x) => setLib(x ?? [])).catch(() => setLib([])); reloadCrates(); }, []);
  void notify;

  const colorFx = Math.round(v("color_fx", 0, 0));
  const selIdx = Math.max(0, MFX.findIndex((m) => m.fx === colorFx));
  // per-channel Mixer FX (FX SELECT held + channel ON) — `color_fx_ch` −1 follows the global selection
  const chIdx = (ch: number) => { const t = Math.round(v("color_fx_ch", ch, -1)); const i = t >= 0 ? MFX.findIndex((m) => m.fx === t) : -1; return i >= 0 ? i : selIdx; };
  const target = Math.round(v("beat_fx_target", 0, 64));

  const channel = (ch: number, cx: number) => {
    const live = ch < n;
    const why = NA("channels beyond the app's decks (two-deck setup)");
    const amt = mfxOn[ch] ? v("color", ch, 0) : mfxStore.current[ch];
    const mi = chIdx(ch), fxCol = MFX[mi].col;
    const bit = 1 << ch;
    const fx1 = !!(target & bit), fx2 = v("send", ch, 0) > 0.5;
    const kn = { skirt: "#0a0a0b", face: "url(#s4-knob)", capFill: "#141516", pointer: "#f1f1f1", tick: "#8d8d8d", labelSize: 0.01 } as const;
    return (
      <g key={ch}>
        <SPush x={X(cx - 46)} y={Y(212)} w={L(26)} h={L(20)} rx={0.5} label="EXT" size={1.9} fill="#1b1c1d" ring="#4a4b4d" textColor="#c8c8c8" aria={`Channel ${LETTER[ch]} EXT input`} disabled
          title={NA("external phono/line/microphone inputs need audio input hardware the app does not use; each channel plays its deck")} />
        <SKnob {...kn} x={X(cx + 33)} y={Y(212)} r={6.6} aria={`Channel ${LETTER[ch]} gain`} value={v("trim", ch, 0)} min={-12} max={12} def={0} format={dbFmt}
          {...(live ? { onChange: (x: number) => set("trim", ch, x) } : { disabled: true, title: why })} />
        <SPush x={X(cx - 46)} y={Y(285)} w={L(30)} h={L(30)} rx={0.6} label="◀" size={2.2} fill="#1b1c1d" ring="#3a3b3d" color="#f2b84a" lit={fx1} aria={`Channel ${LETTER[ch]} assign FX unit 1`}
          {...(live ? { onClick: () => set("beat_fx_target", 0, (target & 15) ^ bit) } : { disabled: true, title: why })} />
        <SPush x={X(cx + 17)} y={Y(285)} w={L(30)} h={L(30)} rx={0.6} label="▶" size={2.2} fill="#1b1c1d" ring="#3a3b3d" color="#f2b84a" lit={fx2} aria={`Channel ${LETTER[ch]} assign FX unit 2`}
          {...(live ? { onClick: () => set("send", ch, fx2 ? 0 : 1) } : { disabled: true, title: why })} />
        {profile.bands.slice(0, 3).map((b, k) => {
          // HI / MID / LOW: centre detent = 0 dB (as on the unit); left half → band minimum (kill where the profile has one), right half → maximum.
          const db = v(b.control, ch, 0);
          const pos = db >= 0 ? db / b.max : -Math.min(1, db / b.min);
          const toDb = (x: number) => (x >= 0 ? x * b.max : b.kill && x <= -0.985 ? -80 : -x * b.min);
          return <SKnob key={b.control} {...kn} x={X(cx)} y={Y([395, 518, 642][k])} r={7.4} aria={`Channel ${LETTER[ch]} ${["HI", "MID", "LOW"][k]}`} value={pos} min={-1} max={1} def={0}
            format={(x) => (toDb(x) <= -79 ? "kill" : dbFmt(toDb(x)))} {...(live ? { onChange: (x: number) => set(b.control, ch, Math.abs(x) < 0.015 ? 0 : toDb(x)) } : { disabled: true, title: why })} />;
        })}
        <SMeter x={X(cx - 59)} y={Y(368)} w={L(7)} h={L(297)} n={11} peak={live ? t?.decks?.[ch]?.peak ?? 0 : 0} label={`Channel ${LETTER[ch]} level`} off="#16181d" colors={["#2f7dff", "#f2c230", "#ff3030"]} />
        <SKnob {...kn} x={X(cx)} y={Y(803)} r={9.4} aria={`Channel ${LETTER[ch]} MIXER FX amount`} value={amt} min={-1} max={1} def={0}
          format={(x) => (Math.abs(x) < 0.02 ? "off (centre)" : `${MFX[mi].name} + ${x < 0 ? "LPF" : "HPF"} ${Math.round(Math.abs(x) * 100)} %${mfxOn[ch] ? "" : " (ON is off)"}`)}
          {...(live ? { onChange: (x: number) => { if (mfxOn[ch]) set("color", ch, Math.abs(x) < 0.02 ? 0 : x); else mfxStore.current[ch] = x; } } : { disabled: true, title: why })} />
        <SPush x={X(cx - 50)} y={Y(882)} w={L(100)} h={L(34)} rx={0.8} label="" fill="#1b1c1d" ring="#3a3b3d" color={fxCol} lit={live && mfxOn[ch]} aria={`Channel ${LETTER[ch]} MIXER FX ON`}
          {...(live ? { onClick: () => {
            // FX SELECT held + ON: assigns that Mixer FX to this channel only (the ON state is left as it is)
            if (mfxSel != null) { mfxAssigned.current = true; set("color_fx_ch", ch, MFX[mfxSel].fx); return; }
            const on = !mfxOn[ch];
            if (!on) { mfxStore.current[ch] = v("color", ch, 0); set("color", ch, 0); } else set("color", ch, mfxStore.current[ch]);
            setMfxOn((s) => s.map((x, i) => (i === ch ? on : x)));
          } } : { disabled: true, title: why })} />
        <rect x={X(cx - 46)} y={Y(892)} width={1.5} height={1.5} fill={live && mfxOn[ch] ? "#111" : "#bdbdbd"} style={{ pointerEvents: "none" }} />
        <Label x={X(cx - 46) + 2.2} y={Y(892) + 1.6} size={2.1} anchor="start" fill={live && mfxOn[ch] ? "#111" : LEG} weight={700}>ON</Label>
        <SPush x={X(cx - 50)} y={Y(962)} w={L(100)} h={L(34)} rx={0.8} label="" fill="#1b1c1d" ring="#3a3b3d" color={BLUE} lit={v("cue", ch, 0) > 0.5} aria={`Channel ${LETTER[ch]} CUE`}
          {...(live ? { onClick: () => set("cue", ch, v("cue", ch, 0) > 0.5 ? 0 : 1) } : { disabled: true, title: why })} />
        <Label x={X(cx - 46)} y={Y(962) + 3.1} size={2.1} anchor="start" fill={v("cue", ch, 0) > 0.5 ? "#111" : LEG} weight={700}>∩ CUE</Label>
        <SFader x={X(cx - 5)} y={Y(1080)} w={L(10)} h={L(195)} capw={L(92)} caph={L(26)} tickSide="none" aria={`Channel ${LETTER[ch]} fader`} value={v("fader", ch, 1)} min={0} max={1} def={1}
          capFill="url(#s4-cap)" capLine="#f0f0f0" slotFill="#040404" format={(x) => `${Math.round(x * 100)} %`} {...(live ? { onChange: (x: number) => set("fader", ch, x) } : {})} />
      </g>
    );
  };

  const mp = t?.master_peak ?? [0, 0];
  const kn = { skirt: "#0a0a0b", face: "url(#s4-knob)", capFill: "#141516", pointer: "#f1f1f1", tick: "#8d8d8d", labelSize: 0.01 } as const;
  const xfa = (ch: number) => Math.round(v("xf_assign", ch, ch % 2 === 0 ? 1 : 2));
  return (
    <Unit w={W} h={H} bg={BG} label="KONTROL S4 MK3 controller" className="lic-unit">
      <Panel />
      <DeckSide side={0} n={n} decks={decks} tr={tr} v={v} set={set} ds={ds} setDs={setDs} quant={quant} snap={snap} lib={lib} crates={crates} reloadCrates={reloadCrates}
        shift={shifts[0]} setShift={(on) => setShifts((x) => x.map((y, i) => (i === 0 ? on : y)))} />
      <DeckSide side={1} n={n} decks={decks} tr={tr} v={v} set={set} ds={ds} setDs={setDs} quant={quant} snap={snap} lib={lib} crates={crates} reloadCrates={reloadCrates}
        shift={shifts[1]} setShift={(on) => setShifts((x) => x.map((y, i) => (i === 1 ? on : y)))} />

      {/* mixer channels C A B D */}
      {[2, 0, 1, 3].map((ch, i) => channel(ch, [828, 968, 1108, 1249][i]))}

      {/* master section */}
      <SKnob {...kn} x={X(1408)} y={Y(210)} r={7.6} aria="MASTER level" value={toKnob(v("master_db", 0, 0))} min={-1} max={1} def={0} format={(x) => dbFmt(toDb(x))} onChange={(x) => set("master_db", 0, toDb(x))} />
      <SPush x={X(1363)} y={Y(281)} w={L(90)} h={L(32)} rx={0.8} label="" fill="#1b1c1d" ring="#3a3b3d" color={quant ? "#e8eef5" : "#7d8188"} lit={quant || snap}
        aria={`QUANT (quantize ${quant ? "on" : "off"}; SHIFT: snap ${snap ? "on" : "off"})`}
        onClick={() => { if (shiftQ) setSnap((x) => !x); else setQuant((x) => !x); }} />
      <Label x={X(1367)} y={Y(281) + 3} size={2.1} anchor="start" fill={quant || snap ? "#111" : LEG} weight={700}>QUANT</Label>
      <Label x={X(1367)} y={Y(281) + 6} size={1.8} anchor="start" fill={quant || snap ? "#333" : "#7d7f82"} weight={600}>{snap ? "Snap ●" : "Snap"}</Label>
      <SMeter x={X(1376)} y={Y(370)} w={L(8)} h={L(176)} n={9} peak={mp[0]} label="Master level left" off="#16181d" colors={["#2f7dff", "#f2c230", "#ff3030"]} />
      <SMeter x={X(1433)} y={Y(370)} w={L(8)} h={L(176)} n={9} peak={mp[1]} label="Master level right" off="#16181d" colors={["#2f7dff", "#f2c230", "#ff3030"]} />
      <SKnob {...kn} x={X(1408)} y={Y(642)} r={7.6} aria="BOOTH level" value={toKnob(v("booth_db", 0, 0))} min={-1} max={1} def={0} format={(x) => dbFmt(toDb(x))} title={`Booth output: interface outputs 5/6 — ${dbFmt(v("booth_db", 0, 0))}`} onChange={(x) => set("booth_db", 0, toDb(x))} />
      {MFX.map((m, i) => {
        const pos = i === 0 ? { x: X(1363), y: Y(882), w: L(90), h: L(34) } : { x: X([1363, 1420][(i - 1) % 2]), y: Y(i <= 2 ? 758 : 816), w: L(34), h: L(34) };
        return <g key={m.key}>
          <SPush {...pos} rx={0.6} label={i === 0 ? "" : m.key} size={2.4} fill="#1b1c1d" ring="#3a3b3d" color={m.col} textColor={m.col} lit={colorFx === m.fx} aria={`FX SELECT ${m.key}: ${m.name}`}
            title={`FX SELECT ${m.name}: press = Mixer FX of all channels; hold + a channel's ON = that channel only`}
            onDown={() => { setMfxSel(i); mfxAssigned.current = false; }}
            onUp={() => {
              setMfxSel(null);
              if (mfxAssigned.current) return;  // used for per-channel assignment
              set("color_fx", 0, m.fx);
              for (let c = 0; c < 4; c++) if (v("color_fx_ch", c, -1) >= 0) set("color_fx_ch", c, -1);
            }} />
          {i === 0 && <Label x={X(1367)} y={Y(882) + 3.1} size={2.1} anchor="start" fill={colorFx === 0 ? "#111" : m.col} weight={700}>FILTER</Label>}
        </g>;
      })}
      <SKnob {...kn} x={X(1408)} y={Y(1025)} r={7} aria="Headphone MIX (cue ↔ master)" value={v("cue_mix", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `${Math.round((1 - x) * 100)} cue / ${Math.round(x * 100)} master`} onChange={(x) => set("cue_mix", 0, x)} />
      <SKnob {...kn} x={X(1408)} y={Y(1165)} r={7} aria="Headphone VOL" value={v("cue_db", 0, -10)} min={-60} max={6} def={-10} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <SFader horizontal x={X(948)} y={Y(1400)} w={L(180)} h={L(10)} capw={L(30)} caph={L(92)} aria="Crossfader" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        capFill="url(#s4-capv)" capLine="#f0f0f0" slotFill="#040404" format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `left ${Math.round(-x * 100)} %` : `right ${Math.round(x * 100)} %`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* front panel: crossfader curve, assigns C A B D, headphone jacks, MIC D */}
      {(() => {
        const curve = Math.round(v("xf_curve", 0, 0));
        const sw = (x: number, labels: string[], vals: number[], cur: number, aria: string, onPick?: (x: number) => void, why?: string) => (
          <g role="radiogroup" aria-label={aria}>
            <rect x={x - 0.8} y={TOP + 7.6} width={labels.length * 6.2 + 0.6} height={6.4} rx={1} fill="#060606" stroke="#3a3b3d" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
            {labels.map((lb, k) => <SPush key={k} x={x + k * 6.2} y={TOP + 8.2} w={5.6} h={5.2} rx={0.8} label={lb} size={2} fill="#1b1c1d" ring="#3a3b3d" color="#d0d3d6" lit={cur === vals[k]}
              aria={`${aria}: ${lb === "|" ? "THRU" : lb}`} {...(onPick ? { onClick: () => onPick(vals[k]) } : { disabled: true, title: why })} />)}
          </g>);
        return <>
          {sw(X(880), ["⌒", "∕", "⊓"], [2, 0, 1], curve, "Crossfader curve (constant / smooth / sharp)", (x) => set("xf_curve", 0, x))}
          {[2, 0, 1, 3].map((ch, i) => (
            <g key={ch}>
              <Label x={X(1060) + i * 21 + 9.3} y={TOP + 17.2} size={2} fill="#8d8f91">{LETTER[ch]}</Label>
              {sw(X(1060) + i * 21, ["◀", "|", "▶"], [1, 0, 2], xfa(ch), `Crossfader assign ${LETTER[ch]}`, ch < n ? (x) => set("xf_assign", ch, x) : undefined, NA("channels beyond the app's decks (two-deck setup)"))}
            </g>))}
          <SPush cx={X(1700)} cy={TOP + 10.5} r={2.8} label="" fill="#050505" ring="#55585b" aria="PHONES 1/8 inch" disabled title={NA("second headphone output (the app has one cue bus)")} />
          <SPush cx={X(1760)} cy={TOP + 10.5} r={3.6} label="" fill="#050505" ring="#55585b" aria="PHONES 1/4 inch (cue output)" disabled title="Headphones: the app's cue bus on the audio interface (MIX/VOL on the mixer)" />
          <Label x={X(1730)} y={TOP + 16.6} size={1.9} fill="#8d8f91">PHONES</Label>
          <SPush cx={X(400)} cy={TOP + 10.5} r={4.2} label="" fill="#050505" ring="#55585b" aria="MIC D input" disabled title={NA("microphone input hardware")} />
          <Label x={X(400)} y={TOP + 16.8} size={1.9} fill="#8d8f91">MIC D</Label>
        </>;
      })()}
    </Unit>
  );
}
