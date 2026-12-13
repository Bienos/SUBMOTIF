// LICENSED SKIN — compiled only with SUBMOTIF_LICENSED_SKINS=1 (see COMMERCIAL/LICENSED_SKINS.md).
// Replica of a current flagship club media player, laid out after its published control list (touchscreen deck
// view, hot cues A–H, loop IN/OUT/RELOOP, 4/8-beat loop, CUE/LOOP CALL, DIRECTION, SEARCH / TRACK SEARCH,
// BEAT JUMP, SLIP, QUANTIZE, JOG MODE / JOG ADJUST, BEAT SYNC, MASTER, KEY SYNC, TEMPO RANGE, MASTER TEMPO,
// TEMPO, TEMPO RESET). Controls that need hardware or features SUBMOTIF does not have are shown disabled with the
// reason; every enabled control drives the engine. No manufacturer artwork is included.
import { useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail } from "../../api";
import { useApp } from "../../ctx";
import { Waveform } from "../Waveform";
import { HwButton, HwFader, HwKnob } from "../hardware/Hw";
import { Jog, Tr } from "../hardware/PlayerFace";

const PAD = ["#ff2d55", "#ff8a1c", "#ffd60a", "#30d158", "#00c7be", "#0a84ff", "#7d5cff", "#ff4fd8"];
const RANGES = [6, 10, 16, 50];
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;

