import { useEffect, useMemo, useState } from "react";
import { api, DEFAULT_WEIGHTS, errText, ExpectationMap, ExpectationTarget, fmtTime, MapBar, SHAPES, TargetPoint } from "../api";

const STREAMS = ["rhythm", "timbre", "density", "key"];
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The biggest model-surprise moments: local peaks after warm-up, at least 16 bars apart. */
function moments(bars: MapBar[], n: number): MapBar[] {
  const cand = bars.filter((b, i) => !b.warming_up && b.surprise > 0.3 && b.surprise >= (bars[i - 1]?.surprise ?? 0) && b.surprise >= (bars[i + 1]?.surprise ?? 0));
  const out: MapBar[] = [];
  for (const b of [...cand].sort((a, b) => b.surprise - a.surprise)) {
    if (out.every((o) => Math.abs(o.bar - b.bar) >= 16)) out.push(b);
    if (out.length >= n) break;
  }
  return out.sort((a, b) => a.bar - b.bar);
}
const why = (b: MapBar) => b.warming_up ? "warming up" : b.cause === "settled" ? "settled" : `change in ${b.cause === "harmony" ? "key" : b.cause}`;

/** Anticipation view of an accepted set (ADR-068 E3): the expectation model over the whole mix, estimated from the
 *  schedule or heard from the rendered audio. Click a point (or a listed moment) to hear it from 8 bars before. */
