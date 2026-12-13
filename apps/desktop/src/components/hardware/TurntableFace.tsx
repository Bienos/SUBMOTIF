// Direct-drive turntable face (timecode/DVS-style control of a library track): platter you can scratch and
// slow with your hand, START/STOP, 33/45 speed, pitch fader with ±8/±16 range, strobe, tonearm.
// Like a real turntable it has no cue, loop or sync controls; the strip above is the software display.
import { useState } from "react";
import { api, DeckView, errText, fmtTime } from "../../api";
import { useApp } from "../../ctx";
import { HwButton, HwFader, Screw } from "./Hw";
import { Jog, Tr } from "./PlayerFace";

export function TurntableFace({ n, d, tr, color, compact }: { n: number; d?: DeckView; tr: Tr; color: string; compact?: boolean }) {
  const { notify } = useApp();
  const has = !!d?.has_track;
  const [range, setRange] = useState(() => Number(localStorage.getItem(`tt${n}.range`) ?? 8));
  const [base, setBase] = useState(() => Number(localStorage.getItem(`tt${n}.speed`) ?? 1));
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const hostPitch = d ? ((d.rate / base) - 1) * 100 : 0;
  const pitch = local && Date.now() - local.at < 500 ? local.v : hostPitch;
  const apply = (b: number, p: number) => tr(n, { action: "rate", rate: b * (1 + p / 100) });
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); apply(base, x); };
  const setSpeed = (b: number) => { setBase(b); localStorage.setItem(`tt${n}.speed`, String(b)); apply(b, pitch); };
  return (
    <section className={`hw-face turntable${compact ? " compact" : ""}`} aria-label={`Deck ${n + 1}`} style={{ ["--deck" as any]: color }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Screw pos="tl" /><Screw pos="tr" /><Screw pos="bl" /><Screw pos="br" />
      <header className="hw-head"><span className="brand">SUBMOTIF</span><span className="model">SM-TT DIRECT DRIVE</span><span className="deckno" style={{ color }}>DECK {n + 1}</span></header>
      <div className="tt-display" aria-label="Software display">
        <span className="tt-title">{d?.title ?? "Empty — load from Library or drag a track here"}</span>
        <span className="num">{fmtTime(d?.position_s)}</span>
        <span className="num" style={{ color }}>{d?.bpm ? d.bpm.toFixed(1) : "—"} BPM</span>
        <span className="num">{`${pitch >= 0 ? "+" : ""}${pitch.toFixed(2)}%`}</span>
        {d?.keylock && <span className="scr-flag k">KEY LOCK</span>}
      </div>
      <div className="tt-body">
        <div className="tt-platter">
          <Jog n={n} d={d} tr={tr} vinyl color={color} size={compact ? 170 : 250} />
          <div className="tt-arm" aria-hidden><span className="pivot" /><span className="arm" style={{ transform: `rotate(${has ? 22 + 12 * Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1)) : 0}deg)` }} /></div>
        </div>
        <div className="tt-right">
          <HwButton shape="small" onClick={() => setRange((r) => { const x = r === 8 ? 16 : 8; localStorage.setItem(`tt${n}.range`, String(x)); return x; })} ariaLabel={`Pitch range ±${range}%`}>±{range}%</HwButton>
          <span className="tl">−</span>
          <HwFader label={`Deck ${n + 1} pitch`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent ticks={8}
            length={compact ? 120 : 190} disabled={!has} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} onChange={setPitch} />
          <span className="tl">+</span>
          <HwButton shape="small" disabled={!has} lit={d?.keylock} onClick={() => tr(n, { action: "keylock", on: !d?.keylock })} title="Software key lock (DVS)">Key lock</HwButton>
        </div>
      </div>
      <div className="tt-bottom">
        <HwButton className="tt-start" disabled={!has} lit={d?.playing} ariaLabel={d?.playing ? "Pause" : "Play"}
          onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize: false })}>START · STOP</HwButton>
        <HwButton disabled={!has} lit={base === 1} onClick={() => setSpeed(1)} ariaLabel="33 rpm">33</HwButton>
        <HwButton disabled={!has} lit={base !== 1} onClick={() => setSpeed(1.35)} ariaLabel="45 rpm">45</HwButton>
        <span className="muted tt-note">Touch the platter to hold or scratch, turn the rim to nudge. 45 plays 35% faster.</span>
      </div>
    </section>
  );
}
