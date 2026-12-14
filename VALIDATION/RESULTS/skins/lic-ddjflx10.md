# lic-ddjflx10 — DDJ-FLX10 behaviour table

Manual: DDJ-FLX10 Operating Instructions (rekordbox chapters), 183 pp., downloaded from
https://www.fullcompass.com/common/files/85661-DDJFLX10OwnersManual.pdf (pdftotext; part names pp. 10–60, use pp. 78–102).
Unit file: apps/desktop/src/components/licensed/units/Flx10Unit.tsx. SHIFT: each deck's SHIFT latches for the next
control on that side (or hold the keyboard Shift key while clicking); mixer/effects SHIFT functions use either SHIFT.
Layer: each side controls its active deck (left 1/3, right 2/4); everything in the deck section acts on that deck.

control | manual | implementation (ids) | status
---|---|---|---
DECK SELECT (3/1, 2/4) | switches the deck the side controls; SHIFT: Dual Deck on/off | layer[side] toggles 1↔3 / 2↔4; deck no. on button + jog display (white 1/2, blue 3/4); SHIFT: dual flag → transport, jog, tempo go to both decks of the side; button flashes in Dual | works (disabled when the Booth runs 2 decks)
ACTIVE PART DRUMS/VOCAL/INST (+SHIFT ×2 PART INSTANT DOUBLES) | stem mute/solo | — | disabled (stems need source separation)
IN · 1/2X | loop in; in loop: halve (not when paused at loop in); SHIFT in loop: IN ADJUST with jog | loop in (quantized, real-time cue while playing); loop_set ×½; SHIFT: jog moves loop start (loop_set), button flashes | works
OUT · 2X | loop out + start; in loop: double; SHIFT: RELOOP; SHIFT in loop: OUT ADJUST | loop_set(in, out); ×2; reloop; jog moves loop end | works
4 BEAT / EXIT | 4-beat auto loop; in loop: exit; SHIFT: Active Loop (toggle the loop nearest the playback position / the called-up loop) | loop 4 / loop_exit (slip: returns to background position); SHIFT toggles the active flag of the playing saved loop, else of the hot/memory loop nearest the playhead (flag stored in the library: `cues[i].active` via `api.setCueActive`; `submotif:active-loops` window event → every deck/unit holding the track reloads; old local-storage flags `activeloops.<asset>` moved into the library once on load); the first active loop ahead of the playhead is armed with transport `loop_arm` (re-armed on load and after each loop engages/exits) and engages when playback reaches it | implemented (engine arm/engage verified by engine tests; unit wiring not run here)
IN/OUT LEDs | lit orange; flash during loop | lit with a track, flash while loop_active / adjust | works
SLIP REVERSE | reverse with slip while held, auto-cancel after 8 beats; SHIFT: reverse latch | slip on + reverse on hold; release / 8-beat timer restores; SHIFT: reverse toggle | works
CUE/LOOP CALL ◀ ▶ | call previous/next cue (memory) point; SHIFT ◀: MEMORY; SHIFT ▶: DELETE | seek + set_cue to previous/next memory cue (pause), a memory loop is set again (`loop_set` to `loop_end_frame`); MEMORY: api.addMemoryCue at the cue point, during a loop with the loop end (memory loop); api.deleteCue at current point | works
MIX POINT SELECT ◀ ▶ | choose mix point (hot cues / cue) of the deck to be mixed; SHIFT ◀ EXIT; SHIFT ▶ DECK (select On Air deck) | cycles hot cues + cue point (message shows point/time); EXIT cancels link + selection; DECK cycles the partner deck | works
LINK (SHIFT: SILENT) | Mix Point Link: next track starts from its mix point when the On Air deck reaches its mix point; SHIFT: Silent — the track starts from its beginning muted until the called-up point (SHIFT again cancels) | link {from On Air deck, to this deck}; when from-deck position ≥ its mix point (selected or next hot cue ahead) → seek + play; SHIFT with a link set records the silent point (selected mix point, else the deck position) → at the start the deck plays from frame 0 with channel `mute` on until the silent point (also cleared if the deck stops / track changes); link screen shows "SILENT to …"; LINK flashes | implemented
Rotary selector | turn: cursor; SHIFT turn: waveform zoom; press: load / open; press twice: INSTANT DOUBLES | browser on the On Jog Display: tree (Collection, crates, Related Tracks) / track list (api.listTracks, api.listCrates); press opens crate / api.loadDeck (refused while playing); double press loads the playing deck's track at the same position and plays; SHIFT: zoom of Waveform mode | works
BACK (SHIFT: PLAYLIST PALETTE) | cursor tree ↔ track list | focus toggle; SHIFT: opens the Library | works
VIEW (hold: TAG TRACK; SHIFT: RELATED TRACKS) | enlarge browse; hold add/remove Tag List; related tracks | press: Library screen; hold 1 s: toggle selected/loaded track in crate "Tag list"; SHIFT: api.similar → "Related Tracks" list | works
QUANTIZE (SHIFT: TAP) | quantize on/off; SHIFT tap: deck tempo from taps | quantize state (hot cue / loop snapping, play quantize); taps → rate = tapped BPM / original BPM | works (WAKE UP: n/a, no standby mode)
SLIP (SHIFT: VINYL) | slip on/off, lit on, flashes in background play; vinyl mode | slip; blink = slip_active; SHIFT toggles vinyl per deck (jog top scratch vs bend) | works
JOG FEEL | jog weight | jog sensitivity (light = more sensitive) | works (software equivalent of the mechanical load)
Jog wheel | top (vinyl): scratch; side/top (vinyl off): bend; SHIFT top: grid interval; SHIFT side: grid slide; 4 BEAT JUMP held + jog: fast search | SJog scratch/nudge; SHIFT: accumulates and on release api.correctGrid set_bpm / shift; 4 BEAT JUMP held → ×4 scratch speed; IN/OUT ADJUST mode routes jog to loop points | works
On Jog Display | Deck Info / Waveform / Artwork / DJ Logo (SHIFT+PAGE); BPM, MT, key + key change, cue scope −4…16 bars, time remaining / loop beats, SYNC, MASTER, deck no., range, speed %, On Air (white 1/2, blue 3/4), digital marker, cue marker; pad info while PAGE held; Mix Point Link screen | all drawn from DeckView/track detail; Waveform cue scope; Waveform mode = this deck + deck for mixing; artwork = colour disc + title (no artwork in library); DJ logo = provisional brand; browser list and messages | works
SHIFT (press twice: DIGI MARKER) | modifier; double press toggles digital marker | latch per side; double press toggles marker[deck] | works
4 BEAT JUMP ◀ ▶ (hold SEARCH, SHIFT 16) | jump 4 beats, hold fast search, SHIFT 16 beats | beat_jump ±4/±16; hold > 0.45 s → scratch ±4 until release | works
CUE (SHIFT: to start) | set cue paused, back cue, hold = cue sampler; SHIFT: track start | cue_down/cue_up; SHIFT seek 0; flashes when paused off the cue | works
PLAY/PAUSE | play/pause | play (quantize flag) / pause; ring lit playing, flashing paused | works
HOT CUE (SHIFT: KEYBOARD) | hot cue mode / keyboard mode | mode; key lit, flashes for the SHIFT mode | works
PAD FX1 (SHIFT: PAD FX 2) | momentary effects on pads | pads drive the engine's second beat FX unit (FX 2) on this channel while held — rekordbox Pad FX run independently of the BEAT FX section (FX 1), so both can be on at once (FX 1 output runs through FX 2 when both take the channel); level follows LEVEL/DEPTH | implemented (FX 2 binding type-checked; Release-FX pads not provided)
BEAT JUMP (SHIFT: BEAT LOOP) | pads ±1/2/4/8 beats (PAGE changes); beat loops 1/64…2 (page 2: 4…512), same pad again cancels | beat_jump; loop / loop_exit | works
SAMPLER (SHIFT: KEY SHIFT) | sampler pads; key shift pads +4…+7 / 0…+3 (PAGE ±8) | SAMPLER: message; KEY SHIFT: key_shift | KEY SHIFT works; SAMPLER disabled (no sampler)
PAGE ◀ ▶ (hold PAD INFO; SHIFT DISPLAY MODE) | pad page; hold shows pad functions; SHIFT switches display mode | pages per mode; hold 0.5 s shows the pad map on the jog display; SHIFT cycles Deck Info/Waveform/Artwork/Logo | works (HOT CUE page I–P: SUBMOTIF stores 8 hot cues)
Performance pads | per mode (hot cue set/call, SHIFT delete; hot loop when set during a loop; slip hot cue while held; keyboard; pad FX; jump; loop; key shift) | api.setHotcue (with `loopEnd` during a loop)/deleteCue, seek+play, hot loop = `loop_set` + play; slip on + playing: `slip_jump` hold on press / release (engine returns to the background position); keyboard: key_shift + seek to the chosen hot cue | works
BEAT SYNC (hold SYNC RATE; SHIFT MASTER) | sync on/off; hold during sync: Sync Rate original / double / half; master | sync toggle; hold ≥ 0.6 s during sync cycles `sync_ratio` 1 → 2 → 0.5 (both decks in Dual Deck), press to cancel sync resets it to 1; SHIFT master | implemented
TEMPO RESET (SHIFT: TEMPO RANGE) | original speed regardless of slider; range ±6/±10/±16/WIDE | toggle: rate 1 with slider position held; range cycle (WIDE = ±100 %, clamped to engine 0.25×) | works
KEY SYNC (SHIFT: KEY RESET) | match the other deck's key; reset | key_shift = semitones from this key to the master (else other side) deck's effective key (Camelot/key of track detail); reset 0; lit while shifted | works
TEMPO slider | playing speed | rate (top = −) with centre detent; dual deck → both decks | works
Input switches (A, PHONO/LINE or LINE, B) | source per channel | — | disabled (input selector: each channel plays its deck; inputs are hardware)
TRIM | channel gain −∞…+9 | trim (centre = 0 dB, −24…+9; bottom stop = off, `trim` −80) | works
EQ HI/MID/LOW | −26…+6 dB (Part ISO with SHIFT+CUE) | active profile bands (profile 2 classic 3-band, alt 1 isolator), centre = 0 dB | works; Part ISO disabled (stems)
Channel level indicators | pre-fader level | t.decks[c].peak | works
CUE (channel) (SHIFT: PART ISO) | headphones cue | cue toggle | works
Channel faders (SHIFT: Fader Start) | level; SHIFT bottom→up starts from cue, back down = back cue | fader; with SHIFT latched: seek cue + play / pause + back cue | works
Crossfader assign A/THRU/B | xf assign | xf_assign 1/0/2 | works
Crossfader (SHIFT: Crossfader Start) | xfade; SHIFT start/back cue | xf_pos; with SHIFT: channels on the far side start from cue / back cue | works
COLOR knobs | per-channel colour FX | color, only while a SOUND COLOR FX key is selected (otherwise the engine gets 0) | works
SOUND COLOR FX SPACE / DUB ECHO / CRUSH / NOISE / FILTER | select (flashes), press again cancels; one type for all channels | color_fx 4/5/1/2/0 | works
SOUND COLOR FX PITCH | pitch colour FX | `color_fx` 7 (knob left −1 octave … right +1 octave) | implemented
MASTER LEVEL | master volume (−∞…0 dB dot…+5) | master_db (audio taper, 0 dB at the printed dot) | works
BOOTH LEVEL | booth output | booth_db −∞…0 dB (title: Booth output: interface outputs 5/6) | works
CLIP / master level indicator | slow/fast flash near/at clipping; L/R | master_peak meters; CLIP flashes ≥ −0.2 dBFS | works
Master CUE | master to headphones | master_cue | works
HEADPHONES MIX / LEVEL | cue/master balance; level | cue_mix / cue_db | works
SAMPLER VOL / SAMPLER CUE | sampler level/cue | — | disabled (no sampler)
MIC1/MIC2 LEVEL, MIC EQ HI/LOW, MIC OFF/ON/TALKOVER, MIC indicator | microphone | — | disabled (microphone input hardware)
FX PART SELECT VOCAL/DRUMS/INST | effect per stem | — | disabled (stems)
Effects display | effect name, AUTO/TAP, BPM, beat / %, channel | type, AUTO/TAP + BPM (beat_fx_bpm or master deck), beat value or REVERB %, CH n / MST; negative beats for ENIGMA JET (falling) | works
BEAT ◀ ▶ (SHIFT ◀ AUTO, SHIFT ▶ TAP) | beats 1/16…16 (FLANGER/PHASER/MOBIUS to 64, REVERB 1–100 %); BPM auto / tap | beat_fx_time; beat_fx_bpm 0 / tapped BPM (each SHIFT ▶ is a tap) | works
BEAT FX select (14 positions) | LOW CUT ECHO, ECHO, MT DELAY, SPIRAL, REVERB, TRANS, ENIGMA JET, FLANGER, PHASER, STRETCH, SLIP ROLL, ROLL, MOBIUS SAW/TRI | beat_fx_type: ECHO (LOW CUT ECHO = bands MID+HI), DELAY (multi-tap approx.), SPIRAL, REVERB, TRANS, FLANGER, PHASER, ROLL (SLIP ROLL and ROLL), MOBIUS with `beat_fx_shape` saw (0) / triangle (0.5), ENIGMA JET 27 (beats +1/16…+64 rising, −64…−1/16 falling → `beat_fx_time` = |beats|, `beat_fx_shape` 0 / 1), STRETCH 28 (◀/▶ = retrigger cycle 1/16…16 beats, LEVEL/DEPTH = stretch ×1…×4) | works; ENIGMA JET / STRETCH implemented (type-checked, not run here); MOBIUS negative beats (falling pitch) not on the beat list
BEAT FX CH select (SP, MIC, 3, 1, 2, 4, MST) | target | beat_fx_target bits 4/1/2/8/64; SP/MIC skipped | works; SP/MIC disabled (sampler / mic)
BEAT FX channel indicators | lit for the selected channel (all for MST), flash when on | per strip LED, flashing while beat_fx_on | works
LEVEL/DEPTH | effect parameter | beat_fx_depth | works
ON/OFF (SHIFT: RELEASE FX) | effect on/off, flashes on | beat_fx_on (flashing); SHIFT toggles Release FX = VINYL BRAKE on the selected target (previous FX restored on second press) | works
Drag & drop | — | drop a Library track on the left/right half → loads to that side's active deck | works

Counts: 150 interactive controls drawn (43 per deck side × 2, 64 mixer/effects); 130 work, 20 disabled: 9 stems
(6 ACTIVE PART, 3 FX PART SELECT), 5 microphone (2 level, 2 EQ, OFF/ON/TALKOVER), 4 input selectors, 2 sampler (VOL, CUE).
Partial (button works, one function disabled): SAMPLER key (its SHIFT KEY SHIFT works).
Test: /tmp/claude-0/s/540642663294/scratchpad/flx10tools/behave.cjs — 33/33 PASS (preview, mocked transport/api; run before the Active Loop / Silent / Sync Rate / PITCH / MOBIUS shape binding, which is type-checked only).
