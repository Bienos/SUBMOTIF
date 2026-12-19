# SC6000 PRIME (lic-sc6000) — control behaviour table
Source: SC6000 PRIME / SC6000M PRIME User Guide v3.3.0 (https://cdn.inmusicbrands.com/engine/v3.3.0-ec84f739/SC6000%20PRIME%2C%20SC6000M%20PRIME%20-%20User%20Guide%20-%20v3.3.0.pdf), pp. 10–12 (top panel), 21 (platter display), 26–32 (operation, pad modes).
SHIFT is latching in SUBMOTIF (press SHIFT, then the shifted function; the keyboard Shift key also works on clicks).

control | manual | implementation | status
---|---|---|---
Touchscreen | performance view: track, key, BPM, pitch/range, time, waveform, pads, overview (tap = needle search), tap key = key change (needs key lock), tap Sync Lead | SScreen: header (layer box nA/nB, title, artist, BPM, key tap → key page), bars + beat meter, remaining time, sync-lead button (tr master), BPM/pitch/range/♪, flags, Waveform (zoom) with loop shading / active-loop stripes (row "Loop regions on the screen"), pad strip per mode (saved loops: `Loop n`), overview (seek) with loop shading | works
Media indicators USB/SD/LINK | lit when media connected | drawn, always off | disabled (USB/SD media slots)
MEDIA EJECT | list/eject USB/SD | unloads this deck (api.unloadDeck; the Library stands in for the media); while playing: "MEDIA IN USE" on the platter display, nothing ejected | implemented (type-check only; not run in the app or Playwright here)
VIEW | Library ↔ Performance view; double = Engine Lighting; hold = Profile | go("library") | works (lighting/profile: device menus)
SOURCE | list of sources | go("library") (the SUBMOTIF Library is the source) | works (USB/SD/network sources: hardware)
SHORTCUTS | open Control Center | screen page: QUANTIZE, BEAT GRID EDIT, KEY, SOURCE, close; key lit while open | works
LAYER | switch layer focus; platter shows layer | layer A = deck n, B = deck (n+2)%4; all transport/pads/screen follow the layer; platter flashes A/B | works (needs `decks`, passed by Booth)
BACK / FWD | Library navigation; from Performance view enter Library | go("library"); BACK also closes a screen page | works
SELECT/ZOOM turn | zoom waveform (perf view) | zoom 2…32 beats | works
SELECT/ZOOM push/hold | load (library) / hold = beat grid edit | hold 0.6 s → grid edit page: DOWNBEAT ◀▶ (shift 1 beat), SHIFT ◀▶ (5 ms), ANCHOR, BPM ∓0.05, /2, 2X, TAP, LOCK (api.correctGrid) | works (loading is done in the Library)
Platter | touch top + move = scratch (VINYL on), side = pitch bend | SJog on deck dn; vinyl flag; WHEEL ADJUST → sensitivity | works
Platter display | playhead position, artwork; temporary: auto-loop size, beat-jump size, layer, slip playhead | rotating tick-ring gap, art disc, red tick = slip playhead, 1.6 s messages (loop size, jump size, range, A/B, key reset) | works
WHEEL ADJUST | platter resistance (light…heavy) | jog sensitivity 1.5…0.5 | works (sensitivity is the software equivalent)
STOP TIME | brake time on pause (fast…slow) | vinyl_brake 0…6 s via api.setControl (per deck) | works (guide has no start time → vinyl_start unused)
VINYL | toggle vinyl (scratch) mode; lit brightly when on | local vinyl flag for SJog | works
PLAY/PAUSE | play/pause; SHIFT = stutter from cue | play(quantize)/pause; SHIFT: seek cue + play; LED lit playing, flashing paused | works
CUE | return to cue & stop; paused: hold = preview; set cue when paused off-cue; SHIFT = set cue while playing; flashes paused at cue | cue_down/cue_up; SHIFT: set_cue (quantized); LED flashes at cue paused | works
TRACK SKIP |◀◀ ▶▶| | previous/next track; |◀◀ in a paused track = to start; SHIFT = search | api.listTracks("") order + api.loadDeck(dn); paused mid-track |◀◀ → seek 0; SHIFT hold → scratch ±4 | works
PITCH FADER | pitch; synced: only the lead's fader works | rate within range; enabled unless synced and not master | works
PITCH BEND −/+ | hold = momentary slow/fast; SHIFT = range 4/8/10/20/50/100 % | nudge ∓0.03 while held; SHIFT steps range 4/8/10/20/50/100 % (−75…−100 % plays at the engine minimum 0.25×) | works
"0" LED | (centre indicator) | lit at 0 % | works
KEY LOCK/RESET | toggle key lock; SHIFT = reset to original key; key change via screen | keylock toggle; SHIFT → key_shift 0; key page: −/+ semitone (key_shift −12…12), original-key button, KEY SYNC button (master deck key → semitone shift via Camelot), DONE; LED blinks while key shifted | works
SYNC | activate sync; SHIFT = sync off | sync toggle; SHIFT: off | works
MASTER | set this unit as sync lead | tr master | works
SHIFT | hold for secondary functions | latching key (lit), screen flag | works
SLIP | slip mode | slip toggle; LED blinks while slip playhead is running; platter shows slip playhead | works
CENSOR/REVERSE | hold = censor (reverse, resume where it would have been); SHIFT = reverse latch (flashes); press again = normal | hold: slip+reverse, release restores; SHIFT: reverse latch (LED flashes); press while reversed → forward | works
HOT CUE (mode) | hot cue mode | mode key lit | works
LOOP (mode) | 1st press manual loop, 2nd auto loop | toggles mloop/aloop (key flashes in auto) | works
ROLL (mode) | roll; twice / SHIFT = sampler | roll; again or SHIFT → sampler (key flashes) | roll works; sampler disabled (no sample player in SUBMOTIF)
SLICER (mode) | 1st slicer, 2nd slicer loop | slicer / sliceloop (phrase loop set on entry, exited on leave) | works
PARAMETER ◀ ▶ | functions per pad mode | manual loop: ◀ arms the "active loop" toggle for the next saved-loop pad (guide p.30: "press and hold the Parameter ◀ button and press a pad with a saved loop"; latched here); auto loop/roll: halve/double pad sizes; slicer: slice repeat length 1/8…1 beat; hot cue: no documented function | works (disabled in hot cue mode: no function per the guide)
Pads — hot cue | dim = empty (press sets), lit = assigned (press jumps), SHIFT clears; with SLIP the jump is held and playback resumes where it would have been | api.setHotcue / seek / api.deleteCue; SLIP + playback: slip_jump hold on press, release returns; colours per pad | implemented (type-check only; not run in the app or Playwright here)
Pads — manual loop | dim pad: 1st press in, 2nd out (or press during a loop to save it); press = enable; ◀+pad = active loop (auto-engage); SHIFT deletes | saved loops stored with the track (api.addMemoryCue(in, out) → library memory loops; pads list them in track order, the library has no saved-loop slot number); pending in blinks; SHIFT → api.deleteCue; a saved loop flagged active is lit like any other saved loop (the guide gives no pad colour for active loops; the earlier yellow LED and the "▶" in the pad strip text were invented and are removed; the aria label still says "(active)"); ◀ + pad toggles the library flag (`api.setCueActive`, saved loops only; then the `submotif:active-loops` window event makes every unit showing the track reload its detail); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; and the first active loop ahead of the playhead is armed in the engine (`loop_arm`; engages when playback reaches it, re-armed on load and after each one engages/exits) | implemented (type-check only; not run in the app or Playwright here)
Loop regions on the screen (waveform, overview) | p.27: "The loop will be activated immediately, and the loop will be indicated as a shaded area in the waveform and track overview."; p.30: "Active loops will begin looping automatically as soon as they are reached, and are shown with a striped pattern in the track waveform." The guide's Performance View figure (p.18) shows the loop region as a gold band along the top of the waveform with a loop label | `LoopBands` overlays (the shared Waveform draws cues only): the playing loop = translucent gold shading over the loop region in the zoomed waveform and in the overview, plus a solid band along the top of the zoomed waveform; every saved loop flagged active (library flag `cues[i].active`) = a diagonal stripe pattern over its region in the zoomed waveform only (`data-active-loop-stripes`), not in the overview, as the guide says "track waveform". The guide specifies neither colour nor stripe geometry: the gold (#a8902a) is sampled from the p.18 figure; stripe angle (135°) and spacing are this unit's own choice | implemented, not verified (type-check only; not run in the app here)
Pads — auto loop | press = loop of that length, again = off | loop beats 1/8…16 (×bank) | works
Pads — roll | hold = roll 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 (triplets purple), resume on release | slip + loop beats, exit + slip restore | works
Pads — slicer | 8 slices of the 8-beat phrase, lit pad follows playback, hold plays slice, release resumes | slip + loop_set(slice × repeat), release loop_exit | works
Pads — slicer loop | as slicer but the phrase loops | phrase loop; release restores phrase loop at the looped slip position | works
Pads — sampler | trigger samples | — | disabled (no sample player)
AUTO LOOP knob turn | size 1/32…64; while looping double/halve; SHIFT = move loop | size index; resize active loop; SHIFT: move by 1 beat/step; platter shows size | works
AUTO LOOP push | create/activate auto loop; again = off | loop beats / loop_exit | works
LOOP IN / OUT | in, then out = loop; on an active loop: press to edit with the platter, press again to commit | in/out points (quantized); edit mode: platter overlay (¼ turn = 1 beat, arrows = 1/16 beat) → loop_set; keys flash while editing | works
BEAT JUMP ◀ ▶ | jump by size; SHIFT = size −/+ | beat_jump ±size; SHIFT steps 1/8…64; platter shows size | works
SD / USB 1 slots (front) | media | tooltip only | disabled (USB/SD media slots)
Power (rear) | power | not drawn as control | n/a (power)
