# lic-cdj3000x — CDJ-3000X behaviour table
Source: CDJ-3000X Instruction Manual (English), copy hosted at allfordj.ru
(rukovodstvo_polzovatelya_alphatheta_cdj_3000x.pdf → manuals/cdj3000x/ru.pdf, text in ru.txt): Part names p.13–16, Jog display p.27,
Playback p.69–75, Cueing p.76–78, Looping p.79–83, Hot Cue p.84–87, Quantize p.88, Beat Jump p.89–90, Slip p.91–92, Beat Sync p.93–94,
Beatgrid p.95, Key Sync p.96, Key Shift p.97, Settings p.100–112. Implementation: apps/desktop/src/components/licensed/units/CdjUnit.tsx.
Status: works = implemented and bound (verified here: type-check, preview screenshot, Playwright aria/API-call test; the engine response itself is
mocked in the preview, so the transport effect is implemented, not verified on audio); disabled = NA(reason).

control | manual | implementation | status
--- | --- | --- | ---
PLAY/PAUSE | pause: play; playback: pause; Vinyl mode pause slows (Vinyl Speed Adjust); Slip Pause in Vinyl mode keeps background playback | tr play{quantize}/pause; Vinyl+SLIP: scratch hold at speed 0 (engine slip shadow) and release on next press; LED lit playing, blinks paused | works
CUE | pause: set cue (quantized); playback: back to cue + cue standby; hold at cue: Cue Point Sampler; PLAY while held continues | tr cue_down/cue_up (engine semantics match); LED lit at cue standby, blinks paused elsewhere | works
SEARCH ◀◀ ▶▶ | playback: fast reverse/forward while held; pause: Frame Search; IN/OUT ADJUST: moves the loop point; + jog: Super Fast Search | playing: scratch ±4 while held; paused: seek ±1/75 s, auto-repeat while held; adjust mode: loop_set moves IN/OUT; jog speed ×3 while held | works
TRACK SEARCH |◀◀ ▶▶| | ▶▶|: next track; |◀◀: start of track, twice in succession: previous track; + jog: Super Fast Track Search | seek 0 / double press <1 s → previous; next/previous of the current folder (last browsed list, else api.listTracks("") order, Track Filter applied) via api.loadDeck; held + jog cycles tracks | works
SLIP REV / FWD / REV lever | SLIP REV (spring): reverse with slip even if Slip off, returns on release; REV: reverse (Slip Reverse when Slip on); lights during reverse | SLIP REV onDown/onUp: slip on (if off) + reverse, release: reverse off then slip restored; FWD/REV: tr reverse; lever paddle moves + red light | works
BEAT JUMP ◀ ▶ | jump by Beat Jump Beat Value (1/2…64, default 16); during a loop: Loop Move; CALL/DELETE + BEAT JUMP: change value | tr beat_jump ±value (engine moves the loop while looping); with CALL/DELETE held: value down/up (persisted setting) | works
4 BEAT LOOP (1/2X) | 4-beat loop from the press point; during loop: halve | tr loop 4 / loop_set half length | works
8 BEAT LOOP (2X) | 8-beat loop; during loop: double | tr loop 8 / loop_set double length | works
LOOP IN/CUE (IN ADJUST) | playback: sets loop-in and the cue point; hold: 4-beat loop; during loop: IN ADJUST (search/jog move the point; press again or 10 s idle ends) | onDown hold 600 ms → loop 4; short: loopIn=snap(pos) + set_cue; during loop toggles IN ADJUST (blinks), 10 s timeout; jog/search reroute to the point | works
LOOP OUT (OUT ADJUST) | sets loop-out → loop plays; during loop: OUT ADJUST | loop_set(in, snap(pos)); during loop toggles OUT ADJUST | works
LOOP RELOOP/EXIT | exit loop; again: reloop from loop-in | tr loop_exit / reloop; lit during loop | works
HOT CUE A–H | press empty: set (during loop: set a loop); press set: play from point (loop: loop plays); Slip Hot Cue/Loop while held with SLIP; Gate Cue (setting) while held from pause; Smart Cue (setting) sets the cue point; colours: Hot Cue Color Off = green cue / orange loop, On = pad colour; unlit when empty | api.setHotcue(…, loopEnd) — a HOT LOOP is stored with the track (loop_end_frame); call: seek / loop_set, play when paused; SLIP + playback: transport slip_jump hold on press, release returns to the slip playhead (hot loop: loop_set, release loop_exit); gate: play while held then pause back at the point; set_cue when Smart Cue | implemented (type-check only; not run in the app or Playwright here)
CALL/DELETE | held + HOT CUE: delete; held + BEAT JUMP: change value; with Hot Cue Auto Load Off: pads with uncalled cues blink, press calls them up | tap latches "held" (lit); pad → api.deleteCue (Shift+click also deletes); BEAT JUMP → value; call-up mode when Hot Cue Auto Load is Off | works (hold emulated as a latch: a pointer can't hold two buttons)
SLIP | toggles Slip mode, lit when on, blinks while slip in use; loading a track turns it off; Slip Flashing blinks the slip-capable buttons | tr slip; blink from slip_active; turned off on load; Slip Flashing setting blinks pads/loop buttons | works
QUANTIZE | toggles; screen shows QUANTIZE + beat value (1/8…1 beat setting) | local quantize; snap() to the Quantize Beat Value subdivision of the grid for cue/loop/hot cue; play quantize flag | works
USB1/USB2 ports, indicators, STOP | USB media; USB STOP ends the medium (its track is unloaded); not during playback | ports/indicators drawn; STOP → api.unloadDeck (the Library stands in for the medium); disabled during playback (Eject Lock message) | implemented (type-check only; not run in the app or Playwright here) — ports themselves: disabled (USB media slots)
Touchscreen | waveform screen, browse screens, settings | SScreen: header (BEAT LOOP/KEY SHIFT/BEAT JUMP touch keys), flags, enlarged + overall waveform, PLAYER/TIME-REMAIN/TEMPO/BPM/KEY; list pages | works
Overall waveform touch | pause (or jog top held in Vinyl mode): move the playback point; playback: Touch Cue on a PRO DJ LINK mixer | seek only when paused / jog touched; during playback shows the reason | works; Touch Cue not available (needs a PRO DJ LINK mixer cue path)
BEAT LOOP (screen) | choose beats → loop; with SLIP: loop while touched (Slip Beat Loop) | buttons 1/4…32 → tr loop; pointer-up exits when SLIP on | works
KEY SHIFT (screen) | −/+ one semitone, RESET | api.setControl("key_shift", n, ±12) | works
BEAT JUMP (screen) | choose beats → jump | tr beat_jump + sets the Beat Jump value | works
SOURCE | SOURCE screen | page "source": SUBMOTIF Library (the app's only source) | works
BROWSE | BROWSE screen | page "browse": api.listTracks("") (Track Filter applied); touch/rotary press loads | works
TAG LIST | TAG LIST screen; MENU there: delete all | crate "Tag list" members; MENU short press → REMOVE ALL TRACKS | works
PLAYLIST | Playlist screen | crates as playlists → tracks | works
SEARCH | Search screen | text input → api.listTracks(query) | works
MENU | press and hold: UTILITY; press: closes UTILITY / Tag List menu | hold 600 ms → UTILITY page (Eject/Load Lock, Quantize/Beat Jump values, Hot Cue Auto Load, Gate Cue, Smart Cue, Vinyl Speed Adjust, Hot Cue Color, Play Mode, LCD/Jog LCD brightness, Slip Flashing, Jog Ring Indicator; persisted) | works (device-only utility items such as language, PRO DJ LINK, MIDI channel, screen saver are not reproduced)
BACK | returns to the next level up | popup/grid/crate→playlist/filter→browse/page→waveform | works
TAG TRACK/REMOVE | waveform: registers the loaded track; lists: toggles the highlighted track; Tag List: press and hold removes | crate "Tag list" via api.listCrates/createCrate/setCrateMembers; ✓ shown on screen | works
Rotary selector | rotate: cursor / waveform zoom; press: select; hold on waveform: Grid Adjust (rotate shifts grid; SNAP GRID(CUE), <1/2 1/2>, ×2 ×1/2, Enlarge/Reduce 1 ms) | SKnob (cursor/zoom/grid ms) + centre press push; api.correctGrid ops | works (grid RESET not offered: no reset op; CONFIRM offered)
TRACK FILTER/EDIT | press: narrow by conditions; hold: edit screen | toggles filter (lit) for browse/tag/playlist/search/track search; hold → conditions BPM ±6% of master, KEY compatible with master | works
SHORTCUT | SHORTCUT screen | page with Time Mode, Auto Cue, Hot Cue Auto Load, Smart Cue, Gate Cue, Quantize/Beat Jump values, Vinyl Speed Adjust, LCD/Jog LCD brightness, Waveform Current Position; Device information | works (Waveform Color, Waveform Divisions, Image On-Jog, My Settings LOAD/SAVE not reproduced)
VINYL SPEED ADJUST | Vinyl mode start/stop speed; clockwise = slower; applies to Touch / Release / Touch&Release per Utility | vsa 0…1 → 0…3 s to vinyl_brake (Touch) and/or vinyl_start (Release); CDJ mode sets both 0; knob disabled in CDJ mode | works
CUE/LOOP CALL ◀ ▶ | call previous/next saved cue/loop; during loop: halve/double | memory cues (role memory) sorted; set_cue + cue standby (cue_down/up) or seek when paused; memory loop (loop_end_frame from the library) → loop_set; loop: 1/2X/2X | implemented (type-check only; not run in the app or Playwright here)
DELETE | deletes the called-up saved cue/loop | api.deleteCue of the memory cue at the cue point / loop-in | works
MEMORY | saves the cue point, or the loop | api.addMemoryCue(cue point) / api.addMemoryCue(loop in, loop out) — memory loops persist with the track | implemented (type-check only; not run in the app or Playwright here)
ACTIVE LOOP (rekordbox) | a memory/hot loop set as Active Loop in rekordbox is set automatically when playback reaches it; RELOOP/EXIT cancels; flag set in rekordbox, not on the player | the active flag is the library flag `cues[i].active` of the track detail (written with `api.setCueActive` by the units that can set it, e.g. SC6000 ◀ + saved-loop pad, FLX4/FLX10); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; the detail reloads on the `submotif:active-loops` window event; the first active loop ahead of the playhead is armed in the engine (`loop_arm`), on load and after each one engages/exits | implemented (type-check only; not run in the app or Playwright here)
JOG MODE | Vinyl / CDJ | vinyl state → SJog vinyl | works
VINYL/CDJ indicator | lit for the selected mode | text colours | works
JOG FEEL | jog weight | SJog sensitivity 1.5 − knob (heavier = less movement per drag) | works (weight emulated as sensitivity)
MASTER | sets the sync master; pressing on the master hands it over | tr master when not master; lit when master | works (releasing master from the same deck isn't offered by the engine command; another deck's MASTER takes it)
KEY SYNC | key with least change among same/dominant/subdominant/relative… of the master; KEY SYNC or MASTER TEMPO resets | Camelot maths → key_shift; lit while active; press again resets | works
BEAT SYNC / INST. DOUBLES | press: toggle Beat Sync (slider locked; off keeps tempo until slider matches); hold: Instant Doubles; Pitch Bend on a non-master releases sync | tr sync; slider takeover after release; hold → api.loadDeck(master track) + seek to master position + sync + play; jog nudge on non-master → sync off | works
TEMPO ±6/±10/±16/WIDE | cycles range; units 0.02/0.05/0.05/0.5%; WIDE ±100%, −100% stops | RANGES 6/10/16/100; slider quantised to the unit; −100% → pause; −75…−99.5% plays at the engine minimum 0.25× | works
MASTER TEMPO | toggles Master Tempo (lit); resets Key Sync/Shift | tr keylock; resets key shift first if shifted | works
TEMPO slider | +/- speed; locked by Beat Sync | slider state; tr rate unless sync/Tempo Reset | works
TEMPO RESET + indicator | original speed regardless of slider; indicator lit | toggle; rate 1 while on, slider again when off | works
Jog wheel / ring illumination | pitch bend (ring), scratch (top, Vinyl), frame search (pause), Super Fast Search/Track Search; ring blinks near the end (Jog Ring Indicator) | SJog via jogTr (reroutes adjust/search/track search/sync release); ring blinks in the last 30 s | works
Jog display | SLIP, SYNC, VINYL, MASTER indicators; artwork; playback point indicator (turns in playback, stops on pause); cue/loop/hot cue point indicator | JogFace: indicators lit by state, playback notch rotates with position, cue marker at the cue point angle, Jog LCD Brightness | works (artwork: gradient placeholder, the library has no artwork)
Power | power | drawn | disabled (power)
NFC login (front) | login | not drawn on the top panel | n/a
