# SC6000M PRIME (lic-sc6000m) — control behaviour table
Source: SC6000 PRIME / SC6000M PRIME User Guide v3.3.0 (https://cdn.inmusicbrands.com/engine/v3.3.0-ec84f739/SC6000%20PRIME%2C%20SC6000M%20PRIME%20-%20User%20Guide%20-%20v3.3.0.pdf), pp. 14–16 (SC6000M top panel), 26–32 (operation, pad modes), Profile ▸ Playback (Motorized Platter Start).
Unit file: /home/user/SUBMOTIF/apps/desktop/src/components/licensed/units/Sc6000mUnit.tsx (logic copied from the SC6000 unit; M-specific rows marked ◆).
SHIFT is latching in SUBMOTIF (press SHIFT, then the shifted function; the keyboard Shift key also works on clicks).

control | manual | implementation | status
---|---|---|---
Touchscreen | performance view: track, key, BPM, pitch/range, time, waveform, pads, overview (tap = needle search), tap key = key change (needs key lock), tap Sync Lead | SScreen: header (layer box nA/nB, title, artist, BPM, key tap → key page), bars + beat meter, remaining time, sync-lead button (tr master), BPM/pitch/range/♪, flags, Waveform (zoom), pad strip per mode, overview (seek) | works
Media indicators USB/SD/LINK | lit when media connected | drawn, always off | disabled (USB/SD media slots)
MEDIA EJECT | list/eject USB/SD | unloads this deck (api.unloadDeck; the Library stands in for the media); while playing: "MEDIA IN USE" on the platter display, nothing ejected | implemented (type-check only; not run in the app or Playwright here)
VIEW | Library ↔ Performance view; double = Engine Lighting; hold = Profile | go("library") | works (lighting/profile: device menus)
SOURCE | list of sources | go("library") (the SUBMOTIF Library is the source) | works (USB/SD/network sources: hardware)
SHORTCUTS | open Control Center | screen page: QUANTIZE, BEAT GRID EDIT, KEY, SOURCE, PLATTER START, close; key lit while open | works
LAYER | switch layer focus; platter shows layer | layer A = deck n, B = deck (n+2)%4; all transport/pads/screen follow the layer; A/B pop-up on the touchscreen | works (needs `decks`, passed by Booth)
BACK / FWD | Library navigation; from Performance view enter Library | go("library"); BACK also closes a screen page | works
SELECT/ZOOM turn | zoom waveform (perf view) | zoom 2…32 beats | works
SELECT/ZOOM push/hold | load (library) / hold = beat grid edit | hold 0.6 s → grid edit page: DOWNBEAT ◀▶ (shift 1 beat), SHIFT ◀▶ (5 ms), ANCHOR, BPM ∓0.05, /2, 2X, TAP, LOCK (api.correctGrid) | works (loading is done in the Library)
◆ Platter (motorised, control record) | MOTOR on: spins, scratch and spin like a turntable; MOTOR off: playing = move to bend pitch, paused = move to scratch | SJog on deck dn, vinyl = motor ∨ paused (record top = scratch, outer rim = bend); record + stripe + strobe rim rotate with the playhead at 33⅓ rpm (200°/s) while the motor runs, stand still while playing with the motor off (no jump when switched back) | works
◆ Platter display | none on the SC6000M (guide: platter display is SC6000 only; values "shown in the touchscreen") | temporary values (loop size, beat-jump size, range, layer, motor/torque, key reset) shown as a 1.6 s pop-up on the touchscreen | works
◆ TORQUE ADJUST (rotary switch NORMAL/HIGH) | HIGH = heavier, stronger "modern" feel; NORMAL = lighter "classic" feel | two-position switch (press/Enter toggles; pointer drawn at the NORMAL/HIGH dot): sets the motor spin-up used for vinyl_start (HIGH 0.2 s, NORMAL 0.45 s — model values, the guide gives no times) and platter feel (SJog sensitivity 0.85 / 1.0) | works (times are estimates)
STOP TIME | brake time when pausing with PLAY/PAUSE (fast…slow) | vinyl_brake 0…6 s via api.setControl (deck dn) | works
◆ MOTOR | press: platter motor on/off; audio is not interrupted when switching during playback | local motor flag (default on, lit with blue legend); controls SJog mode, platter rotation and vinyl_start (0 when off); screen flag "MOTOR OFF" | works
PLAY/PAUSE | play/pause; SHIFT = stutter from cue | play(quantize)/pause; SHIFT: seek cue + play; LED lit playing, flashing paused | works
CUE | return to cue & stop; paused: hold = preview; set cue when paused off-cue; SHIFT = set cue while playing; flashes paused at cue | cue_down/cue_up; SHIFT: set_cue (quantized); LED flashes at cue paused | works
TRACK SKIP |◀◀ ▶▶| | previous/next track; |◀◀ in a paused track = to start; SHIFT = search | api.listTracks("") order + api.loadDeck(dn); paused mid-track |◀◀ → seek 0; SHIFT hold → scratch ±4 | works
PITCH FADER | pitch; synced: only the lead's fader works | rate within range; enabled unless synced and not master | works
PITCH BEND −/+ | hold = momentary slow/fast; SHIFT = range 4/8/10/20/50/100 % | nudge ∓0.03 while held; SHIFT steps range 4/8/10/20/50/100 % (rate 0.25…4.0; −75…−100 % plays at the engine minimum 0.25×) | works
"0" LED | (centre indicator) | lit at 0 % | works
KEY LOCK/RESET | toggle key lock; SHIFT = reset to original key; key change via screen | keylock toggle; SHIFT → key_shift 0; key page: −/+ semitone (key_shift −12…12), original-key button, KEY SYNC button (master deck key → semitone shift via Camelot), DONE; LED blinks while key shifted | works
SYNC | activate sync; SHIFT = sync off | sync toggle; SHIFT: off | works
MASTER | set this unit as sync lead | tr master | works
SHIFT | hold for secondary functions | latching key (lit), screen flag | works
SLIP | slip mode | slip toggle; LED blinks while slip playhead is running; waveform shows the slip playhead | works
CENSOR/REVERSE | hold = censor (reverse, resume where it would have been); SHIFT = reverse latch (flashes); press again = normal | hold: slip+reverse, release restores; SHIFT: reverse latch (LED flashes); press while reversed → forward | works
HOT CUE (mode) | hot cue mode | mode key lit | works
LOOP (mode) | 1st press manual loop, 2nd auto loop | toggles mloop/aloop (key flashes in auto) | works
ROLL (mode) | roll; twice / SHIFT = sampler | roll; again or SHIFT → sampler (key flashes) | roll works; sampler disabled (no sample player in SUBMOTIF)
SLICER (mode) | 1st slicer, 2nd slicer loop | slicer / sliceloop (phrase loop set on entry, exited on leave) | works
PARAMETER ◀ ▶ | functions per pad mode | manual loop: ◀ arms "active loop" toggle; auto loop/roll: halve/double pad sizes; slicer: slice repeat length 1/8…1 beat; hot cue: no documented function | works (disabled in hot cue mode: no function per the guide)
Pads — hot cue | dim = empty (press sets), lit = assigned (press jumps), SHIFT clears; with SLIP the jump is held and playback resumes where it would have been | api.setHotcue / seek / api.deleteCue; SLIP + playback: slip_jump hold on press, release returns; colours per pad | implemented (type-check only; not run in the app or Playwright here)
Pads — manual loop | dim pad: 1st press in, 2nd out (or press during a loop to save it); press = enable; ◀+pad = active loop (auto-engage); SHIFT deletes | saved loops stored with the track (api.addMemoryCue(in, out) → library memory loops; pads list them in track order, the library has no saved-loop slot number); pending in blinks; SHIFT → api.deleteCue; active loops shown yellow; ◀ + pad toggles the library flag (`api.setCueActive`, saved loops only; then the `submotif:active-loops` window event makes every unit showing the track reload its detail); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; and the first active loop ahead of the playhead is armed in the engine (`loop_arm`; engages when playback reaches it, re-armed on load and after each one engages/exits) | implemented (type-check only; not run in the app or Playwright here)
Pads — auto loop | press = loop of that length, again = off | loop beats 1/8…16 (×bank) | works
Pads — roll | hold = roll 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 (triplets purple), resume on release | slip + loop beats, exit + slip restore | works
Pads — slicer | 8 slices of the 8-beat phrase, lit pad follows playback, hold plays slice, release resumes | slip + loop_set(slice × repeat), release loop_exit | works
Pads — slicer loop | as slicer but the phrase loops | phrase loop; release restores phrase loop at the looped slip position | works
Pads — sampler | trigger samples | — | disabled (no sample player)
AUTO LOOP knob turn | size 1/32…64; while looping double/halve; SHIFT = move loop | size index; resize active loop; SHIFT: move by 1 beat/step; touchscreen pop-up shows size | works
AUTO LOOP push | create/activate auto loop; again = off | loop beats / loop_exit | works
LOOP IN / OUT | in, then out = loop; on an active loop: press to edit with the platter, press again to commit | in/out points (quantized); edit mode: platter overlay (¼ turn = 1 beat, arrows = 1/16 beat) → loop_set; keys flash while editing | works
BEAT JUMP ◀ ▶ | jump by size; SHIFT = size −/+ | beat_jump ±size; SHIFT steps 1/8…64; touchscreen pop-up shows size | works
SD / USB 1 slots (front) | media | tooltip only | disabled (USB/SD media slots)
Power (rear) | power | not drawn as control | n/a (power)
◆ Motorized Platter Start (Profile ▸ Playback) | Normal: track starts with the motor spin-up; Instant: plays at once, platter catches up | Control Center (SHORTCUTS) button PLATTER START NORMAL/INSTANT → vinyl_start = torque spin-up or 0 | works (placed in the Control Center: the Profile menu itself is a device menu)
◆ "M / MOTORIZED" mark, 12 o'clock and diamond platter markers | printed / static | drawn | n/a (artwork)
