# R40 — Performance and qualification budgets
Prefer measuring actual workflow on reference hardware rather than quoting invented real-time throughput. R35 timing contract and R36 benchmarks remain in force. Reference proposed machines: Apple M1/M2 8GB baseline, Apple M-series Pro 16GB recommended, Windows x64 16GB i5/Ryzen5-class future, wired multichannel class-compliant interface. No access to these reference devices in this research run; all targets unmeasured. Qualify specific OS, driver, device, power mode, build and dependency hashes. Do not conflate device callback period, reported latency and measured control-to-analogue latency.

| Budget | Proposed initial gate / method |
|---|---|
| 48k/128 frames callback | 2.667ms deadline, p99.9 <=1.33ms with 2 decks; record max, underruns, scheduling gaps |
| Four decks | same test after 2-deck baseline; 256 frame fallback explicitly disclosed, no silent downgrade |
| Gain/control latency | p95 <20ms wired loopback for ordinary control; separately measure keylock algorithm delay |
| Stability | 2h continuous prototype gate, 6h professional soak; zero observed underruns on qualified hardware, no unbounded memory |
| Grid timing | synthetic exact within 1 output frame; source inference separately measured R36 |
| UI | p95 interaction response <100ms for local edits and search input; 60Hz target during scroll, measure actual frame timing |
| 10k library | filter/sort p95 <200ms cached; first page bounded <=100 items; measure cold/warm separately |
| 100k references | metadata only, paged queries; no promise full audio analysis; benchmark exact vs ANN recall/latency |
| Analysis | useful waveform/metadata first; report x realtime for each stage, peak RSS; pause/heavy work under playback; no invented throughput gate until pilot |
| Set generation | first estimated candidate <=5s for 100–300 crate on qualified machine; extended search <=30s budget; render asynchronous, progress and cancellation |
| Render | throughput ratio measured by core/profile/keylock; full 1h at 10x would take 6min; no instant export promise |
| Memory | on 8GB baseline aim active 2-deck app + worker <=2GB RSS, bounded caches and no monotonic growth; stop heavy worker in performance |
| Audio cache | four decks ×30s ×48k×2×4 = 46.08MB PCM, overhead separate |
| Cancellation | p95 <1s acknowledgment, current chunk may finish; no accepted state changed |
| Recovery | no acknowledged durable edits lost in injected process-crash test; restore/relink test; power-loss depends storage/fsync |

Profiling matrix: 44.1/48/96k, 64/128/256/512 frames supported, 2/4 decks, keylock off/on, cue active, filter/effects worst supported path, background scan idle/full, UI scrolling and timeline zoom, device changes, low disk, thermal/battery 30min+, suspend/resume, provider disconnect. Measure callback monotonic timestamps and xrun counters via bounded telemetry; release build with instrumentation overhead measured, not debugger. Loopback inject timestamped control pulse, record physical output via wired interface; latency distribution and clock uncertainty. Soak at nominal supported buffer, track RSS/CPU/temperature, job queue size, audio gaps, checksum logs. UI trace virtualized waveform tiles. Use p50/p95/p99.9 and max + sample counts, median across repeated cold/warm runs. Hardware qualification report lists unsupported configurations instead of broad promises.

Scale: cache 24 passages ×64 float32 ×10k = 61.44MB plus overhead; 100k=614.4MB. Avoid O(N²) compatibility; bounded project cache (R37). Waveforms min/max tiles per source time, level-of-detail based on visible range; do not draw every sample for six hours. Store sparse control events, stream rendering and output chunks; 6h stereo 48k float32 ~8.29GB so use RF64/W64 or split/approved compressed format if WAV 4GB limits exceeded; validate writer support. Backpressure on queues, worker thread count bounded by profiling; when audio load increases throttle analysis and render, keep controls and master independent. Windows qualification after Mac release, no implicit ASIO claim. Benchmark suite is a research specification, not executed results.
