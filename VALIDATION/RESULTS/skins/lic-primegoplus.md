# lic-primegoplus — PRIME GO+ behaviour table

Source: the official combined user guide "User Guide – PRIME 4, PRIME 4+, PRIME 2, PRIME GO, PRIME GO+, SC LIVE 4, SC LIVE 2" (v4.x, 106 pp.; "all features and functions of PRIME GO … also apply to PRIME GO+"), served for the product at https://m.media-amazon.com/images/I/E1XxGKCuPSL.pdf (local copy p4work/amz.pdf). Sections used: Features › PRIME GO / PRIME GO+ Top Panel (items 1–42), Front Panel (1–5), Playback & Cueing, Looping & Beat-Jumping, Syncing & Pitch Adjustment (Key Sync = hold SYNC on PRIME GO), Beat Grid Editing (hold VINYL on PRIME GO), Pad Modes, Technical Specifications (411 × 274 × 53 mm). The printed SHIFT legends of the GO+ face (JUMP | MOVE, KEY SYNC, SLIP, RANGE, TALKOVER, MENU) were read off the official product image.
File: apps/desktop/src/components/licensed/units/PrimeGoUnit.tsx. Engine ids are `set(id, target, value)` and `tr(deck, cmd)`. The unit is a fixed two-deck system: left = deck/channel 1, right = deck/channel 2.

Format: control | manual | implementation | status

