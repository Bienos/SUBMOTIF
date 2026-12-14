# Xone:PX5 (lic-xonepx5) — behaviour table
Sources (the full User Guide AP10733 could not be fetched: every mirror found — juno.co.uk, manualmachine, manualslib.com, notice-facile, support site — answered with a Cloudflare challenge; allen-heath.com not tried, per instructions):
- Quick Start Guide AP10316_2 (official PDF, mirror https://r2.gear4music.com/media/29/291892/download_291892.pdf, local px5work/dl/g4m1.pdf): front-panel overview with every control, XONE:FX control section.
- XONE:PX5 FX NOTES V1.00 (official text, mirror https://manualsnet.com/allen-heath/xone-px5, local px5work/dl/fxnotes.txt): the 16 effects, BEAT / INTERVAL / DECAY / FOCUS per effect, LED colours, MODE, FX SELECT, LEVEL, ON, CUE.
- Technical datasheet (https://leisuretec.co.uk/cdn/shop/files/XONE_PX5_Technical_Datasheet.pdf, local px5work/dl/datasheet.pdf): top-panel drawing, spec table.

Engine EQ profile: 1 (three-band total kill isolator, set by the Booth).

control | manual | implementation (control ids) | status
---|---|---|---
CH A INT/DUAL/EXT, FX SEND, MIC/USB/LINE, GAIN, HF/MF/LF, CH ON/OFF, FILTER, CUE, PK! LED | mic/aux/USB-return channel; CH ON routes it to the mix (cue unaffected) | drawn | disabled (microphone / AUX / USB input channel hardware)
FX mode INT / DUAL / EXT (ch 1–4) | channel FX SEND routing: internal XONE:FX, both, or external FX SEND only | local per channel; INT and DUAL feed the internal FX (engine `send` / beat FX target), EXT removes the channel from the internal FX | works (the external FX SEND / EXT RTN part is hardware SUBMOTIF does not have; said in the title)
FX SEND (ch 1–4) | amount sent to the XONE:FX bus (and/or external FX), ∞ … +6 | SEND mode: delays / echoes / reverbs → engine `send` per channel into the send/return bus; other FX → channels with send > 0 become the beat-FX target and the largest send scales the depth; other ASSIGN positions: no effect (as on the unit) | works (per-channel amounts collapse to one depth for the non-bus FX — approximation)
PHONO / USB / LINE (ch 1–4) | input selector | drawn (LINE) | disabled (input selector; each channel plays its deck)
GAIN (ch 1–4) | input sensitivity −∞ … +10 dB, 0 at 12 o'clock | trim, piecewise −24 … 0 … +10 dB; fully anticlockwise = off (−∞) | implemented
HF / MF / LF (ch 1–4) | 3-band isolator, +6 dB CW, total kill fully CCW | profile-1 bands eq_hi / eq_lomid / eq_lo; centre = 0 dB, full CCW writes −80 (kill) | works
X-FADE X / OFF / Y (ch 1–4) | assigns to crossfader X, Y or direct to the LR MIX | xf_assign 1 / 0 / 2 | works
FILTER key (ch 1–4) | routes post-gain/EQ channel audio to the VCF; illuminates blue | filter_assign 0/1 toggle (one VCF: assign 2 remapped to 1 on mount) | works
CUE key (ch 1–4) | pre-fade channel audio to PHONES and the main MIX meters; toggle | cue toggle; cue_pre_eq forced 0 (post-EQ, pre-fade) | works (quick start also mentions the booth; the engine's booth carries the mix only)
Channel meter (12 LED −25 … +9, !) | post-EQ, pre-fade | deck peak; 0 = −12 dBFS; green / amber (0…+6) / red (+9, !) | works (LED colours above 0 unverified — photo shows only the green part lit)
Channel fader (60 mm VCA) | off … fully on | fader | works
MASTER (0–10) | level of MASTER 1/2; does not affect booth or meters | master_db, unity at 7.5, +6 dB max | works
BOOTH (0–10) | booth output level; not affected by phones | booth_db (engine booth is pre-master); title "Booth output: interface outputs 5/6" | works
MIX meters L / R | follow the monitor source; SPLIT: L = cue, R = mix; not moved by MASTER | pre-master master_peak; with any CUE (incl. FX CUE) the cue level; split L cue / R mix | works
EXT RTN level, EXT RTN FILTER | level / filter routing of the external FX return | drawn | disabled (external FX return input hardware)
RESONANCE | mild … wild | filter_res | works
HPF / BPF / LPF | VCF type select keys (illuminated) | filter_mode bits 4/2/1; combinable (notch / all-pass), one stays selected; LPF at power-up | works (combination behaviour copied from the Xone:43 guide — PX5 guide not available)
FREQ | sweep 20 Hz … 20 kHz | filter_cutoff, log | works
FILTER ON | switches the VCF in / out (green) | filter_mode 0 ↔ selected types (selection kept) | works
SPLIT ON / OFF | split cue | output_mode 3 / 0 | works
CUE / MIX | blends cue and mix in the phones | cue_mix = pot while any CUE (incl. FX CUE) is on; mix (1) while no CUE is on | works
PHONES (0–11) | headphone level | cue_db, unity at 75 % | works
FX SEND PRE / POST | SEND mode: internal / external sends pre- or post-fader | POST = engine send; PRE = send ÷ fader gain (curve-aware), capped at 1 | works (approximation: exact while fader ≥ send level; the engine send is post-fader so a closed fader still mutes the send)
FX ASSIGN (A, 1–4, MASTER, SEND) | inserts the FX on a channel or the master, or SEND/RETURN to the LR MIX | 1–4 → beat_fx_target bit; MASTER → 64; SEND → send bus / sending channels; A cannot be reached | works (A disabled: CH A input hardware)
FX X-FADE X / OFF / Y | puts the FX on a crossfader side: fades wet ↔ dry | wet amount (beat_fx_depth / send_return / drive) × that side's crossfader gain (engine curve formulas) | works
TFT screen | FX list, current FX settings, BPM and MIDI clock details, menus | role=status: FX name bar, AUTO/TAP, beat flash, FX on dot, MODE name, BPM, beat fraction or ms / parameter, ramp graphic; FX menu list; CONFIG page | works
FX SELECT encoder | push once = FX menu, turn = scroll, push = select; push + hold = CONFIG | slider (arrows / drag / wheel = scroll; Enter / click = push; hold 1 s = CONFIG page, push exits) | works (CONFIG options: device settings menu, not available — shown on the screen)
BEAT ◀ ▶ (BEAT mode, white) | beat fraction of time-based FX (lists per FX notes: 1/32 … 4/1, MOD DELAY / TIMEWARP to 2/1, FLANGER 1/16 … 32/1); not used for reverbs / tape echo / distortion | steps the fraction, INTERVAL light goes out; beat_fx_time in beats; send_time from seconds in SEND | works
◀ ▶ (BEND mode, cyan) | speed up / slow down the BPM clock | held: beat_fx_bpm = clock × 1.03 / 0.97, release restores (AUTO or TAP) | works
◀ ■ / ▶ II▶ (MIDI CLOCK mode, green) | MIDI STOP / START / CONTINUE to MIDI SYNC/OUT and USB | disabled in this mode | disabled (MIDI clock output)
MODE | cycles BEAT (white) / BEND (cyan) / MIDI CLOCK (green) | lit in the mode colour | works
TAP / (HOLD) AUTO | tap the BPM clock; hold for auto BPM | taps (≥ 2, gaps < 2 s) → beat_fx_bpm; hold 1 s → 0 (AUTO from the master deck, 120 if none); key flashes red to the clock | works (flashing on the beat is an assumption)
INTERVAL (encoder, white light) | ms of time-based FX instead of beat fractions (7–2730 ms; flanger 30–19 200 ms; TAPE ECHO repeat rate); diffusion / HF slope display for reverbs; saved globally | log position → ms → beats (beat_fx_time) or send_time; light white while in use; one global value | works (reverb diffusion / pitch-verb HF slope only shown — no engine parameter)
DECAY (red) | regen / intensity / decay time / attack / release / resonance / feedback / drive per FX | insert: delays & TAPE ECHO = ECHO with continuous feedback `beat_fx_param` (fully anticlockwise = DELAY, single repeat), MOD DELAY regen = SPIRAL feedback, FLANGER resonance = flanger feedback, RESO GATE release = TRANS gate open time, TIMEWARP feedback amount = TIMEWARP feedback (`beat_fx_param`); SEND: send_size; reverbs, ATTACK GATE, PITCH VERB: size (beat_fx_time / send_size); DISTORTION: drive amount | implemented (TIMEWARP feedback implemented on the engine TIMEWARP, type-check only)
FOCUS (centre detent; red LPF ← green OFF → red HPF; blue = level/width/frequency) | delay/reverb/gate filters, echo tone; MOD DELAY LFO speed; FLANGER depth; RESO GATE frequency; PITCH VERB / TIMEWARP semitones; DISTORTION LPF | filters: beat_fx_bands (LOW / LOW+MID / all / MID+HI / HI) on insert, send_tone (continuous) in SEND; TIMEWARP: `beat_fx_pitch` −12 … +12 semitones (whole semitones, centre detent = 0); MOD DELAY: SPIRAL speed `beat_fx_rate` (×0.25 … ×1 at the centre … ×4); FLANGER: `beat_fx_mod_depth` (0 … 1, centre = half); pointer light red / green / blue | works (MOD DELAY speed / FLANGER depth / TIMEWARP semitones implemented, type-check only; RESO GATE frequency, PITCH VERB semitones and DISTORTION LPF have no engine parameter — title says so)
LEVEL (cyan insert, red SEND) | insert: blend between audio and FX; SEND: FX output level to the LR MIX | beat_fx_depth (insert) / send_return (SEND) / drive scale (DISTORTION) | works
FX ON (green) | turns the FX channel on / off | beat_fx_on / send_return 0 / drive 0 | works
FX CUE (red) | FX channel pre-fade in PHONES and on the MIX meters | insert FX: `beat_fx_cue` (FX output on the phones' cue bus; with FX ON off it is heard in the phones only), MIX meters show `cue_peak`; SEND-bus FX: `send_cue` (the return goes to the phones after LEVEL, so it is silent while FX ON is off); DISTORTION: master_cue (phones take the mix carrying the FX — no cue path for the channel drive) | implemented (send-bus cue type-check only; DISTORTION cue is an approximation)
CH FADER curve (3 positions) | channel up-fader response | fader_curve 0 linear / 1 slow start / 2 fast cut | works (icon → curve order is an assumption)
XFADER curve (3 positions) | crossfader response | xf_curve 0 dipped / 2 constant / 1 sharp cut | works
Crossfader (45 mm VCA) | fades X ↔ Y | xf_pos, centre detent | works
Headphone jacks, screws, nuts | connectors / hardware | artwork | n/a

## The sixteen FX and their engine equivalents (insert → engine beat FX; SEND → send bus where it exists)
MASIF-Q / PCM / FILTER DELAY, DLY & RVB → ECHO, feedback = DECAY (DELAY at the minimum); SEND: SHORT (≤ 0.2 s) / LONG DELAY.
MOD DELAY → SPIRAL, feedback = DECAY, LFO speed = FOCUS; SEND: DUB ECHO. TAPE ECHO → ECHO, feedback = DECAY, INTERVAL repeat rate; SEND: DUB ECHO.
CLEAN PLATE / SWELL VERB / CONCRT HALL / TILED ROOM → REVERB (size = DECAY); SEND: REVERB.
ATTACK GATE → REVERB (no gate envelope); SEND: REVERB. RESO GATE → TRANS (beat gate, open time = DECAY, no resonator).
FLANGER → FLANGER (sweep time from BEAT / INTERVAL, feedback = DECAY, depth = FOCUS). PITCH VERB → SHIMMER (fixed octave up). TIMEWARP → engine TIMEWARP (26: delay with a pitch shifter in its loop): BEAT ◀ ▶ 1/32 … 2/1 or INTERVAL 7–2730 ms = delay time (`beat_fx_time` in beats), DECAY = feedback (`beat_fx_param`), FOCUS = −12 … +12 semitones (`beat_fx_pitch`); FOCUS filter bands not applied (blue FOCUS). Implemented, type-check only (not heard in this session).
DISTORTION → channel DRIVE on the assigned channel(s) (MASTER = every channel; no LPF).

Counts: works 42 rows (several approximations listed above); disabled 6 groups (CH A channel, input selectors, EXT RTN level + filter, FX ASSIGN position A, MIDI transport keys in MIDI CLOCK mode, CONFIG menu content).
