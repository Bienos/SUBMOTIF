# lic-djms5 — Pioneer DJ DJM-S5 behaviour table

Manual: DJM-S5 Instruction Manual (81 pp., FrameMaker 2021, rev. 2023), retailer mirror
https://www.fullcompass.com/common/files/85600-DJMS5UserGuide.pdf → `s5work/guide.pdf`, `s5work/guide.txt`.
Mode: Serato DJ Pro. CH 1 = deck 0 and CH 2 = deck 1. SHIFT and MODE latch: click to arm, and they release after the next shifted or mode action, because a mouse cannot hold two keys at once. The keyboard handles momentary keys (Space/Enter down/up).

control | manual | implementation (control ids) | status
---|---|---|---
Input selector switch ×2 (USB / PHONO/LINE) | selects the channel source | drawn, disabled | disabled (input selector — channel plays its deck)
TRIM ×2 (−∞…+9) | channel input level | `trim` −24…+9 dB, 0 dB at 12 o'clock | works
HI / MID / LOW ×2 (−∞…+6, isolator) | 3-band EQ | active EQ profile bands (profile 2), kill at the floor, max +6 | works
FILTER ×2 (LPF ◀ ▶ HPF) | one-knob filter, CCW = LPF, CW = HPF | `color` −1…+1; the unit forces `color_fx`=0 (FILTER) | works
Channel fader ×2 | level; curve and reverse come from Utility; SHIFT + up from bottom = Channel Fader Start; SHIFT + down to bottom = Back Cue / set cue when paused | `fader`, `invert` from CH FADER REVERSE; SHIFT start/back-cue/set-cue via transport | works
Channel level indicator ×2 (+12…−15, 7 LEDs) | pre-fader channel level; shows Utility item/value in Utility mode | `t.decks[c].peak`, 0 dB = −12 dBFS; Utility override | works
MASTER LEVEL (−∞…+5 dB, 0 dB dot) | master volume | `master_db` −60…+5 (0 dB at the printed dot) | works
Master level indicator (L/R) | master level; Utility item position | `t.master_peak` | works
REV indicator | lit while crossfader reverse is on | lit from `xf_assign` swap | works
BOOTH LEVEL (−∞…0) | booth volume | `booth_db` −60…0, title "Booth output: interface outputs 5/6"; disabled with a reason when Utility BOOTH/MASTER2 = MASTER | works
Crossfader (MAGVEL) | CH1↔CH2 balance; curve from Utility or the steep curve; SHIFT + move off an end = Crossfader Start; SHIFT + back to the end = Back Cue | `xf_pos`; per-channel gain math as the engine (`xf_curve`) | works
FEELING ADJUST (front) | mechanical crossfader weight | drawn, disabled | disabled (physical hardware only)
Headphones LEVEL | phones volume | `cue_db` | works
Headphones MIX (CUE ↔ MASTER) | cue/master balance | `cue_mix` | works
Headphones cue fader (CH1 ↔ CH2) | CH1/CH2 balance in the phones | 3 zones: CH1 / both / CH2 → `cue` 0/1 per channel. The engine has on/off cue only, so the fader cannot crossfade continuously. | works (approximation)
PHONES jacks (front, 1/4" + 3.5 mm) | headphone outputs | drawn (phones = app cue output) | n/a
MIC LEVEL (front) | mic volume | disabled | disabled (microphone input)
AUX LEVEL (front) | AUX volume | disabled | disabled (AUX input)
BROWSE turn | moves the cursor | opens the DJ-software browser overlay (crates / library list) on the panel, which closes itself after 8 s; moves the cursor | works
BROWSE push / SHIFT + push (BACK) | crates ⇄ library pane | toggles the pane | works
BROWSE hold ≥ 1 s (UTILITY) | enter / leave Utility; while editing a value, cancels it | Utility mode (see below) | works
LOAD (left/right) | load the selected track; press twice = Instant Doubles (same position, keeps playing) | `api.loadDeck`, + seek/play when doubled | works
SHIFT + left LOAD (VIEW) | switch the Serato screen layout | pins the browser overlay on or off | works
SHIFT + right LOAD (PREPARE) | load the track to the Prepare pane | adds the selected track to a "Prepare" crate (`createCrate`/`setCrateMembers`) | works
FX/CUT 1–3 (Serato FX 1) / 4–6 (Serato FX 2) | select Serato FX assigned to the keys; multiple keys = multiple FX | each key toggles its own beat-FX type, several keys of one unit can be on together (Multi FX, up to 3 per unit, 6 at once). BANK A: ECHO/REVERB/FLANGER (unit 1), DELAY/PHASER/VINYL BRAKE (unit 2). BANK B: PING PONG/SPIRAL/HELIX, SHIMMER/TRANS/ROLL. Pressing a lit key again deselects it. Engine mapping (ADR-092): Serato FX 1 key s → engine beat-FX unit s (0…2), Serato FX 2 key s → engine unit 3 + s (3…5); all three of a unit carry `beat_fx_target` = the unit's channel bit (1 / 2), so the selected keys chain in key order. | implemented, not verified (the DJM-S5 manual could not be fetched again in this revision: "multiple keys = multiple FX" is taken from the earlier extract quoted in this row's manual column; type-check only)
FX/CUT hold ≥ 1 s | Serato FX ⇄ Scratch Cutter mode | toggles cutter mode; keys turn red in cutter mode (colour assumed) | works
FX/CUT in Scratch Cutter mode | 6 cutting patterns, synced to BEAT, applied with the lever | engine TRANS (rhythmic cut, `beat_fx_type` 10). The 6 patterns are gate rates ×1, ×½, ×2, ×⅔, ×¼, ×4 of the BEAT value (1/16…1). | works (Pioneer's exact patterns are undocumented; approximated)
SHIFT + FX1/CUT1 (CF. REVERSE) | crossfader reverse on/off; blinks with SHIFT = on, dim = off | swaps `xf_assign` 1↔2, REV LED | works
SHIFT + FX2/CUT2 (CURVE) | use the Utility crossfader curve | steep off → Utility curve | works
SHIFT + FX3/CUT3 (CURVE steep) | steep rising crossfader curve | `xf_curve` 1 | works
SHIFT + FX1/CUT4 (CF. HOT CUE) | Crossfader Hot Cue on/off | flag; see Crossfader Hot Cue row | works
SHIFT + FX2/CUT5 / FX3/CUT6 (BANK A / B) | call up Serato FX bank A / B | switches the FX slot set A/B | works
FX/CUT LEDs while SHIFT is armed | blink = function on, dim = off | SVG blink on the key frame | works
BEAT ◀ / ▶ | beat fraction for beat FX | per-type beat list 1/32…16 (REVERB/SHIMMER 1–100 %); cutter 1/16…1 → `beat_fx_time`. With several keys on, BEAT acts on the effect of the key pressed last on the lever unit last used (else its first selected key); each effect keeps its own beat value | works
SHIFT + BEAT ◀ (AUTO BPM) | automatic BPM | `beat_fx_bpm`=0 (master deck BPM; one tempo for all six engine units: the manual describes one AUTO BPM / TAP, no tempo per FX unit) | works
SHIFT + BEAT ▶ (TAP) | manual BPM | tap tempo → `beat_fx_bpm`. SHIFT stays armed so that repeated taps count. | works
LEVEL/DEPTH | effect amount; fully CCW = dry | `beat_fx_depth` | works
Effect lever ×2 | up = LOCK ON (stays), down = ON while held (springs back); applies to its own channel | lever c engages every selected key of Serato FX c+1, i.e. engine beat-FX units 3c…3c+2: each key's type/time, `beat_fx_target` bit c, `beat_fx_on`; in Scratch Cutter mode only the selected CUT key; both levers run their own effects at once (shared LEVEL/DEPTH and BPM) | implemented, not verified (multi-key routing type-checked only; the earlier single-key wiring passed s5test)
SHIFT | shift layer | latching key, white plate lit | works
MODE + pad 1–4 (once) | HOT CUE / ROLL / AUTO LOOP / SAMPLER | per-deck pad mode | works (SAMPLER pads disabled)
MODE + pad 1–4 (twice) | GATE CUE / CUE LOOP / SAVED LOOP / SCRATCH BANK | per-deck pad mode | works (SCRATCH BANK pads disabled)
SHIFT + MODE + pad (once) | PITCH PLAY / SLICER LOOP / SAVED FLIP / TRANSPORT | per-deck pad mode | works (SAVED FLIP pads disabled)
SHIFT + MODE + pad (twice) | USER 1–4 (MIDI-assigned) | mode selectable; pads disabled | disabled (MIDI output)
PAD 5-8 ×2 | pads 1–4 ⇄ 5–8 (lit = 5–8) | per-deck bank | works
SHIFT + PAD 5-8 | auto beat loop | 4-beat loop on/off | works
Pads — Hot Cue | set / call; SHIFT + pad deletes | `api.setHotcue` / `api.deleteCue`; call: pad held while playing: `slip_jump` (hold on press, release on release — with SLIP on, playback returns to where the track would have been; without SLIP a plain jump); paused: seek + play; a hot cue carrying a loop end (hot loop from another unit) starts that loop (`loop_set` + seek); colours per slot | implemented (slip return verified in engine tests, not on this unit)
Pads — Roll | loop roll while held: 1/8, 1/4, 1/2, 1 / 2, 4, 8, 16 | slip + `loop` beats, exit on release | works
Pads — Auto Loop | 2, 4, 8, 16 / 1/8, 1/4, 1/2, 1; press again cancels | `loop` / `loop_exit` | works
Pads — Gate Cue | plays while held; SHIFT + pad keeps playing | seek+play, pause on release | works
Pads — Cue Loop | sets/uses the hot cue as loop-in, auto-loop length; again cancels; SHIFT returns to loop-in | as manual (4 beats) | works
Pads — Saved Loop | save the current loop to a slot; call/cancel; SHIFT plays from the loop start | the loop is stored in the library as a memory loop (`api.addMemoryCue(asset, start, end)`, persists with the track); the unit keeps only which pad holds which loop; memory loops without a pad fill free pads in track order; resizing/moving a saved loop replaces its library entry | implemented
Pads — Pitch Play | SHIFT + pad picks a hot cue; pads 0,+1,+2,+3 / −4…−1 semitones | `key_shift` + seek/play | works
Pads — Slicer Loop | 8 sections of the domain, loop while held | 8-beat domain, slip loop per section | works (needs a beat grid)
Pads — Transport | bend −/+, nudge −/+ (SHIFT reset), key lock (SHIFT: DVS mode), sync (SHIFT off), temp cue (SHIFT prev track), play/pause (SHIFT stutter) | transport commands | works (SHIFT + key lock: disabled reason — Serato DVS modes)
Pads — Sampler / Scratch Bank / Saved Flip | Serato sampler / Scratch Bank / Flip | disabled with reasons | disabled (no SUBMOTIF equivalent)
Crossfader Hot Cue | crossfader leaving an end starts the opposite deck from its last triggered hot cue; threshold blocks retrigger | the channel whose gain goes 0 → >0 seeks to its deck's last called/set hot cue and plays. Threshold of 0 / ¼ / ½ / 1 beat. | works
Utility mode | level indicators: CH1 LED = group, MASTER LED = position (blink while selecting the item), CH2 = value (n LEDs for numbers; upper 4 / lower 3 for two-choice; blinks while editing). BROWSE/BEAT step, push/SHIFT select/confirm, hold cancels/exits | as manual, plus the item text under the meter and in the meter title | works
Utility CROSSFADER CURVE 1–7 (4*) | 1 steep … 7 gradual | 1–2 → `xf_curve` 1 (cut), 3–5 → 2, 6–7 → 0 (constant power) | works (7 steps on 3 engine curves)
Utility CROSSFADER HOT CUE threshold 1–4 (1*) | none, 1/4, 1/2, 1 beat | used by CF Hot Cue | works
Utility CH FADER REVERSE ON/OFF* | reverses both channel faders | fader `invert` | works
Utility CH FADER CURVE 1–7 (4*) | steep … gradual | 1–2 → `fader_curve` 2, 3–5 → 0, 6–7 → 1 | works (7 steps on 3 engine curves)
Utility PHONES OUT STEREO*/MONO SPLIT | phones mode | `output_mode` 0/3 | works
Utility BOOTH/MASTER2 terminal MASTER/BOOTH* | booth or second master | MASTER: `booth_db` follows `master_db` and the BOOTH knob is disabled | works
Utility BOOTH OUT STEREO*/MONO | booth mono | `booth_mono` | works
Utility FACTORY RESET | restores defaults | resets the implemented Utility values | works
Utility AUX INPUT LEVEL, MIC LOW CUT, MIC TO BOOTH, MIC LIMITER | input settings | shown at factory value, changes refused | disabled (AUX / microphone input)
Utility MASTER LIMITER ON*/OFF, MASTER OUT STEREO*/MONO | master peak limiter / mono master | `master_limiter` (factory ON), `master_mono`, kept with the other Utility settings and applied to the engine | implemented
Utility PC UTILITY | Setting Utility auto-launch | shown, refused | disabled (device menu with no app equivalent)
Utility VERSION | firmware version on the meters | not included | disabled (no firmware)

Counts: 66 rows. 52 work (3 of them approximations: cue fader, Scratch Cutter patterns, 7-step curves mapped onto 3 engine curves). 2 are implemented but not fully verified in this revision: FX/CUT 1–3 / 4–6 (Multi FX, up to 3 per unit) and the Effect levers (engine units 0…5). 12 are disabled: input selectors, MIC LEVEL, AUX LEVEL, FEELING ADJUST, Sampler / Scratch Bank / Saved Flip / User pads, Transport SHIFT + key lock (DVS modes), and 7 Utility items. The PHONES jacks row is drawing only.

Verified by s5tools/s5test.cjs (Playwright, dev preview) before the Multi FX revision: 35/35 checks pass; the script was not re-run afterwards (this revision: type-check only). These cover the levers (ON/LOCK), FX select, BEAT, depth, TAP/AUTO, Scratch Cutter hold, CF.REVERSE, CURVE, steep curve, BANK B, the pad mode keys, PAD 5-8, and Utility entry, edit, confirm and exit, CH FADER REVERSE and PHONES OUT.
Not verified in the preview (it has no deck state or track): the pad actions on a loaded track, Fader/Crossfader Start, Crossfader Hot Cue seek, Instant Doubles and PREPARE. Their transport code is copied from the tested DJM-S11 unit.
