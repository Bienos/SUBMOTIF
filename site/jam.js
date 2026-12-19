// SUBMOTIF landing page: the techno sketch (ADR-084; sound redesign ADR-085). A small groovebox in Web Audio. Every sound is
// synthesised live (no samples, no network) and scheduled ahead on the audio clock. Simple view: vibe, XY "light" pad, part
// toggles, Drop. Step-grid view: the same pattern as seven lanes of 16 steps. A browser sketch, not SUBMOTIF's audio engine.
// CSP: no inline styles; positions go through CSSOM custom properties.
//
// How the sound is built, following common techno production practice (sources in ADR-085):
//  - kick: 909-style sine with a fast pitch drop, tuned to the key (A), driven harder at the start than in the tail, plus a
//    noise click; it has its own bus and never goes through the dark/bright filter. It sidechains everything else.
//  - rumble: the kick fed into a long dark reverb, low-passed with resonance, saturated, high-passed, mono and pumped by the
//    kick. The lane's steps add a rolling bass that leaves the kick's 16th free.
//  - hats: closed 16ths with a groove (the off-beat loudest, the in-between 16ths quietest), open hats on the off-beat choked
//    by the next closed hat, a 909-style ride when the groove is driving, a crash at phrase starts. Panned, not in the low end.
//  - clap: four noise bursts about 10 ms apart through a band-pass, then a tail and a plate-like reverb.
//  - perc: rim shots and tuned toms (A minor pentatonic) in a three-step cycle against the four-step kick, with echo.
//  - acid: one persistent mono voice like a TB-303: saw, two low-pass stages with resonance, accent and real glides (the
//    gate stays open and the filter is not re-triggered), then overdrive. The cutoff drifts over a 16-bar cycle.
//  - stab: a detuned A minor 9 chord, short, into a dotted-eighth ping-pong delay that darkens on every repeat.
//  - mix: the dark/bright filter acts on the synths only; low end is mono; drums get gentle glue compression; master is a
//    soft clipper into a limiter. Phrases: a tom fill every 8 bars, a crash and a dropped kick on the 16-bar turn.
(() => {
  const box = document.getElementById("jam-box");
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!box || !AC) return;
  const pl = document.documentElement.lang === "pl";
  const W = pl ? { play: "Odtwórz", stop: "Zatrzymaj", mutate: "Zmutuj", clear: "Wyczyść", swing: "Swing",
                   hint: "Kliknij krok, żeby dodać uderzenie. Shift+klik: akcent (hi-hat: otwarty, perkusja: tom).", step: "krok",
                   shape: ["Wybrzmienie", "Głębia", "Otwarcie", "Pogłos", "Echo", "Filtr", "Echo"] }
               : { play: "Play", stop: "Stop", mutate: "Mutate", clear: "Clear", swing: "Swing",
                   hint: "Click a step to add a hit. Shift-click to accent it (hats: open, perc: tom).", step: "step",
                   shape: ["Decay", "Depth", "Open", "Reverb", "Echo", "Cutoff", "Echo"] };
  const $ = (s, r = box) => r.querySelector(s);
  const $$ = (s, r = box) => Array.from(r.querySelectorAll(s));
  box.hidden = false;
  document.querySelector("#jam .jam-nojs")?.setAttribute("hidden", "");

  // ------------------------------------------------------------------ pattern and presets (key: A minor, 8A)
  const LANES = ["kick", "rumble", "hats", "clap", "perc", "acid", "stab"];
  const A1 = 55, A2 = 110;
  const P = (s) => s.split("").map((c) => (c === "x" ? 1 : c === "X" ? 2 : 0));
  const ACID_NOTES = [0, 12, 0, 0, 3, 0, 15, 12, 0, 7, 0, 10, 12, 0, 3, 5]; // semitones above A2
  const ACID_SLIDE = [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0]; // glide into these steps when the previous step plays
  const BASS_NOTES = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0]; // semitones above A1: root, a fifth on the turnaround
  const TOM_NOTES = [0, 7, 3, 10, 0, 7, 3, 12, 0, 7, 3, 10, 7, 3, 0, 10]; // A minor pentatonic above A2
  const VIBES = {
    warehouse: { bpm: 130, x: 0.34, y: 0.64, swing: 0.55, on: ["kick", "rumble", "hats", "clap", "perc"],
      sh: { kick: 0.62, rumble: 0.75, hats: 0.4, clap: 0.45, perc: 0.35, acid: 0.5, stab: 0.5 },
      p: { kick: "x...x...x...x...", rumble: ".xXx.xXx.xXx.xXx", hats: "..X...X...X...X.", clap: "....x.......x...",
           perc: "...X......X...x.", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    hypnotic: { bpm: 128, x: 0.42, y: 0.5, swing: 0.56, on: ["kick", "rumble", "hats", "perc", "stab"],
      sh: { kick: 0.55, rumble: 0.6, hats: 0.5, clap: 0.6, perc: 0.6, acid: 0.5, stab: 0.65 },
      p: { kick: "x...x...x...x...", rumble: "..x...x...x...x.", hats: "..X...X...X...X.", clap: "....x.......x...",
           perc: "..x..x..x..X..x.", acid: "x.x..X.x..x..X..", stab: "..x.......x..x.." } },
    acid: { bpm: 132, x: 0.5, y: 0.66, swing: 0.54, on: ["kick", "rumble", "hats", "clap", "acid"],
      sh: { kick: 0.4, rumble: 0.35, hats: 0.35, clap: 0.4, perc: 0.4, acid: 0.55, stab: 0.5 },
      p: { kick: "x...x...x...x...", rumble: "................", hats: "x.X.x.X.x.X.x.X.", clap: "....x.......x...",
           perc: "..x...x...x..x..", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    peak: { bpm: 135, x: 0.7, y: 0.86, swing: 0.52, on: ["kick", "rumble", "hats", "clap", "perc", "stab"],
      sh: { kick: 0.3, rumble: 0.5, hats: 0.45, clap: 0.5, perc: 0.3, acid: 0.6, stab: 0.45 },
      p: { kick: "x...x...x...x...", rumble: ".xxx.xxx.xxx.xxx", hats: "..X...X...X...X.", clap: "....X.......X...",
           perc: "..x...x.x.x...x.", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....x" } },
  };
  const S = {
    vibe: "hypnotic", bpm: 128, x: 0.5, y: 0.45, swing: 0.54,
    on: new Set(), pat: {}, shape: { kick: 0.5, rumble: 0.6, hats: 0.45, clap: 0.45, perc: 0.4, acid: 0.55, stab: 0.5 },
    playing: false, phase: "loop", phaseStep: 0, step: 0, n: 0,
  };
  const BUILD = 64, DROP = 128; // four bars of build, eight bars of drop

  // ------------------------------------------------------------------ audio graph (built on first Play)
  let ctx = null, G = null, offline = false;
  function build(c) {
    ctx = c;
    const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const filt = (type, f, q = 0.707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const shaper = (curve) => { const n = ctx.createWaveShaper(); n.curve = curve; n.oversample = "4x"; return n; };
    // master: unity-gain soft clipper with headroom, then a fast limiter
    const mix = gain(1), pre = gain(0.5), clip = shaper(softClip(0.9)), post = gain(2);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    const master = gain(0.8);
    const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78;
    mix.connect(pre).connect(clip).connect(post).connect(lim).connect(master).connect(an).connect(ctx.destination);
    // kick: its own bus, high-passed below the audible sub so the limiter is not wasted on infrasound
    const kbus = gain(1); kbus.connect(filt("highpass", 28)).connect(mix);
    // low end: rolling bass and rumble, mono, pumped by the kick
    const bass = gain(1), bassDuck = gain(1); bass.connect(filt("highpass", 38)).connect(bassDuck).connect(mix);
    const rumIn = gain(0), rumRev = ctx.createConvolver(); rumRev.buffer = impulse(2.8, 1, 380, 90);
    const rumLp = filt("lowpass", 120, 7), rumHp = filt("highpass", 36), rumDuck = gain(1), rumOut = gain(0.22);
    rumIn.connect(rumRev).connect(rumLp).connect(shaper(tanhCurve(2.2))).connect(rumHp).connect(rumDuck).connect(rumOut).connect(mix);
    // everything above the low end shares the build high-pass
    const music = gain(1), buildHp = filt("highpass", 20, 0.9); music.connect(buildHp).connect(mix);
    const drums = gain(1), glue = ctx.createDynamicsCompressor(), topDuck = gain(1);
    glue.threshold.value = -20; glue.knee.value = 8; glue.ratio.value = 2.5; glue.attack.value = 0.006; glue.release.value = 0.12;
    drums.connect(glue).connect(topDuck).connect(music);
    // synths: the dark/bright light pad filter lives here, never on the drums
    const synth = gain(1), synLp = filt("lowpass", 8000, 0.5), synDuck = gain(1); synth.connect(synLp).connect(synDuck).connect(music);
    // effect returns, ducked by the kick so the tails breathe
    const fxDuck = gain(1); fxDuck.connect(music);
    const revIn = gain(1), rev = ctx.createConvolver(); rev.buffer = impulse(2.2, 2, 7000, 1200);
    const revRet = gain(0.55); revIn.connect(filt("highpass", 320)).connect(rev).connect(revRet).connect(fxDuck);
    // ping-pong delay, dotted eighth, each repeat darker (dub style)
    const dIn = gain(1), dL = ctx.createDelay(2), dR = ctx.createDelay(2), fb = gain(0.5), dRet = gain(0.6);
    const dHp = filt("highpass", 280), dLp = filt("lowpass", 2600, 0.5);
    dIn.connect(dHp).connect(dL); dL.connect(dLp).connect(dR); dR.connect(fb).connect(dL);
    dL.connect(panner(-0.75)).connect(dRet); dR.connect(panner(0.75)).connect(dRet); dRet.connect(fxDuck);
    // acid: one persistent mono voice, as on a TB-303
    const aOsc = ctx.createOscillator(); aOsc.type = "sawtooth"; aOsc.frequency.value = A2;
    const aF1 = filt("lowpass", 400, 10), aF2 = filt("lowpass", 400, 0), aVca = gain(0), aDrv = gain(2.4), aOut = gain(0.18);
    aOsc.connect(aF1).connect(aF2).connect(aVca).connect(aDrv).connect(shaper(tanhCurve(1.6))).connect(filt("highpass", 95)).connect(aOut).connect(synth);
    const aSend = gain(0.22); aOut.connect(aSend).connect(dIn);
    aOsc.start();
    // shared sources
    const sr = ctx.sampleRate;
    const noiseBuf = ctx.createBuffer(1, sr * 3, sr); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    G = { mix, master, an, kbus, bass, bassDuck, rumIn, rumDuck, music, buildHp, drums, topDuck, synth, synLp, synDuck, fxDuck,
          revIn, dIn, dL, dR, fb, aOsc, aF1, aF2, aVca, noiseBuf, lastOpen: null,
          hatBuf: metal([205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6), 2, 0.55),   // the 808/909 six-square cluster
          rideBuf: metal([1170, 1385, 1605, 1880, 2210, 2655], 3.2, 0.4, [312, 437, 589, 731, 1013]) }; // ring-modulated, noisier
    applyXY(true); setTempoFx(true);
  }
  function softClip(k) { const c = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const u = (i / 1023.5 - 1) * 2; c[i] = Math.tanh(u * k) / k / 2; } return c; }
  function tanhCurve(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }
  function panner(v) { if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = v; return p; } return ctx.createGain(); }
  // Reverb impulse: decorrelated noise per channel, exponential decay over `sec`, and a damping low-pass that closes from
  // `bright` to `dark` Hz over the tail (high frequencies die first, as in a real room). channels=1 keeps the rumble mono.
  function impulse(sec, channels, bright, dark) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(channels, len, sr), pre = Math.floor(sr * 0.012);
    for (let c = 0; c < channels; c++) {
      const d = b.getChannelData(c); let y = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / (len - pre), fc = bright * (dark / bright) ** t, a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
        y += a * ((Math.random() * 2 - 1) - y);
        d[i] = y * Math.exp(-6.9 * t) * (1 + 0.6 * (1 - t));
      }
    }
    return b;
  }
  // Metallic cymbal source: square waves at inharmonic frequencies plus noise, rendered once into a buffer; every hit
  // reads it from a random offset, so no two hits are identical.
  // With `ring`, the cluster is ring-modulated by a second one: many more sidebands, so it reads as a cymbal, not a chord.
  function metal(freqs, sec, noiseMix, ring) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const sq = (fs) => { const ph = fs.map(() => Math.random()); return () => { let s = 0; for (let k = 0; k < fs.length; k++) { ph[k] = (ph[k] + fs[k] / sr) % 1; s += ph[k] < 0.5 ? 1 : -1; } return s / fs.length; }; };
    const a = sq(freqs), r = ring ? sq(ring) : null;
    for (let i = 0; i < len; i++) d[i] = (r ? a() * r() * 2 : a()) * (1 - noiseMix) + (Math.random() * 2 - 1) * noiseMix;
    return b;
  }
  const holdAt = (p, t) => { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); };
  // sidechain: dip a gain to (1 - depth) right on the kick, hold, then recover
  const duck = (node, t, depth, hold, rel) => { const p = node.gain; holdAt(p, t); p.setTargetAtTime(1 - depth, t, 0.002); p.setTargetAtTime(1, t + hold, rel); };
  const src = (buf, t, dur, off = Math.random() * 0.4) => { const s = ctx.createBufferSource(); s.buffer = buf; s.start(t, off); s.stop(t + dur); return s; };
  const g0 = () => { const n = ctx.createGain(); n.gain.value = 0; return n; };
  const bq = (type, f, q = 0.707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const human = (v) => v * (0.92 + Math.random() * 0.16);
  const beat = () => 60 / S.bpm;
  const stepDur = () => beat() / 4;
  const evolve = () => Math.sin((2 * Math.PI * S.n) / 256); // one slow cycle every 16 bars

  // ------------------------------------------------------------------ voices
  let kickCurve = null;
  function kick(t, acc, feed) {
    kickCurve = kickCurve || tanhCurve(2.5);
    const o = ctx.createOscillator(), vca = g0(), drv = ctx.createGain(), sh = ctx.createWaveShaper(), out = ctx.createGain();
    o.frequency.setValueAtTime(170 + S.y * 70, t); o.frequency.setTargetAtTime(52, t, 0.016); // fast drop to just under A1
    o.frequency.setTargetAtTime(48, t + 0.12, 0.25);                                          // and a slight sag in the tail
    const tau = 0.03 + S.shape.kick * 0.07, lv = acc ? 1 : 0.92; // about 250-600 ms to silence
    vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.0015);
    vca.gain.setValueAtTime(lv, t + 0.018); vca.gain.setTargetAtTime(0, t + 0.018, tau);
    drv.gain.value = 0.7 + S.y * 0.5; sh.curve = kickCurve; out.gain.value = 0.62;
    o.connect(vca).connect(drv).connect(sh).connect(out).connect(G.kbus); o.start(t); o.stop(t + 0.03 + tau * 7);
    // the click: a tiny high-passed noise burst so the kick reads on laptop speakers
    const n = src(G.noiseBuf, t, 0.02), nf = bq("highpass", 2200), ng = g0();
    ng.gain.setValueAtTime(0.32, t); ng.gain.setTargetAtTime(0, t + 0.0005, 0.0025);
    n.connect(nf).connect(ng).connect(G.kbus);
    if (feed) { const s = ctx.createGain(); s.gain.value = 1; vca.connect(s).connect(G.rumIn); }
    // everything else makes room for the kick
    duck(G.bassDuck, t, 0.92, 0.02, beat() * 0.09);
    duck(G.rumDuck, t, 0.98, 0.05, beat() * 0.16);
    duck(G.synDuck, t, 0.25 + S.y * 0.2, 0.01, 0.07);
    duck(G.fxDuck, t, 0.55, 0.02, 0.1);
    duck(G.topDuck, t, 0.12, 0, 0.04);
  }
  function bassNote(t, acc, st) { // rolling bass: short saw notes with a fast filter pluck, root A1
    const f = A1 * 2 ** (BASS_NOTES[st] / 12), o = ctx.createOscillator(), lp = bq("lowpass", 900, 4), vca = g0();
    o.type = "sawtooth"; o.frequency.value = f;
    const top = 260 + S.x * 700 + (acc ? 300 : 0);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(130, t, 0.025);
    const lv = (acc ? 0.36 : 0.28) * (0.7 + S.y * 0.4);
    vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.002); vca.gain.setTargetAtTime(0, t + 0.004, stepDur() * 0.35);
    o.connect(lp).connect(vca).connect(G.bass); o.start(t); o.stop(t + stepDur() * 2.5);
  }
  const GROOVE = [0.62, 0.4, 1, 0.48]; // hat velocity by 16th within the beat: on, e, AND, a
  function hat(t, vel, open, pan = 0.18) {
    const dur = open ? 1.1 : 0.2, s = src(G.hatBuf, t, dur), hp = bq("highpass", open ? 6200 : 7400 - S.x * 900), pk = bq("peaking", 10500, 1.2);
    pk.gain.value = 3; const env = g0();
    const tau = open ? 0.05 + S.shape.hats * 0.13 : 0.009 + S.shape.hats * 0.018, lv = (open ? 0.62 : 0.58) * vel;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.001); env.gain.setTargetAtTime(0, t + 0.002, tau);
    s.connect(hp).connect(pk).connect(env).connect(panner(pan)).connect(G.drums);
    if (G.lastOpen && G.lastOpen.until > t) { const p = G.lastOpen.env.gain; holdAt(p, t); p.setTargetAtTime(0, t, 0.006); } // choke
    if (open) { G.lastOpen = { env, until: t + tau * 8 }; const r = ctx.createGain(); r.gain.value = 0.12; env.connect(r).connect(G.revIn); }
  }
  function ride(t, vel) {
    const s = src(G.rideBuf, t, 1.4, Math.random() * 0.8), hp = bq("highpass", 2600), bp = bq("peaking", 5200, 0.8), env = g0();
    bp.gain.value = 4; const lv = 0.28 * vel;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.0015); env.gain.setTargetAtTime(lv * 0.35, t + 0.003, 0.012);
    env.gain.setTargetAtTime(0, t + 0.03, 0.13);
    s.connect(hp).connect(bp).connect(env).connect(panner(-0.3)).connect(G.drums);
  }
  function crash(t, lvl = 1) {
    for (const [pan, off] of [[-0.55, 0.1], [0.55, 0.9]]) {
      const s = src(G.rideBuf, t, 2.2, off), n = src(G.noiseBuf, t, 2.2, off), hp = bq("highpass", 4200), env = g0(), mixG = ctx.createGain();
      mixG.gain.value = 0.5; n.connect(mixG);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.3 * lvl, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.5);
      s.connect(hp); mixG.connect(hp); hp.connect(env).connect(panner(pan)).connect(G.drums);
      const r = ctx.createGain(); r.gain.value = 0.25; env.connect(r).connect(G.revIn);
    }
  }
  function clap(t, vel, bursts = 4) {
    const s = src(G.noiseBuf, t, 0.6), bp = bq("bandpass", 1150, 1.6), hp = bq("highpass", 650), env = g0();
    const lv = 1.5 * vel;
    env.gain.setValueAtTime(0, t);
    for (let k = 0; k < bursts; k++) {
      const tk = t + k * 0.0105, last = k === bursts - 1;
      env.gain.setValueAtTime(lv * (last ? 1 : 0.8), tk);
      env.gain.setTargetAtTime(last ? 0 : lv * 0.12, tk + 0.0008, last ? 0.04 + S.shape.clap * 0.05 : 0.0032);
    }
    s.connect(bp).connect(hp).connect(env).connect(G.drums);
    const r = ctx.createGain(); r.gain.value = 0.25 + S.shape.clap * 0.75; env.connect(r).connect(G.revIn);
  }
  function rim(t, vel) { // 909-style rim shot: two short tones and a click, panned right
    const env = g0(), hp = bq("highpass", 320), out = panner(0.35);
    for (const f of [480, 1650]) { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f; o.connect(hp); o.start(t); o.stop(t + 0.08); }
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.22 * vel, t + 0.0007); env.gain.setTargetAtTime(0, t + 0.001, 0.009);
    hp.connect(env).connect(out).connect(G.drums);
    const e = ctx.createGain(); e.gain.value = 0.15 + S.shape.perc * 0.7; env.connect(e).connect(G.dIn);
  }
  function tom(t, vel, semis) { // tuned tom with a pitch drop, panned left
    const f = A2 * 2 ** (semis / 12), o = ctx.createOscillator(), env = g0(), out = panner(-0.3);
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.setTargetAtTime(f, t, 0.02);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.26 * vel, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.07);
    o.connect(env).connect(bq("highpass", 90)).connect(out).connect(G.drums); o.start(t); o.stop(t + 0.6);
    const e = ctx.createGain(); e.gain.value = 0.1 + S.shape.perc * 0.5; env.connect(e).connect(G.dIn);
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
  function stab(t, acc, st) { // dub chord: A minor 9, two detuned saws per note
    const lp = bq("lowpass", 1000, 5), hp = bq("highpass", 170), env = g0();
    const top = 420 * 2 ** (S.x * 2.8 + S.shape.stab * 0.4 + evolve() * 0.6);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(top * 0.35, t, 0.045);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(acc ? 0.15 : 0.115, t + 0.003); env.gain.setTargetAtTime(0, t + 0.03, 0.055);
    for (const n of [0, 3, 7, 10, 14]) for (const det of [-8, 8]) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = A2 * 2 ** (n / 12); o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + 0.5);
    }
    lp.connect(hp).connect(env).connect(G.synth);
    const d = ctx.createGain(); d.gain.value = 0.5 + S.shape.stab * 0.9; env.connect(d).connect(G.dIn);
    const r = ctx.createGain(); r.gain.value = 0.35; env.connect(r).connect(G.revIn);
  }
  function riser(t, dur) { // filtered noise sweep that swells into the drop
    const n = ctx.createBufferSource(); n.buffer = G.noiseBuf; n.loop = true;
    const bp = bq("bandpass", 400, 1.8), env = g0();
    bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.13, t + dur); env.gain.setTargetAtTime(0, t + dur, 0.01);
    n.connect(bp).connect(env).connect(G.mix); const r = ctx.createGain(); r.gain.value = 0.3; env.connect(r).connect(G.revIn);
    n.start(t); n.stop(t + dur + 0.1);
  }
  function subDrop(t) { // a short, low sine sweep under the first kick of the drop
    const o = ctx.createOscillator(), env = g0(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.35, t + 0.004); env.gain.setTargetAtTime(0, t + 0.05, 0.22);
    o.connect(env).connect(G.kbus); o.start(t); o.stop(t + 1.5);
  }

  // ------------------------------------------------------------------ the sequencer
  function scheduleStep(st, t) {
    const p = S.pat, at = (l) => p[l][st];
    const build = S.phase === "build", drop = S.phase === "drop", k = S.phaseStep;
    const bar = Math.floor(S.n / 16);
    const on = (l) => S.on.has(l) || (drop && ["kick", "rumble", "hats", "clap", "perc", "stab"].includes(l));
    const late = build && k >= 32;       // bars 3-4 of the build: the kick and the low end are out
    const gap = build && k >= BUILD - 2; // the last eighth before the drop is silent
    if (gap) return;
    const fill8 = !build && bar % 8 === 7 && st >= 13;   // tom fill into every 8-bar phrase
    const breath = !build && bar % 16 === 15 && st === 12; // the kick drops for one beat before each 16-bar turn
    // kick
    if (on("kick") && at("kick") && !late && !breath) kick(t, at("kick") === 2, on("rumble") && !build);
    // low end
    if (on("rumble") && at("rumble") && !build) bassNote(t, at("rumble") === 2, st);
    // hats, ride and crash
    const y = drop ? Math.max(S.y, 0.75) : S.y;
    if (on("hats")) {
      const v = at("hats");
      if (v) hat(t, human(v === 2 ? 0.9 : GROOVE[st % 4]), v === 2);
      else if (!late && ((st % 2 === 1 && y > 0.55) || (st % 2 === 0 && y > 0.3))) hat(t, human(GROOVE[st % 4] * 0.85), false, st % 4 === 1 ? -0.22 : 0.22);
      if (!build && y > 0.72 && st % 2 === 0) ride(t, human(st % 4 === 2 ? 1 : 0.55));
      if (st === 0 && ((drop && k === 0) || (!build && bar % 16 === 0 && bar > 0 && y > 0.55))) crash(t, drop && k === 0 ? 1.2 : 0.8);
    }
    // clap, or the build's roll: quarters, eighths, sixteenths, then thirty-seconds
    if (build) {
      const every = k < 16 ? 4 : k < 32 ? 2 : 1, vel = 0.22 + 0.7 * (k / BUILD);
      if (k % every === 0) clap(t, vel, k < 32 ? 4 : 2);
      if (k >= 48) clap(t + stepDur() / 2, vel * 0.9, 2);
    } else if (on("clap") && at("clap")) clap(t, human(at("clap") === 2 ? 1 : 0.85));
    // perc
    if (on("perc") && !late) {
      if (fill8) tom(t, human(0.95), [12, 7, 0][st - 13]); // descending fill
      else if (at("perc") === 2) tom(t, human(0.85), TOM_NOTES[st]); else if (at("perc")) rim(t, human(st % 4 === 2 ? 1 : 0.75));
    }
    // acid and stab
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
      riser(nextT, sd * (BUILD - 2));
      G.buildHp.frequency.cancelScheduledValues(nextT); G.buildHp.frequency.setValueAtTime(20, nextT);
      G.buildHp.frequency.exponentialRampToValueAtTime(650, nextT + sd * (BUILD - 2));
      G.rumIn.gain.setTargetAtTime(0, nextT, 0.2);
    }
    if (S.phase === "drop" && S.phaseStep === 0) {
      G.buildHp.frequency.cancelScheduledValues(nextT); G.buildHp.frequency.setValueAtTime(20, nextT);
      subDrop(nextT); rumbleLevel(nextT, true);
    }
    scheduleStep(st, nextT + swingOff);
    if (!offline) queue.push({ st, t: nextT + swingOff });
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
  function tick() { while (nextT < ctx.currentTime + 0.12) advance(); }
  async function start() {
    if (!ctx) build(new AC());
    if (ctx.state === "suspended") await ctx.resume();
    S.playing = true; S.step = 0; S.n = 0; nextT = ctx.currentTime + 0.06; rumbleLevel(); setTempoFx();
    timer = setInterval(tick, 25); tick(); render();
  }
  function stop() {
    S.playing = false; clearInterval(timer); queue.length = 0; S.phase = "loop"; S.phaseStep = 0;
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
    const lv = S.on.has("rumble") || S.phase === "drop" ? 0.35 + S.shape.rumble * 0.75 : 0;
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
    const v = VIBES[k]; S.vibe = k; S.bpm = v.bpm; S.x = v.x; S.y = v.y; S.swing = v.swing; S.on = new Set(v.on);
    Object.assign(S.shape, v.sh);
    for (const l of LANES) S.pat[l] = P(v.p[l].slice(0, 16));
    applyXY(); rumbleLevel(); setTempoFx(); render(); drawGrid();
  }
  $$(".vibe").forEach((b) => b.addEventListener("click", () => { setVibe(b.dataset.vibe); if (!S.playing) start(); }));
  const togglePart = (l) => { S.on.has(l) ? S.on.delete(l) : S.on.add(l); rumbleLevel(); render(); drawGrid(); };
  $$(".part").forEach((b) => b.addEventListener("click", () => togglePart(b.dataset.part)));
  $("#jam-play").addEventListener("click", () => (S.playing ? stop() : start()));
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
    bar.innerHTML = `<label class="g-swing">${W.swing} <input type="range" min="50" max="70" value="${Math.round(S.swing * 100)}"> <output>${Math.round(S.swing * 100)}%</output></label>
      <button type="button" class="g-btn" data-act="mutate">${W.mutate} ↻</button><button type="button" class="g-btn" data-act="clear">${W.clear}</button><p class="g-hint">${W.hint}</p>`;
    swingIn = bar.querySelector("input"); swingOut = bar.querySelector("output");
    swingIn.addEventListener("input", (e) => { S.swing = e.target.value / 100; swingOut.textContent = `${e.target.value}%`; });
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
        c.textContent = l === "acid" && v ? NOTE[ACID_NOTES[i] % 12] : "";
      });
    }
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
    $(".r-bpm").textContent = `${S.bpm} BPM`;
    box.dataset.phase = S.phase; box.classList.toggle("playing", S.playing);
    stepLights.forEach((s, i) => s.classList.toggle("k", !!S.pat.kick?.[i]));
  }
  const cv = $(".pad-viz"), c2 = cv.getContext("2d"); let fft = null, lastSt = -1;
  function frame() {
    requestAnimationFrame(frame);
    if (!box.offsetParent) return;
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const w = cv.width, h = cv.height; c2.clearRect(0, 0, w, h);
    if (S.playing && ctx) {
      while (queue.length && queue[0].t <= ctx.currentTime) {
        const q = queue.shift();
        if (q.st !== lastSt) {
          stepLights.forEach((s, i) => s.classList.toggle("now", i === q.st)); lastSt = q.st;
          $$(".part").forEach((b) => { const l = b.dataset.part; if (S.on.has(l) && S.pat[l][q.st]) { b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit"); } });
          $$(".g-cells").forEach((cells) => cells.children[q.st]?.classList.add("play"));
          $$(".g-cells").forEach((cells) => cells.children[(q.st + 15) % 16]?.classList.remove("play"));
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
      const keep = { ctx, G };
      setVibe(vibe); if (only) S.on = new Set(only);
      const sr = 44100, steps = bars * 16 + (withDrop ? BUILD + DROP : 0);
      const off = new OfflineAudioContext(2, Math.ceil((steps * stepDur() + 2.5) * sr), sr);
      offline = true; build(off); kickCurve = null;
      S.step = 0; S.n = 0; S.phase = "loop"; S.phaseStep = 0; nextT = 0.05; rumbleLevel(0, true);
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
  setVibe("hypnotic"); buildGrid(); drawGrid(); render(); requestAnimationFrame(frame);
})();
