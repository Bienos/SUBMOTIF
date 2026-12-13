# R35 qualification plan — not executed
All values are proposed release or pilot thresholds, not measured results. Record hardware, OS, driver, pinned libraries, compiler flags, sample rate, buffer, power/thermal conditions and test fixture hashes. Audio callback metrics measured using safe instrumentation, exported outside callback; use Apple Instruments audio analysis and hardware loopback for end-to-end latency. Windows comparable tracing and hardware loopback later.

| ID | Test | Proposed gate |
|---|---|---|
| AE01 | Device routing | Independent stereo master and cue on 4 outputs; no cue leakage into recording; documented stereo-only fallback |
| AE02 | Callback deadline | 48k/128 frames = 2.667 ms. P99.9 processing <= 1.33 ms under qualified two-deck load; zero deadline misses/xruns in 2h, then 6h soak; four-deck target separately |
| AE03 | Latency | P95 physical control-to-analogue output <= 20 ms for gain/pitchbend in wired reference configuration; publish keylock/jog/round-trip separately. Not blanket guarantee |
| AE04 | Quantization | Synthetic pre-scheduled event lands within one output sample, before algorithmic compensation; verify actual compensated click alignment separately |
| AE05 | Grid drift | Fixed rational BPM test 6h no accumulated rounded-beat error beyond one sample; variable tempo fixture validated against grid |
| AE06 | Seek/loop/slip | 1,000 loop repeats no cumulative timing drift; cue/slip state tests and no unintended clicks on controlled signals |
| AE07 | Stretch | Test ratios 0.94/0.97/1/1.03/1.06, 0.84/1.16 stress, extreme separate; output length after compensation within documented boundary tolerance; stable tone pitch error <= 10 cents; no nonfinite samples |
| AE08 | Stretch quality | Blind, level-matched paired preference or MUSHRA-like test where valid reference exists; compare kick attack, bass, stereo, artefacts and CPU; accept only after pilot defines noninferiority margin |
| AE09 | Reproducibility | Identical plan, mode, graph state and block schedule -> identical output on same deterministic build or documented reason; block size variation within preliminary -90 dBFS RMS residual for linear deterministic fixtures, separate nonlinear/time stretch tests |
| AE10 | Isolation | Network timeout, UI stall, analysis and export stress cannot create xruns in qualified conditions; UI can recover without changing render state |
| AE11 | Overload/recovery | Queue overflow and decoder starvation explicit, affected source muted cleanly; no stale samples, no crash, no unbounded growth |
| AE12 | Hotplug | No crash, stale device handle, surprise playback or corrupt project; logical state recoverable; physical audio gap expected |
| AE13 | DSP | EQ and filter responses measured against synthetic reference; test routing, gain, stability, finite output, phase, shared resources; hardware fidelity requires separate measured targets |
| AE14 | Memory | 2 decks with 30s decoded 48k stereo float32 per deck = 23.04 MB, 4 = 46.08 MB; bounded cache including seek windows and stretch buffers; no post-warmup growth beyond documented tolerance |
| AE15 | Licensing | Dependency pinned, notices and transitive obligations reviewed before release; no GPL/commercial component in proprietary distribution without appropriate decision |

## Hardware matrix
Primary: Apple Silicon base configuration with 8 GB or more, built-in stereo then wired class-compliant 4-output interface; 44.1/48/96 kHz, 64/128/256/512 frame buffers if supported. Secondary: Apple Silicon 16 GB+, additional interfaces. Windows x64 with supported WASAPI devices and separately approved ASIO adapter if needed. No test machine has been run here. Baseline two decks then four with keylock and effects; separate background analysis stress. 64 frames at 48k = 1.333ms; 256 = 5.333ms; 512 = 10.667ms. These are deadlines, not measured end-to-end latency.

## Stretch corpus
At least 40 authorised excerpts (tight kick, rumble, distorted bass, hi-hats, tonal pads, mixed passages, silence and synthetic known references); include dynamic ratios and reset/seek tests; use same sample rate, aligned output, matched level, random ordering, expert and nonexpert listeners. Include failure examples and test on unseen recordings. No corpus acquired. CPU/latency/quality separate; do not claim winner based on licence or vendor marketing.
