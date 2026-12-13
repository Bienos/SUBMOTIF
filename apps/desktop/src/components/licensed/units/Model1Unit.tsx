// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale six-channel analogue mixer after its user
// guide: per channel AUX 1/2 (+PRE), LINE/PHONO/DSUB, DRIVE, CONTOUR (HPF, LPF), SCULPT (FREQ, CUT/BOOST), FILTER,
// CUE A / CUE B, 60 mm fader; master filter (HPF, LPF, HPF RES, ON), returns with rotary level, mix levels, master EQ,
// booth, headphones. Engine EQ profile 5 = contour + sculpt; the master filter is shared filter 1 (HPF + LP stage).
// Channels 5–6, returns, sends, CUE B, master EQ and booth are disabled with the reason. No crossfader on this unit.
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";
import { DeadKnob, MixerProps, NA, dbFmt, hzFmt, panel, strip } from "./common";

const W = 320, H = 370;
const CX = (c: number) => 26 + c * 39;
const BG = panel(W, H, [0, 1, 2, 3, 4, 5].map((c) => strip(CX(c) - 18, 22, 36, 340)).join("")
  + `<rect x="244" y="22" width="70" height="340" rx="1.5" fill="#1a1d20" stroke="#363a3c" stroke-width=".7"/>`);
const logK = (hz: number) => Math.log10(hz);

