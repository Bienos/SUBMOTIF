// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) analogue club mixer face built from
// the SUBMOTIF Studio01 reference geometry (return channels, dual VCF columns, four channels, master/monitor column)
// and bound by column and label to the engine. Return channels, sends, booth and the second headphone section need
// hardware SUBMOTIF does not have and are disabled with the reason.
import { EqProfile, Telemetry } from "../../../api";
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";
import layout from "../layouts/xone96.json";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);
const COLS: [number, string | number][] = [[31, "R1"], [66, "R2"], [100, "F1"], [137, 0], [172, 1], [207, 2], [242, 3], [274, "F2"], [311, "M"]];
const colOf = (x: number) => COLS.reduce((b, c) => (Math.abs(c[0] - x) < Math.abs(b[0] - x) ? c : b))[1];
const EQ: Record<string, string> = { HI: "eq_hi", "HI MID": "eq_himid", "LO MID": "eq_lomid", LOW: "eq_lo" };
type C = { type: string; x?: number; y?: number; r?: number; w?: number; h?: number; rx?: number; cx?: number; cy?: number; capw?: number; caph?: number; horizontal?: boolean; label?: string; aria?: string; n?: number; stroke?: string };

export function XoneUnit({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const band = (ctl: string) => profile.bands.find((b) => b.control === ctl);
  const ctrls = layout.controls as C[];
  const el = (c: C, i: number) => {
    const xc = c.type === "knob" ? c.x! : (c.x ?? c.cx ?? 0) + (c.w ?? 0) / 2;
    const col = colOf(xc);
    const label = c.label || c.aria || "";
    if (c.type === "knob") {
      const k = { key: i, x: c.x!, y: c.y!, r: Math.min(c.r ?? 11, 8.6), label, labelBelow: 4.6 };
      if (typeof col === "number") {
        if (col >= n) return <SKnob {...k} value={0} min={0} max={1} def={0} disabled title={NA("channel not in use")} />;
        if (label === "GAIN") return <SKnob {...k} aria={`Channel ${col + 1} gain`} value={v("trim", col, 0)} min={-24} max={10} def={0} format={dbFmt} onChange={(x) => set("trim", col, x)} />;
        const ctl = EQ[label], b = ctl ? band(ctl) : undefined;
        if (b) {
          const floor = b.kill ? -26 : b.min;
          return <SKnob {...k} aria={label === "LOW" ? "Low" : `Channel ${col + 1} ${label}`} value={Math.max(v(b.control, col, 0), b.min)} min={b.min} max={b.max} def={0}
            floor={b.kill ? floor : undefined} format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} onChange={(x) => set(b.control, col, b.kill && x <= floor ? -80 : x)} />;
        }
        return <SKnob {...k} value={0.5} min={0} max={1} def={0.5} disabled title={NA(label.startsWith("SEND") ? "FX sends" : "control")} />;
      }
      if (col === "F1" || col === "F2") {
        const f = col === "F1" ? 0 : 1;
        if (label === "RES") return <SKnob {...k} aria={`Filter ${f + 1} resonance`} value={v("filter_res", f, 0.2)} min={0} max={1} def={0.2} format={(x) => (x < 0.15 ? "MILD" : x > 0.85 ? "WILD" : `${Math.round(x * 100)}%`)} onChange={(x) => set("filter_res", f, x)} />;
        if (label === "CRUNCH") return <SKnob {...k} aria={`Filter ${f + 1} crunch`} value={v("filter_crunch", f, 0)} min={0} max={1} def={0} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_crunch", f, x)} />;
        if (label === "FREQ") return <SKnob {...k} aria={`Filter ${f + 1} frequency`} value={Math.log10(v("filter_cutoff", f, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3} cap="silver"
          format={(x) => { const hz = 10 ** x; return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`; }} onChange={(x) => set("filter_cutoff", f, 10 ** x)} />;
        return <SKnob {...k} value={0.5} min={0} max={1} def={0.5} disabled title={NA("second headphone section (PHONES 2)")} />;
      }
      if (col === "M") {
        if (label === "MST") return <SKnob {...k} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />;
        if (label === "CUE MIX") return <SKnob {...k} aria="Cue/master mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MST" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />;
        if (label === "LEVEL") return <SKnob {...k} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />;
        return <SKnob {...k} value={0.5} min={0} max={1} def={0.5} disabled title={NA(label === "BOOTH" || ["HI", "MID", "LOW"].includes(label) ? "booth output and booth EQ" : "monitor source")} />;
      }
      return <SKnob {...k} value={0.5} min={0} max={1} def={0.5} disabled title={NA("return channels")} />;
    }
    if (c.type === "push") {
      const p = { key: i, x: c.x, y: c.y, w: c.w, h: c.h, rx: c.rx, label };
      if (typeof col === "number" && col < n) {
        if (label === "CUE") return <SPush {...p} aria={`Channel ${col + 1} cue`} lit={v("cue", col, 0) > 0.5} color="#ff3b30" onClick={() => set("cue", col, v("cue", col, 0) > 0.5 ? 0 : 1)} />;
        if (label === "FILTER") { const fa = v("filter_assign", col, 0); return <SPush {...p} label={fa ? `FILTER ${fa}` : "FILTER"} aria={`Channel ${col + 1} filter assign`} lit={fa > 0} color={fa === 2 ? "#f2a33a" : "#5ec8f2"} onClick={() => set("filter_assign", col, (fa + 1) % 3)} title="Route to FILTER 1, FILTER 2 or off" />; }
        return <SPush {...p} disabled title={NA("input select — the channel plays its deck")} />;
      }
      if (col === "F1" || col === "F2") {
        const f = col === "F1" ? 0 : 1, mask = v("filter_mode", f, 0);
        const m = label === "HPF" ? 4 : label === "BPF" ? 2 : label === "LPF" ? 1 : 0;
        if (m) return <SPush {...p} aria={`Filter ${f + 1} ${label}`} lit={mask === m} onClick={() => set("filter_mode", f, m)} />;
        if (label === "ON") return <SPush {...p} aria={`Filter ${f + 1} on`} lit={mask !== 0} color="#4aa8ff" onClick={() => set("filter_mode", f, mask ? 0 : 4)} />;
      }
      return <SPush {...p} disabled title={NA("return channels")} />;
    }
    if (c.type === "fader") {
      if (c.horizontal) return <SFader key={i} x={c.x!} y={c.y!} w={c.w!} h={c.h!} horizontal capw={c.capw} caph={c.caph} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `X ${Math.round(-x * 100)}%` : `Y ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />;
      if (typeof col === "number" && col < n) return <SFader key={i} x={c.x!} y={c.y!} w={c.w!} h={c.h!} capw={c.capw} caph={c.caph} aria={`Fader ${col + 1}`} value={v("fader", col, 1)} min={0} max={1} def={1} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", col, x)} />;
      return <SFader key={i} x={c.x!} y={c.y!} w={c.w!} h={c.h!} capw={c.capw} caph={c.caph} aria={typeof col === "number" ? `Fader ${col + 1}` : "Return fader"} value={0} min={0} max={1} def={0} />;
    }
    if (c.type === "meter") {
      if (c.label === "master") {
        const side = xc < 309 ? 0 : 1;
        return <SMeter key={i} x={c.x!} y={c.y!} w={c.w!} h={c.h!} n={c.n} peak={t?.master_peak?.[side] ?? 0} label={side ? "Master level right" : "Master level"} />;
      }
      const ch = [151, 186, 221, 256].findIndex((x) => Math.abs(x - xc) < 8);
      return <SMeter key={i} x={c.x!} y={c.y!} w={c.w!} h={c.h!} n={c.n} peak={t?.decks?.[ch]?.peak ?? 0} label={`Channel ${ch + 1} level`} />;
    }
    return null;
  };
  const split = v("output_mode", 0, 0) === 3;
  return (
    <Unit w={layout.w} h={layout.h} bg={layout.bg} label="Mixer" className="lic-unit">
      {ctrls.map(el)}
      {/* crossfader assign (X / thru / Y) per channel, curve switches, split cue */}
      {[137, 172, 207, 242].map((x, ch) => ch < n && (
        <g key={`xa${ch}`} role="radiogroup" aria-label={`Channel ${ch + 1} crossfader assign`}>
          {[[1, "X"], [0, "–"], [2, "Y"]].map(([val, l], k) => (
            <SPush key={k} x={x - 13 + k * 9} y={356} w={8} h={7} label={l as string} size={4.4} lit={v("xf_assign", ch, 0) === val} aria={`Channel ${ch + 1} crossfader assign: ${l === "–" ? "THRU" : l}`} onClick={() => set("xf_assign", ch, val as number)} />
          ))}
        </g>
      ))}
      <Label x={110} y={371} size={4.4}>CH FADER</Label>
      {[[0, "1"], [1, "2"], [2, "3"]].map(([val, l], k) => <SPush key={`cf${k}`} x={97 + k * 9} y={374} w={8} h={7} label={l as string} size={4.4} lit={v("fader_curve", 0, 0) === val} aria={`Channel fader curve ${l}`} onClick={() => set("fader_curve", 0, val as number)} />)}
      <Label x={268} y={371} size={4.4}>XFADER</Label>
      {[[0, "1"], [2, "2"], [1, "3"]].map(([val, l], k) => <SPush key={`xc${k}`} x={255 + k * 9} y={374} w={8} h={7} label={l as string} size={4.4} lit={v("xf_curve", 0, 0) === val} aria={`Crossfader curve ${l}`} onClick={() => set("xf_curve", 0, val as number)} />)}
      <SPush x={293} y={374} w={36} h={9} label="SPLIT CUE" size={4.6} lit={split} aria="Split cue" onClick={() => set("output_mode", 0, split ? 0 : 3)} title="SPLIT CUE: cue left, mix right" />
    </Unit>
  );
}
