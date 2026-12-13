# Dependency and music-provider approval matrix
All candidates require pinned version/commit, code + model + training-data + transitive dependency inventory, licence file and distribution review. No blanket legal approval. Research licences do not imply production permission.

| Component | Preliminary licence evidence / decision |
|---|---|
| C++20 toolchain, React/TypeScript, Tauri | qualify exact toolchain/npm/crates; review all transitive licences and notices |
| miniaudio | public domain/MIT-0 candidate (R35); Windows device support qualify |
| PortAudio / RtAudio | permissive candidates; verify exact versions |
| JUCE | AGPL/commercial alternative; approval before linking |
| Signalsmith Stretch | MIT candidate, verify included dependencies |
| Rubber Band | GPL/commercial, commercial licence required for proprietary strategy unless legal alternative approved |
| SoundTouch | LGPL candidate; redistribution obligations reviewed |
| élastique | proprietary agreement required |
| libsamplerate / r8brain | permissive candidates; exact licence and integration review |
| Beat This! / Explore This! | MIT code/weights per R36; verify checkpoints, dataset and dependency conditions |
| Essentia, Discogs-EffNet, MERT variants | restricted or dual/noncommercial terms may apply; research only until approved |
| CLAP / other embeddings / stems | checkpoint-specific approval required; defer |
| SQLite | public-domain core; patched version verified; wrappers separate |
| HNSWlib / OR-Tools | Apache-2.0 candidate, add only when performance justifies; solver dependencies checked |
| Codec libraries | review decoder licences, patent/territory and distribution requirements; no unreviewed FFmpeg bundle |
| Mixxx | GPL; architectural reference only, no copied implementation in proprietary product without review |
| Fonts | system default; verify individual font licence before bundling |
| Datasets | annotations and audio rights separate; no bulk commercial track ingestion without permission |

Provider operations default deny unless explicit documented approved purpose and scope. No commercial integration enabled by this research.

| Provider | Candidate use | Block until approval |
|---|---|---|
| Local authorised file | playback, analysis, preparation; user verifies intended use | public performance/publishing/training not automatically granted |
| Independent label | agreed audio, stems, features, discovery | any use outside written licence |
| MusicBrainz | approved CC0 core identity | supplementary noncommercial data and commercial API/replication terms separately reviewed |
| Discogs | allowed display/link/label data | restricted cache/use/AI; terms and attribution/expiry |
| Bandcamp | purchased collection import via supported Subsonic client | commercial processing, storage, training, redistribution pending agreement |
| Beatport | future approved partner | AI-connected metadata/audio, raw processing, recording, unapproved playback |
| Spotify | separate approved private playback/metadata purpose | AI ingestion, ordinary mixing, public performance, recording, combining services |
| Apple Music | permitted MusicKit functionality only | raw PCM, DJ processing, training, monetising access without permission |
| TIDAL | supported SDK/approved scope | commercial offering and DJ processing without separate contract |
| SoundCloud | permitted links/metadata/preview | unauthorised download/cache/mix/AI/commercial use |
| Mixcloud | permitted publishing route for user-cleared output | no unrestricted audio extraction or universal publication licence |

Rights evidence includes provider/version, source URL/contract ID, territory, expiry, purpose, capabilities, authorised identity, revocation handling, storage retention, attribution. Check before discovery/cache/analysis/AI/render/export; do not strip lineage. Exports must distinguish personal audio from public performance/publishing rights. No legal conclusion that owning a file permits commercial remixing. Recheck at launch and periodic policy review. EU/UK/US specialist counsel before release. Product name and equipment imagery/trademarks need clearance; generic profiles with documented behaviour until permitted.
