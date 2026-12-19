# Licensed units — real-app control sweep (14 Dec 2026)

Licensed Linux build (`SUBMOTIF_LICENSED_SKINS=1 npx tauri build --no-bundle`), driven through tauri-driver/WebDriver.
Each unit was mounted in the Booth with tracks loaded; every enabled control was pressed (buttons) or moved both ways (knobs,
faders), and the engine state (registry values, deck state, cues) plus the unit's own display/LEDs were compared before and after.
Controls with no visible result were re-tested one by one on a freshly mounted unit, first with the decks paused, then playing,
buttons read while held and after release (`apps/desktop/e2e/licensed_retest.py`).

Scripts: `apps/desktop/e2e/licensed_controls.py` (targeted checks + sweep), `apps/desktop/e2e/licensed_retest.py`.

## Targeted checks (engine state read back)

PLAY starts / second press pauses or stops, tempo/pitch fader changes rate, SYNC toggles, hot cue A/1 stores a cue, channel 1
fader / EQ high (MODEL 1: contour HPF) / trim, channel 1 CUE (battle mixers: cue selector), crossfader, master level, no JS errors.

| Model | Passed | Not applicable |
|---|---|---|
| cdj3000x | 7/7 | — |
| cdj3000 | 7/7 | — |
| cdj2000nxs2 | 7/7 | — |
| sc6000 | 7/7 | — |
| sc6000m | 7/7 | — |
| sl1200mk7 | 5/7 | SYNC toggles, hot cue A stores a cue |
| sl1210mk7 | 5/7 | SYNC toggles, hot cue A stores a cue |
| rp8000mk2 | 6/7 | SYNC toggles |
| djma9 | 8/8 | — |
| djmv10 | 8/8 | — |
| djm900nxs2 | 8/8 | — |
| djm750mk2 | 8/8 | — |
| djm450 | 8/8 | — |
| xone96 | 8/8 | — |
| xone92 | 8/8 | — |
| xonepx5 | 8/8 | — |
| xone43 | 8/8 | — |
| xone23 | 8/8 | — |
| model1 | 7/7 | — |
| x1850 | 8/8 | — |
| mp2015 | 7/7 | — |
| djms11 | 8/8 | — |
| djms7 | 8/8 | — |
| djms5 | 8/8 | — |
| rane72 | 8/8 | — |
| rane70 | 8/8 | — |
| reloopelite | 8/8 | — |
| ddjflx4 | 13/13 | — |
| ddjflx10 | 13/13 | — |
| ddjrev7 | 13/13 | — |
| xdjrx3 | 13/13 | — |
| xdjxz | 13/13 | — |
| opusquad | 13/13 | — |
| prime4 | 13/13 | — |
| primegoplus | 13/13 | — |
| mixstreamproplus | 13/13 | — |
| raneone | 13/13 | — |
| s4mk3 | 13/13 | — |

Total: 344/349 passed, 5 not applicable (turntables have no SYNC/hot cues; RP-8000 MK2 has no standalone SYNC), 0 failed.

## Sweep

