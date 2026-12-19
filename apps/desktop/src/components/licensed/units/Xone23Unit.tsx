// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (240 × 300 mm) replica of the compact
// 2+2 channel analogue mixer's shaped top plate. Positions are measured on the user guide's top-panel drawing (page 7,
// 1231 ppi bitmap, panel outline = 240 mm) and checked against a top-down press photo for colours and finish: INPUT
// 1–4 levels, MIC XLR / MIC LEVEL / mic HF-LF, the stereo MIX/CUE meter, MASTER / MONITOR / CUE-MIX / PHONES, the two
// TOTAL KILL EQ boxes (HF / MF / LF), EXT-ON, FILTER and CUE keys, the VCF (HPF / LPF, RESONANCE, FREQ), the XFADE
// CURVE slide switch, two short channel faders and the crossfader. Channel 1 is fed from INPUT 1, channel 2 from
// INPUT 4 (the outer, line-level inputs); MONITOR drives the booth output (interface outputs 5/6). The phono inputs
// (2, 3), the mic and the external FX loop (EXT-ON) are drawn but disabled with the reason. Behaviour follows the user
// guide (AP9250): CUE/MIX falls back to the mix when no CUE key is on, the meter shows the cue while a CUE key is on,
// with peak hold. No manufacturer logos or wordmarks; the model name is text.
import { ComponentProps, useEffect, useRef, useState } from "react";
import { SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 240, H = 300;
const INK = "#eeeff0", RULE = "#c4c7ca";
const FONT = "'Gill Sans','Gill Sans MT','Gill Sans Nova','Lato','Trebuchet MS','Helvetica Neue',Arial,sans-serif";
const EQY = [60.7, 90.75, 120.7];          // channel EQ rows (HF, MF, LF)
const CHX = [60, 180];                     // channel axes (EQ, FILTER/CUE keys, faders)
const IN = [50.1, 70.1, 169.9, 189.9];     // INPUT 1–4 level pots
const MX = 147;                            // master column (MASTER / MONITOR / CUE-MIX / PHONES)

// ---------- static panel artwork (mm) ----------
const f = (n: number) => n.toFixed(2);
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
const tick = (x: number, y: number, r0: number, r1: number, a: number, w = 0.42) => {
  const [x0, y0] = pt(x, y, r0, a), [x1, y1] = pt(x, y, r1, a);
  return `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`;
};
const txt = (x: number, y: number, s: string, size = 2.9, o: { a?: string; w?: number; c?: string; rot?: number; ls?: number } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${o.w ?? 700}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "middle"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}${o.rot ? ` transform="rotate(${o.rot} ${f(x)} ${f(y)})"` : ""}>${s}</text>`;
const tri = (x: number, y: number, s = 1.1) => `<path d="M${f(x - s)} ${f(y - s * 0.9)}h${f(2 * s)}l-${f(s)} ${f(s * 1.7)}z" fill="${INK}"/>`;
/** Pot scale: ticks at ±40/80/120° plus the 12 o'clock tick, and the end leaders to the min / max legends. */
const potScale = (x: number, y: number, r0: number, r1: number, lo: string, hi: string, mark = true) => {
  const [ax, ay] = pt(x, y, r0, -150), [bx, by] = pt(x, y, r1 + 0.6, -150), [cx, cy] = pt(x, y, r0, 150), [dx, dy] = pt(x, y, r1 + 0.6, 150);
  return [-120, -80, -40, 0, 40, 80, 120].map((a) => tick(x, y, r0, r1, a)).join("")
    + `<path d="M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}h-1.1M${f(cx)} ${f(cy)}L${f(dx)} ${f(dy)}h1.1" fill="none" stroke="${INK}" stroke-width=".42" stroke-linecap="round"/>`
    + txt(bx - 1.4, by + 0.9, lo, lo === "∞" ? 2.9 : 2.3, { a: "end" }) + txt(dx + 1.3, dy + 0.9, hi, 2.3, { a: "start" })
    + (mark ? tri(x, y - r1 - 1.6) : "");
};
/** Numbered 0…N scale (MASTER / MONITOR 0–10, PHONES 0–11). */
const numScale = (x: number, y: number, n: number, r = 8.7) => Array.from({ length: n + 1 }, (_, i) => {
  const [a, b] = pt(x, y, r, -150 + (300 * i) / n);
  return txt(a, b + 0.85, String(i), 2.35);
}).join("") + Array.from({ length: n + 1 }, (_, i) => tick(x, y, 6.5, 7.1, -150 + (300 * i) / n, 0.3)).join("");
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.85" fill="url(#x23-scr)" stroke="#2a2b2e" stroke-width=".35"/><path d="M${x - 0.9} ${y}h1.8M${x} ${y - 0.9}v1.8" stroke="#55585c" stroke-width=".35"/>`;
const hole = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.05" fill="#050506" stroke="#3d3f43" stroke-width=".3"/>`;
const ring = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="url(#x23-ring)" stroke-width="${r > 7 ? 1.45 : 1.15}"/>`;
// shaped plate: full width at the top and bottom, a 20 mm waist each side between the 45° shoulders
const OUTLINE = "M9.5 0H230.5Q240 0 240 9.5V76Q240 80 238 82L222 98Q220 100 220 102V198Q220 200 222 202L238 218Q240 220 240 222V290.5Q240 300 230.5 300H9.5Q0 300 0 290.5V222Q0 220 2 218L18 202Q20 200 20 198V102Q20 100 18 98L2 82Q0 80 0 76V9.5Q0 0 9.5 0Z";
const eqBox = (m: 1 | -1) => {  // TOTAL KILL EQ frame; m = -1 mirrors it for channel 2
  const X = (x: number) => f(m === 1 ? x : 240 - x);
  return `<path d="M${X(36)} 44.05H${X(75.6)}Q${X(78.1)} 44.05 ${X(78.1)} 46.5V131.9Q${X(78.1)} 134.4 ${X(75.6)} 134.4H${X(46.5)}Q${X(44)} 134.4 ${X(44)} 131.9V86.4L${X(33.4)} 75.8V46.5Q${X(33.4)} 44.05 ${X(36)} 44.05Z" fill="none" stroke="${RULE}" stroke-width=".42"/>`;
};
const chFrame = (m: 1 | -1) => {
  const X = (x: number) => f(m === 1 ? x : 240 - x);
  return `<path d="M${X(47.1)} 154.5H${X(75.1)}Q${X(78.1)} 154.5 ${X(78.1)} 157.5V242" fill="none" stroke="${RULE}" stroke-width=".42"/>`;
};
const fTicks = (x: number) => Array.from({ length: 12 }, (_, i) => {
  const y = 189.7 + (i * (234.25 - 189.7)) / 11, end = i === 0 || i === 11;
  return `<line x1="${f(x - 2.4)}" y1="${f(y)}" x2="${f(x + 2.4)}" y2="${f(y)}" stroke="${INK}" stroke-width="${end ? 0.72 : 0.42}"/>`;
}).join("");
const FREQ_DOTS: [number, number, number][] = [[112.75, 232.9, 0.95], [109.6, 225.75, 1.35], [112.5, 218.1, 1.5], [120, 214.75, 1.75], [127.9, 217.6, 2.1], [131.9, 225.6, 2.7], [128.75, 234.6, 3.4]];
const phonesIcon = (x: number, y: number) => `<path d="M${x - 2.7} ${y + 1.6}v-1.4a2.7 2.7 0 0 1 5.4 0v1.4" fill="none" stroke="${INK}" stroke-width=".55"/><rect x="${x - 3.25}" y="${y + 0.3}" width="1.35" height="2.6" rx=".45" fill="${INK}"/><rect x="${x + 1.9}" y="${y + 0.3}" width="1.35" height="2.6" rx=".45" fill="${INK}"/>`;

const BG = `<defs>
<linearGradient id="x23-pan" x1="0" y1="0" x2="1" y2=".25"><stop stop-color="#111114"/><stop offset=".45" stop-color="#141418"/><stop offset=".8" stop-color="#1d1e22"/><stop offset="1" stop-color="#26272c"/></linearGradient>
<radialGradient id="x23-knob" cx="44%" cy="36%" r="70%"><stop stop-color="#3c3d42"/><stop offset=".6" stop-color="#1f2023"/><stop offset="1" stop-color="#0c0c0e"/></radialGradient>
<linearGradient id="x23-ring" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d3d6da"/><stop offset=".5" stop-color="#9a9da3"/><stop offset="1" stop-color="#c4c7cb"/></linearGradient>
<linearGradient id="x23-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3b40"/><stop offset=".45" stop-color="#2b2c31"/><stop offset=".5" stop-color="#e9eaec"/><stop offset=".6" stop-color="#55575c"/><stop offset="1" stop-color="#18191c"/></linearGradient>
<linearGradient id="x23-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0d0d0f"/><stop offset=".35" stop-color="#2d2e32"/><stop offset=".65" stop-color="#2d2e32"/><stop offset="1" stop-color="#0d0d0f"/></linearGradient>
<radialGradient id="x23-scr" cx="40%" cy="35%" r="70%"><stop stop-color="#e4e5e6"/><stop offset="1" stop-color="#8a8d90"/></radialGradient>
<radialGradient id="x23-xlr" cx="45%" cy="40%" r="65%"><stop stop-color="#2a2b2f"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient>
</defs>
<path d="${OUTLINE}" fill="url(#x23-pan)" stroke="#060607" stroke-width=".6"/>
<path d="${OUTLINE}" fill="none" stroke="#3a3b40" stroke-width=".7" transform="translate(1.6 1.6) scale(${f((W - 3.2) / W)} ${f((H - 3.2) / H)})" opacity=".35"/>
${[[55, 4.5], [185, 4.5], [30, 37.5], [210, 37.5], [30, 262], [210, 262], [70, 281], [170, 281], [55, 294.5], [185, 294.5]].map(([x, y]) => screw(x, y)).join("")}
${[[8, 69.5], [232, 69.5], [8, 229.5], [232, 229.5]].map(([x, y]) => hole(x, y)).join("")}
${eqBox(1)}${eqBox(-1)}${chFrame(1)}${chFrame(-1)}
${txt(38.4, 62, `<tspan font-size="3.4">T</tspan>OTAL <tspan font-size="3.4">K</tspan>ILL <tspan font-size="3.4">EQ</tspan>`, 2.75, { rot: -90 })}
${txt(201.6, 62, `<tspan font-size="3.4">T</tspan>OTAL <tspan font-size="3.4">K</tspan>ILL <tspan font-size="3.4">EQ</tspan>`, 2.75, { rot: 90 })}
${CHX.map((x) => EQY.map((y, i) => ring(x, y, 8.2) + potScale(x, y, 9.3, 11.1, "∞", "+8") + txt(x + 7.1, y - 10.6, ["HF", "MF", "LF"][i], 3)).join("")).join("")}
${IN.map((x, i) => potScale(x, 30.8, 6.7, 8.3, "∞", "+10") + txt(x, 20.9, `INPUT ${i + 1}`, 2.9)).join("")}
<circle cx="93.05" cy="30.6" r="11.2" fill="url(#x23-xlr)" stroke="#5c5f63" stroke-width=".5"/><circle cx="93.05" cy="30.6" r="9.3" fill="#0d0d0f" stroke="#2f3034" stroke-width=".6"/>
${[[90.1, 30.8], [96, 30.8], [93.05, 25.9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.25" fill="#030303" stroke="#4a4c50" stroke-width=".3"/>`).join("")}
<rect x="91.6" y="37.2" width="2.9" height="1.6" rx=".4" fill="#9fa2a6"/>
${screw(82.2, 20.6)}${screw(103.9, 40.6)}${txt(104.4, 21.6, "MIC", 2.9)}
${potScale(93, 60.8, 6.6, 8.2, "∞", "MAX", false)}${txt(93, 51.3, "MIC LEVEL", 2.9)}
${ring(93, 90.75, 6.6) + potScale(93, 90.75, 8.0, 9.6, "-10", "+10") + txt(99.6, 83, "HF", 3)}
${ring(93, 120.75, 6.6) + potScale(93, 120.75, 8.0, 9.6, "-10", "+10") + txt(99.4, 113, "LF", 3)}
<path d="M93 70.4V77.6M93 100.6V107.4" stroke="${RULE}" stroke-width=".42"/>
<rect x="110.2" y="28.6" width="19.6" height="82" rx="2.4" fill="#0b0b0d" stroke="${RULE}" stroke-width=".42"/>
${txt(120, 32.3, "MIX", 2.5)}<path d="M115.6 34.9H124.4" stroke="${INK}" stroke-width=".35"/>${txt(113.55, 36, "L", 2.5)}${txt(126.55, 36, "R", 2.5)}
${["+10", "+6", "+3", "0", "-3", "-6", "-10", "-15", "-20"].map((l, i) => txt(120.2, 39.8 + 7.5 * i + 0.95, l, 2.7)).join("")}
<path d="M113.4 103.6V107.3H126.7V103.6" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(120, 106.2, "CUE", 2.4)}
${numScale(MX, 30.8, 10)}${txt(MX, 42.1, "MASTER", 2.8)}<path d="M${MX} 44V50.4" stroke="${RULE}" stroke-width=".42"/>
${numScale(MX, 60.8, 10)}${txt(MX, 72.5, "MONITOR", 2.8)}
${Array.from({ length: 11 }, (_, i) => tick(MX, 90.8, 6.7, 8.5, -150 + i * 30)).join("")}${txt(140.4, 100.4, "CUE", 2.8)}${txt(153.7, 100.4, "MIX", 2.8)}
<path d="M${MX} 99.2V109.8" stroke="${RULE}" stroke-width=".42"/>
${numScale(MX, 120.8, 11)}${txt(MX, 133.5, "PHONES", 2.8)}
${ring(120, 195.8, 8.2) + [-120, -80, -40, 0, 40, 80, 120].map((a) => tick(120, 195.8, 9.1, 10.9, a)).join("")}
${(() => { const [a, b] = pt(120, 195.8, 9.1, -150), [c, d] = pt(120, 195.8, 10.6, -150), [e, g] = pt(120, 195.8, 9.1, 150), [h, k] = pt(120, 195.8, 10.6, 150);
  return `<path d="M${f(a)} ${f(b)}L${f(c)} ${f(d)}M${f(e)} ${f(g)}L${f(h)} ${f(k)}" stroke="${INK}" stroke-width=".42"/>`; })()}
${txt(120, 183, "RESONANCE", 2.9)}${txt(111, 207.3, "MILD", 2.4)}${txt(128.4, 207.3, "WILD", 2.4)}
${txt(111.3, 212.8, "FREQ", 2.8)}${FREQ_DOTS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#dcdde0"/>`).join("")}
${txt(112.8, 237.4, "20Hz", 2.3)}${txt(128.8, 240.6, "20kHz", 2.3)}
<path d="M139.6 187.1q1.9 1.6 3.8 0M139.6 188.9q1.9-1.6 3.8 0" fill="none" stroke="${INK}" stroke-width=".4"/>${txt(141.3, 191.1, "XFADE", 2.3)}
<path d="M151 189.1V187.1H155.2V189.1" fill="none" stroke="${INK}" stroke-width=".45"/>${txt(153.2, 191.1, "CURVE", 2.3)}
${CHX.map((x, c) => `<rect x="${x - 0.95}" y="185.6" width="1.9" height="52.8" rx=".9" fill="#020203" stroke="#2c2d31" stroke-width=".3"/>${screw(x, 183.9)}${screw(x, 240.1)}${fTicks(c === 0 ? x + 10 : x - 10)}`).join("")}
<rect x="90.6" y="279.6" width="58.8" height="3.1" rx=".6" fill="#1a1b1e" stroke="#a9acb0" stroke-width=".3"/><rect x="91.6" y="280.3" width="56.8" height="1.7" rx=".4" fill="#030304"/>
<text x="124.5" y="268.2" font-size="11.2" font-weight="400" font-style="italic" fill="${INK}" text-anchor="middle" letter-spacing=".9" font-family="'Eurostile','Microgramma','Bank Gothic','Orbitron','Arial Narrow',Arial,sans-serif" transform="scale(1.18 1) translate(${f(124.5 / 1.18 - 124.5)} 0)">XONE:23</text>
${txt(195, 287.6, "PHONES", 2.3)}${phonesIcon(195, 290.4)}`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
/** Black soft-touch knob with a knurled edge and a white pointer bar; `r` = body radius. */
function XKnob(p: KP & { r: number }) {
  const lo = p.floor ?? p.min, n = Math.min(1, Math.max(0, (p.value - lo) / (p.max - lo))), live = !!p.onChange && !p.disabled;
  return (
    <>
      <SKnob skirt="#0c0c0e" ring="#000" tick="none" face="url(#x23-knob)" capFill="url(#x23-knob)" capScale={1.33} pointer="transparent" {...p} />
      <g style={{ pointerEvents: "none" }} opacity={live ? 1 : 0.8}>
        <circle cx={p.x} cy={p.y} r={p.r * 0.9} fill="none" stroke="#25262a" strokeWidth={p.r * 0.12} strokeDasharray=".5 .7" />
        <path d={`M${p.x} ${p.y - p.r * 0.18}V${p.y - p.r * 0.9}`} stroke="#f2f3f3" strokeWidth={p.r * 0.19} strokeLinecap="round"
          transform={`rotate(${-135 + n * 270} ${p.x} ${p.y})`} />
      </g>
    </>
  );
}
const Dead = ({ x, y, r, why, aria }: { x: number; y: number; r: number; why: string; aria: string }) =>
  <XKnob x={x} y={y} r={r} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;
/** Centre-detented scale (min / ▼ at 12 o'clock = unity / max): knob position 0…1 ↔ dB, piecewise linear. */
const toDb = (p: number, lo: number, hi: number) => (p < 0.5 ? lo * (1 - p / 0.5) : hi * ((p - 0.5) / 0.5));
const toPos = (db: number, lo: number, hi: number) => (db <= lo ? 0 : db < 0 ? 0.5 * (1 - db / lo) : 0.5 + 0.5 * Math.min(1, db / hi));

/** Soft-touch backlit key (16.2 × 9 mm): pale tinted face, bright when lit. */
type Tint = { lit: string; off: string; ink: string; offInk: string };
const TINT: Record<string, Tint> = {
  filter: { lit: "#9fe3f3", off: "#263a41", ink: "#11313d", offInk: "#9fd3e0" },
  cue: { lit: "#fca2c4", off: "#422a33", ink: "#5a0f2b", offInk: "#f0a9c3" },
  ext: { lit: "#ee6c8c", off: "#3e2229", ink: "#4a0716", offInk: "#e993a8" },
  hpf: { lit: "#fdf1b0", off: "#3d3a27", ink: "#a2560e", offInk: "#efd98d" },
  lpf: { lit: "#f6f9fd", off: "#34363a", ink: "#25272b", offInk: "#e3e6ea" },
};
function Key({ cx, cy, label, tint, lit, icon, ...rest }: { cx: number; cy: number; label: string; tint: Tint; lit?: boolean; icon?: "hp" | "lp"; aria: string; onClick?: () => void; disabled?: boolean; title?: string }) {
  const ink = lit ? tint.ink : tint.offInk, ty = icon ? cy - 0.5 : cy + 1.05;
  return (
    <g>
      <SPush x={cx - 8.1} y={cy - 4.5} w={16.2} h={9} rx={1.3} label="" lit={lit} color={tint.lit} fill={tint.off} ring={lit ? tint.lit : "#5b5d61"} ringWidth={0.45} {...rest} />
      <text x={cx} y={ty} fontSize={3} fontWeight={700} fill={ink} textAnchor="middle" style={{ pointerEvents: "none", userSelect: "none" }}>{label}</text>
      {icon && <path d={icon === "hp" ? `M${cx - 2.2} ${cy + 3.1}l1.3-2.4h3.1` : `M${cx - 2.2} ${cy + 0.7}h3.1l1.3 2.4`} fill="none" stroke={ink} strokeWidth={0.4} style={{ pointerEvents: "none" }} />}
      {icon && <path d={`M${cx - 2.5} ${cy - 0.05}h5`} stroke={ink} strokeWidth={0.3} style={{ pointerEvents: "none" }} />}
    </g>
  );
}

/** Light-piped 9-step meter column; 0 = −12 dBFS, +10 = −2 dBFS. */
const MDB = [-2, -6, -9, -12, -15, -18, -22, -27, -32];  // top → bottom (+10 … −20)
const MCOL: [string, string][] = [["#cfe6ff", "#2c3a46"], ["#ff3b22", "#3a1510"], ["#ff7424", "#3a1c10"], ["#ffa22a", "#3a2610"],
  ...Array.from({ length: 5 }, () => ["#bfe22f", "#2b3410"] as [string, string])];
const HOLD_MS = 1500;
function Column({ x, peak, label }: { x: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  // peak hold: the highest LED reached stays lit for HOLD_MS ("accurate signal level monitoring with peak hold")
  const hold = useRef({ db: -120, at: 0 });
  const now = performance.now();
  if (db >= hold.current.db || now - hold.current.at > HOLD_MS) hold.current = { db, at: now };
  const held = MDB.findIndex((t) => hold.current.db >= t);
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const on = db >= t || i === held, [c, o] = MCOL[i];
        return <rect key={i} x={x - 1.45} y={39.8 + 7.5 * i - 2.7} width={2.9} height={5.4} rx={0.9} fill={on ? c : o} stroke="#000" strokeWidth={0.25}
          style={on ? { filter: `drop-shadow(0 0 .8px ${c})` } : undefined} />;
      })}
    </g>
  );
}

let savedCueMix: number | undefined;  // CUE/MIX knob position (kept across remounts; the engine value follows the cue state)

export function Xone23Unit({ n, v, set, t, profile }: MixerProps) {
  // The crossfader is hard-wired on this mixer: channel 1 on the left, channel 2 on the right.
  useEffect(() => { set("xf_assign", 0, 1); set("xf_assign", 1, 2); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const mode = v("filter_mode", 0, 0) & 5;  // HPF (4) or LPF (1); press the lit key again for off
  const pickType = (m: number) => set("filter_mode", 0, mode === m ? 0 : m);
  const cued = [0, 1].filter((c) => c < n && v("cue", c, 0) > 0.5), anyCue = cued.length > 0;
  // meter: MIX L/R, or the (pre-fader) cue signal while a CUE key is on. Telemetry (implemented, not fully verified): the user
  // guide does not say whether the MIX meter is taken before or after MASTER, so it shows the engine's master_peak as measured
  // (post-master). The cue reading is cue_bus_peak: the cue bus before the CUE/MIX blend and the headphone level.
  const meter = anyCue ? [t?.cue_bus_peak?.[0] ?? 0, t?.cue_bus_peak?.[1] ?? 0] : t?.master_peak ?? [0, 0];
  // CUE/MIX: left = cue, right = mix, centre = both; with no CUE key on the phones hear the mix (user guide p. 8)
  const [cueMix, setCueMix] = useState(() => savedCueMix ?? v("cue_mix", 0, 0));
  useEffect(() => { savedCueMix = cueMix; set("cue_mix", 0, anyCue ? cueMix : 1); }, [cueMix, anyCue]);  // eslint-disable-line react-hooks/exhaustive-deps
  const curve = v("xf_curve", 0, 0) === 1 ? 1 : 0;  // XFADE (progressive) · CURVE (sharp)
  const na = { disabled: true, title: NA("channel not in use") };
  const bands = profile.bands.slice(0, 3);

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {/* input levels: channel 1 ← INPUT 1, channel 2 ← INPUT 4 (line); INPUT 2 / 3 are the phono inputs */}
        {IN.map((x, i) => {
          const c = i < 2 ? 0 : 1, bound = i === 0 || i === 3, live = c < n;
          if (!bound) return <Dead key={i} x={x} y={30.8} r={6.4} aria={`Input ${i + 1} level (phono)`} why={`phono input ${i + 1} (each channel plays its deck through INPUT ${c ? 4 : 1})`} />;
          return <XKnob key={i} x={x} y={30.8} r={6.4} aria={`Channel ${c + 1} input ${i + 1} level`} value={toPos(v("trim", c, 0), -24, 10)} min={0} max={1} def={0.5}
            format={(p) => (p <= 0.002 ? "−∞" : dbFmt(toDb(p, -24, 10)))} {...(live ? { onChange: (p: number) => set("trim", c, toDb(p, -24, 10)) } : na)} />;
        })}

        {/* microphone channel: no microphone input in SUBMOTIF */}
        <Dead x={93} y={60.8} r={6.4} aria="Mic level" why="microphone input" />
        <Dead x={93} y={90.75} r={6.0} aria="Mic HF" why="microphone input" />
        <Dead x={93} y={120.75} r={6.0} aria="Mic LF" why="microphone input" />

        {/* TOTAL KILL EQ, channel faders, FILTER and CUE keys */}
        {CHX.map((x, c) => {
          const live = c < n, cue = v("cue", c, 0) > 0.5, fa = v("filter_assign", c, 0) === 1;
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              {bands.map((b, i) => {
                const lo = b.kill ? -26 : b.min;  // fully anticlockwise on a kill band = total kill
                return <XKnob key={b.control} x={x} y={EQY[i]} r={7.3} aria={`Channel ${c + 1} ${["HF", "MF", "LF"][i]} (${b.label})`}
                  value={toPos(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
                  format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
                  {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max)) } : na)} />;
              })}
              <Key cx={x} cy={143.25} label="FILTER" tint={TINT.filter} lit={live && fa} aria={`Channel ${c + 1} filter`}
                {...(live ? { onClick: () => set("filter_assign", c, fa ? 0 : 1), title: "FILTER: send the channel to the VCF filter (the FX SND output is external hardware)" } : na)} />
              <Key cx={x} cy={165.75} label="CUE" tint={TINT.cue} lit={live && cue} aria={`Channel ${c + 1} cue`}
                {...(live ? { onClick: () => set("cue", c, cue ? 0 : 1) } : na)} />
              <SFader x={x - 0.8} y={190.4} w={1.6} h={43.2} tickSide="none" aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={20.4} caph={9.3}
                capFill="url(#x23-fcap)" capLine="transparent" slotFill="#020203"
                format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
            </g>
          );
        })}

        {/* meter: MIX L/R, or the cue signal while a CUE key is on */}
        <Column x={113.55} peak={meter[0]} label={anyCue ? "Cue level left" : "Mix level left"} />
        <Column x={126.55} peak={meter[1]} label={anyCue ? "Cue level right" : "Mix level right"} />

        {/* master section */}
        <XKnob x={MX} y={30.8} r={6.4} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <XKnob x={MX} y={60.8} r={6.4} aria="Monitor (booth) level" value={v("booth_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt}
          title={`Booth output: interface outputs 5/6 — ${dbFmt(v("booth_db", 0, 0))}`} onChange={(x) => set("booth_db", 0, x)} />
        <XKnob x={MX} y={90.8} r={6.4} aria="Cue/mix" value={cueMix} min={0} max={1} def={0.5}
          format={(x) => `${x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : Math.abs(x - 0.5) < 0.02 ? "CUE + MIX" : `${Math.round(x * 100)}% mix`}${anyCue ? "" : " (no CUE on: mix heard)"}`}
          onChange={setCueMix} />
        <XKnob x={MX} y={120.8} r={6.4} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

        {/* VCF filter and FX loop */}
        <Key cx={120} cy={120.75} label="EXT-ON" tint={TINT.ext} aria="External effects loop on" disabled title={NA("EXT-ON switches the external effects send / return loop (external hardware on the rear FX SND / RTN sockets)")} />
        <Key cx={120} cy={143.25} label="HPF" icon="hp" tint={TINT.hpf} lit={mode === 4} aria="Filter high-pass" onClick={() => pickType(4)} title="High-pass filter on / off" />
        <Key cx={120} cy={165.75} label="LPF" icon="lp" tint={TINT.lpf} lit={mode === 1} aria="Filter low-pass" onClick={() => pickType(1)} title="Low-pass filter on / off" />
        <XKnob x={120} y={195.8} r={7.3} aria="Filter resonance" value={v("filter_res", 0, 0.5)} min={0} max={1} def={0.5}
          format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("filter_res", 0, y)} />
        <XKnob x={120} y={225.7} r={7.2} aria="Filter frequency" value={Math.log10(v("filter_cutoff", 0, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3}
          format={(y) => hzFmt(10 ** y)} onChange={(y) => set("filter_cutoff", 0, 10 ** y)} />

        {/* XFADE / CURVE slide switch */}
        <g role="radiogroup" aria-label="Crossfader curve">
          <title>Crossfader curve: XFADE (progressive, for blending) · CURVE (sharp, for scratching)</title>
          <rect x={142.25} y={193.5} width={9.5} height={4.5} rx={0.9} fill="#0a0a0c" stroke="#8b8e92" strokeWidth={0.4} />
          <rect x={142.25 + 0.6 + curve * 4.15} y={194.1} width={4.15} height={3.3} rx={0.4} fill="#2c2d31" stroke="#55575b" strokeWidth={0.3} />
          {[0.9, 1.7, 2.5, 3.3].map((d) => <line key={d} x1={142.85 + curve * 4.15 + d} y1={194.5} x2={142.85 + curve * 4.15 + d} y2={197} stroke="#4a4c50" strokeWidth={0.25} />)}
          {[0, 1].map((k) => (
            <rect key={k} x={142.25 + k * 4.75} y={192.5} width={4.75} height={6.5} fill="transparent" role="radio" aria-label={k ? "CURVE (sharp)" : "XFADE (progressive)"}
              aria-checked={curve === k} tabIndex={0} style={{ cursor: "pointer" }} onClick={() => set("xf_curve", 0, k)}
              onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set("xf_curve", 0, k); } }} />
          ))}
        </g>

        {/* crossfader */}
        <SFader x={96} y={280.35} w={48} h={1.6} horizontal capw={8} caph={21} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
          capFill="url(#x23-xcap)" capLine="#e4e5e6" slotFill="#030304"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `channel 1 ${Math.round(-y * 100)}%` : `channel 2 ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />
      </g>
    </Unit>
  );
}
