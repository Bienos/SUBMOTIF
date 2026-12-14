# lic-djm900nxs2 — behaviour table
Manual: Pioneer DJ DJM-900NXS2 Bedienungsanleitung (official operating instructions, German edition; no English full
manual was reachable by plain curl), mirrored at https://images.static-thomann.de/pics/atg/atgdata/document/manual/380319de.pdf
(local: scratchpad/d900work/man_de.pdf / man_de.txt), plus the official English Quick Start Guide
(https://www.proacousticsusa.com/media/wysiwyg/PDFs/DJM-900NXS2_Quick_Start_Guide_EN.pdf, part names).

control | manual | implementation (control ids) | status
---|---|---|---
USB A/B ports + indicators | computer USB audio; lit when connected, blink without driver | — | disabled (USB audio interface)
MIDI ON/OFF A/B | start/stop sending MIDI messages | — | disabled (MIDI output)
MIC 1 / MIC 2 LEVEL, MIC EQ HI/LOW (±12 dB) | mic level / tone | — | disabled (microphone input)
OFF / ON / TALK OVER + mic LED (lit ON, blinking TALK OVER) | mic on, talk-over −18 dB | — | disabled (microphone input)
Mic BEAT FX indicator | lit when FX channel selector = MIC | never lit | disabled (microphone input)
Input selectors (USB A/B, DIGITAL, LINE, PHONO, RETURN AUX) | channel source | fixed | disabled (input selector — the channel plays its deck)
Channel number / DECK x legends | printed | — | static
CLIP (per channel) | blinks when too loud, fast blink when distorted | peak ≥ −1 dBFS slow blink, ≥ 0 dBFS fast blink (t.decks[c].peak) | works
TRIM (−∞ … +9) | input level | trim −24 … +9 dB, 0 dB at 12 o'clock; bottom stop = off (−∞: the Booth sends trim −80 dB) | implemented
EQ/ISO HI/MID/LOW (−26 … +6; ISOLATOR kills) | tone per channel | eq_hi / eq_himid|eq_mid / eq_lo of the active profile; kill at −26 position | works
Channel level meter (12 … −30) | pre-fader level | pill LEDs, top LED at −0.5 dBFS, printed spacing | works
COLOR (per channel) | applies the selected SOUND COLOR FX, centre = off | color −1 … +1; inactive while SOUND COLOR FX is cancelled | works
SOUND COLOR FX keys SPACE / DUB ECHO / SWEEP / NOISE / CRUSH / FILTER | selected key blinks; same effect on CH1–4; pressing the blinking key cancels | color_fx 4/5/3/2/1/0; cancel stores and zeroes the COLOR values, any key restores them | works
PARAMETER | quantitative parameter of the colour FX | color_res | works
CUE (CH1–4) | toggle channel to headphones, press again cancels | cue | works
BEAT FX indicator (CH1–4) | lit for the channel chosen with the FX channel selector | lit when beat_fx_target = channel bit, or CF.A/CF.B and the channel is assigned to that side | works
Channel fader | output level | fader | works
CROSS FADER ASSIGN A/THRU/B | route to crossfader side | xf_assign 1/0/2 | works
Crossfader | A↔B | xf_pos | works
MASTER LEVEL | master output | master_db | works
Master CLIP / master meters (15 … −27) | output level | t.master_peak | works
BALANCE | master L/R balance | `master_balance` (−1 L … +1 R, centre detent) | implemented
Master CUE | master into headphones | `master_cue` on/off, lit when on | implemented
Master BEAT FX indicator | lit when selector = MASTER | beat_fx_target = 64 | works
BOOTH MONITOR (−∞ … 0) | booth output level | booth_db −60 … 0 dB; title "Booth output: interface outputs 5/6" | works
EQ CURVE ISOLATOR / EQ | EQ/ISO knob function | eq_profile 1 / 2 | works
CH FADER curve (3 positions) | sharp at far end / linear / steep at near end | fader_curve 1 / 0 / 2 | works
CROSS FADER curve (3 positions) | sharp / between / gradual | xf_curve 1 / 2 / 0 | works
LINK CUE | LINK MONITOR: rekordbox track preview in headphones; press again cancels | preview_db 0 / −60 (Library track preview into the cue bus) | works
MONO SPLIT / STEREO | cue left + master right / stereo | output_mode 3 / 0 | works
MIXING | cue ↔ master balance | cue_mix | works
HEADPHONES LEVEL | phones level | cue_db | works
SEND/RETURN source (1/4" JACK / USB), RETURN TYPE (AUX / INSERT), LEVEL, ON/OFF, mobile USB port LED | external effector / mobile device | — | disabled (needs external effector / return input)
POWER | power | — | static legend
Beat effect selector (14 positions) | DELAY, ECHO, PING PONG, SPIRAL, REVERB, TRANS, FILTER, FLANGER, PHASER, PITCH, SLIP ROLL, ROLL, VINYL BRAKE, HELIX | beat_fx_type 0,1,2,3,4,10,8,6,7,13,11,11,14,15; each type remembers its time value; SLIP ROLL uses the engine's ROLL | works (SLIP ROLL = ROLL)
FX channel selector | CF B, CF A, MIC, 1–4, MASTER | beat_fx_target 32,16,—,1,2,4,8,64; MIC position skipped | works (MIC: no microphone)
BEAT ◀ ▶ | beat fraction 1/16 … 16 (FILTER/FLANGER/PHASER to 64); REVERB 1–100 %; PITCH −50…+100 % | beat_fx_time stepping through the list; REVERB size 0.01…1; PITCH −1…1 | works (32/64 beats for FILTER/FLANGER/PHASER)
TIME | ms per type (1–4000, 10–16000 TRANS, 10–32000 FILTER/FLANGER/PHASER), % for REVERB/PITCH; TAP held + TIME = BPM, + AUTO/TAP = 0.1 steps | ms on log scale → beats via BPM (≤64 beats); display shows ms for 1.5 s | works
LEVEL/DEPTH | dry/wet or effect amount; left stop = original | beat_fx_depth | works
ON/OFF | turns effect on, blinks while on; press again off | beat_fx_on, blink | works
X-PAD | touch = on at touched beat, slide changes, release = off; ON/OFF while touching keeps it on; PITCH sets pitch | 8 printed zones → beat_fx_time (PITCH: −50…+100 %), engage/restore on release | works; REVERB: zones 1…8 → `beat_fx_param` 0…1 (engine reverb tone as the filter cut-off; default on release unless ON/OFF kept it, and on type change) — implemented, an approximation
FX FREQUENCY LOW/MID/HI | lit = effect applied to that band | beat_fx_bands bits 1/2/4 (at least one stays on — engine minimum) | works
AUTO/TAP | AUTO (measured BPM) / TAP (manual BPM) | beat_fx_bpm 0 (AUTO from master deck) / current BPM | works
TAP | ≥2 taps in quarter notes set BPM (average), beat → 1/1 | beat_fx_bpm, beat_fx_time 1 | works
QUANTIZE (UTILITY / WAKE UP) | quantize effects to the grid; long press = UTILITY menu | UI toggle; ON / X-PAD engage on the next beat of the master deck grid; long press | works (UTILITY: unit settings menu not available)
Display | effect name, AUTO/TAP, QUANTIZE (lit / blinks without grid), BPM (blinks if not measured), beat/parameter row, touch row | rendered from the controls above | works
