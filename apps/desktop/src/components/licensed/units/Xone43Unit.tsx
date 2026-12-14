// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (320 × 358 mm) replica of the four-channel
// analogue club mixer's top panel, measured from the user guide's front-panel drawing (AP9968) and coloured from a
// top-down retailer photo: MIC/AUX channel with the headphone box (left), channels 1–4 (TRIM, PHONO/LINE, three-band
// total-kill EQ in the outlined "TOTAL KILL EQ" box, X:FX dry/wet, XFADE assign, FILTER, CUE, 9-LED meter, 45 mm
// fader), MIX meters, MASTER / BOOTH and the VCF filter box (RESONANCE, X:FX, HPF / BPF / LPF, FREQ) on the right,
// crossfader with the XFADER curve switch at the bottom. The engine EQ profile is the three-band total-kill isolator.
// Behaviour follows the user guide and its signal-flow diagram (cue post-EQ / pre-fade, cue logic switching the
// headphones between mix and CUE/MIX, mix meters pre-master and following the cue, split cue, single VCF with
// combinable types, booth fed pre-master). Controls that need hardware SUBMOTIF does not have (MIC/AUX input
// channel, phono/line input select, the external X:FX send/return loop) are drawn but disabled with the reason. No manufacturer logos or wordmarks are reproduced; the model name is plain text.
import { ComponentProps, ReactNode, useEffect, useRef, useState } from "react";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 320, H = 358;
const CHX = [72.2, 127.1, 182.0, 237.0];   // channel axis (mm)
const DIV = [99.6, 154.5, 209.4];          // channel divider lines
const MX = 28.5, RX = 282.2;               // MIC/AUX column, master / filter column
const EQY = [69.3, 99.4, 129.3];           // HF / MF / LF
const KEYY = [202.1, 224.0];               // FILTER / CUE key rows
const INK = "#f1f2f2", DIM = "#d2d4d5", ORANGE = "#e06b22";
const FONT = "'Myriad Pro','Myriad Pro Condensed','Arial Narrow','Roboto Condensed',Inter,'Helvetica Neue',Arial,sans-serif";

// ---------- static panel artwork (mm) ----------
const f = (n: number) => n.toFixed(2);
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
const ticks = (x: number, y: number, r0: number, r1: number, n = 11, a0 = -135, a1 = 135, w = 0.45) =>
  Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); const [x0, y0] = pt(x, y, r0, a), [x1, y1] = pt(x, y, r1, a);
    return `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`; }).join("");
const txt = (x: number, y: number, s: string, size = 2.4, anchor = "middle", w = 700, fill = INK) =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" font-family="${FONT}">${s}</text>`;
/** Numbered pot scale (0 … 10 etc.) round a knob. */
const nums = (x: number, y: number, r: number, labels: string[], size = 2.1) =>
  labels.map((l, i) => { const [a, b] = pt(x, y, r, -135 + (270 * i) / (labels.length - 1)); return txt(a, b + size * 0.36, l, size); }).join("");
/** Arc wedge printed round the EQ / resonance knobs: thin at the kill end, thick at full boost. */
const wedge = (x: number, y: number, r: number, w0: number, w1: number, c: string, a0 = -138, a1 = 140) => {
  const n = 40, o: string[] = [], i: string[] = [];
  for (let k = 0; k <= n; k++) { const a = a0 + ((a1 - a0) * k) / n, w = w0 + (w1 - w0) * (k / n) ** 1.6; o.push(pt(x, y, r + w / 2, a).map(f).join(" ")); i.push(pt(x, y, r - w / 2, a).map(f).join(" ")); }
  return `<path d="M${o.join("L")}L${i.reverse().join("L")}Z" fill="${c}"/>`;
};
const arc = (x: number, y: number, r: number, a0: number, a1: number, w: number, c = INK) => { const [x0, y0] = pt(x, y, r, a0), [x1, y1] = pt(x, y, r, a1);
  return `<path d="M${f(x0)} ${f(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}" fill="none" stroke="${c}" stroke-width="${w}"/>`; };
