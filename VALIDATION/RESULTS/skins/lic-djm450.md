# lic-djm450 — Pioneer DJ DJM-450 behaviour table

Manual: DJM-450 Operating Instructions (English, 27 pp., "Part names and functions", "Operation", "Advanced Operations",
"Types of effects", "Changing the settings"). The official docs.pioneerdj.com / downloads.support.alphatheta.com links
open a JavaScript viewer that plain curl cannot fetch, so I used a dealer-hosted copy of the same PDF:
https://www.djcenter.ee/images/kasutusjuhendid/Pioneer-DJM-450.pdf (local: scratchpad/d450work/man_en.pdf / man_en.txt).
Unit file: apps/desktop/src/components/licensed/units/Djm450Unit.tsx. Booth: 2 decks, EQ profile 2 (HI / MID / LOW, −26…+6 dB).

`control | manual | implementation (ids) | status`

## AUX / MIC (left column)
- AUX input selector (USB / LINE / RETURN AUX) | picks the AUX channel's source; RETURN AUX takes the SEND/RETURN return | drawn 3-position slide | disabled: AUX input / return input hardware
- AUX LEVEL | AUX channel level | knob | disabled: AUX input hardware
- MIC LEVEL | mic volume | knob | disabled: microphone input
- MIC TONE | LOW cuts highs 0…−12 dB @10 kHz, HI cuts lows 0…−12 dB @100 Hz | knob | disabled: microphone input

## SOUND COLOR FX
- DUB ECHO / SWEEP / NOISE / FILTER keys | pick the type, the pressed key flashes; another key can be pressed at any time; pressing the flashing key cancels the effect; one type for CH1 and CH2 | `color_fx` 5 / 3 / 2 / 0; selected key lit + blinking; second press stashes the COLOR positions and sets `color` 0 (effect off), a key press restores them | works
- COLOR (CH1, CH2) | applies the effect to that channel; left = LOW side, right = HI side, centre off | `color` −1…+1 per channel; inactive (stored only) while SOUND COLOR FX is cancelled | works
- PARAMETER | quantitative parameter (FILTER resonance, NOISE level, DUB ECHO feedback, SWEEP gate/centre) | `color_res` 0…1 | works
- (mount) | the unit has only these four types | if the engine is on another colour FX (CRUSH/SPACE…) it is set to FILTER | works

## Channels (CH1, CH2)
- Input selector (USB / LINE / PHONO) | source of the channel | drawn slide | disabled: input selectors — each channel plays its deck
- TRIM (−∞ … +9 printed) | channel input level | `trim` −24…+9 dB, 0 dB at 12 o'clock; bottom stop = off (−∞: the Booth sends trim −80 dB) | implemented
- HI / MID / LOW (EQ/ISO) | −26…+6 dB (20 kHz / 1 kHz / 20 Hz); behaviour per EQ CURVE switch | profile-2 bands (`eq_hi`, mid band, `eq_lo`), 0 dB centre detent; left end = −26 dB (EQ) or −∞ kill (ISOLATOR, sends −80) | works
- Channel level indicator | level before the channel fader | `decks[c].peak` (max of L/R, measured after trim / EQ / colour and before the channel fader = pre-fader as the manual; peak, not RMS); 11 LEDs 12…−24 as printed | works
- CUE | monitor the channel in the headphones (toggle) | `cue` toggle, lit orange | works
- Channel fader | channel level | `fader` 0…1 | works (no fader-curve switch on this unit)

## Master section
- MASTER LEVEL | master output level | `master_db` −60…+6 | works
- Master level indicator + CLIP | master level; CLIP flashes slowly when the sound will distort, fast when it distorts | `master_peak` L/R columns (measured at the master output, after master level, attenuator, balance, limiter and mono; peak, not RMS); CLIP slow (≥ −1 dBFS) / fast (≥ 0 dBFS) flashing | works
- Master CUE | monitor the master channel in the headphones | `master_cue` toggle | works
- EQ CURVE (ISOLATOR, EQ) | switches the EQ/ISO knobs between isolator and equalizer | local switch: ISOLATOR = the left end kills (−∞), EQ = the left end is −26 dB; switching moves killed bands to −26 / floor bands to −∞. The Booth fixes this mixer to EQ profile 2, so the engine's separate isolator topology (profile 1) is not used | works (approximation: same band shapes, different end point)
- CROSS F.CURVE (THRU, gradual, steep) | THRU: crossfader not used; gradual curve; steep curve (cuts in immediately from the ends) | THRU → `xf_assign` 0 for both channels; gradual → `xf_curve` 0, steep → `xf_curve` 1, with CH1 → A, CH2 → B | works
- CROSS F.REVERSE (OFF/ON) | reverses the cross fader's operating direction | swaps `xf_assign` (CH1 → B, CH2 → A); remembered while THRU | works
- Cross fader | mix A ↔ B following the curve | `xf_pos` −1…1, centre detent | works

## Headphones
- MONO SPLIT / STEREO | MONO SPLIT: cue left, master right; STEREO: cue in stereo | `output_mode` 3 / 0 | works
- MIXING | balance between CUE channels and master | `cue_mix` 0…1 | works
- LEVEL | headphone volume | `cue_db` −60…+6 | works
- PHONES jack | headphone output | printed legend | n/a (output of the audio interface)

