import { Development } from "../api";

/** Per-track tension and novelty across a set (computational models; 0..1 scales). */
export function DevelopmentChart({ dev, titles }: { dev: Development; titles: string[] }) {
  const n = Math.max(dev.tension.length, 1);
  const W = 640, H = 132, P = 24;
  const x = (i: number) => P + (n <= 1 ? 0 : (i * (W - 2 * P)) / (n - 1));
  const y = (v: number) => H - P / 2 - v * (H - P);
  const line = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ");
  return (
    <figure style={{ margin: "8px 0" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Set development: tension and novelty per track">
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        <line x1={P} x2={W - P} y1={y(1)} y2={y(1)} stroke="var(--line)" strokeDasharray="3 4" />
        <polyline points={line(dev.tension)} fill="none" stroke="var(--deck-b)" strokeWidth={2} />
        <polyline points={line(dev.novelty)} fill="none" stroke="var(--deck-a)" strokeWidth={2} strokeDasharray="5 3" />
        {dev.tension.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={3} fill="var(--deck-b)"><title>{`${titles[i] ?? ""}: tension ${v.toFixed(2)}, novelty ${dev.novelty[i]?.toFixed(2) ?? "–"}`}</title></circle>)}
        {n <= 16 && titles.map((t, i) => <text key={`l${i}`} x={x(i)} y={H - 1} textAnchor="middle" fontSize={9} fill="var(--muted)">{`${i + 1}. ${t.length > 12 ? t.slice(0, 11) + "…" : t}`}</text>)}
      </svg>
      <figcaption className="muted" style={{ fontSize: 12 }}>
        <span style={{ color: "var(--deck-b)" }}>━ tension</span> (brightness, density, build-ups) · <span style={{ color: "var(--deck-a)" }}>╍ novelty</span> vs the previous three tracks.
        {dev.notes.length > 0 && <> {dev.notes.join(" · ")}.</>} Computational models of the analysed audio, not listener measurements.
      </figcaption>
    </figure>
  );
}