export function CdjPlayer({ n, d, tr, color }: { n: number; d?: DeckView; tr: Tr; color: string }) {
  const { notify, go } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false);
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [jump, setJump] = useState(16);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [zoom, setZoom] = useState(8);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
  const snap = (f: number) => {  // QUANTIZE: snap to the nearest beat of the analysed grid
    if (!quantize || !g?.beats?.length) return f;
    let best = g.beats[0];
    for (const b of g.beats) if (Math.abs(b - f) < Math.abs(best - f)) best = b;
    return best;
  };
  const pitch = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); tr(n, { action: "rate", rate: 1 + x / 100 }); };
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => detail?.cues.find((c) => c.hotcue_slot === i));
  const hotFrames = hot.filter(Boolean).map((c) => c!.frame).sort((a, b) => a - b);
  const call = (dir: 1 | -1) => {
    const t = dir > 0 ? hotFrames.find((f) => f > pos + 10) : [...hotFrames].reverse().find((f) => f < pos - 10);
    if (t != null) tr(n, { action: "seek", frame: t });
  };
  const pad = async (i: number) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && shift) { await api.deleteCue(c.id); reload(); }
      else if (c) tr(n, { action: "seek", frame: c.frame });
      else { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); }
    } catch (e) { notify(errText(e), "err"); }
  };
  const loopBeats = (k: number) => {
    if (d?.loop_active) {  // while looping: 4 BEAT halves, 8 BEAT doubles
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * (k === 4 ? 0.5 : 2);
      if (len > sr * 0.01 && a + len < d.duration_s * sr) tr(n, { action: "loop_set", start: a, end: a + len });
    } else tr(n, { action: "loop", beats: k });
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d?.grid_valid ? Math.floor(d.beat) : null;
  const tempoReset = useRef<number | null>(null);
  const resetTempo = () => {  // TEMPO RESET returns gradually to the original tempo
    if (!d) return;
    if (tempoReset.current) window.clearInterval(tempoReset.current);
    let r = d.rate;
    tempoReset.current = window.setInterval(() => {
      r += (1 - r) * 0.35;
      if (Math.abs(r - 1) < 0.0005) { r = 1; window.clearInterval(tempoReset.current!); tempoReset.current = null; }
      tr(n, { action: "rate", rate: r });
    }, 40);
  };
  useEffect(() => () => { if (tempoReset.current) window.clearInterval(tempoReset.current); }, []);

  return (
    <section className="lic cdj" aria-label={`Deck ${n + 1}`} style={{ ["--deck" as any]: color }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <div className="cdj-top">
        <div className="cdj-src">
          <div className="usb" title={NA("media slots — tracks come from the Library")}>USB 1</div>
          <div className="usb" title={NA("media slots — tracks come from the Library")}>USB 2</div>
          <HwButton shape="small" onClick={() => go?.("library")} title="Open the Library">SOURCE</HwButton>
          <HwButton shape="small" onClick={() => go?.("library")} title="Browse tracks in the Library">BROWSE</HwButton>
          <HwButton shape="small" disabled title={NA("tag list")}>TAG LIST</HwButton>
          <HwButton shape="small" onClick={() => go?.("set")} title="Playlists are sets in SUBMOTIF">PLAYLIST</HwButton>
          <HwButton shape="small" onClick={() => go?.("library")} title="Search the Library">SEARCH</HwButton>
          <HwButton shape="small" disabled title={NA("unit menu")}>MENU</HwButton>
        </div>
        <div className="cdj-screen">
          <div className="ts-head">
            <span className="ts-deck" style={{ background: color }}>{n + 1}</span>
            <div className="ts-track"><b>{d?.title ?? "No track loaded"}</b><span>{detail?.summary.artist ?? ""}</span></div>
            <div className="ts-key">{detail?.summary.camelot ?? "—"}</div>
            <div className="ts-bpm num"><b>{d?.bpm ? d.bpm.toFixed(1) : "—"}</b><span>{`${pitch >= 0 ? "+" : ""}${pitch.toFixed(2)}%`} ±{range === 50 ? "WIDE" : range}</span></div>
          </div>
          <div className="ts-flags">
            {d?.is_master && <span className="m">MASTER</span>}{d?.sync && <span className="s">BEAT SYNC</span>}{d?.keylock && <span className="k">MT</span>}
            {d?.slip && <span className={d.slip_active ? "s blinkflag" : "s"}>SLIP</span>}{quantize && <span>QUANTIZE</span>}{d?.reverse && <span className="w">REV</span>}
            {d?.loop_active && <span className="l">LOOP</span>}
            <span className="grow" />
            <span className="num">{beatNo != null ? `BEAT ${Math.floor(beatNo / 4) + 1}.${((beatNo % 4) + 4) % 4 + 1}` : ""}</span>
            <span className="num">JUMP {jump}</span>
          </div>
          <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={86} beats={g?.beats} beatInBar={g?.beat_in_bar}
            cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
          <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "Load a track from the Library"} wf={detail?.waveform ?? null} height={30}
            frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => tr(n, { action: "seek", frame: f })} />
          <div className="ts-foot num">
            <span>{fmtTime(d?.position_s)}</span><span>−{fmtTime((d?.duration_s ?? 0) - (d?.position_s ?? 0))}</span>
            <span className="grow" />
            {hot.map((c, i) => <span key={i} className="ts-hc" style={{ background: c ? PAD[i] : "transparent", borderColor: PAD[i] }}>{"ABCDEFGH"[i]}</span>)}
          </div>
        </div>
        <div className="cdj-src right">
          <HwButton shape="small" onClick={() => go?.("library")}>BACK</HwButton>
          <HwButton shape="small" disabled title={NA("tag track")}>TAG TRACK</HwButton>
          <HwKnob label="Rotary" value={zoom} min={2} max={32} def={8} size={40} format={(x) => `zoom ${Math.round(x)}`} onChange={(x) => setZoom(Math.round(x))} />
          <HwButton shape="small" disabled title={NA("track filter")}>TRACK FILTER</HwButton>
          <HwButton shape="small" disabled title={NA("shortcut menu")}>SHORTCUT</HwButton>
        </div>
      </div>

      <div className="cdj-pads" role="group" aria-label="Hot cues">
        {hot.map((c, i) => (
          <HwButton key={i} shape="pad" color={PAD[i]} lit={!!c} disabled={!has} onClick={() => pad(i)}
            ariaLabel={c ? `Hot cue ${"ABCDEFGH"[i]} (SHIFT deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`}>HOT CUE {"ABCDEFGH"[i]}</HwButton>
        ))}
      </div>

      <div className="cdj-mid">
        <div className="cdj-left">
          <div className="cdj-row">
            <HwButton disabled={!has} lit={loopIn != null && !d?.loop_active} onClick={() => setLoopIn(snap(pos))}>LOOP IN<br /><small>CUE</small></HwButton>
            <HwButton disabled={!has || (loopIn == null && !d?.loop_active)} onClick={() => {
              if (!d) return;
              const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
              if (end > start + 16) tr(n, { action: "loop_set", start, end });
            }}>LOOP OUT</HwButton>
            <HwButton disabled={!has || !(d && d.loop_end_s > d.loop_start_s)} lit={d?.loop_active}
              onClick={() => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); }}>RELOOP<br /><small>EXIT</small></HwButton>
            <HwButton disabled={!d?.grid_valid} onClick={() => loopBeats(shift ? 8 : 4)} title="4-beat loop (SHIFT: 8); while looping 4 BEAT halves, SHIFT doubles">{shift ? "8 BEAT" : "4 BEAT"}</HwButton>
          </div>
          <div className="cdj-row">
            <HwButton shape="small" disabled={!hotFrames.length} onClick={() => call(-1)} ariaLabel="Cue call previous">◀ CALL</HwButton>
            <HwButton shape="small" disabled={!hotFrames.length} onClick={() => call(1)} ariaLabel="Cue call next">CALL ▶</HwButton>
            <HwButton shape="small" disabled title={NA("memory cue/loop store")}>DELETE</HwButton>
            <HwButton shape="small" disabled title={NA("memory cue/loop store")}>MEMORY</HwButton>
          </div>
          <div className="cdj-row">
            <HwButton shape="small" disabled={!has} onClick={() => tr(n, { action: "seek", frame: 0 })} ariaLabel="Track search back">|◀◀</HwButton>
            <HwButton shape="small" disabled title={NA("next track (load from the Library)")}>▶▶|</HwButton>
            <HwButton shape="small" disabled={!has} ariaLabel="Search back" onDown={() => tr(n, { action: "scratch", touch: true, speed: -4 })} onUp={() => tr(n, { action: "scratch", touch: false, speed: 0 })}>◀◀</HwButton>
            <HwButton shape="small" disabled={!has} ariaLabel="Search forward" onDown={() => tr(n, { action: "scratch", touch: true, speed: 4 })} onUp={() => tr(n, { action: "scratch", touch: false, speed: 0 })}>▶▶</HwButton>
          </div>
          <div className="cdj-row">
            <HwButton shape="small" disabled={!d?.grid_valid} onClick={() => (shift ? setJump((j) => Math.max(1, j / 2)) : tr(n, { action: "beat_jump", beats: -jump }))} ariaLabel={`Jump back ${jump} beats`}>◀ BEAT JUMP</HwButton>
            <HwButton shape="small" disabled={!d?.grid_valid} onClick={() => (shift ? setJump((j) => Math.min(64, j * 2)) : tr(n, { action: "beat_jump", beats: jump }))} ariaLabel={`Jump forward ${jump} beats`}>BEAT JUMP ▶</HwButton>
          </div>
          <div className="cdj-dir" role="radiogroup" aria-label="Direction">
            <span>DIRECTION</span>
            <button type="button" role="radio" aria-checked={!d?.reverse} className={!d?.reverse ? "on" : ""} disabled={!has} onClick={() => tr(n, { action: "reverse", on: false })}>FWD</button>
            <button type="button" role="radio" aria-checked={!!d?.reverse} className={d?.reverse ? "on rev" : ""} disabled={!has} onClick={() => tr(n, { action: "reverse", on: true })}>REV</button>
          </div>
          <div className="cdj-transport">
            <HwButton shape="round" className="cue" disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
              onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} ariaLabel="Cue">CUE</HwButton>
            <HwButton shape="round" className="play" disabled={!has} lit={d?.playing} blink={has && !d?.playing}
              onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize })} ariaLabel={d?.playing ? "Pause" : "Play"}><span className="pp">▶/❚❚</span></HwButton>
          </div>
        </div>

        <div className="cdj-jogwrap">
          <div className="cdj-jogtop">
            <HwButton shape="small" lit={d?.slip} blink={d?.slip_active} disabled={!has} onClick={() => tr(n, { action: "slip", on: !d?.slip })} ariaLabel="Slip">SLIP</HwButton>
            <HwButton shape="small" lit={quantize} onClick={() => setQuantize((q) => !q)} ariaLabel="Quantize">QUANTIZE</HwButton>
            <HwButton shape="small" lit={shift} onClick={() => setShift((s) => !s)} ariaLabel="Shift" title="SHIFT (latched): 8 BEAT, beat-jump size, delete hot cue">SHIFT</HwButton>
          </div>
          <Jog n={n} d={d} tr={(k, c) => tr(k, c.action === "scratch" ? { ...c, speed: c.speed * (0.5 + jogAdj) } : c)} vinyl={vinyl} color={color} size={310} />
          <div className="cdj-jogbot">
            <HwKnob label="Jog adjust" value={jogAdj} min={0} max={1} def={0.5} size={30} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")} onChange={setJogAdj} />
            <div className="cdj-dir" role="radiogroup" aria-label="Jog mode">
              <span>JOG MODE</span>
              <button type="button" role="radio" aria-checked={vinyl} className={vinyl ? "on" : ""} onClick={() => setVinyl(true)}>VINYL</button>
              <button type="button" role="radio" aria-checked={!vinyl} className={!vinyl ? "on" : ""} onClick={() => setVinyl(false)}>CDJ</button>
            </div>
            <HwButton shape="small" disabled title={NA("vinyl start/brake time")}>SPEED ADJ</HwButton>
          </div>
        </div>

        <div className="cdj-right">
          <HwButton disabled={!has} lit={d?.sync} onClick={() => tr(n, { action: "sync", on: !d?.sync })} ariaLabel="Sync">BEAT SYNC<br /><small>INST.DOUBLES</small></HwButton>
          <HwButton disabled={!has} lit={d?.is_master} onClick={() => tr(n, { action: "master" })} ariaLabel="Tempo master">MASTER</HwButton>
          <HwButton disabled title={NA("key shift independent of tempo")}>KEY SYNC</HwButton>
          <HwButton shape="small" onClick={() => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length])} ariaLabel={`Tempo range ${range === 50 ? "wide" : range}`}
            title="Tempo range ±6/±10/±16/WIDE (WIDE is limited to ±50% by the engine)">TEMPO ±6/10/16/WIDE</HwButton>
          <HwButton shape="small" disabled={!has} lit={d?.keylock} onClick={() => tr(n, { action: "keylock", on: !d?.keylock })} title="MASTER TEMPO: keep the original key">Key lock</HwButton>
          <div className="hw-tempo">
            <HwFader label={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent ticks={10}
              length={220} disabled={!has || d?.sync} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} onChange={setPitch} />
          </div>
          <HwButton shape="small" disabled={!has || d?.sync} onClick={resetTempo} title="TEMPO RESET: back to the original tempo">TEMPO RESET</HwButton>
        </div>
      </div>
    </section>
  );
}
