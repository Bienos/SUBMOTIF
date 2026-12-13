// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale six-channel flagship club mixer after its
// part names: per channel input selector, TRIM, COMP, 4-band EQ (HI / HI MID 1.2 kHz / LOW MID 400 Hz / LOW), FILTER
// knob, SEND, BEAT FX ASSIGN, CUE A/B, fader, crossfader assign; MIC, HEADPHONES A/B, FILTER, SEND, BEAT FX, MASTER
// ISOLATOR, MASTER and BOOTH sections. Engine EQ profile 4 follows the published EQ ranges; channels 5–6 exceed the
// engine's four decks and COMP / SEND / BEAT FX / MASTER ISOLATOR are not built, so they are disabled with the reason.
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";
import { Assign3, DeadKnob, EqColumn, MixerProps, NA, dbFmt } from "./common";

const W = 472.6, H = 412.2;
const CX = (c: number) => 119 + c * 49;
const BG = `<rect x="0" y="0" width="${W}" height="${H}" rx="5" fill="url(#body)" stroke="#55595b" stroke-width=".8"/>
<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="4" fill="none" stroke="#2a2d30" stroke-width=".7"/>
<rect x="8" y="24" width="84" height="380" rx="2" fill="#191b1e" stroke="#2f3336" stroke-width=".6"/>
<rect x="390" y="24" width="75" height="380" rx="2" fill="#191b1e" stroke="#2f3336" stroke-width=".6"/>
${[0, 1, 2, 3, 4, 5].map((c) => `<rect x="${CX(c) - 23}" y="24" width="46" height="336" rx="2" fill="#16181b" stroke="#2c3033" stroke-width=".6"/>`).join("")}
<rect x="190" y="366" width="128" height="34" rx="3" fill="#121416" stroke="#2c3033" stroke-width=".6"/>`;

