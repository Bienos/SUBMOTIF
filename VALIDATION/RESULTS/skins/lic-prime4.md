# lic-prime4 — PRIME 4+ behaviour table

Source: the official combined user guide "User Guide – PRIME 4, PRIME 4+, PRIME 2, PRIME GO, PRIME GO+, SC LIVE 4, SC LIVE 2" (v4.x, 106 pp.), served for the product at https://m.media-amazon.com/images/I/E1XxGKCuPSL.pdf. Sections used: Features › PRIME 4 / PRIME 4+ Top Panel (items 1–69) and Front Panel, Platter Display Overview, Loading Tracks, Beat Grid Editing, Pad Modes, BPM FX and Appendix › BPM Effects, Technical Specifications (728.47 × 496.82 mm). Older PRIME 4 v1.1 guide (cdn.inmusicbrands.com) used for cross-checking only.
File: apps/desktop/src/components/licensed/units/Prime4Unit.tsx. Engine ids are `set(id, target, value)` and `tr(deck, cmd)`.
The DECK buttons pick which deck each side controls: left = deck 1 or 3, right = deck 2 or 4. Every deck-section control below acts on that side's focused deck (`dn`).

Format: control | manual | implementation | status

## Screen / browse block (centre)
Touchscreen (1) | multi-touch display: Performance and Library views | SScreen: Performance view shows four deck headers (title, SYNC/LEAD, pitch %, range, key, BPM, remaining time that turns red under 30 s, an overview waveform you can tap to seek, drag-and-drop loading), the hot-cue strips for both focused decks, and four scrolling waveforms in panel order 3·1·2·4. Library view lists `api.listTracks("")` with a selection bar and a load-to-deck dialog. Tapping the key opens Key change (needs KEY LOCK): ± semitone, SYNC, RESET (`key_shift`) | works
Browse knob turn (2) | scrolls lists | moves the Library selection and switches to Library view; while the load dialog is open it selects the deck | works
Browse knob push (2) | select / open the deck-selection screen | Performance → Library view; in Library view the first push opens "Load to deck", the next push loads (`api.loadDeck`) | works
SHIFT + Browse push | send the track to the Prepare list | adds the selected track to a crate named "Prepare" (created if missing) | works
BACK (3) | Library view: previous window; Performance view: enter Library view | closes the load dialog, otherwise toggles Library ↔ Performance | works
FWD (4) | Library view: next window; Performance view: enter Library view | toggles the views | works
SHIFT + FWD | Quantize on/off | toggles quantize (hot cue, loop and cue snapping, quantized play) | works
LOAD ◀ (5) | load to deck 1/3; double-press = instant double from the focused right deck | single press (300 ms window) loads the selection to the focused left deck; double press loads the right deck's track and seeks to its position, playing if it plays | works
LOAD ▶ (6) | same for deck 2/4 | same, mirrored | works
SHIFT + LOAD | remove the track from the deck | `api.unloadDeck` on the focused deck; the host refuses while the deck plays and the refusal is shown as a notice | implemented
VIEW (7) press | cycle Library / Performance view | toggles the views | works
VIEW hold | Control Center | Control Center page: QUANTIZE, SOURCE (opens the SUBMOTIF Library), LIBRARY VIEW, PERFORMANCE | works
VIEW double-press | Engine Lighting view | device menu, reports the reason | disabled (device menu)
SHIFT + VIEW | View 1–3 layout presets | device menu, reports the reason | disabled (device menu)

