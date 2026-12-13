// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (407.4 × 458.3 mm) flagship digital club
// mixer face laid out after the manufacturer's "Part names" (channel section, Sound Color FX, headphones A/B, beat FX,
// master, booth, fader curves). Enabled controls drive the engine; mic, CUE B / headphones B, booth, beat FX and the
// delay-based colour FX are disabled with the reason.
import { EqProfile, Telemetry } from "../../../api";
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";

type V = (id: string, target: number, def: number) => number;
type S = (id: string, target: number, value: number) => void;
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);
const W = 407.4, H = 458.3;
const BG = `<rect x="0" y="0" width="${W}" height="${H}" rx="5" fill="url(#body)" stroke="#55595b" stroke-width=".8"/>
<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="4" fill="none" stroke="#2a2d30" stroke-width=".7"/>
<rect x="8" y="26" width="84" height="402" rx="2" fill="#191b1e" stroke="#2f3336" stroke-width=".6"/>
<rect x="316" y="26" width="84" height="402" rx="2" fill="#191b1e" stroke="#2f3336" stroke-width=".6"/>
${[0, 1, 2, 3].map((c) => `<rect x="${97 + c * 54}" y="26" width="52" height="364" rx="2" fill="#16181b" stroke="#2c3033" stroke-width=".6"/>`).join("")}
<rect x="148" y="398" width="112" height="30" rx="3" fill="#121416" stroke="#2c3033" stroke-width=".6"/>`;
const DEAD = { disabled: true };