const box = (x: number, y: number, w: number, h: number, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${DIM}" stroke-width=".5"/>`;
const line = (x0: number, y0: number, x1: number, y1: number, w = 0.5) => `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${DIM}" stroke-width="${w}"/>`;
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.1" fill="url(#x43-screw)" stroke="#5a5d60" stroke-width=".35"/><circle cx="${x}" cy="${y}" r=".75" fill="#3b3d40"/>`;
const tri = (x: number, y: number, dir: 1 | -1 | 0) => dir === 0
  ? `<path d="M${f(x - 1)} ${f(y - 0.8)}h2l-1 1.6z" fill="${INK}"/>`
  : `<path d="M${f(x)} ${f(y - 1.1)}l${f(1.6 * dir)} 1.1l${f(-1.6 * dir)} 1.1z" fill="${INK}"/>`;
const rca = (x: number, y: number, ring: string) => `<circle cx="${x}" cy="${y}" r="5.4" fill="#0b0b0c" stroke="#77797b" stroke-width=".5"/><circle cx="${x}" cy="${y}" r="3.9" fill="url(#x43-gold)"/>
<circle cx="${x}" cy="${y}" r="3" fill="${ring}"/><circle cx="${x}" cy="${y}" r="1.6" fill="#e9e3d0"/><circle cx="${x}" cy="${y}" r=".7" fill="#0b0b0c"/>`;

const BG = `<defs>
<linearGradient id="x43-pan" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1f2124"/><stop offset=".5" stop-color="#1a1c1f"/><stop offset="1" stop-color="#17181b"/></linearGradient>
<radialGradient id="x43-knob" cx="42%" cy="34%" r="72%"><stop stop-color="#3b3c3f"/><stop offset=".55" stop-color="#1b1b1d"/><stop offset="1" stop-color="#0c0c0d"/></radialGradient>
<radialGradient id="x43-screw" cx="40%" cy="35%" r="70%"><stop stop-color="#d9dbdc"/><stop offset="1" stop-color="#7d8083"/></radialGradient>
<radialGradient id="x43-gold" cx="40%" cy="35%" r="70%"><stop stop-color="#f6e7b4"/><stop offset="1" stop-color="#9b8445"/></radialGradient>
<linearGradient id="x43-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2a2b2d"/><stop offset=".45" stop-color="#0f0f10"/><stop offset="1" stop-color="#050506"/></linearGradient>
<linearGradient id="x43-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#060607"/><stop offset=".5" stop-color="#2a2b2e"/><stop offset="1" stop-color="#060607"/></linearGradient>
<linearGradient id="x43-sw" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f08a3c"/><stop offset="1" stop-color="#b9541a"/></linearGradient>
</defs>
<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="url(#x43-pan)" stroke="#3a3b3d" stroke-width=".8"/>
<rect x="1.2" y="1.2" width="${W - 2.4}" height="${H - 2.4}" rx="3.2" fill="none" stroke="#262628" stroke-width=".5"/>
${[[79.7, 6.5], [239.3, 6.5], [6.9, 80.1], [313.1, 80.1], [6.9, 287.7], [313.1, 287.7], [103.7, 334.8], [205.3, 334.8], [18.7, 15.4], [38.4, 35], [28.5, 44.9]].map(([x, y]) => screw(x, y)).join("")}
<path d="M58.3 52.7H254.6q2 0 2 2V141.3q0 2-2 2H52.2q-2 0-2-2V117.6L56.3 111.5V54.7q0-2 2-2Z" fill="none" stroke="${DIM}" stroke-width=".5"/>
<text x="0" y="0" font-size="2.4" font-weight="700" fill="${INK}" text-anchor="middle" font-family="${FONT}" transform="translate(54.6 128) rotate(-90)">T<tspan font-size="2">OTAL</tspan> K<tspan font-size="2">ILL</tspan> EQ</text>
${DIV.map((x) => line(x, 57.5, x, 137.2) + line(x, 170.2, x, 296.2) + `<circle cx="${x}" cy="207.6" r="2.2" fill="#121315" stroke="#8d9093" stroke-width=".4"/>`).join("")}
${box(265.5, 161.4, 33.5, 155.5, 2)}${box(11.4, 214.5, 34.3, 125.4, 2)}<path d="M270.4 26.6q0-2 2-2H290.1q2 0 2 2V57.6l-1.4 1.6V100.7q0 2-2 2H273.8q-2 0-2-2V59.2l-1.4-1.6Z" fill="none" stroke="${DIM}" stroke-width=".5"/>
${line(MX, 57, MX, 74.8)}${line(MX, 153.5, MX, 170.2)}
${CHX.map((x) => `${ticks(x, 25.2, 5.6, 7.3)}${txt(x, 16.3, "0", 2.3)}${txt(x - 7.6, 32.8, "-10", 2.3)}${txt(x + 7.6, 32.8, "+10", 2.3)}
<path d="M${f(x - 5.2)} 30.6l-1 1.1M${f(x + 5.2)} 30.6l1 1.1" stroke="${INK}" stroke-width=".4"/>
${EQY.map((y) => wedge(x, y, 8.3, 0.5, 2.6, "#a9b0b4") + tri(x, y - 12.1, 0) + txt(x - 10.4, y + 10.4, "∞", 2.6) + txt(x + 10.4, y + 10.6, "+8", 2.4)).join("")}
${arc(x, 160, 13.3, -140, 140, 0.8, "#c9cdd0")}
<rect x="${f(x - 17.7)}" y="236.2" width="13.8" height="70.4" rx="2" fill="none" stroke="${DIM}" stroke-width=".5"/>
${Array.from({ length: 11 }, (_, i) => { const y = 244.6 + i * 4.37, thick = i === 0 || i === 10;
    return `<line x1="${f(x + 3.2)}" y1="${f(y)}" x2="${f(x + 8.3)}" y2="${f(y)}" stroke="${INK}" stroke-width="${thick ? 0.8 : 0.4}"/>`; }).join("")}
${[238.7, 294.6].map((y) => `<circle cx="${f(x + 11.2)}" cy="${y}" r="1.4" fill="#0a0a0b" stroke="#8b8e90" stroke-width=".4"/>`).join("")}`).join("")}
${DIV.map((x) => `<rect x="${f(x - 10.2)}" y="155.4" width="20.4" height="4.4" fill="${ORANGE}"/>${txt(x, 158.7, "X:FX", 2.8, "middle", 800, "#1a0f08")}
<rect x="${f(x - 10.2)}" y="160.8" width="20.4" height=".8" fill="${ORANGE}"/><rect x="${f(x - 10.2)}" y="162.6" width="20.4" height=".8" fill="${ORANGE}"/>`).join("")}
${ticks(MX, 101.7, 5.3, 6.6)}${nums(MX, 101.7, 8.6, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], 2.1)}
${[122, 141.7].map((y) => ticks(MX, y, 5.3, 6.6) + txt(MX, y - 7.6, "0", 2.2) + txt(MX - 7.6, y + 7.5, "-15", 2.2) + txt(MX + 7.6, y + 7.5, "+15", 2.2)).join("")}
${ticks(MX, 246, 5.3, 6.6)}${nums(MX, 276.5, 8.6, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"], 2.1)}${ticks(MX, 276.5, 5.3, 6.6, 12)}
${[115.7, 141.3].map((y) => ticks(RX, y, 5.3, 6.6) + nums(RX, y, 8.6, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], 2.1)).join("")}
${wedge(RX, 178.1, 8.3, 0.5, 2.6, ORANGE)}
${Array.from({ length: 7 }, (_, i) => { const [a, b] = pt(RX, 301.1, 10.4 + i * 0.25, -140 + i * (280 / 6)); return `<circle cx="${f(a)}" cy="${f(b)}" r="${f(0.75 + i * 0.36)}" fill="${ORANGE}"/>`; }).join("")}
<g transform="translate(${MX} 24.6)"><circle r="9.3" fill="#0a0a0b" stroke="#77797b" stroke-width=".6"/><circle r="7.6" fill="#151516" stroke="#3a3b3d" stroke-width=".5"/>
<circle cx="-2.6" cy="-1.2" r="1.1" fill="#050505"/><circle cx="2.6" cy="-1.2" r="1.1" fill="#050505"/><circle cx="0" cy="2.4" r="1.1" fill="#050505"/><rect x="-1.4" y="6.6" width="2.8" height="1.2" fill="#3a3b3d"/></g>
${rca(21.3, 51.6, "#e9e6dc")}${rca(35.4, 51.6, "#c8221d")}
<path d="M${MX + 7} 308.6l-3.5 6.06h-7l-3.5-6.06l3.5-6.06h7z" fill="url(#x43-screw)" stroke="#5e6163" stroke-width=".4"/><circle cx="${MX}" cy="308.6" r="5.4" fill="#2b2c2e"/><circle cx="${MX}" cy="308.6" r="3.2" fill="#050505"/>
<path d="M${MX + 5} 313.6l3.4 3.4V334.4H33.3" fill="none" stroke="${DIM}" stroke-width=".45"/>
<g transform="translate(22.6 327.2)" fill="none" stroke="${INK}" stroke-width=".7"><path d="M-4.6 2.2V0.2a4.6 4.6 0 0 1 9.2 0V2.2"/><rect x="-5.4" y="1" width="1.8" height="3.4" rx=".6" fill="${INK}"/><rect x="3.6" y="1" width="1.8" height="3.4" rx=".6" fill="${INK}"/>
<circle r="1.8" cy="2.6" fill="#050505" stroke="#9fa2a4" stroke-width=".6"/></g>
${txt(22.6, 335, "PHONES", 2)}
<rect x="128.5" y="333.4" width="51.8" height="2.9" fill="#050506" stroke="#9fa2a4" stroke-width=".45"/>
<g fill="none" stroke="${INK}" stroke-width=".45"><path d="M274.2 318.6l3.4 2.3M274.2 320.9l3.4-2.3M273.9 318.6h1.2M273.9 320.9h1.2"/><path d="M280.4 321.4l1-2.8h1.6l1 2.8"/><path d="M286.6 321.4v-2.8h3.8v2.8"/>
<path d="M276 322.4l2 2.2M282.2 322.4v2.2M288.4 322.4l-2 2.2"/></g>`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
/** Black knurled knob, flat black top with a white pointer line; `r` = body radius. */
function XKnob(p: KP & { r: number }) {
  return (
    <>
      <SKnob skirt="#070708" ring="#000" tick="none" face="url(#x43-knob)" capFill="url(#x43-knob)" capScale={1.3} pointer="#f4f4f4" {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.86} fill="none" stroke="#28292b" strokeWidth={p.r * 0.2} strokeDasharray=".4 .4"
        opacity={p.disabled || !p.onChange ? 0.55 : 1} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Pot position 0…1 ↔ dB, piecewise linear through `mid` dB at position `at` (centre detent or the unity mark). */
const toDb = (p: number, lo: number, hi: number, at = 0.5) => (p < at ? lo * (1 - p / at) : hi * ((p - at) / (1 - at)));
const toPos = (db: number, lo: number, hi: number, at = 0.5) => (db <= lo ? 0 : db < 0 ? at * (1 - db / lo) : at + (1 - at) * Math.min(1, db / hi));
const Dead = ({ x, y, r, why, aria }: { x: number; y: number; r: number; why: string; aria: string }) =>
  <XKnob x={x} y={y} r={r} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;

/** Soft-touch rectangular key, backlit in its colour (`tone` = [unlit, lit]). */
const TONES: Record<string, [string, string]> = {
  cue: ["#9ba3ad", "#ff8fb0"], filter: ["#959cc8", "#aab6ff"], on: ["#9aa391", "#d4f5ba"], xfx: ["#b896a9", "#ff9fca"], type: ["#9ba3ad", "#ffbd8f"],
};
function XKey({ cx, cy, label, tone, lit, w = 16.1, h = 8.8, size = 3.1, ...rest }: { cx: number; cy: number; label: ReactNode; tone: keyof typeof TONES; lit?: boolean; w?: number; h?: number; size?: number; aria: string; onClick?: () => void; disabled?: boolean; title?: string }) {
  const [off, on] = TONES[tone];
  return <SPush x={cx - w / 2} y={cy - h / 2} w={w} h={h} rx={1.4} label={label} size={size} lit={lit} color={on} fill={off} ring="#2b2d30" ringWidth={0.6}
    textColor="#16181b" litText="#16181b" {...rest} />;
}

/** Orange slide switch (2 or 3 positions); `names` left → right. */
function Slide({ x, y, w = 10.8, h = 4.3, names, values, value, onPick, aria, title }: { x: number; y: number; w?: number; h?: number; names: string[]; values: number[]; value: number; onPick?: (v: number) => void; aria: string; title?: string }) {
  const k = Math.max(0, values.indexOf(value)), live = !!onPick, n = names.length;
  const sw = w * (n === 3 ? 0.36 : 0.48), sx = x - w / 2 + 0.5 + ((w - 1 - sw) * k) / (n - 1);
  return (
    <g role="radiogroup" aria-label={aria} className={live ? "" : "dead"}>
      {title && <title>{title}</title>}
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={0.5} fill="url(#x43-sw)" stroke="#0c0c0d" strokeWidth={0.35} />
      <rect x={sx} y={y - h / 2 + 0.55} width={sw} height={h - 1.1} rx={0.3} fill="#2a2a2c" stroke="#0a0a0b" strokeWidth={0.25} />
      {Array.from({ length: 6 }, (_, i) => <line key={i} x1={sx + 0.6 + (i * (sw - 1.2)) / 5} y1={y - h / 2 + 0.9} x2={sx + 0.6 + (i * (sw - 1.2)) / 5} y2={y + h / 2 - 0.9} stroke="#555759" strokeWidth={0.22} />)}
      {names.map((nm, i) => (
        <rect key={i} x={x - w / 2 + (i * w) / n} y={y - h / 2 - 1} width={w / n} height={h + 2} fill="transparent"
          role="radio" aria-label={`${aria}: ${nm}`} aria-checked={i === k} aria-disabled={!live} tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }}
          onClick={live ? () => onPick!(values[i]) : undefined}
          onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(values[i]); } } : undefined} />
      ))}
    </g>
  );
}

