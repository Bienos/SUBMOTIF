import type { ReactNode } from "react";
import type { DeckSegment, Schedule } from "../api";
import { fmtTime } from "../api";

/** A section of a track, in output seconds of the set (from the track's analysed structure). */
export interface Section { t0: number; t1: number; label: string }
export interface StripTrack { segId: string; title: string; kept?: boolean }
export interface StripJoin { score: number | null; aria: string }

const DECK = ["var(--deck-a)", "var(--deck-b)"];
const SHORT: Record<string, string> = { intro: "intro", core: "core", breakdown: "break", outro: "outro" };
const pct = (t: number, max: number) => `${(100 * t) / max}%`;

/** Main-sequence segments (p0, p1, …) in order. */
export function mainSegments(s: Schedule): DeckSegment[] {
  return s.segments.filter((g) => /^p\d+$/.test(g.id)).sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

/** Out-time (seconds) of a source frame inside a deck segment (exact clock relation of the schedule). */
export function outSeconds(g: DeckSegment, sourceFrame: number, fs: number) {
  return (g.out_start + ((sourceFrame - g.source_start) * fs) / g.source_rate / g.rate) / fs;
}

/**
 * The set as one strip: each track is a block as long as it plays alone, each transition a blend
 * with crossing fade curves, sections from the analysis inside the blocks, scores under the blends.
 */
export function SetStrip(p: {
  schedule: Schedule; tracks: StripTrack[]; joins: StripJoin[]; label: string;
  sections?: Record<string, Section[]>; axisMax?: number; compact?: boolean; selectedJoin?: number | null;
  lowestJoin?: number | null; onJoin?: (i: number) => void; replan?: boolean; target?: { at: number; lo: number; hi: number };
  tension?: (number | null)[]; endLabel?: ReactNode; ruler?: boolean; bpm?: number | null;
}) {
  const fs = p.schedule.rate_hz || 48000;
  const segs = mainSegments(p.schedule);
  const total = p.schedule.total_frames / fs;
  const max = p.axisMax ?? Math.max(1, total);
  const h = p.compact ? 40 : 84;
  const layers = p.schedule.segments.filter((g) => g.deck >= 2);
  const phrase = p.bpm ? (16 * 4 * 60) / p.bpm : 0; // a 16-bar phrase at the master tempo: faint guide lines
  const ticks: number[] = [];
  const step = [60, 120, 300, 600, 900, 1800, 3600].find((s) => max / s <= 8) ?? 3600;
  for (let s = 0; s <= max; s += step) ticks.push(s);
  return (
    <div className={`strip ${p.compact ? "compact" : ""}`} role="group" aria-label={p.label}>
      <div className="strip-lane" style={{ height: h }}>
        {p.target && <>
          <span className="strip-target-band" style={{ left: pct(p.target.lo, max), width: pct(p.target.hi - p.target.lo, max) }} aria-hidden="true" />
          <span className="strip-target" style={{ left: pct(p.target.at, max) }} aria-hidden="true" />
        </>}
        {!p.compact && phrase > 0 && <span className="strip-grid" aria-hidden="true" style={{ backgroundSize: `${(100 * phrase) / max}% 100%` }} />}
        {segs.map((g, i) => {
          const t = p.tracks[i];
          const a = i > 0 ? segs[i - 1].out_end / fs : g.out_start / fs;
          const b = i + 1 < segs.length ? segs[i + 1].out_start / fs : g.out_end / fs;
          const secs = (p.sections?.[g.id] ?? []).map((s) => ({ ...s, t0: Math.max(s.t0, a), t1: Math.min(s.t1, b) })).filter((s) => s.t1 - s.t0 > 0.5);
          return (
            <span key={g.id} className={`strip-block d${g.deck % 2}${t?.kept ? " kept" : ""}`} style={{ left: pct(a, max), width: pct(Math.max(0, b - a), max), animationDelay: `${i * 0.05}s` }}>
              <span className="strip-title">{t?.title ?? g.asset_id}</span>
              {!p.compact && <span className="strip-time">{fmtTime(g.out_start / fs)}</span>}
              {t?.kept && <span className="strip-pin">Kept</span>}
              {!p.compact && secs.length > 0 && <span className="strip-secs" aria-label={`Sections: ${secs.map((s) => s.label).join(", ")}`}>
                {secs.map((s, k) => <span key={k} className={`sec ${SHORT[s.label] ?? s.label}`} style={{ left: `${(100 * (s.t0 - a)) / (b - a)}%`, width: `${(100 * (s.t1 - s.t0)) / (b - a)}%` }}>{(s.t1 - s.t0) / (b - a) > 0.18 ? SHORT[s.label] ?? s.label : ""}</span>)}
              </span>}
              {p.replan && !t?.kept && <span className="strip-hatch" aria-hidden="true" />}
            </span>
          );
        })}
        {segs.slice(1).map((n, k) => {
          const g = segs[k];
          const x0 = n.out_start / fs, x1 = g.out_end / fs;
          return (
            <span key={`x${k}`} className={`strip-blend${p.selectedJoin === k ? " sel" : ""}`} aria-hidden="true"
              style={{ left: pct(x0, max), width: pct(Math.max(0, x1 - x0), max), background: `linear-gradient(90deg, ${DECK[g.deck % 2]}, ${DECK[n.deck % 2]})`, animationDelay: `${k * 0.05 + 0.03}s` }}>
              <svg viewBox="0 0 40 76" width="100%" height="100%" preserveAspectRatio="none"><path d="M0 12 C 22 12, 26 64, 40 64" vectorEffect="non-scaling-stroke" /><path d="M0 64 C 14 64, 18 12, 40 12" vectorEffect="non-scaling-stroke" /></svg>
              {p.replan && !(p.tracks[k]?.kept && p.tracks[k + 1]?.kept) && <span className="strip-hatch" />}
            </span>
          );
        })}
        {p.endLabel && <span className="strip-end" style={{ left: `calc(${pct(total, max)} + 8px)`, top: h / 2 - 10 }}>{p.endLabel}</span>}
      </div>
      <div className="strip-scores" style={{ height: p.compact ? 18 : 36 }}>
        {segs.slice(1).map((n, k) => {
          const j = p.joins[k];
          const x = (n.out_start / fs + segs[k].out_end / fs) / 2;
          const cls = `strip-chip${p.selectedJoin === k ? " sel" : ""}${p.lowestJoin === k ? " low" : ""}`;
          return p.onJoin
            ? <button key={k} className={cls} style={{ left: pct(x, max) }} aria-pressed={p.selectedJoin === k} aria-label={j?.aria} onClick={() => p.onJoin!(k)}>{j?.score != null ? j.score.toFixed(2) : "?"}</button>
            : <span key={k} className={cls} style={{ left: pct(x, max) }} title={j?.aria}>{j?.score != null ? j.score.toFixed(2) : ""}</span>;
        })}
      </div>
      {!p.compact && layers.length > 0 && <div className="strip-layers" aria-label="Layers on extra decks">
        {layers.map((g) => <span key={g.id} className={`strip-layer d${g.deck}`} style={{ left: pct(g.out_start / fs, max), width: pct((g.out_end - g.out_start) / fs, max) }} title={`Layer on deck ${g.deck + 1}`} />)}
      </div>}
      {!p.compact && p.tension && p.tension.some((v) => v != null) && <figure className="strip-tension">
        <svg viewBox="0 0 1000 40" width="100%" height="40" preserveAspectRatio="none" role="img" aria-label="Set development: tension per track, placed where each track plays">
          <polyline points={segs.map((g, i) => p.tension![i] == null ? null : `${(1000 * ((g.out_start + g.out_end) / 2 / fs)) / max},${36 - 32 * (p.tension![i] as number)}`).filter(Boolean).join(" ")} />
        </svg>
        <figcaption>Tension per track (brightness, density, build-ups), computed from the audio</figcaption>
      </figure>}
      {p.ruler !== false && !p.compact && <div className="strip-ruler">
        {ticks.map((s) => <span key={s} style={{ left: pct(s, max) }}>{fmtTime(s)}</span>)}
        <span style={{ right: 0 }}>{fmtTime(total)}</span>
      </div>}
    </div>
  );
}
