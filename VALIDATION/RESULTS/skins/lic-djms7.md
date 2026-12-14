# DJM-S7 (lic-djms7) — control behaviour table
Source: Pioneer DJ DJM-S7 *Mode d'emploi* (official operating instructions, French edition, 111 pp.), downloaded with plain curl from
https://la-bs.com/objetsmultimedia/56911/FR/DJM-S7_PIONEER-DJ_me.pdf. Couldn't get an English copy: pioneerdj.com/docs.pioneerdj.com and fullcompass
returned 403, and the rent.djcenter.ee mirror didn't connect. Serato DJ Pro mode is the one implemented, and the Loop MIDI defaults are the manual's Serato table.
Unit file: apps/desktop/src/components/licensed/units/DjmS7Unit.tsx. Deck mapping: CH 1 = deck 0, CH 2 = deck 1. SHIFT latches (lit) until the next shifted action. "Hold" means pointer-down or Space/Enter held.

control | manual | implementation (ids) | status
---|---|---|---
Input selector ×2 (USB A / LINE / PHONO / USB B) | selects the channel source | drawn | disabled (input selector: each channel plays its deck)
BROWSE ×2 | turn: moves the cursor; press: crates pane → library pane | turning shows the library on the OLED (crate, track, BPM/key) for 6 s and moves the cursor; press enters the library pane; lists come from api.listCrates and api.listTracks | works
BROWSE while an FX SELECT key is held | changes the effect assigned to that key | cycles through the engine's beat FX (ECHO, SPIRAL, HELIX, DELAY, REVERB, VINYL BRAKE, FLANGER, PHASER, TRANS, ROLL); saved in local storage; the OLED shows the new name | works (the S7 effects not in the engine can't be assigned: DUCKING ECHO, ECHO OUT, BACK SPIN, ONE-SHOT SPIN/BRAKE, HP/LP FILTER, KILL, FADER PITCH, FADER SYNTH)
BACK ×2 (VIEW) | crates ⇄ library pane; SHIFT+BACK switches the Serato screen layout | toggles the pane; SHIFT+BACK only clears SHIFT | works (VIEW: there's no software screen layout)
LOAD ×2 (PREPARE) | loads the selected track; press twice = Instant Doubles (same position if playing); SHIFT+LOAD = Prepare pane | api.loadDeck. A second press within 0.7 s loads the other deck's track, seeks to its position and plays if it's playing. SHIFT shows a notice | works (PREPARE: no Prepare pane)
AUTO LOOP ×2 (ACTIVE lit while a loop runs) | loop of the set beats; SHIFT = loop on/off | transport loop {beats} / loop_exit; with SHIFT: reloop / loop_exit | works
1/2X / 2X ×2 (IN / OUT) | halve/double the loop; SHIFT = loop in / loop out; in Saved Loop mode SHIFT moves the loop | loop_set resize, otherwise the auto-loop length (1/32…32); loop in/out via loop_set; move via beat_jump | works
TRIM ×2 | −∞…+9 | trim (−24…+12 dB, 0 dB at 12 o'clock) | works
HI / MID / LOW ×2 | −∞…+6 dB (ISO) | eq_hi / eq_lomid / eq_lo of the active profile (the Booth uses profile 2, alt 1) | works
FILTER ×2 | the effect from the FX BANK "FILTER" setting: FILTER, DUB ECHO, NOISE, PITCH, WIDE FILTER | color per channel; color_fx comes from the Utility item FILTER TYPE (FILTER 0, DUB ECHO 5, NOISE 2) and is stored in the FX banks | works (PITCH and WIDE FILTER aren't in the colour-FX engine)
MASTER LEVEL | master volume −∞…+5 dB | master_db (−60…+5, 0 dB at the printed dot) | works
BOOTH LEVEL | booth monitor volume | booth_db (−60…0). Title: "Booth output: interface outputs 5/6" | works
PANEL/UTILITY (WAKE UP) | short press: software panel / wake from standby; hold > 1 s: Utility menu | short press shows or hides the library panel on the OLED (lit red); hold 1 s opens the Utility menu; in the menu, PANEL goes back or closes | works (no standby, so WAKE UP has nothing to do)
SHIFT | second functions; in the Utility menu: enter / confirm | latching SHIFT; in the menu it enters the item or confirms the value | works
FX SELECT ×6 (ECHO, BACK SPIN, FLANGER, REVERB, VINYL BRAKE, PHASER) | select the effect; SHIFT+key changes mode: Beat FX (blue), Software FX (light blue), Loop MIDI 1 (green), Loop MIDI 2 (yellow), load Bank A (red), load Bank B (pink); with SHIFT held the keys light in their mode colour | Beat FX mode: one key selected (press again deselects) → beat_fx_type. SHIFT+ECHO/BACK SPIN/FLANGER/REVERB sets the mode; SHIFT+VINYL BRAKE/PHASER loads bank A/B. Keys and lever LEDs follow the mode colours | works; the BACK SPIN key is refused until it's reassigned (BACK SPIN isn't in the engine)
Software FX mode (SHIFT+BACK SPIN) | the keys select DJ-software FX | the mode is selectable; key presses notify | disabled (software FX units of a DJ application)
Loop MIDI 1 / 2 (SHIFT+FLANGER / SHIFT+REVERB) | keys pick Loop MIDI functions (several allowed); the lever triggers them repeatedly at the BEAT interval. Serato defaults: LM1 ECHO/BACK SPIN/FLANGER = sampler slots 1–3, REVERB/VINYL BRAKE/PHASER = hot cues 1/2/3. LM2 ECHO = key up, BACK SPIN = key down (SHIFT+lever: key reset), FLANGER = censor, REVERB = hot cue 1, VINYL BRAKE = sampler slot 1, PHASER = deck mute | hot cue: seek (+ play) every BEAT interval. Key: key_shift ±1 every interval (SHIFT: 0). Censor: slip + reverse while the lever is on. Mute: channel fader 0 while on, then restored. The interval is BEAT × 60/BPM | works; sampler-slot keys disabled (no sample player). Mute moves the on-screen fader cap while it's active
FX Bank A/B | the Setting Utility saves the FILTER + FX SELECT assignment to a bank; SHIFT+VINYL BRAKE/PHASER loads it | banks are kept in local storage; saved through the Utility item SAVE FX BANK; loading restores the assignment and the FILTER type | works
FX Trigger mode (pads apply beat FX when the input is LINE/PHONO) | needs the LINE/PHONO input selector | — | disabled (input selector)
BEAT ◀ / ▶ (◀PARAMETER / PARAMETER▶) | beat fraction (type-specific: 1/32–16, 1/16–64, REVERB 1–100 %); TAP held: BPM ±1; TAP+SHIFT held: ±0.1; SHIFT: sub parameter (1–9); in the Utility menu: item/value | beat_fx_time; in Loop MIDI modes the beat interval (1/32…64); beat_fx_bpm ± while TAP is held; menu navigation | works; SHIFT + ◀▶ sub parameter (1–9, kept per effect with the unit settings): TRANS duty → `beat_fx_param` = (n − 1)/8, OLED shows “SUB n (duty)” — implemented; other effects' sub parameters (ECHO/REVERB HPF cut-off, DELAY swing, SPIRAL/HELIX speed, VINYL BRAKE brake speed, FLANGER/PHASER depth, ROLL mute amount) refused with the reason (no engine equivalent)
TAP (AUTO BPM) | tap the BPM; SHIFT+TAP = automatic BPM | beat_fx_bpm from tap intervals; SHIFT: 0 (AUTO from the master deck) | works
LEVEL/DEPTH | effect balance/level; fully CCW = original sound | beat_fx_depth 0…1 | works
FX lever ×2 | up = LOCK ON (latched); down = ON (momentary, springs back); applies to its channel | Beat FX: beat_fx_on + beat_fx_target bit of the channel (both levers → both bits). Loop MIDI: runs the functions on that deck. The LED shows the mode colour, bright while it's applying | works
Effect display (OLED) | FX name, AUTO/TAP + BPM, beat value, sub parameter box; Utility pages | FX name or Loop MIDI functions, AUTO/TAP + BPM (master deck BPM×rate, or the tap value), beat or %, a mode box (– / S / M1 / M2). Also shows brief messages (bank, load, assignment), the library browse and the Utility menu. LED BRIGHTNESS dims it | works
PARAMETER 1 ◀ ▶ ×2 (PARAMETER 2 = SHIFT) | depends on the pad mode (roll range, pitch range, slicer quantize/domain, loop length/move, sampler bank) | see the pad modes below; sampler bank notifies | works (sampler bank: no sample player)
HOT CUE mode | the pad sets/calls hot cues 1–8; SHIFT+pad deletes | api.setHotcue, api.deleteCue; call: pad held while playing: `slip_jump` (hold on press, release on release — with SLIP on, playback returns to where the track would have been; without SLIP a plain jump); paused: seek + play; a hot cue carrying a loop end (hot loop from another unit) starts that loop (`loop_set` + seek); pads lit in hot-cue colours | implemented (slip return verified in engine tests, not on this unit)
ROLL mode | hold a pad: loop roll; ranges 1/32–4 … 1/4–32 via PARAMETER; 1/2X/2X change the roll; on release playback continues where it would have been | slip on + loop {beats}; on release loop_exit + slip off | works
SAVED LOOP mode | a pad during a loop saves it; pressing again cancels; SHIFT+pad plays from the loop start; PARAMETER resizes; SHIFT+1/2X/2X moves the loop | the loop is stored in the library as a memory loop (`api.addMemoryCue(asset, start, end)`, persists with the track); the unit keeps only which pad holds which loop; memory loops without a pad fill free pads in track order; resizing/moving a saved loop replaces its library entry; loop_set / loop_exit / beat_jump | implemented
SAMPLER mode / SAMPLER VOLUME | DJ-software sampler | — | disabled (no sample player)
PITCH PLAY (SHIFT+HOT CUE) | SHIFT+pad picks the hot cue; pad plays it at the pad's pitch; up/middle/down ranges; SHIFT+PARAMETER ±1 semitone | key_shift on the deck + seek to the hot cue | works
SLICER LOOP (SHIFT+ROLL) | 2–64 beat domain in 8 sections; PARAMETER quantize 1/8–1; hold a pad to loop its section | needs a beat grid; loop_set + slip | works
SAVED FLIP (SHIFT+SAVED LOOP), SCRATCH BANK (SHIFT+SAMPLER) | Serato Flip / Scratch Bank | — | disabled (no app equivalent)
GATE CUE (HOT CUE twice) | plays while held, cuts on release; SHIFT+pad keeps playing | seek+play on press, pause on release; with SHIFT it doesn't pause | works
CUE LOOP (ROLL twice) | pad sets/uses a hot cue as loop-in, auto-loop length; again cancels; PARAMETER or 1/2X/2X resize; SHIFT+pad returns to the loop-in | as described | works
AUTO LOOP (SAVED LOOP twice) | pad = loop of the pad's beats; again cancels; PARAMETER resizes; SHIFT+PARAMETER moves | loop / loop_set / beat_jump | works
TRANSPORT (SAMPLER twice) | 1/2 pitch bend, 3/4 nudge (SHIFT reset), 5 key lock (SHIFT: DVS mode), 6 sync (SHIFT off), 7 temp cue (SHIFT previous track), 8 play/stop (SHIFT stutter) | nudge, rate, keylock, sync, cue_down/up (cue point sampler), previous track from api.listTracks, play/pause | works (SHIFT+5 DVS mode: no DVS)
User modes 1–4 (SHIFT + mode key twice) | pads MIDI-mapped in the DJ software | notifies | disabled (MIDI-mapped DJ-software functions)
Combo pads (hold one mode key + press another) | first mode on the top row, second on the bottom row | as described | works
Channel fader ×2 | volume following the CH CURVE; SHIFT + move from the bottom = fader start; back down with SHIFT = back cue (paused: sets the cue) | fader; fader start when FADER START is ON (Utility, PC setting; default OFF per the manual) | works
Crossfader (MAGVEL) | balance following CURVE; SHIFT + move off an end = crossfader start / back cue | xf_pos, same gating as the fader start | works
Level meters CH1 / MASTER L-R / CH2, CLIP | pre-fader channel level; master level; CLIP blinks on overload | telemetry decks[].peak and master_peak; CLIP blinks at ≥ 0 dBFS | works
Headphones LEVEL / MIXING / cue fader (CH1–CH2) | phones volume; cue↔master balance; CH1/CH2 cue balance | cue_db; cue_mix; cue on/off for CH1/CH2 (left = CH1 only, centre = both, right = CH2 only) | works (the engine cue bus is on/off per channel, so the cue fader has 3 zones)
MIC switch (OFF/ON/TALK OVER), MIC indicator, MIC LEVEL, TONE | microphone | drawn | disabled (microphone input)
BLUETOOTH PAIRING, Bluetooth indicator, BT LEVEL | Bluetooth input | drawn | disabled (Bluetooth input)
AUX LEVEL | AUX input | drawn | disabled (AUX input)
FEELING ADJUST | crossfader tension | drawn | disabled (mechanical, physical hardware only)
Crossfader REVERSE | swaps the crossfader direction | swaps xf_assign 1↔2 on CH1/CH2 | works
Crossfader CURVE | gradual … sharp curve | xf_curve: left smooth (0), middle constant (2), right sharp (1) | works (3 positions in the engine instead of a continuous curve)
CH1 / CH2 CURVE | slow / linear / fast-start fader curve | fader_curve: left slow (1), centre linear (0), right fast (2) | works (the engine has one global curve, so both knobs show the same value)
CH1 / CH2 REVERSE | reverses the channel fader direction | inverts the on-screen fader (stored) | works
PHONES jacks (1/4", 3.5 mm) | outputs | drawn | not a control
Utility: BLUETOOTH INPUT, BT LINK TONE, AUX INPUT LEVEL, MIC TALKOVER, TALKOVER LEVEL, MIC LOW CUT, MIC TO BOOTH | input settings | shown as N/A | disabled (mic / AUX / Bluetooth inputs)
Utility: MASTER ATT., MASTER LIMITER, MASTER OUT, BOOTH ATT., AUTO STANDBY, PC UTILITY | output-stage / power / PC settings | shown as N/A | disabled (device menu items with no app equivalent)
Utility: BOOTH OUT (STEREO/MONO) | booth mono/stereo | booth_mono | works
Utility: LED BRIGHTNESS 1/2/3 | button, pad and OLED brightness | dims the pad glow, the meters and the OLED | works
Utility: FACTORY RESET | restores the factory settings | resets the banks, assignment, FADER START, LED brightness, booth mono and fader-reverse | works
PC Setting Utility items in the menu: FADER START, FILTER TYPE, SAVE FX BANK | PREFERENCE "Fader Start options" and FX BANK tab (FILTER, SAVE) | marked "PC UTILITY SETTING" on the OLED | works (added to the device menu because SUBMOTIF is the host application)
