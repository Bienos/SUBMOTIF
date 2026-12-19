# R44 — Techno sound references for the landing-page sketch
19 December 2026 | Research notes behind ADR-085 and ADR-086 (`site/jam.js`). Production guidance, not a listening study.

The owner heard the first rebuild (ADR-085) and said "something is still a bit off" and asked for better research with examples of the best
tracks in each style. This file lists, per style, well-known reference tracks, what defines their sound, the production recipes found, and what
the sketch now does. Tempos come from DJ databases where one was found; aggregator values are marked as such. Artist and track names are
references for the research only; the page does not name artists or imitate specific tracks, and every pattern in the sketch is original.

## Sources
- Attack Magazine "Beat Dissected" recipes: [Basic Channel-style dub techno](https://www.attackmagazine.com/technique/beat-dissected/basic-channel-style-dub-techno/),
  [hypnotic techno after Phase Fatale](https://www.attackmagazine.com/technique/beat-dissected/hypnotic-techno-inspired-by-phase-fatales-love-is-destructive/),
  [raw hypnotic techno after Silent Servant](https://www.attackmagazine.com/technique/beat-dissected/create-raw-hypnotic-techno-like-silent-servant/),
  [dark Berlin techno](https://www.attackmagazine.com/technique/beat-dissected/dark-berlin-techno/),
  [Motor City Detroit techno](https://www.attackmagazine.com/technique/beat-dissected/motor-city-detroit-techno/),
  [industrial techno](https://www.attackmagazine.com/technique/beat-dissected/industrial-techno/),
  [sub zero minimal techno](https://www.attackmagazine.com/technique/beat-dissected/sub-zero-minimal-techno/),
  [rolling techno](https://www.attackmagazine.com/technique/beat-dissected/rolling-techno/),
  [dark techno rumble](https://www.attackmagazine.com/technique/beat-dissected/dark-techno-rumble/),
  [warehouse rolling bass](https://www.attackmagazine.com/technique/tutorials/warehouse-rolling-techno-bass/),
  [dub techno synth chords](https://www.attackmagazine.com/technique/synth-secrets/dub-techno-synth-chords/).
- [Beatportal: peak-time techno step by step](https://www.beatportal.com/articles/783088-step-by-step-guide-to-producing-techno-peak-time-driving-in-the-style-of-layton-giordani-eli-brown-and-adam-beyer).
- [MusicRadar: producer's guide to the TB-303](https://www.musicradar.com/news/producers-guide-roland-tb-303); [MusicRadar: rumbling techno kick](https://musicradar.com/how-to/rumbling-techno-kick).
- [Ableton: Drop It, the kick in electronic music](https://www.ableton.com/en/blog/drop-it-kick-electronic-music/); [Perfect Circuit: kick synthesis](https://www.perfectcircuit.com/signal/kick-drum-synthesis).
- Track lists: [Techno Airlines, 30 tracks that defined the genre](https://www.technoairlines.com/blog/best-techno-songs); [Mixmag, best techno 2011-2019](https://mixmag.net/feature/20-best-techno-tracks-2011-2019).
- Tempo look-ups: [Mixgraph, Ben Klock](https://www.mixgraph.io/artists/ben-klock), [Mixgraph, Jeff Mills](https://www.mixgraph.io/artists/jeff-mills) (aggregator notation, interpreted);
  [track database, Josh Wink](https://cs.uwaterloo.ca/~dtompkin/music/track/DSTDFLOR_001/DSTDFLOR_001-02.html).

## What all the recipes share (and the first rebuild missed)
1. **Straight timing.** The hypnotic, raw, dub and dark-Berlin recipes use 50% swing (none) or at most 55%. Only Detroit (55-60%) and jacking
   minimal (55-70%) swing. The first rebuild swung every style at 52-56%, which leans towards house.
2. **Grit.** 909 samples, 12-bit samplers (MPC60, SP-1200), bit-crushing (Redux, Decimort, 6-bit woodblocks), overdrive and tape saturation
   appear in almost every recipe. The 909's own cymbals are 6-bit samples. The first rebuild was clean digital synthesis.
3. **The 909 knock.** Guides put part of the 909's punch in a longer pitch sweep (100-200 ms range), and recipes tune the 909 kick up
   (+10 semitones, 333 ms decay in the raw hypnotic recipe) and add a resonant boost near its pitch (Drum Buss "Boom" at 37-55 Hz).
4. **Hats are loud and clicky.** The raw hypnotic recipe has the drum channel at -14 dB and the hats at -10 dB, shortened "for a clicky tone",
   16ths on every step plus an off-beat open hat, panned left and right.
5. **Dub chords are small and filtered.** Minor voicings of two to four notes, band-passed around 450 Hz, bit-reduced (Redux 6), a dotted-eighth
   echo plus a long tape echo, sidechained to the kick.
6. **The 303 lives on resonance and accent.** 18 dB/oct ladder, resonance two-thirds up or more, cutoff low and opened by the envelope; accent
   shortens the decay and boosts volume and cutoff; slides glide; distortion after it.

## Per style
| Style (sketch) | Reference tracks | Tempo | What defines it | Recipe details used |
|---|---|---|---|---|
| Warehouse / Berlin (130) | Ben Klock "Subzero" (2009), Marcel Dettmann, Len Faki | "Subzero" ~125 (aggregator) | heavy rigid kick, sub and kick minimal and dark, a cold repeating synth figure | clap only on the 2nd kick, noise stab on the 3rd kick and before the 4th, compressed 909 open hat on the off-beat, rumble from kick reverb, off-beat low "tok" |
| Hypnotic / raw (136) | Phase Fatale, Silent Servant, Rrose, Donato Dozzy | recipes at 138 | relentless 16th hats, broken percussion, no let-up, straight | 909 kick tuned up, clap on every beat (low, crushed), broken snare on steps 5, 8, 10, 13, 16, rolling closed hats, open off-beat hats, hats panned |
| Dub (126) | Basic Channel "Phylyps Trak" (1993), Rhythm & Sound, Deepchord | Basic Channel median 128 (aggregator) | a techno pulse blurred by echo; chords as texture; deep sub | muffled kick, 808-style snare plus crushed clap on 2 and 4, band-passed minor 7 chords, 6-bit, long tape echo with wobble, sine sub notes, off-beat hats |
| Acid (132) | Phuture "Acid Tracks", Hardfloor "Acperience 1" (1992), Josh Wink "Higher State of Consciousness" | "Higher State" ~126 | the 303 is the track: resonance, accent, slides, overdrive | persistent 303-like voice, accent shortens decay and boosts cutoff, glides, cutoff drifting over 16 bars, straight 909 drums |
| Detroit (134) | Jeff Mills "The Bells" (1997), Robert Hood "Minus" (1994), Model 500 "No UFO's" | "The Bells" 138 (aggregator) | drum machine with swing, a chiming riff, lots of space | 909 through 12-bit crunch, rim shot as counterpoint never on a kick, two hat layers, open off-beat hat, snare on 2 and 4, swing 57% |
| Peak time (133) | Adam Beyer & Bart Skils "Your Mind" (2018), Amelie Lens, Charlotte de Witte | guide range 126-132, 128 default | short punchy kick, 8th-note ride sidechained, claps on 2 and 4, rolling 16th bass, risers, crashes, sub drops | ride quieter on every second hit, rolling bass leaves the kick's 16th free, crash and sub drop at the drop |
| Hard / industrial (146) | Blawan "Why They Hide Their Bodies Under My Garage?" (2012), Surgeon, I Hate Models, Sara Landry "Legacy" (2023) | not confirmed; hard techno commonly 140+ | battering distorted kick with a rumbling tail, fast, relentless | heavy kick drive, stronger and harder-driven rumble, distorted off-beat tok, 8-bit crushed clap and perc |

## Gaps
No numeric 909 circuit analysis was found (the rigorous papers cover the 808). TB-303 slide time and accent decay are described qualitatively
in the sources found; the sketch's values (about 60 ms glide, shorter accent decay) are common emulation choices, not verified figures. The
tempos marked "aggregator" come from database notation interpreted by hand. None of this replaces listening to the reference tracks side by side
with the sketch on proper speakers, which has not been done.
