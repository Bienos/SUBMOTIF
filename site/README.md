# SUBMOTIF landing page

A static page in two languages: `index.html` (English), `pl/index.html` (Polish), `style.css`, `graphics.css`, `page.js`, `graphics.js`, `assets/`, `downloads.json` and `downloads/`. No build step, no
framework, no web fonts, no analytics, and no request to any other site (the page's Content-Security-Policy forbids
it). Copy the folder to any static host, or open `index.html` in a browser.

Hosted on Render (owner, 19 Dec 2026): static site `submotif` serves `site/` from branch `claude/magical-euler-ogpuc6` at https://submotif.onrender.com and redeploys automatically on every commit that changes `site/` (no build step). `submotif.vercel.app` is a Vercel alias that redirects (307, paths kept) to it; Vercel was dropped as the host because its free plan refused new deployments (100 a day, used up by other branches). See SESSION_HANDOVER.md, ADR-077 and
`COMMERCIAL/RELEASE_READINESS.md` for what still blocks a commercial release: provisional name, counsel review of MPL components.

## Preview
```bash
python3 -m http.server -d site 8765    # then open http://127.0.0.1:8765/
```

## Make the download real for a new build
The `.dmg` and `.exe` are build outputs, but they **are committed** to `site/downloads/` (about 10 MB per build), because the host deploys from Git and the page links to them on its own origin (ADR-081). Commit a new pair only for a new build, and commit them together with the regenerated `downloads.json` and pages. The page's size, SHA-256 and version are generated from the file, never typed in.
**Linux is not offered** (ADR-081); `make_download_manifest.py` refuses a `.deb`.
```bash
python3 -I tools/make_download_manifest.py --check              # exits 1 if the files, manifest and page disagree
```
**Windows (x64)** cannot be built here. The same workflow run builds `SUBMOTIF_<version>_x64-setup.exe` (NSIS, `tauri build --bundles nsis`) and uploads it as the
`submotif-beta-Windows` artifact; add it the same way. The installer downloads Microsoft WebView2 if it is missing (Tauri default) and is unsigned, so SmartScreen warns (ADR-080).

