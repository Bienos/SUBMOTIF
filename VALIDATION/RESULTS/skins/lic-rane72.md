# lic-rane72 — SEVENTY-TWO MKII behaviour table
Manual: Rane SEVENTY-TWO User Guide v1.3 (https://cdn.inmusicbrands.com/rane/seventy-two/Seventy-Two-UserGuide-v1.3.pdf; the MKII guide was not reachable — top-panel controls are the same set).
Format: control | manual | implementation (control ids / api) | status

## Deck channels (×2; deck 1 = channel/deck 0, deck 2 = 1)
Deck source knob | USB A/B, PH/CD, AUX | drawn | disabled (input selector: each channel plays its deck)
Deck LEVEL | pre-fader/pre-EQ level, meter beside | trim (−24…0 dB at 12 o'clock…+12) | works
Channel meter (8 LED) | level, red = clip (guide: pre-fader / pre-EQ) | t.decks[c].peak (real engine telemetry: max of L/R, taken after the channel EQ / colour filter and before the channel fader — the engine has no pre-EQ deck peak), thresholds −30…−0.5 dBFS | works (taken after EQ / filter instead of before; pre-EQ deck peak is listed under NEEDS)
HIGH / MID / LOW | EQ (full kill on the unit) | active EQ profile bands (profile 2 −26…+6, alt profile 1 kill), 0 dB at 12 o'clock | works
LP/HP | CCW low-pass, CW high-pass, 12:00 off | color (−1…+1) with color_fx = FILTER | works
CUE (above faders) | pre-fader cue, lit when on | cue | works
Channel fader | level | fader; REVERSE / DECK SWAP mapping kept with caps in place | works
## Front panel
DECK 1 / DECK 2 contour | channel-fader slope SLOW…FAST | fader_curve (slow start / linear / fast cut) — one engine curve shared by both decks | works (shared)
CROSSFADER contour | slow fade … sharp cut, centre = club | xf_curve (smooth / full-centre / sharp) | works
DECK 1 / 2 REVERSE | reverse fader polarity | local polarity, fader value flipped | works
CROSSFADER REVERSE | reverse crossfader | swaps xf_assign 1↔2 | works
DECK SWAP | swap left/right channel faders | left fader → deck 2, right → deck 1 | works
MIC 2 ON / LEVEL / TONE, MIC 1 ECHO | mic input | drawn | disabled (microphone input)
Headphone jacks, footswitch jack | connectors | artwork | n/a
## MIX column
MAIN + L/R meters | main level | master_db, t.master_peak | works
BOOTH | booth out level | booth_db (title: Booth output: interface outputs 5/6) | works
SESSION OUT | session out level | drawn | disabled (session line output / record out)
CUE LEVEL | cue level | cue_db | works
CUE MIX | cue ↔ program | cue_mix | works
SPLIT CUE | lit = split (cue L, program R) | output_mode 3/0 | works
## Mic 1 / session in / sampler column
MIC 1 LEVEL / TONE / ON-DUCK / ECHO, mic meter | mic input | drawn | disabled (microphone input)
SESSION IN level / CUE | line input | drawn | disabled (session line input)
SAMPLER LEVEL / LP-HP / EFFECTS, sampler meter | software sampler | drawn | disabled (software sampler not built)
## Touch screen, library
VIEW / MENU | toggle Waveform / Library; SHIFT (or hold) = main menu | page deck ↔ library; SHIFT + VIEW = menu page (device settings → NA text) | works (menu contents: device settings, NA)
EFFECTS / TAP | Effects view; SHIFT + repeated press = FX tempo tap, per channel (the deck in focus) | page effects; SHIFT taps set the FX tempo of the deck in focus (Touch FX deck arrows / the Effects view's D1 / D2 tempo fields choose it): beat_fx_unit_bpm = tapped BPM with beat_fx_tempo_deck −1 on the units serving that deck; AUTO = beat_fx_unit_bpm 0 + beat_fx_tempo_deck = that deck (tempo and beat phase follow the deck); clicking the focused deck's tempo field returns it to AUTO. The shared beat_fx_bpm is no longer written | implemented, not fully verified (new engine tempo routing; no real-app run)
BACK (×2) | previous screen / level | back to Waveform view (lit when another page is shown) | works (SHIFT+BACK Prepare area: no app equivalent → same as BACK)
LOAD / SCROLL (×2) | turn = browse (SHIFT fast), press = load to the deck | encoder: steps selection in api.listTracks(""), opens Library view; press = api.loadDeck(deck, id) (refuses while that deck plays) | works
Screen: Waveform view | time remaining, key, BPM, sync (SHIFT+tap), key lock (tap), hot cues | deck page: key (trackDetail.summary), remaining time, BPM×rate, SYNC (SHIFT+tap → sync), KEYLOCK tap, hot-cue colour strip + position bar with hot-cue marks, loop/slip/key shift flags, pad mode, level/filter/fader/meter, crossfader state | works (no scrolling waveform drawn)
Screen: Library view | list, selection | track list, selected row highlighted, tap to select | works
Screen: Effects view | banks A/B, FX slots, focus caret | banks with FX1–3/FLEX type + time (BEAT BREAK: PATTERN n), ON, focus ▸, depth, paddle state, routing chips 1 / 2 / S, per-deck tempo fields (D1 / D2: AUTO or tapped BPM) | implemented, not fully verified
Screen: Touch FX | deck arrows, X = Flex FX time, Y = HP up / LP down, release restores | touch page: deck select (also the deck in focus for TAP); X → beat-FX time of the armed slot of the bank routed to that deck (BEAT BREAK slot: sweeps pattern 1–16), engaged while touched; Y → the channel's colour filter (color: HP up / LP down, color_fx = FILTER, the guide says "applies a high pass/low pass Filter" — not the beat-FX unit's wet beat_fx_hpf / beat_fx_lpf), restored on release; the bottom-right field gives the bank's parameter knob focus | works
Pad mode display | pad functions for 5 s after a mode press | overlay with 8 pad labels (tap to dismiss) | works
## Effects (per bank A = deck 1, B = deck 2)
BANK A/B parameter knob | turn = edit focused parameter (time); press = FX select mode, turn = choose effect | encoder: turn = beat value of focused slot (1/16…16; size for reverb/shimmer, pitch for PITCH; BEAT BREAK slot: pattern number 1–16); press toggles FX-select (turn = effect type from the engine's 32 beat-FX types, incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK); SHIFT+turn = type; SHIFT + press on a BEAT BREAK slot = pattern editor (see Beat Breaker row) | implemented, not fully verified (BIT CRUSH has no time value — shown —; the engine's newer types 32–42 are not offered in the software list — no manual basis for their names; the Pad FX use two of them)
BEAT BREAKER pattern list + editor | Time parameter shows the pattern number; SHIFT + Parameter knob edits the pattern (turn = move, press = raise / lower a block, SHIFT + knob exits); only patterns 11–16 are saved at power-off | 16 patterns (bit mask per pattern, beat_fx_pattern 0–65535 on type 31); Time parameter / Touch FX X select the pattern (PATTERN n); SHIFT + press of the bank's parameter knob opens the 16-block editor on the Effects screen (aria Beat Breaker pattern editor; block buttons Pattern n block k: a click toggles it; with the knob, turn = move the cursor, press = raise / lower); the engine always re-strikes the four main beats, so blocks 1 / 5 / 9 / 13 are fixed; patterns 11–16 are written to localStorage (submotif.lic.rane72.beatbreaker), 1–10 are edited in memory only and return to their start values on restart | implemented, not fully verified — the factory patterns 1–10 are not published: none invented, patterns 1–3 hold the three documented examples (every beat 0x1111, every 8th 0x5555, every 16th 0xFFFF; which number holds which is this app's choice) and every other pattern the default every-beat pattern 0x1111
FX 1 / FX 2 / FX 3 | activate software effect in the chain (FX1 > FX2 > FX3 > Flex FX) | toggles that slot in the bank's chain and focuses it; lit when on. Bank A = engine beat-FX units 0–3, bank B = units 4–7 (FX 1, FX 2, FX 3, Flex FX each): an engaged deck's channel bit is OR-ed into beat_fx_target of every armed slot of the banks routed to it and the engine chains the units in unit order (FX1 > FX2 > FX3 > Flex of bank A, then of bank B), up to eight effects at once | implemented, not fully verified (the old two-unit limit is gone; chain order and eight-unit routing taken from engine code, not heard)
FLEX FX | activate internal effect | 4th slot of each bank, last in its chain (blue LED), engine unit 3 (bank A) / 7 (bank B) | implemented, not fully verified
Bank routing chips 1 / 2 / S | blue 1 / 2 / S icons route a bank to Deck 1, Deck 2, Sampler (default A → Deck 1, B → Deck 2; both banks can feed the same deck) | chips on the Effects view (aria Bank A routed to deck 2 …): toggle that bank's deck routing, drives beat_fx_target bits 1 / 2 of its units; S (sampler) disabled | 1 / 2 implemented, not fully verified; S disabled (the software sampler is not built)
DEPTH | Flex FX wet/dry | beat_fx_depth of every armed slot of the bank (the guide describes it for the Flex FX; it is applied to the whole bank chain as before) | works
Effects paddle (×2) | push away = latch, pull & hold = momentary, centre = off; LED | upper half click / ↑ = latch toggle, lower half hold / ↓ held = momentary; engages the deck: its channel bit goes into beat_fx_target of the armed slots of the banks routed to it (beat_fx_on, _type, _time, _depth, _bands 7, _pattern for BEAT BREAK, per-deck tempo as in the EFFECTS / TAP row); paddle bar lights while at least one effect sounds on the channel | implemented, not fully verified
TOUCH FX | opens Touch FX screen; LED bright when open | toggles touch page; lit while open | works
## Pads and pad modes (per deck)
Mode keys | press alternates top/bottom mode, LED colour per mode; SHIFT+AUTO LOOP = Manual Loop 2; SHIFT+others = custom/Flip | mode state per deck; LED colours white/green/dark blue/green/yellow/aqua/yellow/purple/green/red/green; SHIFT+AUTO LOOP = MAN LOOP 2; SHIFT+SAMPLER (Flip) / other custom modes → notify NA | works (custom modes / Flip: NA)
CUE mode pads | unlit = set hot cue, lit = jump, SHIFT+pad = delete; with Serato SLIP the timeline continues while you jump | api.setHotcue(asset, slot, position) / slip_jump hold on press, release on pad up (SLIP on: back to where the track would be; off: plain jump) / api.deleteCue; a hot cue stored as a loop starts that loop; pads lit in hot-cue colour | works (slip hot cue implemented)
PITCH PLAY pads | play from hot cue transposed, ranges Up/Middle/Down via PARAMETER, SHIFT+PARAM = key ±1, SHIFT+pad = choose hot cue | key_shift (deck) + seek to the chosen hot cue + play; layouts from the guide; original pitch pad white | works
AUTO LOOP pads | loop of 8 lengths; PARAMETER shifts the lengths; SHIFT+PARAM moves the loop | transport loop beats / loop_exit; window over 1/32…32; SHIFT+PARAM loop_set ± length | works
MANUAL LOOP (and 2) | 1–4 saved loops (save/activate/delete with SHIFT), 5 in, 6 out, 7 on/off, 8 reloop; PARAMETER halve/double; SHIFT+PARAM move | loop_set / loop_exit / reloop; saved loops are stored with the track as memory loops (api.addMemoryCue(start, end), SHIFT delete = api.deleteCue); a slot keeps the loop saved on it this session, otherwise slots fill in track order | implemented (saved loops persist with the track)
ROLL pads | momentary loop roll with slip return; PARAMETER shifts lengths | slip on + loop beats while held; release loop_exit (+ slip off) | works
PAD FX | top row selects Vinyl Brake / Backspin / Gate / Echo; bottom row triggers sizes 1–4 (blinks); Echo can be combined with one other effect, all others are exclusive, a new pad mode disables the active Pad FX of that deck | beat FX on the channel while held, on the highest free engine unit: VINYL BRAKE = type 35 ONE-SHOT BRAKE (1 / 2 / 4 / 8 beats — the guide gives no size values; slows once and ends silent, as the guide says, instead of the cyclic type 14) / BACKSPIN = type 42 BACK SPIN fade-out (plays backwards, speeds up, fades to silence, one-shot; 1 / 2 / 4 / 8 beats) / GATE = TRANS (1/8–1 beat) / ECHO = type 1 (1/4–1 beat); ECHO plus one non-echo pad sound together, a second non-echo pad replaces the first; changing the pad mode clears that deck's held Pad FX | implemented, not fully verified (types 35 / 42 are new engine voices; the size values are this app's choice)
SAMPLER pads | software sampler | drawn | disabled (software sampler not built)
FADER FX pads | 1–4 click flares, 5 Transformers, 6 2-to-1 Alternator, 7 Tri-forms, 8 Uzi | 5–8: TRANS rhythmic gate (1/4, 1/2, 1/3, 1/16 beat) on the channel while held, on a free engine beat-FX unit | 5–8 works (approximation); 1–4 disabled (no fader-pattern sequencer)
SLICER pads | 8 slices of the phrase; press plays slice, release resumes (slip); current slice lit; PARAMETER (and SHIFT) size | slip + loop_set over the slice from the beat grid while held; domain 2/4/8/16/32 beats | works (needs a grid)
TRANSPORT pads | 1/2 pitch bend −/+, 3/4 pitch fader −/+, 5 keylock (SHIFT INT/REL), 6 sync (SHIFT off), 7 cue, 8 play/pause | nudge ∓0.04 while held, rate ∓0.1 %, keylock, sync on/off, seek to cue, play/pause; LEDs keylock/sync/play | works (INT/REL: NA)
PARAMETER ◀ ▶ | per mode (see above) | per mode; no function in CUE / PAD FX / FADER FX / TRANSPORT (key disabled with that note); sampler → NA | works
SHIFT | held = second functions | latches for the next action (lit), or hold the computer's Shift key | works

Note (ADR-068 re-wiring): the FX section (banks on eight chainable beat-FX units, routing chips, per-deck tempo, BEAT BREAKER list / editor, Pad FX types 35 / 42,
combinable ECHO) is type-checked only; no Playwright or real-app run was done for it, so those rows are "implemented, not fully verified". New controls on the
Effects view: routing chips "Bank A / B routed to deck 1 / 2" (4 live) and "… routed to sampler" (2, disabled: software sampler not built), per-deck tempo fields
"Deck 1 / 2 FX tempo" (2), the Beat Breaker editor blocks "Pattern n block k" (16 per open editor, 4 of them fixed main beats) and the Touch FX parameter field.
