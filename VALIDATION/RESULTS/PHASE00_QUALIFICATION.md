# Phase 00 qualification report — 13 Dec 2026

## Environment (actual)
Linux 6.18 x86_64 VM, 4 vCPU, 15 GB RAM, no `/dev/snd` (no audio hardware), Ubuntu 24.04 userland.
g++ 13.3.0, clang 18.1.3, CMake 3.28.3, Ninja 1.11.1, rustc/cargo 1.97.0, Node 22.23.5, npm 10.9.9.
webkit2gtk-4.1 2.52.6 (Linux Tauri build only). macOS ARM64 target: NOT RUN (no Mac available).

## Pinned dependencies
| Component | Version / commit | Licence | Use |
|---|---|---|---|
| miniaudio | 0.11.26, tag commit 877ea4a7c2601c7b0f2a44e83dfac42e6470fea6 | MIT-0 / public domain | device I/O + WAV/AIFF/FLAC/MP3 decode |
| Signalsmith Stretch | 1.4.0, a670068d9aeb64913331d5cc29337b19a457a7df | MIT | keylock candidate (not yet in live path) |
| signalsmith-linear | 0.6.4, de55e6a50ffcf6f8f43f649692d94691c7025151 | MIT | FFT for analysis + stretch |
| SQLite (via rusqlite `bundled`) | rusqlite 0.44.0 (exact libsqlite3-sys in Cargo.lock) | public domain / MIT | persistence |
| Tauri | 2.x (exact in Cargo.lock / package-lock.json) | MIT/Apache-2.0 | desktop shell |
| React / Vite / TypeScript | per package-lock.json | MIT / Apache-2.0 | UI |
Full transitive SBOM/licence review: NOT RUN (phase 09 gate AE15).

## Commands and results
```
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build engine/build
./engine/build/engine_tests          # 19 passed, 0 failed (see phase01 results for list)
./engine/build/sm_qualify --null --seconds 3   # output: phase00_sm_qualify.txt
```
| Check | Result |
|---|---|
| Device enumeration (default backends) | ALSA reachable, only the "Discard all samples" pseudo-device; open failed → **BLOCKED: no audio hardware** |
| Device enumeration + open + callback (null backend) | PASS: 4 ch @ 48 kHz, 128-frame period, 1124 callbacks in 3 s, engine frame advanced, 0 over-deadline. VM timing only, not a latency claim |
| Stereo/4-ch output routing on hardware (AE01) | BLOCKED (no device); routing verified headless in engine tests |
| Engine CPU, 2 decks 44.1→48 kHz + EQ + filter, 128-frame blocks | median 25.9 µs, p99 86.4 µs, p99.9 163 µs, max 1.84 ms (VM, unpinned, not AE02 evidence) |
| Signalsmith Stretch synthetic tone, ratios 0.84–1.16 | PASS: 440 Hz preserved (< 0.01 cents), finite, ~55–70× realtime single-threaded, latency 2880/2880 frames |
| Stretch listening quality (AE08) | NOT RUN (no corpus/listeners) |
| SQLite bundled build | PASS when host crate builds (phase 03) |
| Tauri 2 Linux build | see STATUS (built in phase 07 work) |
| Measured end-to-end latency (AE03) | NOT RUN — no claim |

## Decision
Candidates selected per ADR-044. No fallback needed so far. Hardware gates remain blocked, which blocks only the advertised latency/routing capability, not development.