export function AnticipationView({ projectId, revisionId, handovers, master, notify, target, setTarget, onPlan, planning, weights, setWeights }: {
  projectId: string; revisionId: string; handovers: number[]; master: boolean; notify: (m: string, k?: "err" | "warn" | "ok") => void;
  /** drawn shape (E4): shown over the map; editable in shape mode */
  target: ExpectationTarget | null; setTarget: (t: ExpectationTarget | null) => void; onPlan: () => void; planning: boolean;
  /** model stream weights (E5): null = defaults */
  weights: number[] | null; setWeights: (w: [number, number, number, number] | null) => void;
}) {
  const [sel, setSel] = useState<MapBar | null>(null);
  const feedback = (felt: "more" | "less") => {
    if (!map || !sel) return;
    api.anticipationFeedback(projectId, map.source === "rendered", weights, sel.bar, felt)
      .then((n) => notify(`Noted: felt ${felt} surprising at ${fmtTime(sel.time_s)} (${n} notes stored on this computer; not used for learning yet)`, "ok"))
      .catch((e) => notify(errText(e), "err"));
  };
  const [editing, setEditing] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [focusPt, setFocusPt] = useState<number | null>(null);
  const applyPreset = (name: string) => api.shapePreset(name, target).then((t) => { setTarget(t); setEditing(true); }).catch((e) => notify(errText(e), "err"));
  const pinnedAt = (x: number) => !!target?.pinned.some(([a, b]) => x >= a - 1e-9 && x <= b + 1e-9);
  const setPoints = (pts: TargetPoint[]) => target && setTarget({ ...target, points: [...pts].sort((a, b) => a.x - b.x) });
  const movePoint = (i: number, surprise: number) => {
    if (!target || pinnedAt(target.points[i].x)) return;
    setPoints(target.points.map((p, k) => (k === i ? { ...p, surprise: Math.min(1, Math.max(0, surprise)) } : p)));
  };
  const togglePin = (i: number) => {
    if (!target) return;
    const x = target.points[i].x, r: [number, number] = [Math.max(0, x - 0.05), Math.min(1, x + 0.05)];
    const has = target.pinned.findIndex(([a, b]) => x >= a && x <= b);
    setTarget({ ...target, pinned: has >= 0 ? target.pinned.filter((_, k) => k !== has) : [...target.pinned, r] });
  };
  const [map, setMap] = useState<ExpectationMap | null>(null);
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<MapBar | null>(null);
  const wkey = JSON.stringify(weights);
  useEffect(() => {
    setMap(null); setHover(null); setSel(null);
    api.anticipationMap(projectId, false, weights).then(setMap).catch((e) => notify(errText(e), "err"));
  }, [projectId, revisionId]);
  useEffect(() => {
    // new weights: recompute the map that is shown (the rendered audio is reused; only the model runs again)
    if (!map) return;
    const rendered = map.source === "rendered";
    if (rendered) setBusy(true);
    api.anticipationMap(projectId, rendered, weights).then(setMap).catch((e) => notify(errText(e), "err")).finally(() => setBusy(false));
  }, [wkey]);
  const hearRendered = async () => {
    setBusy(true);
    try { setMap(await api.anticipationMap(projectId, true, weights)); } catch (e) { notify(errText(e), "err"); } finally { setBusy(false); }
  };
  const play = (b: MapBar) => {
    if (map?.source !== "rendered") { notify("Render the mix first (Hear the rendered mix) to listen from a point.", "warn"); return; }
    api.anticipationPlay(projectId, Math.max(0, b.time_s - 8 * map.bar_s), master).catch((e) => notify(errText(e), "err"));
  };
  const peaks = useMemo(() => (map ? moments(map.bars, 5) : []), [map]);
  if (!map) return <p className="muted">Anticipation: estimating…</p>;
  const W = 720, H = 150, P = 26, T = Math.max(1, (map.bars[map.bars.length - 1]?.time_s ?? 0) + map.bar_s);
  const x = (t: number) => P + (t / T) * (W - 2 * P);
  const y = (v: number) => H - 18 - v * (H - 30);
  const line = (f: (b: MapBar) => number | null) => map.bars.filter((b) => f(b) != null).map((b) => `${x(b.time_s).toFixed(1)},${y(f(b)!).toFixed(1)}`).join(" ");
  const est = map.source === "estimated";
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect(), t = ((clientX - r.left) / r.width * W - P) / (W - 2 * P) * T;
    return map.bars.reduce((m, b) => (Math.abs(b.time_s - t) < Math.abs(m.time_s - t) ? b : m), map.bars[0]);
  };
  return (
    <section className="ant-view" aria-label="Anticipation view">
      <div className="row">
        <h3 style={{ margin: 0 }}>Anticipation</h3>
        <span className={`badge ${est ? "warn" : "ok"}`}>{est ? "estimate from the schedule" : "heard from the rendered mix"}</span>
        <span className="grow" />
        {est && <button className="btn small" disabled={busy} onClick={hearRendered}>{busy ? "Rendering and analysing…" : "Hear the rendered mix"}</button>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" style={{ cursor: "pointer" }}
        aria-label={`Anticipation map: model surprise, uncertainty, saturation and tension over ${fmtTime(T)}${est ? " (estimate)" : ""}`}
        onMouseMove={(e) => {
          setHover(pick(e.clientX, e.currentTarget));
          if (drag != null) { const r = e.currentTarget.getBoundingClientRect(); movePoint(drag, (H - 18 - ((e.clientY - r.top) / r.height) * H) / (H - 30)); }
        }}
        onMouseLeave={() => { setHover(null); setDrag(null); }} onMouseUp={() => setDrag(null)}
        onClick={(e) => {
          if (!editing || !target) { const b = pick(e.clientX, e.currentTarget); setSel(b); play(b); return; }
          // shape mode: a click on empty space adds a point there (never inside a pinned range)
          const r = e.currentTarget.getBoundingClientRect(), xf = Math.min(1, Math.max(0, ((e.clientX - r.left) / r.width * W - P) / (W - 2 * P)));
          const sv = Math.min(1, Math.max(0, (H - 18 - ((e.clientY - r.top) / r.height) * H) / (H - 30)));
          if (!pinnedAt(xf) && target.points.length < 64) setPoints([...target.points, { x: xf, surprise: sv, uncertainty: null }]);
        }}>
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        {Array.from({ length: Math.floor(T / 60) + 1 }, (_, m) => <g key={m}>
          <line x1={x(m * 60)} x2={x(m * 60)} y1={y(0)} y2={y(0) + 3} stroke="var(--line)" />
          {(T / 60 <= 20 || m % 5 === 0) && <text x={x(m * 60)} y={H - 4} fontSize={9} textAnchor="middle" fill="var(--muted)">{m}:00</text>}</g>)}
        {map.bars.map((b) => <rect key={`s${b.bar}`} x={x(b.time_s)} y={y(1)} width={Math.max(0.5, x(b.time_s + map.bar_s) - x(b.time_s))} height={y(0) - y(1)} fill="#fff" opacity={0.02 + 0.12 * b.saturation} />)}
        {handovers.map((t, i) => <line key={`h${i}`} x1={x(t)} x2={x(t)} y1={y(1)} y2={y(0)} stroke="var(--muted)" strokeDasharray="2 3" />)}
        <polyline points={line((b) => b.tension)} fill="none" stroke="var(--deck-b)" strokeWidth={1} opacity={0.8} />
        <polyline points={line((b) => b.uncertainty)} fill="none" stroke="var(--deck-c)" strokeWidth={1} />
        <polyline points={line((b) => b.surprise)} fill="none" stroke="var(--deck-a)" strokeWidth={2} strokeDasharray={est ? "5 3" : undefined} />
        {map.bars.filter((b) => b.release).map((b) => <path key={`r${b.bar}`} d={`M${x(b.time_s)},${y(0) - 1} l-3,-6 h6 z`} fill="var(--deck-b)"><title>{`release at ${fmtTime(b.time_s)}`}</title></path>)}
        {target && target.pinned.map(([a, b], k) => <rect key={`p${k}`} x={x(a * T)} width={Math.max(1, x(b * T) - x(a * T))} y={y(1)} height={y(0) - y(1)} fill="var(--accent)" opacity={0.08} />)}
        {target && target.points.length > 0 && <>
          <polyline points={target.points.filter((p) => p.uncertainty != null).map((p) => `${x(p.x * T)},${y(p.uncertainty!)}`).join(" ")} fill="none" stroke="#fff" strokeWidth={1} strokeDasharray="1 3" opacity={0.5} />
          <polyline points={[{ x: 0, surprise: target.points[0].surprise }, ...target.points, { x: 1, surprise: target.points[target.points.length - 1].surprise }].map((p) => `${x(p.x * T)},${y(p.surprise)}`).join(" ")}
            fill="none" stroke="#fff" strokeWidth={editing ? 2 : 1.5} opacity={0.85} />
          {editing && target.points.map((p, i) => <circle key={`t${i}`} cx={x(p.x * T)} cy={y(p.surprise)} r={focusPt === i ? 7 : 5} tabIndex={0} role="slider"
            aria-label={`Shape point at ${Math.round(p.x * 100)}% of the set${pinnedAt(p.x) ? " (pinned)" : ""}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.surprise * 100)}
            fill={pinnedAt(p.x) ? "var(--accent)" : "#fff"} stroke="#000" style={{ cursor: pinnedAt(p.x) ? "not-allowed" : "ns-resize" }}
            onMouseDown={(e) => { e.stopPropagation(); setDrag(i); }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); togglePin(i); }}
            onFocus={() => setFocusPt(i)} onBlur={() => setFocusPt(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); movePoint(i, p.surprise + (e.key === "ArrowUp" ? 0.05 : -0.05)); }
              if (e.key === "p" || e.key === "P") { e.preventDefault(); togglePin(i); }
              if ((e.key === "Delete" || e.key === "Backspace") && !pinnedAt(p.x) && target.points.length > 1) { e.preventDefault(); setPoints(target.points.filter((_, k) => k !== i)); }
            }}><title>{`${Math.round(p.x * 100)}%: surprise ${pct(p.surprise)}${pinnedAt(p.x) ? " — pinned" : ""}`}</title></circle>)}
        </>}
        {sel && <line x1={x(sel.time_s)} x2={x(sel.time_s)} y1={y(1)} y2={y(0)} stroke="var(--accent)" strokeWidth={2} />}
        {hover && <line x1={x(hover.time_s)} x2={x(hover.time_s)} y1={y(1)} y2={y(0)} stroke="#fff" opacity={0.6} />}
      </svg>
      <div className="muted" style={{ fontSize: 12 }}>
        <span style={{ color: "var(--deck-a)" }}>━ surprise</span> · <span style={{ color: "var(--deck-c)" }}>━ uncertainty</span> · <span style={{ color: "var(--deck-b)" }}>━ tension</span> ·
        shading = saturation (how long the groove has run) · ▲ release · dashed lines = handovers{target ? " · white = your target shape" : ""}. Model estimates of musical expectation, not listener measurements.
      </div>
      <div className="row ant-shape" role="group" aria-label="Target shape">
        <b style={{ fontSize: 13 }}>Shape</b>
        {SHAPES.map(([k, l]) => <button key={k} className="btn small" title={l} onClick={() => applyPreset(k)}>{l.split(" (")[0]}</button>)}
        {target && <>
          <button className="btn small" aria-pressed={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Done editing" : "Edit shape"}</button>
          <label className="row text2" title="How strongly the planner follows the shape: 0 = shown only, plans unchanged">Influence
            <input type="range" min={0} max={1} step={0.05} value={target.influence} aria-label="Shape influence"
              onChange={(e) => setTarget({ ...target, influence: Number(e.target.value) })} /> <span className="num">{target.influence.toFixed(2)}</span></label>
          <button className="btn small" onClick={() => { setTarget(null); setEditing(false); }}>Clear</button>
          <button className="btn small primary" disabled={planning} onClick={onPlan} title="Plan new options that follow this shape; you hear and accept them as usual">Plan with this shape</button>
        </>}
      </div>
      {editing && <p className="muted" style={{ fontSize: 12, margin: "2px 0" }}>Drag a point (or focus it and use ↑/↓). Click empty space to add a point; Delete removes one. Double-click or press P to pin a range: presets and drawing leave pinned parts unchanged. Dotted line = wanted uncertainty from the preset.</p>}
      <div className="ant-hover" aria-live="off" title={hover ? `${fmtTime(hover.time_s)} · ${hover.tracks.join(" + ")} · surprise ${pct(hover.surprise)} (${why(hover)}) · ${hover.streams.map((st, i) => `${STREAMS[i]} ${pct(st.surprise)}`).join(", ")}` : undefined}>{hover
        ? <><b className="num">{fmtTime(hover.time_s)}</b> bar {hover.bar + 1} · {hover.tracks.join(" + ") || "silence"} · surprise <b>{pct(hover.surprise)}</b> ({why(hover)}) ·
          uncertainty {pct(hover.uncertainty)} · groove {hover.groove_bars} bars{hover.tension != null && <> · tension {pct(hover.tension)}</>}
          <span className="muted"> · per stream: {hover.streams.map((s, i) => `${STREAMS[i]} ${pct(s.surprise)}`).join(", ")}</span></>
        : <span className="muted">{editing ? "Shape editing: clicks add points. Use Done editing to click-to-listen again." : "Point at the map to see why; click to listen from 8 bars before."}</span>}</div>
      {sel && <div className="row ant-sel" role="group" aria-label="Selected moment">
        <span><b className="num">{fmtTime(sel.time_s)}</b> selected · model surprise {pct(sel.surprise)} ({why(sel)})</span>
        <span className="muted">Did it feel different?</span>
        <button className="btn small" onClick={() => feedback("more")}>Felt more surprising</button>
        <button className="btn small" onClick={() => feedback("less")}>Felt less surprising</button>
        <button className="btn small" onClick={() => setSel(null)} aria-label="Clear selection">×</button>
      </div>}
      <details className="ant-weights" style={{ marginTop: 6 }}>
        <summary className="text2" style={{ fontSize: 12, cursor: "pointer" }}>Model streams{weights ? " (custom)" : ""}</summary>
        <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>How much each kind of change counts as surprise. Turn key down for percussive material. Applies to this map and to planning.</p>
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          {STREAMS.map((name, i) => { const w = weights ?? DEFAULT_WEIGHTS; return <label key={name} className="row text2" style={{ fontSize: 12 }}>{name}
            <input type="range" min={0} max={1} step={0.05} value={w[i]} aria-label={`Weight of ${name}`}
              onChange={(e) => { const nw = [...w] as [number, number, number, number]; nw[i] = Number(e.target.value); setWeights(nw.some((v) => v > 0) ? nw : null); }} />
            <span className="num">{w[i].toFixed(2)}</span></label>; })}
          {weights && <button className="btn small" onClick={() => setWeights(null)}>Defaults</button>}
        </div>
      </details>
      {peaks.length > 0 && <div style={{ marginTop: 6 }}><span className="text2" style={{ fontSize: 12 }}>Biggest moments:</span>
        <ul className="ant-moments">{peaks.map((b) => <li key={b.bar}><button className="btn small" onClick={() => { setSel(b); play(b); }} title="Listen from 8 bars before">▶ {fmtTime(b.time_s)}</button>
          {" "}{why(b)}: {b.tracks.join(" + ")} — surprise {pct(b.surprise)}</li>)}</ul></div>}
      {!est && map.agreement != null && <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>The schedule estimate and the rendered mix agree with r = {map.agreement.toFixed(2)} over {map.compared_bars} bars (the rendered map is shown).</p>}
    </section>
  );
}
