# Licensed replica skins — status: NOT LICENSED (do not distribute)

The owner asked for 1:1 replicas of specific third-party DJ products and stated that licences will be obtained.
Replica faces exist in `apps/desktop/src/components/licensed/` and are compiled **only** with
`SUBMOTIF_LICENSED_SKINS=1` (compile-time constant; otherwise removed from the bundle). `tools/sbom.py` fails the
release check if the built frontend contains the skin chunk or the product names.

| Skin | Product it replicates | Rights holder (to license from) | Licence status |
|---|---|---|---|
| CDJ-3000X (licensed skin) | AlphaTheta CDJ-3000X media player (Pioneer DJ brand) | AlphaTheta Corporation | not obtained |
| DJM-A9 (licensed skin) | Pioneer DJ DJM-A9 DJ mixer | AlphaTheta Corporation | not obtained |
| DJM-V10 (licensed skin) | Pioneer DJ DJM-V10 DJ mixer | AlphaTheta Corporation | not obtained |
| XONE:96 (licensed skin) | Allen & Heath Xone:96 DJ mixer | Allen & Heath Ltd | not obtained |
| XONE:92 (licensed skin) | Allen & Heath Xone:92 DJ mixer | Allen & Heath Ltd | not obtained |
| MODEL 1 (licensed skin) | MODEL 1 analogue DJ mixer (Playdifferently, built by Allen & Heath) | Playdifferently / Allen & Heath Ltd (confirm which party holds the trade dress) | not obtained |

Required before any distribution (including beta testers): written licence covering product names/trademarks,
trade dress (panel layout and appearance) and any artwork/logos, for the territories and channels intended.
Logos and official artwork are **not** included; they can only be added from licensor-supplied assets.

Layout sources (13 Dec 2026 redraw): official top-down product images (CDJ-3000X, DJM-A9), the DJM-V10
manual's top-panel drawing, the MODEL 1 user guide's front-panel drawing, and top-down product photos
(Xone:96, Xone:92) — used as visual reference only, not shipped. Earlier sources: published user documentation (DJM-A9 and DJM-V10 instruction manuals "Part names"; Xone:96 user
guide AP11645; Xone:92 user guide; MODEL 1 user guide; a published CDJ-3000X control reference). Positions are measured from those images, not from mechanical drawings; licensor CAD/artwork would be
needed for an exact match (typefaces, knurling, logos). Functions follow SUBMOTIF's engine; controls needing hardware or features SUBMOTIF lacks are
present but disabled with the reason (no fake controls).

Engine support per mixer (implemented, tested in `engine_tests.cpp`): EQ profile 3 = Xone:92 four-band
(220/320/1800/2400 Hz crossovers, mids −30/+6 dB per its guide); profile 4 = DJM-V10 four-band (mid ranges per its
manual, HI/LO crossover frequencies assumed); profile 5 = MODEL 1 contour HPF/LPF + swept sculpt bell (−20/+8 dB),
per-channel DRIVE; shared filters gained a low-pass stage and LFO (Xone:92 filter LFO, MODEL 1 master filter).
Channels 5–6, sends, beat FX, master isolator, CUE B / second headphone, aux, returns, booth and mic are drawn but
disabled with the reason.
