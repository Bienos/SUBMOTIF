# lic-rp8000mk2: Reloop RP-8000 MK2 behaviour table

Sources:
- Official instruction manual: https://www.reloop.com/media/custom/upload/Reloop-238668_Reloop_IM.pdf (English pp. 8–13: Designation 1–33, Operation 1–10, Firmware settings 11).
- Official Platter Play mode guide Rev 1.2: https://www.reloop.com/media/custom/upload/Reloop-rp-8000_mk2_platter_play_mode.pdf
- Panel legends: official top-view photo, https://www.reloop.com/media/catalog/product/2/3/8/238668_Reloop_TP.jpg
- Software-side pad-layer details (instant double, display modes, saved-loop hold-delete) are not in the Reloop manual. They come from the VirtualDJ MK2 manual (virtualdj.com/manuals/hardware/reloop/rp8000mk2/swcontrols.html) and from Serato conventions. Each row marks this.

Format: `control | manual | implementation (ids) | status`

## Turntable section
| control | manual | implementation | status |
|---|---|---|---|
| Platter (1) / slipmat | Direct-drive platter. Hand on the record. | `SJog` vinyl: touch the record to scratch/hold, touch the rim to nudge. Rotation follows position, and runs backwards when reversed. | works |
| Strobe dots + legend (+7.2 / +3.3 / 0 / −3.3 %) | Strobe rows lit by the illumination | 4 dot rows with counts 180/(1+off). Drift = platter speed − row speed, from the deck's true rate, so a row stands still at its pitch. The lamp glow follows MOTOR. | works |
| MOTOR ON/OFF knob on the turntable illumination (3) | Turns the motor on. The platter and stylus illumination light up. | `motor` state (persisted). OFF: platter brakes (`pause` with the vinyl_brake time), illumination goes dark, START/STOP is disabled. ON: lamps on. Does not start playback. | works |
| START/STOP (4) | Starts and stops the motor | `play` / `pause`. Spin-up = `vinyl_start`, stop = `vinyl_brake`. Lowers the tone-arm lift if raised. | works |
| 33 / 45 (5), LED | Speed select, LED lit. 33 + 45 together = 78 with both LEDs lit (setup pad 5). | base rate 1 / 1.35 / 2.34 (`rate`). A press within 350 ms of the other key = 78. Engine accepts up to 4.0. | works |
| 33 / 45 as PITCH BEND ◀ ▶ (Platter Play) | Temporary ±1 semitone (setup pad 6 green), or continuous transposing while held (red) | `rate` × 2^(±1/12) while held. Continuous mode ramps 0.1 semitone per 40 ms and returns on release. | works |
| REVERSE (9), LED | Platter runs counter-clockwise, LED lit. Press again to return. Setup pad 3: hold instead of toggle. | `reverse on/off`, toggle or momentary per setup pad 3 | works |
| Pitch range ±8 / ±16 (10), LEDs | ±8 % / ±16 % with LED. Both together = ±50 % (ULTRA) with both LEDs. | fader span 8 / 16 / 50 %. `rate` = base·(1+p/100), clamped at the engine's 0.25–4.0 (78 rpm +50 % = 3.5× fits; the fader tooltip says when a value is clamped). | works |
| ±8 / ±16 as SCALE ◀ ▶ (Platter Play) | Cycle the 22 scales (+ USR0–9). SHIFT+8 = Chromatic, SHIFT+16 = Custom 1. | `scale` index, shown on the LCD (CHrO, MAJ …) | works |
| SHIFT + ±16 = DISPLAY (white legend) | Display modes (VirtualDJ: pitch / BPM / elapsed / remaining) | LCD mode 0–3 (persisted) | works (from VirtualDJ manual) |
| PITCH RESET (11) + LED (12) | Deactivates the fader (LED on) and restores it on the next press. LED also lit when the pitch is at 0. | `reset` toggles; the rate sent uses 0 % while it is on. LED = reset OR fader at 0. | works |
| SHIFT + RESET / double-tap RESET = PLATTER PLAY | Enter/exit Platter Play. RESET or any pad-mode key exits. | `pp` state. Exiting restores the fader rate. | works |
| Pitch fader (13), green 0 LED | Stepless pitch, ±range. LED marks 0 %. | `SFader` (top = −), centre detent, follows external rate changes (sync/MIDI) | works |
| Pitch LCD (23) | Pitch (and BPM/time per software). Shows scale/note in Platter Play and CH-n in deck select. | 4-digit 7-segment: pitch % (true deck rate), BPM, m.ss elapsed/remaining, scale/note text, CH-n, 8.8.8.8. for LED check | works |
| TORQUE dial (8), CLASSIC … TURBO | 2.8–4.5 kgf·cm, stepless | Spin-up time = 0.2 s · 4.5 / torque (0.32 s … 0.20 s at 33⅓, scaled by speed) → `vinyl_start`. The time model is an estimate; the spec gives only "< 0.2 s". | works (time model estimated) |
| BRAKE ADJUST (7), MIN … 6 SEC. | Stop time 0.2–6 s, stepless | `vinyl_brake` = 0.2 + 5.8·t s. With setup pad 8 on, the start time also follows it. | works |
| Tone arm (15) / headshell (14) | Play position | The arm follows the play position (lead-in → run-out). Dragging the head shell needle-drops (`seek`); arrow keys move 10 s. | works |
| Tone-arm lift (18) | Raises/lowers the stylus | Up = silent at once (pause with 0 brake). Down = plays on from the same groove (if the motor is on). | works |
| Stylus illumination (6) | On with the motor. Can be pulled out. | Lit with MOTOR. Click to unplug/plug. | works |
| Anti-skating (19), counterweight (22/21), arm-height ring (16), ring lock (20), arm rest (17) | Mechanical setup | drawn, disabled `NA(...mechanical setting)` | disabled (no software meaning) |
| Power switch, voltage selector, RCA/USB/TT-Link ports (27–33) | Rear panel | Not on the face. Power is the host's job. | n/a |

