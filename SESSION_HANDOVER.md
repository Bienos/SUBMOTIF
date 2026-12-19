# Session handover — 19 Dec 2026
Branch `claude/lucid-wright-pldyhj`. Environment: fresh Linux x86_64 container (installed here: libasound2-dev,
WebKitGTK/GTK dev packages, webkit2gtk-driver, tauri-driver), null audio device, network to the music libraries.

## 19 Dec 2026 (later) — Netlabels, genres, Dogmazic (ADR-114)
- Netlabels (IA `collection:netlabels`) as its own library; genre buttons (Techno, House, …) search by tag in IA,
  Netlabels, Jamendo, Audius, Funkwhale, Freesound. Verified live + real app (26 pass + 1 skip).
- Dogmazic (Ampache 8, Bearer key from the keychain) implemented from the docs, NOT verified: the owner could not
  sign up. Live test `live_dogmazic` runs with DOGMAZIC_API_KEY when an account exists.
- Checked the 95.0 BPM Netlabels "techno" track: correct (kicks on the 95 BPM grid; the release is mainly trip-hop).
  Six Jamendo techno tracks: 125/126.73/128 BPM grids sit on the kicks; sedub 117.32 BPM is wrong but reported with
  confidence 0.30 (shown as "check"); two others could not be judged in the sampled window. No analyser change.
  Release genre tags are now shown in Internet Archive / Netlabels results.

## 19 Dec 2026 (later) — Europeana key default (ADR-113)
- Owner asked to build their Europeana key in: not done (Europeana terms: keys confidential, per user/application;
  secrets never in the repo). Added a build-time `SUBMOTIF_EUROPEANA_PROJECT_KEY` slot used when no user key is set;
  needs a Europeana-approved project key before use in a distributed build. Owner's key verified via environment.
- Reviewed, not added: Dogmazic (account needed — possible with the owner's account), Library of Congress (no rights
  data), DPLA (key; mostly links), Smithsonian (little audio). Real app 26 pass + 1 skip.

## 19 Dec 2026 (later) — Funkwhale (ADR-112)
- Funkwhale 2.x pods (user chooses one in Settings; suggestions open.audio, music.humanoids.be, tanukitunes.com):
  anonymous `/api/v2/tracks/` search, licence codes → CC URLs, listen address on the chosen pod, Opus/Ogg requested
  as MP3 (`to=mp3`). Pod login not built.
- Verified: unit, live on open.audio (MP3 + transcoded Opus), real app 25 pass + 1 skip (Wikimedia rate limit).
  Openverse's token rejection path also observed in that run.

## 19 Dec 2026 (later) — Europeana (ADR-111)
- Europeana added (user's free API key in the keychain, `X-Api-Key` header; open-licence sound items; archive files
  play, viewer-only items open their page; archive hosts: public-DNS rule). Reviewed and not added: Incompetech (no
  per-track licence), hearthis.at (no licence data), Funkwhale open.audio (API 404), Musopen (403).
- Verified: unit 10, live (demo key api2demo: 30 items, 24 files → 123.4 BPM), real app 23 pass + 1 skip.
- Owner: a personal Europeana key (pro.europeana.eu/page/get-api) for real use; the demo key is for tests only.

## 19 Dec 2026 (later) — key storage, Freesound, Openverse (ADR-110)
- `host/src/secrets.rs`: OS keychain via keyring-core + native stores (macOS/Windows/Secret Service), allowlisted
  names, values never returned/logged/stored elsewhere. Settings → Online services → "Keys" (save/replace/remove,
  shows "(saved)" only); Openverse registration form (e-mail goes to Openverse only).
- Freesound (`/apiv2/search/`, `Authorization: Token`, HQ MP3 previews) and Openverse (client credentials → bearer
  token, cached in memory; only Wikimedia files playable) added as credential-gated libraries.
- Verified: unit 9 (freemusic/providers/secrets), real GNOME Keyring round trip + no-keychain message, real app 23/23
  incl. key never in the data folder or IPC and clear wrong-key messages. SBOM 378 (21 new, all MIT/Apache).
- Freesound verified with the owner's key (environment network secret; proxy-injected): live + real app 23/23.
- Fix: HTTPS clients now use the OS trust store (`util::platform_tls`); before, ureq's bundled roots were used
  despite ADR-055 (failed behind a TLS-inspecting proxy). All live tests re-run (Wikimedia still rate-limited here;
  MusicBrainz passed on retry after one "busy").
- Not verified: Openverse registration/token/search (rate-limited address); macOS and
  Windows keychains at runtime.
- Owner: Freesound commercial agreement before release. The Freesound key is a network secret on this cloud
  environment (live test: `FREESOUND_API_KEY=proxy-injected`; the proxy CA must be in the system trust store).

