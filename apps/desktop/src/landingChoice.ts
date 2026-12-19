// Pure helpers for listening comparisons (ADR-111). No React, no IPC: unit-tested with `node --test tests/*.test.mjs`.
// Type-only syntax so Node can run this file by stripping types.

export type Beats = 4 | 8;
export type Mode = "context" | "level_matched";

export interface ChangedSpan { from_frame: number; to_frame: number; baseline_from_frame: number; baseline_to_frame: number }
export interface ComparisonLike {
  advance_beats: number; mode: Mode; window_start_frame: number; rate_hz: number; landing_frame: number;
  changed_controls: ChangedSpan[];
}

/** Seconds into the rendered window at which to start listening: 3 s before the earliest edited frame
 *  (either version), clamped to the window. Falls back to 3 s before the landing when nothing changed. */
export function leadInSeconds(c: ComparisonLike, before = 3): number {
  const edits = c.changed_controls.flatMap((k) => [k.from_frame, k.baseline_from_frame]).filter((f) => Number.isFinite(f));
  const first = edits.length ? Math.min(...edits) : c.landing_frame;
  return Math.max(0, (first - c.window_start_frame) / c.rate_hz - before);
}

/** A result is shown only if it is the one that was asked for: same request token, beats and level mode. */
export function resultMatches(c: ComparisonLike, asked: { beats: Beats; mode: Mode; token: number }, currentToken: number): boolean {
  return asked.token === currentToken && c.advance_beats === asked.beats && c.mode === asked.mode;
}

/** The advance sizes offered for a pair; never silently swapped for another size. */
export function offeredBeats(allowed: readonly number[] | undefined): Beats[] {
  const all: Beats[] = [4, 8];
  return allowed ? all.filter((b) => allowed.includes(b)) : all;
}

/** Keep commits what the set will really play: only after hearing the same-gain (context) comparison. */
export function canKeep(c: ComparisonLike | null, heardSameGain: boolean): boolean {
  return !!c && c.mode === "context" && heardSameGain;
}

// ---- playback coverage gate (ADR-115) ------------------------------------------------------------------------------
// An assessed answer counts only once the interval that differs has played through the output, as reported by the
// native preview position (the engine's own sample clock), without a jump or a stop inside it.

/** The interval of a landing comparison that differs between the two takes, in seconds into the rendered window. */
export function changedSeconds(c: ComparisonLike): [number, number] {
  const from = c.changed_controls.flatMap((k) => [k.from_frame, k.baseline_from_frame]).filter((f) => Number.isFinite(f));
  const to = c.changed_controls.flatMap((k) => [k.to_frame, k.baseline_to_frame]).filter((f) => Number.isFinite(f));
  const a = from.length ? Math.min(...from) : c.landing_frame;
  const b = to.length ? Math.max(...to) : c.landing_frame;
  return [Math.max(0, (a - c.window_start_frame) / c.rate_hz), Math.max(0, (Math.max(a, b) - c.window_start_frame) / c.rate_hz)];
}

/** The steps that differ between two controlled-lesson takes, as seconds. When the step patterns are the same (a
 *  sound or level difference on every hit), hearing the first bar is required. */
export function lessonChangedSeconds(m: { frames_per_bar: number; rate_hz: number; versions: { lanes: { voice: string; steps: boolean[] }[] }[] }): [number, number] {
  const [a, b] = m.versions;
  let first = -1, last = -1;
  for (const la of a.lanes) {
    const lb = b.lanes.find((x) => x.voice === la.voice);
    if (!lb) continue;
    la.steps.forEach((on, i) => { if (on !== lb.steps[i]) { if (first < 0 || i < first) first = i; if (i > last) last = i; } });
  }
  const step = m.frames_per_bar / 16 / m.rate_hz;
  if (first < 0) return [0, 16 * step];
  return [first * step, (last + 1) * step];
}

export interface Coverage { from: number | null; to: number; last: number | null; heard: boolean }
export const NO_COVERAGE: Coverage = { from: null, to: 0, last: null, heard: false };

/** Fold one telemetry sample into the coverage of the take that is playing. A stop, a jump back, or a jump forward
 *  of more than `maxGap` seconds starts a new continuous run. `heard` latches once a run spans [start, end]. */
export function cover(c: Coverage, playing: boolean, pos: number, span: [number, number], maxGap = 1.0, slack = 0.05): Coverage {
  if (c.heard) return c;
  if (!playing || !Number.isFinite(pos)) return { ...c, from: null, last: null };
  const continuous = c.last != null && pos >= c.last - 0.02 && pos - c.last <= maxGap;
  const from = continuous && c.from != null ? c.from : pos;
  const heard = from <= span[0] + slack && pos >= span[1] - slack;
  return { from, to: pos, last: pos, heard };
}
