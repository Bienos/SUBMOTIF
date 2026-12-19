// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) CDJ-3000 multi player top panel.
// Geometry: measured from the official top-down product image (329 mm body width; 453 mm overall depth per the
// operating instructions' specifications, including the raised 9-inch touch-screen module); colours sampled from the
// same image. No manufacturer or software logos are drawn. Behaviour follows the CDJ-3000 Operating Instructions;
// controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, Crate, CueInfo, DeckView, errText, fmtTime, GridOp, TrackDetail, TrackSummary, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";
import { NA, PlayerProps } from "./common";

// Hot-cue colours as printed on the reference pads (A–H) — used when HOT CUE COLOR is ON.
const PAD = ["#e5534b", "#3fc7e0", "#9be03a", "#b58be6", "#3dd65a", "#f0a12a", "#2f8fe8", "#e6e04a"];
const RANGES = [6, 10, 16, 100]; // ±6 / ±10 / ±16 / WIDE (±100%)

const W = 329, H = 453;
const JX = 165, JY = 309; // jog centre
const ORANGE = "#fdb22f", BLUE = "#1d9bf0", RED = "#f03035", LEG = "#cfcfcf", GREEN = "#30d158";

// Unit-specific paints (ids prefixed c3k-).
const BG = `<defs>
<linearGradient id="c3k-body" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3c3c3d"/><stop offset=".35" stop-color="#262627"/><stop offset=".7" stop-color="#1b1b1c"/><stop offset="1" stop-color="#151516"/></linearGradient>
<linearGradient id="c3k-plate" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6c6c6d"/><stop offset=".5" stop-color="#4c4c4d"/><stop offset="1" stop-color="#3a3a3b"/></linearGradient>
<linearGradient id="c3k-rplate" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#202021"/><stop offset="1" stop-color="#1a1a1b"/></linearGradient>
<linearGradient id="c3k-module" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8a8a8b"/><stop offset=".05" stop-color="#4a4a4b"/><stop offset=".4" stop-color="#3a3a3b"/><stop offset="1" stop-color="#2c2c2d"/></linearGradient>
<linearGradient id="c3k-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1f1f20"/><stop offset=".25" stop-color="#0c0c0d"/><stop offset="1" stop-color="#050505"/></linearGradient>
<linearGradient id="c3k-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4a4c"/><stop offset=".5" stop-color="#2c2c2e"/><stop offset="1" stop-color="#222224"/></linearGradient>
<linearGradient id="c3k-bkey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3b"/><stop offset="1" stop-color="#1e1e1f"/></linearGradient>
<linearGradient id="c3k-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3e3e40"/><stop offset="1" stop-color="#2e2e30"/></linearGradient>
<linearGradient id="c3k-podkey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6c6c6d"/><stop offset=".5" stop-color="#4c4c4d"/><stop offset="1" stop-color="#3a3a3b"/></linearGradient>
<radialGradient id="c3k-podring" cx="35%" cy="30%" r="80%"><stop stop-color="#5a5a5b"/><stop offset=".5" stop-color="#2a2a2b"/><stop offset="1" stop-color="#151516"/></radialGradient>
<linearGradient id="c3k-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3a3a3a"/><stop offset=".28" stop-color="#a6a6a6"/><stop offset=".5" stop-color="#4a4a4a"/><stop offset=".72" stop-color="#9a9a9a"/><stop offset="1" stop-color="#2e2e2e"/></linearGradient>
<radialGradient id="c3k-dark" cx="40%" cy="35%" r="70%"><stop stop-color="#4a4c4d"/><stop offset="1" stop-color="#151617"/></radialGradient>
<radialGradient id="c3k-orange" cx="40%" cy="35%" r="70%"><stop stop-color="#ffd55a"/><stop offset=".7" stop-color="#fdb22f"/><stop offset="1" stop-color="#d98a10"/></radialGradient>
<radialGradient id="c3k-orange-off" cx="40%" cy="35%" r="70%"><stop stop-color="#6a5326"/><stop offset="1" stop-color="#3a2a10"/></radialGradient>
<radialGradient id="c3k-platter" cx="50%" cy="50%" r="50%"><stop stop-color="#101010"/><stop offset=".5" stop-color="#0a0a0a"/><stop offset=".95" stop-color="#121212"/><stop offset="1" stop-color="#1e1e1e"/></radialGradient>
<linearGradient id="c3k-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity="0"/><stop offset=".42" stop-color="#ffffff" stop-opacity="0"/><stop offset=".48" stop-color="#ffffff" stop-opacity=".09"/><stop offset=".6" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
<linearGradient id="c3k-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e8e8e8"/><stop offset=".3" stop-color="#8a8a8a"/><stop offset=".55" stop-color="#d0d0d0"/><stop offset=".8" stop-color="#f2f2f2"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient>
<radialGradient id="c3k-bump" cx="40%" cy="34%" r="70%"><stop stop-color="#626264"/><stop offset=".5" stop-color="#3e3e40"/><stop offset=".9" stop-color="#2a2a2b"/><stop offset="1" stop-color="#232324"/></radialGradient>
<linearGradient id="c3k-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4c4c4c"/><stop offset=".3" stop-color="#2a2a2a"/><stop offset=".5" stop-color="#3c3c3c"/><stop offset=".7" stop-color="#232323"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="c3k-blue" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0b5fa0"/><stop offset=".5" stop-color="#1890e0"/><stop offset="1" stop-color="#0b5fa0"/></linearGradient>
<radialGradient id="c3k-art" cx="40%" cy="35%" r="75%"><stop stop-color="#ff4fa8"/><stop offset=".55" stop-color="#c0207a"/><stop offset="1" stop-color="#3a0a2a"/></radialGradient>
<pattern id="c3k-brush" width="3" height="60" patternUnits="userSpaceOnUse"><rect width="3" height="60" fill="none"/><path d="M0.4 0V60M1.3 0V60M2.1 0V60" stroke="#ffffff" stroke-width="0.12" opacity="0.05"/><path d="M0.9 0V60M2.6 0V60" stroke="#000000" stroke-width="0.15" opacity="0.18"/></pattern>
<clipPath id="c3k-jogdisp"><circle cx="${JX}" cy="${JY}" r="33.2"/></clipPath>
</defs>`;

