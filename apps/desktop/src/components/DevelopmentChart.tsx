import { Development, Schedule } from "../api";

/** Per-track tension and novelty across a set (computational models; 0..1 scales). */
export function DevelopmentChart({ dev, titles, schedule }: { dev: Development; titles: string[]; schedule?: Schedule }) {
  const n = Math.max(dev.tension.length, 1);
  const W = 640, H = 132, P = 24;
  // Placement i is schedule segment "p{i}" (layer segments use other ids). Position by the clip's output-time
  // midpoint so a 15 s and a 6 min clip occupy proportional time; fall back to even spacing without a schedule.
  const mid = (i: number): number | null => {
    const sg = schedule?.segments.find((s) => s.id === `p${i}`);
    if (!sg || !schedule || !(schedule.total_frames > 0) || !(sg.out_end > sg.out_start)) return null;
    return Math.min(Math.max((sg.out_start + sg.out_end) / 2 / schedule.total_frames, 0), 1);
  };
  const timed = !!schedule && dev.tension.every((_, i) => mid(i) != null);
  const x = (i: number) => P + (timed ? mid(i)! * (W - 2 * P) : n <= 1 ? 0 : (i * (W - 2 * P)) / (n - 1));
  const y = (v: number) => H - P / 2 - v * (H - P);
  // A missing value breaks the line instead of being bridged.
  const runs = (vals: (number | null)[]) => {
    const out: string[][] = [[]];
    vals.forEach((v, i) => { if (v == null || !Number.isFinite(v)) { if (out[out.length - 1].length) out.push([]); } else out[out.length - 1].push(`${x(i)},${y(v)}`); });
    return out.filter((r) => r.length > 1).map((r) => r.join(" "));
  };
  const fmt = (v: number | null | undefined) => (v == null ? "unknown" : v.toFixed(2));
  return (
    <figure style={{ margin: "8px 0" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Set development: tension and novelty per track">
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        <line x1={P} x2={W - P} y1={y(1)} y2={y(1)} stroke="var(--line)" strokeDasharray="3 4" />
        {runs(dev.tension).map((pts, k) => <polyline key={`t${k}`} points={pts} fill="none" stroke="var(--deck-b)" strokeWidth={2} />)}
        {runs(dev.novelty).map((pts, k) => <polyline key={`n${k}`} points={pts} fill="none" stroke="var(--deck-a)" strokeWidth={2} strokeDasharray="5 3" />)}
        {dev.tension.map((v, i) => v != null && Number.isFinite(v) && <circle key={i} cx={x(i)} cy={y(v)} r={3} fill="var(--deck-b)"><title>{`${titles[i] ?? ""}: tension ${v.toFixed(2)}, novelty ${dev.novelty[i]?.toFixed(2) ?? "–"}`}</title></circle>)}
        {n <= 16 && titles.map((t, i) => <text key={`l${i}`} x={x(i)} y={H - 1} textAnchor="middle" fontSize={9} fill="var(--muted)">{`${i + 1}. ${t.length > 12 ? t.slice(0, 11) + "…" : t}`}</text>)}
      </svg>
      <figcaption className="muted" style={{ fontSize: 12 }}>
        <span style={{ color: "var(--deck-b)" }}>━ tension</span> (brightness, density, build-ups) · <span style={{ color: "var(--deck-a)" }}>╍ novelty</span> vs the previous three tracks.
        {dev.notes.length > 0 && <> {dev.notes.join(" · ")}.</>} Computational models of the analysed audio, not listener measurements.
      </figcaption>
      <details>
        <summary className="muted" style={{ fontSize: 12 }}>Numbers</summary>
        <table style={{ fontSize: 12 }}>
          <thead><tr><th>#</th><th>Track</th><th>Tension</th><th>Novelty</th><th>Familiarity</th><th title="Cosine of the upper-accent pattern 1, 2 and 4 bars apart; order-sensitive">Upper repeat 1/2/4 bars</th></tr></thead>
          <tbody>{dev.tension.map((_, i) => <tr key={i}><td>{i + 1}</td><td>{titles[i] ?? ""}</td><td>{fmt(dev.tension[i])}</td><td>{fmt(dev.novelty[i])}</td><td>{fmt(dev.familiarity[i])}</td><td>{[dev.repeat_1, dev.repeat_2, dev.repeat_4].map((r) => fmt(r?.[i])).join(" / ")}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