| Model | Controls operated | Engine effect | Display/LED only | Opens Library | Re-tested | Still no effect |
|---|---|---|---|---|---|---|
| cdj3000x | 94 | 44 | 39 | 0 | 11 | 0 |
| cdj3000 | 98 | 39 | 36 | 0 | 23 | 0 (1 relabelled) |
| cdj2000nxs2 | 93 | 24 | 59 | 8 | 8 | 0 (1 relabelled) |
| sc6000 | 84 | 19 | 43 | 6 | 24 | 0 (1 relabelled) |
| sc6000m | 84 | 23 | 39 | 6 | 24 | 0 (1 relabelled) |
| sl1200mk7 | 18 | 5 | 8 | 0 | 5 | 0 |
| sl1210mk7 | 18 | 5 | 8 | 0 | 5 | 0 |
| rp8000mk2 | 54 | 12 | 18 | 0 | 24 | 0 (1 relabelled) |
| djma9 | 65 | 59 | 2 | 0 | 4 | 0 |
| djmv10 | 69 | 65 | 2 | 0 | 2 | 0 |
| djm900nxs2 | 56 | 52 | 1 | 0 | 3 | 0 |
| djm750mk2 | 53 | 50 | 0 | 0 | 3 | 0 |
| djm450 | 40 | 36 | 4 | 0 | 0 | 0 |
| xone96 | 74 | 49 | 4 | 0 | 21 | 0 |
| xone92 | 62 | 54 | 3 | 0 | 5 | 0 |
| xonepx5 | 64 | 42 | 19 | 0 | 3 | 0 |
| xone43 | 35 | 33 | 1 | 0 | 1 | 0 |
| xone23 | 25 | 25 | 0 | 0 | 0 | 0 |
| model1 | 33 | 33 | 0 | 0 | 0 | 0 |
| x1850 | 51 | 40 | 6 | 0 | 5 | 0 |
| mp2015 | 50 | 35 | 9 | 0 | 6 | 0 |
| djms11 | 77 | 37 | 18 | 0 | 22 | 0 |
| djms7 | 77 | 36 | 19 | 0 | 22 | 0 |
| djms5 | 44 | 33 | 10 | 0 | 1 | 0 |
| rane72 | 79 | 44 | 33 | 0 | 4 | 0 |
| rane70 | 83 | 36 | 30 | 0 | 47 | 0 |
| reloopelite | 78 | 31 | 44 | 0 | 3 | 0 |
| ddjflx4 | 78 | 41 | 31 | 0 | 37 | 0 (7 relabelled) |
| ddjflx10 | 152 | 62 | 41 | 1 | 81 | 0 (1 relabelled) |
| ddjrev7 | 126 | 48 | 36 | 0 | 42 | 0 (7 relabelled) |
| xdjrx3 | 139 | 67 | 70 | 0 | 2 | 0 |
| xdjxz | 157 | 80 | 50 | 0 | 64 | 0 |
| opusquad | 139 | 42 | 25 | 0 | 72 | 0 |
| prime4 | 153 | 99 | 46 | 0 | 8 | 0 |
| primegoplus | 75 | 41 | 23 | 0 | 11 | 0 |
| mixstreamproplus | 65 | 39 | 23 | 0 | 3 | 0 |
| raneone | 103 | 61 | 31 | 0 | 11 | 0 |
| s4mk3 | 140 | 75 | 29 | 2 | 68 | 0 |

Totals: 2985 controls operated; every control without a visible result in the sweep (675) was re-tested individually;
0 have no effect. 20 re-test targets were not found under their first label because the label carries state (a pad
that already holds a cue reads "HOT CUE 1 0:03" instead of "(empty)", a lit range key changes its text); storing and calling hot
cues on those units passes in the targeted checks. Disabled controls (features needing hardware SUBMOTIF does not have) were not
operated; each carries its reason.

## What this does and does not show

- Shown: every enabled control of every unit is wired — it changes the engine or the unit's own display/LEDs, and the main
  functions do what the label says (targeted checks).
- Not shown: that each control behaves exactly like the physical unit in every mode; behaviour follows each model's manual
  (tables in this folder, one file per model) and was not compared against hardware (none available here).
- Keyboard steps of detented selector knobs are small (1/40 of the range), so a 3-position selector needs several presses;
  mouse drag works as expected.

## 14 Dec 2026 (later) — after ADR-065 (FX CUE, sub-parameter, submix, WASH OUT, slip hot cue, eject, trim off, saved loops)

Licensed build rebuilt. `e2e/licensed_controls.py --nosweep`: 344/349 targeted checks pass, 5 not applicable (same as
before; the CDJ-3000X hot-cue check now frees slot A before mounting, since units read cues when they mount).
`e2e/licensed_newfeatures.py`: 7/7 — DJM-A9 trim bottom stop sends −80 (off); MP2015 SUB key sets `submix`;
X1850 WASH OUT key sets `color_fx` 6 and FX CUE sets `beat_fx_cue`; CDJ-3000X hot cue pressed during a loop stores a
hot loop (frame 96000, loop end 144000); CDJ-3000X USB STOP ejects the paused deck; no JS errors.
The full per-control sweep was not re-run after these changes.

## 14 Dec 2026 (evening) — after ADR-066 (active loops, SYNC ratio, per-channel colour FX, new beat FX and sub-parameters, outputs)