export function DjmV10Unit({ n, v, set, t, profile }: MixerProps) {
  const split = v("output_mode", 0, 0) === 3;
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <Label x={12} y={17} size={11} fill="#eceef0" anchor="start" weight={800}>DJM-V10</Label>
      <Label x={W - 12} y={17} size={5.4} fill="#8d9396" anchor="end">6-CHANNEL PROFESSIONAL DJ MIXER</Label>
      {/* left: MIC, headphones A/B */}
      <Label x={50} y={33} size={5.4} weight={700} fill="#c9ccd0">MIC</Label>
      {["MIC1", "MIC2"].map((l, i) => <DeadKnob key={l} x={30 + i * 40} y={48} label={l} why="microphone inputs" />)}
      {["HI", "LOW"].map((l, i) => <DeadKnob key={l} x={30 + i * 40} y={74} r={7} label={l} why="microphone inputs" />)}
      <SPush x={14} y={92} w={72} h={10} label="MIC ON" size={4.8} disabled title={NA("microphone inputs")} />
      <Label x={50} y={124} size={5.2} weight={700} fill="#c9ccd0">HEADPHONES A</Label>
      <SPush x={14} y={129} w={35} h={10} label="LINK CUE" size={4.4} disabled title={NA("link monitor")} />
      <SPush x={51} y={129} w={35} h={10} label="PRE EQ" size={4.4} disabled title={NA("pre/post-EQ cue (cue is post-EQ)")} />
      <SPush x={14} y={142} w={72} h={10} label="MONO SPLIT" size={4.6} lit={split} aria="Mono split" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
      <SKnob x={30} y={170} r={9} label="MIX" labelBelow={4.6} value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SKnob x={70} y={170} r={9} label="LEVEL" labelBelow={4.6} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <Label x={50} y={204} size={5.2} weight={700} fill="#c9ccd0">HEADPHONES B</Label>
      <SPush x={14} y={209} w={72} h={10} label="MONO SPLIT" size={4.6} disabled title={NA("second headphone output")} />
      <DeadKnob x={30} y={236} r={9} label="MIX" why="second headphone output" />
      <DeadKnob x={70} y={236} r={9} label="LEVEL" why="second headphone output" />
      {/* channels */}
      {[0, 1, 2, 3, 4, 5].map((c) => {
        const cx = CX(c), live = c < n;
        const off = { disabled: true, title: NA(c >= 4 ? "channels 5–6 (the engine has four decks)" : "channel not in use") };
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Label x={cx} y={33} size={8} fill="#f1f3f5" weight={800}>{c + 1}</Label>
            <DeadKnob x={cx} y={46} r={6} why="input selector — the channel plays its deck" />
            <SKnob x={cx - 10} y={70} r={8} label="TRIM" labelBelow={4.4} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            <DeadKnob x={cx + 11} y={70} r={7} label="COMP" why="channel compressor (not built yet)" labelBelow={4.4} />
            <EqColumn ch={c} x={cx} ys={[100, 124, 148, 172]} r={8.5} v={v} set={set} profile={profile} live={live} labels={["HI", "HI MID", "LOW MID", "LOW"]} />
            <SKnob x={cx} y={204} r={11} label="FILTER" labelBelow={4.8} cap="silver" aria={`Channel ${c + 1} colour`} value={v("color", c, 0)} min={-1} max={1} def={0}
              format={(x) => (Math.abs(x) < 0.03 ? "off" : x < 0 ? `LPF ${Math.round(-x * 100)}` : `HPF ${Math.round(x * 100)}`)}
              {...(live ? { onChange: (x: number) => { set("color_fx", 0, 0); set("color", c, x); } } : off)} />
            <DeadKnob x={cx} y={234} r={7} label="SEND" why="send effects (not built yet)" labelBelow={4.4} />
            <SPush x={cx - 18} y={250} w={36} h={8} label="BEAT FX ASSIGN" size={3.6} disabled title={NA("beat FX (not built yet)")} />
            <SPush x={cx - 19} y={262} w={18} h={9} label="CUE A" size={4} color="#ffb21c" lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SPush x={cx + 1} y={262} w={18} h={9} label="CUE B" size={4} disabled title={NA("second headphone output")} />
            <SMeter x={cx + 11} y={278} w={3.4} h={62} n={12} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <SFader x={cx - 3} y={278} w={6} h={62} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={16} caph={10}
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
            <Assign3 x={cx - 19} y={348} w={12} h={7} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} size={3.4}
              aria={`Channel ${c + 1} crossfader assign`} onPick={live ? (val) => set("xf_assign", c, val) : undefined} />
          </g>
        );
      })}
      <Label x={202} y={386} size={6} weight={700}>A</Label>
      <SFader x={214} y={382} w={80} h={5} horizontal capw={16} caph={15} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
      <Label x={306} y={386} size={6} weight={700}>B</Label>
      {/* right: filter, send, beat FX, master isolator, master, booth, curves */}
      <Label x={427} y={33} size={5.2} weight={700} fill="#c9ccd0">FILTER</Label>
      <SKnob x={427} y={48} r={8} label="RESONANCE" labelBelow={4.4} value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => { set("color_fx", 0, 0); set("color_res", 0, x); }} />
      <Label x={427} y={76} size={5.2} weight={700} fill="#c9ccd0">SEND</Label>
      {["SHORT DELAY", "LONG DELAY", "DUB ECHO", "REVERB"].map((l, i) => <SPush key={l} x={396 + (i % 2) * 35} y={80 + Math.floor(i / 2) * 11} w={33} h={9} label={l} size={3.4} disabled title={NA("send effects (not built yet)")} />)}
      <Label x={427} y={118} size={5.2} weight={700} fill="#c9ccd0">BEAT FX</Label>
      <rect x={396} y={122} width={63} height={20} rx={2} fill="#03080c" stroke="#1d3442" strokeWidth={0.7}><title>{NA("beat FX (not built yet)")}</title></rect>
      <Label x={427} y={134} size={4.6} fill="#3c6b88">BEAT FX</Label>
      <DeadKnob x={410} y={156} r={7} label="TIME" why="beat FX (not built yet)" />
      <DeadKnob x={444} y={156} r={7} label="LEVEL" why="beat FX (not built yet)" />
      <SPush x={409} y={174} w={36} h={9} label="ON/OFF" size={4.2} disabled title={NA("beat FX (not built yet)")} />
      <Label x={427} y={198} size={5} weight={700} fill="#c9ccd0">MASTER ISOLATOR</Label>
      {["HI", "MID", "LOW"].map((l, i) => <DeadKnob key={l} x={404 + i * 23} y={212} r={7} label={l} why="master isolator (not built yet)" />)}
      <Label x={427} y={240} size={5.4} weight={700} fill="#c9ccd0">MASTER</Label>
      <SKnob x={412} y={258} r={11} label="LEVEL" labelBelow={4.6} aria="Master level" cap="silver" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <rect x={405} y={278} width={14} height={5} rx={1} fill={Math.max(...(t?.master_peak ?? [0])) >= 0.999 ? "#ff3b30" : "#2a1212"} />
      <Label x={412} y={289} size={3.8}>CLIP</Label>
      <SMeter x={440} y={246} w={4} h={56} n={12} peak={t?.master_peak?.[0] ?? 0} label="Master level" />
      <SMeter x={447} y={246} w={4} h={56} n={12} peak={t?.master_peak?.[1] ?? 0} label="Master level right" />
      <Label x={427} y={314} size={5} weight={700} fill="#c9ccd0">BOOTH</Label>
      <DeadKnob x={427} y={328} r={7} why="booth output" />
      <Label x={427} y={350} size={4.2}>CH FADER</Label>
      <Assign3 x={410} y={353} w={11} h={8} labels={["⌒", "/", "⌐"]} values={[1, 0, 2]} value={v("fader_curve", 0, 0)} size={4.4} aria="Channel fader curve" onPick={(x) => set("fader_curve", 0, x)} />
      <Label x={427} y={374} size={4.2}>CROSSFADER</Label>
      <Assign3 x={396} y={377} w={20} h={8} labels={["CUT", "MID", "SMOOTH"]} values={[1, 2, 0]} value={v("xf_curve", 0, 0)} size={3.6} aria="Crossfader curve" onPick={(x) => set("xf_curve", 0, x)} />
    </Unit>
  );
}