## 19 Dec 2026 (later) — more free libraries (ADR-109)
- Added Wikimedia Commons (CC MP3s, opt-in) and Audius (CC tracks; only ungated artist-enabled downloads play,
  others "Open on Audius"; downloads redirect to independent content nodes → public-DNS-only rule for Audius).
  File signature now names the downloaded file (Audius WAV originals). Openverse and Freesound recorded as not built
  (OS keychain for their secrets; Openverse 10 anonymous searches/day).
- Verified: unit 7 (freemusic + registry), live Audius (16 CC → 2 free → 9.0 MB → 137.1 BPM → decode), real app
  16/16 incl. Audius play and Commons search (15 tracks).
- Not verified: Commons download — Wikimedia rate-limits this shared address (429 on API and upload.wikimedia.org);
  run `cargo test --release --test freemusic_live -- --ignored live_wikimedia` on a normal connection.
- Owner: contact details for the client identity (Wikimedia policy) before release; Audius API Terms review.

## 19 Dec 2026 — free music libraries (ADR-108)
- New `host/src/freemusic.rs`: Internet Archive (CC/public-domain audio items), ccMixter, Jamendo (user's client ID);
  licence recognised from the URL or the result is dropped; download → normal library import → analysis → deck.
  Provenance + licence in `external_metadata` (confirmed); cue sheets append credits. Registry entries in
  `providers.rs` (+ `allowed_with_credential`). Desktop: Discover → "Free music libraries" panel (search, filters
  no-ND/no-NC, Play on deck 1, Add to library, Source); Settings → Online services toggle + Jamendo client ID;
  Library inspector shows source and licence.
- ccMixter: server 403s downloads without a Referer from its own pages → not circumvented; rows open the track page.
  Its API 502s on `sort=rank`, pages > 8, and pages containing certain uploads → pages of 8 with bisection.
- Verified: unit (freemusic 5 incl. duplicate download + registry), live opt-in test (search both, IA download/import/analyse/decode),
  real app `e2e/free_music.py` 10/10, host lib 29 + 5 integration suites, frontend tsc + build, SBOM unchanged.
- Jamendo verified with the owner's client ID (env `JAMENDO_CLIENT_ID`, not stored): live test + real app 13/13.
  Fix: Jamendo serves MP3s as `text/html`, so downloads are now checked by audio signature, not Content-Type.
- Not verified: big FLAC downloads; audible output; cue-sheet credits through the
  export dialog; full 46-step smoke not re-run (fixture set not recorded; changed screens' selectors unaffected).
- Next: owner — Jamendo agreement before commercial release; decide whether to ask
  ccMixter for app downloads; contact string in the client identity before release.

# Session handover — 14 Dec 2026
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).

## 14 Dec 2026 — licensed units
- 38 licensed replica units (flag-gated, NOT LICENSED; rights holders in COMMERCIAL/LICENSED_SKINS.md). Engine gained beat FX
  (17 types), SPACE/DUB ECHO, send bus, master isolator/EQ, booth bus, COMP, pre-EQ cue, key shift, vinyl start/brake, mute,
  memory cues (engine tests 35/35).
- Real-app verification with the licensed build (apps/desktop/e2e/licensed_controls.py + licensed_retest.py): 344/349 targeted
  checks pass (5 n/a), 2985 controls operated, every one without a visible result re-tested on a fresh unit; 0 dead controls.
  Results: VALIDATION/RESULTS/skins/realapp_sweep.md.
- ADR-065 closed the listed engine gaps (beat FX CUE/preview, beat FX sub-parameter, submix bus, WASH OUT, slip hot
  cue, eject, trim off, saved loops in the library — migration 4) and the units use them; engine 36/36, real-app
  targeted 344/349 (5 n/a) + new-feature checks 7/7. Full sweep not re-run after that.
- ADR-066 then added active loops (loop_arm; flags per track under `activeloops.<asset>` in localStorage — the
  library has no flag field), SYNC ×½/×2, per-channel colour types, colour PITCH/WIDE FILTER, beat FX 17–25, the
  DJM-S/REV7 sub-parameters, reverb freeze, flanger polarity, limiter, attenuators, booth MID, send cue, submix
  meter, ×4 rates; units bound. Real app: targeted 344/349 (0 fail), new-feature checks 10/10.
- ADR-067: two beat FX units (target 0/1 on every beat FX control), TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH,
  REV ROLL, BEAT BREAK, HELIX speed, HELIX OUT/FILL OUT per the REV7 manual, active-loop flag in the library
  (migration 5). Real app: 344/349 (0 fail), new-feature checks 10/10.
- Not verified: behaviour against physical units; listening; hardware MIDI. Still missing: X1850 Scratch and PUMPER,
  ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH, FADER SYNTH scale, HP/LP FILTER fine fluctuation, MOBIUS falling, more than
  two effects at once (SEVENTY Multi FX, Serato multi mode), factory BEATBREAK patterns (not published).

## State
Phases 00–09 done earlier (qualified local Linux beta, ADR-044…050). Phase 10 (owner instruction of
13 Dec 2026: implement all feasible advanced functionality) is implemented A1–A10:

| Item | What | Verified here | Not verified |
|---|---|---|---|
| A1 | Analysis v2: groove, Bark spectra, recurrence, microtiming (analyser 0.2.0) | analyser fixtures 5/5 | real-music accuracy |
| A2 | Masking, groove fit, tension, anticipation, novelty/development in estimates + planner (ADR-051) | models tests, 2 h soak | weights on real music |
| A3 | 3–4 deck layering over solo spans + bridge layers across handovers (ADR-052, ADR-061) | multideck.rs renders | listening |
| A4 | Generic EQ profiles (ADR-053); hardware-style players + mixer, selectable models, engine scratch/reverse/slip/colour filter, hot cue pads, manual loops (ADR-062, ADR-063) | engine 30/30, smoke 46/46 (re-run after true-scale SVG units); licensed replica skins flag-gated: CDJ-3000X + 5 mixers (ADR-064) | hardware feel, MIDI jog |
| A5 | Learned preferences, Bradley–Terry, hold-out gated (ADR-054) | learning tests | real users |
| A6 | Capability registry, MusicBrainz identity, discovery modes, store links (ADR-055) | unit + opt-in live test | other providers need agreements |
| A7 | Research-only Spleeter 4-stem separation in `experimental/`, SBOM release-exclusion guard; stems as layer-only derived assets in `research-stems` builds (ADR-056, ADR-060) | reconstruction −299.8 dB, stems sensible on fixtures | quality on real music; counsel review |
| A8 | Five A/B listening lessons from the user's library: bass, phrase, filter, groove, tempo (ADR-057) | multideck.rs, smoke | learner test |
| A9 | Plain-language transition notes, accepted-set insight, getting-started (ADR-058) | smoke 40/40 | usability study |
| A10 | Windows cross-build (engine, host, tests, desktop check), manual CI matrix (ADR-059) | cross-build OK; CI run 49147329690 green on ubuntu-24.04, macos-latest, windows-2022 | Windows/macOS audio/MIDI hardware, installers, signing |

## How to verify (commands used this session)
```bash
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build engine/build
engine/build/engine_tests                                  # 29/29
python3 -I engine/tests/analyzer_fixtures.py engine/build  # 5/5
cd host && cargo test -q --lib                             # 24
cargo test -q --test multideck --test set_maker --test security --test live --test library_analysis
python3 tools/sbom.py                                      # 357 components, 0 blocked, research guard PASS
# app smoke (Xvfb + tauri-driver): VALIDATION/RESULTS/PHASE07.md → 46/46 (phase07_e2e_smoke.txt)
cargo test -q --features research-stems --test stems      # research build: stems contract
# research separation: experimental/README.md → a7_separation.txt
```

## Next exact actions
1. Re-run `.github/workflows/cross-platform.yml` (Actions → cross-platform → Run workflow): Linux and macOS
   passed; Windows failed on file replacement, fixed in a5e96b1 — confirmed by run 49147329690 (all three green, ADR-059).
2. Owner/external: licences for the replica skins (COMMERCIAL/LICENSED_SKINS.md); hardware qualification, macOS signing, counsel review (incl. Spleeter weights),
   provider agreements listed in ADR-055, listening/user studies — see COMMERCIAL/RELEASE_READINESS.md.
3. Feasible software next: MIDI jog → scratch binding; grid inheritance for stems from their source (stems are sample-aligned);
   layer "partners" (two layers sharing a phrase); a breakdown-handover lesson.

### 13 Dec 2026 — licensed faces redrawn from manufacturer references
All six licensed units (CDJ-3000X; DJM-A9, DJM-V10, Xone:96, Xone:92, MODEL 1) were redrawn from official
top views / manual drawings (ADR-064 addendum). Verified: type-check, preview renders, licensed app built and
full Booth rigs screenshot-reviewed; default build smoke 46/46 (first run had one flaky failure in the Settings
taste-profile step, "filter-assisted avoided", which waits 5 s for the profile to save — unrelated to the faces,
passed on rerun; worth hardening); SBOM release-exclusion guard PASS; no product names in the default bundle.
Not verified: the licensed faces in WebKit on macOS/Windows; behaviour against real hardware; licences (none).
