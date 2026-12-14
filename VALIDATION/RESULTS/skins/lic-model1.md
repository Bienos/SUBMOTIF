# lic-model1 — MODEL 1 behaviour table (source: user guide, pdf/model1.pdf → manuals/model1.txt)
control | manual says | implementation (control ids) | status
---|---|---|---
RETURN 1/2 TRIM (OFF…0…DRIVE) | return input gain; past 0 into DRIVE = hard-limit distortion | — | disabled (return inputs, hardware)
RETURN 1/2 CUE | routes pre-level return to Cue A and Cue B | — | disabled (return inputs, hardware)
RETURN 1/2 meters PK/+6/0/−15 | return level, PK > +8 dBu | drawn, unlit | disabled (return inputs, hardware)
RETURN 1/2 LEVEL | rotary fader, return into mix | — | disabled (return inputs, hardware)
RETURN 1-2 LOW CUT | 6 dB/oct 320 Hz low cut on both returns | — | disabled (return inputs, hardware)
RETURN 1-2 TO MASTER FILTER | routes returns to master filter (zero-crossing switched) | — | disabled (return inputs, hardware)
MASTER FILTER HPF RES (MIN…MAX) | HPF Q/gain at cutoff; high Q auto-reduced as HPF turned CCW | filter_res(0) = knob × (0.15 + 0.85·HPF position); HPF moves re-apply it | works
MASTER FILTER LPF (500 Hz…FLAT) | CCW attenuates above 500 Hz; fully CW flat to 20 kHz; fixed Q | filter_lp(0) 500…20000 Hz log (20 kHz = stage off) | works
MASTER FILTER HPF (FLAT…1 kHz) | fully CCW flat to 30 Hz; CW cuts below 1 kHz; Q from RES | filter_cutoff(0) 30…1000 Hz log | works
MASTER FILTER ON | turns master filter on (zero-crossing) | filter_mode(0) 0 ↔ 4 (HP + LP stage); key lit while on | works
CUE B LEVEL / CUE B jacks | second headphone (left-hand) monitor | — | disabled (second headphone output CUE B)
AUX 1 / AUX 2 (OFF…+12) | sends to the AUX output jacks for external FX | — | disabled (external AUX outputs, hardware)
PRE FADE | AUX 1 pre/post fader | — | disabled (external AUX outputs, hardware)
ch.6 lamp key | not described in the guide | — | disabled (hardware lamp key)
TRIM (OFF…−6…+10) | input level | trim(c) OFF (bottom stop, −80)…−24…−6 (top)…+10 dB | implemented (ch 1–4)
LINE/DSUB, LINE/PHONO/DSUB (+ RED = RIAA) | input connector select; red cap = RIAA | — | disabled (input selector: each channel plays its deck)
DRIVE (clear shaft, red LED) | reduces pre-amp headroom: clean > +20 dBu at min, clips above ≈ −4 dBu at max; shaft LED lights at the clip threshold, brightness follows post-fader level | drive(c) 0…1; LED lit when channel peak ≥ (20 − 24·drive) dBu (0 dBu = −18 dBFS), brightness × fader | works (ch 1–4)
CONTOUR LPF (500 Hz…FLAT) | low-Q low-pass, cut only, flat fully CW | contour_lp(c) 500…20000 Hz log | works
SCULPT FREQ (70 Hz…7 kHz) | swept bell centre, no detent | sculpt_hz(c) piecewise log through 150 Hz / 1 kHz / 3.5 kHz legend points | works
SCULPT CUT/BOOST (−20…0…+8) | asymmetric, centre detent at 0 | sculpt_db(c), snaps to 0 within the detent, double-click/Enter = 0 | works
CONTOUR HPF (FLAT…1 kHz) | low-Q high-pass, cut only, flat fully CCW | contour_hp(c) 20…1000 Hz log | works
FILTER | routes channel to master filter (zero-crossing) | filter_assign(c) 0 ↔ 1; key lit | works
CUE A | pre-fader post-EQ cue to right headphone; auto-cancel (selecting one cancels the previous) | cue(c); press turns others off, press lit key = off; cue_pre_eq forced 0 (post-EQ) when the face is shown (the unit has no pre/post switch; implemented, not fully verified) | works
CUE B | left headphone cue, no auto-cancel | — | disabled (second headphone output CUE B)
CH meter PK…−25 | channel level | t.decks[c].peak, 10 LEDs, 0 = −18 dBFS, PK ≥ −3 dBFS; green/orange/red/white | works
Channel fader (60 mm VCA) | channel level | fader(c) 0…1 | works
Channels 5–6 (all controls) | as above | — | disabled (engine has four decks)
RECORD OUT | 3.5 mm post-EQ record output | — | disabled (record out, hardware)
LEFT/RIGHT meters | 10-point peak mix-bus meters, avoid PK (white); the mix buss before the MASTER 1/2 output levels (RECORD OUT is the pre-fader mix) | t.master_peak[0/1] ÷ master gain (master_db + master_att), same scale as the channel meters | works (approximation: the engine only measures after MASTER, so the mix-buss level is derived by division, reads 0 at MASTER 1 = OFF, balance/limiter/mono not compensated; implemented, not fully verified)
MASTER 1 (OFF…+6) | XLR mix output level | master_db −60…0 (at 80 %)…+6 | works
MASTER 2 (OFF…+12) | TRS mix output level | — | disabled (second TRS mix output, hardware)
EQ HF / MF / LF (−20…0…+6) | 3-band asymmetric master EQ on all mix outputs incl. booth and record | master_eq_hf/mf/lf, centre detent | works
EQ ON | master EQ in/out (zero-crossing) | master_eq_on 0 ↔ 1; key lit | works
BOOTH EQ HF / LF (−10…+10) | 2-band booth EQ | booth_eq_hi/lo; −10…0…+10 dB | works (interface outputs 5/6)
BOOTH LEVEL (OFF…10) | booth output level | booth_db −60…0…+6 | works (interface outputs 5/6)
SPLIT CUE | up: SOURCE = cue/mix balance; down: cue left ear, mix right ear | output_mode 0 ↔ 3; key lit | works (engine split = cue mono on the left, master mono on the right of the headphone pair — also with ≥4 outputs — or of the 2-channel output)
SOURCE (CUE…MIX) | cue/mix balance (split up) or L/R pan cue↔mix (split down) | cue_mix 0…1 | works; in split it blends the cue (left) ear toward mix rather than panning — engine has no headphone pan
LEVEL (CUE A) | headphone volume | cue_db −60…0…+6 | works
CUE A jacks | right-hand headphone outputs | engine cue outputs | socket artwork
