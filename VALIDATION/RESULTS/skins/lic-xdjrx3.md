# XDJ-RX3 (lic-xdjrx3) — control behaviour table
Source: XDJ-RX3 Operating Instructions XDJ-RX3_DRI1702C (downloads.support.alphatheta.com/manuals/all-in-one-dj-systems/XDJ-RX3/XDJ-RX3_DRI1702C_manual.pdf), pp. 19–121.
File: apps/desktop/src/components/licensed/units/Rx3Unit.tsx. Decks 1/2 = channels 1/2. "works" = bound to the engine/app; tested in the dev preview with scratchpad/rx3work/rx3test.cjs (35 checks pass; transport/api calls are mocked there).

control | manual | implementation | status
---|---|---|---
SOURCE | shows source screen | screen page "source": SUBMOTIF LIBRARY (selectable) + USB1/USB2/LINK greyed | works (USB sources disabled: USB media)
BROWSE / TAG LIST / PLAYLIST / SEARCH | open the browse / tag list / playlist / search screens | screen pages from api.listTracks / api.listCrates; Browse categories TRACK, ARTIST, BPM, KEY, PLAYLIST, HISTORY; Tag list = crate "Tag list"; Search = keyword input → api.listTracks(q); pressing the key again returns to the waveform screen; key lit while its page is shown | works
MENU/UTILITY | press: menu for the current screen; hold: UTILITY | press in a track list: sort menu (TITLE/ARTIST/BPM/KEY); in Tag List: TAGLIST MENU (REMOVE ALL TRACKS, CREATE PLAYLIST "TAG LIST nnn"); hold ≥0.8 s: UTILITY page | works
BACK | previous level; hold = top level | pops list level / closes menu, info, pages; hold → root level | works
TAG TRACK/REMOVE | add/remove track to Tag List; on Tag List screen hold removes; on waveform screen = loaded track | toggles membership of crate "Tag list" (max 100) for highlighted track or active deck's track; Tag List page: press shows hint, hold removes | works
Rotary selector | turn = cursor, press = select / track menu, hold = Alphabet/Page jump; waveform: turn = zoom, hold = Grid Adjust | Encoder: drag/wheel/arrows turn, click/Enter press, hold ≥0.8 s (Shift+Enter) second function; track menu CANCEL / LOAD TO DECK 1 / LOAD TO DECK 2 (loads and plays); jump mode (alphabet when sorted by text, page ±10 otherwise); waveform zoom 2…64 beats; Grid Adjust: 1 ms per detent, committed via api.correctGrid(shift) 0.7 s after the last turn; GRID ADJUST panel buttons <1/2, 1/2> (shift ½ beat), SNAP GRID(CUE) (set_downbeat at the cue), SHIFT GRID, RESET — see row "Grid Adjust buttons" | works
Grid Adjust buttons (screen) | p.75: [SNAP GRID(CUE)] "Moves the first beat position to a cue point."; [SHIFT GRID] "Applies the settings (Pitch Bend, etc.) adjusted during synchronization."; [<1/2], [1/2>] "Moves the beatgrid by 1/2 beat."; "Touch [RESET] to reset to the original beatgrid." | <1/2, 1/2>: api.correctGrid shift ∓½ beat; SNAP GRID(CUE): set_downbeat at the cue; SHIFT GRID: shift by the beat offset to the sync master (message NO SYNC MASTER without one); RESET: the inverse operations of this Grid Adjust session (kept per deck, cleared on track change / leaving GRID ADJUST) applied as new grid revisions, so "the original beatgrid" means the grid as it was when Grid Adjust was entered (earlier revisions stay in the library) | <1/2, 1/2>, SNAP GRID(CUE): works; SHIFT GRID, RESET: implemented, not verified (type-check only)
TRACK FILTER/EDIT | press narrows by conditions; hold = edit conditions | press toggles filter (BPM within ±6 % of the master deck, key related to master deck — conditions editable on hold page); key column green for related keys | works
SHORTCUT | shortcut settings screen | TIME, AUTO CUE, LOAD LOCK, QUANTIZE BEAT VALUE, VINYL SPEED ADJUST DECK1/2 + speed, LCD / JOG LCD brightness, EQUALIZER CURVE (eq_profile 2/1), QUANTIZE (EFFECT), HEADPHONES MONO SPLIT/STEREO (output_mode), CHANNEL FADER CURVE (fader_curve) | works
UTILITY page | settings | shortcut items + NEEDLE LOCK, HOT CUE COLOR, PLAY MODE (CONTINUE/SINGLE/REPEAT), ON AIR DISPLAY, VINYL SPEED ADJUST mode (TOUCH&RELEASE/TOUCH/RELEASE), MASTER ATTENUATOR / BOOTH MONITOR ATTENUATOR 0/−6/−12 dB (`master_att` / `booth_att`, value read back from the engine). Not shown (no app equivalent): language, MIC OUT TO BOOTH/REC, MIXER MODE, screen saver, calibration, power management | works; attenuators implemented / omitted
LOAD 1 / LOAD 2 | load highlighted track; twice = Instant Doubles | api.loadDeck; LOAD LOCK respected; double press within 0.7 s = Instant Doubles | works
Touch screen — waveform page | deck info, enlarged waveforms, Beat FX panel, pad status / Beat FX bank + X-PAD, deck panels, overall waveform | Waveform (enlarged, playhead at left quarter), DECK box touch = active deck, key, bars to next cue / loop beats; BEAT FX name, CH SELECT, BPM (green "TAP" in tap mode), ms, beat, QUANTIZE (white active / grey); ZOOM/GRID; STATUS/BEAT FX tabs; deck panel: on-air waves, title, track number (library order), play mode, QUANTIZE (red active/grey), A.HOT CUE, AUTO CUE (touch toggles), time (touch = REMAIN/TIME, hold = Auto Cue), tempo range + %, BPM + MASTER, overall waveform with needle search (NEEDLE LOCK blocks it while playing), playing-address bar blinking <30 s / faster <15 s | works
Countdown timer / INFO | timer; INFO = track details + Information Jump | touch cycles 15…120 min countdown (red < 5 min); INFO shows title/artist/BPM/key/time/format/loudness, touching ARTIST/BPM/KEY lists matching tracks | works
Master Rec timer | recording time | shown dim | disabled (record out to USB)
Beat FX Bank / X-PAD (screen) | register up to 4 Beat FX; X-PAD touch = on at that beat, release = off | 4 slots (saved in localStorage), trash = delete mode; X-PAD 1/16…4 (PITCH −50…+100 %), slide changes, ON/OFF while touching keeps it on; REVERB: X-PAD = filter cut-off → `beat_fx_param` (reverb tone, LOW…HIGH), restored on release; changing the effect resets it (−1) | works
MIC OFF/ON/TALK OVER, MIC indicator, EQ HI/LOW, MIC 1/2 LEVEL | microphone | drawn | disabled (microphone input)
USB 1/2 ports, indicators, USB STOP | USB storage | drawn | disabled (USB media)
MASTER REC (WAKE UP), TRACK MARK | record master to USB | drawn | disabled (record out)
LOOP IN/4 BEAT (IN ADJUST) | press = loop in (cue during playback); hold = 4-beat loop; in loop = IN ADJUST (±30 frames, 10 s timeout); SHIFT+press in loop = retrigger | press/hold 1 s; quantized; adjust via SEARCH ±½ frame; lit while loop-in pending/adjusting (blinks in adjust) | works
LOOP OUT (OUT ADJUST) | loop out; in loop = OUT ADJUST | loop_set from loop-in (or cue) to quantized position; adjust mode | works
RELOOP/EXIT | exit / reloop | loop_exit / reloop; lit during loop | works
CUE/LOOP CALL ◀ ▶ | call saved cue/loop; in loop = 1/2X, 2X | previous/next memory cue/loop: pause, seek, set cue; a saved loop is set (`loop_set` to `loop_end_frame`, PLAY starts it); in loop: loop length ×½ / ×2 | works
ACTIVE LOOP (rekordbox) | p.67 "Using Active Loop. Set a saved loop as an Active Loop using rekordbox beforehand. 1 Load a track that has an Active Loop set. After the playback point passes the set point, loop playback automatically starts." (the flag is set in rekordbox; the unit only reads it); p.69: "If you delete a loop set as an Active Loop, the Active Loop is also deleted." The manual describes the function only (no figure): it does not say how an active loop is marked on the waveform or overview | the active flag is the library flag `cues[i].active` of the track detail (written with `api.setCueActive` by the units that can set it, e.g. SC6000 ◀ + saved-loop pad, FLX4/FLX10); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; the detail reloads on the `submotif:active-loops` window event; the first active saved loop (`loop_end_frame`) ahead of the playhead is armed in the engine (`loop_arm`), on load and after each one engages/exits (Rx3Unit.tsx DeckSection). Display: no active-loop marker is drawn (the manual gives no appearance, so none is invented); once engaged the loop shows as a normal loop | implemented; flag from the library (type-check only; not run in the app here)
DELETE | delete called saved point | api.deleteCue of the memory cue/loop at the playhead | works
MEMORY | save cue / loop | api.addMemoryCue at the cue point; during a loop with the loop end (saved loop) | works
SLIP | Slip mode; lit, blinks while slip in use; load turns off | slip on/off; lit/blink from slip/slip_active; turned off on track load | works
QUANTIZE (deck) | snap points to beat | per-deck snap using the grid and QUANTIZE BEAT VALUE (1/8…1) | works
DIRECTION (REV) | reverse; Slip Reverse auto-cancels after 8 beats | reverse toggle, lit; with slip: timer 8 beats → reverse off | works
TRACK SEARCH |◀◀ ▶▶| | start of track / twice = previous; next track | seek 0 (or auto-cue point); next/previous by library order via api.loadDeck (continues playing if playing) | works
SEARCH ◀◀ ▶▶ | fast search; paused = frame search; adjust loop points; p.59 Super Fast Search: "Turn the jog wheel while pressing the [SEARCH] button to fast-forward or fast-reverse with extra speed." | held = scratch ×4; paused = ½-frame step then scan after 0.45 s; adjust mode steps loop point; while a SEARCH scan is held the jog's scratch speed is ×3 (clamped ±8; the manual gives no factor) | works; Super Fast Search implemented, not verified (type-check only)
SHIFT | modifier | momentary (lit while held): IN retrigger, pad delete (hot cue), Release FX latch, TAP → AUTO | works
CUE | set/return/cue sampler | cue_down / cue_up; lit at cue in pause, blinks otherwise in pause | works
PLAY/PAUSE | play/pause | play (quantize per deck QUANTIZE) / pause; lit playing, blinks paused; keeps Gate Cue playback | works
Jog wheel (–REV/+FWD) | Vinyl: touch top = scratch/stop, outer = bend; Normal: bend; paused = frame search | SJog (vinyl / normal from JOG MODE) | works
Jog display | SLIP, artwork / loop beats / beat jump, SYNC, playback point, VINYL, cue point, MASTER | ring legends lit by state, rotating playback point, cue indicator, artwork placeholder (no artwork in library), loop beats while looping, time otherwise; JOG LCD BRIGHTNESS | works
JOG ADJUST | jog weight | jog sensitivity 1.5−weight | works (approximation of mechanical weight)
VINYL SPEED ADJ. ON/OFF | enable stop/start speed in Vinyl mode | vinyl_brake / vinyl_start per deck from speed level (1…10 → seconds) and mode (TOUCH&RELEASE/TOUCH/RELEASE); 0 when off or in Normal mode; lit when on | works
JOG MODE (VINYL) | Vinyl / Normal; lit in Vinyl | toggle; lit | works
BEAT SYNC/INST.DOUBLES | sync; hold = Instant Doubles | press = sync toggle (lit); hold 1 s = copy other deck's track, position, sync, play | works
MASTER | set sync master | tr master; lit when master | works
TEMPO ±6/±10/±16/WIDE | slider range; p.55: "The adjustable range of [WIDE] is ±100%. The track stops when it's set to -100%." | cycles 6/10/16/WIDE(100); shown on screen; WIDE at ≤ −99.5 % → `pause` (the engine's minimum rate is 0.25, so the stop is a pause, as in the CDJ-3000 unit); −75…−99.5 % plays at 0.25× | works; WIDE −100 % stop implemented, not verified (type-check only)
MASTER TEMPO | key lock, lit | keylock toggle | works
TEMPO slider | playback speed | rate = 1 + x/100 (clamped ≥0.25); disabled while BEAT SYNC is on | works
PAD MODE HOT CUE (CALL/GATE CUE) | press = Hot Cue, again = Gate Cue; hold = call-up mode | modes; hold = message "HOT CUE AUTO LOAD: ON" (SUBMOTIF always loads all hot cues, so call-up has nothing to call) | works (call-up n/a)
PAD MODE BEAT LOOP (BEAT LOOP 2) | Beat Loop / Beat Loop 2 | modes | works
PAD MODE SLIP LOOP (RELEASE FX) | Slip Loop / Release FX | modes | works
PAD MODE BEAT JUMP (BEAT JUMP 2) | Beat Jump / Beat Jump 2 | modes | works
Pads — HOT CUE | set (quantized; during loop playback a loop is set instead), call + play (loop: loop playback starts), SHIFT = delete; lit green / rekordbox colours, loops orange; Slip Hot Cue (SLIP on, playing): plays from the cue while held, auto-cancel after 4 beats, returns to the background position | api.setHotcue (with `loopEnd`) / seek+play / `loop_set` / api.deleteCue; slip: `slip_jump` hold on press, release on pad up or after 4 beats | works
Pads — GATE CUE | play while held, return on release; PLAY keeps playing | seek+play on down, pause+seek back on up (hot loop: loop while held, exits on release) | works
Pads — BEAT LOOP / 2 | 1/4…32 / 3/4…9 beat loops; pad blinks during its loop; press again cancels | tr loop beats / loop_exit | works
Pads — SLIP LOOP | 1/16, 1/8, 1/4, 1/2, 1, 2, 1/3, 3/4 while held, slip underneath | slip on (if off) + loop; release = loop_exit (+ slip off) | works
Pads — RELEASE FX | V.BRAKE S/L, B.SPIN S/L, ECHO OUT, BUILD UP, MUTE, DUCKING while held; SHIFT = latch | V.BRAKE = vinyl_brake 0.6/2.4 s + pause; B.SPIN = reverse scratch winding down 0.5/1.5 s; ECHO OUT = 1-beat loop fading over 4 beats; BUILD UP = loop halving 4→1/16; MUTE = channel level 0; DUCKING = beat-synced dips fading over 8 beats (level changes via the channel gain while the fader cap stays put) | works (engine-built approximations of the effects)
Pads — BEAT JUMP / 2 | ±1,2,4,8 / ±1/2,2,4,16 beats; in loop = loop move | beat_jump or loop_set shift | works
TRIM ×2 | −∞…+9 | trim (−24…+9 dB; bottom stop = off, `trim` −80, shown −∞) | works
EQ/ISO HI/MID/LOW ×2 | EQ −26…+6 / ISO −∞…+6 (EQUALIZER CURVE) | profile bands (Booth: profile 2 EQ / 1 ISO), centre detent at 0 dB | works
COLOR ×2 | Sound Color FX amount | color −1…1 (stored while SC FX is off) | works
Channel level indicators, master L/R, CLIP | levels; CLIP blinks on overload | t.decks[c].peak, t.master_peak; CLIP blinks ≥ −0 dBFS | works
CUE ×2 | channel cue | cue toggle, lit orange | works
Master CUE | master monitor | master_cue toggle | works
Channel faders | level (curve per CHANNEL FADER CURVE) | fader 0…1 | works
CROSSFADER CURVE THRU / smooth / sharp | curve | THRU = xf_assign 0 both; else ch1 A, ch2 B with xf_curve 0/1 | works
Crossfader | balance | xf_pos | works
MASTER LEVEL | −∞…+5 dB | master_db −60…+5 | works
Input selectors DECK/LINE/PHONO ×2 | source | drawn at DECK | disabled (input selector — each channel plays its deck)
AUX OFF/LINE/PORTABLE, SIGNAL, AUX TRIM | AUX input | drawn | disabled (AUX input)
SOUND COLOR FX SPACE, DUB ECHO, SWEEP, NOISE, CRUSH, FILTER | select (selected key blinks), press again = off | color_fx 4/5/3/2/1/0; second press stores and zeroes COLOR, next press restores | works
PARAMETER | effect parameter | color_res | works
CUE (LINK) | Touch Preview (p.42): "Connect headphones … Press the [CUE (LINK)] button. Touch the waveform on the browse screen. Monitor the sound from the touched point with your headphones." | drawn | disabled (needs a host command that plays a library track on the cue bus from a given position: the engine has a cue-routed preview player (`PREVIEW_LOAD`, `SM_P_PREVIEW_ROUTE`; host `Live::preview_load(pcm, to_master=false)`), but the only Tauri command that feeds it, `audition(cache_key, …)`, plays rendered transition previews, not library tracks; this unit's browse screen also draws no preview waveform to touch)
MIXING | cue/master balance | cue_mix | works
Headphones LEVEL | phones level | cue_db | works
BOOTH MONITOR | booth level | booth_db −60…+6 (title "Booth output: interface outputs 5/6") | works
BEAT ◀ ▶ | beat fraction 1/16…16 (FILTER/FLANGER/PHASER …64); TAP held = BPM ±0.1 | beat_fx_time list; REVERB 1…100 %, PITCH −50…+100 % | works
TAP (AUTO) | tap ≥3 times = BPM (beat → 1/1); TAP+TIME = ±1; SHIFT+TAP = AUTO | beat_fx_bpm from mean tap interval (2 s gap restarts); lit while held | works
Beat FX selector (14) | DELAY … HELIX | beat_fx_type (SLIP ROLL and ROLL both use engine ROLL) | works
Beat FX channel selector | A, B, MIC, AUX, 1, 2, MASTER | beat_fx_target 16/32/—/—/1/2/64 | works (MIC, AUX positions: no input)
TIME | time in ms per type range | log ms ↔ beats with the AUTO/TAP BPM; REVERB %, PITCH % | works
LEVEL/DEPTH | balance (min = original) | beat_fx_depth | works
ON/OFF | on/off, blinks when on; Quantize (effect) | beat_fx_on, blinking; QUANTIZE (EFFECT) delays engage to the master deck's next beat | works
Rear/front: PHONES, BOOTH/MASTER outs | — | legend only | n/a
