// Mixer face: per-channel trim, EQ (per profile), filter assign, cue, long-throw fader, LED meter and
// crossfader assign; two shared filters; master and headphone sections; crossfader with curve.
// Every control is a host registry control (shared with MIDI); meters are engine telemetry.
import { useState } from "react";
import { EqProfile, Telemetry } from "../../api";
import { HwButton, HwFader, HwKnob, HwMeter, HwSwitch, Screw } from "./Hw";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;

const MODES = [{ mask: 4, label: "HPF" }, { mask: 2, label: "BPF" }, { mask: 1, label: "LPF" }];
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);

export type MixerModel = "sm-a4" | "sm-c9" | "sm-r4";
export const MIXERS: { id: MixerModel; name: string; kind: string; summary: string }[] = [
  { id: "sm-a4", name: "SM-A4 Analogue", kind: "4-band isolator · dual VCF filters", summary: "Analogue-club layout: four-band isolator EQ with full kill, two shared HPF/BPF/LPF filters routed per channel." },
  { id: "sm-c9", name: "SM-C9 Club", kind: "3-band EQ/ISO · colour filter per channel", summary: "Digital-club layout: trim, three-band EQ (EQ or ISO mode), one-knob colour filter per channel, crossfader with curve." },
  { id: "sm-r4", name: "SM-R4 Rotary", kind: "rotary levels · isolator · colour filters", summary: "Rotary-mixer layout: rotary channel levels instead of faders, three-band isolator, colour filter per channel, no crossfader." },
];

