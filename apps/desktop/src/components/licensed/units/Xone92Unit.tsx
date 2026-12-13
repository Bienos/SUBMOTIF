// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale four-channel analogue club mixer with dual
// VCFs and LFOs, laid out after its user guide: channel strips (GAIN, HI / HM / LM / LO, filter X/OFF/Y switch,
// CUE, fader), filters either side of the crossfader (type, RES, big FREQ, ON, LFO ON/DEPTH/TAP/X2, VCF→XFADER,
// LINK 2-1), master and monitor section. Engine EQ profile 3 follows the guide's EQ figures.
import { useRef, useState } from "react";
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";
import { Assign3, DeadKnob, EqColumn, MixerProps, NA, dbFmt, hzFmt, panel, strip } from "./common";

const W = 320, H = 358;
const CH = [62, 104, 146, 188];
const BG = panel(W, H, [8, ...CH.map((x) => x - 19), 230].map((x, i) => strip(x, 24, i === 0 ? 34 : i === 5 ? 82 : 38, 212)).join("")
  + `<rect x="8" y="244" width="304" height="106" rx="2" fill="#191c1f" stroke="#33373a" stroke-width=".7"/>`);

export function Xone92Unit({ n, v, set, t, profile }: MixerProps) {
  const [link, setLink] = useState(false);
  const taps = useRef<number[][]>([[], []]);
  const [x2, setX2] = useState([false, false]);
  const tap = (f: number) => {  // TAP tempo: LFO period from the last two presses
    const now = performance.now(), a = taps.current[f];
    a.push(now); if (a.length > 2) a.shift();
    if (a.length === 2 && a[1] - a[0] > 50 && a[1] - a[0] < 10000) set("filter_lfo_hz", f, (1000 / (a[1] - a[0])) * (x2[f] ? 2 : 1));
  };
  const freq = (f: number, hz: number) => { set("filter_cutoff", f, hz); if (link && f === 0) set("filter_cutoff", 1, hz); };
  const filter = (f: number, x0: number) => {
    const mask = v("filter_mode", f, 0), lfo = v("filter_lfo_depth", f, 0);
    return (
      <g key={f} role="group" aria-label={`Filter ${f + 1}`}>
        <Label x={x0 + 46} y={254} size={6} weight={700} fill="#c4c9cc">FILTER {f + 1}</Label>
        {[[4, "HPF"], [2, "BPF"], [1, "LPF"]].map(([m, l], k) => (
          <SPush key={l} x={x0 + 4} y={260 + k * 16} w={26} h={12} label={l as string} lit={(mask & (m as number)) !== 0} aria={`Filter ${f + 1} ${l}`}
            onClick={() => set("filter_mode", f, (mask ^ (m as number)) || (m as number))} title="Filter types can be combined" />
        ))}
        <SKnob x={x0 + 52} y={290} r={17} label="FREQ" labelBelow={5} cap="silver" aria={`Filter ${f + 1} frequency`} value={Math.log10(v("filter_cutoff", f, 1000))}
          min={Math.log10(20)} max={Math.log10(20000)} def={3} format={(x) => hzFmt(10 ** x)} onChange={(x) => freq(f, 10 ** x)} {...(link && f === 1 ? { disabled: true, title: "Linked to FILTER 1 (LINK 2-1)" } : {})} />
        <SKnob x={x0 + 84} y={268} r={8} label="RES" aria={`Filter ${f + 1} resonance`} value={v("filter_res", f, 0.5)} min={0} max={1} def={0.5} labelBelow={4.4}
          format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_res", f, x)} />
        <SPush x={x0 + 72} y={290} w={24} h={11} label="ON" color="#4aa8ff" lit={mask !== 0} aria={`Filter ${f + 1} on`} onClick={() => set("filter_mode", f, mask ? 0 : 1)} />
        <Label x={x0 + 46} y={322} size={4.6}>LFO</Label>
        <SPush x={x0 + 4} y={326} w={20} h={10} label="ON" size={4.6} color="#ff3b30" lit={lfo > 0} aria={`LFO ${f + 1} on`}
          onClick={() => set("filter_lfo_depth", f, lfo > 0 ? 0 : 0.4)} />
        <SKnob x={x0 + 38} y={333} r={7} aria={`LFO ${f + 1} depth`} value={lfo} min={0} max={1} def={0} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_lfo_depth", f, x)} />
        <SPush x={x0 + 52} y={326} w={20} h={10} label="TAP" size={4.6} aria={`LFO ${f + 1} tap tempo`} onClick={() => tap(f)} title="Tap twice to set the LFO speed" />
        <SPush x={x0 + 74} y={326} w={16} h={10} label="X2" size={4.6} lit={x2[f]} aria={`LFO ${f + 1} double`}
          onClick={() => { const r = v("filter_lfo_hz", f, 1); set("filter_lfo_hz", f, x2[f] ? r / 2 : r * 2); setX2((a) => a.map((b, i) => (i === f ? !b : b))); }} />
      </g>
    );
  };
  const split = v("output_mode", 0, 0) === 3;
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <Label x={10} y={17} size={10} fill="#eceef0" anchor="start" weight={800}>XONE:92</Label>
      {/* MIC / RTN strip */}
      <Label x={25} y={33} size={5.2} weight={700}>MIC/RTN</Label>
      {["GAIN", "HI", "MID", "LO"].map((l, i) => <DeadKnob key={l} x={25} y={[52, 74, 96, 118][i]} label={l} why="microphone / return channel" />)}
      <SPush x={12} y={156} w={26} h={10} label="CUE" size={4.8} disabled title={NA("microphone / return channel")} />
      {CH.map((x, c) => {
        const live = c < n, fa = v("filter_assign", c, 0);
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Label x={x} y={34} size={8} weight={800} fill="#f1f3f5">{c + 1}</Label>
            <SKnob x={x} y={50} r={8.5} label="GAIN" labelBelow={4.6} aria={`Channel ${c + 1} gain`} value={v("trim", c, 0)} min={-24} max={10} def={0} format={dbFmt}
              {...(live ? { onChange: (y: number) => set("trim", c, y) } : { disabled: true, title: NA("channel not in use") })} />
            <EqColumn ch={c} x={x} ys={[74, 96, 118, 140]} v={v} set={set} profile={profile} live={live} labels={["HI", "HM", "LM", "LO"]} />
            <Assign3 x={x - 13} y={164} labels={["X", "–", "Y"]} values={[1, 0, 2]} value={fa} aria={`Channel ${c + 1} filter assign`} onPick={live ? (val) => set("filter_assign", c, val) : undefined} />
            <SPush x={x - 11} y={176} w={22} h={10} label="CUE" size={5} color="#ff3b30" lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : { disabled: true, title: NA("channel not in use") })} />
            <SMeter x={x + 10} y={192} w={3.4} h={40} n={10} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <SFader x={x - 3} y={192} w={6} h={40} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={16} caph={10}
              format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
          </g>
        );
      })}
      {/* master / monitor */}
      <Label x={271} y={33} size={5.6} weight={700}>MASTER</Label>
      <SKnob x={252} y={50} r={9} label="MIX" labelBelow={4.6} aria="Master level" cap="silver" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <DeadKnob x={290} y={50} label="BOOTH" why="booth output" />
      <SMeter x={262} y={70} w={4} h={60} n={12} peak={t?.master_peak?.[0] ?? 0} label="Master level" />
      <SMeter x={269} y={70} w={4} h={60} n={12} peak={t?.master_peak?.[1] ?? 0} label="Master level right" />
      <Label x={271} y={146} size={5.2} weight={700}>MONITOR</Label>
      <SKnob x={252} y={162} r={8} label="CUE/MIX" labelBelow={4.4} aria="Cue/master mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SKnob x={290} y={162} r={8} label="LEVEL" labelBelow={4.4} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <SPush x={238} y={186} w={34} h={10} label="SPLIT CUE" size={4.4} lit={split} aria="Split cue" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
      <SPush x={276} y={186} w={30} h={10} label="POST EQ" size={4.4} disabled title={NA("pre/post-EQ cue (cue is post-EQ)")} />
      <Label x={250} y={212} size={4.4}>CH FADER</Label>
      <Assign3 x={237} y={215} labels={["1", "2", "3"]} values={[0, 1, 2]} value={v("fader_curve", 0, 0)} aria="Channel fader curve" onPick={(x) => set("fader_curve", 0, x)} />
      <Label x={291} y={212} size={4.4}>XFADER</Label>
      <Assign3 x={278} y={215} labels={["1", "2", "3"]} values={[0, 2, 1]} value={v("xf_curve", 0, 0)} aria="Crossfader curve" onPick={(x) => set("xf_curve", 0, x)} />
      {/* filters flanking the crossfader */}
      {filter(0, 10)}
      {filter(1, 214)}
      <SPush x={126} y={256} w={30} h={10} label="LINK 2-1" size={4.4} lit={link} aria="Filter link 2-1" onClick={() => { setLink((l) => !l); if (!link) set("filter_cutoff", 1, v("filter_cutoff", 0, 1000)); }} />
      <SPush x={164} y={256} w={30} h={10} label="VCF→XF" size={4.4} disabled title={NA("filter on the crossfader")} />
      <Label x={160} y={286} size={5.4}>CROSSFADER</Label>
      <Label x={116} y={304} size={6} weight={700}>X</Label>
      <SFader x={124} y={300} w={72} h={5} horizontal capw={15} caph={15} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `X ${Math.round(-x * 100)}%` : `Y ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
      <Label x={204} y={304} size={6} weight={700}>Y</Label>
      {CH.map((x, c) => <Assign3 key={c} x={x - 13} y={238} labels={["X", "–", "Y"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
        onPick={c < n ? (val) => set("xf_assign", c, val) : undefined} />)}
    </Unit>
  );
}
