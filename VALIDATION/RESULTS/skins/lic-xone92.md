# lic-xone92 — behaviour table (manual: scratchpad/manuals/xone92.txt, XONE:92 Limited Edition User Guide)
control | manual | implementation (control ids) | status
---|---|---|---
MIC/RTN 1-2 AUX 1/2 + PRE | aux sends of mic channels | — | disabled (microphone / return inputs)
MIC/RTN select + LED | mic or return input | — | disabled (microphone / return inputs)
MIC/RTN LEVEL, HI/HM/LM/LO (±15 dB) | mic gain / EQ | — | disabled (microphone / return inputs)
MIC/RTN CUE + LED | post-EQ cue of mic | — | disabled (microphone / return inputs)
DUCK/OFF/ON switch, ON/PK! LED | add mic to mix, duck ch1-4 by 15 dB | — | disabled (microphone / return inputs)
MIC/RTN faders | 60 mm level | — | disabled (microphone / return inputs)
Ch AUX 1/2 knobs (OFF…+6) + PRE | sends to stereo AUX outputs, pre/post fader | — | disabled (AUX outputs: external send hardware)
Ch PH/LN switch, green/red LED | phono / line input select | — | disabled (input selector; each channel plays its deck); LED dark
Ch LEVEL | −∞ … unity at centre detent … +10 | trim −24…+10 dB, centre-detented position map; fully anticlockwise = off (−∞) | implemented
Ch HI / LO | −∞ (kill) / centre / +6 | eq_hi / eq_lo (profile 3), fully anticlockwise = kill (−80), 0 dB at 12 o'clock | works
Ch HM / LM | −27(−30) / centre / +6 | eq_himid / eq_lomid, 0 dB at 12 o'clock | works
FILTER assign 1 / OFF / 2 | route channel through filter 1 or 2 | filter_assign 1/0/2 | works
XFADE assign X / OFF / Y | route to crossfader side; OFF = direct | xf_assign 1/0/2; green assign LED above crossfader | works
CUE (light pipe) | pre-fader cue; new cue cancels previous; press together for multiple | cue; press = exclusive, press lit = off, held + press another = additive; red ring lit | works
Channel meter 9 LED | pre-fader level, +10 red, green/blue | t.decks[c].peak, 0 = −12 dBFS, +10 = −2 dBFS | works
Channel fader 60 mm | off … unity | fader | works
CH CURVE switch | global fader response, centre = classic Xone | fader_curve 0 linear / 1 slow start (centre) / 2 fast cut | works
XFADER CURVE knob | progressive (dip) → sharp | xf_curve 0 smooth / 2 constant / 1 cut (3 steps: engine has 3 curves) | works (stepped)
Crossfader + 4 assign LEDs | VCA crossfader | xf_pos | works
FILTER ON (blue light pipe) | punch filter in/out | filter_mode 0 ↔ selected types | works
HPF / BPF / LPF (lit) | type, combinable (notch, all-pass), LPF at power-up | filter_mode bits 4/2/1; selection kept (and editable) while OFF | works
FREQ | cut-off sweep | filter_cutoff 20 Hz…20 kHz log | works (disabled while LINK 2-1 for filter 2 or VCF TO XFADE)
RES (MILD…WILD) | Q, centre flattest | filter_res 0…1, centre default | works
VCF TO XFADE (1 and 2) + LED | crossfader used instead of FREQ | local toggle; crossfader position sets filter_cutoff (X end 20 Hz … Y end 20 kHz; direction not specified in the guide) | works
VCF LINK 2-1 + LED | filter 2 cut-off follows filter 1 FREQ | filter_cutoff 1 follows 0 | works
LFO ON + red LED | LFO in/out | local on flag; filter_lfo_depth = DEPTH while on, 0 off | works
LFO DEPTH (MIN…MAX) | modulation amount | local depth → filter_lfo_depth when ON | works
TAP (light pipe) | speed from last two presses; flashes red in time with LFO | filter_lfo_hz; red ring flashes at filter_lfo_hz once tapped (rate exact, phase not synced to engine LFO) | works
X2 TEMPO + LED | double LFO speed | filter_lfo_hz ×2 / ÷2 | works
TEMPO ADJ / START-STOP (MIDI) | MIDI clock | — | disabled (MIDI clock out)
MIX 1 | master level, max = unity | master_db −60…0 | works
MIX 2 | second master output, max +10 | — | disabled (second master output hardware)
MIX/MONITOR meters | headphone source: mix, or cue when active; SPLIT: L cue / R program mono; "0" = +4 dBu at the MIX 1 outputs, MIX knobs only set output level | mix = master_peak ÷ master gain (master_db + master_att); cue = cue_peak ÷ headphone gain while CUE/ADD MIX is fully at CUE (also in split, where the engine mix is held at 0), else the sum of the cued channels' peaks; split: L = max(cue L,R), R = max(mix L,R) | works (approximation: the engine only measures after MIX 1, so the mix level is derived by division, reads 0 at MIX 1 = −∞, balance/limiter/mono not compensated; implemented, not fully verified)
BOOTH level | booth monitor level | booth_db (interface outputs 5/6) | works
BOOTH MUTE + red LED | mute booth only | local mute, booth_db = −60 (true silence in the engine), level restored on unmute | works
BOOTH MONO | sum booth L/R (headphones unaffected) | booth_mono 0/1, lit when on | works
CUE ACTIVE LED | lit when any channel cue | any cue | works
POST EQ | up = pre-EQ cue, pressed = post-EQ | cue_pre_eq 1 / 0 (lit = post) | works
SPLIT CUE | cue left / program right; overrides CUE/ADD MIX | output_mode 3; while split is on and a cue is active the engine cue_mix is held at 0 (pure cue bus), the knob position is kept | works (override implemented, not fully verified; engine split = cue mono left, programme mono right)
AUX 1 / AUX 2 monitor | aux mix as monitor source | — | disabled (AUX mixes: external send hardware)
CUE/ADD MIX | only cue when CCW; adds mix CW; overridden by SPLIT | local knob → cue_mix while a cue is active and split is off (held at 0 while split + cue); cue_mix = 1 (headphones hear main mix) when no cue | works
Headphone LEVEL | phones level | cue_db | works
Headphone jacks | outputs | drawn only | n/a
