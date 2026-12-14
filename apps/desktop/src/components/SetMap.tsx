import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Development, Schedule } from "../api";
import { fmtTime } from "../api";

const DECK_NAMES = ["Deck 1", "Deck 2", "Deck 3", "Deck 4"];
const TICK_STEPS = [15, 30, 60, 120, 300, 600, 900, 1800];
const BAND = 64;
/** left gutter for the pinned deck labels; time 0 starts after it */
const GUTTER = 58;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * The set as one time-aligned score: tension and novelty drawn above the tracks as they play,
 * deck lanes with clips (main tracks and layers), handovers hatched. Fits the window by default.
 */
export function SetMap(p: {
  schedule: Schedule; titles: Record<string, string>; label: string; dev?: Development | null;
  locked?: Set<string>; selected?: string | null; onSelect?: (segId: string) => void; handovers?: Record<string, string>;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [zoom, setZoom] = useState(1);
  useEffect(() => setZoom(1), [p.schedule]);
  const fs = p.schedule.rate_hz || 48000;
  const total = Math.max(1, p.schedule.total_frames / fs);
  const fit = Math.max(0.05, (width - 2 - GUTTER) / total);
  const pps = fit * zoom;
  const inner = Math.max(width - 2, GUTTER + total * pps);
  const segs = p.schedule.segments;
  const decks = Math.max(2, ...segs.map((g) => g.deck + 1));
  const main = segs.filter((g) => g.id.startsWith("p")).sort((a, b) => a.out_start - b.out_start);
  const overlaps: { a: number; b: number; id: string }[] = [];
  for (let i = 1; i < main.length; i++) if (main[i].out_start < main[i - 1].out_end) overlaps.push({ a: main[i].out_start / fs, b: main[i - 1].out_end / fs, id: main[i].id });
  const step = TICK_STEPS.find((s) => s * pps >= 72) ?? 3600;
  const ticks: number[] = [];
  for (let s = 0; s <= total; s += step) ticks.push(s);

  // development points sit over the middle of each main track's segment
  const dev = p.dev;
  const mid = (i: number) => { const g = segs.find((x) => x.id === `p${i}`); return g ? GUTTER + ((g.out_start + g.out_end) / 2 / fs) * pps : null; };
  const y = (v: number) => BAND - 8 - v * (BAND - 16);
  const path = (vals: (number | null)[] | undefined) => (vals ?? []).map((v, i) => { const x = mid(i); return v == null || x == null ? null : `${x.toFixed(1)},${y(v).toFixed(1)}`; }).filter(Boolean).join(" ");
  const tension = path(dev?.tension);
  const area = tension && `${mid(0)?.toFixed(1)},${BAND} ${tension} ${mid((dev?.tension.length ?? 1) - 1)?.toFixed(1)},${BAND}`;

  const zoomBy = (f: number) => setZoom((z) => Math.min(64, Math.max(1, z * f)));
  return (
    <figure className="setmap">
      <div className="setmap-bar">
        <div className="setmap-legend" aria-hidden="true">
          {dev && <><span><i className="sw tension" />Tension</span><span><i className="sw novelty" />Novelty</span></>}
          <span><i className="sw handover" />Handover</span>
          <span><i className="sw lockd" />Locked</span>
        </div>
        <div className="setmap-zoom">
          <span className="text2 tnum">{fmtTime(total)}</span>
          <button className="btn small" onClick={() => zoomBy(1 / 1.6)} aria-label="Zoom out" disabled={zoom <= 1}>−</button>
          <button className="btn small" onClick={() => zoomBy(1.6)} aria-label="Zoom in">+</button>
          <button className="btn small" onClick={() => setZoom(1)} disabled={zoom === 1}>Fit</button>
        </div>
      </div>
      <div ref={ref} className="setmap-scroll" role="group" aria-label={p.label} tabIndex={0}
        onKeyDown={(e) => { if (e.key === "+" || e.key === "=") zoomBy(1.6); if (e.key === "-") zoomBy(1 / 1.6); if (e.key === "0") setZoom(1); }}>
        {width > 0 && <div style={{ width: inner, position: "relative" }}>
          {dev && <svg className="setmap-band" width={inner} height={BAND} role="img" aria-label="Set development: tension and novelty per track, placed where each track plays">
            <line x1={GUTTER} x2={inner} y1={y(1)} y2={y(1)} className="guide" />
            <line x1={GUTTER} x2={inner} y1={y(0)} y2={y(0)} className="base" />
            {area && <polygon points={area} className="tension-area" />}
            <polyline points={path(dev.novelty)} className="novelty" />
            <polyline points={tension} className="tension" />
            {dev.tension.map((v, i) => { const x = mid(i); return v != null && x != null && <circle key={i} cx={x} cy={y(v)} r={3.5} className="tension-dot">
              <title>{`${p.titles[`p${i}`] ?? `Track ${i + 1}`}: tension ${v.toFixed(2)}, novelty ${dev.novelty[i]?.toFixed(2) ?? "n/a"}`}</title></circle>; })}
          </svg>}
          {Array.from({ length: decks }, (_, d) => (
            <div className="setmap-lane" key={d}>
              <span className={`lane-tag d${d}`}>{DECK_NAMES[d]}</span>
              {segs.filter((g) => g.deck === d).map((g) => {
                const lk = p.locked?.has(g.id);
                return <button key={g.id} className={`clip d${d}${lk ? " locked" : ""}${p.selected === g.id ? " sel" : ""}${g.id.startsWith("p") ? "" : " layer"}`}
                  style={{ left: GUTTER + (g.out_start / fs) * pps, width: Math.max(4, ((g.out_end - g.out_start) / fs) * pps) }}
                  onClick={() => p.onSelect?.(g.id)} title={`${p.titles[g.id] ?? g.asset_id}, ${fmtTime(g.out_start / fs)} to ${fmtTime(g.out_end / fs)}`}
                  aria-label={`${p.titles[g.id] ?? g.asset_id} on ${DECK_NAMES[d]}, ${fmtTime(g.out_start / fs)} to ${fmtTime(g.out_end / fs)}${lk ? ", locked" : ""}`}>
                  {lk && <span aria-hidden="true">🔒 </span>}{p.titles[g.id] ?? g.asset_id}
                </button>;
              })}
            </div>
          ))}
          {overlaps.map((o) => <div key={o.id} className="xover" style={{ left: GUTTER + o.a * pps, width: (o.b - o.a) * pps, top: dev ? BAND : 0, bottom: 22 }}
            title={p.handovers?.[o.id] ? `${p.handovers[o.id]}, ${fmtTime(o.a)} to ${fmtTime(o.b)}` : undefined} />)}
          <div className="setmap-ruler">
            {ticks.map((s) => <span key={s} className="tnum" style={{ left: GUTTER + s * pps }}>{fmtTime(s)}</span>)}
          </div>
        </div>}
      </div>
      {dev && <figcaption className="setmap-note">
        {dev.notes.length > 0 && <>{dev.notes.map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(". ")}. </>}
        Tension follows brightness, density and build-ups; novelty compares each track with the three before it. Both are computational models of the analysed audio, not listener measurements.
      </figcaption>}
    </figure>
  );
}

/** Miniature of a set's structure for comparing proposals: lanes and clips only, no text. */
export function SetThumb({ schedule }: { schedule: Schedule }) {
  const fs = schedule.rate_hz || 48000;
  const total = Math.max(1, schedule.total_frames / fs);
  const decks = Math.max(2, ...schedule.segments.map((g) => g.deck + 1));
  const W = 240, lane = 8, gap = 3, H = decks * (lane + gap);
  return (
    <svg className="set-thumb" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {schedule.segments.map((g) => <rect key={g.id} className={`thumb d${g.deck}`} x={(g.out_start / fs / total) * W} y={g.deck * (lane + gap)}
        width={Math.max(1, ((g.out_end - g.out_start) / fs / total) * W)} height={lane} rx={1.5} />)}
    </svg>
  );
}
