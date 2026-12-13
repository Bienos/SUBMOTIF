import { useCallback, useEffect, useState } from "react";
import { api, DeckView, errText, fmtTime, TrackDetail, TransportCmd } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { Fader, Knob, Meter } from "../components/Controls";
import { Waveform } from "../components/Waveform";

/** Two or four decks and a four-band mixer. Every control maps to the host control registry. */
export default function Booth() {
  const { notify, info } = useApp();
  const t = useTelemetry(30);
  // Host values (shared with MIDI) are the truth; a local value only bridges the ~0.5 s while dragging.
  const [vals, setVals] = useState<Record<string, { v: number; at: number }>>({});
  const v = (id: string, target: number, def: number) => {
    const k = `${id}:${target}`, loc = vals[k];
    if (loc && Date.now() - loc.at < 500) return loc.v;
    return t?.controls?.[k] ?? loc?.v ?? def;
  };
  const set = useCallback((id: string, target: number, value: number) => {
    setVals((s) => ({ ...s, [`${id}:${target}`]: { v: value, at: Date.now() } }));
    api.setControl(id, target, value).catch((e) => notify(errText(e), "err"));
  }, [notify]);
  const tr = (deck: number, c: TransportCmd) => api.transport(deck, c).catch((e) => notify(errText(e), "err"));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
      const d = t?.decks;
      if (e.key === "q") tr(0, d?.[0]?.playing ? { action: "pause" } : { action: "play", quantize: true });
      if (e.key === "p") tr(1, d?.[1]?.playing ? { action: "pause" } : { action: "play", quantize: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const decks = t?.decks ?? [];
  const [nDecks, setNDecks] = useState<number>(() => (localStorage.getItem("booth.decks") === "4" ? 4 : 2));
  const chans = Array.from({ length: nDecks }, (_, i) => i);
  const profileId = t?.controls?.["eq_profile:0"] ?? 0;
  const profile = info?.eq_profiles.find((p) => p.id === profileId) ?? info?.eq_profiles[0] ?? { id: 0, name: "", summary: "", bands: [] };
  const mixer = (
        <section className="panel" aria-label="Mixer" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
          <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
            {chans.map((ch) => (
              <div key={ch} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }} role="group" aria-label={`Channel ${ch + 1}`}>
                <div className="muted">CH {ch + 1}</div>
                <Knob label="Trim" value={v("trim", ch, 0)} min={-24} max={12} def={0} unit="dB" onChange={(x) => set("trim", ch, x)} />
                {profile.bands.map((b) => {
                  const floor = b.kill ? -26 : b.min;
                  return <Knob key={b.control} label={b.label} value={Math.max(v(b.control, ch, 0), b.min)} min={b.min} max={b.max} floor={b.kill ? floor : undefined} def={0}
                    format={(x) => (b.kill && x <= floor ? "kill" : `${x.toFixed(1)} dB`)} onChange={(x) => set(b.control, ch, b.kill && x <= floor ? -80 : x)} />;
                })}
                <button className="btn small" aria-pressed={v("cue", ch, 0) > 0.5} onClick={() => set("cue", ch, v("cue", ch, 0) > 0.5 ? 0 : 1)}>Cue</button>
                <div className="row" style={{ alignItems: "flex-end" }}>
                  <Fader label={`Fader ${ch + 1}`} value={v("fader", ch, 1)} onChange={(x) => set("fader", ch, x)} />
                  <Meter label={`Channel ${ch + 1} level`} peaks={[decks[ch]?.peak ?? 0]} />
                </div>
              </div>
            ))}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }} role="group" aria-label="Filter and master">
              <div className="muted">FILTER 1</div>
              <select aria-label="Filter 1 channel" value={chans.findIndex((c) => v("filter_assign", c, 0) === 1) + 1} onChange={(e) => {
                const ch = Number(e.target.value);
                [0, 1, 2, 3].forEach((c) => { if (c < nDecks || v("filter_assign", c, 0) !== 0) set("filter_assign", c, c + 1 === ch ? 1 : 0); });
              }}><option value={0}>off</option>{chans.map((c) => <option key={c} value={c + 1}>CH {c + 1}</option>)}</select>
              <select aria-label="Filter 1 mode" value={v("filter_mode", 0, 0)} onChange={(e) => set("filter_mode", 0, Number(e.target.value))}>
                <option value={0}>bypass</option><option value={1}>low-pass</option><option value={2}>band-pass</option><option value={4}>high-pass</option></select>
              <Knob label="Cutoff" value={Math.log10(v("filter_cutoff", 0, 1000))} min={Math.log10(20)} max={Math.log10(20000)} def={3} format={(x) => `${Math.round(10 ** x)} Hz`} onChange={(x) => set("filter_cutoff", 0, 10 ** x)} />
              <Knob label="Reso" value={v("filter_res", 0, 0.2)} min={0} max={1} def={0.2} onChange={(x) => set("filter_res", 0, x)} />
              <div className="muted" style={{ marginTop: 8 }}>MASTER</div>
              <Knob label="Level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} unit="dB" onChange={(x) => set("master_db", 0, x)} />
              <Knob label="Phones" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} unit="dB" onChange={(x) => set("cue_db", 0, x)} />
              <Knob label="Cue/Mst" value={v("cue_mix", 0, 0)} min={0} max={1} def={0} onChange={(x) => set("cue_mix", 0, x)} />
              <div className="row"><Meter label="Master level" peaks={t?.master_peak ?? [0, 0]} /><Meter label="Cue level" peaks={t?.cue_peak ?? [0, 0]} /></div>
            </div>
          </div>
          <div className="xfader" role="group" aria-label="Crossfader">
            <div className="row" style={{ justifyContent: "center" }}>
              {chans.map((ch) => <select key={ch} aria-label={`Channel ${ch + 1} crossfader assign`} value={v("xf_assign", ch, 0)} onChange={(e) => set("xf_assign", ch, Number(e.target.value))}>
                <option value={0}>CH{ch + 1} thru</option><option value={1}>CH{ch + 1} → A</option><option value={2}>CH{ch + 1} → B</option></select>)}
            </div>
            <input type="range" min={-1} max={1} step={0.01} value={v("xf_pos", 0, 0)} aria-label="Crossfader position" onChange={(e) => set("xf_pos", 0, Number(e.target.value))} onDoubleClick={() => set("xf_pos", 0, 0)} />
            <div className="muted" style={{ textAlign: "center" }}>Crossfader affects only channels assigned to A or B</div>
          </div>
        </section>
  );
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Booth</h1>
        {t?.device_is_null && <span className="badge warn">No audio hardware: engine runs on a silent clock. Meters and positions are real; nothing is audible.</span>}
        <span className="grow" />
        <label className="text2 row" title={profile.summary}>EQ
          <select aria-label="Channel EQ profile" value={profileId} onChange={(e) => set("eq_profile", 0, Number(e.target.value))}>
            {(info?.eq_profiles ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div className="row" role="group" aria-label="Number of decks">
          {[2, 4].map((n) => <button key={n} className="btn small" aria-pressed={nDecks === n} onClick={() => {
            if (n === 2 && (decks[2]?.playing || decks[3]?.playing)) { notify("Pause decks 3 and 4 before hiding them", "warn"); return; }
            setNDecks(n); localStorage.setItem("booth.decks", String(n));
          }}>{n} decks</button>)}
        </div>
        <span className="muted">Keys: Q play/pause deck 1 · P deck 2 · Esc stop preview</span>
        <button className="btn danger" onClick={() => api.panicStop().catch(() => {})}>Stop all</button>
      </div>
      {nDecks === 2 ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)", gap: 16 }}>
          <Deck n={0} d={decks[0]} tr={tr} />
          {mixer}
          <Deck n={1} d={decks[1]} tr={tr} />
        </div>
      ) : (
        <div className="booth4">
          <div className="stack"><Deck n={0} d={decks[0]} tr={tr} compact /><Deck n={2} d={decks[2]} tr={tr} compact /></div>
          {mixer}
          <div className="stack"><Deck n={1} d={decks[1]} tr={tr} compact /><Deck n={3} d={decks[3]} tr={tr} compact /></div>
        </div>
      )}
      {t && (t.command_overflows! > 0 || t.late_commands! > 0 || t.over_deadline! > 0) &&
        <div className="notice warn" style={{ marginTop: 12 }}>Engine diagnostics: {t.command_overflows} queue overflows, {t.late_commands} late commands, {t.over_deadline} audio callbacks over deadline.</div>}
    </div>
  );
}