export function MixerFace({ n, v, set, t, profile, deckColors, model }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile; profiles?: EqProfile[]; deckColors: string[]; model: MixerModel }) {
  const chans = Array.from({ length: n }, (_, i) => i);
  const decks = t?.decks ?? [];
  const info = MIXERS.find((m) => m.id === model)!;
  const colorKnob = (ch: number) => (
    <HwKnob label="Colour" value={v("color", ch, 0)} min={-1} max={1} def={0} bipolar cap="accent" size={34}
      format={(x) => (Math.abs(x) < 0.03 ? "OFF" : x < 0 ? `LPF ${Math.round(-x * 100)}` : `HPF ${Math.round(x * 100)}`)} onChange={(x) => set("color", ch, x)} />
  );
  const eqKnobs = (ch: number) => profile.bands.map((b) => {
    const floor = b.kill ? -26 : b.min;
    return <HwKnob key={b.control} label={b.label} value={Math.max(v(b.control, ch, 0), b.min)} min={b.min} max={b.max} def={0} bipolar size={34}
      floor={b.kill ? floor : undefined} format={(x) => (b.kill && x <= floor ? "KILL" : dbFmt(x))}
      onChange={(x) => set(b.control, ch, b.kill && x <= floor ? -80 : x)} />;
  });
  const cueBtn = (ch: number) => (
    <HwButton shape="small" lit={v("cue", ch, 0) > 0.5} color="#f0a52e" ariaLabel={`Channel ${ch + 1} cue`} pressed={v("cue", ch, 0) > 0.5}
      onClick={() => set("cue", ch, v("cue", ch, 0) > 0.5 ? 0 : 1)}>CUE</HwButton>
  );
  const masterSection = (
    <div className="mx-master" role="group" aria-label="Master and headphones">
      <div className="mx-sec">MASTER</div>
      <HwKnob label="Level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} cap="silver" format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <div className="mx-meters"><HwMeter label="Master level" peaks={t?.master_peak ?? [0, 0]} /></div>
      {model !== "sm-a4" && <>
        <div className="mx-sec">COLOUR</div>
        <HwKnob label="Parameter" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} size={30} format={(x) => `res ${Math.round(x * 100)}%`} onChange={(x) => set("color_res", 0, x)} />
      </>}
      <div className="mx-sec">PHONES</div>
      <HwKnob label="Cue/Mst" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MST" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <HwKnob label="Phones" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} cap="silver" format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <div className="mx-meters"><HwMeter label="Cue level" peaks={t?.cue_peak ?? [0, 0]} segments={10} /></div>
    </div>
  );
  const eqHeader = model === "sm-c9"
    ? <HwSwitch label="EQ mode" value={profile.id === 1 ? 1 : 2} options={[{ value: 2, label: "EQ" }, { value: 1, label: "ISO" }]} onChange={(x) => set("eq_profile", 0, x)} />
    : <span className="hw-eqsel" title={profile.summary}>{model === "sm-a4" ? "4-BAND ISOLATOR" : "3-BAND ISOLATOR"}</span>;
  if (model !== "sm-a4") {
    const rotary = model === "sm-r4";
    return (
      <section className={`hw-face mixer model-${model}`} aria-label="Mixer">
        <Screw pos="tl" /><Screw pos="tr" /><Screw pos="bl" /><Screw pos="br" />
        <header className="hw-head"><span className="brand">SUBMOTIF</span><span className="model">{info.name.toUpperCase()} · {info.kind}</span><span className="grow" />{eqHeader}</header>
        <div className="mx-body">
          {chans.map((ch) => (
            <div key={ch} className="mx-ch" role="group" aria-label={`Channel ${ch + 1}`}>
              <div className="mx-chno" style={{ color: deckColors[ch] }}>{ch + 1}</div>
              <HwKnob label="Trim" value={v("trim", ch, 0)} min={-24} max={12} def={0} cap="silver" size={32} bipolar format={dbFmt} onChange={(x) => set("trim", ch, x)} />
              {eqKnobs(ch)}
              {colorKnob(ch)}
              {cueBtn(ch)}
              {rotary ? (
                <div className="mx-fader rot">
                  <HwMeter label={`Channel ${ch + 1} level`} peaks={[decks[ch]?.peak ?? 0]} segments={9} />
                  <HwKnob label={`Level ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} size={52} cap="silver" hideLabel
                    format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", ch, x)} />
                </div>
              ) : (<>
                <div className="mx-fader">
                  <HwMeter label={`Channel ${ch + 1} level`} peaks={[decks[ch]?.peak ?? 0]} segments={12} />
                  <HwFader label={`Fader ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} length={140} ticks={10}
                    format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", ch, x)} />
                </div>
                <HwSwitch label={`Channel ${ch + 1} crossfader assign`} value={v("xf_assign", ch, 0)}
                  options={[{ value: 1, label: "A" }, { value: 0, label: "THRU" }, { value: 2, label: "B" }]} onChange={(x) => set("xf_assign", ch, x)} />
              </>)}
            </div>
          ))}
          {masterSection}
        </div>
        {!rotary && <div className="mx-xf" role="group" aria-label="Crossfader">
          <HwSwitch label="Crossfader curve" value={v("xf_curve", 0, 0)} options={[{ value: 0, label: "SMOOTH" }, { value: 2, label: "FLAT" }, { value: 1, label: "CUT" }]} onChange={(x) => set("xf_curve", 0, x)} />
          <span className="xl">A</span>
          <HwFader label="Crossfader position" orientation="horizontal" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} length={220} ticks={10} centerDetent
            format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
          <span className="xl">B</span>
        </div>}
        <div className="muted xf-note">{info.summary}</div>
      </section>
    );
  }
  return (
    <section className="hw-face mixer model-sm-a4" aria-label="Mixer">
      <Screw pos="tl" /><Screw pos="tr" /><Screw pos="bl" /><Screw pos="br" />
      <header className="hw-head">
        <span className="brand">SUBMOTIF</span><span className="model">{info.name.toUpperCase()} · {info.kind}</span><span className="grow" />{eqHeader}
      </header>
      <div className="mx-body">
        <FilterSection f={0} v={v} set={set} />
        {chans.map((ch) => {
          const fa = v("filter_assign", ch, 0);
          return (
            <div key={ch} className="mx-ch" role="group" aria-label={`Channel ${ch + 1}`}>
              <div className="mx-chno" style={{ color: deckColors[ch] }}>{ch + 1}</div>
              <HwKnob label="Trim" value={v("trim", ch, 0)} min={-24} max={12} def={0} cap="silver" size={32} bipolar format={dbFmt} onChange={(x) => set("trim", ch, x)} />
              {eqKnobs(ch)}
              <HwButton shape="small" lit={fa > 0} color={fa === 2 ? "#3fb7f0" : "#c9fa36"} ariaLabel={`Channel ${ch + 1} filter ${fa === 0 ? "off" : fa}`}
                title="Route this channel through filter 1, filter 2 or neither" onClick={() => set("filter_assign", ch, (fa + 1) % 3)}>FLT {fa === 0 ? "–" : fa}</HwButton>
              {cueBtn(ch)}
              <div className="mx-fader">
                <HwMeter label={`Channel ${ch + 1} level`} peaks={[decks[ch]?.peak ?? 0]} segments={12} />
                <HwFader label={`Fader ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} length={140} ticks={10}
                  format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", ch, x)} />
              </div>
              <HwSwitch label={`Channel ${ch + 1} crossfader assign`} value={v("xf_assign", ch, 0)}
                options={[{ value: 1, label: "A" }, { value: 0, label: "THRU" }, { value: 2, label: "B" }]} onChange={(x) => set("xf_assign", ch, x)} />
            </div>
          );
        })}
        <FilterSection f={1} v={v} set={set} />
        {masterSection}
      </div>
      <div className="mx-xf" role="group" aria-label="Crossfader">
        <HwSwitch label="Crossfader curve" value={v("xf_curve", 0, 0)} options={[{ value: 0, label: "SMOOTH" }, { value: 2, label: "FLAT" }, { value: 1, label: "CUT" }]}
          onChange={(x) => set("xf_curve", 0, x)} />
        <span className="xl">A</span>
        <HwFader label="Crossfader position" orientation="horizontal" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} length={220} ticks={10} centerDetent
          format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
        <span className="xl">B</span>
      </div>
      <div className="muted xf-note">Only channels switched to A or B follow the crossfader</div>
    </section>
  );
}

function FilterSection({ f, v, set }: { f: number; v: V; set: S }) {
  const mask = v("filter_mode", f, 0);
  const [last, setLast] = useState(4);
  const mode = mask || last;
  return (
    <div className="mx-filter" role="group" aria-label={`Filter ${f + 1}`}>
      <div className="mx-sec">FILTER {f + 1}</div>
      {MODES.map((m) => (
        <HwButton key={m.mask} shape="small" lit={mode === m.mask && mask !== 0} ariaLabel={`Filter ${f + 1} ${m.label}`}
          onClick={() => { setLast(m.mask); set("filter_mode", f, m.mask); }}>{m.label}</HwButton>
      ))}
      <HwKnob label="Freq" value={Math.log10(v("filter_cutoff", f, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3}
        format={(x) => { const hz = 10 ** x; return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`; }} onChange={(x) => set("filter_cutoff", f, 10 ** x)} />
      <HwKnob label="Res" value={v("filter_res", f, 0.2)} min={0} max={1} def={0.2} size={30} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_res", f, x)} />
      <HwButton shape="small" lit={mask !== 0} color="#c9fa36" ariaLabel={`Filter ${f + 1} on`} pressed={mask !== 0}
        onClick={() => set("filter_mode", f, mask !== 0 ? 0 : mode)}>ON</HwButton>
    </div>
  );
}
