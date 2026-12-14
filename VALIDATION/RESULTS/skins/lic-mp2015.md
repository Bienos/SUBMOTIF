# lic-mp2015 — Rane MP2015 rotary mixer: behaviour table

Source: official "MP2015 Mixer Manual" (Rane, 28 pp., 2016), https://cdn.inmusicbrands.com/rane/pdf/mp2015_manual.pdf
(pp. 6–7 overview, 9 deck channels, 10–12 session / submix / FX loop, 13 mic / headphones / main outputs,
18–22 MIDI map, 23 specifications). Unit file: apps/desktop/src/components/licensed/units/Mp2015Unit.tsx.
Booth: EQ profile 1 (3-band full-kill isolator), every channel's xf_assign = 0 (thru; no crossfader).

Format: control | manual | implementation (control ids) | status

## Isolator (top, "Main Output Isolator")
LOW / MID / HIGH (×3) | 4th-order LR 3-band isolator on the main mix, off (∞) … unity at 12 o'clock … +10 dB; not heard in the headphones (p. 13) | master_iso_lo / _mid / _hi; taper ∞ (−80 = full cut) … 0 dB (centre, snap) … +9 dB (engine limit; printed +10) | works
CROSSOVER low/mid (80–640 Hz) | adjusts the low/mid crossover (p. 13) | master_iso_lo_hz, log taper 80…640 Hz (engine default 300 Hz) | implemented
CROSSOVER mid/high (1–8 kHz) | adjusts the mid/high crossover | master_iso_hi_hz, log taper 1…8 kHz (engine default 4 kHz) | implemented
ISO ACTIVE key | isolator on/off, LED lit when on (MIDI note 1) | master_iso_on toggle; key lit green when on; knob titles say "bypassed: press ISO ACTIVE" when off | works

## Main section
LEFT / RIGHT meter (16 seg. OL, +10 … −24) | stereo Q-peak meter with peak hold, common to all main outputs; "if the red OL LED is off the mixer will not clip at any output level" (p. 13) | t.master_peak ÷ master gain (master_db + master_att; meter reads the mix before MAIN level); legend L lights at L − 11 dBFS, OL at ≥ −0.2 dBFS; green ≤ +1, amber +2…+7, red +10/OL; highest segment held 1.5 s | works (approximation: the engine only measures after MAIN, so the pre-MAIN level is derived by division, reads 0 at MAIN = off, balance/limiter/mono not compensated; calibration is a display choice, not from the manual)
MAIN level | main output level, off … 0 dB (p. 13) | master_db, taper off (−60) … 0 dB at 10 | works
BOOTH level | booth output level, off … 0 dB | booth_db, same taper; title "Booth output: interface outputs 5/6" | works

