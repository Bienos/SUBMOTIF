# lic-rane72 — SEVENTY-TWO MKII behaviour table
Manual: Rane SEVENTY-TWO User Guide v1.3 (https://cdn.inmusicbrands.com/rane/seventy-two/Seventy-Two-UserGuide-v1.3.pdf; the MKII guide was not reachable — top-panel controls are the same set).
Format: control | manual | implementation (control ids / api) | status

## Deck channels (×2; deck 1 = channel/deck 0, deck 2 = 1)
Deck source knob | USB A/B, PH/CD, AUX | drawn | disabled (input selector: each channel plays its deck)
Deck LEVEL | pre-fader/pre-EQ level, meter beside | trim (−24…0 dB at 12 o'clock…+12) | works
Channel meter (8 LED) | level, red = clip | t.decks[c].peak, thresholds −30…−0.5 dBFS | works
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
EFFECTS / TAP | Effects view; SHIFT + repeated press = FX tempo tap | page effects; SHIFT taps → beat_fx_bpm (tap on the screen's TAP/AUTO field returns to AUTO) | works
BACK (×2) | previous screen / level | back to Waveform view (lit when another page is shown) | works (SHIFT+BACK Prepare area: no app equivalent → same as BACK)
LOAD / SCROLL (×2) | turn = browse (SHIFT fast), press = load to the deck | encoder: steps selection in api.listTracks(""), opens Library view; press = api.loadDeck(deck, id) (refuses while that deck plays) | works
Screen: Waveform view | time remaining, key, BPM, sync (SHIFT+tap), key lock (tap), hot cues | deck page: key (trackDetail.summary), remaining time, BPM×rate, SYNC (SHIFT+tap → sync), KEYLOCK tap, hot-cue colour strip + position bar with hot-cue marks, loop/slip/key shift flags, pad mode, level/filter/fader/meter, crossfader state | works (no scrolling waveform drawn)
Screen: Library view | list, selection | track list, selected row highlighted, tap to select | works
Screen: Effects view | banks A/B, FX slots, focus caret | banks with FX1–3/FLEX type+time, ON, focus ▸, depth, paddle state, tempo AUTO/TAP | works
Screen: Touch FX | deck arrows, X = Flex FX time, Y = HP up / LP down, release restores | touch page: deck select; X → beat-FX time of the armed slot (engaged while touched), Y → color (HP/LP) on that channel, restored on release | works
Pad mode display | pad functions for 5 s after a mode press | overlay with 8 pad labels (tap to dismiss) | works
## Effects (per bank A = deck 1, B = deck 2)
BANK A/B parameter knob | turn = edit focused parameter (time); press = FX select mode, turn = choose effect | encoder: turn = beat value of focused slot (1/16…16; size for reverb/shimmer, pitch for PITCH); press toggles FX-select (turn = effect type from the engine's 32 beat-FX types, incl. TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH, REV ROLL, BEAT BREAK); SHIFT+turn = type | implemented (BIT CRUSH / BEAT BREAK have no time value — shown —; the mixer's Beat Breaker pattern list / pattern editor is not built: BEAT BREAK uses the engine's default pattern)
FX 1 / FX 2 / FX 3 | activate software effect in the chain (FX1 > FX2 > FX3 > Flex FX) | toggles that slot in the bank's chain and focuses it; lit when on; bank A (deck 1) and bank B (deck 2) run on the engine's two beat-FX units (FX 1 / FX 2) at the same time, a two-effect chain on one deck runs stacked (FX 1's output through FX 2) | implemented (at most two different effects sound at once — the engine has two beat-FX units; beyond that the newest request's chain wins)
FLEX FX | activate internal effect | 4th slot, last in the chain (blue LED), same as above | implemented (same two-unit limit)
DEPTH | Flex FX wet/dry | beat_fx_depth of the bank | works
Effects paddle (×2) | push away = latch, pull & hold = momentary, centre = off; LED | upper half click / ↑ = latch toggle, lower half hold / ↓ held = momentary; routes the bank's chain to the channel: each effect on engine FX 1 / FX 2 (beat_fx_on, _type, _time, _depth, _target bit 1<<deck, bands 7; an identical effect on both decks shares one unit); paddle bar lights while an effect sounds on the channel; the Effects view lists FX1 / FX2 and their channels | implemented (two engine units: more than two different effects at once → the newest paddle / Touch FX / Pad FX request's effects)
TOUCH FX | opens Touch FX screen; LED bright when open | toggles touch page; lit while open | works
## Pads and pad modes (per deck)
Mode keys | press alternates top/bottom mode, LED colour per mode; SHIFT+AUTO LOOP = Manual Loop 2; SHIFT+others = custom/Flip | mode state per deck; LED colours white/green/dark blue/green/yellow/aqua/yellow/purple/green/red/green; SHIFT+AUTO LOOP = MAN LOOP 2; SHIFT+SAMPLER (Flip) / other custom modes → notify NA | works (custom modes / Flip: NA)
CUE mode pads | unlit = set hot cue, lit = jump, SHIFT+pad = delete; with Serato SLIP the timeline continues while you jump | api.setHotcue(asset, slot, position) / slip_jump hold on press, release on pad up (SLIP on: back to where the track would be; off: plain jump) / api.deleteCue; a hot cue stored as a loop starts that loop; pads lit in hot-cue colour | works (slip hot cue implemented)
PITCH PLAY pads | play from hot cue transposed, ranges Up/Middle/Down via PARAMETER, SHIFT+PARAM = key ±1, SHIFT+pad = choose hot cue | key_shift (deck) + seek to the chosen hot cue + play; layouts from the guide; original pitch pad white | works
AUTO LOOP pads | loop of 8 lengths; PARAMETER shifts the lengths; SHIFT+PARAM moves the loop | transport loop beats / loop_exit; window over 1/32…32; SHIFT+PARAM loop_set ± length | works
MANUAL LOOP (and 2) | 1–4 saved loops (save/activate/delete with SHIFT), 5 in, 6 out, 7 on/off, 8 reloop; PARAMETER halve/double; SHIFT+PARAM move | loop_set / loop_exit / reloop; saved loops are stored with the track as memory loops (api.addMemoryCue(start, end), SHIFT delete = api.deleteCue); a slot keeps the loop saved on it this session, otherwise slots fill in track order | implemented (saved loops persist with the track)
ROLL pads | momentary loop roll with slip return; PARAMETER shifts lengths | slip on + loop beats while held; release loop_exit (+ slip off) | works
PAD FX | top row selects Vinyl Brake / Backspin / Gate / Echo; bottom row triggers sizes 1–4 (blinks) | beat FX VINYL BRAKE (1–8 beats) / BACK SPIN (engine 25, 1 / 2 / 4 / 8 beats — the guide gives no size values) / TRANS gate (1/8–1 beat) / ECHO (1/4–1 beat) on the channel while held | works; Backspin implemented (engine spin slows to a stop, the guide's spin 'speeds up' then fades — approximated)
SAMPLER pads | software sampler | drawn | disabled (software sampler not built)
FADER FX pads | 1–4 click flares, 5 Transformers, 6 2-to-1 Alternator, 7 Tri-forms, 8 Uzi | 5–8: TRANS rhythmic gate (1/4, 1/2, 1/3, 1/16 beat) on the channel while held | 5–8 works (approximation); 1–4 disabled (no fader-pattern sequencer)
SLICER pads | 8 slices of the phrase; press plays slice, release resumes (slip); current slice lit; PARAMETER (and SHIFT) size | slip + loop_set over the slice from the beat grid while held; domain 2/4/8/16/32 beats | works (needs a grid)
TRANSPORT pads | 1/2 pitch bend −/+, 3/4 pitch fader −/+, 5 keylock (SHIFT INT/REL), 6 sync (SHIFT off), 7 cue, 8 play/pause | nudge ∓0.04 while held, rate ∓0.1 %, keylock, sync on/off, seek to cue, play/pause; LEDs keylock/sync/play | works (INT/REL: NA)
PARAMETER ◀ ▶ | per mode (see above) | per mode; no function in CUE / PAD FX / FADER FX / TRANSPORT (key disabled with that note); sampler → NA | works
SHIFT | held = second functions | latches for the next action (lit), or hold the computer's Shift key | works
