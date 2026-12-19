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
