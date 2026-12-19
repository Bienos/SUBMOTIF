# Session handover — 19 Dec 2026
Branch `claude/dreamy-tesla-ukxwq2`.

## 19 Dec 2026 (night) — macOS DMG signed with Developer ID and notarised
`cross-platform` run 50535102598 (commit 3dc93d4, `bundle=true tests=false only=macos-latest`) ran with the six Apple secrets set by the owner
(Developer ID Application certificate, team VZL7T9RS76). The run's own gates passed: authority chain Developer ID Application -> Developer ID
Certification Authority -> Apple Root CA, `stapler validate`, and `spctl --assess` = `accepted`, `source=Notarized Developer ID`. Checked here on the
downloaded artifact: SHA-256 equals CI's (0fab9d2d...05a9, 7,231,939 bytes), team id in the signature, stapled ticket (`Contents/CodeResources`), no
licensed-skin or research-stem strings. Published with `make_download_manifest.py <dmg> --built 2026-12-19 --notarised`; the page then drops the macOS
warnings and shows a "Signed and notarised" badge. **Not verified:** opening the app on a Mac. The Windows `.exe` is still unsigned and from cb42a7a.
The signing key was generated in a cloud session, so treat it as exposed to that session; the owner may revoke it in the Apple portal and issue a new
one from Keychain Access. Download section: one main card for the visitor's system (`site/motion.js`); a "deck" button variant was tried and rejected.

## 19 Dec 2026 (evening) — macOS DMG rebuilt from the newest integration line
Branch `claude/fervent-allen-irzbm1` merged `claude/dreamy-tesla-ukxwq2` (ef9aebe) and built the DMG with `cross-platform`
(run 50533230134, commit 8626e3e, `bundle=true tests=false only=macos-latest`). Verified here: artifact SHA-256 equals CI's
`SHA256SUMS.txt` (2c2c444a...661a, 7,224,102 bytes); the image is HFS with an arm64 `SUBMOTIF.app` holding `submotif-desktop`,
`submotif-analyze` and `_CodeSignature/CodeResources`; neither binary contains `SUBMOTIF_LICENSED_SKINS` or `research-stems`; the CI step
that mounts the DMG and checks the seal passed. Published with `tools/make_download_manifest.py <dmg> --built 2026-12-19`
(`--check` agrees). **Not verified:** launching the app on a Mac. The build is ad-hoc signed and not notarised: no Apple secrets were
set, so the Developer ID path (signing, notarisation, stapling, `spctl`) in `cross-platform.yml` has never run. The Windows `.exe` on the
page is still from the earlier build (cb42a7a). Known, already on main: `tools/landing_graphics.py --check` fails (expects five
transition recipes, the app has six).



## 19 Dec 2026 (evening) — every branch merged into `claude/dreamy-tesla-ukxwq2`; duplicates consolidated (ADR-119)
**State:** all 28 `claude/*` branches as of 19:10 UTC are ancestors of this branch, including the parallel
integration line `sleepy-archimedes-yk0ng0` and the newest `focused-keller-lvnru0`.
- **Verified here:** engine_tests 45/45; host lib 156 passed / 1 ignored; every host integration suite passes (live
  network tests ignored); tsc and desktop `cargo check` clean; app smoke **89/89**
  (`VALIDATION/RESULTS/smoke_integrated_89.txt`). The SBOM release-exclusion guard passes on a stripped build
  (`SUBMOTIF_LICENSED_SKINS=0`).
- **Consolidated (ADR-119):** one free-music implementation (`freemusic`; credits now travel with sets), one playlist
  import (`wishlist`, SoundCloud link import folded in), one key store (`secrets`), `generation.rs` removed.
- **Schema:** migrations from the branch lines converge (6–11, catch-up macro, music_jobs column check); the migration
  registry and fingerprint test from the Talk line guard them.
- **ADR numbering:** collisions renumbered at each merge (registry rows say from what); next free **ADR-122**.
  Parallel sessions kept taking numbers from their own stale registry copies (ADR-109…111 were each claimed several
  times). Sessions should fetch `DECISIONS/ADR_REGISTRY.md` from this branch before numbering.
- **Not verified:** the macOS/Windows builds of the merged tree; listening; live calls of providers whose tests are
  ignored; the merged guided-flow Set UI from optimistic-pascal was **not** taken (current Set screen kept).
- **Still moving:** other sessions push to their branches continuously; anything pushed after 19:10 UTC is not here.

## 19 Dec 2026 (later) — ADR-115: swap at the next bar, tap my rhythm, try it in my loop, coverage gate, intent repair
Implemented and tested here (null audio device, Xvfb): engine `PreviewSwap`; groove-sketch A/B from the next bar; Tap my
rhythm; lesson "Try it in my loop"; assessed answers gated on native playback coverage; Talk chapter-intent words rank
repair options by `intent_fit`. Merged the integration line (`claude/dreamy-tesla-ukxwq2` @ 932052b) into this branch:
the groove-sketch ADR is ADR-114 there; migration registry fingerprints for 10/11 now match the canonical SQL.
**Not verified:** crossfade and tap timing on real audio hardware; the E2E smoke (64/64) ran before the merge, not on the
merged tree. Not done: "Finish my phrase", "Keep what just happened", Gemini Live, MRT3. No DMG built (waiting for the
other sessions to merge). See `VALIDATION/RESULTS/ADR115.md`.

