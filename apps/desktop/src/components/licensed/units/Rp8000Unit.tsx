// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) direct-drive turntable with
// performance pads, RP-8000 MK2. Geometry: measured on the manufacturer's official top-down product photograph, scaled
// to the published 458 × 354 mm (W × D) chassis; control names and behaviour from the instruction manual (Designation,
// Operation 1–11, Firmware settings) and the Platter Play mode guide (Rev 1.2). No manufacturer or partner logo and no
// slipmat artwork is drawn. A turntable has no track screen: the slim strip below the chassis is SUBMOTIF's software
// readout. The pad section drives SUBMOTIF's own deck (hot cues, saved loops, auto loops, rolls, slicer, pitch play,
// user layers) where the hardware would send MIDI to DJ software. Controls SUBMOTIF cannot honour stay drawn but
// disabled with the reason.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, Crate, CueInfo, errText, fmtTime, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
import { NA } from "./common";

const W = 458, CH = 354, H = 378;     // chassis W × D; H adds the software strip below the front edge
const PX = 200, PY = 176;             // centre spindle
const AX = 408, AY = 84;              // tonearm pivot (gimbal)
const S0 = [376.7, 279];             // stylus at rest (arm on the arm rest)
const R_OUT = 146, R_IN = 60;         // lead-in / run-out groove radius of a 12" record (mm)
const BASE = { 33: 1, 45: 1.35, 78: 2.34 } as const;
const RPM_OF = (b: number) => (b === BASE[78] ? "78" : b === BASE[45] ? "45" : "33");
const BLUE = "#29a8e0", LEG = "#c9cccf", RED = "#ff3b30", GREEN = "#30d158", YELLOW = "#ffd23a", ORANGE = "#ff9a2a";
// Strobe rows, outer to inner: pitch offset (%) printed beside the motor knob (+7.2 / +3.3 / 0 / −3.3).
const ROWS = [{ r: 163.3, off: 7.2, dot: 1.05 }, { r: 160.2, off: 3.3, dot: 1.35 }, { r: 157, off: 0, dot: 1.2 }, { r: 154.1, off: -3.3, dot: 0.95 }]
  .map((x) => ({ ...x, n: Math.round(180 / (1 + x.off / 100)) }));
// Pads (top to bottom) and performance-mode keys.
const PAD_X = 13.3, PAD_W = 15.2, PAD_H = 20, padY = (i: number) => 76.4 + i * 24.2;
// Advanced setup (manual 11.3 / Platter Play guide 4.2): pad n toggles option n; green = on. Defaults per the guide.
const SETUP_DEFAULT = [true, true, false, false, true, true, false, false];
const SETUP_NAMES = ["Extra MIDI for analogue controls", "Start-up LED sequence", "Reverse: hold (green) / toggle (red)", "Platter Play: CUE / LOOP bend pitch",
  "78 rpm (33 + 45)", "Pitch bend: ±1 semitone (green) / continuous (red)", "Piano-roll pad brightness", "Brake dial also sets start time"];
// Serato-style default hot-cue colours (the manual: pad colour follows the cue colour in the software).
const CUE_COL = ["#e8312b", "#ff7a1a", "#2f62ff", "#f5d327", "#2ed34a", "#e335d6", "#21d3d3", "#8b3cff"];
const LOOP_VALUES = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64];
const beatTxt = (b: number) => (b >= 1 ? String(b) : `1/${Math.round(1 / b)}`);
const PITCH_RANGES = { UP: [0, 1, 2, 3, 4, 5, 6, 7], MID: [-3, -2, -1, 0, 1, 2, 3, 4], DOWN: [-7, -6, -5, -4, -3, -2, -1, 0] } as const;
type PRange = keyof typeof PITCH_RANGES;
type Mode = "cue" | "saved" | "user1" | "loop" | "roll" | "slicer" | "sampler" | "pitch" | "user2";
const FAMILY: Record<"cue" | "loop" | "smpl", Mode[]> = { cue: ["cue", "saved", "user1"], loop: ["loop", "roll", "slicer"], smpl: ["sampler", "pitch", "user2"] };
const MODE_NAME: Record<Mode, string> = { cue: "HOT CUE", saved: "SAVED LOOP", user1: "USER 1", loop: "AUTO LOOP", roll: "ROLL", slicer: "SLICER", sampler: "SAMPLER", pitch: "PITCH PLAY", user2: "USER 2" };
const LAYER_COL = [RED, YELLOW, ORANGE];
// USER layers: each pad runs one assignable deck action (the hardware's Serato MIDI-panel user layers).
const USER_ACTIONS: { id: string; name: string }[] = [
  { id: "none", name: "—" }, { id: "cue", name: "CUE (hold)" }, { id: "play", name: "PLAY/PAUSE" }, { id: "sync", name: "SYNC" }, { id: "master", name: "MASTER" },
  { id: "keylock", name: "KEY LOCK" }, { id: "slip", name: "SLIP" }, { id: "censor", name: "CENSOR (hold)" }, { id: "reloop", name: "RELOOP/EXIT" },
  { id: "loop4", name: "LOOP 4" }, { id: "bj-1", name: "JUMP −1" }, { id: "bj+1", name: "JUMP +1" }, { id: "bj-4", name: "JUMP −4" }, { id: "bj+4", name: "JUMP +4" },
  { id: "bj-8", name: "JUMP −8" }, { id: "bj+8", name: "JUMP +8" }, { id: "bj-16", name: "JUMP −16" }, { id: "bj+16", name: "JUMP +16" }, { id: "key0", name: "KEY RESET" }];
const USER_DEFAULT = { user1: ["bj-1", "bj+1", "bj-4", "bj+4", "bj-8", "bj+8", "bj-16", "bj+16"], user2: ["cue", "play", "sync", "master", "keylock", "slip", "censor", "reloop"] };
// Platter Play scales (guide 3.1): name, display text, pitch classes relative to the root. USR0–USR9 are custom.
const SCALES: { name: string; disp: string; pcs: number[] }[] = [
  ["CHROMATIC", "CHrO", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], ["MAJOR", "MAJ", [0, 2, 4, 5, 7, 9, 11]], ["MAJOR HARMONIC", "MAH", [0, 2, 4, 5, 7, 8, 11]],
  ["MAJOR PENTATONIC", "PENt", [0, 2, 4, 7, 9]], ["MINOR", "MIN", [0, 2, 3, 5, 7, 8, 10]], ["MINOR HARMONIC", "MIH", [0, 2, 3, 5, 7, 8, 11]],
  ["MINOR PENTATONIC", "MIP", [0, 3, 5, 7, 10]], ["BLUES HEXATONIC", "bLUE", [0, 3, 5, 6, 7, 10]], ["BLUES HEPTATONIC", "bLU7", [0, 2, 3, 5, 6, 9, 10]],
  ["BLUES ENNEATONIC", "bLU9", [0, 2, 3, 4, 5, 6, 7, 9, 10]], ["WHOLE TONE", "HOLE", [0, 2, 4, 6, 8, 10]], ["PHRYGIAN MODE", "PHM", [0, 1, 3, 5, 7, 8, 10]],
  ["PHRYGIAN DOMINANT", "PHd", [0, 1, 4, 5, 7, 8, 10]], ["DIMINISHED HALF WHOLE", "dIH", [0, 1, 3, 4, 6, 7, 9, 10]], ["DIMINISHED WHOLE HALF", "dIW", [0, 2, 3, 5, 6, 8, 9, 11]],
  ["DORIAN", "dOrI", [0, 2, 3, 5, 7, 9, 10]], ["MIXOLYDIAN", "OLOd", [0, 2, 4, 5, 7, 9, 10]], ["MINOR HUNGARIAN", "MIH", [0, 2, 3, 6, 7, 8, 11]],
  ["FUSION", "FUSE", [0, 4, 5, 7, 10]], ["MAQAM HIJAZ KAR", "HIJA", [0, 1, 4, 5, 7, 8, 11]], ["MAQAM SHAWQ AFZA", "AFZA", [0, 2, 3, 4, 5, 6, 7, 8, 9, 11]],
  ["SCOTTISH PENTATONIC", "SPEN", [0, 2, 5, 7, 9]],
].map(([name, disp, pcs]) => ({ name: name as string, disp: disp as string, pcs: pcs as number[] }));
const N_SCALES = SCALES.length + 10;   // + USR0…USR9
const NOTE_PC = ["C", "C.", "d", "d.", "E", "F", "F.", "G", "G.", "A", "A.", "b"];   // display spelling (guide 5.2)
const NOTE_NAME = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTES = 34;   // C3 (0) … A5 (33); C4 = 12 plays at 0 %
const noteDisp = (l: number) => `${NOTE_PC[l % 12]}${3 + Math.floor(l / 12)}`;
const noteName = (l: number) => `${NOTE_NAME[l % 12]}${3 + Math.floor(l / 12)}`;
const OCT_COL = [RED, GREEN, YELLOW, "#3d8bff"];
const isBlackKey = (l: number) => [1, 3, 6, 8, 10].includes(l % 12);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const at = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
const shade = (hex: string, k: number) => {
  const h = hex.replace("#", ""); const c = [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * k));
  return `#${c.map((x) => clamp(x, 0, 255).toString(16).padStart(2, "0")).join("")}`;
};
const ls = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v == null ? def : (JSON.parse(v) as T); } catch { return def; } };
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
// Spin-up time to 33⅓ from the TORQUE dial: the published start-up is < 0.2 s at full torque (4.5 kgf·cm); time is taken
// as inversely proportional to torque down to 2.8 kgf·cm (an estimate). BRAKE ADJUST: 0.2 s (left) … 6 s (right), stepless.
const startOf = (t: number) => (0.2 * 4.5) / (2.8 + 1.7 * t);
const brakeOf = (t: number) => 0.2 + 5.8 * t;

/** Arm rotation (degrees, SVG clockwise) that puts the stylus on groove radius `r` around the spindle. */
function armAngle(r: number) {
  const d = Math.hypot(PX - AX, PY - AY), L = Math.hypot(S0[0] - AX, S0[1] - AY);
  const ang = (x: number, y: number) => Math.atan2(y - AY, x - AX);
  const aC = ang(PX, PY), aS = ang(S0[0], S0[1]);
  const alpha = Math.acos(clamp((d * d + L * L - r * r) / (2 * d * L), -1, 1));
  const side = Math.sign(Math.sin(aS - aC)) || 1;
  return ((aC + side * alpha - aS) * 180) / Math.PI;
}

// Seven-segment pitch display (4 digits + decimal points).
const SEG: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "",
  A: "abcefg", b: "cdefg", C: "adef", c: "deg", d: "bcdeg", E: "adefg", F: "aefg", G: "acdef", H: "bcefg", h: "cefg", I: "ef", J: "bcde", L: "def", M: "abcef",
  N: "abcef", n: "ceg", O: "abcdef", o: "cdeg", P: "abefg", r: "eg", R: "eg", S: "afgcd", t: "defg", T: "defg", U: "bcdef", u: "cde", W: "bcdef", Y: "bcdfg", Z: "abged",
};
function cells(s: string) {
  const out: { ch: string; dp: boolean }[] = [];
  for (const ch of s) { if (ch === "." && out.length && !out[out.length - 1].dp) out[out.length - 1].dp = true; else if (ch === ".") out.push({ ch: " ", dp: true }); else out.push({ ch, dp: false }); }
  while (out.length < 4) out.unshift({ ch: " ", dp: false });
  return out.slice(-4);
}
function SevenSeg({ x, y, text, on }: { x: number; y: number; text: string; on: boolean }) {
  const cw = 7.6, dh = 11.4, t = 1.25, w = 5.2;
  const segs = (s: string) => ({
    a: `M${0.9} 0h${w - 1.8}`, b: `M${w} 0.9v${dh / 2 - 1.8}`, c: `M${w} ${dh / 2 + 0.9}v${dh / 2 - 1.8}`, d: `M${0.9} ${dh}h${w - 1.8}`,
    e: `M0 ${dh / 2 + 0.9}v${dh / 2 - 1.8}`, f: `M0 0.9v${dh / 2 - 1.8}`, g: `M${0.9} ${dh / 2}h${w - 1.8}`,
  } as Record<string, string>)[s];
  return (
    <g style={{ pointerEvents: "none" }} aria-hidden>
      {cells(text).map((c, i) => {
        const lit = SEG[c.ch] ?? "";
        return (
          <g key={i} transform={`translate(${x + i * cw} ${y}) skewX(-6)`}>
            {"abcdefg".split("").map((s) => <path key={s} d={segs(s)} stroke="#25282b" strokeWidth={t} strokeLinecap="round" />)}
            <circle cx={w + 1.2} cy={dh} r={0.7} fill="#25282b" />
            <g filter="url(#glow)">
              {on && "abcdefg".split("").filter((s) => lit.includes(s)).map((s) => <path key={s} d={segs(s)} stroke="#eef3f6" strokeWidth={t} strokeLinecap="round" />)}
              {on && c.dp && <circle cx={w + 1.2} cy={dh} r={0.7} fill="#eef3f6" />}
            </g>
          </g>
        );
      })}
    </g>
  );
}

