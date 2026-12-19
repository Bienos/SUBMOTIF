import { useEffect, useMemo, useState } from "react";
import { api, errText, ExpectationMap, fmtTime, MapBar } from "../api";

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
export function AnticipationView({ projectId, revisionId, handovers, master, notify }: {
  projectId: string; revisionId: string; handovers: number[]; master: boolean; notify: (m: string, k?: "err" | "warn" | "ok") => void;
}) {
  const [map, setMap] = useState<ExpectationMap | null>(null);
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<MapBar | null>(null);
  useEffect(() => {
    setMap(null); setHover(null);
    api.anticipationMap(projectId, false).then(setMap).catch((e) => notify(errText(e), "err"));
  }, [projectId, revisionId]);
  const hearRendered = async () => {
    setBusy(true);
    try { setMap(await api.anticipationMap(projectId, true)); } catch (e) { notify(errText(e), "err"); } finally { setBusy(false); }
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
        onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget))} onMouseLeave={() => setHover(null)}
        onClick={(e) => play(pick(e.clientX, e.currentTarget))}>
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
        {hover && <line x1={x(hover.time_s)} x2={x(hover.time_s)} y1={y(1)} y2={y(0)} stroke="#fff" opacity={0.6} />}
      </svg>
      <div className="muted" style={{ fontSize: 12 }}>
        <span style={{ color: "var(--deck-a)" }}>━ surprise</span> · <span style={{ color: "var(--deck-c)" }}>━ uncertainty</span> · <span style={{ color: "var(--deck-b)" }}>━ tension</span> ·
        shading = saturation (how long the groove has run) · ▲ release · dashed lines = handovers. Model estimates of musical expectation, not listener measurements.
      </div>
      <div className="ant-hover" aria-live="off">{hover
        ? <><b className="num">{fmtTime(hover.time_s)}</b> bar {hover.bar + 1} · {hover.tracks.join(" + ") || "silence"} · surprise <b>{pct(hover.surprise)}</b> ({why(hover)}) ·
          uncertainty {pct(hover.uncertainty)} · groove {hover.groove_bars} bars{hover.tension != null && <> · tension {pct(hover.tension)}</>}
          <span className="muted"> · per stream: {hover.streams.map((s, i) => `${STREAMS[i]} ${pct(s.surprise)}`).join(", ")}</span></>
        : <span className="muted">Point at the map to see why; click to listen from 8 bars before.</span>}</div>
      {peaks.length > 0 && <div style={{ marginTop: 6 }}><span className="text2" style={{ fontSize: 12 }}>Biggest moments:</span>
        <ul className="ant-moments">{peaks.map((b) => <li key={b.bar}><button className="btn small" onClick={() => play(b)} title="Listen from 8 bars before">▶ {fmtTime(b.time_s)}</button>
          {" "}{why(b)}: {b.tracks.join(" + ")} — surprise {pct(b.surprise)}</li>)}</ul></div>}
      {!est && map.agreement != null && <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>The schedule estimate and the rendered mix agree with r = {map.agreement.toFixed(2)} over {map.compared_bars} bars (the rendered map is shown).</p>}
    </section>
  );
}