## Deck channels I–IV (each)
SOURCE (USB A / PH-CD / AUX / USB B) | selects the channel's input / USB port (p. 9) | — | disabled (input selector: each channel plays its deck)
SUB key | lit blue: deck → submix; off: deck → main mix (p. 9–10) | submix 1/0 per channel (engine submix bus: the channel post-MIX feeds the bus instead of the main mix; the bus returns into the main mix); channel EQ / MIX / CUE keep the channel's own values. Legacy state (earlier builds' filter_assign = 1 emulation) is moved onto the bus once on mount: filter_assign → 0, submix → 1, filter 0 released | implemented
GAIN | trim, off … +15 dB, unity at 12 o'clock (p. 9) | trim, bottom stop = −80 (off) … −24 … 0 (centre, snap) … +12 dB (engine limit) | works
HIGH / MID / LOW | 3-band full-cut tone, off … +6 dB, unity at 12, LR2 isolator, crossovers 300 Hz/3 kHz or 150 Hz/6 kHz (p. 9, 17) | profile bands eq_hi / eq_lomid / eq_lo (profile 1: 300 Hz / 4 kHz full-kill isolator); OFF = −80 (full cut), centre snap 0 dB, +6 | works (crossover choice of the control panel not available: profile 1 fixed)
Meter (16 seg.) | Q-peak with peak hold; set GAIN so peaks reach yellow (p. 9) | t.decks[c].peak (pre-fader, post EQ — as the manual's gain-staging use); same calibration/colours/hold as main | works
Filter type switch HP / L-H / LP | 3-position toggle: HP sweeps up from 20 Hz CW; LP sweeps down from 20 kHz CCW; L-H flat at centre, LP CCW, HP CW (p. 9) | channel one-knob filter `color` (colour FX type forced to FILTER): HP → color = p (0 flat), LP → color = −(1−p) (full CW flat), L-H → color = 2p−1; each legend row is a radio (click / Enter, ↑/↓); picking a type parks the knob at that type's flat position | works (engine sweep: LP 20 kHz→80 Hz, HP 20 Hz→10 kHz)
FILTER knob | sweep position (p. 9) | as above | works
FILTER key | filter on/off, LED lit green (MIDI notes 12/16/21/23 "Filter On/Off") | on: color from switch+knob; off: color 0, knob position kept | works
MIX (rotary level) | channel level to main / submix / USB record (p. 9) | fader 0…1 (the channel's own value; with SUB the post-fader signal feeds the submix bus) | works
CUE key | assigns the deck to the headphones; several channels may be cued at once (p. 13), LED amber | cue toggle, no auto-cancel | works

## Submix strip
HIGH / MID / LOW | shared 3-band full-cut tone of all assigned inputs (p. 10) | submix_hi / submix_mid / submix_lo (engine submix isolator 300 Hz / 4 kHz, −80 = kill … +6), same taper as the decks | implemented (crossovers fixed: the manual's submix 150 Hz / 6 kHz option not separate)
Meter | submix Q-peak meter with peak hold | max(t.submix_peak L, R): the engine's summed submix bus after isolator / filter / MIX level; same calibration / colours / hold as the decks | implemented
RESONANCE | resonance of all five sweep filters (decks 1–4 + submix) (p. 9–10) | color_res + submix_res | implemented
Filter type switch HP / L-H / LP | as decks | submix one-knob filter submix_color with the decks' shaping: HP → p, LP → −(1−p), L-H → 2p−1 (engine sweep LP 20 kHz→80 Hz, HP 20 Hz→10 kHz) | implemented
FILTER knob / FILTER key | as decks | submix_color from switch + knob; key off = 0 (knob position kept); follows submix_color changed elsewhere | implemented
MIX | submix level (p. 10) | submix_db, linear amplitude law like the deck MIX (full = 0 dB, bottom = off) | implemented
CUE | submix headphone cue (p. 13) | submix_cue (the bus, pre submix level, into the cue) | implemented

## FX loop (submix / main insert)
MAIN / SUB toggle | effects loop on the main mix or the submix (p. 11) | — | disabled (external FX loop send/return: hardware)
FX ON key | engages the loop (p. 10–11) | — | disabled (hardware)
DRY / WET | wet/dry ratio | — | disabled (hardware)

## Session in / out
USB AUX / SESSION IN toggle | session source USB 9/10 or RCA/S/PDIF (p. 10) | — | disabled (session input: hardware input)
SUB key | session input → submix | — | disabled (hardware input)
SESSION IN level | session input level | — | disabled (hardware input)
SESSION OUT level | session RCA / S/PDIF / USB 13-14 output level | — | disabled (record/session output: hardware)

## Mic
OFF toggle, DUCK key, GAIN, TONE | mic on/off, momentary −10 dB duck of other inputs, level, spectral-tilt tone (p. 13) | — | disabled (microphone input: hardware)

## Phones
SPLIT key | off: PAN blends stereo cue ↔ stereo main; on: mono cue left, mono main right (p. 13), LED amber | output_mode 3 / 0 (engine split = cue mono on the left, master mono on the right of the headphone pair — also with ≥4 outputs — or of the 2-channel output; PAN keeps blending the cue ear toward the mix in split because the engine has no headphone pan) | works
PAN (CUE … MIX) | cue/main pan | cue_mix 0…1 | works
LEVEL | headphone level | cue_db, off (−60) … 0 dB at 8 … +6 | works
PHONES jack | 1/4" headphone socket | drawn; the app's cue output | not a control (hardware socket)

## Not on the face / not reproduced
Control-panel options (tone crossover per deck, main mono, headphone tone, phono sensitivity, mic clean feed, USB record source), rear-panel switches, USB ports / changeover: device menus / hardware — not drawn.
Notes: the submix is the engine's submix bus (channel post-fader → submix isolator → one-knob filter → level → main mix; CUE taps
the bus before its level). Panel memory (filter switch positions per strip) is module-level in the unit: it survives remounts within
the session but is not stored in the engine; the engine follows MIDI / host changes to color and submix_color.
