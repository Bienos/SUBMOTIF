// node --test tests/*.test.mjs   (Node ≥ 22.18 strips TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { canKeep, leadInSeconds, offeredBeats, resultMatches } from "../src/landingChoice.ts";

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
