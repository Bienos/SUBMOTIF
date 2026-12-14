# lic-rane70 — SEVENTY behaviour table
Manual: Rane SEVENTY User Guide v1.3 (https://cdn.inmusicbrands.com/rane/seventy/Seventy_User_Guide_v1-3_zyx.pdf), English
chapters "Features" (top / front panel), "Operation" (Looping, Effects, Pad Modes, Main Menu).
Format: control | manual | implementation (control ids / api) | status

## Deck channels (×2; deck 1 = channel/deck 0, deck 2 = 1)
Deck SOURCE knob | USB A/B, PH/CD, AUX | drawn | disabled (input selector: each channel plays its deck)
Deck LEVEL | pre-fader/pre-EQ level, meter beside | trim (−24…0 dB at 12 o'clock…+12) | works
Channel meter (8 LED) | level, red = clip | t.decks[c].peak, thresholds −30…−0.5 dBFS | works
HIGH / MID / LOW | EQ, all full-kill | active EQ profile bands (profile 2: OFF = kill below −26 dB … +6; alt profile 1 kill), unity at 12 o'clock | works
LP/HP | CCW low-pass, CW high-pass, 12:00 off (full-kill by default) | color (−1…+1) with color_fx = FILTER | works
CUE slider (DECK 1 · centre · DECK 2) | left = deck 1 to cue, centre = both, right = deck 2 | cue on ch 0 / both / ch 1 (3 click zones, arrow keys); forced to centre if both cues are off at start | works
Channel fader | level | fader; REVERSE keeps the cap in place | works
## Front panel
MIC 2 ON / LEVEL / TONE, MIC 1 ECHO knob | mic input | drawn | disabled (microphone input)
TENSION | crossfader mechanical tension | drawn | disabled (mechanical feel only, no software equivalent)
DECK 1 / DECK 2 contour | channel-fader slope smooth…sharp | fader_curve (slow start / linear / fast cut) — one engine curve shared by both decks (title says so) | works (shared)
CROSSFADER contour | smooth fade … sharp cut, centre = club | xf_curve (smooth / full-centre / sharp) | works
DECK 1 / 2 REVERSE | reverse fader polarity | local polarity, fader value flipped, cap stays | works
CROSSFADER REVERSE | reverse crossfader | swaps xf_assign 1↔2 (THRU is never used: the SEVENTY crossfader always acts on both decks) | works
SPLIT CUE | on = cue mono left, program mono right | output_mode 3 / 0 | works
Headphone jacks | connectors | artwork | n/a
## MIX column
MAIN + L/R meters | main level | master_db, t.master_peak | works
BOOTH | booth out level | booth_db (title: Booth output: interface outputs 5/6) | works
CUE LEVEL | cue level | cue_db | works
CUE MIX | cue ↔ program | cue_mix | works
## MIC 1 / SESSION / SAMPLER
MIC 1 LEVEL / TONE / ON-DUCK / ECHO | mic input | drawn | disabled (microphone input)
SESSION IN / SESSION IN CUE | line input | drawn | disabled (session line input)
SESSION OUT | line output | drawn | disabled (session line output / record out)
SAMPLER LEVEL | software sampler | drawn | disabled (software sampler not built)
## Library
SCROLL/LOAD (×2) | turn = browse, press = load to the deck; press twice quickly = instant doubles (same track both decks) | encoder steps the selection in api.listTracks("") (SHIFT = ×10) and shows the BROWSE page on the display (returns after 5 s); press = api.loadDeck(deck, id) (refused while that deck plays); 2nd press < 450 ms also loads the other deck | works
BACK (×2) | previous screen; SHIFT = cycle Files/Browse/Prepare/History panels | display back to the FX page (lit while another page shows); SHIFT + BACK opens the Library screen (useApp().go) | works
LOAD PREP (×2) | send highlighted track to Prepare; SHIFT = open Prepare | toggles the track in a crate named "Prepare" (listCrates / createCrate / setCrateMembers); SHIFT opens the Library screen | works
## Loop controls (per deck)
LOOP ON/OFF | autoloop of the current size on/off; SHIFT = RELOOP (last loop) | transport loop {beats} / loop_exit; SHIFT → reloop; lit while a loop is active | works
x1/2 (LOOP IN) | halve the size (also while looping); SHIFT = loop in | size list 1/32…32 (default 4), active loop re-set to half via loop_set; SHIFT stores the in point (key lit) | works
x2 (LOOP OUT) | double the size; SHIFT = loop out (loop starts) | doubles size / active loop; SHIFT → loop_set(in, now) | works
## Effects
FX MODE (FLEX FX / SOFTWARE FX) | Flex FX = lit blue, software FX = lit amber; switching deselects the other mode's effects unless MIX FLEX FX is on | fxMode; key lit blue / amber; clears the other mode's selections only with MIX FLEX FX off | implemented
FX keys ×6 (Flex mode: ECHO REVERB BRAKE FLANGER PHASER DELAY) | select / deselect the effect the toggles apply; one effect for both decks | flexSel → beat_fx_type ECHO 1 / REVERB 4 / VINYL BRAKE 14 / FLANGER 6 / PHASER 7 / DELAY 0; lit when selected | works
FX keys (Software mode) | left 3 = bank A (deck 1), right 3 = bank B (deck 2); SHIFT + key (blinks) + turn PARAMETER + press = choose the effect; MULTI FX on = up to three stacked per bank | per-bank slot types from the engine's 32 beat-FX types (incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK); MULTI FX off = one slot per bank, on = any of the three toggle (stacked in selection order); bank A and bank B run on the engine's two beat-FX units (FX 1 / FX 2) at the same time; blink while choosing | implemented (at most two effects sound at once — the engine has two beat-FX units: a third stacked effect is not heard; the newest deck's chain wins)
SHIFT + Flex FX key | secondary parameter page (Echo type/HPF/feedback, Reverb room/HPF, Flanger feedback/polarity, Phaser feedback); joystick highlights, knob edits, press saves, FX key / joystick left returns | page implemented; ECHO HPF and REVERB HPF → the effect's wet high-pass beat_fx_hpf (OFF / 100 / 200 / 400 / 800 Hz / 1.6 kHz — the guide gives no value list, steps are the app's choice; beat_fx_bands stays full), REVERB ROOM → size ×0.6 (small) / ×1; ECHO / FLANGER / PHASER FEEDBACK → beat_fx_param 0…1 in 5 % steps (DEFAULT = the effect's default, −1), kept per effect and sent while that Flex FX sounds; ECHO TYPE SIMPLE = ECHO, DUCK = engine DUCKING ECHO (18: the echo hides under the deck's audio and is heard once fader / crossfader take the deck away), HOLD = ECHO with extra feedback (0…100 % → beat_fx_param 0.4…1; the engine's echo feedback tops out at 0.95, so 100 % does not recirculate forever); FLANGER POLARITY POS / NEG → beat_fx_polarity 0 / 1 | implemented (HOLD 100 % approximated)
LOCK FX toggle (×2) | push away = latch, pull & hold = momentary, centre = off | upper half click / ↑ = latch toggle, lower half hold / ↓ held = momentary; each engaged deck's chain (software effects, then the Flex effect) is placed on engine FX 1 / FX 2 with beat_fx_target bit 1<<deck (an identical effect on both decks shares one unit; a deck's second effect runs stacked after its first); per-deck depth / division on each unit; top LED = latched, bottom LED = momentary, bar lit while an effect sounds; aria lists the sounding effects | implemented (FX tempo is one engine value: the newest engaged deck's tempo applies to both units; more than two different effects at once: the newest two)
PARAMETER knob (TIME) | turn = edit FX tempo of the focused deck / effect choice / menu values; press = confirm / save | encoder: FX tempo ±0.1 BPM (SHIFT ±1) → beat_fx_bpm; picking → effect type; menu / secondary edit; press confirms | works
FX joystick (BEAT) | left/right = deck focus; up/down = beat division (Reverb: decay); menu: up/down highlight, left = back | 4 hit zones + keys; division lists: Flex 1/32…32 with T/D per the BEATS setting (Simple default), software 1/16…8; reverb/shimmer decay 0…1, pitch ±; brake has none | works
DEPTH (×2) | wet/dry of the deck's effect; BRAKE: length | beat_fx_depth from the sounding deck; BRAKE: depth → length 1/4…16 beats (beat_fx_time) | works
TAP | tap FX tempo of the focused deck; hold 3 s = back to auto; SHIFT + TAP = main menu | taps → manual BPM (marked * on the display); 3-s hold resets to AUTO (deck BPM × rate); SHIFT + TAP opens/closes the menu; lit while a manual tempo is set | works
Display | Flex FX page (effect, depth/length meters, beat division, FX tempo per deck, focus arrow); Software FX page (selected effects per deck); secondary page; menu | SScreen pages: fx (flex / software), flexparam, menu, browse | works
## Main menu (SHIFT + TAP; joystick up/down, knob press = enter / save, turn = edit, joystick left = back)
SETTINGS: MIX PAN | main mix balance | master_balance | works
SETTINGS: FILTER RES (Deck 1/2 Res) | LP/HP filter resonance | color_res (one value for both decks) | works (shared)
SETTINGS: DAYTIME MODE | brighter pads | pad LED brightness | works
SETTINGS: INSTANT DBLS | Normal / Sync / Silent Cue | instant-doubles key mode | works
SETTINGS: MAIN OUT | main mix stereo or mono | master_mono 0 / 1 (STEREO / MONO; FACTORY RESET → stereo) | implemented
SETTINGS: TONE XOVER, DECK PAN, LPF MIN/HPF MAX, HP TONE | device audio settings | shown N/A | disabled (device setting with no SUBMOTIF equivalent)
SETTINGS: PH SENS, DVS INPUT, MIC 1, PAD SENS, USER MODES | inputs / velocity pads / custom modes | shown N/A | disabled (phono / mic inputs, no velocity pads, custom MIDI sets)
CUT-IN ADJUST | fader dead zones | shown N/A | disabled (device setting)
FLEX FX: BEATS / effect pages / DEFAULTS | beat list mode; per-effect defaults | BEATS Simple / Extended / No Dotted / No Triplet; ECHO HPF, REVERB ROOM, REVERB HPF (beat_fx_hpf steps as above); DEFAULTS restores (also echo type, flanger polarity) | works
SOFTWARE FX: MULTI FX, MIX FLEX FX, USB INSERT | stacking / mixing / tails | MULTI FX ON/OFF (turning it off keeps each bank's last selection); MIX FLEX FX ON/OFF (on: selections of both modes stay active, Flex effect stacked after the software effects on the engine's second unit); FACTORY RESET → both OFF; USB INSERT shown N/A | implemented (two engine units: up to two effects at once); USB INSERT disabled (device setting)
VERSION / FACTORY RESET | firmware / reset | text; reset restores all menu settings (and master_balance, color_res) | works
## Centre keys
INSTANT DOUBLES (×2) | Normal: load this deck's track to the other deck at the same position; Sync: sync on (SHIFT off); Silent Cue: mute deck (unmutes when a hot cue plays; SHIFT unmute) | Normal: loadDeck(other, asset) + rate + seek + play state; Sync: transport sync; Silent Cue: channel `mute` 1 (post cue tap: still audible in the phones), unmuted by a hot cue / SHIFT; key lit for sync, blinking while muted | works
SHIFT | hold = second functions | latches for the next action (lit), or hold the computer's Shift key | works
## Pads and pad modes (per deck)
Pad mode keys | 1st press = primary mode (primary colour), 2nd press = secondary mode (lit red); idle keys show their primary colours | HOT CUE ↔ PITCH PLAY, SAVED LOOP ↔ FLIP, ROLL ↔ CUSTOM 1, SAMPLER, TRANSPORT ↔ CUSTOM 2; active = white / dark blue / aqua / purple / green, secondary red | works
HOT CUE pads | unlit = set, lit = jump, SHIFT + pad = delete; pad colour = cue colour; with Serato SLIP the timeline continues while you jump | api.setHotcue / slip_jump hold on press, release on pad up (SLIP on: back to where the track would be; off: plain jump) / api.deleteCue; a hot cue stored as a loop starts that loop | works (slip hot cue implemented)
PITCH PLAY pads | play from a hot cue transposed; PARAMETER ranges Up / Middle / Down; SHIFT + PARAMETER key −/+1; SHIFT + dim pad = choose hot cue; original pitch white | key_shift + seek + play; layouts from the guide | works
SAVED LOOP pads | lit pad plays saved loop 1–8; SHIFT + pad restarts it; PARAMETER halve/double; SHIFT + PARAMETER move | unlit pad while looping saves the current loop into the library as a memory loop of the track (api.addMemoryCue(start, end)); a pad keeps the loop saved on it this session, otherwise pads fill in track order; lit pad = loop_set / loop_exit; SHIFT = restart (loop_set + seek) | implemented (saved loops persist with the track)
FLIP (SAVED LOOP red) | Serato Flip | pads disabled | disabled (Flip expansion pack)
ROLL pads | momentary loop roll with slip return; PARAMETER shifts the 8 lengths; SHIFT + PARAMETER moves the roll | slip on + loop beats while held; release loop_exit (+ slip off); window over 1/32…32 | works
CUSTOM 1 / 2 (ROLL / TRANSPORT red) | MIDI-mapped custom pad sets | pads disabled | disabled (custom MIDI-mapped pad sets)
SAMPLER pads / PARAMETER | software sampler | pads disabled | disabled (software sampler not built)
TRANSPORT pads | 1/2 bend −/+, 3/4 pitch fader −/+, 5 keylock (SHIFT INT/REL), 6 sync (SHIFT off), 7 cue, 8 play/pause | nudge ∓0.04 while held, rate ∓0.1 %, keylock, sync on/off, seek cue, play/pause; LEDs keylock/sync/play | works (SHIFT + 5 INT/REL: notify NA, no DVS)
PARAMETER ◀ ▶ | per mode (above) | per mode; no function in HOT CUE / TRANSPORT (key dead with that note) | works

Counts (Playwright count of role=button/slider/switch in the default HOT CUE state): 102 controls, 83 live, 19 inert. Of the inert ones 4 are the
PARAMETER keys, which have no function in HOT CUE mode (as the guide says); 15 are NA: microphone input 8 (MIC 1 level/tone/on-duck/echo, MIC 2 on/level/tone,
MIC 1 echo knob), session I/O 3, deck source 2, sampler level 1, crossfader tension 1 (mechanical). Mode-dependent NA: pads in FLIP / CUSTOM 1 / CUSTOM 2 /
SAMPLER modes; N/A menu rows (device settings). (Echo type, flanger polarity and MAIN OUT mono are implemented since the round-2 engine features.)
Test: scratchpad r70tools/behave.cjs (Playwright, 50 checks) — ALL PASS, no page errors.