/** Static, non-interactive artwork of the panel (body, module, plates, printed legends and housings). */
function Panel() {
  const dash = (x0: number, x1: number, y: number) => <path d={`M${x0} ${y}H${x1}`} stroke="#bdbdbd" strokeWidth={0.45} />;
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* body and front lip */}
      <rect x={0} y={27.6} width={W} height={424.4} rx={2.5} fill="url(#c3k-body)" stroke="#060606" strokeWidth={0.5} />
      <rect x={0} y={27.6} width={W} height={415} rx={2.5} fill="url(#c3k-brush)" />
      <rect x={0.3} y={443} width={W - 0.6} height={8.8} rx={1.5} fill="#2c2c2d" />
      <path d="M70 443.2h188" stroke="#4a4a4b" strokeWidth={0.5} />
      <path d={`M0.5 443H${W - 0.5}`} stroke="#0c0c0c" strokeWidth={0.5} />
      {/* left plate (USB / SD / TIME MODE / SLIP / QUANTIZE) */}
      <rect x={1.5} y={29} width={47} height={121.5} rx={1.5} fill="url(#c3k-plate)" stroke="#121212" strokeWidth={0.6} />
      <rect x={1.5} y={29} width={47} height={121.5} rx={1.5} fill="url(#c3k-brush)" />
      {/* right column plate */}
      <rect x={281} y={29} width={46.5} height={121.5} rx={1.5} fill="url(#c3k-rplate)" stroke="#0c0c0c" strokeWidth={0.5} />

      {/* screen module: rear top, bezel band with keys, glass */}
      <rect x={50} y={0} width={230} height={8} rx={1.5} fill="#1d1d1e" />
      <rect x={50} y={6} width={230} height={147} rx={2} fill="url(#c3k-module)" stroke="#0a0a0a" strokeWidth={0.6} />
      <rect x={265} y={29.5} width={15} height={123} fill="#222223" />
      <path d="M265 29.5L280 25V153H265Z" fill="#1c1c1d" opacity={0.7} />
      <rect x={52} y={29.5} width={213} height={117} rx={1} fill="url(#c3k-glass)" stroke="#000" strokeWidth={0.5} />
      <rect x={52} y={146.5} width={213} height={6} fill="#151516" />
      <path d="M50.4 29.3H280" stroke="#111" strokeWidth={0.5} />
      <Label x={255.4} y={14.2} size={2.6} fill={LEG} weight={600}>━ UTILITY</Label>

      {/* left plate print and housings */}
      <rect x={7.4} y={34.1} width={21.1} height={14.5} rx={1.4} fill="#0e0e0f" stroke="#1d3a55" strokeWidth={0.9} />
      <rect x={9.8} y={36.5} width={16.3} height={9.7} rx={0.8} fill="#2a2a2b" />
      <rect x={12.8} y={39.6} width={10.3} height={3.6} rx={0.4} fill="none" stroke="#8a8a8a" strokeWidth={0.4} />
      <Label x={18} y={52.6} size={2.1} fill="#e6e6e6" weight={600}>5V ⎓ 1A</Label>
      <path d="M15.2 55.6h5.6M20.8 55.6l-1 -0.8M17 55.6l-0.8 -1h-0.8M18.6 55.6l0.8 1h0.8" stroke="#e6e6e6" strokeWidth={0.35} fill="none" />
      <g stroke="#ededed" strokeWidth={0.4} fill="none"><rect x={34} y={31.2} width={5} height={3.2} rx={0.3} /><path d="M33 35.2h7" /></g>
      <path d="M35.2 37.6h2.8" stroke="#ededed" strokeWidth={0.6} />
      <Label x={36.6} y={41.3} size={2.6} fill="#f0f0f0" weight={600}>USB</Label>
      <Label x={36.6} y={44.9} size={2.6} fill="#f0f0f0" weight={600}>STOP</Label>
      <circle cx={36.7} cy={57.8} r={5.7} fill="#151516" stroke="#0a0a0a" strokeWidth={0.5} />
      <rect x={6.6} y={70.7} width={36.6} height={23.3} rx={2} fill="#1a1a1b" stroke="#0a0a0a" strokeWidth={0.6} />
      <rect x={8.6} y={72.9} width={32.6} height={15.6} rx={1} fill="#333334" stroke="#121212" strokeWidth={0.4} />
      <rect x={14} y={89.9} width={23.1} height={1.3} rx={0.5} fill="#16324a" />
      <path d="M21.4 96.4v3.6h3.2v-4.6h-2.2z" stroke="#ededed" strokeWidth={0.35} fill="none" />
      <Label x={28.6} y={100} size={2.6} fill="#f0f0f0" weight={600} anchor="start">SD</Label>
      <circle cx={14.8} cy={112.4} r={0.45} fill="#ededed" />
      <Label x={14.8} y={116.6} size={2.3} fill="#f0f0f0" weight={600}>TIME</Label>
      <Label x={14.8} y={119.6} size={2.3} fill="#f0f0f0" weight={600}>MODE</Label>
      <path d="M34.4 112.4h2.8" stroke="#ededed" strokeWidth={0.6} />
      <Label x={35.8} y={116.6} size={2.3} fill="#f0f0f0" weight={600}>AUTO</Label>
      <Label x={35.8} y={119.6} size={2.3} fill="#f0f0f0" weight={600}>CUE</Label>
      <circle cx={25.3} cy={116} r={4.4} fill="#121213" stroke="#0a0a0a" strokeWidth={0.4} />

      {/* CALL/DELETE, HOT CUE */}
      <circle cx={7.6} cy={157} r={0.45} fill={LEG} />
      <Label x={9} y={158.6} size={2.4} fill={LEG} anchor="start" weight={600}>CALL /</Label>
      <rect x={18.8} y={156} width={11.4} height={3.4} rx={0.9} fill="none" stroke="#cfcfcf" strokeWidth={0.35} />
      <Label x={24.5} y={158.6} size={2.3} fill={LEG} weight={600}>DELETE</Label>
      {dash(34.5, 46, 167.3)}
      <path d="M50 157.6H151.5M178 157.6H279.6" stroke="#e2e2e2" strokeWidth={0.6} />
      <Label x={164.8} y={158.7} size={2.9} fill={LEG} weight={700}>HOT CUE</Label>

      {/* loop section print */}
      <Label x={18} y={182} size={2.8} fill={LEG} weight={600}>IN/CUE</Label>
      <Label x={43.2} y={182} size={2.8} fill={LEG} weight={600}>OUT</Label>
      <Label x={73.5} y={182} size={2.8} fill={LEG} weight={600}>RELOOP/EXIT</Label>
      {dash(27.8, 33.4, 191.5)}{dash(53, 63.4, 191.5)}{dash(83, 98.4, 191.5)}{dash(24.8, 36, 218.5)}{dash(50.2, 62, 218.5)}
      <Label x={99.6} y={192.6} size={2.8} fill={LEG} anchor="start" weight={600}>LOOP</Label>
      <Label x={63.6} y={219.6} size={2.8} fill={LEG} anchor="start" weight={600}>BEAT LOOP</Label>
      {[[17.75, 16.5, 204.5, "IN ADJUST"], [43.25, 19.5, 204.5, "OUT ADJUST"], [18, 8, 227.8, "1/2X"], [43.5, 8, 227.8, "2X"]].map(([x, w, y, t]) => (
        <g key={t as string}>
          <rect x={(x as number) - (w as number) / 2} y={(y as number) - 1.9} width={w as number} height={3.8} rx={0.7} fill="#cfcfd0" />
          <Label x={x as number} y={(y as number) + 0.85} size={2.1} fill="#262626" weight={700}>{t}</Label>
        </g>
      ))}
      <Label x={30.4} y={241.4} size={2.6} fill={LEG} weight={600}>BEAT</Label>
      <Label x={30.4} y={245} size={2.6} fill={LEG} weight={600}>JUMP</Label>

      {/* DIRECTION lever housing */}
      <Label x={28} y={262.8} size={2.7} fill={LEG} weight={600}>DIRECTION</Label>
      <rect x={9} y={265} width={37.5} height={22.5} rx={1.6} fill="#121213" stroke="#2c2c2d" strokeWidth={0.5} />
      <rect x={10.4} y={266.4} width={17.2} height={19.7} rx={0.8} fill="#1d1d1e" />
      <rect x={28.4} y={266.4} width={16.7} height={19.7} rx={0.6} fill="#050505" />
      <path d="M28.6 280L45 266.6V266.4H40Z" fill="#2a2a2b" opacity={0.6} />

      {/* TRACK SEARCH / SEARCH housings */}
      <Label x={28} y={301.6} size={2.7} fill={LEG} weight={600}>TRACK SEARCH</Label>
      <Label x={28} y={328.6} size={2.7} fill={LEG} weight={600}>SEARCH</Label>
      {[304.5, 331].map((y) => <rect key={y} x={9} y={y} width={37.5} height={16.5} rx={8.25} fill="#141415" stroke="#2c2c2e" strokeWidth={0.5} />)}
      <Label x={28} y={404} size={2.8} fill={LEG} weight={600}>PLAY / PAUSE</Label>

      {/* jog direction print */}
      <path d="M76 383Q82 396 97.5 402" stroke="#cfcfcf" strokeWidth={0.5} fill="none" />
      <path d="M98 402.2l-3 0.2 0.8 -1.6z" fill="#cfcfcf" />
      <Label x={82} y={395} size={2.6} fill={LEG} weight={600}>–</Label>
      <Label x={82} y={399.8} size={2.6} fill={LEG} weight={600}>REV</Label>
      <path d="M254 383Q248 396 232.5 402" stroke="#cfcfcf" strokeWidth={0.5} fill="none" />
      <path d="M232 402.2l3 0.2 -0.8 -1.6z" fill="#cfcfcf" />
      <Label x={247.5} y={395} size={2.6} fill={LEG} weight={600}>+</Label>
      <Label x={247.5} y={399.8} size={2.6} fill={LEG} weight={600}>FWD</Label>

      {/* right column print */}
      <path d="M298 33.3a2.3 2.3 0 1 0 2.4 0M299.2 31.6v2.6" stroke="#d8d8d8" strokeWidth={0.45} fill="none" strokeLinecap="round" />
      <path d="M271 49Q271 41 279 41H312Q320 41 320 49V119Q320 127 312 127H279Q271 127 271 119Z" fill="#0d0d0e" stroke="#2c2c2e" strokeWidth={0.5} />
      <Label x={300.4} y={136.4} size={2.6} fill="#d8d8d8" weight={700}><tspan fontStyle="italic">MP3/AAC/WAV/</tspan></Label>
      <Label x={300.4} y={140.6} size={2.6} fill="#d8d8d8" weight={700}><tspan fontStyle="italic">AIFF/FLAC/ALAC</tspan></Label>
      <Label x={300.6} y={153.2} size={2.7} fill={LEG} weight={600}>VINYL SPEED ADJ.</Label>
      <Label x={300.6} y={156.8} size={2} fill={LEG} weight={600}>TOUCH / BRAKE</Label>
      {Array.from({ length: 11 }, (_, i) => -135 + i * 27).map((a) => <circle key={a} cx={301.5 + 7 * Math.sin((a * Math.PI) / 180)} cy={166.4 - 7 * Math.cos((a * Math.PI) / 180)} r={0.32} fill="#d8d8d8" />)}
      <path d="M293.2 179.4h2.2v-3.2h2.2M305.4 176.2h2.2l2.6 3.2" stroke="#d8d8d8" strokeWidth={0.4} fill="none" />
      <Label x={222} y={182} size={2.7} fill={LEG} weight={600}>CUE/LOOP</Label>
      <Label x={222} y={185.6} size={2.7} fill={LEG} weight={600}>CALL</Label>
      <Label x={250.5} y={182} size={2.7} fill={LEG} weight={600}>DELETE</Label>
      <Label x={268.5} y={182} size={2.7} fill={LEG} weight={600}>MEMORY</Label>
      {dash(215.2, 224.8, 191.5)}{dash(233, 243.2, 191.5)}{dash(258, 263.4, 191.5)}
      <circle cx={250.5} cy={191.5} r={7} fill="#121213" stroke="#3a3a3c" strokeWidth={0.6} />
      <rect x={283} y={185} width={37} height={14.5} rx={1.6} fill="#121213" stroke="#2e2e30" strokeWidth={0.5} />
      <path d="M286.2 207.4v-1.8h1.6" stroke="#e0e0e0" strokeWidth={0.5} fill="none" /><path d="M288.6 207h2.4" stroke="#e0e0e0" strokeWidth={0.6} />
      <Label x={306.4} y={208} size={2.6} fill={LEG} weight={600}>INST. DOUBLES</Label>
      <rect x={283} y={212} width={37} height={33} rx={2} fill="#121213" stroke="#2e2e30" strokeWidth={0.5} />
      <Label x={255.5} y={210.8} size={2.7} fill={LEG} weight={600}>JOG ADJUST</Label>
      {Array.from({ length: 9 }, (_, i) => -135 + i * 33.75).map((a) => <circle key={a} cx={255.5 + 6.6 * Math.sin((a * Math.PI) / 180)} cy={221.6 - 6.6 * Math.cos((a * Math.PI) / 180)} r={0.32} fill="#d8d8d8" />)}
      <Label x={249.2} y={231.8} size={1.8} fill="#bdbdbd" weight={600}>LIGHT</Label>
      <Label x={262} y={231.8} size={1.8} fill="#bdbdbd" weight={600}>HEAVY</Label>
      <Label x={302} y={260.4} size={2.8} fill={LEG} weight={600}>TEMPO</Label>
      <Label x={302} y={263.8} size={2} fill="#bdbdbd" weight={600}>±6 / ±10 / ±16 / WIDE</Label>
      <Label x={302} y={284.4} size={2.7} fill={LEG} weight={600}>MASTER</Label>
      <Label x={302} y={287.8} size={2.7} fill={LEG} weight={600}>TEMPO</Label>
      <circle cx={271.5} cy={370.5} r={5.6} fill="#121213" stroke="#2e2e30" strokeWidth={0.5} />
      <Label x={271.5} y={381.2} size={2.1} fill={LEG} weight={600}>TEMPO</Label>
      <Label x={271.5} y={384.2} size={2.1} fill={LEG} weight={600}>RESET</Label>
      {/* tempo fader housing and scale */}
      <rect x={290.5} y={306.5} width={23.5} height={127.5} rx={2.6} fill="#1a1a1b" stroke="#050505" strokeWidth={0.7} />
      <rect x={292} y={308} width={20.5} height={124.5} rx={1.8} fill="#3a3a3b" stroke="#4a4a4c" strokeWidth={0.4} />
      {Array.from({ length: 41 }, (_, i) => 320.5 + i * 2.5).map((y, i) => <path key={y} d={`M293.6 ${y}H310.4`} stroke="#c8c8c8" strokeWidth={i % 4 === 0 ? 0.45 : 0.22} />)}
      <rect x={300.6} y={317} width={1.8} height={107.5} rx={0.9} fill="#050505" />
      <Label x={302.3} y={429.6} size={2.6} fill={LEG} weight={600}>TEMPO</Label>
      {Array.from({ length: 41 }, (_, i) => 320.5 + i * 2.5).filter((y) => Math.abs(y - 370.5) > 2 && y > 322 && y < 419).map((y) => <circle key={y} cx={287.5} cy={y} r={0.3} fill="#d0d0d0" />)}
      <Label x={287.5} y={321.6} size={2.8} fill={LEG} weight={700}>−</Label>
      <Label x={287.5} y={421.6} size={2.8} fill={LEG} weight={700}>+</Label>
      <Label x={289.8} y={371.6} size={2.8} fill={LEG} weight={700}>0</Label>
      <Label x={275.4} y={441.2} size={2.6} fill="#d0d0d0" weight={600}>MULTI PLAYER</Label>
      <Label x={305.6} y={441.6} size={5.4} fill="#d4d4d4" weight={800}>CDJ-3000</Label>
    </g>
  );
}

