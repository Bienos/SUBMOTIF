import { useEffect, useState } from "react";
import { api, TrackMap } from "../api";

/** One track's Anticipation map (ADR-072): model surprise per bar, its biggest reveals and cue advice. Clicking a
 *  reveal moves the inspector marker there. Model estimates of musical expectation, not listener measurements. */
export function TrackAnticipation({ id, onMark, version }: { id: string; onMark: (frame: number) => void; version?: string }) {
  const [m, setM] = useState<TrackMap | null | undefined>(undefined);
  useEffect(() => { setM(undefined); api.trackAnticipation(id).then(setM).catch(() => setM(null)); }, [id, version]);
  if (m === undefined) return null;
  if (m === null) return <p className="muted">Anticipation: needs analysis v2 data (re-analyse this track).</p>;
  const W = 600, H = 56, n = Math.max(2, m.surprise.length);
  const x = (i: number) => 2 + (i / (n - 1)) * (W - 4), y = (v: number) => H - 2 - v * (H - 4);
  return (
    <section aria-label="Track anticipation">
      <h3>Anticipation</h3>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`Model surprise per bar; ${m.reveals.length} reveals`}>
        {m.saturation.map((v, i) => <rect key={i} x={x(i)} y={0} width={Math.max(0.5, x(i + 1) - x(i))} height={H} fill="#fff" opacity={0.02 + 0.1 * v} />)}
        <polyline points={m.surprise.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--deck-a)" strokeWidth={1.5} />
        {m.reveals.map((r) => <circle key={r.bar} cx={x(r.bar)} cy={y(r.surprise)} r={4} fill="var(--accent)"><title>{`bar ${r.bar + 1}: surprise ${Math.round(r.surprise * 100)}%`}</title></circle>)}
      </svg>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {m.reveals.map((r) => <button key={r.bar} className="btn small" onClick={() => onMark(r.frame)} title="Move the marker to this reveal">
          Reveal at bar {r.bar + 1} · {Math.round(r.surprise * 100)}%{r.release ? " · kick returns" : ""}</button>)}
      </div>
      <ul style={{ margin: "4px 0", paddingLeft: 18 }}>{m.advice.map((a) => <li key={a}>{a}</li>)}</ul>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>The expectation model run over this track alone (shading = how long its groove has run). Model estimates, not listener measurements.</p>
    </section>
  );
}
