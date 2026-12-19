# Session handover — 15 Dec 2026
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).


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

### 19 Dec 2026 — Set Maker research-spec build (branch `claude/laughing-bell-nwewoy`)
Implemented (see FEATURE_STATUS F19–F25, ADR-097): Keep the landing (all four editable techniques, level-matched mode, repeat guard), transfer step + unheard-pair repeat, five controlled lessons, upper-accent repeat descriptor, chapters + planner re-rank, bounded repair, drum marks + "Why this moment?", personalisation hold-out fixes, validation tooling, gated generation architecture.
Verified: `cargo test --lib` 51 passed; `set_maker` end-to-end passed (~104 s; needs `engine/build` fixtures built with cmake); `tsc` and `npm run build` pass; Tauri `cargo check` passes.
Not verified: nothing was run in the live app, no listening, no human study, no real provider. Since built: chapter editor, repair panel with steering, marks panel, learning versioning/shadow/events. Not built: real generation provider.
No PR was opened.

## 19 Dec · Hardgroove (ADR-110)
Set brief → Journey → Hardgroove applies a soft rhythm preference. The saved brief keeps the preference for regeneration. Learn → Controlled exercises isolates swing on quiet hats. The public loop and energy examples are on the Render branch. See VALIDATION/RESULTS/hardgroove.md for coverage. Existing public installers are separate builds.

## 19 Dec · ADR-110
English and Polish loop makers open on Hardgroove. The 16-bar scheduler test passed including the 13.14 ms hat delay, steady bass and kick, two phrase turns and cleared percussion. Desktop implementation lives on the default branch. Download binaries are independent release artifacts.

### Loop maker sound revision
The owner requested rolling tribal hardgroove with realistic drums. The EN/PL loop maker now uses bundled, individually sequenced percussion takes, a muted bass and a steady kick. The stab is optional. The scheduler and PCM tests passed over 16 bars. The separate booth and desktop are unchanged in this revision.

## 19 Dec · ADR-111 (loop maker performance and drops)
Done on branch `claude/focused-cannon-rrsbj5` after merging `claude/magical-euler-ogpuc6` (the Render branch). Verified: `node tools/hardgroove_test.cjs`, offline renders of every style's drop (no clipping), headless load/playback timings in ADR-111. Not verified: listening, real devices, the deployed Render site. Render serves from `claude/magical-euler-ogpuc6`, so this branch must be merged there to go live.

### Hardgroove guide alignment (loop maker)
Implemented: guide bass and hat placements, bar-alternating high percussion, seeded performance variation. Verified: `node tools/hardgroove_test.cjs` passed over 16 bars (13.14 ms ghost delay, seed reproducibility, placements); offline Chromium render of 16 bars: peak −2.3 dB, 0 clipped samples. Not verified: listening, comparison with reference tracks (none available), live playback in this change. Not done: separate low/high percussion lanes, lock UI for generated steps.
