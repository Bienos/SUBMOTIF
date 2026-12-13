# Licensed replica skins — status: NOT LICENSED (do not distribute)

The owner asked for 1:1 replicas of specific third-party DJ products and stated that licences will be obtained.
Replica faces exist in `apps/desktop/src/components/licensed/` and are compiled **only** with
`SUBMOTIF_LICENSED_SKINS=1` (compile-time constant; otherwise removed from the bundle). `tools/sbom.py` fails the
release check if the built frontend contains the skin chunk or the product names.

| Skin | Product it replicates | Rights holder (to license from) | Licence status |
|---|---|---|---|
| CDJ-3000X (licensed skin) | AlphaTheta CDJ-3000X media player (Pioneer DJ brand) | AlphaTheta Corporation | not obtained |
| DJM-A9 (licensed skin) | Pioneer DJ DJM-A9 DJ mixer | AlphaTheta Corporation | not obtained |
| XONE:96 (licensed skin) | Allen & Heath Xone:96 DJ mixer | Allen & Heath Ltd | not obtained |

Required before any distribution (including beta testers): written licence covering product names/trademarks,
trade dress (panel layout and appearance) and any artwork/logos, for the territories and channels intended.
Logos and official artwork are **not** included; they can only be added from licensor-supplied assets.

Layout sources: published user documentation (DJM-A9 instruction manual "Part names"; Xone:96 user guide
AP11645; a published CDJ-3000X control reference). Visual detail is an approximation from documentation, not
measured drawings. Functions follow SUBMOTIF's engine; controls needing hardware or features SUBMOTIF lacks are
present but disabled with the reason (no fake controls).
