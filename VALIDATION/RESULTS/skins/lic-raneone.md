# lic-raneone — RANE ONE DJ controller: behaviour table (partial)

Unit file: apps/desktop/src/components/licensed/units/RaneOneUnit.tsx. No full behaviour table existed before ADR-092; this file
lists only the rows touched by ADR-092 (multi-effect chains and per-deck FX tempo). The rest of the unit is covered by the real-app
sweep in realapp_sweep.md (raneone: 103 controls, 0 dead). Behaviour taken from the RANE ONE user guide named in the unit header.

control | manual | implementation | status
---|---|---|---
FX 1–6 keys | press = one effect at a time, press-and-hold = several at once | FX 1–3 = deck 1, FX 4–6 = deck 2. Deck c's k-th armed effect goes to engine FX unit 3c+k with `beat_fx_target` = `1<<c` (the units chain in order). A plain press selects only that effect; a press while another key of the deck is held, or a hold of ≥ 450 ms, adds it; up to 3 per deck. The paddle engages the deck. The multi-select rule is the agent's reading of the guide's hold sentence | implemented, not fully verified
DEPTH | wet/dry of the effects | `beat_fx_depth` on every active unit of the deck (before: unit 0 only) | implemented, not fully verified
BEAT | one shared division "for the selected effects" | `beat_fx_time` on every active unit | works
TAP | tempo per channel | `beat_fx_unit_bpm` / `beat_fx_tempo_deck` for the deck whose paddle was used last (tap = own BPM, hold 1 s = AUTO = follows that deck); the HUD shows `DECK n FX TAP x` | implemented, not fully verified
Sampler | software sampler | disabled: SUBMOTIF has no sample player | disabled
Power, USB ports, line/phono, deck source, mic/aux | hardware | disabled (hardware) | disabled
