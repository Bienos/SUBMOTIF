// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) direct-drive turntable, SL-1210MK7.
// WHAT DIFFERS FROM Sl1200Unit.tsx (this file is a copy of it; nothing else was changed):
//   - printed model name "SL-1210MK7" beside DIRECT DRIVE TURNTABLE SYSTEM;
//   - SVG gradient ids prefixed "sl1210-" (so both decks can be on one page) and the DIP-switch storage key.
// Why so little: the SL-1210MK7 is the European/UK model number of the black SL-1200MK7 (-K). Panasonic's release
// (news.panasonic.com/jp/topics/204210, 2021) lists the SL-1200MK7 in black (-K) and silver (-S) with the same
// features; Technics UK sells the black deck as the SL-1210MK7 (technics.com/uk/products/dj-series/sl-1210mk7.html)
// and calls the European silver SL-1200MK7 identical to the black SL-1210MK7 (technics.com/uk/news/0010.html). The
// European-region MK7 operating instructions (SL-1210MK7R edition, 2020) show the same parts, the same eight DIP
// switches (LED, REV, 78, TQ1/2, BK1/2), ±8/±16 % pitch, 78 rpm with the switch, 1.8 kg·cm torque and 0.7 s build-up
// as the SL-1200MK7 manual. Finish (matte black), panel, controls and behaviour are therefore the SL-1200MK7's.
// Geometry: measured on the manufacturer's official top-down photograph, scaled to the published
// 453 × 353 mm (W × D) chassis and 332 mm platter; control names and behaviour from the owner's manual (Parts Name,
// pages 17–20). No manufacturer logo or slipmat artwork is drawn. A turntable has no screen: the slim strip below the
// chassis is SUBMOTIF's software readout. Controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, fmtTime, TrackDetail } from "../../../api";
import { useApp } from "../../../ctx";
import { Label, SFader, SJog, SPush, SScreen, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
import { NA } from "./common";

const W = 453, CH = 353, H = 374;     // chassis W × D; H adds the software strip below the front edge
const PX = 178.5, PY = 176;           // centre spindle
const AX = 385, AY = 86;              // tonearm pivot
const S0 = [339.6, 315.7];             // stylus at rest (arm on the arm rest)
const R_OUT = 146, R_IN = 60;         // lead-in / run-out groove radius of a 12" record (mm)
const BASE = { 33: 1, 45: 1.35, 78: 2.34 } as const;   // 45 / 33⅓, 78 / 33⅓
const RPM_OF = (b: number) => (b === BASE[78] ? "78" : b === BASE[45] ? "45" : "33");
const LED_RED = "#ff3a36", LED_BLUE = "#3d8bff", LED_OFF = "#2b2f34", LEG = "#b4b8bc";
// Operation settings DIP switches under the unit (manual p. 17): 1 LED colour (OFF red / ON blue), 2 not
// described, 3 REV (reverse play enable), 4 78 (78 rpm enable), 5–6 TQ1/TQ2 torque, 7–8 BK1/BK2 brake.
// Factory: all OFF. SUBMOTIF presets REV and 78 ON so both functions are reachable; switch them OFF for factory.
const DIP_DEFAULT = [false, false, true, true, false, false, false, false];
const DIP_NAMES = ["LED", "—", "REV", "78", "TQ1", "TQ2", "BK1", "BK2"];
// Spin-up time to 33⅓ (s): factory 0.7 s is the published build-up spec; the other torque levels are estimates.
const torque = (tq1: boolean, tq2: boolean) => (tq1 && tq2 ? { name: "high", s: 0.35 } : tq2 ? { name: "medium-high", s: 0.5 } : tq1 ? { name: "low", s: 1.0 } : { name: "factory", s: 0.7 });
// Electronic brake time from 33⅓ (s): the manual gives four levels without times; these are estimates.
const brake = (bk1: boolean, bk2: boolean) => (bk2 && !bk1 ? { name: "high", s: 0.2 } : bk1 && bk2 ? { name: "low", s: 1.6 } : bk1 ? { name: "medium-low", s: 0.8 } : { name: "factory", s: 0.4 });
// Strobe rows, outer to inner: pitch offset (%) at which the row stands still, dot count, dot radius.
const ROWS = [{ r: 162.6, off: 6.4, dot: 0.68 }, { r: 159.6, off: 3.3, dot: 1.25 }, { r: 156.3, off: 0, dot: 0.92 }, { r: 153.2, off: -3.3, dot: 0.7 }]
  .map((x) => ({ ...x, n: Math.round(180 / (1 + x.off / 100)) }));

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const at = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const [x0, y0] = at(cx, cy, r, a0), [x1, y1] = at(cx, cy, r, a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

/** Arm rotation (degrees, SVG clockwise) that puts the stylus on groove radius `r` around the spindle. */
function armAngle(r: number) {
  const d = Math.hypot(PX - AX, PY - AY), L = Math.hypot(S0[0] - AX, S0[1] - AY);
  const ang = (x: number, y: number) => Math.atan2(y - AY, x - AX);
  const aC = ang(PX, PY), aS = ang(S0[0], S0[1]);
  const alpha = Math.acos(clamp((d * d + L * L - r * r) / (2 * d * L), -1, 1));
  const side = Math.sign(Math.sin(aS - aC)) || 1;
  return ((aC + side * alpha - aS) * 180) / Math.PI;
}

const BG = `<defs>
<linearGradient id="sl1210-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#111214"/><stop offset=".55" stop-color="#18191c"/><stop offset="1" stop-color="#25272b"/></linearGradient>
<linearGradient id="sl1210-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1c1e22"/><stop offset="1" stop-color="#24272c"/></linearGradient>
<linearGradient id="sl1210-spd" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2b2e33"/><stop offset="1" stop-color="#3a3d43"/></linearGradient>
<linearGradient id="sl1210-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e6e8ea"/><stop offset=".3" stop-color="#7d8186"/><stop offset=".55" stop-color="#f2f3f4"/><stop offset=".8" stop-color="#a4a7ab"/><stop offset="1" stop-color="#dfe1e3"/></linearGradient>
<radialGradient id="sl1210-mat" cx="50%" cy="50%" r="50%"><stop stop-color="#141518"/><stop offset=".9" stop-color="#111214"/><stop offset="1" stop-color="#0c0d0f"/></radialGradient>
<radialGradient id="sl1210-vinyl" cx="50%" cy="50%" r="50%"><stop stop-color="#0e0e10"/><stop offset=".4" stop-color="#0a0a0b"/><stop offset="1" stop-color="#121214"/></radialGradient>
<linearGradient id="sl1210-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#d8dcff" stop-opacity=".09"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="sl1210-spindle" cx="40%" cy="35%" r="60%"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#9a9da1"/><stop offset="1" stop-color="#3a3c40"/></radialGradient>
<linearGradient id="sl1210-cyl" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#101113"/><stop offset=".35" stop-color="#4a4d52"/><stop offset=".55" stop-color="#2a2c30"/><stop offset="1" stop-color="#0d0e10"/></linearGradient>
<linearGradient id="sl1210-pcap" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0c0d0f"/><stop offset=".42" stop-color="#2a2d31"/><stop offset=".5" stop-color="#5c6066"/><stop offset=".58" stop-color="#2a2d31"/><stop offset="1" stop-color="#0c0d0f"/></linearGradient>
<radialGradient id="sl1210-strobe" cx="50%" cy="50%" r="50%"><stop stop-color="#ff2a1a" stop-opacity=".75"/><stop offset=".45" stop-color="#ff2a1a" stop-opacity=".3"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></radialGradient>
<linearGradient id="sl1210-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2a2c30"/><stop offset=".3" stop-color="#121315"/><stop offset=".55" stop-color="#3c3f44"/><stop offset=".75" stop-color="#1a1b1e"/><stop offset="1" stop-color="#2e3135"/></linearGradient>
<radialGradient id="sl1210-dial" cx="40%" cy="35%" r="70%"><stop stop-color="#3a3d42"/><stop offset=".6" stop-color="#16171a"/><stop offset="1" stop-color="#0a0b0c"/></radialGradient>
<linearGradient id="sl1210-plate" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#15171a"/><stop offset=".5" stop-color="#2a2d31"/><stop offset="1" stop-color="#121315"/></linearGradient>
<radialGradient id="sl1210-lamp" gradientUnits="userSpaceOnUse" cx="42" cy="268" r="34"><stop stop-color="#ff3020" stop-opacity=".85"/><stop offset=".4" stop-color="#ff2010" stop-opacity=".45"/><stop offset="1" stop-color="#ff2010" stop-opacity="0"/></radialGradient>
<radialGradient id="sl1210-strobeb" cx="50%" cy="50%" r="50%"><stop stop-color="#2a7bff" stop-opacity=".75"/><stop offset=".45" stop-color="#2a7bff" stop-opacity=".3"/><stop offset="1" stop-color="#2a7bff" stop-opacity="0"/></radialGradient>
<radialGradient id="sl1210-lampb" gradientUnits="userSpaceOnUse" cx="42" cy="268" r="34"><stop stop-color="#3a86ff" stop-opacity=".85"/><stop offset=".4" stop-color="#2a70ff" stop-opacity=".45"/><stop offset="1" stop-color="#2a70ff" stop-opacity="0"/></radialGradient>
<path id="sl1210-asarc" d="M410.6 88.6A11.6 11.6 0 0 1 432.2 86.2"/>
</defs>`;

/** Static chassis artwork (pointer-transparent): body, platter well, arm base, printed legends and housings. */
function Chassis() {
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={0} y={0} width={W} height={CH} rx={3} fill="url(#sl1210-body)" stroke="#2c2e32" strokeWidth={0.6} />
      <path d={`M1.5 350.6H${W - 1.5}`} stroke="#3b3e44" strokeWidth={0.9} />
      <path d={`M1.2 352.4H${W - 1.2}`} stroke="#0b0c0d" strokeWidth={0.6} />
      {/* platter well */}
      <circle cx={PX} cy={PY} r={168.6} fill="#070809" />
      {/* EP record adaptor seat */}
      <circle cx={36.5} cy={34} r={16.8} fill="#0a0b0d" stroke="#2c2f33" strokeWidth={0.6} />
      <circle cx={36.5} cy={34} r={15.6} fill="url(#sl1210-pcap)" opacity={0.85} />
      <circle cx={35.6} cy={34} r={3.4} fill="#0b0c0e" stroke="#8a8e93" strokeWidth={0.35} />
      {/* head shell stand */}
      <circle cx={323} cy={31} r={5.2} fill="#0a0b0d" stroke="#34373b" strokeWidth={0.7} />
      <circle cx={323} cy={31} r={3.4} fill="#050506" stroke="#1d1f22" strokeWidth={0.4} />
      <path d="M321.8 26.6h2.4" stroke="#6a6e73" strokeWidth={0.6} />
      {/* tonearm base: outer moulding, base plate, height-adjust ring with 0–6 mm scale */}
      <circle cx={378.5} cy={91} r={60} fill="#101113" stroke="#26282c" strokeWidth={0.8} />
      <circle cx={378.5} cy={91} r={58.6} fill="none" stroke="#08090a" strokeWidth={1.2} />
      <circle cx={384} cy={96} r={44} fill="#0c0d0f" stroke="#2c2f33" strokeWidth={0.7} />
      <path d={arc(384, 96, 41, 112, 242)} stroke="#17191c" strokeWidth={4.4} fill="none" />
      {Array.from({ length: 13 }, (_, i) => {
        const a = 240 - i * 10;
        const [x0, y0] = at(384, 96, 39.4, a), [x1, y1] = at(384, 96, i % 2 ? 40.8 : 42.2, a);
        return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#c9ccd0" strokeWidth={0.35} />;
      })}
      {[0, 1, 2, 3, 4, 5, 6].map((k) => { const [x, y] = at(384, 96, 36.2, 240 - k * 20); return <Label key={k} x={x} y={y + 0.8} size={2.3} fill="#9ea2a6">{k}</Label>; })}
      <circle cx={385} cy={96} r={25} fill="#08090a" stroke="#202226" strokeWidth={0.6} />
      <circle cx={385} cy={96} r={17} fill="#121316" stroke="#2a2d31" strokeWidth={0.5} />
      {/* arm lock */}
      <circle cx={402.5} cy={72} r={4.6} fill="url(#sl1210-dial)" stroke="#34373b" strokeWidth={0.5} />
      <Label x={402.5} y={73} size={2.3} fill="#8a8e92">LOCK</Label>
      {/* anti-skating dial */}
      <circle cx={421} cy={92} r={11.6} fill="#0c0d0f" stroke="#3a3d41" strokeWidth={0.5} />
      {Array.from({ length: 60 }, (_, i) => { const [x0, y0] = at(421, 92, 10.2, i * 6), [x1, y1] = at(421, 92, 11.4, i * 6); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#6b6f74" strokeWidth={0.3} />; })}
      <circle cx={421} cy={92} r={9.6} fill="url(#sl1210-dial)" />
      <path d="M421 92L428.6 85" stroke="#9a9ea3" strokeWidth={0.5} />
      <text fontSize={2.3} fill="#c4c7ca" fontWeight={600} style={{ pointerEvents: "none" }}><textPath href="#sl1210-asarc" startOffset="50%" textAnchor="middle">ANTI-SKATING</textPath></text>
      <circle cx={412.6} cy={92} r={0.5} fill="#d6d8da" />
      <Label x={415} y={93} size={2.3} fill="#c4c7ca">0</Label>
      <Label x={421.5} y={101.4} size={2.3} fill="#c4c7ca">1</Label>
      <Label x={428} y={96.8} size={2.3} fill="#c4c7ca">2</Label>
      <Label x={428.4} y={89.2} size={2.3} fill="#c4c7ca">3</Label>
      {/* arm rest / clamp */}
      <path d="M378.4 136.2h14.4v3.6h-14.4z" fill="#26282c" stroke="#4a4d52" strokeWidth={0.4} />
      <path d="M380.6 136.2v-2.2M390.6 136.2v-2.2" stroke="#6a6e73" strokeWidth={0.7} />

      {/* power switch recess and the strobe lamp beside it */}
      <circle cx={19.5} cy={276} r={17.4} fill="#0a0b0c" opacity={0.85} />
      {/* START·STOP and 33/45 housings */}
      <rect x={11} y={308.5} width={43} height={34.6} rx={1.6} fill="#0a0b0d" stroke="#30333a" strokeWidth={0.5} />
      <path d="M11.6 309.4V342.4H53.4" stroke="#7d8187" strokeWidth={0.45} fill="none" />
      <rect x={57} y={333} width={50.6} height={12.4} rx={1.2} fill="#08090a" stroke="#2a2d31" strokeWidth={0.5} />
      {/* pitch section */}
      <rect x={408.6} y={164.7} width={18.8} height={8} rx={0.8} fill="#0a0b0d" stroke="#2f3236" strokeWidth={0.5} />
      <rect x={410.4} y={185} width={19.2} height={125.6} rx={1.2} fill="#0b0c0e" stroke="#33363b" strokeWidth={0.6} />
      <path d="M411 309.9H429" stroke="#5a5e63" strokeWidth={0.5} />
      <path d="M407.8 197V297" stroke="#55595e" strokeWidth={0.35} />
      {Array.from({ length: 17 }, (_, i) => {
        const y = 197 + i * 6.25;
        if (i === 8) return null;
        return i % 2 === 0
          ? <rect key={i} x={404.9} y={y - 0.7} width={1.4} height={1.4} fill="#c9ccd0" />
          : <path key={i} d={`M405.6 ${y}H407.8`} stroke="#9ea2a6" strokeWidth={0.35} />;
      })}
      {["−8", "6", "4", "2", "", "2", "4", "6", "+8"].map((t, i) => t && <Label key={i} x={404} y={197 + i * 12.5 + 0.85} size={2.3} fill={LEG} anchor="end">{t}</Label>)}
      <path d="M401.4 247H390V268" stroke="#565a5f" strokeWidth={0.35} fill="none" />
      <Label x={387} y={297} size={2.4} fill={LEG}>RESET</Label>
      <Label x={420} y={314.8} size={2.4} fill={LEG}>PITCH ADJ</Label>
      {/* printed model line (no logo) */}
      <Label x={300} y={339.2} size={2.3} fill="#a7abaf" anchor="start">DIRECT DRIVE TURNTABLE SYSTEM</Label>
      <Label x={348.6} y={339.2} size={2.8} fill="#a7abaf" anchor="start">SL-1210MK7</Label>
    </g>
  );
}

/** Strobe rim, chrome lips and the slipmat or record; drawn above SJog (pointer-transparent). */
function Platter({ rot, pitch, pos, has, title, color, base, blue }: { rot: number; pitch: number; pos: number; has: boolean; title: string; color: string; base: number; blue: boolean }) {
  // Static dot rows (memoised: the parent re-renders on every telemetry frame).
  const rows = useMemo(() => ROWS.map((row) => (
    <g key={row.off}>{Array.from({ length: row.n }, (_, i) => {
      const [x, y] = at(PX, PY, row.r, (i * 360) / row.n);
      return <circle key={i} cx={x} cy={y} r={row.dot} fill="#b9bcc0" stroke="#050506" strokeWidth={0.18} />;
    })}</g>
  )), []);
  const grooves = useMemo(() => Array.from({ length: 30 }, (_, i) => <circle key={i} cx={PX} cy={PY} r={58 + i * 3.05} fill="none" stroke={i % 6 === 5 ? "#1b1c1f" : "#0f1012"} strokeWidth={i % 6 === 5 ? 0.9 : 0.35} />), []);
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={PX} cy={PY} r={167.2} fill="#141518" />
      <circle cx={PX} cy={PY} r={157.6} fill="none" stroke="#0d0e10" strokeWidth={13.4} />
      {/* strobe dots: under the strobe lamp a row appears still when the platter runs at that row's pitch; the
          others drift. Apparent drift (°/s) = platter speed − row speed, derived from the deck's true rate. */}
      {rows.map((g, k) => {
        const drift = (pos * 200 * (pitch - ROWS[k].off)) / (100 + pitch);
        const step = 360 / ROWS[k].n;
        return <g key={k} transform={`rotate(${((drift % step) + step) % step} ${PX} ${PY})`}>{g}</g>;
      })}
      <circle cx={PX} cy={PY} r={165.2} fill="none" stroke="url(#sl1210-chrome)" strokeWidth={1.3} />
      <circle cx={PX} cy={PY} r={150.4} fill="none" stroke="url(#sl1210-chrome)" strokeWidth={1.25} />
      {/* strobe lamp glow on the rim (lamp is lit whenever the unit is on) */}
      <circle cx={40} cy={270} r={13} fill={blue ? "url(#sl1210-strobeb)" : "url(#sl1210-strobe)"} style={{ mixBlendMode: "screen" }} />
      <circle cx={PX} cy={PY} r={157.6} stroke={blue ? "url(#sl1210-lampb)" : "url(#sl1210-lamp)"} strokeWidth={13} fill="none" style={{ mixBlendMode: "screen" }} />
      {has ? (
        <g>
          <circle cx={PX} cy={PY} r={151} fill="url(#sl1210-vinyl)" stroke="#1c1d20" strokeWidth={0.5} />
          {grooves}
          <circle cx={PX} cy={PY} r={151} fill="url(#sl1210-sheen)" />
          <g transform={`rotate(${rot} ${PX} ${PY})`}>
            <circle cx={PX} cy={PY} r={50} fill={color} />
            <circle cx={PX} cy={PY} r={50} fill="#000" opacity={0.35} />
            <circle cx={PX} cy={PY} r={47} fill="none" stroke="#000" strokeWidth={0.3} opacity={0.5} />
            <text x={PX} y={PY - 18} fontSize={5} fontWeight={700} fill="#f4f4f4" textAnchor="middle">{title.slice(0, 22)}</text>
            <text x={PX} y={PY + 24} fontSize={3.2} fill="#e4e4e4" textAnchor="middle">{base === 1 ? "33⅓ RPM" : `${RPM_OF(base)} RPM`}</text>
            <path d={`M${PX - 30} ${PY + 30}h60`} stroke="#f4f4f4" strokeWidth={0.3} opacity={0.5} />
          </g>
        </g>
      ) : (
        <g>
          <circle cx={PX} cy={PY} r={149.7} fill="url(#sl1210-mat)" />
          <circle cx={PX} cy={PY} r={140.5} fill="none" stroke="#23262c" strokeWidth={1.8} />
          <g transform={`rotate(${rot} ${PX} ${PY})`}><path d={`M${PX} ${PY - 146}v6`} stroke="#2a2d32" strokeWidth={1.2} /></g>
        </g>
      )}
      <circle cx={PX} cy={PY} r={3.6} fill="url(#sl1210-spindle)" stroke="#111" strokeWidth={0.3} />
    </g>
  );
}

export function Sl1210Unit({ n, d, tr, color }: PlayerProps) {
  const { notify } = useApp();
  const has = !!d?.has_track;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  useEffect(() => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); }, [d?.asset_id]);
  // Speed (33⅓ / 45) and pitch range persist per deck like the generic turntable face.
  const [base, setBase] = useState<number>(() => { const v = Number(localStorage.getItem(`tt${n}.speed`)); return v === BASE[45] || v === BASE[78] ? v : 1; });
  const [dip, setDipS] = useState<boolean[]>(() => { try { const v = JSON.parse(localStorage.getItem(`sl1210.${n}.dip`) ?? ""); if (Array.isArray(v) && v.length === 8) return v.map(Boolean); } catch { /* */ } return DIP_DEFAULT; });
  const setDip = (i: number) => setDipS((o) => { const v = o.map((x, k) => (k === i ? !x : x)); localStorage.setItem(`sl1210.${n}.dip`, JSON.stringify(v)); return v; });
  const [settings, setSettings] = useState(false); // software strip shows the DIP switch page
  const LED = dip[0] ? LED_BLUE : LED_RED;
  const tq = torque(dip[4], dip[5]), bk = brake(dip[6], dip[7]);
  // Motor: START spins up and STOP brakes over a time that scales with the target speed (constant torque).
  useEffect(() => {
    api.setControl("vinyl_start", n, Math.min(6, tq.s * base)).catch(() => {});
    api.setControl("vinyl_brake", n, Math.min(6, bk.s * base)).catch(() => {});
  }, [n, base, tq.s, bk.s]);
  useEffect(() => () => { api.setControl("vinyl_start", n, 0).catch(() => {}); api.setControl("vinyl_brake", n, 0).catch(() => {}); }, [n]);
  const lastDown = useRef<Record<number, number>>({});
  // Cue lever: lifting the stylus silences the record at once while it turns; lowering it plays on from that groove.
  const [lifted, setLifted] = useState(false);
  const withMotor = (id: "vinyl_start" | "vinyl_brake", v: number, cmd: () => void) =>
    api.setControl(id, n, 0).catch(() => {}).then(() => { cmd(); window.setTimeout(() => api.setControl(id, n, v).catch(() => {}), 80); });
  const cueLever = () => {
    if (!d || !has) return;
    if (!lifted) { if (!d.playing) return; setLifted(true); withMotor("vinyl_brake", Math.min(6, bk.s * base), () => tr(n, { action: "pause" })); }
    else { setLifted(false); withMotor("vinyl_start", Math.min(6, tq.s * base), () => tr(n, { action: "play", quantize: false })); }
  };
  useEffect(() => { if (!has) setLifted(false); }, [has]);
  const [range, setRangeS] = useState<number>(() => (Number(localStorage.getItem(`tt${n}.range`)) === 16 ? 16 : 8));
  const [pos, setPos] = useState(0);        // PITCH ADJ fader position, −1 (top, −) … +1 (bottom, +)
  const [reset, setReset] = useState(false); // RESET LED: pitch fixed to the preset speed regardless of the fader
  const [light, setLight] = useState(false); // stylus light
  const [drop, setDrop] = useState<number | null>(null); // groove radius while the arm is being moved (needle drop)
  const sent = useRef(0);
  const held = useRef(new Set<number>());   // speed buttons currently held (for reverse: speed + START·STOP)

  const want = (b: number, p: number) => clamp(b * (1 + p / 100), 0.25, 3); // engine rate range 0.25…3
  const send = (b: number, p: number) => { sent.current = Date.now(); tr(n, { action: "rate", rate: b * (1 + p / 100) }); };
  const eff = reset ? 0 : pos * range;
  // Rate changed elsewhere (another control, MIDI, sync): follow it so the fader shows the true pitch.
  useEffect(() => {
    if (!d || Date.now() - sent.current < 700) return;
    if (Math.abs(d.rate - want(base, eff)) < 0.002) return;
    let b = base, p = (d.rate / b - 1) * 100;
    if (Math.abs(p) > 16) {
      const alt = [BASE[33], BASE[45], BASE[78]].map((x) => ({ x, p: (d.rate / x - 1) * 100 })).sort((u, v) => Math.abs(u.p) - Math.abs(v.p))[0];
      if (Math.abs(alt.p) <= 16) { b = alt.x; p = alt.p; setBase(b); localStorage.setItem(`tt${n}.speed`, String(b)); }
    }
    const r = Math.abs(p) > 8 ? 16 : range;
    if (r !== range) { setRangeS(r); localStorage.setItem(`tt${n}.range`, String(r)); }
    setReset(false); setPos(clamp(p / r, -1, 1));
  }, [d?.rate]);

  // A newly loaded record plays at the turntable's speed and pitch setting, not at the previous track's rate.
  const loaded = useRef(d?.asset_id ?? null); // skip on mount: an already-playing deck keeps its rate (adopted above)
  useEffect(() => {
    if (!has || !d?.asset_id || d.asset_id === loaded.current) return;
    loaded.current = d.asset_id;
    send(base, eff);
  }, [d?.asset_id, has]);

  const truePitch = d ? (d.rate / base - 1) * 100 : 0;
  const setSpeed = (b: number) => { setBase(b); localStorage.setItem(`tt${n}.speed`, String(b)); if (has) send(b, eff); };
  const setRange = (r: number) => { setRangeS(r); localStorage.setItem(`tt${n}.range`, String(r)); if (has && !reset) send(base, pos * r); };
  const toggleReset = () => { const on = !reset; setReset(on); if (has) send(base, on ? 0 : pos * range); };
  const onFader = (x: number) => { const p = clamp(x / range, -1, 1); setPos(p); if (!reset) send(base, p * range); };

  // START·STOP; with a speed button held (or Shift) it switches reverse play as in the manual.
  const startStop = (combo: boolean) => {
    if (!d || !has) return;
    if (lifted) { setLifted(false); if (!combo) return; } // motor stops with the stylus up: the record is already silent
    if (combo && dip[2]) {
      if (d.playing) tr(n, { action: "reverse", on: !d.reverse });
      else { tr(n, { action: "reverse", on: true }); tr(n, { action: "play", quantize: false }); }
      return;
    }
    if (d.playing) { tr(n, { action: "pause" }); if (d.reverse) tr(n, { action: "reverse", on: false }); }
    else tr(n, { action: "play", quantize: false });
  };

  // Tonearm: follows the play position (outer groove = start, run-out = end); drag the head shell to needle-drop.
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

  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const speedKey = (b: number, x: number, label: string) => {
    const lit = Math.abs(base - b) < 0.001 || base === BASE[78];
    const other = b === BASE[33] ? BASE[45] : BASE[33];
    const down = () => {
      const now = Date.now();
      held.current.add(b); lastDown.current[b] = now;
      // 33 and 45 pressed together = 78 rpm (DIP 4 ON); a press within 0.35 s of the other counts as together.
      if (dip[3] && (held.current.has(other) || now - (lastDown.current[other] ?? 0) < 350)) setSpeed(BASE[78]); else setSpeed(b);
    };
    return (
      <g key={label}>
        <SPush x={x} y={334.6} w={23.4} h={9.2} rx={0.6} label="" aria={`${label} rpm`} fill="url(#sl1210-spd)" ring="#141518" ringWidth={0.4} color="#4a4d53" lit={false}
          title={`${label} rpm (LED lit = selected). Press 33 and 45 together for 78 rpm${dip[3] ? "" : " (enable DIP 4 '78')"}. Hold with START·STOP for reverse play${dip[2] ? "" : " (enable DIP 3 'REV')"}.`}
          onDown={down} onUp={() => held.current.delete(b)} />
        <g style={{ pointerEvents: "none" }}>
          <path d={`M${x + 0.4} 343.4H${x + 23}`} stroke="#8d9096" strokeWidth={0.35} />
          <text x={x + 2.6} y={341.4} fontSize={3} fill="#d4d6d9" fontWeight={500}>{label}</text>
          <rect x={x + 14} y={338.9} width={7} height={1.5} rx={0.4} fill={lit ? LED : LED_OFF} filter={lit ? "url(#glow)" : undefined} />
        </g>
      </g>
    );
  };

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Chassis />

        {/* platter: SJog handles touch (hand on the record = scratch / hold, platter rim = nudge); art drawn above */}
        <SJog cx={PX} cy={PY} r={166} innerR={6} n={n} d={d} tr={tr} vinyl color={color} />
        <Platter rot={rot} pitch={truePitch} pos={d?.position_s ?? 0} has={has} title={d?.title ?? ""} color={color} base={base} blue={dip[0]} />

        {/* power switch (rotary, shown ON) and strobe lamp */}
        <g style={{ pointerEvents: "none" }}>
          <circle cx={22} cy={281} r={12.6} fill="#1c1e22" stroke="#0a0b0c" strokeWidth={0.5} />
          {Array.from({ length: 56 }, (_, i) => { const [x0, y0] = at(22, 281, 10.2, i * (360 / 56)), [x1, y1] = at(22, 281, 12.3, i * (360 / 56)); return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}`} stroke="#a3a7ac" strokeWidth={0.35} />; })}
          <circle cx={22} cy={281} r={9.8} fill="url(#sl1210-pcap)" stroke="#050506" strokeWidth={0.5} />
          <text x={22} y={274.6} fontSize={2.3} fill="#c8cbce" textAnchor="middle" fontWeight={600}>OFF</text>
          <text x={0} y={0} fontSize={2.3} fill="#c8cbce" textAnchor="middle" fontWeight={600} transform="translate(28.4 287.4) rotate(-55)">ON</text>
          <path d={arc(22, 281, 14.2, 40, 100)} stroke={LED} strokeWidth={1.1} fill="none" filter="url(#glow)" />
          <path d={arc(22, 281, 14.2, 40, 100)} stroke="#ffd0c8" strokeWidth={0.35} fill="none" />
        </g>
        <SPush cx={22} cy={281} r={12.6} label="" aria="Power" fill="transparent" ring="transparent" ringWidth={0} {...dead("power is managed by the host computer")} />

        {/* START·STOP */}
        <SPush x={12.6} y={310} w={40} h={31.6} rx={1} label="" fill="url(#sl1210-key)" ring="#0a0b0d" ringWidth={0.4} textColor="#b9bdc1" color="#2a2d32" lit={false}
          aria={d?.playing ? "Stop" : "Start"} disabled={!has} onClick={(e) => startStop(e.shiftKey || held.current.size > 0)}
          title={`START·STOP: motor start (${(tq.s * base).toFixed(2)} s spin-up) / electronic brake (${(bk.s * base).toFixed(2)} s). With 33/45 held (or Shift): reverse play on/off${dip[2] ? "" : " — enable DIP 3 'REV'"}.`} />
        <Label x={32.6} y={327.2} size={3.1} fill="#b3b7bb" weight={400}>START · STOP</Label>
        {speedKey(BASE[33], 58.3, "33")}
        {speedKey(BASE[45], 83.3, "45")}

        {/* stylus light (pop-up lamp) */}
        <SPush cx={260} cy={333.5} r={4.4} label="" aria="Stylus light" fill="url(#sl1210-spindle)" ring="#15171a" ringWidth={0.6} color="#2a2d31" lit={false}
          onClick={() => setLight((l) => !l)} title="Stylus light (lamp)" />
        <circle cx={260} cy={333.5} r={2} fill={light ? "#f4f7ff" : "#2a2c30"} filter={light ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />

        {/* pitch: ×2 range, RESET, PITCH ADJ */}
        <SPush x={409.2} y={165.3} w={17.6} h={6.8} rx={0.6} label="" aria={`Pitch range ±${range} %`} fill="#1d1f23" ring="#0a0b0d" ringWidth={0.3} lit={false}
          onClick={() => setRange(range === 8 ? 16 : 8)} title="Pitch range select: ×2 lit = ±16 %, off = ±8 %" />
        <g style={{ pointerEvents: "none" }}>
          <text x={411.4} y={170.1} fontSize={2.9} fill="#cfd2d5" fontWeight={500}>×2</text>
          <rect x={420.2} y={167.9} width={5.8} height={1.6} rx={0.4} fill={range === 16 ? LED : LED_OFF} filter={range === 16 ? "url(#glow)" : undefined} />
          <rect x={401.8} y={246.1} width={5.2} height={1.8} rx={0.6} fill={reset ? LED : LED_OFF} filter={reset ? "url(#glow)" : undefined} />
        </g>
        <SPush cx={387} cy={282} r={5.6} label="" aria="Pitch reset" fill="url(#sl1210-dial)" ring="#2c2f33" ringWidth={0.7} color="#3a3d42" lit={false}
          onClick={toggleReset} title="RESET: LED on = preset speed regardless of PITCH ADJ; off = fader active" />
        <path d="M383.6 278.6L390.4 285.4" stroke="#6b6f74" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
        <SFader x={418} y={197} w={2.6} h={100} aria={`Deck ${n + 1} pitch adjust`} value={pos * range} min={-range} max={range} def={0} invert centerDetent tickSide="none"
          onChange={onFader} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent${reset ? " (reset active)" : ""}`} capw={16.6} caph={19}
          capFill="url(#sl1210-fcap)" capLine="#e4e6e8" slotFill="#020202" />

        {/* tonearm (rotates about the pivot) */}
        <g transform={`rotate(${theta} ${AX} ${AY})`}>
          <g style={{ pointerEvents: "none" }}>
            <rect x={380} y={22.5} width={11} height={11} rx={1.2} fill="url(#sl1210-cyl)" stroke="#060606" strokeWidth={0.3} />
            <rect x={373.6} y={33} width={24} height={19.6} rx={1.6} fill="url(#sl1210-cyl)" stroke="#060606" strokeWidth={0.4} />
            <rect x={371} y={52} width={30} height={8} rx={1} fill="url(#sl1210-cyl)" stroke="#060606" strokeWidth={0.4} />
            {Array.from({ length: 28 }, (_, i) => <path key={i} d={`M${372 + i * 1.04} 52.6v6.8`} stroke="#0b0c0d" strokeWidth={0.3} />)}
            <rect x={383.6} y={60} width={3.4} height={14} fill="#2a2c30" />
            <g transform="rotate(29.2 374.8 85.6)"><rect x={340.2} y={79.6} width={69.2} height={12} rx={1.6} fill="url(#sl1210-plate)" stroke="#55595e" strokeWidth={0.4} /><path d="M342 82.6H407.4" stroke="#6c7075" strokeWidth={0.35} /></g>
            <path d="M396 99L401 108L397 113L391 106Z" fill="#202226" stroke="#4a4d52" strokeWidth={0.3} />
            <circle cx={386.3} cy={85.6} r={2.4} fill="url(#sl1210-spindle)" stroke="#111" strokeWidth={0.3} />
            <path d="M385 96V150C385 172 397 192 397 222C397 242 391 256 379 265.4" stroke="#050506" strokeWidth={5.4} fill="none" strokeLinecap="round" />
            <path d="M385 96V150C385 172 397 192 397 222C397 242 391 256 379 265.4" stroke="#1d1f23" strokeWidth={4.2} fill="none" />
            <path d="M383.9 100V150C383.9 172 395.9 192 395.9 222C395.9 240 390.4 253.6 378.6 263" stroke="#a9adb2" strokeWidth={0.7} fill="none" opacity={0.75} />
            <path d="M386.2 100V150C386.2 172 398.2 192 398.2 222" stroke="#55595e" strokeWidth={0.4} fill="none" />
          </g>
          {/* head shell (drag = needle drop) */}
          <g transform="translate(374 271.5) rotate(37.9)" role="slider" tabIndex={has ? 0 : -1} aria-label={`Deck ${n + 1} tonearm (needle drop)`} aria-disabled={!has}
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
            <rect x={-10} y={-10} width={42} height={76} fill="transparent" />
            <rect x={-3} y={-8.5} width={6} height={8} rx={0.8} fill="url(#sl1210-cyl)" stroke="#0a0a0b" strokeWidth={0.3} />
            <rect x={-3.1} y={-1.6} width={6.2} height={1.3} fill="url(#sl1210-chrome)" />
            {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M-3 ${-7.8 + i * 1.1}h6`} stroke="#b4b8bd" strokeWidth={0.3} />)}
            <rect x={-3.2} y={0} width={6.4} height={12} rx={0.8} fill="#1d1f23" stroke="#4c5055" strokeWidth={0.35} />
            <path d="M-5.2 9H5.2L5.8 30L7.8 40L7.8 61Q7.8 64.4 4.6 64.4H-4.6Q-7.8 64.4 -7.8 61L-7.8 40L-5.8 30Z" fill="#26292e" stroke="#6a6e74" strokeWidth={0.45} />
            {[[17, "#c3352c"], [26.5, "#2f9a49"], [36, "#3555c9"]].map(([y, c]) => (
              <g key={y as number}><circle cx={0} cy={y as number} r={3.1} fill="#08090a" stroke="#5c6066" strokeWidth={0.35} /><circle cx={-0.7} cy={y as number} r={0.9} fill={c as string} /><circle cx={0.8} cy={(y as number) + 0.4} r={0.8} fill="#d8d8d8" opacity={0.7} /></g>
            ))}
            <rect x={-5.4} y={48} width={2.8} height={11} rx={1.4} fill="#060607" stroke="#6c7075" strokeWidth={0.3} />
            <rect x={2.6} y={48} width={2.8} height={11} rx={1.4} fill="#060607" stroke="#6c7075" strokeWidth={0.3} />
            <path d="M7 41L30 34.4" stroke="#0a0b0c" strokeWidth={2} strokeLinecap="round" /><path d="M7 41L30 34.4" stroke="#8e9297" strokeWidth={0.9} strokeLinecap="round" />
            {light && <circle cx={0} cy={56} r={4.4} fill="#eef3ff" opacity={0.55} filter="url(#glow)" />}
          </g>
        </g>

        {/* cue lever, arm lock, anti-skating, arm height, counterweight: mechanical setup with no software meaning */}
        <g style={{ pointerEvents: "none" }} transform={lifted ? "rotate(-9 400.5 106)" : undefined}>
          <path d="M400.5 106L412.4 144" stroke="#0a0b0c" strokeWidth={2.8} strokeLinecap="round" />
          <path d="M400.5 106L412.4 144" stroke="#5c6066" strokeWidth={1.6} strokeLinecap="round" />
          <rect x={410.6} y={140} width={6.4} height={17} rx={3.2} fill="#1d1f23" stroke="#7a7e83" strokeWidth={0.4} transform="rotate(-17 413.8 148.5)" />
        </g>
        <SPush cx={lifted ? 418.5 : 413.8} cy={lifted ? 146.6 : 148.5} r={6} label="" aria="Cue lever (lift / lower stylus)" fill="transparent" ring="transparent" ringWidth={0} color="transparent" lit={lifted}
          disabled={!has || (!lifted && !d?.playing)} onClick={cueLever} title={lifted ? "Cue lever UP: stylus lifted (silent). Lower to play on." : "Cue lever: lift the stylus to stop the sound while the record turns"} />
        <SPush cx={421} cy={92} r={11.6} label="" aria="Anti-skating" fill="transparent" ring="transparent" ringWidth={0} {...dead("anti-skating is a mechanical tonearm setting")} />
        <SPush cx={402.5} cy={72} r={4.6} label="" aria="Arm lock" fill="transparent" ring="transparent" ringWidth={0} {...dead("arm-height lock is a mechanical setting")} />
        <SPush cx={352} cy={118} r={7} label="" aria="Arm-height control ring" fill="transparent" ring="transparent" ringWidth={0} {...dead("arm height is a mechanical setting")} />

        {/* software readout (SUBMOTIF, not part of the turntable) */}
        <rect x={0} y={356} width={W} height={18} rx={2} fill="#050607" stroke="#24272b" strokeWidth={0.5} style={{ pointerEvents: "none" }} />
        <SScreen x={1.5} y={357.2} w={W - 3} h={15.6}>
          <div style={{ display: "flex", alignItems: "center", gap: 3.2, height: "100%", padding: "0 2px", fontSize: 3.6, lineHeight: 1, whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 2.4, color: "#7d8389", letterSpacing: "0.08em", writingMode: "vertical-rl", transform: "rotate(180deg)" }}>SOFTWARE</span>
            {settings ? <>
              <span style={{ fontSize: 2.8, color: "#9aa0a6", lineHeight: 1.2 }}>OPERATION SETTINGS<br />(DIP switches under the unit)</span>
              <span role="group" aria-label="Operation settings switches" style={{ display: "flex", gap: 1.4 }}>
                {DIP_NAMES.map((nm, i) => (
                  <button key={i} type="button" disabled={i === 1} onClick={() => setDip(i)} aria-pressed={dip[i]} aria-label={`Switch ${i + 1} ${nm}`}
                    title={i === 1 ? "Switch 2 is not described in the manual" : `Switch ${i + 1} (${nm}): ${dip[i] ? "ON" : "OFF"}`}
                    style={{ width: 9, height: 12.4, padding: 0, minHeight: 0, borderRadius: 0.8, border: "0.3px solid #3a3f44", background: "#121417", color: "#c9cdd1", fontFamily: "inherit",
                      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", cursor: i === 1 ? "default" : "pointer", opacity: i === 1 ? 0.45 : 1 }}>
                    <small style={{ fontSize: 2.3 }}>{i + 1}</small>
                    <span style={{ width: 3.2, height: 5.6, background: "#050607", borderRadius: 0.4, position: "relative" }}><span style={{ position: "absolute", left: 0, width: 3.2, height: 2.6, top: dip[i] ? 0 : 3, background: "#e6e8ea", borderRadius: 0.4 }} /></span>
                    <small style={{ fontSize: 2.1 }}>{nm}</small>
                  </button>
                ))}
              </span>
              <span style={{ flex: 1, fontSize: 3, color: "#c9cdd1", lineHeight: 1.35 }}>
                LED {dip[0] ? "blue" : "red"} · reverse {dip[2] ? "on" : "off"} · 78 rpm {dip[3] ? "on" : "off"}<br />
                torque {tq.name} ({tq.s.toFixed(2)} s to 33⅓) · brake {bk.name} ({bk.s.toFixed(2)} s from 33⅓)
              </span>
            </> : <>
            <span style={{ background: color, color: "#000", fontWeight: 800, fontSize: 4.6, padding: "1.2px 2px", borderRadius: 0.8 }}>{n + 1}</span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1.4 }}>
              <span style={{ fontSize: 4, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{d?.title ?? "Empty — load from the Library or drag a track here"}{detail?.summary?.artist ? <span style={{ color: "#9aa0a6", fontWeight: 400 }}>{` — ${detail.summary.artist}`}</span> : null}</span>
              <span style={{ height: 1.2, background: "#1f2327", borderRadius: 1, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${frac * 100}%`, background: color }} /></span>
            </span>
            <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 4.4 }}>{fmtTime(d?.position_s)}</span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: "#9aa0a6" }}>−{fmtTime(Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0)))}</span>
            <span style={{ fontVariantNumeric: "tabular-nums", color, fontSize: 4.4, fontWeight: 600 }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}<small style={{ fontSize: 2.4 }}> BPM</small></span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{`${truePitch >= 0 ? "+" : "−"}${Math.abs(truePitch).toFixed(2)}%`}<small style={{ fontSize: 2.4, color: "#9aa0a6" }}>{` ±${range} · ${RPM_OF(base)}`}</small></span>
            {d?.reverse && <span style={{ color: "#ff6a5a", fontWeight: 700 }}>REV</span>}
            {lifted && <span style={{ color: "#e6c86a", fontWeight: 700 }}>STYLUS UP</span>}
            <button type="button" disabled={!has} onClick={() => tr(n, { action: "keylock", on: !d?.keylock })} aria-pressed={!!d?.keylock}
              title="Software key lock (DVS) — not a turntable function" style={{ fontSize: 2.8, padding: "1px 2px", minHeight: 0, lineHeight: 1.1, borderRadius: 1, cursor: has ? "pointer" : "default",
                border: `0.3px solid ${d?.keylock ? "#ff3b30" : "#3a3f44"}`, background: d?.keylock ? "#3a0d0b" : "#121417", color: d?.keylock ? "#ff6a5a" : "#9aa0a6", fontFamily: "inherit" }}>KEY LOCK</button>
            </>}
            <button type="button" onClick={() => setSettings((v) => !v)} aria-pressed={settings} title="Operation settings (DIP switches 1–8: LED colour, reverse, 78 rpm, torque, brake)"
              style={{ fontSize: 2.8, padding: "1px 2px", minHeight: 0, lineHeight: 1.1, borderRadius: 1, cursor: "pointer", border: "0.3px solid #3a3f44", background: settings ? "#2a2e33" : "#121417", color: "#c9cdd1", fontFamily: "inherit" }}>{settings ? "DONE" : "SETTINGS"}</button>
          </div>
        </SScreen>
      </Unit>
    </div>
  );
}
