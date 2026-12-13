// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) CDJ-3000X media player top panel.
// Geometry: measured from the official top-down render (329 mm body width, 466 mm overall depth including the raised
// 10.1" touch-screen module); colours sampled from the same render. No manufacturer logos are drawn. Enabled controls
// drive the engine; controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import type { Tr } from "../../hardware/PlayerFace";

// Hot-cue colours as printed on the reference pads (A–H).
const PAD = ["#e5413c", "#26a7d5", "#97db30", "#e6c2db", "#27d325", "#e0a52a", "#2a5fe0", "#c3cf33"];
const RANGES = [6, 10, 16, 50];
const JUMPS = [1, 2, 4, 8, 16, 32, 64];
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;

const W = 329, H = 466;
const JX = 164.5, JY = 329.5; // jog centre
const ORANGE = "#f5ac2a", BLUE = "#2552c4", RED = "#f03035", LEG = "#c9c9c9";

// Unit-specific paints (ids prefixed cdjx-).
const BG = `<defs>
<linearGradient id="cdjx-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#262628"/><stop offset=".5" stop-color="#202022"/><stop offset="1" stop-color="#1b1b1c"/></linearGradient>
<linearGradient id="cdjx-bezel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#333335"/><stop offset="1" stop-color="#2b2b2d"/></linearGradient>
<linearGradient id="cdjx-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3b3b3d"/><stop offset="1" stop-color="#2c2c2e"/></linearGradient>
<linearGradient id="cdjx-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#363638"/><stop offset="1" stop-color="#28282a"/></linearGradient>
<radialGradient id="cdjx-chrome" cx="50%" cy="50%" r="50%"><stop stop-color="#8d8d8d"/><stop offset=".55" stop-color="#5c5c5c"/><stop offset="1" stop-color="#2a2a2a"/></radialGradient>
<linearGradient id="cdjx-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".3" stop-color="#bdbdbd"/><stop offset=".5" stop-color="#6a6a6a"/><stop offset=".7" stop-color="#b5b5b5"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
<radialGradient id="cdjx-dark" cx="40%" cy="35%" r="70%"><stop stop-color="#3a3c3d"/><stop offset="1" stop-color="#151617"/></radialGradient>
<radialGradient id="cdjx-platter" cx="50%" cy="50%" r="50%"><stop stop-color="#121212"/><stop offset=".25" stop-color="#0b0b0b"/><stop offset=".9" stop-color="#0d0d0d"/><stop offset="1" stop-color="#191919"/></radialGradient>
<linearGradient id="cdjx-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity="0"/><stop offset=".45" stop-color="#ffffff" stop-opacity="0"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".07"/><stop offset=".62" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
<linearGradient id="cdjx-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f2f2f2"/><stop offset=".35" stop-color="#9a9a9a"/><stop offset=".55" stop-color="#e9e9e9"/><stop offset=".8" stop-color="#ffffff"/><stop offset="1" stop-color="#8a8a8a"/></linearGradient>
<radialGradient id="cdjx-knurl" cx="50%" cy="50%" r="50%"><stop offset=".78" stop-color="#2a2a2a"/><stop offset=".88" stop-color="#3a3a3a"/><stop offset="1" stop-color="#2c2c2c"/></radialGradient>
<radialGradient id="cdjx-bump" cx="42%" cy="36%" r="65%"><stop stop-color="#6e6e70"/><stop offset=".45" stop-color="#48484a"/><stop offset=".85" stop-color="#2a2a2b"/><stop offset="1" stop-color="#1c1c1d"/></radialGradient>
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
      <rect x={281} y={65.5} width={37} height={15} rx={1.5} fill="#121214" />
      <path d="M284.5 92 Q284.5 83 293 83 H306 Q314.5 83 314.5 92 V152 Q314.5 161 306 161 H293 Q284.5 161 284.5 152 Z" fill="#0d0d0f" stroke="#2a2a2c" strokeWidth={0.6} />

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

      <Label x={20} y={212.2} size={2.8} fill={LEG} weight={600}>IN/CUE</Label>
      <Label x={44} y={212.2} size={2.8} fill={LEG} weight={600}>OUT</Label>
      <Label x={72.5} y={212.2} size={2.8} fill={LEG} weight={600}>RELOOP/EXIT</Label>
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
      <rect x={285} y={210.5} width={33} height={16} rx={1.6} fill="#111112" stroke="#2c2c2e" strokeWidth={0.5} />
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
function JogFace({ d, vinyl, frac }: { d?: DeckView; vinyl: boolean; frac: number }) {
  const bumps = 30;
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
      <circle cx={JX} cy={JY} r={84} fill="none" stroke="#38383a" strokeWidth={18.5} opacity={0.8} />
      <circle cx={JX} cy={JY} r={93.1} fill="none" stroke="url(#cdjx-rim)" strokeWidth={0.7} opacity={0.55} />
      <circle cx={JX} cy={JY} r={74.8} fill="none" stroke="#151515" strokeWidth={0.9} />
      {Array.from({ length: bumps }, (_, i) => {
        const a = (i * 360) / bumps;
        const [x, y] = at(85, a);
        const dots = [at(78, a + 6), at(91.2, a + 6), at(79, a + 3.6), at(79, a + 8.4)];
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={5.3} ry={4.3} transform={`rotate(${a} ${x} ${y})`} fill="url(#cdjx-bump)" stroke="#1c1c1c" strokeWidth={0.4} />
            {dots.map(([dx, dy], k) => <circle key={k} cx={dx} cy={dy} r={k === 1 ? 0.5 : 0.42} fill="#4c4c4e" stroke="#1a1a1a" strokeWidth={0.15} />)}
          </g>
        );
      })}
      {/* chrome platter edge and platter */}
      <circle cx={JX} cy={JY} r={73.4} fill="none" stroke="#0a0a0a" strokeWidth={1.4} />
      <circle cx={JX} cy={JY} r={72.4} fill="none" stroke="url(#cdjx-rim)" strokeWidth={1.3} />
      <circle cx={JX} cy={JY} r={71.6} fill="url(#cdjx-platter)" opacity={0.92} />
      {Array.from({ length: 22 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={20 + i * 2.4} fill="none" stroke="#1a1a1a" strokeWidth={0.35} opacity={0.7} />)}
      <circle cx={JX} cy={JY} r={71.6} fill="url(#cdjx-sheen)" />
      <g transform={`rotate(${rot} ${JX} ${JY})`}><rect x={JX - 0.6} y={JY - 71.4} width={1.2} height={3} fill="#d8d8d8" opacity={0.65} /></g>

      {/* on-jog display */}
      <circle cx={JX} cy={JY} r={31} fill="#19191a" stroke="#0a0a0a" strokeWidth={0.6} />
      <path d={arc(27.8, 243, 297)} stroke="url(#cdjx-blue)" strokeWidth={6.4} fill="none" opacity={d?.sync ? 1 : 0.9} />
      <path d={arc(27.8, 63, 117)} stroke="url(#cdjx-blue)" strokeWidth={6.4} fill="none" opacity={d?.sync ? 1 : 0.9} />
      {[[-34, -10], [10, 34], [146, 170], [190, 214]].map(([a0, a1]) => <path key={a0} d={arc(26.2, a0, a1)} stroke="#9a9a9a" strokeWidth={0.35} fill="none" />)}
      {tag("MODE", 0, true, "#bdbdbd")}
      {tag("SLIP", -45, !!d?.slip, "#e5413c")}
      {tag(vinyl ? "VINYL" : "CDJ", 45, true, vinyl ? "#3f7fe0" : "#c7dd5f")}
      {tag("SYNC", 225, !!d?.sync, "#e6e6e6")}
      {tag("MASTER", 135, !!d?.is_master, "#e0a52a")}
      {tag("BEAT SYNC", 180, !!d?.sync, "#bdbdbd")}
      <circle cx={JX} cy={JY} r={23.4} fill="#0a0a0a" />
      <circle cx={JX} cy={JY} r={21.2} fill="none" stroke="#ececec" strokeWidth={4.2} />
      <g transform={`rotate(${rot} ${JX} ${JY})`}><path d={arc(21.2, 24, 40)} stroke="#050505" strokeWidth={4.4} fill="none" /><path d={arc(17, 24, 36)} stroke="#f5a020" strokeWidth={2.2} fill="none" /></g>
      <circle cx={JX} cy={JY} r={16.8} fill="none" stroke="#5a0808" strokeWidth={2.2} />
      <circle cx={JX} cy={JY} r={16.8} fill="none" stroke="#ff1a1a" strokeWidth={2.2} strokeDasharray={`${2 * Math.PI * 16.8 * frac} 999`} transform={`rotate(-90 ${JX} ${JY})`} />
      <circle cx={JX} cy={JY} r={15.6} fill={d?.has_track ? "url(#cdjx-art)" : "#0a0a0a"} stroke="#000" strokeWidth={0.4} />
      <text x={JX} y={JY - 2.2} fontSize={2.6} fontWeight={700} fill="#ffd36a" textAnchor="middle">{(d?.title ?? "").slice(0, 18)}</text>
      <text x={JX} y={JY + 2.6} fontSize={4.4} fontWeight={800} fill="#fff" textAnchor="middle">{fmtTime(d?.position_s)}</text>
    </g>
  );
}

export function CdjUnit({ n, d, tr, color }: { n: number; d?: DeckView; tr: Tr; color: string }) {
  const { notify, go } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false); // CALL/DELETE latched: next hot-cue pad deletes
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [jump, setJump] = useState(16);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [zoom, setZoom] = useState(8);
  const [remain, setRemain] = useState(false);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [slipRev, setSlipRev] = useState(false);
  const slipRevOwnsSlip = useRef(false);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
  const snap = (f: number) => {
    if (!quantize || !g?.beats?.length) return f;
    let best = g.beats[0];
    for (const b of g.beats) if (Math.abs(b - f) < Math.abs(best - f)) best = b;
    return best;
  };
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); tr(n, { action: "rate", rate: 1 + x / 100 }); };
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const hotFrames = hot.filter(Boolean).map((c) => c!.frame).sort((a, b) => a - b);
  const call = (dir: 1 | -1) => {
    const t = dir > 0 ? hotFrames.find((f) => f > pos + 10) : [...hotFrames].reverse().find((f) => f < pos - 10);
    if (t != null) tr(n, { action: "seek", frame: t });
  };
  const pad = async (i: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && (del || shift)) { await api.deleteCue(c.id); setShift(false); reload(); }
      else if (c) tr(n, { action: "seek", frame: c.frame });
      else { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); }
    } catch (e) { notify(errText(e), "err"); }
  };
  const loopBeats = (k: number) => {
    if (d?.loop_active) {
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * (k === 4 ? 0.5 : 2);
      if (len > sr * 0.01 && a + len < d.duration_s * sr) tr(n, { action: "loop_set", start: a, end: a + len });
    } else tr(n, { action: "loop", beats: k });
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d?.grid_valid ? Math.floor(d.beat) : null;
  const resetTimer = useRef<number | null>(null);
  const resetTempo = () => {
    if (!d) return;
    if (resetTimer.current) window.clearInterval(resetTimer.current);
    let r = d.rate;
    resetTimer.current = window.setInterval(() => {
      r += (1 - r) * 0.35;
      if (Math.abs(r - 1) < 0.0005) { r = 1; window.clearInterval(resetTimer.current!); resetTimer.current = null; }
      tr(n, { action: "rate", rate: r });
    }, 40);
  };
  useEffect(() => () => { if (resetTimer.current) window.clearInterval(resetTimer.current); }, []);
  // SLIP REV lever (momentary up position): reverse with slip while held, then return to the slip (shadow) position.
  const slipRevDown = () => {
    if (!has) return;
    slipRevOwnsSlip.current = !d?.slip;
    if (!d?.slip) tr(n, { action: "slip", on: true });
    tr(n, { action: "reverse", on: true });
    setSlipRev(true);
  };
  const slipRevUp = () => {
    if (!slipRev) return;
    tr(n, { action: "reverse", on: false });
    if (slipRevOwnsSlip.current) tr(n, { action: "slip", on: false });
    slipRevOwnsSlip.current = false;
    setSlipRev(false);
  };
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
  // Small rectangular key in the reference finish.
  const key = (x: number, y: number, w: number, h: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${x},${y}`} x={x} y={y} w={w} h={h} rx={1} label={label} size={2.7} fill="url(#cdjx-key)" ring="#111" ringWidth={0.5} textColor="#e6e6e6" {...extra} />;
  // Small round metallic button (track search, search, cue/loop call, tempo range, master tempo …).
  const dot = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={r * 0.62} fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} textColor="#eaeaea" color="#e9f2ff" {...extra} />;
  const two = (x: number, a: string, b: string, dy = 1.4) => <><tspan x={x} dy={-dy}>{a}</tspan><tspan x={x} dy={dy * 2.05}>{b}</tspan></>;
  const zeroLit = Math.abs(pitch) < 0.005;
  const lever = slipRev ? 290.6 : d?.reverse ? 301.6 : 296;

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />

        {/* screen-bezel keys */}
        {([["SOURCE", () => go?.("library"), false], ["BROWSE", () => go?.("library"), true], ["TAG LIST", null, true], ["PLAYLIST", () => go?.("set"), true], ["SEARCH", () => go?.("library"), true], ["MENU", null, false]] as [string, (() => void) | null, boolean][]).map(([l, f, blue], i) =>
          key(62.6 + i * 35.3, 18.8, 27.7, 7.2, l, { size: 2.9, textColor: blue ? BLUE : "#e8e8e8", ...(f ? { onClick: f } : dead(l === "MENU" ? "unit settings menu" : "tag list")) }))}

        <SScreen x={53} y={33} w={223} h={142}>
          <div className="cdjs">
            <div className="cdjs-top">
              <span className="cdjs-deck" style={{ background: color }}>{n + 1}</span>
              <div className="cdjs-track"><b>{d?.title ?? "No track loaded"}</b><span>{detail?.summary?.artist ?? (has ? "" : "Load a track from the Library")}</span></div>
              <span className="cdjs-key">{detail?.summary?.camelot ?? "—"}</span>
              <div className="cdjs-bpm"><b>{d?.bpm ? d.bpm.toFixed(1) : "—"}</b><span>{`${pitch >= 0 ? "+" : ""}${pitch.toFixed(2)}%`} <em>±{range === 50 ? "WIDE" : range}</em>{d?.keylock && <i>MT</i>}</span></div>
            </div>
            <div className="cdjs-flags">
              {d?.is_master && <span className="m">MASTER</span>}{d?.sync && <span className="s">SYNC</span>}{quantize && <span>QUANTIZE</span>}
              {d?.slip && <span className={d.slip_active ? "s blink" : "s"}>SLIP</span>}{d?.reverse && <span className="w">REV</span>}{d?.loop_active && <span className="l">LOOP</span>}
              <span className="grow" />{beatNo != null && <span className="beat">{[0, 1, 2, 3].map((b) => <i key={b} className={((beatNo % 4) + 4) % 4 === b ? "on" : ""} />)}</span>}
              <span role="button" tabIndex={0} style={{ cursor: "pointer" }} title="Beat jump size (click to change)" aria-label={`Beat jump size ${jump}`}
                onClick={() => setJump((j) => JUMPS[(JUMPS.indexOf(j) + 1) % JUMPS.length])}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setJump((j) => JUMPS[(JUMPS.indexOf(j) + 1) % JUMPS.length]); } }}>BEAT JUMP {jump}</span>
            </div>
            <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={66} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
              cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
            <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={20} resolution={4}
              frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => tr(n, { action: "seek", frame: f })} />
            <div className="cdjs-bot">
              <button type="button" onClick={() => setRemain((r) => !r)} aria-label="Time mode">{remain ? `−${fmtTime((d?.duration_s ?? 0) - (d?.position_s ?? 0))}` : fmtTime(d?.position_s)}<small>{remain ? "REMAIN" : "ELAPSED"}</small></button>
              <span className="grow" />
              {hot.map((c, i) => <span key={i} className="hc" style={{ borderColor: PAD[i], background: c ? PAD[i] : "transparent" }}>{"ABCDEFGH"[i]}</span>)}
            </div>
          </div>
        </SScreen>

        {/* encoder pod: power, BACK, TAG TRACK, rotary, TRACK FILTER, SHORTCUT */}
        <SPush cx={298.5} cy={73} r={3.2} label="" size={3.6} fill="#121214" ring="#121214" ringWidth={0.3} textColor="#d0d0d0" {...dead("power is managed by the host computer")} aria="Power" />
        <path d="M296.9 71.4a2.2 2.2 0 1 0 3.2 0M298.5 70v3" stroke="#d0d0d0" strokeWidth={0.45} fill="none" strokeLinecap="round" style={{ pointerEvents: "none" }} />
        {key(285.6, 85, 12.2, 11.5, "BACK", { size: 2.4, fill: "#1e1e20", textColor: "#d8d8d8", onClick: () => go?.("library") })}
        {key(299.8, 85, 13.6, 11.5, two(306.6, "TAG TRACK", "/ REMOVE", 1.2), { size: 2, fill: "#1e1e20", textColor: "#d8d8d8", ...dead("tag list") })}
        <SKnob x={298.5} y={115.5} r={8.2} aria="Rotary selector (waveform zoom)" value={zoom} min={2} max={32} def={8} onChange={(x) => setZoom(Math.round(x))}
          format={(x) => `zoom ${Math.round(x)} beats`} skirt="#0b0b0c" ring="#2a2a2a" tick="none" face="url(#cdjx-cone)" capFill="url(#cdjx-cone)" capScale={1.2} pointer="#f0f0f0" />
        <circle cx={298.5} cy={115.5} r={7.5} fill="none" stroke="#f2f2f2" strokeWidth={1.3} style={{ pointerEvents: "none" }} />
        {key(285.6, 136.5, 12.2, 20, two(291.7, "• TRACK", "FILTER", 1.6), { size: 2.1, fill: "#1e1e20", textColor: "#d8d8d8", ...dead("track filter") })}
        {key(299.8, 136.5, 13.6, 20, two(306.6, "SHORT", "CUT", 1.2), { size: 2.2, fill: "#1e1e20", textColor: "#d8d8d8", ...dead("shortcut menu") })}

        {/* left column */}
        <rect x={9.2} y={77} width={21} height={63.5} fill="transparent"><title>{NA("USB/SD media — tracks come from the Library")}</title></rect>
        <SPush x={16} y={102.4} w={8} h={3.6} rx={0.8} label="" aria="USB 1 stop" fill="#0c0c0c" ring="#3a3a3a" ringWidth={0.4} {...dead("USB eject — tracks come from the Library")} />
        <SPush x={16} y={146.4} w={8} h={3.6} rx={0.8} label="" aria="USB 2 stop" fill="#0c0c0c" ring="#3a3a3a" ringWidth={0.4} {...dead("USB eject — tracks come from the Library")} />
        <SPush x={13} y={160.6} w={14} h={6} rx={0.8} label="QUANTIZE" size={2.3} aria="Quantize" lit={quantize} color={RED} textColor="#c94c5b" litText="#3a0606"
          fill="#2a1416" ring="#0c0c0c" ringWidth={0.5} onClick={() => setQuantize((q) => !q)} />
        <SPush x={13} y={173.6} w={14} h={6} rx={0.8} label="SLIP" size={2.8} aria="Slip" lit={d?.slip} blink={d?.slip_active} color={RED} textColor="#c94c5b" litText="#3a0606"
          fill="#2a1416" ring="#0c0c0c" ringWidth={0.5} disabled={!has} onClick={() => tr(n, { action: "slip", on: !d?.slip })} />
        <SPush x={10} y={190} w={20.5} h={12.5} rx={1} label="◆" size={4.4} aria="Call / delete (next hot cue pad deletes)" lit={shift} color="#e8e8e8" textColor="#9a9a9a"
          fill="url(#cdjx-key)" ring="#0c0c0c" ringWidth={0.6} title="CALL / DELETE: latch, then press a hot cue pad to delete it" onClick={() => setShift((s) => !s)} />

        {/* hot cue pads A–H */}
        {hot.map((c, i) => {
          const x = 57 + i * 28.1;
          return (
            <g key={i}>
              <SPush x={x} y={190} w={20.4} h={12.4} rx={1.2} label="" color="#3a3a3c" fill="url(#cdjx-pad)" ring="#0d0d0d" ringWidth={0.7} lit={false} disabled={!has}
                aria={c ? `Hot cue ${"ABCDEFGH"[i]} (shift deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`} onClick={(e) => pad(i, e.shiftKey)} />
              <g style={{ pointerEvents: "none" }}>
                <text x={x + 2.6} y={195.2} fontSize={2.7} fontWeight={700} fill={PAD[i]} opacity={c ? 1 : 0.75}>{"ABCDEFGH"[i]}</text>
                <rect x={x + 2.4} y={199.1} width={15.6} height={1.1} rx={0.4} fill={PAD[i]} opacity={c ? 1 : 0.38} filter={c ? "url(#glow)" : undefined} />
              </g>
            </g>
          );
        })}

        {/* loop section */}
        <SPush cx={20} cy={220} r={6.9} label="" aria="Loop in / cue" fill="url(#cdjx-dark)" ring={ORANGE} ringWidth={1.7} color={ORANGE}
          disabled={!has} lit={loopIn != null && !d?.loop_active} onClick={() => setLoopIn(snap(pos))} />
        <SPush cx={44} cy={220} r={6.9} label="" aria="Loop out" fill="url(#cdjx-dark)" ring={ORANGE} ringWidth={1.7} color={ORANGE}
          disabled={!has || (loopIn == null && !d?.loop_active)} onClick={() => {
            if (!d) return;
            const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
            if (end > start + 16) tr(n, { action: "loop_set", start, end });
          }} />
        <SPush cx={72.5} cy={220} r={6.2} label="●" size={4.6} aria="Reloop / exit" fill="#060606" ring="#2e2e30" ringWidth={1.2} color={ORANGE} textColor="#ffb000"
          disabled={!has || !(d && d.loop_end_s > d.loop_start_s)} lit={d?.loop_active}
          onClick={() => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); }} />
        <SPush cx={19.5} cy={244.5} r={4.7} label="4" size={4.4} aria="4 beat loop (halves while looping)" fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} color={ORANGE} textColor="#e7a840"
          disabled={!d?.grid_valid} onClick={() => loopBeats(4)} title="4 BEAT LOOP; while looping: 1/2X" />
        <SPush cx={43.5} cy={244.5} r={4.7} label="8" size={4.4} aria="8 beat loop (doubles while looping)" fill="url(#cdjx-dark)" ring="#0a0a0a" ringWidth={0.6} color={ORANGE} textColor="#e7a840"
          disabled={!d?.grid_valid} onClick={() => loopBeats(8)} title="8 BEAT LOOP; while looping: 2X" />
        {key(13, 261, 14, 11.2, "◀", { size: 3, aria: `Jump back ${jump} beats`, disabled: !d?.grid_valid, onClick: () => tr(n, { action: "beat_jump", beats: -jump }) })}
        {key(37, 261, 14, 11.2, "▶", { size: 3, aria: `Jump forward ${jump} beats`, disabled: !d?.grid_valid, onClick: () => tr(n, { action: "beat_jump", beats: jump }) })}

        {/* SLIP REV / FWD / REV lever */}
        <rect x={15.6} y={lever} width={12.4} height={5.6} rx={0.8} fill="#3a3a3c" stroke="#0a0a0a" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <rect x={16.6} y={lever + 1.6} width={10.4} height={1.2} fill="#58585a" style={{ pointerEvents: "none" }} />
        <SPush x={31} y={289.4} w={15.6} h={5.6} rx={0.4} label="SLIP REV" size={2.4} aria="Slip reverse (hold)" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#e6e6e6" color="#e6e6e6"
          lit={slipRev} disabled={!has} onDown={slipRevDown} onUp={slipRevUp} />
        <SPush x={31} y={295.6} w={15.6} h={5.6} rx={0.4} label="FWD" size={2.5} aria="Direction forward" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#e6e6e6" color="#e6e6e6"
          lit={has && !d?.reverse} disabled={!has} onClick={() => tr(n, { action: "reverse", on: false })} />
        <SPush x={31} y={301.8} w={15.6} h={5.6} rx={0.4} label="REV" size={2.5} aria="Direction reverse" fill="#050505" ring="#050505" ringWidth={0.1} textColor="#e0405a" color="#e0405a"
          lit={d?.reverse && !slipRev} disabled={!has} onClick={() => tr(n, { action: "reverse", on: true })} />

        {dot(21.5, 333.5, 5.3, "|◀◀", { aria: "Track search back", disabled: !has, onClick: () => tr(n, { action: "seek", frame: 0 }), fill: "url(#cdjx-cone)", textColor: "#ffffff" })}
        {dot(40, 333.5, 5.3, "▶▶|", { aria: "Track search forward", fill: "url(#cdjx-cone)", textColor: "#ffffff", ...dead("next track — load from the Library") })}
        {dot(21.5, 358.5, 5.3, "◀◀", { aria: "Search back", disabled: !has, fill: "url(#cdjx-cone)", textColor: "#ffffff",
          onDown: () => tr(n, { action: "scratch", touch: true, speed: -4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}
        {dot(40, 358.5, 5.3, "▶▶", { aria: "Search forward", disabled: !has, fill: "url(#cdjx-cone)", textColor: "#ffffff",
          onDown: () => tr(n, { action: "scratch", touch: true, speed: 4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}

        {/* CUE and PLAY/PAUSE */}
        <SPush cx={30} cy={394.5} r={15.4} label="CUE" color="url(#cdjx-cone)" ring="#f2a52a" ringWidth={2.2} fill="url(#cdjx-cone)" textColor="#e0e0e0" litText="#ffffff" size={4.2} aria="Cue"
          disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
          onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} />
        <SPush cx={30} cy={437.5} r={15.4} label="▶/❚❚" color="url(#cdjx-cone)" ring="#2fd25a" ringWidth={2.2} fill="url(#cdjx-cone)" textColor="#e0e0e0" litText="#ffffff" size={4} aria={d?.playing ? "Pause" : "Play"}
          disabled={!has} lit={d?.playing} blink={has && !d?.playing}
          onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize })} />

        {/* jog wheel: SJog handles touch (platter = scratch in VINYL, ring = bend); ring and on-jog display drawn above */}
        <SJog cx={JX} cy={JY} r={93} innerR={31} n={n} d={d} tr={tr} vinyl={vinyl} sensitivity={0.5 + jogAdj} color={color} />
        <JogFace d={d} vinyl={vinyl} frac={frac} />

        {/* right of the pads: cue/loop call, delete, memory */}
        {dot(208, 219.5, 3.6, "◀", { aria: "Cue call previous", disabled: !hotFrames.length, onClick: () => call(-1), size: 2.2 })}
        {dot(226, 219.5, 3.6, "▶", { aria: "Cue call next", disabled: !hotFrames.length, onClick: () => call(1), size: 2.2 })}
        {dot(242, 219.5, 4.6, "", { aria: "Delete memory cue", ring: "#3a3a3c", ringWidth: 0.8, ...dead("memory cue store") })}
        {dot(255.8, 219.5, 3.4, "", { aria: "Memory", ...dead("memory cue store") })}

        <SKnob x={243} y={247} r={5.2} aria="Jog feel" value={jogAdj} min={0} max={1} def={0.5} onChange={setJogAdj} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")}
          skirt="#1b1b1c" ring="#1b1b1c" tick="#d0d0d0" face="url(#cdjx-cone)" capFill="#2a2a2a" pointer="#f2f2f2" />
        <SKnob x={300} y={195.5} r={6.4} aria="Vinyl speed adjust" value={0.5} min={0} max={1} def={0.5} disabled title={NA("vinyl start/brake time")}
          skirt="#1f1f20" ring="#1f1f20" tick="#d0d0d0" face="url(#cdjx-cone)" capFill="#2a2a2a" pointer="#f2f2f2" />

        {/* VINYL/CDJ indicator + JOG MODE */}
        <g style={{ pointerEvents: "none" }}>
          <rect x={286.4} y={212} width={15.4} height={13} rx={0.8} fill="#030303" />
          <path d="M286.4 225 L301.8 212 V225 Z" fill="#000" opacity={0.6} />
          <text x={294.1} y={217.2} fontSize={2.7} fontWeight={800} fill={vinyl ? "#3f6fe0" : "#22305a"} textAnchor="middle">VINYL</text>
          <text x={294.1} y={222.8} fontSize={2.7} fontWeight={800} fill={vinyl ? "#4d5a1f" : "#c7dd5f"} textAnchor="middle">CDJ</text>
        </g>
        {key(303.6, 212, 13, 13, two(310.1, "JOG", "MODE", 1.4), { size: 2.6, aria: "Jog mode", fill: "#1d1d1f", lit: false, onClick: () => setVinyl((v) => !v), title: "JOG MODE: VINYL / CDJ" })}

        {/* sync section */}
        {key(287.2, 240.6, 12, 11, two(293.2, "BEAT", "SYNC", 1.4), { size: 2.6, aria: "Sync", fill: "#262628", color: "#dfe7ef", disabled: !has, lit: d?.sync, onClick: () => tr(n, { action: "sync", on: !d?.sync }) })}
        {key(305.4, 240.6, 12, 11, "MASTER", { size: 2.4, aria: "Tempo master", fill: "#262628", textColor: "#d9a531", color: "#f5ac2a", disabled: !has, lit: d?.is_master, onClick: () => tr(n, { action: "master" }) })}
        {key(291, 258.4, 19.5, 7.6, "KEY SYNC", { size: 2.4, fill: "#0b1a33", textColor: BLUE, ...dead("key shift independent of tempo") })}

        {/* tempo */}
        {dot(302, 294, 3.4, "", { aria: `Tempo range ${range}`, fill: "url(#cdjx-cone)", onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO RANGE ±6/10/16/WIDE (WIDE limited to ±50%)" })}
        {dot(302, 316, 3.4, "●", { aria: "Key lock", size: 2.4, fill: "url(#cdjx-cone)", textColor: "#5a1a18", color: "#ef4b3c", litText: "#ff6a5a", disabled: !has, lit: d?.keylock, onClick: () => tr(n, { action: "keylock", on: !d?.keylock }) })}
        {dot(269, 387, 3.9, "", { aria: "Tempo reset", fill: "url(#cdjx-dark)", ring: "#3a3a3c", ringWidth: 0.9, disabled: !has || d?.sync, onClick: resetTempo })}
        <rect x={281.4} y={386.6} width={3.8} height={1.6} rx={0.6} fill={zeroLit ? "#f4f4f4" : "#4a4a4a"} style={{ pointerEvents: "none" }} />
        <SFader x={300.8} y={337.5} w={1.8} h={100} aria={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
          onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} capw={16} caph={17} tickSide="none"
          capFill="url(#cdjx-fcap)" capLine="#e6e6e6" slotFill="#2a2a2a" />
      </Unit>
    </div>
  );
}
