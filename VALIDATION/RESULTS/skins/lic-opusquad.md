# lic-opusquad — OPUS-QUAD behaviour table
Source: OPUS-QUAD Instruction Manual DRI1795D (https://downloads.support.alphatheta.com/manuals/all-in-one-dj-systems/OPUS-QUAD/OPUS-QUAD_DRI1795D_manual.pdf),
pages 28–136. Unit file: apps/desktop/src/components/licensed/units/OpusQuadUnit.tsx. Test: scratchpad/oqtools/behave.cjs (37 checks, all pass in an earlier session; the wet low-pass on the XY-PAD was added afterwards: type-checked only, not covered by that script).
Format: control | manual | implementation (ids) | status

## Deck sections (left = DECK 1/3, right = DECK 2/4; every deck control acts on the section's selected deck)
DECK 1 / DECK 3 (DECK 2 / DECK 4) keys | select the deck the section controls; lit in the Deck Color | layer state; the lit key's ring/number in the deck colour; LOAD key, jog ring, deck display follow | works (3/4 disabled when the Booth runs 2 decks)
TRACK SEARCH ◀◀ | start of track; twice = previous track | seek 0 (Auto Cue point when on); 2× within 1.5 s = load previous Library track | works
TRACK SEARCH ▶▶ | next track | load next Library track (keeps playing if playing) | works
SHIFT + TRACK SEARCH ◀/▶ | call saved cue/loop points | seek + set_cue to previous/next memory cue (api.trackDetail cues); a saved loop is set (`loop_set` to `loop_end_frame`) | works
ACTIVE LOOP (rekordbox) | memory/hot loops set as Active Loop in rekordbox are played back: the loop is set automatically when playback reaches it (the flag is set in rekordbox; the unit only reads it) | the active flag is the library flag `cues[i].active` of the track detail (written with `api.setCueActive` by the units that can set it, e.g. SC6000 ◀ + saved-loop pad, FLX4/FLX10); one-time migration on load: ids from the old localStorage set `activeloops.<asset>` that are still saved loops get the flag, then the key is removed; the detail reloads on the `submotif:active-loops` window event; the first active saved loop (`loop_end_frame`) ahead of the playhead is armed in the engine (`loop_arm`), on load and after each one engages/exits (OpusQuadUnit.tsx DeckBrain, all four decks whether shown or not); no active-loop marker is drawn because the manual does not describe one: its only Active Loop text (p. 77) is "Set a saved loop as an Active Loop using rekordbox beforehand. 1 Load a track that has an Active Loop set. After the playback point passes the set point, loop playback automatically starts." (plus the note under "Deleting a saved loop": "If you delete a loop set as an Active Loop, the Active Loop is also deleted"); the waveform pages only say "Saved cue/loop points, Hot Cue/Loop points: Indicates cue/loop points" with marks above / below the waveform and "different colors for saved cue/loop points and Hot Cue/Loop points" — nothing on how an Active Loop is marked, so none is invented | implemented; flag from the library (type-check only; not run in the app here)
TRACK SEARCH held + jog | super fast track search | jog rotation while held steps tracks (0.6 turn-units per track) | works
Deck display | loop beats, beat-jump beats, Q + quantize value, A.CUE, track no., play mode, artwork, time (REMAIN/TIME, red <30 s), key (+shift), MT, tempo range, tempo %, MASTER, BPM, overall waveform | SScreen with live DeckView + trackDetail; messages flash; brightness = LCD Brightness (Deck) | works
HOT CUE A–H | empty: set (loop while looping); set: play from point; LED green (Hot Cue Color off) / per-cue colour (on), loops orange | api.setHotcue (during a loop with `loopEnd` = hot loop) / seek+play, hot loop `loop_set` (BEAT LOOP press cancels); LED strip green / colour table / orange | works
SHIFT + HOT CUE | delete | api.deleteCue | works
QUANTIZE | deck quantize on/off (red) | ui.quant; snaps cue/loop/hot cue to Quantize Beat Value; play quantize flag | works
SHIFT + QUANTIZE | Hot Cue call mode: keys with hot cues blink | toggles call mode (pads blink); hot cues are always auto-loaded in SUBMOTIF, so pressing just confirms | works
SHIFT | second functions | momentary per section | works
BEAT LOOP knob (turn) | loop length; during loop halves/doubles | ui.loopB 1/16…64; loop_set ×½/×2 | works
BEAT LOOP knob (press) | start beat loop / cancel loop | transport loop beats / loop_exit | works
SHIFT + BEAT LOOP press | loop from loop-in point | reloop | works
SHIFT + BEAT LOOP turn / SHIFT + BEAT JUMP ◀▶ | change beat-jump value | ui.jumpB 1/16…64 | works
LOOP IN | loop-in point (and cue while playing); hold = 4-beat loop; during loop = in adjust (jog), 10 s timeout | loop_set / loop 4 / jog → loop_set | works
SHIFT + LOOP IN (loop) | retrigger | seek loop start | works
LOOP OUT | loop-out point; during loop = out adjust (jog) | loop_set | works
BEAT JUMP ◀ ▶ | jump N beats; moves a playing loop | beat_jump / loop_set | works
SLIP REV (hold) | reverse while normal playback continues; release resumes | slip on + reverse on, released → reverse off (slip restored) | works
SHIFT + SLIP REV | reverse on/off | reverse toggle (lit) | works
CUE | paused = set cue; playing = back cue; hold = cue sampler; blinks when paused off the cue | cue_down / cue_up | works
SHIFT + CUE | save cue/loop; at saved point in standby = delete | api.addMemoryCue (during a loop with the loop end) / api.deleteCue | works
PLAY/PAUSE | play / pause (blinks when paused) | play (quantize) / pause | works
Jog wheel | Vinyl: top = scratch, rim = bend; Normal: bend; paused = frame search | SJog | works
SHIFT + jog | fast forward/reverse | scratch speed ×4 | works
Jog display | playback point, touch indicator (Vinyl), cue / hot-cue point marks | JogFace: rotating marker, white ring when Vinyl, orange cue mark, green hot cues | works
Jog ring illumination | Deck Color; Jog Ring Brightness off/1/2; blinks near the end (Jog Ring Indicator) | coloured ring, blink <30 s / faster <15 s | works
VINYL SPEED knob | stop/start speed in Vinyl mode (per Vinyl Speed Adjust Touch/Release/Touch&Release) | vinyl_brake / vinyl_start 0.05…3 s | works
VINYL | Vinyl / Normal jog mode (lit in Vinyl) | ui.vinyl → SJog vinyl | works
JOG FEEL | jog weight | jog sensitivity | works
BEAT SYNC | sync on/off; hold = Instant Doubles | sync / duplicate other section's track+position | works
MASTER | sync master | master | works
KEY SYNC | shift key to master's (same/dominant/subdominant/relative…, least change); press again = original | key_shift via Camelot math (lit while shifted) | works (needs analysed keys)
TEMPO | range ±6/±10/±16/WIDE (steps 0.02/0.05/0.05/0.5 %) | ui.range + quantised slider | works (WIDE −100 % limited to engine minimum 25 %)
MASTER TEMPO | keylock on/off; also resets key | keylock + key_shift 0 | works
TEMPO slider | tempo | rate | works
RESET + indicator | original speed regardless of slider | rate 1 while on, slider value held; indicator lit | works

## Screen module
WAVEFORM | waveform screen | page wave | works
BEAT FX | Beat FX screen (XY-PAD, HOLD, QUANTIZE, bank) | page beatfx | works
SHORTCUT / hold = UTILITY | settings | shortcut / utility lists (device-only items listed disabled) | works
SMOOTH ECHO knob | echo volume | level for send_return | works (implemented, approximate: echo = engine send/return LONG DELAY, 1-beat delay, fade over Beats)
SMOOTH ECHO ON / hold = SETTING | on/off (lit); settings: trigger HOT CUE/CUE/PAUSE/LOAD/CHANNEL FADER/CROSSFADER, Beats, beats-to-trigger (crossfader) | while on, on-air channels feed the send; trigger isolates the channel's send and fades the return | works (approximate)
Touch screen | browse / tag / playlist / search / source / info / key shift / grid adjust / mixer information display | HTML in SScreen | works
SOURCE | source screen | SUBMOTIF LIBRARY; USB1-3, LINK, CloudDirectPlay, SOFTWARE CONTROL listed disabled | works / USB etc disabled (USB/SD media, PC link)
BROWSE / PLAYLIST / TAG LIST | open screens (again = waveform) | api.listTracks / listCrates / "Tag list" crate | works
BACK (hold = top) | up a level | stack pop / root | works
TAG TRACK (hold on Tag List = remove) | add/remove tag | api.setCrateMembers on "Tag list" (≤100) | works
Smart rotary selector | turn = cursor (waveform: zoom; Grid Adjust: grid; Beat FX screen: effect); press = select / track menu (LOAD TO DECK 1–4 + play); hold = Alphabet/Page Jump or Grid Adjust | Enc | works
LOAD 1/3, LOAD 2/4 | load highlighted track to the section's deck; twice = Instant Doubles; Load Lock | api.loadDeck | works
USB 1 / USB 2 | storage ports | drawn, title NA | disabled (USB media)

## Mixer
ZONE level | ZONE output level | — | disabled (separate ZONE hardware output)
BOOTH level (−∞…0) | booth output | booth_db −60…0 | works ("Booth output: interface outputs 5/6")
MIC 1 LEVEL, MIC EQ HI/MID/LOW, OFF/ON/TALKOVER, MIC indicator | microphone | drawn | disabled (microphone input)
TRIM (−∞…+9, centre 0 dB) | input level | trim (bottom stop = off, `trim` −80, shown −∞) | works
EQ/ISO HI/MID/LOW | EQ −26…+6 / ISO −∞…+6 (EQ/ISO setting) | profile bands; EQ/ISO setting switches eq_profile 2/1 | works
Channel level indicator | pre-fader level | t.decks[c].peak | works
COLOR | per-channel Sound Color FX | color | works (no effect while no FX key is selected, as on the unit)
CUE (per channel) | headphone cue, lit white | cue | works
Channel fader | level (Channel Fader Curve) | fader; Smooth Echo CHANNEL FADER trigger | works
Crossfader | A/B balance (Crossfader Curve) | xf_pos; Smooth Echo CROSSFADER trigger | works
CROSSFADER ASSIGN A/THRU/B (screen) | per channel | xf_assign | works
Input selector CH3/CH4 (screen) | DECK 3/4, LINE, PHONO, Bluetooth | DECK only | LINE/PHONO/Bluetooth disabled (hardware inputs)
MASTER level (−∞…+5) | master | master_db | works
CLIP / master meters | clip blink, master level | master_peak | works
SOUND COLOR FX SPACE/DUB ECHO/CRUSH/SWEEP/NOISE/FILTER | select (blinks); again = off | color_fx 4/5/1/3/2/0; off stashes colour knobs | works
PARAMETER | effect parameter | color_res | works
Headphones MIX / LEVEL | cue/master balance, level | cue_mix, cue_db | works
Headphones Mono Split/Stereo (setting) | | output_mode 3/0 | works
FX SELECT | select Beat FX (14 types) | beat_fx_type (SLIP ROLL uses ROLL) | works
TAP (SHIFT = AUTO) | BPM by taps (≥3, beat → 1/1); hold+TIME ±1, hold+BEAT ±0.1 | beat_fx_bpm | works
BEAT ◀ ▶ | beat value 1/16…16 (FILTER/FLANGER/PHASER …64; REVERB %; PITCH −50…100) | beat_fx_time | works
TIME | ms parameter | beat_fx_time from ms ÷ beat | works
LEVEL/DEPTH | dry/wet | beat_fx_depth | works
ON/OFF | on/off, blinks when on; Quantize (screen) aligns to the beat | beat_fx_on | works
Beat FX channel selector (screen) | MIC / CH1–4 / MASTER | beat_fx_target 1/2/4/8/64 | works (MIC disabled)
XY-PAD / HOLD / QUANTIZE / Beat FX Bank (screen) | touch engages (X time — REVERB: X = filter cut-off, Y HPF/LPF), release off unless HOLD; 4 banks | X → beat value (REVERB: X → `beat_fx_param`, reverb tone dark…bright; restored on release, reset when the effect changes); Y on DELAY / ECHO / PING PONG / SPIRAL / REVERB / HELIX: upper half → wet high-pass `beat_fx_hpf` 0…1 (rising towards the top), lower half → wet low-pass `beat_fx_lpf` 0…1 (0 = off … 1 = 200 Hz, rising towards the bottom), both from the centre, the other one set to 0, FX bands full; both restored on release and reset on effect change; the other effects (TRANS, FILTER, FLANGER, PHASER, PITCH, ROLLs, VINYL BRAKE) have no wet filter in the engine, so there Y keeps selecting an FX frequency band (top ≥ 300 Hz, bottom ≤ 3 kHz; approximation, stated in the pad's title); the manual says only "Y: High-pass filter, low-pass filter" and does not say which half is which: top = HPF / bottom = LPF is this app's orientation; bank in localStorage | implemented, not fully verified (the wet low-pass is new; type-checked only, not run in the app; the earlier "engine has no wet low-pass" reason is gone)

## Settings (SHORTCUT / UTILITY)
Works: Time Mode, Auto Cue, Quantize Beat Value, Deck Color 1–4, Waveform Color (value only), Overall Waveform Display 2/4deck, LCD Brightness main/deck,
EQ/ISO, Channel Fader Curve, Crossfader Curve, Headphones Mono Split, Load Lock, Hot Cue Color, Overwrite Current Cue with Hot Cue, Vinyl Speed Adjust,
Play Mode (Single/Continue), Jog Ring Brightness, Jog Ring Indicator, On Air Display, Waveform Current Position, Waveform Divisions (value only).
Implemented (Audio Output category): Master Attenuator / Booth Monitor Attenuator 0/−6/−12 dB (`master_att` / `booth_att`), Master Peak Limiter On/Off (`master_limiter`).
Hot Cue Auto Load: always On (shown fixed). Disabled (device/hardware): My Settings, Zone/Zone Assign/Zone Attenuator, Rec/Track Mark, Channel Input Select Memory,
USB Output Level, Mic Output to Booth, Talkover Mode/Level, Wi-Fi, Bluetooth, Language,
Screen Saver, Power Management. Touch Cue / Touch Preview (headphone preview of another point) not available: touching the overall waveform only moves the
playback point while paused.
