# lic-sl1210mk7 — SL-1210MK7 behaviour table
Sources: shared MK7 Owner's Manual (gear4music copy https://r2.gear4music.com/media/48/481053/download_481053.pdf → sl12work/g4m.txt; Parts Name p. 8, Operation settings p. 17, Playing records p. 18–19, Pitch control p. 20), cross-checked against the European-region MK7 operating instructions (SL-1210MK7R edition, 2020, https://cdn.korn.eu/documents/product/275020_m.pdf → sl1210work/korn.txt: same parts, same DIP switches 1/3/4/5–8, same reverse / 78 rpm / cue-lever / pitch text, spec 33⅓/45 + 78 with switch, ±8/±16 %, 1.8 kg·cm, 0.7 s build-up).
Model relationship: the SL-1210MK7 is the European/UK model number of the black SL-1200MK7 (-K); finish, panel and controls are identical (Panasonic JP release news.panasonic.com/jp/topics/204210: SL-1200MK7 -K black / -S silver, same functions; Technics UK product page technics.com/uk/products/dj-series/sl-1210mk7.html; retailer photos show "SL-1210MK7" printed after DIRECT DRIVE TURNTABLE SYSTEM). The unit file copies Sl1200Unit.tsx and changes only the printed model name, the SVG id prefix (sl1210-) and the DIP storage key (sl1210.<deck>.dip), so every row below is the SL-1200MK7 implementation.
Check: /tmp/claude-0/s/540642663294/scratchpad/sl1210tools/behave.cjs — 25/25 assertions pass (incl. recorded set_control vinyl_start/vinyl_brake values).

control | manual says | implementation (control ids) | status
---|---|---|---
ON/OFF (rotary power) | turns the unit on; strobe lights, 33⅓ auto-selected, [33] lights | drawn in the ON position | disabled (power)
Strobe light | lit while on; LED colour red/blue by DIP 1 | always lit; red or blue glow on the strobe rim (DIP 1) | works
Strobe dots (4 rows) | rows appear stationary at +6.4 / +3.3 / 0 / −3.3 % pitch (outer → inner) | rows of 169/174/180/186 dots drift at (platter − row speed) from the deck's true rate, so the matching row stands still | works
START-STOP | starts the platter (0.7 s to 33⅓ at factory torque); press again: electronic brake stops it | play / pause (tr play / pause); vinyl_start = torque time × speed factor, vinyl_brake = brake time × speed factor (api.setControl, deck n) | works
Reverse play (speed button(s) + START-STOP) | with REV enabled: while rotating, speed + START-STOP → reverse at that speed; again → normal; START-STOP during reverse stops, next start is forward; from stop: speed + START-STOP starts reverse | 33/45 held (multi-touch) or Shift + START·STOP → tr reverse on/off (+ play from stop); plain stop clears reverse | works (needs DIP 3 REV ON; SUBMOTIF preset ON)
33 speed button + LED | selects 33⅓; indicator lights | base ×1, rate = base × (1 + pitch %) (tr rate); LED lit when selected | works
45 speed button + LED | selects 45; indicator lights | base ×1.35; LED lit | works
33 + 45 together (78 rpm) | with 78 enabled: press both at the same time → 78 rpm, both LEDs lit | both held, or second press within 0.35 s of the first → base ×2.34 (engine rate range 0.25…3); both LEDs lit | works (needs DIP 4 78 ON; SUBMOTIF preset ON)
Speed LED blinking (platter removed) | indicator blinks if START-STOP pressed with platter removed | — (platter cannot be removed) | n/a
Pitch range select (×2) + LED | ×2 lit = ±16 %, off = ±8 % | toggles range 8 ↔ 16; fader keeps its position so pitch scales; LED lit at ±16 | works
PITCH ADJ fader | adjusts pitch ±8 % or ±16 % (−8 at top, +8 at bottom, centre 0) | SFader, invert, centre detent; tr rate = base × (1 + pos × range / 100); follows external rate changes | works
RESET button + RESET LED (0 position) | LED on: plays at preset 33⅓/45/78 regardless of PITCH ADJ; LED off: fader active | toggles reset; LED lit; sends base rate, fader ignored until off | works
LED colour (DIP 1) | OFF red (factory), ON blue: strobe, speed, ×2, RESET LEDs | software SETTINGS page switch 1 recolours all those LEDs | works
DIP 2 | not described | shown, not switchable | n/a (not described in manual)
REV setting (DIP 3) | enable/disable reverse playback, factory OFF | SETTINGS switch 3; SUBMOTIF preset ON | works
78 setting (DIP 4) | enable/disable 78 rpm, factory OFF | SETTINGS switch 4; SUBMOTIF preset ON | works
Torque TQ1/TQ2 (DIP 5/6) | four levels: ON/ON high, OFF/ON, OFF/OFF factory, ON/OFF low | spin-up to 33⅓: 0.35 / 0.5 / 0.7 (published spec) / 1.0 s (non-factory values estimated) × speed factor → vinyl_start | works (times other than factory are estimates)
Brake BK1/BK2 (DIP 7/8) | four levels: OFF/ON high, OFF/OFF factory, ON/OFF, ON/ON low | stop from 33⅓: 0.2 / 0.4 / 0.8 / 1.6 s (estimates; manual gives no times) × speed factor → vinyl_brake | works (times are estimates)
Turntable platter / slipmat / record | hand on record holds/scratches; platter edge nudges | SJog vinyl mode (r < 80 %: scratch / hold, rim: nudge); record (label = deck colour) when loaded, slipmat otherwise | works
Tone arm / head shell | manual playback: lower stylus onto record | arm angle follows position (outer groove = start, run-out = end); drag head shell = needle drop (tr seek), arrows ±10 s | works
Cue lever | lift: stylus leaves the record (temporary stop, platter keeps turning); lower: play starts again | toggle (enabled while playing or lifted): lift = instant silence (tr pause with vinyl_brake momentarily 0), lower = play on from the same groove (tr play with vinyl_start momentarily 0); lever drawn up, strip shows STYLUS UP; START·STOP while lifted just stops the motor | works
Arm rest / arm clamp | holds tone arm | static art; arm rests there when no track | n/a (mechanical)
Balance weight / stylus pressure | cartridge setup | static art | n/a (mechanical)
Anti-skating control | sets skating force | — | disabled (mechanical setup; flagged)
Arm-height control ring + arm lock | 0–6 mm arm height | — | disabled (mechanical setup; flagged)
Stylus light | pops up and lights the stylus | toggles a lamp glow on the head shell | works
EP record adaptor / head shell stand | accessories | static art | n/a
Software strip (SUBMOTIF, not on the unit) | — | title/artist, progress, elapsed/remaining, BPM × rate, true pitch %, range, rpm, REV flag, KEY LOCK (tr keylock), SETTINGS page with DIP switches | works
