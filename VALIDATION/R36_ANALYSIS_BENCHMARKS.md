# R36 analysis qualification plan
All gates below are PROPOSED, NOT RUN. Evaluate on authorised audio and exact synthetic fixtures. First 60 tracks plus adversarial cases; expand after pilot. Separate by recording/remix family, producer, generated pattern and augmentation; tune on validation not held-out test. Two annotators with adjudication; distinguish ambiguity and multi-reference cue alternatives. Include 9 techno subgenres, odd meter, ambient intro, half/double BPM, syncopation, varying tempo, silence, anti-phase stereo, broken/truncated files and incorrect tags.

| Gate | Measurement and initial target |
|---|---|
| MA01 | Exact synthetic beat clocks: <=1 source frame representation/rounding error; no accumulated drift (does not imply real-music accuracy). |
| MA02 | Beat F1 at 70 ms plus 10/20 ms; correct-level continuity; proposed F1 >=0.95 at 70 ms on qualified steady-grid subset. Report all tracks separately. |
| MA03 | Downbeat F1 and correct bar offset; proposed >=0.90 in qualified subset, report ambiguous/abstained cases. |
| MA04 | P95 absolute timing error <=20 ms in auto-qualified steady subset; report coverage and rendered alignment separately. |
| MA05 | Half/double BPM, off-by-one-bar phase, variable tempo: detect or abstain; no silent high-confidence wrong grid on adversarial fixtures. |
| MA06 | Structure boundary F1 at 0.5s, 3s and one beat; label agreement; compare novelty vs recurrence vs learned model. No final numerical threshold before annotation agreement pilot. |
| MA07 | Cue recall@K with acceptable alternatives and precision per role; proposed >=0.85 recall@16 on qualified annotations, compare bar baseline and DJ blind ratings. |
| MA08 | Spectral energy calibration, L=-R retains physical energy and flags mono cancellation; known tones/window tests. |
| MA09 | Loudness/true peak vs independent BS.1770 reference; tolerance chosen from standard/reference implementation. |
| MA10 | Groove extraction on WaivOps/synthetic fixtures; incremental benefit on independent DJ listening comparisons with controlled loudness. |
| MA11 | Similarity and complementarity: Recall@K/NDCG, DJ judgments and rendered transitions; compare handcrafted features and approved embeddings. |
| MA12 | Calibration reliability/Brier and risk-coverage; choose threshold on validation, evaluate on test. |
| MA13 | Cache: changes to grid invalidate dependent features, not independent waveform; all user locks preserved. |
| MA14 | Interrupted jobs recover; stale workers cannot publish current revision; corrupt audio isolated. |
| MA15 | Throughput, memory, CPU: measure median/P95 wall-time per 6-min track, real-time factor, RSS and thermal conditions on base M-series and later Windows; proposed core analysis <=60s P95 on qualifying base hardware (not measured). |
| MA16 | Live playback with analysis worker running: meets R35 callback and dropout targets, preempt if overloaded. |
| MA17 | ONNX/CoreML vs reference output parity; verify time mapping, all unsupported ops/fallbacks and peak memory. |
| MA18 | Rights: no blocked data sent to inference/cached; all approved dependency/weight hashes and permissions recorded. |

Benchmark baselines: metadata BPM+fixed 4/4 (for comparison only), onset/tempogram, Beat This!, Explore This!, madmom/Essentia research-only pending licences; structure simple bar partition, local novelty, recurrence, All-In-One; cues uniform phrase anchor, role rules, learned detector; retrieval genre/BPM, feature distance, hybrid and approved embedding. R41 converts these to executable CI and listening protocols. R35 hardware qualification remains open.
