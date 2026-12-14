# DJM-A9 (lic-djma9) — control behaviour table
Source: official DJM-A9 operating manual (text extract `scratchpad/manuals/djma9.txt`; part names pp. 25–33, Sound Color FX pp. 38–41, Beat FX pp. 47–56).
Unit file: apps/desktop/src/components/licensed/units/DjmUnit.tsx. Format: control | manual | implementation (control ids) | status.

## Channel section (CH 1–4)
input selector (USB A/B, DIGITAL, LINE, PHONO, RETURN, USB, BT) | selects the channel's source | — | disabled (input selector — each channel plays its deck)
TRIM | input volume, −∞…+9 printed, centre = 0 dB | trim (−24…+12 dB), pointer 12 o'clock = 0 dB (piecewise taper); bottom stop = off (−∞: the Booth sends trim −80 dB) | implemented
EQ/ISO HI/MID/LOW | EQ: −26…+6 dB; ISO: kill…+6 dB, mode set by EQ CURVE | active profile bands eq_hi/eq_lomid/eq_lo; centre detent = 0 dB; ISO kill below −26 → −80 | works
COLOR | adjusts the selected Sound Color FX on that channel (CCW/CW per effect) | color (−1…1); does nothing while Sound Color FX is off; CENTER LOCK honoured | works
CUE A | sends the channel to PHONES A, lit orange when on (toggle) | cue (0/1), lit | works
CUE B | sends the channel to PHONES B | — | disabled (second headphone output)
BEAT FX indicator | lights on the channel chosen with CH SELECT, blinks while Beat FX is applied | beat_fx_target == channel bit → lit; beat_fx_on → blinks | works
channel level indicator | pre-fader level | telemetry decks[c].peak, 15 LEDs | works
channel fader | volume, curve per CH FADER switch | fader (0…1) | works
CROSSFADER ASSIGN A/THRU/B | assigns to crossfader side / bypass | xf_assign (A=1, THRU=0, B=2), 3-position slide (radios) | works
crossfader | A↔B balance per CROSSFADER curve | xf_pos (−1…1, centre detent) | works
channels beyond the app's decks | — | — | disabled (channel not in use) when n < 4

## Mixer global
EQ CURVE ISO/EQ | selects isolator or equaliser for the EQ/ISO knobs | eq_profile 1 (3-band isolator) / 2 (classic 3-band −26…+6) | works
CH FADER curve (3 pos) | steep near top / gradual / steep from bottom | fader_curve 1 (slow start) / 0 (linear) / 2 (fast cut) | works
CROSSFADER curve (3 pos) | sharp cut / intermediate / smooth | xf_curve 1 (cut) / 2 (constant) / 0 (smooth) | works
MASTER LEVEL | master volume | master_db (−60…+6) | works
CLIP indicator | lights on excessive master output | lit red when master peak ≥ 0 dBFS | works
master level indicator L/R | master output level | telemetry master_peak | works

## Booth
BOOTH EQ HI / LOW | −12…+6 dB | booth_eq_hi / booth_eq_lo, centre 0 dB; title "Booth output: interface outputs 5/6" | works
BOOTH LEVEL | booth volume | booth_db (−60…+6) | works (needs a 6-output interface)

## Headphones A
LINK CUE | outputs the LINK MONITOR (track preview) sound | preview_db 0 / −60 (the Library preview plays into the cue bus); lit when audible | works (app equivalent: Library preview)
MONO SPLIT | lit: cue left / master right; unlit: stereo | output_mode 3 / 0 | works
MIX | cue ↔ master balance | cue_mix (0 cue … 1 master) | works
LEVEL | headphone volume | cue_db (−60…+6) | works
PHONES A jacks | connection | drawn | n/a

## Headphones B / master cue
HEADPHONES B LINK CUE, MONO SPLIT, MIX, LEVEL; CUE B (all channels and master) | PHONES B monitoring | — | disabled (second headphone output)
master CUE A | master to PHONES A | `master_cue` on/off, lit when on | implemented
master BEAT FX indicator | lights when CH SELECT = MST, blinks while applied | beat_fx_target == 64 | works

## Sound Color FX
SPACE / DUB ECHO / CRUSH / SWEEP / NOISE / FILTER keys | select the effect for CH1–4; selected key blinks; pressing the selected key again turns Sound Color FX off | color_fx 4/5/1/3/2/0; lit+blinking when selected; re-press = off (COLOR positions kept locally, engine colour set to 0 for CH1–4; restored on the next key press) | works
PARAMETER | effect parameter (feedback / centre freq / noise volume / crush / resonance) | color_res (0…1) | works
CENTER LOCK switch | ON: COLOR knob locks at centre when turned through it; released when the knob is released | local state; crossing 0 clamps to centre until pointer/key release | works
CENTER LOCK indicator | lit when switch is ON | LED rect lit white | works

