# XDJ-XZ (lic-xdjxz) — control behaviour table
Source: XDJ-XZ Operating Instructions XDJ-XZ_DRI1625B (https://downloads.support.alphatheta.com/manuals/all-in-one-dj-systems/XDJ-XZ/XDJ-XZ_DRI1625B_manual.pdf), pp. 29–127.
File: apps/desktop/src/components/licensed/units/XdjXzUnit.tsx. Decks 1/2 = mixer channels 1/2 (the middle strips; strip order 3-1-2-4). Channels 3/4 are the unit's external inputs → disabled.
"works" = bound to the engine/app; checked in the dev preview with scratchpad/xztools/xztest.cjs (49 checks pass; transport/api calls are mocked there).

control | manual | implementation | status
---|---|---|---
Power switch | power | drawn | n/a (power)
MIC 1/2 OFF/ON switches + indicators, TALK OVER, MIC LEVEL ×2, MIC EQ LOW/MID/HI ×2, FEEDBACK REDUCER LIGHT/HEAVY + ON | microphone channel | drawn | disabled (microphone input)
USB 1/2 slots, indicators, USB STOP ×2 | USB storage | drawn | disabled (USB media)
MASTER REC (WAKE UP), TRACK MARK | record master to USB 2 | drawn | disabled (record out)
MASTER LEVEL | master output level | master_db −60…0 dB (legend −∞…0) | works
Master level indicator L/R + CLIP | levels; CLIP slow flash just before distortion, fast flash when distorted | t.master_peak, 11 segments (−24…15 label scale, 15 ≈ 0 dBFS); CLIP slow blink ≥ −1 dBFS, fast blink ≥ 0 dBFS | works
Master CUE | monitor master in phones | master_cue toggle, lit | works
Master EQ LOW/MID/HI | master tone (UTILITY: MASTER OUT / MASTER AND BOOTH OUT) | master_eq_on=1, master_eq_lf/mf/hf −20…+6 dB, centre detent (engine floor −20 dB vs printed −26) | works (engine feeds booth after master EQ: only MASTER AND BOOTH OUT)
BOOTH LEVEL | booth output | booth_db −60…0; title "Booth output: interface outputs 5/6" | works
rekordbox media key | show rekordbox library | opens the SUBMOTIF Library browse at top level | works (library equivalent)
LINK, USB 1, USB 2 media keys | PRO DJ LINK / DJ software / USB browse | drawn | disabled (PRO DJ LINK / control mode; USB media)
BROWSE (SEARCH) | press: browse screen (lit; press again closes, next press reopens previous list); hold 1 s: SEARCH | list pages from api.listTracks/listCrates: TRACK, ARTIST, BPM, KEY, PLAYLIST, HISTORY, SEARCH; last browse level restored; hold → SEARCH keyword input (api.listTracks(q)) | works
TAG LIST | tag list screen | crate "Tag list"; press again returns | works
INFO | detailed info of loaded track; DECK1/DECK2 touch; Information Jump | title/artist/BPM/key/time/format/loudness; touching ARTIST/BPM/KEY lists matching tracks | works
MENU (UTILITY) | press: menu of current screen; hold 1 s: UTILITY (press MENU closes); in GRID ADJUST (p.72): [RESET] "Resets the adjusted beatgrid", [SNAP GRID (CUE)] "Moves the first beat to the position of the currently set cue", [SHIFT GRID] "Reflects the results adjusted by using pitch bend during SYNC on the beatgrid" | track list: SORT (TITLE/ARTIST/BPM/KEY); tag list: TAGLIST MENU (REMOVE ALL TRACKS, CREATE PLAYLIST); GRID ADJUST: CANCEL / RESET / SNAP GRID (CUE) / SHIFT GRID. SNAP = api.correctGrid set_downbeat at the cue; RESET = the inverse operations of this Grid Adjust session (kept per deck, cleared on track change / leaving GRID ADJUST) applied as new grid revisions, so no host reset op is needed; SHIFT GRID = api.correctGrid shift by the beat offset to the sync master (message "SHIFT GRID: NO SYNC MASTER" without one); hold → UTILITY | works (SNAP GRID); RESET / SHIFT GRID implemented, not verified (type-check only)
TIME MODE (AUTO CUE) | press: elapsed/remain (SHIFT+press: that deck only); hold 1 s: Auto Cue on/off (SHIFT: that deck) | cfg.remain[] / cfg.autoCue[] per deck, SHIFT selects the deck | works
DECK QUANTIZE | quantize on/off (SHIFT+press: that deck only) | per-deck snap of loop/cue/hot cue points to QUANTIZE BEAT VALUE; PLAY quantize; lit while on | works
Touch display — normal playback screen | deck info (DECK touch = active deck, device, key, bars to next stored cue), enlarged waveforms, Beat FX info (effect, CH, QUANTIZE white/grey, BPM green+TAP, ms, beat), ZOOM / GRID ADJUST, DECK1/2 panels (track name, ON AIR, track no., A.CUE red / white for MEMORY level, A.HOT CUE, AUTO PLAY, REMAIN + time ms, playing address flashing <30 s / fast <15 s, overall waveform with cue marks, speed, LOOP + beats, BPM + MASTER, QUANTIZE red/grey + beat value, range) | Waveform + api.trackDetail; needle search on overall waveform (NEEDLE LOCK blocks while playing); slip position line yellow | works
Rotary selector | turn cursor/zoom; press select/track menu; hold 1 s Letter/Page Jump; on playback screen hold = ZOOM ↔ GRID ADJUST | Encoder (drag/wheel/arrows, click/Enter, hold 1 s or Shift+Enter); track menu CANCEL / LOAD TO DECK1 / LOAD TO DECK2 (loads and plays); zoom 2…64 beats; grid adjust 1 ms/detent via api.correctGrid shift | works
BACK | layer above; hold 1 s top layer | pops list / closes menu, info; hold → root | works
TAG TRACK/REMOVE | add/remove (list cursor or active deck's track); hold 1 s removes on Tag List | toggles crate "Tag list" (max 100) | works
TRACK FILTER (EDIT) | narrow by BPM/key; hold = conditions | BPM ±6 % of master deck, key matching master deck (green key column) | works
SHORTCUT | TRACK / PLAYLIST / SEARCH categories + settings | TRACK, PLAYLIST, SEARCH, ACTIVE DECK, QUANTIZE BEAT VALUE, HOT CUE AUTO LOAD, JOG DISPLAY MODE, EQUALIZER CURVE, CHANNEL/CROSSFADER CURVE, HEADPHONES MONO SPLIT/STEREO, LCD / JOG LCD BRIGHTNESS | works (MATCHING: rekordbox-only, omitted)
UTILITY | settings | LOAD LOCK, NEEDLE LOCK, QUANTIZE BEAT VALUE (1/8…1), HOT CUE AUTO LOAD (ON fixed), HOT CUE COLOR, AUTO CUE LEVEL (−36…−78 dB on the peak envelope / MEMORY = first memory cue), SLIP FLASHING, ON AIR DISPLAY, JOG DISPLAY MODE, JOG RING BRIGHTNESS, JOG RING INDICATOR, VINYL SPEED ADJUST mode, AUTO PLAY MODE, EQUALIZER CURVE (eq_profile 2/1), CHANNEL FADER CURVE (fader_curve), CROSSFADER CURVE (xf_curve 1/2/0), MASTER EQUALIZER, MASTER ATTENUATOR / BOOTH MONITOR ATTENUATOR 0/−6/−12 dB (`master_att` / `booth_att`), PEAK LIMITER ON/OFF (`master_limiter`), HEADPHONES MONO SPLIT/STEREO (output_mode 3/0), PAD/BUTTON BRIGHTNESS, LCD, JOG LCD | works; attenuators + peak limiter implemented (values read back from the engine); omitted (no app equivalent): talk over, MIC OUT TO BOOTH, USB output level, CH3/4 control tone, MIDI, language, screen saver, calibration, auto standby
LOAD 1 / LOAD 2 | load cursor track; twice = Instant Doubles | api.loadDeck; LOAD LOCK; double press within 0.7 s | works
LOOP IN/CUE (IN ADJUST) | loop in; Real Time Cue while playing; hold 1 s = 4-beat loop; in loop = IN ADJUST (±30 frames, ½-frame steps, 10 s timeout); SHIFT+press in loop = re-trigger | as described, quantized | works
LOOP OUT (OUT ADJUST) | loop out; in loop OUT ADJUST | loop_set from loop-in (or cue); adjust via SEARCH | works
RELOOP/EXIT | exit / reloop | loop_exit / reloop, lit during loop | works
4/8BEAT (LOOP CUTTER) | press 4-beat loop; hold 1 s 8-beat; in loop: press ½, SHIFT+press ×2 | tr loop / loop_set | works
CUE/LOOP CALL ◀ ▶ (LOOP 1/2X, 2X) | call stored points (pause); PLAY starts normal or loop playback; in loop ½ / ×2 | previous/next memory cue/loop from api.trackDetail; a stored loop is set (`loop_set` to `loop_end_frame`); loop scaling | works
ACTIVE LOOP (rekordbox) | p.50 "Using an active loop. Load a track you set an active loop on rekordbox. You can set a loop stored in rekordbox as an active loop. The set active loop point is displayed in the waveform, as indicated by [1] shown below." and "When the playback position reaches to the setting point, the loop is set automatically and loop playback begins." (the flag is set in rekordbox; the unit only reads it). The figure's callout [1] points at a thin red vertical line with a small red ▼ above it, in the deck panel's overall waveform, ahead of the white playing-address line; p.51: "When a stored loop set as an active loop is deleted, the active loop is also deleted." | the active flag is the library flag `cues[i].active` of the track detail (written with `api.setCueActive` by the units that can set it, e.g. SC6000 ◀ + saved-loop pad, FLX4/FLX10); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; the detail reloads on the `submotif:active-loops` window event; the first active saved loop (`loop_end_frame`) ahead of the playhead is armed in the engine (`loop_arm`), on load and after each one engages/exits (XdjXzUnit.tsx DeckSection). Display: `ActiveLoopMarks` draws, over the overall waveform of each deck panel, a 2 px red (#ee2a26, sampled from the figure) vertical line with a ▼ above it at the loop-in point (frame / track length) of every saved loop flagged active (`data-active-loop-mark`); the colour is sampled from the figure; the sizes (2 px line, 10 × 8 px ▼) are this unit's own choice — the text gives no dimensions (in the figure the line is ≈ 2 px and the ▼ ≈ 5 px high in a 398 px wide image) | implemented, not verified (type-check only; not run in the app here)
DELETE | delete called point | api.deleteCue of the memory cue/loop at playhead | works
MEMORY | store cue / loop | api.addMemoryCue; during loop playback with the loop end (stored loop) | works
VINYL SPEED ADJUST knob | stop/start speed in VINYL mode (clockwise slower); UTILITY TOUCH&RELEASE/TOUCH/RELEASE | vinyl_brake / vinyl_start 0…4 s per mode, 0 in normal mode | works
JOG MODE (VINYL) | vinyl/normal, lit in vinyl | toggle; SJog scratch on top in vinyl | works
JOG ADJUST | jog load | jog sensitivity 1.5−load | works (approximation of mechanical load)
SLIP | slip mode; flashes while playing in background (SLIP FLASHING); off on track load | slip on/off, blink from slip_active | works
DIRECTION, REV | reverse on/off; with SLIP press-and-hold = Slip Reverse (release or 8 beats) | reverse toggle; slip: on while held, auto-off after 8 beats | works
Jog wheel / ring illumination | scratch (vinyl, top), pitch bend (outer), frame search when paused; ring brightness, ring flashes when time running out | SJog; 24-hole ring lit per JOG RING BRIGHTNESS, flashes <30 s (fast <15 s) when JOG RING INDICATOR on | works; Super Fast Search (p.41: turn the jog while a SEARCH button is held, "fast-forwarded/fast-reversed according to jog turning direction"): implemented, not verified — while a SEARCH scan is held, the jog's scratch speed is ×3 (clamped ±8); the manual gives no factor
Jog display (AUTO/INFO/SIMPLE/ARTWORK) | SLIP, VINYL, SYNC, MASTER, operation status (rotating), cue point, artwork; INFO: key, memory marks, position, range, speed, BPM, time/loop beats | as described; AUTO = INFO while a browse/settings screen is shown; artwork placeholder (library has no artwork) | works
SHIFT | modifier | momentary, lit while held (IN re-trigger, LOOP CUTTER ×2, pad delete, TIME MODE/DECK QUANTIZE per deck) | works
TRACK SEARCH ◀◀ ▶▶ | start of track / twice = previous; next | seek 0 (or Auto Cue point); library order via api.loadDeck | works
SEARCH ◀◀ ▶▶ | scan while held; adjust cue/loop points | scratch ×4 while held; paused: ½-frame step then scan; loop adjust | works
CUE | set / back cue / cue sampler | cue_down / cue_up; lit at cue in pause, blinks elsewhere in pause | works
PLAY/PAUSE | play / pause | play (deck quantize) / pause; lit playing, blinks paused | works
SYNC (INST. DOUBLES) | sync; hold 1 s = Instant Doubles | sync toggle (lit); hold copies other deck's track/position + sync + play | works
MASTER | sync master | tr master; lit | works
TEMPO (±6/±10/±16/WIDE) | range; p.42: "The [WIDE] adjustment range is ±100%. When set to –100%, playback stops." | cycles 6/10/16/WIDE; WIDE at ≤ −99.5 % → `pause` (the engine's minimum rate is 0.25, so the stop is a pause, as in the CDJ-3000 unit); −75…−99.5 % plays at 0.25× | works; WIDE −100 % stop implemented, not verified (type-check only)
MASTER TEMPO | key lock | keylock toggle, lit | works
TEMPO slider | speed | rate = 1 + x/100; locked while SYNC on | works
TEMPO RESET + indicator | original speed regardless of slider; indicator lit | rate 1 while on, slider position kept; off restores slider speed | works
PAD MODE HOT CUE (CALL) | Hot Cue mode; press again = call-up mode (stored pads flash) | call-up mode: stored pads blink, pad press / HOT CUE ends it (SUBMOTIF loads all hot cues, so nothing extra is loaded) | works
PAD MODE BEAT LOOP / SLIP LOOP / BEAT JUMP | modes | modes, key lit | works
Pads — HOT CUE | set (quantized; during loop playback the loop is registered), call + play, SHIFT = delete; green / HOT CUE COLOR per-pad colours, loops orange; Slip Hot Cue: SLIP on + playing = plays from the cue while held, cancelled after 4 beats | api.setHotcue (with `loopEnd` during a loop) / seek+play / hot loop `loop_set` + play / api.deleteCue; slip: `slip_jump` hold, released on pad up or after 4 beats | works
Pads — BEAT LOOP | 1/4…32 beats, pad flashes, press again cancels; in slip mode loops > 8 s refused | tr loop / loop_exit | works
Pads — SLIP LOOP | 1/16,1/8,1/4,1/2,1,2,1/3,3/4 while held | slip on (if off) + loop; release = exit (+slip off) | works
Pads — BEAT JUMP | ±1,2,4,8 beats; loop move in a loop | beat_jump / loop_set shift | works
CH3 / CH4 INPUT selectors | USB / LINE / PHONO for CH3/CH4 | drawn | disabled (external CH3/CH4 inputs)
AUX OFF/LINE/PORTABLE, AUX TRIM | AUX input | drawn | disabled (AUX input)
TRIM ch1/ch2 | gain | trim −24…+9 (bottom stop = off, `trim` −80, shown −∞) | works
EQ/ISO HI/MID/LOW ch1/ch2 | EQ −26…+6 / ISO −∞…+6 (EQUALIZER CURVE) | active profile bands (Booth: profile 2 EQ / 1 ISO), centre detent | works
Channel level indicators ch1/ch2 | level | t.decks[c].peak | works
COLOR ch1/ch2 | SOUND COLOR FX amount | color −1…1 (kept while SC FX off) | works
CUE ch1/ch2 | headphone cue | cue toggle, lit orange | works
Channel faders ch1/ch2 | level (CHANNEL FADER CURVE) | fader 0…1 | works
CROSSFADER ASSIGN A/THRU/B ch1/ch2 | assign | xf_assign 1/0/2 | works
Channel 3/4 TRIM, EQ, COLOR, CUE, fader, meter, assign | external inputs | drawn | disabled (external CH3/CH4 inputs — decks 1/2 play channels 1/2)
Crossfader | A/B balance (CROSSFADER CURVE) | xf_pos | works
SOUND COLOR FX SPACE, DUB ECHO, SWEEP, NOISE, CRUSH, FILTER | select (flashes); press flashing key = off | color_fx 4/5/3/2/1/0; off = COLOR zeroed and restored | works
PARAMETER | SC FX parameter | color_res | works
HEADPHONES MIX / LEVEL | cue/master balance; phones level | cue_mix (centre detent), cue_db −60…0 | works
X-PAD | touch = Beat FX on at that beat (1/16…4), slide changes; release = off; ON/OFF while touching keeps it on; if already on, only changes the parameter | as described (PITCH: −50…+100 %; REVERB: X-PAD = filter cut-off → `beat_fx_param`, reverb tone dark…bright, restored on release; the effect type change resets it) | works
BEAT ◀ ▶ | beat value 1/16…16 (FILTER/FLANGER/PHASER …64), REVERB %, PITCH % | beat_fx_time lists | works
AUTO/TAP | BPM mode AUTO/TAP | beat_fx_bpm 0 (AUTO from master deck) / manual; lit in TAP | works
TAP | taps (TAP mode) set BPM, beat → 1/1; TAP held + TIME = BPM | mean tap interval (2 s gap restarts); only in TAP mode | works
FX QUANTIZE | effects without breaking the beat | engage waits for master deck's next beat; lit | works
FX FREQUENCY LOW/MID/HI | bands the effect applies to (lit) | beat_fx_bands bits 1/2/4 | works
BEAT FX selector (14) | DELAY … HELIX | beat_fx_type (SLIP ROLL and ROLL both use engine ROLL) | works
BEAT FX channel selector | CF A, CF B, MIC1, MIC2, MIC1/2, AUX, 3, 1, 2, 4, MASTER | beat_fx_target 16/32/0/0/0/0/0/1/2/0/64 (positions without an app input give the effect no source) | works (MIC/AUX/CH3/CH4: no input)
TIME | ms per type range, REVERB %, PITCH % | log ms ↔ beats with the AUTO/TAP BPM | works
LEVEL/DEPTH | balance / depth | beat_fx_depth | works
BEAT FX ON/OFF | on/off, flashes when on | beat_fx_on, blinking; FX QUANTIZE | works