export function Model1Unit({ n, v, set, t }: MixerProps) {
  const mask = v("filter_mode", 0, 0);
  const split = v("output_mode", 0, 0) === 3;
  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <Label x={10} y={15} size={9} fill="#eceef0" anchor="start" weight={800}>MODEL 1</Label>
      <Label x={W - 10} y={15} size={5} fill="#8d9396" anchor="end">6 CHANNEL ANALOGUE DJ MIXER</Label>
      {[0, 1, 2, 3, 4, 5].map((c) => {
        const x = CX(c), live = c < n;
        const off = { disabled: true, title: NA(c >= 4 ? "channels 5–6 (the engine has four decks)" : "channel not in use") };
        const fa = v("filter_assign", c, 0) === 1;
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Label x={x} y={29} size={3.8} fill="#8d9396">AUX</Label>
            <DeadKnob x={x - 8} y={36} r={5.5} label="1" why="aux sends" labelBelow={3.6} />
            <DeadKnob x={x + 8} y={36} r={5.5} label="2" why="aux sends" labelBelow={3.6} />
            <SPush x={x - 15} y={49} w={30} h={8} label="LINE/PH/DSUB" size={3.4} disabled title={NA("input select — the channel plays its deck")} />
            <SKnob x={x} y={70} r={8} label="DRIVE" labelBelow={4.4} ring="#6a3a36" aria={`Channel ${c + 1} drive`} value={v("drive", c, 0)} min={0} max={1} def={0}
              format={(y) => (y < 0.01 ? "clean" : `${Math.round(y * 100)}%`)} {...(live ? { onChange: (y: number) => set("drive", c, y) } : off)} />
            <Label x={x} y={96} size={4.4} fill="#8fb4c6" weight={700}>CONTOUR</Label>
            <SKnob x={x} y={108} r={9} label="HPF" labelBelow={4.4} aria={`Channel ${c + 1} contour high-pass`} value={logK(v("contour_hp", c, 20))} min={logK(20)} max={logK(2000)} def={logK(20)}
              format={(y) => (10 ** y < 21 ? "flat" : hzFmt(10 ** y))} {...(live ? { onChange: (y: number) => set("contour_hp", c, 10 ** y) } : off)} />
            <SKnob x={x} y={134} r={9} label="LPF" labelBelow={4.4} aria={`Channel ${c + 1} contour low-pass`} value={logK(v("contour_lp", c, 20000))} min={logK(200)} max={logK(20000)} def={logK(20000)}
              format={(y) => (10 ** y > 19500 ? "flat" : hzFmt(10 ** y))} {...(live ? { onChange: (y: number) => set("contour_lp", c, 10 ** y) } : off)} />
            <Label x={x} y={160} size={4.4} fill="#c6a98f" weight={700}>SCULPT</Label>
            <SKnob x={x} y={172} r={9} label="FREQ" labelBelow={4.4} aria={`Channel ${c + 1} sculpt frequency`} value={logK(v("sculpt_hz", c, 1000))} min={logK(50)} max={logK(8000)} def={3}
              format={(y) => hzFmt(10 ** y)} {...(live ? { onChange: (y: number) => set("sculpt_hz", c, 10 ** y) } : off)} />
            <SKnob x={x} y={198} r={9} label="CUT/BOOST" labelBelow={4.4} aria={`Channel ${c + 1} sculpt cut/boost`} value={v("sculpt_db", c, 0)} min={-20} max={8} def={0}
              format={dbFmt} {...(live ? { onChange: (y: number) => set("sculpt_db", c, y) } : off)} />
            <SPush x={x - 14} y={216} w={28} h={9} label="FILTER" size={4.4} color="#5ec8f2" lit={fa} aria={`Channel ${c + 1} to master filter`}
              {...(live ? { onClick: () => set("filter_assign", c, fa ? 0 : 1) } : off)} />
            <SPush x={x - 15} y={229} w={14} h={9} label="A" size={4.6} color="#ffb21c" lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SPush x={x + 1} y={229} w={14} h={9} label="B" size={4.6} disabled title={NA("second cue system")} />
            <Label x={x} y={250} size={4.2}>CUE</Label>
            <SMeter x={x + 9} y={258} w={3.2} h={60} n={10} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <SFader x={x - 3} y={258} w={6} h={60} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={16} caph={11}
              format={(y) => `${Math.round(y * 100)}%`} onChange={live ? (y) => set("fader", c, y) : undefined} />
            <Label x={x} y={340} size={6.5} weight={800} fill="#f1f3f5">{c + 1}</Label>
          </g>
        );
      })}
      {/* master section: master filter, returns, mix, monitor */}
      <Label x={279} y={32} size={5.2} weight={700} fill="#c9ccd0">MASTER FILTER</Label>
      <SKnob x={262} y={50} r={10} label="HPF" labelBelow={4.4} aria="Master filter high-pass" value={logK(v("filter_cutoff", 0, 30))} min={logK(30)} max={logK(1000)} def={logK(30)}
        format={(y) => hzFmt(10 ** y)} onChange={(y) => { set("filter_cutoff", 0, 10 ** y); if (mask !== 4 && mask !== 0) set("filter_mode", 0, 4); }} />
      <SKnob x={296} y={50} r={10} label="LPF" labelBelow={4.4} aria="Master filter low-pass" value={logK(v("filter_lp", 0, 20000))} min={logK(500)} max={logK(20000)} def={logK(20000)}
        format={(y) => (10 ** y > 19500 ? "flat" : hzFmt(10 ** y))} onChange={(y) => set("filter_lp", 0, 10 ** y)} />
      <SKnob x={262} y={82} r={7} label="HPF RES" labelBelow={4.2} aria="Master filter resonance" value={v("filter_res", 0, 0.2)} min={0} max={1} def={0.2}
        format={(y) => `${Math.round(y * 100)}%`} onChange={(y) => set("filter_res", 0, y)} />
      <SPush x={282} y={76} w={28} h={10} label="ON" size={5} color="#5ec8f2" lit={mask !== 0} aria="Master filter on" onClick={() => set("filter_mode", 0, mask ? 0 : 4)} />
      <Label x={279} y={110} size={5} weight={700} fill="#c9ccd0">RETURNS</Label>
      <DeadKnob x={262} y={124} r={7} label="RTN 1" why="return inputs" />
      <DeadKnob x={296} y={124} r={7} label="RTN 2" why="return inputs" />
      <Label x={279} y={152} size={5} weight={700} fill="#c9ccd0">MIX</Label>
      <SKnob x={262} y={168} r={10} label="MIX 1" labelBelow={4.4} aria="Master level" cap="silver" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <DeadKnob x={296} y={168} r={9} label="MIX 2" why="second mix output" />
      <SMeter x={262} y={192} w={4} h={44} n={10} peak={t?.master_peak?.[0] ?? 0} label="Master level" />
      <SMeter x={269} y={192} w={4} h={44} n={10} peak={t?.master_peak?.[1] ?? 0} label="Master level right" />
      {["HI", "MID", "LO"].map((l, i) => <DeadKnob key={l} x={292} y={198 + i * 18} r={6} label={l} why="master EQ (not built yet)" labelBelow={3.8} />)}
      <Label x={279} y={262} size={5} weight={700} fill="#c9ccd0">HEADPHONES</Label>
      <SKnob x={262} y={278} r={8} label="BLEND" labelBelow={4.4} aria="Cue/master mix" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MIX" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <SKnob x={296} y={278} r={8} label="LEVEL" labelBelow={4.4} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />
      <SPush x={250} y={300} w={58} h={10} label="SPLIT" size={4.6} lit={split} aria="Split cue" onClick={() => set("output_mode", 0, split ? 0 : 3)} />
      <Label x={279} y={326} size={5} weight={700} fill="#c9ccd0">BOOTH</Label>
      <DeadKnob x={279} y={342} r={8} why="booth output" />
    </Unit>
  );
}
