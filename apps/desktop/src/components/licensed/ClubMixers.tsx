// LICENSED SKINS — compiled only with SUBMOTIF_LICENSED_SKINS=1 (see COMMERCIAL/LICENSED_SKINS.md).
// Replicas of a current flagship digital club mixer and a current analogue club mixer, laid out after their
// published part names. Enabled controls drive the engine; controls that need hardware/features SUBMOTIF does not
// have (second headphones, booth/master 2 outputs, mic, sends/returns, beat FX, delay-based colour FX) are shown
// disabled with the reason. No manufacturer artwork is included.
import { EqProfile, Telemetry } from "../../api";
import { HwButton, HwFader, HwKnob, HwMeter, HwSwitch } from "../hardware/Hw";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);
const Dead = ({ label, why }: { label: string; why: string }) => <HwButton shape="small" disabled title={NA(why)}>{label}</HwButton>;

function Eq({ ch, v, set, profile }: { ch: number; v: V; set: S; profile: EqProfile }) {
  return <>{profile.bands.map((b) => {
    const floor = b.kill ? -26 : b.min;
    return <HwKnob key={b.control} label={b.label.toUpperCase()} value={Math.max(v(b.control, ch, 0), b.min)} min={b.min} max={b.max} def={0} bipolar size={32}
      floor={b.kill ? floor : undefined} format={(x) => (b.kill && x <= floor ? "KILL" : dbFmt(x))} onChange={(x) => set(b.control, ch, b.kill && x <= floor ? -80 : x)} />;
  })}</>;
}

