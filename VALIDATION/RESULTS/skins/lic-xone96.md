# XONE:96 (lic-xone96) — control behaviour table
Source: XONE:96 User Guide AP11645_2 (local text: scratchpad/manuals/xone96.txt). Unit file: apps/desktop/src/components/licensed/units/XoneUnit.tsx.
Format: control | manual | implementation (control ids) | status

## Channels 1–4 (x4)
SEND 1 | level to external FX via rear SND 1 output (+USB 9/10), pre/post-fader | — | disabled (external FX hardware SND 1/2 + USB routing)
SEND 1 PRE | SEND 1 pre/post-fader switch | — | disabled (same)
SEND 2 | post-fader level to SND 2 output (+USB 11/12 option) | — | disabled (same)
Input select (USB1/PH/LN/USB2) | channel source select | — | disabled (input selector; channel plays its deck)
PK! LED | lights at peak, turn GAIN down | lit when deck peak >= -1 dBFS (t.decks[c].peak, post-GAIN/EQ) | works
GAIN | input sensitivity -inf/+10 dB | trim -24..+10 dB, bottom stop = off (−80, shown −∞; Booth maps −24 to off) | implemented
HI / HI MID / LO MID / LO | asymmetric 4-band EQ, kill/+6 (HI/LO), -27/+10 (mids), centre detent | active profile bands eq_hi/eq_himid/eq_lomid/eq_lo; 0 dB at 12 o'clock, fully left = kill (-80); range limited to profile (max +6) | works
FILTER assign lever 1/OFF/2 | route to FILTER 1 / LR MIX / FILTER 2 | filter_assign 1/0/2 | works
XFADER assign lever X/OFF/Y | route to X / LR MIX / Y | xf_assign 1/0/2 | works
CUE | toggle, red when on; AUTO-CUE (selecting one releases others) or LATCHING-CUE | cue; AUTO-CUE releases other cues; LATCHING mode (see below), stored in localStorage | works
Channel meter | post-GAIN/post-EQ pre-fader level, -20..+10 | LED dots from t.decks[c].peak (engine taps post-EQ pre-fader); printed 0 = -18 dBFS; green <0, blue 0/+3, red +6/+10 | works
Fader (60 mm) | channel level inf..unity, curve set by CHANNEL FADER switch | fader 0..1, 60 mm travel | works

## Channels A/B (x2, 14 controls each: SEND 1, PRE, SEND 2, input select, PK!, GAIN, HI, FREQ, MID, LO, FILTER assign, CUE, fader, meter)
all | as above + parametric MID 190 Hz-2.75 kHz -24/+10 | — | disabled (SUBMOTIF has four decks mapped to channels 1–4)

## Return channels C/D (x2)
ON/OFF | route RTN input to LR MIX | — | disabled (RTN input hardware)
SIG LED | green signal / red overload | unlit | disabled (same)
LEVEL | RTN level off..+10 dBu | — | disabled (same)
CUE | listen to return | — | disabled (same)

## FILTER 1 / FILTER 2 (x2)
CRUNCH | harmonic distortion pre-filter, 0 clean .. 10 | filter_crunch 0..1 | works
CRUNCH LED | unlit at 0, red at 10 | brightness follows filter_crunch | works
RES | MILD..WILD | filter_res 0..1 | works
HPF / BPF / LPF | press selects (deselects previous); press together = combinations (notch/all-pass); illuminated; last selection saved | local type mask (bits 4/2/1), pressing while another type key is held ORs it; LEDs show selection even when OFF; saved in localStorage; applied as filter_mode when ON | works (combining needs two simultaneous presses: multi-touch, or keyboard + pointer)
FREQ | 20 Hz .. 20 kHz sweep | filter_cutoff (log) | works
FILTER ON/OFF | blue when ON; OFF = signal unaffected | filter_mode = type mask / 0 | works
Hold HPF/BPF/LPF on both filters 3 s | CUE setup mode: MIDI 1/2 blink, then press CUE to toggle AUTO/LATCHING-CUE, 3 s timeout | implemented exactly (MIDI 1/2 inner rings blink; CUE press toggles mode, no cue change) | works

## USB / MIDI / meters
USB 1 / USB 2 ACTIVE LEDs | blue when computer on USB port enabled | unlit | disabled (USB audio interface)
MIDI 1 / MIDI 2 | MIDI out to USB 1/2 on/off | blink in CUE setup mode only | disabled (MIDI output)
MIX/MONITOR meters L/R | LR MIX pre-MASTER 1; summed CUE level when any CUE on; SPLIT CUE: L = CUE, R = PRG | pre-master = master_peak / master gain (master_db + master_att); CUE = cue_peak / headphone gain while CUE/MST is at CUE (also in split, where the engine mix is held at 0), else sum of cued deck peaks; split: L = max(cue L,R), R = max(mix L,R) (mono); PK! = -1 dBFS | works (approximation: the engine only measures after MASTER, so pre-master is derived by division, reads 0 at MASTER 1 = -inf, balance/limiter/mono not compensated; implemented, not fully verified)

## Master / booth / monitor
MASTER 1 | MST 1 level, meters unaffected | master_db | works
MASTER 2 | MST 2 jack level | — | disabled (second master output hardware)
USB 11/12 source (MST/SEND2) | soundcard input source | — | disabled (USB audio interface routing)
STEREO/MONO | booth mono sum | booth_mono 0/1 (lit = MONO) | works (Booth output: interface outputs 5/6)
BOOTH HI / MID / LO | booth EQ, -8/centre/+8 | booth_eq_hi / booth_eq_mid / booth_eq_lo, knob -8..0..+8 dB | works (MID implemented, type-check only)
BOOTH level | booth output level | booth_db -60..+6 | works
MUTE | mutes booth, red when active, MST/MONITOR unaffected | booth_db = -60 (true silence), level kept and restored on unmute; knob keeps showing/setting the stored level | works
CHANNEL FADER curve 1/2/3 | constant power / dipped / fast-cut | fader_curve 0/1/2 | works
XFADER curve 1/2/3 | constant power / transition / fast-cut | xf_curve 2 (constant) / 0 (smooth) / 1 (cut) — corrected mapping | works
Cue ACTIVE LED | red when one or more CUE on | from cue states | works
POST EQ | cue source pre/post EQ | lit = post-EQ (cue_pre_eq 0); off = pre-EQ (cue_pre_eq 1) | works
SPLIT CUE | CUE left / LR MIX right, overrides CUE/MST | output_mode 3 / 0; on entering split the engine cue_mix is set to 0 (pure cue bus) and the CUE/MST knob position is kept and restored when split goes off; the knob shows "SPLIT CUE" | works (override implemented, not fully verified; engine split puts cue mono on the left, programme mono on the right of the headphone pair / 2-channel output)
CUE/MST | blend LR MIX into headphones | cue_mix 0..1 (held at 0 while SPLIT CUE is on, position kept) | works
LEVEL (MONITOR) | headphone level | cue_db | works
Phones jacks | outputs | artwork | n/a

## Crossfader
XFADER | VCA fade X..Y | xf_pos -1..1, centre detent | works

## PHONES 2
Source select (9-way), CUE/MST, LEVEL | second independent headphone system | — | disabled (second headphone output)

Totals: 77 controls/indicators work, 61 disabled (A/B 28, C/D 8, sends+PRE+input select on 1–4 16, USB/MIDI 4, MASTER 2 / USB 11/12 2, PHONES 2 3).
Not reproducible: MIDI messages (no MIDI out), +10 dB mid boost and HI/LO kill depend on the active EQ profile.
