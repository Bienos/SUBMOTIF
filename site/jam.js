// SUBMOTIF landing page. Live Web Audio synthesis and bundled percussion recordings (ADR-116).
// Voices scheduled ahead on the audio clock. Simple view: style, XY "light" pad, part
// toggles, Drop. Step-grid view: the same pattern as seven lanes of 16 steps. A browser sketch, not SUBMOTIF's audio engine.
// CSP: no inline styles; positions go through CSSOM custom properties.
//
// Eight styles, each a kit as well as a pattern (research: RESEARCH/R44_TECHNO_SOUND_REFERENCES.md). Common to all of them:
//  - kick: 909-style sine with a fast drop and then a slower sweep through 100-60 Hz (the "knock"), tuned to A, driven before
//    the decay so the tail stays clean, a noise click; own bus with a resonant boost at its pitch. It sidechains the rest.
//  - rumble: the kick fed into a long dark mono reverb, low-passed, saturated, pumped by the kick; lane steps add bass notes
//    (rolling saw, dub sub or a distorted off-beat "tok", depending on the style).
//  - hats: a 6-bit metallic source (the 909's cymbals are 6-bit samples), closed 16ths with a groove, open hats choked by the
//    next closed hat, ride when driving, crash on phrase turns. Presets can use distinct swing timing.
//  - clap/snare and perc go through a bit crusher whose depth depends on the style (none, 12-bit-like grit, 6-bit dub).
//  - acid: one persistent TB-303-like voice (saw, two resonant low-passes, accent, real glides, overdrive).
//  - synth lane: the voice depends on the style: band-passed dub chord into a long tape-style echo, a cold mono riff, an FM bell
//    riff, or a filtered minor stab.
//  - mix: the pad's dark/bright filter acts on the synths only; low end mono; gentle drum glue; soft clip into a limiter.
(() => {
  const box = document.getElementById("jam-box");
  const AC = window.AudioContext || window.webkitAudioContext;
  // The 220 KB sample kit is not in the page's critical path: fetched when the loop maker nears the viewport (or on first Play).
  const KIT_URL = document.currentScript ? document.currentScript.src.replace(/jam\.js[^/]*$/, "tribal-kit.js") : "tribal-kit.js";
  let kitP = null;
  function loadKit() {
    if (window.SUBMOTIF_DRUMS) return Promise.resolve();
    return kitP || (kitP = new Promise((res) => {
      const el = document.createElement("script"); el.src = KIT_URL; el.async = true; el.onload = el.onerror = () => res(); document.head.appendChild(el);
    }));
  }
  if (!box || !AC) return;
  const pl = document.documentElement.lang === "pl";
  const W = pl ? { play: "Odtwórz", stop: "Zatrzymaj", mutate: "Zmutuj", clear: "Wyczyść", swing: "Swing",
                   hint: "Kliknij krok, żeby dodać uderzenie. Shift+klik: akcent (otwarty hi-hat lub mocniejsze uderzenie).", step: "krok",
                   shape: ["Wybrzmienie", "Głębia", "Otwarcie", "Pogłos", "Echo", "Filtr", "Echo"] }
               : { play: "Play", stop: "Stop", mutate: "Mutate", clear: "Clear", swing: "Swing",
                   hint: "Click a step to add a hit. Shift-click to accent it (open hat or stronger drum hit).", step: "step",
                   shape: ["Decay", "Depth", "Open", "Reverb", "Echo", "Cutoff", "Echo"] };
  const $ = (s, r = box) => r.querySelector(s);
  const $$ = (s, r = box) => Array.from(r.querySelectorAll(s));
  box.hidden = false;
  document.querySelector("#jam .jam-nojs")?.setAttribute("hidden", "");

  // ------------------------------------------------------------------ pattern and presets (key: A minor, 8A)
  const LANES = ["kick", "rumble", "hats", "clap", "perc", "acid", "stab"];
  let A1 = 55, A2 = 110, A3 = 220, A4 = 440; // moved together by the key control (A minor is 8A)
  let KEY_SEMI = 0; const KEY_OFF = { A: 0, B: 2, C: 3, D: 5, E: -5, F: -4, G: -2 }; // nearest transposition to each minor key
  const setKey = (k) => { KEY_SEMI = KEY_OFF[k] ?? 0; const r = 2 ** (KEY_SEMI / 12); A1 = 55 * r; A2 = 110 * r; A3 = 220 * r; A4 = 440 * r; };
  const P = (s) => s.split("").map((c) => (c === "x" ? 1 : c === "X" ? 2 : 0));
  const ACID_NOTES = [0, 12, 0, 0, 3, 0, 15, 12, 0, 7, 0, 10, 12, 0, 3, 5]; // semitones above A2
  const ACID_SLIDE = [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0]; // glide into these steps when the previous step plays
  const BASS_NOTES = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 7, 0]; // semitones above A1: root, a fourth and a fifth late in the bar
  const TOM_NOTES = [0, 7, 3, 10, 0, 7, 3, 12, 0, 7, 3, 10, 7, 3, 0, 10]; // A minor pentatonic above A2
  const COLD_NOTES = [0, 0, 3, 0, 0, 7, 0, 3, 0, 0, 10, 0, 3, 0, 0, 7]; // the cold riff, above A3
  const BELL_NOTES = [12, 7, 0, 3, 12, 10, 7, 0, 3, 7, 12, 15, 7, 3, 10, 7]; // the bell riff, above A4
  // kit fields: output trim (dB, evens out loudness between styles); kick start/end pitch (Hz), body sweep time constant, drive, low-pass (Hz) and boost (dB); rumble amount and
  // drive; hat level; bass voice; clap or snare and its level; crusher bits for clap/perc and for the synth (16 = off); synth voice;
  // echo feedback and tape wobble (0-1); hatNoise (noisier hat source), wide (stereo spread of hats and clap, 0-1) and grit (parallel
  // drive above the low end) were set by measuring real tracks of each style with tools/jam_compare.py (ADR-089).
  const VIBES = {
    hardgroove: { bpm: 137, x: 0.53, y: 0.61, swing: 0.56, on: ["kick", "rumble", "hats", "clap", "perc"],
      kit: { wide: 0.55, hatLv: 0.72, trim: 3.4, kStart: 255, kEnd: 54, kBody: 0.035, kDrive: 1.48, kLp: 11500, boom: 3, rum: 0.045, rumDrive: 2, bass: "muted", clap: "hands", clapLv: 0.34,
             crush: 16, sCrush: 16, synth: "chop", fb: 0.25, wow: 0.12 },
      sh: { kick: 0.31, rumble: 0.5, hats: 0.29, clap: 0.25, perc: 0.21, acid: 0.5, stab: 0.25 },
      p: { kick: "x...x...x...x...", rumble: "..Xx..X..x.x..x.", hats: "xxXxxxXxxxXxxxXx", clap: "....x.......x...",
           perc: ".x.X.x.x.xXx.X.x", acid: "x..x..x..x...x..", stab: ".......x........" } },
    warehouse: { bpm: 130, x: 0.36, y: 0.6, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "perc", "stab"],
      kit: { hatNoise: 1, wide: 0.4, hatLv: 1, trim: 2.5, kStart: 210, kEnd: 50, kBody: 0.04, kDrive: 1.1, kLp: 20000, boom: 3, rum: 0.55, rumDrive: 2.4, bass: "tok", clap: "clap", clapLv: 0.9,
             crush: 16, sCrush: 16, synth: "cold", fb: 0.45, wow: 0.3 },
      sh: { kick: 0.35, rumble: 0.75, hats: 0.35, clap: 0.7, perc: 0.55, acid: 0.5, stab: 0.5 },
      p: { kick: "x...x...x...x...", rumble: "..x...x...x...x.", hats: "..X...X...X...X.", clap: "....x...........",
           perc: "........X.....x.", acid: "x.Xx.x.Xx.xX.xx.", stab: "x..x..x...x..x.." } },
    hypnotic: { bpm: 136, x: 0.42, y: 0.64, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "perc"],
      kit: { wide: 1, hatLv: 0.8, trim: 5.7, kStart: 250, kEnd: 56, kBody: 0.032, kDrive: 1.2, kLp: 20000, boom: 3, rum: 0.12, rumDrive: 2.2, bass: "roll", clap: "clap", clapLv: 0.45,
             crush: 16, sCrush: 16, synth: "dub", fb: 0.5, wow: 0.5 },
      sh: { kick: 0.3, rumble: 0.6, hats: 0.15, clap: 0.6, perc: 0.6, acid: 0.5, stab: 0.6 },
      p: { kick: "x...x...x...x...", rumble: "................", hats: "..X...X...X...X.", clap: "x...x...x...x...",
           perc: "....x..x.x..x..x", acid: "x.x..X.x..x..X..", stab: "..........x....." } },
    dub: { bpm: 126, x: 0.4, y: 0.36, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "perc", "stab"],
      kit: { wide: 1, hatLv: 1, trim: 4.4, kStart: 160, kEnd: 50, kBody: 0.04, kDrive: 0.6, kLp: 1400, boom: 2, rum: 0.05, rumDrive: 1.5, bass: "sub", clap: "snare", clapLv: 0.5,
             crush: 12, sCrush: 8, synth: "dub", fb: 0.62, wow: 1 },
      sh: { kick: 0.5, rumble: 0.5, hats: 0.1, clap: 0.6, perc: 0.75, acid: 0.5, stab: 0.75 },
      p: { kick: "x...x...x...x...", rumble: "..x.....x.x....x", hats: "..X...X...X...X.", clap: "....x.......x...",
           perc: "...x.....x....x.", acid: "x.x..X.x..x..X..", stab: "..x..x.....x...." } },
    acid: { bpm: 132, x: 0.48, y: 0.62, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "acid"],
      kit: { wide: 0.2, hatLv: 1.8, trim: 3.7, kStart: 230, kEnd: 52, kBody: 0.035, kDrive: 1.0, kLp: 20000, boom: 2, rum: 0.4, rumDrive: 2, bass: "roll", clap: "clap", clapLv: 1,
             crush: 16, sCrush: 16, synth: "chord", fb: 0.4, wow: 0.2 },
      sh: { kick: 0.4, rumble: 0.35, hats: 0.35, clap: 0.4, perc: 0.4, acid: 0.55, stab: 0.5 },
      p: { kick: "x...x...x...x...", rumble: "................", hats: "x.X.x.X.x.X.x.X.", clap: "....x.......x...",
           perc: "..x...x...x..x..", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    detroit: { bpm: 134, x: 0.55, y: 0.6, swing: 0.57, on: ["kick", "hats", "clap", "perc", "stab"],
      kit: { wide: 0, hatLv: 1, trim: 6.7, kStart: 220, kEnd: 52, kBody: 0.04, kDrive: 0.9, kLp: 20000, boom: 2, rum: 0.5, rumDrive: 2, bass: "roll", clap: "snare", clapLv: 0.5,
             crush: 10, sCrush: 16, synth: "bell", fb: 0.4, wow: 0.3 },
      sh: { kick: 0.45, rumble: 0.5, hats: 0.45, clap: 0.45, perc: 0.35, acid: 0.5, stab: 0.5 },
      p: { kick: "x...x...x...x...", rumble: "..x.......x.....", hats: "..X...X...X...X.", clap: "....x.......x...",
           perc: ".x...x.x..x...x.", acid: "x.Xx.x.Xx.xX.xx.", stab: "x..x..x.x.x..x.." } },
    peak: { bpm: 133, x: 0.68, y: 0.86, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "perc", "stab"],
      kit: { wide: 0.6, hatLv: 1, trim: 4.5, kStart: 260, kEnd: 58, kBody: 0.03, kDrive: 1.3, kLp: 20000, boom: 3, rum: 0.1, rumDrive: 2.2, bass: "roll", clap: "clap", clapLv: 1,
             crush: 16, sCrush: 16, synth: "chord", fb: 0.35, wow: 0.2 },
      sh: { kick: 0.3, rumble: 0.5, hats: 0.45, clap: 0.5, perc: 0.3, acid: 0.6, stab: 0.45 },
      p: { kick: "x...x...x...x...", rumble: ".xxx.xxx.xxx.xxx", hats: "..X...X...X...X.", clap: "....X.......X...",
           perc: "..x...x.x.x...x.", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....x" } },
    hard: { bpm: 146, x: 0.62, y: 0.8, swing: 0.5, on: ["kick", "rumble", "hats", "clap", "perc", "stab"],
      kit: { hatNoise: 1, grit: 0.35, wide: 0.6, hatLv: 3.2, trim: -0.4, kStart: 290, kEnd: 48, kBody: 0.035, kDrive: 4.5, kLp: 20000, boom: 2, rum: 0.3, rumDrive: 5, bass: "tok", clap: "clap", clapLv: 1.3,
             crush: 8, sCrush: 16, synth: "chord", fb: 0.35, wow: 0.2 },
      sh: { kick: 0.25, rumble: 0.8, hats: 0.25, clap: 0.35, perc: 0.3, acid: 0.6, stab: 0.4 },
      p: { kick: "x...x...x...x...", rumble: "..x...x...x...x.", hats: "..X...X...X...X.", clap: "....X.......X...",
           perc: ".......x......X.", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....x" } },
  };
  const S = {
    seed: 1, vibe: "hypnotic", bpm: 128, x: 0.5, y: 0.45, swing: 0.5, kit: VIBES.hypnotic.kit,
    on: new Set(), pat: {}, shape: { kick: 0.5, rumble: 0.6, hats: 0.45, clap: 0.45, perc: 0.4, acid: 0.55, stab: 0.5 },
    playing: false, phase: "loop", phaseStep: 0, step: 0, n: 0,
    vol: 0.75, res: 0.2, rev: 0.4, dly: 0.4, pv: { kick: 0.8, rumble: 0.8, hats: 0.8, clap: 0.8, perc: 0.8, acid: 0.8, stab: 0.8 },
  };
  // Each style builds and lands differently, and every trigger picks one of two variants (`alt` overrides the base), so a drop is never the same twice.
  // roll: what the last bars of the build do (claps/hands, kick roll, rising toms, or nothing but the riser); gap: silent steps before the hit;
  // late: build step where kick and low end leave; riser: noise level, tone level/wave, tone sweep Hz; hit: sub sweep Hz, length s, level, noise boom level, crash level.
  const DROPS = {
    hardgroove: { roll: "claps", gap: 2, late: 32, riser: { n: 0.1, t: 0.03, w: "triangle", f: [90, 270] }, hit: { f: [84, 40], len: 0.7, lv: 0.4, boom: 0.2, crash: 1 },
      alt: { roll: "tom", gap: 3, late: 48, hit: { f: [80, 38], len: 0.5, lv: 0.34, boom: 0.12, crash: 0.7 } } },
    warehouse: { roll: "none", gap: 3, late: 32, riser: { n: 0.2, t: 0.03, w: "sawtooth", f: [55, 220] }, hit: { f: [70, 30], len: 1.6, lv: 0.5, boom: 0.6, crash: 1.1 },
      alt: { roll: "claps", gap: 4, late: 40, hit: { f: [66, 28], len: 1.9, lv: 0.46, boom: 0.8, crash: 0.9 } } },
    hypnotic: { roll: "none", gap: 4, late: 24, riser: { n: 0.06, t: 0.07, w: "sine", f: [110, 440] }, hit: { f: [78, 42], len: 0.9, lv: 0.3, boom: 0.15, crash: 0.6 },
      alt: { roll: "tom", gap: 2, late: 48, riser: { n: 0.08, t: 0.05, w: "triangle", f: [82, 330] } } },
    dub: { roll: "none", gap: 3, late: 32, riser: { n: 0.08, t: 0.02, w: "sine", f: [70, 140] }, hit: { f: [64, 30], len: 1.5, lv: 0.46, boom: 0.5, crash: 0.5 },
      alt: { roll: "claps", gap: 4, hit: { f: [60, 28], len: 1.8, lv: 0.4, boom: 0.7, crash: 0.4 } } },
    acid: { roll: "claps", gap: 2, late: 40, riser: { n: 0.12, t: 0.07, w: "sawtooth", f: [220, 1760] }, hit: { f: [92, 40], len: 0.6, lv: 0.4, boom: 0.25, crash: 1 },
      alt: { roll: "kick", gap: 1, late: 56, riser: { n: 0.1, t: 0.09, w: "square", f: [165, 1320] } } },
    detroit: { roll: "tom", gap: 2, late: 40, riser: { n: 0.1, t: 0.05, w: "triangle", f: [130, 520] }, hit: { f: [88, 42], len: 0.8, lv: 0.4, boom: 0.3, crash: 1 },
      alt: { roll: "claps", gap: 3, late: 32, hit: { f: [84, 40], len: 1, lv: 0.42, boom: 0.4, crash: 1.2 } } },
    peak: { roll: "kick", gap: 2, late: 48, riser: { n: 0.2, t: 0.08, w: "sawtooth", f: [110, 880] }, hit: { f: [100, 34], len: 1, lv: 0.6, boom: 0.5, crash: 1.4 },
      alt: { roll: "claps", gap: 4, late: 32, hit: { f: [96, 32], len: 1.3, lv: 0.6, boom: 0.7, crash: 1.5 } } },
    hard: { roll: "kick", gap: 1, late: 56, riser: { n: 0.24, t: 0.06, w: "square", f: [73, 586] }, hit: { f: [110, 28], len: 0.75, lv: 0.62, boom: 0.5, crash: 1.5 },
      alt: { roll: "tom", gap: 2, late: 48, hit: { f: [104, 30], len: 0.9, lv: 0.6, boom: 0.35, crash: 1.7 } } },
  };
  let dropAlt = false;
  const DR = () => { const d = DROPS[S.vibe] || DROPS.peak; return dropAlt ? { ...d, ...d.alt, riser: { ...d.riser, ...(d.alt && d.alt.riser) }, hit: { ...d.hit, ...(d.alt && d.alt.hit) } } : d; };
  const BUILD = 64, DROP = 128; // four bars of build, eight bars of drop

  // ------------------------------------------------------------------ audio graph (built on first Play)
  let ctx = null, G = null, offline = false;
  // One short PCM buffer per articulation, shared by every hit in this audio graph.
  function decodeKit(c) {
    const buffers = {};
    for (const [name, data] of Object.entries(window.SUBMOTIF_DRUMS || {})) {
      const bytes = atob(data), b = c.createBuffer(1, bytes.length / 2, 24000), samples = b.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const word = bytes.charCodeAt(2*i) | (bytes.charCodeAt(2*i+1) << 8);
        samples[i] = (word >= 32768 ? word - 65536 : word) / 32768;
      }
      buffers[name] = b;
    }
    return buffers;
  }
  function build(c) {
    ctx = c;
    const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const filt = (type, f, q = 0.707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const shaper = (curve) => { const n = ctx.createWaveShaper(); n.curve = curve; n.oversample = "2x"; return n; };
    // master: unity-gain soft clipper with headroom, then a fast limiter
    const mix = gain(1), pre = gain(0.5), clip = shaper(softClip(0.9)), post = gain(2);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    const master = gain(0.8);
    const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78;
    mix.connect(pre).connect(clip).connect(post).connect(lim).connect(master).connect(an).connect(ctx.destination);
    // kick: its own bus (style low-pass, resonant boost at its pitch), high-passed below the audible sub
    const kbus = gain(1), kLp = filt("lowpass", 20000, 0.5), kBoom = filt("peaking", 52, 2.5), kDip = filt("peaking", 95, 1.2); kDip.gain.value = -4; // room for the bass, as in the warehouse recipe
    kbus.connect(kLp).connect(kBoom).connect(kDip).connect(filt("highpass", 28)).connect(mix);
    // low end: bass notes and rumble, mono, pumped by the kick
    const bass = gain(1), bassDuck = gain(1); bass.connect(filt("highpass", 36)).connect(bassDuck).connect(mix);
    const rumIn = gain(0), rumRev = ctx.createConvolver(); rumRev.buffer = impulse(2.8, 1, 380, 90);
    const rumLp = filt("lowpass", 120, 7), rumSh = shaper(tanhCurve(2.2)), rumHp = filt("highpass", 36), rumDuck = gain(1), rumOut = gain(0.22);
    rumIn.connect(rumRev).connect(rumLp).connect(rumSh).connect(rumHp).connect(rumDuck).connect(rumOut).connect(mix);
    // everything above the low end shares the build high-pass
    const music = gain(1), buildHp = filt("highpass", 20, 0.9), grit = ctx.createWaveShaper(), gritWet = gain(0);
    music.connect(buildHp).connect(mix); buildHp.connect(grit).connect(gritWet).connect(mix); // style grit, in parallel
    const drums = gain(1), glue = ctx.createDynamicsCompressor(), topDuck = gain(1);
    glue.threshold.value = -20; glue.knee.value = 8; glue.ratio.value = 2.5; glue.attack.value = 0.006; glue.release.value = 0.12;
    const pres = filt("peaking", 3000, 0.8); pres.gain.value = 3; // presence: the 2-6 kHz band sat 2-4 dB under real tracks
    drums.connect(pres).connect(glue).connect(topDuck).connect(music);
    const lofi = gain(1), crush = ctx.createWaveShaper(); lofi.connect(crush).connect(drums); // clap, snare and perc: style grit
    // synths: the dark/bright light pad filter lives here, never on the drums
    const synth = gain(1), sCrushIn = gain(1), sCrush = ctx.createWaveShaper(), synLp = filt("lowpass", 8000, 0.5), synDuck = gain(1);
    sCrushIn.connect(sCrush).connect(synth); synth.connect(synLp).connect(synDuck).connect(music);
    // effect returns, ducked by the kick so the tails breathe
    const fxDuck = gain(1); fxDuck.connect(music);
    const revIn = gain(1), rev = ctx.createConvolver(); rev.buffer = impulse(2.0, 2, 4500, 900);
    const revRet = gain(0.7 * S.rev / 0.4); revIn.connect(filt("highpass", 320)).connect(rev).connect(revRet).connect(fxDuck);
    // short stereo room: decorrelated early reflections that give width without a long tail
    const room = gain(1), roomRev = ctx.createConvolver(); roomRev.buffer = impulse(0.35, 2, 9000, 2500);
    room.connect(filt("highpass", 250)).connect(roomRev).connect(gain(2.2)).connect(fxDuck);
    // ping-pong delay, dotted eighth, each repeat darker; a slow wobble on the delay time like a tape echo
    const dIn = gain(1), dL = ctx.createDelay(2), dR = ctx.createDelay(2), fb = gain(0.5), dRet = gain(0.6 * S.dly / 0.4);
    const dHp = filt("highpass", 280), dLp = filt("lowpass", 2600, 0.5);
    dIn.connect(dHp).connect(dL); dL.connect(dLp).connect(dR); dR.connect(fb).connect(dL);
    dL.connect(panner(-0.75)).connect(dRet); dR.connect(panner(0.75)).connect(dRet); dRet.connect(fxDuck);
    const wow = ctx.createOscillator(), wowAmt = gain(0); wow.frequency.value = 0.45; wow.connect(wowAmt); wowAmt.connect(dL.delayTime); wowAmt.connect(dR.delayTime); wow.start();
    // acid: one persistent mono voice, as on a TB-303
    const aOsc = ctx.createOscillator(); aOsc.type = "sawtooth"; aOsc.frequency.value = A2;
    const aF1 = filt("lowpass", 400, 10), aF2 = filt("lowpass", 400, 0), aVca = gain(0), aDrv = gain(2.4), aOut = gain(0.18);
    aOsc.connect(aF1).connect(aF2).connect(aVca).connect(aDrv).connect(shaper(tanhCurve(1.6))).connect(filt("highpass", 95)).connect(aOut);
    const aSend = gain(0.22), aRoom = gain(0.15); // fed from the acid's mixer channel below, so they follow its fader
    aOsc.start();
    // shared sources
    const sr = ctx.sampleRate;
    const noiseBuf = ctx.createBuffer(1, sr * 3, sr); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    G = { kitBuffers: decodeKit(c), grit, gritWet, room, mix, master, an, kbus, kLp, kBoom, bass, bassDuck, rumIn, rumSh, rumDuck, music, buildHp, drums, topDuck, lofi, crush, synth, sCrushIn, sCrush,
          synLp, synDuck, fxDuck, revIn, revRet, dRet, dIn, dL, dR, fb, wowAmt, aOsc, aF1, aF2, aVca, noiseBuf, lastOpen: null,
          hatBuf: metal([205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6), 2, 0.08),      // metallic (Hypnotic, Detroit, Dub ...)
          hatBufN: metal([205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6), 2, 0.2),     // noisier (Warehouse, Hard)                 // the 808/909 six-square cluster
          rideBuf: metal([1170, 1385, 1605, 1880, 2210, 2655], 3.2, 0.15, [312, 437, 589, 731, 1013]) };   // ring-modulated, noisier
    // one channel per part, so the mixer faders are real gain stages
    const dest = { kick: kbus, rumble: bass, hats: drums, clap: lofi, perc: lofi, acid: synth, stab: sCrushIn };
    G.pg = {}; for (const l of LANES) { G.pg[l] = gain(partGain(l)); G.pg[l].connect(dest[l]); }
    aOut.connect(G.pg.acid); G.pg.acid.connect(aSend).connect(dIn); G.pg.acid.connect(aRoom).connect(room);
    applyKit(true); applyXY(true); setTempoFx(true); applyFx(true);
  }
  const partGain = (l) => (S.pv[l] / 0.8) ** 2; // 80% on the fader is unity gain
  function applyFx(now) { // master volume, pad-filter resonance, reverb and echo returns, part faders
    if (!G) return;
    const t = ctx.currentTime, set = (p, v) => (now ? (p.value = v) : p.setTargetAtTime(v, t, 0.05));
    set(G.master.gain, 0.8 * S.vol / 0.75); set(G.synLp.Q, 0.5 + S.res * 12);
    set(G.revRet.gain, 0.7 * S.rev / 0.4); set(G.dRet.gain, 0.6 * S.dly / 0.4);
    for (const l of LANES) set(G.pg[l].gain, partGain(l));
  }
  function softClip(k) { const c = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const u = (i / 1023.5 - 1) * 2; c[i] = Math.tanh(u * k) / k / 2; } return c; }
  function tanhCurve(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }
  const crushCache = {};
  function crushCurve(bits) { // amplitude quantiser (bit crusher); 16 = off
    if (bits >= 16) return null;
    if (crushCache[bits]) return crushCache[bits];
    const n = 32768, lv = 2 ** (bits - 1), c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.round(x * lv) / lv; }
    return (crushCache[bits] = c);
  }
  function panner(v) { if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = v; return p; } return ctx.createGain(); }
  // Reverb impulse: decorrelated noise per channel, exponential decay over `sec`, and a damping low-pass that closes from
  // `bright` to `dark` Hz over the tail (high frequencies die first, as in a real room). channels=1 keeps the rumble mono.
  function impulse(sec, channels, bright, dark) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(channels, len, sr), pre = Math.floor(sr * 0.012);
    for (let c = 0; c < channels; c++) {
      const d = b.getChannelData(c); let y = 0;
      // cheap on first Play: the decay and the closing low-pass advance by a constant ratio per sample (no exp/pow in the loop)
      const n = len - pre, dec = Math.exp(-6.9 / n), ratio = (dark / bright) ** (1 / n); let env = 1, fc = bright;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / n, a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
        y += a * ((Math.random() * 2 - 1) - y);
        d[i] = y * env * (1 + 0.6 * (1 - t));
        env *= dec; fc *= ratio;
      }
    }
    return b;
  }
  // Metallic cymbal source: square waves at inharmonic frequencies plus noise, rendered once into a buffer and quantised to
  // 6 bits like the 909's cymbal samples; every hit reads it from a random offset, so no two hits are identical. With `ring`,
  // the cluster is ring-modulated by a second one: many more sidebands, so it reads as a cymbal, not a chord.
  function metal(freqs, sec, noiseMix, ring) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const sq = (fs) => { const ph = fs.map(() => Math.random()); return () => { let s = 0; for (let k = 0; k < fs.length; k++) { ph[k] = (ph[k] + fs[k] / sr) % 1; s += ph[k] < 0.5 ? 1 : -1; } return s / fs.length; }; };
    const a = sq(freqs), r = ring ? sq(ring) : null;
    for (let i = 0; i < len; i++) { const v = (r ? a() * r() * 2 : a()) * (1 - noiseMix) + (Math.random() * 2 - 1) * noiseMix; d[i] = Math.round(v * 31) / 31; }
    return b;
  }
  // the style's kit settings that live in the graph
  function applyKit(now) {
    if (!G) return;
    const K = S.kit, t = ctx.currentTime, set = (p, v) => (now ? (p.value = v) : p.setTargetAtTime(v, t, 0.03));
    set(G.kLp.frequency, K.kLp); set(G.kBoom.frequency, K.kEnd); G.kBoom.gain.value = K.boom - 3; // 60-150 Hz sat about 2 dB over real tracks // 60-150 Hz sat about 2 dB over real tracks
    G.rumSh.curve = tanhCurve(K.rumDrive); G.crush.curve = crushCurve(K.crush); G.sCrush.curve = crushCurve(K.sCrush);
    G.grit.curve = tanhCurve(4); set(G.gritWet.gain, K.grit || 0); set(G.fb.gain, K.fb); set(G.wowAmt.gain, K.wow * 0.0016); set(G.mix.gain, 10 ** (K.trim / 20)); // even out loudness between styles
  }
  const holdAt = (p, t) => { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); };
  // sidechain: dip a gain to (1 - depth) right on the kick, hold, then recover
  const duck = (node, t, depth, hold, rel) => { const p = node.gain; holdAt(p, t); p.setTargetAtTime(1 - depth, t, 0.002); p.setTargetAtTime(1, t + hold, rel); };
  const src = (buf, t, dur, off = Math.random() * 0.4) => { const s = ctx.createBufferSource(); s.buffer = buf; s.start(t, off); s.stop(t + dur); return s; };
  const g0 = () => { const n = ctx.createGain(); n.gain.value = 0; return n; };
  const bq = (type, f, q = 0.707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; };
  let PART = null; // the mixer channel of the voice being played, so its effect sends follow its fader
  const send = (from, to, v) => { const g = ctx.createGain(); g.gain.value = v * (PART ? partGain(PART) : 1); from.connect(g).connect(to); };
  // Seeded variation (ADR-116): the same seed gives the same takes, velocities and pitch drift. A new seed gives another performance of the same pattern.
  let seedState = 1;
  const reseed = (n) => { seedState = (n >>> 0) || 1; };
  const rnd = () => { seedState = (seedState + 0x6D2B79F5) >>> 0; let x = seedState; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const human = (v) => v * (0.92 + rnd() * 0.16);
  const beat = () => 60 / S.bpm;
  const stepDur = () => beat() / 4;
  const evolve = () => Math.sin((2 * Math.PI * S.n) / 256); // one slow cycle every 16 bars

  // ------------------------------------------------------------------ voices
  let kickCurve = null;
  function kick(t, acc, feed) {
    const K = S.kit;
    kickCurve = kickCurve || tanhCurve(2.5);
    const o = osc("sine", K.kStart), vca = g0(), drv = ctx.createGain(), sh = ctx.createWaveShaper(), out = ctx.createGain();
    o.frequency.setValueAtTime(K.kStart + S.y * 40, t);
    o.frequency.setTargetAtTime(K.kEnd * 1.5, t, 0.004);      // the click-to-body drop
    o.frequency.setTargetAtTime(K.kEnd, t + 0.008, K.kBody * 0.6);    // the 909 knock: a slower sweep through 100-60 Hz
    o.frequency.setTargetAtTime(K.kEnd * 0.93, t + 0.16, 0.3); // and a slight sag in the tail
    const tau = 0.02 + S.shape.kick * 0.05, lv = acc ? 1 : 0.92;
    // energy at the front, as measured in real tracks: a punch that falls about 10 dB in ~25 ms, then a quieter body tail
    vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.0015);
    vca.gain.setValueAtTime(lv, t + 0.006); vca.gain.setTargetAtTime(lv * 0.42, t + 0.006, 0.015); vca.gain.setTargetAtTime(0, t + 0.04, tau);
    drv.gain.value = 0.35 + K.kDrive * 0.4 + S.y * 0.3; sh.curve = kickCurve; out.gain.value = 0.62 / (1 + Math.max(0, K.kDrive - 1.3) * 0.15);
    o.connect(vca).connect(drv).connect(sh).connect(out).connect(G.pg.kick); o.start(t); o.stop(t + 0.03 + tau * 7);
    // the click: a tiny high-passed noise burst so the kick reads on laptop speakers
    const n = src(G.noiseBuf, t, 0.02), nf = bq("highpass", 2200), ng = g0();
    ng.gain.setValueAtTime(S.vibe === "hardgroove" ? 0.21 : 0.32, t); ng.gain.setTargetAtTime(0, t + 0.0005, 0.0025);
    n.connect(nf).connect(ng).connect(G.pg.kick);
    if (feed) send(vca, G.rumIn, 1);
    // everything else makes room for the kick
    duck(G.bassDuck, t, 0.92, 0.02, beat() * 0.09);
    duck(G.rumDuck, t, 0.98, 0.05, beat() * 0.16);
    duck(G.synDuck, t, 0.25 + S.y * 0.2, 0.01, 0.07);
    duck(G.fxDuck, t, 0.55, 0.02, 0.1);
    duck(G.topDuck, t, 0.12, 0, 0.04);
  }
  function bassNote(t, acc, st) {
    const K = S.kit, f = A1 * 2 ** (BASS_NOTES[st] / 12), vca = g0(), sd = stepDur();
    if (K.bass === "muted") {
      // A short, damped string-like attack. Keep the low voice on the root,
      // with one approach note on the way back from the answering phrase.
      const turn = Math.floor(S.n / 16) % 4;
      const root = A1 * (st === 11 && turn % 2 ? 2 ** (3/12) : st === 14 && turn === 3 ? 0.75 : 1);
      const level = (acc ? 0.34 : st === 3 || st === 9 ? 0.15 : 0.235) * (0.78 + 0.36 * S.y);
      const length = sd * (acc ? 1.15 : 0.84) * (0.8 + 0.4 * S.shape.rumble);
      vca.gain.setValueAtTime(0, t);
      vca.gain.linearRampToValueAtTime(level, t + 0.005);
      vca.gain.setTargetAtTime(0, t + length * 0.26, length * 0.32);
      vca.gain.linearRampToValueAtTime(0, t + length + 0.025);
      vca.connect(G.pg.rumble);
      for (const [h, amt] of [[1,1], [2,0.36], [3,0.32], [5,0.09 + S.x * 0.22]]) {
        const o = osc("sine", root * h * 1.09), g = g0();
        o.frequency.setTargetAtTime(root * h, t, 0.006);
        g.gain.setValueAtTime(amt, t);
        if (h > 1) g.gain.setTargetAtTime(0, t + 0.006, h === 5 ? 0.014 : 0.046);
        o.connect(g).connect(vca); o.start(t); o.stop(t + length + 0.03);
      }
    } else if (K.bass === "sub") { // dub: a round sine sub that sustains a little
      const o = osc("sine", f), o2 = osc("triangle", f * 2), m = ctx.createGain(); m.gain.value = 0.18;
      o2.connect(m).connect(vca); o.connect(vca);
      const lv = (acc ? 0.38 : 0.3) * (0.8 + S.y * 0.3);
      vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.006); vca.gain.setTargetAtTime(0, t + sd * 0.6, 0.04);
      vca.connect(G.pg.rumble); for (const x of [o, o2]) { x.start(t); x.stop(t + sd * 2.5); }
    } else if (K.bass === "tok") { // off-beat "tok": a short pitched thump, driven
      const o = osc("sine", f * 2.5), sh = ctx.createWaveShaper(); sh.curve = tanhCurve(2 + K.kDrive);
      o.frequency.setTargetAtTime(f, t, 0.012);
      const lv = (acc ? 0.17 : 0.14) * (0.7 + S.y * 0.4);
      vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.002); vca.gain.setTargetAtTime(0, t + 0.01, 0.05);
      o.connect(vca).connect(sh).connect(G.pg.rumble); o.start(t); o.stop(t + 0.5);
    } else { // rolling bass: short saw notes with a fast filter pluck
      const o = osc("sawtooth", f), lp = bq("lowpass", 900, 4);
      const top = 260 + S.x * 700 + (acc ? 300 : 0);
      lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(130, t, 0.025);
      const lv = (acc ? 0.36 : 0.28) * (0.7 + S.y * 0.4);
      vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.002); vca.gain.setTargetAtTime(0, t + 0.004, sd * 0.2);
      o.connect(lp).connect(vca).connect(G.pg.rumble); o.start(t); o.stop(t + sd * 2.5);
    }
  }
  const GROOVE = [0.8, 0.6, 0.95, 0.65]; // hat velocity by 16th within the beat: on, e, AND, a (real tracks: nearly even 16ths)
  function hat(t, vel, open, pan = 0.18) {
    // two reads of the source from different offsets, spread left and right by the style's width (real tracks' hats are wide)
    const K = S.kit, env = g0(), wide = K.wide || 0, buf = K.hatNoise ? G.hatBufN : G.hatBuf;
    const open_ = S.shape.hats * (1 + 0.35 * evolve()); // the open hats breathe over 16 bars
    const tau = open ? 0.02 + open_ * 0.05 : 0.006 + S.shape.hats * 0.008, lv = (open ? 0.2 : 0.56) * vel * K.hatLv / (1 + wide * 0.4);
    for (const side of wide ? [-1, 1] : [0]) {
      const s = src(buf, t, open ? 1.1 : 0.2), hp = bq("highpass", open ? 4800 : 6200 - S.x * 900), pk = bq("peaking", 9500, 1.2); pk.gain.value = 4;
      s.connect(hp).connect(pk).connect(panner(Math.max(-1, Math.min(1, pan + side * 0.6 * wide)))).connect(env);
    }
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.001); env.gain.setTargetAtTime(0, t + 0.002, tau);
    env.connect(G.pg.hats); send(env, G.room, 0.35);
    if (G.lastOpen && G.lastOpen.until > t) { const p = G.lastOpen.env.gain; holdAt(p, t); p.setTargetAtTime(0, t, 0.006); } // choke
    if (open) G.lastOpen = { env, until: t + tau * 8 };
  }
  function ride(t, vel) {
    const s = src(G.rideBuf, t, 1.4, Math.random() * 0.8), hp = bq("highpass", 2600), bp = bq("peaking", 5200, 0.8), env = g0();
    bp.gain.value = 4; const lv = 0.28 * vel;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.0015); env.gain.setTargetAtTime(lv * 0.35, t + 0.003, 0.012);
    env.gain.setTargetAtTime(0, t + 0.03, 0.07);
    s.connect(hp).connect(bp).connect(env).connect(panner(-0.35)).connect(G.pg.hats); send(env, G.room, 0.2);
  }
  function crash(t, lvl = 1) {
    for (const [pan, off] of [[-0.55, 0.1], [0.55, 0.9]]) {
      const s = src(G.rideBuf, t, 2.2, off), n = src(G.noiseBuf, t, 2.2, off), hp = bq("highpass", 4200), env = g0(), mixG = ctx.createGain();
      mixG.gain.value = 0.5; n.connect(mixG);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.3 * lvl, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.5);
      s.connect(hp); mixG.connect(hp); hp.connect(env).connect(panner(pan)).connect(G.pg.hats);
      send(env, G.revIn, 0.25);
    }
  }
  function clap(t, vel, bursts = 4) { // four noise bursts about 10 ms apart, then a tail and a room; stereo by the style's width
    const wide = S.kit.wide || 0, env = g0(), lv = 1.5 * vel / (1 + wide * 0.4);
    for (const side of wide ? [-1, 1] : [0]) {
      const s = src(G.noiseBuf, t, 0.6, Math.random() * 2), bp = bq("bandpass", 1150 + side * 60, 1.6), hp = bq("highpass", 650);
      s.connect(bp).connect(hp).connect(panner(side * 0.7 * wide)).connect(env);
    }
    env.gain.setValueAtTime(0, t);
    for (let k = 0; k < bursts; k++) {
      const tk = t + k * 0.0105, last = k === bursts - 1;
      env.gain.setValueAtTime(lv * (last ? 1 : 0.8), tk);
      env.gain.setTargetAtTime(last ? 0 : lv * 0.12, tk + 0.0008, last ? 0.04 + S.shape.clap * 0.05 : 0.0032);
    }
    env.connect(G.pg.clap);
    send(env, G.revIn, 0.15 + S.shape.clap * 0.4); send(env, G.room, 0.7);
  }
  function snare(t, vel) { // 808/909-style: a pitched body and a band of noise
    const o = osc("triangle", 240), oe = g0(), s = src(G.noiseBuf, t, 0.5), bp = bq("bandpass", 2400, 0.7), hp = bq("highpass", 480), ne = g0();
    o.frequency.setTargetAtTime(185, t, 0.012);
    oe.gain.setValueAtTime(0, t); oe.gain.linearRampToValueAtTime(0.42 * vel, t + 0.001); oe.gain.setTargetAtTime(0, t + 0.004, 0.04);
    ne.gain.setValueAtTime(0, t); ne.gain.linearRampToValueAtTime(0.75 * vel, t + 0.001); ne.gain.setTargetAtTime(0, t + 0.004, 0.035 + S.shape.clap * 0.04);
    o.connect(oe).connect(G.pg.clap); s.connect(bp).connect(hp).connect(ne).connect(G.pg.clap); o.start(t); o.stop(t + 0.4);
    send(ne, G.revIn, 0.2 + S.shape.clap * 0.6);
  }
  function rim(t, vel) { // 909-style rim shot: two short tones, panned right
    const env = g0(), hp = bq("highpass", 320), out = panner(Math.random() < 0.5 ? 0.6 : -0.6);
    for (const f of [480, 1650]) { const o = osc("triangle", f); o.connect(hp); o.start(t); o.stop(t + 0.08); }
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.22 * vel, t + 0.0007); env.gain.setTargetAtTime(0, t + 0.001, 0.009);
    hp.connect(env).connect(out).connect(G.pg.perc);
    send(env, G.dIn, 0.15 + S.shape.perc * 0.7); send(env, G.room, 0.6);
  }
  function tom(t, vel, semis) { // tuned tom with a pitch drop, panned left
    const f = A2 * 2 ** (semis / 12), o = osc("sine", f * 1.6), env = g0(), out = panner(-0.3);
    o.frequency.setTargetAtTime(f, t, 0.02);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.26 * vel, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.07);
    o.connect(env).connect(bq("highpass", 90)).connect(out).connect(G.pg.perc); o.start(t); o.stop(t + 0.6); send(env, G.room, 0.3);
    send(env, G.dIn, 0.1 + S.shape.perc * 0.5);
  }
  // acid: drive the persistent voice; slide = glide with the gate held and the filter not re-triggered
  function acid(t, acc, st, slide, tieNext) {
    const f = A2 * 2 ** (ACID_NOTES[st] / 12), fr = G.aOsc.frequency;
    if (slide) fr.setTargetAtTime(f, t, 0.022); else fr.setValueAtTime(f, t);
    const base = 70 * 2 ** (S.x * 2.6 + S.shape.acid * 1.8 + evolve() * 0.9);
    const peak = Math.min(12000, base * (acc ? 8 : 4) * (0.7 + S.y * 0.5));
    if (!slide) {
      for (const F of [G.aF1, G.aF2]) { holdAt(F.frequency, t); F.frequency.setValueAtTime(peak, t); F.frequency.setTargetAtTime(base, t + 0.002, acc ? 0.06 : 0.1); }
      G.aF1.Q.setValueAtTime(8 + S.shape.acid * 8 + (acc ? 4 : 0), t);
      const v = G.aVca.gain; holdAt(v, t); v.setTargetAtTime(0, t, 0.0015); v.setTargetAtTime(acc ? 1 : 0.68, t + 0.003, 0.002);
    }
    if (!tieNext) G.aVca.gain.setTargetAtTime(0, t + stepDur() * 0.6, 0.01);
  }
  // the synth lane: one of four voices, chosen by the style
  function stab(t, acc, st) {
    const v = S.kit.synth;
    if (v === "chop") {
      const env = g0(), lp = bq("lowpass", 1900, 1.6);
      lp.frequency.setTargetAtTime(500, t, 0.025);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(acc ? 0.092 : 0.063, t + 0.002);
      env.gain.setTargetAtTime(0, t + 0.012, 0.024);
      for (const n of [3, 10, 14]) {
        const o = osc("sawtooth", A3 * 2 ** (n/12));
        o.connect(lp); o.start(t); o.stop(t + 0.22);
      }
      lp.connect(env).connect(G.pg.stab); send(env, G.dIn, S.shape.stab * 0.7); send(env, G.room, 0.17);
      return;
    }
    if (v === "cold") return coldNote(t, acc, st);
    if (v === "bell") return bellNote(t, acc, st);
    return chord(t, acc, v === "dub");
  }
  function chord(t, acc, dub) {
    // dub: A minor 7 in the middle register through a band-pass, a puff of noise for the echo to catch, crushed, mostly echo.
    // chord: a brighter minor stab through a low-pass sweep.
    const ev = evolve(), env = g0(), out = ctx.createGain(); out.gain.value = 1;
    const f = dub ? bq("bandpass", 300 * 2 ** (S.x * 1.8 + S.shape.stab * 0.3 + ev * 0.5), 1.1) : bq("lowpass", 1000, 5);
    if (!dub) { const top = 500 * 2 ** (S.x * 2.8 + S.shape.stab * 0.4 + ev * 0.6); f.frequency.setValueAtTime(top, t); f.frequency.setTargetAtTime(top * 0.3, t, 0.06); }
    const lv = (acc ? 1.25 : 1) * (dub ? 0.16 : 0.11);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.003); env.gain.setTargetAtTime(0, t + 0.02, dub ? 0.045 : 0.07);
    for (const n of dub ? [0, 3, 7, 10] : [0, 3, 7, 12]) for (const det of [-8, 8]) {
      const o = osc(det < 0 || !dub ? "sawtooth" : "square", A3 * 2 ** (n / 12)); o.detune.value = det; o.connect(panner(det < 0 ? -0.55 : 0.55)).connect(f); o.start(t); o.stop(t + 0.5);
    }
    if (dub) { const nz = src(G.noiseBuf, t, 0.1), ng = g0(); ng.gain.setValueAtTime(0.5, t); ng.gain.setTargetAtTime(0, t + 0.002, 0.015); nz.connect(ng).connect(f); }
    f.connect(bq("highpass", 200)).connect(env).connect(out).connect(G.pg.stab);
    send(env, G.dIn, dub ? 0.9 + S.shape.stab * 0.6 : 0.25 + S.shape.stab * 0.5); send(env, G.room, 0.6);
    send(env, G.revIn, dub ? 0.45 : 0.4);
  }
  function coldNote(t, acc, st) { // a cold, repeating mono figure: square through a resonant low-pass pluck
    const f = A3 * 2 ** (COLD_NOTES[st] / 12), o = osc("square", f), o2 = osc("sawtooth", f / 2), lp = bq("lowpass", 800, 7), env = g0();
    const top = 500 * 2 ** (S.x * 2 + S.shape.stab * 0.5 + evolve() * 0.6);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(top * 0.35, t, 0.04);
    const lv = (acc ? 0.17 : 0.13);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.06);
    const m = ctx.createGain(); m.gain.value = 0.5; o2.connect(m).connect(lp); o.connect(lp);
    lp.connect(bq("highpass", 160)).connect(env).connect(G.pg.stab); for (const x of [o, o2]) { x.start(t); x.stop(t + 0.4); }
    send(env, G.dIn, 0.3 + S.shape.stab * 0.5); send(env, G.revIn, 0.25); send(env, G.room, 0.4);
  }
  function bellNote(t, acc, st) { // FM bell: a sine modulated at an inharmonic ratio, the brightness fading faster than the tone
    const f = A4 * 2 ** (BELL_NOTES[st] / 12), car = osc("sine", f), mod = osc("sine", f * 3.5), idx = ctx.createGain(), env = g0();
    const bright = 1 + S.x * 3;
    idx.gain.setValueAtTime(f * bright, t); idx.gain.setTargetAtTime(f * 0.15, t, 0.08);
    mod.connect(idx).connect(car.frequency);
    const lv = acc ? 0.045 : 0.035;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.16 + S.shape.stab * 0.2);
    car.connect(env).connect(G.pg.stab); for (const x of [car, mod]) { x.start(t); x.stop(t + 1.5); }
    send(env, G.dIn, 0.25 + S.shape.stab * 0.5); send(env, G.revIn, 0.35); send(env, G.room, 0.4);
  }
  function riser(t, dur) { // the build: a noise sweep and a rising tone (shape per style, see DROPS)
    const D = DR().riser, n = ctx.createBufferSource(); n.buffer = G.noiseBuf; n.loop = true;
    const bp = bq("bandpass", 400, 1.8), env = g0();
    bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(D.n * 1.4, t + dur); env.gain.setTargetAtTime(0, t + dur, 0.01);
    n.connect(bp).connect(env).connect(G.mix); send(env, G.revIn, 0.3);
    n.start(t); n.stop(t + dur + 0.1);
    const lp = bq("lowpass", 500, 2), te = g0();
    lp.frequency.setValueAtTime(500, t); lp.frequency.exponentialRampToValueAtTime(5200, t + dur);
    te.gain.setValueAtTime(0.0001, t); te.gain.exponentialRampToValueAtTime(D.t, t + dur * 0.97); te.gain.setTargetAtTime(0, t + dur, 0.01);
    for (const det of [-9, 9]) {
      const o = osc(D.w, D.f[0]); o.detune.value = det;
      o.frequency.setValueAtTime(D.f[0], t); o.frequency.exponentialRampToValueAtTime(D.f[1], t + dur);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
    }
    lp.connect(te).connect(G.mix); send(te, G.revIn, 0.25);
  }
  function subDrop(t) { // the impact: a sub sweep, and a low noise boom into the reverb (length and weight per style)
    const H = DR().hit, o = osc("sine", H.f[0]), env = g0();
    o.frequency.setValueAtTime(H.f[0], t); o.frequency.exponentialRampToValueAtTime(H.f[1], t + H.len);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(H.lv, t + 0.004); env.gain.setTargetAtTime(0, t + 0.1, H.len * 0.38);
    o.connect(env).connect(G.kbus); o.start(t); o.stop(t + H.len * 2.5 + 0.3);
    const nb = ctx.createBufferSource(); nb.buffer = G.noiseBuf; const nl = bq("lowpass", 700, 0.8), ne = g0();
    nl.frequency.setValueAtTime(900, t); nl.frequency.exponentialRampToValueAtTime(90, t + 1.2);
    ne.gain.setValueAtTime(0, t); ne.gain.linearRampToValueAtTime(H.boom, t + 0.003); ne.gain.setTargetAtTime(0, t + 0.04, 0.3);
    nb.connect(nl).connect(ne).connect(G.mix); send(ne, G.revIn, 0.55); nb.start(t); nb.stop(t + 1.8);
  }

  // ------------------------------------------------------------------ the sequencer
  // each voice plays on its part's channel: tag it so send() scales its reverb/echo/room sends by that fader
  const onPart = (l, fn) => (...a) => { const prev = PART; PART = l; try { return fn(...a); } finally { PART = prev; } };
  kick = onPart("kick", kick); bassNote = onPart("rumble", bassNote); hat = onPart("hats", hat); ride = onPart("hats", ride); crash = onPart("hats", crash);
  clap = onPart("clap", clap); snare = onPart("clap", snare); rim = onPart("perc", rim); tom = onPart("perc", tom); stab = onPart("stab", stab);
  function sample(t, lane, name, velocity, rate, pan) {
    const buffer = G.kitBuffers[name];
    if (!buffer) { // keep the sequencer playable if the separate kit script fails to load
      if (lane === "perc") rim(t, velocity);
      else if (lane === "clap") clap(t, velocity * 0.45);
      else hat(t, velocity, false, pan);
      return;
    }
    const source = ctx.createBufferSource(), level = g0();
    source.buffer = buffer;
    source.playbackRate.value = rate * (0.992 + rnd() * 0.016);
    level.gain.value = human(velocity);
    source.connect(level).connect(panner(pan)).connect(G.pg[lane]);
    const fader = partGain(lane);
    send(level, G.room, fader * (lane === "hats" ? 0.065 : 0.14));
    if (lane === "clap") send(level, G.revIn, fader * S.shape.clap * 0.68);
    if (lane === "perc") send(level, G.dIn, fader * S.shape.perc * 0.46);
    source.start(t);
  }

  // ADR-116. At 137 BPM the 56% position trails the grid by 13.1 ms.
  // Hands lead the ghost hats a little. Both offsets vanish in the straight comparison.
  function feelTimes(st, t, offset, selective) {
    if (!selective) return { base: t + offset, hat: t + offset, perc: t + offset };
    return { base: t, hat: t + offset, perc: t + offset * 0.72 };
  }
  // The downbeat stays open. A low tumbao answers a dry slap, then the
  // second half of each bar changes the answer. Edits still own all 16 gates.
  const HANDS = ["palm","palm","bongo","low", "slap","high","palm","slap",
                 "palm","bongo","open","palm", "slap","high","bongo","open"];
  const TOUCH = [0.18,0.14,0.21,0.235, 0.24,0.205,0.13,0.35,
                 0.14,0.205,0.205,0.145, 0.25,0.202,0.195,0.195];
  const POSITION = { low:-0.12, open:0.13, high:0.28, palm:-0.15, bongo:-0.34, slap:0.18 };
  function handPattern(t, st, bar, accent, fill) {
    const answer = bar % 2, turn = bar % 4 === 3;
    if ((st === 9 && answer) || (st === 11 && !answer)) return;
    let drum = HANDS[st], vel = TOUCH[st] * (accent ? 1.32 : 1);
    if (st === 5 && answer) drum = "bongo";
    if (st === 9 && answer) { drum = "palm"; vel *= 0.66; }
    if (st === 11 && answer) { drum = "slap"; vel *= 1.65; }
    if (st === 13 && turn) drum = "open";
    if (st === 15) {
      drum = fill ? "low" : turn ? "slap" : answer ? "bongo" : "open";
      vel *= fill ? 1.5 : turn ? 1.4 : answer ? 0.78 : 1;
    }
    const take = drum === "bongo" && st !== 9 ? 3 : 1 + ((bar + (st >> 1) + (bar >> 1)) % 2);
    const rate = drum === "palm" ? 1.38 : drum === "bongo" ? 1.13 : drum === "slap" ? 0.94 : 1;
    sample(t, "perc", drum + take, vel, rate, POSITION[drum]);
    if (st === 7 && bar % 4 === 2) sample(t + 0.014, "perc", "wood", 0.115, 0.89, -0.4);
    if (st === 13 && turn) sample(t + stepDur() * 0.49, "perc", "bongo3", 0.145, 1.19, -0.34);
    if (st === 15 && fill) sample(t + stepDur() * 0.45, "perc", bar % 16 === 7 ? "high1" : "slap2", 0.19, 1.04, 0.22);
  }
  function tops(t, st, bar, open) {
    const index = st % 4, take = 1 + ((st + bar) % 3);
    const level = [0.075,0.135,0.155,0.105][index] * (take === 2 ? 0.71 : 1);
    sample(t, "hats", "shaker" + take, level, 0.94 + S.shape.hats * 0.23, index % 2 ? 0.32 : -0.23);
    if (open) {
      sample(t, "hats", "tamb" + (1 + ((bar + (st >> 2)) % 2)), 0.155, 1, -0.28);
      hat(t, human(0.85), true, 0.13);
    }
  }
  function handClap(t, vel, bar, st) {
    const flip = (bar + (st >> 2)) % 2;
    sample(t, "clap", flip ? "clap1" : "clap2", vel, 0.89, -0.15);
    sample(t + 0.011, "clap", flip ? "clap2" : "clap1", vel * 0.67, 1.01, 0.22);
  }
  function scheduleStep(st, times) {
    const t = times.base, hg = S.vibe === "hardgroove";
    const p = S.pat, at = (l) => p[l][st];
    const build = S.phase === "build", drop = S.phase === "drop", k = S.phaseStep;
    const bar = Math.floor(S.n / 16);
    const on = (l) => S.on.has(l) || (drop && ["kick", "rumble", "hats", "clap", "perc"].includes(l));
    const D = DR();
    const late = build && k >= D.late;       // the kick and the low end leave the build (step per style)
    const gap = build && k >= BUILD - D.gap; // the last steps before the drop are silent
    if (gap) return;
    const fill8 = !build && bar % 8 === 7 && st >= 13;   // tom fill into every 8-bar phrase
    const breath = !hg && !build && bar % 16 === 15 && st === 12; // the kick drops for one beat before each 16-bar turn
    // kick
    if (on("kick") && at("kick") && !late && !breath) kick(t, at("kick") === 2, on("rumble") && !build);
    // low end
    if (on("rumble") && at("rumble") && !build) bassNote(t, at("rumble") === 2, st);
    // hats, ride and crash
    const y = drop ? Math.max(S.y, 0.75) : S.y;
    if (on("hats")) {
      const v = at("hats");
      if (hg && v) tops(times.hat, st, bar, v === 2 && st === 14 && bar % 2 === 1);
      else if (v) hat(times.hat, human(v === 2 ? 0.9 : GROOVE[st % 4]), v === 2, v === 2 ? -0.15 : 0.3 - Math.random() * 0.6);
      else if (!hg && !late && ((st % 2 === 1 && y > 0.45) || (st % 2 === 0 && y > 0.3))) hat(t, human(GROOVE[st % 4] * 0.7), false, st % 4 === 1 ? -0.45 : 0.45);
      if ((!hg || v) && !build && y > 0.72 && st % 2 === 0) ride(t, human(st % 4 === 2 ? 1 : 0.55));
      if (st === 0 && ((drop && k === 0) || (!hg && !build && bar % 16 === 0 && bar > 0 && y > 0.55))) crash(t, drop && k === 0 ? D.hit.crash : 0.8);
    }
    // clap/snare, or the build's roll: quarters, eighths, sixteenths, then thirty-seconds
    if (build) {
      const every = k < 16 ? 4 : k < 32 ? 2 : 1, vel = 0.22 + 0.7 * (k / BUILD);
      const roll = (time, v) => hg ? handClap(time, v * S.kit.clapLv, bar, st) : clap(time, v, k < 32 ? 4 : 2);
      if (D.roll === "claps") { if (k % every === 0) roll(t, vel); if (k >= 48) roll(t + stepDur() / 2, vel * 0.9); }
      else if (D.roll === "kick") { if (k >= 32 && k % every === 0) kick(t, k >= 56, false); if (k >= 56) roll(t, vel * 0.8); }
      else if (D.roll === "tom") { if (k >= 32 && k % (k < 48 ? 2 : 1) === 0) tom(t, human(0.5 + 0.5 * (k / BUILD)), Math.min(16, Math.floor((k - 32) / 2))); }
    } else if (on("clap") && at("clap")) {
      const vel = human(at("clap") === 2 ? 1 : 0.85) * S.kit.clapLv;
      if (hg) handClap(t, vel, bar, st);
      else if (S.kit.clap === "snare") { snare(t, vel); clap(t, vel * 0.3); } else clap(t, vel);
    }
    // perc
    if (on("perc") && !late) {
      if (hg) {
        if (at("perc")) handPattern(times.perc, st, bar, at("perc") === 2, fill8);
      } else if (fill8) tom(t, human(0.95), [12, 7, 0][st - 13]); // descending fill
      else if (at("perc") === 2) tom(t, human(0.85), TOM_NOTES[st]); else if (at("perc")) rim(t, human(st % 4 === 2 ? 1 : 0.75));
    }
    // acid and the synth lane
    if (on("acid") && at("acid") && !(build && k >= 48)) {
      const nx = (st + 1) % 16, slide = !!ACID_SLIDE[st] && !!p.acid[(st + 15) % 16];
      acid(t, at("acid") === 2, st, slide, !!ACID_SLIDE[nx] && !!p.acid[nx]);
    }
    if (on("stab") && at("stab") && !late) stab(t, at("stab") === 2, st);
  }
  let nextT = 0, timer = 0; const queue = [];
  function advance() { // schedule one 16th at nextT, then move the clock and the phase on
    const st = S.step, sd = stepDur(), swingOff = st % 2 === 1 ? (S.swing - 0.5) * 2 * sd : 0;
    if (S.phase === "build" && S.phaseStep === 0) {
      dropAlt = Math.random() < 0.5; const gapN = DR().gap;
      riser(nextT, sd * (BUILD - gapN));
      G.buildHp.frequency.cancelScheduledValues(nextT); G.buildHp.frequency.setValueAtTime(20, nextT);
      G.buildHp.frequency.exponentialRampToValueAtTime(650, nextT + sd * (BUILD - gapN));
      G.rumIn.gain.setTargetAtTime(0, nextT, 0.2);
    }
    if (S.phase === "drop" && S.phaseStep === 0) {
      G.buildHp.frequency.cancelScheduledValues(nextT); G.buildHp.frequency.setValueAtTime(20, nextT);
      subDrop(nextT); rumbleLevel(nextT, true);
    }
    const times = feelTimes(st, nextT, swingOff, S.vibe === "hardgroove");
    scheduleStep(st, times);
    if (!offline) queue.push({ st, t: times.base });
    nextT += sd; S.step = (st + 1) % 16; S.n++;
    if (S.phase !== "loop") {
      S.phaseStep++;
      const next = S.phase === "build" && S.phaseStep >= BUILD ? "drop" : S.phase === "drop" && S.phaseStep >= DROP ? "loop" : null;
      if (next) {
        S.phase = next; S.phaseStep = 0;
        if (next === "loop") rumbleLevel(nextT);
        if (!offline) setTimeout(render, Math.max(0, (nextT - ctx.currentTime) * 1000));
      }
    }
  }
  // Tick from a Worker: main-thread timers are delayed by painting / throttled in background tabs, which starved the old 120 ms look-ahead.
  let tickWorker = null;
  function tick() {
    if (nextT < ctx.currentTime - 0.05) nextT = ctx.currentTime + 0.05; // fell behind: resync instead of bursting past steps
    while (nextT < ctx.currentTime + 0.3) advance();
  }
  function startTicker() {
    try {
      tickWorker = new Worker("/tick-worker.js"); tickWorker.onmessage = tick; tickWorker.postMessage(25);
      tickWorker.onerror = () => { if (tickWorker) { tickWorker.terminate(); tickWorker = null; timer = setInterval(tick, 25); } };
    } catch (_) { timer = setInterval(tick, 25); }
  }
  function stopTicker() { if (tickWorker) { tickWorker.terminate(); tickWorker = null; } clearInterval(timer); }
  async function start() {
    if (!ctx) { await loadKit(); build(new AC({ latencyHint: "playback" })); }
    if (ctx.state === "suspended") await ctx.resume();
    S.playing = true; S.step = 0; S.n = 0; reseed(S.seed); nextT = ctx.currentTime + 0.06; rumbleLevel(); setTempoFx();
    startTicker(); tick(); render();
  }
  function stop() {
    S.playing = false; stopTicker(); queue.length = 0; S.phase = "loop"; S.phaseStep = 0;
    if (G) {
      const now = ctx.currentTime;
      G.buildHp.frequency.cancelScheduledValues(now); G.buildHp.frequency.setValueAtTime(20, now);
      holdAt(G.aVca.gain, now); G.aVca.gain.setTargetAtTime(0, now, 0.01);
      rumbleLevel(); applyXY(true);
    }
    render();
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.playing) stop(); });
  function rumbleLevel(t, fast) {
    if (!G) return;
    const lv = S.on.has("rumble") || S.phase === "drop" ? (0.35 + S.shape.rumble * 0.75) * S.kit.rum * partGain("rumble") : 0;
    G.rumIn.gain.setTargetAtTime(lv, t ?? ctx.currentTime, fast ? 0.005 : 0.05);
  }
  function setTempoFx(now) { // delay follows the tempo: a dotted eighth
    if (!G) return;
    const d = stepDur() * 3;
    for (const n of [G.dL, G.dR]) { if (now) n.delayTime.value = d; else n.delayTime.setTargetAtTime(d, ctx.currentTime, 0.05); }
  }

  // ------------------------------------------------------------------ the light pad (XY)
  function applyXY(now) {
    const pad = $("#jam-pad");
    pad.style.setProperty("--px", `${(S.x * 100).toFixed(1)}%`); pad.style.setProperty("--py", `${((1 - S.y) * 100).toFixed(1)}%`);
    pad.setAttribute("aria-valuenow", String(Math.round(S.x * 100)));
    pad.setAttribute("aria-valuetext", `${Math.round(S.x * 100)}% bright, ${Math.round(S.y * 100)}% driving`);
    $(".r-f").textContent = `${Math.round(S.x * 100)}%`; $(".r-d").textContent = `${Math.round(S.y * 100)}%`;
    if (!G) return;
    const f = 450 * 2 ** (S.x * 5.2), rv = 0.3 + (1 - S.y) * 0.45; // synth low-pass 450 Hz to 16 kHz; less reverb when driving
    if (now) { G.synLp.frequency.value = f; G.revIn.gain.value = rv; }
    else { G.synLp.frequency.setTargetAtTime(f, ctx.currentTime, 0.04); G.revIn.gain.setTargetAtTime(rv, ctx.currentTime, 0.1); }
  }
  const pad = $("#jam-pad");
  const fromEvent = (e) => { const r = pad.getBoundingClientRect(); S.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); S.y = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)); applyXY(); };
  pad.addEventListener("pointerdown", (e) => { pad.setPointerCapture(e.pointerId); pad.classList.add("grab"); fromEvent(e); if (!S.playing) start(); });
  pad.addEventListener("pointermove", (e) => { if (pad.hasPointerCapture(e.pointerId)) fromEvent(e); });
  pad.addEventListener("pointerup", () => pad.classList.remove("grab"));
  pad.addEventListener("keydown", (e) => {
    const d = e.shiftKey ? 0.1 : 0.03, k = e.key;
    if (k === "ArrowLeft") S.x -= d; else if (k === "ArrowRight") S.x += d; else if (k === "ArrowUp") S.y += d; else if (k === "ArrowDown") S.y -= d; else return;
    e.preventDefault(); S.x = Math.min(1, Math.max(0, S.x)); S.y = Math.min(1, Math.max(0, S.y)); applyXY();
  });

  // ------------------------------------------------------------------ vibes, parts, transport
  function setVibe(k) {
    const v = VIBES[k]; S.vibe = k; S.bpm = v.bpm; S.x = v.x; S.y = v.y; S.swing = v.swing; S.kit = v.kit; S.on = new Set(v.on);
    Object.assign(S.shape, v.sh);
    for (const l of LANES) S.pat[l] = P(v.p[l].slice(0, 16));
    applyKit(); applyXY(); rumbleLevel(); setTempoFx(); render(); drawGrid();
  }
  $$(".vibe").forEach((b) => b.addEventListener("click", () => { setVibe(b.dataset.vibe); if (!S.playing) start(); }));
  const togglePart = (l) => { S.on.has(l) ? S.on.delete(l) : S.on.add(l); rumbleLevel(); render(); drawGrid(); };
  $$(".part").forEach((b) => b.addEventListener("click", () => togglePart(b.dataset.part)));
  $("#jam-play").addEventListener("click", () => (S.playing ? stop() : start()));
  const tempo = (d) => { S.bpm = Math.min(150, Math.max(110, S.bpm + d)); setTempoFx(); render(); };
  $(".jt-dn").addEventListener("click", () => tempo(-1)); $(".jt-up").addEventListener("click", () => tempo(1));
  $$("[data-feel]").forEach(b => b.addEventListener("click", () => {
    S.swing = Number(b.dataset.feel) / 100;
    drawGrid();
  }));
  $(".j-swing").addEventListener("input", (e) => { S.swing = e.target.value / 100; drawGrid(); });
  $(".j-key").addEventListener("change", (e) => { setKey(e.target.value); drawGrid(); });
  $(".j-vol").addEventListener("input", (e) => { S.vol = e.target.value / 100; applyFx(); });
  $(".fx-res").addEventListener("input", (e) => { S.res = e.target.value / 100; applyFx(); });
  $(".fx-rev").addEventListener("input", (e) => { S.rev = e.target.value / 100; applyFx(); });
  $(".fx-dly").addEventListener("input", (e) => { S.dly = e.target.value / 100; applyFx(); });
  $$(".pvol input").forEach((r) => r.addEventListener("input", () => { S.pv[r.dataset.part] = r.value / 100; applyFx(); if (r.dataset.part === "rumble") rumbleLevel(); }));
  $("#jam-drop").addEventListener("click", async () => {
    if (!S.playing) await start();
    if (S.phase !== "loop") return;
    S.phase = "build"; S.phaseStep = 0; render();
  });
  $$(".jv").forEach((b) => b.addEventListener("click", () => {
    const grid = b.dataset.view === "grid";
    $$(".jv").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $(".jam-simple").hidden = grid; $("#jam-grid").hidden = !grid; box.dataset.view = b.dataset.view;
  }));

  // ------------------------------------------------------------------ step grid (pro view)
  const names = Object.fromEntries($$(".part").map((b) => [b.dataset.part, b.querySelector("b").textContent]));
  const NOTE = ["A", "A♯", "B", "C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯"];
  let swingIn = null, swingOut = null;
  function buildGrid() {
    const g = $("#jam-grid");
    const head = document.createElement("div"); head.className = "g-head";
    head.innerHTML = `<span></span><div class="g-nums">${Array.from({ length: 16 }, (_, i) => `<span>${i + 1}</span>`).join("")}</div><span></span>`;
    g.append(head);
    LANES.forEach((l, li) => {
      const row = document.createElement("div"); row.className = "g-lane"; row.dataset.lane = l;
      const nm = document.createElement("button"); nm.type = "button"; nm.className = "g-name"; nm.dataset.part = l; nm.innerHTML = `<i aria-hidden="true"></i>${names[l]}`;
      nm.addEventListener("click", () => togglePart(l));
      const cells = document.createElement("div"); cells.className = "g-cells";
      for (let i = 0; i < 16; i++) {
        const c = document.createElement("button"); c.type = "button"; c.className = "g-cell"; c.dataset.i = String(i);
        c.setAttribute("aria-label", `${names[l]}, ${W.step} ${i + 1}`);
        c.addEventListener("click", (e) => { const v = S.pat[l][i]; S.pat[l][i] = e.shiftKey ? (v === 2 ? 1 : 2) : v ? 0 : 1; if (S.pat[l][i]) S.on.add(l); rumbleLevel(); render(); drawGrid(); });
        cells.append(c);
      }
      const kn = document.createElement("label"); kn.className = "g-knob";
      kn.innerHTML = `<input type="range" min="0" max="100" value="${Math.round(S.shape[l] * 100)}" aria-label="${names[l]}: ${W.shape[li]}"><small>${W.shape[li]}</small>`;
      kn.querySelector("input").addEventListener("input", (e) => { S.shape[l] = e.target.value / 100; if (l === "rumble") rumbleLevel(); });
      row.append(nm, cells, kn); g.append(row);
    });
    const bar = document.createElement("div"); bar.className = "g-bar";
    bar.innerHTML = `<button type="button" class="g-btn" data-act="mutate">${W.mutate} ↻</button><button type="button" class="g-btn" data-act="clear">${W.clear}</button><p class="g-hint">${W.hint}</p>`;
    swingIn = $(".j-swing"); swingOut = $(".r-swing");
    bar.querySelector('[data-act="mutate"]').addEventListener("click", () => {
      for (const l of ["hats", "perc", "acid", "rumble"]) for (let k = 0; k < 3; k++) { const i = (Math.random() * 16) | 0; if (l === "rumble" && i % 4 === 0) continue; S.pat[l][i] = S.pat[l][i] ? 0 : Math.random() < 0.3 ? 2 : 1; }
      drawGrid();
    });
    bar.querySelector('[data-act="clear"]').addEventListener("click", () => { for (const l of LANES) if (l !== "kick") S.pat[l].fill(0); drawGrid(); });
    g.append(bar);
  }
  function drawGrid() {
    for (const row of $$(".g-lane")) {
      const l = row.dataset.lane; row.classList.toggle("muted", !S.on.has(l));
      row.querySelector(".g-name").setAttribute("aria-pressed", String(S.on.has(l)));
      row.querySelector(".g-knob input").value = String(Math.round(S.shape[l] * 100));
      row.querySelectorAll(".g-cell").forEach((c, i) => {
        const v = S.pat[l][i]; c.classList.toggle("on", v > 0); c.classList.toggle("ac", v === 2); c.setAttribute("aria-pressed", String(v > 0));
        const mono = { cold: COLD_NOTES, bell: BELL_NOTES }[S.kit.synth];
        const nm = (x) => NOTE[(((x + KEY_SEMI) % 12) + 12) % 12];
        c.textContent = !v ? "" : l === "acid" ? nm(ACID_NOTES[i]) : l === "stab" && mono ? nm(mono[i]) : "";
      });
    }
    $(".j-feel").hidden = S.vibe !== "hardgroove";
    $$("[data-feel]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.feel) === Math.round(S.swing * 100))));
    if (swingIn) { swingIn.value = String(Math.round(S.swing * 100)); swingOut.textContent = `${Math.round(S.swing * 100)}%`; }
  }

  // ------------------------------------------------------------------ render: buttons, readouts, step lights, live spectrum on the pad
  const stepsEl = $("#jam-steps");
  stepsEl.innerHTML = "<span></span>".repeat(16);
  const stepLights = Array.from(stepsEl.children);
  function render() {
    $$(".vibe").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vibe === S.vibe)));
    $$(".part").forEach((b) => b.setAttribute("aria-pressed", String(S.on.has(b.dataset.part))));
    const pb = $("#jam-play"); pb.setAttribute("aria-pressed", String(S.playing)); pb.setAttribute("aria-label", S.playing ? W.stop : W.play);
    $(".r-bpm").textContent = String(S.bpm);
    box.dataset.phase = S.phase; box.classList.toggle("playing", S.playing);
    stepLights.forEach((s, i) => s.classList.toggle("k", !!S.pat.kick?.[i]));
  }
  const cv = $(".pad-viz"), c2 = cv.getContext("2d"); let fft = null, lastSt = -1;
  let onScreen = false; new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); }).observe(box); // no layout read per frame (ADR-109)
  new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); loadKit(); } }, { rootMargin: "900px 0px" }).observe(box);
  let partEls = null, cellEls = null, cvDirty = true;
  if (window.ResizeObserver) new ResizeObserver(() => { cvDirty = true; }).observe(cv); else addEventListener("resize", () => { cvDirty = true; });
  function frame() {
    requestAnimationFrame(frame);
    if (!onScreen) return;
    if (cvDirty) { // size is read only when the canvas was resized, not on every frame
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); cvDirty = false;
      if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    }
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = cv.width, h = cv.height; c2.clearRect(0, 0, w, h);
    if (S.playing && ctx) {
      while (queue.length && queue[0].t <= ctx.currentTime) {
        const q = queue.shift();
        if (q.st !== lastSt) {
          stepLights.forEach((s, i) => s.classList.toggle("now", i === q.st)); lastSt = q.st;
          partEls = partEls || $$(".part"); cellEls = cellEls || $$(".g-cells");
          partEls.forEach((b) => { const l = b.dataset.part; if (S.on.has(l) && S.pat[l][q.st]) { b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit"); } });
          cellEls.forEach((cells) => { cells.children[q.st]?.classList.add("play"); cells.children[(q.st + 15) % 16]?.classList.remove("play"); });
          if (q.st % 4 === 0) { pad.classList.remove("kick"); void pad.offsetWidth; pad.classList.add("kick"); }
        }
      }
      fft = fft || new Uint8Array(G.an.frequencyBinCount); G.an.getByteFrequencyData(fft);
      // log-spaced spectrum bars, mirrored from the bottom, tinted from blue (lows) to amber (highs)
      const n = 72; c2.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) {
        const lo = Math.floor(2 * 2 ** ((i / n) * 9.3)), hi = Math.max(lo + 1, Math.floor(2 * 2 ** (((i + 1) / n) * 9.3)));
        let v = 0; for (let k = lo; k < hi && k < fft.length; k++) v = Math.max(v, fft[k]);
        const a = v / 255, bh = a * a * h * 0.85, x = (i / n) * w, bw = w / n - 2 * dpr;
        const t = i / n, col = `rgba(${Math.round(158 + 97 * t)},${Math.round(190 + 13 * t)},${Math.round(255 - 135 * t)},${0.18 + a * 0.5})`;
        c2.fillStyle = col; c2.fillRect(x, h - bh, bw, bh);
      }
      c2.globalCompositeOperation = "source-over";
    }
  }

  // ------------------------------------------------------------------ test hook (?jamdebug): render offline and measure
  // tools/jam_render.js uses this to write WAV files and level/spectrum numbers. It renders the same scheduler and voices
  // into an OfflineAudioContext, so what is measured is what plays.
  if (location.search.includes("jamdebug")) {
    async function renderOffline(vibe, bars, withDrop, only) {
      if (S.playing) stop();
      await loadKit();
      const keep = { ctx, G };
      setVibe(vibe); if (only) S.on = new Set(only);
      const sr = 44100, steps = bars * 16 + (withDrop ? BUILD + DROP : 0);
      const off = new OfflineAudioContext(2, Math.ceil((steps * stepDur() + 2.5) * sr), sr);
      offline = true; build(off); kickCurve = null;
      S.step = 0; S.n = 0; reseed(S.seed); S.phase = "loop"; S.phaseStep = 0; nextT = 0.05; rumbleLevel(0, true);
      for (let i = 0; i < steps; i++) { if (withDrop && i === bars * 16) { S.phase = "build"; S.phaseStep = 0; } advance(); }
      const buf = await off.startRendering();
      offline = false; ctx = keep.ctx; G = keep.G; kickCurve = null; S.phase = "loop"; S.phaseStep = 0; render();
      return buf;
    }
    async function band(buf, lo, hi, side) {
      const off = new OfflineAudioContext(1, buf.length, buf.sampleRate), mono = off.createBuffer(1, buf.length, buf.sampleRate);
      const L = buf.getChannelData(0), R = buf.getChannelData(1), m = mono.getChannelData(0);
      for (let i = 0; i < m.length; i++) m[i] = side ? (L[i] - R[i]) / 2 : (L[i] + R[i]) / 2;
      const s = off.createBufferSource(); s.buffer = mono; let node = s;
      for (let k = 0; k < 2; k++) {
        if (lo) { const f = off.createBiquadFilter(); f.type = "highpass"; f.frequency.value = lo; node = node.connect(f); }
        if (hi) { const f = off.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = hi; node = node.connect(f); }
      }
      node.connect(off.destination); s.start();
      const d = (await off.startRendering()).getChannelData(0); let e = 0; for (let i = 0; i < d.length; i++) e += d[i] * d[i];
      return 10 * Math.log10(e / d.length + 1e-12);
    }
    async function measure(buf) {
      const L = buf.getChannelData(0), R = buf.getChannelData(1); let pk = 0, e = 0, clip = 0;
      for (let i = 0; i < L.length; i++) { for (const v of [L[i], R[i]]) { const a = Math.abs(v); if (a > pk) pk = a; if (a >= 0.999) clip++; e += v * v; } }
      const db = (x) => Math.round(x * 10) / 10;
      const bands = {};
      for (const [k, lo, hi] of [["sub 30-60", 30, 60], ["low 60-150", 60, 150], ["lowmid 150-500", 150, 500], ["mid 500-2k", 500, 2000], ["himid 2k-6k", 2000, 6000], ["high 6k-16k", 6000, 16000]])
        bands[k] = db(await band(buf, lo, hi));
      return { seconds: db(buf.length / buf.sampleRate), peak: Math.round(pk * 1000) / 1000, peakDb: db(20 * Math.log10(pk)), rmsDb: db(10 * Math.log10(e / (2 * L.length))),
               clippedSamples: clip, bands, sideBelow150Db: db(await band(buf, 0, 150, true)), monoBelow150Db: db(await band(buf, 0, 150, false)) };
    }
    function wav(buf) {
      const n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1), b = new DataView(new ArrayBuffer(44 + n * 4));
      const w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
      w(0, "RIFF"); b.setUint32(4, 36 + n * 4, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true);
      b.setUint32(24, buf.sampleRate, true); b.setUint32(28, buf.sampleRate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, n * 4, true);
      for (let i = 0; i < n; i++) { b.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); b.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
      const u = new Uint8Array(b.buffer); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(s);
    }
    window.__jam = { S, setVibe, G: () => G, render: async (vibe, bars, withDrop, only) => { const b = await renderOffline(vibe, bars, withDrop, only); return { metrics: await measure(b), wav: wav(b) }; } };
  }
  setVibe("warehouse"); buildGrid(); drawGrid(); render(); requestAnimationFrame(frame);
})();
