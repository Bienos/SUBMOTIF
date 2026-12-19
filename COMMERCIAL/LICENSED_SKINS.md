# Licensed replica skins — status: NOT LICENSED (do not distribute)

The owner asked for 1:1 replicas of specific third-party DJ products and stated that licences will be obtained.
Replica faces exist in `apps/desktop/src/components/licensed/` and are compiled **only** with
`SUBMOTIF_LICENSED_SKINS=1` (compile-time constant; otherwise removed from the bundle). `tools/sbom.py` fails the
release check if the built frontend contains the skin chunk or the product names.

38 replica units (8 players, 19 mixers, 11 controllers), each shown in the Booth as "<model> (licensed skin)".

| Group | Products replicated | Rights holder (to license from) | Licence status |
|---|---|---|---|
| Players | CDJ-3000X, CDJ-3000, CDJ-2000NXS2 | AlphaTheta Corporation (Pioneer DJ brand) | not obtained |
| Players | SC6000 PRIME, SC6000M PRIME | inMusic Brands (Denon DJ) | not obtained |
| Turntables | SL-1200MK7, SL-1210MK7 | Panasonic Holdings (Technics brand) | not obtained |
| Turntables | RP-8000 MK2 | Reloop / Global Distribution GmbH | not obtained |
| Club mixers | DJM-A9, DJM-V10, DJM-900NXS2, DJM-750MK2, DJM-450 | AlphaTheta Corporation (Pioneer DJ brand) | not obtained |
| Club mixers | XONE:96, XONE:92, XONE:43, XONE:23, XONE:PX5 | Allen & Heath Ltd | not obtained |
| Club mixers | MODEL 1 | Playdifferently / Allen & Heath Ltd (confirm which party holds the trade dress) | not obtained |
| Club mixers | X1850 PRIME | inMusic Brands (Denon DJ) | not obtained |
| Club mixers | MP2015 | inMusic Brands (Rane) | not obtained |
| Battle mixers | DJM-S11, DJM-S7, DJM-S5 | AlphaTheta Corporation (Pioneer DJ brand) | not obtained |
| Battle mixers | SEVENTY-TWO, SEVENTY | inMusic Brands (Rane) | not obtained |
| Battle mixers | ELITE | Reloop / Global Distribution GmbH | not obtained |
| Controllers / all-in-one | DDJ-FLX4, DDJ-FLX10, DDJ-REV7, XDJ-RX3, XDJ-XZ, OPUS-QUAD | AlphaTheta Corporation (Pioneer DJ / AlphaTheta brands) | not obtained |
| Controllers / all-in-one | PRIME 4+, PRIME GO+ | inMusic Brands (Denon DJ) | not obtained |
| Controllers / all-in-one | ONE | inMusic Brands (Rane) | not obtained |
| Controllers / all-in-one | MIXSTREAM PRO+ | inMusic Brands (Numark) | not obtained |
| Controllers / all-in-one | KONTROL S4 MK3 | Native Instruments GmbH | not obtained |

Required before any distribution (including beta testers): written licence covering product names/trademarks,
trade dress (panel layout and appearance) and any artwork/logos, for the territories and channels intended.
Logos and official artwork are **not** included; they can only be added from licensor-supplied assets.

Layout sources (13 Dec 2026 redraw): official top-down product images (CDJ-3000X, DJM-A9), the DJM-V10
manual's top-panel drawing, the MODEL 1 user guide's front-panel drawing, and top-down product photos
(Xone:96, Xone:92) — used as visual reference only, not shipped. Earlier sources: published user documentation (DJM-A9 and DJM-V10 instruction manuals "Part names"; Xone:96 user
guide AP11645; Xone:92 user guide; MODEL 1 user guide; a published CDJ-3000X control reference). Positions are measured from those images, not from mechanical drawings; licensor CAD/artwork would be
needed for an exact match (typefaces, knurling, logos). Functions follow SUBMOTIF's engine; controls needing hardware or features SUBMOTIF lacks are
present but disabled with the reason (no fake controls).

Engine support (implemented, tested in `engine/tests/engine_tests.cpp`): EQ profiles per mixer (Xone:92 four-band,
DJM-V10 four-band, MODEL 1 contour/sculpt/drive, isolator and classic three-band); Beat FX (43 types, beat-synced, ADR-092: incl. SCRATCH, PUMPER,
ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH/SYNTH with scales, RESO GATE, PITCH VERB, DISTORTION; eight chainable FX units with
their own tempo; channel / crossfader-side / master targets, band select, tails); colour FX incl. SPACE and DUB ECHO; send/return bus;
one-knob compressor; pre-EQ cue; master isolator and master EQ; booth output with EQ and mono; master cue, balance and
mono; channel mute; key shift; vinyl start/brake; memory cues. Controls that need hardware SUBMOTIF does not have
(mic and phono inputs, USB/LINK export, second headphone output on two-output interfaces, motor platters, displays of
external devices) are drawn but disabled with the reason — no fake controls.

Real-app verification (14 Dec 2026, licensed Linux build, WebDriver against the running app): every unit renders, and
its on-screen controls were operated and the engine state read back — PLAY/pause, tempo, SYNC, hot cue store, channel
fader, EQ, trim, channel cue, crossfader and master level: 344/349 checks pass, 5 not applicable (turntables have no
SYNC or hot cues). A per-control sweep of every enabled control is recorded in `VALIDATION/RESULTS/skins/realapp_sweep.md`.
Not verified: comparison against physical units (no hardware here); exact audio character of the effects versus the
originals.

**Landing page (19 Dec 2026, ADR-096 addendum):** licensed builds also show two CDJ-3000X and a DJM-900NXS2 in the landing-page hero. Marketing use of the replicas needs the same written licences (and likely explicit marketing/trademark permission) before any release; the default build shows SUBMOTIF's own units there.

**Default build exception (19 Dec 2026, owner decision, ADR-096 addendum 2):** the landing-page hero and the Booth show ALL Pioneer DJ / AlphaTheta replicas (CDJ-3000X/3000/2000NXS2, DJM-900NXS2/A9/V10/750MK2/450/S11/S7/S5, DDJ-FLX4/FLX10/REV7, XDJ-RX3/XZ, OPUS-QUAD; CDJ-3000X + DJM-900NXS2 default) in the default build too (chunk `pioneer-*`, ADR-096 addenda 3–4, with a non-affiliation credit). `tools/sbom.py` reports it as OWNER EXCEPTION. **Release blocker** until Pioneer DJ / AlphaTheta give written permission; otherwise restore the generic hero rig (commit a81c5d7).
