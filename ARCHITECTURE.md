# Architecture — selected direction
macOS ARM64 first, Windows later. Tauri 2 + React/TypeScript shell (conditional); Rust host owns validated application commands, job orchestration and one SQLite writer; C++20 core via narrow C ABI owns real-time transport/DSP; miniaudio and Signalsmith candidate qualification. Python music analysis worker private IPC, bounded resources, no DB writes; exact descriptors and beat model candidate; migrate hot paths only if packaging/performance warrants. Headless offline renderer same core, separate instance and immutable plan. No network service required, no microservices. Optional provider adapters and LLM isolated by permission policy. R35/R36 contracts remain valid unless documented ADR supersedes.

```mermaid
flowchart TD
  UI[React UI] --> HOST[Tauri host / command dispatcher]
  MIDI[MIDI] --> HOST
  HOST -->|bounded prepared controls| CORE[C++ live DSP core]
  CORE --> DEVICE[Native audio device / master and cue]
  CORE -->|bounded telemetry| HOST
  HOST --> DB[(SQLite + content-addressed blobs)]
  HOST --> WORKER[Isolated analysis worker]
  WORKER -->|validated results| HOST
  HOST --> PLANNER[Bounded Set Maker worker]
  DB --> PLANNER
  PLANNER --> PLAN[Immutable proposed render plan]
  PLAN --> OFFLINE[Separate instance of same DSP core]
  OFFLINE --> HOST
  HOST --> POLICY[Rights gate and optional adapters]
```

Ownership: host project head authoritative; immutable revision accepted via CAS, render plan derived; core live state authoritative during playback; source frames vs output/project frames distinguished; UI snapshots not audio authority. Worker and planner cannot mutate live state or accept revisions. Source/analysis/grid/profile/DSP versions and rights lineage flow end to end. C ABI no exceptions across boundary, allocate off callback. Device callback never disk/network/DB/locks/alloc/JSON. Background workload throttle; failure/cancel explicit. Local file references + compact caches, no entire PCM duplication. R39 schema, project format, API contracts specify persistence and recovery.

Proposed eventual repository (not implemented): apps/desktop (UI/host); engine/audio (CMake C++ core, tests); intelligence/analysis (worker); intelligence/planner (initial Python implementation outside audio, native if needed); profiles/ (registry); integrations/ (optional); tests/; benchmarks/; scripts/; root CLAUDE.md + current research kit. Do not copy entire legacy app into production directories. Use one Git repo. Fallback: if Tauri/FFI qualification fails choose one full JUCE or Electron/native route after licence/maintenance review; if miniaudio fails use PortAudio/OS adapter; if Signalsmith fails evaluate Rubber Band/élastique. Record ADR and tests before switching.