Licensed build rebuilt. `e2e/licensed_controls.py --nosweep`: 344/349 pass, 0 fail, 5 not applicable.
`e2e/licensed_newfeatures.py`: 10/10 — the seven ADR-065 checks plus PRIME GO+ channel 1 Wash Out sets only
`color_fx_ch:0` = 6 (channel 2 stays 0), XONE:96 booth MID moves `booth_eq_mid` (0 → 3.2 dB), DJM-900NXS2 master balance
moves `master_balance`; no JS errors. Full per-control sweep not re-run.

## 14 Dec 2026 (night) — after ADR-067 (two beat FX units, six more beat FX, HELIX/HELIX OUT/FILL OUT, library active loops)

Licensed build rebuilt. `e2e/licensed_controls.py --nosweep`: 344/349 pass, 0 fail, 5 not applicable.
`e2e/licensed_newfeatures.py`: 10/10. Full per-control sweep not re-run.

## 14 Dec 2026 (late) — after ADR-092 (Beat FX 32–42, eight FX units, per-unit tempo, telemetry ABI 4, unit wiring of 38 skins)

Licensed Linux build (`SUBMOTIF_LICENSED_SKINS=1 npx tauri build --no-bundle`, twice: the second build after the three fixes listed
under "Findings"), Xvfb :99 + tauri-driver 2.2.0 + WebKitWebDriver, 7 synthetic fixture tracks (`engine/build/sm_fixture`, titles
Alpha…Eta) imported by `e2e/smoke.py`. Nothing here compares against physical hardware or listening.

| Script | Result |
|---|---|
| `e2e/smoke.py` (licensed binary) | **46 passed, 0 failed** (7 tracks imported and analysed) |
| `e2e/licensed_controls.py --nosweep` (first build) | **344/349 pass, 0 fail, 5 not applicable** (turntables have no SYNC / hot cues; RP-8000 MK2 has no standalone SYNC) — identical to the earlier runs |
| `e2e/licensed_newfeatures.py` (ADR-065…067 checks) | **10/10** |
| `e2e/licensed_newfeatures_adr068.py` (new, 218 checks) | first run 205/218; after the fixes below on the second build **218/218** |
| `e2e/licensed_controls.py` full sweep (second build) | targeted part again **344/349, 0 fail, 5 n/a**; sweep table below |
| `e2e/licensed_retest.py` | all **553** controls the sweep could not judge on its own were re-tested on a fresh mount: **533 show an engine / display / navigation effect, 0 show none**, 19 could not be found under their first label (state-carrying labels, e.g. "Hot cue A" once a cue is stored, X-PAD filter steps; storing/calling hot cues is covered by the targeted checks), 1 is disabled on a fresh unit (CDJ-3000 "Key sync", needs a key reading) |

### Sweep (2972 controls operated or re-tested; 18 more skipped on purpose because their label matches the script's RISKY pattern, eject, unload, power, panic, quit, link export, USB stop, standby)

Columns: *Engine effect* = registry/deck/cue state changed; *Display/LED only* = only the unit's own display changed (stable DOM);
*Opens Library* = navigates; *Re-tested* = controls the sweep could not classify by itself (no visible change, unstable live display, or label gone after
an earlier control changed state) and that were then re-operated one by one on a freshly mounted unit, paused and playing.