## MIDI / performance section
| control | manual | implementation | status |
|---|---|---|---|
| SHIFT | Hold for 2nd/3rd layer | Held on the unit, keyboard Shift, or a quick tap latches it for the next key (LED blinks). The latch is a mouse accommodation. | works |
| CUE/SAVED key (USER1) | 1st press HOT CUE, again SAVED LOOP, SHIFT = USER 1 | Layer LED: red / yellow / orange (VirtualDJ colours). Leaves Platter Play. | works |
| LOOP/ROLL key (SLICE) | 1st AUTO LOOP, again ROLL, SHIFT = SLICER | same | works |
| SMPL/PITCH key (USER2) | 1st SAMPLER, again PITCH PLAY, SHIFT = USER 2 | same | works |
| Pads, HOT CUE | Unlit pad sets a cue, lit pad jumps, SHIFT+pad deletes. Colour = cue colour. With SLIP on, holding a cue plays from it and release returns. | `api.setHotcue(slot)`, `seek`, `api.deleteCue`; SLIP + playback: `slip_jump` hold on press, release returns to the slip playhead. 8 Serato-style colours, dim = empty. | implemented (type-check only; not run in the app or Playwright here) |
| Pads, SAVED LOOP | Store the active loop in an empty slot. Press toggles it. SHIFT jumps to it and activates. | Stored with the track in the library (`api.addMemoryCue(in, out)` = memory loop), listed in track order (no slot number in the library); loops an earlier build kept in localStorage are moved into the library once. `loop_set` / `loop_exit`. Hold 2 s deletes (`api.deleteCue`, VirtualDJ). | implemented (type-check only; not run in the app or Playwright here) |
| Pads, AUTO LOOP + SHIFT+pad1/2 (▲▼) | Loop lengths. SHIFT + pads 1/2 move the range. | `loop` beats 1/32…64, window of 8 (default 1/8–16). Same length again exits. | works |
| Pads, ROLL | Loop roll while held | slip on → `loop` → release `loop_exit` → slip off. Window 1/32–4 by default, SHIFT+1/2 moves it. | works |
| Pads, SLICER | 8 equal slices of the section, the section advances | 8-beat domain on the beat grid. Pad = `loop_set` of that slice with slip while held. The current slice is shown dim-lit. | works |
| Pads, SAMPLER | Plays Serato sampler slots, SHIFT stops | pads dark, `NA(no sample player)` | disabled: SUBMOTIF has no sample player (reviewed against ADR-066/067/068: still true — the engine has no sample playback and the app no sample library) |
| Pads, PITCH PLAY | Plays the cue at different pitches. SHIFT+pad picks the cue. | `key_shift` −7…+7 (range UP/MID/DOWN via a strip button) + `seek` to the chosen hot cue. Pad lit at the current shift, 0 = white. | works |
| Pads, USER 1 / USER 2 | User MIDI mappings (Serato MIDI panel) | Each pad is assignable to a deck action from strip dropdowns: cue (hold), play, sync, master, key lock, slip, censor, reloop, loop 4, beat jump ±1/4/8/16, key reset. Defaults: USER1 = beat jumps, USER2 = transport. Persisted. | works (app equivalent of user mapping) |
| Pads, PLATTER PLAY | 8 notes of the scale, coloured by octave (red C3, green C4, yellow C5, blue), root white | `rate` = base·2^(s/12) from C4 = 0 %. Notes above the engine's 4× rate are dim and disabled (only the top notes at 45/78 rpm). Setup pad 7 dims black keys. | works (notes above 4× rate disabled) (reviewed: still true — the host clamps `rate` to 0.25…4.0 and the engine rejects ≥ 4.0, so notes above 4× stay disabled; pitch-shifting them with `key_shift` would not be the platter-speed behaviour of the manual) |
| NAV encoder: turn / press / double press / SHIFT+press / hold 3 s | Browse / LOAD / INSTANT DOUBLE / BACK / deck select (CH-1…4) | Turn = library cursor (shown in the strip). Press = `api.loadDeck`. Double = load the other (master) deck's track at its position and state. SHIFT+press = crates level (turn = crate, press = open). Hold 3 s = LCD "CH-n". | works. Deck re-assignment: the unit's deck is set by the Booth, so turning only re-shows CH-n. |
| Encoder in Platter Play | Turn = octave/notes. SHIFT+turn = scale. Hold root pad + turn = transpose root, + press = C4. Custom scale: hold pad + turn = assign note. | Same; with a mouse, hold the pad and scroll the wheel. Custom scales USR0–9 persist (15 slots). | works |

