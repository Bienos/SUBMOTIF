# Landing techno sketch: offline renders and measurements (ADR-085)

Command (19 Dec 2026, Linux container, Playwright's Chromium, 44.1 kHz): `node tools/jam_render.js <out-dir>`.
Each vibe renders 8 bars of loop; `peak-drop` renders 2 bars, the 4-bar build and the 8-bar drop. Band values are RMS in dBFS of the mono sum after two
cascaded high-pass and low-pass stages at the band edges. `sideBelow150Db` is the RMS of (L-R)/2 below 150 Hz. Numbers vary by a few tenths between runs.

```
jam-warehouse.wav {"peak":0.755,"peakDb":-2.4,"rmsDb":-12,"clippedSamples":0,"bands":{"sub 30-60":-8.2,"low 60-150":-8.9,"lowmid 150-500":-16.5,"mid 500-2k":-24.4,"himid 2k-6k":-27.5,"high 6k-16k":-23.3},"sideBelow150Db":-42,"monoBelow150Db":-10.5}
jam-hypnotic.wav {"peak":0.749,"peakDb":-2.5,"rmsDb":-12.7,"clippedSamples":0,"bands":{"sub 30-60":-10.1,"low 60-150":-9.1,"lowmid 150-500":-16,"mid 500-2k":-24.7,"himid 2k-6k":-29.4,"high 6k-16k":-22.7},"sideBelow150Db":-43.3,"monoBelow150Db":-11.2}
jam-acid.wav {"peak":0.753,"peakDb":-2.5,"rmsDb":-12.8,"clippedSamples":0,"bands":{"sub 30-60":-11.7,"low 60-150":-8.6,"lowmid 150-500":-16.4,"mid 500-2k":-21.1,"himid 2k-6k":-25.8,"high 6k-16k":-23.1},"sideBelow150Db":-55.7,"monoBelow150Db":-11}
jam-peak.wav {"peak":0.76,"peakDb":-2.4,"rmsDb":-12.3,"clippedSamples":0,"bands":{"sub 30-60":-10.1,"low 60-150":-8.7,"lowmid 150-500":-15.4,"mid 500-2k":-21.6,"himid 2k-6k":-25.2,"high 6k-16k":-22.3},"sideBelow150Db":-44.6,"monoBelow150Db":-10.8}
jam-peak-drop.wav {"peak":0.765,"peakDb":-2.3,"rmsDb":-13.2,"clippedSamples":0,"bands":{"sub 30-60":-12,"low 60-150":-9.9,"lowmid 150-500":-15.9,"mid 500-2k":-19.4,"himid 2k-6k":-23.9,"high 6k-16k":-21.9},"sideBelow150Db":-45,"monoBelow150Db":-12.1}
```

Before the rebuild (same tool, interim version with only the kick shortened and levels unchanged) the 6-16 kHz band sat about 30 dB under 60-150 Hz and
the limiter was pinned (RMS -7 dB). The original file could not be rendered offline (it had no offline path), so there is no strict before/after.

Per part, warehouse vibe, 2 bars soloed (RMS dB): kick -15.8, kick+rumble -14.2, rolling bass alone -26.6, hats -28.6 (before the last +2 dB), clap -29.8
(before the last +1.6 dB), perc -29.3, acid -22.0, stab -26.5.

Live check in headless Chromium (scratch script, not committed): EN at 1440x900 and PL at 390x900, `?jamdebug`; Peak time, toggle perc and acid, Drop,
wait 7.5 s, open the grid, edit a perc step, stop. Result for both: audio clock advanced (9.65 s / 9.34 s), phase `build` after the click and `drop` later,
7 lanes, no horizontal overflow, play button off after stop, no console errors.

Not listened to on speakers or headphones.

## After ADR-086 (seven styles with their own kits), 19 Dec 2026
Same command and conditions; seven styles plus the Drop.

```
jam-warehouse.wav {"peak":0.756,"peakDb":-2.4,"rmsDb":-12.2,"clippedSamples":0,"bands":{"sub 30-60":-10.4,"low 60-150":-7.5,"lowmid 150-500":-17.9,"mid 500-2k":-26.2,"himid 2k-6k":-27.9,"high 6k-16k":-25.1},"sideBelow150Db":-41.7,"monoBelow150Db":-10.1}
jam-hypnotic.wav {"peak":0.74,"peakDb":-2.6,"rmsDb":-12.4,"clippedSamples":0,"bands":{"sub 30-60":-12.3,"low 60-150":-7.3,"lowmid 150-500":-17.4,"mid 500-2k":-24.9,"himid 2k-6k":-26.3,"high 6k-16k":-24.1},"sideBelow150Db":-48.3,"monoBelow150Db":-10.2}
jam-dub.wav {"peak":0.771,"peakDb":-2.3,"rmsDb":-12.7,"clippedSamples":0,"bands":{"sub 30-60":-11.4,"low 60-150":-8.5,"lowmid 150-500":-17.6,"mid 500-2k":-24,"himid 2k-6k":-24.2,"high 6k-16k":-20.6},"sideBelow150Db":-46.4,"monoBelow150Db":-11.2}
jam-acid.wav {"peak":0.763,"peakDb":-2.4,"rmsDb":-12.9,"clippedSamples":0,"bands":{"sub 30-60":-13.2,"low 60-150":-8.2,"lowmid 150-500":-17,"mid 500-2k":-20.1,"himid 2k-6k":-23.6,"high 6k-16k":-22.3},"sideBelow150Db":-55.2,"monoBelow150Db":-11}
jam-detroit.wav {"peak":0.767,"peakDb":-2.3,"rmsDb":-13,"clippedSamples":0,"bands":{"sub 30-60":-13.1,"low 60-150":-8.3,"lowmid 150-500":-17.8,"mid 500-2k":-21.3,"himid 2k-6k":-23.4,"high 6k-16k":-21.1},"sideBelow150Db":-46.1,"monoBelow150Db":-11.2}
jam-peak.wav {"peak":0.761,"peakDb":-2.4,"rmsDb":-12.7,"clippedSamples":0,"bands":{"sub 30-60":-13.3,"low 60-150":-8,"lowmid 150-500":-15.6,"mid 500-2k":-21.6,"himid 2k-6k":-24,"high 6k-16k":-23.5},"sideBelow150Db":-48.1,"monoBelow150Db":-10.8}
jam-hard.wav {"peak":0.762,"peakDb":-2.4,"rmsDb":-12.2,"clippedSamples":0,"bands":{"sub 30-60":-11,"low 60-150":-7.4,"lowmid 150-500":-16.7,"mid 500-2k":-23.8,"himid 2k-6k":-26.5,"high 6k-16k":-26.2},"sideBelow150Db":-43.3,"monoBelow150Db":-10.1}
jam-peak-drop.wav {"peak":0.759,"peakDb":-2.4,"rmsDb":-12.9,"clippedSamples":0,"bands":{"sub 30-60":-13.4,"low 60-150":-8.5,"lowmid 150-500":-16.2,"mid 500-2k":-19.4,"himid 2k-6k":-23,"high 6k-16k":-23.3},"sideBelow150Db":-50,"monoBelow150Db":-11.3}
```

Live check (scratch script): EN at 1440x900 and PL at 390x900, every style clicked in turn (dub, hard, detroit, acid, warehouse, hypnotic, peak),
perc and acid toggled, Drop, grid edit, stop. Both: clock advanced (9.60 s / 9.35 s), `build` then `drop`, 7 lanes, no overflow, stopped, no
console errors. Peak-to-sample jumps checked in the first 60 ms of dub, hard and hypnotic: silence until the first kick, no start-up click.
Not listened to on speakers or headphones.

## After the rumble fix (ADR-086 addendum), 19 Dec 2026
Gap measurement (scratch scripts: 4-bar offline renders via `window.__jam.render(vibe, 4, false, parts)`, mono, 20 ms frames, first second and
the 2.5 s render tail excluded; "floor" = 10th percentile of frame RMS, "p95" = 95th):
```
warehouse all, before   floor -16.9  p50 -13.3  p95 -7.9   floor-to-peak  9.0 dB
warehouse all, after    floor -30.2  p50 -14.5  p95 -8.0   floor-to-peak 22.2 dB
hypnotic all, after     floor -35.9  p50 -15.0  p95 -7.2   floor-to-peak 28.7 dB
hard all, after         floor -26.0  p50 -12.5  p95 -8.6   floor-to-peak 17.5 dB
```
`node tools/jam_render.js`:
```
jam-warehouse.wav {"peak":0.754,"peakDb":-2.5,"rmsDb":-13.1,"clippedSamples":0,"bands":{"sub 30-60":-11.4,"low 60-150":-8.4,"lowmid 150-500":-18.9,"mid 500-2k":-26.8,"himid 2k-6k":-27.9,"high 6k-16k":-25},"sideBelow150Db":-41.6,"monoBelow150Db":-11.1}
jam-hypnotic.wav {"peak":0.742,"peakDb":-2.6,"rmsDb":-13.1,"clippedSamples":0,"bands":{"sub 30-60":-12.9,"low 60-150":-8.1,"lowmid 150-500":-17.9,"mid 500-2k":-25.2,"himid 2k-6k":-26.2,"high 6k-16k":-23.9},"sideBelow150Db":-48.2,"monoBelow150Db":-11}
jam-dub.wav {"peak":0.767,"peakDb":-2.3,"rmsDb":-12.8,"clippedSamples":0,"bands":{"sub 30-60":-11.2,"low 60-150":-8.8,"lowmid 150-500":-17.8,"mid 500-2k":-24.1,"himid 2k-6k":-24.1,"high 6k-16k":-20.5},"sideBelow150Db":-46,"monoBelow150Db":-11.4}
jam-acid.wav {"peak":0.76,"peakDb":-2.4,"rmsDb":-12.8,"clippedSamples":0,"bands":{"sub 30-60":-13.2,"low 60-150":-8.2,"lowmid 150-500":-17,"mid 500-2k":-20.2,"himid 2k-6k":-23.6,"high 6k-16k":-22.3},"sideBelow150Db":-55.1,"monoBelow150Db":-11}
jam-detroit.wav {"peak":0.767,"peakDb":-2.3,"rmsDb":-13,"clippedSamples":0,"bands":{"sub 30-60":-13.1,"low 60-150":-8.4,"lowmid 150-500":-17.9,"mid 500-2k":-21.4,"himid 2k-6k":-23.2,"high 6k-16k":-21.1},"sideBelow150Db":-46.5,"monoBelow150Db":-11.3}
jam-peak.wav {"peak":0.759,"peakDb":-2.4,"rmsDb":-13,"clippedSamples":0,"bands":{"sub 30-60":-13,"low 60-150":-8.6,"lowmid 150-500":-16,"mid 500-2k":-21.5,"himid 2k-6k":-23.8,"high 6k-16k":-23.3},"sideBelow150Db":-48,"monoBelow150Db":-11.4}
jam-hard.wav {"peak":0.755,"peakDb":-2.4,"rmsDb":-12.9,"clippedSamples":0,"bands":{"sub 30-60":-11.1,"low 60-150":-8.4,"lowmid 150-500":-17.8,"mid 500-2k":-24.8,"himid 2k-6k":-26.5,"high 6k-16k":-25.9},"sideBelow150Db":-43.3,"monoBelow150Db":-10.9}
jam-peak-drop.wav {"peak":0.759,"peakDb":-2.4,"rmsDb":-13.3,"clippedSamples":0,"bands":{"sub 30-60":-13.9,"low 60-150":-9.1,"lowmid 150-500":-16.4,"mid 500-2k":-19.5,"himid 2k-6k":-22.8,"high 6k-16k":-23.2},"sideBelow150Db":-49.8,"monoBelow150Db":-11.9}
```
Live check repeated (EN 1440, PL 390): all styles, Drop, grid, stop; no errors, no overflow.

## ADR-087: compared with 18 real techno tracks (Creative Commons netlabel releases, analysis only)
Tracks (archive.org identifiers): mnlv04 (Sushitech Err9r: Koljah, STL Syntax, Automata, Dafluke), 1bit_022 (Sven Tasnadi), Auflegware017
(A.J.S.A.R.S), MNF022 (DCM: Osc 3, Elevacion), Lars_Leonhard_Infected_Ep, mph009 (Igor O. Vlasov), RAR005 (Derek Scott), fud009 (Stanislav
Tolkachev: Open Cage, Red Day), heavy-industries014 (R.V. Aggelen: Bloody Bassdrum, It Wasn't So Bad), RAR015 (Larix: Manifesto), SZ004
(Zerogoki: Saya), RAR009 (Strial: Workaholic). 30 s from 45% into each track, 44.1 kHz. Not stored in the repository.
Command: `python3 -I tools/jam_compare.py <refs> <renders before> <renders after>` ("final2" = ADR-086 code, "it2" = ADR-087 code):
```
clip                                bpm |    sub    low   lmid    mid   hmid   high  hfMed hfPulse   flat lowGap
acid-mph009-01-Igor_O._Vlasov-Flac  128 |  -19.2  -14.9  -25.0  -34.2  -31.3  -33.4  -44.5   35.6   0.24  -32.7
detroit-RAR005_01_Derek_Scott_Tomo  133 |  -23.4  -15.8  -18.6  -25.6  -30.8  -30.4  -44.5   48.2   0.16  -47.5
dub-01_DCM_-_Osc_3.wav              113 |  -18.4  -16.0  -20.5  -30.7  -33.9  -34.5  -48.3   42.1   0.31  -41.2
dub-02_DCM_-_Elevacion.wav          120 |  -18.0  -15.9  -22.6  -28.6  -30.0  -34.1  -44.8   36.1   0.17  -38.0
dub-Lars_Leonhard_-_Infect.wav      130 |  -15.8  -17.3  -29.6  -35.3  -40.4  -41.2  -48.0   25.7   0.41  -34.0
hard-01_Manifesto.wav               143 |  -16.5  -18.0  -24.7  -25.6  -28.4  -29.1  -30.3   16.7   0.35  -19.3
hard-hi014_01_-_RV_Aggelen_-_Blood  136 |  -15.8  -17.8  -26.9  -27.2  -29.0  -41.3  -43.4   25.4   0.29  -23.5
hard-hi014_02_-_RV_Aggelen_-_It_Wa  130 |  -21.2  -18.4  -19.5  -24.6  -21.9  -21.6  -22.0   15.6   0.19  -28.2
hypnotic-01_Stanislav_Tolkachev_-_  130 |  -16.0  -16.9  -31.0  -36.9  -41.6  -35.7  -53.0   29.2   0.28  -18.0
hypnotic-02_Stanislav_Tolkachev_-_  143 |  -19.7  -15.0  -23.7  -32.8  -45.4  -61.2  -70.7   23.9   0.36  -23.4
industrial-SZ004_Zerogoki_-_Geofro  120 |  -20.8  -14.7  -24.9  -27.8  -27.1  -29.8  -28.4    8.3   0.44  -20.9
minimal-1bit022_-_05_-_Sven_Tasnad  125 |  -14.3  -21.9  -25.2  -26.9  -29.4  -38.4  -40.5   30.2   0.33  -33.1
minimal-3.AJSARS-Breitseite_DuUndi  128 |  -17.0  -16.8  -22.9  -27.8  -33.0  -30.3  -56.2   45.6   0.46  -34.6
minimal-mnlv04_01_koljah_-_err9ris  125 |  -14.5  -24.7  -23.0  -24.1  -29.1  -33.3  -43.5   34.0   0.40  -33.8
minimal-mnlv04_04_stl_syntax_-_err  120 |  -18.9  -17.0  -25.2  -19.6  -26.9  -32.0  -53.5   40.6   0.07  -23.9
minimal-mnlv04_05_automata_-_educa  125 |  -24.2  -16.5  -18.1  -25.2  -27.8  -24.9  -41.1   42.8   0.21  -33.3
minimal-mnlv04_08_dafluke_err9r-pr  133 |  -20.5  -14.2  -28.7  -35.5  -38.1  -35.2  -46.1   34.4   0.48  -31.9
peak-01_Strial_Workaholic_Part1_Pu  133 |  -16.9  -17.4  -21.9  -26.6  -29.9  -28.5  -28.2   21.7   0.42  -26.9
----------------------------------------------------------------------------------------------------------------------
reference median (18 tracks)          0 |  -18.2  -16.9  -24.2  -27.5  -30.0  -33.4  -44.5   32.1   0.32  -32.3
reference min                         0 |  -24.2  -24.7  -31.0  -36.9  -45.4  -61.2  -70.7    8.3   0.07  -47.5
reference max                         0 |  -14.3  -14.2  -18.1  -19.6  -21.9  -21.6  -22.0   48.2   0.48  -18.0
----------------------------------------------------------------------------------------------------------------------
final2:acid.wav                     133 |  -20.9  -15.0  -24.2  -25.2  -30.0  -27.1  -32.3   39.1   0.52  -36.5   outside: flat
final2:detroit.wav                  133 |  -21.5  -14.8  -25.1  -25.9  -29.5  -25.7  -29.9   34.3   0.52  -38.7   outside: flat
final2:dub.wav                      125 |  -19.1  -15.5  -24.2  -30.0  -30.7  -25.4  -26.6   38.6   0.54  -24.1   outside: flat
final2:hard.wav                     146 |  -19.1  -15.0  -24.3  -29.7  -33.3  -31.6  -34.2   18.4   0.49  -17.9   outside: flat,lowGap
final2:hypnotic.wav                 136 |  -21.1  -14.4  -25.3  -30.7  -33.2  -29.3  -35.5   30.4   0.51  -19.5   outside: flat
final2:peak.wav                     133 |  -21.4  -14.9  -22.6  -27.0  -30.5  -28.4  -32.2   20.1   0.49  -21.4   outside: flat
final2:warehouse.wav                130 |  -18.9  -14.9  -25.5  -32.4  -35.0  -30.5  -36.4   40.3   0.52  -18.9   outside: flat
it2:acid.wav                        133 |  -20.7  -14.8  -24.2  -24.6  -30.9  -35.3  -37.5   42.2   0.31  -37.3   outside: -
it2:detroit.wav                     133 |  -21.2  -14.6  -24.9  -25.2  -30.1  -33.8  -35.8   38.8   0.32  -39.8   outside: -
it2:dub.wav                         125 |  -17.8  -15.6  -24.2  -29.3  -31.2  -33.7  -36.6   29.6   0.36  -27.4   outside: -
it2:hard.wav                        146 |  -19.1  -14.9  -24.8  -29.8  -32.1  -38.5  -37.5   12.6   0.32  -18.6   outside: -
it2:hypnotic.wav                    136 |  -20.2  -14.4  -25.7  -29.2  -33.3  -36.6  -38.0   19.8   0.32  -21.7   outside: -
it2:peak.wav                        133 |  -19.6  -15.2  -22.8  -26.4  -29.2  -35.7  -34.9   14.1   0.33  -22.8   outside: -
it2:warehouse.wav                   130 |  -18.3  -15.0  -25.7  -31.6  -36.0  -38.5  -43.6   48.3   0.32  -21.9   outside: hfPulse
```
`node tools/jam_render.js` after ADR-087:
```
jam-warehouse.wav {"seconds":17.3,"peak":0.744,"peakDb":-2.6,"rmsDb":-13.1,"clippedSamples":0,"bands":{"sub 30-60":-11.1,"low 60-150":-8.3,"lowmid 150-500":-19,"mid 500-2k":-26.2,"himid 2k-6k":-29.7,"high 6k-16k":-33.8},"sideBelow150Db":-40.9,"monoBelow150Db":-10.9}
jam-hypnotic.wav {"seconds":16.6,"peak":0.741,"peakDb":-2.6,"rmsDb":-13.4,"clippedSamples":0,"bands":{"sub 30-60":-12.8,"low 60-150":-8.2,"lowmid 150-500":-19,"mid 500-2k":-24.4,"himid 2k-6k":-27.4,"high 6k-16k":-32.2},"sideBelow150Db":-47.7,"monoBelow150Db":-11.2}
jam-dub.wav {"seconds":17.7,"peak":0.765,"peakDb":-2.3,"rmsDb":-13,"clippedSamples":0,"bands":{"sub 30-60":-10.7,"low 60-150":-8.8,"lowmid 150-500":-18.2,"mid 500-2k":-23.7,"himid 2k-6k":-25.3,"high 6k-16k":-28.9},"sideBelow150Db":-45.5,"monoBelow150Db":-11.4}
jam-acid.wav {"seconds":17,"peak":0.763,"peakDb":-2.3,"rmsDb":-13.3,"clippedSamples":0,"bands":{"sub 30-60":-13.4,"low 60-150":-8.4,"lowmid 150-500":-17.6,"mid 500-2k":-19.9,"himid 2k-6k":-24.8,"high 6k-16k":-30.8},"sideBelow150Db":-55.3,"monoBelow150Db":-11.3}
jam-detroit.wav {"seconds":16.8,"peak":0.772,"peakDb":-2.3,"rmsDb":-13.5,"clippedSamples":0,"bands":{"sub 30-60":-13.1,"low 60-150":-8.7,"lowmid 150-500":-18.5,"mid 500-2k":-21.1,"himid 2k-6k":-24.7,"high 6k-16k":-29.5},"sideBelow150Db":-45.8,"monoBelow150Db":-11.6}
jam-peak.wav {"seconds":16.9,"peak":0.761,"peakDb":-2.4,"rmsDb":-13,"clippedSamples":0,"bands":{"sub 30-60":-12.6,"low 60-150":-8.4,"lowmid 150-500":-16.6,"mid 500-2k":-21.3,"himid 2k-6k":-23.2,"high 6k-16k":-30.7},"sideBelow150Db":-47.8,"monoBelow150Db":-11.2}
jam-hard.wav {"seconds":15.7,"peak":0.756,"peakDb":-2.4,"rmsDb":-12.3,"clippedSamples":0,"bands":{"sub 30-60":-10.7,"low 60-150":-7.6,"lowmid 150-500":-17.4,"mid 500-2k":-24,"himid 2k-6k":-25.6,"high 6k-16k":-32.8},"sideBelow150Db":-42.7,"monoBelow150Db":-10.2}
jam-peak-drop.wav {"seconds":27.8,"peak":0.763,"peakDb":-2.4,"rmsDb":-13.3,"clippedSamples":0,"bands":{"sub 30-60":-13,"low 60-150":-9.1,"lowmid 150-500":-17.1,"mid 500-2k":-19,"himid 2k-6k":-21.9,"high 6k-16k":-29.5},"sideBelow150Db":-49.7,"monoBelow150Db":-11.9}
```