## 19 Dec 2026 — Anticipation (Expectation Engine) v1, E1–E5
- Design: SPECIFICATIONS/EXPECTATION_ENGINE.md (rev 3), ADR-099 (E1–E2 accepted, E3–E5 proposed).
- Code: `host/src/expectation.rs` (model core), `host/src/anticipation.rs` (Booth logic), IPC `booth_anticipation` /
  `set_booth_intent` / `reset_anticipation`, UI `AnticipationPanel` (above the rig), `AnticipationNext` (below it) and
  `AnticipationLane` (under the generic player's beat view).
- Verified here: host lib 33/33 + integration suites; app smoke 50/50 (7 synthetic fixtures made with
  `engine/build/sm_fixture`, e.g. `sm_fixture Alpha.wav --bpm 126 --seed 1`; Beta/Delta use `--hats sixteenths`, Epsilon `--style perc`).
- Container setup needed here: `apt-get install libasound2-dev libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev
  librsvg2-dev webkit2gtk-driver`, `cargo install tauri-driver --version 2.2.0 --locked`.
- Not verified: listening, targets and weights on real music, lanes on the turntable and licensed faces (not drawn), hardware.
- E3: `host/src/setmap.rs` (estimated + rendered set maps, cache in `<data>/anticipation/`), IPC `anticipation_map` /
  `anticipation_play`, UI `AnticipationView` on the Set screen. Test: `cargo test -q --test anticipation_map` (needs engine/build).
  Estimate↔render agreement r = 0.54 (test) and 0.39 (smoke set): the rendered map is the one to read.
- E4: `host/src/shape.rs` (target shape, presets, pinned-preserving presets), planner penalty `Ctx::shape_penalty`
  using `setmap::handover`, IPC `shape_preset`, shape editing on the Anticipation view + preset/influence in the brief.
- App smoke 55/55. One run of the same build failed 3 Booth mixer checks (a deck still playing at the EQ switch), and the re-run
  passed: a timing flake in the Booth part of `e2e/smoke.py`, root cause not found (log `a11_anticipation_smoke_flaky_run.txt`).
- E5: stream weights (`Brief.stream_weights`, map weights), why panel (`Candidate.anticipation`, `planner::swap_step`,
  IPC `swap_step`), disagree feedback (IPC `anticipation_feedback`, kind `anticipation_disagree`). App smoke 60/60.
- Smoke flakes: Booth pause made robust (`pause_deck`); a second, separate flake at the Transition lab Propose button
  (log `a11_anticipation_smoke_flaky_run2.txt`). Worth a pass over the smoke's waits.
- v2 reveal timing (ADR-103): `Junction.reveal`, planner `best_reveal`, Lab A/B, IPC `reveal_curves`. App smoke 61/61 once;
  other runs hit unrelated timing flakes (log `a11_smoke_flakes_v2a.txt`): the smoke needs a hardening pass.
- v2 refresh layers (ADR-104): shape-aware solo layering, `Layer.refresh`; multideck test extended.
- v2 surprise-it-well discovery (ADR-105): `retrieval::discover_surprise`, Discover button, Set "Surprise it well here".
- v2 inspector map (ADR-106): `setmap::track_map`, IPC `track_anticipation`, `TrackAnticipation` in the Library inspector.
- v2 Learn lessons (ADR-107): `reveal` and `settle` lessons; no refresh-layer lesson (needs a multi-deck preview).
- App smoke 62/62 (first run) after all v2 items.
- Merged the minimal visual refresh from `claude/happy-meitner-tvil3q` (sidebar nav, neutral tokens, real icons, WCAG
  checks), now ADR-102. Anticipation panels use the new panel style. App smoke 62/62 on the merged app.
- ADR numbers reconciled across all branches (DECISIONS/ADR_REGISTRY.md): one number per decision; this branch's
  Anticipation ADRs are ADR-099 and ADR-103–107, the visual refresh ADR-102. Next free number: see the registry.
- Smoke hardened (VALIDATION/RESULTS/smoke_hardening.md): causes were layout shifts (inspector loading, the
  Anticipation hover line and Booth panel resizing under the pointer: app fixed with fixed-height lines), data loading
  after navigation and toasts. `click` now waits for an uncovered, settled target and fails clearly on a misdirected
  press. 5 consecutive runs 62/62 with no notes.
- Next: calibration with real music and listeners when available.

# Earlier handover — 14 Dec 2026
# Session handover — 15 Dec 2026 (macOS app delivery)
- Owner has a Mac (Apple silicon) and tried `xattr -cr /Applications/SUBMOTIF.app`: no `.app` exists anywhere because CI only
  runs `tauri build --no-bundle`. Added `.github/workflows/macos-app.yml` (manual dispatch): `tauri build --bundles app`,
  ad-hoc `codesign`, `.dmg` via `hdiutil`, uploaded as artifact `SUBMOTIF-macos-arm64`. **Implemented, not run, not verified.**
  Dispatch via API returned 404 because the workflow file is not on the default branch (`claude/serene-wright-27agbu`);
  it can be run after that file is merged/cherry-picked there. Local alternative on the Mac: `cd apps/desktop && npm ci &&
  npx tauri build --bundles app` (Xcode CLT, cmake, Node 22, Rust 1.97.0). Developer ID signing/notarisation still not done.
Branch `claude/lucid-wright-pldyhj`. Environment: fresh Linux x86_64 container (installed here: libasound2-dev,
WebKitGTK/GTK dev packages, webkit2gtk-driver, tauri-driver), null audio device, network to the music libraries.

## 19 Dec 2026 (later) — more free libraries (ADR-110; was ADR-109 on lucid-wright, renumbered at the merge)

## 19 Dec 2026 (later) — Netlabels, genres, Dogmazic (ADR-118)
- Netlabels (IA `collection:netlabels`) as its own library; genre buttons (Techno, House, …) search by tag in IA,
  Netlabels, Jamendo, Audius, Funkwhale, Freesound. Verified live + real app (26 pass + 1 skip).
- Dogmazic (Ampache 8, Bearer key from the keychain) implemented from the docs, NOT verified: the owner could not
  sign up. Live test `live_dogmazic` runs with DOGMAZIC_API_KEY when an account exists.
- Checked the 95.0 BPM Netlabels "techno" track: correct (kicks on the 95 BPM grid; the release is mainly trip-hop).
  Six Jamendo techno tracks: 125/126.73/128 BPM grids sit on the kicks; sedub 117.32 BPM is wrong but reported with
  confidence 0.30 (shown as "check"); two others could not be judged in the sampled window. No analyser change.
  Release genre tags are now shown in Internet Archive / Netlabels results.

## 19 Dec 2026 (later) — Europeana key default (ADR-117)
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

## 19 Dec 2026 (later) — key storage, Freesound, Openverse (ADR-113)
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

## 19 Dec 2026 (later) — more free libraries (ADR-110)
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
Branch `claude/brave-shannon-9s7rvj`.

## 19 Dec 2026 (later) — sources, designer, playlists, landing (ADR-096)
- catalog.rs: ccMixter (chunked fetch of 4 + record fallback because its API 502s on bigger pages; BPM tags),
  Jamendo (user client id; download host *.jamendo.com; re-read by id). ccMixter's file server returns 403 to app
  downloads → in-app download refused, UI opens the track page instead (do not work around).
- starter::Design + design_preview/design_keep + screens/Designer.tsx.
- wishlist.rs (parse/match/store) + spotify.rs (PKCE loopback 127.0.0.1:43821/callback, token in memory) +
  components/Playlists.tsx. Spotify API per Dec 2026 changelog: /playlists/{id}/items, `item` field, Personal tier.
- Home.tsx: animated landing (CSS/SVG only; reduced-motion respected).
- Commands: host `cargo test -q --lib` 34/34; `cargo test --release --test free_sources_live -- --ignored` ok;
  real app `e2e/getmusic.py --online` 15/15, offline 12/12, `e2e/smoke.py` 47/47; engine unchanged.
- Not verified: Jamendo live, Spotify live sign-in/import (needs owner's app + Premium), listeners, users.
- Next: Openverse with registered credentials; Bandcamp collection once permitted; auto-cue next set track in Booth.

## 19 Dec 2026 — first-run experience (ADR-095)
Owner asked for SoundCloud/Spotify import "regardless of licences", default music, a proactive Set Maker,
usable decks and a more creative design.
- Streaming audio is NOT imported (DRM + terms; CLAUDE.md). The app explains it and offers: own SoundCloud
  uploads via downloaded files, purchased files, the free catalogue, the starter pack.
- `host/src/starter.rs`: 8 generated tracks (118–128 BPM). `host/tests/starter_pack.rs` (run with --release):
  every tempo recovered exactly, all grids qualified, 8-track 13.2 min set planned. Keys come out as the
  relative major in most tracks (analyser reading of the i–VI–III–VII progression) — harmless, noted.
- `host/src/catalog.rs`: Internet Archive netlabels, CC/public-domain only, licence summary, 200 MB cap, one
  file per track, licence JSON next to the file; Tauri commands `install_starter_pack`, `catalog_search`,
  `catalog_release`, `catalog_download` (opt-in online switch).
- UI: sidebar shell (icon-only in the Booth and below 1280 px), Home, Get music, Quick set (vibes, length cap,
  fallback to 75 % length ×3), option labels in plain words ("flow 71 % · one rough spot"), Play in Booth,
  Booth browser + "mixes next", toasts click-through (a toast was covering the new Load button — found by E2E).
  Booth rig fit gets a 6 px margin (a ~5 px clip of the right deck existed).
- Commands: `cargo test -q --lib` 27/27; `cargo test --release --test starter_pack` 1/1; security/set_maker/live/
  library_analysis/multideck all ok; engine 38/38; SBOM guard PASS (no new dependencies); real app via
  tauri-driver + Xvfb: `e2e/getmusic.py --online` 9/9, `e2e/smoke.py` 47/47 (fixtures: sm_fixture Alpha 126,
  Beta 127, Gamma 128, Delta 128 intro:16,groove:48,outro:16, Epsilon 129 major, Zeta 127 sixteenths, Tool - Shaker perc).
- System packages installed in this container for the build: libasound2-dev, libwebkit2gtk-4.1-dev, xvfb,
  webkit2gtk-driver; `cargo install tauri-driver`.
- Not verified: listeners on the starter pack; archive.org long-term; real users on the redesign.
- Next: Spotify/SoundCloud *playlist metadata* → "shopping list" matched against the library (needs the user's
  own API app registration; metadata only), Bandcamp purchased-collection import once permitted, set playback
  auto-cue of the next set track in the Booth.

# Session handover — 14 Dec 2026
Branch `claude/beat-fx-types-32-plus-0pbw02` (the session is configured to push only there). The branch named in the task, `claude/serene-wright-27agbu`, exists on the remote at `6a980de` ("Results and handover after ADR-067"); this branch contains that commit and is 16 commits ahead of it (no divergence), so `serene-wright` can be fast-forwarded to this branch's head whenever the owner wants — it was not pushed to without permission. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
# Session handover — 15 Dec 2026
Branch `claude/laughing-keller-lmwzkm` (fast-forwarded to `claude/laughing-bell-nwewoy` 271fd18, then ADR-068, now ADR-098).
Environment: Linux x86_64 container, no audio/MIDI hardware, no microphone, no Google key.

## 19 Dec 2026 — Talk and generated takes (ADR-098)
- Owner asked for Google voice control and "songs by talking"; plan approved: own key in the OS keychain, one HTTPS
  request per push-to-talk (not Gemini Live), keyring dependency.
- Built: `host/src/talk.rs` (EN/PL local grammar, strict tool-call validator, screen pin), `voice.rs` (16 kHz WAV),
  `google.rs` (Interactions API adapter, failure classes), `music.rs` (quote → approval → one job → validated WAV →
  Save to crate; migration 7), `secrets.rs` (keyring), `engine/src/capture.cpp` (separate input device),
  MIDI `Target::Talk`; UI: Talk panel + draft card + take inbox on the Set screen, Google panel in Settings.
- Verified: engine 39/39, host lib 60 (+1 ignored keychain test, passes with GNOME Keyring), integration suites,
  E2E smoke 52/52 incl. 6 Talk/Google checks. Details: `VALIDATION/RESULTS/ADR068_TALK.md`.
- Not verified: anything against Google or a real microphone/controller.

## 19 Dec 2026 (later) — takes in use (ADR-100)
- Usable span in a saved take (+ saved loop), a take as a layer over a chosen track (compare → Keep → Undo, Talk
  "put the take under this track"), editable takes ("Keep editable": Google stores 55 days) with priced edits as new
  versions (Talk "at 0:32 replace the ride …"). Migration 8.
- Fixed three real defects in the shared offline renderer / layering (see ADR-100): command-queue overflow and an
  empty-deck pause on windows deep into long sets (also hit Keep-the-landing on late transitions), and lock hashes
  broken by re-sorting automation.
- Verified: host lib 64, all integration suites incl. new `takes.rs`, E2E smoke 55/55. Not verified: Google edits.

## 19 Dec 2026 (latest) — Talk follow-ups (ADR-101)
- Reuse before buying (similar takes on the draft), local darker/brighter with measured change and Keep/Undo,
  "bring it back near the end", "Show me what that means" → Return lesson, EN/PL evaluation corpus + live runner.
- Verified: host lib 66, talk_eval 33/33 local and 0 unasked paid actions, takes.rs tone −5.7 dB, smoke 58/58.

## 19 Dec 2026 (evening) — groove sketch (ADR-114)
- Merged laughing-bell 91b5d7c4 and the ADR registry (migrations 7/8 music, 9 drum marks, 10 groove takes).
- Groove sketch on the Set screen; listening fixes (stale results, lead-in, exposure on answer, preference before
  answer); billing reserve-at-confirm + daily limit. Verified: host lib 86, all suites, node 3/3, smoke 60/60.

## Next exact actions (Talk)
1. Owner: in Settings → Talk and generated music, paste a paid-tier Gemini key, switch on spoken requests; try
   "bass out one bar earlier" by holding Talk. Or from a terminal:
   `GEMINI_API_KEY=… cargo test --release --test google_live -- --ignored --nocapture understand`
   and the whole corpus: `GEMINI_API_KEY=… cargo test --release --test talk_eval -- --ignored --nocapture`
2. Owner, paid (US$0.10): switch on new music and generate one take, or run the `lyria` live test with
   `SUBMOTIF_ALLOW_PAID=1`. Report whether the take parses, its tempo and how many usable bars the grid finds.
3. Owner, paid: tick "Keep editable" on one take and price an edit from the inbox; report whether the edited version
   keeps tempo and length. Then: Gemini Live conversation, MRT3 play-along on a supported Mac.

## Earlier: session handover — 15 Dec 2026 (merged from `claude/peaceful-ritchie-o9o40b`: beta installers, landing page, ADR-077…086)
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).
Branch `claude/serene-wright-27agbu` (earlier sessions); this session `claude/adoring-ritchie-g91c1g`. Environment:
Linux x86_64 container, no audio/MIDI hardware, no Mac, no Windows host (Wine broken here).

## 14 Dec 2026 (later) — R44 follow-ups, in dependency order (ADR-070 …)
Branch `claude/adoring-ritchie-g91c1g`. Each item: implemented on synthetic fixtures, **not listened to, not verified on real
music**. Numbers and exact commands: `VALIDATION/RESULTS/r44_followups.txt`. Environment setup for a fresh container is listed there.
- **0 Main-pool role filter (ADR-070)** — percussion/texture tools stay on decks 3–4 (`TrackModel::main_role`, `Brief.tools_in_main`).
  Finding: the analyser's `kick_on` is relative to the track's own low band (99 % on a kick-less tool), so it is gated by low-band
  presence; passage `foundation` is unreliable across breakdowns. Real analyser output: full tracks Main, Shaker/Rims LayerTool; unclear
  abstains (stays in the pool). Unit 31/31, multideck 2/2, set_maker/library_analysis/security/live pass, probe unchanged. App smoke:
  first run 23/1 failed (Booth "Load deck 1" step, planner-independent, not reproduced), re-run 46/46.

- **1 Optional tempo ride (ADR-071)** — `Brief.tempo_ride` (BPM per transition, default 0 = constant master tempo; UI "Tempo" select on the Set
  screen). The master moves across each overlap beat by beat with both decks stepped to it (`DeckSegment.rate_steps`, `RateStep`); the validator's
  exact clock check handles the piecewise rate, the planner adds a `ride_alignment` check (beats within 2 frames). Placement-aware planner
  (`master_at/rate_at/span`), solo layers follow the track's steady master, bridge layers are skipped while riding, cue sheet shows
  "126.00 → 129.00 BPM". Verified on fixtures: lib 35/35, set_maker (ride plan renders `full_render_verified`, exact length, rendered kick lag
  ≤ 0.4 ms vs 0.6 ms on the constant control), probe unchanged with the ride off. Not listened to; rides in solo spans, ride-aware transition
  preview and in-overlap drift in the risk estimate are not built.

- **2 Key judged on the overlapping bars (ADR-072)** — analyser 0.3.0 writes per-bar `chroma` (12 values) and `tonal_share`; the host
  ranks a pair's alignment among the 12 transpositions by expected interval-class dissonance on the overlapping bars (`models::overlap_tonal`;
  a rate change is a transposition, there is no keylock) and **abstains** when either side is below 30 % tonal frames or the alignments
  barely differ. It replaces the whole-track Camelot label in the "tonal" family of transitions and layers (`Estimate.tonal`, `tonal_basis`;
  the label stays only as fallback for analyses made before 0.3). **Analyser version bumped → existing libraries re-analyse in the
  background.** Finding that motivated it: whole-track key labels on the fixtures were wrong/low-confidence (Alpha Am read "A", confidence
  0.09). Verified on fixtures: lib 37/37, analyser fixtures 5/5 (+ chroma checks), engine_tests 38/38, tonal_overlap (real analyser:
  same key 0.00, Em 0.33, relative C 0.38, Gm 0.47, tritone Ebm 1.00; intro/intro abstains), suites pass, probe re-run (changed as
  expected, no improvement claimed). Not verified: any listening; interval weights are engineering choices, not fitted; full-mix chroma
  (no stem separation), the recipe EQ is not applied to the chroma.

