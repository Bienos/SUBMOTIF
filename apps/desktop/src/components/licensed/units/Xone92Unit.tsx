// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (320 × 358 mm) replica of the four-channel
// analogue club mixer's top panel, measured from a top-down product photo and the user guide: MIC/RTN strip on a black
// inlay (left), FILTER 1 column (LFO, TAP, RES, HPF/BPF/LPF, FREQ, FILTER ON), channels 1–4 (AUX 1/2, PH/LN, LEVEL,
// HI / HM / LM / LO, FILTER and XFADE toggles, CUE, 9-LED meter, 60 mm fader), FILTER 2 column, and the master /
// booth / monitor section on a black inlay (right); crossfader with XFADER CURVE knob and CH CURVE switch at the
// bottom. Engine EQ profile 3 follows the guide's EQ figures. Wired: channels, both VCF filters (incl. VCF→XFADE), crossfader
// and curves, MIX 1, BOOTH level/mono/MUTE, MONITOR (CUE/ADD MIX, LEVEL, POST EQ, SPLIT CUE) and the meters. Drawn but
// disabled, every remaining reason being hardware: MIC/RTN 1–2 strips, channel AUX 1/2 sends and AUX monitor switches
// (external send hardware), PH/LN input select, MIDI TEMPO ADJ / START-STOP (MIDI clock out), MIX 2 (second master output).
// No manufacturer logos or wordmarks are reproduced; the model name is plain text.
import { ComponentProps, useEffect, useRef, useState } from "react";
import { Label, SFader, SKnob, SPush, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt, hzFmt } from "./common";

const W = 320, H = 358;
const CHX = [109, 144, 179, 214];          // channel EQ / toggle axis (mm)
const MX = [22.5, 46];                     // MIC/RTN columns
const FX = [73.5, 247.7];                  // filter columns (button axis)
const INK = "#eceeef", DIM = "#c9ccce";
const FONT = "'Arial Narrow','Roboto Condensed','DIN Condensed',Inter,'Helvetica Neue',Arial,sans-serif";
const LS = 2.9;                            // small legend size (mm)

// ---------- static panel artwork (mm) ----------
const pt = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
const f = (n: number) => n.toFixed(2);
/** Scale ticks around a knob (angles clockwise from 12 o'clock). */
const ticks = (x: number, y: number, r0: number, r1: number, n = 11, a0 = -150, a1 = 150, w = 0.5) =>
  Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); const [x0, y0] = pt(x, y, r0, a), [x1, y1] = pt(x, y, r1, a);
    return `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="#e6e8e9" stroke-width="${w}" stroke-linecap="round"/>`; }).join("");
/** The dashed white scale arc printed round the EQ knobs. */
const dashRing = (x: number, y: number, r: number, w = 1.15) => { const [x0, y0] = pt(x, y, r, -150), [x1, y1] = pt(x, y, r, 150);
  return `<path d="M${f(x0)} ${f(y0)}A${r} ${r} 0 1 1 ${f(x1)} ${f(y1)}" fill="none" stroke="#e4e6e7" stroke-width="${w}" stroke-dasharray="1.55 .95"/>`; };
/** FREQ scale: white dots growing clockwise. */
const freqDots = (x: number, y: number, r: number) => Array.from({ length: 7 }, (_, i) => { const [a, b] = pt(x, y, r + 0.4 * i, -140 + i * 45);
  return `<circle cx="${f(a)}" cy="${f(b)}" r="${f(0.55 + i * 0.2)}" fill="#f1f2f2"/>`; }).join("");