/** 9-LED bar meter as printed (+10 red, +6 / +3 / 0 amber, −3 … −20 green); 0 = −12 dBFS, +10 = −2 dBFS. */
const MDB = [-32, -27, -22, -18, -15, -12, -9, -6, -2], MLAB = ["-20", "-15", "-10", "-6", "-3", "0", "+3", "+6", "+10"];
function XMeter({ x, y, peak, label }: { x: number; y: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const on = db >= t, c = i === 8 ? "#ff4a3d" : i >= 5 ? "#ffa53a" : "#8df07a", off = i >= 6 ? "#56627a" : i === 5 ? "#74505a" : "#56654f";
        return <rect key={i} x={x - 1.2} y={y - i * 7.47 - 2.15} width={2.4} height={4.3} rx={0.5} fill={on ? c : off} stroke="#c9ccce" strokeWidth={0.25}
          style={on ? { filter: `drop-shadow(0 0 1px ${c})` } : undefined} />;
      })}
    </g>
  );
}
const meterScale = (x: number, y: number) => MLAB.map((l, i) => <Label key={i} x={x} y={y - i * 7.47 + 0.8} size={2.2} fill={INK} anchor="middle" weight={700}>{l}</Label>);

export function Xone43Unit({ n, v, set, t, profile }: MixerProps) {
  const [sel, setSel] = useState(1);  // filter types; LPF is selected at power-up (user guide)
  const mask = v("filter_mode", 0, 0), types = mask || sel;
  const pick = (m: number) => {  // types combine (HPF+LPF = notch, all three = all-pass); one always stays selected
    const nm = (types ^ m) || types;
    setSel(nm); set("filter_mode", 0, nm);
  };
  const split = v("output_mode", 0, 0) === 3;
  const anyCue = [0, 1, 2, 3].some((c) => v("cue", c, 0) > 0.5);

  // The unit's fixed signal path (no switch for it on the panel): post-EQ cue, linear VCA channel faders, one VCF
  // without LFO / drive / extra LPF. Applied once when this face is shown, only where the shared state differs.
  useEffect(() => {
    const fix = (id: string, tg: number, def: number, want: number) => { if (Math.abs(v(id, tg, def) - want) > 1e-6) set(id, tg, want); };
    fix("cue_pre_eq", 0, 0, 0); fix("fader_curve", 0, 0, 0);
    fix("filter_lfo_depth", 0, 0, 0); fix("filter_crunch", 0, 0, 0); fix("filter_lp", 0, 20000, 20000);
    for (let c = 0; c < 4; c++) if (v("filter_assign", c, 0) === 2) set("filter_assign", c, 1);  // one VCF on this unit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cue logic: with no CUE pressed the headphones carry the mix; with a CUE pressed CUE/MIX blends cue and mix
  // (fully anticlockwise = cue only). The pot position is kept here while the cue logic forces the mix. SPLIT CUE
  // overrides the pot (user guide): while split is on and a CUE is pressed the engine mix is held at 0 (pure cue bus,
  // the engine puts the cue mono on the left and the programme mono on the right) and the pot position is restored
  // when split goes off.
  const eng = v("cue_mix", 0, 0);
  const [cm, setCm] = useState(eng);
  const wasCue = useRef(anyCue), wasSplit = useRef(split);
  useEffect(() => {
    if (!anyCue) { if (Math.abs(eng - 1) > 1e-3) set("cue_mix", 0, 1); }
    else if (split) { if (eng > 1e-3) set("cue_mix", 0, 0); }
    else if (!wasCue.current || wasSplit.current) set("cue_mix", 0, cm);
    else if (Math.abs(eng - cm) > 1e-3) setCm(eng);  // moved from elsewhere (MIDI) while cueing
    wasCue.current = anyCue; wasSplit.current = split;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyCue, split, eng, cm]);

  // MIX meters: pre-master mix level (MASTER does not move them); with a CUE pressed they show the cue level
  // (split cue: left = cue, right = mix). Telemetry (implemented, not fully verified): the engine only exposes the
  // post-master peak, so the pre-master level is master_peak divided by the master gain (master_db + master_att;
  // approximation: reads 0 with MASTER fully down, balance / limiter / mono not compensated). The cue level is the engine
  // headphone-bus peak divided by the headphone level while the engine mix is at CUE (cue-only bus: cued channels post-EQ
  // pre-fade, beat-FX/send cue, preview); with the CUE/MIX pot mixed in it falls back to the summed peaks of the cued channels.
  const mdb = Math.max(-80, Math.min(6, v("master_db", 0, 0)));
  const mg = 10 ** ((mdb + Math.min(0, v("master_att", 0, 0))) / 20);
  const pre = (i: number) => (t?.master_peak?.[i] ?? 0) / mg;
  const cdb = v("cue_db", 0, 0), cg = cdb <= -59.5 ? 0 : 10 ** (cdb / 20);
  const cueSum = [0, 1, 2, 3].reduce((a, c) => a + (c < n && v("cue", c, 0) > 0.5 ? t?.decks?.[c]?.peak ?? 0 : 0), 0);
  const cueLvl = (i: number) => (eng < 0.02 && cg > 0 && t?.cue_peak ? t.cue_peak[i] / cg : cueSum);
  const cueMono = split ? Math.max(cueLvl(0), cueLvl(1)) : 0;
  const meterL = anyCue ? (split ? cueMono : cueLvl(0)) : pre(0), meterR = anyCue && !split ? cueLvl(1) : pre(1);
  const xfVals = [0, 2, 1];  // XFADER switch left → right: dipped (smooth) · dipless (constant) · fast cut
  const bands = profile.bands.slice(0, 3);
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {/* model number (plain text, not the maker's artwork) */}
        <text x={154.5} y={322.6} fontSize={11.5} fontStyle="italic" fontWeight={400} fill="#f2f3f3" textAnchor="middle" letterSpacing={1.2}
          style={{ pointerEvents: "none", userSelect: "none" }}>XONE:43</text>

        {/* MIC / AUX channel — no microphone / aux input in SUBMOTIF */}
        <g role="group" aria-label="Mic / Aux channel (not available)">
          <Label x={41.3} y={16.4} size={2.6} fill={INK} weight={700}>MIC</Label>
          <Label x={41.3} y={45.9} size={2.6} fill={INK} weight={700}>AUX</Label>
          <Label x={21.3} y={61} size={2.4} fill={INK} weight={700}>L</Label><Label x={35.4} y={61} size={2.4} fill={INK} weight={700}>R</Label>
          <Label x={MX - 8.8} y={80.9} size={2.6} fill={INK} anchor="end" weight={700}>MIC</Label>
          <Slide x={MX} y={79.9} names={["MIC", "AUX"]} values={[0, 1]} value={0} aria="Mic / aux select" title={NA("microphone / AUX input channel (no such input hardware)")} />
          <Label x={MX + 8.8} y={80.9} size={2.6} fill={INK} anchor="start" weight={700}>AUX</Label>
          <g dangerouslySetInnerHTML={{ __html: tri(MX - 6.6, 79.9, -1) + tri(MX + 6.6, 79.9, 1) }} />
          <Label x={MX} y={91.3} size={2.6} fill={INK} weight={700}>GAIN</Label>
          <Dead x={MX} y={101.7} r={5.1} aria="Mic / aux gain" why="microphone / AUX input channel (no such input hardware)" />
          <Label x={36} y={115.6} size={2.6} fill={INK} weight={700}>HF</Label>
          <Dead x={MX} y={122} r={5.1} aria="Mic / aux HF" why="microphone / AUX input channel (no such input hardware)" />
          <Label x={36} y={135.3} size={2.6} fill={INK} weight={700}>LF</Label>
          <Dead x={MX} y={141.7} r={5.1} aria="Mic / aux LF" why="microphone / AUX input channel (no such input hardware)" />
          <XKey cx={MX} cy={180.3} label="CUE" tone="cue" aria="Mic / aux cue" disabled title={NA("microphone / AUX input channel (no such input hardware)")} />
          <XKey cx={MX} cy={202.1} label="CH ON" tone="on" aria="Mic / aux channel on" disabled title={NA("microphone / AUX input channel (no such input hardware)")} />
        </g>

        {/* headphones */}
        <Label x={MX} y={219} size={2.6} fill={INK} weight={700}>SPLIT</Label>
        <Label x={MX - 8.8} y={224.8} size={2.6} fill={INK} anchor="end" weight={700}>ON</Label>
        <g dangerouslySetInnerHTML={{ __html: tri(MX - 6.6, 223.8, -1) + tri(MX + 6.6, 223.8, 1) }} />
        <Slide x={MX} y={223.8} names={["ON", "OFF"]} values={[3, 0]} value={split ? 3 : 0} aria="Split cue" onPick={(m) => set("output_mode", 0, m)}
          title="Split cue: cue on the left, programme on the right" />
        <Label x={MX + 8.8} y={224.8} size={2.6} fill={INK} anchor="start" weight={700}>OFF</Label>
        <XKnob x={MX} y={246} r={5.1} aria="Cue/mix" value={anyCue && !split ? eng : cm} min={0} max={1} def={0}
          format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : `${Math.round(x * 100)}% mix`)}
          onChange={(x) => { setCm(x); if (anyCue && !split) set("cue_mix", 0, x); }} />
        <Label x={22.2} y={256.8} size={2.6} fill={INK} weight={700}>CUE</Label><Label x={34.6} y={256.8} size={2.6} fill={INK} weight={700}>MIX</Label>
        <XKnob x={MX} y={276.5} r={5.1} aria="Headphone level" value={toPos(v("cue_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} onChange={(p) => set("cue_db", 0, toDb(p, -60, 6, 0.75))} />
        <Label x={MX} y={288.2} size={2.6} fill={INK} weight={700}>PHONES</Label>

        {/* channels 1–4 */}
        {CHX.map((x, c) => {
          const live = c < n, fa = v("filter_assign", c, 0) === 1, cue = v("cue", c, 0) > 0.5;
          const na = { disabled: true, title: NA("channel not in use") };
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              <Label x={x + 3} y={17.3} size={2.6} fill={INK} anchor="start" weight={700}>TRIM</Label>
              <XKnob x={x} y={25.2} r={5.2} aria={`Channel ${c + 1} trim`} value={Math.min(10, Math.max(-10, v("trim", c, 0)))} min={-10} max={10} def={0}
                format={dbFmt} {...(live ? { onChange: (y: number) => set("trim", c, y) } : na)} />
              <Label x={x - 9.8} y={43.3} size={2.6} fill={INK} anchor="end" weight={700}>PHONO</Label>
              <g dangerouslySetInnerHTML={{ __html: tri(x - 7.6, 42.3, -1) + tri(x + 7.6, 42.3, 1) }} />
              <Slide x={x} y={42.3} names={["PHONO", "LINE"]} values={[0, 1]} value={1} aria={`Channel ${c + 1} phono / line`}
                title={NA("phono / line input selector (each channel plays its deck)")} />
              <Label x={x + 9.8} y={43.3} size={2.6} fill={INK} anchor="start" weight={700}>LINE</Label>
              {bands.map((b, i) => {
                const y = EQY[i], lo = b.kill ? -26 : b.min;  // fully anticlockwise on a kill band = total kill
                return (
                  <g key={b.control}>
                    <Label x={x + 14} y={y - 9.4} size={3.4} fill={INK} weight={800}>{bands.length === 3 ? ["HF", "MF", "LF"][i] : b.label.toUpperCase()}</Label>
                    <XKnob x={x} y={y} r={6.6} aria={`Channel ${c + 1} ${b.label}`} value={toPos(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
                      format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
                      {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max)) } : na)} />
                  </g>
                );
              })}
              <Dead x={x} y={160} r={10.6} aria={`Channel ${c + 1} X:FX dry / wet`} why="X:FX external effects send / return loop (external hardware)" />
              <Label x={x - 8.9} y={171.6} size={2.6} fill={INK} weight={700}>DRY</Label><Label x={x + 8.1} y={171.6} size={2.6} fill={INK} weight={700}>WET</Label>
              <Label x={x} y={178.4} size={2.6} fill={INK} weight={700}>OFF</Label>
              <Label x={x - 11.6} y={183.8} size={2.6} fill={INK} weight={700}>X</Label><Label x={x + 11} y={183.8} size={2.6} fill={INK} weight={700}>Y</Label>
              <g dangerouslySetInnerHTML={{ __html: tri(x - 7.6, 182.8, -1) + tri(x + 7.6, 182.8, 1) }} />
              <Slide x={x} y={182.8} names={["X", "OFF", "Y"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
                onPick={live ? (val) => set("xf_assign", c, val) : undefined} title={live ? "Crossfader assign: X · OFF · Y" : NA("channel not in use")} />
              <Label x={x} y={190.2} size={2.6} fill={INK} weight={700}>XFADE</Label>
              <XKey cx={x} cy={KEYY[0]} label="FILTER" tone="filter" lit={fa} aria={`Channel ${c + 1} filter`}
                {...(live ? { onClick: () => { set("filter_assign", c, fa ? 0 : 1); if (!fa && !mask) set("filter_mode", 0, types); } } : na)} />
              <XKey cx={x} cy={KEYY[1]} label="CUE" tone="cue" lit={cue} aria={`Channel ${c + 1} cue`} {...(live ? { onClick: () => set("cue", c, cue ? 0 : 1) } : na)} />
              {meterScale(x - 13.9, 241.7 + 8 * 7.47)}
              <XMeter x={x - 8.2} y={241.7 + 8 * 7.47} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
              <SFader x={x + 10.4} y={244.6} w={1.6} h={43.7} ticks={10} tickSide="none" aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={20} caph={9}
                capFill="url(#x43-fcap)" capLine="#e9eaea" slotFill="#060607"
                format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
            </g>
          );
        })}

        {/* MIX meters, master, booth */}
        <Label x={RX} y={28.6} size={2.4} fill={INK} weight={700}>L – MIX – R</Label>
        {meterScale(RX, 33.1 + 8 * 7.45)}
        <XMeter x={275.7} y={33.1 + 8 * 7.45} peak={meterL} label={anyCue ? "Mix meter left: cue level" : "Mix meter left: mix level"} />
        <XMeter x={288.7} y={33.1 + 8 * 7.45} peak={meterR} label={anyCue && !split ? "Mix meter right: cue level" : "Mix meter right: mix level"} />
        <Label x={RX} y={100.6} size={2.2} fill={INK} weight={700}>CUE – SPLIT – PRG</Label>
        <XKnob x={RX} y={115.7} r={5.1} aria="Master level" value={toPos(v("master_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} onChange={(p) => set("master_db", 0, toDb(p, -60, 6, 0.75))} />
        <Label x={RX} y={128} size={2.6} fill={INK} weight={700}>MASTER</Label>
        <XKnob x={RX} y={141.3} r={5.1} aria="Booth level" value={toPos(v("booth_db", 0, 0), -60, 6, 0.75)} min={0} max={1} def={0.75}
          format={(p) => dbFmt(toDb(p, -60, 6, 0.75))} title={`Booth output: interface outputs 5/6 — ${dbFmt(v("booth_db", 0, 0))}`}
          onChange={(p) => set("booth_db", 0, toDb(p, -60, 6, 0.75))} />
        <Label x={RX} y={153.7} size={2.6} fill={INK} weight={700}>BOOTH</Label>

        {/* VCF filter */}
        <g role="group" aria-label="Filter">
          <Label x={RX} y={167.2} size={2.6} fill={INK} weight={700}>RESONANCE</Label>
          <XKnob x={RX} y={178.1} r={6.6} aria="Filter resonance" value={v("filter_res", 0, 0.5)} min={0} max={1} def={0.5}
            format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("filter_res", 0, y)} />
          <Label x={RX - 6.9} y={191.2} size={2.4} fill={INK} weight={700}>MILD</Label><Label x={RX + 6.7} y={191.2} size={2.4} fill={INK} weight={700}>WILD</Label>
          <XKey cx={RX} cy={202.1} label="X:FX" tone="xfx" aria="X:FX return to filter" disabled title={NA("X:FX external effects send / return loop (external hardware)")} />
          {([[4, "HPF", 224.0], [2, "BPF", 246.0], [1, "LPF", 267.7]] as const).map(([m, l, y]) => (
            <g key={l}>
              <XKey cx={RX} cy={y} label="" tone="type" lit={(types & m) !== 0} aria={`Filter ${l}`} onClick={() => pick(m)}
                title="Filter types can be combined (HPF + LPF = notch)" />
              <Label x={RX} y={y - 0.3} size={2.7} fill="#16181b" weight={800}>{l}</Label>
              <path d={m === 4 ? `M${RX - 2.2} ${y + 3.2}l1.1-2.3h3.3` : m === 2 ? `M${RX - 2.6} ${y + 3.2}h1.5q.6-2.5 1.1-2.5t1.1 2.5h1.5` : `M${RX - 2.2} ${y + 0.9}h3.3l1.1 2.3`}
                fill="none" stroke="#16181b" strokeWidth={0.35} style={{ pointerEvents: "none" }} />
            </g>
          ))}
          <Label x={274.2} y={285.5} size={2.6} fill={INK} weight={700}>FREQ</Label>
          <XKnob x={RX} y={301.1} r={5.6} aria="Filter frequency" value={Math.log10(v("filter_cutoff", 0, 1000))}
            min={Math.log10(20)} max={Math.log10(20000)} def={3} format={(y) => hzFmt(10 ** y)} onChange={(y) => set("filter_cutoff", 0, 10 ** y)} />
          <Label x={275.4} y={312.2} size={2.3} fill={INK} weight={700}>20Hz</Label><Label x={291} y={315.2} size={2.3} fill={INK} weight={700}>20kHz</Label>
        </g>

        {/* crossfader and curve */}
        <Label x={116.5} y={337.6} size={5.2} weight={800} fill={INK}>X</Label>
        <SFader x={131} y={334.1} w={46.8} h={1.5} horizontal capw={6} caph={21} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
          capFill="url(#x43-xcap)" capLine="#eef0f0" slotFill="#050506"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `X ${Math.round(-y * 100)}%` : `Y ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />
        <Label x={192.3} y={337.6} size={5.2} weight={800} fill={INK}>Y</Label>
        <Slide x={RX} y={328.3} w={11} h={4.2} names={["dipped", "dipless", "fast cut"]} values={xfVals} value={v("xf_curve", 0, 0)} aria="Crossfader curve"
          onPick={(y) => set("xf_curve", 0, y)} title="Crossfader curve: dipped · dipless · fast cut" />
        <Label x={RX} y={336} size={2.9} fill={INK} weight={800}>XFADER</Label>
      </g>
    </Unit>
  );
}
