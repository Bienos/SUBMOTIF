# App smoke hardening — 19 Dec 2026
`apps/desktop/e2e/smoke.py` failed intermittently at different steps on unchanged builds (Booth pause, loop IN/OUT,
key lock, Transition lab Propose, taste-profile select, a covered side-panel button, a "biggest moment" button).
No check was removed, skipped or loosened.

## Diagnosis (with evidence)
The `click` helper now records which element received the pointer press and which received the click event:
- **Layout shift after selecting a track.** The press meant for `Load deck 3` landed on a table cell (`TD`): the
  inspector loads and grows after a row is selected, moving the button between WebDriver measuring it and pressing.
- **Layout shift under the pointer (app defect, fixed).** The press reached a "biggest moment" button but its click
  went to the surrounding list (`ant-moments`). Moving the pointer off the Anticipation map changed the hover line
  from a long explanation to a short hint, so its height changed and the button moved between press and release.
  The same mechanism applies to the Booth: the Anticipation panel above the rig updates twice a second and its lines
  changed length, moving the rig's buttons. This plausibly caused the earlier Booth flakes (pause, loop, key lock);
  they started after the panel moved above the rig.
- **Data loading after navigation.** Selects were set before the screen had loaded its data, and a late load
  overwrote them (Transition lab, taste profile).
- **Toasts covering controls.** A notification covered a side-panel button and WebDriver refused the click.

## Fixes
- **App:**
  - The Anticipation map's hover line has a fixed one-line height (full text in a tooltip).
  - The Booth Anticipation panel's status line and advice rows have fixed heights (full text in tooltips), so the rig
    no longer moves while the panel updates. The note moved into the status line.
- **Test (`click`):**
  - Scrolls the target into view and waits until it is the topmost element at its centre (covered → wait and retry).
  - Waits until its position is the same across two samples 150 ms apart (layout settled).
  - Re-finds it if it was re-rendered.
  - Fails immediately with a clear message if a press lands on another element. It still uses native WebDriver clicks,
    because some hardware buttons act on pointer down/up.
- **Test (steps):** the dropdowns are re-applied until the host has the value; `pause_deck` confirms each Booth pause
  (with a visible note and a transport fallback); a check confirms every deck is stopped before the mixer changes.

## Result
After the fixes: **5 consecutive runs of the same build, each 62 passed / 0 failed, with no notes** (no covered
target, no misdirected press, no pause fallback). Logs: `smoke_hardening_runs.txt`. Earlier failing logs:
`a11_anticipation_smoke_flaky_run*.txt`, `a11_smoke_flakes_v2a.txt`.

## Second pass — after merging all branches (19 Dec 2026)
The merged app's smoke grew to 85 checks (Talk, groove sketch, chapters, repair, licensed Booth units …). To expose
timing flakes it was also run with every CPU core busy (`nproc` busy loops beside Xvfb + WebKit).

**Fixed sleeps replaced by waits on the real condition** (engine telemetry or DOM), without loosening any check:
shape-point keyboard move, Booth play (the engine-clock checks now also require advance ≥ 0.6 × elapsed wall time,
so waiting cannot hide a slow clock), hot-cue seek and jump, pause before the jog, jog result, REV/SLIP (≥ 1 s
reversed, position read the moment reverse turns off, so a missing SLIP jump still fails), restore while playing.

**Flakes found under load, with causes:**
- *Loop IN/OUT* (1 of 3 loaded runs): the player's IN/OUT use the position from the UI's telemetry poll; under load the
  poll stalled, OUT saw the same position as IN and was ignored. The test now presses OUT once the OUT button is
  enabled and the deck's own time display has moved 2 s; the check compares the loop with the real playhead travel.
- *Key lock press landing on "Tempo range"* (1 of 5): the Booth rig zooms to `main`'s width; a vertical scrollbar
  appearing or disappearing rescaled the rig and moved every control. Changes: the Booth's `main` always
  reserves its scrollbar (app), and the click helper needs three equal position samples over 300 ms (was two).
  These two alone did **not** cure it (1 failure in the next 5 loaded runs). The step runs right after the test
  unloads deck 2, which re-renders empty and rescales the rig; the test now waits until deck 2 shows empty before
  pressing. After that: 3 of 3 loaded runs passed. This is the likely cause, inferred from where it happens, not
  instrumented proof.

**Merge defects the smoke exposed (app fixes, not flakes):** the Pioneer non-affiliation note was missing when the
licensed replica skins are on (now shown whenever Pioneer models are on screen); a leftover fixed 220 px sidebar width
spilled under the Booth content in the compact shell and covered the nav (the grid now sizes the sidebar); the
open-licence panel moved to Get music (smoke step updated). Tracked `__pycache__` files removed and ignored.

**Runs (same build unless noted; logs in `smoke_hardening_pass2_runs.txt`):** normal load 5/5 at 85/85. Full CPU load,
in order of fixes: 2/3 (loop IN/OUT), 4/5 (Key lock), 4/5 (Key lock, after scrollbar + 3-sample change),
3/3 after the deck-2 wait. Not proven flake-free: 3 clean loaded runs is evidence, not a guarantee.