## SEND/RETURN (mobile device)
- RETURN TYPE (AUX, INSERT) | AUX: return to the AUX channel; INSERT: return to the same channel | drawn slide | disabled: needs a mobile device on the USB port (external effect return input)
- Mobile device USB port | connects the mobile device | drawn | disabled (hardware)
- SEND/RETURN LEVEL | send (AUX) / return (INSERT) level | knob | disabled: same reason
- SEND/RETURN ON/OFF | on/off; also the UTILITY entry at power-on | key | disabled: same reason (UTILITY menu: device menu with no app equivalent)

## BEAT FX
- Display | [AUTO]/[TAP] lit per mode; 3-digit BPM (AUTO: detected, flashes the previous value when not detected; TAP: manual); "BPM" always lit; beat/parameter row lit at the selected beat, parameters for REVERB / PITCH, blinks when outside the parameter limits | AUTO/TAP box; BPM = master deck's BPM folded into 70…180 (AUTO range) or `beat_fx_bpm` (TAP); flashes when no master deck is playing; 3-cell beat row with the current value highlighted; % row for REVERB/PITCH; highlighted value blinks when the beat time exceeds the type's TIME range (effect time then limited to the range); TIME turns show ms for 1.5 s | works
- BEAT ◀ ▶ | beat fraction 1/16 … 16 (FLANGER … 64); REVERB 1–100 %; PITCH −50…+100 % | steps `beat_fx_time` through 1/16 1/8 1/4 1/2 3/4 1 2 4 8 16 (+32 64 FLANGER), REVERB 1,10…100 %, PITCH −50…+100 % | works (3/4 assumed from the DJM-900NXS2 list; manual only gives the range)
- TAP (AUTO, WAKE UP) | press: select the BPM mode (TAP); tap ≥ 2 times → average BPM, beat → 1/1; press and hold → AUTO; TAP held + TIME = manual BPM; WAKE UP cancels standby | press in AUTO → TAP with the current BPM; taps → `beat_fx_bpm` (average of up to 8 intervals) and beat 1/1; hold ≥ 1 s (TIME not turned) → `beat_fx_bpm` 0 (AUTO); TIME while held sets the BPM 40…300 | works (WAKE UP: no standby in the app)
- WAKE UP indicator | lit in auto-standby | LED, always off | works (indicator only; AUTO STANDBY is a UTILITY setting with no app equivalent)
- Beat effect selector | DELAY, ECHO, SPIRAL, REVERB, TRANS, FLANGER, PITCH, ROLL | `beat_fx_type` 0, 1, 3, 4, 10, 6, 13, 11; each type remembers its own time; mount sets DELAY if the engine is on a type the unit lacks | works
- Effect channel selector | B, A (CROSS FADER), MIC, AUX, 1, 2, MASTER | `beat_fx_target` 32, 16, —, —, 1, 2, 64; MIC / AUX positions are skipped | works (MIC, AUX: no such inputs)
- TIME | effect time in ms (DELAY/ECHO 1–4000, SPIRAL/ROLL 10–4000, TRANS 10–16000, FLANGER 10–32000; REVERB 1–100 %, PITCH −50…+100 %) | log-scale ms → `beat_fx_time` in beats at the current BPM (engine ≤ 64 beats); % for REVERB / PITCH | works
- LEVEL/DEPTH | dry/wet balance, feedback, flanger depth; fully left = original sound | `beat_fx_depth` 0…1 | works
- ON/OFF | turns the effect on / off; flashes while on | `beat_fx_on` toggle, lit + blinking | works
- (mount) | no FX FREQUENCY keys on this unit | `beat_fx_bands` forced to 7 (all bands) | works

## Other
- POWER (rear) / USB (computer) legends | power, computer USB audio/MIDI | printed only | n/a (hardware)
- UTILITY (SEND/RETURN ON/OFF at power-on: PEAK LIMITER, MASTER ATT, MONO/STEREO, MIDI CH, OLED BRIGHTNESS, AUTO STANDBY …) | unit settings | not drawn as a control | disabled (reviewed against ADR-066/067/068, still true): the manual enters the menu only by holding SEND/RETURN ON/OFF while pressing POWER, and the skin has no power switch (power = hardware); the manual defines no other way in, so none is invented. The engine side exists (PEAK LIMITER OFF/ON → `master_limiter`; MASTER OUT ATT. −12 / −6 / 0 dB per the manual → `master_att`; MONO/STEREO → `master_mono`), so a UTILITY screen can be wired as soon as an entry gesture is decided (UI decision, no engine change needed); MIDI CH / BUTTON TYPE, OLED BRIGHTNESS, PC UTILITY, AUTO STANDBY, FACTORY RESET are device settings
- MIDI output | sends control messages / clock | — | disabled: MIDI output

Counts: 51 face controls/indicators — 41 work (incl. meters, CLIP, display, WAKE UP LED), 10 disabled (AUX selector, AUX LEVEL, MIC LEVEL, MIC TONE, 2 channel input
selectors, RETURN TYPE, SEND/RETURN LEVEL, SEND/RETURN ON/OFF, USB port).
Check: scratchpad/d450work/btest.cjs (Playwright on the dev preview) — ALL PASS (31 checks).
