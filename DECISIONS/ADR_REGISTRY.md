# ADR registry — one number per decision across all branches
Reconciled 19 Dec 2026. Branches had reused the same ADR numbers for different decisions. Each decision now has one
number everywhere; renamed files keep their old number in this table ("was").

**Rule:** ADR numbers are global across branches. Before writing an ADR, take the next free number below and add a row
here in the same commit. Next free number: **ADR-122**.

ADR-001 … ADR-064: unchanged, common to all branches.

| ADR | Decision | Branches | Was |
|---|---|---|---|
| ADR-065 | FX cue, beat FX sub-parameter, submix bus, WASH OUT, slip hot cue, eject, trim off, saved loops | 20 branches | — |
| ADR-066 | Active loops, SYNC ratio, per-channel colour types, more beat FX and sub-parameters, output settings | 20 branches | — |
| ADR-067 | Two beat FX units, six more beat FX, HELIX/HELIX OUT/FILL OUT per the manuals, active loops in the library | 20 branches | — |
| ADR-068 | Set Maker: pace, fade-out endings, genuinely different alternatives | adoring-ritchie-g91c1g | — |
| ADR-069 | Evidence-based Set Maker scoring, diversity passes, crate gaps, corrected provider registry | adoring-ritchie-g91c1g | — |
| ADR-070 | Main-pool role filter: percussion/texture tools are layer material | adoring-ritchie-g91c1g | — |
| ADR-071 | Optional tempo ride: a master-tempo curve with both decks locked per beat | adoring-ritchie-g91c1g | — |
| ADR-072 | Key judged on the overlapping bars (per-bar chroma, pitch-class consonance) | adoring-ritchie-g91c1g | — |
| ADR-073 | Lead/vocal-like activity per bar, and a veto on overlapping leads | adoring-ritchie-g91c1g | — |
| ADR-074 | Deck roles for four decks, and short looped layers | adoring-ritchie-g91c1g | — |
| ADR-075 | Staggered per-band handover and a rendered flat-loudness check | adoring-ritchie-g91c1g | — |
| ADR-076 | Open-licence catalogue import (Internet Archive netlabels, ccMixter) with licence lineage and credits | adoring-ritchie-g91c1g | — |
| ADR-077 | Landing page with a download of the Linux beta | 9 branches | ADR-068 on serene-goldberg-hn8xqf; ADR-068 on tender-bardeen-69s3mg |
| ADR-078 | macOS (Apple silicon) beta installer built in CI, unsigned | 9 branches | ADR-069 on serene-goldberg-hn8xqf; ADR-069 on tender-bardeen-69s3mg |
| ADR-079 | Landing page graphics are generated from the app's sources, and make no sound | 8 branches | ADR-070 on tender-bardeen-69s3mg |
| ADR-080 | Windows x64 beta installer built in CI, and the page in Polish and English | 9 branches | ADR-070 on serene-goldberg-hn8xqf; ADR-071 on tender-bardeen-69s3mg |
| ADR-081 | Linux is no longer offered on the landing page; the Windows card states the Visual C++ runtime requirement | 7 branches | — |
| ADR-082 | The macOS app is ad-hoc signed in CI, so a downloaded copy is not reported as "damaged" | 7 branches | — |
| ADR-083 | Landing page tells what you can do, not what the screens look like; animated layer added | 6 branches | — |
| ADR-084 | A playable techno sketch on the landing page (supersedes the "no audio demo" rule of ADR-079 for this section) | 5 branches | — |
| ADR-085 | Landing techno sketch: sound rebuilt along common techno production practice | funny-ramanujan-q83dqw, hopeful-gates-zsjjf3, laughing-keller-lmwzkm, peaceful-ritchie-o9o40b | — |
| ADR-086 | Landing techno sketch: seven styles, each with its own kit, after reference-track research | funny-ramanujan-q83dqw, hopeful-gates-zsjjf3, laughing-keller-lmwzkm, peaceful-ritchie-o9o40b | — |
| ADR-087 | Landing page: realistic waveforms, example library, groovebox controls, set-planner table, legal pages | funny-ramanujan-q83dqw, hopeful-gates-zsjjf3 | — |
| ADR-088 | Landing techno sketch: measured against 18 real techno tracks; hiss removed; rumble addendum reverted | funny-ramanujan-q83dqw, hopeful-gates-zsjjf3 | — |
| ADR-089 | Landing techno sketch: each style measured against real tracks of the same style | funny-ramanujan-q83dqw, hopeful-gates-zsjjf3 | — |
| ADR-090 | Locks anywhere in a set: locked runs that may move | optimistic-pascal-eyrkqt | ADR-065 on optimistic-pascal-eyrkqt |
| ADR-091 | Set Maker as a guided flow: describe, choose, shape, finish | optimistic-pascal-eyrkqt | ADR-066 on optimistic-pascal-eyrkqt |
| ADR-092 | Beat FX types 32–42, eight chainable FX modules, per-module tempo, wet LPF, TIME GATER | beat-fx-types-32-plus-0pbw02 | ADR-068 on beat-fx-types-32-plus-0pbw02 |
| ADR-093 | Playlist import and matching (Spotify, SoundCloud, CSV/text); licensed skins default on for the owner's build | sharp-cannon-o3gkec | ADR-068 on sharp-cannon-o3gkec |
| ADR-094 | Free music search and download (Jamendo) | sharp-cannon-o3gkec | ADR-069 on sharp-cannon-o3gkec |
| ADR-095 | Getting music, one-click sets, Booth browser and a friendlier shell | brave-shannon-9s7rvj | ADR-068 on brave-shannon-9s7rvj |
| ADR-096 | More free sources, track designer, playlist shopping list, animated landing | brave-shannon-9s7rvj | ADR-069 on brave-shannon-9s7rvj |
| ADR-097 | Set Maker research-spec implementation decisions | laughing-bell-nwewoy, laughing-keller-lmwzkm (merged 91b5d7c4) | ADR-070 on laughing-bell-nwewoy |
| ADR-098 | Talk: spoken and typed requests, generated takes with the user's own Google key | laughing-keller-lmwzkm | ADR-068 on laughing-keller-lmwzkm |
| ADR-099 | Expectation Engine: a listener-expectation model over the rendered mix | dreamy-tesla-ukxwq2 | ADR-068 on dreamy-tesla-ukxwq2 |
| ADR-100 | Usable span in a take, a take as a layer, editable takes | laughing-keller-lmwzkm | ADR-069 on laughing-keller-lmwzkm |
| ADR-101 | Reuse before buying, local tone, "bring it back", lesson link, Talk evaluation | laughing-keller-lmwzkm | ADR-070 on laughing-keller-lmwzkm |
| ADR-102 | Minimal visual refresh of the desktop app shell | dreamy-tesla-ukxwq2, happy-meitner-tvil3q | ADR-068 on happy-meitner-tvil3q; ADR-074 on dreamy-tesla-ukxwq2 |
| ADR-103 | Reveal timing for transitions (Anticipation v2, item 1) | dreamy-tesla-ukxwq2 | ADR-069 on dreamy-tesla-ukxwq2 |
| ADR-104 | Refresh layers and shape-aware layering (Anticipation v2, item 2) | dreamy-tesla-ukxwq2 | ADR-070 on dreamy-tesla-ukxwq2 |
| ADR-105 | "Surprise it well" discovery (Anticipation v2, item 3) | dreamy-tesla-ukxwq2 | ADR-071 on dreamy-tesla-ukxwq2 |
| ADR-106 | Per-track Anticipation map in the Library inspector (Anticipation v2, item 4) | dreamy-tesla-ukxwq2 | ADR-072 on dreamy-tesla-ukxwq2 |
| ADR-107 | Expectation lessons in Learn (Anticipation v2, item 5) | dreamy-tesla-ukxwq2 | ADR-073 on dreamy-tesla-ukxwq2 |
| ADR-108 | Free, openly licensed music libraries (search, add, play) | lucid-wright-pldyhj | ADR-068 on lucid-wright-pldyhj |
| ADR-109 | Landing page: a two-deck DJ booth of researched hard techno, as a second view of the loop maker | magical-euler-ogpuc6 | ADR-090 on magical-euler-ogpuc6 (before the registry) |
| ADR-110 | More free music libraries: Wikimedia Commons and Audius | lucid-wright-pldyhj | ADR-109 on lucid-wright-pldyhj (collided with magical-euler's ADR-109) |
| ADR-111 | Europeana; free-music libraries reviewed and not added | lucid-wright-pldyhj | — |
| ADR-112 | Funkwhale (a pod the user chooses) | lucid-wright-pldyhj | — |
| ADR-113 | Secrets in the system keychain; Freesound and Openverse | lucid-wright-pldyhj | ADR-110 on lucid-wright-pldyhj (collided with the renumbered ADR-110 here) |
| ADR-114 | Groove sketch, listening fixes, billing holds (guide revision of 19 Dec 2026) | laughing-keller-lmwzkm | ADR-109 on laughing-keller-lmwzkm (collided with magical-euler's ADR-109) |
| ADR-115 | Swap at the next bar, tap my rhythm, try it in my loop, playback coverage gate, chapter intent words | laughing-keller-lmwzkm | — |
| ADR-116 | Hardgroove journey, listening exercise and browser comparison | serene-wright-27agbu, magical-euler-ogpuc6 | ADR-110 on those branches (collided with lucid-wright-pldyhj ADR-110) |
| ADR-117 | Europeana project key slot at build time; more libraries reviewed | lucid-wright-pldyhj | ADR-113 on lucid-wright-pldyhj (collided with dreamy-tesla ADR-113) |
| ADR-118 | Netlabels library, genre search, Dogmazic | lucid-wright-pldyhj | ADR-114 on lucid-wright-pldyhj (collided with laughing-keller ADR-114) |
| ADR-119 | One implementation per feature after merging every branch | dreamy-tesla-ukxwq2 | ADR-115 on dreamy-tesla-ukxwq2 (collided with laughing-keller ADR-115) |
| ADR-120 | Loop maker: lazy sample kit, cheaper frame loop, per-style drops | focused-cannon-rrsbj5, magical-euler-ogpuc6 | ADR-111 on those branches (collided with lucid-wright ADR-111) |
| ADR-121 | macOS download, sign-in and license experience (proposed; prototype only) | focused-keller-lvnru0 | ADR-111 on focused-keller-lvnru0 (collided with lucid-wright ADR-111) |
| ADR-122 | One logo in app and site; Home hero returns to the SUBMOTIF scene | focused-lamport-36g2yt | new |
| ADR-123 | Sign-in and licence mock-up in the app; Connections strip on Home | focused-lamport-36g2yt | new |
| ADR-124 | Local prefill of music-library keys from keys.local.json | focused-lamport-36g2yt | new |
| ADR-125 | Default music-library keys for every user (build-time project keys, user key wins) | focused-lamport-36g2yt | new |