function Deck({ n, d, tr, compact }: { n: number; d?: DeckView; tr: (deck: number, c: TransportCmd) => void; compact?: boolean }) {
  const { notify } = useApp();
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  // Tempo fader follows the host rate (shared with MIDI/sync) except while it is being moved.
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  const hostPitch = d && !d.sync ? (d.rate - 1) * 100 : 0;
  const pitch = local && Date.now() - local.at < 500 ? local.v : hostPitch;
  const setPitch = (x: number) => setLocal({ v: x, at: Date.now() });
  useEffect(() => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); }, [d?.asset_id]);
  const color = ["var(--deck-a)", "var(--deck-b)", "var(--deck-c)", "var(--deck-d)"][n];
  const rate = detail?.sample_rate ?? 44100;
  const pos = d ? d.position_frames : 0;
  const fpb = detail?.grid?.frames_per_beat ?? rate / 2;
  return (
    <section className={`panel deck${compact ? " compact" : ""}`} aria-label={`Deck ${n + 1}`} style={{ borderTop: `3px solid ${color}` }}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <div className="row"><span className="badge" style={{ color }}>DECK {n + 1}</span>{d?.is_master && <span className="badge ok">tempo master</span>}{d?.loop_active && <span className="badge info">loop</span>}
        {d?.has_track && !d.grid_valid && <span className="badge warn">no grid: sync/loops unavailable</span>}</div>
      <div className="title">{d?.title ?? <span className="muted">Empty — load from Library (or drag a row here)</span>}</div>
      <div className="row"><span className="bigtime num">{fmtTime(d?.position_s)}</span><span className="muted num">−{fmtTime((d?.duration_s ?? 0) - (d?.position_s ?? 0))}</span>
        <span className="grow" /><span className="num">{d?.bpm ? (d.bpm).toFixed(2) : "–"} BPM</span><span className="muted num">{d ? `${((d.rate - 1) * 100).toFixed(2)}%` : ""}</span></div>
      <Waveform label={`Deck ${n + 1} overview`} placeholder={d?.has_track ? undefined : "No track loaded"} wf={detail?.waveform ?? null} height={compact ? 30 : 48} frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues}
        onSeek={(f) => tr(n, { action: "seek", frame: f })} />
      <Waveform label={`Deck ${n + 1} beat view`} placeholder={d?.has_track ? undefined : " "} wf={detail?.waveform ?? null} height={compact ? 48 : 80} beats={detail?.grid?.beats} beatInBar={detail?.grid?.beat_in_bar} cues={detail?.cues}
        frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * 8, pos + fpb * 8]} />
      <div className="row">
        <button className="btn primary" disabled={!d?.has_track} onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize: true })} aria-label={d?.playing ? "Pause" : "Play"}>{d?.playing ? "❚❚ Pause" : "▶ Play"}</button>
        <button className="btn" disabled={!d?.has_track} onPointerDown={() => tr(n, { action: "cue_down" })} onPointerUp={() => tr(n, { action: "cue_up" })}>Cue</button>
        <button className="btn" disabled={!d?.has_track} aria-pressed={d?.sync} onClick={() => tr(n, { action: "sync", on: !d?.sync })}>Sync</button>
        <button className="btn" disabled={!d?.has_track} aria-pressed={d?.is_master} onClick={() => tr(n, { action: "master" })}>Master</button>
        <button className="btn" disabled={!d?.has_track} aria-pressed={d?.keylock} title="Keep the original pitch when the tempo changes"
          onClick={() => tr(n, { action: "keylock", on: !d?.keylock })}>Key lock</button>
      </div>
      <div className="row">
        {[1, 2, 4, 8, 16].map((b) => <button key={b} className="btn small" disabled={!d?.grid_valid} onClick={() => tr(n, { action: "loop", beats: b })}>{b}</button>)}
        <button className="btn small" disabled={!d?.loop_active} onClick={() => tr(n, { action: "loop_exit" })}>Exit loop</button>
        <button className="btn small" disabled={!d?.grid_valid} onClick={() => tr(n, { action: "beat_jump", beats: -16 })} aria-label="Jump back 16 beats">«16</button>
        <button className="btn small" disabled={!d?.grid_valid} onClick={() => tr(n, { action: "beat_jump", beats: 16 })} aria-label="Jump forward 16 beats">16»</button>
      </div>
      <div className="row">
        <label className="text2 row">Tempo
          <input type="range" min={-8} max={8} step={0.02} value={pitch} aria-label={`Deck ${n + 1} tempo`} aria-valuetext={`${pitch.toFixed(2)} percent`} disabled={!d?.has_track || d?.sync}
            onChange={(e) => { const x = Number(e.target.value); setPitch(x); tr(n, { action: "rate", rate: 1 + x / 100 }); }} onDoubleClick={() => { setPitch(0); tr(n, { action: "rate", rate: 1 }); }} style={{ width: 180 }} />
          <span className="num">{pitch.toFixed(2)}%</span></label>
        <button className="btn small" disabled={!d?.playing} onPointerDown={() => tr(n, { action: "nudge", amount: -0.04 })} onPointerUp={() => tr(n, { action: "nudge", amount: 0 })} aria-label="Nudge slower">−</button>
        <button className="btn small" disabled={!d?.playing} onPointerDown={() => tr(n, { action: "nudge", amount: 0.04 })} onPointerUp={() => tr(n, { action: "nudge", amount: 0 })} aria-label="Nudge faster">+</button>
      </div>
      {!compact && <p className="muted" style={{ margin: 0 }}>{d?.keylock
        ? `Key lock on: tempo changes keep the original pitch (time-stretch; ${d.keylock_latency_ms.toFixed(0)} ms look-ahead, beat timing unchanged).`
        : "Key lock off: tempo changes also change pitch, like a turntable."}</p>}
    </section>
  );
}
