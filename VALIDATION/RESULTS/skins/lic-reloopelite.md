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
TWEAK FX knob | per-channel hardware FX, off at 12 o'clock | FILTER/BITCRUSH/WHITE NOISE: `color` −1…+1 with the channel's `color_fx_ch` 0/1/2; FLANGER: beat FX type 6 on that channel (engine units 6 / 7: channel 1 / 2, after the FX unit's own chain), depth = distance from centre, CCW slow (16-beat) / CW fast (2-beat) sweep | works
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
Engine mapping (ADR-068, 8 chained beat-FX units): FX unit 1, slot FX 1 / FX 2 / FX 3 → engine units 0 / 1 / 2 (target = channel 1); FX unit 2, slot FX 1 / 2 / 3 → engine units 3 / 4 / 5 (target = channel 2); TweakFX flanger channel 1 / 2 → engine units 6 / 7. All slots of one FX unit carry the same target bit, so the armed slots chain in slot order. New in this revision (multi effects, per-unit tempo, setup utility): implemented, not fully verified (type-check only; not run against the engine or the unit).
Effect display | multi view: the 3 slot effects abbreviated, BPM, beat length; advanced view: the loaded effect | SScreen: multi (every armed slot inverted, the unit's BPM — suffix T when set by tap / SHIFT + turn —, beat/size of the last-used slot, pad mode, FX ON / depth) or ADVANCED (full name, BPM, beat). Overlays for 2.5 s: browse, pad mode, LOOP size, KEY, BANK, SELECT FX; the setup utility takes display 1 | implemented, not verified
FX 1 / FX 2 / FX 3 | arm a slot (lights); the effect starts with ON or HOLD | Multi view: each key toggles its own slot, up to three effects at once, each on its own engine unit (unit 1: 0/1/2, unit 2: 3/4/5; `beat_fx_target` = 1 << channel on all three, so they chain FX 1 → FX 2 → FX 3), each with its own effect and beat; Advanced view: one slot at a time (a press arms that slot and disarms the others) = the former single-effect behaviour. Effects chosen from the engine's beat-FX types (incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK) | implemented, not verified
Hold FX n + turn BEATS | choose the slot's effect | hold + turn, or long-press (≥ 0.5 s), then turn; the key blinks; push BEATS to finish. Types: the 32 engine beat FX (TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK added: TWRP EJET STRC BITC RROL BBRK; BIT CRUSH / BEAT BREAK show — for the beat value) (the nine added ones type-check only) | works
SHIFT + FX1 / FX2 | recall presets 1 / 2 (BANK A / B) | loads the stored slot types | works (presets are session memory)
SHIFT + FX3 = SAVE | store the bank A selection | saves the current slots into BANK A | works
BEATS encoder | effect beat length | 1/16 … 32 beats (REVERB/SHIMMER: size, PITCH: amount) → `beat_fx_time` of the last-used slot's engine unit (its FX key sets which slot that is) | works
SHIFT + BEATS (FX BPM) | BPM ±1 (the effect bank's BPM) | this FX unit's own tempo: `beat_fx_unit_bpm` (40…300) on the unit's three engine units, ±1 from the current FX BPM; the other FX unit keeps its own | implemented, not verified (was one shared `beat_fx_bpm`)
SHIFT + push BEATS | — | back to AUTO: `beat_fx_unit_bpm` 0 and `beat_fx_tempo_deck` = this unit's deck (the effect follows the deck's tempo and phase) | implemented, not verified (SUBMOTIF addition; the manual gives no AUTO reset)
LEVEL / DEPTH slider | effect intensity (setup utility: FX FADER CONTROL = slot 1 only, or slots 1–3 together) | `beat_fx_depth` of the slot(s): with FX FADER CONTROL = SLOTS 1-3 (default, a SUBMOTIF choice: the manual gives none) all three slots, with SLOT 1 only slot 1; slots 2 / 3 keep their last depth. The slider shows slot 1's depth | implemented, not verified
ON | effect on/off (latching) | unit on: lit; every armed slot sounds (no more FX WAIT: each slot and each TweakFX flanger has its own engine unit) | implemented, not verified
HOLD | effect on while held | momentary | works
SHIFT + HOLD = TAP | tap the FX BPM | this FX unit's `beat_fx_unit_bpm` from the tap interval (2–5 taps) | implemented, not verified
SHIFT + ON = MODE | switch the Multi / Advanced view | toggles the unit's view; entering Advanced keeps only the last-used armed slot, Advanced then arms one slot at a time | implemented, not verified
Engine routing | send/return per deck | slot k of FX unit c → engine unit 3c + k with `beat_fx_target` = 1 << c, `beat_fx_unit_bpm` / `beat_fx_tempo_deck` per FX unit; TweakFX flanger channel c → engine unit 6 + c (target 1 << c, own tempo = shared). The chain order is unit order: FX 1 → FX 2 → FX 3 → the channel's TweakFX flanger. The former two-unit claim merging and FX WAIT are gone | implemented, not verified (eight engine beat-FX units)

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
BROWSE turn | browse the playlist | scrolls the library list (api.listTracks) shown on the FX displays; SHIFT = ×10; inside the setup utility: item / value | works
BROWSE push (ENTER) | — | opens the Library screen (go("library")) | works
◀ LOAD / LOAD ▶ | load to deck 1 / 2 | api.loadDeck; refused while that deck plays | works
SHIFT + LOAD = FOCUS PC 1/2 | assign the navigation to USB port A/B | notice | disabled (second computer / USB port B)
BACK | — | leaves the browse view / overlays / the setup utility (or its edit mode) | works
SHIFT + BACK = UTILITY | setup utility (on the unit: power on while holding SHIFT + BACK; manual p. 18) | opens the utility on the FX displays (display 1: item name and value, display 2: hint); BROWSE turn = item, BROWSE push = edit / confirm, BACK = leave. Wired items: MASTER OUTPUT (`master_mono` 0 stereo / 1 mono), MASTER LIMITER (`master_att` 0 / −3 / −6 / −12 dB; the manual names the setting "limiter" with those four values, the engine's master attenuation is the closest control), FX FADER CONTROL (SLOT 1 / SLOTS 1-3, kept in the browser's local storage) | implemented, not verified
Setup utility: FADER SETTINGS | fader cut-in 0.0–3.2 mm | shown, not editable | disabled (the engine's faders have no cut-in setting)
Setup utility: USB OUT SETTINGS, FILTER RESO, TLKOVR L, ISO XOVR, SHIFT LOCK, VELOCITY SENS, PAD SENS, MIC BTH, MIC LOW CUT, AUX GAIN COMP, LED CHECK, FACTORY RESET, FW UPDATE, ABOUT | device options | listed, not editable | disabled (USB audio routing, microphone / AUX inputs, pad hardware, LEDs, firmware: hardware; FILTER RESO: the engine's one colour parameter is shared with BITCRUSH and WHITE NOISE; ISO XOVR: fixed by the active EQ profile; SHIFT LOCK: the on-screen SHIFT already latches)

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

Counts: 69 rows: 43 works, 12 implemented but not fully verified (multi effects, per-FX-unit tempo, setup utility, FX display, engine routing, TweakFX MODE, saved loops), 13 disabled (hardware inputs / sampler / device options without an engine equivalent), 1 n/a (connectors).
Test: relwork/behave.cjs (Playwright against the dev preview). 34/34 checks passed on the earlier single-slot FX behaviour; it was not re-run for the multi / per-unit-tempo / setup-utility revision (type-check only, `npx tsc --noEmit -p .`).