/** Knurled jog ring and the centre on-jog display, drawn above SJog (pointer-transparent). */
function JogFace({ d, vinyl, cueS, warn, lcd, ring, artTitle }: { d?: PlayerProps["d"]; vinyl: boolean; cueS: number | null; warn: boolean; lcd: number; ring: number; artTitle: string }) {
  const bumps = 26;
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const at = (r: number, a: number) => [JX + r * Math.sin((a * Math.PI) / 180), JY - r * Math.cos((a * Math.PI) / 180)];
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = at(r, a0), [x1, y1] = at(r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const tag = (t: string, a: number, on: boolean, col: string, r = 28.6) => {
    const [x, y] = at(r, a);
    const rotA = a > 90 && a < 270 ? a - 180 : a;
    return <text key={t} x={x} y={y + 0.9} fontSize={2.5} fontWeight={700} fill={on ? col : "#5a5a5a"} textAnchor="middle" transform={`rotate(${rotA} ${x} ${y})`}>{t}</text>;
  };
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* chrome outer rim */}
      <circle cx={JX} cy={JY} r={107} fill="none" stroke="url(#c3k-rim)" strokeWidth={7} />
      <circle cx={JX} cy={JY} r={110.5} fill="none" stroke="#0a0a0a" strokeWidth={0.6} />
      {/* knurled ring with dimples */}
      <circle cx={JX} cy={JY} r={95} fill="none" stroke="#2a2a2b" strokeWidth={17} />
      <circle cx={JX} cy={JY} r={103.4} fill="none" stroke="#0e0e0e" strokeWidth={0.6} />
      {Array.from({ length: bumps }, (_, i) => {
        const a = (i * 360) / bumps;
        const [x, y] = at(94.8, a);
        const dots = [at(88.4, a + 6.9), at(101.6, a + 6.9), at(91.2, a + 6.9), at(98.8, a + 6.9)];
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={7.4} ry={6.2} transform={`rotate(${a} ${x} ${y})`} fill="url(#c3k-bump)" stroke="#1e1e1f" strokeWidth={0.25} />
            {dots.map(([dx, dy], k) => <circle key={k} cx={dx} cy={dy} r={0.55} fill="#5a5a5c" stroke="#141414" strokeWidth={0.2} />)}
          </g>
        );
      })}
      {/* platter edge and platter */}
      <circle cx={JX} cy={JY} r={86} fill="none" stroke="#0a0a0a" strokeWidth={1.2} />
      <circle cx={JX} cy={JY} r={84.4} fill="none" stroke="#e8e8e8" strokeWidth={1.4} opacity={0.75} />
      <circle cx={JX} cy={JY} r={83.6} fill="url(#c3k-platter)" />
      {Array.from({ length: 20 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={36 + i * 2.4} fill="none" stroke="#1a1a1a" strokeWidth={0.3} opacity={0.7} />)}
      <circle cx={JX} cy={JY} r={83.6} fill="url(#c3k-sheen)" />
      <g transform={`rotate(${rot} ${JX} ${JY})`}><rect x={JX - 0.6} y={JY - 83.4} width={1.2} height={3} fill="#d8d8d8" opacity={0.55} /></g>

      {/* on-jog display: ring illumination band (blinks near the end: Jog Ring Indicator), indicators, artwork */}
      <circle cx={JX} cy={JY} r={33.6} fill="#1b1b1c" stroke="#0a0a0a" strokeWidth={0.6} />
      <g clipPath="url(#c3k-jogdisp)" opacity={ring === 0 ? 0.08 : ring === 1 ? 0.55 : 1}>
        {warn && <animate attributeName="opacity" values="1;0.12;1" dur="0.8s" repeatCount="indefinite" />}
        <rect x={JX - 34} y={JY - 14.6} width={68} height={29.2} fill="url(#c3k-blue)" />
      </g>
      <g opacity={0.7 + lcd * 0.06}>
        {[[-31, -9], [9, 31], [148, 168], [192, 212]].map(([a0, a1]) => <path key={a0} d={arc(27.6, a0, a1)} stroke="#8a8a8a" strokeWidth={0.35} fill="none" />)}
        {tag("MODE", 0, true, "#bdbdbd", 29.6)}
        {tag("SLIP", -40, !!d?.slip, "#ff4040")}
        {tag("VINYL", 40, vinyl, "#3fa0ff")}
        {tag("SYNC", 220, !!d?.sync, "#f4f4f4")}
        {tag("MASTER", 140, !!d?.is_master, "#ffa020")}
        {tag("BEAT SYNC", 180, !!d?.sync, "#a8a8a8", 27.6)}
        <circle cx={JX} cy={JY} r={24.6} fill="#e6e6e6" />
        <circle cx={JX} cy={JY} r={19.2} fill="#0a0a0a" />
        {/* playback point indicator (turns during playback, stops on pause) and cue/loop/hot cue point indicator */}
        <g transform={`rotate(${rot} ${JX} ${JY})`}><path d={arc(21.9, -7, 7)} stroke="#0a0a0a" strokeWidth={5.2} fill="none" /></g>
        {cueS != null && <g transform={`rotate(${(cueS * 200) % 360} ${JX} ${JY})`}><path d={arc(23.3, -5, 5)} stroke="#f5a020" strokeWidth={2.4} fill="none" /></g>}
        <circle cx={JX} cy={JY} r={17.9} fill="none" stroke="#ef2a2a" strokeWidth={2.4} />
        <circle cx={JX} cy={JY} r={16.4} fill={d?.has_track ? "url(#c3k-art)" : "#0a0a0a"} stroke="#000" strokeWidth={0.4} />
        <text x={JX} y={JY - 0.4} fontSize={2.4} fontWeight={800} fill="#ffd34a" textAnchor="middle">{artTitle.slice(0, 16)}</text>
        <text x={JX} y={JY + 3} fontSize={3.4} fontWeight={800} fill="#fff" textAnchor="middle">{d?.has_track ? fmtTime(d?.position_s) : ""}</text>
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Behaviour (CDJ-3000 Operating Instructions)
const RANGE_STEP: Record<number, number> = { 6: 0.02, 10: 0.05, 16: 0.05, 100: 0.5 }; // TEMPO slider adjustment unit (%)
const BJ_VALUES = [0.5, 1, 2, 4, 8, 16, 32, 64];               // BEAT JUMP BEAT VALUE
const QB_VALUES = [0.125, 0.25, 0.5, 1];                        // QUANTIZE BEAT VALUE
const LOOP_VALUES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];            // BEAT LOOP on the Waveform screen
const beatTxt = (b: number) => (b >= 1 ? String(b) : `1/${Math.round(1 / b)}`);
const HOLD_MS = 600;
const CD_FRAME = 1 / 75;                                         // Frame Search step (s)
const PAGE = 12;                                                 // rows per page (Page Jump)

/** AUTO CUE point (manual p.74, AUTO CUE LEVEL "sets the sound pressure level that Auto Cue recognizes as silence"): MEMORY = the saved
 *  cue closest to the beginning of the track (null when there is none); a dB level = the first bin of the analysed 8-bit peak envelope above
 *  that level (so everything below about −48 dB, the envelope's one-step floor, behaves alike), the cue sits one bin before it. */
const autoCuePoint = (det: TrackDetail | null, level: "MEMORY" | number): number | null => {
  if (level === "MEMORY") return (det?.cues ?? []).filter((c) => c.hotcue_slot == null && c.role === "memory").sort((a, b) => a.frame - b.frame)[0]?.frame ?? null;
  const w = det?.waveform;
  if (!w) return null;
  const thr = Math.max(0.5, 255 * 10 ** (level / 20));
  try { const b = atob(w.peak); for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > thr) return Math.max(0, i - 1) * w.frames_per_bin; } catch { /* undecodable envelope */ }
  return null;
};

type Settings = {
  timeMode: "REMAIN" | "TIME"; autoCue: boolean; hotCueAutoLoad: boolean; quantizeBeat: number; vinylAdjust: "TOUCH&RELEASE" | "TOUCH" | "RELEASE";
  beatJump: number; hotCueColor: boolean; playMode: "CONTINUE" | "SINGLE"; autoCueLevel: "MEMORY" | number; lcd: number; jogLcd: number; wavePos: "CENTER" | "LEFT";
  loadLock: boolean; slipFlashing: boolean; jogRingBright: number; jogRing: boolean; phaseMeter: boolean;
};
const DEFAULTS: Settings = { timeMode: "REMAIN", autoCue: true, hotCueAutoLoad: true, quantizeBeat: 1, vinylAdjust: "TOUCH", beatJump: 16, hotCueColor: false,
  playMode: "SINGLE", autoCueLevel: "MEMORY", lcd: 3, jogLcd: 3, wavePos: "CENTER", loadLock: false, slipFlashing: true, jogRingBright: 2, jogRing: true, phaseMeter: false };
