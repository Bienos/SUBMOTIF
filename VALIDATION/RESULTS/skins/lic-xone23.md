# lic-xone23 — Xone:23 behaviour table (source: XONE:23 User Guide AP9250 Issue 3, https://www.adorama.com/col/productManuals/AHXONE23.pdf, pp. 6–11)
control | manual | implementation (control ids) | status
INPUT 1 level | per-input level ∞…+10; set so average lights 0 LED; turn fully down for an unused input | channel 1 `trim`; ▼ (12 o'clock) = 0 dB, max +10 dB, fully down = off (−∞) | implemented
INPUT 2 level | second (phono) input of channel 1 | — | disabled (phono input)
INPUT 3 level | second (phono) input of channel 2 | — | disabled (phono input)
INPUT 4 level | line input level of channel 2 | channel 2 `trim`, same law as INPUT 1 (fully down = off) | implemented
MIC XLR socket | balanced mic input | static artwork | n/a (socket)
MIC LEVEL | mic level, turn to min when unused | — | disabled (microphone input)
MIC HF / LF | 2-band mic EQ −10…+10 | — | disabled (microphone input)
HF / MF / LF (×2, TOTAL KILL EQ) | anticlockwise cut (∞ = total kill), clockwise boost; ▼ centre | profile bands eq_hi / eq_lomid / eq_lo; centre 0 dB, fully anticlockwise −80 (kill), clockwise to band max (+6 dB in the engine; panel prints +8) | works
FILTER key (×2) | sends channel to the VCF filter and to FX SND output; illuminated | `filter_assign` 1/0 toggle, lit when on | works (FX SND output part = external hardware)
CUE key (×2) | monitor channel pre-fader in phones; illuminated | `cue` toggle, lit when on (engine cue is pre-fader) | works
Channel fader (×2) | VCA fader | `fader` 0…1 | works
Meter MIX L/R / CUE | 9-LED light-piped meter +10 … −20; 0 = average level, +10 red = overload; shows cue when cued; peak hold. The guide does not say whether the MIX meter is taken before or after MASTER | MIX = `master_peak` L/R as the engine measures it (after MASTER, the guide being silent); while any CUE on = `cue_peak` ÷ headphone gain per side when CUE/MIX is fully at CUE (the pure stereo cue bus), else the sum of the cued channels' peaks (pre-fader cue signal); 0 LED = −12 dBFS, +10 = −2 dBFS; peak LED held 1.5 s | works (MIX meter position relative to MASTER not specified by the guide; cue reading implemented, not fully verified)
MASTER | main XLR mix output level 0–10 | `master_db` −60 (−∞)…+6 | works
MONITOR | local monitor (booth) output level 0–10 | `booth_db` −60…+6; title "Booth output: interface outputs 5/6" | works
CUE/MIX | left = cue (mix heard if no cue active), right = mix, centre = cue + mix summed | knob position kept locally; engine `cue_mix` = position while any CUE on, 1 (mix) when no CUE on; centre = 50/50 blend (engine crossfades) | works (centre is a blend, not a full sum)
PHONES | headphone level 0–11 | `cue_db` −60…+6 | works
Headphone socket | 1/4" + 3.5 mm | artwork | n/a
EXT-ON | activates the external effects loop (rear FX SND/RTN); the channel FILTER switch also feeds the channel to the SND output | — | disabled (external send/return hardware: rear FX SND/RTN sockets; the engine's internal send bus is not mapped because this unit has no effect selector)
HPF / LPF | large illuminated switch selects which filter type is active (HP or LP) | filter 0 `filter_mode` 4 / 1, exclusive; pressing the lit key turns the filter off (0); lit = active | works
RESONANCE | Q: MILD smooth … WILD pronounced | filter 0 `filter_res` 0…1 | works
FREQ | VCF cut-off 20 Hz … 20 kHz | filter 0 `filter_cutoff`, log sweep | works
XFADE / CURVE slide switch | left progressive (blending), right sharp (scratching) | `xf_curve` 0 / 1 | works
Crossfader | left = channel 1 only, right = channel 2 only, centre equal | `xf_pos` −1…1 with centre detent; channel 1 → side A, channel 2 → side B set on mount (`xf_assign` 1 / 2, hard-wired) | works
