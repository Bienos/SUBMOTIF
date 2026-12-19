// Media-player face: screen, hot cue pads, loop section, beat jump, jog wheel (vinyl scratch / pitch bend),
// tempo fader with range, CUE and PLAY/PAUSE. Generic SUBMOTIF design; every control drives the engine.
import { useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail, TransportCmd } from "../../api";
import { useApp } from "../../ctx";
import { Waveform } from "../Waveform";
import { AnticipationLane } from "../AnticipationLane";
import type { LanePoint } from "../../api";
import { HwButton, HwFader, Screw } from "./Hw";

const PAD_COLORS = ["#e2453c", "#f08a2e", "#f2d22e", "#62d26f", "#33c4c4", "#3f7cf0", "#9a5cf0", "#e65bbd"];
const RANGES = [6, 10, 16, 50];
const RPM_DEG_PER_S = 200; // 33⅓ rpm platter

export type Tr = (deck: number, c: TransportCmd) => void;

export function PlayerFace({ n, d, tr, color, compact, lane }: { n: number; d?: DeckView; tr: Tr; color: string; compact?: boolean;
  /** Anticipation lane (advisory model estimates) and the suggested entry frame on this deck */ lane?: { points: LanePoint[]; mark: number | null } }) {
  const { notify } = useApp();
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [remain, setRemain] = useState(false);
  const [range, setRange] = useState(() => Number(localStorage.getItem(`deck${n}.range`) ?? 10));
  const [zoom, setZoom] = useState(8);
  const [jump, setJump] = useState(16);
  const [vinyl, setVinyl] = useState(() => localStorage.getItem(`deck${n}.jog`) !== "bend");
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const loadDetail = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { loadDetail(); setLoopIn(null); }, [d?.asset_id]);

  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const fpb = detail?.grid?.frames_per_beat ?? sr / 2;
  const hostPitch = d && !d.sync ? (d.rate - 1) * 100 : d ? (d.rate - 1) * 100 : 0;
  const pitch = local && Date.now() - local.at < 500 ? local.v : hostPitch;
  const setPitch = (x: number) => { setLocal({ v: x, at: Date.now() }); tr(n, { action: "rate", rate: 1 + x / 100 }); };
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => detail?.cues.find((c) => c.hotcue_slot === i));
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d && d.grid_valid ? Math.floor(d.beat) : null;
  const loopKnown = !!d && d.loop_end_s > d.loop_start_s;

  const pad = async (slot: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[slot];
    try {
      if (c && del) { await api.deleteCue(c.id); loadDetail(); }
      else if (c) tr(n, { action: "seek", frame: c.frame });
      else { await api.setHotcue(d.asset_id, slot, pos); loadDetail(); }
    } catch (e) { notify(errText(e), "err"); }
  };
  const loopOut = () => {
    if (!d) return;
    if (loopIn != null && pos > loopIn + 16) { tr(n, { action: "loop_set", start: loopIn, end: pos }); return; }
    if (d.loop_active && pos > d.loop_start_s * sr) tr(n, { action: "loop_set", start: d.loop_start_s * sr, end: pos });
  };
  const resize = (k: number) => {
    if (!d || !loopKnown) return;
    const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
    if (len < sr * 0.01 || a + len > (d.duration_s * sr)) return;
    tr(n, { action: "loop_set", start: a, end: a + len });
  };

  return (
    <section className={`hw-face player${compact ? " compact" : ""}`} aria-label={`Deck ${n + 1}`} style={{ ["--deck" as any]: color }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Screw pos="tl" /><Screw pos="tr" /><Screw pos="bl" /><Screw pos="br" />
      <header className="hw-head"><span className="brand">SUBMOTIF</span><span className="model">MEDIA PLAYER</span><span className="deckno" style={{ color }}>DECK {n + 1}</span></header>

      <div className="hw-screen-row">
        <div className="hw-screen">
          <div className="scr-top">
            <span className="scr-src">LOCAL</span>
            {d?.is_master && <span className="scr-flag m">MASTER</span>}
            {d?.sync && <span className="scr-flag s">SYNC</span>}
            {d?.keylock && <span className="scr-flag k">KEY LOCK</span>}
            {d?.loop_active && <span className="scr-flag l">LOOP</span>}
            {d?.slip && <span className={`scr-flag s${d.slip_active ? " blinkflag" : ""}`}>SLIP</span>}
            {d?.reverse && <span className="scr-flag w">REV</span>}
            {has && !d?.grid_valid && <span className="scr-flag w">NO GRID</span>}
            <span className="grow" />
            <span className="scr-deck" style={{ color }}>{n + 1}</span>
          </div>
          <div className="scr-title" title={d?.title ?? ""}>{d?.title ?? <span className="muted">Empty — load from Library or drag a track here</span>}</div>
          <div className="scr-meta">
            <span>{detail?.summary.artist ?? (has ? "Unknown artist" : "")}</span>
            <span className="grow" />
            {detail?.summary.camelot && <span className="scr-key">KEY {detail.summary.camelot}</span>}
          </div>
          <div className="scr-nums">
            <button type="button" className="scr-time num" onClick={() => setRemain((r) => !r)} aria-label="Toggle elapsed or remaining time">
              <small>{remain ? "REMAIN" : "TIME"}</small>{remain ? `−${fmtTime((d?.duration_s ?? 0) - (d?.position_s ?? 0))}` : fmtTime(d?.position_s)}
            </button>
            <div className="scr-beat" aria-label="Beat in bar">
              {[0, 1, 2, 3].map((b) => <span key={b} className={beatNo != null && ((beatNo % 4) + 4) % 4 === b ? "on" : ""} />)}
              <small className="num">{beatNo != null ? `${Math.floor(beatNo / 4) + 1}.${(((beatNo % 4) + 4) % 4) + 1}` : "–"}</small>
            </div>
            <div className="scr-bpm num"><small>BPM</small>{d?.bpm ? d.bpm.toFixed(1) : "—"}
              <span className="scr-pitch">{`${pitch >= 0 ? "+" : ""}${pitch.toFixed(2)}%`} <em>±{range === 50 ? "WIDE" : range}</em></span></div>
          </div>
          <Waveform label={`Deck ${n + 1} overview`} placeholder={has ? undefined : "No track loaded"} wf={detail?.waveform ?? null} height={compact ? 24 : 34}
            frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => tr(n, { action: "seek", frame: f })} />
          <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={compact ? 40 : 64}
            beats={detail?.grid?.beats} beatInBar={detail?.grid?.beat_in_bar} cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos}
            view={[pos - fpb * zoom, pos + fpb * zoom]} />
          {lane && has && <AnticipationLane points={lane.points} view={[pos - fpb * zoom, pos + fpb * zoom]} mark={lane.mark} color={color} height={compact ? 10 : 14} />}
        </div>
        <div className="hw-side">
          <HwButton shape="small" onClick={() => setZoom((z) => (z >= 32 ? 4 : z * 2))} title="Beat view zoom" ariaLabel={`Zoom ${zoom} beats`}>ZOOM<br />{zoom}</HwButton>
          <HwButton shape="small" onClick={() => setRemain((r) => !r)} lit={remain} title="Elapsed / remaining">TIME</HwButton>
          <HwButton shape="small" lit={vinyl} onClick={() => { setVinyl((x) => { localStorage.setItem(`deck${n}.jog`, x ? "bend" : "vinyl"); return !x; }); }}
            title="Jog mode: VINYL = touching the top scratches; BEND = the jog only bends pitch" ariaLabel={`Jog mode ${vinyl ? "vinyl" : "bend"}`}>JOG<br />{vinyl ? "VINYL" : "BEND"}</HwButton>
        </div>
      </div>

      <div className="hw-pads" role="group" aria-label="Hot cues">
        {hot.map((c, i) => (
          <HwButton key={i} shape="pad" color={PAD_COLORS[i]} lit={!!c} disabled={!has} ariaLabel={c ? `Hot cue ${"ABCDEFGH"[i]} (shift-click deletes)` : `Set hot cue ${"ABCDEFGH"[i]}`}
            title={c ? `Jump to ${fmtTime(c.frame / sr)} · Shift-click deletes` : "Set a hot cue at the current position"}
            onClick={(e) => pad(i, e.shiftKey)}>{"ABCDEFGH"[i]}</HwButton>
        ))}
      </div>

      <div className="hw-loop" role="group" aria-label="Loop">
        <HwButton disabled={!has} lit={loopIn != null && !d?.loop_active} onClick={() => setLoopIn(pos)} title="Mark loop start">IN</HwButton>
        <HwButton disabled={!has || (loopIn == null && !d?.loop_active)} onClick={loopOut} title="Set loop end here and start looping">OUT</HwButton>
        <HwButton disabled={!has || !loopKnown} lit={d?.loop_active} onClick={() => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); }}
          title="Exit the loop, or jump back into the last loop">{d?.loop_active ? "EXIT" : "RELOOP"}</HwButton>
        <HwButton disabled={!d?.grid_valid} onClick={() => tr(n, { action: "loop", beats: 4 })} title="Beat-quantised 4-beat loop">4 BEAT</HwButton>
        <HwButton disabled={!d?.loop_active} onClick={() => resize(0.5)} title="Halve the loop">½×</HwButton>
        <HwButton disabled={!d?.loop_active} onClick={() => resize(2)} title="Double the loop">2×</HwButton>
        {[1, 2, 8, 16].map((b) => <HwButton key={b} shape="small" disabled={!d?.grid_valid} onClick={() => tr(n, { action: "loop", beats: b })} ariaLabel={`${b} beat loop`}>{b}</HwButton>)}
      </div>

      <div className="hw-deck-body">
        <div className="hw-col left">
          <div className="hw-jump" role="group" aria-label="Search and beat jump">
            <div className="hw-pair">
              <HwButton disabled={!has} ariaLabel="Search back" title="Hold: fast search backwards"
                onDown={() => tr(n, { action: "scratch", touch: true, speed: -4 })} onUp={() => tr(n, { action: "scratch", touch: false, speed: 0 })}>◀◀</HwButton>
              <HwButton disabled={!has} ariaLabel="Search forward" title="Hold: fast search forwards"
                onDown={() => tr(n, { action: "scratch", touch: true, speed: 4 })} onUp={() => tr(n, { action: "scratch", touch: false, speed: 0 })}>▶▶</HwButton>
            </div>
            <div className="hw-pair">
              <HwButton disabled={!d?.grid_valid} onClick={() => tr(n, { action: "beat_jump", beats: -jump })} ariaLabel={`Jump back ${jump} beats`}>◀ JUMP</HwButton>
              <HwButton disabled={!d?.grid_valid} onClick={() => tr(n, { action: "beat_jump", beats: jump })} ariaLabel={`Jump forward ${jump} beats`}>JUMP ▶</HwButton>
            </div>
            <HwButton shape="small" onClick={() => setJump((j) => (j >= 32 ? 1 : j * 2))} title="Beat jump size" ariaLabel={`Beat jump size ${jump}`}>{jump} BEATS</HwButton>
            <div className="hw-pair">
              <HwButton shape="small" disabled={!has} lit={d?.slip} blink={d?.slip_active} ariaLabel="Slip" pressed={d?.slip}
                title="SLIP: while you scratch, reverse or loop, the track keeps running underneath; playback resumes there"
                onClick={() => tr(n, { action: "slip", on: !d?.slip })}>SLIP</HwButton>
              <HwButton shape="small" disabled={!has} lit={d?.reverse} color="#e2453c" ariaLabel="Reverse" pressed={d?.reverse}
                title="REV: play backwards at the current tempo" onClick={() => tr(n, { action: "reverse", on: !d?.reverse })}>REV</HwButton>
            </div>
          </div>
          <div className="hw-transport">
            <HwButton shape="round" className="cue" disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
              onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} ariaLabel="Cue">CUE</HwButton>
            <HwButton shape="round" className="play" disabled={!has} lit={d?.playing} blink={has && !d?.playing}
              onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize: true })} ariaLabel={d?.playing ? "Pause" : "Play"}>
              <span className="pp">▶/❚❚</span></HwButton>
          </div>
        </div>
        <Jog n={n} d={d} tr={tr} vinyl={vinyl} color={color} size={compact ? 128 : 210} />
        <div className="hw-col right">
          <HwButton disabled={!has} lit={d?.sync} onClick={() => tr(n, { action: "sync", on: !d?.sync })} ariaLabel="Sync">SYNC</HwButton>
          <HwButton disabled={!has} lit={d?.is_master} onClick={() => tr(n, { action: "master" })} ariaLabel="Tempo master">MASTER</HwButton>
          <HwButton disabled={!has} lit={d?.keylock} onClick={() => tr(n, { action: "keylock", on: !d?.keylock })} title="Keep the original pitch when the tempo changes">Key lock</HwButton>
          <HwButton shape="small" onClick={() => setRange((r) => { const x = RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]; localStorage.setItem(`deck${n}.range`, String(x)); return x; })}
            title="Tempo fader range" ariaLabel={`Tempo range ${range === 50 ? "wide" : "±" + range + "%"}`}>±{range === 50 ? "WIDE" : range}</HwButton>
          <div className="hw-tempo">
            <span className="tl">−</span>
            <HwFader label={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent ticks={8}
              length={compact ? 110 : 170} disabled={!has || d?.sync} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} onChange={setPitch} />
            <span className="tl">+</span>
          </div>
        </div>
      </div>
      {!compact && <footer className="hw-foot">{d?.keylock
        ? `Key lock: pitch held at any tempo (${d.keylock_latency_ms.toFixed(0)} ms look-ahead, beat timing unchanged)`
        : vinyl ? "Vinyl jog: touch the platter top to scratch, turn the edge to bend pitch" : "Bend jog: turning nudges the tempo; when paused it scrubs"}</footer>}
    </section>
  );
}

