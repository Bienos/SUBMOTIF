# CDJ-2000NXS2 (lic-cdj2000nxs2) — behaviour table
Source: CDJ-2000NXS2 Operating Instructions (DRI1290-A), extracted text `manuals/cdj2000nxs2.txt` (Part names p.13–18, Basic/Advanced operation p.20–31).
File: apps/desktop/src/components/licensed/units/Cdj2000Unit.tsx

control | manual | implementation | status
---|---|---|---
rekordbox key | browse rekordbox library on PC; device key flashes while its tracks are loaded | opens the Library (go "library"); flashes while a Library track is loaded | works
LINK key | browse media on other players (PRO DJ LINK) | — | disabled (USB/SD media on other players)
USB / SD / DISC keys | browse that medium | — | disabled (media slots / disc drive)
USB STOP, USB slot, SD slot, DISC EJECT, SD/USB indicators | media handling; USB STOP ends the medium (its track is unloaded) | USB STOP → api.unloadDeck when paused ("USB STOP: PAUSE FIRST" message while playing) | implemented (type-check only; not run in the app or Playwright here) — slots, DISC EJECT, indicators: disabled (media slots / disc drive)
TIME MODE / AUTO CUE | press: remain/elapsed; hold 1 s: auto cue on/off, [A.CUE] lights | press toggles REMAIN/ELAPSED; hold toggles auto cue: on load / track search the cue is set just before the first sound (analysed peak > ≈−36 dB) via set_cue (+seek when paused); A.CUE on the display | works
QUANTIZE | snap loop/hot cue/cue to beat; QUANTIZE shown on display | local quantize used for hot cues, loop in/out, real-time cue, PLAY; red LED + display | works
BROWSE (SEARCH hold) | browse screen / search | opens the Library (press and hold) | works
TAG LIST | tag list screen | opens the Library (the "Tag list" crate lives there) | works
INFO (LINK INFO hold) | details of loaded track / of tracks on linked players | INFO page on the display (title, artist, BPM, key, time, format, LUFS, cues, tag); hold: LINK INFO page listing the other decks (title, BPM, master/play state, from `decks`); key lights while open | works
MENU (UTILITY hold) | menu; "load previous tracks" (last 8); hold = UTILITY | press: previous-tracks page (last 8 tracks loaded on this deck, touch to load); hold: message "UTILITY: N/A" | works / UTILITY disabled (unit settings)
BACK | previous screen / top level | closes INFO/MENU/SHORTCUT page or beat-select; from the playback screen opens the Library browser | works
TAG TRACK / REMOVE | add/remove track to/from tag list | toggles the loaded track in crate "Tag list" (listCrates/createCrate/setCrateMembers); lit + ● on display when tagged; message | works
Rotary selector | cursor / zoom / grid adjust (hold) | turn = waveform zoom 2–32 beats (ZOOM mode); grid-adjust mode not implemented (would edit analysis revisions) | works (zoom)
TRACK FILTER / EDIT | filter track list by BPM/KEY/tags | opens the Library browser (filters there) | works (via Library)
SHORTCUT | shortcut screen: categories + player settings | SHORTCUT page: QUANTIZE, AUTO CUE, SINGLE/CONTINUE, JOG MODE, TEMPO RANGE, MASTER TEMPO, TRACK/PLAYLIST/SEARCH → Library; key lit while open | works
STANDBY indicator | lights in auto standby | never lit (no standby) | indicator only
VINYL SPEED ADJUST TOUCH/BRAKE | stop speed when jog top pressed / PAUSE; CW faster; VINYL mode only | vinyl_brake 0…6 s (CW = faster, full CW = instant), sent only in VINYL mode, 0 in CDJ mode; knob disabled in CDJ mode | works
VINYL SPEED ADJUST RELEASE/START | start speed on release / PLAY; VINYL mode only | vinyl_start 0…6 s, same rules | works
HOT CUE A–H | press: set (empty) / call (stored); during loop the loop is stored (HOT LOOP, plays as a loop when called); pads lit when stored; Slip Hot Cue with SLIP | setHotcue(…, loopEnd) at the snapped position (during loop: the loop, stored with the track) / seek or loop_set; SLIP + playback: slip_jump hold, release returns (hot loop: release loop_exit); lit in pad colour when stored | implemented (type-check only; not run in the app or Playwright here)
BANK (A–D / E–H) | switch banks | two bank keys, blue LED shows active bank, pads map to slots 0–3 / 4–7 | works
CALL/DELETE | call-out mode; hold + pad = delete | latch: stored pads flash, next pad press deletes (shift-click also deletes); press again cancels | works (latch instead of hold for mouse use)
DIRECTION lever FWD/REV | REV plays reverse, REV indicator lights; with SLIP: slip reverse auto-cancels after 8 beats, REV flashes | lever state FWD/REV (reverse transport); with SLIP on, reverse off after 8 beats at current BPM, REV indicator flashes until FWD | works
DIRECTION SLIP REV | slip reverse while held, regardless of SLIP | momentary: slip on (if needed) + reverse while held, then back | works
TRACK SEARCH ▶▶| | beginning of next track | loads the next track of the Library order (listTracks("")), keeps playing if playing | works
TRACK SEARCH |◀◀ | beginning of track; twice = previous track | seek to start (or auto-cue point); second press within 1.5 s loads the previous track | works
SEARCH ◀◀ ▶▶ | scan while held; paused at cue: ½-frame steps; IN/OUT ADJUST: move loop point | playing: scan while held; paused: ½-frame (1/150 s) step per press, scan if held; adjust mode: move loop in/out ½ frame within ±30 frames | works
CUE | back cue, set cue in pause, cue sampler; lights at cue, flashes when a new cue can be set | cue_down/cue_up; ring lit at cue, flashing when paused elsewhere | works
PLAY/PAUSE | play/pause; lit playing, flashing paused | play (quantize)/pause | works
IN/CUE (IN ADJUST) | loop in + real-time cue; hold 1 s = 4-beat loop; in loop: in-adjust (flashes fast, OUT off), auto return after 10 s | as described; adjust via SEARCH; 10 s timeout | works
LOOP OUT (OUT ADJUST) | loop out, start loop; in loop: out-adjust | loop_set from IN point (or cue point); out-adjust via SEARCH | works
RELOOP/EXIT | exit / reloop | loop_exit / reloop; LED lit in loop | works
4/8BEAT (LOOP CUTTER) | press 4-beat, hold 1 s 8-beat; in loop halves | as described | works
SLIP | slip mode; flashes in beat while background plays | slip toggle; LED blinks while slip active; slip cancelled when a track is loaded | works
CUE/LOOP CALL ◀ ▶ | call stored memory points before/after (cue + pause); stored loops start looping; in loop: LOOP 1/2X / 2X | memory cues from trackDetail: pause, seek, set_cue; memory loop (loop_end_frame) → set_cue + loop_set; in loop halve/double | implemented (type-check only; not run in the app or Playwright here)
DELETE | delete the called-out stored point (hold 5 s: disc data) | deletes the memory cue at the current position (the one called out); disc delete N/A | works
MEMORY | store cue / loop point; "MEMORY" message | addMemoryCue at the cue point (in loop: loop in + loop out, stored with the track); message on display | implemented (type-check only; not run in the app or Playwright here)
JOG ADJUST | jog load | jog sensitivity | works
JOG MODE + VINYL/CDJ indicators | VINYL: top scratches; CDJ: no scratch | SJog vinyl flag; indicators; also switches vinyl speed adjust on/off | works
Jog dial / jog display | scratch, bend, frame search, position display | SJog; display ring rotates with position, cue marker, remaining-time ring | works
BEAT SYNC / INST.DOUBLES | sync on/off; hold 1 s: play master's track from the same position | sync toggle; hold: loads the master deck's track (from `decks`), seeks to its extrapolated position, sync on, plays if master plays | works
BEAT SYNC MASTER | set as sync master | master | works
TEMPO ±6/±10/±16/WIDE | range; ±10 at power-on; WIDE ±100 % | cycles 6/10/16/100; WIDE −100 % → pause (track stops); −75…−99.5 % plays at the engine minimum 0.25× | works (WIDE ±100 % implemented, type-check only)
MASTER TEMPO | keylock; MT on display | keylock | works
TEMPO slider | tempo; disabled during sync | rate; disabled while synced, % shown grey | works
TEMPO RESET + indicator | original tempo regardless of slider; indicator lights | toggle; slider position held; yellow indicator | works
Touch display: LOOP MODE / beat select | beat select keys set auto beat loop; slip: hold for slip beat loop | LOOP MODE toggles beat keys 1/4…16 (loop beats); with SLIP on, release exits (engine slip returns) | works
Touch display: 1 BEAT ◀ ▶ | beat jump; moves loop in loop | beat_jump ±1 (engine moves the loop) | works
Touch display: phase meter, MASTER CLOCK | phase vs master | two rows: master's and this deck's beat in bar (from `decks`) | works
Touch display: beat countdown | bars/beats to next stored cue | bars.beats to next memory cue | works
Touch display: overall waveform (needle search) | touch to move, in pause (or vinyl jog pressed) | seek on touch while paused; message when playing | works
Touch display: SINGLE/CONTINUE | play mode | touch toggles; CONTINUE loads + plays the next Library track at track end | works
Touch display: TRACK, PLAYER, REMAIN/time, TEMPO/MT/SYNC, BPM (orange when master), KEY, ±range, LOOP length, QUANTIZE, A.CUE, hot-cue markers | display | shown from deck state / analysis | works
HOT CUE AUTO LOAD, phase-meter type, GRID ADJUST | settings / beat-grid edit | — | not implemented (grid edit would change analysis revisions; HOT CUE AUTO LOAD not implemented)
