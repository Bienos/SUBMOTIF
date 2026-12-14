# lic-djmv10 (DJM-V10) — behaviour table
Source: official operating manual (DJM-V10-LF edition; same panel apart from the long faders / no crossfader),
/tmp/claude-0/s/540642663294/scratchpad/pdf/v10.pdf, text manuals/djmv10.txt (pp. 26–65, 30, 33–38, 41–48, 52, 55–64).
Format: control | manual | implementation (control ids) | status

## USB/MIDI, MIC
USB A/B ports | USB to PC/Mac | panel art | n/a (terminal)
MIDI ON | MIDI control output on/off | — | disabled (MIDI output)
MIDI START/STOP | MIDI clock start/stop to external sequencer | — | disabled (MIDI clock out)
MIC 1/2 LEVEL, MIC EQ LOW/HI (−12…+12) | mic level / EQ | — | disabled (microphone input)
MIC OFF/ON/TALK OVER switch + LED | mic on / talk-over | — | disabled (microphone input)
MIC BEAT FX ASSIGN | adds beat FX to mic | — | disabled (microphone input)
## FILTER
LPF / HPF keys | select a filter, selected key blinks; pressing the blinking key turns FILTER off; applies to CH1–6 | local selection; writes color (ch 1–4) and master_color with sign LPF −/HPF +; color_fx 0 | works
RESONANCE | clockwise = more resonance | color_res | works
FILTER knob (ch 1–6) | cut-off; LPF: clockwise lowers cut-off, HPF: clockwise raises; fully CCW = off | |color| = knob 0…1, sign from LPF/HPF; knob position kept while FILTER is off | works (ch 1–4); ch 5–6 disabled (the engine mixes four channels)
FILTER knob (master channel) | master filter | master_color, same selection | works
## SEND
SHORT DELAY / LONG DELAY / DUB ECHO / REVERB | select BUILT-IN FX, selected blinks, press blinking = SEND off | send_type 0–3; off = return muted (send_return 0), on restores | works
EXT 1 / EXT 2 | external FX unit via EXT send/return | — | disabled (external FX unit / return input hardware)
MASTER MIX key | lights when on; routes the send FX to master | send_return = level when SEND on and MASTER MIX on, else 0 | works
SIZE/FEEDBACK | feedback / room size | send_size | works
TIME | delay / reverb time | send_time | works
TONE | filter on the BUILT-IN FX sound (LOW ← → HI) | send_tone (−1…1, centre flat) | works
MASTER MIX LEVEL | FX level routed to master | send_return (via MASTER MIX) | works
SEND knob (ch) | send level | send (ch 1–4) | works; ch 5–6 disabled
Note: input selectors stay on the decks, so the send effect is heard through MASTER MIX (the engine's return bus).
## HEADPHONES A / B
LINK CUE (A) | outputs LINK MONITOR (track preview) | preview_db 0 dB on / −60 off (library preview to cue), lit when on | works
PRE EQ | lit = pre-EQ cue, off = post-EQ | cue_pre_eq | works
MONO SPLIT | lit = cue L / master R; off = stereo | output_mode 3 / 0 | works
MIX | cue ↔ master balance | cue_mix | works
LEVEL | headphone level | cue_db | works
PHONES A jacks | terminals | art | n/a
HEADPHONES B LINK CUE / MIX / LEVEL, CUE B keys | second headphone output | — | disabled (second headphone output)
## Channel strip (×6)
Input selector | source select | — | disabled (each channel plays its deck)
TRIM | input gain | trim; bottom stop = off (−∞: the Booth sends trim −80 dB) | works (ch 1–4)
COMP | compression; fully CCW = original | comp | works (ch 1–4)
EQ HI/HI MID/LOW MID/LOW (−∞…+6 / −26…+6) | band level | eq_* via EqColumn (profile 4) | works (ch 1–4)
Level meter | pre-fader level | `decks[c].peak` (max of L/R, measured after trim / EQ / colour and before the channel fader = pre-fader, as the manual; peak, not RMS; dot ladder is a display of that peak) | works
BEAT FX ASSIGN | adds BEAT FX to the channel; lit when selected, blinks while BEAT FX is on | beat_fx_target bits 1,2,4,8 (toggle) | works (ch 1–4)
CUE A | channel to PHONES A, lit | cue | works
CUE B | channel to PHONES B | — | disabled (second headphone output)
Channel fader | level per CH FADER CURVE | fader | works
Crossfader assign A/THRU/B | assign | xf_assign 1/0/2 | works
Channels 5–6 (all controls) | — | — | disabled (the engine mixes four channels, kMaxDecks = 4)
## Crossfader
Crossfader | A↔B | xf_pos (centre detent) | works
## MASTER, ISOLATOR, BOOTH
MASTER LEVEL | master volume | master_db | works
CLIP | lights on overload | master_peak ≥ 0.999 | works
Master meters L/R | master level | `master_peak[0/1]` (measured at the master output: after master level, attenuator, balance, peak limiter and mono; peak, not RMS) | works
Master channel BEAT FX ASSIGN | beat FX on master | beat_fx_target bit 64 | works
Master channel CUE A | master to headphones | `master_cue` on/off, lit when on | implemented
Master channel CUE B | master to PHONES B | — | disabled (second headphone output)
ISOLATOR ON | on/off, lit when on | master_iso_on | works
ISOLATOR HI/MID/LOW (−∞…+9 dB) | band level | master_iso_hi/mid/lo; centre 0 dB, CCW −∞, CW +9 dB | implemented
BOOTH HI / LOW (−12…+6) | booth EQ | booth_eq_hi / booth_eq_lo (centre 0 dB) | works (interface outputs 5/6)
BOOTH LEVEL | booth volume | booth_db | works (interface outputs 5/6)
## MULTI I/O
MODE / CH SELECT / LEVEL / ON/OFF / USB port | external FX loop or mobile device | — | disabled (MULTI I/O send/return / USB device hardware)
## BEAT FX
Selector (14 positions) | DELAY ECHO PING PONG SPIRAL HELIX REVERB SHIMMER FLANGER PHASER FILTER TRANS ROLL PITCH VINYL BRAKE | beat_fx_type (0,1,2,3,15,4,5,6,7,8,10,11,13,14); detented, arrows step | works
BEAT ◀ ▶ | beat fraction 1/16…16 (FLANGER/PHASER/FILTER to 64; REVERB/SHIMMER level %, PITCH %) | beat_fx_time (beats; 32/64 added for the 32000 ms types; level 0.01–1; pitch −0.5…1) | implemented
TAP | >2 taps = BPM from mean interval, beat set to 1/1; hold = AUTO; TIME while held = BPM | beat_fx_bpm (tap BPM; 0 = AUTO), beat_fx_time 1 | works
FX FREQUENCY LOW/MID/HI | band select, lit | beat_fx_bands bits 1/2/4 (last lit band cannot be turned off: engine needs ≥1) | works
TIME | delay/cycle time in ms per type range (1–4000, 10–4000, 10–16000, 10–32000), REVERB/SHIMMER level %, PITCH % | beat_fx_time = ms × BPM / 60000 (clamped 1/16…16 beats, 1/16…64 for FLANGER/PHASER/FILTER) | works
LEVEL/DEPTH | dry/wet, fully CCW = original | beat_fx_depth | works
ON/OFF | toggles; blinks when on | beat_fx_on | works
Touch display AUTO/TAP | touch switches mode; hold in TAP = BPM SETTING page (±0.1) | beat_fx_bpm | works
Touch display QUANTIZE | red when on, QUANTIZE/NO GRID alternate when no grid, grey off | local; on = tempo from the master deck's grid (beat_fx_bpm 0); NO GRID when master deck has no valid grid | works (grid = master deck analysis, not PRO DJ LINK)
Touch display effect name, beat/parameter highlight, BPM (blinks if not measurable), TIME ms | as manual | derived from beat_fx_* and master deck BPM | works
X-PAD | touch = effect on at that position's value, slide changes it, release = off | beat_fx_on 1 while touched + beat_fx_time per cell (beat types: 1/16…16, to 64 for FLANGER/PHASER/FILTER; PITCH: −50…+100%) | works; REVERB (manual: X-PAD = cut-off of the effect's filter): pad position → `beat_fx_lpf` (engine wet low-pass, 0 = off … 1 = 200 Hz; left = 200 Hz, right = open — the manual does not say which side is which; 0 on release, on type change and on mount) — implemented, not fully verified in the real app; SHIMMER: pad position → `beat_fx_rate` (sparkle rate, left slow ×¼ … right fast ×4; default on release and on type change) — implemented; FLANGER/PHASER/FILTER (manual: moving cycle, "fine fluctuation"): works as the time-cell pad only (approximation) — the engine applies `beat_fx_fine` to HP/LP FILTER types only
Fader curve key → FADER CURVE SETTING page | CH FADER CURVE (3 curves) [+ crossfader curve on the crossfader model] | fader_curve 1/2/0, xf_curve 1/2/0 | works
UTILITY / MY SETTINGS key (touch = MY SETTINGS, touch and hold ≥ 0.8 s = UTILITY) | touch an item, touch a value, OK confirms, CANCEL / × leaves it unchanged | local screens on the touch display (`page` util / my). UTILITY: BALANCE (L128…R127, keys ±1 / ±16 / CENTER) → `master_balance` = n/128; MASTER OUT PEAK LIMITER OFF/ON → `master_limiter`; MASTER OUT ATT. −12/−9/−6/−3/0 dB → `master_att`; MASTER OUT MONO/STEREO → `master_mono`; BOOTH OUT ATT. → `booth_att`; BOOTH OUT MONO/STEREO → `booth_mono`. MY SETTINGS: CH FADER CURVE → `fader_curve`; HEADPHONES A PRE EQ POST/PRE → `cue_pre_eq`; HEADPHONES A MONO SPLIT → `output_mode` 0/3; BEAT FX QUANTIZE OFF/ON → the QUANTIZE key's state (the unit starts with it OFF; the manual's factory setting is ON) | implemented, not fully verified (real app); not offered, disabled by omission: DIGITAL MASTER OUT (reference level, sampling rate, limiter, mono/stereo — no digital out), MIC OUT TO MASTER / BOOTH, PC UTILITY, AUTO STANDBY, LOCK, OWNER SETTING SAVE/LOAD, MY SETTINGS USB SAVE/LOAD, LOAD/STORE BEAT FX SETTING (per-effect stored defaults), MIC LOW CUT / TALK OVER, MIDI CH / BUTTON TYPE, DISPLAY / INDICATOR brightness, page ◀▶ and TIME-knob scrolling (all items fit one page)