## Touchscreen and browse block (centre)
Touchscreen (1) | multi-touch Performance / Library views | SScreen: two deck headers (title, SYNC/LEAD, pitch %, range, key, BPM, remaining time red under 30 s, overview waveform tap-to-seek, drag-and-drop loading), hot-cue name strip (the active BANK half highlighted), two scrolling waveforms; Library view lists `api.listTracks("")` with load-to-deck dialog; status bar with pad modes and Q (quantize) | works
Screen key (tap the key) | Key Change menu: ♪ key lock, SYNC, key −/+, RESET (re-enables key lock), X | `keylock` toggle, key sync, `key_shift` ±1 semitone, reset 0 + key lock on, close. (The GO has no Key Lock button: key lock lives here) | works
Screen FX bar | FX SELECT / BEATS / PARAMETER / FREQUENCY / AMOUNT | shows type, time or size/pitch (highlight follows FX TIME push), FREQUENCY touch segments LOW / LOW+MID / FULL / MID+HIGH / HIGH → `beat_fx_bands` 1/3/7/6/4, AMOUNT bar = wet/dry | works
Screen transient values | auto-loop size, jump, range, slip, key sync shown on the touchscreen | per-deck toast over that deck's half of the screen (1.5 s) | works
Screen battery / Wi-Fi icons | battery level; Wi-Fi streaming | battery: SUBMOTIF runs on the computer's power; Wi-Fi streaming services are not part of the local library | disabled (battery / streaming hardware & services)
Browse knob turn (2) | scrolls lists | endless encoder; moves the Library selection (Performance → Library view on first turn); in the load dialog picks the deck | works
Browse knob push (2) | move forward / select a song to load | Performance → Library; Library: opens "Load to deck", next push loads (`api.loadDeck`) | works
SHIFT + Browse push | add the track to the Prepare list | adds the selection to a crate "Prepare" (created if missing) | works
BACK (3) | Library: previous window; Performance: Library view | closes load dialog / key page, otherwise toggles Library ↔ Performance | works
FWD (4) | Library: next window; Performance: Library view | toggles the views | works
SHIFT + FWD | Quantize on/off | toggles quantize (hot cues, loops, cue set, quantized play) | works
LOAD ◀ (5) | load to deck 1; double press = instant double of deck 2 | 300 ms double-press window; double loads deck 2's track, seeks to its position and plays if it plays | works
LOAD ▶ (6) | load to deck 2; double press = instant double of deck 1 | mirrored | works
SHIFT + LOAD | remove the track from the deck | `api.unloadDeck`; the host refuses while the deck plays and the refusal is shown as a notice | implemented
VIEW (7) press | cycle Library / Performance | toggles | works
VIEW hold (━ MENU) | Control Center | Control Center page: QUANTIZE, SOURCE (opens the SUBMOTIF Library), LIBRARY VIEW, PERFORMANCE, beat-jump size ◀ ▶ (the guide's Profile "Default Beat Jump Size"), BEAT GRID hint | works
VIEW double-press | Engine Lighting view | device menu: notifies the reason | disabled (device menu)
SHIFT + VIEW | View 1–3 layout presets | device menu: notifies the reason | disabled (device menu)
SHIFT (8) | hold for secondary functions | one SHIFT for the unit, latching (press, then the shifted control; keyboard Shift also works); cleared after use | works
Main meters (9) | master level, 5 LEDs (PEAK blue, 0 white, −6/−10/−20 green) | `t.master_peak` L/R; legend 0 = −6 dBFS, PEAK = −0.5 dBFS (thresholds −26/−16/−12/−6/−0.5 dBFS) | works

## Mixer (centre)
SWEEP FX knob (10) | controls the channel's active Sweep FX; centre = off | `color` −1 … +1 (FILTER: low-pass / high-pass; WASH OUT: amount = |knob| towards either end); stored per channel and sent only while A or B is on | works
Sweep FX A (11) | Filter on/off | toggles the channel's Filter: the channel's own type `color_fx_ch` 0 and `color` = knob / 0; lit green when on | works
Sweep FX B (12) | Wash Out (1-beat echo that mutes the channel at min, 1/2-beat at max) | toggles the channel's Wash Out: the channel's own type `color_fx_ch` 6 (engine WASH OUT: CCW 1-beat / CW 1/2-beat echo takes over while the dry channel fades, rings out) and `color` = knob / 0; lit green when on. A and B are independent per channel (channel 1 Wash Out with channel 2 Filter) | implemented
Channel CUE (13) | pre-fader cue | `cue` toggle, lit amber | works
Channel fader (14) | volume | `fader` 0…1 | works
Crossfader (15) | mix deck 1 ↔ deck 2 | `xf_pos` −1…+1; on first use the unit wires channel 1 to the left (`xf_assign` 1) and channel 2 to the right (2), as the hardware is fixed | works

## FX (top left) — engine beat-FX unit
FX SELECT (31) | choose the effect | endless encoder over the guide's BPM FX that the engine has: ECHO, ECHO OUT (engine 19), HOLD ECHO (engine ECHO 1 + `beat_fx_freeze` 1), DELAY, PING PONG, REVERB, FLANGER, FLANGER (—) (engine FLANGER 6 + `beat_fx_polarity` 1 = the guide's phase-inverted flanger), PHASER, ROLL, LFO FILTER, GATE (engine TRANS), BRAKE, BACKSPIN (engine 25; PARAMETER = SPEED LOW / MEDIUM / HIGH → `beat_fx_rate` 0.25 / 0.5 / 0.75), PITCH, BEATBREAK (engine 31 BEAT BREAK) and CRUSH (engine 29 BIT CRUSH) (`beat_fx_type`); every pick sets type, `beat_fx_freeze` and `beat_fx_polarity` together (switching away from HOLD ECHO / FLANGER (—) clears them) | implemented (BEATBREAK / CRUSH added); HOLD ECHO and FLANGER (—): implemented, not fully verified
FX TIME (32) turn | rate of time-based effects | timed types: `beat_fx_time` through 1/32 … 64 beats; REVERB: room size; PITCH: pitch | works
FX TIME push (32) | toggle FX Time / FX Parameter control | toggles the mode (FX bar highlight). Parameter mode: ECHO / FLANGER / PHASER FEEDBACK and LFO FILTER RESONANCE (`beat_fx_param` 0…1 in 5 % steps, reset to the type default −1 on effect change), REVERB size, PITCH amount; DELAY / PING PONG / ROLL / GATE / BRAKE keep adjusting time (FX bar says so) | works (feedback / resonance implemented). CRUSH (Crush 0…100 % → `beat_fx_param`) and BEATBREAK (PATTERN → `beat_fx_pattern` 16-step mask; the guide has 10 patterns "as shown in the second display" but prints only three examples — ███_███_███_███_, █_█_█_█_█_█_█_█_ (a hit on every 8th note), █__██__██__██__█, read from the guide's page 97 drawing; patterns 4–10 are not published, so they are not offered and not invented; the FX bar reads "PATTERN n/10"; no user-pattern editor) have no time: the encoder edits their parameter in either mode. HOLD ECHO has no separate parameter (its guide parameter "Amount / Feedback" is the WET/DRY knob); FLANGER (—) = FEEDBACK like FLANGER | implemented (7 BeatBreak patterns not published)
FX WET/DRY (33) | wet/dry mix (HOLD ECHO: Amount / Feedback 0–100 %: 0 not heard, below 50 % mixed with the programme, 50 % fully wet, above 50 % wet 100 % and feedback rising to no decay at 100 %) | `beat_fx_depth` 0…1; with HOLD ECHO the knob is relabelled "FX amount (hold echo)" and the FX bar AMOUNT shows it: below 50 % `beat_fx_depth` = 2 × amount, above it `beat_fx_depth` 1 and `beat_fx_param` = 2 × amount − 1 (engine echo feedback 0.4 → exactly 1.0 at 100 %) | works; HOLD ECHO implemented, not fully verified (approximation: the engine's loop keeps taking new input instead of holding one grabbed chunk, and amount 0 does not clear the buffer)
FX ON (30) | effect on/off | `beat_fx_on`, lit blue | works
SHIFT + FX ON | show / hide the FX bar | toggles the screen FX bar | works
FX ASSIGN 1 / 2 (34, 35) | route the effect to deck 1 / deck 2 | toggles bit 1 / 2 of `beat_fx_target` (clears the MASTER bit); lit blue | works
Battery charging LED (29) | green while charging | no battery in SUBMOTIF | disabled (battery / power)
Engine DJ BPM FX with no matching engine effect (Swell Verb, Recycler, Stutter Out, Riser, Pitch Down, Scale Down, LFO Verb, Reverb Drop, Reverse Verb, Reverb Rise, Flex Gate) | — | not offered in the list (Hold Echo, Flanger (—), Crush and BeatBreak are offered, see FX SELECT) | not offered
Touch FX (10 effects), Fader Echo | X/Y touch effects on the screen; echo when a fader closes | not built in this skin: no Touch FX screen / X-Y pad yet (UI work, not an engine limit: the Mixstream skin runs LFO Echo, Filter Roll, Filter Echo and Filter Reverb on engine units 1 and 2 with the filter unit; the other six Touch FX are not mapped) | not offered

## Channel LEVEL / EQ (top panels, both decks)
LEVEL (36) | pre-fader, pre-EQ level | `trim` −24…+12 dB | works
LOW / MID / HIGH (37) | EQ | active EQ profile bands (Booth: profile 2) `eq_lo` / `eq_mid` / `eq_hi`; full CCW = kill | works

## Mic / booth / main (top right)
MIC 1 / MIC 2 LEVEL (39) and peak lights | mic volume, peak light green/amber/red | no microphone input | disabled (mic input)
MIC ON/OFF (38); SHIFT + MIC 1 = TALKOVER | mic on; talkover ducking | no microphone input | disabled (mic input)
BOOTH LEVEL (40) | booth output level | `booth_db` −60…+6 dB; title "Booth output: interface outputs 5/6" | works
MAIN LEVEL (41) | master output | `master_db` −60…+6 dB | works
EJECT (42) | list media devices to eject | USB / SD media are hardware SUBMOTIF does not have: notifies the reason | disabled (media)
SHIFT + EJECT | Source menu | opens the SUBMOTIF Library (`go("library")`) | works

## Deck sections (left = deck 1, right = deck 2)
HOT CUE (16) | Hot Cue mode | lit blue | works
LOOP (17) | first press Manual Loop, again Auto Loop | toggles mloop / aloop (blinks in auto) | works
ROLL (18) | Roll mode; SHIFT (or second press) = Sampler | as described; sampler pads disabled | works
BANK (19) | pads 5–8; blinks while on 5–8 | toggles the bank (all modes), blinks amber on 5–8 | works
Pads, Hot Cue (20) | unlit = set, lit = jump, SHIFT = clear; with SLIP the timeline continues while you jump | `api.setHotcue` (quantized) / `slip_jump` hold on press, release on pad up (SLIP: back to where the track would be; without: plain jump) / `api.deleteCue`; a hot cue stored as a loop starts that loop; LED in the cue colour; BANK = cues 5–8 | works (slip hot cue implemented)
Pads, Manual Loop | press = in, again = out (or press during a loop to save it); press = recall/exit; SHIFT = delete | saved loops are stored with the track as memory loops (`api.addMemoryCue(start, end)`, delete = `api.deleteCue`); a pad keeps the loop saved on it this session, otherwise pads fill in track order | implemented (persist with the track)
Pads, Auto Loop | 1/8 … 16 beats over the two banks; press again = off | `loop` / `loop_exit` (no PARAMETER keys on the GO) | works
Pads, Roll | hold: 1/8, 1/4T, 1/4, 1/2T (bank 1), 1/2, 1T, 1, 2 (bank 2); triplets in another colour | `loop` + `slip` while held | works
Pads, Sampler | trigger samples | SUBMOTIF has no sample player | disabled (sampler)
AUTO LOOP turn (21) | loop size 1/32 … 64 (shown on the screen); resizes an active loop | endless encoder; `loop_set` doubles/halves an active loop | works
AUTO LOOP push | loop on/off | `loop` / `loop_exit`, lit while looping | works
SHIFT + AUTO LOOP turn (JUMP | MOVE) | active loop: move; no loop: beat jump by the default size | `loop_set` moved one beat per detent / `beat_jump` ± size (Control Center size, default 4) | works
SYNC (22) | sync on/off | `sync` toggle on release, lit green | works
SHIFT + SYNC | sync off (Sync Button Action) | `sync` off | works
SYNC hold while playing (━ KEY SYNC) | key sync to the other playing deck | after 600 ms: `key_shift` to the other deck's key (Camelot), key lock on; needs both decks playing and known keys, else "NO KEY SYNC" | works
Pitch fader (23) | speed; inactive while synced | `rate` within the range; follows the deck when changed elsewhere; inactive while synced and not lead | works
PITCH BEND − / + (24) | hold: momentary slow/fast | `nudge` while held | works
SHIFT + PITCH BEND (RANGE) | range 4/8/10/20/50/100 % | cycles ±4/8/10/20/50 %, shown on the screen. ±100 % not offered: the engine's slowest rate is 0.25 (−75 %) | works
Platter (25) | touch-sensitive: vinyl = scratch, side/vinyl off = bend | SJog (scratch/bend, paused = scrub) | works
SHIFT + platter | scan quickly through the track | SJog in scratch mode at 6× sensitivity (fast search) | works
VINYL (26) press | vinyl mode on/off | toggles SJog vinyl, lit blue | works
VINYL hold | Grid Edit mode | BEAT GRID EDIT panel on the deck's half of the screen: downbeat ◀▶, grid shift ◀▶, anchor, BPM ±, /2, 2X, TAP, RESET (re-analyse), LOCK (`api.correctGrid`) | works
SHIFT + VINYL (printed SLIP) | slip on/off (GO+ face legend) | `slip` toggle; red dot while slip is on, VINYL blinks while the slip playhead runs | works
SHIFT + hold VINYL | adjust cue/loop points on the touchscreen | CUE / LOOP ADJUST panel: cue ◀▶, loop in ◀▶, loop out ◀▶ (1/32-beat steps) | works
CUE (27) | CDJ-style cue; hold = preview; SHIFT = set cue while playing | `cue_down` / `cue_up`; SHIFT = `set_cue` (quantized); white frame blinks at the cue point while paused | works
PLAY/PAUSE (28) | play/pause; SHIFT = stutter from the cue | `play` (quantized) / `pause`; SHIFT = seek to cue + play; green frame lit when playing, blinking when paused | works

## Front panel (seen from above)
Headphones jacks (1) | 1/4" and 1/8" outputs | the cue bus is the app's headphone output; drawn only | drawn
CUE MIX (2) | blend cue / master in the headphones | `cue_mix` 0…1 | works
PHONES LEVEL (3) | headphone volume | `cue_db` −60…+6 dB | works
AUX LEVEL (4) | aux input level | no line input | disabled (AUX input)
SD slot (5), rear USB, power, Wi-Fi, Bluetooth | media / power / wireless | not drawn as controls (rear/side hardware) | not applicable

## Counts
Physical controls: 74 work (incl. the touchscreen; Sweep FX B ×2 implemented; FX SELECT / FX WET/DRY gained HOLD ECHO and FLANGER (—), implemented, not fully verified), 8 disabled — battery LED; MIC 1/2 level, peak lights and ON/OFF (6); AUX level. Shifted / screen functions disabled: VIEW double (Engine Lighting), SHIFT + VIEW (layouts), EJECT press (media), sampler pads, battery / Wi-Fi streaming status.
Check: pgotools/behave.cjs — 44 checks, ALL PASSED, no page errors (run before the HOLD ECHO / FLANGER (—) / BeatBreak labelling change; not re-run since: type-check only).
