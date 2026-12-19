# SUBMOTIF Hardgroove production and implementation guide

## Purpose

Create a funky, rolling, tribal-leaning hardgroove loop with convincing acoustic percussion and a powerful club kick. This guide expands the earlier HARDGROOVE GUIDE.pdf and the owner's feedback on the Render loop maker. It is an actionable starting point, not a universal definition of hardgroove. Ben Sims describes his approach as funky, raw, rhythmic and groove-led, with influences from house, hip-hop and techno. [1, 2]

## 1. Listening target

The loop should feel like musicians and drum machines playing together. The kick anchors the pulse. A short bass phrase fills gaps around it. Low and high hand drums exchange accents, while shaker and hats join the notes into a continuous rolling motion. Small changes sustain interest across multiple bars. The percussion carries the hook, so a chord or melody is optional.

**Initial session:** 137 BPM, 4/4, 16-step grid, A minor as a convenient bass starting point. Try 130–145 BPM to suit the intended track. Keep the 137 BPM preset adjustable.

## 2. Sound selection

- **Kick** — short, punchy 909-inspired drum with a defined transient and controlled low tail. Tune and shorten by ear against the bass.
- **Low percussion** — two contrasting low and open conga or tom hits. Make them feel physical and distinct from a synth bass.
- **High percussion** — bongo, high conga, dry slap, rim or wood hit. Choose two or three complementary sounds rather than piling on similar ones.
- **Shaker and hats** — a natural shaker, a tight closed hat and an occasional short open hat or tambourine accent.
- **Clap** — a short, textured handclap or snare on beats 2 and 4. Start quietly and remove it if the percussion already provides enough emphasis.
- **Bass** — a short muted synth or sampled bass with audible harmonics. Avoid an excessively long sub tail. An alternative is a tuned tom sequence that shares the low rhythmic role. [3]
- **Stab** — optional short, filtered chord or vocal chop. Give it a distinct rhythm and leave space around the drums.

Use several different recordings or round-robin articulations for repeated hand hits. Vary velocity and subtle pitch. Avoid relying on one repeated sound at identical volume. Use recordings with known redistribution rights and keep credits. The current Render kit uses recorded FreePats World Percussion hits. [4]

## 3. Build the first two bars

The following is an original starting pattern. Numbers are sixteenth-note steps within one bar. X means strong, x means medium and g means ghost. These placements are a recipe for experimentation, not measurements of a reference track.

| Part | Bar 1 | Bar 2 | Purpose |
|---|---|---|---|
| Kick | X at 1, 5, 9, 13 | Same | Steady four-on-the-floor |
| Bass | X at 3 and 7, x at 4, 10, 12, 15 | Same, change note or omit step 12 | Short notes in the kick gaps |
| Low conga | X at 4, x at 11 and 16 | X at 4, x at 11, different hit at 16 | Main call and answer |
| High percussion | g at 2, x at 6, 8, 10, 14 | g at 2, x at 6, 8, 12, 14 | Counter-rhythm with rests |
| Shaker | 16ths, strong at 3, 7, 11, 15, quieter elsewhere | Same accents with slight take and velocity changes | Rolling motion |
| Closed/open hat | Short hat on 3, 7, 11, 15 | Same, open a hat late in the bar | Defined offbeats |
| Clap | x at 5 and 13 | Same, optional ghost before 13 | Backbeat |

Listen to kick and bass alone first. Add one low and one high percussion voice. Mute the shaker to check that the hand-drum rhythm still grooves. Then bring the shaker back quietly. If it feels busy, remove notes before adding more sounds.

## 4. Timing and human feel

Keep the kick on the grid. Begin with 56% sixteenth swing for the hats and shaker, then try 52–62%. Swing definitions differ between DAWs, so compare actual note placement and what you hear. In the convention where 50% is straight and an odd sixteenth is delayed by `(swing - 0.5) * 2 * sixteenth duration`, 56% at 137 BPM is approximately 13 ms late. At 50%, that offset is zero.