export function DjmMixer({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const chans = Array.from({ length: Math.max(n, 4) }, (_, i) => i);
  const fx = v("color_fx", 0, 0);
  const FX: [string, number | null][] = [["SPACE", null], ["DUB ECHO", null], ["SWEEP", 3], ["NOISE", 2], ["CRUSH", 1], ["FILTER", 0]];
  const split = v("output_mode", 0, 0) === 3;
  return (
    <section className="lic djm" aria-label="Mixer">
      <div className="djm-body">
        <div className="djm-left">
          <div className="lic-sec">MIC</div>
          <Dead label="MIC ON" why="microphone input" /><Dead label="TALK OVER" why="microphone input" />
          <div className="lic-sec">SOUND COLOR FX</div>
          <div className="djm-fxgrid">
            {FX.map(([name, id]) => id == null ? <Dead key={name} label={name} why="delay-based colour FX (not built yet)" />
              : <HwButton key={name} shape="small" lit={fx === id} onClick={() => set("color_fx", 0, id)} ariaLabel={`Sound colour ${name}`}>{name}</HwButton>)}
          </div>
          <HwKnob label="Parameter" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} size={36}
            format={(x) => (fx === 3 ? `${Math.round(100 * 100 ** x)} Hz` : `${Math.round(x * 100)}%`)} onChange={(x) => set("color_res", 0, x)} />
          <div className="lic-sec">HEADPHONES A</div>
          <HwButton shape="small" lit={split} onClick={() => set("output_mode", 0, split ? 0 : 3)} ariaLabel="Mono split"
            title="MONO SPLIT: cue in the left ear, master in the right (needs a stereo output)">MONO SPLIT</HwButton>
          <HwKnob label="Mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} size={32} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MST" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
          <HwKnob label="Level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} size={32} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
          <div className="lic-sec">HEADPHONES B</div>
          <Dead label="MONO SPLIT" why="second headphone output" />
        </div>
        {chans.map((ch) => {
          const live = ch < n;
          return (
            <div key={ch} className={`djm-ch${live ? "" : " off"}`} role="group" aria-label={`Channel ${ch + 1}`}>
              <div className="djm-input" title={NA("input selector — the channel plays its deck")}>USB · DIGITAL · LINE · PHONO</div>
              <div className="djm-chno">{ch + 1}</div>
              <HwKnob label="TRIM" value={v("trim", ch, 0)} min={-24} max={12} def={0} size={30} bipolar format={dbFmt} onChange={(x) => set("trim", ch, x)} />
              <Eq ch={ch} v={v} set={set} profile={profile} />
              <HwKnob label="COLOR" value={v("color", ch, 0)} min={-1} max={1} def={0} bipolar size={38} cap="silver"
                format={(x) => (Math.abs(x) < 0.03 ? "OFF" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)} onChange={(x) => set("color", ch, x)} />
              <div className="djm-cues">
                <HwButton shape="small" lit={v("cue", ch, 0) > 0.5} color="#ffb21c" ariaLabel={`Channel ${ch + 1} cue`} onClick={() => set("cue", ch, v("cue", ch, 0) > 0.5 ? 0 : 1)}>CUE A</HwButton>
                <Dead label="CUE B" why="second headphone output" />
              </div>
              <div className="mx-fader">
                <HwMeter label={`Channel ${ch + 1} level`} peaks={[t?.decks?.[ch]?.peak ?? 0]} segments={15} />
                <HwFader label={`Fader ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} length={150} ticks={10} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", ch, x)} />
              </div>
              <HwSwitch label={`Channel ${ch + 1} crossfader assign`} value={v("xf_assign", ch, 0)} options={[{ value: 1, label: "A" }, { value: 0, label: "THRU" }, { value: 2, label: "B" }]} onChange={(x) => set("xf_assign", ch, x)} />
            </div>
          );
        })}
        <div className="djm-right">
          <div className="lic-sec">BEAT FX</div>
          <div className="djm-fxscreen" title={NA("beat FX (not built yet)")}>BEAT FX — not available</div>
          <div className="djm-fxgrid">{["BEAT ◀", "BEAT ▶", "CH SELECT", "TIME", "ON/OFF", "X-PAD"].map((x) => <Dead key={x} label={x} why="beat FX (not built yet)" />)}</div>
          <div className="lic-sec">EQ CURVE</div>
          <HwSwitch label="EQ curve" value={profile.id === 1 ? 1 : 2} options={[{ value: 1, label: "ISO" }, { value: 2, label: "EQ" }]} onChange={(x) => set("eq_profile", 0, x)} />
          <div className="lic-sec">MASTER</div>
          <HwKnob label="Level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} size={36} cap="silver" format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
          <span className={`djm-clip${Math.max(...(t?.master_peak ?? [0])) >= 0.999 ? " on" : ""}`}>CLIP</span>
          <HwMeter label="Master level" peaks={t?.master_peak ?? [0, 0]} />
          <div className="lic-sec">BOOTH MONITOR</div>
          <Dead label="BOOTH" why="booth output" />
          <div className="lic-sec">CH FADER</div>
          <HwSwitch label="Channel fader curve" value={v("fader_curve", 0, 0)} options={[{ value: 1, label: "⌒" }, { value: 0, label: "/" }, { value: 2, label: "⌐" }]} onChange={(x) => set("fader_curve", 0, x)} />
          <div className="lic-sec">CROSSFADER</div>
          <HwSwitch label="Crossfader curve" value={v("xf_curve", 0, 0)} options={[{ value: 1, label: "CUT" }, { value: 2, label: "MID" }, { value: 0, label: "SMOOTH" }]} onChange={(x) => set("xf_curve", 0, x)} />
        </div>
      </div>
      <div className="mx-xf" role="group" aria-label="Crossfader">
        <span className="xl">A</span>
        <HwFader label="Crossfader position" orientation="horizontal" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} length={240} ticks={10} centerDetent
          format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
        <span className="xl">B</span>
      </div>
      <div className="lic-model">DJM-A9 replica · licensed skin</div>
    </section>
  );
}

function VcfSection({ f, v, set }: { f: number; v: V; set: S }) {
  const mask = v("filter_mode", f, 0);
  const typeOf = (m: number) => (m === 4 ? "HPF" : m === 2 ? "BPF" : "LPF");
  return (
    <div className="xone-vcf" role="group" aria-label={`Filter ${f + 1}`}>
      <div className="lic-sec">FILTER {f + 1}</div>
      <HwKnob label="CRUNCH" value={v("filter_crunch", f, 0)} min={0} max={1} def={0} size={32} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("filter_crunch", f, x)} />
      <HwKnob label="RES" value={v("filter_res", f, 0.2)} min={0} max={1} def={0.2} size={32} format={(x) => (x < 0.15 ? "MILD" : x > 0.85 ? "WILD" : `${Math.round(x * 100)}%`)} onChange={(x) => set("filter_res", f, x)} />
      {[4, 2, 1].map((m) => <HwButton key={m} shape="small" lit={mask === m} ariaLabel={`Filter ${f + 1} ${typeOf(m)}`} onClick={() => set("filter_mode", f, m)}>{typeOf(m)}</HwButton>)}
      <HwKnob label="FREQ" value={Math.log10(v("filter_cutoff", f, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3} size={40} cap="silver"
        format={(x) => { const hz = 10 ** x; return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`; }} onChange={(x) => set("filter_cutoff", f, 10 ** x)} />
      <HwButton shape="small" lit={mask !== 0} color="#4aa8ff" ariaLabel={`Filter ${f + 1} on`} onClick={() => set("filter_mode", f, mask ? 0 : 4)}>ON</HwButton>
    </div>
  );
}

export function XoneMixer({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const chans = Array.from({ length: Math.max(n, 4) }, (_, i) => i);
  const split = v("output_mode", 0, 0) === 3;
  const aux = (name: string) => (
    <div className="xone-ch off" role="group" aria-label={`Channel ${name}`} title={NA("auxiliary channels (mic / returns / second USB)")}>
      <div className="xone-chno">{name}</div>
      {["SEND 1", "SEND 2", "GAIN", "HI", "MID", "LO"].map((k) => <div key={k} className="xone-deadknob">{k}</div>)}
    </div>
  );
  return (
    <section className="lic xone" aria-label="Mixer">
      <div className="xone-body">
        <VcfSection f={0} v={v} set={set} />
        {aux("A")}
        {chans.map((ch) => {
          const fa = v("filter_assign", ch, 0);
          return (
            <div key={ch} className={`xone-ch${ch < n ? "" : " off"}`} role="group" aria-label={`Channel ${ch + 1}`}>
              <div className="xone-chno">{ch + 1}</div>
              <div className="xone-sends" title={NA("FX sends")}>SEND 1 · SEND 2</div>
              <HwKnob label="GAIN" value={v("trim", ch, 0)} min={-24} max={10} def={0} size={30} bipolar format={dbFmt} onChange={(x) => set("trim", ch, x)} />
              <Eq ch={ch} v={v} set={set} profile={profile} />
              <HwSwitch label={`Channel ${ch + 1} filter assign`} value={fa} options={[{ value: 1, label: "1" }, { value: 0, label: "OFF" }, { value: 2, label: "2" }]} onChange={(x) => set("filter_assign", ch, x)} />
              <HwButton shape="small" lit={v("cue", ch, 0) > 0.5} color="#ff3b30" ariaLabel={`Channel ${ch + 1} cue`} onClick={() => set("cue", ch, v("cue", ch, 0) > 0.5 ? 0 : 1)}>CUE</HwButton>
              <div className="mx-fader">
                <HwMeter label={`Channel ${ch + 1} level`} peaks={[t?.decks?.[ch]?.peak ?? 0]} segments={12} />
                <HwFader label={`Fader ${ch + 1}`} value={v("fader", ch, 1)} min={0} max={1} def={1} length={140} ticks={10} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("fader", ch, x)} />
              </div>
              <HwSwitch label={`Channel ${ch + 1} crossfader assign`} value={v("xf_assign", ch, 0)} options={[{ value: 1, label: "X" }, { value: 0, label: "–" }, { value: 2, label: "Y" }]} onChange={(x) => set("xf_assign", ch, x)} />
            </div>
          );
        })}
        {aux("B")}
        <VcfSection f={1} v={v} set={set} />
        <div className="xone-master" role="group" aria-label="Master and monitor">
          <div className="lic-sec">MASTER 1</div>
          <HwKnob label="MST 1" value={v("master_db", 0, 0)} min={-60} max={6} def={0} size={34} cap="silver" format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
          <Dead label="MASTER 2" why="second master output" />
          <HwMeter label="Master level" peaks={t?.master_peak ?? [0, 0]} />
          <div className="lic-sec">BOOTH</div>
          <Dead label="BOOTH" why="booth output" /><Dead label="MUTE" why="booth output" />
          <div className="lic-sec">MONITOR</div>
          <HwKnob label="CUE/MST" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} size={30} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MST" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
          <HwButton shape="small" lit={split} onClick={() => set("output_mode", 0, split ? 0 : 3)} ariaLabel="Split cue" title="SPLIT CUE: cue left, mix right">SPLIT CUE</HwButton>
          <HwKnob label="LEVEL" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} size={30} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
          <div className="lic-sec">PHONES 2</div>
          <Dead label="PHONES 2" why="second headphone output" />
        </div>
      </div>
      <div className="mx-xf" role="group" aria-label="Crossfader">
        <div className="xone-curves">
          <span className="lic-sec">CH FADER</span>
          <HwSwitch label="Channel fader curve" value={v("fader_curve", 0, 0)} options={[{ value: 0, label: "1" }, { value: 1, label: "2" }, { value: 2, label: "3" }]} onChange={(x) => set("fader_curve", 0, x)} />
          <span className="lic-sec">XFADER</span>
          <HwSwitch label="Crossfader curve" value={v("xf_curve", 0, 0)} options={[{ value: 0, label: "1" }, { value: 2, label: "2" }, { value: 1, label: "3" }]} onChange={(x) => set("xf_curve", 0, x)} />
        </div>
        <span className="xl">X</span>
        <HwFader label="Crossfader position" orientation="horizontal" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} length={220} ticks={10} centerDetent
          format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `X ${Math.round(-x * 100)}%` : `Y ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
        <span className="xl">Y</span>
      </div>
      <div className="lic-model">XONE:96 replica · licensed skin</div>
    </section>
  );
}