**macOS (Apple silicon)** cannot be built here. Run the `cross-platform` workflow (Actions, or `gh api -X POST
repos/Bienos/SUBMOTIF/actions/workflows/cross-platform.yml/dispatches -f ref=<branch> -F 'inputs[bundle]=true' -F 'inputs[tests]=false'`),
download the `submotif-beta-macOS` artifact, and add the `SUBMOTIF_<version>_aarch64.dmg` the same way (`--built YYYY-MM-DD` sets
the build date to the run's date). The page offers a platform only once its file is in the manifest; every version must match.
```bash
python3 -I tools/make_download_manifest.py <dmg> <exe> --built YYYY-MM-DD
```
The tool copies the packages to `site/downloads/`, writes `site/downloads.json` and regenerates every platform-dependent part of
**both** `index.html` and `pl/index.html` (the `gen:` regions: buttons, notes, status lists), so do not edit those by hand. Run it with no package to re-render the pages from the manifest. Before publishing a build, run the installed-package smoke
(`apps/desktop/e2e/smoke.py`, Linux only) and `python3 tools/sbom.py` (release-exclusion guard), and update the "Checked" numbers on the
page by hand if they changed. Never build with `SUBMOTIF_LICENSED_SKINS=1` or `--features research-stems` for this page. The macOS .dmg is
unsigned and not notarised unless the repository holds the Apple secrets named in the workflow (ADR-078).

To host an installer elsewhere (for example a GitHub release), change the `path` prefix `downloads/` in
`tools/make_download_manifest.py`; keep the SHA-256 on the page.

## Handover explorer and journeys (generated from the app's sources)
`tools/landing_graphics.py` owns two `<!-- gen:… -->` regions of `index.html`: `explorer` (six recipe tabs with computed fader/EQ curves) and `journey`
(the energy-corridor demo's markup and presets). It reads recipe names, overlap options and journey corridors from `host/src/transitions.rs`,
`host/src/planner.rs` and `apps/desktop/src/screens/SetScreen.tsx`, so change those and re-run it:
```bash
python3 -I tools/landing_graphics.py            # regenerate the two regions
python3 -I tools/landing_graphics.py --check    # exits 1 if the page disagrees with the sources
```
`graphics.js` drives the explorer (play, scrub, readout), the key wheel, beat-alignment, low-end-clash and journeys/locks demos, the screenshot lightbox
and the nav highlight. The key, timing and clash rules in it copy `host/src/features.rs` and `models.rs`; if those rules change, change them there too.
All demo data (spectra, track energies, confidence) is invented and labelled as such on the page. There is deliberately **no audio demo** (ADR-079).
The CSP forbids inline script and style: set positions through SVG attributes or the CSSOM (`el.style.setProperty`), never `style=""`.

## Polish and English
`index.html` and `pl/index.html` are separate pages joined by a switch in the header (plain links with `hreflang`, so it works without JavaScript). Edit both when you
change copy. `python3 -I tools/landing_graphics.py --check` also fails if the two pages differ in structure (ids, tag counts); it cannot tell whether a sentence means
the same thing, so read the other language after a change. `graphics.js` and `page.js` pick their words from `document.documentElement.lang`, and the tools carry the
Polish text of the generated regions. The words inside the hero picture come from `assets/transition.svg` (`landing_transition_svg.py`) and `assets/transition.pl.svg`
(`landing_transition_svg.py site/assets/transition.pl.svg pl`). The app is English only, so the Polish page keeps the app's own screen and button names in English. The Polish was written by Claude
and has not been read by a native speaker.

## Animated layer and page story (ADR-083)
`motion.css` and `motion.js` load after the other files and only add to them: hero canvas, marquee, reveals, scroll progress, glow and tilt, OS-aware
download cards. The page leads with scenarios (`#do`), `#different` and `#flow`; their copy is plain HTML in both pages (edit both). Everything works
without JavaScript and under `prefers-reduced-motion`.

## Techno sketch (ADR-084)
`jam.js` / `jam.css`: the playable groovebox in `#jam`. The browser mixes Web Audio synthesis and bundled one-shots. Its labels live in both pages and in the `W` table at the top of `jam.js`. How each part is built and why: ADR-085; the eight styles and their kits: ADR-086, ADR-088, ADR-089, ADR-110 and `RESEARCH/R44_TECHNO_SOUND_REFERENCES.md`. To hear and measure it without a browser session, run
`node tools/jam_render.js <out-dir>`: it renders every vibe and the Drop offline to WAV through the page's own code and prints peak, RMS, clipping and
per-band levels (results in `VALIDATION/RESULTS/jam_sound.md`).

### Hardgroove recordings

`tribal-kit.js` (loaded lazily by `jam.js` when the loop maker nears the viewport or on first Play, so it is not in the critical path) contains 21 short, mono, 24 kHz signed 16-bit PCM hits from [FreePats World Percussion](https://freepats.zenvoid.org/Percussion/world-and-rare-percussion.html) (CC0 1.0).
Thanks to the FreePats contributors and Versilian Studios for the recordings. The hits were trimmed, high-passed, levelled and faded. The sequencer plays individual hits, with no external sample requests. Run `node tools/hardgroove_test.cjs` to check the samples and the 16-bar pattern.

Source paths under `samples/` in [freepats/world-percussion](https://github.com/freepats/world-percussion)

- `low1` from `LowConga/v4_01_01.flac`
- `low2` from `LowConga/v4_01_02.flac`
- `open1` from `Conga/v3_01_01.flac`
- `open2` from `Conga/v3_02_01.flac`
- `high1` from `HighConga/v3_02_01.flac`
- `high2` from `HighConga/v3_01_01.flac`
- `palm1` from `MutedConga/v2_02_01.flac`
- `palm2` from `MutedConga/v2_02_02.flac`
- `bongo1` from `Bongos/2_11.flac`
- `bongo2` from `Bongos/2_14.flac`
- `bongo3` from `Bongos/1_11.flac`
- `slap1` from `Darbuka/pa_03_02.flac`
- `slap2` from `Darbuka/pa_03_04.flac`
- `shaker1` from `EggShaker/fast_02.flac`
- `shaker2` from `EggShaker/fast_04.flac`
- `shaker3` from `EggShaker/fast_09.flac`
- `clap1` from `HandClap/01_05.flac`
- `clap2` from `HandClap/02_02.flac`
- `tamb1` from `Tambourine/fast_04.wav`
- `tamb2` from `Tambourine/fast_10.wav`
- `wood` from `Claves/02.flac`

## DJ booth (ADR-109)
`booth.js` / `booth.css`: a two-deck booth with a club-style mixer, shown as a second view of `#jam` behind the "Loop maker | DJ booth" switch
(the loop maker stays the default). Eight original tracks in four researched styles (`RESEARCH/R45_HARD_TECHNO_REFERENCES.md`), all synthesised in
Web Audio. The markup of both pages comes from `python3 -I tools/landing_booth.py` (regions `gen:booth-switch` and `gen:booth`; edit the words there,
then rerun). To hear and measure it: `node tools/booth_render.js <out-dir> [--main] [track-id ...]` renders each track's main section and its
break-into-drop offline through the page's own code; compare with real tracks using `python3 -I tools/jam_compare.py <refs> <out-dir>`
(references named `seg-<style>-*.wav`, styles `groove`, `rave`, `raw`, `hypnotic`).

## Other generated parts
- `assets/screens/*.webp`: window screenshots of the installed package from `apps/desktop/e2e/landing_shots.py`
  (generated test tracks, not music). Convert the PNGs it writes with Pillow (`quality=86, method=6`).
- `assets/transition.svg` and `assets/transition.pl.svg`: `python3 -I tools/landing_transition_svg.py` and `python3 -I tools/landing_transition_svg.py site/assets/transition.pl.svg pl`. A schematic, not a measurement.

## What the page must keep saying
It states the beta status, which builds are offered (and that they are unsigned), that nothing has been tested on real audio hardware or MIDI
controllers, that the name is provisional and that no equipment maker is involved (CLAUDE.md, MASTER_SPEC). Keep claims in the
"Checked" column to things that were run or read; move anything else to "Built, not yet proven".

## Realistic views, example library, legal pages (ADR-087)
`wave.js` generates every track waveform (three bands, beat by beat, deterministic per track) and holds the example library of invented artists
and titles. `real.js` draws the hero decks, the six feature tiles, the explorer's deck view and mixer (it listens for `sm:pos` from `graphics.js`)
and the set planner (it replaces the generated `.jr-main`). `real.css` styles them; `legal.css` styles the legal pages.
The legal pages are generated, in both languages, by:
```bash
python3 -I tools/landing_legal.py            # terms, privacy, security, licences (from SBOM/sbom.json)
python3 -I tools/landing_legal.py --check    # exits 1 if a page is out of date
```
Edit the texts in the tool, not in the HTML. Re-run it after `tools/sbom.py` changes the SBOM.