For hands, start with a smaller swing delay than the shaker, approximately 70% of the shaker's displacement. Alternatively place selected hits 5–10 ms early relative to the swung shaker. Do not shift every percussion hit by the same amount or randomly scatter them. Keep offsets consistent by role and pattern, then add subtle controlled variation. Use velocities with clear accents, medium strokes and quiet ghost notes.

Reason Studios demonstrates keeping the kick straight while applying swing to other groove elements. Its example uses 55–64%, which is a creative range rather than a required setting. [5]

## 5. Bass and drums

Start with short notes between kicks and a root-focused phrase. Try a fourth, minor third or fifth as an occasional response. Make the note lengths short enough for the next kick to hit cleanly. If the bass disappears on small speakers, add a restrained upper harmonic or saturation rather than simply increasing sub level.

Use sidechain compression or volume shaping only to make room when kick and bass overlap. Tune attack, release and depth while listening. The pumping should support the rhythm. Compare with and without processing. Keep the deep bass centered and check mono compatibility.

## 6. Mix and arrangement

1. Balance kick, bass and low percussion before adding bright layers. Watch for buildup in the low mids and shorten competing tails.
2. High-pass non-bass elements only as needed. Do not apply a fixed cutoff blindly to every drum or remove the body that makes it sound real.
3. Keep the clap and hats controlled. Use gentle saturation or drum-bus compression for cohesion, with transient and dynamics preserved.
4. Use short room ambience to connect the hand drums. Keep long reverb and delay low enough that the groove stays clear.
5. Change a hit, accent or response every one to four bars. Add a restrained fill or alternate response every eight bars, then a different transition at sixteen. Keep the pulse unless deliberately arranging a break.
6. Develop a full track by introducing and removing layers across 8- or 16-bar phrases. Use gradual changes to filter, texture and density. A dramatic breakdown is optional.
7. Reference at matched loudness on headphones, small speakers and a club-capable system if available. A technically valid pattern can still sound weak or artificial, so use listening as the final decision.

## 7. Implementation requirements for SUBMOTIF

### Scope

Use this guide for the Render loop maker and any separately implemented groove generator. The current Render preset has recorded percussion and a sequencer. Treat the requirements below as a specification for checking and improving implementations, rather than a claim that every feature is already present.

### Sound engine

- Load locally bundled or licensed one-shot samples with a clear provenance record. Decode once per audio context and reuse buffers. Avoid blocking playback on unnecessary network requests.
- Maintain separate editable instrument roles for kick, bass, low percussion, high percussion, shaker, hats and clap. If the current UI has fewer lanes, keep internal role ownership explicit and explain how a lane maps to its instruments.
- Each event has a timestamp, duration, instrument or sample ID, velocity, pitch/rate and optional pan. Bound variation to sensible ranges and preserve transients with short fades where needed.
- Keep kick and sub centered. Provide per-part gain and reliable mute. Effects sends should follow the relevant channel fader and mute state.
- Provide a fallback or clear error if samples cannot load. Do not silently present an acoustic kit label while playing a wholly different synthesized kit.
- Keep the bass and kick separately controllable. Bass should follow the selected key. Changing key must not blindly transpose untuned percussion.

### Groove generation

1. Generate a four-on-the-floor kick and a sparse offbeat bass phrase. Use a seed so an identical configuration can be reproduced.
2. Select complementary low and high drum samples. Generate a two-bar call-and-response with deliberate rests. Avoid overlapping every accent with the kick.
3. Add shaker and hats with a hierarchy of accents and ghosts. Start at 56% swing in the defined timing convention above, with adjustable amount and a straight comparison.
4. Apply timing by role, leaving kick fixed by default. Keep any early offset bounded and never schedule a note before the beginning of the render.
5. Create related variations over 4, 8 and 16 bars. Change sample take, velocity, a response or a small fill. Do not regenerate the entire groove at each bar.
6. Respect edits, muted lanes, locked steps and empty steps. Any generated subdivision belongs to a visible parent event and disappears if that parent is deleted.
7. Offer alternatives on request using a new seed while preserving locked material. Do not force a clap or synth stab into every groove.
8. Treat tempo, key, swing and density as adjustable defaults. Do not apply generated timing changes to imported user tracks without an explicit user action.