/** Jog wheel. Top touch (vinyl mode, or any touch while paused) = scratch: the platter speed drives the engine read
 *  head forwards/backwards. Edge (or bend mode) = pitch bend while playing (temporary tempo offset). */
export function Jog({ n, d, tr, vinyl, color, size }: { n: number; d?: DeckView; tr: Tr; vinyl: boolean; color: string; size: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ mode: "scratch" | "bend"; a: number; t: number; idle: number | null; sent: number } | null>(null);
  const [touch, setTouch] = useState<"scratch" | "bend" | null>(null);
  const has = !!d?.has_track;
  const angleOf = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    return { a: (Math.atan2(y, x) * 180) / Math.PI, rr: Math.hypot(x, y) / (r.width / 2) };
  };
  const send = (mode: "scratch" | "bend", degPerS: number) => {
    if (mode === "scratch") tr(n, { action: "scratch", touch: true, speed: Math.max(-8, Math.min(8, degPerS / RPM_DEG_PER_S)) });
    else tr(n, { action: "nudge", amount: Math.max(-0.1, Math.min(0.1, degPerS / 4000)) });
  };
  const idleReset = () => {
    const s = st.current;
    if (!s) return;
    if (s.idle) window.clearTimeout(s.idle);
    s.idle = window.setTimeout(() => { const c = st.current; if (c) { send(c.mode, 0); } }, 60);
  };
  const down = (e: React.PointerEvent) => {
    if (!has) return;
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ }
    const { a, rr } = angleOf(e);
    if (rr > 1.02) return;
    const mode: "scratch" | "bend" = !d?.playing || (vinyl && rr < 0.78) ? "scratch" : "bend";
    st.current = { mode, a, t: performance.now(), idle: null, sent: 0 };
    setTouch(mode);
    if (mode === "scratch") tr(n, { action: "scratch", touch: true, speed: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s) return;
    const { a } = angleOf(e);
    const now = performance.now();
    let da = a - s.a;
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    const dt = Math.max(1, now - s.t);
    if (now - s.sent >= 15) { send(s.mode, (da / dt) * 1000); s.sent = now; s.a = a; s.t = now; }
    idleReset();
  };
  const up = () => {
    const s = st.current;
    if (!s) return;
    if (s.idle) window.clearTimeout(s.idle);
    if (s.mode === "scratch") tr(n, { action: "scratch", touch: false, speed: 0 });
    else tr(n, { action: "nudge", amount: 0 });
    st.current = null;
    setTouch(null);
  };
  useEffect(() => () => { if (st.current) up(); }, []);
  const rot = ((d?.position_s ?? 0) * RPM_DEG_PER_S) % 360;
  return (
    <div ref={ref} className={`hw-jog${touch ? " touched" : ""}${has ? "" : " off"}`} style={{ width: "100%", maxWidth: size, aspectRatio: "1 / 1" }} role="slider" tabIndex={0}
      aria-label={`Deck ${n + 1} jog wheel`} aria-valuetext={`${fmtTime(d?.position_s)}`} aria-valuenow={Number((d?.position_s ?? 0).toFixed(1))}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyDown={(e) => {
        if (!has) return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          const s = e.key === "ArrowRight" ? 1 : -1;
          if (d?.playing) { tr(n, { action: "nudge", amount: 0.04 * s }); }
          else tr(n, { action: "seek", frame: Math.max(0, (d?.position_frames ?? 0) + s * 441) });
          e.preventDefault();
        }
      }}
      onKeyUp={(e) => { if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && d?.playing) tr(n, { action: "nudge", amount: 0 }); }}>
      <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden>
        <circle cx="100" cy="100" r="99" fill="#0a0a0a" />
        <circle cx="100" cy="100" r="96" fill="url(#hw-ring)" />
        {Array.from({ length: 120 }, (_, i) => i * 3).map((a) => {
          const [x0, y0] = pt(100, 100, 95, a), [x1, y1] = pt(100, 100, a % 30 === 0 ? 88 : 91, a);
          return <line key={a} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#1d1d1d" strokeWidth={a % 30 === 0 ? 1.4 : 0.7} />;
        })}
        <circle cx="100" cy="100" r="86" fill="url(#hw-platter)" stroke="#060606" strokeWidth={2} />
        <g transform={`rotate(${rot} 100 100)`}>
          {[0, 1, 2, 3, 4, 5].map((k) => <circle key={k} cx="100" cy="100" r={80 - k * 6} fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth={1} />)}
          <rect x="98" y="16" width="4" height="22" rx="2" fill={color} />
        </g>
        <circle cx="100" cy="100" r="42" fill="#050505" stroke={touch ? color : "#2b2b2b"} strokeWidth={touch ? 2.5 : 1.5} />
        <text x="100" y="88" textAnchor="middle" className="jog-mode">{touch === "scratch" ? "SCRATCH" : touch === "bend" ? "BEND" : vinyl ? "VINYL" : "BEND"}</text>
        <text x="100" y="108" textAnchor="middle" className="jog-time">{fmtTime(d?.position_s)}</text>
        <circle cx="100" cy="100" r="36" fill="none" stroke="#1f1f1f" strokeWidth={3} />
        <circle cx="100" cy="100" r="36" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 36 * Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1))} 999`} transform="rotate(-90 100 100)" />
      </svg>
    </div>
  );
}

function pt(cx: number, cy: number, r: number, a: number) { const t = ((a - 90) * Math.PI) / 180; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r]; }