const STORE = "submotif.lic-cdj3000.settings";
const loadSettings = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") }; } catch { return DEFAULTS; } };
type Item = { key: keyof Settings; name: string; values: any[]; fmt?: (v: any) => string; cat?: string };
const onOff = (v: boolean) => (v ? "ON" : "OFF");
const UTILITY_ITEMS: Item[] = [
  { cat: "DJ SETTING", key: "loadLock", name: "LOAD LOCK", values: [false, true], fmt: (v) => (v ? "LOCK" : "UNLOCK") },
  { key: "quantizeBeat", name: "QUANTIZE BEAT VALUE", values: QB_VALUES, fmt: beatTxt },
  { key: "beatJump", name: "BEAT JUMP BEAT VALUE", values: BJ_VALUES, fmt: beatTxt },
  { key: "hotCueAutoLoad", name: "HOT CUE AUTO LOAD", values: [true, false], fmt: onOff },
  { key: "hotCueColor", name: "HOT CUE COLOR", values: [false, true], fmt: onOff },
  { key: "autoCueLevel", name: "AUTO CUE LEVEL", values: [-78, -72, -66, -60, -54, -48, -42, -36, "MEMORY"], fmt: (v) => (v === "MEMORY" ? "MEMORY" : `${v}dB`) },
  { key: "vinylAdjust", name: "VINYL SPEED ADJUST", values: ["TOUCH&RELEASE", "TOUCH", "RELEASE"] },
  { key: "playMode", name: "PLAY MODE", values: ["CONTINUE", "SINGLE"] },
  { cat: "DISPLAY (LCD)", key: "lcd", name: "LCD BRIGHTNESS", values: [1, 2, 3, 4, 5] },
  { key: "jogLcd", name: "JOG LCD BRIGHTNESS", values: [1, 2, 3, 4, 5] },
  { cat: "DISPLAY (INDICATOR)", key: "slipFlashing", name: "SLIP FLASHING", values: [true, false], fmt: onOff },
  { key: "jogRingBright", name: "JOG RING BRIGHTNESS", values: [0, 1, 2], fmt: (v) => (v ? String(v) : "OFF") },
  { key: "jogRing", name: "JOG RING INDICATOR", values: [true, false], fmt: onOff },
];
const SHORTCUT_ITEMS: Item[] = [
  { cat: "PLAYER SETTINGS", key: "phaseMeter", name: "WAVEFORM/PHASE METER", values: [false, true], fmt: (v) => (v ? "PHASE METER" : "WAVEFORM") },
  ...UTILITY_ITEMS.filter((i) => ["hotCueAutoLoad", "lcd", "jogLcd", "quantizeBeat", "beatJump"].includes(i.key)).map((i) => ({ ...i, cat: undefined })),
  { cat: "DEVICE SETTINGS", key: "wavePos", name: "WAVEFORM CURRENT POSITION", values: ["CENTER", "LEFT"] },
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
const LISTS: Page[] = ["browse", "tag", "crate", "search"];

// ACTIVE LOOP (rekordbox): a memory / hot loop flagged "active" engages by itself when playback reaches it. DISPLAY: the
// CDJ-3000 manual (p.56, "Using Active Loop") describes only the function: "Load a track that has an Active Loop set. After
// the playback point passes the set point, loop playback automatically starts." It does not describe how an active loop is
// marked on the waveform / overview, so no marker is drawn here (nothing invented); the loop shows as a normal loop once it plays.
// The flag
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

export function Cdj3000Unit({ n, d, tr, color, decks }: PlayerProps) {
  const { notify } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [cfg, setCfg] = useState<Settings>(loadSettings);
  const setOpt = (k: keyof Settings, v: any) => setCfg((c) => { const nx = { ...c, [k]: v }; try { localStorage.setItem(STORE, JSON.stringify(nx)); } catch { /* storage unavailable */ } return nx; });
  const [callDel, setCallDel] = useState(false);       // CALL/DELETE held (latched by a tap)
  const [called, setCalled] = useState<Set<string>>(new Set()); // hot cues called up (Hot Cue Auto Load off)
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [vsa, setVsa] = useState(0.85);                 // VINYL SPEED ADJ. knob 0 (slow) … 1 (fast): clockwise increases the speed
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
  const [grid, setGrid] = useState(false);              // Grid Adjust mode (rotary selector held on the Waveform screen)
  const gridLog = useRef<GridOp[]>([]);                 // inverse ops for RESET
  const [pageJump, setPageJump] = useState(false);      // Page Jump mode (rotary selector held on a list)
  const [list, setList] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crateId, setCrateId] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState("");
  const [filterOn, setFilterOnS] = useState(false);
  const filterOnRef = useRef(false);
  const setFilterOn = (v: boolean | ((x: boolean) => boolean)) => { const nx = typeof v === "function" ? v(filterOnRef.current) : v; filterOnRef.current = nx; setFilterOnS(nx); };
  const [filterBy, setFilterBy] = useState({ bpm: true, key: true, range: 6 });
  const [tagMenu, setTagMenu] = useState(false);
  const [paused, setPaused] = useState(false);          // Slip Pause in progress
  const [trackNo, setTrackNo] = useState(0);
  const ctxList = useRef<string[]>([]);                 // current folder for TRACK SEARCH
  const jogTouched = useRef(false);
  const searchHeld = useRef(0), trackHeld = useRef(0), trackAcc = useRef(0);
  const shiftKey = useRef(false);
  const lastTrackBack = useRef(0);
  const adjustTimer = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null), held = useRef(false);
  const repeat = useRef<number | null>(null);
  const slipPad = useRef<null | "cue" | "loop">(null);   // Slip Hot Cue / Slip Hot Loop held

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
    reload(); setLoopIn(null); setAdjust(null); setCalled(new Set()); setCallDel(false); setGrid(false); gridLog.current = [];
    if (!d?.asset_id) autoCued.current = null;   // an unloaded deck: the same track loaded again gets its Auto Cue again
    if (d?.slip) tr(n, { action: "slip", on: false });
    if (keyShift) setKeyShift(0);
    setKeySync(false);
    if (d) setSlider((d.rate - 1) * 100);
    const i = d?.asset_id ? ctxList.current.indexOf(d.asset_id) : -1;
    setTrackNo(i >= 0 ? i + 1 : d?.asset_id ? 1 : 0);
  }, [d?.asset_id]);
  useEffect(() => {  // Auto Cue: AUTO CUE LEVEL = MEMORY → the saved cue closest to the beginning; a dB level → the first sound above it
    if (!detail || !d?.asset_id || autoCued.current === d.asset_id || !cfg.autoCue) return;
    autoCued.current = d.asset_id;
    const first = autoCuePoint(detail, cfg.autoCueLevel);
    if (first != null && !playing) { tr(n, { action: "set_cue", frame: first }); tr(n, { action: "seek", frame: first }); }
  }, [detail]);
  useEffect(() => { if (master?.asset_id) api.trackDetail(master.asset_id).then((x) => setMasterKey(x?.summary?.camelot ?? null)).catch(() => setMasterKey(null)); else setMasterKey(null); }, [master?.asset_id]);
  // VINYL SPEED ADJ. TOUCH/BRAKE: stop (TOUCH) and/or start (RELEASE) time in Vinyl mode; clockwise = faster (shorter time).
  const vsaSec = (1 - vsa) * 3;
  useEffect(() => {
    api.setControl("vinyl_brake", n, vinyl && cfg.vinylAdjust !== "RELEASE" ? vsaSec : 0).catch(() => {});
    api.setControl("vinyl_start", n, vinyl && cfg.vinylAdjust !== "TOUCH" ? vsaSec : 0).catch(() => {});
  }, [vsa, vinyl, cfg.vinylAdjust, n]);
  // PLAY MODE CONTINUE: load the next track at the end and keep playing.
  useEffect(() => { if (d?.end_reached && cfg.playMode === "CONTINUE") trackStep(1, true); }, [d?.end_reached]);
  // Loop adjust mode ends after 10 s without operation.
  const touchAdjust = () => { if (adjustTimer.current) window.clearTimeout(adjustTimer.current); adjustTimer.current = window.setTimeout(() => setAdjust(null), 10000); };
  useEffect(() => { if (adjust) touchAdjust(); else if (adjustTimer.current) window.clearTimeout(adjustTimer.current); }, [adjust]);
  useEffect(() => { if (!d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  useEffect(() => () => { [adjustTimer, holdTimer, repeat].forEach((r) => r.current && window.clearInterval(r.current)); }, []);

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
    if (cfg.loadLock && playing) { notify("LOAD LOCK is on: a track can't be loaded during playback", "err"); return; }
    try { await api.loadDeck(n, id); if (thenPlay) send({ action: "play", quantize }); } catch (e) { notify(errText(e), "err"); }
  };
  // USB STOP: stops the medium the track came from, i.e. unloads the deck; not during playback. The Library stands in for the USB device.
  const eject = async () => {
    if (!has) return;
    if (playing) { notify("Pause playback before stopping the USB device", "err"); return; }
    try { await api.unloadDeck(n); } catch (e) { notify(errText(e), "err"); }
  };
  const filterRef = () => ({ bpm: master?.bpm || d?.bpm || 0, key: masterKey ?? myKey });
  const passesFilter = (t: TrackSummary) => {
    if (!filterOnRef.current) return true;
    const r = filterRef();
    if (filterBy.bpm && r.bpm && t.bpm && Math.abs(t.bpm / r.bpm - 1) > filterBy.range / 100) return false;
    if (filterBy.key && r.key && !keyCompatible(t.camelot, r.key)) return false;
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
    if (j >= 0 && j < ids.length) { await loadTrack(ids[j], thenPlay || playing); setTrackNo(j + 1); }
  }
  // TRACK SEARCH |◀◀: back to the beginning of the track; twice in succession: previous track.
  const trackBack = () => {
    const now = Date.now();
    if (now - lastTrackBack.current < 1000 || (d?.position_s ?? 0) < 0.5) trackStep(-1); else send({ action: "seek", frame: 0 });
    lastTrackBack.current = now;
  };

  // Screen lists (Track Filter applies to BROWSE / PLAYLIST only: not on the TAG LIST or SEARCH screens)
  const filtered = (p: Page, ts: TrackSummary[]) => (p === "browse" || p === "crate" ? ts.filter(passesFilter) : ts);
  const openList = async (p: Page, crate?: string | null) => {
    setPage(p); setPopup(null); setCursor(0); setTagMenu(false); setPageJump(false);
    try {
      if (p === "browse") setList(filtered(p, (await api.listTracks("")) ?? []));
      if (p === "search") setList((await api.listTracks(query)) ?? []);
      if (p === "playlist" || p === "tag" || p === "crate") {
        const cs = (await api.listCrates()) ?? [];
        setCrates(cs);
        const all = (await api.listTracks("")) ?? [];
        const c = p === "tag" ? cs.find((x) => x.name === "Tag list") : cs.find((x) => x.id === crate);
        if (p !== "playlist") setList(filtered(p, c ? c.members.map((id) => all.find((t) => t.id === id)).filter((t): t is TrackSummary => !!t) : []));
        if (crate !== undefined) setCrateId(crate);
      }
    } catch (e) { notify(errText(e), "err"); }
  };
  const pageKey = (p: Page) => (page === p ? setPage("wave") : openList(p));
  useEffect(() => { if (page === "search") { const t = window.setTimeout(() => openList("search"), 250); return () => window.clearTimeout(t); } }, [query]);
  useEffect(() => { if (LISTS.includes(page)) ctxList.current = list.map((t) => t.id); }, [list]);
  const [tagged, setTagged] = useState<Set<string>>(new Set());
  const rows: { label: string; sub?: string; act: () => void; id?: string; cat?: string }[] =
    page === "source" ? [{ label: "SUBMOTIF Library", sub: "all tracks", act: () => openList("browse") }]
      : page === "playlist" ? crates.map((c) => ({ label: c.name, sub: `${c.members.length} tracks`, act: () => openList("crate", c.id) }))
      : page === "shortcut" || page === "utility" ? (page === "shortcut" ? SHORTCUT_ITEMS : UTILITY_ITEMS).map((it) => ({ cat: it.cat,
          label: it.name, sub: (it.fmt ?? String)(cfg[it.key]), act: () => { const i = it.values.indexOf(cfg[it.key]); setOpt(it.key, it.values[(i + 1) % it.values.length]); } }))
      : page === "filter" ? [
          { label: `MASTER PLAYER: retrieve BPM ${filterRef().bpm ? filterRef().bpm.toFixed(1) : "—"} / KEY ${filterRef().key ?? "—"}`, act: () => setFilterOn(true) },
          { label: "BPM", sub: filterBy.bpm ? "☑" : "☐", act: () => setFilterBy((f) => ({ ...f, bpm: !f.bpm })) },
          { label: "RANGE", sub: `±${filterBy.range}%`, act: () => setFilterBy((f) => ({ ...f, range: (f.range + 1) % 7 })) },
          { label: "KEY (related key)", sub: filterBy.key ? "☑" : "☐", act: () => setFilterBy((f) => ({ ...f, key: !f.key })) }]
      : LISTS.includes(page) ? list.map((t) => ({ id: t.id, label: t.title, sub: `${t.bpm ? t.bpm.toFixed(1) : "—"}  ${t.camelot ?? ""}${tagged.has(t.id) ? "  ✓" : ""}`, act: () => loadTrack(t.id) }))
      : [];
  const refreshTags = async () => { try { const c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list"); setTagged(new Set(c?.members ?? [])); return c; } catch { return undefined; } };
  useEffect(() => { refreshTags(); }, []);
  // TAG TRACK/REMOVE: registers / deletes a track in the Tag List (crate "Tag list").
  const tagToggle = async (id: string | undefined, remove?: boolean) => {
    if (!id) return;
    try {
      const c = await refreshTags();
      const cid = c?.id ?? (await api.createCrate("Tag list"));
      const mem = c?.members ?? [];
      const nx = mem.includes(id) || remove ? mem.filter((x) => x !== id) : mem.length >= 100 ? mem : [...mem, id];
      if (nx === mem && !mem.includes(id)) { notify("The Tag List holds up to 100 tracks", "err"); return; }
      await api.setCrateMembers(cid, nx);
      setTagged(new Set(nx));
      if (page === "tag") openList("tag");
    } catch (e) { notify(errText(e), "err"); }
  };
  // TAG LIST MENU: REMOVE ALL TRACKS / CREATE PLAYLIST (Tag List → playlist "TAG LIST 001…").
  const tagRemoveAll = async () => { const c = await refreshTags(); if (c) { await api.setCrateMembers(c.id, []).catch((e) => notify(errText(e), "err")); setTagged(new Set()); openList("tag"); } setTagMenu(false); };
  const tagCreatePlaylist = async () => {
    try {
      const cs = (await api.listCrates()) ?? [];
      const c = cs.find((x) => x.name === "Tag list");
      if (!c?.members.length) { notify("The Tag List is empty", "err"); return; }
      let k = 1; while (cs.some((x) => x.name === `TAG LIST ${String(k).padStart(3, "0")}`)) k++;
      const id = await api.createCrate(`TAG LIST ${String(k).padStart(3, "0")}`);
      await api.setCrateMembers(id, c.members);
      notify(`Tag List converted to playlist TAG LIST ${String(k).padStart(3, "0")}`, "ok");
    } catch (e) { notify(errText(e), "err"); }
    setTagMenu(false);
  };
  const highlighted = rows[cursor]?.id;

  // Hot cues
  const loopEndOf = (c?: CueInfo) => (c?.loop_end_frame != null && c.loop_end_frame > c.frame ? c.loop_end_frame : null);  // saved hot/memory loop
  const isLoopCue = (c?: CueInfo) => loopEndOf(c) != null;
  const padCol = (i: number) => { const c = hot[i]; return !c ? "#3a3a3c" : isLoopCue(c) ? ORANGE : cfg.hotCueColor ? PAD[i] : GREEN; };
  const isCalled = (c?: CueInfo) => !!c && (cfg.hotCueAutoLoad || called.has(c.id));
  const callMode = callDel && !cfg.hotCueAutoLoad && hot.some((c) => c && !called.has(c.id));
  useEffect(() => { if (callDel && !cfg.hotCueAutoLoad && hot.length && hot.every((c) => !c || called.has(c.id)) && called.size) setCallDel(false); }, [called]);  // all called up: mode off
  const padDown = async (i: number) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && callMode && !called.has(c.id)) { const nx = new Set(called); nx.add(c.id); setCalled(nx); return; }
      if (c && (callDel || shiftKey.current)) { await api.deleteCue(c.id); reload(); return; }
      if (!c) {  // set: during loop playback a loop is set instead
        const f = d.loop_active ? d.loop_start_s * sr : snap(pos);
        await api.setHotcue(d.asset_id, i, f, d.loop_active ? d.loop_end_s * sr : undefined);  // HOT LOOP stored with the track
        reload(); return;
      }
      if (!isCalled(c)) return;
      const end = loopEndOf(c);
      const slipHeld = !!d.slip && playing;  // Slip Hot Cue / Slip Hot Loop: the engine's slip playhead runs on while held
      if (end != null) { send({ action: "loop_set", start: c.frame, end }); if (slipHeld) slipPad.current = "loop"; }
      else {
        if (d.loop_active) send({ action: "loop_exit" });
        if (slipHeld) { send({ action: "slip_jump", frame: c.frame, hold: true }); slipPad.current = "cue"; } else send({ action: "seek", frame: c.frame });
      }
      if (!playing) send({ action: "play", quantize });
    } catch (e) { notify(errText(e), "err"); }
  };
  const padUp = (_i: number) => {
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
  const loopInPress = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((a) => (a === "in" ? null : "in")); return; }
    const f = snap(pos);
    setLoopIn(f);
    if (playing) send({ action: "set_cue", frame: f });  // during playback LOOP IN/CUE sets the cue point (and the loop-in point)
  };
  const loopOut = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((a) => (a === "out" ? null : "out")); return; }
    const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
    if (end > start + 16) send({ action: "loop_set", start, end });
  };

  // SEARCH ◀◀ ▶▶: fast search while playing, Frame Search while paused, loop point adjust in IN/OUT ADJUST.
  const searchDown = (dir: 1 | -1) => {
    searchHeld.current = dir;
    if (adjust || !playing) {
      if (adjust) moveLoopPoint(adjust, dir * CD_FRAME * sr); else send({ action: "seek", frame: Math.max(0, pos + dir * CD_FRAME * sr) });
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
  // DIRECTION lever: SLIP REV is spring-loaded (reverse with slip, then back to the background position).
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
  const rateFor = (x: number) => Math.max(0.25, 1 + x / 100);
  const moveSlider = (x: number) => {
    const v = Math.round(x / step) * step;
    setSlider(v);
    if (d?.sync || tempoReset) return;
    if (takeover.current) { if (Math.abs(v - pitch) > Math.max(step * 2, 0.1)) return; takeover.current = false; }
    if (range === 100 && v <= -99.5) { send({ action: "pause" }); return; }  // WIDE −100%: the track stops
    if (range === 100 && v < -75) { send({ action: "rate", rate: 0.25 }); return; } // engine minimum 0.25×
    send({ action: "rate", rate: rateFor(v) });
  };
  const toggleTempoReset = () => {
    const on = !tempoReset;
    setTempoReset(on);
    if (!d?.sync) send({ action: "rate", rate: on ? 1 : rateFor(slider) });
  };
  const toggleSync = () => {
    if (d?.sync) { send({ action: "sync", on: false }); if (Math.abs(slider - pitch) > step * 2) takeover.current = true; }
    else send({ action: "sync", on: true });
  };
  const syncDown = () => startHold(async () => {  // Instant Doubles: the sync master's track from the same position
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
  const masterPress = () => {
    if (!d?.is_master) { send({ action: "master" }); return; }
    // Pressing MASTER on the sync master hands it to another playing deck that has a track.
    const other = (decks ?? []).findIndex((x, i) => i !== n && x?.has_track && x.playing);
    if (other >= 0) tr(other, { action: "master" }); else notify("No other playing deck to take over the sync master", "err");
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

  // Beatgrid (Grid Adjust mode)
  const [gridAcc, setGridAcc] = useState(0);
  const downbeat = () => { const b = g?.beats ?? [], bib = g?.beat_in_bar ?? []; const k = bib.findIndex((x) => x === 0); return b[k >= 0 ? k : 0] ?? 0; };
  const gridOp = async (op: GridOp, inverse?: GridOp | null) => {
    if (!d?.asset_id || !g) return;
    try { await api.correctGrid(d.asset_id, g.id, op); if (inverse) gridLog.current.push(inverse); reload(); } catch (e) { notify(errText(e), "err"); }
  };
  const inv = (op: GridOp): GridOp | null => op.op === "shift" ? { op: "shift", frames: -op.frames } : op.op === "double" ? { op: "halve" } : op.op === "halve" ? { op: "double" }
    : op.op === "set_downbeat" ? { op: "set_downbeat", frame: downbeat() } : null;
  const gridDo = (op: GridOp) => gridOp(op, inv(op));
  const gridReset = async () => {  // RESET: back to the beatgrid as it was before this Grid Adjust session
    const ops = gridLog.current.splice(0).reverse();
    if (!d?.asset_id || !g || !ops.length) return;
    let base = g.id;
    try { for (const op of ops) base = (await api.correctGrid(d.asset_id, base, op)).id; reload(); } catch (e) { notify(errText(e), "err"); }
  };
  // SHIFT GRID: applies the offset made during Beat Sync (e.g. Pitch Bend) to the beatgrid so it lines up with the sync master.
  const shiftGrid = () => {
    if (!master || !d) { notify("SHIFT GRID needs a sync master", "err"); return; }
    let dl = ((d.beat - master.beat) % 1 + 1) % 1; if (dl >= 0.5) dl -= 1;
    if (Math.abs(dl) > 0.001) gridDo({ op: "shift", frames: dl * fpb });
  };

  // Rotary selector: turn = cursor (lists; Page Jump by pages) / zoom (waveform) / beatgrid (Grid Adjust); press = select; hold = mode.
  const listPage = page !== "wave";
  const rotaryDown = () => startHold(() => { if (!listPage) { if (g) setGrid((x) => { if (x) gridLog.current = []; return !x; }); } else if (LISTS.includes(page) || page === "playlist") setPageJump((x) => !x); });
  const rotaryUp = () => { if (!endHold() && listPage) rows[cursor]?.act(); };
  // BACK: next higher level; press and hold: the top level of the hierarchy.
  const backDown = () => startHold(() => { setPopup(null); setGrid(false); setTagMenu(false); if (page === "crate") openList("playlist"); setCursor(0); });
  const backUp = () => {
    if (endHold()) return;
    if (popup) setPopup(null); else if (tagMenu) setTagMenu(false); else if (grid) setGrid(false); else if (page === "crate") openList("playlist"); else if (page === "filter") openList("browse"); else setPage("wave");
  };
  const timeDown = () => startHold(() => setOpt("autoCue", !cfg.autoCue));
  const timeUp = () => { if (!endHold()) setOpt("timeMode", cfg.timeMode === "REMAIN" ? "TIME" : "REMAIN"); };

  const remainS = (d?.duration_s ?? 0) - (d?.position_s ?? 0);
  const slipBlink = !!d?.slip && cfg.slipFlashing;
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const jumpBeats = cfg.beatJump;
  const shownKey = shiftCamelot(myKey, keyShift);
  const keyMatch = !!masterKey && keyCompatible(shownKey, masterKey);
  const view: [number, number] = cfg.wavePos === "LEFT" ? [pos - fpb * zoom * 0.3, pos + fpb * zoom * 1.7] : [pos - fpb * zoom, pos + fpb * zoom];
  const btnCss = { background: "#24272b", color: "#e6e8ea", border: "0.3px solid #4a4e52", borderRadius: 0.6, fontSize: 2.6, padding: "0.6px 1.4px", minHeight: 0, fontFamily: "inherit", cursor: "pointer" } as const;
  const rotVal = listPage ? cursor : grid ? gridAcc : zoom;
  const rotMax = listPage ? Math.max(1, rows.length - 1) : grid ? 200 : 32;
  const rotMin = listPage ? 0 : grid ? -200 : 2;
  const tm = cfg.timeMode === "REMAIN";
  const fmtMs = (s: number) => { const t = Math.max(0, s); return `${fmtTime(t)}.${String(Math.floor((t % 1) * 1000)).padStart(3, "0")}`; };
  // Beat countdown: bars.beats from the playback point to the closest saved cue ahead.
  const nextCue = cues.filter((c) => c.frame > pos + 10).sort((a, b) => a.frame - b.frame)[0];
  const countdown = nextCue && d?.grid_valid ? (() => { const b = Math.max(0, (nextCue.frame - pos) / fpb); return `${Math.floor(b / 4)}.${Math.floor(b % 4) + 1}`; })() : null;
  const phase = master && d?.grid_valid ? ((d.beat - master.beat) % 4 + 4) % 4 : null;
  const box = (label: string, val: ReactNode, col = "#e6e8ea", w = 12) => (
    <div style={{ border: `0.4px solid ${col}`, width: w, height: 9.5, display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1, color: col }}>
      <small style={{ fontSize: 1.9, marginTop: 0.5 }}>{label}</small><b style={{ fontSize: 5.4, fontWeight: 400 }}>{val}</b>
    </div>
  );

  const screen = (
    <div className="cdjs" style={{ gap: 1.2, padding: "1.6px 2.4px", fontSize: 3.2, filter: `brightness(${0.6 + cfg.lcd * 0.1})` }}>
      {/* header: device icon, artwork, title, time · bpm · key, BEAT LOOP / KEY SHIFT / BEAT JUMP touch keys */}
      <div style={{ display: "flex", alignItems: "center", gap: 2, height: 10.5 }}>
        <span style={{ width: 9, height: 9.6, background: "#5c6f86", color: "#fff", fontSize: 2.2, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", position: "relative", paddingBottom: 0.6 }}>
          <span style={{ position: "absolute", left: 0.4, top: 0.3, fontSize: 2.2, border: "0.25px solid #fff", padding: "0 0.4px", lineHeight: 1 }}>{n + 1}</span>LIB</span>
        <span style={{ width: 9, height: 9, borderRadius: 0.6, background: has ? "linear-gradient(135deg,#ff4fa8,#c0207a 55%,#f5a020)" : "#22252a" }} />
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
          <b style={{ fontSize: 4.4, fontWeight: 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d?.asset_id && tagged.has(d.asset_id) ? "✓ " : "♪ "}{d?.title ?? "No track loaded"}{detail?.summary?.artist ? <span style={{ color: "#9aa0a6" }}>{` — ${detail.summary.artist}`}</span> : null}</b>
          <span style={{ fontSize: 3.8, color: "#e6e8ea", whiteSpace: "nowrap" }}>{has ? `${fmtTime(d?.duration_s)}   ${detail?.summary?.bpm ? detail.summary.bpm.toFixed(1) : "—"}   ${myKey ?? ""}` : "Load a track from the Library"}</span>
        </div>
        {([["beatloop", "BEAT LOOP"], ["keyshift", "KEY SHIFT"], ["beatjump", "BEAT JUMP"]] as [Popup, string][]).map(([p, l]) =>
          <button key={l} type="button" aria-pressed={popup === p} onClick={() => setPopup((x) => (x === p ? null : p))}
            style={{ ...btnCss, width: 10.4, height: 9, fontSize: 2.7, lineHeight: 1.1, whiteSpace: "normal", border: 0, borderBottom: "0.4px solid #8a8e92", borderRadius: 0, background: popup === p ? "#3a3f45" : "#1c1e21" }}>{l}</button>)}
      </div>
      {popup && (
        <div role="group" aria-label={popup} style={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", background: "#101215", padding: "1px 1.6px" }}>
          {popup === "beatloop" && <>{LOOP_VALUES.map((b) => <button key={b} type="button" style={btnCss} aria-label={`Beat loop ${beatTxt(b)}`}
            onPointerDown={() => send({ action: "loop", beats: b })} onPointerUp={() => { if (d?.slip) send({ action: "loop_exit" }); }}>{beatTxt(b)}</button>)}
            <span style={{ fontSize: 2.4, color: "#9aa0a6" }}>{d?.slip ? "SLIP: loop while touched" : "touch a number of beats"}</span></>}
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
          {d?.slip && <span className={d.slip_active ? "s blink" : "s"}>SLIP</span>}{d?.reverse && <span className="w">REV</span>}{d?.loop_active && <span className="l">LOOP</span>}
          {adjust && <span className="w blink">{adjust === "in" ? "IN ADJUST" : "OUT ADJUST"}</span>}
          {filterOn && <span>TRACK FILTER</span>}{callMode && <span className="w blink">HOT CUE CALL</span>}
          <span className="grow" />{countdown && <span>{countdown} Bars</span>}
        </div>
        {grid ? (
          <div style={{ display: "flex", gap: 1, flexWrap: "wrap" }} role="group" aria-label="Grid adjust">
            <button type="button" style={btnCss} onClick={() => gridDo({ op: "set_downbeat", frame: (d?.cue_s ?? 0) * sr })}>SNAP GRID (CUE)</button>
            <button type="button" style={btnCss} disabled={!master} onClick={shiftGrid}>SHIFT GRID</button>
            <button type="button" style={btnCss} onClick={() => gridDo({ op: "shift", frames: -fpb / 2 })}>&lt;1/2</button>
            <button type="button" style={btnCss} onClick={() => gridDo({ op: "shift", frames: fpb / 2 })}>1/2&gt;</button>
            <button type="button" style={btnCss} onClick={gridReset}>RESET</button>
          </div>
        ) : null}
        <div style={{ position: "relative" }} onClick={() => setOpt("phaseMeter", !cfg.phaseMeter)} title="Touch: switch between the waveform and the phase meter">
          {cfg.phaseMeter ? (
            <div role="img" aria-label="Phase meter" style={{ height: grid || popup ? 34 : 42, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2, padding: "0 6px" }}>
              {[["MASTER", master ? ((master.beat % 4) + 4) % 4 : null, "#ff8a1c"], ["PLAYER " + (n + 1), d?.grid_valid ? ((d.beat % 4) + 4) % 4 : null, "#0a84ff"]].map(([l, b, c]) => (
                <div key={l as string} style={{ display: "flex", gap: 1.2, alignItems: "center" }}>
                  <small style={{ width: 14, fontSize: 2.2, color: "#9aa0a6" }}>{l}</small>
                  {[0, 1, 2, 3].map((k) => <i key={k} style={{ flex: 1, height: 3.4, background: b != null && Math.floor(b as number) === k ? (c as string) : "#25282c" }} />)}
                </div>))}
              <span style={{ fontSize: 2.6, color: "#c9ccd0", textAlign: "center" }}>{phase == null ? "No sync master" : `${phase > 2 ? "−" : "+"}${(phase > 2 ? 4 - phase : phase).toFixed(2)} beat`}</span>
            </div>
          ) : (
            <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={grid || popup ? 34 : 42} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
              cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={view} />
          )}
          <span style={{ position: "absolute", right: 0.5, bottom: 0.3, fontSize: 2, color: grid ? "#9aa0a6" : "#2f8fe8", pointerEvents: "none" }}>
            <span style={{ border: `0.3px solid ${grid ? "#555" : "#2f8fe8"}`, padding: "0 0.5px", color: grid ? "#666" : "#2f8fe8" }}>ZOOM</span> – <span style={{ color: grid ? "#2f8fe8" : "#888" }}>GRID</span></span>
        </div>
        {/* info row: PLAYER, TRACK, A. HOT CUE / AUTO CUE, time, SINGLE/CONTINUE, TEMPO, range, BPM with MASTER/SYNC */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 2.4, height: 12.5 }}>
          {box("PLAYER", n + 1)}
          <div style={{ lineHeight: 1, textAlign: "center", width: 9 }}><small style={{ fontSize: 1.9, color: "#bfc3c6" }}>TRACK</small><b style={{ display: "block", fontSize: 5.4, fontWeight: 300 }}>{has ? trackNo || 1 : "—"}</b></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 0.6, fontSize: 1.8, lineHeight: 1 }}>
            <span style={{ border: `0.3px solid ${cfg.hotCueAutoLoad ? "#ff3b30" : "#333"}`, color: cfg.hotCueAutoLoad ? "#ff3b30" : "#333", padding: "0.3px 0.5px" }}>A. HOT CUE</span>
            <span title="AUTO CUE: white when AUTO CUE LEVEL is MEMORY (manual p.74); the colour for the dB levels is not stated (red here)" style={{ border: `0.3px solid ${cfg.autoCue ? (cfg.autoCueLevel === "MEMORY" ? "#f4f6f8" : "#ff3b30") : "#333"}`, color: cfg.autoCue ? (cfg.autoCueLevel === "MEMORY" ? "#f4f6f8" : "#ff3b30") : "#333", padding: "0.3px 0.5px" }}>AUTO CUE</span>
          </div>
          <button type="button" onClick={() => setOpt("timeMode", tm ? "TIME" : "REMAIN")} aria-label="Time display" style={{ background: "none", border: 0, padding: 0, minHeight: 0, color: "#f4f6f8", fontFamily: "inherit", cursor: "pointer", textAlign: "left", lineHeight: 1 }}>
            <small style={{ display: "block", fontSize: 1.9, color: "#9aa0a6", letterSpacing: "0.06em", height: 2 }}>{tm ? "REMAIN" : ""}</small>
            <span style={{ fontSize: 7.4, fontWeight: 300 }}>{tm ? fmtMs(remainS).replace(/\.(\d{3})$/, "") : fmtMs(d?.position_s ?? 0).replace(/\.(\d{3})$/, "")}<small style={{ fontSize: 3.6 }}>.{(tm ? fmtMs(remainS) : fmtMs(d?.position_s ?? 0)).slice(-3)}</small></span>
          </button>
          <span style={{ flex: 1 }} />
          <div style={{ lineHeight: 1, textAlign: "right" }}>
            <small style={{ display: "block", fontSize: 1.9, color: "#bfc3c6", textAlign: "center" }}>{cfg.playMode}</small>
            <small style={{ display: "block", fontSize: 1.9, color: "#9aa0a6" }}>TEMPO <span style={{ background: "#f4f6f8", color: "#000", padding: "0 1px", fontWeight: 700 }}>{range === 100 ? "WIDE" : `±${range}`}</span>{tempoReset && <span style={{ color: "#f4f6f8" }}> RESET</span>}</small>
            <span style={{ fontSize: 6, fontWeight: 300 }}>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(range === 100 ? 1 : 2)}`}<small style={{ fontSize: 2.6 }}>%</small></span>
          </div>
          <div style={{ border: `0.4px solid ${d?.is_master ? "#ff8a1c" : "#e6e8ea"}`, height: 10.5, padding: "0 1.2px", display: "flex", flexDirection: "column", lineHeight: 1, minWidth: 22, color: d?.is_master ? "#ff8a1c" : "#e6e8ea", position: "relative" }}>
            <small style={{ fontSize: 1.9, marginTop: 0.5 }}>BPM</small><b style={{ fontSize: 7, fontWeight: 300 }}>{d?.bpm ? d.bpm.toFixed(1) : "—"}</b>
            {(d?.is_master || d?.sync) && <span style={{ position: "absolute", right: 0, top: 0, fontSize: 1.8, fontWeight: 700, padding: "0.2px 0.6px", background: d?.is_master ? "#ff8a1c" : "#0a84ff", color: d?.is_master ? "#000" : "#fff" }}>{d?.is_master ? "MASTER" : "SYNC"}</span>}
          </div>
        </div>
        {/* quantize / beat jump boxes, overall waveform with hot-cue markers, MT, KEY */}
        <div style={{ display: "flex", gap: 2, alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 0.8 }}>
            {box("QUANTIZE", quantize ? beatTxt(cfg.quantizeBeat) : "—", quantize ? "#ff3b30" : "#444")}
            {box("BEAT JUMP", beatTxt(jumpBeats))}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", height: 3, marginBottom: 0.3 }}>
              {hot.map((c, i) => <span key={i} style={{ width: 2.8, height: 2.8, fontSize: 2.2, fontWeight: 800, lineHeight: "2.8px", textAlign: "center", color: "#000", background: c ? padCol(i) : "transparent", border: `0.3px solid ${c ? padCol(i) : "#444"}`, boxSizing: "border-box" }}>{"ABCDEFGH"[i]}</span>)}
            </div>
            <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={14} resolution={4}
              frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues}
              onSeek={(f) => { if (!playing || (vinyl && jogTouched.current)) send({ action: "seek", frame: f }); else notify(NA("Touch Cue (monitoring a touched point in the headphones while the deck keeps playing; manual p.48) needs a host command that plays a library track on the cue bus: audition() plays only rendered transition previews. Pause (or press the jog top in Vinyl mode) to move the playback point"), "err"); }} />
          </div>
          <div style={{ lineHeight: 1, textAlign: "center", minWidth: 13 }}>
            <b style={{ display: "block", fontSize: 2.6, color: d?.keylock ? "#ff3b30" : "#3a1010", border: `0.3px solid ${d?.keylock ? "#ff3b30" : "#3a1010"}`, marginBottom: 1 }}>MT</b>
            <small style={{ display: "block", fontSize: 1.9, color: "#bfc3c6" }}>KEY{keyShift ? ` ${keyShift > 0 ? "+" : ""}${keyShift}` : ""}{keySync ? " SYNC" : ""}</small>
            <b style={{ fontSize: 5.6, fontWeight: 600, color: keyMatch ? GREEN : keyShift ? "#7fd0ff" : undefined }}>{shownKey ?? "—"}</b>
          </div>
        </div>
      </> : (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div style={{ display: "flex", gap: 2, alignItems: "center", fontSize: 3.2, fontWeight: 700, borderBottom: "0.3px solid #3a3e42", paddingBottom: 0.8 }}>
            <span>{({ source: "SOURCE", browse: "BROWSE — SUBMOTIF Library", tag: "TAG LIST", playlist: "PLAYLIST", crate: `PLAYLIST — ${crates.find((c) => c.id === crateId)?.name ?? ""}`, search: "SEARCH", filter: "TRACK FILTER — EDIT", shortcut: "SHORTCUT", utility: "UTILITY" } as Record<Page, string>)[page]}</span>
            {filterOn && (page === "browse" || page === "crate") && <span style={{ fontSize: 2.4, color: "#7fd0ff" }}>FILTER</span>}
            {pageJump && <span style={{ fontSize: 2.4, color: "#ffd34a" }}>PAGE JUMP</span>}
            <span style={{ flex: 1 }} />
            {page === "tag" && tagMenu && <>
              <button type="button" style={btnCss} onClick={tagRemoveAll}>REMOVE ALL TRACKS</button>
              <button type="button" style={btnCss} onClick={tagCreatePlaylist}>CREATE PLAYLIST</button></>}
          </div>
          {page === "search" && <input aria-label="Search tracks" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…"
            style={{ fontSize: 3.4, height: 6, margin: "1px 0", background: "#15171a", color: "#fff", border: "0.3px solid #4a4e52", padding: "0 1.5px", fontFamily: "inherit" }} />}
          {page === "shortcut" && <div style={{ fontSize: 2.4, color: "#9aa0a6" }}>Device information: SUBMOTIF Library (local)</div>}
          <div role="listbox" aria-label="Screen list" style={{ overflow: "hidden", flex: 1 }}>
            {rows.length === 0 && <div style={{ color: "#7b8086", fontSize: 3, padding: 2 }}>{page === "tag" ? "No tracks in the Tag List" : "No items"}</div>}
            {rows.slice(Math.max(0, cursor - 7), Math.max(0, cursor - 7) + 13).map((r, k) => {
              const i = Math.max(0, cursor - 7) + k;
              return (
                <div key={i}>
                  {r.cat && <div style={{ fontSize: 2.2, color: "#7fd0ff", padding: "0.3px 1.5px" }}>{r.cat}</div>}
                  <div role="option" aria-selected={i === cursor} onClick={() => { setCursor(i); r.act(); }}
                    style={{ display: "flex", gap: 2, padding: "0.5px 1.5px", fontSize: 3.2, cursor: "pointer", background: i === cursor ? "#2a5bd6" : "transparent", whiteSpace: "nowrap" }}>
                    <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{r.label}</span><span style={{ color: i === cursor ? "#fff" : "#9aa0a6" }}>{r.sub}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  // Key helpers
  const bezel = (i: number, label: string, p: Page | null, extra: Record<string, any> = {}) =>
    <SPush key={label} x={60.4 + i * 36.08} y={17.2} w={29.6} h={7.4} rx={1.2} label={label} size={3.2} fill="url(#c3k-bkey)" ring="#0a0a0a" ringWidth={0.5}
      textColor={i === 0 || i === 5 ? "#ececec" : BLUE} color={i === 0 || i === 5 ? "#4a4f55" : "#123a66"} litText="#ffffff"
      lit={p != null && (page === p || (p === "playlist" && page === "crate"))} onClick={p ? () => pageKey(p) : undefined} {...extra} />;
  const podKey = (x: number, y: number, w: number, h: number, label: ReactNode, extra: Record<string, any>) =>
    <SPush key={`${x},${y}`} x={x} y={y} w={w} h={h} rx={1.6} label={label} size={2.2} fill="url(#c3k-podkey)" ring="#0a0a0a" ringWidth={0.5} textColor="#eeeeee" {...extra} />;
  const round = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={r * 0.6} fill="url(#c3k-dark)" ring="#0a0a0a" ringWidth={0.6} textColor="#eaeaea" color="#e9f2ff" {...extra} />;
  const two = (x: number, a: string, b: string, dy = 1.4) => <><tspan x={x} dy={-dy}>{a}</tspan><tspan x={x} dy={dy * 2.05}>{b}</tspan></>;
  const capY = 320.5 + ((Math.max(-range, Math.min(range, slider)) + range) / (2 * range)) * 100;
  const lever = slipRev ? 266.8 : d?.reverse ? 277.4 : 271.6;
  const ringLvl = cfg.jogRingBright;

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) loadTrack(id); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />
        {/* SOURCE indicator: lit in the source colour while the Library is the source in use */}
        <rect x={140.5} y={7.9} width={42.5} height={1.3} rx={0.5} fill={has ? "#1d9bf0" : "#163a5c"} style={{ pointerEvents: "none" }} filter={has ? "url(#glow)" : undefined} />

        {/* screen-bezel keys: each opens its screen; pressing it again returns to the Waveform screen */}
        {bezel(0, "SOURCE", "source")}
        {bezel(1, "BROWSE", "browse")}
        {bezel(2, "TAG LIST", "tag")}
        {bezel(3, "PLAY LIST", "playlist")}
        {bezel(4, "SEARCH", "search")}
        {bezel(5, "MENU", null, { lit: page === "utility" || tagMenu, aria: "Menu / utility (hold: Utility)",
          title: "MENU/UTILITY: press on the TAG LIST for the TAG LIST MENU; press and hold for the UTILITY settings; press to close UTILITY",
          onDown: () => startHold(() => { setPage("utility"); setCursor(0); setTagMenu(false); }),
          onUp: () => { if (endHold()) return; if (page === "utility") setPage("wave"); else if (page === "tag") setTagMenu((m) => !m); } })}

        <SScreen x={65.5} y={33.5} w={199} h={112}>{screen}</SScreen>

        {/* left plate */}
        <rect x={7.4} y={34.1} width={21.1} height={14.5} fill="transparent"><title>{NA("USB media slots — tracks come from the Library")}</title></rect>
        <SPush cx={36.7} cy={57.8} r={4} label="" aria="USB stop (unload the track)" fill="url(#c3k-cone)" ring="#0a0a0a" ringWidth={0.6}
          disabled={!has || playing} onClick={eject} title={playing ? "USB STOP: not during playback" : "USB STOP: stop the medium and unload the track (the Library stands in for the USB device)"} />
        <rect x={6.6} y={70.7} width={36.6} height={23.3} fill="transparent"><title>{NA("SD memory card slot (media slots) — tracks come from the Library")}</title></rect>
        <SPush cx={25.3} cy={116} r={3.2} label="" aria="Time mode (hold: Auto Cue)" fill="url(#c3k-cone)" ring="#0a0a0a" ringWidth={0.5} lit={false}
          title="TIME MODE: switch remaining / elapsed time; press and hold: AUTO CUE on/off" onDown={timeDown} onUp={timeUp} />
        <SPush x={8} y={131.8} w={15.7} h={6.4} rx={1} label="SLIP" size={2.8} aria="Slip" lit={d?.slip} blink={d?.slip_active} color={RED} textColor="#ff5a5f" litText="#4a0808"
          fill="#3a1416" ring="#0c0c0c" ringWidth={0.6} disabled={!has} onClick={() => send({ action: "slip", on: !d?.slip })} />
        <SPush x={27.6} y={131.8} w={15.6} h={6.4} rx={1} label="QUANTIZE" size={2.2} aria="Quantize" lit={quantize} color={RED} textColor="#ff5a5f" litText="#4a0808"
          fill="#3a1416" ring="#0c0c0c" ringWidth={0.6} onClick={() => setQuantize((q) => !q)} title={`QUANTIZE (${beatTxt(cfg.quantizeBeat)} beat)`} />

        {/* CALL/DELETE and hot cue pads A–H */}
        <SPush x={8.4} y={161.2} w={22.6} h={12.3} rx={1.2} label="" aria="Call / delete (held)" lit={callDel} color="#e8e8e8"
          fill="url(#c3k-key)" ring="#0c0c0c" ringWidth={0.6} title="CALL/DELETE (tap to hold): + HOT CUE deletes it, + BEAT JUMP changes the number of beats; with HOT CUE AUTO LOAD OFF, calls up Hot Cues"
          onClick={() => setCallDel((s) => !s)} />
        <g style={{ pointerEvents: "none" }}>
          <rect x={16.4} y={164} width={6.6} height={6.6} rx={0.8} fill={callDel ? "#d8d8d8" : "#3a3a3c"} stroke="#0a0a0a" strokeWidth={0.4} />
          <path d="M16.6 164.2L22.8 170.4" stroke={callDel ? "#fff" : "#6a6a6a"} strokeWidth={0.5} />
        </g>
        {hot.map((c, i) => {
          const x = 50 + i * 29.65, lit = !!c && isCalled(c);
          const blink = (callMode && !!c && !called.has(c.id)) || (slipBlink && lit);
          return (
            <g key={i}>
              <SPush x={x} y={161} w={22} h={13.2} rx={1.4} label="" color="#3a3a3c" fill="url(#c3k-pad)" ring="#0a0a0a" ringWidth={0.7} lit={false} blink={blink} disabled={!has}
                aria={c ? `Hot cue ${"ABCDEFGH"[i]}${isLoopCue(c) ? " (loop)" : ""} (CALL/DELETE or Shift deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`}
                onDown={() => padDown(i)} onUp={() => padUp(i)} />
              <g style={{ pointerEvents: "none" }}>
                <text x={x + 3} y={166.6} fontSize={2.7} fontWeight={700} fill={lit ? padCol(i) : PAD[i]} opacity={lit ? 1 : 0.85}>{"ABCDEFGH"[i]}</text>
                <rect x={x + 3} y={169.8} width={16} height={1.1} rx={0.4} fill={lit ? padCol(i) : PAD[i]} opacity={lit ? 1 : 0.3} filter={lit ? "url(#glow)" : undefined} />
              </g>
            </g>
          );
        })}

        {/* loop section */}
        <circle cx={18} cy={191.5} r={8.8} fill="#0c0c0c" style={{ pointerEvents: "none" }} />
        <circle cx={43.2} cy={191.5} r={8.8} fill="#0c0c0c" style={{ pointerEvents: "none" }} />
        <SPush cx={18} cy={191.5} r={7.9} label="" aria="Loop in / cue (during a loop: IN ADJUST)" fill={has ? "url(#c3k-orange)" : "url(#c3k-orange-off)"} ring="#1a1a1a" ringWidth={0.5} color={ORANGE}
          disabled={!has} lit={false} blink={adjust === "in" || (slipBlink && playing)} onClick={loopInPress} />
        <SPush cx={43.2} cy={191.5} r={7.9} label="" aria="Loop out (during a loop: OUT ADJUST)" fill={has ? "url(#c3k-orange)" : "url(#c3k-orange-off)"} ring="#1a1a1a" ringWidth={0.5} color={ORANGE}
          disabled={!has || (loopIn == null && !d?.loop_active)} lit={false} blink={adjust === "out"} onClick={loopOut} />
        <circle cx={73.5} cy={191.5} r={8.3} fill="#121213" stroke="#2e2e30" strokeWidth={0.6} style={{ pointerEvents: "none" }} />
        <SPush cx={73.5} cy={191.5} r={6.2} label="" aria="Reloop / exit" fill="url(#c3k-dark)" ring="#050505" ringWidth={0.8} color="url(#c3k-dark)"
          disabled={!has || !(d && d.loop_end_s > d.loop_start_s)} lit={d?.loop_active}
          onClick={() => { send(d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); setAdjust(null); }} />
        <circle cx={73.5} cy={191.5} r={1.6} fill={d?.loop_active ? "#ffb000" : "#5a4210"} filter={d?.loop_active ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <SPush cx={17.75} cy={218.5} r={5.6} label="4" size={4.6} aria="4 beat loop (1/2X while looping)" fill="url(#c3k-dark)" ring="#050505" ringWidth={0.7} color="url(#c3k-dark)" textColor="#f2a52a" litText="#ffc040"
          disabled={!d?.grid_valid} lit={d?.loop_active} blink={slipBlink && playing} onClick={() => loopBeats(4)} title="4 BEAT LOOP; during loop playback: 1/2X" />
        <SPush cx={43.25} cy={218.5} r={5.6} label="8" size={4.6} aria="8 beat loop (2X while looping)" fill="url(#c3k-dark)" ring="#050505" ringWidth={0.7} color="url(#c3k-dark)" textColor="#f2a52a" litText="#ffc040"
          disabled={!d?.grid_valid} lit={d?.loop_active} blink={slipBlink && playing} onClick={() => loopBeats(8)} title="8 BEAT LOOP; during loop playback: 2X" />
        <SPush x={10.5} y={236} w={14} h={12.5} rx={1} label="◀" size={3} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.6} textColor="#ececec"
          aria={callDel ? "Beat jump value down" : `Jump back ${beatTxt(jumpBeats)} beats`} disabled={!d?.grid_valid && !callDel}
          onClick={() => (callDel ? setOpt("beatJump", BJ_VALUES[Math.max(0, BJ_VALUES.indexOf(jumpBeats) - 1)]) : send({ action: "beat_jump", beats: -jumpBeats }))} />
        <SPush x={36.2} y={236} w={14} h={12.5} rx={1} label="▶" size={3} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.6} textColor="#ececec"
          aria={callDel ? "Beat jump value up" : `Jump forward ${beatTxt(jumpBeats)} beats`} disabled={!d?.grid_valid && !callDel}
          onClick={() => (callDel ? setOpt("beatJump", BJ_VALUES[Math.min(BJ_VALUES.length - 1, BJ_VALUES.indexOf(jumpBeats) + 1)]) : send({ action: "beat_jump", beats: jumpBeats }))} />

        {/* DIRECTION FWD / REV / SLIP REV lever */}
        <rect x={11.2} y={lever} width={15.6} height={9} rx={0.8} fill={d?.reverse || slipRev ? "#4a2a2e" : "#3e3e40"} stroke="#0a0a0a" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <rect x={12.2} y={lever + 3.6} width={13.6} height={1.8} fill={d?.reverse || slipRev ? "#ff4a62" : "#5a5a5c"} style={{ pointerEvents: "none" }} />
        <SPush x={28.6} y={266.6} w={16.4} h={6.4} rx={0.4} label="SLIP REV" size={2.3} aria="Slip reverse (hold)" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#d0d0d0" color="#050505" litText="#ffffff"
          lit={slipRev} disabled={!has} onDown={slipRevDown} onUp={slipRevUp} />
        <SPush x={28.6} y={273.1} w={16.4} h={6.4} rx={0.4} label="FWD" size={2.5} aria="Direction forward" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#d0d0d0" color="#050505" litText="#ffffff"
          lit={has && !d?.reverse} disabled={!has} onClick={() => send({ action: "reverse", on: false })} />
        <SPush x={28.6} y={279.6} w={16.4} h={6.4} rx={0.4} label="REV" size={2.5} aria="Direction reverse" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#e5454f" color="#050505" litText="#ff4a62"
          lit={d?.reverse && !slipRev} disabled={!has} onClick={() => send({ action: "reverse", on: true })} />

        {/* TRACK SEARCH / SEARCH */}
        {round(17.6, 312.7, 6.2, "|◀◀", { aria: "Track search back (twice: previous track)", fill: "url(#c3k-cone)", textColor: "#f5b400", size: 3.2,
          onDown: () => { trackHeld.current = -1; trackAcc.current = 0; }, onUp: () => { trackHeld.current = 0; }, onClick: trackBack })}
        {round(38.8, 312.7, 6.2, "▶▶|", { aria: "Track search forward (next track)", fill: "url(#c3k-cone)", textColor: "#f5b400", size: 3.2,
          onDown: () => { trackHeld.current = 1; trackAcc.current = 0; }, onUp: () => { trackHeld.current = 0; }, onClick: () => trackStep(1) })}
        {round(17.6, 339.5, 6.2, "◀◀", { aria: "Search back", disabled: !has, fill: "url(#c3k-cone)", textColor: "#f5b400", size: 3.2, onDown: () => searchDown(-1), onUp: searchUp })}
        {round(38.8, 339.5, 6.2, "▶▶", { aria: "Search forward", disabled: !has, fill: "url(#c3k-cone)", textColor: "#f5b400", size: 3.2, onDown: () => searchDown(1), onUp: searchUp })}

        {/* CUE and PLAY/PAUSE */}
        <SPush cx={28} cy={378.3} r={16} label="CUE" color="url(#c3k-cone)" ring="#fdb22f" ringWidth={2.8} fill="url(#c3k-cone)" textColor="#e8e8e8" litText="#ffffff" size={4.2} aria="Cue"
          disabled={!has} lit={atCue && !playing} blink={has && !playing && !atCue}
          onDown={() => { if (paused) { send({ action: "scratch", touch: false, speed: 0 }); setPaused(false); } send({ action: "cue_down" }); }} onUp={() => send({ action: "cue_up" })} />
        <SPush cx={28} cy={424.2} r={16} label="▶/❚❚" color="url(#c3k-cone)" ring="#2fc23a" ringWidth={2.8} fill="url(#c3k-cone)" textColor="#e8e8e8" litText="#ffffff" size={4} aria={playing && !paused ? "Pause" : "Play"}
          disabled={!has} lit={playing && !paused} blink={has && (!playing || paused)} onClick={playPause} />
        {[378.3, 424.2].map((cy) => <circle key={cy} cx={28} cy={cy} r={14.5} fill="none" stroke="#1a1a1a" strokeWidth={0.8} style={{ pointerEvents: "none" }} />)}

        {/* jog wheel: platter top = scratch (Vinyl) / bend (CDJ), outer section = bend; adjust modes and held buttons reroute it */}
        <SJog cx={JX} cy={JY} r={104} innerR={33.6} n={n} d={d} tr={jogTr} vinyl={vinyl} sensitivity={1.5 - jogAdj} color={color} />
        <JogFace d={d} vinyl={vinyl} cueS={has ? d?.cue_s ?? null : null} warn={cfg.jogRing && playing && has && remainS < 30} lcd={cfg.jogLcd} ring={ringLvl} artTitle={d?.title ?? ""} />

        {/* encoder pod: BACK, TAG TRACK/REMOVE, rotary selector, TRACK FILTER/EDIT, SHORTCUT */}
        {podKey(279.2, 47.9, 14.8, 17.3, "BACK", { aria: "Back (hold: top level)", disabled: page === "wave" && !popup && !grid, onDown: backDown, onUp: backUp })}
        {podKey(295.6, 47.9, 14.8, 17.3, two(303, "TAG TRACK", "/ REMOVE", 1.1), { size: 1.9, aria: "Tag track / remove", disabled: !(page === "wave" ? d?.asset_id : highlighted),
          title: "Press: register / delete the track in the Tag List; on the TAG LIST screen, press and hold deletes it",
          onDown: () => startHold(() => { if (page === "tag") tagToggle(highlighted, true); }),
          onUp: () => { if (endHold() || page === "tag") return; tagToggle(page === "wave" ? d?.asset_id ?? undefined : highlighted); } })}
        {podKey(279.2, 103, 14.8, 21, <><tspan x={286.6} dy={-2.4}>• TRACK</tspan><tspan x={286.6} dy={2.4}>FILTER</tspan><tspan x={286.6} dy={2.4}>━ EDIT</tspan></>, {
          size: 1.9, color: "#16324a", litText: "#9fd0ff", lit: filterOn, aria: "Track filter (hold: edit)",
          title: "Press: narrow down the BROWSE / PLAYLIST lists by the filter conditions; press and hold: Track Filter editing screen",
          onDown: () => startHold(() => { setPage("filter"); setCursor(0); }),
          onUp: () => {
            if (endHold()) return;
            if (page === "tag" || page === "search") { notify("Track Filter can't be used on the TAG LIST or SEARCH screen", "err"); return; }
            setFilterOn((f) => !f); ctxList.current = []; if (page === "browse" || page === "crate") window.setTimeout(() => openList(page as Page, crateId), 0);
          } })}
        {podKey(295.6, 103, 14.8, 21, two(303, "SHORT", "CUT", 1.2), { size: 2.2, color: "#4a4f55", litText: "#fff", lit: page === "shortcut", aria: "Shortcut",
          onClick: () => { setCursor(0); setPage((p) => (p === "shortcut" ? "wave" : "shortcut")); } })}
        <circle cx={295} cy={85.5} r={22.4} fill="url(#c3k-podring)" stroke="#0a0a0a" strokeWidth={0.8} style={{ pointerEvents: "none" }} />
        <circle cx={295} cy={85.5} r={14.4} fill="#0e0e0f" style={{ pointerEvents: "none" }} />
        <SKnob x={295} y={85.5} r={10.4} aria={listPage ? "Rotary selector (cursor)" : grid ? "Rotary selector (beatgrid)" : "Rotary selector (waveform zoom)"}
          value={rotVal} min={rotMin} max={rotMax} def={listPage ? cursor : grid ? gridAcc : 8}
          onChange={(x) => {
            const v = x > rotVal ? Math.max(Math.round(x), rotVal + 1) : x < rotVal ? Math.min(Math.round(x), rotVal - 1) : rotVal;  // detented: every move is ≥ one click
            if (listPage) { const dlt = v - cursor; setCursor(Math.max(0, Math.min(rows.length - 1, pageJump ? cursor + Math.sign(dlt) * PAGE : v))); }
            else if (grid) { const dlt = v - gridAcc; setGridAcc(v); if (dlt) gridDo({ op: "shift", frames: (dlt * sr) / 1000 }); }
            else setZoom(Math.max(2, Math.min(32, v)));
          }}
          format={(x) => (listPage ? `item ${Math.round(x) + 1} of ${rows.length}` : grid ? `grid ${Math.round(x)} ms` : `zoom ${Math.round(x)} beats`)}
          skirt="#0b0b0c" ring="#2a2a2a" tick="none" face="url(#c3k-cone)" capFill="url(#c3k-cone)" capScale={1.15} pointer="#f0f0f0" />
        <circle cx={295} cy={85.5} r={11.4} fill="none" stroke="#f4f4f4" strokeWidth={1.4} style={{ pointerEvents: "none" }} />
        <SPush cx={295} cy={85.5} r={3.6} label="" aria="Rotary selector press (hold: Grid Adjust / Page Jump)" fill="transparent" ring="transparent" ringWidth={0}
          title="Press: confirm the highlighted item. Press and hold: Grid Adjust mode on the Waveform screen, Page Jump mode on a list"
          onDown={rotaryDown} onUp={rotaryUp} />

        {/* VINYL SPEED ADJ., cue/loop call, delete, memory */}
        <SKnob x={301.5} y={166.4} r={4.6} aria="Vinyl speed adjust" value={vsa} min={0} max={1} def={0.85} onChange={setVsa} disabled={!vinyl}
          title={vinyl ? `VINYL SPEED ADJ. (${cfg.vinylAdjust}): ${vsaSec.toFixed(2)} s` : "VINYL SPEED ADJ. works in Vinyl mode"}
          format={(x) => `${((1 - x) * 3).toFixed(2)} s ${cfg.vinylAdjust}`} skirt="#1f1f20" ring="#1f1f20" tick="none" face="url(#c3k-cone)" capFill="url(#c3k-cone)" pointer="#f2f2f2" />
        {round(211, 191.5, 3.5, "◀", { aria: d?.loop_active ? "Loop 1/2X" : "Cue/loop call previous", disabled: !d?.loop_active && !memories.length, onClick: () => callPress(-1), size: 2.2, textColor: "#f5a020" })}
        {round(229, 191.5, 3.5, "▶", { aria: d?.loop_active ? "Loop 2X" : "Cue/loop call next", disabled: !d?.loop_active && !memories.length, onClick: () => callPress(1), size: 2.2, textColor: "#f5a020" })}
        {round(250.5, 191.5, 5.3, "", { aria: "Delete memory cue/loop", ring: "#050505", ringWidth: 0.8, disabled: !curMemory, onClick: deletePress, title: "DELETE: deletes the called-up saved cue / loop" })}
        {round(268.5, 191.5, 4.2, "", { aria: "Memory (save cue/loop)", disabled: !has, onClick: memoryPress, title: "MEMORY: saves the cue point (or the loop)" })}

        {/* VINYL/CDJ indicator + JOG MODE */}
        <g style={{ pointerEvents: "none" }}>
          <rect x={285} y={186.5} width={19} height={11.5} rx={0.8} fill="#2c2c2e" />
          <path d="M285 198 L304 186.5 V198 Z" fill="#000" opacity={0.25} />
          <text x={294.5} y={190.8} fontSize={2.8} fontWeight={700} fill={vinyl ? "#2a9bff" : "#173a5c"} textAnchor="middle">VINYL</text>
          <text x={294.5} y={196.4} fontSize={2.8} fontWeight={700} fill={vinyl ? "#3e4a14" : "#c7dd2f"} textAnchor="middle">CDJ</text>
        </g>
        <SPush x={305} y={186.5} w={14} h={11.5} rx={1} label={two(312, "JOG", "MODE", 1.4)} size={2.6} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.5} textColor="#e6e6e6"
          aria={`Jog mode (${vinyl ? "Vinyl" : "CDJ"})`} onClick={() => setVinyl((v) => !v)} title="JOG MODE: Vinyl / CDJ" />

        {/* BEAT SYNC / MASTER / KEY SYNC */}
        <SPush x={285} y={215.5} w={14} h={12} rx={1} label={two(292, "BEAT", "SYNC", 1.4)} size={2.6} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.5} textColor="#e6e6e6" color="#1d3a52" litText="#d8f0ff"
          aria="Beat sync (hold: Instant Doubles)" disabled={!has && !master} lit={d?.sync} onDown={syncDown} onUp={syncUp} />
        <SPush x={305} y={215.5} w={14} h={12} rx={1} label="MASTER" size={2.4} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.5} textColor="#e0961e" color="#4a3208" litText="#ffbe3a"
          aria="Tempo master" disabled={!has} lit={d?.is_master} onClick={masterPress}
          title={d?.is_master ? "This deck is the sync master: press to hand it to another playing deck" : "MASTER: set this deck as the sync master"} />
        <SPush x={292} y={233.8} w={20} h={5.8} rx={0.8} label="KEY SYNC" size={2.4} fill="url(#c3k-key)" ring="#0a0a0a" ringWidth={0.5} textColor="#1d9bf0" color="#13306a" litText="#9fd0ff"
          aria="Key sync" lit={keySync} disabled={!has || (!keySync && !keyShift && !masterKey)} onClick={keySyncPress}
          title="KEY SYNC: adjust to the sync master's key with the least change; press again (or MASTER TEMPO) to reset" />
        <SKnob x={255.5} y={221.6} r={4.6} aria="Jog adjust" value={jogAdj} min={0} max={1} def={0.5} onChange={setJogAdj} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")}
          skirt="#1b1b1c" ring="#1b1b1c" tick="none" face="url(#c3k-cone)" capFill="url(#c3k-cone)" pointer="#f2f2f2" />

        {/* tempo */}
        <circle cx={302} cy={270.6} r={4.6} fill="#121213" style={{ pointerEvents: "none" }} />
        {round(302, 270.6, 3.4, "", { aria: `Tempo range ${range === 100 ? "WIDE" : range}`, fill: "url(#c3k-cone)", ring: "#0a0a0a",
          onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO ±6 (0.02%) / ±10 (0.05%) / ±16 (0.05%) / WIDE ±100% (0.5%)" })}
        <circle cx={302} cy={294} r={4.6} fill="#121213" style={{ pointerEvents: "none" }} />
        {round(302, 294, 3.4, "●", { aria: "Master tempo", size: 3, fill: "url(#c3k-cone)", textColor: "#5a1614", color: "url(#c3k-cone)", litText: "#ff2a20", ring: "#0a0a0a", disabled: !has, lit: d?.keylock, onClick: masterTempo })}
        {round(271.5, 370.5, 3.9, "", { aria: "Tempo reset", fill: "url(#c3k-dark)", ring: "#050505", ringWidth: 0.8, lit: tempoReset, color: "url(#c3k-dark)", disabled: !has, onClick: toggleTempoReset,
          title: "TEMPO RESET: play at the original speed regardless of the TEMPO slider (indicator lit)" })}
        <rect x={280.5} y={369.8} width={4.5} height={1.5} rx={0.5} fill={tempoReset ? "#9be22d" : "#2a3a14"} filter={tempoReset ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <SFader x={301.5} y={320.5} w={2} h={100} aria={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, slider))} min={-range} max={range} def={0} invert centerDetent
          onChange={has ? moveSlider : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent${d?.sync ? " (Beat Sync controls the tempo)" : tempoReset ? " (Tempo Reset on)" : ""}`} capw={19} caph={19.6} tickSide="none"
          capFill="url(#c3k-fcap)" capLine="#e6e6e6" slotFill="#050505" />
        <g style={{ pointerEvents: "none" }} transform={`translate(0 ${capY})`}>
          <rect x={292} y={-9.8} width={19} height={19.6} rx={1} fill="url(#c3k-fcap)" stroke="#0a0a0a" strokeWidth={0.4} />
          <rect x={292} y={-9.8} width={19} height={5.6} rx={1} fill="#3c3c3e" opacity={0.9} />
          <rect x={292} y={4.2} width={19} height={5.6} rx={1} fill="#262628" opacity={0.95} />
          <path d="M292.2 -3.4H310.8M292.2 3.4H310.8" stroke="#0c0c0c" strokeWidth={0.5} />
          <path d="M292.6 0H310.4" stroke="#e6e6e6" strokeWidth={0.6} />
        </g>
      </Unit>
    </div>
  );
}
