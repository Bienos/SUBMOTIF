import { LockIcon } from "./Controls";
import { useState } from "react";
import type { Schedule } from "../api";
import { fmtTime } from "../api";

/** Deck-lane view of an output schedule (clips = deck segments, hatched = overlaps). */
export function Timeline(p: { schedule: Schedule; titles: Record<string, string>; locked?: Set<string>; selected?: string | null; onSelect?: (segId: string) => void; label: string }) {
  const [pps, setPps] = useState(2); // pixels per second
  const fs = p.schedule.rate_hz || 48000;
  const total = p.schedule.total_frames / fs;
  const width = Math.max(600, total * pps);
  const segs = p.schedule.segments;
  const overlaps: [number, number][] = [];
  const sorted = [...segs].sort((a, b) => a.out_start - b.out_start);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].out_start < sorted[i - 1].out_end) overlaps.push([sorted[i].out_start / fs, sorted[i - 1].out_end / fs]);
  const ticks = [];
  const step = pps >= 4 ? 30 : pps >= 1 ? 60 : 300;
  for (let s = 0; s <= total; s += step) ticks.push(s);
  return (
    <div>
      <div className="row" style={{ marginBottom: 4 }}>
        <span className="text2">Zoom</span>
        <button className="btn small" onClick={() => setPps((v) => Math.max(0.25, v / 1.5))} aria-label="Zoom out">−</button>
        <button className="btn small" onClick={() => setPps((v) => Math.min(40, v * 1.5))} aria-label="Zoom in">+</button>
        <span className="muted">{fmtTime(total)} total · deck 1 blue, deck 2 amber{segs.some((g) => g.deck > 1) ? ", decks 3–4 layers" : ""} · hatched = transition</span>
      </div>
      <div className="timeline" role="group" aria-label={p.label}
        onKeyDown={(e) => { if (e.key === "+" || e.key === "=") setPps((v) => Math.min(40, v * 1.5)); if (e.key === "-") setPps((v) => Math.max(0.25, v / 1.5)); }} tabIndex={0}>
        <div style={{ width, position: "relative" }}>
          <div style={{ height: 18, position: "relative", borderBottom: "1px solid var(--line)" }}>
            {ticks.map((s) => <span key={s} className="muted num" style={{ position: "absolute", left: s * pps + 2, fontSize: 10 }}>{fmtTime(s)}</span>)}
          </div>
          {Array.from({ length: Math.max(2, ...segs.map((g) => g.deck + 1)) }, (_, d) => d).map((d) => (
            <div className="lane" key={d}>
              {segs.filter((g) => g.deck === d).map((g) => (
                <button key={g.id} className={`clip d${d} ${p.locked?.has(g.id) ? "locked" : ""} ${p.selected === g.id ? "sel" : ""}`}
                  style={{ left: (g.out_start / fs) * pps, width: Math.max(4, ((g.out_end - g.out_start) / fs) * pps), color: "inherit", font: "inherit", textAlign: "left" }}
                  onClick={() => p.onSelect?.(g.id)} aria-label={`${p.titles[g.id] ?? g.asset_id} on deck ${d + 1}, ${fmtTime(g.out_start / fs)} to ${fmtTime(g.out_end / fs)}${p.locked?.has(g.id) ? ", locked" : ""}`}>
                  {p.locked?.has(g.id) ? <><LockIcon /> </> : ""}{p.titles[g.id] ?? g.asset_id}
                </button>
              ))}
            </div>
          ))}
          {overlaps.map(([a, b], i) => <div key={i} className="xover" style={{ left: a * pps, width: (b - a) * pps, top: 18 }} />)}
        </div>
      </div>
    </div>
  );
}
