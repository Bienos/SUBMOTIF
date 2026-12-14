# Xone:43 (lic-xone43) — behaviour table
Source: XONE:43 User Guide AP9968 Issue 1 (mirror https://la-bs.com/Objets/XONE-43_me.pdf, local x43work/la.pdf), incl. the signal-flow diagram p.17; Quick Start AP9561 (x43work/g2.pdf).

control | manual | implementation (control ids) | status
---|---|---|---
MIC/AUX select switch | selects XLR mic or RCA aux input | drawn | disabled (microphone / AUX input hardware)
MIC/AUX GAIN | input sensitivity of the mic/aux channel | drawn | disabled (same)
MIC/AUX HF, LF | 2-band EQ ±15 dB (spec ±12) | drawn | disabled (same)
MIC/AUX CUE | cue the channel to phones and main meters | drawn | disabled (same)
MIC/AUX CH ON | sends the mic channel to the main mix | drawn | disabled (same)
TRIM (ch 1–4) | channel level −10…+10 dB, aim for 0 on the meter | trim, ±10 dB, 0 at 12 o'clock, double-click = 0 | works
PHONO ◀ ▶ LINE (ch 1–4) | selects RCA phono (RIAA) or line input | drawn | disabled (input selector; each channel plays its deck)
HF / MF / LF (ch 1–4) | 3-band isolator, +6 dB boost CW, total kill fully CCW; centres 3.8 kHz / 1 kHz / 310 Hz | profile-1 bands (eq_hi / eq_lomid / eq_lo); centre detent = 0 dB, full CCW writes −80 (kill) | works (engine isolator splits 300 Hz / 4 kHz)
X:FX DRY/WET (ch 1–4) | amount of channel sent to the external X:FX loop; full wet bypasses VCF | drawn | disabled (external send/return loop hardware)
XFADE X / OFF / Y (ch 1–4) | assigns channel to X, off, Y side of the crossfader | xf_assign 1 / 0 / 2 (3-position slide) | works
FILTER key (ch 1–4) | routes channel through the VCF; key illuminates while routed | filter_assign 0/1 toggle, lit = assigned; if the filter has no type yet, writes the selected types (LPF at power-up) to filter_mode | works
CUE key (ch 1–4) | toggle; channel pre-fade (post-EQ per diagram) signal in phones and on main meters; lit | cue toggle, lit; cue_pre_eq forced 0 (post-EQ) when the face is shown | works
Channel meter (9 LED −20…+10) | channel level, pre-EQ pre-fader; 0 nominal, +10 = too hot | deck peak (pre-fader), −20…+10 mapped to −32…−2 dBFS; green / amber / red | works (engine tap is post-EQ, not pre-EQ)
Channel fader (45 mm VCA) | level fully off → fully on | fader; fader_curve forced 0 (linear, the unit has no curve switch) | works
MIX meters L/R | pre-master mix level; overridden by cue level when a CUE is pressed; split cue: L = cue, R = mix | pre-master = master_peak ÷ master gain (master_db + master_att); with a cue: cue_peak ÷ headphone gain while the engine mix is at CUE (CUE/MIX pot fully CCW, or split — the engine mix is held at 0), else the sum of the cued channels' peaks; split: L = cue (mono, max of L/R), R = mix | works (approximation: the engine only measures after MASTER, so pre-master is derived by division, reads ~0 with MASTER fully down, balance/limiter/mono not compensated; implemented, not fully verified)
MASTER | level of the master XLR outputs; does not affect booth or meters | master_db (0–10 scale, unity at 7.5, +6 dB max) | works
BOOTH | level of booth RCA output; not affected by master or cue | booth_db (engine feeds booth pre-master), title "Booth output: interface outputs 5/6" | works
RESONANCE | mild … wild (just short of oscillation) | filter_res 0…1 (filter 0) | works
X:FX (filter box) | routes X:FX return through the VCF | drawn | disabled (external send/return loop hardware)
HPF / BPF / LPF keys | illuminated type keys; any combination (HPF+LPF = notch, all = all-pass); LPF selected at power-up; soft-switched | filter_mode bits 4/2/1, toggle; last remaining type cannot be removed; LPF default | works
FREQ | −3 dB cut-off 20 Hz … 20 kHz | filter_cutoff, log sweep | works
(no LFO on this unit) | — | filter_lfo_depth, filter_crunch forced 0, filter_lp 20 kHz; filter_assign 2 remapped to 1 when the face is shown | n/a
SPLIT ON ◀ ▶ OFF | split cue: cue in left ear, programme in right; left meter cue, right mix; overrides CUE/MIX | output_mode 3 / 0; while split is on and a CUE is pressed the engine cue_mix is held at 0 (pure cue bus), the CUE/MIX pot position is kept and restored when split goes off | works (override implemented, not fully verified; the engine split puts the cue mono on the left and the programme mono on the right of the headphone pair — also with ≥4 outputs — or of the 2-channel output)
CUE/MIX | adds main mix to cue; fully CCW = only cue while a cue is active; no cue = phones hear the mix (cue logic, diagram); overridden by SPLIT | cue_mix = pot while any CUE is on and split is off; forced 1 (mix) while no CUE is on, held at 0 while split + CUE; pot position kept locally and restored on the next cue / when split goes off | works
PHONES | headphone level, does not affect booth | cue_db (0–11 scale, unity at 75 %) | works
Crossfader | fades X ↔ Y (VCA) | xf_pos −1…1, centre detent | works
XFADER curve switch | dipped / dipless / fast cut | xf_curve 0 / 2 / 1 | works
Headphone jacks, XLR, RCA | connectors | artwork only | n/a