export function DjmUnit({ n, v, set, t, profile }: { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile }) {
  const fx = v("color_fx", 0, 0);
  const split = v("output_mode", 0, 0) === 3;
  const iso = profile.id === 1;
  const FX: [string, number | null][] = [["SPACE", null], ["DUB ECHO", null], ["SWEEP", 3], ["NOISE", 2], ["CRUSH", 1], ["FILTER", 0]];
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <Label x={12} y={19} size={11} fill="#eceef0" anchor="start" weight={800}>DJM-A9</Label>
      <Label x={W - 12} y={18} size={5.5} fill="#8d9396" anchor="end">4-CHANNEL PROFESSIONAL DJ MIXER</Label>

      {/* left: mic, sound colour FX, headphones A/B */}
      <Label x={50} y={35} size={5.5} weight={700} fill="#c9ccd0">MIC</Label>
      <SKnob x={30} y={52} r={8} label="LEVEL" value={0} min={0} max={1} def={0} disabled title={NA("microphone input")} labelBelow={5} />
      <SPush x={50} y={44} w={36} h={10} label="MIC ON" size={4.8} {...DEAD} title={NA("microphone input")} />
      <SPush x={50} y={57} w={36} h={10} label="TALK OVER" size={4.6} {...DEAD} title={NA("microphone input")} />
      <Label x={50} y={84} size={5.2} weight={700} fill="#c9ccd0">SOUND COLOR FX</Label>
      {FX.map(([name, id], i) => (
        <SPush key={name} x={12 + (i % 2) * 39} y={89 + Math.floor(i / 2) * 15} w={37} h={12} label={name} size={4.8} color="#8fd0ff"
          lit={id != null && fx === id} aria={`Sound colour ${name}`} {...(id == null ? { disabled: true, title: NA("delay-based colour FX (not built yet)") } : { onClick: () => set("color_fx", 0, id) })} />
      ))}
      <SKnob x={50} y={152} r={12} label="PARAMETER" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} cap="silver"
        format={(x) => (fx === 3 ? `${Math.round(100 * 100 ** x)} Hz` : `${Math.round(x * 100)}%`)} onChange={(x) => set("color_res", 0, x)} />
      <Label x={50} y={186} size={5.2} weight={700} fill="#c9ccd0">HEADPHONES A</Label>
      <SPush x={12} y={191} w={37} h={11} label="MONO SPLIT" size={4.5} lit={split} aria="Mono split" onClick={() => set("output_mode", 0, split ? 0 : 3)} title="MONO SPLIT: cue left, master right" />
      <SPush x={51} y={191} w={37} h={11} label="LINK CUE" size={4.5} {...DEAD} title={NA("link monitor")} />
      <SKnob x={30} y={222} r={10} label="MIX" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SKnob x={70} y={222} r={10} label="LEVEL" aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <Label x={50} y={258} size={5.2} weight={700} fill="#c9ccd0">HEADPHONES B</Label>
      <SPush x={12} y={263} w={37} h={11} label="MONO SPLIT" size={4.5} {...DEAD} title={NA("second headphone output")} />
      <SPush x={51} y={263} w={37} h={11} label="LINK CUE" size={4.5} {...DEAD} title={NA("second headphone output")} />
      <SKnob x={30} y={294} r={10} label="MIX" value={0} min={0} max={1} def={0} disabled title={NA("second headphone output")} />
      <SKnob x={70} y={294} r={10} label="LEVEL" value={0} min={0} max={1} def={0} disabled title={NA("second headphone output")} />

      {/* channels */}
      {[0, 1, 2, 3].map((c) => {
        const cx = 123 + c * 54, live = c < n;
        const off = { disabled: true, title: NA("channel not in use") };
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Label x={cx} y={36} size={9} fill="#f1f3f5" weight={800}>{c + 1}</Label>
            <SKnob x={cx} y={54} r={7} value={0.5} min={0} max={1} def={0.5} disabled title={NA("input selector — the channel plays its deck")} />
            <Label x={cx} y={67} size={3.8} fill="#7c8286">USB · DIGITAL · LINE · PHONO</Label>
            <SKnob x={cx} y={84} r={10} label="TRIM" aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} format={dbFmt}
              {...(live ? { onChange: (x: number) => set("trim", c, x) } : off)} />
            {profile.bands.map((b, i) => {
              const floor = b.kill ? -26 : b.min;
              return <SKnob key={b.control} x={cx} y={116 + i * 30} r={10} label={b.label.toUpperCase()} aria={b.control === "eq_lo" ? "Low" : `Channel ${c + 1} ${b.label}`}
                value={Math.max(v(b.control, c, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
                format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))} {...(live ? { onChange: (x: number) => set(b.control, c, b.kill && x <= floor ? -80 : x) } : off)} />;
            })}
            <SKnob x={cx} y={214} r={15} label="COLOR" cap="silver" ring="#5d6266" aria={`Channel ${c + 1} colour`} value={v("color", c, 0)} min={-1} max={1} def={0}
              format={(x) => (Math.abs(x) < 0.03 ? "off" : `${x < 0 ? "◀" : "▶"} ${Math.round(Math.abs(x) * 100)}`)} {...(live ? { onChange: (x: number) => set("color", c, x) } : off)} />
            <SPush x={cx - 24} y={243} w={22} h={11} label="CUE A" size={4.6} color="#ffb21c" lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SPush x={cx + 2} y={243} w={22} h={11} label="CUE B" size={4.6} disabled title={NA("second headphone output")} />
            <circle cx={cx} cy={262} r={1.8} fill="#2a2e31"><title>Beat FX indicator — {NA("beat FX")}</title></circle>
            <SMeter x={cx + 13} y={270} w={3.6} h={88} n={15} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <SFader x={cx - 3} y={270} w={6} h={88} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={18} caph={11}
              format={(x) => `${Math.round(x * 100)}%`} onChange={live ? (x) => set("fader", c, x) : undefined} />
            <g role="radiogroup" aria-label={`Channel ${c + 1} crossfader assign`}>
              {[[1, "A"], [0, "THRU"], [2, "B"]].map(([val, l], k) => (
                <SPush key={k} x={cx - 22 + k * 15} y={372} w={14} h={8} label={l as string} size={3.8} lit={v("xf_assign", c, 0) === val}
                  aria={`Channel ${c + 1} crossfader assign: ${l}`} {...(live ? { onClick: () => set("xf_assign", c, val as number) } : off)} />
              ))}
            </g>
          </g>
        );
      })}
      <Label x={160} y={414} size={6} weight={700}>A</Label>
      <SFader x={168} y={410} w={72} h={5} horizontal capw={16} caph={15} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />
      <Label x={248} y={414} size={6} weight={700}>B</Label>

      {/* right: beat FX, EQ curve, master, booth, fader curves */}
      <Label x={358} y={35} size={5.5} weight={700} fill="#c9ccd0">BEAT FX</Label>
      <rect x={322} y={40} width={72} height={26} rx={2} fill="#03080c" stroke="#1d3442" strokeWidth={0.7}><title>{NA("beat FX (not built yet)")}</title></rect>
      <Label x={358} y={55} size={5} fill="#3c6b88">BEAT FX</Label>
      {["BEAT ◀", "BEAT ▶"].map((l, i) => <SPush key={l} x={322 + i * 37} y={70} w={35} h={10} label={l} size={4.6} disabled title={NA("beat FX")} />)}
      <SKnob x={336} y={98} r={9} label="TIME" value={0.5} min={0} max={1} def={0.5} disabled title={NA("beat FX")} labelBelow={5} />
      <SKnob x={380} y={98} r={9} label="CH SELECT" value={0.5} min={0} max={1} def={0.5} disabled title={NA("beat FX")} labelBelow={5} />
      <SKnob x={358} y={130} r={10} label="LEVEL/DEPTH" value={0.5} min={0} max={1} def={0.5} disabled title={NA("beat FX")} labelBelow={5} />
      <rect x={322} y={150} width={72} height={10} rx={2} fill="#0d1416" stroke="#2c3b40" strokeWidth={0.6}><title>X-PAD — {NA("beat FX")}</title></rect>
      <Label x={358} y={157} size={4.2} fill="#5d7480">X-PAD</Label>
      <SPush x={340} y={164} w={36} h={11} label="ON/OFF" size={4.8} disabled title={NA("beat FX")} />
      <Label x={358} y={192} size={5.2} weight={700} fill="#c9ccd0">EQ CURVE</Label>
      <g role="radiogroup" aria-label="EQ curve">
        <SPush x={330} y={196} w={26} h={10} label="ISO" size={4.8} lit={iso} aria="EQ curve: ISO" onClick={() => set("eq_profile", 0, 1)} />
        <SPush x={360} y={196} w={26} h={10} label="EQ" size={4.8} lit={!iso} aria="EQ curve: EQ" onClick={() => set("eq_profile", 0, 2)} />
      </g>
      <Label x={358} y={222} size={5.5} weight={700} fill="#c9ccd0">MASTER</Label>
      <SKnob x={340} y={242} r={12} label="LEVEL" aria="Master level" cap="silver" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <rect x={333} y={262} width={14} height={6} rx={1} fill={Math.max(...(t?.master_peak ?? [0])) >= 0.999 ? "#ff3b30" : "#2a1212"} />
      <Label x={340} y={273} size={3.8}>CLIP</Label>
      <SMeter x={370} y={228} w={4} h={92} n={15} peak={t?.master_peak?.[0] ?? 0} label="Master level" />
      <SMeter x={377} y={228} w={4} h={92} n={15} peak={t?.master_peak?.[1] ?? 0} label="Master level right" />
      <Label x={358} y={338} size={5.2} weight={700} fill="#c9ccd0">BOOTH MONITOR</Label>
      <SKnob x={358} y={354} r={9} value={0} min={0} max={1} def={0} disabled title={NA("booth output")} />
      <Label x={344} y={380} size={4.4}>CH FADER</Label>
      {[[1, "⌒"], [0, "/"], [2, "⌐"]].map(([val, l], k) => <SPush key={`cf${k}`} x={326 + k * 12} y={384} w={11} h={9} label={l as string} size={5} lit={v("fader_curve", 0, 0) === val} aria={`Channel fader curve ${k + 1}`} onClick={() => set("fader_curve", 0, val as number)} />)}
      <Label x={358} y={404} size={4.4}>CROSSFADER</Label>
      {[[1, "CUT"], [2, "MID"], [0, "SMOOTH"]].map(([val, l], k) => <SPush key={`xc${k}`} x={326 + k * 23} y={408} w={22} h={9} label={l as string} size={4} lit={v("xf_curve", 0, 0) === val} aria={`Crossfader curve ${l}`} onClick={() => set("xf_curve", 0, val as number)} />)}
    </Unit>
  );
}