## Mixer channels (panel order 3 · 1 · 2 · 4)
Channel FX 1 / 2 (8) | route the channel to FX 1 / FX 2 | FX 1 / FX 2 toggle bit 1<<ch of `beat_fx_target` on engine beat-FX unit 0 / 1 (clears that unit's MASTER bit); a channel on both runs FX 1 then FX 2 (stacked). Light blue when assigned | implemented
LEVEL (9) | pre-fader, pre-EQ level | `trim` −24…+12 dB | works
Channel meters (10) | channel level | SMeter from `t.decks[ch].peak` (white / blue / orange PK) | works
HIGH / MID / LOW (11) | EQ | active EQ profile bands (`eq_hi` / mid / `eq_lo`; full CCW = kill) | works
SWEEP FX knob (12) | controls the selected Sweep FX; centre = off | `color` −1…+1 (stored per channel; sent only while a Sweep FX key is on) | works
CUE (13) | pre-fader cue | `cue` toggle, lit amber | works
Channel fader (14) | volume | `fader` 0…1 | works
Crossfader assign (15) | L / THRU / R | `xf_assign` 1 / 0 / 2 (three-position switch) | works
Channels 3/4 in a two-deck Booth | — | drawn but disabled: "channel not in use" | disabled (channel not in use)

## Master / phones / Sweep FX / crossfader
Main meters (17) | main mix level | `t.master_peak` L/R | works
PHONES MIX (18) | cue ↔ main | `cue_mix` 0…1 | works
PHONES LEVEL (19) | headphone volume | `cue_db` −60…+6 dB | works
SPLIT (20) | split cue (cue left, main right, mono); fully lit = on, dim = off | `output_mode` 3 / 0 | works
Sweep FX keys (21) | only one on at a time, press again for off | FILTER → `color_fx` 0, ECHO → 5 (engine's filtered 3/4-beat echo), WASH → 6, NOISE → 2; selecting one restores each channel's knob into `color`, turning it off sets every `color` to 0. FILTER is on at start | works
Sweep FX WASH OUT (21) | 1-beat (CCW) / 1/2-beat (CW) echo that mutes the dry channel | `color_fx` 6 (engine WASH OUT: beat echo takes over while the dry channel fades, rings out after the knob returns); amount = |knob|; CCW = 1-beat echo, CW = 1/2-beat echo (engine WASH OUT directions match the guide) | implemented
Crossfader (16) | mix between L and R | `xf_pos` −1…+1 | works
X-FADER CONTOUR (front panel, item 4) | smooth (left) … club (centre) … sharp cut (right) | `xf_curve` 0 / 2 / 1 | works
Fader start, input selectors (front panel 2, 3) | — | not drawn (front panel). Input selectors are not applicable: each channel plays its deck | not drawn
MAIN LEVEL (61) | main output level | `master_db` −60…+6 dB (silver knob) | works

## Zone / booth / mic / media (top right and top left)
ZONE channel assign (62), ZONE LEVEL / LOW / HIGH (63, 64) | deck 4 as zone playlist; zone output level/EQ | SUBMOTIF has master, cue and booth (5/6) outputs only, no zone output | disabled (no zone output)
BOOTH LEVEL (65) | booth output level | `booth_db` −60…+6 dB; title "Booth output: interface outputs 5/6" | works
BOOTH LOW / HIGH (66) | booth EQ | `booth_eq_lo` / `booth_eq_hi` −12…+10 dB | works
MIC 1/2 ON/OFF, LEVEL, LOW/MID/HIGH, ECHO ON/OFF, ECHO LEVEL, TALKOVER (55–60) | microphone channel | no microphone input | disabled (mic input)
SD slot, USB 1/2 (67, 68) | media | tracks come from the Library | disabled (media slots)
EJECT (69) | eject list | media hardware: reports the reason | disabled (media)
SHIFT + EJECT | Source menu | opens the SUBMOTIF Library (`go("library")`) | works

## FX 1 (left) and FX 2 (right): identical BPM FX units on the engine's two beat-FX units (target 0 / 1)
FX OLED | 128×32 OLED: effect, parameter bar, frequency bar, beats | SVG read-out of the type, parameter name and value bar, the centred frequency bar and the beat value | works
FX SELECT (48) | choose the effect (turn, push selects) | both units: `beat_fx_type` from the guide's BPM FX that the engine has: ECHO, ECHO OUT (engine 19), HOLD ECHO (engine ECHO 1 + `beat_fx_freeze` 1), DELAY, PING PONG, REVERB, FLANGER, FLANGER (—) (engine FLANGER 6 + `beat_fx_polarity` 1 = the guide's phase-inverted flanger), PHASER, ROLL, BEATBREAK (engine 31), LFO FILTER, GATE (engine TRANS), BRAKE, BACKSPIN (engine 25), CRUSH (engine 29 BIT CRUSH), PITCH. Every pick sets type, `beat_fx_freeze` and `beat_fx_polarity` together, so switching away from HOLD ECHO / FLANGER (—) clears them; the list position is read back from all three. Turning selects at once (no confirm push) | implemented (FX 2 was the send/return bus with 4 types; now the same BPM FX unit as FX 1, as on the hardware). HOLD ECHO and FLANGER (—): implemented, not fully verified
FX PARAMETER knob (50) | effect parameter (Feedback / Room size / Depth …) | both units: CRUSH = Crush 0…100 % (`beat_fx_param`, bit depth); BEATBREAK = PATTERN → `beat_fx_pattern` 16-step mask. The guide has 10 patterns ("as shown in the second display") but prints only three examples (███_███_███_███_, █_█_█_█_█_█_█_█_ = a hit on every 8th note, █__██__██__██__█: read from the guide's page 97 drawing); patterns 4–10 are not published, so they are not offered and not invented (OLED / knob say "pattern n of 10"; no user-pattern editor); HOLD ECHO = no separate parameter (its guide parameter "Amount / Feedback" is the WET/DRY knob, see WET/DRY); FLANGER (—) = FEEDBACK like FLANGER; otherwise: ECHO / FLANGER / PHASER = FEEDBACK, LFO FILTER = RESONANCE (`beat_fx_param` 0…1, reset to the type default −1 when the effect changes); BACKSPIN = SPEED LOW / MEDIUM / HIGH (`beat_fx_rate` 0.25 / 0.5 / 0.75 = ×0.5 / ×1 / ×2, reset with the effect); REVERB = room size, PITCH = pitch (`beat_fx_time`); other timed types (DELAY, PING PONG, ROLL, GATE, BRAKE: no engine parameter of the guide's kind) set the time in beats. | implemented (per unit, FX 1 and FX 2)
FX PARAM button (49) | reset the parameter to default | per unit: `beat_fx_param` / `beat_fx_rate` −1 for FEEDBACK/RESONANCE/CRUSH/SPEED types, BEATBREAK pattern 1, else 1 beat / size 0.5 / pitch 0 | implemented
FX FREQUENCY (52) | band to which the effect applies; 12 o'clock = all | per unit `beat_fx_bands` LOW / LOW+MID / ALL / MID+HI / HI | implemented
FX RESET (51) | frequency to centre; SHIFT: effect default with Wet/Dry 0 | as described (per unit: bands 7; SHIFT: time / param / rate / pattern default, depth 0) | implemented
WET/DRY (53) | wet/dry mix (HOLD ECHO: Amount / Feedback 0–100 %: 0 not heard, below 50 % mixed with the programme, 50 % fully wet, above 50 % wet 100 % and feedback rising to no decay at 100 %) | per unit `beat_fx_depth`; with HOLD ECHO the knob is relabelled "amount (hold echo)": below 50 % `beat_fx_depth` = 2 × amount, above it `beat_fx_depth` 1 and `beat_fx_param` = 2 × amount − 1 (engine echo feedback 0.4 → exactly 1.0 at 100 %) | implemented; HOLD ECHO implemented, not fully verified (approximation: the engine's loop keeps taking new input instead of holding one grabbed chunk, and amount 0 does not clear the buffer)
FX ON (47) | enable/disable the FX unit | per unit `beat_fx_on` (target 0 / 1) | implemented
BEATS ◀ ▶ (54) | decrease/increase beat rate | per unit `beat_fx_time` through 1/32 … 64 (disabled for REVERB / PITCH / CRUSH / BEATBREAK, which have no beats) | implemented
Engine DJ BPM FX with no matching engine effect (Swell Verb, Recycler, Stutter Out, Riser, Pitch Down, Scale Down, LFO Verb, Reverb Drop, Reverse Verb, Reverb Rise, Flex Gate) | — | not offered in the SELECT list (Hold Echo, Flanger (—) and Crush are offered now) | not offered
Touch FX (10 effects), Fader Echo | X/Y touch effects on the screen; echo when a fader closes | not built in this skin: there is no Touch FX screen / X-Y pad yet (UI work, not an engine limit: the Mixstream skin runs LFO Echo, Filter Roll, Filter Echo and Filter Reverb on engine units 1 and 2 with the filter unit; Filter Dub Echo, Filter Gate, Noise Gate, Flanger, LFO Filter and Filter as Touch FX are not mapped) | not offered

## Deck sections (left = deck 1/3, right = deck 2/4)
DECK 1 / 2 and 3 / 4 (24) | choose the deck the section controls | sets the side's focused deck; lit teal (1/2) or orange (3/4); the platter flashes "DECK n"; jog, transport, pads, pitch fader, loop and key controls and the screen's focus border follow | works
SHIFT + DECK 3/4 | switch two-deck ↔ four-deck operation | toggles a two-deck lock-out of DECK 3/4 (and falls back to 1/2); with a two-deck Booth setup, 3/4 are disabled | works
Platter (22) | touch top = scratch with VINYL on; side or VINYL off = pitch bend | SJog (scratch/bend; paused = scrub) | works
Platter display (23) | artwork, playhead position; temporary auto-loop size, beat-jump size, layer, slip secondary playhead; track-end warning (30 s) | art disc with deck number, elapsed time, title; white tick ring with a playhead marker, a red slip marker, flashes for loop size / jump size / deck / range / KEY SYNC; the blue LED ring blinks red under 30 s remaining | works
VINYL (30) | vinyl (scratch) mode on/off | toggles SJog vinyl, lit blue | works
SLIP (37) | slip mode | `slip`; blinks while the slip playhead runs | works
CENSOR / REVERSE (38) | hold: censor (reverse with slip); SHIFT: normal reverse | as described (`reverse` + `slip`) | works
AUTO LOOP knob turn (45) | auto-loop size (shown on the screen and platter) | sizes 1/32 … 64; doubles/halves an active loop | works
AUTO LOOP push | loop on/off | `loop` / `loop_exit` | works
SHIFT + AUTO LOOP turn | move the active loop | `loop_set` moved by one beat per detent | works
LOOP IN / OUT (46) | set loop in / out (Quantize affects placement) | IN stores the in point, OUT sets the loop; on an active loop IN/OUT enter platter edit of that point (a quarter turn = one beat; press again to commit) | works
TRACK SKIP (25) | previous / next track; previous mid-track while paused = back to start; SHIFT = search | previous/next of the Library order via `api.loadDeck`; SHIFT = hold-to-search (`scratch`) | works
BEAT JUMP (26) | jump back/forward; SHIFT = size | `beat_jump` ±size; SHIFT steps 1/8 … 64, shown on the platter | works
SYNC / SYNC OFF (27) | sync on/off; SHIFT: off | `sync` | works
CUE (28) | CDJ-style cue (hold to preview, set when paused); SHIFT: set cue while playing | `cue_down` / `cue_up`; SHIFT = `set_cue` (quantized). Ring white and blinking at the cue point while paused | works
PLAY/PAUSE (29) | play/pause; SHIFT: stutter from the cue | `play` (quantized) / `pause`; SHIFT = seek to cue + play. Green ring blinks while paused, lit while playing | works
KEY LOCK / KEY SYNC (31) | key lock on/off; SHIFT: reset key; hold while playing: key sync | press toggles `keylock`; SHIFT resets `key_shift` to 0; holding 600 ms while playing shifts the key to match the sync lead's key (`key_shift`, Camelot) and turns on key lock. Blinks while the key is shifted | works
Pitch fader (32) | speed; takeover LED arrows after a DECK change | `rate` within the range. After a DECK change the fader keeps its position; when it does not match the deck's pitch, the green ▲/▼ arrow shows the direction, and the fader picks up the deck once it reaches it (takeover). Inactive while the deck follows sync | works
PITCH BEND − / + (33) | hold: temporary slow-down/speed-up; SHIFT: range | `nudge` while held; SHIFT cycles ±4/8/10/20/50 % (shown on the platter and screen). ±100 % is not offered: the engine's slowest rate is 0.25 (−75 %) | works
SHIFT (34) | press and hold for secondary functions | latching per side (press, then the shifted control; the keyboard Shift key also works) | works
EDIT GRID (35) | hold: beat-grid editing | toggles the deck's BEAT GRID EDIT screen panel: downbeat ◀▶ (one beat), grid shift ◀▶, insert anchor, BPM ±, /2, 2X, TAP, LOCK (`api.correctGrid`) | works
SHIFT + EDIT GRID (while editing) | reset the grid | re-analyses the track (`api.reanalyze`), which gives a new analysed grid | works
SHIFT + EDIT GRID (not editing) | adjust cue/loop points on the touchscreen | CUE / LOOP ADJUST panel: cue ◀▶, loop in ◀▶, loop out ◀▶ (1/32-beat steps) | works
GRID MARKER |< >| (36) | during grid edit: move the downbeat back/forward; SHIFT: halve/double the tempo | `correct_grid` shift ±1 beat; SHIFT = halve / double; disabled outside grid edit | works
HOT CUE (40) | Hot Cue mode; second press = Stems mode (PRIME 4+, stem tracks only) | Hot Cue mode. A second press stays in Hot Cue and flashes "NO STEMS": SUBMOTIF decks have no per-deck stem muting | works (Stems mode not available)
LOOP (41) | Manual Loop mode; again = Auto Loop mode | toggles mloop / aloop (blinks in auto) | works
ROLL (42) | Roll mode; again (or SHIFT) = Sampler mode | as described | works
SLICER (43) | Slicer; again = Slicer Loop | as described (blinks in slicer loop) | works
PARAMETER ◀ ▶ (44) | per pad mode | Manual Loop: ◀ arms "active loop" for the next saved-loop pad. Auto Loop / Roll: halve/double pad sizes; SHIFT in Auto Loop moves the active loop. Slicer: slice length ½…1 beat. Hot cue: no function (disabled) | works
Pads, Hot Cue mode (39) | unlit pad = set; lit = jump; SHIFT = clear; with SLIP the timeline continues while you jump | `api.setHotcue` (quantized) / `slip_jump` hold on press, release on pad up (with SLIP: back to where the track would be; without: plain jump) / `api.deleteCue`; a hot cue stored as a loop starts that loop; pad LED in the cue colour | works (slip hot cue implemented)
Pads, Manual Loop | press = loop in, again = loop out (or press during a loop to save it); press = recall; SHIFT = delete; ◀ + pad = active loop | saved loops are stored with the track as memory loops (`api.addMemoryCue(start, end)`, delete = `api.deleteCue`); a pad keeps the loop saved on it this session, otherwise pads fill in track order; recall = `loop_set` + seek; pad slot order is kept per track in localStorage; the ACTIVE LOOP flag is the library's (`cues[i].active`, written with `api.setCueActive`, then the track detail is reloaded and the `submotif:active-loops` event tells the other units; the event from another unit reloads this one); the old localStorage set `activeloops.<asset>` is migrated once on load (ids still saved loops → setCueActive(id, true), then the key is removed); the first active loop (any library loop flagged active) ahead of the playhead is armed in the engine (`loop_arm`) and engages sample-accurately when playback reaches it, re-armed after it engages / exits and after seeks | implemented
Pads, Auto Loop | 1/8 … 16 beats, press again = off | `loop` / `loop_exit` | works
Pads, Roll | hold: 1/8, 1/4T, 1/4, 1/2T, 1/2, 1T, 1, 2 beats with slip; triplets in another colour | `loop` + `slip` while held | works
Pads, Slicer / Slicer Loop | 8 slices of the 8-beat phrase; held slice plays, release resumes (slip) | as described; the lit pad follows the playing slice | works
Pads, Sampler | trigger samples | SUBMOTIF has no sample player | disabled (sampler)
Pads, Stems (PRIME 4+) | vocal/melody/bass/drums mute | no per-deck stem mute in the engine | not available (see HOT CUE)

Counts (table rows by their status word, counted after the HOLD ECHO / FLANGER (—) / Touch FX revision): 87 rows: 63 works, 12 implemented, 8 disabled (mic, zone, media, sampler, lighting, Wi-Fi / Bluetooth / Record hardware), 2 not offered (BPM FX without an engine effect; Touch FX / Fader Echo not built), 1 not available (stems), 1 not drawn. HOLD ECHO, FLANGER (—) and the BeatBreak "n of 10" labelling are implemented, not fully verified (type-check only).
