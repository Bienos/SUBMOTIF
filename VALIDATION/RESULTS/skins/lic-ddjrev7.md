# lic-ddjrev7 — DDJ-REV7 behaviour table

Source: DDJ-REV7 Instruction Manual (Serato DJ Pro), 118 pp., FrameMaker 2019, rev. 2024-09 —
https://leisuretec.co.uk/cdn/shop/files/DDJ-REV7_User_Manual.pdf (pioneerdj.com hardware diagrams answered 403 to plain curl, so not used).
File: apps/desktop/src/components/licensed/units/DdjRev7Unit.tsx. Booth: 2 decks; deck 1 = left deck = CH 1, deck 2 = right deck = CH 2.
Beat FX update (ADR-092, 14 Dec 2026): the 20 Beat FX of the manual's list are all engine effects now; DUCK DOWN is an engine effect (type 41) and no longer rendered with the deck transport. The new wiring is *implemented, not fully verified*: type-checked only (`npx tsc --noEmit -p .`); no audio listened to, no real-app run and no re-run of the old preview test for these rows. The manual lists no BACK SPIN, VINYL BRAKE, KILL or FADER PITCH, so those are not offered on this unit (the keys printed SPIN and BRAKE are the manual's ONE-SHOT SPIN and ONE-SHOT BRAKE).
SHIFT is the single mixer SHIFT key (latched for the next control, or hold the keyboard Shift key while clicking).
Format: control | manual | implementation (ids) | status

