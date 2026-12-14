// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) CDJ-3000X media player top panel.
// Geometry: measured from the official top-down render (329 mm body width, 466 mm overall depth including the raised
// 10.1" touch-screen module); colours sampled from the same render. No manufacturer logos are drawn. Enabled controls
// drive the engine; controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, fmtTime, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";

// Hot-cue colours as printed on the reference pads (A–H).
const PAD = ["#e5413c", "#26a7d5", "#97db30", "#e6c2db", "#27d325", "#e0a52a", "#2a5fe0", "#c3cf33"];
const RANGES = [6, 10, 16, 100]; // ±6 / ±10 / ±16 / WIDE (±100%)
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;

const W = 329, H = 466;
const JX = 164.5, JY = 329.5; // jog centre
const ORANGE = "#f5ac2a", BLUE = "#2552c4", RED = "#f03035", LEG = "#c9c9c9";

// Unit-specific paints (ids prefixed cdjx-).
const BG = `<defs>
<linearGradient id="cdjx-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#262628"/><stop offset=".5" stop-color="#202022"/><stop offset="1" stop-color="#1b1b1c"/></linearGradient>
<linearGradient id="cdjx-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#333335"/><stop offset="1" stop-color="#2b2b2d"/></linearGradient>
<linearGradient id="cdjx-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3b3b3d"/><stop offset="1" stop-color="#2c2c2e"/></linearGradient>
<linearGradient id="cdjx-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3c3e"/><stop offset="1" stop-color="#2c2c2e"/></linearGradient>
<linearGradient id="cdjx-podkey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4c"/><stop offset=".5" stop-color="#2e2e30"/><stop offset="1" stop-color="#202022"/></linearGradient>
<radialGradient id="cdjx-chrome" cx="50%" cy="50%" r="50%"><stop stop-color="#8d8d8d"/><stop offset=".55" stop-color="#5c5c5c"/><stop offset="1" stop-color="#2a2a2a"/></radialGradient>
<linearGradient id="cdjx-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2e2e2e"/><stop offset=".28" stop-color="#8e8e8e"/><stop offset=".5" stop-color="#3a3a3a"/><stop offset=".72" stop-color="#858585"/><stop offset="1" stop-color="#262626"/></linearGradient>
<radialGradient id="cdjx-dark" cx="40%" cy="35%" r="70%"><stop stop-color="#3a3c3d"/><stop offset="1" stop-color="#151617"/></radialGradient>
<radialGradient id="cdjx-platter" cx="50%" cy="50%" r="50%"><stop stop-color="#121212"/><stop offset=".25" stop-color="#0b0b0b"/><stop offset=".9" stop-color="#0d0d0d"/><stop offset="1" stop-color="#191919"/></radialGradient>
<linearGradient id="cdjx-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity="0"/><stop offset=".45" stop-color="#ffffff" stop-opacity="0"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".1"/><stop offset=".62" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
<linearGradient id="cdjx-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f2f2f2"/><stop offset=".35" stop-color="#9a9a9a"/><stop offset=".55" stop-color="#e9e9e9"/><stop offset=".8" stop-color="#ffffff"/><stop offset="1" stop-color="#8a8a8a"/></linearGradient>
<radialGradient id="cdjx-knurl" cx="50%" cy="50%" r="50%"><stop offset=".78" stop-color="#2a2a2a"/><stop offset=".88" stop-color="#3a3a3a"/><stop offset="1" stop-color="#2c2c2c"/></radialGradient>
<radialGradient id="cdjx-bump" cx="40%" cy="34%" r="70%"><stop stop-color="#646466"/><stop offset=".5" stop-color="#454547"/><stop offset=".9" stop-color="#303032"/><stop offset="1" stop-color="#29292a"/></radialGradient>
<linearGradient id="cdjx-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4a"/><stop offset=".3" stop-color="#2a2a2a"/><stop offset=".5" stop-color="#3c3c3c"/><stop offset=".7" stop-color="#232323"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="cdjx-blue" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2a5d93"/><stop offset=".5" stop-color="#3f86c8"/><stop offset="1" stop-color="#2a5d93"/></linearGradient>
<radialGradient id="cdjx-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff4fa8"/><stop offset=".55" stop-color="#c0207a"/><stop offset="1" stop-color="#3a0a2a"/></radialGradient>
</defs>`;

/** Static, non-interactive artwork of the panel (body, bezel, jog recess, printed legends and housings). */
function Panel() {
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* body, side edges and front lip */}
      <rect x={0} y={64.5} width={W} height={393} rx={3} fill="url(#cdjx-body)" stroke="#0a0a0a" strokeWidth={0.5} />
      <rect x={0.4} y={66} width={2.2} height={390} fill="#3c3c3e" opacity={0.7} />
      <rect x={326.4} y={66} width={2.2} height={390} fill="#303032" opacity={0.7} />
      <rect x={0} y={455.5} width={W} height={10.5} rx={1.5} fill="#161617" />
      <rect x={140} y={455.5} width={26} height={9} fill="#2c2c2e" />
      <path d={`M0 455.8H${W}`} stroke="#3a3a3c" strokeWidth={0.5} />
      <rect x={3.2} y={66.2} width={35.5} height={117} rx={1.5} fill="#232325" stroke="#141414" strokeWidth={0.6} />

      {/* jog recess */}
      <circle cx={JX} cy={JY} r={101} fill="#161617" stroke="#3a3a3c" strokeWidth={0.6} />
      <circle cx={JX} cy={JY} r={96.5} fill="#121213" stroke="#222" strokeWidth={0.5} />

      {/* screen module (raised) */}
      <rect x={40} y={1} width={245.5} height={184} rx={2.5} fill="#0d0d0e" />
      <rect x={42.5} y={0} width={240.5} height={10} rx={1.5} fill="#1f1f20" />
      <rect x={40.5} y={9} width={244.5} height={174.5} rx={2} fill="url(#cdjx-bezel)" stroke="#0b0b0b" strokeWidth={0.6} />
      <rect x={40.5} y={9} width={1.6} height={174} fill="#4a4a4c" opacity={0.6} />
      <rect x={49.6} y={29.5} width={229.8} height={149} rx={1} fill="#000" stroke="#1a1a1a" strokeWidth={0.6} />
      <path d={`M40.5 185H285.5`} stroke="#0a0a0a" strokeWidth={1} />

      {/* encoder pod (right of the screen) */}
      <rect x={286.5} y={65.6} width={33.5} height={15.4} rx={1.5} fill="#141416" stroke="#0a0a0a" strokeWidth={0.5} />
      <path d="M282.2 95 Q282.2 85 292 85 H305 Q314.8 85 314.8 95 V150 Q314.8 160 305 160 H292 Q282.2 160 282.2 150 Z" fill="#0c0c0d" stroke="#3a3a3c" strokeWidth={0.6} />
      <circle cx={297.5} cy={119.5} r={15.2} fill="#121213" stroke="#2c2c2e" strokeWidth={0.6} />

      {/* left column housings and printed legends */}
      {[0, 44].map((dy, i) => (
        <g key={i}>
          <Label x={20} y={71.6 + dy} size={2.8} fill={LEG} weight={700}>{`USB ${i + 1}`}</Label>
          <Label x={20} y={75 + dy} size={2} fill="#9a9a9a">{i ? "5V ⎓ 1.5A" : "5V ⎓ 1A"}</Label>
          <rect x={9.2} y={77 + dy} width={21} height={19.5} rx={1.2} fill="#141414" stroke="#3c3c3c" strokeWidth={0.5} />
          <rect x={10.6} y={78.3 + dy} width={18.2} height={11.5} rx={0.8} fill="#2e2e30" />
          {i ? <rect x={15.5} y={83.2 + dy} width={9} height={2.4} rx={1.2} fill="none" stroke="#8a8a8a" strokeWidth={0.4} />
            : <rect x={14.2} y={81.2 + dy} width={11.5} height={5} rx={0.4} fill="none" stroke="#8a8a8a" strokeWidth={0.4} />}
          <rect x={11} y={93.6 + dy} width={17.5} height={1.3} rx={0.4} fill="#eeeef0" />
          <Label x={20} y={100.8 + dy} size={2.2} fill={LEG} weight={600}>━ STOP</Label>
        </g>
      ))}
      <g stroke="#cfcfcf" strokeWidth={0.4} fill="none"><rect x={31.3} y={73} width={5.6} height={3.6} rx={0.3} /><path d="M30.5 77.2h7.2M35 70.4h2.4v1.4" /></g>
      <Label x={6} y={187.8} size={2.3} fill={LEG} anchor="start" weight={600}>• CALL /</Label>
      <rect x={18.8} y={185.4} width={11.2} height={3.4} rx={0.8} fill="none" stroke="#bdbdbd" strokeWidth={0.35} />
      <Label x={24.4} y={188} size={2.2} fill={LEG} weight={600}>DELETE</Label>
      <path d="M34.6 196.2H52.5" stroke="#9a9a9a" strokeWidth={0.5} />

      <path d="M57 187.3H155.5M173.6 187.3H272" stroke="#d6d6d6" strokeWidth={0.55} />
      <Label x={164.5} y={188.4} size={2.9} fill={LEG} weight={700}>HOT CUE</Label>

      <Label x={20} y={210} size={2.8} fill={LEG} weight={600}>IN/CUE</Label>
      <Label x={44} y={210} size={2.8} fill={LEG} weight={600}>OUT</Label>
      <Label x={72.5} y={210} size={2.8} fill={LEG} weight={600}>RELOOP/EXIT</Label>
      <path d="M28.2 220H35.8M52.2 220H64.5M80.6 220H92.5M24.5 244.5H38.5M48.4 244.5H62" stroke="#9a9a9a" strokeWidth={0.5} />
      <Label x={93.5} y={221} size={2.8} fill={LEG} anchor="start" weight={600}>LOOP</Label>
      <Label x={63.5} y={245.5} size={2.8} fill={LEG} anchor="start" weight={600}>BEAT LOOP</Label>
      {[[20, 16.5, "IN ADJUST"], [44, 19, "OUT ADJUST"], [19.5, 8.5, "1/2X"], [43.5, 8.5, "2X"]].map(([x, w, t], i) => (
        <g key={t as string}>
          <rect x={(x as number) - (w as number) / 2} y={i < 2 ? 228.2 : 251.2} width={w as number} height={3.6} rx={0.6} fill="#c6c6c8" />
          <Label x={x as number} y={i < 2 ? 230.9 : 253.9} size={2.1} fill="#2a2a2a" weight={700}>{t}</Label>
        </g>
      ))}
      <Label x={32} y={265.6} size={2.6} fill={LEG} weight={600}>BEAT</Label>
      <Label x={32} y={269.4} size={2.6} fill={LEG} weight={600}>JUMP</Label>

      <rect x={12} y={287.5} width={36.5} height={22} rx={1.5} fill="#121213" stroke="#333" strokeWidth={0.5} />
      <rect x={13.5} y={289} width={16.5} height={19} rx={0.8} fill="#1e1e20" />
      <rect x={30.6} y={289} width={16.4} height={19} rx={0.5} fill="#050505" />

      <Label x={30.5} y={322.6} size={2.8} fill={LEG} weight={600}>TRACK SEARCH</Label>
      <Label x={30.5} y={347.6} size={2.8} fill={LEG} weight={600}>SEARCH</Label>
      {[325, 350].map((y) => <rect key={y} x={12.8} y={y} width={35.8} height={17} rx={8.5} fill="#141415" stroke="#2c2c2e" strokeWidth={0.5} />)}

      {/* right-hand legends */}
      <Label x={217} y={208.6} size={2.7} fill={LEG} weight={600}>CUE/LOOP</Label>
      <Label x={217} y={212} size={2.7} fill={LEG} weight={600}>CALL</Label>
      <Label x={242} y={209.6} size={2.7} fill={LEG} weight={600}>DELETE</Label>
      <Label x={256} y={209.6} size={2.7} fill={LEG} weight={600}>MEMORY</Label>
      <path d="M211.8 219.5H222.2M229.8 219.5H237.4M246.6 219.5H252" stroke="#9a9a9a" strokeWidth={0.5} />
      <Label x={243} y={237} size={2.8} fill={LEG} weight={600}>JOG FEEL</Label>
      <Label x={237.4} y={257.6} size={1.9} fill="#a8a8a8">LIGHT</Label>
      <Label x={250.4} y={257.6} size={1.9} fill="#a8a8a8">HEAVY</Label>
      <Label x={300} y={181.6} size={2.7} fill={LEG} weight={600}>VINYL SPEED</Label>
      <Label x={300} y={185} size={2.7} fill={LEG} weight={600}>ADJUST</Label>
      <path d="M291.5 205.5h1.6v-3.2h2.2M308.5 205.5h-1.6c-1-2-1.6-3.2-2.8-3.2" stroke="#bdbdbd" strokeWidth={0.4} fill="none" />
      <rect x={285} y={212} width={33} height={15.6} rx={1.6} fill="#111112" stroke="#2c2c2e" strokeWidth={0.5} />
      <path d="M288.4 235.4v-1.6h1.4M290.6 235.2h2" stroke="#cfcfcf" strokeWidth={0.5} fill="none" />
      <Label x={304.5} y={236.2} size={2.6} fill={LEG} weight={600} >INST. DOUBLES</Label>
      <rect x={285} y={238.2} width={36} height={30} rx={2} fill="#1c1c1e" stroke="#303032" strokeWidth={0.5} />
      <Label x={302} y={283.4} size={2.8} fill={LEG} weight={600}>TEMPO</Label>
      <Label x={302} y={287} size={2} fill="#b0b0b0">±6/±10/±16/WIDE</Label>
      <Label x={302} y={305.6} size={2.7} fill={LEG} weight={600}>MASTER</Label>
      <Label x={302} y={309} size={2.7} fill={LEG} weight={600}>TEMPO</Label>
      <Label x={269} y={375.4} size={2.3} fill={LEG} weight={600}>TEMPO</Label>
      <Label x={269} y={378.6} size={2.3} fill={LEG} weight={600}>RESET</Label>
      {/* tempo fader housing and scale */}
      <rect x={290} y={328} width={21.5} height={119.5} rx={2.4} fill="#2a2a2c" stroke="#0c0c0c" strokeWidth={0.7} />
      <rect x={291.4} y={329.6} width={18.7} height={116.3} rx={1.8} fill="#1b1b1c" stroke="#3c3c3e" strokeWidth={0.4} />
      {Array.from({ length: 31 }, (_, i) => 340 + i * (95 / 30)).filter((y) => Math.abs(y - 387.5) > 2).map((y) => <circle key={y} cx={287} cy={y} r={0.28} fill="#bdbdbd" />)}
      <Label x={287} y={341.2} size={2.6} fill={LEG} weight={700}>−</Label>
      <Label x={287} y={436.6} size={2.6} fill={LEG} weight={700}>+</Label>
      <Label x={288.4} y={388.5} size={2.4} fill={LEG} weight={700}>0</Label>
      <Label x={300.5} y={453.2} size={5} fill="#a3a3a5" weight={800}>CDJ-3000X</Label>
    </g>
  );
}

