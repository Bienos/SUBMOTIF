// node --test tests/*.test.mjs   (Node ≥ 22.18 strips TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { canKeep, cover, leadInSeconds, lessonChangedSeconds, NO_COVERAGE, offeredBeats, resultMatches } from "../src/landingChoice.ts";

const base = { advance_beats: 4, mode: "context", window_start_frame: 48_000 * 10, rate_hz: 48_000, landing_frame: 48_000 * 40,
  changed_controls: [{ from_frame: 48_000 * 30, to_frame: 48_000 * 32, baseline_from_frame: 48_000 * 32, baseline_to_frame: 48_000 * 34 }] };

test("lead-in starts 3 s before the earliest edit, not 16 s before the landing", () => {
  assert.equal(leadInSeconds(base), 17);              // edit at 30 s, window at 10 s
  assert.equal(leadInSeconds({ ...base, changed_controls: [] }), 27); // landing at 40 s
  assert.equal(leadInSeconds({ ...base, window_start_frame: 48_000 * 29 }), 0, "clamped to the window");
});

test("a stale or different result is never shown under the new label", () => {
  const asked = { beats: 4, mode: "context", token: 2 };
  assert.ok(resultMatches(base, asked, 2));
  assert.ok(!resultMatches(base, asked, 3), "a newer request replaced it");
  assert.ok(!resultMatches({ ...base, advance_beats: 8 }, asked, 2), "host returned a different edit");
  assert.ok(!resultMatches({ ...base, mode: "level_matched" }, asked, 2), "different level mode");
});

test("pairs offer only their eligible sizes; Keep needs the same-gain listen", () => {
  assert.deepEqual(offeredBeats([8]), [8]);
  assert.deepEqual(offeredBeats(undefined), [4, 8]);
  assert.ok(!canKeep({ ...base, mode: "level_matched" }, true));
  assert.ok(!canKeep(base, false));
  assert.ok(canKeep(base, true));
});

test("coverage gate: an answer counts only after the changed interval played through without a jump", () => {
  const span = [2, 4];
  let c = NO_COVERAGE;
  for (const p of [0, 0.5, 1, 1.5, 2, 2.5, 3]) c = cover(c, true, p, span);
  assert.equal(c.heard, false, "stopped before the end of the change");
  c = cover(c, false, 3, span);
  for (const p of [3.2, 3.6, 4.1]) c = cover(c, true, p, span);
  assert.equal(c.heard, false, "resuming after a stop does not count the part before it");
  let d = NO_COVERAGE;
  for (const p of [0, 0.4, 3.0, 4.1]) d = cover(d, true, p, span);
  assert.equal(d.heard, false, "a jump over the change is not hearing it");
  let e = NO_COVERAGE;
  for (const p of [1.8, 2.2, 2.9, 3.6, 4.0]) e = cover(e, true, p, span);
  assert.equal(e.heard, true);
  assert.equal(cover(e, false, 0, span).heard, true, "once heard, it stays heard");
  const lanes = (s) => [{ voice: "rim", steps: s }];
  const off = Array(64).fill(false), moved = off.slice(); moved[20] = true; moved[22] = true;
  const [s0, s1] = lessonChangedSeconds({ frames_per_bar: 96000, rate_hz: 48000, versions: [{ lanes: lanes(off) }, { lanes: lanes(moved) }] });
  assert.ok(Math.abs(s0 - 20 * 0.125) < 1e-9 && Math.abs(s1 - 23 * 0.125) < 1e-9);
});
