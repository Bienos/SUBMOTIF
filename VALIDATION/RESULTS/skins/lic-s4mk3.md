# lic-s4mk3 — KONTROL S4 MK3 four-channel controller: behaviour table

Manual: TRAKTOR KONTROL S4 MK3 Manual English 1218 (Native Instruments, official PDF,
https://www.native-instruments.com/fileadmin/ni_media/downloads/manuals/traktor/TRAKTOR_KONTROL_S4_MK3_Manual_English_1218.pdf),
ch. 5 (Overview), 7 (Tutorials), 8 (Preferences). Unit file: apps/desktop/src/components/licensed/units/S4Mk3Unit.tsx.
Booth: 4 decks, EQ profile 2. Left side controls decks A/C (0/2), right side B/D (1/3).

control | manual | implementation | status
---|---|---|---
DECK SELECT A/C, B/D | switch which software deck the side controls; LEDs blue for A/B, orange for C/D | per-side focus; jog, transport, pads, encoders, display, tempo, SYNC/MASTER follow the focused deck; lit in the deck colour | works (C/D disabled with reason in a two-deck setup)
SHIFT | hold for secondary functions | momentary per side (lit while held); also feeds the mixer's QUANT/Snap | works
Play/Pause | start/pause; lit green while playing | `play` (quantize = QUANT) / `pause`; lit green on `d.playing` | works
CUE | hold = play from floating cue, release = back to cue and stop; CUE held + PLAY = keep playing | `cue_down` / `cue_up` (engine handles play-while-held); lit when paused at the cue | works
MASTER (Reset) | make deck tempo master; SHIFT = reset relative TEMPO fader | `master`; SHIFT: `rate` = current fader position; lit orange while master | works
SYNC (Lock) | sync to tempo master, lit blue; SHIFT = lock TEMPO fader (fader LED red) | `sync` toggle; SHIFT: per-deck lock (fader ignored, LED red, "LOCK" on display) | works
TEMPO fader + LED | relative mode by default (moves tempo relative to its own position); no effect when synced (not master) or locked; LED blue at original tempo, unlit otherwise, red when locked | physical position per side; delta × ±8 % applied to `rate`; ignored when locked or synced non-master; a newly loaded track starts at original tempo (relative-mode load rule); LED blue/unlit/red | works (±8 % = software default range)
Jog top plate (JOG mode) | touch holds/scratches; release continues | scratch (`scratch` touch/speed), as SJog | works
Jog rim | spin to nudge/bend | `nudge` | works
SHIFT + jog | fast seek | `seek` (one turn ≈ 30 s) | works
JOG button | JOG mode, lit in deck colour; press again = top-plate touch off (lit red: top plate bends) | mode per deck; touch-off makes the top plate bend | works
JOG held + turn | jog tension (haptic motor) | — | disabled (no haptic motor; reason in jog title)
TT button | turntable mode, lit in deck colour; platter rotates during playback | TT mode per deck; platter marker turns at 33⅓ rpm; same scratch/bend | works (no motor: rotation is drawn)
Haptic Drive ticks / haptic hotcues | felt feedback (Preferences) | — | disabled: no force-feedback hardware (jog title)
Jog LED ring | playback status | lit segment turns with the position, progress arc in deck colour, flashes in the last 30 s | works
GRID | hold: beat tick audible; hold + turn jog moves the beatgrid; release saves | hold = GRID (lit); jog turn → `api.correctGrid(shift)` 1° = 1 ms, saved with the track | works (metronome tick not available: engine has no grid click)
FLX | Flux mode on/off | `slip` on/off (engine shadow playhead for scratch/loop/reverse); lit red | works
REV | hold: reverse with Flux; release resumes on the flux playhead | hold: slip on (if needed) + `reverse` on; release: reverse off (engine jumps to shadow), slip restored | works
MOVE encoder | jump within the track by the loop size; while looping moves the loop | `beat_jump` ± loop size; looping: `beat_jump` + `loop_set` shifted | works; SHIFT+MOVE (Remix/STEM volume) disabled
LOOP encoder | turn = loop size (resizes an active loop); press = loop on/off; SHIFT+press = KEYLOCK; SHIFT+turn = key up/down | sizes 1/32…32 (default 4); `loop_set` resize; `loop`/`loop_exit`; `keylock`; `key_shift` ±1 st | works
Display | title, key (blue dot = keylock), loop size (green when active), waveform with cues and playhead, remaining time, tempo | SScreen: title, BPM×rate, key/camelot + key shift + keylock dot, remaining time (red < 30 s), loop box (green when active), overview Waveform with cues (click seeks), flags; browse list / messages overlay | works
Browse encoder | turn selects in the track list; press loads into the deck | library list (`api.listTracks`) shown on the deck display; press `api.loadDeck(focused deck)` | works
★ (favorites) | hold + turn browse selects favourite folders | hold + turn selects All tracks / each crate (`api.listCrates`) | works
Preparation list | add/remove the selected track | toggles selected (or loaded) track in crate "Preparation list" (create on demand); lit when in list; ◆ in list | works
Preview player ▶ | hold to preview in the browser's preview player | — | disabled (laptop software preview player; no library preview deck)
VIEW | maximise browser | opens the Library (`go("library")`) | works
HOTCUES | hot-cue pad mode; lit blue on A/B, orange on C/D | always active, lit in deck colour | works
Pads (HOTCUES) | empty pad stores cue (blue); press = jump; stopped: hold = preview, release = back and stop; SHIFT + pad deletes; loop hot cues green; with Flux: release resumes on the virtual playhead | `api.setHotcue` (Snap snaps to beat), `seek`, hold-preview (`seek`+`play`, release `pause`+`seek`), `api.deleteCue`; an empty pad during an active loop stores a loop hot cue (`api.setHotcue(asset, slot, loop in, loop out)`, pad green), calling it seeks to the loop in and sets the loop (`loop_set`); Flux while playing: `slip_jump` hold on press, release returns to the engine's flux playhead | implemented
RECORD ●, SAMPLES, MUTE, STEMS | Remix Deck pattern recorder / sampler / mute, STEM decks | — | disabled (Remix Decks / STEM decks need the laptop DJ software; stems are research-only)
FX unit knobs/ON (FX1, left) | control software FX unit 1 | FX1 = engine beat-FX unit 0: K1 D/W (`beat_fx_depth`), K2 time in beats 1/8…64 (size for reverb/shimmer, pitch for PITCH), K3 effect select (32 types incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK; selecting loads the new effect's default parameter: `beat_fx_param` / `beat_fx_rate` / `beat_fx_mute` → −1, `beat_fx_swing` → 0), K4 the effect's second parameter (`beat_fx_param`: FEEDBACK for echo/ping pong/spiral/flanger/phaser/time sweep/ducking/echo out, TONE for reverb/shimmer, RESONANCE for the filters/MOBIUS/HP/LP FILTER, GATE for TRANS, PITCH for FADER SYNTH, DECAY for TIMEWARP, FEEDBACK for ENIGMA JET, BITS for BIT CRUSH; SWING for DELAY `beat_fx_swing`; MUTE for the rolls `beat_fx_mute`; SPEED ×0.25…×4 for VINYL BRAKE/HELIX/BACK SPIN `beat_fx_rate`; disabled with reason for PITCH/FILL OUT/HELIX OUT/STRETCH/REV ROLL/BEAT BREAK), SHIFT + K4 tempo AUTO/60–200 (`beat_fx_unit_bpm`, this unit's own tempo; 0 = AUTO = the shared master-deck tempo; the manual describes no FX tempo control, so this is the app's extension); ON1 effect on (`beat_fx_on`), ON2/3/4 LOW/MID/HI bands (`beat_fx_bands`) | implemented (mapping is a fixed "single mode" layout; new types and sub-parameters type-check only)
FX unit knobs/ON (FX2, right) | control software FX unit 2 (identical to unit 1 in TRAKTOR) | FX2 = engine beat-FX unit 1 with the same layout as FX1 (K1 D/W, K2 time, K3 effect select, K4 second parameter / SHIFT + K4 FX tempo = this unit's own `beat_fx_unit_bpm` (independent of FX1; the earlier "one shared engine tempo" limit is gone; app extension, not in the manual); ON1 effect on, ON2/3/4 LOW/MID/HI bands) | implemented (was the send/return bus with 4 types; now a full beat-FX unit like the software's FX Unit 2)
Channel FX assign ◀ ▶ | assign FX unit 1 / 2 to the channel | ◀ / ▶ toggle the channel bit in `beat_fx_target` of engine unit 0 / 1; both on = FX 1 then FX 2 (stacked, the guide: "You can assign both FX Units to any Mixer channel at a time"); lit when assigned | implemented (engine default target is MASTER until the first press on that unit)
GAIN | channel input level | `trim` −12…+12 dB, centre 0 dB | works
HI / MID / LOW | EQ, centre 0 dB | profile-2 bands, centre = 0 dB, left half to band minimum, right half to +6 dB | works
Channel meter | blue / yellow / red | SMeter from deck peak | works
EXT, LINE/PHONO/MIC LEDs | switch channel to external input | — | disabled (external inputs; each channel plays its deck)
MIXER FX knob | centre off; left = FX + LPF, right = FX + HPF | `color` −1…1 with the selected `color_fx`; the manual's "CCW low-pass, CW high-pass, centre disabled" holds for every slot incl. the TIME GATER (the engine's TIME GATER filters LP left / HP right) | works
MIXER FX ON | enable per channel; lit in the selected FX colour | toggles: off stores the knob and sends 0 | works
FX SELECT FILTER/1/2/3/4 | select Mixer FX (FILTER, Reverb, Dual Delay, Noise, Time Gater preselected; slots assignable) | press (released without a channel ON) = `color_fx` for all channels and every `color_fx_ch` back to −1: FILTER→FILTER, 1→SPACE (reverb), 2→DUB ECHO, 3→NOISE, 4→TIME GATER (`color_fx` / `color_fx_ch` 9); lit in its colour | works — slot 4 is the manual's "Time Gater" now (it was a CRUSH stand-in while the engine had no gater). The manual gives NO description of the Time Gater's behaviour: the engine TIME GATER (a gate on the master deck's beat phase, 1/2-beat cell at the engine's default `color_res` 0.3, the closed part grows with |knob|, low-pass flavour left / high-pass right) is modelled on the published Traktor Gater wording, not on this manual — heuristic; implemented, not fully verified (type-checked only, not heard in this session)
FX SELECT held + channel ON | per-channel FX type | `color_fx_ch` (that channel's own type, incl. 9 = TIME GATER; the ON state is not toggled); channel ON lights in its own FX colour | implemented (type-check only)
CUE (channel) | route to headphones | `cue` toggle | works
Channel fader | level | `fader` | works
MASTER | master level | `master_db`, centre 0 dB, +6 max, fully left silent | works
QUANT (Snap) | quantize on/off (bright/dim); SHIFT = snap | local quantize (play) and snap (hot cue store); lit while either is on, "Snap ●" legend | works
Master meter | L/R, CLIP | `master_peak` | works
BOOTH | booth level | `booth_db` — Booth output: interface outputs 5/6 | works
MIX / VOL | headphone cue/master mix and level | `cue_mix`, `cue_db` | works
Crossfader | | `xf_pos` | works
Front: crossfader curve (constant/smooth/sharp) | | `xf_curve` 2/0/1 | works
Front: crossfader assign C A B D | left / thru / right | `xf_assign` 1/0/2 | works
Front: PHONES 1/4" | headphones | the app's cue bus (MIX/VOL) | drawn, informational
Front: PHONES 1/8", MIC D | second headphone jack, microphone | — | disabled (hardware)
