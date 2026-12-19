# lic-ddjflx4 — DDJ-FLX4 behaviour table
Source: DDJ-FLX4 Instruction Manual (FrameMaker 2022/2024 edition, "Part names and functions" p.10–35, operations p.55–73,
Utilities p.144–147, specs p.159), copy from https://djcenter.ee/images/kasutusjuhendid/Pioneer-DDJ-FLX4.pdf
(the pioneerdj.com document links answered 403). rekordbox for Mac/Windows functions are primary; Serato-only
functions are used where rekordbox assigns nothing (SHIFT+OUT, SHIFT+PLAY).
File: apps/desktop/src/components/licensed/units/Flx4Unit.tsx. Deck n = 0 (left) / 1 (right); channel = deck.

control | manual | implementation (ids) | status
---|---|---|---
SHIFT (each deck) | hold + other control = 2nd function | hold (multi-touch), tap = latch for the next shifted control (outline shows), or keyboard Shift; global for both sides. No LED on the unit, so the latch outline is a software aid | works
IN | sets loop in; during loop: IN ADJUST with jog | not looping: loop-in = current frame (IN blinks until OUT); looping: toggles IN ADJUST (IN blinks, dashed ring on jog; jog drag 1 turn = 1 beat → `loop_set`; ←/→ = 1/32 beat) | works
OUT | sets loop out, loop starts; during loop: OUT ADJUST | `loop_set(start=IN, end=pos)`; looping: OUT ADJUST as above. IN/OUT lit while a loop plays | works
SHIFT+OUT (Serato) | vinyl mode on/off | toggles the deck's vinyl flag (jog top scratches vs bends) | works
4 BEAT/EXIT | 4-beat auto loop; during loop exit | `loop beats 4` / `loop_exit` | works
SHIFT+4 BEAT/EXIT (ACTIVE) | set/cancel nearest saved loop as Active Loop | toggles the active flag of the playing saved loop, else of the hot/memory loop nearest the playhead (flag stored in the library: `cues[i].active` via `api.setCueActive`, then the cues reload; a `submotif:active-loops` window event makes every open unit reload; old local-storage flags `activeloops.<asset>` are moved into the library once on load); the first active loop ahead of the playhead is armed with transport `loop_arm` (on load and after each loop engages/exits) and engages when playback reaches its in point | implemented (unit wiring type-checked only)
CUE/LOOP CALL ◀ / ▶ | call previous/next cue or loop; during loop ½X / 2X | previous/next memory cue/loop from `trackDetail.cues` → pause, seek, set_cue; a memory loop is set again (`loop_set` start…`loop_end_frame`); looping: `loop_set` half/double length | works
SHIFT+CALL ◀ (DEL) | delete called-up cue | `api.deleteCue` of the memory cue at the cue point | works
SHIFT+CALL ▶ (MEMORY) | save cue (cue standby) / loop | `api.addMemoryCue` at the cue point; during a loop the loop is stored as a memory loop (`addMemoryCue(in, out)`) | works
BEAT SYNC | press: sync on/off; hold ≥1 s: master; lit when synced | `sync on/off`, `master` after 1 s; LED = d.sync; locked on while Smart Fader is on | works
SHIFT+BEAT SYNC (TEMPO RANGE) | ±6 → ±10 → ±16 → WIDE | per-deck range (default ±10), re-sends the rate at the same slider position; WIDE = ±100 % clamped to the engine's 0.25…3.0 | works
TEMPO slider | playing speed, − at top, centre detent | `rate` = 1 + pos×range (inverted fader, centre detent) | works
Jog wheel top / outer | vinyl on: top scratches; outer (or top with vinyl off) bends | SJog: top (r<0.8) scratch, rim nudge; paused = scrub | works
SHIFT+jog top | fast search | SJog sensitivity ×6 while SHIFT | works
HOT CUE mode (pads A–H) | set / call (playback starts) / SHIFT clears; during loop playback a pad stores the loop (rekordbox hot loop) | `api.setHotcue` (during a loop with `loopEnd` = hot loop), call = seek+play, hot loop = `loop_set` + play, `api.deleteCue`; pad lit = stored | works
SHIFT+HOT CUE = KEYBOARD | pick hot cue, pads play it at +4…+7 / 0…+3 st; SHIFT+7/8 shift range; SHIFT+1–6 delete | as manual; `key_shift` per deck + seek/play; key blinks while in shift mode | works
PAD FX1 / SHIFT = PAD FX2 | hold pad = effect on, release = off; SHIFT selects 2nd bank (I–P / Y–AF) | dedicated engine FX unit per deck (deck 1 → unit 1, deck 2 → unit 2; ADR-092 eight chainable units): `beat_fx_type` / `beat_fx_time` / `beat_fx_bands` 7 / `beat_fx_depth` (= the BEAT FX LEVEL/DEPTH knob) / `beat_fx_target` = that channel / `beat_fx_on` 1 on press; on release `beat_fx_on` 0 and `beat_fx_target` 0 (un-routed). No longer borrows and restores the BEAT FX section's unit 0, so the pads and the BEAT FX section can sound together; SUBMOTIF default bank (rekordbox banks are user-assigned); VINYL BRAKE pads act as release-style FX | works (dedicated units: implemented, not fully verified in the real app)
BEAT JUMP | pads ±1, ±2, ±4, ±8 beats; SHIFT+7/8 halve/double the set | `beat_jump` (moves the loop while looping); set 1/8×…16× | works
SHIFT+BEAT JUMP = BEAT LOOP | pads 1/4…32 beats, same pad again cancels | `loop beats` / `loop_exit`; pad lit = active length | works
SAMPLER | pads play sampler slots | pads drawn disabled: NA("sampler slots …") | disabled (the engine has no sample playback and the app no sample library; reviewed against ADR-066/067/068, still true)
SHIFT+SAMPLER = KEY SHIFT | pads set key +4…+7 / 0…+3; SHIFT+7/8 shift | `key_shift` per deck; pad lit = current key | works
Mode key LEDs | lit = mode | lit for the primary mode, blinking for the SHIFT mode | works
CUE | paused: set cue; playing: back cue; hold: cue sampler; SHIFT: track start | `cue_down`/`cue_up` (engine semantics); SHIFT: seek 0. Legend lit when paused at cue, blinking when paused elsewhere | works
PLAY/PAUSE | play/pause | play/pause; LED lit playing, blinking paused | works
SHIFT+PLAY (Serato stutter) | back to temp cue and play | seek cue + play | works
LOAD 1/2 | load selected track | `api.loadDeck(deck, selected)`; refused while that deck plays | works
LOAD twice | Instant Doubles | loads the other deck's track, seeks to its position, plays if it plays | works
SHIFT+LOAD 1 (related) | Related Tracks | browse list = `api.similar(deck-1 track)` | works
SHIFT+LOAD 2 (VIEW) | enlarge browser | `useApp().go("library")` | works
Rotary selector turn | move cursor | steps through the browse list (All tracks / crate / related); read-out shows position, title, BPM, key | works
Rotary press | tree view ↔ track list | cycles crates → all tracks | works
SHIFT+press (BACK) | level up | back to All tracks | works
SHIFT+turn | enlarge waveform | no enlarged waveform on this unit; turns normally | n/a (software screen)
TRIM | channel gain, −∞…+9 | `trim` −24…+9 dB, 0 dB at 12 o'clock; bottom stop = off (−∞, Booth maps to `trim` −80) | works
EQ HI/MID/LOW | −26…+6 | profile-2 bands `eq_hi/eq_lomid/eq_lo`, 0 dB at 12 o'clock | works
CFX | Sound Color FX / Smart CFX, centre = off | `color` −1…+1 (dead-zone at centre) | works
SMART CFX | on/off (lit) | on: `color_fx`/`color_res` = preset (SUBMOTIF presets: DUB ECHO, SPACE, SWEEP, CRUSH, NOISE, FILTER-res); off restores the previous type | works (SUBMOTIF presets; rekordbox's loop/key Smart CFX parts not reproduced)
SHIFT+SMART CFX | change preset | next preset (applied immediately if on) | works
Channel level indicator | 5 LEDs pre-fader | `decks[c].peak` (max of L/R, measured after trim / EQ / colour and before the channel fader = pre-fader; peak, not RMS), −24/−15/−9/−3/0 dBFS (thresholds not in manual) | works
Headphones CUE (ch) | cue on/off | `cue` toggle, lit | works
SHIFT+CUE (ch) | tap tempo for the deck | taps → BPM → `rate` = tap/base BPM | works
Master CUE | master into headphones | `master_cue` toggle | works
HEADPHONES MIX | cue ↔ master | `cue_mix` | works
HEADPHONES LEVEL | level | `cue_db` audio taper −∞…0 dB | works
MASTER LEVEL | master level | `master_db` audio taper −∞…0 dB | works
MIC LEVEL | mic input level | NA("microphone input …") | disabled (no mic input)
Bluetooth MIDI indicator | off when connected over USB | drawn off with NA tooltip | disabled (Bluetooth)
SMART FADER | auto BPM blend, EQ LOW exchange, edge echo; Beat Sync forced on | master deck rate = gain-weighted base BPM of both decks; EQ LOW of ch1/ch2 crossfaded between 1/3–2/3 of crossfader travel (knob keeps showing the user value); crossfader reaching an edge → ECHO ½ beat on the deck being cut for 4 beats, on its own engine FX unit 4 (BEAT FX unit 0 untouched; implemented, not fully verified); other deck synced, sync key locked | works
Channel faders | level; SHIFT+slide = Fader Start (back cue when closed) | `fader`; SHIFT from bottom → play from cue, back to bottom → pause at cue | works
Crossfader | balance (ch1 left, ch2 right); SHIFT = crossfader start | `xf_pos`; fixed `xf_assign` 1/2 set on mount; SHIFT edge start/back cue | works
BEAT FX CH SELECT | 1 / 2 / 1&2 | `beat_fx_target` 1/2/3 (forced into this range on mount) | works
BEAT FX SELECT | next type; SHIFT previous | `beat_fx_type` cycles 17 engine types | works
BEAT ◀ / ▶ | beats down/up | `beat_fx_time` list 1/16…64 (REVERB/SHIMMER size 10–100 %, PITCH −100…+100 %) | works
SHIFT+BEAT ◀ (AUTO) / ▶ (TAP) | BPM auto / tap | `beat_fx_bpm` 0 / tapped BPM | works
LEVEL/DEPTH | parameter | `beat_fx_depth` | works
ON/OFF | on/off, flashes when on | `beat_fx_on`; blinking when on | works
SHIFT+ON/OFF (RELEASE FX) | manual: Beat FX is turned off and Release FX is applied | `beat_fx_on` 0 on the BEAT FX unit (unit 0), then VINYL BRAKE on engine FX unit 3 targeted at the selected channels for 2 beats, then unit 3 off and un-routed (no restore of unit 0 needed any more) | works (dedicated unit: implemented, not fully verified)
Read-out (software screen role) | — | transient HUD over the empty logo area shows browse cursor, FX type/beat/BPM, modes | software aid
Utilities (back spin, fader start off, crossfader reverse/cut lag, demo) | device menu | not drawn on the face | not applicable (device menu)
