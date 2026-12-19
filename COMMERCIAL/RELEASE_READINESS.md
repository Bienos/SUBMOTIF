# Release readiness — phase 09 (13 Dec 2026)

**Decision: qualified local beta (Linux development build). Not a release candidate.**
A release candidate needs gates that cannot be met in this environment or without the owner: signed and
notarised macOS build on a clean Mac, real audio/MIDI hardware qualification, listening tests, legal review
of rights/trademarks/licences, final brand and icons. Nothing here is a public release; no partnership,
provider integration or paid distribution is enabled.

Evidence: `VALIDATION/RESULTS/PHASE09.md`, `SBOM/`, ADR-050.

## Release gates (VALIDATION/RELEASE_CRITERIA.md)
| Gate | Status | Evidence / what blocks |
|---|---|---|
| G0 stack + dependency approvals | PARTIAL | Stack ADR-044; SBOM 296 shipped components: 291 permissive, 5 MPL-2.0 (Tauri transitive) need counsel sign-off, 0 blocked; 19 packages lack licence texts (listed); npm/RustSec audits clean. Legal approval NOT obtained. |
| G1 two-deck master/cue, shared rendering, callback tests | PASS (offline/null device) / BLOCKED (hardware) | engine_tests 23/23; real device routing and latency not measurable here |
| G2 library import, grid correction, cache recovery | PASS (synthetic) | library_analysis, security tests; no real-music accuracy study |
| G3 Set Maker, locks, repair, alternatives | PASS (slice) | set_maker E2E, planner oracle tests, 2 h soak |
| G4 integrated UI, backup/export, rehearsal | PASS (slice) | E2E smoke 31/31 against the installed package (PHASE09) |
| G5 four-deck, long soak, device recovery | PARTIAL | 4-deck UI smoke; 2 h soak passed; 6 h soak and device recovery NOT RUN |
| G6 rights, security, signed clean install, accessibility, supported hardware | PARTIAL / BLOCKED | SEC01/02/05 tests pass, Linux .deb install/uninstall verified; macOS signing/notarisation BLOCKED (no Mac, no Developer ID); WCAG 2.2 AA automated checks clean (contrast, names, targets; ADR068_UI_REFRESH.md), manual pass NOT RUN; rights/trademark counsel NOT RUN |
| G6 rights, security, signed clean install, accessibility, supported hardware | PARTIAL / BLOCKED | SEC01/02/05 tests pass, Linux .deb install/uninstall verified; macOS signing/notarisation BLOCKED (no Mac, no Developer ID); Windows signing BLOCKED (no certificate), Windows installer never run; WCAG audit NOT RUN; rights/trademark counsel NOT RUN |

## Security tests (VALIDATION/TEST_PLAN.md)
| ID | Status | Evidence |
|---|---|---|
| SEC01 malformed audio/archives/oversized payloads | PASS | `host/tests/security.rs`: noise/empty/truncated/lying-header/zero-frame audio, symlinks out of the folder, symlink loops, hidden folders, 2 GiB/50 000-file caps, decode length cap, 3 000 mutated project files (all rejected, none panicked), 17 MiB project refused |
| SEC02 UI command / FFI invalid values | PASS | non-finite/out-of-range/unknown controls and transport values refused; 20 000 random MIDI messages; output paths: relative, wrong extension, missing folder, symlink, traversal into and writes inside the app data folder refused (unit + E2E) |
| SEC03 provider default deny | PASS (unit + E2E) | per-provider, per-capability registry (ADR-055/068); online lookups and free music libraries off by default and refused in E2E; credential-gated capabilities need the user's key; UI-supplied download URLs re-validated (HTTPS, provider's own hosts, also after redirects) |
| SEC04 credentials, logs, telemetry | PASS (Linux: unit + real keychain + E2E) | no accounts or telemetry; user-supplied API keys/client secrets only in the OS keychain (ADR-113): never returned over IPC, never in the database/settings (E2E scans the data folder), errors never echo values, no fallback storage; credentials only in Authorization headers; macOS/Windows keychains not run here |
| SEC05 dependency and installer/update | PARTIAL | SBOM + audits; .deb build, install, run, uninstall on Linux; newer-library downgrade refused, pre-migration copy on upgrade; signature verification and clean-machine install BLOCKED (no signing identity, no clean VM) |

