// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) SC6000M PRIME media player top panel.
// Geometry: the user guide's SC6000M "Top Panel" drawing (scaled to the 320 × 462 mm W × D from its technical
// specifications); colours and finishes sampled from the official SC6000M top-down feature image. No manufacturer logos
// or wordmarks are drawn (only the printed model name and the "M / MOTORIZED" model mark). Controls behave as the user
// guide (v3.3) describes for the SC6000M: motorised platter (MOTOR on: the platter turns while playing and touching the
// record scratches; MOTOR off: static platter = pitch bend while playing, scratch while paused), TORQUE ADJUST, STOP
// TIME, Motorized Platter Start (Normal/Instant), pad modes, LAYER A/B, key change/sync, track skip and SHIFT functions.
// MEDIA EJECT unloads the deck; saved loops are stored with the track. Media slots and the sampler (no sample player) stay drawn but disabled.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, GridOp, TrackDetail, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { NA, type PlayerProps } from "./common";

const W = 320, H = 462;
const JX = 160, JY = 298; // jog centre
const LEG = "#d6d6d8", GREEN = "#22d873", BLUE = "#7d93ff";
// Pad LED colours (as shown lit on the reference image, left to right).
const PAD = ["#3a9be8", "#5f78f5", "#1fd3cf", "#f0465a", "#f7862a", "#f2d22a", "#a5e04a", "#22d47a"];
const RANGES = [4, 8, 10, 20, 50, 100]; // SHIFT + PITCH BEND ranges (user guide)
const JUMPS = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64]; // beat jump sizes (up to 64 beats)
const SIZES = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64]; // auto-loop sizes (beats)
const PADSIZES = [1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const beatsTxt = (b: number) => (b >= 1 ? `${b}` : `1/${Math.round(1 / b)}`);

// Unit-specific paints (ids prefixed sc6m-).
const BG = `<defs>
<linearGradient id="sc6m-body" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#3e3e41"/><stop offset=".22" stop-color="#2e2e31"/><stop offset=".62" stop-color="#1f1f21"/><stop offset="1" stop-color="#151517"/></linearGradient>
<linearGradient id="sc6m-shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".05"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
<pattern id="sc6m-brush" width="23" height="1.1" patternUnits="userSpaceOnUse"><rect width="23" height="1.1" fill="none"/><path d="M0 .3H14M9 .85H23" stroke="#fff" stroke-opacity=".06" stroke-width=".25"/></pattern>
<linearGradient id="sc6m-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#323235"/><stop offset="1" stop-color="#232325"/></linearGradient>
<linearGradient id="sc6m-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2b2b2d"/><stop offset="1" stop-color="#1f1f21"/></linearGradient>
<radialGradient id="sc6m-rkey" cx="45%" cy="35%" r="70%"><stop stop-color="#38383b"/><stop offset="1" stop-color="#1d1d1f"/></radialGradient>
<radialGradient id="sc6m-knob" cx="40%" cy="32%" r="75%"><stop stop-color="#6a6a6d"/><stop offset=".55" stop-color="#3a3a3d"/><stop offset="1" stop-color="#1c1c1e"/></radialGradient>
<radialGradient id="sc6m-cap" cx="42%" cy="35%" r="70%"><stop stop-color="#4c4c4f"/><stop offset="1" stop-color="#202022"/></radialGradient>
<radialGradient id="sc6m-rim" cx="50%" cy="50%" r="50%"><stop offset=".925" stop-color="#9196a8"/><stop offset=".95" stop-color="#cdd1dc"/><stop offset=".975" stop-color="#9ea4b7"/><stop offset="1" stop-color="#c4cdf4"/></radialGradient>
<linearGradient id="sc6m-rimlight" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
<radialGradient id="sc6m-label" cx="45%" cy="40%" r="60%"><stop stop-color="#2e2e30"/><stop offset="1" stop-color="#1c1c1e"/></radialGradient>
<radialGradient id="sc6m-spindle" cx="40%" cy="35%" r="70%"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#b8b8bb"/><stop offset="1" stop-color="#5a5a5d"/></radialGradient>
<linearGradient id="sc6m-mark" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f4f4f5"/><stop offset=".55" stop-color="#dcdcde"/><stop offset="1" stop-color="#b9b9bc"/></linearGradient>
<linearGradient id="sc6m-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3c"/><stop offset=".45" stop-color="#242426"/><stop offset=".55" stop-color="#2e2e30"/><stop offset="1" stop-color="#1c1c1e"/></linearGradient>
<filter id="sc6m-led" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

const at = (r: number, a: number): [number, number] => [JX + r * Math.sin((a * Math.PI) / 180), JY - r * Math.cos((a * Math.PI) / 180)];

/** Printed legend in a light box (the panel's SHIFT functions). */
function Boxed({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={x - w / 2} y={y - 2.6} width={w} height={3.3} rx={0.5} fill="#c4c4c6" />
      <text x={x} y={y - 0.05} fontSize={2.3} fontWeight={800} fill="#1c1c1e" textAnchor="middle">{children}</text>
    </g>
  );
}
const Screw = ({ x, y }: { x: number; y: number }) => <g><circle cx={x} cy={y} r={1.5} fill="#0c0c0d" /><circle cx={x} cy={y} r={0.9} fill="#2a2a2c" /></g>;

/** Static, non-interactive artwork: body, screen bezel, frames, printed legends, jog well and skirt. */
function Panel() {
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={0} y={0} width={W} height={H} rx={3} fill="url(#sc6m-body)" stroke="#070708" strokeWidth={0.5} />
      <rect x={0} y={0} width={W} height={H} rx={3} fill="url(#sc6m-brush)" />
      <rect x={0} y={0} width={W} height={H} rx={3} fill="url(#sc6m-shade)" />
      {/* side rails, screen-module seam, front edge */}
      <path d="M2.6 3V459M317.4 3V459" stroke="#0b0b0c" strokeWidth={0.6} />
      <path d="M1.4 3V459" stroke="#5a5a5d" strokeWidth={0.4} opacity={0.6} />
      <path d="M3 181.6H317" stroke="#09090a" strokeWidth={0.9} />
      <path d="M3 182.5H317" stroke="#4a4a4d" strokeWidth={0.3} opacity={0.6} />
      <path d="M3 458.2H317" stroke="#0a0a0b" strokeWidth={0.6} />
      <rect x={0.3} y={458.4} width={W - 0.6} height={3.4} rx={1.4} fill="#2c2c2f" />

      {/* screen bezel and glass */}
      <rect x={39.5} y={12} width={241.5} height={155} rx={3.2} fill="#1d1d1f" stroke="#4a4a4d" strokeWidth={0.5} />
      <rect x={43.5} y={16} width={233.5} height={147} rx={1.6} fill="#0b0b0c" />
      <rect x={40.4} y={12.9} width={239.7} height={153.2} rx={2.7} fill="none" stroke="#000" strokeWidth={0.5} />
      <rect x={50.8} y={23.8} width={219.9} height={137.4} rx={0.6} fill="#000" stroke="#1a1a1b" strokeWidth={0.4} />
      <text x={102.6} y={7.6} fontSize={3.2} fill="#cfcfd1" fontWeight={700}>⏻</text>
      <path d="M106.8 6.9l1.1-1.8 1.1 1.8z" fill="#cfcfd1" />

      {/* media indicators and left column legends */}
      {[["USB", 11.8], ["SD", 21], ["LINK", 29.7]].map(([t, x]) => (
        <g key={t as string}>
          <circle cx={x as number} cy={8.7} r={1.15} fill="#141416" stroke="#5a5a5d" strokeWidth={0.3} />
          <Label x={x as number} y={13.2} size={2} fill="#b8b8ba" weight={700}>{t}</Label>
        </g>
      ))}
      <Label x={21} y={42} size={2.4} fill={LEG} weight={700}>MEDIA</Label>
      <Label x={21} y={45.2} size={2.4} fill={LEG} weight={700}>EJECT</Label>
      <Label x={21.6} y={76} size={2.3} fill={LEG} weight={700}>▬PREFERENCES</Label>
      <Label x={21} y={79.4} size={2.3} fill={LEG} weight={700}>/UTILITY</Label>
      {/* right column legends */}
      <Label x={292.5} y={62.6} size={2.4} fill={LEG} weight={700}>BACK</Label>
      <Label x={304} y={62.6} size={2.4} fill={LEG} weight={700}>FWD</Label>
      <Label x={299.6} y={114.4} size={2.5} fill={LEG} weight={700}>SELECT / ZOOM</Label>
      <Label x={290.2} y={118.4} size={2.1} fill="#bdbdbf" anchor="start" weight={700}>LOAD</Label>
      <Label x={290.2} y={121.4} size={2.1} fill="#bdbdbf" anchor="start" weight={700}>INST. DOUBLES</Label>
      <Label x={290.2} y={124.4} size={2.1} fill="#bdbdbf" anchor="start" weight={700}>GRID EDIT</Label>
      <circle cx={287.6} cy={117.6} r={0.55} fill="#bdbdbf" />
      <circle cx={286.6} cy={120.6} r={0.55} fill="#bdbdbf" /><circle cx={288.4} cy={120.6} r={0.55} fill="#bdbdbf" />
      <rect x={286.2} y={123.3} width={2.6} height={0.6} fill="#bdbdbf" />

      {/* deck: loop section */}
      <Label x={27.5} y={192} size={2.5} fill={LEG} weight={700}>AUTO LOOP</Label>
      <Boxed x={27.5} y={226} w={19}>LOOP MOVE</Boxed>
      <rect x={11.5} y={231.6} width={32} height={12.8} rx={2.6} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.45} />
      <Label x={27.5} y={249} size={2.4} fill={LEG} weight={700}>MANUAL LOOP</Label>
      <Boxed x={27} y={291.4} w={15.6}>REVERSE</Boxed>
      <Label x={28.5} y={317.6} size={2.5} fill={LEG} weight={700}>TRACK SKIP</Label>
      <rect x={10.5} y={319.6} width={36} height={18.4} rx={9.2} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.45} />
      <circle cx={14.2} cy={348.8} r={0.7} fill={LEG} />
      <Label x={28.5} y={349.8} size={2.5} fill={LEG} weight={700}>BEAT JUMP</Label>
      <rect x={10.5} y={351.4} width={36} height={18.8} rx={9.4} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.45} />
      <Boxed x={28.5} y={374.4} w={14.8}>SEARCH</Boxed>
      {/* CUE / PLAY surrounds */}
      <rect x={10} y={385.5} width={33} height={28.6} rx={2.6} fill="#0c0c0d" stroke="#3c3c3f" strokeWidth={0.5} />
      <rect x={10} y={422.4} width={33} height={28.6} rx={2.6} fill="#0c0c0d" stroke="#3c3c3f" strokeWidth={0.5} />

      {/* right column: torque adjust, stop time, motor, sync, key lock */}
      <Label x={246.6} y={188.6} size={2} fill="#bdbdbf" weight={700}>NORMAL</Label>
      <Label x={256.6} y={188.6} size={2} fill="#bdbdbf" weight={700}>HIGH</Label>
      <circle cx={249.3} cy={190.6} r={0.45} fill="#bdbdbf" /><circle cx={253.7} cy={190.6} r={0.45} fill="#bdbdbf" />
      <Label x={251.5} y={208.6} size={2.3} fill={LEG} weight={700}>TORQUE</Label>
      <Label x={251.5} y={211.8} size={2.3} fill={LEG} weight={700}>ADJUST</Label>
      <Label x={293} y={188} size={2.5} fill={LEG} weight={700}>STOP TIME</Label>
      {[-135, -100, -65, -30, 0, 30, 65, 100, 135].map((a) => { const r = 7.9, x = 292.6 + r * Math.sin((a * Math.PI) / 180), y = 199 - r * Math.cos((a * Math.PI) / 180); return <circle key={a} cx={x} cy={y} r={0.4} fill="#bdbdbf" />; })}
      <Label x={287.4} y={209.8} size={2} fill="#bdbdbf" weight={700}>FAST</Label>
      <Label x={298.4} y={209.8} size={2} fill="#bdbdbf" weight={700}>SLOW</Label>
      <rect x={276.5} y={214} width={35.5} height={22.8} rx={2.8} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.5} />
      <rect x={279} y={247.2} width={34} height={11.4} rx={2.2} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.45} />
      <Boxed x={285.4} y={263.2} w={8}>OFF</Boxed>
      <Boxed x={294.7} y={288} w={11.6}>RESET</Boxed>

      {/* tempo fader housing, scale and printed marks */}
      <rect x={282.6} y={292.6} width={24.7} height={129.2} rx={3} fill="#0a0a0b" stroke="#2e2e31" strokeWidth={0.5} />
      <rect x={284.5} y={295} width={20.9} height={124.5} rx={2} fill="#141416" stroke="#232325" strokeWidth={0.4} />
      {Array.from({ length: 27 }, (_, i) => 307 + i * (101 / 26)).map((y, i) => {
        const bold = i === 0 || i === 13 || i === 26;
        return <path key={i} d={`M285.6 ${y}H293M297 ${y}H304.4`} stroke={bold ? "#d9d9db" : "#8c8c8f"} strokeWidth={bold ? 0.75 : 0.55} />;
      })}
      <rect x={293.7} y={301.8} width={2.6} height={111.6} rx={1} fill="#020202" />
      <path d="M277 307V405" stroke="#8c8c8f" strokeWidth={0.45} />
      <Label x={277} y={300.4} size={2.8} fill={LEG} weight={800}>−</Label>
      <path d="M274.6 306.2L277 301.6L279.4 306.2Z" fill="#8c8c8f" />
      <path d="M274.6 408.2L277 412.8L279.4 408.2Z" fill="#8c8c8f" />
      <Label x={277} y={417.4} size={2.8} fill={LEG} weight={800}>+</Label>
      <Label x={272} y={358.6} size={2.3} fill={LEG} weight={700}>0</Label>
      <Label x={293.5} y={431.4} size={2.5} fill={LEG} weight={700}>PITCH BEND</Label>
      <rect x={278} y={433.3} width={31} height={14.9} rx={2.4} fill="#0f0f10" stroke="#3a3a3d" strokeWidth={0.45} />
      <Boxed x={293.5} y={452} w={12.6}>RANGE</Boxed>

      {/* pads area legends, model name */}
      <Label x={132} y={452.6} size={2.1} fill={LEG} weight={700}>SD</Label>
      <path d="M130.9 454.2h2.2l-1.1 1.5z" fill={LEG} />
      <Label x={187} y={452.6} size={2.1} fill={LEG} weight={700}>USB 1</Label>
      <path d="M185.9 454.2h2.2l-1.1 1.5z" fill={LEG} />
      <text x={240.2} y={405.4} fontSize={7.2} fontWeight={800} fill="none" stroke="#e2e2e4" strokeWidth={0.45} textAnchor="middle" letterSpacing={0.4}>SC6000M</text>
      <rect x={250} y={406.6} width={13} height={3.2} rx={0.4} fill="#cfcfd1" />
      <text x={256.5} y={409.1} fontSize={2.3} fontWeight={800} fill="#1a1a1c" textAnchor="middle" letterSpacing={0.3}>PRIME</text>
      {/* "M / MOTORIZED" model mark (bottom left of the platter) */}
      <path d="M57.6 403V389H62.6L68.4 397.4L74.2 389H79.2V403H75V395.6L69.8 402.6H67L61.8 395.6V403Z" fill="url(#sc6m-mark)" stroke="#8c8c8f" strokeWidth={0.2} />
      <path d="M56.4 405.2H80.4" stroke="#bdbdbf" strokeWidth={0.35} />
      <Label x={68.4} y={408.4} size={2} fill="#cfcfd1" weight={700}>MOTORIZED</Label>

      {/* REV / FWD arrows beside the jog */}
      {[-1, 1].map((s) => {
        const [x0, y0] = at(115, s * 108), [x1, y1] = at(115, s * 130);
        return <g key={s}>
          <path d={`M${x0} ${y0}A115 115 0 0 ${s > 0 ? 1 : 0} ${x1} ${y1}`} stroke="#c8c8ca" strokeWidth={0.6} fill="none" />
          <path d={`M${x1} ${y1}l${s > 0 ? -3.4 : 3.4} -0.6l${s > 0 ? 1.2 : -1.2} -2.4z`} fill="#c8c8ca" />
        </g>;
      })}
      <Label x={66.6} y={374.4} size={2.5} fill={LEG} weight={800}>−</Label>
      <Label x={66.6} y={377.8} size={2.3} fill={LEG} weight={700}>REV</Label>
      <Label x={253.4} y={374.4} size={2.5} fill={LEG} weight={800}>+</Label>
      <Label x={253.4} y={377.8} size={2.3} fill={LEG} weight={700}>FWD</Label>

      {/* screws */}
      {[[4.6, 44], [4.6, 168], [315.4, 44], [315.4, 168], [6.9, 189], [6.9, 276], [55, 240], [6.9, 374], [55, 353], [89, 190], [231, 190], [265, 240], [314, 330], [270, 394], [104, 402]].map(([x, y]) => <Screw key={`${x},${y}`} x={x} y={y} />)}

      {/* jog well and turbine skirt */}
      <circle cx={JX} cy={JY} r={110.8} fill="#0b0c12" stroke="#2c2c2f" strokeWidth={0.6} />
      <circle cx={JX} cy={JY} r={109.4} fill="#141625" stroke="#000" strokeWidth={0.4} />
      <rect x={JX - 2.3} y={184.4} width={4.6} height={2.8} fill="#f4f4f6" />
      <rect x={244.8} y={227.4} width={4.2} height={4.2} fill="#ebebec" transform="rotate(45 246.9 229.5)" />
    </g>
  );
}

/** Motorised platter, drawn above SJog (pointer-transparent): light ring, silver rim with strobe dots, the control
 *  record (grooves, centre label, spindle and the white position stripe). `rot` is the platter angle: it follows the
 *  playhead while the motor turns (33⅓ rpm at 0 %) and stands still with the motor off. The SC6000M has no platter
 *  display, so loop sizes etc. are shown on the touchscreen (user guide). */
function Platter({ rot, touch }: { rot: number; touch: boolean }) {
  const dots = 160;
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* light ring round the platter */}
      <circle cx={JX} cy={JY} r={108.6} fill="none" stroke="#4a64ff" strokeWidth={3} opacity={0.75} filter="url(#sc6m-led)" />
      <circle cx={JX} cy={JY} r={108.6} fill="none" stroke={touch ? "#ffffff" : "#b4d2ff"} strokeWidth={1.1} />
      <g transform={`rotate(${rot} ${JX} ${JY})`}>
        {/* aluminium platter rim with strobe dots */}
        <circle cx={JX} cy={JY} r={107.8} fill="url(#sc6m-rim)" stroke="#2a2d3a" strokeWidth={0.3} />
        {Array.from({ length: dots }, (_, i) => {
          const a = (i * 360) / dots, [x, y] = at(103.4, a);
          return <rect key={i} x={x - 0.7} y={y - 0.55} width={1.4} height={1.1} fill="#7d8396" transform={`rotate(${a} ${x} ${y})`} />;
        })}
        {/* control record: grooves from r 49 to the edge, smooth inner band, label, stripe */}
        <circle cx={JX} cy={JY} r={100.4} fill="#030303" stroke="#1a1a1c" strokeWidth={0.4} />

        {Array.from({ length: 20 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={50.6 + i * 2.5} fill="none" stroke="#3a3a3c" strokeWidth={0.6} />)}
        <circle cx={JX} cy={JY} r={48.6} fill="none" stroke="#151517" strokeWidth={0.5} />
        <path d={`M${JX + 18.8} ${JY - 2.75}H${JX + 100}V${JY + 2.75}H${JX + 18.8}Z`} fill="#eeeef0" />
        <circle cx={JX} cy={JY} r={18.6} fill="url(#sc6m-label)" stroke="#4a4a4c" strokeWidth={0.6} />
        <circle cx={JX - 19.8} cy={JY - 0.8} r={0.35} fill="#9a9a9d" /><circle cx={JX - 19.8} cy={JY + 0.8} r={0.35} fill="#9a9a9d" />
      </g>
      <circle cx={JX} cy={JY} r={104} fill="none" stroke="url(#sc6m-rimlight)" strokeWidth={7.6} />
      <circle cx={JX} cy={JY} r={4.2} fill="#0a0a0b" />
      <circle cx={JX} cy={JY} r={2.8} fill="url(#sc6m-spindle)" stroke="#2a2a2c" strokeWidth={0.3} />
    </g>
  );
}

/** Knurled grip of a metal encoder, drawn over its SKnob (pointer-transparent). */
const Knurl = ({ cx, cy, r0, r1 }: { cx: number; cy: number; r0: number; r1: number }) => (
  <g style={{ pointerEvents: "none" }}>
    <circle cx={cx} cy={cy} r={(r0 + r1) / 2} fill="none" stroke="#8e8e91" strokeWidth={r1 - r0} opacity={0.85} />
    {Array.from({ length: 30 }, (_, i) => { const a = (i * Math.PI) / 15, c = Math.cos(a), s = Math.sin(a); return <path key={i} d={`M${cx + c * r0} ${cy + s * r0}L${cx + c * r1} ${cy + s * r1}`} stroke="#3a3a3d" strokeWidth={0.5} />; })}
    <circle cx={cx} cy={cy} r={r1} fill="none" stroke="#1a1a1c" strokeWidth={0.4} />
  </g>
);

const rem = (s: number) => { const t = Math.max(0, s); const m = Math.floor(t / 60), x = t - m * 60; return `${String(m).padStart(2, "0")}:${x.toFixed(1).padStart(4, "0")}`; };
/** Camelot key moved by `semis` semitones (one semitone = 7 steps round the wheel). */
const camShift = (c: string | null | undefined, semis: number) => {
  const m = /^(\d{1,2})([AB])$/.exec(c ?? "");
  if (!m) return c ?? null;
  return `${((((Number(m[1]) - 1 + 7 * semis) % 12) + 12) % 12) + 1}${m[2]}`;
};
/** Semitone shift (−6…+5) that brings Camelot key `from` onto the number of `to` (relative major/minor match). */
const keySyncSemis = (from: string | null | undefined, to: string | null | undefined) => {
  const a = /^(\d{1,2})[AB]$/.exec(from ?? ""), b = /^(\d{1,2})[AB]$/.exec(to ?? "");
  if (!a || !b) return null;
  let s = (((7 * (Number(b[1]) - Number(a[1]))) % 12) + 12) % 12;
  if (s > 6) s -= 12;
  return s;
};
type Mode = "hotcue" | "mloop" | "aloop" | "roll" | "slicer" | "sliceloop" | "sampler";
// ACTIVE LOOP (rekordbox / Engine DJ): a saved loop flagged "active" engages by itself when playback reaches it. The flag
// lives with the cue in the library: `cues[i].active` in the track detail, written with api.setCueActive (saved loops only).
// Older builds kept the flags in localStorage (`activeloops.<asset>`): migrated once when the track detail loads (ids that
// are still saved loops get the library flag, then the key is removed). A change is announced with the window event
// ACTIVE_EVT (detail = asset id) so every unit showing that track reloads its detail.
const ACTIVE_EVT = "submotif:active-loops";
const legacyActiveKey = (asset: string) => `activeloops.${asset}`;
async function migrateActiveLoops(det: TrackDetail): Promise<boolean> {
  const asset = det.summary?.id;
  if (!asset) return false;
  let raw: string | null = null;
  try { raw = localStorage.getItem(legacyActiveKey(asset)); } catch { return false; }
  if (raw == null) return false;
  let ids: string[] = [];
  try { const j = JSON.parse(raw); if (Array.isArray(j)) ids = j.filter((x): x is string => typeof x === "string"); } catch { /* unreadable: dropped */ }
  const loops = new Set((det.cues ?? []).filter((c) => c.loop_end_frame != null && !c.active).map((c) => c.id));
  let changed = false;
  for (const id of ids) if (loops.has(id)) { try { await api.setCueActive(id, true); changed = true; } catch { /* no longer a saved loop */ } }
  try { localStorage.removeItem(legacyActiveKey(asset)); } catch { /* storage unavailable */ }
  return changed;
}
/** Ids of the loaded track's active loops (library flag); runs the one-time migration and reloads the detail when a flag
 *  of this track changes (ACTIVE_EVT). */
function useActiveIds(det: TrackDetail | null, reload: () => void): Set<string> {
  const rl = useRef(reload);
  rl.current = reload;
  const asset = det?.summary?.id ?? null;
  useEffect(() => {
    if (det) migrateActiveLoops(det).then((c) => { if (c) window.dispatchEvent(new CustomEvent(ACTIVE_EVT, { detail: det.summary.id })); });
  }, [det]);
  useEffect(() => {
    if (!asset) return;
    const on = (e: Event) => { if ((e as CustomEvent).detail === asset) rl.current(); };
    window.addEventListener(ACTIVE_EVT, on);
    return () => window.removeEventListener(ACTIVE_EVT, on);
  }, [asset]);
  return new Set((det?.cues ?? []).filter((c) => c.active && c.loop_end_frame != null).map((c) => c.id));
}
/** Arms (transport `loop_arm`) the first active loop ahead of the playhead — on load and after each one engages / exits;
 *  the engine engages it sample-accurately when forward playback reaches its start. */
function useActiveLoopArm(d: DeckView | null | undefined, loops: { start: number; end: number }[], send: (c: TransportCmd) => void) {
  const armed = useRef({ key: "", start: 0, end: 0 });
  const pos = d?.position_frames ?? 0;
  const next = d?.has_track ? loops.filter((l) => l.end > l.start + 16 && l.start > pos + 1).sort((a, b) => a.start - b.start)[0] : undefined;
  const key = next ? `${d?.asset_id}:${Math.round(next.start)}:${Math.round(next.end)}` : "";
  useEffect(() => {
    if (!d?.has_track || d.loop_active) return;
    const a = armed.current;
    if (d.loop_armed && a.key && pos >= a.start && pos < a.end) return;  // reached: the engine engages it on its next tick
    if (key === a.key && (key === "" || d.loop_armed)) return;
    armed.current = next ? { key, start: next.start, end: next.end } : { key: "", start: 0, end: 0 };
    send(next ? { action: "loop_arm", start: next.start, end: next.end } : { action: "loop_arm", start: 0, end: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d?.asset_id, d?.has_track, d?.loop_active, d?.loop_armed]);
}

// How loops look on the touchscreen (SC6000 / SC6000M user guide v3.3): a created / enabled loop "will be indicated as a shaded area in
// the waveform and track overview" (Looping & Beat-Jumping, p.27); active loops "are shown with a striped pattern in the track
// waveform" (Pad Modes ▸ Manual Loop Mode, p.30). The guide gives no colour or stripe geometry for either; the shading colour is
// the gold of the loop region in its Performance View figure (p.18), the stripes use the same colour.
const LOOP_COL = "#a8902a";
/** Loop regions drawn over a <Waveform> (frames → percent of `view`): `run` = the loop that is playing (shaded area: translucent fill plus
 *  a band along the top edge in the zoomed waveform, a translucent block in the overview); `stripes` = saved loops flagged active (waveform only). */
function LoopBands({ view, run, stripes, top }: { view: [number, number]; run: { start: number; end: number } | null; stripes: { start: number; end: number }[]; top: boolean }) {
  const [v0, v1] = view;
  if (!(v1 > v0)) return null;
  const box = (s: number, e: number) => {
    const a = Math.max(0, ((s - v0) / (v1 - v0)) * 100), b = Math.min(100, ((e - v0) / (v1 - v0)) * 100);
    return b > a ? { left: `${a}%`, width: `${b - a}%` } : null;
  };
  const r = run ? box(run.start, run.end) : null;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden", borderRadius: 1 }}>
      {top && stripes.map((l, i) => { const b = box(l.start, l.end); return b && <div key={i} data-active-loop-stripes="" style={{ position: "absolute", top: 0, bottom: 0, ...b,
        background: `repeating-linear-gradient(135deg, ${LOOP_COL} 0 0.5px, transparent 0.5px 1.5px)`, opacity: 0.85 }} />; })}
      {r && <div data-loop-region="" style={{ position: "absolute", top: 0, bottom: 0, ...r, background: `${LOOP_COL}${top ? "33" : "66"}` }} />}
      {r && top && <div style={{ position: "absolute", top: 0, height: "16%", ...r, background: LOOP_COL }} />}
    </div>
  );
}

type Saved = { id: string; start: number; end: number; active: boolean };
const MODE_NAME: Record<Mode, string> = { hotcue: "HOT CUE", mloop: "MANUAL LOOP", aloop: "AUTO LOOP", roll: "ROLL", slicer: "SLICER", sliceloop: "SLICER LOOP", sampler: "SAMPLER" };
const ROLLS = [1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 2]; // 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 (user guide)
const rollTxt = (b: number, i: number) => (i % 2 === 1 && i < 6 ? `${["1/4", "1/2", "1"][(i - 1) / 2]}T` : beatsTxt(b));

export function Sc6000mUnit({ n, d: dProp, tr, color, decks }: PlayerProps) {
  const { notify, go } = useApp() as any;
  const [layerB, setLayerB] = useState(false);
  const dn = layerB ? (n + 2) % 4 : n; // LAYER: layer A = this deck, layer B = the deck two places on (1↔3, 2↔4)
  const d = layerB ? decks?.[dn] : dProp ?? decks?.[n];
  const T = (c: TransportCmd) => tr(dn, c);
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false); // SHIFT latched: the next press uses its shifted (boxed) function
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(8);
  const [jump, setJump] = useState(4);
  const [motor, setMotor] = useState(true); // MOTOR: platter motor on (turns while playing; touching the record scratches)
  const [torque, setTorque] = useState<"normal" | "high">("high");
  const [platterStart, setPlatterStart] = useState<"normal" | "instant">("normal"); // Profile ▸ Playback ▸ Motorized Platter Start
  const [zoom, setZoom] = useState(8);
  const [mode, setModeRaw] = useState<Mode>("hotcue");
  const [bank, setBank] = useState(0); // pad-size bank (PARAMETER ◀ / ▶) for AUTO LOOP and ROLL
  const [sliceRep, setSliceRep] = useState(1); // slicer repeat length (beats), PARAMETER ◀ / ▶
  const [phrase, setPhrase] = useState<number | null>(null); // slicer-loop phrase (first beat index)
  const [auto, setAuto] = useState(SIZES.indexOf(16));
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [edit, setEdit] = useState<"in" | "out" | null>(null);
  const [roll, setRoll] = useState<number | null>(null);
  const [slice, setSlice] = useState<number | null>(null);
  const [censor, setCensor] = useState(false);
  const [touch, setTouch] = useState(false);
  const [keyShift, setKeyShift] = useState<Record<number, number>>({});
  const [brake, setBrake] = useState<Record<number, number>>({});
  const slipHot = useRef(false);  // hot cue held with SLIP on during playback (released → slip return)
  const shiftKey = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { shiftKey.current = e.shiftKey; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const [pendIn, setPendIn] = useState<{ pad: number; start: number } | null>(null);
  const [arm, setArm] = useState(false); // PARAMETER ◀ held (latched) in Manual Loop mode: next pad toggles "active loop"
  const [page, setPage] = useState<"perf" | "key" | "grid" | "cc">("perf");
  const [masterKey, setMasterKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const msgT = useRef<number | null>(null);
  const flash = (m: string) => { setMsg(m); if (msgT.current) window.clearTimeout(msgT.current); msgT.current = window.setTimeout(() => setMsg(null), 1600); };
  useEffect(() => () => { if (msgT.current) window.clearTimeout(msgT.current); }, []);
  const owns = useRef({ censor: false, roll: false, slice: false });
  const search = useRef(false);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); setEdit(null); setPendIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? (d?.bpm ? (sr * 60) / d.bpm : sr / 2);
  const beats = g?.beats ?? [];
  const beatIdx = (f: number) => { let lo = 0, hi = beats.length - 1; if (hi < 0 || f < beats[0]) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (beats[m] <= f) lo = m; else hi = m - 1; } return lo; };
  const beatAt = (i: number) => (i < beats.length ? beats[i] : (beats[beats.length - 1] ?? 0) + (i - beats.length + 1) * fpb);
  const snap = (f: number) => {
    if (!quantize || !beats.length) return f;
    let best = beats[0];
    for (const b of beats) if (Math.abs(b - f) < Math.abs(best - f)) best = b;
    return best;
  };
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); T({ action: "rate", rate: Math.max(0.25, 1 + x / 100) }); }; // engine minimum 0.25×
  const cues = detail?.cues ?? [];
  const activeLoops = useActiveIds(detail, reload); // saved loops flagged "active loop" (library flag, stored with the cue)
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const sh = (e?: { shiftKey?: boolean }) => shift || !!e?.shiftKey;
  const used = () => setShift(false);
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const fail = (e: unknown) => notify?.(errText(e), "err");
  const eject = async () => {
    if (!has) return;
    if (d?.playing) { flash("MEDIA IN USE"); return; }  // the player won't eject the medium of a playing track
    try { await api.unloadDeck(dn); flash("EJECTED"); } catch (e) { fail(e); }
  };
  const ks = keyShift[dn] ?? 0;
  const camelot = detail?.summary?.camelot ?? null;
  const keyNow = camShift(camelot, ks);
  const setKey = (s: number) => {
    const v = Math.max(-12, Math.min(12, Math.round(s)));
    setKeyShift((k) => ({ ...k, [dn]: v }));
    api.setControl("key_shift", dn, v).catch(fail);
  };
  const masterDeck = (decks ?? []).findIndex((x, i) => i !== dn && !!x?.is_master && !!x?.has_track);
  const masterAsset = masterDeck >= 0 ? decks?.[masterDeck]?.asset_id ?? null : null;
  useEffect(() => { if (masterAsset) api.trackDetail(masterAsset).then((t) => setMasterKey(t?.summary?.camelot ?? null)).catch(() => setMasterKey(null)); else setMasterKey(null); }, [masterAsset]);
  const syncSemis = keySyncSemis(camelot, masterKey);

  // ---- loops ----
  const loopLen = d && d.loop_end_s > d.loop_start_s ? (d.loop_end_s - d.loop_start_s) * sr : 0;
  const loopBeats = loopLen ? loopLen / fpb : 0;
  // Saved loops are stored with the track (library memory loops, i.e. cues with a loop end); the pads list them in track order.
  const mySaved: (Saved | null)[] = (() => {
    const l: (Saved | null)[] = cues.filter((c) => c.role === "memory" && c.hotcue_slot == null && c.loop_end_frame != null && c.loop_end_frame > c.frame)
      .sort((a, b) => a.frame - b.frame).slice(0, 8).map((c) => ({ id: c.id, start: c.frame, end: c.loop_end_frame!, active: activeLoops.has(c.id) }));
    while (l.length < 8) l.push(null);
    return l;
  })();
  const saveLoop = async (start: number, end: number) => {
    if (!d?.asset_id) return;
    try { await api.addMemoryCue(d.asset_id, start, end); flash("LOOP SAVED"); reload(); } catch (e) { fail(e); }
  };
  // Loop regions on the screen: the loop that is playing (shaded area) and the saved loops flagged active (striped).
  const loopRun = d?.loop_active && loopLen > 0 ? { start: d.loop_start_s * sr, end: d.loop_end_s * sr } : null;
  const activeStripes = cues.filter((c) => activeLoops.has(c.id) && c.loop_end_frame != null && c.loop_end_frame > c.frame).map((c) => ({ start: c.frame, end: c.loop_end_frame! }));
  const totalFrames = detail?.frames ?? (detail?.waveform ? detail.waveform.bins * detail.waveform.frames_per_bin : 0);
  const activeIs = (s: Saved | null) => !!s && !!d?.loop_active && Math.abs(d.loop_start_s * sr - s.start) < 2 && Math.abs(d.loop_end_s * sr - s.end) < 2;
  // "Active loops" begin looping as soon as the playhead reaches them (armed in the engine: loop_arm).
  const toggleActive = async (id: string) => {
    const asset = d?.asset_id;
    if (!asset) return;
    const on = !activeLoops.has(id);
    try {
      await api.setCueActive(id, on);  // library flag; then every unit showing this track reloads its detail (this one included)
      window.dispatchEvent(new CustomEvent(ACTIVE_EVT, { detail: asset }));
      flash(on ? "ACTIVE LOOP ON" : "ACTIVE LOOP OFF");
    } catch (e) { fail(e); }
  };
  useActiveLoopArm(d, cues.filter((c) => activeLoops.has(c.id) && c.loop_end_frame != null).map((c) => ({ start: c.frame, end: c.loop_end_frame! })), T);
  const autoLoop = (beatsN: number) => {
    if (!d) return;
    if (d.loop_active && Math.abs(loopBeats - beatsN) < 0.01) { T({ action: "loop_exit" }); return; }
    T({ action: "loop", beats: beatsN });
  };
  // AUTO LOOP encoder: turn = loop size (doubles/halves an active loop); SHIFT + turn = move the active loop.
  const turnAuto = (x: number) => {
    const k = Math.max(0, Math.min(SIZES.length - 1, Math.round(x)));
    const step = k - auto;
    if (!step) return;
    if (sh() && d?.loop_active && loopLen) {
      const a = d.loop_start_s * sr + step * fpb;
      if (a >= 0 && a + loopLen < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + loopLen });
      flash(step > 0 ? "▶" : "◀");
      return;
    }
    setAuto(k);
    flash(beatsTxt(SIZES[k]));
    if (d?.loop_active && loopLen) {
      const a = d.loop_start_s * sr, len = loopLen * Math.pow(2, step);
      if (len > sr * 0.005 && a + len < d.duration_s * sr) T({ action: "loop_set", start: a, end: a + len });
    }
  };
  // Loop edit with the platter (after LOOP IN / LOOP OUT on an active loop): a quarter turn = one beat.
  const editDrag = useRef<{ a: number; s: number; e: number; sent: number } | null>(null);
  const editRef = useRef<SVGCircleElement>(null);
  const angle = (ev: React.PointerEvent) => { const b = editRef.current!.getBoundingClientRect(); return (Math.atan2(ev.clientY - (b.top + b.height / 2), ev.clientX - (b.left + b.width / 2)) * 180) / Math.PI; };
  const applyEdit = (s: number, e: number) => { if (e > s + 16 && s >= 0) T({ action: "loop_set", start: s, end: e }); };
  const nudgeEdit = (frames: number) => {
    if (!d || !loopLen) return;
    const s = d.loop_start_s * sr, e = d.loop_end_s * sr;
    applyEdit(edit === "in" ? s + frames : s, edit === "out" ? e + frames : e);
  };

  // ---- pads ----
  const setMode = (m: Mode) => {
    if (mode === "sliceloop" && m !== "sliceloop") T({ action: "loop_exit" });
    if (m === "sliceloop" && d?.grid_valid && beats.length) {
      const ps = Math.floor(beatIdx(pos) / 8) * 8;
      setPhrase(ps);
      T({ action: "loop_set", start: beatAt(ps), end: beatAt(ps + 8) });
    }
    setModeRaw(m); setBank(0); setArm(false); setPendIn(null);
  };
  const padSize = (i: number) => PADSIZES[i] * Math.pow(2, bank);
  const rollSize = (i: number) => ROLLS[i] * Math.pow(2, bank);
  const curIdx = beats.length ? beatIdx(pos) : 0;
  const ps = mode === "sliceloop" && phrase != null ? phrase : Math.floor(curIdx / 8) * 8;
  const playingSlice = d?.grid_valid && beats.length && curIdx >= ps && curIdx < ps + 8 ? curIdx - ps : null;
  // Hot cue: with SLIP on during playback the jump is held and playback returns to the slip playhead on release.
  const hotPad = async (i: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (del) { if (c) { await api.deleteCue(c.id); reload(); } used(); }
      else if (c) {
        if (d.slip && d.playing) { slipHot.current = true; T({ action: "slip_jump", frame: c.frame, hold: true }); } else T({ action: "seek", frame: c.frame });
      }
      else { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); }
    } catch (e) { fail(e); }
  };
  const hotUp = () => { if (slipHot.current) { slipHot.current = false; T({ action: "slip_jump", frame: 0, hold: false }); } };
  const loopPad = async (i: number, del: boolean) => {
    if (!d) return;
    const s = mySaved[i];
    if (del) { if (s) await api.deleteCue(s.id).then(reload).catch(fail); if (pendIn?.pad === i) setPendIn(null); used(); return; }
    if (arm) { if (s) toggleActive(s.id); setArm(false); return; }
    if (s) {
      if (activeIs(s)) T({ action: "loop_exit" });
      else { T({ action: "loop_set", start: s.start, end: s.end }); T({ action: "seek", frame: s.start }); }
      return;
    }
    if (d.loop_active && loopLen) { saveLoop(d.loop_start_s * sr, d.loop_end_s * sr); return; }
    if (pendIn?.pad === i) {
      const end = snap(pos);
      if (end > pendIn.start + 16) { saveLoop(pendIn.start, end); T({ action: "loop_set", start: pendIn.start, end }); }
      setPendIn(null);
      return;
    }
    setPendIn({ pad: i, start: snap(pos) });
  };
  const rollDown = (i: number) => {
    if (!has || !d) return;
    owns.current.roll = !d.slip;
    if (!d.slip) T({ action: "slip", on: true });
    T({ action: "loop", beats: rollSize(i) });
    setRoll(i);
  };
  const rollUp = () => {
    if (roll == null) return;
    T({ action: "loop_exit" });
    if (owns.current.roll) T({ action: "slip", on: false });
    owns.current.roll = false;
    setRoll(null);
  };
  const sliceDown = (i: number) => {
    if (!has || !d || !beats.length) return;
    owns.current.slice = !d.slip;
    if (!d.slip) T({ action: "slip", on: true });
    const a = beatAt(ps + i), len = (beatAt(ps + i + 1) - a) * sliceRep;
    T({ action: "loop_set", start: a, end: a + len });
    setSlice(i);
  };
  const sliceUp = () => {
    if (slice == null || !d) return;
    if (mode === "sliceloop" && phrase != null) {
      // resume where the looping phrase would have been
      const a = beatAt(phrase), L = beatAt(phrase + 8) - a;
      const sp = (d.slip_active ? d.slip_position_s : d.position_s) * sr;
      const p = a + ((((sp - a) % L) + L) % L);
      T({ action: "slip", on: false });
      T({ action: "loop_set", start: a, end: a + L });
      T({ action: "seek", frame: p });
      if (!owns.current.slice) T({ action: "slip", on: true });
    } else {
      T({ action: "loop_exit" });
      if (owns.current.slice) T({ action: "slip", on: false });
    }
    owns.current.slice = false;
    setSlice(null);
  };

  // ---- transport helpers ----
  const censorDown = () => {
    if (!has || !d) return;
    if (sh()) { T({ action: "reverse", on: !d.reverse }); used(); return; }
    if (d.reverse) { T({ action: "reverse", on: false }); return; } // "To return to normal playback, press Censor/Reverse."
    owns.current.censor = !d.slip;
    if (!d.slip) T({ action: "slip", on: true });
    T({ action: "reverse", on: true });
    setCensor(true);
  };
  const censorUp = () => {
    if (!censor) return;
    T({ action: "reverse", on: false });
    if (owns.current.censor) T({ action: "slip", on: false });
    owns.current.censor = false;
    setCensor(false);
  };
  const searchDown = (dir: 1 | -1) => { search.current = true; T({ action: "scratch", touch: true, speed: 4 * dir }); used(); };
  const searchUp = () => { if (search.current) { search.current = false; T({ action: "scratch", touch: false, speed: 0 }); } };
  // TRACK SKIP: previous/next track of the Library order; |◀◀ in the middle of a paused track returns to its start.
  const skip = async (dir: 1 | -1) => {
    try {
      if (dir < 0 && d?.has_track && !d.playing && d.position_s > 0.5) { T({ action: "seek", frame: 0 }); return; }
      const list = await api.listTracks("");
      const ids = (list ?? []).filter((t) => !t.stem_of).map((t) => t.id);
      if (!ids.length) { notify?.("The Library is empty", "warn"); return; }
      const at0 = d?.asset_id ? ids.indexOf(d.asset_id) : -1;
      const k = at0 < 0 ? (dir > 0 ? 0 : ids.length - 1) : at0 + dir;
      if (k < 0 || k >= ids.length) { if (dir < 0) T({ action: "seek", frame: 0 }); return; }
      await api.loadDeck(dn, ids[k]);
    } catch (e) { fail(e); }
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const cueSkip = useRef(false);
  const zeroLit = Math.abs(pitch) < 0.005;
  // Platter angle: 33⅓ rpm = 200°/s of track time. With the motor on (or when the hand moves a paused record) it follows
  // the playhead; with the motor off during playback the platter stands still while the audio plays on.
  const posAng = (d?.position_s ?? 0) * 200;
  const plat = useRef({ last: posAng, off: 0, dn });
  if (plat.current.dn !== dn) plat.current = { last: posAng, off: 0, dn };
  if (!motor && d?.playing) plat.current.off += posAng - plat.current.last;
  plat.current.last = posAng;
  const rot = (((posAng - plat.current.off) % 360) + 360) % 360;
  // Motor start-up (vinyl_start): Normal platter start follows the motor's spin-up, which TORQUE ADJUST sets (model
  // values: HIGH 0.2 s, NORMAL 0.45 s — the guide gives no times); Instant start or MOTOR off = no spin-up.
  const startTime = motor && platterStart === "normal" ? (torque === "high" ? 0.2 : 0.45) : 0;
  useEffect(() => { api.setControl("vinyl_start", dn, startTime).catch(() => { /* host without the control */ }); }, [dn, startTime]);
  const beatNo = d?.grid_valid ? ((Math.floor(d.beat) % 4) + 4) % 4 : null;
  const barsLeft = d?.grid_valid && d.bpm ? Math.ceil((((d.duration_s - d.position_s) * d.bpm) / 60 / 4)) : null;
  const bpmNow = d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—";
  const loopTxt = d?.loop_active && loopBeats ? beatsTxt(Math.round(loopBeats * 32) / 32) : null;
  const vselHold = useRef<number | null>(null);
  const taps = useRef<number[]>([]);
  const grid = (op: GridOp) => { if (d?.asset_id && g?.id) api.correctGrid(d.asset_id, g.id, op).then(reload).catch(fail); };

  // Rectangular rubber key in the reference finish.
  const key = (x: number, y: number, w: number, h: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x},${y}`} x={x} y={y} w={w} h={h} rx={1.3} label={label} size={2.4} fill="url(#sc6m-key)" ring="#060607" ringWidth={0.5} textColor="#d8d8da" color="#4a4a4e" litText="#ffffff" {...extra} />;
  // Round rubber key.
  const rk = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={2.3} fill="url(#sc6m-rkey)" ring="#060607" ringWidth={0.6} textColor="#e2e2e4" color="#4a4a4e" litText="#ffffff" {...extra} />;
  const modeKey = (x: number, l: string, on: boolean, onClick: () => void, extra: Record<string, any> = {}) =>
    key(x, 415, 22.4, 10, l, { size: 2.5, aria: `${l} pad mode`, lit: on, color: "#2e3140", litText: "#8fd0ff", textColor: "#cfcfd1", onClick, ...extra });
  const scrBtn = (label: ReactNode, onClick: () => void, aria: string, extra: React.CSSProperties = {}) =>
    <button type="button" onClick={onClick} aria-label={aria} style={{ ...sbtn, border: "0.3px solid #4a4e53", borderRadius: 0.8, padding: "1px 2px", background: "#1b1e22", ...extra }}>{label}</button>;

  // Pad behaviour for the current mode.
  const pad = (i: number): { p: Record<string, any>; led: string; on: boolean; blink?: boolean; dim: number } => {
    switch (mode) {
      case "hotcue": {
        const c = hot[i];
        return { led: PAD[i], on: !!c, dim: 0.4, p: { aria: c ? `Hot cue ${i + 1} (SHIFT: clear)` : `Set hot cue ${i + 1}`, disabled: !has, onDown: () => hotPad(i, sh({ shiftKey: shiftKey.current })), onUp: hotUp } };
      }
      case "mloop": {
        const s = mySaved[i];
        return { led: "#3a7bf0", on: !!s, blink: pendIn?.pad === i || (arm && !!s), dim: 0.35,
          p: { aria: s ? `Saved loop ${i + 1}${s.active ? " (active)" : ""} (SHIFT: delete)` : `Save loop ${i + 1}`, disabled: !has,
            title: "Manual loop pad: press to set loop in, again for loop out (or press while a loop plays to save it). Saved loops are stored with the track (pads list them in track order).",
            onClick: (e: React.MouseEvent) => loopPad(i, sh(e)) } };
      }
      case "aloop": {
        const k = padSize(i);
        return { led: "#3a7bf0", on: !!d?.loop_active && Math.abs(loopBeats - k) < 0.01, dim: 0.45, p: { aria: `Auto loop ${beatsTxt(k)} beats`, disabled: !d?.grid_valid, onClick: () => autoLoop(k) } };
      }
      case "roll": {
        const k = rollSize(i), trip = i % 2 === 1 && i < 6;
        return { led: trip ? "#a050f0" : "#3a7bf0", on: roll === i, dim: 0.45, p: { aria: `Roll ${rollTxt(k, i)} beats (hold)`, disabled: !d?.grid_valid, onDown: () => rollDown(i), onUp: rollUp } };
      }
      case "slicer": case "sliceloop":
        return { led: mode === "slicer" ? "#22d47a" : "#1fd3cf", on: slice === i || playingSlice === i, dim: 0.3,
          p: { aria: `Slice ${i + 1} (hold)`, disabled: !d?.grid_valid || !beats.length, onDown: () => sliceDown(i), onUp: sliceUp } };
      default:
        return { led: "#f7862a", on: false, dim: 0.2, p: { aria: `Sample ${i + 1}`, ...dead("sampler — SUBMOTIF has no sample player") } };
    }
  };
  const stripText = (i: number) => mode === "hotcue" ? (hot[i]?.label ?? `Cue ${i + 1}`)
    : mode === "mloop" ? `Loop ${i + 1}`
    : mode === "aloop" ? `${beatsTxt(padSize(i))}`
    : mode === "roll" ? `${rollTxt(rollSize(i), i)}`
    : mode === "sampler" ? "—" : `Slice ${i + 1}`;
  const stripCol = (i: number) => mode === "hotcue" ? (hot[i] ? PAD[i] : "#2c3034") : mode === "mloop" ? (mySaved[i] ? "#3a7bf0" : "#2c3034") : pad(i).led;

  const keyPage = (
    <div style={{ display: "flex", alignItems: "center", gap: 2.4, height: 12, background: "#16181b", padding: "0 2px", borderRadius: 0.6, fontSize: 4 }}>
      {scrBtn(masterKey ? `${masterKey}` : "—", () => syncSemis != null && setKey(syncSemis), "Key sync to the sync lead deck", { minWidth: 12, opacity: syncSemis == null ? 0.4 : 1 })}
      {scrBtn("−", () => setKey(ks - 1), "Key down one semitone", { width: 8 })}
      <span style={{ minWidth: 18, textAlign: "center", color: "#f59a2a" }}>{keyNow ?? "—"}<small style={{ display: "block", fontSize: 2.6, color: "#c3c6ca" }}>{ks > 0 ? `+${ks}` : ks}</small></span>
      {scrBtn("+", () => setKey(ks + 1), "Key up one semitone", { width: 8 })}
      {scrBtn(camelot ?? "—", () => setKey(0), "Original key", { minWidth: 12 })}
      <span style={{ flex: 1 }} />
      {scrBtn("DONE", () => setPage("perf"), "Done")}
    </div>
  );
  const gridPage = (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.4, minHeight: 12, background: "#16181b", padding: "1px 2px", borderRadius: 0.6, fontSize: 3 }}>
      <b style={{ fontSize: 3.2, marginRight: 1 }}>BEAT GRID EDIT</b>
      {scrBtn("DOWNBEAT ◀", () => grid({ op: "shift", frames: -Math.round(fpb) }), "Downbeat left")}
      {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(fpb) }), "Downbeat right")}
      {scrBtn("SHIFT ◀", () => grid({ op: "shift", frames: -Math.round(sr * 0.005) }), "Shift grid left")}
      {scrBtn("▶", () => grid({ op: "shift", frames: Math.round(sr * 0.005) }), "Shift grid right")}
      {scrBtn("ANCHOR", () => { if (beats.length) grid({ op: "shift", frames: Math.round(pos - beatAt(beatIdx(pos + fpb / 2))) }); }, "Insert anchor at the playhead")}
      {scrBtn("BPM −", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm - 0.05) * 100) / 100 }), "Decrease BPM")}
      <span style={{ fontSize: 3.6 }}>{g?.bpm ? g.bpm.toFixed(2) : "—"}</span>
      {scrBtn("BPM +", () => g?.bpm && grid({ op: "set_bpm", bpm: Math.round((g.bpm + 0.05) * 100) / 100 }), "Increase BPM")}
      {scrBtn("/2", () => grid({ op: "halve" }), "Halve BPM")}
      {scrBtn("2X", () => grid({ op: "double" }), "Double BPM")}
      {scrBtn("TAP", () => {
        const now = performance.now(); taps.current = [...taps.current.filter((t) => now - t < 3000), now];
        if (taps.current.length >= 4) { const iv = (taps.current[taps.current.length - 1] - taps.current[0]) / (taps.current.length - 1); grid({ op: "set_bpm", bpm: Math.round((60000 / iv) * 100) / 100 }); }
      }, "Tap tempo")}
      {scrBtn(g?.status === "confirmed" ? "🔒 LOCKED" : "LOCK", () => grid({ op: "confirm" }), "Lock beat grid")}
      {scrBtn("✕", () => setPage("perf"), "Close beat grid edit")}
    </div>
  );
  const ccPage = (
    <div style={{ display: "flex", alignItems: "center", gap: 2, height: 12, background: "#16181b", padding: "0 2px", borderRadius: 0.6, fontSize: 3.2 }}>
      <b style={{ fontSize: 3.2 }}>CONTROL CENTER</b>
      {scrBtn(`QUANTIZE ${quantize ? "ON" : "OFF"}`, () => setQuantize((q) => !q), "Quantize", { background: quantize ? "#14532d" : "#1b1e22" })}
      {scrBtn("BEAT GRID EDIT", () => setPage("grid"), "Beat grid edit")}
      {scrBtn("KEY", () => d?.keylock ? setPage("key") : notify?.("Turn on KEY LOCK to change the key", "warn"), "Key change")}
      {scrBtn("SOURCE", () => go?.("library"), "Source (Library)")}
      {scrBtn(`PLATTER START ${platterStart === "normal" ? "NORMAL" : "INSTANT"}`, () => setPlatterStart((p) => (p === "normal" ? "instant" : "normal")), "Motorized platter start (normal / instant)")}
      <span style={{ flex: 1 }} />
      {scrBtn("✕", () => setPage("perf"), "Close control center")}
    </div>
  );

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(dn, id).catch(fail); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />

        {/* screen-module controls (left) */}
        {rk(21, 32, 6.2, "⏏", { size: 4, aria: "Media eject (unload the track)", disabled: !has, onClick: eject,
          title: "MEDIA EJECT: eject the medium the track came from, i.e. unload this deck (the Library stands in for USB/SD); not while the track plays" })}
        {rk(21, 65.5, 6.2, "VIEW", { size: 2.2, aria: "View (Library view)", title: "VIEW: switch to Library view (Engine Lighting / Profile menus: device menus not in SUBMOTIF)", onClick: () => go?.("library") })}
        {key(11.8, 86.4, 21.6, 13.1, "SOURCE", { size: 2.6, textColor: GREEN, aria: "Source (Library)", title: "SOURCE: the SUBMOTIF Library (USB/SD/network sources are hardware SUBMOTIF does not have)", onClick: () => go?.("library") })}
        {key(11.8, 114.5, 21.6, 13.1, "SHORTCUTS", { size: 2.4, textColor: GREEN, aria: "Shortcuts (Control Center)", lit: page === "cc", color: "#1d2a22", litText: GREEN, onClick: () => setPage((p) => (p === "cc" ? "perf" : "cc")) })}
        {rk(21, 149.3, 6.2, "LAYER", { size: 2.1, textColor: BLUE, aria: `Layer (${layerB ? "B" : "A"}: deck ${dn + 1})`, lit: layerB, color: "#1e2650", litText: BLUE,
          title: `LAYER: A = deck ${n + 1}, B = deck ${((n + 2) % 4) + 1}`, ...(decks ? { onClick: () => { setLayerB((b) => !b); flash(layerB ? "A" : "B"); } } : dead("layer B needs the four-deck state")) })}
        {/* media bays on the front edge */}
        <rect x={122} y={455.6} width={20} height={2.6} fill="transparent"><title>{NA("SD card slot — tracks come from the Library")}</title></rect>
        <rect x={177} y={455.6} width={20} height={2.6} fill="transparent"><title>{NA("USB slot — tracks come from the Library")}</title></rect>

        {/* touch screen (performance view) */}
        <SScreen x={51.2} y={24.2} w={219.1} h={136.6}>
          <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", fontSize: 3.4, color: "#e8eaec", background: "#050505", boxSizing: "border-box", padding: "1px 1.6px", gap: 1.2 }}>
            {/* temporary value pop-up (the SC6000M has no platter display: sizes etc. show on the touchscreen) */}
            {msg && <div role="status" style={{ position: "absolute", left: "50%", top: 52, transform: "translateX(-50%)", zIndex: 2, background: "rgba(0,0,0,0.82)", border: "0.4px solid #5a5e63", borderRadius: 1.2, padding: "1.6px 4px", fontSize: 7, fontWeight: 700, color: "#fff", pointerEvents: "none", whiteSpace: "nowrap" }}>{msg}</div>}
            {/* toolbar */}
            <div style={{ display: "flex", alignItems: "center", gap: 4, height: 6.4, color: "#c3c6ca", fontSize: 3.2 }}>
              <button type="button" onClick={() => go?.("library")} aria-label="Browse library" style={sbtn}>▮ Browse</button>
              <button type="button" onClick={() => go?.("library")} aria-label="Search library" style={sbtn}>⌕ Search</button>
              <span style={{ flex: 1, display: "flex", justifyContent: "center" }}><i style={{ width: 12, height: 0.8, background: "#3a3d41", borderRadius: 0.4 }} /></span>
              <span style={{ fontSize: 2.8, color: "#8fd0ff" }}>{MODE_NAME[mode]}</span>
              <button type="button" onClick={() => setQuantize((q) => !q)} aria-label="Quantize" aria-pressed={quantize}
                style={{ ...sbtn, padding: "0 1.4px", borderRadius: 0.6, background: quantize ? "#22c55e" : "#2a2d31", color: quantize ? "#000" : "#c3c6ca", fontWeight: 700 }}>QUANTIZE</button>
            </div>
            {/* deck header, or the key / grid / control-center pages */}
            {page === "key" ? keyPage : page === "grid" ? gridPage : page === "cc" ? ccPage : (
              <div style={{ display: "flex", alignItems: "center", gap: 2.4, height: 12, background: "#16181b", padding: "0 1.6px", borderRadius: 0.6 }}>
                <span title={`Layer ${layerB ? "B" : "A"} — deck ${dn + 1}`} style={{ width: 9, height: 8.4, border: `0.5px solid ${color}`, color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 4.4, fontWeight: 600, boxSizing: "border-box" }}>{n + 1}{layerB ? "B" : "A"}</span>
                <span style={{ fontSize: 4.6, color: "#c3c6ca" }}>♫</span>
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1, lineHeight: 1.15 }}>
                  <b style={{ fontSize: 4.4, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d?.title ?? "No track loaded"}</b>
                  <span style={{ fontSize: 3.4, color: "#9aa0a6", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{has ? detail?.summary?.artist ?? "" : "Drag a track here or load one from the Library"}</span>
                </div>
                <span style={{ fontSize: 4.6 }}>{d?.bpm ? Math.round(d.bpm) : ""}</span>
                <button type="button" aria-label={`Key ${keyNow ?? "unknown"} (tap to change; needs key lock)`} title={d?.keylock ? "Tap to change the key" : "Turn on KEY LOCK to change the key"}
                  onClick={() => (d?.keylock ? setPage("key") : notify?.("Turn on KEY LOCK to change the key", "warn"))}
                  style={{ ...sbtn, fontSize: 4.6, color: ks ? "#ffd166" : "#f59a2a", textDecoration: "underline" }}>{keyNow ?? "—"}{ks ? <small style={{ fontSize: 2.8 }}>{ks > 0 ? ` +${ks}` : ` ${ks}`}</small> : null}</button>
              </div>
            )}
            {/* info row: loop size, bars, remaining time, sync, BPM, pitch */}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 17, padding: "0 1px" }}>
              <span style={{ fontSize: 4, color: "#c3c6ca", alignSelf: "center", marginTop: 6 }} title="Auto loop size">⟲ {beatsTxt(SIZES[auto])}</span>
              <span style={{ flex: 1 }} />
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", lineHeight: 1 }}>
                <span style={{ display: "flex", gap: 0.8, alignItems: "center", fontSize: 2.6, color: "#22c55e" }}>
                  {[0, 1, 2, 3].map((b) => <i key={b} style={{ width: 4.6, height: 2, background: beatNo === b ? (b === 0 ? "#22c55e" : "#f4f6f8") : "#2c3034" }} />)}
                  <span style={{ marginLeft: 1 }}>{barsLeft != null ? `${barsLeft} BARS` : ""}</span>
                </span>
                <span style={{ fontSize: 9.4, fontWeight: 300, marginTop: 0.6 }}>{has ? `-${rem((d?.duration_s ?? 0) - (d?.position_s ?? 0))}` : "--:--.-"}</span>
              </div>
              <button type="button" onClick={() => has && T({ action: "master" })} aria-label="Sync lead" title={d?.is_master ? "Sync lead" : "Tap to make this the sync lead"}
                style={{ ...sbtn, width: 6, height: 6, borderRadius: "50%", border: `0.6px solid ${d?.sync || d?.is_master ? "#22c55e" : "#5a5e63"}`, color: d?.sync || d?.is_master ? "#22c55e" : "#5a5e63", fontSize: 3.2, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 2 }}>{d?.is_master ? "★" : "⟳"}</button>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", lineHeight: 1, minWidth: 30 }}>
                <span style={{ fontSize: 9.4, fontWeight: 300 }}>{bpmNow}</span>
                <span style={{ fontSize: 3.4, color: "#c3c6ca", marginTop: 0.6 }}>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}%`}<span style={{ marginLeft: 3 }}>±{range}</span>{d?.keylock && <b style={{ marginLeft: 2, color: "#22c55e" }}>♪</b>}</span>
              </div>
            </div>
            {/* flags */}
            <div style={{ display: "flex", gap: 1.6, height: 3.4, fontSize: 2.6, fontWeight: 700 }}>
              {d?.is_master && <span style={{ ...flag, background: "#3a5ad8" }}>SYNC LEAD</span>}
              {d?.slip && <span style={{ ...flag, background: d.slip_active ? "#f0465a" : "#5a2028" }}>SLIP</span>}
              {d?.reverse && <span style={{ ...flag, background: "#f7862a" }}>{censor ? "CENSOR" : "REVERSE"}</span>}
              {d?.loop_active && <span style={{ ...flag, background: "#22c55e", color: "#000" }}>LOOP {loopTxt}</span>}
              {edit && <span style={{ ...flag, background: "#f2d22a", color: "#000" }}>EDIT LOOP {edit.toUpperCase()} — TURN THE PLATTER</span>}
              {loopIn != null && !d?.loop_active && <span style={{ ...flag, background: "#2a2d31" }}>LOOP IN SET</span>}
              {shift && <span style={{ ...flag, background: "#d6d6d8", color: "#000" }}>SHIFT</span>}
              {!motor && <span style={{ ...flag, background: "#2a2d31" }}>MOTOR OFF</span>}
              <span style={{ flex: 1 }} />
              <span style={{ ...flag, background: "#2a2d31" }}>BEAT JUMP {beatsTxt(jump)}</span>
            </div>
            <div style={{ position: "relative" }}>
              <Waveform label={`Deck ${dn + 1} waveform`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={56} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
                cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
              {detail?.waveform && <LoopBands top view={[pos - fpb * zoom, pos + fpb * zoom]} run={loopRun} stripes={activeStripes} />}
            </div>
            {/* pad strip: hot cues, saved loops, loop/roll sizes, slices */}
            <div style={{ display: "flex", gap: 1, height: 4.8, fontSize: 2.6, color: "#c3c6ca" }}>
              {Array.from({ length: 8 }, (_, i) => (
                <span key={i} style={{ flex: 1, textAlign: "center", borderBottom: `0.6px solid ${stripCol(i)}`, lineHeight: "4px", whiteSpace: "nowrap", overflow: "hidden" }}>{stripText(i)}</span>
              ))}
            </div>
            <div style={{ position: "relative" }}>
              <Waveform label={`Deck ${dn + 1} overview`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={15} resolution={4}
                frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => T({ action: "seek", frame: f })} />
              {detail?.waveform && <LoopBands top={false} view={[0, totalFrames]} run={loopRun} stripes={[]} />}
            </div>
          </div>
        </SScreen>

        {/* screen-module controls (right): BACK, FWD, SELECT/ZOOM */}
        {key(287.5, 65.6, 10, 15, "", { aria: "Back (Library view)", onClick: () => (page !== "perf" ? setPage("perf") : go?.("library")) })}
        {key(299, 65.6, 10, 15, "", { aria: "Forward (Library view)", onClick: () => go?.("library") })}
        <circle cx={299.8} cy={96.9} r={12.4} fill="#0d0d0e" stroke="#2a2a2c" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <circle cx={299.8} cy={96.9} r={10.8} fill="none" stroke="#e8e8ea" strokeWidth={2.2} style={{ pointerEvents: "none" }} />
        <SKnob x={299.8} y={96.9} r={9.4} aria="Select / zoom (waveform zoom)" value={zoom} min={2} max={32} def={8} onChange={(x) => setZoom(Math.round(x))}
          format={(x) => `zoom ${Math.round(x)} beats`} skirt="#1a1a1c" ring="#0a0a0b" tick="none" face="url(#sc6m-knob)" capFill="url(#sc6m-cap)" capScale={1.05} pointer="#d0d0d2" />
        <Knurl cx={299.8} cy={96.9} r0={7} r1={9.1} />
        {rk(299.8, 96.9, 4.6, "", { aria: "Select / zoom push (hold: beat grid edit)", fill: "url(#sc6m-cap)", ring: "#1a1a1c", disabled: !has, lit: page === "grid", color: "#3a3a4a",
          title: "Press and hold for beat grid edit (in Library view the knob loads tracks: use the Library)",
          onDown: () => { vselHold.current = window.setTimeout(() => { vselHold.current = null; setPage("grid"); }, 600); },
          onUp: () => { if (vselHold.current) { window.clearTimeout(vselHold.current); vselHold.current = null; if (page === "grid") setPage("perf"); } } })}

        {/* AUTO LOOP encoder (turn: size / SHIFT: loop move) with push (loop on/off) */}
        <circle cx={27.9} cy={208.4} r={11.3} fill="none" stroke="#e8e8ea" strokeWidth={2} style={{ pointerEvents: "none" }} />
        <SKnob x={27.9} y={208.4} r={10} aria="Auto loop size (SHIFT: loop move)" value={auto} min={0} max={SIZES.length - 1} def={SIZES.indexOf(16)} onChange={turnAuto}
          format={(x) => `${beatsTxt(SIZES[Math.round(x)])} beats`} skirt="#121214" ring="#0a0a0b" tick="none" face="url(#sc6m-knob)" capFill="url(#sc6m-cap)" capScale={1.05} pointer="none" />
        <Knurl cx={27.9} cy={208.4} r0={7.4} r1={9.7} />
        {rk(27.9, 208.4, 5.4, "", { aria: "Auto loop on/off", fill: "url(#sc6m-cap)", ring: "#1a1a1c", disabled: !d?.grid_valid, lit: d?.loop_active, color: "#3a4a3a",
          onClick: () => { if (d?.loop_active) T({ action: "loop_exit" }); else { T({ action: "loop", beats: SIZES[auto] }); flash(beatsTxt(SIZES[auto])); } } })}
        {key(13, 233, 12.5, 10, "IN", { aria: edit === "in" ? "Loop in (commit edit)" : "Loop in", disabled: !has, lit: (loopIn != null && !d?.loop_active) || edit === "in", blink: edit === "in", color: "#3a3d4a",
          onClick: () => { if (edit === "in") setEdit(null); else if (d?.loop_active && loopLen) setEdit("in"); else setLoopIn(snap(pos)); } })}
        {key(29, 233, 12.5, 10, "OUT", { aria: edit === "out" ? "Loop out (commit edit)" : "Loop out", disabled: !has || (loopIn == null && !d?.loop_active), lit: d?.loop_active || edit === "out", blink: edit === "out", color: "#3a3d4a", onClick: () => {
          if (!d) return;
          if (edit === "out") { setEdit(null); return; }
          if (loopIn != null) { const end = snap(pos); if (end > loopIn + 16) T({ action: "loop_set", start: loopIn, end }); setLoopIn(null); return; }
          if (d.loop_active && loopLen) setEdit("out");
        } })}

        {key(16, 273.7, 22, 13.5, "CENSOR", { size: 2.5, textColor: GREEN, aria: "Censor (hold; SHIFT: reverse)", disabled: !has, lit: censor || d?.reverse, blink: !!d?.reverse && !censor, color: "#1d4a30", litText: "#9cffc6", onDown: censorDown, onUp: censorUp })}

        {/* TRACK SKIP and BEAT JUMP pairs */}
        {rk(19.6, 328.8, 7, "|◀◀", { size: 3.2, textColor: "#ffffff", aria: "Previous track (SHIFT: search back)",
          onDown: () => (sh() ? (has && searchDown(-1)) : skip(-1)), onUp: searchUp })}
        {rk(37.4, 328.8, 7, "▶▶|", { size: 3.2, textColor: "#ffffff", aria: "Next track (SHIFT: search forward)",
          onDown: () => (sh() ? (has && searchDown(1)) : skip(1)), onUp: searchUp })}
        {rk(19.6, 360.8, 7, "↶", { size: 5, textColor: "#ffffff", aria: `Beat jump back ${beatsTxt(jump)} (SHIFT: smaller jump)`, disabled: !d?.grid_valid && !shift,
          onClick: () => { if (sh()) { const j = JUMPS[Math.max(0, JUMPS.indexOf(jump) - 1)]; setJump(j); flash(beatsTxt(j)); used(); } else T({ action: "beat_jump", beats: -jump }); } })}
        {rk(37.4, 360.8, 7, "↷", { size: 5, textColor: "#ffffff", aria: `Beat jump forward ${beatsTxt(jump)} (SHIFT: larger jump)`, disabled: !d?.grid_valid && !shift,
          onClick: () => { if (sh()) { const j = JUMPS[Math.min(JUMPS.length - 1, JUMPS.indexOf(jump) + 1)]; setJump(j); flash(beatsTxt(j)); used(); } else T({ action: "beat_jump", beats: jump }); } })}

        {/* CUE and PLAY/PAUSE with their LED frames */}
        {key(13, 389, 26.5, 21.5, "CUE", { size: 3.6, aria: "Cue (SHIFT: set cue)", disabled: !has, fill: "#29292b", color: "#3a3a3d",
          onDown: () => { if (sh()) { cueSkip.current = true; T({ action: "set_cue", frame: snap(pos) }); used(); } else T({ action: "cue_down" }); },
          onUp: () => { if (cueSkip.current) cueSkip.current = false; else T({ action: "cue_up" }); } })}
        <rect x={14.4} y={390.4} width={23.7} height={18.7} rx={0.8} fill="none" stroke={(atCue && !d?.playing) || (atCue && d?.playing) ? "#f2f2f2" : "#8a8a8c"} strokeWidth={0.55}
          style={{ pointerEvents: "none", animation: atCue && !d?.playing ? "hw-blink-flag 1s steps(2, start) infinite" : undefined }} />
        {key(13, 426, 26.5, 21.5, "▶/❚❚", { size: 3.6, textColor: GREEN, aria: d?.playing ? "Pause" : "Play (SHIFT: stutter from cue)", disabled: !has, fill: "#29292b", color: "#22392c", litText: "#a8ffcc",
          lit: d?.playing, onClick: (e: React.MouseEvent) => {
            if (!d) return;
            if (sh(e)) { T({ action: "seek", frame: d.cue_s * sr }); T({ action: "play", quantize: false }); used(); return; }
            T(d.playing ? { action: "pause" } : { action: "play", quantize });
          } })}
        <rect x={14.4} y={427.4} width={23.7} height={18.7} rx={0.8} fill="none" stroke={d?.playing ? "#2bf08a" : "#1d6a3e"} strokeWidth={0.6} filter={d?.playing ? "url(#sc6m-led)" : undefined}
          style={{ pointerEvents: "none", animation: has && !d?.playing ? "hw-blink-flag 1s steps(2, start) infinite" : undefined }} />

        {/* jog: SJog handles touch (platter top = scratch in VINYL, edge = bend); platter and display drawn above */}
        <g onPointerDown={() => has && setTouch(true)} onPointerUp={() => setTouch(false)} onPointerCancel={() => setTouch(false)}>
          <SJog cx={JX} cy={JY} r={108.5} innerR={18.6} n={dn} d={d} tr={tr} vinyl={motor || !d?.playing} sensitivity={torque === "high" ? 0.85 : 1} color={color} />
        </g>
        <Platter rot={rot} touch={touch} />
        {edit && (
          <circle ref={editRef} cx={JX} cy={JY} r={108.5} fill="transparent" role="slider" tabIndex={0} aria-label={`Loop ${edit} edit (turn the platter)`} aria-valuenow={Number(((edit === "in" ? d?.loop_start_s : d?.loop_end_s) ?? 0).toFixed(3))}
            style={{ cursor: "grab", touchAction: "none" }}
            onPointerDown={(e) => { if (!d) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } editDrag.current = { a: angle(e), s: d.loop_start_s * sr, e: d.loop_end_s * sr, sent: 0 }; }}
            onPointerMove={(e) => {
              const st = editDrag.current; if (!st) return;
              let da = angle(e) - st.a; if (da > 180) da -= 360; if (da < -180) da += 360;
              st.a += da; const df = (da / 90) * fpb;
              if (edit === "in") st.s += df; else st.e += df;
              const now = performance.now(); if (now - st.sent > 30) { st.sent = now; applyEdit(st.s, st.e); }
            }}
            onPointerUp={() => { const st = editDrag.current; if (st) applyEdit(st.s, st.e); editDrag.current = null; }}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { nudgeEdit((e.key === "ArrowRight" ? 1 : -1) * fpb / 16); e.preventDefault(); } if (e.key === "Enter") setEdit(null); }} />
        )}

        {/* WHEEL ADJUST, STOP TIME */}
        {/* TORQUE ADJUST: two-position rotary switch (NORMAL / HIGH) */}
        <circle cx={251.5} cy={198} r={6.4} fill="#121214" stroke="#0a0a0b" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
        {rk(251.5, 198, 5.4, "", { aria: `Torque adjust (${torque === "high" ? "high" : "normal"}; press to switch)`, fill: "url(#sc6m-knob)", ring: "#1a1a1c", lit: torque === "high", color: "#3a3a3d",
          title: "TORQUE ADJUST: HIGH = heavier, stronger \"modern\" feel; NORMAL = lighter \"classic\" feel (motor spin-up and platter feel)",
          onClick: () => { const t = torque === "high" ? "normal" : "high"; setTorque(t); flash(t === "high" ? "TORQUE HIGH" : "TORQUE NORMAL"); } })}
        <path d="M251.5 198V193.4" stroke="#e8e8ea" strokeWidth={1} strokeLinecap="round" transform={`rotate(${torque === "high" ? 22 : -22} 251.5 198)`} style={{ pointerEvents: "none" }} />
        <SKnob x={292.6} y={199} r={5.8} aria="Stop time (brake)" value={brake[dn] ?? 0} min={0} max={6} def={0} format={(x) => (x < 0.05 ? "instant" : `${x.toFixed(1)} s`)}
          onChange={(x) => { setBrake((b) => ({ ...b, [dn]: x })); api.setControl("vinyl_brake", dn, x).catch(fail); }}
          skirt="#141416" ring="#0a0a0b" tick="none" face="url(#sc6m-knob)" capFill="#2a2a2c" pointer="#e8e8ea" />

        {key(282.6, 218.4, 23.6, 13.8, "MOTOR", { size: 2.7, fill: "#1c1c1e", textColor: "#33405e", aria: "Motor (platter motor on/off)", lit: motor, color: "#1c1d22", litText: "#9cbcff",
          title: "MOTOR on: the platter turns and scratches like a turntable. Off: playing = platter bends the pitch, paused = platter scratches",
          onClick: () => { setMotor((m) => !m); flash(motor ? "MOTOR OFF" : "MOTOR ON"); } })}
        {key(280.5, 248.6, 13, 8.8, "SYNC", { size: 2.3, aria: "Sync (SHIFT: sync off)", disabled: !has, lit: d?.sync, color: "#1d4a30", litText: "#9cffc6",
          onClick: (e: React.MouseEvent) => { if (sh(e)) { T({ action: "sync", on: false }); used(); } else T({ action: "sync", on: !d?.sync }); } })}
        {key(297, 248.6, 13.5, 8.8, "MASTER", { size: 2.1, aria: "Master (sync lead)", disabled: !has, lit: d?.is_master, color: "#4a3208", litText: "#ffbe3a", onClick: () => T({ action: "master" }) })}
        {key(288.4, 274, 12.6, 9.2, "♪", { size: 4.2, textColor: "#5a8a6c", aria: "Key lock (SHIFT: reset key)", disabled: !has, lit: d?.keylock, blink: !!d?.keylock && ks !== 0, color: "#173a26", litText: GREEN,
          onClick: (e: React.MouseEvent) => { if (sh(e)) { setKey(0); used(); flash(camelot ?? "KEY"); } else T({ action: "keylock", on: !d?.keylock }); } })}

        {/* pitch fader */}
        <rect x={274} y={356.2} width={6} height={2.5} rx={0.4} fill={zeroLit ? "#f4f4f6" : "#141416"} stroke="#8c8c8f" strokeWidth={0.35} style={{ pointerEvents: "none" }} />
        <SFader x={293.7} y={307} w={2.6} h={101} aria={`Deck ${dn + 1} pitch`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
          onChange={has && (!d?.sync || d?.is_master) ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} capw={19.6} caph={22} tickSide="none"
          capFill="url(#sc6m-fcap)" capLine="#f2f2f4" slotFill="#020202" />
        <g style={{ pointerEvents: "none" }} transform={`translate(0 ${307 + ((Math.max(-range, Math.min(range, pitch)) + range) / (2 * range)) * 101})`}>
          {[-9.6, -8.2, -6.8, -5.4, -4, 4, 5.4, 6.8, 8.2, 9.6].map((y) => <path key={y} d={`M286.4 ${y}H303.6`} stroke="#0c0c0d" strokeWidth={0.55} />)}
        </g>
        {key(280, 435, 12, 11.2, "−", { size: 4.2, aria: `Pitch bend down (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
          onDown: () => { if (sh()) { const r = RANGES[Math.max(0, RANGES.indexOf(range) - 1)]; setRange(r); flash(`±${r}`); used(); } else T({ action: "nudge", amount: -0.03 }); },
          onUp: () => has && T({ action: "nudge", amount: 0 }) })}
        {key(295.5, 435, 12, 11.2, "+", { size: 4.2, aria: `Pitch bend up (SHIFT: range, now ±${range} %)`, disabled: !has && !shift,
          onDown: () => { if (sh()) { const r = RANGES[Math.min(RANGES.length - 1, RANGES.indexOf(range) + 1)]; setRange(r); flash(`±${r}`); used(); } else T({ action: "nudge", amount: 0.03 }); },
          onUp: () => has && T({ action: "nudge", amount: 0 }) })}

        {rk(253, 392.4, 4.8, "SLIP", { size: 2, aria: "Slip", disabled: !has, lit: d?.slip, blink: d?.slip_active, color: "#5a2028", litText: "#ffd0d6", onClick: () => T({ action: "slip", on: !d?.slip }) })}

        {/* SHIFT, pad modes, parameter */}
        {key(54, 415, 49.2, 10, "SHIFT", { size: 2.8, aria: "Shift (latching)", fill: "#1a1a1c", ring: "#d6d6d8", ringWidth: 0.5, lit: shift, color: "#d6d6d8", litText: "#111",
          title: "SHIFT (latching: press, then the shifted function; Shift on the keyboard also works)", onClick: () => setShift((s) => !s) })}
        {modeKey(108, "HOT CUE", mode === "hotcue", () => setMode("hotcue"))}
        {modeKey(135, "LOOP", mode === "mloop" || mode === "aloop", () => setMode(mode === "mloop" ? "aloop" : "mloop"), { aria: `Loop pad mode (${mode === "aloop" ? "auto" : "manual"})`, blink: mode === "aloop" })}
        {modeKey(162, "ROLL", mode === "roll" || mode === "sampler", () => { if (sh() || mode === "roll") { setMode("sampler"); used(); } else setMode("roll"); }, { aria: "Roll pad mode (again or SHIFT: sampler)", blink: mode === "sampler" })}
        {modeKey(189, "SLICER", mode === "slicer" || mode === "sliceloop", () => setMode(mode === "slicer" ? "sliceloop" : "slicer"), { aria: `Slicer pad mode${mode === "sliceloop" ? " (loop)" : ""}`, blink: mode === "sliceloop" })}
        {key(216, 415, 22.8, 10, "◀", { size: 3.2, ...(mode === "mloop" ? { aria: "Parameter left (then a saved-loop pad: active loop on/off)", lit: arm, color: "#4a4a20", onClick: () => setArm((a) => !a) }
          : mode === "aloop" || mode === "roll" ? { aria: "Parameter left (halve pad sizes)", disabled: bank <= -2, onClick: () => setBank((b) => b - 1) }
          : mode === "slicer" || mode === "sliceloop" ? { aria: `Parameter left (shorter slice repeat, now ${beatsTxt(sliceRep)})`, disabled: sliceRep <= 1 / 8, onClick: () => setSliceRep((r) => r / 2) }
          : { aria: "Parameter left", disabled: true, title: "PARAMETER ◀ has no function in this pad mode (user guide)" }) })}
        {key(243, 415, 22.8, 10, "▶", { size: 3.2, ...(mode === "aloop" || mode === "roll" ? { aria: "Parameter right (double pad sizes)", disabled: bank >= 2, onClick: () => setBank((b) => b + 1) }
          : mode === "slicer" || mode === "sliceloop" ? { aria: `Parameter right (longer slice repeat, now ${beatsTxt(sliceRep)})`, disabled: sliceRep >= 1, onClick: () => setSliceRep((r) => r * 2) }
          : { aria: "Parameter right", disabled: true, title: "PARAMETER ▶ has no function in this pad mode (user guide)" }) })}

        {/* performance pads */}
        {Array.from({ length: 8 }, (_, i) => {
          const x = 54 + i * 27;
          const { p, led, on, blink, dim } = pad(i);
          return (
            <g key={i}>
              <SPush x={x} y={431} w={22.4} h={17} rx={1.4} label="" fill="url(#sc6m-pad)" ring="#060607" ringWidth={0.6} color="#2c2c2f" lit={false} {...p} />
              <rect x={x + 3.6} y={433.4} width={15.2} height={1.2} rx={0.5} fill={led} opacity={on ? 1 : dim} filter={on ? "url(#sc6m-led)" : undefined}
                style={{ pointerEvents: "none", animation: blink ? "hw-blink-flag 0.8s steps(2, start) infinite" : undefined }} />
            </g>
          );
        })}
      </Unit>
    </div>
  );
}

const sbtn: React.CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer", lineHeight: 1 };
const flag: React.CSSProperties = { padding: "0.3px 1.4px", borderRadius: 0.6, color: "#fff", lineHeight: "2.8px" };