- **3 Lead/vocal-like activity and the overlap veto (ADR-073)** — analyser 0.4.0 writes `bars.lead_mask` (16 bits per bar): per frame it
  looks for one dominant harmonic line (f0 150–1200 Hz, ≥ 4 harmonics, dominance over any second series, audibility, ≥ 25 % of its power
  above 400 Hz so bass lines do not count), consolidated in time. **Heuristic, not a singing-voice detector; set on synthetic voices/leads
  only.** `models::lead_overlap` counts the 16ths where both tracks have a lead over an overlap; `Brief.lead_overlap_max_s` (UI "Vocals
  and leads", default 2 s, null = off) drops junction candidates in the planner and layer/bridge passages in `layering.rs`; a locked prefix is
  never vetoed; Lab proposals only warn and show the seconds. **Analyser version bumped again → libraries re-analyse in the background.**
  Verified on fixtures: lib 39/39, analyser fixtures 8/8 (voice/synth recall 1.00, chord-pad control 0, 0 slots on lead-free fixtures),
  `lead_overlap` (measured overlap 4.76 s = fixture truth; singing layer vetoed over singing tracks, allowed over an instrumental one),
  all other suites, probe unchanged except 32 expanded states at 60 min (not isolated). Findings: a melody on a kick-less tool stops the analyser
  qualifying its grid; layer material is any analysed track the brief does not exclude. Not verified: real vocals, listening.

- **4 Deck roles for four decks and short looped layers (ADR-074)** — a layer now has a `role` (percussion → deck 3, texture/vocal → deck 4, other
  extra deck as fallback; three decks: all on deck 3): percussion/texture from the analyser's passage scores, `vocal` from drum-less passages with ≥ 35 %
  lead-like sixteenths (ADR-073 masks). Tonal roles must have an assessable, fitting key (≤ 0.35) or they abstain (texture is accepted unjudged
  where nothing pitched can be assessed; percussion is not held to the key). A layer is a 16/32-bar passage played through **or a 1/2/4/8-bar loop**
  repeated over the same span: `DeckSegment.repeats` (not serialised at 1) + engine `LOOP_ARM` armed right after `PLAY`, so the loop is the
  existing DSP core (no new audio path). Loop rules: last bar must resemble the first, a loop must beat the best passage by 0.05, vocal is never
  looped, bridges stay played through. `Brief.layer_loops` (default true; Set screen "Layer loops" with 3–4 decks). Cue sheet and Set screen show role and loop.
  Verified on fixtures: lib 44/44 (+ roles→decks, loop selection with seam test, tonal gate; mutation-checked), `looped_layer` (real engine: looped
  render equals the tiled bars to 3e-8 at rate 1.0 and 3.5e-5 at 1.02/48 kHz outside ≈ 1000 frames after each wrap; fractional period 188235.294, no drift),
  `multideck` 3/3 (a 24-bar percussion loop file is layered as a 4-bar loop ×8 on deck 3 from real analyser output, set renders full_render_verified,
  layer window +0.59 dB), probe unchanged, other suites pass. Not verified: listening; real vocals/acapellas/stems (the vocal role is only
  unit-tested on synthetic masks); how repetitive a held loop sounds; bridge loops; fader/EQ movement inside a loop.

- **5 Staggered per-band handover and a rendered flat-loudness check (ADR-075)** — new recipe `Staggered` ("Staggered handover", last in
  `ALL`, offered at 16 bars only): the incoming's highs take over in bars 0–6, its mids in 0–16, its lows in the last 3 (equal-power curves
  for mids/highs via new `Curve::GainPowerIn/Out`, linear for lows, no headroom factor). `schedule::ramp` now clamps to each control's
  range (a mid cut bottoms out at −27 dB). Every preview now reports `flatness_db` / `band_flatness_db` (largest deviation of the overlap's bar
  power from a straight line in power between the 2 bars before and after; < 220 Hz, 220–1760 Hz, > 1760 Hz) with a 3 dB `flatness` *warning*
  (never an error); Lab shows it. Stored learning vectors from before the sixth recipe are upgraded on load. Verified on fixtures: lib 47/47
  (band windows/ranges at 16 and 32 bars, flatness reading, vector upgrade; mutation-checked), `flat_handover` (real engine, two pairs):
  Staggered 16 reads 0.82 / 1.17 dB — flatter than blend (2.02 / 2.77), bass exchange (1.91 / 2.29) and filter-assisted (2.94 / 3.38), **not**
  flatter than percussion first (0.45 / 0.25) or two plain linear faders (0.03 / 0.42; the fixtures sum almost coherently, so the sag of
  uncorrelated recordings is not reproduced); at 32 bars it reads 3.55 / 3.93 dB (the outgoing's mids sit at their floor for half the overlap,
  the engine's 350 Hz bell cut reaches the low band — read from the filter definition, not isolated), which is why 32 is not offered. Other
  suites pass; app smoke 50/50 (two new checks: Lab flatness row, staggered offered at 16 bars only); probe: planner never picked Staggered (expanded 114702 at 30 min, 156890 at 60 min). Not verified: listening; real tracks; other EQ
  profiles; the 6/16/3 windows and 3 dB limit are engineering choices.

- **6 Open-licence catalogue import (ADR-076)** — Library has a collapsible "Free music (open licences)" panel: search Internet Archive netlabels or ccMixter, see each
  item's audio files, Import. Only CC0 / public domain / CC BY / CC BY-SA licence addresses are accepted, re-read from the item at import time; https and the provider's own hosts only
  (redirects checked per hop); 1 request per 1.1 s; `Retry-After` honoured; generic User-Agent (no contact address in dev builds); 512 MiB cap + exact size check; off until the
  Settings → Online services switch is on (default deny). The file lands in `<data dir>/open_catalog/<provider>/<item>/` and goes through the normal import; migration 6 stores the licence
  lineage on the asset; credits appear in the cue sheet, M3U, portable project and a `.credits.txt` beside rendered WAVs (CC BY-SA adds a share-alike note; "not legal advice").
  The shared db lock is not held during downloads (`fetch` / `store` split). Verified: lib 53/53, security 4/4, loopback `open_catalog` (default-deny, 429 + Retry-After, UA, NC refusal,
  size mismatch, off-host redirect, lineage, credits everywhere; two mutations bite), **Internet Archive live** (search, item metadata, one real 8.2 MB MP3 import into a throw-away
  library), app smoke 52/52 (two new checks: refusal while offline / unknown provider, Library panel and notice). **Not verified:** ccMixter against the live service (unreachable from this
  container; adapter written from its documented query API, loopback-tested only); an online import from inside the app; analysis or listening of any downloaded file; ccMixter site terms
  (owner item); whether the credit text satisfies each licence in each publishing context. No new dependency. No Beatport / SoundCloud / Spotify / TIDAL adapter (partner agreements).

## 14 Dec 2026 — Set Maker research (R44) and planner work (ADR-068, ADR-069)
Owner asked: can the Set Maker use SoundCloud/Spotify/Beatport catalogues for ~1 h and shorter sets, how does the
algorithm connect tracks on 2/3/4 decks, research and apply.
- **Catalogues (R44 §3)**: every service streams full tracks into partner DJ apps, but only under partner contracts,
  and none permits recording/rendering/exporting a mix with streamed tracks. Registry corrected in `providers.rs`
  (`metadata_search`, `dj_streaming`, `render_export`; Deezer, Internet Archive netlabels, ccMixter added). No
  network adapter added. Recommended order: local + crate gaps (built) → open-licence import (permitted, not built)
  → Beatport partner "plan with streams, render after purchase" (needs agreement).
- **Planner**: pace target (UI default Club 112 bars), phrase-aligned fade-out endings, alternatives that differ in
  ≥ 1/3 of tracks plus diversity passes, median-level journey energy, repetition cost, 16 > 8 > 4-bar phrase fit,
  slow-down-weighted stretch, key out of the worst-family term, crate gaps (`gaps.rs`, IPC `plan_gaps`, Set screen).
- Measured on 40 synthetic tracks (R44 §2): 60-min wave set at Club pace 33 tracks/65 bars → 23 tracks/87 bars;
  transitions no longer all Percussion-first.
- Explainer page for the owner (interactive deck timeline, pipeline, scoring, providers) published as a private
  artifact; not in the repo.
- Verified here: unit 30/30; set_maker, multideck 2/2, library_analysis, live, security 4/4; release app smoke 46/46
  (tauri-driver 2.2.0, Xvfb; smoke fixtures recreated as listed in the results file). Results:
  VALIDATION/RESULTS/r44_set_maker.txt.
- Not verified: listening quality of any weight; real music; provider statements behind pages that refused automated
  reads. Pre-existing, seen in the smoke screenshot: percussion tools (e.g. "Tool - Shaker") can be chosen as main-
  sequence tracks; a role filter for the main pool is a small next step (R44 §5.2 item 4).


## 19 Dec 2026 — minimal visual refresh (ADR-102)
- Desktop UI restyled: neutral near-black tokens, sparing lime accent, left sidebar navigation (status + master meter
  at its foot), off-white primary / outlined secondary buttons, larger radii, roomier tables. CSS/TSX only.
- Verified here: `npm run build` (tsc + vite) passes; Library, Set and Booth screens rendered in Chromium via
  `vite preview` and inspected (no Tauri backend there, so IPC error toasts are expected).
- Not verified: Tauri WebView rendering and the tauri-driver E2E smoke (nav selectors unchanged by design).
- Mockups the restyle follows (landing page, Set planner, Library) are on the owner's private design canvas.
- Follow-up: neutral greys on the generic Booth hardware (licensed units untouched), lock icon instead of emoji,
  horizontal sidebar meter, quieter project list, 860 px prose width. Build passes; all seven screens screenshotted in
  Chromium via `vite preview`.
- Native check (VALIDATION/RESULTS/ADR068_UI_REFRESH.md): release app built and driven under Xvfb; new style renders in
  the Tauri WebView; E2E smoke best run 29 checks passed before WebKitWebDriver dropped the connection. The
  pre-restyle build dropped the same way. Fixed by disabling WebKit GPU paths under Xvfb (env vars in
  apps/desktop/README.md): **E2E smoke 46/46 on the restyled build** (adr068_e2e_smoke.txt).
- Real app icon from the SUBMOTIF mark (icons/source.svg). New `e2e/a11y_audit.py` (contrast, names, 24 px targets) in the
  real app: 0/0/0 after giving checkboxes a 28 px hit area. Manual WCAG still needed: Booth hardware gradients (103 texts),
  33 dense hardware controls, keyboard/screen reader. Smoke 46/46 ×2; flaky Settings step now waits for its select.


## 19 Dec 2026 — landing DJ booth (ADR-109), branch `claude/magical-euler-ogpuc6`
- Branch fast-forwarded to `claude/funny-ramanujan-q83dqw` (720e01b, the commit production serves), then: `site/booth.js` + `site/booth.css`, a two-deck booth
  as a second view of `#jam` ("Loop maker | DJ booth"; owner: "added as extra view, not replace"; the loop maker is unchanged and stays the default).
  Markup from `tools/landing_booth.py` (EN/PL). Research `RESEARCH/R45_HARD_TECHNO_REFERENCES.md` (Chlär, Yanamaste, Dax J, Alarico, "phill beerg" = Phil Berg).
- Thirty-two original tracks in four styles (crate filter by style); mixer after Xone/DJM conventions; beat FX; auto bass swap. `tools/booth_render.js` renders tracks offline;
  `tools/jam_compare.py` now also reads booth renders. 16 CC reference tracks (R45 section 5) were downloaded to the session scratchpad for analysis only.
- Checked: headless Chromium EN 1440 / PL 390, no console errors or page overflow; sync phase, loops, hot cues, kills, crossfader curves, all six FX,
  track loading, a full auto-mix (swap exactly on the bar line), switching views stops the other view's audio; `landing_graphics.py --check`,
  `landing_legal.py --check`, `make_download_manifest.py --check` pass. Measurements in ADR-109 and `VALIDATION/RESULTS/booth_sound.md`.
- Not verified: listening on speakers, Safari/Firefox, phones (CPU).
- Owner: "Deploy to production". Branch merged `funny-ramanujan` (production's 720e01b + the ADR registry; ADR-090 renumbered ADR-109) and pushed
  as da76884. The production deploy (redeploy of dpl_3wa6rBSefQw3f4PLFM3UJXreHMBS with this commit) was refused by Vercel: 402
  `api-deployments-free-per-day` (free plan, 100 deployments a day, used up mostly by automatic builds of other `claude/*` branches that fail).
  Owner: "change it" (in Vercel): the project's Ignored Build Step is now
  `[ -n "$VERCEL_GIT_PREVIOUS_SHA" ] && git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- site/` (skip only when site/ is unchanged since the
  branch's last successful deployment; a first version that compared HEAD^ cancelled one production build). Owner: "more tracks" twice: 32 tracks.
- Owner: "go live". New production builds were still refused (402), and Vercel promotes only production-target builds, so `submotif.vercel.app`
  was re-aliased to the READY git preview of 98579c7 (dpl_9xU9x8nnGZu6WgEVaM1g56KriSqx); the previous production deployment was
  dpl_3wa6rBSefQw3f4PLFM3UJXreHMBS (alias back to it to roll back). Checked on the live URL: EN/PL 200, booth view with 32 tracks plays and
  starts an auto-mix, loop maker intact, no console errors, both installers 200. `submotif-bienos.vercel.app` still points at the old build.
  The next production deployment (any branch) takes the alias over: deploy from this branch or merge it first.
- Owner: the page lags while mixing. Booth frame loop and audio graph optimised (ADR-109 "Performance": scheduler 250 ms ahead, worst stall
  94 ms; one deck's audio cost about 30-40 % lower; script and layout per frame down 4-9x); `jam.js` frame loop no longer reads layout per
  frame. Sound re-measured: within run-to-run variation. All interaction checks, the full auto-mix and the loop maker pass in headless Chromium.
- Owner: "go live now", then "do it other way" (Vercel still refused new deployments, 402 daily limit). The site is now hosted on Render:
  static site `submotif` (srv-dcjb0oqvcj2c73b7lav0, workspace "Patryk's workspace"), repo Bienos/SUBMOTIF, branch `claude/magical-euler-ogpuc6`,
  root `site/`, no build, auto-deploy on commits that change `site/`. First deploy dep-dcjb0p2vcj2c73b7lbdg served bbe00b4 (the lag fix) at
  https://submotif.onrender.com. `submotif.vercel.app` is a Vercel alias with a 307 redirect to submotif.onrender.com (paths kept); no Vercel
  deployment was needed. Checked: EN/PL, legal pages, logo, both installers 200 on Render; booth with 32 tracks plays and auto-mixes, loop maker
  intact, no console errors; the Vercel address redirects. To go back to Vercel hosting: assign the alias to a READY production deployment
  (that removes the redirect). The scheduled Vercel retries were cancelled. Landing-page changes on this branch now go live on push.

## 19 Dec 2026 — landing page realism pass (ADR-087), branch `claude/funny-ramanujan-q83dqw`
- Fast-forwarded from `pensive-cray-raea1d` (the latest landing work), then: `site/wave.js` + `site/real.js` + `site/real.css` (generated waveforms,
  invented example library, hero decks, tiles, explorer deck view + mixer, set planner table), loop-maker controls in `jam.js`/`jam.css`, new header
  and footer, legal pages from `tools/landing_legal.py` (EN/PL). Old hero HUD, orbit words, marquee and journeys demo removed.
- Checked: `landing_graphics.py --check`, `make_download_manifest.py --check`, `landing_legal.py --check` pass; headless Chromium 1440/390 px EN/PL with
  no errors or overflow; planner, explorer and loop-maker interactions scripted (results in ADR-087).
- Deployed 19 Dec 2026: merged `claude/hopeful-gates-zsjjf3` (logo, seven-style sound) here, then production deployment `dpl_FtV1uZFbS1r5zvjqWiPphUWCyqCb`
  of commit 2bcc65d is live at https://submotif.vercel.app (checked: EN/PL/legal pages 200, both installers 200, no console errors).
- Open for the owner: operator name/address and governing law for the legal pages; lawyer review; real track names now in use (sourced from SongBPM, ADR-087 addendum) need a lawyer's view; deploy (Vercel project `submotif`).
## 19 Dec 2026 — landing techno sketch: sound rebuilt (ADR-085)
- Branch `claude/hopeful-gates-zsjjf3`, fast-forwarded onto `claude/pensive-cray-raea1d` (the latest landing work, ADR-084) before this change.
- `site/jam.js` voices, mix and arrangement rewritten part by part after techno production tutorials; new Perc lane (EN/PL markup, CSS); Drop builds 4 bars.
  Bugs fixed: zero-length dub delay (comb ring on every stab), light-pad low-pass muffling the drums, kick tail that never decayed, swing at half strength.
- New `tools/jam_render.js`: renders each vibe and the Drop offline via `?jamdebug` and prints levels/bands; results in `VALIDATION/RESULTS/jam_sound.md`.
- Verified: offline renders (no clipping, mono low end, balanced bands, spectrograms as intended); live run EN 1440 px and PL 390 px without errors or overflow.
- Not verified: listening on real speakers/headphones, Safari/Firefox, phones (CPU). The owner was sent MP3 renders to judge by ear.
- Owner: "still something is a bit off, do further research". Research `RESEARCH/R44_TECHNO_SOUND_REFERENCES.md` (reference tracks and Attack Magazine /
  Beatportal / MusicRadar recipes per style) led to ADR-086: seven styles with their own kits, straight timing except Detroit, 6-bit hats,
  bit-crushed clap/perc where recipes use it, 909 knock in the kick, synth lane voice per style, tape-wobble echo, per-style loudness trim.
  New MP3s were sent. Next step depends on the owner's ears: which style still sounds off, and how.
- Owner: Warehouse had "so much weird background". Measured: the rumble reverb filled every gap (quietest frames 9 dB under the hits). Fixed by a
  shorter rumble reverb that rolls (silent on the kick, swells to the off-beat, falls away before the next kick) and less rumble in Warehouse and
  Hard (ADR-086 addendum). A before/after MP3 pair was sent.
- Owner (PL): the background was the hiss, and the rumble change sounded worse. Rumble change reverted. ADR-088: 18 real CC-licensed techno
  tracks measured with `tools/jam_compare.py`; the sketch's highs were a constant white-noise wash. Hats now mostly metallic, shorter, quieter,
  darker reverb, presence at 3 kHz, less rumble. All styles inside the references' range; not yet heard by the owner.
- Owner: "better", then "still weird, find real tracks per style". ADR-089: 33 CC tracks, 3-5 per style, per-style comparison
  (`tools/jam_compare.py` rewritten: kick, hat decay, groove, stereo width). Hats much shorter, punchier kick with less 60-150 Hz, real stereo width,
  even 16ths, Hard brighter with parallel drive. Each style within 0-3 measures of its references. Owner: "all sound good".
- Owner: "go live". Merged `claude/funny-ramanujan-q83dqw` (realism pass, mixer controls, legal pages, up to 5f2bb81) into this branch;
  this branch's ADR-087/088 renumbered ADR-088/089 (theirs keeps ADR-087). Production on Vercel (project `submotif`, https://submotif.vercel.app)
  is now deployment dpl_AtpTjy38RKaaYuqdnn5CgFQZ4moU, built from bfeb5d4 by redeploying the branch preview with target production.
  Checked on the live URL: pages 200, new jam.js served, EN 1440 / PL 390 all controls, Drop, grid, no console errors. Production is not
  tied to one branch: any session that redeploys another branch to production replaces this; merge before redeploying.

## 16 Dec 2026 — branch consolidation (landing page)
- Seven `claude/*` branches existed with no `main`; the default branch is `claude/serene-wright-27agbu` (ADR-067 head). The two landing-page branches
  (`tender-bardeen-69s3mg`, `serene-goldberg-hn8xqf`) built the Windows installer twice. This branch = `tender-bardeen` (fast-forward; it has the Polish page,
  handover explorer and journeys) + two workflow additions from `serene-goldberg` (`only` runner input, Windows installer content check; see ADR-080).
- Landing-page ADRs renumbered 068-071 -> **077-080** because Beat FX (`beat-fx-types-32-plus-0pbw02`, ADR-068) and Set Maker (`adoring-ritchie-g91c1g`,
  ADR-068..076) use the same numbers for other decisions. Still to resolve when those merge: 068 is claimed by both of them, and `optimistic-pascal-eyrkqt`
  adds ADR-065/066 that already exist here with other content.
- Checked: `tools/landing_graphics.py --check` passes (en, pl). `tools/make_download_manifest.py --check` fails only because the three installers are not
  committed (gitignored, ADR-077). The Windows CI artifact of run 49572055234 was downloaded and its SHA-256 matches CI's. The merged workflow file itself
  has not been run. Not deployed anywhere: a static host needs the installers hosted somewhere (e.g. a GitHub release; change the `downloads/` prefix in
  `tools/make_download_manifest.py`) or the download buttons 404.

## 15 Dec 2026 — landing page and downloadable beta
- `site/` (index.html, style.css, page.js, assets, downloads.json): honest landing page for the Linux and macOS (Apple silicon) betas. Hero schematic is generated
  (`tools/landing_transition_svg.py`); screenshots come from the installed package (`apps/desktop/e2e/landing_shots.py`, generated test tracks);
  the download card is generated from the real `.deb` by `tools/make_download_manifest.py` (`--check` detects drift). ADR-077, `site/README.md`.
- The `.deb` did not exist anywhere (never committed, no release/CI artifact), so it was rebuilt: default build, 6.62 MiB (was 4.33), tested as installed
  (smoke 47/47), removed cleanly. Licensed skins/research stems confirmed absent. Installer is gitignored: decide between committing it, a GitHub release,
  or another host, then deploy `site/`.
- macOS (owner: "we also need this for macOS", ADR-078): this container cannot build a Mac app, so `.github/workflows/cross-platform.yml` gained `tests` and `bundle`
  inputs. Dispatch it on a branch with `bundle=true tests=false`: macOS builds `SUBMOTIF_<ver>_aarch64.dmg`, Linux a `.deb`, each uploaded as artifact
  `submotif-beta-<OS>` (14 days) with SHA256SUMS. Run 49568694957 succeeded on all three systems; the `.dmg` was downloaded, its checksum matched CI, and it was
  inspected (UDIF, arm64 Mach-O, plist, no licensed strings). To refresh the page: download both artifacts and run
  `python3 -I tools/make_download_manifest.py <deb> <dmg> --built YYYY-MM-DD`, then `--check` (`site/README.md`).
- Windows (owner: "do it then and add to that landing page", ADR-080): the same workflow now builds `SUBMOTIF_<ver>_x64-setup.exe` (NSIS) on `windows-2022` and uploads `submotif-beta-Windows`;
  new input `only` runs one runner (`-f 'inputs[only]=windows-2022'`, macOS minutes cost 10x). Run 49572055234 succeeded, including a 7z check that the analyser sidecar is inside. The `.exe` was downloaded, checksum
  matched CI, and inspected here (PE x86-64, no signature, no licensed strings). `tools/make_download_manifest.py` now renders a Windows card and works for any mix of the three platforms; the page was
  regenerated from the real file and driven in Chromium (3 cards, no overflow, 0 external requests, download hash matches). Never installed or run on Windows; unsigned (needs a certificate, owner).
  The full-test run 49568863885 (engine, analyser, host tests on all three systems) also finished green.
- Unsigned and un-notarised: signing is wired but needs an Apple Developer ID and the six `APPLE_*` secrets (owner, financial). The Mac build was never run on a Mac.
- Not verified: the app on any Mac, Gatekeeper wording, Intel Macs, Firefox/Safari, screen reader/WCAG audit, public hosting, clean-machine install. Release gates in
  RELEASE_READINESS (name, icons, counsel, signing) still apply before any public launch; the page says so.
- Housekeeping found: PHASE09 cites a non-existent `scripts/stage-sidecar.sh` (build.rs does the staging); smoke fixtures had no committed generator
  (parameters recorded in `VALIDATION/RESULTS/landing_page.md`).

## 15 Dec 2026 — Windows installer and Polish page (ADR-080)
- Owner: "add macos and windows build" and "add PL / Eng switch language". `cross-platform` with `bundle=true` now also builds `SUBMOTIF_<ver>_x64-setup.exe` (NSIS) on
  `windows-2022` and uploads `submotif-beta-Windows`. Run 49577806511 succeeded on all three systems. The `.exe` was downloaded, its sha256 matched CI, and it was inspected
  (NSIS, x86-64 app and analyser, no licensed-skin or stem strings). `tools/make_download_manifest.py` takes `<deb> <dmg> <exe>` and renders both language pages.
- `site/pl/index.html` is the full Polish page; `index.html` and `pl/` are joined by a header switch (plain links, `hreflang`). `graphics.js` / `page.js` choose words from
  `<html lang>`. `python3 -I tools/landing_graphics.py --check` also checks that the two pages have the same structure. Edit both pages when changing copy (`site/README.md`).
- Downloads section is now three columns (Linux, macOS, Windows) with aligned buttons, hash in two lines, commands that wrap.
- Unsigned, never run on Windows. The installer downloads WebView2 when missing (Tauri default). SmartScreen will warn. A code-signing certificate is an owner decision (cost).
- Polish was written by Claude, not read by a native speaker. The app UI remains English only; the Polish page says so and keeps the app's own names for screens.
- Verified in Chromium only (EN and PL: 37 interaction checks each, no overflow 320–1440 px, downloads match their hashes, no external requests, switch keeps the section).
  See `VALIDATION/RESULTS/landing_page.md`. Not deployed; installers gitignored.

## 15 Dec 2026 — landing page redesign
- `site/` now explains the product with graphics: a six-tab handover explorer (curves computed from `host/src/transitions.rs` by `tools/landing_graphics.py`, which also parses names, overlaps and the five
  journey corridors from `planner.rs` / `SetScreen.tsx`; `--check` fails on drift), three "what it listens for" demos, a journeys-and-locks demo, trust diagrams, FAQ, lightbox. ADR-079, `site/README.md`.
- All demo data is invented and labelled; the rules (key relation, 10 ms timing saturation, band collision) copy the app's. No audio demo on purpose; offer one only with an owner listening check.
- Verified in Chromium only; see `VALIDATION/RESULTS/landing_page.md`. Not deployed; installers still gitignored.

## 19 Dec 2026 — macOS onboarding prototype (ADR-121, proposed), branch `claude/focused-keller-lvnru0`
- Added `prototypes/macos-onboarding/` (static HTML/CSS/JS, strict CSP, no network): 18 routes covering download, DMG preview,
  first-open dialog, **pop-up sign-in over a locked app** (animated sequencer backdrop, glowing logo, show/hide password, keep-signed-in, simulated Touch ID/passkey sheet; welcome, sign in/create/verify/recover, no license, activating, active,
  limit reached, offline), **website checkout and order confirmation** (sample price, declined-payment path), license dashboard, open. Entry: `cd prototypes/macos-onboarding && python3 -m http.server 8000`. Docs: `README.md`, `DESIGN_NOTE.md`,
  `SIMULATED_VS_REAL.md`. Logo: unmodified `site/assets/logo.svg` from `claude/magical-euler-ogpuc6` (landing page on Render).
- Verified here: walkthrough in headless Chromium (26 checks) and buy-flow run (32 checks), no external request; axe-core 0 violations (18 routes, 2 modals),
  no overflow at 390 px, keyboard install, `file://` load. Scripts were ad hoc and are not in the repo.
- Not verified: Safari/Firefox, real Mac, screen readers, user testing. Not built: everything behind the mock.
- Research gap: only the NI Native Access FAQ was readable. Ableton and Serato pages returned 403 and were not worked around;
  check the URLs in `DESIGN_NOTE.md` §2 before copying any specific from them.
- Owner decisions: account vs "no compulsory account", license type/price, Mac count, swap limit, offline window, provider.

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
- **ADR-092 (this session's last list):** Beat FX types 32–42 (kBeatTypes 43: SCRATCH, PUMPER, ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH,
  RESO GATE, PITCH VERB, DISTORTION, DUCK DOWN, BACK SPIN fade-out), FADER SYNTH with scale + base level, cyclic BACK SPIN / VINYL BRAKE,
  falling MOBIUS, HP/LP fine fluctuation, truly infinite ECHO HOLD, wet LPF, **eight chainable FX units** with their own tempo, colour FX 9
  TIME GATER, telemetry ABI 4 (`mix_peak`, `cue_bus_peak`); all 38 units re-wired (BEAT BREAK lists/editors only with published patterns,
  ACTIVE LOOP markers only where a manual describes one, NA entries reviewed). Details: DECISIONS/ADR-092.md.

### Works (verified here)
- `engine_tests` 43/43; `cd host && cargo test -q --release` all ok, 0 failed (lib 24; library_analysis 1, live 1, multideck 2, security 4, set_maker 1, stems 1; `musicbrainz_live` and `soak` are ignored/opt-in); `tsc` 0 errors.
- Real app (licensed build, Xvfb + tauri-driver): `smoke.py` 46/46; `licensed_controls.py` 344/349 (5 n/a), 0 failed; `licensed_newfeatures.py` 10/10;
  `licensed_newfeatures_adr068.py` 218/218 (after fixing 3 real defects found by the first run, 205/218); full sweep 2972 controls, 553 re-tested,
  0 without effect (VALIDATION/RESULTS/skins/realapp_sweep.md).
- Plain build contains no skins; SBOM guard PASS.

### Implemented, not fully verified
- The sound of every new effect (only synthetic-signal checks in `engine_tests`), TIME GATER (S4 manual has no description; modelled on the
  published Traktor Gater wording), the note sets of the JAPANESE / CHINESE / HAWAIIAN / RYUKYU scales (manuals give names only),
  RESO GATE / PITCH VERB / DISTORTION character, SCRATCH / PUMPER (X1850 PRIME guide), 8-unit chains on real music, DJM-S7 (follows the S11) and DDJ-FLX10
  (follows REV7/FLX10 data) behaviour, SC6000 loop shading geometry (our design, labelled), CDJ-2000NXS2 active-loop marker (inferred from the XZ manual),
  Super Fast Search ×3 factor (not in the manual, labelled).

### Still missing (and why)
- **Factory BEAT BREAK patterns**: not published. X1850 prints 3 examples (used as presets); PRIME 4+/GO+ prints 3 of 10 patterns (those 3 only);
  SEVENTY-TWO prints none (16 user patterns at the neutral 0x1111, only 11–16 persist, as the guide says). The engine always strikes the 4 main beats of every pattern (tested), which is the X1850 rule.
- **ACTIVE LOOP marker** on CDJ-3000 / 3000X / RX3 / OPUS-QUAD: their manuals describe the function, not the look → none drawn.
- **Manuals not obtained**: DJM-S7 (French edition only), DDJ-FLX10.
- **Needs from engine/host (controls stay disabled with a reason)**: previewing a library track on the cue bus (Touch Cue / CUE(LINK)); `beat_fx_fine` for types
  6/7/8/9 (V10 / A9 X-PAD); A9 limiter thresholds; more than 4 channels; per-channel L/R and pre-EQ peak telemetry;
  a gated-reverb type for the PX5 ATTACK GATE (reverb approximation); second cue/phones system; headphone pan and a summed CUE+MIX; 11 PRIME effects with no engine
  equivalent (Swell Verb, Recycler, …) and PRIME Touch FX / Fader Echo.
- **Hardware / external, unchanged**: microphones, line/phono inputs, USB/SD export, power, MIDI out, Serato software FX and sampler, licences for the replica skins, listening
  studies, behaviour against the physical units.
- FLX4 (FX units 1–4) and FLX10 pad FX (unit 1) share units if both skins were mounted together.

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
engine/build/engine_tests                                  # 43/43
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

### 14 Dec 2026 — Set Maker review: regenerate-after-locks fixes
Branch `claude/optimistic-pascal-eyrkqt`. Reviewed Set Maker end to end (planner, project revisions/locks,
Tauri commands, Set screen). Generate, alternatives, accept (CAS), undo and render behaved as specified;
three defects were found in "Regenerate after locks" and fixed:
1. **Tempo drift broke every regeneration of an "any opening" set.** With no opening track or master tempo
   in the brief, the set plays at the pool's median tempo; regeneration re-derived the tempo from the first
   locked track, re-rated every locked placement, and Accept was refused ("locked material changed").
   Reproduced (accepted 122 BPM, regenerated 119 BPM). Fix: `project::regeneration_inputs` pins the
   accepted master tempo. The E2E never hit this because it always sets an opening track.
2. **Locks after a gap were silently replanned**, then refused on Accept. Now refused before planning,
   naming the tracks.
3. **3–4 deck sets: layers over the locked span were recomputed**, so locked audio could change without
   the lock check noticing. Now the accepted layers inside the locked span are kept verbatim
   (`layering::add_layers(.., fixed, ..)`), no new layer starts before the first regenerated transition
   (`LayerOptions::not_before`), and a kept layer's track is not reused as a main track.
The Tauri command now calls the shared `project::regeneration_inputs` (same path as the tests).

Verified here: `cargo test -q --lib` 26/26 (new `project::tests` ×2, both failing before the fix);
`--test multideck --test set_maker --test security --test live --test library_analysis` all pass; the new
multideck locked-layer assertion fails when kept layers are withheld (negative check); desktop crate
`cargo check` clean. Not run: app UI smoke (Xvfb + tauri-driver), 2 h soak — the UI was not changed.

### 14 Dec 2026 — Set Maker: locks anywhere in the set (ADR-090)
"Regenerate after locks" now works with locks at the start, middle or end. Consecutive locked tracks form a
run (`planner::Island`) replayed exactly (tracks, passages, tempo, transitions between locked neighbours);
everything between runs is regenerated, and runs may move in time (penalised by distance from their
accepted position). The lock check is position-independent and compares base vs new content, so locks
follow renumbered placements; old projects need no migration. Layers inside a locked span move with it.
API: `planner::plan_with_locks(models, brief, &islands)` replaces `plan_with_prefix`;
`project::regeneration_inputs` returns `{ brief, islands }`. Set screen marks locked steps in proposals.

Verified here: `cargo test -q --lib` 28/28 (new: middle run kept while the rest changes; run moves,
is renumbered and its inner automation is shifted not recomputed; lock check refuses changed or re-pointed
locks; all-locked/none-locked refused); `--test multideck --test set_maker --test security --test live
--test library_analysis` pass (E2E commits a middle-lock regeneration through the real CAS path);
desktop `cargo check` and `tsc --noEmit` clean. App UI smoke (release build, Xvfb + tauri-driver):
48/48 passed (`VALIDATION/RESULTS/smoke_20261214_locks_anywhere.txt`, which also records the fixture specs
and runner; the app path must be absolute). New UI steps: unlock all → lock a middle track → regenerate →
proposal marks it 🔒 → accept (lock follows the track) → undo ×3 back to the same revision. Not run: 2 h soak; planner latency with many locked runs on long
real libraries.

### 14 Dec 2026 — Set screen redesign
Set screen rebuilt within DESIGN_SYSTEM.md (same palette, system fonts, no gradients/glow). New
`components/SetMap.tsx` replaces `Timeline.tsx` + `DevelopmentChart.tsx`: one time-aligned view, tension
and novelty drawn over the tracks as they play, deck lanes with pinned labels, fits the window (zoom +/−/Fit,
keys + − 0). Header shows tracks/length/tempo/locked/status/revision as a stat line; exports grouped; brief
is a form grid with a one-line summary when collapsed; proposals compared side by side with a miniature of
each set; running order with lock markers; the inspector shows "About this set" (brief, transition quality,
render state) when nothing is selected, and layer details when a layer clip is selected. All previous
information kept. Verified: tsc, vite build, release build, app smoke 48/48 (selectors unchanged),
screenshots reviewed at 1600×1000. Not verified: narrow windows below ~860 px beyond the CSS breakpoints,
macOS/Windows WebViews.

### 14 Dec 2026 — Set Maker guided flow (ADR-091)
The Set screen is now the round-3 design from the Set Maker mockups canvas: Describe (brief as a
sentence, journey shapes), Choose (options on one time axis vs the target, tags, lowest join, hear it),
Shape (set strip with analysed sections, crossfade curves, phrase grid, join scores; animated mix
diagram per recipe; Keep → affected range → replan), Finish (render, rehearse, export), and an audition
bar with A/B (another technique for the same two tracks). New: `components/SetStrip.tsx`,
`components/MixDiagram.tsx`; `SetMap.tsx` removed. Host: `project::mark_rendered` keeps Verified across
reloads (E2E asserts hash unchanged). Smoke updated and extended (hear a join, A/B, finish step): 50/50.
Layout fixes found by the smoke: primary actions moved above long lists; toasts above the audition bar;
motion off under WebDriver. Not verified: usability with DJs, macOS/Windows WebViews, audible A/B.
### 19 Dec 2026 — Set Maker research-spec build (branch `claude/laughing-bell-nwewoy`)
Implemented (see FEATURE_STATUS F19–F25, ADR-097): Keep the landing (all four editable techniques, level-matched mode, repeat guard), transfer step + unheard-pair repeat, five controlled lessons, upper-accent repeat descriptor, chapters + planner re-rank, bounded repair, drum marks + "Why this moment?", personalisation hold-out fixes, validation tooling, gated generation architecture.
Implemented (see FEATURE_STATUS F19–F25, ADR-097, was ADR-070 on that branch): Keep the landing (all four editable techniques, level-matched mode, repeat guard), transfer step + unheard-pair repeat, five controlled lessons, upper-accent repeat descriptor, chapters + planner re-rank, bounded repair, drum marks + "Why this moment?", personalisation hold-out fixes, validation tooling, gated generation architecture.
Verified: `cargo test --lib` 51 passed; `set_maker` end-to-end passed (~104 s; needs `engine/build` fixtures built with cmake); `tsc` and `npm run build` pass; Tauri `cargo check` passes.
Not verified: nothing was run in the live app, no listening, no human study, no real provider. Since built: chapter editor, repair panel with steering, marks panel, learning versioning/shadow/events. Not built: real generation provider.
No PR was opened.

## 19 Dec · Hardgroove (ADR-116)
Set brief → Journey → Hardgroove applies a soft rhythm preference. The saved brief keeps the preference for regeneration. Learn → Controlled exercises isolates swing on quiet hats. The public loop and energy examples are on the Render branch. See VALIDATION/RESULTS/hardgroove.md for coverage. Existing public installers are separate builds.

## 19 Dec · ADR-116
English and Polish loop makers open on Hardgroove. The 16-bar scheduler test passed including the 13.14 ms hat delay, steady bass and kick, two phrase turns and cleared percussion. Desktop implementation lives on the default branch. Download binaries are independent release artifacts.

### Loop maker sound revision
The owner requested rolling tribal hardgroove with realistic drums. The EN/PL loop maker now uses bundled, individually sequenced percussion takes, a muted bass and a steady kick. The stab is optional. The scheduler and PCM tests passed over 16 bars. The separate booth and desktop are unchanged in this revision.

## 19 Dec · ADR-120 (loop maker performance and drops)
Done on branch `claude/focused-cannon-rrsbj5` after merging `claude/magical-euler-ogpuc6` (the Render branch). Verified: `node tools/hardgroove_test.cjs`, offline renders of every style's drop (no clipping), headless load/playback timings in ADR-120. Not verified: listening, real devices, the deployed Render site. Render serves from `claude/magical-euler-ogpuc6`, so this branch must be merged there to go live.

### Hardgroove guide alignment (loop maker)
Implemented: guide bass and hat placements, bar-alternating high percussion, seeded performance variation. Verified: `node tools/hardgroove_test.cjs` passed over 16 bars (13.14 ms ghost delay, seed reproducibility, placements); offline Chromium render of 16 bars: peak −2.3 dB, 0 clipped samples. Not verified: listening, comparison with reference tracks (none available), live playback in this change. Not done: separate low/high percussion lanes, lock UI for generated steps.