## Firmware settings
| control | manual | implementation | status |
|---|---|---|---|
| Advanced setup (SHIFT+LOOP at power-on), pads 1–8 green/red | 1 extra MIDI, 2 start-up sequence, 3 reverse hold, 4 CUE/LOOP pitch bend in Platter Play, 5 78 rpm, 6 semitone bend, 7 piano brightness, 8 brake sets start | Strip SETUP opens the page; pads toggle the options (persisted). Pads 3–8 change behaviour as described. | pads 3–8 work. Pad 1 disabled (MIDI output). Pad 2 disabled (power-on sequence; no power switch). (reviewed: pad 1 = MIDI output hardware, pad 2 = power-on sequence — both still true) |
| LED check (SHIFT+CUE at power-on), encoder = brightness | All LEDs lit, encoder sets brightness | Setup page LED CHECK: all LEDs and the display lit (8.8.8.8.). The encoder sets pad brightness (persisted). | works |
| Firmware upgrade (SHIFT+SAMPLER at power-on) | USB updater | none | n/a (device maintenance) |
| Deck select / TT-Link | MIDI channel per deck | see the NAV row | partially: display only |

## Software strip (not on the hardware)
Title/artist or NAV browse line, pad mode or Platter Play state, elapsed/remaining, BPM, pitch ±range·rpm, REV / STYLUS UP / MOTOR OFF flags, KEY LOCK (DVS software key lock), SETUP, pitch-play RANGE, USER pad dropdowns.

Counts: 46 face controls/indicators listed. Working: 40. Disabled with a reason: 6 (sampler pads, anti-skating, counterweight, arm height ring, ring lock, setup pads 1/2 counted as one).
