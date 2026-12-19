// Pure helpers for listening comparisons (ADR-114). No React, no IPC: unit-tested with `node --test tests/*.test.mjs`.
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