## Beat FX
BEAT FX selector (14 positions) | DELAY, ECHO, PING PONG, SPIRAL, HELIX, REVERB, FLANGER, PHASER, FILTER, TRIPLET FILTER, TRANS, ROLL, TRIPLET ROLL, MOBIUS | beat_fx_type 0,1,2,3,15,4,6,7,8,9,10,11,12,16; stepped (drag snaps, arrows step one position); each effect remembers its own beat/time | works
BEAT ◀ / ▶ | beat fraction 1/16…16 (TRIPLET 1/12…4; FLANGER/PHASER/FILTER/MOBIUS up to 64; REVERB level 1–100 %) | beat_fx_time steps through the list (32/64 for FLANGER/PHASER/FILTER/MOBIUS); with TAP held: BPM ±0.1 | works — limit: no negative MOBIUS beats
TIME (encoder) | effect time in ms (1/10…4000, 10…16000, 10…32000 ms per type; REVERB 1–100 %) | ms on a log scale converted to beats with the current BPM (beat_fx_time = ms / beat-ms); REVERB size 0.01…1; with TAP held: BPM 40…300 | works (capped at 64 beats)
LEVEL/DEPTH | dry/wet balance, fully CCW = original sound | beat_fx_depth (0…1) | works
ON/OFF | toggles Beat FX; blinks while on | beat_fx_on; lit + blinking; with QUANTIZE: turns on at the next beat of the master deck | works
X-PAD | touch = effect on, release = off; slide = time/parameter | pointer/touch (and Space/Enter + arrows): zone → beat value from the list, engages beat_fx_on while touched, restores the previous beat and state on release | works for timed types; REVERB: pad position → `beat_fx_param` (engine reverb tone, left dark … right bright, as the filter cut-off; back to the default on release; reset on type change) — implemented, an approximation of the filter; MOBIUS: pad position → `beat_fx_shape` (oscillator waveform: left saw up, middle triangle, right saw down; default on release and type change) — implemented
TAP | tap tempo (average of > 2 taps), beat fraction → 1/1; hold + TIME / BEAT ◀▶ adjusts BPM | beat_fx_bpm from tap average (pause > 2 s restarts), beat_fx_time 1; lit while held | works
AUTO/TAP | BPM mode AUTO (measured) / TAP (manual), shown on screen | beat_fx_bpm 0 = AUTO (engine follows the master deck's grid) / current BPM = TAP | works
QUANTIZE (/UTILITY, WAKE UP) | quantize on/off (lit); hold = UTILITY menu; wakes from power save | local quantize state, lit red; ON/X-PAD engage scheduled to the next master-deck beat from telemetry (timing ≈ UI latency, not sample-accurate) | works (quantize); UTILITY/WAKE UP disabled-by-omission (device menu, power)
FX FREQUENCY LOW/MID/HI | bands the effect applies to; lit when selected | beat_fx_bands bits 1/2/4 (toggle; the last lit band cannot be turned off — engine needs ≥ 1) | works
CH SELECT 1–4, CF.A, CF.B, MST | target of the effect; selected key lit | beat_fx_target 1/2/4/8/16/32/64 (single select) | works
CH SELECT MIC | apply to mic | — | disabled (microphone input)
screen | QUANTIZE (red; grey without grid; hidden when off), AUTO/TAP, BPM (blinks when not measurable in AUTO), effect name, beat row with selected value, time in msec, X-PAD status | drawn live from the values above; BPM = TAP value or master deck BPM (last known, blinking when no playing master with a grid) | works

## Microphone / I/O / misc (hardware the app does not have)
MIC 1/2 LEVEL, MIC EQ HI/LOW, TALKOVER, MIC FX ECHO/PITCH/MEGAPHONE, MIC FX PARAMETER, MIC REVERB ON + PARAMETER, MIC ON, mic BEAT FX indicator | microphone channel | — | disabled (microphone input)
MIC 1 PHANTOM +48V | phantom power | — | disabled (microphone input / phantom power)
BLUETOOTH PAIRING | Bluetooth input | — | disabled (Bluetooth input)
MIDI ON/OFF, START/STOP | MIDI out / MIDI clock | — | disabled (MIDI output / clock out)
USB A/B connection indicators | PC connection | — | disabled (USB audio interface routing)
MULTI I/O SEND CH, SEND LEVEL, INSERT, INSERT SOURCE, USB port + indicator | external effect send/return | — | disabled (external effect hardware)
