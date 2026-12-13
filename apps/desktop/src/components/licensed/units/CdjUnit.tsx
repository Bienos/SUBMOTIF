// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) flagship media player face.
// Geometry: SUBMOTIF Studio01 reference rig (screen, pads, loop row, jog, tempo, transport) completed with the
// published control list (source/browse row, header buttons, call/memory, track search/search, direction,
// beat jump, quantize, key sync, tempo range, tempo reset). Enabled controls drive the engine; the rest are
// disabled with the reason.
import { useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import layout from "../layouts/player.json";
import type { Tr } from "../../hardware/PlayerFace";

const PAD = ["#ff2d55", "#ff8a1c", "#ffd60a", "#30d158", "#00c7be", "#0a84ff", "#7d5cff", "#ff4fd8"];
const RANGES = [6, 10, 16, 50];
const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;

export function CdjUnit({ n, d, tr, color }: { n: number; d?: DeckView; tr: Tr; color: string }) {
  const { notify, go } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false);
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [jump, setJump] = useState(16);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [zoom, setZoom] = useState(8);
  const [remain, setRemain] = useState(false);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
  const snap = (f: number) => {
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
  const pad = async (i: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && (del || shift)) { await api.deleteCue(c.id); reload(); }
      else if (c) tr(n, { action: "seek", frame: c.frame });
      else { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); }
    } catch (e) { notify(errText(e), "err"); }
  };
  const loopBeats = (k: number) => {
    if (d?.loop_active) {
      const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * (k === 4 ? 0.5 : 2);
      if (len > sr * 0.01 && a + len < d.duration_s * sr) tr(n, { action: "loop_set", start: a, end: a + len });
    } else tr(n, { action: "loop", beats: k });
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d?.grid_valid ? Math.floor(d.beat) : null;
  const resetTimer = useRef<number | null>(null);
  const resetTempo = () => {
    if (!d) return;
    if (resetTimer.current) window.clearInterval(resetTimer.current);
    let r = d.rate;
    resetTimer.current = window.setInterval(() => {
      r += (1 - r) * 0.35;
      if (Math.abs(r - 1) < 0.0005) { r = 1; window.clearInterval(resetTimer.current!); resetTimer.current = null; }
      tr(n, { action: "rate", rate: r });
    }, 40);
  };
  useEffect(() => () => { if (resetTimer.current) window.clearInterval(resetTimer.current); }, []);
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const btn = (x: number, y: number, w: number, h: number, label: string, extra: Record<string, any> = {}) =>
    <SPush key={label + x + y} x={x} y={y} w={w} h={h} label={label} size={h >= 15 ? 6 : 5} {...extra} />;

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Unit w={layout.w} h={layout.h} bg={layout.bg} label={`Deck ${n + 1}`} className="lic-unit">
        <Label x={16} y={24} size={10} fill="#eef0f1" anchor="start" weight={800}>CDJ-3000X</Label>
        <rect x={130} y={15} width={30} height={9} rx={1.5} fill="#07090a" stroke="#3a3e41" strokeWidth={0.6}><title>{NA("USB/SD media — tracks come from the Library")}</title></rect>
        <Label x={145} y={21.5} size={4.2} fill="#6f777b">USB</Label>
        {btn(182, 14, 28, 10, "TRACK FILTER", { ...dead("track filter"), size: 3.8 })}
        {btn(212, 14, 26, 10, "SHORTCUT", { ...dead("shortcut menu"), size: 3.8 })}
        {btn(240, 14, 22, 10, "BACK", { onClick: () => go?.("library"), size: 4.2 })}
        {btn(264, 14, 26, 10, "TAG TRACK", { ...dead("tag track"), size: 3.8 })}

        <SScreen x={21} y={37} w={277} h={125}>
          <div className="cdjs">
            <div className="cdjs-top">
              <span className="cdjs-deck" style={{ background: color }}>{n + 1}</span>
              <div className="cdjs-track"><b>{d?.title ?? "No track loaded"}</b><span>{detail?.summary.artist ?? (has ? "" : "Load a track from the Library")}</span></div>
              <span className="cdjs-key">{detail?.summary.camelot ?? "—"}</span>
              <div className="cdjs-bpm"><b>{d?.bpm ? d.bpm.toFixed(1) : "—"}</b><span>{`${pitch >= 0 ? "+" : ""}${pitch.toFixed(2)}%`} <em>±{range === 50 ? "WIDE" : range}</em>{d?.keylock && <i>MT</i>}</span></div>
            </div>
            <div className="cdjs-flags">
              {d?.is_master && <span className="m">MASTER</span>}{d?.sync && <span className="s">SYNC</span>}{quantize && <span>QUANTIZE</span>}
              {d?.slip && <span className={d.slip_active ? "s blink" : "s"}>SLIP</span>}{d?.reverse && <span className="w">REV</span>}{d?.loop_active && <span className="l">LOOP</span>}
              <span className="grow" />{beatNo != null && <span className="beat">{[0, 1, 2, 3].map((b) => <i key={b} className={((beatNo % 4) + 4) % 4 === b ? "on" : ""} />)}</span>}
              <span>BEAT JUMP {jump}</span>
            </div>
            <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={52} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
              cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
            <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={17} resolution={4}
              frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => tr(n, { action: "seek", frame: f })} />
            <div className="cdjs-bot">
              <button type="button" onClick={() => setRemain((r) => !r)} aria-label="Time mode">{remain ? `−${fmtTime((d?.duration_s ?? 0) - (d?.position_s ?? 0))}` : fmtTime(d?.position_s)}<small>{remain ? "REMAIN" : "ELAPSED"}</small></button>
              <span className="grow" />
              {hot.map((c, i) => <span key={i} className="hc" style={{ borderColor: PAD[i], background: c ? PAD[i] : "transparent" }}>{"ABCDEFGH"[i]}</span>)}
            </div>
          </div>
        </SScreen>

        {[["SOURCE", () => go?.("library")], ["BROWSE", () => go?.("library")], ["TAG LIST", null], ["PLAYLIST", () => go?.("set")], ["SEARCH", () => go?.("library")], ["MENU", null]].map(([l, f], i) =>
          btn(310, 33 + i * 17, 27, 14, l as string, f ? { onClick: f } : dead((l as string).toLowerCase())))}
        <SKnob x={323} y={148} r={11} label="ROTARY" value={zoom} min={2} max={32} def={8} onChange={(x) => setZoom(Math.round(x))} format={(x) => `zoom ${Math.round(x)} beats`} />

        {hot.map((c, i) => (
          <SPush key={i} x={17 + i * 37} y={177} w={32} h={19} label={"ABCDEFGH"[i]} color={PAD[i]} ring={PAD[i]} lit={!!c} disabled={!has}
            aria={c ? `Hot cue ${"ABCDEFGH"[i]} (shift deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`} onClick={(e) => pad(i, e.shiftKey)} size={7} textColor={PAD[i]} />
        ))}

        {btn(17, 207, 49, 15, "LOOP IN / CUE", { disabled: !has, lit: loopIn != null && !d?.loop_active, onClick: () => setLoopIn(snap(pos)), size: 5.2 })}
        {btn(74, 207, 49, 15, "LOOP OUT", { disabled: !has || (loopIn == null && !d?.loop_active), onClick: () => {
          if (!d) return;
          const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
          if (end > start + 16) tr(n, { action: "loop_set", start, end });
        } })}
        {btn(131, 207, 49, 15, "RELOOP / EXIT", { disabled: !has || !(d && d.loop_end_s > d.loop_start_s), lit: d?.loop_active, size: 5.2,
          onClick: () => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); } })}
        {btn(188, 207, 49, 15, shift ? "8 BEAT" : "4 BEAT", { disabled: !d?.grid_valid, onClick: () => loopBeats(shift ? 8 : 4), title: "4-beat loop (SHIFT 8); while looping halves / doubles" })}
        {btn(267, 207, 59, 15, "SLIP", { disabled: !has, lit: d?.slip, blink: d?.slip_active, aria: "Slip", onClick: () => tr(n, { action: "slip", on: !d?.slip }) })}
        {btn(17, 224, 24, 12, "◀ CALL", { disabled: !hotFrames.length, aria: "Cue call previous", onClick: () => call(-1) })}
        {btn(43, 224, 24, 12, "CALL ▶", { disabled: !hotFrames.length, aria: "Cue call next", onClick: () => call(1) })}
        {btn(69, 224, 26, 12, "DELETE", dead("memory cue store"))}
        {btn(97, 224, 26, 12, "MEMORY", dead("memory cue store"))}
        {btn(127, 224, 28, 12, "QUANTIZE", { lit: quantize, aria: "Quantize", onClick: () => setQuantize((q) => !q), size: 4.6 })}
        {btn(157, 224, 24, 12, "SHIFT", { lit: shift, aria: "Shift", onClick: () => setShift((s) => !s), title: "SHIFT (latched): 8 BEAT, beat-jump size, delete hot cue" })}

        <Label x={36} y={243} size={4.4}>TRACK SEARCH</Label>
        {btn(17, 245, 18, 13, "|◀◀", { disabled: !has, aria: "Track search back", onClick: () => tr(n, { action: "seek", frame: 0 }) })}
        {btn(37, 245, 18, 13, "▶▶|", dead("next track — load from the Library"))}
        <Label x={36} y={265} size={4.4}>SEARCH</Label>
        {btn(17, 267, 18, 13, "◀◀", { disabled: !has, aria: "Search back", onDown: () => tr(n, { action: "scratch", touch: true, speed: -4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}
        {btn(37, 267, 18, 13, "▶▶", { disabled: !has, aria: "Search forward", onDown: () => tr(n, { action: "scratch", touch: true, speed: 4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}
        <Label x={36} y={288} size={4.4}>DIRECTION</Label>
        {btn(17, 290, 38, 10, "FWD", { disabled: !has, lit: has && !d?.reverse, aria: "Direction forward", onClick: () => tr(n, { action: "reverse", on: false }) })}
        {btn(17, 301, 38, 10, "REV", { disabled: !has, lit: d?.reverse, color: "#ff3b30", aria: "Direction reverse", onClick: () => tr(n, { action: "reverse", on: true }) })}
        <Label x={36} y={318} size={4.4}>BEAT JUMP {jump}</Label>
        {btn(17, 320, 18, 13, "◀", { disabled: !d?.grid_valid, aria: `Jump back ${jump} beats`, onClick: () => (shift ? setJump((j) => Math.max(1, j / 2)) : tr(n, { action: "beat_jump", beats: -jump })) })}
        {btn(37, 320, 18, 13, "▶", { disabled: !d?.grid_valid, aria: `Jump forward ${jump} beats`, onClick: () => (shift ? setJump((j) => Math.min(64, j * 2)) : tr(n, { action: "beat_jump", beats: jump })) })}

        <SJog cx={161} cy={342} r={100} innerR={43} n={n} d={d} tr={tr} vinyl={vinyl} sensitivity={0.5 + jogAdj} color={color} />

        <SKnob x={319} y={242} r={11} label="JOG ADJUST" value={jogAdj} min={0} max={1} def={0.5} onChange={setJogAdj} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")} />
        <SKnob x={276} y={246} r={8} label="SPEED ADJ" value={0.5} min={0} max={1} def={0.5} disabled title={NA("vinyl start/brake time")} labelBelow={5} />
        {btn(295, 265, 36, 15, vinyl ? "VINYL" : "CDJ", { lit: vinyl, aria: "Jog mode", onClick: () => setVinyl((v) => !v), title: "JOG MODE: VINYL / CDJ" })}
        {btn(295, 288, 36, 15, "BEAT SYNC", { disabled: !has, lit: d?.sync, aria: "Sync", onClick: () => tr(n, { action: "sync", on: !d?.sync }), size: 5.4 })}
        {btn(295, 310, 36, 15, "MASTER", { disabled: !has, lit: d?.is_master, aria: "Tempo master", onClick: () => tr(n, { action: "master" }) })}
        {btn(295, 330, 36, 12, "KEY SYNC", dead("key shift independent of tempo"))}
        <SFader x={312} y={360} w={6} h={76} aria={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
          onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} capw={24} caph={13} />
        <Label x={315} y={352} size={5}>TEMPO</Label>
        {btn(289, 445, 44, 12, `±${range === 50 ? "WIDE" : range}`, { aria: `Tempo range ${range}`, onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO RANGE ±6/10/16/WIDE (WIDE limited to ±50%)" })}
        {btn(289, 465, 44, 14, "MASTER TEMPO", { disabled: !has, lit: d?.keylock, aria: "Key lock", onClick: () => tr(n, { action: "keylock", on: !d?.keylock }), size: 5 })}
        {btn(240, 465, 44, 14, "TEMPO RESET", { disabled: !has || d?.sync, onClick: resetTempo, size: 5 })}

        <SPush cx={34} cy={425} r={18} label="CUE" color="#f2bd6e" ring="#f2bd6e" size={9} aria="Cue" disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
          onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} />
        <SPush cx={34} cy={466} r={18} label="▶/❚❚" color="#a9e4ae" ring="#a9e4ae" size={8} aria={d?.playing ? "Pause" : "Play"} disabled={!has} lit={d?.playing} blink={has && !d?.playing}
          onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize })} />
      </Unit>
    </div>
  );
}