const BG = `<defs>
<linearGradient id="rp8-body" x1="1" y1="0" x2="0.35" y2="1"><stop stop-color="#323436"/><stop offset=".3" stop-color="#1d1f21"/><stop offset=".75" stop-color="#121315"/><stop offset="1" stop-color="#0c0d0e"/></linearGradient>
<linearGradient id="rp8-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3b3d"/><stop offset="1" stop-color="#262729"/></linearGradient>
<linearGradient id="rp8-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e6e8ea"/><stop offset=".3" stop-color="#7d8186"/><stop offset=".55" stop-color="#f2f3f4"/><stop offset=".8" stop-color="#a4a7ab"/><stop offset="1" stop-color="#dfe1e3"/></linearGradient>
<radialGradient id="rp8-mat" cx="50%" cy="50%" r="50%"><stop stop-color="#1e1e1e"/><stop offset=".9" stop-color="#1a1a1a"/><stop offset="1" stop-color="#121212"/></radialGradient>
<radialGradient id="rp8-vinyl" cx="50%" cy="50%" r="50%"><stop stop-color="#0e0e10"/><stop offset=".4" stop-color="#0a0a0b"/><stop offset="1" stop-color="#121214"/></radialGradient>
<linearGradient id="rp8-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#d8dcff" stop-opacity=".09"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="rp8-spindle" cx="40%" cy="35%" r="60%"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#9a9da1"/><stop offset="1" stop-color="#3a3c40"/></radialGradient>
<linearGradient id="rp8-cyl" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#08090a"/><stop offset=".35" stop-color="#3a3d42"/><stop offset=".55" stop-color="#1c1e21"/><stop offset="1" stop-color="#060607"/></linearGradient>
<linearGradient id="rp8-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#55585c"/><stop offset=".25" stop-color="#1a1b1d"/><stop offset=".6" stop-color="#2a2c2f"/><stop offset="1" stop-color="#0d0e0f"/></linearGradient>
<radialGradient id="rp8-dial" cx="40%" cy="35%" r="70%"><stop stop-color="#45484d"/><stop offset=".6" stop-color="#16171a"/><stop offset="1" stop-color="#0a0b0c"/></radialGradient>
<radialGradient id="rp8-enc" cx="45%" cy="40%" r="65%"><stop stop-color="#5a5d62"/><stop offset=".35" stop-color="#1e2023"/><stop offset="1" stop-color="#050506"/></radialGradient>
<radialGradient id="rp8-lamp" gradientUnits="userSpaceOnUse" cx="66" cy="268" r="36"><stop stop-color="#9fd8ff" stop-opacity=".9"/><stop offset=".4" stop-color="#3aa0ff" stop-opacity=".45"/><stop offset="1" stop-color="#2a70ff" stop-opacity="0"/></radialGradient>
<radialGradient id="rp8-padglow" cx="50%" cy="50%" r="55%"><stop stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<path id="rp8-asarc" d="M428.6 91.4A8.6 8.6 0 0 1 445.4 91.4"/>
<path id="rp8-encarc" d="M39.4 69A11.2 11.2 0 0 1 51 55.8"/>
</defs>`;

