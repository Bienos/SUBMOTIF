# DJM-S11 (lic-djms11) — control behaviour table
Source: Pioneer DJ DJM-S11 Operating Instructions (fullcompass.com/common/files/86554-DJMS11UserGuide.pdf, 126 pp.), Serato DJ Pro mode.
Unit file: apps/desktop/src/components/licensed/units/DjmS11Unit.tsx. Deck mapping: CH 1 = deck 0, CH 2 = deck 1.

control | manual | implementation (ids) | status
---|---|---|---
Input selector (USB A / LINE / PHONO / USB B) ×2 | selects input source | — | disabled (input selector: each channel plays its deck)
BROWSE knob ×2 | turn: shows browse screen, moves cursor; press: crates pane → library pane | turn/drag/wheel/arrows move the cursor (opens BROWSE page on the touch screen), click/Enter = press; lists from api.listCrates / api.listTracks | works
BACK ×2 | moves cursor between crates pane and library pane; SHIFT+BACK: Serato screen layout | toggles pane; SHIFT+BACK has no app screen layout → ignored | works (SHIFT layer n/a)
LOAD ×2 | loads selected track; press twice = Instant Doubles (same position if playing); SHIFT+LOAD = Prepare pane | api.loadDeck(deck, selected); 2nd press within 0.7 s loads the other deck's track and seeks to its position (+play if it plays); SHIFT+LOAD → no Prepare pane in the app (notifies) | works
AUTO LOOP ×2 (lit = loop active) | loop of the set beats; SHIFT = loop on/off | transport loop {beats} / loop_exit; SHIFT: reloop / loop_exit | works
1/2X / 2X ×2 | halve/double loop (or auto-loop size); SHIFT+1/2X loop in, SHIFT+2X loop out; in Saved Loop mode SHIFT moves the loop; during roll changes roll beats | loop_set resize / auto-beat value (1/32…32); loop in/out via loop_set; move via beat_jump | works
TRIM | input level −∞…+9 | trim (−24…+12 dB, 0 dB at 12 o'clock) | works
HI / MID / LOW | −∞…+6 (ISO) / −26…+6 (EQ) | eq_hi / eq_lomid / eq_lo of the active profile (EQ 2, ISO 1) | works
FILTER knob | effect selected in FX SETTING: FILTER / DUB ECHO / NOISE / PITCH / WIDE FILTER | color per channel; color_fx chosen on the FX SETTING page (FILTER 0, DUB ECHO 5, NOISE 2, PITCH 7, WIDE FILTER 8), sub parameter = color_res (PITCH: none — the knob sets the pitch, ±1 octave) | implemented
BEAT FX SELECT ×6 (ECHO, BACK SPIN, FLANGER, REVERB, VINYL BRAKE, PHASER) | select a Beat FX; assignment customisable (FX SETTING) | beat_fx_type; press again deselects; slot assignment editable on FX SETTING page (engine types ECHO, DUCKING ECHO 18, ECHO OUT 19, DELAY, SPIRAL, HELIX, REVERB, VINYL BRAKE, FLANGER, PHASER, HP FILTER 22, LP FILTER 23, TRANS, ROLL, BACK SPIN 25; beat ranges per the manual: VINYL BRAKE / BACK SPIN / FLANGER / PHASER / HP / LP FILTER 1/16–64) | implemented (type-checked; not assignable — no engine type: ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH, FADER SYNTH)
FX SETTING › beat FX sub parameter (1–9) | per effect: ECHO/REVERB HPF cut-off, DELAY swing, SPIRAL/HELIX speed, VINYL BRAKE brake speed, FLANGER/PHASER depth, TRANS duty, ROLL mute amount | slider on the FX SETTING page for the selected BEAT FX (kept per effect in local storage), value (n − 1)/8 to: ECHO/REVERB → `beat_fx_hpf` (1 = off … 9 = 8 kHz), DELAY → `beat_fx_swing`, SPIRAL / HELIX (each repeat faster/slower) / VINYL BRAKE / BACK SPIN → `beat_fx_rate` (5 = ×1, 1 = ×¼, 9 = ×4), DUCKING ECHO / ECHO OUT → `beat_fx_hpf`, FLANGER/PHASER → `beat_fx_mod_depth`, ROLL → `beat_fx_mute`, TRANS → `beat_fx_param`; the other sub controls are sent at their defaults. Starting values = engine defaults (HPF/swing/mute 1, speed 5, depth 9, duty 5) — the manual's factory values are not in this table | implemented (type-checked); HP/LP FILTER fine-fluctuation cycle disabled (not in the engine)
BEAT ◀ / ▶ | beat fraction (type-specific range; REVERB 1–100 %); TAP held: BPM ±1, TAP+SHIFT held: ±0.1; SHIFT: FX bank | beat_fx_time; beat_fx_bpm ± while TAP is held; SHIFT: FX banks are unit presets → notify | works (FX bank: device setting n/a)
TAP | tap BPM; SHIFT+TAP = AUTO BPM | beat_fx_bpm from tap intervals; SHIFT → 0 (AUTO from master deck) | works
LEVEL/DEPTH | effect level/depth | beat_fx_depth | works
FX paddle ×2 | up LOCK ON (latched), down ON (momentary), applies to its channel | beat_fx_on + beat_fx_target bit of that channel (both paddles → both bits); lever drawn in position, LED lit while applying | works
SOFTWARE FX SELECT ×6 | DJ-software FX units (FX1/FX2 slots) | — | disabled (software FX units of a DJ application — the DJ software's own effects are not in SUBMOTIF; the S11 has one Beat FX unit, so no second engine FX unit is used)
SHIFT | second functions | latching SHIFT (lit), cleared by the next shifted action | works
PARAMETER ◀ / ▶ ×2 | mode-dependent (roll range, pitch range, slicer quantize, loop length…); SHIFT = PARAMETER 2 | see pad modes | works
HOT CUE mode | pad sets/calls hot cue 1–8, SHIFT+pad deletes | api.setHotcue / api.deleteCue; call: pad held while playing: `slip_jump` (hold on press, release on release — with SLIP on, playback returns to where the track would have been; without SLIP a plain jump); paused: seek + play; a hot cue carrying a loop end (hot loop from another unit) starts that loop (`loop_set` + seek); pads lit in hot-cue colours when set | implemented (slip return verified in engine tests, not on this unit)
ROLL mode | hold pad: loop roll, ranges 1/32–4, 1/16–8, 1/8–16, 1/4–32 via PARAMETER; release continues where it would be | slip on + loop {beats}; release loop_exit + slip off; 1/2X/2X during roll resize | works
SAVED LOOP mode | pad during loop saves it to slot; SHIFT+pad plays from loop start; pad again cancels; PARAMETER resizes; SHIFT+1/2X/2X moves | the loop is stored in the library as a memory loop (`api.addMemoryCue(asset, start, end)`, persists with the track); the unit keeps only which pad holds which loop; memory loops without a pad fill free pads in track order; resizing/moving a saved loop replaces its library entry; loop_set / loop_exit / beat_jump | implemented
SAMPLER mode / SAMPLER VOLUME | DJ-software sampler slots | — | disabled (SUBMOTIF has no sample player)
PITCH PLAY (SHIFT+HOT CUE) | SHIFT+pad selects hot cue; pad plays it at the pad's pitch; ranges up/middle/down; SHIFT+PARAMETER ±1 semitone | key_shift on the deck + seek to the selected hot cue | works
SLICER LOOP (SHIFT+ROLL) | domain 2–64 beats (SHIFT+PARAMETER) split into 8; PARAMETER quantize 1/8–1; hold pad loops section; domain loops | needs beat grid; domain = loop_set; pad = slip + loop_set(section); release returns | works (needs a beat grid, as on the unit)
SAVED FLIP (SHIFT+SAVED LOOP) | Serato Flip slots | — | disabled (Serato Flip recordings, no app equivalent)
SCRATCH BANK (SHIFT+SAMPLER) | Serato Scratch Bank | — | disabled (Serato Scratch Bank, no app equivalent)
GATE CUE (HOT CUE ×2) | hold pad plays hot cue, release mutes | seek+play while held, pause on release | works
CUE LOOP (ROLL ×2) | pad sets/uses hot cue as loop-in, auto-loop length; PARAMETER/1/2X/2X resize; pad again cancels; SHIFT+pad returns to loop-in | api.setHotcue + loop {beats} / loop_exit | works
AUTO LOOP mode (SAVED LOOP ×2) | pad = loop of pad's beats; again cancels; PARAMETER resize / SHIFT+PARAMETER move | loop {beats} / loop_exit / loop_set / beat_jump | works
TRANSPORT (SAMPLER ×2) | 1/2 bend, 3/4 nudge (SHIFT reset), 5 key lock, 6 sync (SHIFT off), 7 temp cue / previous track, 8 play/stop (SHIFT stutter) | nudge, rate, keylock, sync, cue_down/cue_up, play/pause, loadDeck(previous in library order) | works (SHIFT+5 DVS mode n/a)
User modes (SHIFT + mode ×2) | MIDI-assignable pads | — | n/a (MIDI output)
Combo pad mode | hold one mode key, press another: top/bottom rows | implemented with held mode keys | works
Performance pads ×16 | per mode | see modes | works / disabled per mode
SMOOTH ECHO ON (lit) | echo when the trigger happens (CROSSFADER, CH FADER, HOT CUE, GATE CUE, SILENT CUE, LOAD); BEATS, LEVEL | beat FX ECHO on the channel(s) for 4× BEATS when the trigger fires; settings on FX SETTING page | works (SILENT CUE n/a: Serato feature; beat FX paddles take priority)
Channel fader ×2 | volume per CH CURVE; SHIFT+up from bottom = fader start, SHIFT+down = back cue / set cue | fader; fader start via transport | works
Channel level meters, master meters, CLIP | | decks[c].peak, master_peak | works
Crossfader | balance; SHIFT = crossfader start | xf_pos; start/back cue via transport | works
MASTER LEVEL | | master_db | works
BOOTH LEVEL | booth output | booth_db (interface outputs 5/6) | works
Headphones LEVEL / MIXING | | cue_db / cue_mix | works
Headphones cue fader | CH1↔CH2 balance | cue per channel (CH 1 / both / CH 2) | works (3 zones; app cue is on/off per channel)
Touch screen: waveform page | BPM, loop beats, KEY LOCK / SYNC keys, waveforms, effect display / MENU | status from telemetry; KEY/SYNC touch keys work (SHIFT+SYNC = off); position bars instead of waveforms | works
Touch screen: BROWSE page | deck info, sort (SONG/ARTIST/BPM/KEY/TRACK), list, swipe left/right loads deck 1/2 | api.listTracks / listCrates / loadDeck | works
Touch screen: TOUCH FX | CH1/CH2 + X/Y pad for the selected effect | beat value (X) and depth (Y) while touched | works
Touch screen: FX SETTING | FILTER effect, beat FX assignment, Smooth Echo settings | see above | works
Touch screen: UTILITY / TOUCH MIDI / DECK 3 / DECK 4 | settings / MIDI / decks 3-4 | — | disabled (unit settings; MIDI output; decks beyond this 2-channel mixer)
Front: MIC section (ON, TALK OVER, LEVEL, EQ HI/LOW, ECHO), AUX LEVEL | | — | disabled (microphone / AUX input)
Front: FEELING ADJUST | crossfader weight | — | disabled (mechanical, physical hardware)
Front: crossfader REVERSE | hamster | swaps xf_assign 1↔2 | works
Front: crossfader CURVE | curve | xf_curve (3 detents) | works
Front: CH 1/2 CURVE | channel fader curve | fader_curve (one engine curve: knobs linked) | works
Front: CH REVERSE ×2 | fader direction | on-screen fader inverted | works
