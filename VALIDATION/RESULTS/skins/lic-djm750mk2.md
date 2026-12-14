# lic-djm750mk2 — behaviour table
Manual: Pioneer DJ DJM-750MK2 Operating Instructions (English, 28 pp., 2017/2018), fetched with plain curl from
https://leisuretec.co.uk/cdn/shop/files/DJM-750MK2_User_Manual.pdf (local: scratchpad/d750work/man_en.pdf / man_en.txt):
"Part names and functions" (pp. 5–6), Operation (pp. 10–13), "Types of effects" (pp. 14–15), "Changing the settings" (p. 22).
Unit file: apps/desktop/src/components/licensed/units/Djm750Unit.tsx. Test: scratchpad/d750work/btest.cjs (52 checks, all pass).

control | manual | implementation (control ids) | status
---|---|---|---
USB legend / POWER legend | printed | — | static
MIC LEVEL, MIC EQ HI / LOW (±12 dB) | microphone level / tone | — | disabled (microphone input)
OFF / ON / TALK OVER + microphone indicator (lit ON, flashing TALK OVER) | microphone on, talk-over attenuation | — | disabled (microphone input)
Input selectors (USB/computer, LINE, PHONO, RETURN AUX) | channel source | fixed at LINE | disabled (input selector — the channel plays its deck)
TRIM (−∞ … +9) | input level | trim −24 … +9 dB, 0 dB at 12 o'clock; bottom stop = off (−∞: the Booth sends trim −80 dB) | implemented
EQ/ISO HI / MID / LOW (−26/−∞ … +6) | tone per channel; function set by EQ CURVE | eq_hi / eq_mid (profile 2) or eq_lomid (profile 1) / eq_lo of the active profile; fully left = kill | works
Channel level indicator (12 … −24, 22 LEDs) | pre-fader level | two LEDs per printed label, top LED at −0.5 dBFS (`decks[c].peak`: max of L/R, measured after trim / EQ / colour and before the channel fader = pre-fader as the manual; peak, not RMS) | works
COLOR (per channel) | applies the selected SOUND COLOR FX; centre = off; same effect on all channels | color −1 … +1; held (inactive) while SOUND COLOR FX is cancelled | works
SOUND COLOR FX DUB ECHO / SWEEP / NOISE / FILTER | selected key flashes; another key switches; pressing the flashing key cancels | color_fx 5/3/2/0; ring LED blinks; cancel stores + zeroes COLOR, any key restores | works
PARAMETER | quantitative parameter of the colour FX | color_res | works
CUE (CH1–4) | channel to headphones; press again to cancel | cue toggle (lit) | works
Channel fader | output level | fader | works
CROSS FADER ASSIGN A / THRU / B | route to crossfader side | xf_assign 1/0/2 | works
Crossfader | A ↔ B per curve | xf_pos (centre detent) | works
Channel number legends 1–4, fader scale | printed | — | static
MASTER LEVEL | MASTER1/2 output level | master_db (−∞ … 0 printed, engine to +6) | works
CLIP (master) | blinks slowly near distortion, fast when distorted | peak ≥ −1 dBFS slow blink, ≥ 0 dBFS fast blink (t.master_peak) | works
Master level indicator L/R (15 … −24) | output level | 22 LEDs each side (`master_peak[0/1]`: measured at the master output, after master level, attenuator, balance, limiter and mono; peak, not RMS) | works
MASTER CUE | master output to headphones | master_cue toggle (lit) | works
BOOTH MONITOR (−∞ … 0) | BOOTH output level | booth_db −60 … 0 (title: Booth output: interface outputs 5/6) | works
EQ CURVE ISOLATOR / EQ | function of the EQ/ISO controls | eq_profile 1 (ISO) / 2 (EQ); position read back from eq_profile | works
CH FADER curve (3 positions) | far-end sharp / linear / near-end steep | fader_curve 1 / 0 / 2 | works
CROSS FADER curve (3 positions) | sharp / between / gradual | xf_curve 1 / 2 / 0 | works
HEADPHONES MONO SPLIT / STEREO | cue left + master right, or stereo cue | output_mode 3 / 0 | works
HEADPHONES MIXING | balance cue ↔ master | cue_mix | works
HEADPHONES LEVEL | headphone volume | cue_db | works
PHONES jacks (1/4", 3.5 mm) | connectors | — | static
SEND/RETURN 1/4" JACK / USB selector, RETURN TYPE AUX / INSERT, LEVEL, ON/OFF | external effector or mobile device | — | disabled (send/return needs an external effector or mobile device / return input)
Mobile device USB port + indicator | lit when a compatible device is connected | — | disabled (no mobile device connection)
Main display | AUTO/TAP, BPM (3 digits, flashes when not detected), BPM, beat/parameter row (lit at the selected beat; blinks outside the parameter limits), effect name / effect channel for a second on changes | AUTO/TAP box, BPM (blinks when AUTO has no master deck at 70–180 BPM), channel badge (1–4 / A / B / MASTER), three-value beat row with the current value highlighted; blinks when the chosen beat is outside the type's TIME range (time held at the limit); ms for 1.5 s after TIME turns; name / CHx for 1 s after selector changes | works
BEAT ◀ ▶ | beat fraction 1/16 … 16 (FLANGER … 64); REVERB 1–100 %; PITCH −50 … +100 % | beat_fx_time steps through the manual's list per type; clamped to the type's TIME range | works
TAP | in TAP mode: ≥ 2 taps set the BPM (average), beat → 1/1; TAP + TIME sets the BPM; TAP + AUTO/TAP + TIME in 0.1 steps | beat_fx_bpm; ignored in AUTO mode (as the manual says); beat_fx_time = 1 | works
AUTO/TAP | BPM measurement mode (AUTO at power-on, 70–180 BPM) | beat_fx_bpm 0 = AUTO (master deck BPM) / > 0 = TAP | works
UTILITY (WAKE UP) | hold > 1 s: UTILITY screen (BEAT ◀ ▶ item/value, TAP show/enter, AUTO/TAP back, UTILITY closes); lit while open; WAKE UP from standby | items with an app equivalent: BOOTH OUT MONO/STEREO (booth_mono), OLED BRIGHTNESS 1–3 (display dimming), PEAK LIMITER OFF/ON (`master_limiter`), MASTER ATT. / BOOTH ATT. 0 / −6 / −12 dB (`master_att` / `booth_att`; the manual's values for the 750MK2 — corrected from the earlier 0 / −3 / −6 guess; MASTER OUT PEAK LIMITER OFF/ON as the manual), MASTER MONO/STEREO (`master_mono`); values read back from the engine; indicator lit while open | implemented (other UTILITY items — MIC settings, TALK OVER, MIDI, PC UTILITY, AUTO STANDBY — not offered: device settings with no app equivalent; no standby)
FX FREQUENCY LOW / MID / HI | lit band = effect applied there | beat_fx_bands bits 1/2/4 (at least one band kept on) | works
Beat effect selector (11) | DELAY, ECHO, PING PONG, SPIRAL, REVERB, TRANS, FLANGER, PITCH, ROLL, VINYL BRAKE, HELIX | beat_fx_type 0/1/2/3/4/10/6/13/11/14/15; per-type TIME memory | works
Effect channel selector | CROSS FADER B / A, MIC, 1–4, MASTER | beat_fx_target 32/16/–/1/2/4/8/64; MIC position skipped | works (MIC: disabled — microphone input)
TIME | effect time in ms per type (1/10 … 4000 / 16000 / 32000 ms; REVERB 1–100 %, PITCH −50 … +100 %) | log-ms → beat_fx_time (beats at the current BPM); with TAP held sets the BPM | works
LEVEL/DEPTH | balance / depth | beat_fx_depth | works
BEAT FX ON/OFF | on/off; flashes while on | beat_fx_on (button blinks while on) | works
Per-channel BEAT FX indicator | mentioned in the manual text, not present on the DJM-750MK2 panel | channel shown on the display badge instead | n/a
MIDI messages / MIDI clock | sent over USB | — | disabled (MIDI output)

Counts: 61 live controls (32 per-channel: trim, EQ ×3, COLOR, CUE, fader, crossfader assign × 4; 29 global) plus live
meters / CLIP / display; 12 disabled controls: MIC LEVEL / HI / LOW / OFF-ON-TALK OVER (microphone input), 4 input
selectors (input selector), SEND/RETURN source / RETURN TYPE / LEVEL / ON/OFF (external effector or mobile device), plus the
mic and mobile-USB indicators and the MIC position of the FX channel selector.
Unverified here: the real-time audio result of each engine control (preview mocks `set`); master-deck BPM path for AUTO
(preview has no master deck, so the BPM correctly blinks at the last value 120).
