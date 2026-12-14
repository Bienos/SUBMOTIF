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