/** Knurled jog ring and the centre on-jog display, drawn above SJog (pointer-transparent). */
function JogFace({ d, vinyl, frac, cueS, warn, lcd }: { d?: DeckView; vinyl: boolean; frac: number; cueS: number | null; warn: boolean; lcd: number }) {
  const bumps = 26;
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const at = (r: number, a: number) => [JX + r * Math.sin((a * Math.PI) / 180), JY - r * Math.cos((a * Math.PI) / 180)];
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = at(r, a0), [x1, y1] = at(r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const tag = (t: string, a: number, on: boolean, col: string) => {
    const [x, y] = at(26.2, a);
    const rotA = a > 90 && a < 270 ? a - 180 : a;
    return <text key={t} x={x} y={y + 0.9} fontSize={2.5} fontWeight={700} fill={on ? col : "#6a6a6a"} textAnchor="middle" transform={`rotate(${rotA} ${x} ${y})`}>{t}</text>;
  };
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* knurled ring with dimples */}
      <circle cx={JX} cy={JY} r={84} fill="none" stroke="url(#cdjx-knurl)" strokeWidth={18.5} />
      <circle cx={JX} cy={JY} r={84} fill="none" stroke="#353537" strokeWidth={18.5} opacity={0.85} />
      <circle cx={JX} cy={JY} r={93.1} fill="none" stroke="url(#cdjx-rim)" strokeWidth={0.7} opacity={0.55} />
      <circle cx={JX} cy={JY} r={74.8} fill="none" stroke="#151515" strokeWidth={0.9} />
      {Array.from({ length: bumps }, (_, i) => {
        const a = (i * 360) / bumps;
        const [x, y] = at(85.4, a);
        const dots = [at(78, a + 6.9), at(91.4, a + 6.9), at(79.2, a + 4.4), at(79.2, a + 9.4), at(77.6, a + 2), at(77.6, a + 11.8)];
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={6.3} ry={4.9} transform={`rotate(${a} ${x} ${y})`} fill="url(#cdjx-bump)" stroke="#2a2a2b" strokeWidth={0.25} />
            {dots.map(([dx, dy], k) => <circle key={k} cx={dx} cy={dy} r={k === 1 ? 0.62 : 0.55} fill="#5c5c5e" stroke="#161616" strokeWidth={0.22} />)}
          </g>
        );
      })}
      {/* chrome platter edge and platter */}
      <circle cx={JX} cy={JY} r={73.4} fill="none" stroke="#0a0a0a" strokeWidth={1.4} />
      <circle cx={JX} cy={JY} r={72.3} fill="none" stroke="url(#cdjx-rim)" strokeWidth={1.8} />
      <circle cx={JX} cy={JY} r={71.6} fill="url(#cdjx-platter)" opacity={0.92} />
      {Array.from({ length: 22 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={20 + i * 2.4} fill="none" stroke="#1a1a1a" strokeWidth={0.35} opacity={0.7} />)}
      <circle cx={JX} cy={JY} r={71.6} fill="url(#cdjx-sheen)" />
      <path d={`M${JX} ${JY}L${at(71.4, 8)[0]} ${at(71.4, 8)[1]}A71.4 71.4 0 0 1 ${at(71.4, 112)[0]} ${at(71.4, 112)[1]}Z`} fill="#ffffff" opacity={0.045} />
      <g transform={`rotate(${rot} ${JX} ${JY})`}><rect x={JX - 0.6} y={JY - 71.4} width={1.2} height={3} fill="#d8d8d8" opacity={0.65} /></g>

      {/* on-jog display (jog ring illumination blinks when the remaining time runs out: Jog Ring Indicator) */}
      <circle cx={JX} cy={JY} r={31} fill="#19191a" stroke="#0a0a0a" strokeWidth={0.6} />
      <g opacity={0.9}>
        {warn && <animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" />}
        <path d={arc(27.8, 243, 297)} stroke="url(#cdjx-blue)" strokeWidth={6.4} fill="none" />
        <path d={arc(27.8, 63, 117)} stroke="url(#cdjx-blue)" strokeWidth={6.4} fill="none" />
      </g>
      <g opacity={0.45 + lcd * 0.11}>
      {[[-34, -10], [10, 34], [146, 170], [190, 214]].map(([a0, a1]) => <path key={a0} d={arc(26.2, a0, a1)} stroke="#9a9a9a" strokeWidth={0.35} fill="none" />)}
      {tag("MODE", 0, true, "#bdbdbd")}
      {tag("SLIP", -45, !!d?.slip, "#e5413c")}
      {tag(vinyl ? "VINYL" : "CDJ", 45, true, vinyl ? "#3f7fe0" : "#c7dd5f")}
      {tag("SYNC", 225, !!d?.sync, "#e6e6e6")}
      {tag("MASTER", 135, !!d?.is_master, "#e0a52a")}
      {tag("BEAT SYNC", 180, !!d?.sync, "#bdbdbd")}
      <circle cx={JX} cy={JY} r={23.4} fill="#0a0a0a" />
      <circle cx={JX} cy={JY} r={21.2} fill="none" stroke="#ececec" strokeWidth={4.2} />
      {/* playback point indicator (turns during playback, stops on pause) and cue/loop/hot cue point indicator */}
      <g transform={`rotate(${rot} ${JX} ${JY})`}><path d={arc(21.2, -8, 8)} stroke="#050505" strokeWidth={4.4} fill="none" /></g>
      {cueS != null && <g transform={`rotate(${(cueS * 200) % 360} ${JX} ${JY})`}><path d={arc(17, -6, 6)} stroke="#f5a020" strokeWidth={2.2} fill="none" /></g>}
      <circle cx={JX} cy={JY} r={16.8} fill="none" stroke="#5a0808" strokeWidth={2.2} />
      <circle cx={JX} cy={JY} r={16.8} fill="none" stroke="#ff1a1a" strokeWidth={2.2} strokeDasharray={`${2 * Math.PI * 16.8 * frac} 999`} transform={`rotate(-90 ${JX} ${JY})`} />
      <circle cx={JX} cy={JY} r={15.6} fill={d?.has_track ? "url(#cdjx-art)" : "#0a0a0a"} stroke="#000" strokeWidth={0.4} />
      <text x={JX} y={JY - 2.2} fontSize={2.6} fontWeight={700} fill="#ffd36a" textAnchor="middle">{(d?.title ?? "").slice(0, 18)}</text>
      <text x={JX} y={JY + 2.6} fontSize={4.4} fontWeight={800} fill="#fff" textAnchor="middle">{fmtTime(d?.position_s)}</text>
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Behaviour (CDJ-3000X Instruction Manual): helpers
const RANGE_STEP: Record<number, number> = { 6: 0.02, 10: 0.05, 16: 0.05, 100: 0.5 }; // TEMPO slider adjustment unit (%)
const BJ_VALUES = [0.5, 1, 2, 4, 8, 16, 32, 64];               // Beat Jump Beat Value
const QB_VALUES = [0.125, 0.25, 0.5, 1];                        // Quantize Beat Value
const LOOP_VALUES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];            // BEAT LOOP on the waveform screen
const beatTxt = (b: number) => (b >= 1 ? String(b) : `1/${Math.round(1 / b)}`);
const HOLD_MS = 600;
const CD_FRAME = 1 / 75;                                         // Frame Search step (s)
const GREEN = "#30d158";

type Settings = {
  timeMode: "REMAIN" | "TIME"; autoCue: boolean; hotCueAutoLoad: boolean; smartCue: boolean; gateCue: boolean; quantizeBeat: number;
  vinylAdjust: "Touch&Release" | "Touch" | "Release"; beatJump: number; hotCueColor: boolean; playMode: "Continue" | "Single";
  lcd: number; jogLcd: number; wavePos: "CENTER" | "LEFT"; ejectLock: boolean; loadLock: boolean; slipFlashing: boolean; jogRing: boolean;
};
const DEFAULTS: Settings = { timeMode: "REMAIN", autoCue: true, hotCueAutoLoad: true, smartCue: false, gateCue: false, quantizeBeat: 1,
  vinylAdjust: "Touch", beatJump: 16, hotCueColor: false, playMode: "Single", lcd: 3, jogLcd: 3, wavePos: "CENTER", ejectLock: false, loadLock: false,
  slipFlashing: true, jogRing: true };
const STORE = "submotif.lic-cdj3000x.settings";
const loadSettings = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") }; } catch { return DEFAULTS; } };
type Item = { key: keyof Settings; name: string; values: any[]; fmt?: (v: any) => string };
const SHORTCUT_ITEMS: Item[] = [
  { key: "timeMode", name: "Time Mode", values: ["REMAIN", "TIME"] },
  { key: "autoCue", name: "Auto Cue", values: [true, false], fmt: (v) => (v ? "ON" : "OFF") },
  { key: "hotCueAutoLoad", name: "Hot Cue Auto Load", values: [true, false], fmt: (v) => (v ? "On" : "Off") },
  { key: "smartCue", name: "Smart Cue", values: [false, true], fmt: (v) => (v ? "On" : "Off") },
  { key: "gateCue", name: "Gate Cue", values: [false, true], fmt: (v) => (v ? "On" : "Off") },
  { key: "quantizeBeat", name: "Quantize Beat Value", values: QB_VALUES, fmt: (v) => `${beatTxt(v)} Beat` },
  { key: "vinylAdjust", name: "Vinyl Speed Adjust", values: ["Touch&Release", "Touch", "Release"] },
  { key: "beatJump", name: "Beat Jump Beat Value", values: BJ_VALUES, fmt: (v) => `${beatTxt(v)} Beat` },
  { key: "lcd", name: "LCD Brightness", values: [1, 2, 3, 4, 5] },
  { key: "jogLcd", name: "Jog LCD Brightness", values: [1, 2, 3, 4, 5] },
  { key: "wavePos", name: "Waveform Current Position", values: ["CENTER", "LEFT"] },
];
const UTILITY_ITEMS: Item[] = [
  { key: "ejectLock", name: "Eject Lock", values: [false, true], fmt: (v) => (v ? "Lock" : "Unlock") },
  { key: "loadLock", name: "Load Lock", values: [false, true], fmt: (v) => (v ? "Lock" : "Unlock") },
  ...SHORTCUT_ITEMS.filter((i) => ["quantizeBeat", "beatJump", "hotCueAutoLoad", "gateCue", "smartCue", "vinylAdjust"].includes(i.key)),
  { key: "hotCueColor", name: "Hot Cue Color", values: [false, true], fmt: (v) => (v ? "On" : "Off") },
  { key: "playMode", name: "Play Mode", values: ["Continue", "Single"] },
  { key: "lcd", name: "LCD Brightness", values: [1, 2, 3, 4, 5] },
  { key: "jogLcd", name: "Jog LCD Brightness", values: [1, 2, 3, 4, 5] },
  { key: "slipFlashing", name: "Slip Flashing", values: [true, false], fmt: (v) => (v ? "On" : "Off") },
  { key: "jogRing", name: "Jog Ring Indicator", values: [true, false], fmt: (v) => (v ? "On" : "Off") },
];

/** Camelot key → { number, minor, tonic pitch class (C = 0) }. */
function camelot(c?: string | null) {
  const m = /^(\d{1,2})([AB])$/i.exec((c ?? "").trim());
  if (!m) return null;
  const num = Number(m[1]), minor = m[2].toUpperCase() === "A";
  if (num < 1 || num > 12) return null;
  return { num, minor, pc: (((minor ? 9 : 0) + 7 * (num - 8)) % 12 + 24) % 12 };
}
const wrap12 = (x: number) => ((x - 1) % 12 + 12) % 12 + 1;
/** Camelot name of a key shifted by `st` semitones. */
function shiftCamelot(c: string | null | undefined, st: number) {
  const k = camelot(c);
  if (!k) return c ?? "—";
  const pc = ((k.pc + st) % 12 + 12) % 12;
  return `${wrap12(8 + 7 * (((pc - (k.minor ? 9 : 0)) % 12 + 12) % 12))}${k.minor ? "A" : "B"}`;
}
/** KEY SYNC: the semitone shift with the least change that brings `src` to the master key or its dominant, subdominant,
 *  relative, relative-of-dominant or relative-of-subdominant (manual, Key Sync). Null when either key is unknown. */
function keySyncShift(src?: string | null, master?: string | null): number | null {
  const s = camelot(src), m = camelot(master);
  if (!s || !m) return null;
  let best: number | null = null;
  for (const num of [m.num, wrap12(m.num + 1), wrap12(m.num - 1)]) for (const minor of [m.minor, !m.minor]) {
    if (minor !== s.minor) continue;  // shifting keeps the mode: only candidates of the source's mode are reachable
    const c = camelot(`${num}${minor ? "A" : "B"}`)!;
    let dlt = ((c.pc - s.pc) % 12 + 12) % 12;
    if (dlt > 6) dlt -= 12;
    if (best == null || Math.abs(dlt) < Math.abs(best)) best = dlt;
  }
  return best;
}
const keyCompatible = (a?: string | null, b?: string | null) => {
  const x = camelot(a), y = camelot(b);
  if (!x || !y) return false;
  const dn = Math.min(Math.abs(x.num - y.num), 12 - Math.abs(x.num - y.num));
  return (x.minor === y.minor && dn <= 1) || (x.minor !== y.minor && dn === 0);
};

type Page = "wave" | "source" | "browse" | "tag" | "playlist" | "crate" | "search" | "filter" | "shortcut" | "utility";
type Popup = null | "beatloop" | "keyshift" | "beatjump";

// ACTIVE LOOP (rekordbox): a memory / hot loop flagged "active" engages by itself when playback reaches it. The flag
// is set on the library side (this player only reads it): `cues[i].active` in the track detail (written with api.setCueActive).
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

export function CdjUnit({ n, d, tr, color, decks }: { n: number; d?: DeckView; tr: Tr; color: string; decks?: (DeckView | undefined)[] }) {
  const { notify } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [cfg, setCfg] = useState<Settings>(loadSettings);
  const setOpt = (k: keyof Settings, v: any) => setCfg((c) => { const nx = { ...c, [k]: v }; try { localStorage.setItem(STORE, JSON.stringify(nx)); } catch { /* */ } return nx; });
  const [callDel, setCallDel] = useState(false);       // CALL/DELETE held (latched by a tap)
  const [called, setCalled] = useState<Set<string>>(new Set()); // hot cues called up (Hot Cue Auto Load off)
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [vsa, setVsa] = useState(0);                    // VINYL SPEED ADJUST knob 0 (fast) … 1 (slow)
  const [zoom, setZoom] = useState(8);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [adjust, setAdjust] = useState<null | "in" | "out">(null);
  const [slipRev, setSlipRev] = useState(false);
  const slipRevOwnsSlip = useRef(false);
  const [slider, setSlider] = useState(0);              // TEMPO slider position (%), physical
  const [tempoReset, setTempoReset] = useState(false);
  const takeover = useRef(false);
  const [keyShift, setKeyShiftS] = useState(0);
  const [keySync, setKeySync] = useState(false);
  const [masterKey, setMasterKey] = useState<string | null>(null);
  const [page, setPage] = useState<Page>("wave");
  const [popup, setPopup] = useState<Popup>(null);
  const [grid, setGrid] = useState(false);              // Grid Adjust mode (rotary selector held)
  const [list, setList] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crateId, setCrateId] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState("");
  const [filterOn, setFilterOn] = useState(false);
  const [filterBy, setFilterBy] = useState({ bpm: true, key: true });
  const [tagMenu, setTagMenu] = useState(false);
  const [paused, setPaused] = useState(false);          // Slip Pause in progress
  const ctxList = useRef<string[]>([]);                 // current folder for TRACK SEARCH
  const jogTouched = useRef(false);
  const searchHeld = useRef(0), trackHeld = useRef(0), trackAcc = useRef(0);
  const shiftKey = useRef(false);
  const lastTrackBack = useRef(0);
  const adjustTimer = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null), held = useRef(false);
  const repeat = useRef<number | null>(null);
  const slipPad = useRef<null | "cue" | "loop">(null);   // Slip Hot Cue / Slip Hot Loop held
  const gate = useRef<number | null>(null);

  const has = !!d?.has_track;
  const playing = !!d?.playing;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const memories = cues.filter((c) => c.hotcue_slot == null && c.role === "memory").sort((a, b) => a.frame - b.frame);
  const master = (decks ?? []).find((x, i) => i !== n && x?.is_master && x?.has_track);
  const myKey = detail?.summary?.camelot ?? null;
  const pitch = d ? (d.rate - 1) * 100 : 0;
  const step = RANGE_STEP[range] ?? 0.05;

  useEffect(() => {
    const k = (e: KeyboardEvent) => { shiftKey.current = e.shiftKey; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  // Loading a track: Slip off, Key Shift/Key Sync reset, hot-cue call-up mode cleared, adjust modes off, Auto Cue.
  const autoCued = useRef<string | null>(null);
  useEffect(() => {
    reload(); setLoopIn(null); setAdjust(null); setCalled(new Set()); setCallDel(false); setGrid(false);
    if (d?.slip) tr(n, { action: "slip", on: false });
    if (keyShift) { setKeyShift(0); }
    setKeySync(false);
    if (d) setSlider((d.rate - 1) * 100);
  }, [d?.asset_id]);
  useEffect(() => {  // Auto Cue (Auto Cue Level = Memory Cue): the saved cue closest to the beginning becomes the cue point
    if (!detail || !d?.asset_id || autoCued.current === d.asset_id || !cfg.autoCue) return;
    autoCued.current = d.asset_id;
    const first = (detail.cues ?? []).filter((c) => c.hotcue_slot == null && c.role === "memory").sort((a, b) => a.frame - b.frame)[0];
    if (first && !playing) { tr(n, { action: "set_cue", frame: first.frame }); tr(n, { action: "seek", frame: first.frame }); }
  }, [detail]);
  useEffect(() => { if (master?.asset_id) api.trackDetail(master.asset_id).then((x) => setMasterKey(x?.summary?.camelot ?? null)).catch(() => setMasterKey(null)); else setMasterKey(null); }, [master?.asset_id]);
  // VINYL SPEED ADJUST: brake (Touch) and/or start (Release) time in Vinyl mode; CDJ mode starts and stops instantly.
  useEffect(() => {
    const t = vsa * 3;
    api.setControl("vinyl_brake", n, vinyl && cfg.vinylAdjust !== "Release" ? t : 0).catch(() => {});
    api.setControl("vinyl_start", n, vinyl && cfg.vinylAdjust !== "Touch" ? t : 0).catch(() => {});
  }, [vsa, vinyl, cfg.vinylAdjust, n]);
  // Play Mode Continue: load the next track at the end and keep playing.
  useEffect(() => { if (d?.end_reached && cfg.playMode === "Continue") trackStep(1, true); }, [d?.end_reached]);
  // Loop adjust mode ends after 10 s without operation.
  const touchAdjust = () => { if (adjustTimer.current) window.clearTimeout(adjustTimer.current); adjustTimer.current = window.setTimeout(() => setAdjust(null), 10000); };
  useEffect(() => { if (adjust) touchAdjust(); else if (adjustTimer.current) window.clearTimeout(adjustTimer.current); }, [adjust]);
  useEffect(() => { if (!d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  useEffect(() => () => { [adjustTimer, holdTimer, repeat, resetTimer].forEach((r) => r.current && window.clearInterval(r.current)); }, []);

  const snap = (f: number) => {
    const b = g?.beats;
    if (!quantize || !b?.length) return f;
    let j = 0;
    while (j < b.length - 2 && b[j + 1] <= f) j++;
    const L = (b[j + 1] ?? b[j] + fpb) - b[j], q = L * cfg.quantizeBeat;
    return b[j] + Math.round((f - b[j]) / q) * q;
  };
  const setKeyShift = (st: number) => { const v = Math.max(-12, Math.min(12, Math.round(st))); setKeyShiftS(v); api.setControl("key_shift", n, v).catch((e) => notify(errText(e), "err")); };
  const send = (c: TransportCmd) => tr(n, c);
  // ACTIVE LOOP: the active memory / hot loops of this track; the first one ahead of the playhead is armed in the engine
  const activeIds = useActiveIds(detail, reload);
  useActiveLoopArm(d, cues.filter((c) => activeIds.has(c.id) && c.loop_end_frame != null).map((c) => ({ start: c.frame, end: c.loop_end_frame! })), send);
  const loadTrack = async (id: string, thenPlay = false) => {
    if (cfg.loadLock && playing) { notify("Load Lock is on: can't load during playback", "err"); return; }
    try { await api.loadDeck(n, id); if (thenPlay) send({ action: "play", quantize }); } catch (e) { notify(errText(e), "err"); }
  };
  // USB STOP: stops the medium the track was loaded from, i.e. unloads the deck. Refused during playback (the player keeps the
  // playing track; with Eject Lock it is locked anyway). The SUBMOTIF Library stands in for both USB media.
  const eject = async () => {
    if (!has) return;
    if (playing) { notify(cfg.ejectLock ? "Eject Lock is on: can't eject during playback" : "Pause playback before stopping the USB device", "err"); return; }
    try { await api.unloadDeck(n); } catch (e) { notify(errText(e), "err"); }
  };
  const passesFilter = (t: TrackSummary) => {
    if (!filterOn) return true;
    const refBpm = master?.bpm || d?.bpm || 0;
    if (filterBy.bpm && refBpm && t.bpm && Math.abs(t.bpm / refBpm - 1) > 0.06) return false;
    if (filterBy.key && (masterKey ?? myKey) && !keyCompatible(t.camelot, masterKey ?? myKey)) return false;
    return true;
  };
  const folder = async (): Promise<string[]> => {
    if (ctxList.current.length) return ctxList.current;
    const all = (await api.listTracks("").catch(() => [])) ?? [];
    return (ctxList.current = all.filter(passesFilter).map((t) => t.id));
  };
  async function trackStep(dir: 1 | -1, thenPlay = false) {
    const ids = await folder();
    if (!ids.length) return;
    const i = d?.asset_id ? ids.indexOf(d.asset_id) : -1;
    const j = i < 0 ? (dir > 0 ? 0 : ids.length - 1) : i + dir;
    if (j >= 0 && j < ids.length) await loadTrack(ids[j], thenPlay || playing);
  }
  // TRACK SEARCH |◀◀: back to the start of the track; twice in succession: previous track.
  const trackBack = () => {
    const now = Date.now();
    if (now - lastTrackBack.current < 1000 || (d?.position_s ?? 0) < 0.5) trackStep(-1); else send({ action: "seek", frame: 0 });
    lastTrackBack.current = now;
  };

  // Screen lists
  const openList = async (p: Page, crate?: string | null) => {
    setPage(p); setPopup(null); setCursor(0); setTagMenu(false);
    try {
      if (p === "browse") setList(((await api.listTracks("")) ?? []).filter(passesFilter));
      if (p === "search") setList(((await api.listTracks(query)) ?? []).filter(passesFilter));
      if (p === "playlist" || p === "tag" || p === "crate") {
        const cs = (await api.listCrates()) ?? [];
        setCrates(cs);
        const all = (await api.listTracks("")) ?? [];
        const c = p === "tag" ? cs.find((x) => x.name === "Tag list") : cs.find((x) => x.id === crate);
        if (p !== "playlist") setList(c ? c.members.map((id) => all.find((t) => t.id === id)).filter((t): t is TrackSummary => !!t).filter(passesFilter) : []);
        if (crate !== undefined) setCrateId(crate);
      }
    } catch (e) { notify(errText(e), "err"); }
  };
  const pageKey = (p: Page) => (page === p ? setPage("wave") : openList(p));
  useEffect(() => { if (page === "search") { const t = window.setTimeout(() => openList("search"), 250); return () => window.clearTimeout(t); } }, [query]);
  useEffect(() => { if (["browse", "tag", "crate", "search"].includes(page)) ctxList.current = list.map((t) => t.id); }, [list]);
  const [tagged, setTagged] = useState<Set<string>>(new Set());
  const rows: { label: string; sub?: string; act: () => void; id?: string }[] =
    page === "source" ? [{ label: "SUBMOTIF Library", sub: "all tracks", act: () => openList("browse") }]
      : page === "playlist" ? crates.map((c) => ({ label: c.name, sub: `${c.members.length} tracks`, act: () => openList("crate", c.id) }))
      : page === "shortcut" || page === "utility" ? (page === "shortcut" ? SHORTCUT_ITEMS : UTILITY_ITEMS).map((it) => ({
          label: it.name, sub: (it.fmt ?? String)(cfg[it.key]), act: () => { const i = it.values.indexOf(cfg[it.key]); setOpt(it.key, it.values[(i + 1) % it.values.length]); } }))
      : page === "filter" ? [
          { label: "BPM (±6% of the master / this deck)", sub: filterBy.bpm ? "✓" : "", act: () => setFilterBy((f) => ({ ...f, bpm: !f.bpm })) },
          { label: "KEY (compatible with the master key)", sub: filterBy.key ? "✓" : "", act: () => setFilterBy((f) => ({ ...f, key: !f.key })) }]
      : ["browse", "tag", "crate", "search"].includes(page) ? list.map((t) => ({ id: t.id, label: t.title, sub: `${t.bpm ? t.bpm.toFixed(1) : "—"}  ${t.camelot ?? ""}${tagged.has(t.id) ? "  ✓TAG" : ""}`, act: () => loadTrack(t.id) }))
      : [];
  const refreshTags = async () => { try { const c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list"); setTagged(new Set(c?.members ?? [])); return c; } catch { return undefined; } };
  useEffect(() => { refreshTags(); }, []);
  // TAG TRACK/REMOVE: toggles a track in the Tag List (crate "Tag list").
  const tagToggle = async (id: string | undefined, remove?: boolean) => {
    if (!id) return;
    try {
      let c = await refreshTags();
      const cid = c?.id ?? (await api.createCrate("Tag list"));
      const mem = c?.members ?? [];
      const nx = mem.includes(id) || remove ? mem.filter((x) => x !== id) : [...mem, id];
      await api.setCrateMembers(cid, nx);
      setTagged(new Set(nx));
      if (page === "tag") openList("tag");
    } catch (e) { notify(errText(e), "err"); }
  };
  const highlighted = rows[cursor]?.id;

  // Hot cues
  const loopEndOf = (c?: CueInfo) => (c?.loop_end_frame != null && c.loop_end_frame > c.frame ? c.loop_end_frame : null);  // saved hot/memory loop
  const isLoopCue = (c?: CueInfo) => loopEndOf(c) != null;
  const padCol = (i: number) => { const c = hot[i]; return !c ? "#3a3a3c" : cfg.hotCueColor ? PAD[i] : isLoopCue(c) ? ORANGE : GREEN; };
  const isCalled = (c?: CueInfo) => !!c && (cfg.hotCueAutoLoad || called.has(c.id));
  const callMode = callDel && !cfg.hotCueAutoLoad && hot.some((c) => c && !called.has(c.id));
  const smart = (f: number) => { if (cfg.smartCue) send({ action: "set_cue", frame: f }); };
  const padDown = async (i: number) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && callMode && !called.has(c.id)) { const nx = new Set(called); nx.add(c.id); setCalled(nx); return; }
      if (c && (callDel || shiftKey.current)) { await api.deleteCue(c.id); reload(); return; }
      if (!c) {  // set: during loop playback a loop is set instead
        const f = d.loop_active ? d.loop_start_s * sr : snap(pos);
        await api.setHotcue(d.asset_id, i, f, d.loop_active ? d.loop_end_s * sr : undefined);  // HOT LOOP stored with the track
        smart(f); reload(); return;
      }
      if (!isCalled(c)) return;
      const end = loopEndOf(c);
      if (cfg.gateCue && !playing) {  // Gate Cue: plays while held from a paused state
        gate.current = c.frame;
        if (end != null) send({ action: "loop_set", start: c.frame, end }); else send({ action: "seek", frame: c.frame });
        send({ action: "play", quantize }); return;
      }
      const slipHeld = !!d.slip && playing;  // Slip Hot Cue / Slip Hot Loop: the engine's slip playhead runs on while held
      if (end != null) { send({ action: "loop_set", start: c.frame, end }); if (slipHeld) slipPad.current = "loop"; }
      else {
        if (d.loop_active) send({ action: "loop_exit" });
        if (slipHeld) { send({ action: "slip_jump", frame: c.frame, hold: true }); slipPad.current = "cue"; } else send({ action: "seek", frame: c.frame });
      }
      if (!playing) send({ action: "play", quantize });
      smart(c.frame);
    } catch (e) { notify(errText(e), "err"); }
  };
  const padUp = (i: number) => {
    const c = hot[i];
    if (gate.current != null) {
      send({ action: "pause" }); if (isLoopCue(c)) send({ action: "loop_exit" }); send({ action: "seek", frame: gate.current }); gate.current = null; return;
    }
    const s = slipPad.current;
    if (s) {  // release: the engine returns to where the track would have been
      slipPad.current = null;
      if (s === "loop") send({ action: "loop_exit" }); else send({ action: "slip_jump", frame: 0, hold: false });
    }
  };

  // Loops
  const loopBeats = (k: number) => {
    if (d?.loop_active) {  // 1/2X or 2X
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * (k === 4 ? 0.5 : 2);
      if (len > sr * 0.005 && a + len < d.duration_s * sr) send({ action: "loop_set", start: a, end: a + len });
    } else send({ action: "loop", beats: k });
  };
  const moveLoopPoint = (which: "in" | "out", df: number) => {
    if (!d?.loop_active) return;
    let a = d.loop_start_s * sr, b = d.loop_end_s * sr;
    if (which === "in") a = Math.max(0, Math.min(b - sr * 0.005, a + df)); else b = Math.max(a + sr * 0.005, Math.min(d.duration_s * sr, b + df));
    send({ action: "loop_set", start: a, end: b });
    touchAdjust();
  };
  const startHold = (onHold: () => void) => { held.current = false; if (holdTimer.current) window.clearTimeout(holdTimer.current); holdTimer.current = window.setTimeout(() => { held.current = true; onHold(); }, HOLD_MS); };
  const endHold = () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); holdTimer.current = null; const h = held.current; held.current = false; return h; };
  const loopInDown = () => startHold(() => { if (!d?.loop_active && playing) send({ action: "loop", beats: 4 }); });
  const loopInUp = () => {
    if (endHold() || !d) return;
    if (d.loop_active) { setAdjust((a) => (a === "in" ? null : "in")); return; }
    const f = snap(pos);
    setLoopIn(f);
    if (playing) send({ action: "set_cue", frame: f });  // during playback LOOP IN/CUE also sets the cue point
  };
  const loopOut = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((a) => (a === "out" ? null : "out")); return; }
    const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
    if (end > start + 16) send({ action: "loop_set", start, end });
  };

  // SEARCH ◀◀ ▶▶: fast search while playing, frame search while paused, loop point adjust in adjust mode.
  const searchDown = (dir: 1 | -1) => {
    searchHeld.current = dir;
    const stepOnce = () => {
      if (adjust) moveLoopPoint(adjust, dir * CD_FRAME * sr);
      else send({ action: "seek", frame: Math.max(0, pos + dir * CD_FRAME * sr) });
    };
    if (adjust || !playing) {
      stepOnce();
      let p = pos;
      repeat.current = window.setInterval(() => { p += dir * CD_FRAME * sr * 3; if (adjust) moveLoopPoint(adjust, dir * CD_FRAME * sr * 3); else send({ action: "seek", frame: Math.max(0, p) }); }, 80);
    } else send({ action: "scratch", touch: true, speed: 4 * dir });
  };
  const searchUp = () => {
    searchHeld.current = 0;
    if (repeat.current) { window.clearInterval(repeat.current); repeat.current = null; } else send({ action: "scratch", touch: false, speed: 0 });
  };

  // Jog: wraps the jog's transport so loop adjust, Super Fast Search / Track Search and sync release follow the manual.
  const jogTr: Tr = (deck, c) => {
    if (c.action === "scratch" && c.touch === false) jogTouched.current = false;
    if (c.action === "scratch" && c.touch) jogTouched.current = true;
    if (adjust && (c.action === "scratch" || c.action === "nudge")) {
      const v = c.action === "scratch" ? c.speed : c.amount * 10;
      if (v) moveLoopPoint(adjust, v * sr * 0.004);
      return;
    }
    if (trackHeld.current && (c.action === "scratch" || c.action === "nudge")) {
      trackAcc.current += c.action === "scratch" ? c.speed : c.amount * 10;
      if (Math.abs(trackAcc.current) > 6) { trackStep(trackAcc.current > 0 ? 1 : -1); trackAcc.current = 0; }
      return;
    }
    if (c.action === "scratch" && c.touch && searchHeld.current) { tr(deck, { ...c, speed: Math.max(-8, Math.min(8, c.speed * 3)) }); return; }
    if (c.action === "nudge" && c.amount !== 0 && d?.sync && !d.is_master) tr(deck, { action: "sync", on: false });  // Pitch Bend on a non-master releases Beat Sync
    tr(deck, c);
  };

  // PLAY/PAUSE (Slip Pause in Vinyl mode)
  const playPause = () => {
    if (paused) { send({ action: "scratch", touch: false, speed: 0 }); setPaused(false); return; }
    if (playing) {
      if (vinyl && d?.slip) { send({ action: "scratch", touch: true, speed: 0 }); setPaused(true); return; }
      send({ action: "pause" });
    } else send({ action: "play", quantize });
  };
  // SLIP REV lever (momentary): reverse with slip, then return to the background position.
  const slipRevDown = () => {
    if (!has) return;
    slipRevOwnsSlip.current = !d?.slip;
    if (!d?.slip) send({ action: "slip", on: true });
    send({ action: "reverse", on: true });
    setSlipRev(true);
  };
  const slipRevUp = () => {
    if (!slipRev) return;
    send({ action: "reverse", on: false });
    if (slipRevOwnsSlip.current) send({ action: "slip", on: false });
    slipRevOwnsSlip.current = false;
    setSlipRev(false);
  };

  // Tempo
  const rateFor = (x: number) => Math.max(0.25, 1 + x / 100);  // engine minimum 0.25× (WIDE −75 … −99.5 %)
  const moveSlider = (x: number) => {
    const v = Math.round(x / step) * step;
    setSlider(v);
    if (d?.sync || tempoReset) return;
    if (takeover.current) { if (Math.abs(v - pitch) > Math.max(step * 2, 0.1)) return; takeover.current = false; }
    if (range === 100 && v <= -99.5) { send({ action: "pause" }); return; }  // WIDE −100%: the track stops
    send({ action: "rate", rate: rateFor(v) });
  };
  const resetTimer = useRef<number | null>(null);
  const toggleTempoReset = () => {
    const on = !tempoReset;
    setTempoReset(on);
    if (!d?.sync) send({ action: "rate", rate: on ? 1 : rateFor(slider) });
  };
  const toggleSync = () => {
    if (d?.sync) { send({ action: "sync", on: false }); if (Math.abs(slider - pitch) > step * 2) takeover.current = true; }
    else send({ action: "sync", on: true });
  };
  const syncDown = () => startHold(async () => {  // Instant Doubles: duplicate the sync master's track at the same point
    if (!master?.asset_id) { notify("Instant Doubles: no sync master with a track", "err"); return; }
    try {
      await api.loadDeck(n, master.asset_id);
      send({ action: "seek", frame: master.position_frames });
      send({ action: "sync", on: true });
      if (master.playing) send({ action: "play", quantize });
    } catch (e) { notify(errText(e), "err"); }
  });
  const syncUp = () => { if (!endHold()) toggleSync(); };
  const keySyncPress = () => {
    if (keySync || keyShift) { setKeyShift(0); setKeySync(false); return; }
    const st = keySyncShift(myKey, masterKey);
    if (st == null) { notify("Key Sync needs analysed keys on this deck and the sync master", "err"); return; }
    setKeyShift(st); setKeySync(true);
  };
  const masterTempo = () => {
    if (keyShift) { setKeyShift(0); setKeySync(false); return; }  // KEY SYNC / MASTER TEMPO reset to the original key
    send({ action: "keylock", on: !d?.keylock });
  };

  // Memory cues / loops
  const memoryPress = async () => {
    if (!d?.asset_id) return;
    try {
      if (d.loop_active) await api.addMemoryCue(d.asset_id, d.loop_start_s * sr, d.loop_end_s * sr);  // memory LOOP stored with the track
      else await api.addMemoryCue(d.asset_id, d.cue_s * sr);
      reload();
    } catch (e) { notify(errText(e), "err"); }
  };
  const callPress = (dir: 1 | -1) => {
    if (d?.loop_active) { loopBeats(dir < 0 ? 4 : 8); return; }  // during loop playback: halve / double
    const ref = playing ? pos : (d?.cue_s ?? 0) * sr;
    const t = dir > 0 ? memories.find((c) => c.frame > ref + 10) : [...memories].reverse().find((c) => c.frame < ref - 10);
    if (!t) return;
    const end = loopEndOf(t);
    send({ action: "set_cue", frame: t.frame });
    if (end != null) { send({ action: "loop_set", start: t.frame, end }); return; }
    if (playing) { send({ action: "cue_down" }); send({ action: "cue_up" }); } else send({ action: "seek", frame: t.frame });
  };
  const curMemory = memories.find((c) => Math.abs(c.frame - (d?.cue_s ?? -1) * sr) < sr / 1000 + 1 || (d?.loop_active && Math.abs(c.frame - d.loop_start_s * sr) < sr / 1000 + 1));
  const deletePress = async () => { if (!curMemory) return; try { await api.deleteCue(curMemory.id); reload(); } catch (e) { notify(errText(e), "err"); } };

  // Rotary selector: turn = cursor (lists) / zoom (waveform) / grid shift (Grid Adjust); press = select; hold = Grid Adjust.
  const listPage = page !== "wave";
  const [gridAcc, setGridAcc] = useState(0);
  const gridOp = async (op: any) => {
    if (!d?.asset_id || !g) return;
    try { await api.correctGrid(d.asset_id, g.id, op); reload(); } catch (e) { notify(errText(e), "err"); }
  };
  const rotaryPress = () => {
    if (listPage) { rows[cursor]?.act(); return; }
  };
  const rotaryDown = () => startHold(() => { if (!listPage && g) setGrid((x) => !x); });
  const rotaryUp = () => { if (!endHold()) rotaryPress(); };

  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
  const key = (x: number, y: number, w: number, h: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x},${y}`} x={x} y={y} w={w} h={h} rx={1} label={label} size={2.7} fill="url(#cdjx-key)" ring="#111" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  const dot = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={r * 0.62} fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} textColor="#eaeaea" color="#e9f2ff" {...extra} />;
  const two = (x: number, a: string, b: string, dy = 1.4) => <><tspan x={x} dy={-dy}>{a}</tspan><tspan x={x} dy={dy * 2.05}>{b}</tspan></>;
  const zeroLit = tempoReset;
  const capY = 337.5 + ((Math.max(-range, Math.min(range, slider)) + range) / (2 * range)) * 100;
  const lever = slipRev ? 290.6 : d?.reverse ? 301.6 : 296;
  const remainS = (d?.duration_s ?? 0) - (d?.position_s ?? 0);
  const slipBlink = !!d?.slip && cfg.slipFlashing;
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d?.grid_valid ? Math.floor(d.beat) : null;
  const jumpBeats = cfg.beatJump;
  const shownKey = shiftCamelot(myKey, keyShift);
  const view: [number, number] = cfg.wavePos === "LEFT" ? [pos - fpb * zoom * 0.3, pos + fpb * zoom * 1.7] : [pos - fpb * zoom, pos + fpb * zoom];
  const btnCss = { background: "#24272b", color: "#e6e8ea", border: "0.3px solid #4a4e52", borderRadius: 0.6, fontSize: 2.6, padding: "0.6px 1.4px", minHeight: 0, fontFamily: "inherit", cursor: "pointer" } as const;
  const rotVal = listPage ? cursor : grid ? gridAcc : zoom;
  const rotMax = listPage ? Math.max(1, rows.length - 1) : grid ? 200 : 32;
  const rotMin = listPage ? 0 : grid ? -200 : 2;
  const tm = cfg.timeMode === "REMAIN";
  const fmtMs = (s: number) => `${fmtTime(s)}.${String(Math.floor((Math.abs(s) % 1) * 1000)).padStart(3, "0")}`;

  const screen = (
    <div className="cdjs" style={{ gap: 1.6, padding: "2px 3px", fontSize: 3.4, filter: `brightness(${0.6 + cfg.lcd * 0.1})` }}>
      {/* header: player, artwork, title, time · bpm · key, BEAT LOOP / KEY SHIFT / BEAT JUMP touch keys */}
      <div style={{ display: "flex", alignItems: "center", gap: 2, background: "#15171a", borderRadius: 1, padding: "1.2px 1.6px", height: 11.5 }}>
        <span style={{ width: 8, height: 8.6, borderRadius: 0.8, background: color, color: "#000", fontWeight: 900, fontSize: 5.2, display: "flex", alignItems: "center", justifyContent: "center" }}>{n + 1}</span>
        <span style={{ width: 8.6, height: 8.6, borderRadius: 0.6, background: has ? "linear-gradient(135deg,#ff4fa8,#c0207a 55%,#f5a020)" : "#22252a" }} />
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
          <b style={{ fontSize: 4.4, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d?.asset_id && tagged.has(d.asset_id) ? "✓ " : ""}{d?.title ?? "No track loaded"}{detail?.summary?.artist ? <span style={{ color: "#9aa0a6", fontWeight: 400 }}>{` — ${detail.summary.artist}`}</span> : null}</b>
          <span style={{ fontSize: 3.6, color: "#d6d8da", whiteSpace: "nowrap" }}>{has ? `${fmtTime(d?.duration_s)}   ${detail?.summary?.bpm ? detail.summary.bpm.toFixed(1) : "—"}   ${myKey ?? ""}` : "Load a track from the Library"}</span>
        </div>
        {([["beatloop", "BEAT LOOP"], ["keyshift", "KEY SHIFT"], ["beatjump", "BEAT JUMP"]] as [Popup, string][]).map(([p, l]) =>
          <button key={l} type="button" aria-pressed={popup === p} onClick={() => setPopup((x) => (x === p ? null : p))}
            style={{ ...btnCss, width: 11, height: 8.4, fontSize: 2.3, lineHeight: 1.1, whiteSpace: "normal", background: popup === p ? "#3a3f45" : "#24272b" }}>{l}</button>)}
      </div>
      {popup && (
        <div role="group" aria-label={popup} style={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", background: "#101215", padding: "1px 1.6px" }}>
          {popup === "beatloop" && <>{LOOP_VALUES.map((b) => <button key={b} type="button" style={btnCss} aria-label={`Beat loop ${beatTxt(b)}`}
            onPointerDown={() => send({ action: "loop", beats: b })} onPointerUp={() => { if (d?.slip) send({ action: "loop_exit" }); }}>{beatTxt(b)}</button>)}
            <span style={{ fontSize: 2.4, color: "#9aa0a6" }}>{d?.slip ? "SLIP: loop while held" : "touch a beat value"}</span></>}
          {popup === "keyshift" && <>
            <button type="button" style={btnCss} aria-label="Key shift down" onClick={() => { setKeyShift(keyShift - 1); setKeySync(false); }}>−</button>
            <b style={{ fontSize: 4, minWidth: 10, textAlign: "center" }}>{keyShift > 0 ? `+${keyShift}` : keyShift}</b>
            <button type="button" style={btnCss} aria-label="Key shift up" onClick={() => { setKeyShift(keyShift + 1); setKeySync(false); }}>+</button>
            <button type="button" style={btnCss} aria-label="Key shift reset" onClick={() => { setKeyShift(0); setKeySync(false); }}>RESET</button>
            <span style={{ fontSize: 2.6, color: "#9aa0a6" }}>KEY {shownKey}</span></>}
          {popup === "beatjump" && BJ_VALUES.map((b) => <button key={b} type="button" style={btnCss} aria-label={`Beat jump ${beatTxt(b)}`}
            onClick={() => { send({ action: "beat_jump", beats: b }); setOpt("beatJump", b); }}>{beatTxt(b)}</button>)}
        </div>
      )}
      {page === "wave" ? <>
        <div className="cdjs-flags">
          {d?.is_master && <span className="m">MASTER</span>}{d?.sync && <span className="s">SYNC</span>}
          {quantize && <span>QUANTIZE {beatTxt(cfg.quantizeBeat)}</span>}{cfg.autoCue && <span>AUTO CUE</span>}{cfg.gateCue && <span>GATE CUE</span>}
          {d?.slip && <span className={d.slip_active ? "s blink" : "s"}>SLIP</span>}{d?.reverse && <span className="w">REV</span>}{d?.loop_active && <span className="l">LOOP</span>}
          {adjust && <span className="w blink">{adjust === "in" ? "IN ADJUST" : "OUT ADJUST"}</span>}{grid && <span className="w">GRID ADJUST</span>}
          {filterOn && <span>TRACK FILTER</span>}{callMode && <span className="w blink">HOT CUE CALL</span>}
          <span className="grow" />{beatNo != null && <span className="beat">{[0, 1, 2, 3].map((b) => <i key={b} className={((beatNo % 4) + 4) % 4 === b ? "on" : ""} />)}</span>}
          <span>BEAT JUMP {beatTxt(jumpBeats)}</span>
        </div>
        {grid ? (
          <div style={{ display: "flex", gap: 1, flexWrap: "wrap" }} role="group" aria-label="Grid adjust">
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "set_downbeat", frame: (d?.cue_s ?? 0) * sr })}>SNAP GRID (CUE)</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "shift", frames: -fpb / 2 })}>&lt;1/2</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "shift", frames: fpb / 2 })}>1/2&gt;</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "double" })}>×2</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "halve" })}>×1/2</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "shift", frames: -sr / 1000 })}>Reduce</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "shift", frames: sr / 1000 })}>Enlarge</button>
            <button type="button" style={btnCss} onClick={() => gridOp({ op: "confirm" })}>CONFIRM</button>
          </div>
        ) : null}
        <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={grid || popup ? 54 : 62} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
          cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={view} />
        {/* info row: PLAYER, TIME / REMAIN, TEMPO, BPM */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 16, padding: "0 1px" }}>
          <div style={{ border: "0.4px solid #e6e8ea", width: 12, height: 12.5, display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1 }}>
            <small style={{ fontSize: 2, color: "#bfc3c6", marginTop: 0.6 }}>PLAYER</small><b style={{ fontSize: 8, fontWeight: 400 }}>{n + 1}</b>
          </div>
          <button type="button" onClick={() => setOpt("timeMode", tm ? "TIME" : "REMAIN")} aria-label="Time mode" style={{ background: "none", border: 0, padding: 0, minHeight: 0, color: "#f4f6f8", fontFamily: "inherit", cursor: "pointer", textAlign: "left", lineHeight: 1 }}>
            <small style={{ display: "block", fontSize: 2.2, color: "#9aa0a6", letterSpacing: "0.06em" }}>{tm ? "REMAIN" : "TIME"}</small>
            <span style={{ fontSize: 10.5, fontWeight: 300 }}>{tm ? `−${fmtMs(remainS)}` : fmtMs(d?.position_s ?? 0)}</span>
          </button>
          <span style={{ flex: 1 }} />
          <div style={{ lineHeight: 1, textAlign: "right" }}>
            <small style={{ display: "block", fontSize: 2.2, color: "#9aa0a6" }}>TEMPO <span style={{ background: "#f4f6f8", color: "#000", padding: "0 1px", fontWeight: 700 }}>{range === 100 ? "WIDE" : `±${range}`}</span>{tempoReset && <span style={{ color: "#f4f6f8" }}> RESET</span>}</small>
            <span style={{ fontSize: 8, fontWeight: 300 }}>{`${pitch >= 0 ? "+" : "−"} ${Math.abs(pitch).toFixed(range === 100 ? 1 : 2)}`}<small style={{ fontSize: 3 }}>%</small></span>
          </div>
          <div style={{ border: "0.4px solid #e6e8ea", height: 12.5, padding: "0 1.6px", display: "flex", flexDirection: "column", lineHeight: 1, minWidth: 24 }}>
            <small style={{ fontSize: 2, color: "#bfc3c6", marginTop: 0.6 }}>BPM</small><b style={{ fontSize: 8.6, fontWeight: 400 }}>{d?.bpm ? d.bpm.toFixed(1) : "—"}</b>
          </div>
        </div>
        {/* overview with hot-cue markers; touching it moves the playback point during pause (or while the jog top is held in Vinyl mode) */}
        <div style={{ display: "flex", gap: 3, alignItems: "flex-end" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", height: 3.4, marginBottom: 0.4 }}>
              {hot.map((c, i) => <span key={i} style={{ width: 3.2, height: 3.2, fontSize: 2.4, fontWeight: 800, lineHeight: "3.2px", textAlign: "center", color: "#000", background: c ? padCol(i) : "transparent", border: `0.3px solid ${c ? padCol(i) : "#555"}`, boxSizing: "border-box" }}>{"ABCDEFGH"[i]}</span>)}
            </div>
            <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={18} resolution={4}
              frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues}
              onSeek={(f) => { if (!playing || (vinyl && jogTouched.current)) send({ action: "seek", frame: f }); else notify(NA("Touch Cue (monitoring another part of the playing track in the headphones) needs the host to preview a deck's own track into the cue bus; the app only previews rendered transitions today. Pause (or hold the jog top in Vinyl mode) to move the playback point"), "err"); }} />
          </div>
          <div style={{ lineHeight: 1, textAlign: "right", minWidth: 14 }}>
            {d?.keylock && <b style={{ display: "block", fontSize: 3.2, color: "#ff3b30" }}>MT</b>}
            <small style={{ display: "block", fontSize: 2, color: "#bfc3c6" }}>KEY{keyShift ? ` ${keyShift > 0 ? "+" : ""}${keyShift}` : ""}{keySync ? " SYNC" : ""}</small>
            <b style={{ fontSize: 7, fontWeight: 600, color: keyShift ? "#7fd0ff" : undefined }}>{shownKey ?? "—"}</b>
          </div>
        </div>
      </> : (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div style={{ display: "flex", gap: 2, alignItems: "center", fontSize: 3.2, fontWeight: 700, borderBottom: "0.3px solid #3a3e42", paddingBottom: 0.8 }}>
            <span>{({ source: "SOURCE", browse: "BROWSE — SUBMOTIF Library", tag: "TAG LIST", playlist: "PLAYLIST", crate: `PLAYLIST — ${crates.find((c) => c.id === crateId)?.name ?? ""}`, search: "SEARCH", filter: "TRACK FILTER — EDIT", shortcut: "SHORTCUT", utility: "UTILITY" } as Record<Page, string>)[page]}</span>
            {filterOn && ["browse", "tag", "crate", "search"].includes(page) && <span style={{ fontSize: 2.4, color: "#7fd0ff" }}>FILTER</span>}
            <span style={{ flex: 1 }} />
            {page === "tag" && tagMenu && <button type="button" style={btnCss} onClick={async () => { const c = await refreshTags(); if (c) { await api.setCrateMembers(c.id, []).catch((e) => notify(errText(e), "err")); setTagged(new Set()); openList("tag"); } setTagMenu(false); }}>REMOVE ALL TRACKS</button>}
          </div>
          {page === "search" && <input aria-label="Search tracks" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…"
            style={{ fontSize: 3.4, height: 6, margin: "1px 0", background: "#15171a", color: "#fff", border: "0.3px solid #4a4e52", padding: "0 1.5px", fontFamily: "inherit" }} />}
          {page === "shortcut" && <div style={{ fontSize: 2.4, color: "#9aa0a6" }}>Device information: SUBMOTIF Library (local)</div>}
          <div role="listbox" aria-label="Screen list" style={{ overflow: "hidden", flex: 1 }}>
            {rows.length === 0 && <div style={{ color: "#7b8086", fontSize: 3, padding: 2 }}>{page === "tag" ? "No tracks in the Tag List" : "No items"}</div>}
            {rows.slice(Math.max(0, cursor - 7), Math.max(0, cursor - 7) + 14).map((r, k) => {
              const i = Math.max(0, cursor - 7) + k;
              return (
                <div key={i} role="option" aria-selected={i === cursor} onClick={() => { setCursor(i); r.act(); }}
                  style={{ display: "flex", gap: 2, padding: "0.5px 1.5px", fontSize: 3.3, cursor: "pointer", background: i === cursor ? "#2a5bd6" : "transparent", whiteSpace: "nowrap" }}>
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{r.label}</span><span style={{ color: i === cursor ? "#fff" : "#9aa0a6" }}>{r.sub}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const padsLive = has;
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) loadTrack(id); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />

        {/* screen-bezel keys: each opens its screen; pressing it again returns to the waveform screen */}
        {key(62.6, 18.8, 27.7, 7.2, "SOURCE", { size: 2.9, textColor: "#e8e8e8", lit: page === "source", color: "#3a3f45", litText: "#ffffff", onClick: () => pageKey("source") })}
        {key(97.9, 18.8, 27.7, 7.2, "BROWSE", { size: 2.9, textColor: BLUE, lit: page === "browse", color: "#16244a", litText: "#6f9bff", onClick: () => pageKey("browse") })}
        {key(133.2, 18.8, 27.7, 7.2, "TAG LIST", { size: 2.9, textColor: BLUE, lit: page === "tag", color: "#16244a", litText: "#6f9bff", onClick: () => pageKey("tag") })}
        {key(168.5, 18.8, 27.7, 7.2, "PLAYLIST", { size: 2.9, textColor: BLUE, lit: page === "playlist" || page === "crate", color: "#16244a", litText: "#6f9bff", onClick: () => pageKey("playlist") })}
        {key(203.8, 18.8, 27.7, 7.2, "SEARCH", { size: 2.9, textColor: BLUE, lit: page === "search", color: "#16244a", litText: "#6f9bff", onClick: () => pageKey("search") })}
        <SPush x={239.1} y={18.8} w={27.7} h={7.2} rx={1} label="MENU" size={2.9} fill="url(#cdjx-key)" ring="#111" ringWidth={0.5} textColor="#e8e8e8" color="#3a3f45" litText="#fff"
          lit={page === "utility"} aria="Menu (hold: Utility)" title="MENU: press on the Tag List for its menu; press and hold for the UTILITY settings"
          onDown={() => startHold(() => { setPage("utility"); setCursor(0); })}
          onUp={() => { if (endHold()) return; if (page === "utility") setPage("wave"); else if (page === "tag") setTagMenu((m) => !m); }} />

        <SScreen x={58} y={37} w={213} h={134}>{screen}</SScreen>

        {/* encoder pod: power, BACK, TAG TRACK, rotary, TRACK FILTER, SHORTCUT */}
        <SPush cx={299.4} cy={72.8} r={3.2} label="" size={3.6} fill="#121214" ring="#121214" ringWidth={0.3} textColor="#d0d0d0" {...dead("power")} aria="Power" />
        <path d="M297.8 71.2a2.2 2.2 0 1 0 3.2 0M299.4 69.8v3" stroke="#d0d0d0" strokeWidth={0.45} fill="none" strokeLinecap="round" style={{ pointerEvents: "none" }} />
        {key(283.8, 86.6, 13.2, 11.8, "BACK", { size: 2.5, fill: "url(#cdjx-podkey)", textColor: "#e0e0e0", aria: "Back", disabled: page === "wave" && !popup && !grid,
          onClick: () => { if (popup) setPopup(null); else if (grid) setGrid(false); else if (page === "crate") openList("playlist"); else if (page === "filter") openList("browse"); else setPage("wave"); } })}
        <SPush x={298.2} y={86.6} w={15} h={11.8} rx={1} label={two(305.7, "TAG TRACK", "/ REMOVE", 1.2)} size={2.1} fill="url(#cdjx-podkey)" ring="#111" ringWidth={0.5} textColor="#e0e0e0"
          aria="Tag track / remove" disabled={!(page === "wave" ? d?.asset_id : highlighted)} title="Press: add/remove the track in the Tag List; on the Tag List, press and hold removes it"
          onDown={() => startHold(() => { if (page === "tag") tagToggle(highlighted, true); })}
          onUp={() => { if (endHold() || page === "tag") return; tagToggle(page === "wave" ? d?.asset_id ?? undefined : highlighted); }} />
        <SKnob x={297.5} y={119.5} r={10.4} aria={listPage ? "Rotary selector (cursor)" : grid ? "Rotary selector (beatgrid)" : "Rotary selector (waveform zoom)"}
          value={rotVal} min={rotMin} max={rotMax} def={listPage ? cursor : grid ? gridAcc : 8}
          onChange={(x) => {
            const v = x > rotVal ? Math.max(Math.round(x), rotVal + 1) : x < rotVal ? Math.min(Math.round(x), rotVal - 1) : rotVal;  // detented: every move is ≥ one click
            if (listPage) setCursor(Math.max(0, Math.min(rows.length - 1, v)));
            else if (grid) { const dlt = v - gridAcc; setGridAcc(v); if (dlt) gridOp({ op: "shift", frames: (dlt * sr) / 1000 }); }
            else setZoom(Math.max(2, Math.min(32, v)));
          }}
          format={(x) => (listPage ? `item ${Math.round(x) + 1} of ${rows.length}` : grid ? `grid ${Math.round(x)} ms` : `zoom ${Math.round(x)} beats`)}
          skirt="#0b0b0c" ring="#2a2a2a" tick="none" face="url(#cdjx-cone)" capFill="url(#cdjx-cone)" capScale={1.2} pointer="#f0f0f0" />
        <circle cx={297.5} cy={119.5} r={9.8} fill="none" stroke="#f4f4f4" strokeWidth={1.6} style={{ pointerEvents: "none" }} />
        <SPush cx={297.5} cy={119.5} r={3.6} label="" aria="Rotary selector press (hold: Grid Adjust)" fill="transparent" ring="transparent" ringWidth={0}
          title="Press: select the highlighted item. Press and hold on the waveform screen: Grid Adjust mode"
          onDown={rotaryDown} onUp={rotaryUp} />
        <SPush x={283.8} y={139.6} w={13.2} h={18.6} rx={1} label={<><tspan x={290.4} dy={-2.6}>• TRACK</tspan><tspan x={290.4} dy={2.5}>FILTER</tspan><tspan x={290.4} dy={2.5}>━ EDIT</tspan></>}
          size={2.1} fill="url(#cdjx-podkey)" ring="#111" ringWidth={0.5} textColor="#e0e0e0" color="#16244a" litText="#9fc0ff" lit={filterOn}
          aria="Track filter (hold: edit)" title="Press: narrow the browse lists by the filter conditions; press and hold: edit the conditions"
          onDown={() => startHold(() => { setPage("filter"); setCursor(0); })}
          onUp={() => { if (endHold()) return; setFilterOn((f) => !f); ctxList.current = []; if (["browse", "tag", "crate", "search"].includes(page)) window.setTimeout(() => openList(page as Page, crateId), 0); }} />
        {key(298.2, 139.6, 15, 18.6, two(305.7, "SHORT", "CUT", 1.2), { size: 2.3, fill: "url(#cdjx-podkey)", textColor: "#e0e0e0", color: "#3a3f45", litText: "#fff", lit: page === "shortcut",
          aria: "Shortcut", onClick: () => { setCursor(0); setPage((p) => (p === "shortcut" ? "wave" : "shortcut")); } })}

        {/* left column */}
        <rect x={9.2} y={77} width={21} height={63.5} fill="transparent"><title>{NA("USB media slots — tracks come from the Library")}</title></rect>
        {[102.4, 146.4].map((y, k) => <SPush key={y} x={16} y={y} w={8} h={3.6} rx={0.8} label="" aria={`USB ${k + 1} stop (unload the track)`} fill="#0c0c0c" ring="#3a3a3a" ringWidth={0.4}
          disabled={!has || playing} onClick={eject} title={playing ? "USB STOP: not during playback" : "USB STOP: stop the medium and unload the track (the Library stands in for the USB device)"} />)}
        <SPush x={13} y={160.6} w={14} h={6} rx={0.8} label="QUANTIZE" size={2.3} aria="Quantize" lit={quantize} color={RED} textColor="#c94c5b" litText="#3a0606"
          fill="#2a1416" ring="#0c0c0c" ringWidth={0.5} onClick={() => setQuantize((q) => !q)} title={`QUANTIZE (${beatTxt(cfg.quantizeBeat)} beat)`} />
        <SPush x={13} y={173.6} w={14} h={6} rx={0.8} label="SLIP" size={2.8} aria="Slip" lit={d?.slip} blink={d?.slip_active} color={RED} textColor="#c94c5b" litText="#3a0606"
          fill="#2a1416" ring="#0c0c0c" ringWidth={0.5} disabled={!has} onClick={() => send({ action: "slip", on: !d?.slip })} />
        <SPush x={10} y={190} w={20.5} h={12.5} rx={1} label="◆" size={4.4} aria="Call / delete (held)" lit={callDel} color="#e8e8e8" textColor="#9a9a9a"
          fill="url(#cdjx-key)" ring="#0c0c0c" ringWidth={0.6} title="CALL/DELETE (tap to hold): + HOT CUE deletes it, + BEAT JUMP changes the beat value; with Hot Cue Auto Load off, calls up hot cues"
          onClick={() => setCallDel((s) => !s)} />

        {/* hot cue pads A–H */}
        {hot.map((c, i) => {
          const x = 57 + i * 28.1, lit = !!c && isCalled(c);
          const blink = (callMode && !!c && !called.has(c.id)) || (slipBlink && lit);
          return (
            <g key={i}>
              <SPush x={x} y={190} w={20.4} h={12.4} rx={1.2} label="" color="#3a3a3c" fill="url(#cdjx-pad)" ring="#0d0d0d" ringWidth={0.7} lit={false} blink={blink} disabled={!padsLive}
                aria={c ? `Hot cue ${"ABCDEFGH"[i]}${isLoopCue(c) ? " (loop)" : ""} (CALL/DELETE or Shift deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`}
                onDown={() => padDown(i)} onUp={() => padUp(i)} />
              <g style={{ pointerEvents: "none" }}>
                <text x={x + 2.6} y={195.2} fontSize={2.7} fontWeight={700} fill={lit ? padCol(i) : "#6a6a6c"}>{"ABCDEFGH"[i]}</text>
                <rect x={x + 2.4} y={199.1} width={15.6} height={1.1} rx={0.4} fill={lit ? padCol(i) : "#4a4a4c"} opacity={lit ? 1 : 0.5} filter={lit ? "url(#glow)" : undefined} />
              </g>
            </g>
          );
        })}

        {/* loop section */}
        <SPush cx={20} cy={220} r={6.9} label="" aria="Loop in / cue (hold: 4-beat loop; during a loop: IN ADJUST)" fill="url(#cdjx-dark)" ring={ORANGE} ringWidth={1.7} color={ORANGE}
          disabled={!has} lit={d?.loop_active || (loopIn != null)} blink={adjust === "in" || (slipBlink && playing)} onDown={loopInDown} onUp={loopInUp} />
        <SPush cx={44} cy={220} r={6.9} label="" aria="Loop out (during a loop: OUT ADJUST)" fill="url(#cdjx-dark)" ring={ORANGE} ringWidth={1.7} color={ORANGE}
          disabled={!has || (loopIn == null && !d?.loop_active)} lit={d?.loop_active} blink={adjust === "out"} onClick={loopOut} />
        <SPush cx={72.5} cy={220} r={6.2} label="●" size={4.6} aria="Reloop / exit" fill="#060606" ring="#2e2e30" ringWidth={1.2} color={ORANGE} textColor="#ffb000"
          disabled={!has || !(d && d.loop_end_s > d.loop_start_s)} lit={d?.loop_active}
          onClick={() => { send(d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); setAdjust(null); }} />
        <SPush cx={19.5} cy={244.5} r={4.7} label="4" size={4.4} aria="4 beat loop (1/2X while looping)" fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} color={ORANGE} textColor="#e7a840"
          disabled={!d?.grid_valid} blink={slipBlink && playing} onClick={() => loopBeats(4)} title="4 BEAT LOOP; while looping: 1/2X" />
        <SPush cx={43.5} cy={244.5} r={4.7} label="8" size={4.4} aria="8 beat loop (2X while looping)" fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} color={ORANGE} textColor="#e7a840"
          disabled={!d?.grid_valid} blink={slipBlink && playing} onClick={() => loopBeats(8)} title="8 BEAT LOOP; while looping: 2X" />
        {key(13, 261, 14, 11.2, "◀", { size: 3, aria: callDel ? "Beat jump value down" : `Jump back ${beatTxt(jumpBeats)} beats`, disabled: !d?.grid_valid && !callDel,
          onClick: () => (callDel ? setOpt("beatJump", BJ_VALUES[Math.max(0, BJ_VALUES.indexOf(jumpBeats) - 1)]) : send({ action: "beat_jump", beats: -jumpBeats })) })}
        {key(37, 261, 14, 11.2, "▶", { size: 3, aria: callDel ? "Beat jump value up" : `Jump forward ${beatTxt(jumpBeats)} beats`, disabled: !d?.grid_valid && !callDel,
          onClick: () => (callDel ? setOpt("beatJump", BJ_VALUES[Math.min(BJ_VALUES.length - 1, BJ_VALUES.indexOf(jumpBeats) + 1)]) : send({ action: "beat_jump", beats: jumpBeats })) })}

        {/* SLIP REV / FWD / REV lever */}
        <rect x={15.6} y={lever} width={12.4} height={5.6} rx={0.8} fill={d?.reverse || slipRev ? "#5a2a30" : "#3a3a3c"} stroke="#0a0a0a" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <rect x={16.6} y={lever + 1.6} width={10.4} height={1.2} fill={d?.reverse || slipRev ? "#ff4a62" : "#58585a"} style={{ pointerEvents: "none" }} />
        <SPush x={31} y={289.4} w={15.6} h={5.6} rx={0.4} label="SLIP REV" size={2.4} aria="Slip reverse (hold)" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#bdbdbd" color="#050505" litText="#ffffff"
          lit={slipRev} disabled={!has} onDown={slipRevDown} onUp={slipRevUp} />
        <SPush x={31} y={295.6} w={15.6} h={5.6} rx={0.4} label="FWD" size={2.5} aria="Direction forward" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#9a9a9a" color="#050505" litText="#ffffff"
          lit={has && !d?.reverse} disabled={!has} onClick={() => send({ action: "reverse", on: false })} />
        <SPush x={31} y={301.8} w={15.6} h={5.6} rx={0.4} label="REV" size={2.5} aria="Direction reverse" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#9a2a3c" color="#050505" litText="#ff4a62"
          lit={d?.reverse && !slipRev} disabled={!has} onClick={() => send({ action: "reverse", on: true })} />

        {dot(21.5, 333.5, 5.3, "|◀◀", { aria: "Track search back (twice: previous track)", fill: "url(#cdjx-cone)", textColor: "#ffffff",
          onDown: () => { trackHeld.current = -1; trackAcc.current = 0; }, onUp: () => { trackHeld.current = 0; }, onClick: trackBack })}
        {dot(40, 333.5, 5.3, "▶▶|", { aria: "Track search forward (next track)", fill: "url(#cdjx-cone)", textColor: "#ffffff",
          onDown: () => { trackHeld.current = 1; trackAcc.current = 0; }, onUp: () => { trackHeld.current = 0; }, onClick: () => trackStep(1) })}
        {dot(21.5, 358.5, 5.3, "◀◀", { aria: "Search back", disabled: !has, fill: "url(#cdjx-cone)", textColor: "#ffffff", onDown: () => searchDown(-1), onUp: searchUp })}
        {dot(40, 358.5, 5.3, "▶▶", { aria: "Search forward", disabled: !has, fill: "url(#cdjx-cone)", textColor: "#ffffff", onDown: () => searchDown(1), onUp: searchUp })}

        {/* CUE and PLAY/PAUSE */}
        <SPush cx={30} cy={394.5} r={15.4} label="CUE" color="url(#cdjx-cone)" ring="#f2a52a" ringWidth={2.2} fill="url(#cdjx-cone)" textColor="#e0e0e0" litText="#ffffff" size={4.2} aria="Cue"
          disabled={!has} lit={atCue && !playing} blink={has && !playing && !atCue}
          onDown={() => { if (paused) { send({ action: "scratch", touch: false, speed: 0 }); setPaused(false); } send({ action: "cue_down" }); }} onUp={() => send({ action: "cue_up" })} />
        <SPush cx={30} cy={437.5} r={15.4} label="▶/❚❚" color="url(#cdjx-cone)" ring="#2fd25a" ringWidth={2.2} fill="url(#cdjx-cone)" textColor="#e0e0e0" litText="#ffffff" size={4} aria={playing && !paused ? "Pause" : "Play"}
          disabled={!has} lit={playing && !paused} blink={has && (!playing || paused)} onClick={playPause} />
        {[394.5, 437.5].map((cy) => <circle key={cy} cx={30} cy={cy} r={14.1} fill="none" stroke="#050505" strokeWidth={0.9} style={{ pointerEvents: "none" }} />)}

        {/* jog wheel: platter top = scratch (Vinyl) / bend (CDJ), ring = bend; adjust modes and held buttons reroute it */}
        <SJog cx={JX} cy={JY} r={93} innerR={31} n={n} d={d} tr={jogTr} vinyl={vinyl} sensitivity={1.5 - jogAdj} color={color} />
        <JogFace d={d} vinyl={vinyl} frac={frac} cueS={has ? d?.cue_s ?? null : null} warn={cfg.jogRing && playing && has && remainS < 30} lcd={cfg.jogLcd} />

        {/* cue/loop call, delete, memory */}
        {dot(208, 219.5, 3.6, "◀", { aria: d?.loop_active ? "Loop 1/2X" : "Cue/loop call previous", disabled: !d?.loop_active && !memories.length, onClick: () => callPress(-1), size: 2.2 })}
        {dot(226, 219.5, 3.6, "▶", { aria: d?.loop_active ? "Loop 2X" : "Cue/loop call next", disabled: !d?.loop_active && !memories.length, onClick: () => callPress(1), size: 2.2 })}
        {dot(242, 219.5, 4.6, "", { aria: "Delete memory cue/loop", ring: "#3a3a3c", ringWidth: 0.8, disabled: !curMemory, onClick: deletePress, title: "DELETE: deletes the called-up memory cue / loop" })}
        {dot(255.8, 219.5, 3.4, "", { aria: "Memory (save cue/loop)", disabled: !has, onClick: memoryPress, title: "MEMORY: saves the cue point (or the playing loop)" })}

        <SKnob x={243} y={247} r={5.2} aria="Jog feel" value={jogAdj} min={0} max={1} def={0.5} onChange={setJogAdj} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")}
          skirt="#1b1b1c" ring="#1b1b1c" tick="#d0d0d0" face="url(#cdjx-cone)" capFill="#2a2a2a" pointer="#f2f2f2" />
        <SKnob x={300} y={195.5} r={6.4} aria="Vinyl speed adjust" value={vsa} min={0} max={1} def={0} onChange={setVsa} disabled={!vinyl}
          title={vinyl ? `VINYL SPEED ADJUST (${cfg.vinylAdjust}): ${(vsa * 3).toFixed(1)} s` : "VINYL SPEED ADJUST works in Vinyl mode"}
          format={(x) => `${(x * 3).toFixed(1)} s ${cfg.vinylAdjust}`} skirt="#1f1f20" ring="#1f1f20" tick="#d0d0d0" face="url(#cdjx-cone)" capFill="#2a2a2a" pointer="#f2f2f2" />

        {/* VINYL/CDJ indicator + JOG MODE */}
        <g style={{ pointerEvents: "none" }}>
          <rect x={286.4} y={213.3} width={15.4} height={13} rx={0.8} fill="#030303" />
          <path d="M286.4 226.3 L301.8 213.3 V226.3 Z" fill="#000" opacity={0.6} />
          <text x={294.1} y={218.5} fontSize={2.7} fontWeight={800} fill={vinyl ? "#3f6fe0" : "#22305a"} textAnchor="middle">VINYL</text>
          <text x={294.1} y={224.1} fontSize={2.7} fontWeight={800} fill={vinyl ? "#4d5a1f" : "#c7dd5f"} textAnchor="middle">CDJ</text>
        </g>
        {key(303.6, 213.3, 13, 13, two(310.1, "JOG", "MODE", 1.4), { size: 2.6, aria: `Jog mode (${vinyl ? "Vinyl" : "CDJ"})`, fill: "#1d1d1f", lit: false, onClick: () => setVinyl((v) => !v), title: "JOG MODE: VINYL / CDJ" })}

        {/* sync section */}
        <SPush x={287.2} y={240.6} w={12} h={11} rx={1} label={two(293.2, "BEAT", "SYNC", 1.4)} size={2.6} fill="#262628" ring="#111" ringWidth={0.5} textColor="#e6e6e6" color="#1d3a52" litText="#d8f0ff"
          aria="Beat sync (hold: Instant Doubles)" disabled={!has && !master} lit={d?.sync} onDown={syncDown} onUp={syncUp} />
        {key(305.4, 240.6, 12, 11, "MASTER", { size: 2.4, aria: "Tempo master", fill: "#262628", textColor: "#9a7a30", color: "#4a3208", litText: "#ffbe3a", disabled: !has, lit: d?.is_master,
          onClick: () => { if (!d?.is_master) send({ action: "master" }); }, title: d?.is_master ? "This deck is the sync master (the engine hands it over when another deck's MASTER is pressed)" : "MASTER: make this deck the sync master" })}
        {key(291, 258.4, 19.5, 7.6, "KEY SYNC", { size: 2.4, fill: "#0b1a33", textColor: BLUE, color: "#13306a", litText: "#9fc0ff", aria: "Key sync", lit: keySync,
          disabled: !has || (!keySync && !keyShift && !masterKey), onClick: keySyncPress, title: "KEY SYNC: shift to the sync master's key (least change); press again to reset" })}

        {/* tempo */}
        {dot(302, 294, 3.4, "", { aria: `Tempo range ${range === 100 ? "WIDE" : range}`, fill: "url(#cdjx-dark)", ring: "#4a4a4c",
          onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO ±6 (0.02%) / ±10 (0.05%) / ±16 (0.05%) / WIDE ±100% (0.5%)" })}
        {dot(302, 316, 3.4, "●", { aria: "Master tempo", size: 2.6, fill: "url(#cdjx-dark)", textColor: "#4a1614", color: "url(#cdjx-dark)", litText: "#ff3b30", ring: "#4a4a4c", disabled: !has, lit: d?.keylock, onClick: masterTempo })}
        {dot(269, 387, 4.3, "", { aria: "Tempo reset", fill: "url(#cdjx-dark)", ring: "#58585a", ringWidth: 1, lit: tempoReset, color: "url(#cdjx-dark)", disabled: !has, onClick: toggleTempoReset,
          title: "TEMPO RESET: play at the original speed regardless of the slider (indicator lit)" })}
        <rect x={281.4} y={386.6} width={3.8} height={1.6} rx={0.6} fill={zeroLit ? "#f4f4f4" : "#4a4a4a"} style={{ pointerEvents: "none" }} />
        <SFader x={300.8} y={337.5} w={1.8} h={100} aria={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, slider))} min={-range} max={range} def={0} invert centerDetent
          onChange={has ? moveSlider : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent${d?.sync ? " (Beat Sync controls the tempo)" : tempoReset ? " (Tempo Reset on)" : ""}`} capw={16} caph={17} tickSide="none"
          capFill="url(#cdjx-fcap)" capLine="#e6e6e6" slotFill="#2a2a2a" />
        <g style={{ pointerEvents: "none" }} transform={`translate(0 ${capY})`}>
          <rect x={293.7} y={-8} width={16} height={3.4} rx={0.8} fill="#3c3c3e" opacity={0.9} />
          <rect x={293.7} y={4.6} width={16} height={3.4} rx={0.8} fill="#2e2e30" opacity={0.9} />
          <path d="M293.9 -4.4H309.5M293.9 4.4H309.5" stroke="#0c0c0c" strokeWidth={0.5} />
        </g>
      </Unit>
    </div>
  );
}