const vline = (x: number, y0: number, y1: number, w = 0.85, c = "#9a9ea1") => `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const frame = (d: string) => `<path d="${d}" fill="none" stroke="#b9bdc0" stroke-width=".75" stroke-linecap="round" stroke-linejoin="round"/>`;
const screw = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.9" fill="#1b1f22" stroke="#3b4146" stroke-width=".4"/><circle cx="${x}" cy="${y}" r=".9" fill="#101214"/>`;
const midi = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.7" fill="none" stroke="#d9dbdc" stroke-width=".4"/><path d="M${x - 0.9} ${y - 0.5}h1.8l-.9 1.3z" fill="#d9dbdc"/>`;
const slotEnds = (x: number, y0: number, y1: number) => [y0, y1].map((y) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#0b0c0d" stroke="#3a3f43" stroke-width=".5"/>`).join("");

const BG = `<defs>
<linearGradient id="x92-pan" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#292e32"/><stop offset=".07" stop-color="#31373d"/><stop offset=".2" stop-color="#383f46"/><stop offset=".3" stop-color="#393f44"/><stop offset=".44" stop-color="#2c3135"/><stop offset=".86" stop-color="#2a2f32"/><stop offset="1" stop-color="#2b3236"/></linearGradient>
<linearGradient id="x92-lip" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2d3439"/><stop offset="1" stop-color="#44525b"/></linearGradient>
<linearGradient id="x92-ink" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#121214"/><stop offset="1" stop-color="#0e0e10"/></linearGradient>
<radialGradient id="x92-top" cx="42%" cy="32%" r="72%"><stop stop-color="#3a3d41"/><stop offset=".55" stop-color="#1c1d20"/><stop offset="1" stop-color="#111214"/></radialGradient>
<radialGradient id="x92-btn" cx="46%" cy="38%" r="70%"><stop stop-color="#2d2f32"/><stop offset=".7" stop-color="#151618"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient>
<linearGradient id="x92-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e3033"/><stop offset=".5" stop-color="#111214"/><stop offset="1" stop-color="#050506"/></linearGradient>
<linearGradient id="x92-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#08090a"/><stop offset=".5" stop-color="#26282b"/><stop offset="1" stop-color="#08090a"/></linearGradient>
<radialGradient id="x92-nut" cx="40%" cy="35%" r="70%"><stop stop-color="#fbfbfb"/><stop offset="1" stop-color="#a3a6a9"/></radialGradient>
</defs>
<rect x="0" y="0" width="${W}" height="${H}" rx="3" fill="url(#x92-pan)" stroke="#121517" stroke-width=".8"/>
<rect x=".4" y="350.6" width="${W - 0.8}" height="7" rx="2" fill="url(#x92-lip)"/>
<rect x="10" y="10" width="48" height="338.5" rx="2.6" fill="url(#x92-ink)" stroke="#060607" stroke-width=".6"/>
<rect x="271" y="12" width="41" height="336.5" rx="2.6" fill="url(#x92-ink)" stroke="#060607" stroke-width=".6"/>
${[[60, 6.5], [6, 60.5], [6.4, 313.5], [60.8, 352.3], [260.5, 5.6], [315.5, 60.5], [315.5, 298], [260.5, 352.3]].map(([x, y]) => screw(x, y)).join("")}
${[126.6, 196.6].map((x) => vline(x, 13, 61) + vline(x, 65, 188) + vline(x, 211, 240)).join("")}${vline(161.6, 13, 61) + vline(161.6, 65, 240)}
${frame(`M63.3 70.6V69.6q0-2 2-2H91.2q2 0 2 2V189q0 2-2 2H88.4`) + frame(`M88.4 205.4H91.2q2 0 2 2V316.6q0 2-2 2H86.6`)}
${frame(`M266.5 70.6V69.6q0-2-2-2H236.5q-2 0-2 2V189q0 2 2 2H239.3`) + frame(`M239.3 205.4H236.5q-2 0-2 2V316.6q0 2 2 2H241.1`)}
${CHX.map((x) => `${ticks(x + 3, 22, 6.9, 8.2)}${ticks(x + 3, 49, 6.9, 8.2)}${ticks(x + 3, 86.5, 7.1, 8.4)}${[105.5, 128.5, 151.3, 174].map((y) => dashRing(x, y, 9.8, 1.25)).join("")}
<path d="M${x - 7.6} 19V35.6H${x - 3.2}M${x - 7.6} 46V62.4H${x - 3.2}" fill="none" stroke="#c9cccd" stroke-width=".45"/>
<line x1="${x + 9}" y1="240.5" x2="${x + 9}" y2="313" stroke="#5c5947" stroke-width="1.7"/>${slotEnds(x + 9, 238.6, 315.6)}`).join("")}
${MX.map((x) => `${ticks(x + 0.5, 21.5, 6.5, 7.6)}${ticks(x + 0.5, 48, 6.5, 7.6)}${ticks(x + 0.5, 86.5, 6.5, 7.6)}${[104.7, 124, 142.7, 162.4].map((y) => dashRing(x + 1, y, 7.7, 1)).join("")}
<path d="M${x - 8} 18.6V34.8H${x - 5}M${x - 8} 45.2V61H${x - 5}" fill="none" stroke="#c9cccd" stroke-width=".45"/>
<line x1="${x + 1}" y1="241" x2="${x + 1}" y2="307" stroke="#2a2a2c" stroke-width="1.6"/>`).join("")}
${FX.map((x) => `${ticks(x + 3, 87, 7.9, 9.3)}${ticks(x + 3.5, 173.5, 7.9, 9.3)}${freqDots(x + 4.3, 309.7, 9.8)}`).join("")}
${ticks(252, 23.5, 6.9, 8.2)}${ticks(93, 335, 6.6, 7.8, 3, -135, 135)}
${[103.4, 127, 164, 252, 277.7].map((y) => ticks(289.3, y, 7.4, 8.6)).join("")}
${frame("M304.5 97.5H306.2q1.5 0 1.5 1.5V131.5q0 1.5-1.5 1.5H304.5") + frame("M304.5 143.5H306.2q1.5 0 1.5 1.5V181q0 1.5-1.5 1.5H304.5") + frame("M299.6 193.5H306.2q1.5 0 1.5 1.5V298q0 1.5-1.5 1.5H304.5")}
${frame("M296 310.5H306.2q1.5 0 1.5 1.5V325q0 1.5-1.5 1.5H288")}
<g transform="translate(288 306.5)"><path d="M5.3 0L2.65 4.6H-2.65L-5.3 0L-2.65-4.6H2.65Z" fill="url(#x92-nut)" stroke="#6c7073" stroke-width=".4"/><circle r="2.7" fill="#050505" stroke="#2c2d2f" stroke-width=".5"/></g>
<circle cx="283" cy="326.6" r="2.3" fill="#060606" stroke="#e3e5e6" stroke-width=".9"/>
<path d="M297.6 319.8v-2.2a2.9 2.9 0 0 1 5.8 0v2.2" fill="none" stroke="#e3e5e6" stroke-width=".6"/><rect x="296.8" y="318.2" width="1.6" height="2.8" rx=".5" fill="#e3e5e6"/><rect x="302.6" y="318.2" width="1.6" height="2.8" rx=".5" fill="#e3e5e6"/>
<rect x="122.4" y="327.8" width="97" height="21.4" rx="1.2" fill="#22292c" stroke="#3b4145" stroke-width=".5"/>
${[117, 127.7, 192.7, 204.5].map((x) => `<circle cx="${x}" cy="341.5" r="2.2" fill="#141618" stroke="#4a4f53" stroke-width=".6"/>`).join("")}
${midi(259.2, 14.5)}${midi(259.2, 43)}${midi(259.2, 136.2)}${midi(207.7, 328.6)}
<style>@keyframes x92-flash{0%{opacity:1}50%{opacity:0}100%{opacity:0}}</style>`;

// ---------- live helpers ----------
type KP = ComponentProps<typeof SKnob>;
/** Black knurled knob with a white pointer line; `r` = outer body radius. */
function XKnob(p: KP & { r: number }) {
  return (
    <>
      <SKnob skirt="#0a0a0b" ring="#000" tick="none" face="url(#x92-top)" capFill="url(#x92-top)" capScale={1.33} pointer="#f3f4f4" {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.865} fill="none" stroke="#25272a" strokeWidth={p.r * 0.2} strokeDasharray=".42 .42"
        opacity={p.disabled || !p.onChange ? 0.55 : 1} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Centre-detented pots as printed (min / unity at 12 o'clock / max): knob position 0…1 ↔ dB, piecewise linear. */
const toDb = (p: number, lo: number, hi: number) => (p < 0.5 ? lo * (1 - p / 0.5) : hi * ((p - 0.5) / 0.5));
const toPos = (db: number, lo: number, hi: number) => (db <= lo ? 0 : db < 0 ? 0.5 * (1 - db / lo) : 0.5 + 0.5 * Math.min(1, db / hi));
const Dead = ({ x, y, r, why, aria }: { x: number; y: number; r: number; why: string; aria: string }) =>
  <XKnob x={x} y={y} r={r} aria={aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(why)} />;

/** Round key with a light-pipe ring (`glow` when lit). */
function XKey({ cx, cy, r, lit, glow = "#ff3b30", ring = "#55595c", ...rest }: { cx: number; cy: number; r: number; lit?: boolean; glow?: string; ring?: string; aria: string; onClick?: () => void; onDown?: () => void; onUp?: () => void; disabled?: boolean; title?: string }) {
  return <SPush cx={cx} cy={cy} r={r} label="" lit={lit} color="url(#x92-btn)" fill="url(#x92-btn)" ring={lit ? glow : ring} ringWidth={lit ? Math.max(1, r * 0.2) : r > 4 ? 1 : 0.6} {...rest} />;
}
const Led = ({ x, y, on, c = "#ff3b30", r = 0.95 }: { x: number; y: number; on: boolean; c?: string; r?: number }) =>
  <circle cx={x} cy={y} r={r} fill={on ? c : "#3a2324"} stroke="#000" strokeWidth={0.25} style={on ? { filter: `drop-shadow(0 0 1.2px ${c})` } : undefined} />;

/** Three-position bat toggle (left / centre / right, or up / centre / down). */
function Toggle3({ x, y, vertical, dark, names, values, value, onPick, aria, title }: { x: number; y: number; vertical?: boolean; dark?: boolean; names: string[]; values: number[]; value: number; onPick?: (v: number) => void; aria: string; title?: string }) {
  const k = Math.max(0, values.indexOf(value)), live = !!onPick;
  const off = (k - 1) * 1.15, z = dark ? 1.6 : 1;  // dark = the black rotary-style CH CURVE switch
  return (
    <g role="radiogroup" aria-label={aria} className={live ? "" : "dead"}>
      {title && <title>{title}</title>}
      {dark ? <>
        <circle cx={x} cy={y} r={4.4} fill="url(#x92-btn)" stroke="#4a4e52" strokeWidth={0.5} />
        <path d={`M${x} ${y}l${f(3.4 * Math.sin(((k - 1) * 45 * Math.PI) / 180))} ${f(-3.4 * Math.cos(((k - 1) * 45 * Math.PI) / 180))}`} stroke="#f3f4f4" strokeWidth={1.1} strokeLinecap="round" />
      </> : <>
        <circle cx={x} cy={y} r={2.6} fill="#8d987f" stroke="#cdd5c3" strokeWidth={0.45} />
        <circle cx={x} cy={y} r={1.6} fill="#2c3127" />
        <circle cx={x + (vertical ? 0 : off)} cy={y + (vertical ? off : 0)} r={1.25} fill="#e9eee0" stroke="#59604f" strokeWidth={0.3} />
      </>}
      {names.map((nm, i) => (
        <rect key={i} x={vertical ? x - 3.2 * z : x - 5.4 * z + i * 3.6 * z} y={vertical ? y - 5.4 * z + i * 3.6 * z : y - 3.2 * z} width={(vertical ? 6.4 : 3.6) * z} height={(vertical ? 3.6 : 6.4) * z} fill="transparent"
          role="radio" aria-label={`${aria}: ${nm}`} aria-checked={i === k} aria-disabled={!live} tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }}
          onClick={live ? () => onPick!(values[i]) : undefined}
          onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(values[i]); } } : undefined} />
      ))}
    </g>
  );
}