| Model | Controls operated | Engine effect | Display/LED only | Opens Library | Re-tested | Still no effect | Not found by first label | Disabled when fresh |
|---|---|---|---|---|---|---|---|---|
| cdj3000x | 94 | 44 | 40 | 0 | 10 | 0 | 0 | 0 |
| cdj3000 | 99 | 40 | 39 | 0 | 20 | 0 | 1 | 1 |
| cdj2000nxs2 | 94 | 22 | 62 | 8 | 2 | 0 | 1 | 0 |
| sc6000 | 84 | 21 | 41 | 6 | 16 | 0 | 1 | 0 |
| sc6000m | 84 | 23 | 39 | 6 | 16 | 0 | 1 | 0 |
| sl1200mk7 | 18 | 4 | 9 | 0 | 5 | 0 | 0 | 0 |
| sl1210mk7 | 18 | 5 | 8 | 0 | 5 | 0 | 0 | 0 |
| rp8000mk2 | 54 | 12 | 18 | 0 | 24 | 0 | 0 | 0 |
| djma9 | 67 | 61 | 2 | 0 | 4 | 0 | 0 | 0 |
| djmv10 | 72 | 67 | 2 | 0 | 3 | 0 | 0 | 0 |
| djm900nxs2 | 59 | 55 | 1 | 0 | 3 | 0 | 0 | 0 |
| djm750mk2 | 54 | 52 | 0 | 0 | 2 | 0 | 0 | 0 |
| djm450 | 41 | 37 | 4 | 0 | 0 | 0 | 0 | 0 |
| xone96 | 58 | 50 | 5 | 0 | 3 | 0 | 0 | 0 |
| xone92 | 62 | 54 | 3 | 0 | 5 | 0 | 0 | 0 |
| xonepx5 | 64 | 42 | 20 | 0 | 2 | 0 | 0 | 0 |
| xone43 | 35 | 33 | 1 | 0 | 1 | 0 | 0 | 0 |
| xone23 | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 0 |
| model1 | 33 | 33 | 0 | 0 | 0 | 0 | 0 | 0 |
| x1850 | 56 | 44 | 6 | 0 | 6 | 0 | 0 | 0 |
| mp2015 | 46 | 39 | 7 | 0 | 0 | 0 | 0 | 0 |
| djms11 | 79 | 39 | 18 | 0 | 22 | 0 | 0 | 0 |
| djms7 | 78 | 40 | 0 | 0 | 38 | 0 | 0 | 0 |
| djms5 | 44 | 30 | 12 | 0 | 2 | 0 | 0 | 0 |
| rane72 | 79 | 41 | 34 | 0 | 4 | 0 | 0 | 0 |
| rane70 | 83 | 33 | 0 | 0 | 50 | 0 | 0 | 0 |
| reloopelite | 78 | 31 | 30 | 0 | 17 | 0 | 0 | 0 |
| ddjflx4 | 78 | 41 | 32 | 0 | 5 | 0 | 0 | 0 |
| ddjflx10 | 138 | 59 | 29 | 1 | 49 | 0 | 1 | 0 |
| ddjrev7 | 126 | 53 | 35 | 0 | 38 | 0 | 0 | 0 |
| xdjrx3 | 139 | 56 | 80 | 0 | 3 | 0 | 1 | 0 |
| xdjxz | 157 | 73 | 55 | 0 | 29 | 0 | 10 | 0 |
| opusquad | 139 | 41 | 26 | 0 | 72 | 0 | 1 | 0 |
| prime4 | 152 | 98 | 49 | 0 | 5 | 0 | 0 | 0 |
| primegoplus | 77 | 36 | 0 | 0 | 41 | 0 | 1 | 0 |
| mixstreamproplus | 65 | 38 | 23 | 0 | 4 | 0 | 0 | 0 |
| raneone | 103 | 60 | 32 | 0 | 11 | 0 | 0 | 0 |
| s4mk3 | 140 | 75 | 27 | 2 | 36 | 0 | 1 | 0 |

Totals: 2972 controls, 1607 with an engine effect in the sweep itself, 789 display/LED only, 23 navigate; the remaining 553 (268 no visible
change, 94 unstable display, 191 label no longer present) were all re-tested as described above.

### Findings of this run (real defects found by running the app, fixed)
1. **Engine:** an explicit loop (`loop_set`, `loop_beats`, `reloop`) did not clear a pending ACTIVE LOOP arm, so *LOOP EXIT* inside an armed
   loop was undone on the next control tick (SC6000 / SC6000M shading stayed). Fixed in `engine.cpp`; `engine_tests` now checks it (fails without the fix, 43/43 with it).
2. **MODEL 1:** the forced post-EQ cue was applied only on the first render, before the first telemetry frame; it now follows the value.
3. **CDJ-3000:** AUTO CUE was not re-applied when the same track was loaded again after an unload; fixed.
Test errors found in the new script (not product defects): S7's first FX key is selected on mount (a second press deselects), S4 MIXER FX is on by
default, SEVENTY-TWO patterns now start at the 0x1111 default (an earlier draft assumed unpublished factory data), and grid commits are debounced
(poll for the new revision instead of a fixed wait).

### Not verified by this run
Sound of the new effects in the real app (checked in `engine_tests` on synthetic signals only); anything about the physical units; MIDI; the
FLX10 and DJM-S7 manuals were not available (see ADR-092); effects of controls whose only function is on a unit's own screen were
checked at the state level (aria value / registry), not as a visual comparison.