## Privacy and data deletion
Everything stays on the device; no account, network calls or telemetry. Taste data: Settings → Taste
profile → Export / Reset. Uninstalling the package keeps the library; to delete all data remove the app
data folder shown in Settings → Data (Linux: `~/.local/share/app.submotif.desktop`). Backups the user
saved elsewhere are theirs to delete. GDPR/legal review still required before any commercial launch.

## Supported hardware (honest statement)
- **Verified:** Linux x86_64 (Ubuntu 24.04-class, WebKitGTK 4.1) running on the silent null audio backend.
  Engine CPU measured on a 2.1 GHz Xeon VM (PHASE08).
- **Targeted, not yet verified:** macOS on Apple silicon (primary product target), class-compliant stereo and
  4-channel USB audio interfaces (master 1/2, cue 3/4), class-compliant MIDI controllers.
- **Built in CI, never run:** Windows 10/11 x64 (unsigned NSIS installer, ADR-080), alongside the macOS build above. No claim of support: audio (WASAPI) and MIDI on Windows are unverified.
- **Not supported/claimed:** any specific manufacturer's controller or mixer profile; Windows on Arm; Intel Macs.
- With key lock, prefer ≥ 256-frame audio buffers until measured on real hardware (ADR-046).

## Price hypothesis (from RESEARCH/R42 — hypotheses, not forecasts)
Free local demo with authorised sample tracks; €59–99 one-time early access; €99–149 professional licence
with 12 months of updates; optional paid major upgrades. Subscription (€6–10/month) only if recurring
cloud value is ever proven. Essential live stability and local project access are never gated. To be
tested with a 10–20 DJ pilot (willingness to pay, task success, support load) before any decision.

## Brand and representation
"SUBMOTIF" is a provisional name (UI says so); no trademark clearance done. The UI names no equipment
manufacturer and makes no 1:1 hardware or scientific claims; mixer behaviour is labelled a functional
approximation. App icons use the SUBMOTIF Motif Grid mark (apps/desktop/design/logo-final/submotif-icon.svg, 19 Dec 2026); a trademark clearance check is still outstanding.

## Landing page and beta download (15 Dec 2026, ADR-077, ADR-078, ADR-080)
`site/` (English and Polish) offers the unsigned Linux x86_64 beta, the unsigned, un-notarised macOS Apple-silicon beta and the unsigned Windows x64 beta (the last two built in CI, never run on a Mac or a PC) with their unproven areas listed on the page. This is a beta for testing, not a release candidate:
publishing the page or the installer publicly is the owner's decision and the open items below (name, icon trademark check, counsel review of MPL/LGPL components,
signing) still apply. Licence terms and pricing are stated as undecided.

## Open items before a release candidate
1. Counsel review: MPL-2.0 components, licence texts for the 19 packages without one, LGPL system
   libraries (WebKitGTK, ALSA), music rights wording, name/trademark.
2. macOS: the unsigned Apple-silicon `.dmg` builds in CI (ADR-078). Still open: Developer ID + six repo secrets for signing/notarisation, a run on a real Mac (audio, MIDI, Gatekeeper),
   clean-Mac install/upgrade/uninstall test, Intel build if wanted.
   Windows: the unsigned NSIS installer builds in CI (ADR-080). Still open: a code-signing certificate (SmartScreen reputation), a run on a real PC (install, WebView2 download,
   audio, MIDI, uninstall), clean-machine test, Windows on Arm if wanted. Polish page: a native-speaker read.
3. Hardware: audio interface latency/routing/hot-plug, MIDI controllers, key lock listening test (AE08).
4. Accessibility audit (WCAG 2.2 AA) and a small user pilot.
5. Reconcile vendored Signalsmith Stretch version (recorded 1.4.0 vs header 1.3.2) against upstream.
6. Real icons and final name; signed update channel if auto-update is ever added (none exists today).
7. Online services (ADR-055/108/109): set a contact in the client identity (MusicBrainz, Internet Archive, Wikimedia — required by its User-Agent policy); review the Audius API Terms; Freesound commercial-use agreement (UPF); a SUBMOTIF Europeana project key with Europeana's agreement to build it in (ADR-113); Jamendo
   agreement for commercial distribution; ccMixter agreement if app downloads are wanted; counsel review of the
   licence-condition wording shown to users.

- **Open (19 Dec 2026):** landing-page hero and all 17 Pioneer DJ replica units in the Booth ship in the default build by owner decision (ADR-096 addendum 2). Needs written permission from Pioneer DJ / AlphaTheta before any public release, or revert to the generic rig.