### Objective checks

Use deterministic seeded fixtures and verify these conditions on the actual scheduler and render path.

- At 137 BPM, kick triggers at beats 1–4 in each bar and stays on the grid for 16 bars under the default preset.
- With the stated swing convention, compare 50% and 56%. A delayed odd sixteenth should be approximately 13.14 ms later at 137 BPM. Kick remains unchanged. If a different engine uses another convention, test its documented timing directly.
- Verify individual sample decoding, missing-sample behavior, sample durations and valid playback. Test live playback and offline export with the same pattern and settings.
- Muting a part silences its dry signal and its reverb and delay returns. Clearing a step prevents its primary hit and any subdivisions, including fills.
- Confirm user-edited and locked notes survive variations. Ensure seeded generation is reproducible and that a change in seed can produce a different pattern.
- Check 16-bar variation without assuming that more notes equal a better groove. Check no clipping, invalid sample values or runaway effect tails. Measure peaks and headroom without treating a particular loudness as a quality score.
- Verify a tempo or key change updates the intended voices and does not change the kick pattern unexpectedly. Test English and Polish controls and the supported browsers.

### Listening acceptance

A human should listen to the rendered loop on at least two playback systems. Compare against licensed or user-provided reference tracks at matched perceived loudness. Check whether kick and bass lock together, percussion sounds physical, shaker supports rather than dominates, the groove rolls with the stab muted, and changes remain musical after 16 bars. Ask the owner to rate groove, drum realism, low-end weight and overall fit. Keep their feedback and a reference version as regression material. Objective checks cannot prove the music feels good.

## 8. Suggested instruction for a developer or coding agent

> Read this document and inspect the existing SUBMOTIF groove generator and Render loop maker. Identify which requirements are already implemented and where the sound falls short. Implement the missing parts in the actual audio and scheduling path. Preserve the existing controls and user edits. Use licensed recorded percussion, a steady kick, syncopated bass, interlocking hand drums, role-specific swing and restrained phrase variation. Run the objective checks above, render an audio example, audition it and report what was verified. Do not claim that a numerical test guarantees musical quality. Include the commit and deployment status, and identify any limitations or reference audio that could not be accessed.

## Sources and further study

1. Ben Sims on a funky, raw, stripped-back rhythmic approach, Jaeger — https://jaegeroslo.no/a-view-from-the-other-side-with-ben-sims/
2. Ben Sims on house, hip-hop, techno and the breadth of hardgroove, Underton — https://undertonmusic.com/en/ben-sims-doing-the-thing-i-love-on-my-own-terms-to-the-best-of-my-ability-for-as-long-as-possible/
3. Julien Earle bassline techniques, including synth and layered tom approaches — https://musicproductiontutorials.co.uk/videos/the-hardgroove-techno-basslines-every-producer-must-know-and-how-to-make-them
4. FreePats World Percussion and license information — https://freepats.zenvoid.org/Percussion/world-and-rare-percussion.html
5. Reason Studios groove techno tutorial with audio comparisons of swing — https://www.reasonstudios.com/news/post/groove-techno
6. Andrew Nitts, full Alarico-inspired production walkthrough with chapters for kick, bass, percussion, swing and arrangement — https://www.youtube.com/watch?v=gOOSoUY5s1U
7. Audioreakt, creating hardgroove loops and working with percussion samples — https://technotube.org/v/how-to-make-hardgroove-techno-loops-from-scratch-xvtLy9KTyp4/

The earlier HARDGROOVE GUIDE.pdf informed the timing and arrangement starting points. The user's original reference MP3 was unavailable for this revision, so no direct audio comparison with that file was made.