/** Static chassis artwork (pointer-transparent): body, platter well, housings and printed legends. */
function Chassis() {
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={0} y={0} width={W} height={CH} rx={3.2} fill="url(#rp8-body)" stroke="#3a3c3f" strokeWidth={0.6} />
      <path d={`M1.5 ${CH - 1.8}H${W - 1.5}`} stroke="#2c2e31" strokeWidth={0.8} />
      <circle cx={PX} cy={PY} r={168.4} fill="#060707" />
      {/* performance-mode key block */}
      <rect x={9.8} y={10.6} width={45.6} height={34.5} rx={1.4} fill="#08090a" stroke="#4a4c4f" strokeWidth={0.5} />
      <rect x={11.6} y={12.4} width={42} height={30.9} rx={0.8} fill="#0d0e10" stroke="#1d1f22" strokeWidth={0.4} />
      {/* pad housing */}
      <rect x={4.2} y={69.3} width={31.3} height={203.2} rx={2.2} fill="#0b0d0e" stroke="#33373a" strokeWidth={0.6} />
      <rect x={6.6} y={71.6} width={26.5} height={198.6} rx={1.4} fill="#040607" stroke="#1a1d1f" strokeWidth={0.4} />
      {[[96.2, "▲"], [101, "▼"], [240.2, "▲"], [245, "▼"]].map(([y, t]) => <Label key={y as number} x={10.1} y={y as number} size={2.3} fill="#9ea3a7">{t}</Label>)}
      {/* navigation encoder legends */}
      <rect x={46} y={53} width={10.4} height={3.6} rx={0.5} fill="#e9ecee" />
      <Label x={51.2} y={55.8} size={2.4} fill="#111" weight={700}>● BACK</Label>
      <text fontSize={2.3} fill={LEG} fontWeight={600} style={{ pointerEvents: "none" }}><textPath href="#rp8-encarc" startOffset="2%">INST.DOUBLE ●●</textPath></text>
      <Label x={40} y={80.2} size={2.3} fill={LEG} anchor="start">● LOAD</Label>
      <Label x={48.6} y={83.6} size={2.3} fill={BLUE} anchor="start">⟲ OCTAVE</Label>
      <Label x={64.8} y={68} size={3} fill="#e4e6e8" weight={700}>NAV</Label>
      <path d="M58.8 57.6A11.6 11.6 0 0 1 62.6 63.4M62.6 72.4A11.6 11.6 0 0 1 58.8 78.2" stroke="#d9dcdf" strokeWidth={0.45} fill="none" />
      <path d="M58.2 56.2l1.8 0.2l-0.6 1.6zM58.2 79.6l1.8-0.2l-0.6-1.6z" fill="#d9dcdf" />
      {/* motor knob legends and strobe legend */}
      {["+7.2", "+3.3", "0", "−3.3"].map((t, i) => (
        <g key={t}><circle cx={63} cy={290.6 + i * 3.4} r={[0.55, 0.7, 0.62, 0.5][i]} fill="#d9dcdf" /><Label x={64.4} y={291.5 + i * 3.4} size={2.3} fill={LEG} anchor="start">{t}</Label></g>
      ))}
      <path d="M71.2 290.2h1.4v11h-1.4" stroke="#bfc2c5" strokeWidth={0.3} fill="none" />
      <Label x={74.2} y={297.2} size={2.4} fill={LEG}>%</Label>
      {/* START/STOP, REVERSE, SPEED housings */}
      <rect x={9.8} y={309.6} width={45.1} height={33.8} rx={1.2} fill="#08090a" stroke="#2f3236" strokeWidth={0.5} />
      <rect x={60.4} y={308.8} width={27.3} height={10.3} rx={0.9} fill="#08090a" stroke="#2f3236" strokeWidth={0.45} />
      <rect x={59.6} y={332.4} width={54.9} height={11.6} rx={0.9} fill="#08090a" stroke="#2f3236" strokeWidth={0.45} />
      <Label x={87.4} y={326.4} size={2.6} fill="#e4e6e8" weight={700}>SPEED</Label>
      <path d="M74.4 331.2v-1.6h8.4M92 329.6h8.4v1.6" stroke="#d9dcdf" strokeWidth={0.35} fill="none" />
      <Label x={87.4} y={330.6} size={2.6} fill="#e4e6e8" weight={700}>78</Label>
      <Label x={87.4} y={347.6} size={2.4} fill={BLUE} weight={700}>◀  PITCH BEND  ▶</Label>
      {/* tonearm base */}
      <circle cx={400} cy={87} r={46.4} fill="#0a0b0c" stroke="#4a4c4f" strokeWidth={0.7} />
      <circle cx={400} cy={87} r={44.2} fill="#121315" stroke="#050506" strokeWidth={1} />
      <path d="M362 66A44 44 0 0 1 380 48" stroke="#2c2e31" strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <circle cx={402} cy={88} r={35.4} fill="#0c0d0f" stroke="#2a2c30" strokeWidth={0.6} />
      {Array.from({ length: 13 }, (_, i) => {
        const a = 205 + i * 10;
        const [x0, y0] = at(402, 88, 32.2, a), [x1, y1] = at(402, 88, i % 2 ? 33.4 : 34.6, a);
        return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#9ea2a6" strokeWidth={0.35} />;
      })}
      {[0, 1, 2, 3, 4, 5, 6].map((k) => { const [x, y] = at(402, 88, 29.4, 205 + k * 20); return <Label key={k} x={x} y={y + 0.8} size={2.3} fill="#9ea2a6">{k}</Label>; })}
      <circle cx={402} cy={88} r={21} fill="#060607" stroke="#1d1f22" strokeWidth={0.6} />
      {/* arm lock */}
      <circle cx={421} cy={77} r={4.6} fill="url(#rp8-dial)" stroke="#3a3d41" strokeWidth={0.5} />
      <path d="M424.6 74.6l6-3.4" stroke="#55595e" strokeWidth={1.1} />
      <Label x={421} y={78} size={2} fill="#8a8e92">LOCK</Label>
      {/* anti-skating dial */}
      <circle cx={437} cy={93} r={10.6} fill="#0c0d0f" stroke="#3a3d41" strokeWidth={0.5} />
      {Array.from({ length: 40 }, (_, i) => { const a = 100 + i * 4; const [x0, y0] = at(437, 93, 9.2, a), [x1, y1] = at(437, 93, i % 5 ? 10 : 10.5, a); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#b9bcc0" strokeWidth={0.28} />; })}
      <circle cx={437} cy={93} r={8.4} fill="url(#rp8-dial)" />
      <circle cx={437} cy={93} r={3.4} fill="#08090a" stroke="#4a4d52" strokeWidth={0.4} />
      <text fontSize={1.9} fill="#d4d6d9" fontWeight={600} style={{ pointerEvents: "none" }}><textPath href="#rp8-asarc" startOffset="50%" textAnchor="middle">ANTI-SKATING</textPath></text>
      <Label x={430.6} y={94} size={2} fill="#d4d6d9">0</Label>
      <Label x={443.2} y={91.6} size={2} fill="#d4d6d9">3</Label>
      {/* arm rest */}
      <rect x={397.4} y={140.6} width={13.6} height={5.2} rx={1} fill="#141517" stroke="#4a4d52" strokeWidth={0.4} />
      {/* TORQUE / BRAKE ADJUST */}
      <Label x={413.4} y={152.8} size={2.9} fill="#e4e6e8" weight={700}>TORQUE</Label>
      <Label x={435.6} y={152.8} size={2.9} fill="#e4e6e8" weight={700}>BRAKE ADJUST</Label>
      {[413.4, 435.6].map((cx) => Array.from({ length: 11 }, (_, i) => { const [x, y] = at(cx, 160.4, 6.9, -135 + i * 27); return <circle key={`${cx}${i}`} cx={x} cy={y} r={0.36} fill="#e4e6e8" />; }))}
      <Label x={407} y={168.8} size={2.2} fill={LEG}>CLASSIC</Label>
      <Label x={418.6} y={168.8} size={2.2} fill={LEG}>TURBO</Label>
      <Label x={430.6} y={168.8} size={2.2} fill={LEG}>MIN</Label>
      <Label x={441.6} y={168.8} size={2.2} fill={LEG}>6 SEC.</Label>
      {/* pitch display window */}
      <rect x={401} y={169.4} width={45.7} height={19.4} rx={1} fill="#0a0b0c" stroke="#3a3d41" strokeWidth={0.5} />
      <rect x={403} y={171.2} width={41.7} height={15.8} rx={0.6} fill="#151719" />
      {/* pitch range keys frame and legends */}
      <rect x={400.4} y={189.8} width={46.6} height={12.2} rx={0.8} fill="#08090a" stroke="#2f3236" strokeWidth={0.45} />
      <rect x={448.2} y={189.8} width={3.4} height={14} rx={0.4} fill="#e9ecee" />
      <text x={0} y={0} fontSize={2.1} fill="#111" fontWeight={700} transform="translate(450.6 196.8) rotate(90)" textAnchor="middle" style={{ pointerEvents: "none" }}>DISPLAY</text>
      <text x={0} y={0} fontSize={2.3} fill={BLUE} fontWeight={700} transform="translate(398.4 196.6) rotate(90)" textAnchor="middle" style={{ pointerEvents: "none" }}>SCALE</text>
      <path d="M397.2 203v2.4h2.6" stroke={BLUE} strokeWidth={0.35} fill="none" />
      <Label x={424.6} y={207.2} size={2.7} fill="#e4e6e8" weight={700}>ULTRA+/-50</Label>
      <path d="M433.6 206.4h2v-4" stroke="#d9dcdf" strokeWidth={0.35} fill="none" />
      <Label x={441} y={207.2} size={2.4} fill={BLUE}>▶</Label>
      {/* pitch fader housing and printed scale */}
      <rect x={415.1} y={209} width={32.2} height={125.6} rx={1} fill="#0b0c0d" stroke="#3a3d41" strokeWidth={0.55} />
      <rect x={416.9} y={210.8} width={8.4} height={122} fill="#1c1d1f" />
      <rect x={426.9} y={210.8} width={18.6} height={122} fill="#121315" />
      <path d="M425.7 220.8V320.8" stroke="#bfc2c5" strokeWidth={0.3} />
      {Array.from({ length: 17 }, (_, i) => { const y = 220.8 + i * 6.25; return <path key={i} d={`M${i % 2 ? 424 : 422.6} ${y}H425.7`} stroke="#bfc2c5" strokeWidth={0.3} />; })}
      {["−8", "6", "4", "2", "", "2", "4", "6", "+8"].map((t, i) => t && <Label key={i} x={420.6} y={221.7 + i * 12.5} size={2.3} fill={LEG}>{t}</Label>)}
      {/* PLATTER PLAY tag under RESET */}
      <rect x={385.7} y={276.6} width={26.3} height={3.6} fill={BLUE} />
      <Label x={398.8} y={279.4} size={2.5} fill="#0a2a3a" weight={700}>PLATTER PLAY</Label>
      {/* printed model line (no logo) */}
      <text x={318} y={334.8} fontSize={6} fontWeight={800} style={{ pointerEvents: "none" }}><tspan fill="#e8eaec">RP-</tspan><tspan fill={BLUE}>8000 MK2</tspan></text>
      <Label x={318} y={339.6} size={2.3} fill="#d4d6d9" anchor="start" weight={600}>UPPER TORQUE HYBRID TURNTABLE INSTRUMENT</Label>
    </g>
  );
}

/** Strobe rim, chrome lip, slipmat or record; drawn above SJog (pointer-transparent). */
function Platter({ rot, pitch, pos, has, title, color, base, lamp }: { rot: number; pitch: number; pos: number; has: boolean; title: string; color: string; base: number; lamp: boolean }) {
  const rows = useMemo(() => ROWS.map((row) => (
    <g key={row.off}>{Array.from({ length: row.n }, (_, i) => {
      const [x, y] = at(PX, PY, row.r, (i * 360) / row.n);
      return <circle key={i} cx={x} cy={y} r={row.dot} fill="#c6c9cd" stroke="#050506" strokeWidth={0.18} />;
    })}</g>
  )), []);
  const grooves = useMemo(() => Array.from({ length: 30 }, (_, i) => <circle key={i} cx={PX} cy={PY} r={58 + i * 3.05} fill="none" stroke={i % 6 === 5 ? "#1b1c1f" : "#0f1012"} strokeWidth={i % 6 === 5 ? 0.9 : 0.35} />), []);
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={PX} cy={PY} r={166.2} fill="#101213" />
      <circle cx={PX} cy={PY} r={159} fill="none" stroke="#0b0c0d" strokeWidth={13} />
      {/* strobe dots: a row stands still under the lamp at that row's pitch; drift derived from the deck's true rate */}
      {rows.map((g, k) => {
        const drift = (pos * 200 * (pitch - ROWS[k].off)) / (100 + pitch);
        const step = 360 / ROWS[k].n;
        return <g key={k} transform={`rotate(${((drift % step) + step) % step} ${PX} ${PY})`}>{g}</g>;
      })}
      <circle cx={PX} cy={PY} r={165.6} fill="none" stroke="url(#rp8-chrome)" strokeWidth={0.9} />
      <circle cx={PX} cy={PY} r={152.4} fill="none" stroke="url(#rp8-chrome)" strokeWidth={1.4} />
      {lamp && <circle cx={PX} cy={PY} r={159} stroke="url(#rp8-lamp)" strokeWidth={14} fill="none" style={{ mixBlendMode: "screen" }} />}
      {has ? (
        <g>
          <circle cx={PX} cy={PY} r={151} fill="url(#rp8-vinyl)" stroke="#1c1d20" strokeWidth={0.5} />
          {grooves}
          <circle cx={PX} cy={PY} r={151} fill="url(#rp8-sheen)" />
          <g transform={`rotate(${rot} ${PX} ${PY})`}>
            <circle cx={PX} cy={PY} r={50} fill={color} />
            <circle cx={PX} cy={PY} r={50} fill="#000" opacity={0.35} />
            <circle cx={PX} cy={PY} r={47} fill="none" stroke="#000" strokeWidth={0.3} opacity={0.5} />
            <text x={PX} y={PY - 18} fontSize={5} fontWeight={700} fill="#f4f4f4" textAnchor="middle">{title.slice(0, 22)}</text>
            <text x={PX} y={PY + 24} fontSize={3.2} fill="#e4e4e4" textAnchor="middle">{base === 1 ? "33⅓ RPM" : `${RPM_OF(base)} RPM`}</text>
          </g>
        </g>
      ) : (
        <g>
          <circle cx={PX} cy={PY} r={150.6} fill="url(#rp8-mat)" />
          <circle cx={PX} cy={PY} r={140.2} fill="none" stroke="#b4bbb4" strokeWidth={1.3} />
          <g transform={`rotate(${rot} ${PX} ${PY})`}><path d={`M${PX} ${PY - 147}v5`} stroke="#2e3034" strokeWidth={1.2} /></g>
        </g>
      )}
      <circle cx={PX} cy={PY} r={3.4} fill="url(#rp8-spindle)" stroke="#111" strokeWidth={0.3} />
    </g>
  );
}

/** Endless push encoder: drag vertically / wheel / arrow keys turn; click = press; double-click = double press; hold 3 s. */
function Encoder({ cx, cy, r, onTurn, onPress, onDouble, onHold, title }: { cx: number; cy: number; r: number; onTurn: (s: number) => void; onPress: () => void; onDouble: () => void; onHold: () => void; title: string }) {
  const ref = useRef<SVGGElement>(null);
  const st = useRef<{ y: number; moved: boolean; held: boolean; timer: number | null } | null>(null);
  const lastPress = useRef(0), pending = useRef<number | null>(null);
  const [ang, setAng] = useState(0);
  const turn = (s: number) => { setAng((a) => a + s * 15); onTurn(s); };
  const cb = useRef({ turn, onPress, onDouble });
  cb.current = { turn, onPress, onDouble };
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const w = (e: WheelEvent) => { e.preventDefault(); cb.current.turn(e.deltaY > 0 ? 1 : -1); };
    el.addEventListener("wheel", w, { passive: false });
    return () => el.removeEventListener("wheel", w);
  }, []);
  const press = () => {
    const now = Date.now();
    if (pending.current && now - lastPress.current < 320) { window.clearTimeout(pending.current); pending.current = null; cb.current.onDouble(); return; }
    lastPress.current = now;
    pending.current = window.setTimeout(() => { pending.current = null; cb.current.onPress(); }, 320);
  };
  return (
    <g ref={ref} role="slider" tabIndex={0} aria-label="Navigation encoder" aria-valuetext="endless: turn to browse, press to load" style={{ cursor: "ns-resize", touchAction: "none" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } const s = { y: e.clientY, moved: false, held: false, timer: null as number | null }; s.timer = window.setTimeout(() => { s.held = true; onHold(); }, 3000); st.current = s; }}
      onPointerMove={(e) => { const s = st.current; if (!s) return; const dy = e.clientY - s.y; if (Math.abs(dy) >= 9) { s.moved = true; if (s.timer) window.clearTimeout(s.timer); s.y = e.clientY; turn(dy > 0 ? 1 : -1); } }}
      onPointerUp={() => { const s = st.current; st.current = null; if (!s) return; if (s.timer) window.clearTimeout(s.timer); if (!s.moved && !s.held) press(); }}
      onPointerCancel={() => { const s = st.current; if (s?.timer) window.clearTimeout(s.timer); st.current = null; }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { turn(1); e.preventDefault(); }
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) { press(); e.preventDefault(); }
      }}>
      <title>{title}</title>
      <circle cx={cx} cy={cy} r={r + 1} fill="#050506" />
      <circle cx={cx} cy={cy} r={r} fill="url(#rp8-enc)" stroke="#2c2e31" strokeWidth={0.6} />
      {Array.from({ length: 36 }, (_, i) => { const [x0, y0] = at(cx, cy, r - 0.6, i * 10 + ang), [x1, y1] = at(cx, cy, r, i * 10 + ang); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#3e4146" strokeWidth={0.4} />; })}
      <circle cx={cx} cy={cy} r={r * 0.72} fill="url(#rp8-enc)" stroke="#0a0b0c" strokeWidth={0.5} />
    </g>
  );
}

type Saved = ({ id: string; s: number; e: number } | null)[];

export function Rp8000Unit({ n, d, tr, color, decks }: PlayerProps) {
  const { notify } = useApp();
  const has = !!d?.has_track;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(reload, [d?.asset_id]);
  const sr = detail?.sample_rate ?? 44100;
  const posF = d?.position_frames ?? 0;
  const playing = !!d?.playing;
  const K = (k: string) => `rp8.${n}.${k}`;

  // ---- persistent unit settings
  const [setup, setSetupS] = useState<boolean[]>(() => { const v = ls<boolean[]>(K("setup"), SETUP_DEFAULT); return Array.isArray(v) && v.length === 8 ? v.map(Boolean) : SETUP_DEFAULT; });
  const toggleSetup = (i: number) => setSetupS((o) => { const v = o.map((x, k) => (k === i ? !x : x)); lsSet(K("setup"), v); return v; });
  const [motor, setMotorS] = useState<boolean>(() => ls(K("motor"), true));
  const [torque, setTorqueS] = useState<number>(() => clamp(Number(ls(K("torque"), 0.5)) || 0, 0, 1));
  const [brakeT, setBrakeS] = useState<number>(() => clamp(Number(ls(K("brake"), 0.1)) || 0, 0, 1));
  const [base, setBase] = useState<number>(() => { const v = Number(localStorage.getItem(`tt${n}.speed`)); return v === BASE[45] || v === BASE[78] ? v : 1; });
  const [range, setRangeS] = useState<number>(() => { const v = Number(ls(K("range"), 8)); return v === 16 || v === 50 ? v : 8; });
  const [dispMode, setDispMode] = useState<number>(() => clamp(Number(ls(K("disp"), 0)) || 0, 0, 3));
  const [mode, setModeS] = useState<Mode>(() => { const m = ls<string>(K("mode"), "cue"); return (Object.keys(MODE_NAME).includes(m) ? m : "cue") as Mode; });
  const [loopWin, setLoopWin] = useState<number>(() => clamp(Number(ls(K("loopwin"), 2)) || 0, 0, LOOP_VALUES.length - 8));
  const [rollWin, setRollWin] = useState<number>(() => clamp(Number(ls(K("rollwin"), 0)) || 0, 0, LOOP_VALUES.length - 8));
  const [pRange, setPRange] = useState<PRange>(() => { const v = ls<string>(K("prange"), "MID"); return (v in PITCH_RANGES ? v : "MID") as PRange; });
  const [userMap, setUserMap] = useState<{ user1: string[]; user2: string[] }>(() => ls(K("user"), USER_DEFAULT));
  const [bright, setBright] = useState<number>(() => clamp(Number(ls(K("bright"), 1)) || 1, 0.2, 1));
  const [customs, setCustoms] = useState<(number | null)[][]>(() => { const v = ls<(number | null)[][]>(`rp8.customscales`, []); return Array.from({ length: 10 }, (_, i) => (Array.isArray(v[i]) ? v[i] : Array(15).fill(null)).slice(0, 15)); });
  useEffect(() => lsSet(K("motor"), motor), [motor]);
  useEffect(() => lsSet(K("torque"), torque), [torque]);
  useEffect(() => lsSet(K("brake"), brakeT), [brakeT]);
  useEffect(() => lsSet(K("range"), range), [range]);
  useEffect(() => lsSet(K("disp"), dispMode), [dispMode]);
  useEffect(() => lsSet(K("mode"), mode), [mode]);
  useEffect(() => lsSet(K("loopwin"), loopWin), [loopWin]);
  useEffect(() => lsSet(K("rollwin"), rollWin), [rollWin]);
  useEffect(() => lsSet(K("prange"), pRange), [pRange]);
  useEffect(() => lsSet(K("user"), userMap), [userMap]);
  useEffect(() => lsSet(K("bright"), bright), [bright]);
  useEffect(() => lsSet(`rp8.customscales`, customs), [customs]);

  // ---- SHIFT: held on the unit, held on the keyboard, or tapped once (latched for the next control)
  const shiftDown = useRef(false), kbShift = useRef(false), shiftAt = useRef(0), shiftUsed = useRef(false);
  const [shiftUi, setShiftUi] = useState(false);
  const [latched, setLatched] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (kbShift.current !== e.shiftKey) { kbShift.current = e.shiftKey; setShiftUi(e.shiftKey || shiftDown.current); } };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const shiftOn = () => shiftDown.current || kbShift.current || latched;
  const takeShift = () => { const s = shiftOn(); if (s) { shiftUsed.current = true; if (latched) setLatched(false); } return s; };

  // ---- motor: start (torque) and brake times
  const brakeS = brakeOf(brakeT);
  const startS = setup[7] ? brakeS : startOf(torque) * base;
  useEffect(() => {
    api.setControl("vinyl_start", n, Math.min(6, startS)).catch(() => {});
    api.setControl("vinyl_brake", n, Math.min(6, brakeS)).catch(() => {});
  }, [n, startS, brakeS]);
  useEffect(() => () => { api.setControl("vinyl_start", n, 0).catch(() => {}); api.setControl("vinyl_brake", n, 0).catch(() => {}); }, [n]);
  const withMotor = (id: "vinyl_start" | "vinyl_brake", v: number, cmd: () => void) =>
    api.setControl(id, n, 0).catch(() => {}).then(() => { cmd(); window.setTimeout(() => api.setControl(id, n, v).catch(() => {}), 80); });

  // ---- pitch
  const [pos, setPos] = useState(0);         // fader position −1 (top) … +1 (bottom)
  const [reset, setReset] = useState(false); // PITCH RESET: pitch fixed to the preset speed
  const sent = useRef(0);
  const want = (r: number) => clamp(r, 0.25, 3);
  const sendRate = (r: number) => { sent.current = Date.now(); tr(n, { action: "rate", rate: want(r) }); };
  const eff = reset ? 0 : pos * range;
  const fadRate = (b: number, p: number) => b * (1 + p / 100);
  // Platter Play state
  const [pp, setPp] = useState(false);
  const [scale, setScale] = useState<number>(() => clamp(Number(ls(K("scale"), 0)) || 0, 0, N_SCALES - 1));
  const [rootOff, setRootOff] = useState(0);         // root transposition (semitones) of the built-in scales
  const [win, setWin] = useState(0);                 // first note shown on pad 1
  const [ppNote, setPpNote] = useState<number | null>(null); // semitone offset from the root currently played
  const [heldPad, setHeldPad] = useState<number | null>(null);
  const heldRef = useRef<number | null>(null);
  const [bend, setBend] = useState(0);               // temporary pitch bend in semitones
  const bendTimer = useRef<number | null>(null);
  useEffect(() => lsSet(K("scale"), scale), [scale]);
  const custom = scale >= SCALES.length ? scale - SCALES.length : -1;
  // Notes of the current scale (label index 0 = C3 … 33 = A5) with the semitone offset each plays relative to 0 %.
  const notes: { l: number; s: number; root: boolean }[] = useMemo(() => {
    if (custom >= 0) {
      const c = customs[custom], root = c[0];
      return c.map((l, i) => (l == null ? { l: -1, s: 0, root: i === 0 } : { l, s: root == null ? l - 12 : l - root, root: i === 0 }));
    }
    const rl = 12 + rootOff, pcs = SCALES[scale].pcs;
    return Array.from({ length: NOTES }, (_, l) => l).filter((l) => pcs.includes((((l - rl) % 12) + 12) % 12)).map((l) => ({ l, s: l - rl, root: l === rl }));
  }, [scale, rootOff, customs, custom]);
  useEffect(() => { // window starts at the root note when the scale / root changes
    if (custom >= 0) { setWin(0); return; }
    const i = notes.findIndex((x) => x.root); setWin(clamp(i, 0, Math.max(0, notes.length - 8)));
  }, [scale, rootOff, custom]);
  const ppRate = (s: number) => base * Math.pow(2, s / 12);
  const ppOk = (s: number) => ppRate(s) <= 3.0001 && ppRate(s) >= 0.25;
  useEffect(() => { if (pp && ppNote != null) sendRate(ppRate(ppNote + bend)); }, [bend]);

  // Rate changed elsewhere (another control, MIDI, sync): follow it so the fader shows the true pitch.
  useEffect(() => {
    if (!d || pp || Date.now() - sent.current < 700) return;
    if (Math.abs(d.rate - want(fadRate(base, eff))) < 0.002) return;
    let b = base, p = (d.rate / b - 1) * 100;
    if (Math.abs(p) > (range === 50 ? 50 : 16)) {
      const alt = [BASE[33], BASE[45], BASE[78]].map((x) => ({ x, p: (d.rate / x - 1) * 100 })).sort((u, v) => Math.abs(u.p) - Math.abs(v.p))[0];
      if (Math.abs(alt.p) <= 16) { b = alt.x; p = alt.p; setBase(b); localStorage.setItem(`tt${n}.speed`, String(b)); }
    }
    const r = Math.abs(p) > 16 ? 50 : Math.abs(p) > 8 ? Math.max(16, range) : range;
    if (r !== range) setRangeS(r);
    setReset(false); setPos(clamp(p / r, -1, 1));
  }, [d?.rate]);
  // A newly loaded record plays at the turntable's speed and pitch setting; key shift from Pitch Play resets.
  const loaded = useRef(d?.asset_id ?? null);
  useEffect(() => {
    if (!has || !d?.asset_id || d.asset_id === loaded.current) return;
    loaded.current = d.asset_id;
    sendRate(pp && ppNote != null ? ppRate(ppNote) : fadRate(base, eff));
    setKeyShift(0);
  }, [d?.asset_id, has]);

  const truePitch = d ? (d.rate / base - 1) * 100 : 0;
  const setSpeed = (b: number) => { setBase(b); localStorage.setItem(`tt${n}.speed`, String(b)); if (has) sendRate(pp && ppNote != null ? b * Math.pow(2, ppNote / 12) : fadRate(b, eff)); };
  const setRange = (r: number) => { setRangeS(r); if (has && !reset && !pp) sendRate(fadRate(base, pos * r)); };
  const onFader = (x: number) => { const p = clamp(x / range, -1, 1); setPos(p); if (!reset && !pp) sendRate(fadRate(base, p * range)); };
  const resetLed = reset || Math.abs(eff) < 0.05;

  // ---- transport
  const [lifted, setLifted] = useState(false);
  const [plugged, setPlugged] = useState(true); // stylus lamp in its socket
  const [rev, setRev] = useState(false);
  useEffect(() => { setRev(!!d?.reverse); }, [d?.reverse]);
  useEffect(() => { if (!has) setLifted(false); }, [has]);
  const startStop = () => {
    if (!d || !has || !motor) return;
    if (lifted) { setLifted(false); return; }
    if (playing) tr(n, { action: "pause" }); else tr(n, { action: "play", quantize: false });
  };
  const motorToggle = () => {
    const on = !motor; setMotorS(on);
    if (!on && playing) tr(n, { action: "pause" });
  };
  const cueLever = () => {
    if (!d || !has) return;
    if (!lifted) { if (!playing) return; setLifted(true); withMotor("vinyl_brake", Math.min(6, brakeS), () => tr(n, { action: "pause" })); }
    else { setLifted(false); if (motor) withMotor("vinyl_start", Math.min(6, startS), () => tr(n, { action: "play", quantize: false })); }
  };
  const setReverse = (on: boolean) => { setRev(on); tr(n, { action: "reverse", on }); };
  const [keyShift, setKeyShiftS] = useState(0);
  function setKeyShift(st: number) { const v = clamp(Math.round(st), -12, 12); setKeyShiftS(v); api.setControl("key_shift", n, v).catch(() => {}); }

  // ---- display
  const [flash, setFlash] = useState<{ t: string; until: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setNow(Date.now()), Math.max(0, flash.until - Date.now()) + 20); return () => window.clearTimeout(t); }, [flash]);
  const show = (t: string, ms = 1500) => { setFlash({ t, until: Date.now() + ms }); setNow(Date.now()); };
  const [ledCheck, setLedCheck] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  // ---- browsing (NAV encoder)
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [focus, setFocus] = useState<"tracks" | "crates">("tracks");
  const [crateSel, setCrateSel] = useState(0);     // 0 = all tracks
  const [cursor, setCursor] = useState(-1);
  const [browseAt, setBrowseAt] = useState(0);
  const fetchTracks = async (sel = crateSel, cs = crates) => {
    try {
      const all = (await api.listTracks("")) ?? [];
      const c = sel > 0 ? cs[sel - 1] : null;
      const list = c ? c.members.map((id) => all.find((t) => t.id === id)).filter((t): t is TrackSummary => !!t) : all;
      setTracks(list); return list;
    } catch (e) { notify(errText(e), "err"); return []; }
  };
  const navTurn = async (s: number) => {
    setBrowseAt(Date.now());
    if (focus === "crates") { setCrateSel((c) => clamp(c + s, 0, crates.length)); return; }
    const list = tracks.length ? tracks : await fetchTracks();
    if (!list.length) return;
    setCursor((c) => { const start = c < 0 ? Math.max(0, list.findIndex((t) => t.id === d?.asset_id)) : c; return clamp(c < 0 ? start : start + s, 0, list.length - 1); });
  };
  const navPress = async () => {
    setBrowseAt(Date.now());
    if (focus === "crates") { setFocus("tracks"); setCursor(0); await fetchTracks(crateSel); return; }
    const t = tracks[cursor];
    if (!t) { await navTurn(0); return; }
    try { await api.loadDeck(n, t.id); } catch (e) { notify(errText(e), "err"); }
  };
  const navBack = async () => {
    setBrowseAt(Date.now());
    try { const cs = (await api.listCrates()) ?? []; setCrates(cs); setFocus("crates"); } catch (e) { notify(errText(e), "err"); }
  };
  const instantDouble = async () => {
    const others = (decks ?? []).map((x, i) => ({ x, i })).filter((o) => o.i !== n && o.x?.has_track && o.x.asset_id);
    const src = others.find((o) => o.x!.is_master) ?? others[0];
    if (!src) { notify("Instant double: no other deck has a track", "err"); return; }
    const o = src.x!, t0 = performance.now();
    try {
      await api.loadDeck(n, o.asset_id!);
      const det = await api.trackDetail(o.asset_id!).catch(() => null);
      const fr = (det?.sample_rate ?? 44100);
      const f = o.position_frames + (o.playing ? ((performance.now() - t0) / 1000) * o.rate * fr : 0);
      tr(n, { action: "seek", frame: Math.round(f) });
      if (o.playing && motor) tr(n, { action: "play", quantize: false });
      show(`CH-${src.i + 1}`, 900);
    } catch (e) { notify(errText(e), "err"); }
  };

  // ---- performance pads
  const cues: CueInfo[] = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  // SAVED LOOP: the loops are stored with the track in the library (memory loops = cues with a loop end), as Serato/VirtualDJ
  // keep them with the file; the pads list them in track order.
  const saved: Saved = cues.filter((c) => c.role === "memory" && c.hotcue_slot == null && c.loop_end_frame != null && c.loop_end_frame > c.frame)
    .sort((a, b) => a.frame - b.frame).slice(0, 8).map((c) => ({ id: c.id, s: c.frame, e: c.loop_end_frame! }));
  while (saved.length < 8) saved.push(null);
  // One-time move of loops an earlier build kept only in this browser (localStorage) into the library.
  useEffect(() => {
    const id = d?.asset_id, k = `rp8.loops.${id}`;
    if (!id || !detail || localStorage.getItem(k) == null) return;
    const old = ls<({ s: number; e: number } | null)[]>(k, []).filter((x): x is { s: number; e: number } => !!x && x.e > x.s + 16);
    Promise.all(old.map((x) => api.addMemoryCue(id, x.s, x.e).catch(() => null))).then(() => { try { localStorage.removeItem(k); } catch { /* */ } reload(); });
  }, [detail, d?.asset_id]);
  const slipHot = useRef(false);  // hot cue held with SLIP on during playback
  const [pitchCue, setPitchCue] = useState(0);
  const [held, setHeld] = useState<Set<number>>(new Set());
  const slipOwned = useRef(false);
  const holdTimer = useRef<number | null>(null), holdFired = useRef(false);
  const slicerDom = useRef<number | null>(null);
  const fpb = detail?.grid?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const anchor = detail?.grid?.first_beat_frame ?? 0;
  const loopBeats = d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : 0;
  const sameLen = (b: number) => d?.loop_active && Math.abs(loopBeats - b) / b < 0.04;
  const sliceLen = fpb;
  const domStart = slicerDom.current ?? anchor + Math.floor((posF - anchor) / (8 * sliceLen)) * 8 * sliceLen;
  const curSlice = clamp(Math.floor((posF - domStart) / sliceLen), 0, 7);
  const slipOn = () => { if (!d?.slip) { slipOwned.current = true; tr(n, { action: "slip", on: true }); } };
  const slipOff = () => { if (slipOwned.current) { slipOwned.current = false; tr(n, { action: "slip", on: false }); } };
  const userAction = (id: string, down: boolean) => {
    const s = (c: TransportCmd) => tr(n, c);
    if (id.startsWith("bj")) { if (down) s({ action: "beat_jump", beats: Number(id.slice(2)) }); return; }
    switch (id) {
      case "cue": s(down ? { action: "cue_down" } : { action: "cue_up" }); break;
      case "play": if (down && motor) s(playing ? { action: "pause" } : { action: "play", quantize: false }); break;
      case "sync": if (down) s({ action: "sync", on: !d?.sync }); break;
      case "master": if (down) s({ action: "master" }); break;
      case "keylock": if (down) s({ action: "keylock", on: !d?.keylock }); break;
      case "slip": if (down) s({ action: "slip", on: !d?.slip }); break;
      case "censor": if (down) { slipOn(); s({ action: "reverse", on: true }); } else { s({ action: "reverse", on: rev }); slipOff(); } break;
      case "reloop": if (down) s(d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); break;
      case "loop4": if (down) s(d?.loop_active ? { action: "loop_exit" } : { action: "loop", beats: 4 }); break;
      case "key0": if (down) setKeyShift(0); break;
    }
  };

  const padDown = async (i: number) => {
    setHeld((h) => new Set(h).add(i)); heldRef.current = i;
    if (setupOpen) { if (i > 1) toggleSetup(i); return; }
    if (pp) { // Platter Play: the pad plays a note by changing the platter speed
      setHeldPad(i);
      const nt = notes[win + i];
      if (!nt || nt.l < 0) return;
      show(noteDisp(nt.l), 100000);
      if (!ppOk(nt.s)) return;
      setPpNote(nt.s); setBend(0); sendRate(ppRate(nt.s));
      return;
    }
    const shift = takeShift();
    if (!d?.asset_id) return;
    try {
      switch (mode) {
        case "cue": {
          const c = hot[i];
          if (c && shift) { await api.deleteCue(c.id); reload(); return; }
          if (c) {  // with SLIP on during playback: jump while held, return to the slip playhead on release
            if (d.loop_active) tr(n, { action: "loop_exit" });
            if (d.slip && playing) { slipHot.current = true; tr(n, { action: "slip_jump", frame: c.frame, hold: true }); } else tr(n, { action: "seek", frame: c.frame });
            return;
          }
          await api.setHotcue(d.asset_id, i, Math.round(posF)); reload(); return;
        }
        case "saved": {
          const s = saved[i];
          holdFired.current = false;
          if (s) {
            holdTimer.current = window.setTimeout(() => { holdFired.current = true; api.deleteCue(s.id).then(reload).catch((e) => notify(errText(e), "err")); tr(n, { action: "loop_exit" }); show("dEL", 900); }, 2000);
            const isOn = d.loop_active && Math.abs(d.loop_start_s * sr - s.s) < sr * 0.01 && Math.abs(d.loop_end_s * sr - s.e) < sr * 0.01;
            if (shift) { tr(n, { action: "seek", frame: s.s }); tr(n, { action: "loop_set", start: s.s, end: s.e }); return; }
            tr(n, isOn ? { action: "loop_exit" } : { action: "loop_set", start: s.s, end: s.e });
            return;
          }
          if (d.loop_active) { await api.addMemoryCue(d.asset_id, Math.round(d.loop_start_s * sr), Math.round(d.loop_end_s * sr)); reload(); }
          else show("no.LP", 900);
          return;
        }
        case "loop": case "roll": {
          const isLoop = mode === "loop", wv = isLoop ? loopWin : rollWin, setW = isLoop ? setLoopWin : setRollWin;
          if (shift && (i === 0 || i === 1)) { const nw = clamp(wv + (i === 0 ? 1 : -1), 0, LOOP_VALUES.length - 8); setW(nw); show(beatTxt(LOOP_VALUES[nw]).replace("1/", "1-"), 900); return; }
          const b = LOOP_VALUES[wv + i];
          if (isLoop) { tr(n, sameLen(b) ? { action: "loop_exit" } : { action: "loop", beats: b }); return; }
          slipOn(); tr(n, { action: "loop", beats: b }); return;
        }
        case "slicer": {
          const ds = domStart; slicerDom.current = ds;
          const a = ds + i * sliceLen;
          slipOn(); tr(n, { action: "loop_set", start: Math.round(a), end: Math.round(a + sliceLen) }); return;
        }
        case "pitch": {
          if (shift) { setPitchCue(i); show(`CUE${i + 1}`.slice(0, 4), 900); return; }
          const st = PITCH_RANGES[pRange][i];
          setKeyShift(st);
          const c = hot[pitchCue];
          if (c) { if (d.loop_active) tr(n, { action: "loop_exit" }); tr(n, { action: "seek", frame: c.frame }); }
          return;
        }
        case "user1": case "user2": userAction(userMap[mode][i] ?? "none", true); return;
        case "sampler": return;
      }
    } catch (e) { notify(errText(e), "err"); }
  };
  const padUp = (i: number) => {
    setHeld((h) => { const x = new Set(h); x.delete(i); return x; }); if (heldRef.current === i) heldRef.current = null;
    if (holdTimer.current) { window.clearTimeout(holdTimer.current); holdTimer.current = null; }
    if (setupOpen) return;
    if (pp) { setHeldPad((h) => (h === i ? null : h)); setFlash(null); return; }
    if (slipHot.current) { slipHot.current = false; tr(n, { action: "slip_jump", frame: 0, hold: false }); }
    if (mode === "roll" || mode === "slicer") {
      tr(n, { action: "loop_exit" }); slipOff();
      if (mode === "slicer") slicerDom.current = null;
    }
    if (mode === "user1" || mode === "user2") userAction(userMap[mode][i] ?? "none", false);
  };

  // Mode keys: first press = layer 1, press again = layer 2 (toggles), SHIFT + key = layer 3. Selecting a mode exits Platter Play.
  const modeKey = (fam: "cue" | "loop" | "smpl") => {
    if (setupOpen) { setSetupOpen(false); setLedCheck(false); return; }
    const shift = takeShift();
    const f = FAMILY[fam];
    let m: Mode = shift ? f[2] : mode === f[0] ? f[1] : f[0];
    if (pp) { exitPp(); if (!shift) m = f[0]; }
    setModeS(m); show(MODE_NAME[m].replace(/ .*/, "").slice(0, 4), 700);
  };
  const famOf = (m: Mode) => (FAMILY.cue.includes(m) ? "cue" : FAMILY.loop.includes(m) ? "loop" : "smpl");
  const layerOf = (m: Mode) => FAMILY[famOf(m)].indexOf(m);

  // Platter Play enter / exit
  const lastReset = useRef(0);
  const enterPp = () => { setPp(true); setPpNote(null); setBend(0); show(SCALE_DISP(scale), 900); };
  const exitPp = () => { setPp(false); setPpNote(null); setBend(0); setHeldPad(null); setFlash(null); if (has) sendRate(fadRate(base, eff)); };
  const resetPress = () => {
    const t = Date.now(), dbl = t - lastReset.current < 350;
    lastReset.current = t;
    if (pp) { exitPp(); return; }
    if (takeShift() || dbl) { if (dbl) { const on = !reset; setReset(on); if (has) sendRate(fadRate(base, on ? 0 : pos * range)); } enterPp(); return; }
    const on = !reset; setReset(on); if (has) sendRate(fadRate(base, on ? 0 : pos * range));
  };
  const bendStart = (dir: 1 | -1) => {
    if (!pp || ppNote == null) return;
    if (setup[5]) { setBend(dir); return; }
    let b = 0;
    bendTimer.current = window.setInterval(() => { b = clamp(b + dir * 0.1, -12, 12); setBend(b); }, 40);
  };
  const bendEnd = () => { if (bendTimer.current) { window.clearInterval(bendTimer.current); bendTimer.current = null; } setBend(0); };

  // Speed keys (33 / 45, both = 78) and pitch range keys (8 / 16, both = ULTRA ±50)
  const spdHeld = useRef(new Set<number>()), spdAt = useRef<Record<number, number>>({});
  const speedDown = (b: number) => {
    if (pp) { bendStart(b === BASE[33] ? -1 : 1); return; }
    const t = Date.now(), other = b === BASE[33] ? BASE[45] : BASE[33];
    spdHeld.current.add(b); spdAt.current[b] = t;
    if (setup[4] && (spdHeld.current.has(other) || t - (spdAt.current[other] ?? 0) < 350)) setSpeed(BASE[78]); else setSpeed(b);
  };
  const speedUp = (b: number) => { spdHeld.current.delete(b); if (pp) bendEnd(); };
  const rngAt = useRef<Record<number, number>>({}), rngHeld = useRef(new Set<number>());
  const rangeDown = (r: 8 | 16) => {
    const shift = takeShift();
    if (pp) {
      if (shift) { setScale(r === 8 ? 0 : SCALES.length); show(r === 8 ? "CHrO" : "USR0", 900); return; }
      const ns = (scale + (r === 8 ? -1 : 1) + N_SCALES) % N_SCALES; setScale(ns); show(SCALE_DISP(ns), 900); return;
    }
    if (shift) { if (r === 16) { const m = (dispMode + 1) % 4; setDispMode(m); show(["PICH", "bPM", "ELAP", "rEM"][m].replace("PICH", "PCt"), 700); } return; }
    const t = Date.now(), other = r === 8 ? 16 : 8;
    rngHeld.current.add(r); rngAt.current[r] = t;
    if (rngHeld.current.has(other) || t - (rngAt.current[other] ?? 0) < 350) setRange(50); else setRange(r);
  };
  const rangeUp = (r: number) => rngHeld.current.delete(r);

  // Encoder in Platter Play: turn = note window, SHIFT + turn = scale, hold a pad + turn = custom note / root transposition.
  const encTurn = (s: number) => {
    if (ledCheck) { setBright((b) => clamp(Math.round((b + s * 0.1) * 10) / 10, 0.2, 1)); return; }
    if (pp) {
      const hp = heldRef.current;
      if (hp != null && custom >= 0) {
        const idx = win + hp;
        setCustoms((cs) => cs.map((c, k) => { if (k !== custom) return c; const v = [...c]; const cur = v[idx] ?? -1; const nx = clamp(cur + s, -1, NOTES - 1); v[idx] = nx < 0 ? null : nx; show(nx < 0 ? "----" : noteDisp(nx), 100000); return v; }));
        return;
      }
      if (hp != null && notes[win + hp]?.root) { setRootOff((r) => { const nr = clamp(r + s, -12, 9); show(noteDisp(12 + nr), 100000); return nr; }); return; }
      if (shiftOn()) { takeShift(); const ns = (scale + s + N_SCALES) % N_SCALES; setScale(ns); show(SCALE_DISP(ns), 900); return; }
      const lim = custom >= 0 ? 15 - 8 : Math.max(0, notes.length - 8);
      setWin((w) => { const nw = clamp(w + s, 0, lim); const nt = notes[nw]; if (nt && nt.l >= 0) show(noteDisp(nt.l), 700); return nw; });
      return;
    }
    if (chUntil.current > Date.now()) { show(`CH-${n + 1}`, 1500); chUntil.current = Date.now() + 1500; return; }
    navTurn(s);
  };
  const encPress = () => {
    if (ledCheck) { setLedCheck(false); return; }
    if (pp && heldRef.current != null && notes[win + heldRef.current]?.root && custom < 0) { setRootOff(0); show("C4", 700); return; }
    if (chUntil.current > Date.now()) { chUntil.current = 0; setFlash(null); return; }
    if (takeShift()) { navBack(); return; }
    navPress();
  };
  const chUntil = useRef(0);
  const encHold = () => { chUntil.current = Date.now() + 2500; show(`CH-${n + 1}`, 2500); };
  // Holding a pad (pointer) and scrolling the wheel anywhere on the unit turns the encoder (two hands on hardware).
  const wrapRef = useRef<HTMLDivElement>(null);
  const encTurnRef = useRef(encTurn); encTurnRef.current = encTurn;
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const w = (e: WheelEvent) => { if (heldRef.current == null) return; e.preventDefault(); encTurnRef.current(e.deltaY > 0 ? 1 : -1); };
    el.addEventListener("wheel", w, { passive: false });
    return () => el.removeEventListener("wheel", w);
  }, []);

  // ---- pad appearance
  const padLook = (i: number): { col: string; lit: boolean; dim: number; title: string; disabled?: boolean } => {
    if (ledCheck) return { col: "#ffffff", lit: true, dim: 1, title: "LED check" };
    if (setupOpen) {
      const on = setup[i];
      return { col: on ? GREEN : RED, lit: true, dim: 1, title: `Setup pad ${i + 1}: ${SETUP_NAMES[i]} — ${on ? "ON (green)" : "OFF (red)"}${i < 2 ? ` — ${NA(i === 0 ? "MIDI output to DJ software" : "power-on LED sequence (no power switch in SUBMOTIF)")}` : ""}`, disabled: i < 2 };
    }
    if (pp) {
      const nt = notes[win + i];
      if (!nt || nt.l < 0) return { col: custom >= 0 && i + win === 0 ? "#ffffff" : "#333", lit: false, dim: custom >= 0 && i + win === 0 ? 0.35 : 0.12, title: custom >= 0 ? "Custom scale: hold the pad and turn the encoder (or scroll) to assign a note" : "No note" };
      const ok = ppOk(nt.s);
      const col = nt.root ? "#ffffff" : OCT_COL[Math.floor(nt.l / 12)];
      const piano = setup[6] && isBlackKey(nt.l) ? 0.45 : 1;
      const on = heldPad === i || ppNote === nt.s;
      return { col, lit: on && ok, dim: ok ? 0.42 * piano : 0.08, title: ok ? `${noteName(nt.l)} — platter ${nt.s >= 0 ? "+" : ""}${nt.s} semitones (${((Math.pow(2, nt.s / 12) - 1) * 100).toFixed(1)} %)` : `${noteName(nt.l)}: ${NA("needs more than 3× playback rate (engine limit)")}`, disabled: !ok };
    }
    switch (mode) {
      case "cue": { const c = hot[i]; return c ? { col: CUE_COL[i], lit: held.has(i), dim: 0.55, title: `Hot cue ${i + 1}: press to jump, SHIFT + pad to delete` } : { col: CUE_COL[i], lit: false, dim: 0.1, title: `Hot cue ${i + 1}: press to set at the current position` }; }
      case "saved": {
        const s = saved[i];
        const on = !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.s) < sr * 0.01;
        return s ? { col: YELLOW, lit: on || held.has(i), dim: 0.45, title: `Saved loop ${i + 1}: press to toggle, SHIFT + pad to jump to it, hold 2 s to delete` } : { col: YELLOW, lit: false, dim: 0.06, title: `Saved loop ${i + 1}: press during an active loop to store it` };
      }
      case "loop": { const b = LOOP_VALUES[loopWin + i]; return { col: "#2f8cff", lit: !!sameLen(b), dim: 0.35, title: `Auto loop ${beatTxt(b)} beat${b > 1 ? "s" : ""}${i < 2 ? ` (SHIFT + pad ${i + 1}: loop range ${i === 0 ? "up" : "down"})` : ""}` }; }
      case "roll": { const b = LOOP_VALUES[rollWin + i]; return { col: "#21d3d3", lit: held.has(i), dim: 0.35, title: `Loop roll ${beatTxt(b)} while held${i < 2 ? ` (SHIFT + pad ${i + 1}: range ${i === 0 ? "up" : "down"})` : ""}` }; }
      case "slicer": return { col: "#e335d6", lit: held.has(i) || (playing && curSlice === i), dim: 0.3, title: `Slice ${i + 1} of the 8-beat section (plays while held)` };
      case "pitch": { const st = PITCH_RANGES[pRange][i]; return { col: st === 0 ? "#ffffff" : st > 0 ? "#ff7a1a" : "#2f62ff", lit: keyShift === st, dim: 0.35, title: `Pitch play ${st > 0 ? "+" : ""}${st} semitones from hot cue ${pitchCue + 1} (SHIFT + pad: choose the cue)` }; }
      case "user1": case "user2": { const a = USER_ACTIONS.find((x) => x.id === userMap[mode][i]) ?? USER_ACTIONS[0]; return { col: mode === "user1" ? "#8b3cff" : "#2ed34a", lit: held.has(i), dim: a.id === "none" ? 0.05 : 0.35, title: `${MODE_NAME[mode]} pad ${i + 1}: ${a.name}`, disabled: a.id === "none" }; }
      case "sampler": return { col: "#333", lit: false, dim: 0.05, title: NA("SUBMOTIF has no sample player (sampler slots belong to the DJ software)"), disabled: true };
    }
  };

  // ---- tonearm (needle drop) — follows the play position; drag the head shell to seek
  const [drop, setDrop] = useState<number | null>(null);
  const frac = clamp((d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1), 0, 1);
  const grooveR = drop ?? R_OUT - frac * (R_OUT - R_IN);
  const theta = has || drop != null ? armAngle(grooveR) : 0;
  const svgPt = (e: React.PointerEvent) => {
    const el = e.currentTarget as SVGGraphicsElement, svg = el.ownerSVGElement!;
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(svg.getScreenCTM()!.inverse());
  };
  const rAt = (e: React.PointerEvent) => { const p = svgPt(e); return clamp(Math.hypot(p.x - PX, p.y - PY), R_IN, R_OUT); };
  const seekFrac = (f: number) => {
    const frames = detail?.frames ?? (d && d.position_s > 0.5 ? (d.position_frames / d.position_s) * d.duration_s : null);
    if (frames) tr(n, { action: "seek", frame: Math.round(clamp(f, 0, 1) * frames) });
  };
  const fps = detail?.sample_rate ?? (d && d.position_s > 0.5 ? d.position_frames / d.position_s : 44100);
  const rot = ((d?.position_s ?? 0) * 200 * (rev ? -1 : 1)) % 360;
  const dead = (why: string) => ({ disabled: true, title: NA(why) });

  // ---- display text
  const fmtPitch = (p: number) => { const a = Math.abs(p); const t = a < 9.995 ? a.toFixed(2) : a.toFixed(1); return `${p < -0.004 ? "-" : ""}${t}`; };
  const shownPitch = pp ? (d ? (d.rate / base - 1) * 100 : 0) : (has ? truePitch : eff);
  const mss = (s: number) => { const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}.${String(x).padStart(2, "0")}`; };
  const dispText = ledCheck ? "8.8.8.8." : flash && flash.until > now ? flash.t
    : pp ? SCALE_DISP(scale)
    : dispMode === 1 ? (d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "---")
    : dispMode === 2 ? (has ? mss(d?.position_s ?? 0) : "-.--")
    : dispMode === 3 ? (has ? `${(d?.duration_s ?? 0) - (d?.position_s ?? 0) < 600 ? "-" : ""}${mss(Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0)))}` : "-.--")
    : fmtPitch(shownPitch);
  const showBrowse = Date.now() - browseAt < 6000;
  const lampOn = motor || ledCheck;
  const allLit = ledCheck;
  const L = (on: boolean) => on || allLit;

  // ---- render helpers
  const modeKeyEl = (fam: "cue" | "loop" | "smpl", x: number, y: number, w: number, h: number, l1: string, l2: string, tag: string) => {
    const active = !pp && !setupOpen && famOf(mode) === fam;
    const col = active ? LAYER_COL[layerOf(mode)] : "#ffffff";
    const ttl = `${l1}: press = ${MODE_NAME[FAMILY[fam][0]]}, press again = ${MODE_NAME[FAMILY[fam][1]]}, SHIFT + press = ${MODE_NAME[FAMILY[fam][2]]}${fam === "cue" ? "; in Platter Play with setup pad 4 on: pitch bend +" : fam === "loop" ? "; in Platter Play with setup pad 4 on: pitch bend −" : ""}`;
    const bendKey = pp && setup[3] && fam !== "smpl";
    const cx = x + w / 2, cy = y + h / 2;
    return (
      <g key={fam}>
        <SPush x={x} y={y} w={w} h={h} rx={1} label="" aria={`${l1}/${l2} mode${active ? ` (${MODE_NAME[mode]})` : ""}`} fill="url(#rp8-key)" ring="#6a6d70" ringWidth={0.5} color={shade(col, 0.28)} lit={L(active)}
          title={ttl} {...(bendKey ? { onDown: () => bendStart(fam === "cue" ? 1 : -1), onUp: bendEnd } : { onClick: () => modeKey(fam) })} />
        {L(active) && <rect x={x + 0.3} y={y + 0.3} width={w - 0.6} height={h - 0.6} rx={0.8} fill="none" stroke={col} strokeWidth={0.6} filter="url(#glow)" style={{ pointerEvents: "none" }} />}
        <g transform={`rotate(90 ${cx} ${cy})`} style={{ pointerEvents: "none" }}>
          <text x={cx} y={cy - 2.2} fontSize={2.7} fill={L(active) ? shade(col, 1) : "#e9ecee"} fontWeight={800} textAnchor="middle">{l1}</text>
          <text x={cx} y={cy + 0.9} fontSize={2.5} fill={L(active) ? shade(col, 0.95) : "#d0d3d6"} fontWeight={600} textAnchor="middle">{l2}</text>
          <rect x={cx - 4.4} y={cy + 2.6} width={8.8} height={2.9} rx={0.4} fill="#d9dcdf" />
          <text x={cx} y={cy + 4.85} fontSize={2.1} fill="#111" fontWeight={700} textAnchor="middle">{tag}</text>
        </g>
      </g>
    );
  };

  return (
    <div ref={wrapRef} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Chassis />

        {/* platter: SJog handles touch (hand on the record = scratch / hold, platter rim = nudge); art drawn above */}
        <SJog cx={PX} cy={PY} r={166} innerR={6} n={n} d={d} tr={tr} vinyl color={color} />
        <Platter rot={rot} pitch={truePitch} pos={d?.position_s ?? 0} has={has} title={d?.title ?? ""} color={color} base={base} lamp={lampOn} />

        {/* performance-mode keys */}
        {modeKeyEl("loop", 14.5, 14.6, 15.9, 14.1, "LOOP", "ROLL", "SLICE")}
        {modeKeyEl("cue", 34.6, 14.6, 16.3, 14.1, "CUE", "SAVED", "USER1")}
        {modeKeyEl("smpl", 34.6, 31, 16.3, 11.8, "SMPL", "PITCH", "USER2")}
        <SPush x={14.5} y={31} w={15.9} h={11.8} rx={1} label="" aria="Shift" fill="url(#rp8-key)" ring="#6a6d70" ringWidth={0.5} color="#3a3d40" lit={L(shiftUi || latched)} blink={latched}
          title="SHIFT: hold (or hold the keyboard Shift key) for the second functions; a quick tap latches it for the next key"
          onDown={() => { shiftDown.current = true; shiftUsed.current = false; shiftAt.current = Date.now(); setShiftUi(true); }}
          onUp={() => { shiftDown.current = false; setShiftUi(kbShift.current); if (!shiftUsed.current && Date.now() - shiftAt.current < 350) setLatched((l) => !l); }} />
        <g transform="rotate(90 22.45 36.9)" style={{ pointerEvents: "none" }}>
          <rect x={17.4} y={35.2} width={10.1} height={3.4} rx={0.4} fill={L(shiftUi || latched) ? "#ffffff" : "#d9dcdf"} />
          <text x={22.45} y={37.8} fontSize={2.5} fill="#111" fontWeight={800} textAnchor="middle">SHIFT</text>
        </g>

        {/* navigation encoder */}
        <Encoder cx={50.2} cy={66.6} r={9.2} onTurn={encTurn} onPress={encPress} onDouble={instantDouble} onHold={encHold}
          title={pp ? "Platter Play: turn = note range (octave), SHIFT + turn = scale, hold a pad + turn = root note / custom note" : "NAV: turn = browse, press = LOAD, double press = INSTANT DOUBLE, SHIFT + press = BACK (crates), hold 3 s = deck (CH) display"} />

        {/* performance pads */}
        {Array.from({ length: 8 }, (_, i) => {
          const p = padLook(i);
          const lit = p.lit;
          const fill = shade(p.col, p.dim * bright);
          return (
            <g key={i}>
              <SPush x={PAD_X} y={padY(i)} w={PAD_W} h={PAD_H} rx={1.2} label="" aria={`Performance pad ${i + 1}`} fill={fill} ring="#0a0b0c" ringWidth={0.4}
                color={shade(p.col, bright)} lit={lit} disabled={!!p.disabled || (!has && !pp && !setupOpen && !ledCheck)} title={p.title}
                onDown={() => padDown(i)} onUp={() => padUp(i)} />
              {lit && <rect x={PAD_X + 2} y={padY(i) + 2} width={PAD_W - 4} height={PAD_H - 4} fill="url(#rp8-padglow)" style={{ pointerEvents: "none" }} />}
            </g>
          );
        })}

        {/* MOTOR ON/OFF (turntable illumination) */}
        <g style={{ pointerEvents: "none" }}>
          {lampOn && <path d="M52.6 274.6A12.8 12.8 0 0 1 54.6 292" stroke="#8fd0ff" strokeWidth={2.2} fill="none" filter="url(#glow)" />}
          <circle cx={44.4} cy={284.2} r={12.4} fill="#08090a" stroke="#2a2c30" strokeWidth={0.6} />
          
          <g transform={`rotate(${motor ? 0 : -35} 44.4 284.2)`}>
            <circle cx={44.4} cy={284.2} r={7.4} fill="url(#rp8-enc)" stroke="#050506" strokeWidth={0.4} />
            <text x={0} y={0} fontSize={2.6} fill="#e6e8ea" fontWeight={700} transform="translate(39.2 277.6) rotate(-40)" textAnchor="middle">OFF</text>
            <text x={0} y={0} fontSize={2.6} fill="#e6e8ea" fontWeight={700} transform="translate(38.4 291.6) rotate(42)" textAnchor="middle">MOTOR</text>
            <text x={0} y={0} fontSize={2.6} fill="#e6e8ea" fontWeight={700} transform="translate(51.6 289.4) rotate(-62)" textAnchor="middle">ON</text>
          </g>
        </g>
        <SPush cx={44.4} cy={284.2} r={12.4} label="" aria="Motor on/off" fill="transparent" ring="transparent" ringWidth={0} color="transparent" lit={motor}
          onClick={motorToggle} title={`MOTOR ${motor ? "ON" : "OFF"}: motor power with platter and stylus illumination. OFF stops the platter (brake) and disables START/STOP.`} />

        {/* START/STOP, REVERSE, 33 / 45 */}
        <SPush x={11.6} y={311.4} w={41.5} h={30.2} rx={0.8} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false}
          aria={playing ? "Stop" : "Start"} disabled={!has || !motor} onClick={startStop}
          title={motor ? `START/STOP: motor start (${startS.toFixed(2)} s spin-up${setup[7] ? ", from BRAKE ADJUST (setup pad 8)" : ""}) / electronic brake (${brakeS.toFixed(1)} s)` : "START/STOP (switch MOTOR on first)"} />
        <Label x={32.4} y={327.6} size={2.9} fill="#e6e8ea" weight={700}>START/STOP</Label>
        <SPush x={61.2} y={309.6} w={25.7} h={8.7} rx={0.6} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false} aria={`Reverse${rev ? " (on)" : ""}`}
          disabled={!has} title={`REVERSE: platter runs counter-clockwise; LED lit while reversed (${setup[2] ? "hold" : "toggle"} — setup pad 3)`}
          {...(setup[2] ? { onDown: () => setReverse(true), onUp: () => setReverse(false) } : { onClick: () => setReverse(!rev) })} />
        <Label x={74} y={315.1} size={2.8} fill={L(rev) ? "#ff6a5a" : "#e6e8ea"} weight={700}>REVERSE</Label>
        {L(rev) && <rect x={61.6} y={310} width={24.9} height={7.9} rx={0.5} fill="none" stroke="#ff3b30" strokeWidth={0.5} filter="url(#glow)" style={{ pointerEvents: "none" }} />}
        {([[BASE[33], 61.9, "33"], [BASE[45], 89.8, "45"]] as [number, number, string][]).map(([b, x, t]) => {
          const lit = !pp && (Math.abs(base - b) < 0.001 || base === BASE[78]);
          return (
            <g key={t}>
              <SPush x={x} y={334.6} w={24.6} h={8} rx={0.6} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false}
                aria={pp ? `Pitch bend ${b === BASE[33] ? "down" : "up"}` : `${t} rpm${lit ? " (selected)" : ""}`}
                title={pp ? `PITCH BEND ${b === BASE[33] ? "◀" : "▶"} (Platter Play): ${setup[5] ? "±1 semitone while held" : "continuous transpose while held"}` : `${t} rpm (LED lit = selected). Press 33 and 45 together for 78 rpm${setup[4] ? "" : " (enable setup pad 5)"}.`}
                onDown={() => speedDown(b)} onUp={() => speedUp(b)} />
              <Label x={x + 12.3} y={339.6} size={2.8} fill={L(lit) ? "#9fd0ff" : "#e6e8ea"} weight={700}>{t}</Label>
              {L(lit) && <rect x={x + 0.4} y={335} width={23.8} height={7.2} rx={0.5} fill="none" stroke={BLUE} strokeWidth={0.5} filter="url(#glow)" style={{ pointerEvents: "none" }} />}
            </g>
          );
        })}

        {/* stylus illumination (pop-up lamp, lit with the motor) */}
        <SPush cx={282.7} cy={336} r={4.4} label="" aria="Stylus illumination" fill="url(#rp8-spindle)" ring="#15171a" ringWidth={0.6} color="#2a2d31" lit={false}
          onClick={() => setPlugged((p) => !p)} title={plugged ? "Stylus illumination (on with the motor). Click to pull the lamp out of its socket." : "Stylus illumination unplugged. Click to plug it in."} />
        <circle cx={282.7} cy={336} r={2} fill={plugged && lampOn ? "#f4f7ff" : "#2a2c30"} filter={plugged && lampOn ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />

        {/* TORQUE / BRAKE ADJUST */}
        <SKnob x={413.4} y={160.4} r={5.4} aria="Torque" value={torque} min={0} max={1} def={0.5} onChange={setTorqueS} tick="none" skirt="#08090a" face="url(#rp8-enc)" capFill="url(#rp8-enc)" capScale={0.9}
          format={(t) => `${(2.8 + 1.7 * t).toFixed(1)} kgf·cm (start ${(startOf(t) * base).toFixed(2)} s)`} />
        <SKnob x={435.6} y={160.4} r={5.4} aria="Brake adjust" value={brakeT} min={0} max={1} def={0} onChange={setBrakeS} tick="none" skirt="#08090a" face="url(#rp8-enc)" capFill="url(#rp8-enc)" capScale={0.9}
          format={(t) => `stop time ${brakeOf(t).toFixed(1)} s`} />

        {/* pitch display */}
        <g role="status" aria-label="Pitch display" aria-live="off"><title>{`Display: ${dispText}`}</title>
          <SevenSeg x={412.6} y={173.4} text={dispText} on />
        </g>
        <SPush x={401.4} y={190.9} w={21} h={9.6} rx={0.6} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false}
          aria={pp ? "Scale previous" : `Pitch range ±8 %${range === 8 || range === 50 ? " (lit)" : ""}`}
          title={pp ? "SCALE ◀ (Platter Play); SHIFT: chromatic" : "Pitch range ±8 % (LED). Press with ±16 for ULTRA ±50 %."} onDown={() => rangeDown(8)} onUp={() => rangeUp(8)} />
        <SPush x={425.4} y={190.9} w={20.8} h={9.6} rx={0.6} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false}
          aria={pp ? "Scale next" : `Pitch range ±16 %${range === 16 || range === 50 ? " (lit)" : ""}`}
          title={pp ? "SCALE ▶ (Platter Play); SHIFT: custom scale 1" : "Pitch range ±16 % (LED). Press with ±8 for ULTRA ±50 %. SHIFT: DISPLAY (pitch / BPM / elapsed / remaining)."} onDown={() => rangeDown(16)} onUp={() => rangeUp(16)} />
        <Label x={411.9} y={196.7} size={2.8} fill={L(!pp && (range === 8 || range === 50)) ? "#9fd0ff" : "#e6e8ea"} weight={700}>+/-8</Label>
        <Label x={435.8} y={196.7} size={2.8} fill={L(!pp && (range === 16 || range === 50)) ? "#9fd0ff" : "#e6e8ea"} weight={700}>+/-16</Label>
        {[[401.8, 20.2, 8], [425.8, 20, 16]].map(([x, w, r]) => L(!pp && (range === r || range === 50)) && <rect key={r} x={x} y={191.3} width={w} height={8.8} rx={0.5} fill="none" stroke={BLUE} strokeWidth={0.5} filter="url(#glow)" style={{ pointerEvents: "none" }} />)}

        {/* pitch fader, zero LED, RESET */}
        <rect x={420.2} y={269.8} width={4} height={2} rx={0.5} fill={L(!pp && Math.abs(eff) < 0.05) ? GREEN : "#123018"} filter={L(!pp && Math.abs(eff) < 0.05) ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <SFader x={433.7} y={220.8} w={2.8} h={100} aria={`Deck ${n + 1} pitch`} value={pos * range} min={-range} max={range} def={0} invert centerDetent tickSide="none"
          onChange={onFader} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent${reset ? " (reset active)" : ""}${pp ? " (Platter Play active)" : ""}${want(fadRate(base, x)) !== fadRate(base, x) ? " (clamped at the engine's 3× limit)" : ""}`}
          capw={16.4} caph={20} capFill="url(#rp8-fcap)" capLine={BLUE} slotFill="#020202" />
        <SPush x={392.4} y={265.8} w={19.6} h={8.8} rx={0.6} label="" fill="url(#rp8-key)" ring="#0a0b0d" ringWidth={0.4} color="#3a3c3f" lit={false}
          aria={`Pitch reset${reset ? " (on)" : ""}${pp ? " — Platter Play on" : ""}`} onClick={resetPress}
          title={pp ? "Platter Play is on: press RESET to leave it" : "PITCH RESET: LED lit = original pitch (fader off, or at 0). SHIFT + RESET or double-tap: PLATTER PLAY."} />
        <Label x={402.2} y={271.2} size={2.8} fill={L(resetLed && !pp) ? "#ffffff" : "#e6e8ea"} weight={700}>RESET</Label>
        <rect x={392.8} y={266.2} width={18.8} height={8} rx={0.5} fill="none" stroke={L(pp) ? BLUE : L(resetLed) ? "#e8eef2" : "none"} strokeWidth={0.5} filter={L(pp || resetLed) ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />

        {/* tonearm (rotates about the pivot) */}
        <g transform={`rotate(${theta} ${AX} ${AY})`}>
          <g style={{ pointerEvents: "none" }}>
            <rect x={395} y={22} width={30} height={36} rx={2} fill="url(#rp8-cyl)" stroke="#050506" strokeWidth={0.4} />
            {Array.from({ length: 30 }, (_, i) => <path key={i} d={`M${395.6 + i * 0.98} 24.4v8.2`} stroke="#050506" strokeWidth={0.3} />)}
            {Array.from({ length: 30 }, (_, i) => <path key={`b${i}`} d={`M${395.6 + i * 0.98} 48.6v5.6`} stroke="#050506" strokeWidth={0.3} />)}
            <Label x={410} y={57.4} size={2} fill="#9ea2a6">2.5</Label>
            <rect x={405} y={58} width={8} height={22} fill="url(#rp8-cyl)" />
            <path d="M371 65L428 100" stroke="#050506" strokeWidth={7.4} strokeLinecap="round" />
            <path d="M371 65L428 100" stroke="#1c1e21" strokeWidth={6} strokeLinecap="round" />
            <path d="M372 63.4L427 97.4" stroke="#4a4d52" strokeWidth={0.5} />
            <circle cx={AX} cy={AY} r={2.6} fill="url(#rp8-spindle)" stroke="#111" strokeWidth={0.3} />
            <circle cx={AX} cy={AY} r={1} fill="#6a6d70" />
            <path d="M407.4 90C405 112 399 128 399.4 150C399.8 170 405.6 184 405.2 206C404.8 230 399 250 385 268" stroke="#050506" strokeWidth={6.6} fill="none" strokeLinecap="round" />
            <path d="M407.4 90C405 112 399 128 399.4 150C399.8 170 405.6 184 405.2 206C404.8 230 399 250 385 268" stroke="#1b1d20" strokeWidth={5.2} fill="none" />
            <path d="M406.2 92C403.8 113 397.8 129 398.2 150C398.6 170 404.4 184 404 206C403.7 226 399 244 391 258" stroke="#6a6e74" strokeWidth={0.6} fill="none" opacity={0.7} />
          </g>
          {/* head shell (drag = needle drop) */}
          <g transform="translate(384.2 268.6) rotate(36)" role="slider" tabIndex={has ? 0 : -1} aria-label={`Deck ${n + 1} tonearm (needle drop)`} aria-disabled={!has}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)} aria-valuetext={`${fmtTime(d?.position_s)} of ${fmtTime(d?.duration_s)}`}
            style={{ cursor: has ? "grab" : "default", touchAction: "none" }}
            onPointerDown={(e) => { if (!has) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } setDrop(rAt(e)); }}
            onPointerMove={(e) => { if (drop != null) setDrop(rAt(e)); }}
            onPointerUp={() => { if (drop != null) seekFrac((R_OUT - drop) / (R_OUT - R_IN)); setDrop(null); }}
            onPointerCancel={() => setDrop(null)}
            onKeyDown={(e) => {
              if (!has || !d || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
              e.preventDefault();
              tr(n, { action: "seek", frame: Math.max(0, Math.round(d.position_frames + (e.key === "ArrowRight" ? 10 : -10) * fps)) });
            }}>
            <title>{has ? "Tonearm: drag the head shell over the record to needle-drop (seek); arrows move 10 s" : "Tonearm (load a track to needle-drop)"}</title>
            <rect x={-9} y={-6} width={18} height={24} fill="transparent" />
            <rect x={-4.4} y={-2} width={8.8} height={4.6} rx={0.8} fill="url(#rp8-cyl)" stroke="#050506" strokeWidth={0.3} />
            {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${-4 + i} -1.8v4.2`} stroke="#5a5e63" strokeWidth={0.3} />)}
            <rect x={-4} y={2.6} width={8} height={8} rx={1.2} fill="#141517" stroke="#3a3d41" strokeWidth={0.35} />
            <path d="M-3.4 10.6L-2.6 12.8H2.6L3.4 10.6Z" fill="#0b0c0d" stroke="#3a3d41" strokeWidth={0.3} />
            {plugged && lampOn && <circle cx={0} cy={12} r={3.4} fill="#eef3ff" opacity={0.45} filter="url(#glow)" />}
          </g>
        </g>

        {/* tone-arm lift (cue lever) and mechanical setup controls */}
        <g style={{ pointerEvents: "none" }} transform={lifted ? "rotate(-9 421 107)" : undefined}>
          <path d="M421 107L437.4 141.6" stroke="#050506" strokeWidth={2.4} strokeLinecap="round" />
          <path d="M421 107L437.4 141.6" stroke="#3a3d42" strokeWidth={1.4} strokeLinecap="round" />
          <rect x={435} y={138} width={4.8} height={9} rx={2.4} fill="#0d0e10" stroke="#5a5e63" strokeWidth={0.35} transform="rotate(-25 437.4 142.5)" />
        </g>
        <SPush cx={lifted ? 442.6 : 437.4} cy={lifted ? 140.8 : 142.6} r={5.6} label="" aria="Tone arm lift (cue lever)" fill="transparent" ring="transparent" ringWidth={0} color="transparent" lit={lifted}
          disabled={!has || (!lifted && !playing)} onClick={cueLever} title={lifted ? "Tone arm lift UP: stylus lifted (silent). Lower to play on." : "Tone arm lift: raise the stylus to stop the sound while the record turns"} />
        <SPush cx={437} cy={93} r={10.6} label="" aria="Anti-skating" fill="transparent" ring="transparent" ringWidth={0} {...dead("anti-skating is a mechanical tonearm setting")} />
        <SPush cx={421} cy={77} r={4.6} label="" aria="Tone arm ring lock" fill="transparent" ring="transparent" ringWidth={0} {...dead("the tone-arm ring lock is a mechanical setting")} />
        <SPush cx={372} cy={112} r={7} label="" aria="Tone arm height ring" fill="transparent" ring="transparent" ringWidth={0} {...dead("arm height is a mechanical setting")} />
        <SPush x={395} y={22} w={30} h={30} rx={2} label="" aria="Counterweight" fill="transparent" ring="transparent" ringWidth={0} {...dead("tracking force is a mechanical setting")} />

        {/* software readout (SUBMOTIF, not part of the turntable) */}
        <rect x={0} y={357} width={W} height={21} rx={2} fill="#050607" stroke="#24272b" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <SScreen x={1.5} y={358} w={W - 3} h={19}>
          <div style={{ display: "flex", alignItems: "center", gap: 3, height: "100%", padding: "0 2px", fontSize: 3.4, lineHeight: 1, whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 2.3, color: "#7d8389", letterSpacing: "0.08em", writingMode: "vertical-rl", transform: "rotate(180deg)" }}>SOFTWARE</span>
            {setupOpen ? <>
              <span style={{ flex: 1, fontSize: 2.9, color: "#c9cdd1", lineHeight: 1.35, whiteSpace: "normal" }}>
                ADVANCED SETUP (manual 11.3): pads 1–8 toggle the options — green on, red off. {SETUP_NAMES.map((s, i) => `${i + 1} ${s}: ${setup[i] ? "on" : "off"}`).slice(2).join(" · ")}
              </span>
              <SoftBtn on={ledCheck} onClick={() => setLedCheck((v) => !v)} title="LED CHECK: all LEDs on; turn the encoder to set the pad brightness">LED CHECK {Math.round(bright * 100)}%</SoftBtn>
              <SoftBtn onClick={() => { setSetupOpen(false); setLedCheck(false); }} title="Leave the setup">DONE</SoftBtn>
            </> : <>
              <span style={{ background: color, color: "#000", fontWeight: 800, fontSize: 4.4, padding: "1.2px 2px", borderRadius: 0.8 }}>{n + 1}</span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1.2 }}>
                {showBrowse ? (
                  <span style={{ fontSize: 3.5, overflow: "hidden", textOverflow: "ellipsis", color: "#9fd0ff" }}>
                    {focus === "crates" ? `CRATES ▸ ${crateSel === 0 ? "All tracks" : crates[crateSel - 1]?.name ?? "—"}  (press to open)` : `NAV ▸ ${tracks[cursor]?.title ?? "turn to browse"}${tracks[cursor]?.bpm ? `  ${tracks[cursor]!.bpm!.toFixed(1)} BPM` : ""}  (press = LOAD)`}
                  </span>
                ) : (
                  <span style={{ fontSize: 3.8, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{d?.title ?? "Empty — load with NAV, from the Library or drag a track here"}{detail?.summary?.artist ? <span style={{ color: "#9aa0a6", fontWeight: 400 }}>{` — ${detail.summary.artist}`}</span> : null}</span>
                )}
                <span style={{ fontSize: 2.8, color: "#9aa0a6", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {pp ? `PLATTER PLAY · ${custom >= 0 ? `CUSTOM ${custom + 1}` : SCALES[scale].name} · root ${noteName(custom >= 0 ? customs[custom][0] ?? 12 : 12 + rootOff)}${ppNote != null ? ` · note ${ppNote >= 0 ? "+" : ""}${ppNote}` : ""}`
                    : `PADS: ${MODE_NAME[mode]}${mode === "loop" ? ` ${beatTxt(LOOP_VALUES[loopWin])}–${beatTxt(LOOP_VALUES[loopWin + 7])}` : mode === "roll" ? ` ${beatTxt(LOOP_VALUES[rollWin])}–${beatTxt(LOOP_VALUES[rollWin + 7])}` : mode === "pitch" ? ` ${pRange} · cue ${pitchCue + 1}` : ""}${keyShift ? ` · key ${keyShift > 0 ? "+" : ""}${keyShift}` : ""} · display ${["pitch", "BPM", "elapsed", "remaining"][dispMode]}`}
                </span>
              </span>
              {mode === "pitch" && !pp && <SoftBtn onClick={() => setPRange((r) => (r === "UP" ? "MID" : r === "MID" ? "DOWN" : "UP"))} title="Pitch Play range (Serato: UP / MID / DOWN)">RANGE {pRange}</SoftBtn>}
              {(mode === "user1" || mode === "user2") && !pp && (
                <span style={{ display: "flex", gap: 0.8 }} role="group" aria-label={`${MODE_NAME[mode]} pad assignments`}>
                  {userMap[mode].map((a, i) => (
                    <select key={i} aria-label={`${MODE_NAME[mode]} pad ${i + 1} action`} value={a} onChange={(e) => setUserMap((m) => ({ ...m, [mode]: m[mode as "user1" | "user2"].map((x, k) => (k === i ? e.target.value : x)) }))}
                      style={{ fontSize: 2.4, width: 13, height: 5, padding: 0, background: "#121417", color: "#c9cdd1", border: "0.3px solid #3a3f44", borderRadius: 0.6 }}>
                      {USER_ACTIONS.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  ))}
                </span>
              )}
              <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 4 }}>{fmtTime(d?.position_s)}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color: "#9aa0a6" }}>−{fmtTime(Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0)))}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color, fontSize: 4, fontWeight: 600 }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}<small style={{ fontSize: 2.3 }}> BPM</small></span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{`${truePitch >= 0 ? "+" : "−"}${Math.abs(truePitch).toFixed(2)}%`}<small style={{ fontSize: 2.3, color: "#9aa0a6" }}>{` ±${range} · ${RPM_OF(base)}`}</small></span>
              {rev && <span style={{ color: "#ff6a5a", fontWeight: 700 }}>REV</span>}
              {lifted && <span style={{ color: "#e6c86a", fontWeight: 700 }}>STYLUS UP</span>}
              {!motor && <span style={{ color: "#e6c86a", fontWeight: 700 }}>MOTOR OFF</span>}
              <SoftBtn on={!!d?.keylock} disabled={!has} onClick={() => tr(n, { action: "keylock", on: !d?.keylock })} title="Key lock (the DJ software's KEY LOCK; the turntable itself has no key lock key)">KEY LOCK</SoftBtn>
              <SoftBtn onClick={() => { setSetupOpen(true); setPp(false); }} title="Advanced setup (hardware: hold SHIFT + LOOP while powering on)">SETUP</SoftBtn>
            </>}
          </div>
        </SScreen>
      </Unit>
    </div>
  );
}

function SCALE_DISP(i: number) { return i < SCALES.length ? SCALES[i].disp : `USR${i - SCALES.length}`; }

function SoftBtn({ on, disabled, onClick, title, children }: { on?: boolean; disabled?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-pressed={on} title={title}
      style={{ fontSize: 2.7, padding: "1px 2px", minHeight: 0, lineHeight: 1.1, borderRadius: 1, cursor: disabled ? "default" : "pointer", fontFamily: "inherit",
        border: `0.3px solid ${on ? "#ff3b30" : "#3a3f44"}`, background: on ? "#3a0d0b" : "#121417", color: on ? "#ff6a5a" : "#c9cdd1" }}>{children}</button>
  );
}