/** 9-LED dot meter as printed (+10 red, +6/+3/0 blue, −3…−20 green); 0 = −12 dBFS, +10 = −2 dBFS (12 dB headroom). */
const MDB = [-32, -27, -22, -18, -15, -12, -9, -6, -2], MLAB = ["-20", "-15", "-10", "-6", "-3", "0", "+3", "+6", "+10"];
function XMeter({ x, y, peak, label }: { x: number; y: number; peak: number; label: string }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {MDB.map((t, i) => {
        const on = db >= t, [c, o] = i === 8 ? ["#ff3b30", "#4a2629"] : i >= 5 ? ["#6fb4ff", "#55595e"] : ["#46f06a", "#1f3a22"];
        return <circle key={i} cx={x} cy={y - i * 5.06} r={1.15} fill={on ? c : o} stroke="#000" strokeWidth={0.2} />;
      })}
    </g>
  );
}
const meterScale = (x: number, y: number) => MLAB.map((l, i) => <Label key={i} x={x} y={y - i * 5.06 + 0.9} size={2.4} fill={DIM} anchor="end" weight={600}>{l}</Label>);

export function Xone92Unit({ n, v, set, t, profile }: MixerProps) {
  const [link, setLink] = useState(false);
  const taps = useRef<number[][]>([[], []]);
  const [sel, setSel] = useState([1, 1]);  // filter types kept while FILTER ON is off (LPF at power-up, as the guide)
  const [x2, setX2] = useState([false, false]);
  const tap = (fi: number) => {  // TAP tempo: LFO period from the last two presses
    const now = performance.now(), a = taps.current[fi];
    a.push(now); if (a.length > 2) a.shift();
    if (a.length === 2 && a[1] - a[0] > 50 && a[1] - a[0] < 10000) { set("filter_lfo_hz", fi, (1000 / (a[1] - a[0])) * (x2[fi] ? 2 : 1)); setTapped((b) => b.map((y, i) => (i === fi ? true : y))); }
  };
  const freq = (fi: number, hz: number) => { set("filter_cutoff", fi, hz); if (link && fi === 0) set("filter_cutoff", 1, hz); };
  const cueOn = (c: number) => v("cue", c, 0) > 0.5;
  const anyCue = [0, 1, 2, 3].some(cueOn);
  // LFO ON and DEPTH are separate controls on the unit: the engine depth is DEPTH while ON, 0 while OFF.
  const [lfoOn, setLfoOn] = useState(() => [0, 1].map((fi) => v("filter_lfo_depth", fi, 0) > 0));
  const [depth, setDepth] = useState(() => [0, 1].map((fi) => v("filter_lfo_depth", fi, 0) || 0.5));
  const [tapped, setTapped] = useState([false, false]);   // TAP light-pipe flashes once a tempo has been tapped
  const [vcfXf, setVcfXf] = useState([false, false]);    // VCF TO XFADE: crossfader sweeps the filter instead of FREQ
  const upd = <T,>(set1: (f: (a: T[]) => T[]) => void, fi: number, x: T) => set1((a) => a.map((b, i) => (i === fi ? x : b)));
  const xfHz = (pos: number) => 10 ** (Math.log10(20) + ((pos + 1) / 2) * 3);  // X end = 20 Hz … Y end = 20 kHz
  // Headphones: with no CUE active the guide's headphones hear the main mix; with a CUE active CUE/ADD MIX blends
  // the mix into the cue. The engine's cue_mix is driven from the knob only while a cue is active.
  const [addMix, setAddMix] = useState(() => (anyCue ? v("cue_mix", 0, 0) : 0));
  // SPLIT CUE overrides the knob (user guide): while split is on and a cue is active the engine mix is held at 0 (pure cue
  // bus: the engine puts the cue mono on the left and the programme mono on the right); the knob position is kept.
  const split = v("output_mode", 0, 0) === 3;
  useEffect(() => { set("cue_mix", 0, anyCue ? (split ? 0 : addMix) : 1); }, [anyCue, addMix, split]);  // eslint-disable-line react-hooks/exhaustive-deps
  // Booth MUTE keeps the BOOTH level and sets booth_db to −60 (true silence in the engine) while lit.
  const [boothMute, setBoothMute] = useState(false);
  const [boothLvl, setBoothLvl] = useState(() => v("booth_db", 0, 0));
  // CUE keys: a new cue cancels the previous one; keys pressed together (one held while pressing another) add up.
  const held = useRef(new Set<number>());
  const cueDown = (c: number) => {
    const others = [...held.current].some((h) => h !== c);
    held.current.add(c);
    if (others) set("cue", c, 1);
    else if (cueOn(c)) set("cue", c, 0);
    else for (let k = 0; k < 4; k++) if (k === c || cueOn(k)) set("cue", k, k === c ? 1 : 0);
  };

  const filter = (fi: number) => {
    const x = FX[fi], mask = v("filter_mode", fi, 0), on = lfoOn[fi], hz = v("filter_lfo_hz", fi, 1);
    const freqBy = vcfXf[fi] ? "Controlled by the crossfader (VCF TO XFADE)" : link && fi === 1 ? "Linked to FILTER 1 (LINK 2-1)" : null;
    const types = mask || sel[fi];
    const keep = (m: number) => setSel((a) => a.map((b, i) => (i === fi ? m : b)));
    const pick = (m: number) => {
      const nm = (types ^ m) || m;  // combinable: HPF+LPF = notch, all three = all-pass
      keep(nm);
      if (mask) set("filter_mode", fi, nm);  // while FILTER ON is off only the selection changes
    };
    return (
      <g key={fi} role="group" aria-label={`Filter ${fi + 1}`}>
        <Label x={x + 3} y={75.2} size={4.3} weight={800} fill={INK}>LFO</Label>
        <XKnob x={x + 3} y={87} r={7} aria={`LFO ${fi + 1} depth`} value={depth[fi]} min={0} max={1} def={0.5} format={(y) => `${Math.round(y * 100)}%${on ? "" : " (LFO off)"}`}
          onChange={(y) => { upd(setDepth, fi, y); if (on) set("filter_lfo_depth", fi, y); }} />
        <Label x={x - 3.5} y={99.2} size={2.5} fill={DIM} weight={600}>MIN</Label><Label x={x + 9.5} y={99.2} size={2.5} fill={DIM} weight={600}>MAX</Label>
        <XKey cx={x + 0.5} cy={109} r={3} aria={`LFO ${fi + 1} on`} lit={on} onClick={() => { upd(setLfoOn, fi, !on); set("filter_lfo_depth", fi, on ? 0 : depth[fi]); }} />
        <Led x={x - 5.5} y={109} on={on} />
        <Label x={x + 5.5} y={108} size={LS - 0.4} fill={INK} anchor="start" weight={700}>LFO</Label><Label x={x + 5.5} y={111.1} size={LS - 0.4} fill={INK} anchor="start" weight={700}>ON</Label>
        <XKey cx={x + 1} cy={127.5} r={3} aria={`LFO ${fi + 1} double`} lit={x2[fi]}
          onClick={() => { const r = v("filter_lfo_hz", fi, 1); set("filter_lfo_hz", fi, x2[fi] ? r / 2 : r * 2); setX2((a) => a.map((b, i) => (i === fi ? !b : b))); }} />
        <Led x={x - 5} y={128.6} on={x2[fi]} r={0.8} />
        <Label x={x + 6} y={126.6} size={LS - 0.4} fill={INK} anchor="start" weight={700}>X2</Label><Label x={x + 6} y={129.7} size={LS - 0.4} fill={INK} anchor="start" weight={700}>TEMPO</Label>
        <XKey cx={x} cy={141.5} r={7.3} aria={`LFO ${fi + 1} tap tempo`} ring="#8c2a2c" onClick={() => tap(fi)} title={`Tap twice to set the LFO speed (LFO ${hz.toFixed(2)} Hz)`} />
        {tapped[fi] && <circle key={hz} cx={x} cy={141.5} r={7.3} fill="none" stroke="#ff2d2a" strokeWidth={1.5} data-flash-hz={hz.toFixed(3)}
          style={{ pointerEvents: "none", filter: "drop-shadow(0 0 1.4px #ff2d2a)", animation: `x92-flash ${(1 / Math.max(0.01, hz)).toFixed(3)}s steps(1, end) infinite` }} />}
        <Label x={x + 9.2} y={150.4} size={LS} fill={INK} anchor="start" weight={700}>TAP</Label>
        <Label x={x - 3} y={165} size={LS} fill={INK} weight={700}>RES</Label>
        <XKnob x={x + 3.5} y={173.5} r={7} aria={`Filter ${fi + 1} resonance`} value={v("filter_res", fi, 0.5)} min={0} max={1} def={0.5}
          format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("filter_res", fi, y)} />
        <Label x={x - 3} y={185.4} size={2.5} fill={DIM} weight={600}>MILD</Label><Label x={x + 10} y={185.4} size={2.5} fill={DIM} weight={600}>WILD</Label>
        <Label x={x + 3} y={204.6} size={4.3} weight={800} fill={INK}>FILTER {fi + 1}</Label>
        {fi === 1 && <>
          <XKey cx={x} cy={221} r={2.9} aria="Filter link 2-1" lit={link} onClick={() => { setLink((l) => !l); if (!link) set("filter_cutoff", 1, v("filter_cutoff", 0, 1000)); }} />
          <Led x={x - 5.5} y={221} on={link} r={0.8} />
          <Label x={x + 5} y={220} size={2.5} fill={INK} anchor="start" weight={700}>VCF</Label><Label x={x + 5} y={223.1} size={2.5} fill={INK} anchor="start" weight={700}>LINK 2-1</Label>
        </>}
        <XKey cx={x} cy={231.8} r={2.9} aria={`Filter ${fi + 1} to crossfader`} lit={vcfXf[fi]} title="VCF TO XFADE: the crossfader sweeps this filter's frequency (X end low … Y end high)"
          onClick={() => { const nx = !vcfXf[fi]; upd(setVcfXf, fi, nx); if (nx) freq(fi, xfHz(v("xf_pos", 0, 0))); }} />
        <Led x={x - 5.5} y={231.8} on={vcfXf[fi]} r={0.8} />
        <Label x={x + 5} y={230.8} size={2.5} fill={INK} anchor="start" weight={700}>VCF TO</Label><Label x={x + 5} y={233.9} size={2.5} fill={INK} anchor="start" weight={700}>XFADE</Label>
        {([[4, "HPF", 246.8], [2, "BPF", 267], [1, "LPF", 287.3]] as const).map(([m, l, y]) => (
          <g key={l}>
            <XKey cx={x} cy={y} r={7.3} aria={`Filter ${fi + 1} ${l}`} lit={(types & m) !== 0} glow="#ffaa2b" onClick={() => pick(m)} title="Filter types can be combined" />
            <Label x={x + 9.5} y={y - 2.6} size={LS - 0.3} fill={INK} anchor="start" weight={700}>{l}</Label>
            <path d={m === 4 ? `M${x + 9.6} ${y + 2.6}q1.6-3.4 3.2-3.4h1.6` : m === 2 ? `M${x + 9.4} ${y + 2.6}q2.2-4.2 2.6-4.2q.4 0 2.6 4.2` : `M${x + 9.4} ${y - 0.8}h1.6q1.6 0 3.2 3.4`}
              fill="none" stroke={INK} strokeWidth={0.45} style={{ pointerEvents: "none" }} />
          </g>
        ))}
        <Label x={x - 3.5} y={299.4} size={LS} fill={INK} weight={700}>FREQ</Label>
        <XKnob x={x + 4.3} y={309.7} r={7.5} aria={`Filter ${fi + 1} frequency`} value={Math.log10(v("filter_cutoff", fi, 1000))}
          min={Math.log10(20)} max={Math.log10(20000)} def={3} format={(y) => hzFmt(10 ** y)} onChange={(y) => freq(fi, 10 ** y)} {...(freqBy ? { disabled: true, title: freqBy } : {})} />
        <Label x={x} y={325.6} size={LS + 0.1} fill={INK} weight={800}>FILTER ON</Label>
        <XKey cx={x} cy={337.8} r={7.6} aria={`Filter ${fi + 1} on`} lit={mask !== 0} glow="#4f6bff" ring="#3c4a8c" onClick={() => { if (mask) keep(mask); set("filter_mode", fi, mask ? 0 : types); }} />
      </g>
    );
  };

  // MIX / MONITOR meters show the headphone source: main mix, or CUE while a cue is active; SPLIT CUE = cue left,
  // program right, both mono. Telemetry (implemented, not fully verified): "0" is +4 dBu at the MIX 1 outputs and the MIX
  // knobs only set the output level, so the mix reading is the engine master_peak divided by the master gain (master_db +
  // master_att; approximation: reads 0 with MIX 1 fully down, balance / limiter / mono not compensated). The cue reading is
  // the engine headphone-bus peak divided by the headphone level while CUE/ADD MIX is fully at CUE (then the bus is the
  // pure stereo cue bus); with mix added it falls back to the summed peaks of the cued channels (post-EQ pre-fade tap).
  const mgDb = v("master_db", 0, 0), mg = mgDb <= -59.5 ? 0 : 10 ** ((mgDb + Math.min(0, v("master_att", 0, 0))) / 20);
  const cgDb = v("cue_db", 0, 0), cg = cgDb <= -59.5 ? 0 : 10 ** (cgDb / 20);
  const mp = (t?.master_peak ?? [0, 0]).map((x) => (mg > 0 ? x / mg : 0));
  const cueSum = [0, 1, 2, 3].reduce((a, c) => a + (c < n && v("cue", c, 0) > 0.5 ? t?.decks?.[c]?.peak ?? 0 : 0), 0);
  const cp = [0, 1].map((i) => (v("cue_mix", 0, 0) < 0.02 && cg > 0 && t?.cue_peak ? t.cue_peak[i] / cg : cueSum));
  const mon = split ? [Math.max(cp[0], cp[1]), Math.max(mp[0], mp[1])] : anyCue ? [cp[0], cp[1]] : [mp[0], mp[1]];
  const xfIdx = [0, 2, 1];  // XFADER CURVE knob, anticlockwise → clockwise: smooth (dip) · constant · sharp cut
  const xfNames = ["smooth", "constant", "sharp cut"];
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {/* model number (plain text, not the maker's artwork) */}
        <text x={78.5} y={45.5} fontSize={20} fontStyle="italic" fontWeight={500} fill="#eef0f1" textAnchor="middle" letterSpacing={0.6} style={{ pointerEvents: "none", userSelect: "none" }}>92</text>
        <Label x={34} y={341.5} size={6} fill="#e9ebec" weight={600}>XONE:92</Label>

        {/* MIC / RTN inlay — no microphone/return channels in SUBMOTIF */}
        {MX.map((x, i) => (
          <g key={i} role="group" aria-label={`MIC/RTN ${i + 1} (not available)`}>
            <Label x={x - 8} y={15.5} size={2.3} fill={DIM} weight={700}>AUX</Label><Label x={x - 8} y={44.4} size={2.3} fill={DIM} weight={700}>AUX</Label>
            <Dead x={x + 0.5} y={21.5} r={5.8} aria={`MIC/RTN ${i + 1} aux 1`} why="microphone / return inputs" />
            <XKey cx={x - 2} cy={35.8} r={2.4} aria={`MIC/RTN ${i + 1} aux 1 pre`} disabled title={NA("microphone / return inputs")} />
            <Label x={x + 3} y={36.8} size={2.3} fill={DIM} anchor="start" weight={700}>PRE</Label>
            <Dead x={x + 0.5} y={48} r={5.8} aria={`MIC/RTN ${i + 1} aux 2`} why="microphone / return inputs" />
            <XKey cx={x - 2} cy={62} r={2.4} aria={`MIC/RTN ${i + 1} aux 2 pre`} disabled title={NA("microphone / return inputs")} />
            <Label x={x + 3} y={63} size={2.3} fill={DIM} anchor="start" weight={700}>PRE</Label>
            <XKey cx={x - 0.5} cy={73.6} r={2.7} aria={`MIC/RTN ${i + 1} input select`} disabled title={NA("microphone / return inputs")} />
            <Led x={x - 6.6} y={73.6} on={false} />
            <Label x={x + 3.6} y={72.6} size={2.3} fill={DIM} anchor="start" weight={700}>MIC</Label><Label x={x + 3.6} y={75.7} size={2.3} fill={DIM} anchor="start" weight={700}>RTN</Label>
            <Label x={x - 7.6} y={79.4} size={2.3} fill={DIM} weight={700}>LEVEL</Label>
            <Dead x={x + 0.5} y={86.5} r={5.8} aria={`MIC/RTN ${i + 1} level`} why="microphone / return inputs" />
            {["HI", "HM", "LM", "LO"].map((l, k) => {
              const y = [104.7, 124, 142.7, 162.4][k];
              return <g key={l}><Label x={x - 7} y={y - 6.4} size={2.4} fill={DIM} weight={700}>{l}</Label>
                <Dead x={x + 1} y={y} r={6} aria={`MIC/RTN ${i + 1} ${l}`} why="microphone / return inputs" /></g>;
            })}
            <XKey cx={x - 1} cy={180} r={2.8} aria={`MIC/RTN ${i + 1} cue`} disabled title={NA("microphone / return inputs")} />
            <Led x={x - 7} y={180} on={false} />
            <Label x={x + 3.2} y={181} size={2.5} fill={DIM} anchor="start" weight={700}>CUE</Label>
            <Label x={x - 4.5} y={198.6} size={2.3} fill={DIM} weight={700}>DUCK</Label>
            <Toggle3 x={x - 4.5} y={204} vertical names={["DUCK", "OFF", "ON"]} values={[2, 0, 1]} value={0} aria={`MIC/RTN ${i + 1} duck / on`} title={NA("microphone / return inputs")} />
            <Label x={x + 0.4} y={205} size={2.3} fill={DIM} anchor="start" weight={700}>OFF</Label>
            <Label x={x - 4.5} y={211.6} size={2.3} fill={DIM} weight={700}>ON</Label>
            <Led x={x - 7} y={221.6} on={false} c="#46f06a" r={0.8} />
            <Label x={x - 4.6} y={221} size={2.1} fill={DIM} anchor="start" weight={700}>ON</Label><Label x={x - 4.6} y={223.8} size={2.1} fill={DIM} anchor="start" weight={700}>PK!</Label>
            <g><title>{NA("microphone / return inputs")}</title>
              <SFader x={x + 0.2} y={244} w={1.6} h={60} ticks={10} aria={`MIC/RTN ${i + 1} fader`} value={0} min={0} max={1} def={0} capw={13} caph={8.5}
                capFill="url(#x92-fcap)" capLine="#f1f2f2" slotFill="#2a2a2c" tick="#cfd1d2" /></g>
          </g>
        ))}
        <Label x={22.5} y={234} size={5} fill={INK} weight={800}>1</Label>
        <Label x={34.3} y={233.4} size={2.7} fill={INK} weight={700}>MIC / RTN</Label>
        <Label x={46} y={234} size={5} fill={INK} weight={800}>2</Label>

        {/* channels 1–4 */}
        {CHX.map((x, c) => {
          const live = c < n, fa = v("filter_assign", c, 0), cue = v("cue", c, 0) > 0.5;
          const na = { disabled: true, title: NA("channel not in use") };
          return (
            <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
              {[0, 1].map((k) => (
                <g key={k}>
                  <Label x={x - 7.6} y={[15.8, 42.6][k]} size={2.3} fill={DIM} weight={700}>AUX</Label>
                  <Label x={x - 7.6} y={[18.2, 45][k]} size={2.3} fill={DIM} weight={700}>{k + 1}</Label>
                  <Dead x={x + 3} y={[22, 49][k]} r={6.1} aria={`Channel ${c + 1} aux ${k + 1}`} why="AUX outputs (external send hardware)" />
                  <Label x={x - 2} y={[30.8, 57.8][k]} size={2} fill={DIM}>OFF</Label><Label x={x + 9} y={[30.8, 57.8][k]} size={2} fill={DIM}>+6</Label>
                  <XKey cx={x + 0.5} cy={[36.4, 63][k]} r={2.4} aria={`Channel ${c + 1} aux ${k + 1} pre`} disabled title={NA("AUX outputs (external send hardware)")} />
                  <Label x={x + 5.2} y={[37.4, 64][k]} size={2.3} fill={DIM} anchor="start" weight={700}>PRE</Label>
                </g>
              ))}
              <XKey cx={x + 1} cy={73.5} r={2.7} aria={`Channel ${c + 1} phono / line`} disabled title={NA("phono / line input selector (each channel plays its deck)")} />
              <Led x={x - 5.8} y={73.5} on={false} />
              <Label x={x + 5.5} y={72.5} size={2.3} fill={DIM} anchor="start" weight={700}>PH</Label><Label x={x + 5.5} y={75.6} size={2.3} fill={DIM} anchor="start" weight={700}>LN</Label>
              <Label x={x - 7.4} y={79.6} size={2.3} fill={DIM} weight={700}>LEVEL</Label>
              <XKnob x={x + 3} y={86.5} r={6.3} aria={`Channel ${c + 1} gain`} value={toPos(v("trim", c, 0), -24, 10)} min={0} max={1} def={0.5} format={(p) => (p <= 0.002 ? "−∞" : dbFmt(toDb(p, -24, 10)))}
                {...(live ? { onChange: (p: number) => set("trim", c, toDb(p, -24, 10)) } : na)} />
              {profile.bands.slice(0, 4).map((b, i) => {
                const y = [105.5, 128.5, 151.3, 174][i], lo = b.kill ? -26 : b.min;  // fully anticlockwise on a kill band = kill
                return (
                  <g key={b.control}>
                    <Label x={x - 9.8} y={y - 8.4} size={2.6} fill={INK} weight={700}>{profile.bands.length === 4 ? ["HI", "HM", "LM", "LO"][i] : b.label.toUpperCase()}</Label>
                    <XKnob x={x} y={y} r={7.8} aria={`Channel ${c + 1} ${b.label}`} value={toPos(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
                      format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(toDb(p, lo, b.max)))}
                      {...(live ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : toDb(p, lo, b.max)) } : na)} />
                    <Label x={x - 5} y={y + 12} size={2} fill={DIM}>{b.kill ? "−∞" : `${b.min}`}</Label><Label x={x + 5.2} y={y + 12} size={2} fill={DIM}>+{b.max}</Label>
                  </g>
                );
              })}
              <Label x={x - 6.2} y={193.4} size={2.7} fill={INK} weight={700}>1</Label><Label x={x + 6.2} y={193.4} size={2.7} fill={INK} weight={700}>2</Label>
              <Toggle3 x={x} y={192.4} names={["X", "THRU", "Y"]} values={[1, 0, 2]} value={fa} aria={`Channel ${c + 1} filter assign`}
                onPick={live ? (val) => set("filter_assign", c, val) : undefined} title={live ? "Filter assign: FILTER 1 · OFF · FILTER 2" : NA("channel not in use")} />
              <Label x={x} y={198.3} size={1.9} fill={DIM} weight={700}>OFF</Label>
              <Label x={x - 6.2} y={207.7} size={2.7} fill={INK} weight={700}>X</Label><Label x={x + 6.2} y={207.7} size={2.7} fill={INK} weight={700}>Y</Label>
              <Toggle3 x={x} y={206.7} names={["X", "THRU", "Y"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
                onPick={live ? (val) => set("xf_assign", c, val) : undefined} title={live ? "Crossfader assign: X · OFF · Y" : NA("channel not in use")} />
              <Label x={x} y={212.6} size={1.9} fill={DIM} weight={700}>OFF</Label>
              <XKey cx={x - 1.5} cy={222} r={7.4} aria={`Channel ${c + 1} cue`} lit={cue} glow="#ff3b30" ring="#5f6366"
                {...(live ? { onDown: () => cueDown(c), onUp: () => held.current.delete(c), title: "CUE: a new cue cancels the previous one; press keys together for multiple cues" } : na)} />
              <Label x={x + 7.6} y={230.4} size={2.7} fill={INK} weight={700}>CUE</Label>
              <Label x={x + 0.6} y={238.6} size={5.4} fill={INK} weight={800}>{c + 1}</Label>
              {meterScale(x - 9.4, 284)}
              <XMeter x={x - 6} y={284} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
              <SFader x={x + 8.2} y={245} w={1.6} h={60} ticks={12} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={21} caph={8.6}
                capFill="url(#x92-fcap)" capLine="#f4f5f5" slotFill="#5c5947" tick="#d4d6d7"
                format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
            </g>
          );
        })}
        {[126.6, 196.6].map((x) => <g key={x}><Label x={x} y={193.5} size={2.6} fill={INK} weight={700}>FILTER</Label><Label x={x} y={207.8} size={2.6} fill={INK} weight={700}>XFADE</Label></g>)}

        {/* filters either side of the channels */}
        {filter(0)}
        {filter(1)}

        {/* MIDI clock (tempo / start-stop) — no MIDI clock output in SUBMOTIF */}
        <Label x={248} y={15.6} size={2.5} fill={INK} weight={700}>TEMPO ADJ</Label>
        <Label x={239} y={31.4} size={2.4} fill={DIM} weight={700}>MIDI</Label>
        <Dead x={252} y={23.5} r={6.1} aria="MIDI tempo adjust" why="MIDI clock output" />
        <Label x={248} y={40.6} size={2.6} fill={INK} weight={700}>START/STOP</Label>
        <XKey cx={247.7} cy={50} r={7.3} aria="MIDI start / stop" disabled title={NA("MIDI clock output")} />

        {/* crossfader and curves */}
        {CHX.map((_, c) => <g key={c}>
          <Label x={152.2 + c * 5.3} y={325.6} size={2.2} fill={INK} weight={700}>{c + 1}</Label>
          <circle cx={152.2 + c * 5.3} cy={328.6} r={1} fill={v("xf_assign", c, 0) !== 0 && c < n ? "#46f06a" : "#1f3a22"} stroke="#000" strokeWidth={0.2} />
        </g>)}
        <Label x={109} y={344} size={5.4} weight={800} fill={INK}>X</Label>
        <SFader x={134} y={340.6} w={53} h={1.8} horizontal capw={5.6} caph={19} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
          capFill="url(#x92-xcap)" capLine="#f4f5f5" slotFill="#050607"
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `X ${Math.round(-y * 100)}%` : `Y ${Math.round(y * 100)}%`)} onChange={(y) => { set("xf_pos", 0, y); [0, 1].forEach((fi) => { if (vcfXf[fi] && !(fi === 1 && link)) freq(fi, xfHz(y)); }); }} />
        <Label x={212} y={344} size={5.4} weight={800} fill={INK}>Y</Label>
        <XKnob x={93} y={335} r={5.8} aria="Crossfader curve" value={Math.max(0, xfIdx.indexOf(v("xf_curve", 0, 0)))} min={0} max={2} def={0}
          format={(y) => xfNames[Math.round(y)]} onChange={(y) => set("xf_curve", 0, xfIdx[Math.round(y)])} />
        <Label x={93} y={345.4} size={2.3} fill={INK} weight={700}>XFADER CURVE</Label>
        <Toggle3 x={228.5} y={334.6} dark names={["1", "2", "3"]} values={[0, 1, 2]} value={v("fader_curve", 0, 0)} aria="Channel fader curve"
          onPick={(y) => set("fader_curve", 0, y)} title="Channel fader curve: linear · slow start · fast cut" />
        <Label x={228.5} y={345.4} size={2.3} fill={INK} weight={700}>CH CURVE</Label>

        {/* master / booth / monitor inlay */}
        {meterScale(289.4, 66.5)}
        <XMeter x={280.8} y={66.5} peak={mon[0]} label={split ? "Monitor meter left: cue" : anyCue ? "Monitor meter left: cue" : "Master level"} />
        <XMeter x={293.6} y={66.5} peak={mon[1]} label={split ? "Monitor meter right: program" : anyCue ? "Monitor meter right: cue" : "Master level right"} />
        <Label x={280.8} y={72} size={2.5} fill={INK} weight={700}>L</Label><Label x={293.6} y={72} size={2.5} fill={INK} weight={700}>R</Label>
        <Label x={280.8} y={75.4} size={2.2} fill={DIM} weight={700}>CUE</Label><Label x={293.6} y={75.4} size={2.2} fill={DIM} weight={700}>PRG</Label>
        <Label x={304.2} y={75.4} size={2.2} fill={DIM} weight={700}>SPLIT</Label>
        <XKnob x={289.3} y={103.4} r={6.5} aria="Master level" value={Math.min(0, v("master_db", 0, 0))} min={-60} max={0} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Label x={289.3} y={113.6} size={2.5} fill={INK} weight={700}>MIX 1</Label>
        <Dead x={289.3} y={127} r={6.5} aria="Mix 2 level" why="second master output (MIX 2 hardware)" />
        <Label x={289.3} y={137.2} size={2.5} fill={INK} weight={700}>MIX 2</Label>
        <XKey cx={286.5} cy={146.7} r={2.6} aria="Booth mono" lit={v("booth_mono", 0, 0) > 0.5} title="Booth output: interface outputs 5/6 — MONO sums the booth left and right (headphones unaffected)"
          onClick={() => set("booth_mono", 0, v("booth_mono", 0, 0) > 0.5 ? 0 : 1)} />
        <Label x={291} y={147.7} size={2.4} fill={INK} anchor="start" weight={700}>MONO</Label>
        <XKnob x={289.3} y={164} r={6.5} aria="Booth level" value={boothLvl} min={-60} max={6} def={0} title={`Booth output: interface outputs 5/6 — ${dbFmt(boothLvl)}${boothMute ? " (muted)" : ""}`}
          format={(x) => `${dbFmt(x)}${boothMute ? " (muted)" : ""}`} onChange={(x) => { setBoothLvl(x); if (!boothMute) set("booth_db", 0, x); }} />
        <XKey cx={284.6} cy={181.6} r={2.6} aria="Booth mute" lit={boothMute} title="Booth output: interface outputs 5/6 — MUTE silences the booth (headphones and main outputs unaffected)"
          onClick={() => { set("booth_db", 0, boothMute ? boothLvl : -60); setBoothMute(!boothMute); }} />
        <Led x={279.8} y={181.6} on={boothMute} r={0.8} />
        <Label x={290} y={182.6} size={2.4} fill={INK} anchor="start" weight={700}>MUTE</Label>
        <circle cx={280.8} cy={193.5} r={2.1} fill={anyCue ? "#ff3b30" : "#5a2427"} stroke="#c9cccd" strokeWidth={0.4} style={anyCue ? { filter: "drop-shadow(0 0 1.5px #ff3b30)" } : undefined}>
          <title>Cue active</title>
        </circle>
        <Label x={284.2} y={194.5} size={2.4} fill={INK} anchor="start" weight={700}>CUE ACTIVE</Label>
        <XKey cx={287} cy={203} r={2.6} aria="Post-EQ cue" lit={v("cue_pre_eq", 0, 0) < 0.5} title="POST EQ: up = pre-EQ cue, pressed = post-EQ cue"
          onClick={() => set("cue_pre_eq", 0, v("cue_pre_eq", 0, 0) < 0.5 ? 1 : 0)} />
        <Label x={291.4} y={204} size={2.3} fill={INK} anchor="start" weight={700}>POST EQ</Label>
        <XKey cx={287} cy={213.3} r={2.6} aria="Split cue" lit={split} glow="#ff3b30" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
        <Label x={291.4} y={214.3} size={2.3} fill={INK} anchor="start" weight={700}>SPLIT CUE</Label>
        {[0, 1].map((k) => <g key={k}>
          <XKey cx={287} cy={[224.4, 233.2][k]} r={2.6} aria={`Monitor aux ${k + 1}`} disabled title={NA("AUX mixes (external send hardware)")} />
          <Label x={291.4} y={[225.4, 234.2][k]} size={2.3} fill={INK} anchor="start" weight={700}>AUX {k + 1}</Label>
        </g>)}
        <XKnob x={289.3} y={252} r={6.5} aria="Cue/master mix" value={addMix} min={0} max={1} def={0} title={`CUE/ADD MIX: ${Math.round(addMix * 100)}% mix added while a CUE is active${split ? " (overridden by SPLIT CUE)" : ""}`}
          format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : `${Math.round(x * 100)}%`)} onChange={setAddMix} />
        <Label x={280.4} y={262.6} size={2.3} fill={INK} weight={700}>CUE</Label><Label x={298.6} y={262.6} size={2.3} fill={INK} weight={700}>ADD MIX</Label>
        <XKnob x={289.3} y={277.7} r={6.5} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
        <Label x={289.3} y={288.2} size={2.5} fill={INK} weight={700}>LEVEL</Label>
        {([["MASTER", 115.2], ["BOOTH", 163], ["MONITOR", 246.5]] as const).map(([l, y]) => (
          <text key={l} x={307.7} y={y} fontSize={2.5} fontWeight={700} fill={INK} textAnchor="middle" transform={`rotate(90 307.7 ${y})`} dy={0.9}
            style={{ pointerEvents: "none", userSelect: "none" }} paintOrder="stroke" stroke="#0f0f11" strokeWidth={1.6}>{l}</text>
        ))}
      </g>
    </Unit>
  );
}