## Deck section (×2, identical)
TEMPO slider (horizontal, − left / + right) | playback speed within the range | transport `rate` (1 + %/100), centre detent | works
TEMPO RANGE | ±8 → ±16 → ±50 % cycle | local range, fader re-scaled; fixed ±8 % in Instant Scratch | works
RESET (green LED) | original speed regardless of slider | rate 1 while lit, press again returns to the slider value; LED lit at 0 % | works
KEY LOCK (red) | key lock on/off, lit when on | transport `keylock` | works (off/blocked in Instant Scratch)
SYNC (white ring) / SHIFT: OFF | beat sync on; SHIFT+SYNC = sync off | transport `sync` on / off; lit when synced | works
Rotary selector (turn / press) | move cursor library/crates; press = move between panes | crates ("All tracks" + crates from `api.listCrates`) / track list (`api.listTracks`), list shown on that deck's On Jog Display for 5 s; also: settings navigation; hold FX SELECT + turn = reassign effect | works
BACK / hold = UTILITY / SHIFT = VIEW | move between panes; hold = settings screen; SHIFT switches layout | pane toggle; hold 1 s opens the Utility list on the jog display; SHIFT+BACK opens the Library (`go("library")`) | works
LOAD / ••INST. DOUBLES / SHIFT = PREPARE | load selected track; press twice = Instant Doubles; SHIFT = Prepare | `api.loadDeck`; double press copies the other deck's track + position (+play); SHIFT toggles the track in a "Prepare" crate | works
AUTO LOOP (amber) / SHIFT = ACTIVE | auto loop of N beats; SHIFT = loop on/off | `loop` N beats / `loop_exit`; SHIFT = `reloop`/`loop_exit`; lit while looping | works
1/2X / SHIFT = IN | halve loop; SHIFT = loop in, during loop = in-adjust (jog) | `loop_set` halved; without a loop halves the auto-loop size (1/32…32); SHIFT: loop-in mark / in-adjust mode (platter moves the in point, blinks); during Roll changes roll length; Saved Loop mode: SHIFT moves the loop back by its length | works
2X / SHIFT = OUT | double loop; SHIFT = loop out / out-adjust | mirror of 1/2X (`loop_set` from the IN mark) | works
SLIP (red) / WAKE UP | slip on/off; lit, flashes while slipping (Utility SLIP LIT TYPE/ FLASHING) | transport `slip`; blink from `slip_active`; loading a track turns slip off | works; WAKE UP (power management) n/a — unit standby
CENSOR / SHIFT = REVERSE | reverse while held (slip reverse); SHIFT = reverse latch | slip on + `reverse` while held, restores slip; SHIFT toggles `reverse` | works
KEY − / SHIFT = KEY SYNC | key down; SHIFT = key sync (least change: same/dominant/subdominant/relative) | `key_shift` −1 (±12); SHIFT: shift to the other deck's key among same/+7/+5 (relative keys share the pitch class), KEY − lit as Key Sync indicator | works
KEY + / SHIFT = KEY RESET | key up; SHIFT = original key | `key_shift` +1; SHIFT sets 0; lit while shifted | works
INSTANT SCRATCH (blue) | 4 built-in scratch sounds on SLOT 1–4; fixes range ±8, key lock/sync/slip/censor/reverse off, original key, pads = FX Trigger, Silent Cue/Smooth Echo off | the scratch sounds are the first four tracks of a crate named "Scratch Bank" (SUBMOTIF has no built-in samples): SLOT loads it and loops the whole sound (auto-play if the deck was playing); fixed settings applied | works (scratch sounds = user crate)
SLOT/PAD 1–4 | deck pads: hot cue 1–4 / scratch bank 1–4 / saved loop 1–4 / sampler 1–4 | hot cue set/call/SHIFT-clear (`api.setHotcue`/`deleteCue`; SLIP on + playing: `slip_jump` hold while the pad is held, release returns to the background position); scratch bank = crate slot load (SHIFT = last loaded track); saved loops (see pads); lit per state/colour | works; sampler mode pads disabled (no sampler)
HOT CUE (deck) / SHIFT = SAVED LOOP | deck pad mode | selects mode, lit (blinks for the SHIFT mode) | works
SCRATCH BANK (deck) / SHIFT = SAMPLER | deck pad mode | selects mode; SAMPLER = pads disabled with NA | works / sampler n/a
Jog wheel (motorised platter) | turns with playback at 33/45 rpm; touch top = scratch; SHIFT+turn = JOG SKIP | SJog always in vinyl mode (touch = scratch, paused = scrub); platter graphic rotates with the play head (200°/s at 33, 270°/s at 45); SHIFT ×12 scratch speed = fast skip; loop in/out adjust when armed; MOTOR TORQUE changes feel | works
On Jog Display | WAVEFORM / VIRTUAL DECK / ARTWORK / DJ LOGO; speed %, range, BPM, key, loop beats (blue), time, overall + detailed + other-deck waveforms, digital marker, slip/key-sync/hot-cue/key-shift indicators | all four modes drawn from DeckView + `api.trackDetail` (Waveform rotated vertical); artwork = gradient + title (no artwork store); DJ LOGO = "SUBMOTIF"; also browse list, messages, Utility list; brightness = JOG DISP. BRT. | works
STOP TIME | time until playback stops on START/STOP | `vinyl_brake` 0…6 s | works
PITCH BEND − / + (SHIFT: WAVEFORM ZOOM) | temporary pitch while held; SHIFT = zoom | transport `nudge` ±0.04 while held; SHIFT changes the detailed-waveform zoom (2…32 s) | works
33 / 45 (press twice = DIGITAL MARKER; SHIFT = DISPLAY MODE ◀▶) | platter speed; marker on/off; display mode | platter rotation rate + scratch scale (33⅓/45); double press toggles the rotating marker; SHIFT cycles the 4 display modes | works
START/STOP (blue ring) | play/pause; jog rotates during playback | transport `play`/`pause` (brake per STOP TIME, slip pause/braking by the engine's slip); ring bright while playing; motor spin-up `vinyl_start` 0.7 s (HI) / 1.2 s (LOW, model value) | works
P'NT DJ indicator (right deck) | Pitch 'n Time DJ licence indicator (printed) | drawn static | decoration
Power indicator ⏻ (left deck) | printed | drawn static | decoration

## Mixer / effects
Input selector A / PHONO-LINE / B ×2 | source select | drawn, disabled | disabled (input selector; hardware inputs)
TRIM ×2 | −∞…+9 dB | `trim` −24…+9 dB, 0 dB at 12 o'clock; bottom stop = off (−∞, `trim` −80) | works
FILTER ×2 (LPF/HPF) | filter or effect chosen in Setting Utility (FILTER, DUB ECHO, NOISE, PITCH, WIDE FILTER) | `color` −1…+1; type = Utility "FILTER TYPE" → `color_fx` (FILTER 0, DUB ECHO 5, NOISE 2, PITCH 7 (±1 octave), WIDE FILTER 8) | implemented (PITCH range is the engine's ±1 octave; the manual's sub parameters of the filter types are not exposed)
HI / MID / LOW ×2 | −∞…+6 dB isolator | EQ profile bands (Booth profile), kill at full left | works
BOOTH LEVEL | booth volume | `booth_db` −∞…0 (+ BOOTH ATT. offset); title "Booth output: interface outputs 5/6" | works
MASTER LEVEL | master volume (−∞…0…+5 dB) | `master_db` | works
Effect section display | bank, AUTO/TAP, BPM (blinks if not detected), effect name, beat/parameter, sub parameter | drawn from state; sub parameter value shown for every effect that has one (tooltip: its name, and the scale name for FADER SYNTH), "–" for effects without one; DUCK DOWN BEAT shows R for random; FADER SYNTH BEAT shows the signed level | implemented, not fully verified
◀ / ▶ (SHIFT: PARAMETER) | beat value; SHIFT = sub parameter (manual "Beat FX types and settings") | beat list per effect (1/32…64; ONE-SHOT SPIN / BRAKE 1/16…64; DUCK DOWN 1/16…2 and R; REVERB 1…100 %) → `beat_fx_time`; FADER SYNTH ◀/▶ = base oscillation level −3…+3 → `beat_fx_time` (signed integer, starts at 0; engine: base 130.81 Hz × 2^(level/2)); FILL OUT ◀/▶ = fill sound 1…7, R → `beat_fx_shape` (n − 1)/8 (R = 7/8); DUCK DOWN R = a length drawn at random from 1/16, 1/8, 1/4, 1/2, 3/4, 1, 2 beats, re-drawn each time the effect is released (the manual publishes only "R (random)"); SHIFT = sub parameter 1–9 kept per effect: ECHO/DUCKING ECHO/ECHO OUT/REVERB HPF → `beat_fx_hpf`, TIME SWEEP RATE / SPIRAL / HELIX (each repeat faster/slower) speed → `beat_fx_rate`, DELAY swing → `beat_fx_swing`, FLANGER/PHASER depth → `beat_fx_mod_depth`, TRANS duty → `beat_fx_param` 0.1…0.9, ROLL mute amount → `beat_fx_mute`, FILL OUT beats 1/2/4 → `beat_fx_time` (then input muted, fill echo dies away), HELIX OUT fade-out time 1…9 → `beat_fx_param` 0…0.94 (always sent, default 5), ONE-SHOT SPIN brake speed / ONE-SHOT BRAKE spin speed → `beat_fx_param` (n − 1)/8, DUCK DOWN fade-out time → `beat_fx_param` (n − 1)/8 (engine: each pass of the falling roll is quieter, longer fade for higher n), HP/LP FILTER 'cycle to finely fluctuate' → `beat_fx_fine` (n − 1)/8 (sent only once moved: the manual gives no factory value and no off state), FADER SYNTH scale 1…9 (AUTO SCALE, MAJOR, MINOR, MINOR H, JAPANESE, CHINESE, HAWAIIAN, RYUKYU, 2OCT ANALOG) → `beat_fx_scale` 2 / 2 / 3 / 4 / 7 / 8 / 9 / 10 / 0 (always sent; AUTO SCALE plays MAJOR because the engine has no key detection; JAPANESE / CHINESE / HAWAIIAN / RYUKYU are textbook note sets substituted by the engine, the manual publishes the names only); untouched = engine default | implemented, not fully verified
TAP (SHIFT: AUTO BPM) | tap BPM; SHIFT = auto | `beat_fx_bpm` from taps (lit in TAP); SHIFT sets 0 = AUTO | works
LEVEL/DEPTH | effect amount; ONE-SHOT SPIN / BRAKE: balance and playback speed; DUCK DOWN: balance and mute amount; FADER SYNTH: effect volume | `beat_fx_depth` (the knob tooltip names the meaning for the selected effect) | works (new types: implemented, not fully verified)
FX SELECT ×6 (ECHO, SPIN, FLANGER / REVERB, BRAKE, DUCK DOWN) | select Beat FX; hold + rotary = assign; SHIFT+ECHO = Beat FX, SHIFT+SPIN = software FX, SHIFT+BRAKE/DUCK DOWN = load bank A/B | select one (lit, blinks while applied) → `beat_fx_type` (ECHO 1, FLANGER 6, REVERB 4, SPIN = ONE-SHOT SPIN 34, BRAKE = ONE-SHOT BRAKE 35 — both act once per engage: reverse / brake for BEAT, then silence until the lever is released; DUCK DOWN 41 = engine roll that fades out while lowering its pitch, LEVEL/DEPTH = balance and mute amount); hold + turn assigns any of the 20 manual effects: SPIRAL 3, HELIX 15, DELAY 0, PHASER 7, TRANS 10, ROLL 11, TIME SWEEP ECHO 17, DUCKING ECHO 18, ECHO OUT 19, FILL OUT 20, HELIX OUT 21, HP FILTER 22, LP FILTER 23, FADER SYNTH SINE / SAW / SQUARE 24 (`beat_fx_shape` 0 / 0.5 / 1); the FADER SYNTH is played with the channel fader: channel targets only, the engine bypasses the channel fader gain and the fader position plays the synth, as the manual says the volume cannot be adjusted with the channel fader while it is on (fader value text and lever tooltip say so). Stored assignments from before ADR-092 migrate: SPIN → ONE-SHOT SPIN, BRAKE → ONE-SHOT BRAKE, FADER SYNTH → FADER SYNTH SAW. Banks A/B from Utility "SAVE FX BANK" | implemented, not fully verified; software FX mode n/a (the software effects are Serato DJ Pro's own effect set, which SUBMOTIF does not have — the manual: 1 internal Beat FX + up to 5 software effects at once; this skin has no UI for the software effects, so the engine's further FX units are not used)
Effect lever ×2 (LOCK ON up / ON down) | apply to the channel; ON momentary, LOCK ON latched | `beat_fx_target` bit per channel + `beat_fx_on`; LED lit while on; with FADER SYNTH the tooltip says the channel fader plays the synth instead of the volume | works
SHIFT | second functions | latched | works
PARAMETER 1 ◀ / ▶ ×2 (SHIFT: PARAMETER 2) | per pad mode: roll range, pitch range (SHIFT ±1 st), slicer quantize (SHIFT domain), saved-loop length, sampler bank | as manual (sampler bank n/a) | works
SILENT CUE ×2 | mute the deck; press again or play a hot cue to cancel | channel gain ducked to 0 with the fader cap kept in place; hot cue cancels; Smooth Echo trigger | works
Pad mode keys HOT CUE/PITCH PLAY, ROLL/SLICER LOOP, SAVED LOOP/SAVED FLIP, SAMPLER/SCRATCH BANK ×2 | modes (SHIFT = second) | lit (blink = SHIFT mode) | works; SAVED FLIP and SAMPLER pads disabled
Performance pads 8 ×2 | Hot Cue 1–8 (SHIFT clear, slip hot cue); Roll (1/32…32 ranges, slip); Saved Loop (save during loop, press = call/cancel, SHIFT = from start); Pitch Play (SHIFT+pad selects hot cue; pad = key + play from cue); Slicer Loop (domain 2…64, quantize 1/8…1, held section loops, release resumes where play would be); Scratch Bank (crate slots, SHIFT = last loaded); FX Trigger in Instant Scratch (1/32…1 beats while held) | as manual; slip hot cue = `slip_jump` hold/release; saved loops are memory loops stored with the track in the library (`addMemoryCue(in, out)`; PARAMETER / SHIFT+½X/2X replace the slot's loop), this unit keeps only the slot order locally (loops from other units fill free slots in time order; loops kept by earlier versions in local storage are moved into the library once) | works; Sampler / Saved Flip n/a
SAMPLER VOLUME | sampler level | disabled | disabled (no sampler)
SMOOTH ECHO ON / SAMPLER FX | echo on triggers (crossfader cut, CH fader cut, hot cue, silent cue, load) with BEATS/LEVEL | engine ECHO on the channel for ≥8 beats when a trigger fires (Utility trigger/beats/level/XF-beats); off in Instant Scratch | implemented, not fully verified (echo tail depends on the engine's pre/post-fader FX send)
Channel fader ×2 | volume with CH curve / reverse; FADER SYNTH on: the volume cannot be adjusted (manual) | `fader` = curve(cap) × silent-cue duck (per-channel curve shaped here; `fader_curve` held linear). The old transport-rendered DUCK DOWN no longer ducks this value. While FADER SYNTH is engaged on the channel, the engine reads this `fader` position as the synth control instead of a volume (value text says so) | works
Level indicators CH1 / MASTER L-R / CH2, CLIP | channel level before the channel fader; master levels; CLIP blinks | `decks[c].peak` = max(L, R) of the deck after trim / EQ / colour FX and before the channel fader (real engine telemetry); `master_peak` L / R (real); CLIP blinks > −0.2 dBFS (peak > 0.98). Telemetry has no per-channel L/R or RMS values, so each channel indicator is one peak column | works
Headphones LEVEL | phones volume | `cue_db` | works
Headphones MIX | cue ↔ master | `cue_mix` | works
Headphones cue fader CH1 ↔ CH2 | balance of CH1/CH2 in the phones | `cue` per channel: left = CH1, right = CH2, between = both (engine cue is on/off, no balance) | works (approximated balance)
Crossfader (MAGVEL FADER PRO) | CH1 ↔ CH2 | `xf_pos`; `xf_assign` kept CH1=A, CH2=B (REVERSE swaps) | works

## Front panel
MIC OFF/ON/TALKOVER, MIC indicator, MIC 1/2 LEVEL, EQ LOW/HI, ECHO | microphone | drawn, disabled | disabled (mic input)
CH 1 / CH 2 REVERSE | channel fader direction | inverts the cap→gain mapping | works
CH 1 / CH 2 CURVE | channel fader curve (steep at top … linear … steep from bottom) | per-channel shaping x² … x … min(1, 6x) | works
CROSSFADER REVERSE | reverse crossfader | swaps `xf_assign` 1↔2 | works
FEELING ADJUST | crossfader weight | disabled | disabled (physical fader tension)
CROSSFADER CURVE | gradual … steep | `xf_curve` 0 smooth / 2 constant / 1 sharp | works
PHONES jacks | headphone outputs | drawn | hardware
AUX OFF/LINE/PORTABLE, AUX LEVEL | AUX input | drawn, disabled | disabled (AUX input)

## Utility settings (hold BACK; rotary turn/press, BACK = cancel/close)
SMOOTH ECHO CROSSFADER/CH FADER/HOT CUE/SILENT CUE/LOAD, BEATS, BEATS TO TRIGGER (XF), LEVEL | works (local storage)
MOTOR TORQUE LOW/HI | spin-up time + platter feel | works (model)
PHONES OUT STEREO/MONO SPLIT | `output_mode` 0/3 | works
BOOTH OUT STEREO/MONO | `booth_mono` | works
BOOTH ATT. 0/−6/−12 dB | `booth_att` (engine booth output attenuator) | implemented
JOG DISP. BRT. 1–5, LED BRIGHTNESS 1–3, SLIP FLASHING, SLIP LIT TYPE | display/LED behaviour | works
FACTORY RESET | restores the defaults | works
FILTER TYPE (FX BANK), SAVE FX BANK A/B (Setting Utility items) | works
MIC ECHO BEATS, TALKOVER MODE/LEVEL, MIC LOW CUT, MIC TO BOOTH, MIC LMT ×2 | n/a (mic input)
MASTER OUT STEREO/MONO, MASTER ATT. 0/−6/−12 dB, MASTER LIMITER OFF/ON | `master_mono`, `master_att`, `master_limiter` (FACTORY RESET: STEREO, 0 dB, limiter ON as the manual's defaults) | implemented
POWER MANAGEMENT, DEMO/S.SAVER, MIDI MODE | n/a (unit power / MIDI device settings)

## Verification
`npx tsc --noEmit -p .` clean after the ADR-092 changes. The older Playwright preview test scratchpad/rev7tools/behave.cjs (43/43 PASS) ran before them and was NOT re-run (that script is not in this checkout); any of its cases that touch SPIN, BRAKE, DUCK DOWN or FADER SYNTH describe the previous mapping (BACK SPIN / VINYL BRAKE, transport-rendered DUCK DOWN, saw-only FADER SYNTH) and are outdated. Preview mocks transport/api, so transport-driven results — scratch, backspin, roll, slicer seek, Smooth Echo audio — are implemented but not verified against the engine.

