# lic-reloopelite — ELITE behaviour table
Manual: Reloop ELITE instruction manual (https://www.reloop.com/media/catalog/product/pdf/2/3/8/238128_Reloop_IM.pdf, English pp. 12–21:
Operation, Setup-Utility, "Serato DJ Pro DVS Control"). Pad-mode entry (press twice / SHIFT) is not in that manual. It comes from the
DJ-software quick-start summary, as reported in web search results (the official quick-start PDF was blocked, 403): press twice = the grey-box
mode, SHIFT + press = the ":" mode, except PLATTER PLAY (needs an RP-8000 MK2).
Format: control | manual | implementation (control ids / api) | status

## Mixer section (B), channels 1–2 = decks 0–1
SOURCE switch (USB A / PHONO / LINE / USB B) | input select | drawn at USB A | disabled (input selector: each channel plays its deck)
GAIN | channel input level, peaks in green | trim −24…0 (12 o'clock)…+12 dB | works
HIGH / MID / LOW | 3-band EQ (−∞ kill … +12 dB on the unit) | active EQ profile bands (Booth profile 2: −26…+6 dB, no kill; kill bands go to −80 at the stop), 0 dB at 12 o'clock | works (range follows the engine profile)
TWEAK FX knob | per-channel hardware FX, off at 12 o'clock | FILTER/BITCRUSH/WHITE NOISE: `color` −1…+1 with the channel's `color_fx_ch` 0/1/2; FLANGER: beat FX type 6 on that channel, depth = distance from centre, CCW slow (16-beat) / CW fast (2-beat) sweep | works
TWEAK FX LED ring | shows position | arc from 12 o'clock to the knob in the mode colour (FILTER blue, BITCRUSH red, NOISE white, FLANGER green), centre dot when off | works (colours chosen; the manual names none)
MODE (TweakFX) | cycles Filter → BitCrush → Whitenoise → Flanger | cycles the channel's colour type (color_fx_ch) 0→1→2→FLANGER→0. Knob positions are kept across the flanger switch. Each channel's MODE sets that channel's own type (`color_fx_ch`) | implemented (per-channel mode type-check only)
SHIFT + MODE = INTERNAL | internal vs software TweakFX | notice: SUBMOTIF TweakFX is always internal | disabled (no software-controlled TweakFX)
Line fader 1/2 | channel level | `fader` (REVERSE keeps the cap in place, flips polarity) | works
Crossfader | blend left/right | `xf_pos`; always acts on both channels (a THRU channel is put on its side) | works
VU meter CH1 / ML / MR / CH2 (−24 … +6, OVR) | levels | t.decks[c].peak, t.master_peak; 0 VU = −12 dBFS, OVR ≥ −1 dBFS | works
MASTER | master volume | `master_db` −60…+6 | works
STEREO / MONO switch | booth output mode | `booth_mono` 0/1 (title: Booth output: interface outputs 5/6) | works
BOOTH | booth volume | `booth_db` (title: Booth output: interface outputs 5/6) | works
CUE VOL | headphone volume | `cue_db` | works
CUE MIX (cue … mst) | cue ↔ master | `cue_mix` 0…1 | works
Cue channel select slider (CH1 … CH2) | selects the monitored channel(s) | left third = cue CH1, centre = CH1 + CH2, right third = CH2 (`cue` 0/1 per channel). The engine has no continuous cue blend | works (3 zones)
SMP FX (UNIT 1 / UNIT 2), SHIFT = AUX FX | sampler / aux into an FX unit | drawn | disabled (software sampler not built; AUX input)

## FX units (A), unit 1 → deck 1, unit 2 → deck 2 (fixed, as in the manual)
Effect display | multi view: the 3 slot effects abbreviated, BPM, beat length; advanced view: the loaded effect | SScreen: multi (armed slot inverted, BPM, beat/size, pad mode, ON/WAIT/depth) or ADVANCED (full name, BPM, beat). Overlays for 2.5 s: browse, pad mode, LOOP size, KEY, BANK, SELECT FX | works
FX 1 / FX 2 / FX 3 | arm a slot (lights); the effect starts with ON or HOLD | press toggles the armed slot (one slot per unit). FX unit 1 and FX unit 2 run on the engine's two beat-FX units at the same time, each with its own effect / beat / depth; slot effects chosen from the engine's 32 types (incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK) | implemented (one armed slot per unit: Serato's Multi mode with several slots on at once is not built — two engine units are used by the two FX units)
Hold FX n + turn BEATS | choose the slot's effect | hold + turn, or long-press (≥ 0.5 s), then turn; the key blinks; push BEATS to finish. Types: the 32 engine beat FX (TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK added: TWRP EJET STRC BITC RROL BBRK; BIT CRUSH / BEAT BREAK show — for the beat value) (the nine added ones type-check only) | works
SHIFT + FX1 / FX2 | recall presets 1 / 2 (BANK A / B) | loads the stored slot types | works (presets are session memory)
SHIFT + FX3 = SAVE | store the bank A selection | saves the current slots into BANK A | works
BEATS encoder | effect beat length | 1/16 … 32 beats (REVERB/SHIMMER: size, PITCH: amount) → `beat_fx_time` | works
SHIFT + BEATS (FX BPM) | BPM ±1 | `beat_fx_bpm` ±1 from the current FX BPM | works
SHIFT + push BEATS | — | back to AUTO BPM (`beat_fx_bpm` 0) | works (SUBMOTIF addition; the manual gives no AUTO reset)
LEVEL / DEPTH slider | effect intensity | `beat_fx_depth` of the unit | works
ON | effect on/off (latching) | unit on: lit; blinks while another unit's / TweakFX effect type holds the engine | works
HOLD | effect on while held | momentary | works
SHIFT + HOLD = TAP | tap the FX BPM | `beat_fx_bpm` from the tap interval (2–5 taps) | works
SHIFT + ON = MODE | switch the Multi / Advanced view | toggles the display view | works
Engine routing | send/return per deck | each claim (FX unit while ON/HOLD, TweakFX flanger) gets engine FX 1 / FX 2 with beat_fx_target = its channel (identical effects share a unit); an FX-unit effect runs before the channel's TweakFX flanger (stacked); with three different claims the oldest waits (display FX WAIT) | implemented (two engine beat-FX units)

## Loop section (C), per deck
LOOP encoder turn (SIZE) | loop length; shown on the bar | 1/32 … 32 beats; also resizes an active loop from its start (`loop_set`) | works
LOOP encoder push (SET) | auto loop with the length | `loop` beats / `loop_exit` when a loop is active | works
Loop-length bar (6 LEDs + row markers) | current length | LED = log2 of the length; top marker = 1…32 row, bottom marker = 1…1/32 row | works
SHIFT + turn (KEY) | key change (Pitch 'n Time) | `key_shift` ±1 (−12…+12) | works
SHIFT + push (KEY SYNC) | match key to the opposite deck | Camelot least-change shift to the other deck's key (api.trackDetail summary.camelot) | works (needs analysed keys)
IN / OUT | 1st press: loop in (blinks); 2nd: loop out (lit); with a loop: adjust the start point | the start moves to the play position | works
SHIFT + IN/OUT (OUT) | adjust the loop end point | the end moves to the play position | works

## Performance section (D), per deck
HOT CUE (press) | 8 hot cues, pad colours | empty pad sets (api.setHotcue), set pad jumps (seek), SHIFT + pad deletes (api.deleteCue) | works
HOT CUE ×2 = PITCH PLAY | cue played in pitches; PARAM 1 ◀▶ = 3 ranges; root pad white; SHIFT + pad picks another cue | key_shift + seek + play; DOWN/MIDDLE/UP layouts | works
SHIFT + HOT CUE = PLATTER PLAY | with an RP-8000 MK2 | notice, mode unchanged | disabled (needs the RP-8000 MK2 turntable)
LOOP ROLL | roll while held, 1/32 … 4 | slip + loop, released → loop exit + slip off | works
LOOP ROLL ×2 = SAVED LOOP | store an active loop on a pad, press again deletes, SHIFT + pad triggers | as the manual; loops are stored with the track in the library (`api.addMemoryCue(asset, start, loopEnd)`, deleted with `api.deleteCue`) and persist across sessions/units; SHIFT + pad = `loop_set`. A pad keeps the loop stored on it in this session; loops already in the track fill free pads in track order. PARAM ◀▶ halves/doubles, PARAM 2 moves the active loop | implemented (slot order after reloading a track follows track position; PARAM functions are a SUBMOTIF choice)
SHIFT + LOOP ROLL = TRANSPORT | transport pads | PLAY/PAUSE, CUE (held), SYNC (SHIFT = off), KEYLOCK, BEND −/+, CENSOR (reverse + slip while held), REVERSE | works (pad layout chosen; the manual gives none)
SLICER | 8 slices of a section; the playhead moves on | slip + slice loop while held, current slice lit; PARAM ◀▶ = domain 2…32 beats | works (needs a beat grid)
SLICER ×2 = SLICER LOOP | as slicer, the section loops | section loop + seek to the slice; leaving the mode ends the section loop | works (needs a beat grid)
SHIFT + SLICER = USER 1, SHIFT + SAMPLER = USER 2 | user-defined software pad pages | selectable, pads disabled | disabled (no app equivalent)
SAMPLER | 6 sample slots, PARAM = banks A–D | selectable, pads/PARAM disabled | disabled (software sampler not built)
SAMPLER ×2 = SAVED FLIPS | Flip | selectable, pads disabled | disabled (Flip expansion)
Mode-key LEDs | — | lit = mode group active, blinking = the press-twice mode | works
PARAMETER ◀ ▶ / SHIFT = PARAMETER 2 | per-mode (HOT CUE: Flip functions) | see the modes; HOT CUE disabled (Flip) | works / disabled per mode
SHIFT | shift layer (held; SHIFT LOCK option) | the on-screen key latches for the next action; the computer's Shift key works as held SHIFT | works

## Navigation section (E)
BROWSE turn | browse the playlist | scrolls the library list (api.listTracks) shown on the FX displays; SHIFT = ×10 | works
BROWSE push (ENTER) | — | opens the Library screen (go("library")) | works
◀ LOAD / LOAD ▶ | load to deck 1 / 2 | api.loadDeck; refused while that deck plays | works
SHIFT + LOAD = FOCUS PC 1/2 | assign the navigation to USB port A/B | notice | disabled (second computer / USB port B)
BACK | — | leaves the browse view / overlays | works
SHIFT + BACK = UTILITY | setup utility | notice | disabled (device menu)

## Front controls (F)
MIC VOL / HIGH / LOW / ECHO, OFF/ON/TLKOVR switch | microphone | drawn | disabled (microphone input)
LINE FADER 1/2 CURVE | 12 o'clock linear | CCW third slow, centre linear, CW third fast → `fader_curve` 1/0/2; one curve shared by both channels | works (shared)
LINE FADER 1/2 REVERSE | reverse the fader | fader polarity per channel | works
CROSSFADER CURVE | CCW sharp … CW smooth | `xf_curve` 1 (sharp) / 2 (constant power) / 0 (smooth) | works
CROSSFADER REVERSE | reverse the crossfader | swaps xf_assign 1↔2 | works
SAMPLER volume | sampler level | drawn | disabled (software sampler not built)
AUX VOL | aux input level | drawn | disabled (AUX input)
HEADPHONES SPLIT | split cue | `output_mode` 3 / 0 | works
Headphone jacks 3.5 / 6.3 mm | connectors | artwork | n/a

Test: relwork/behave.cjs (Playwright against the dev preview). 34/34 checks pass.
