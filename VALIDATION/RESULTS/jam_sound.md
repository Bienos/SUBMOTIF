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
